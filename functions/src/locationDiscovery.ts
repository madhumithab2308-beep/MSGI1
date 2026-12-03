import * as admin from 'firebase-admin';
import { FieldPath, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { CallableOptions, HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  assertAdmin,
  assertVerifiedMemberCaller,
  buildAuditLogPayload,
} from './helpers';
import { enforceRateLimit } from './rateLimit';
import {
  CityShardDelta,
  SingleShardState,
  applyRevokeUserLocationInTransaction,
  applyUserShardTransitionsInTransaction,
  extractCountedStateFromUserLocation,
  getShardIndexForUid,
  readUserShardsInTransaction,
  syncGeoChapterSummaryFromShards,
} from './shared/locationAggregation';
import {
  CITY_SHARD_COUNT,
  LOCATION_CATALOG_VERSION,
  LOCATION_SCHEMA_VERSION,
  SERVER_LOCATION_CATALOG,
  findCatalogCityById,
  resolveCatalogLocation,
} from './shared/locationCatalog';
import { runPaginatedClusterDiscovery } from './shared/locationDiscoveryCore';
import { DiscoveryCursorStore, OpaqueMapCursorRecord } from './shared/mapCursor';
import { sanitizeSnapshotHttpsUrl } from './shared/snapshots';
import {
  disableAlumniLocationSharingSchema,
  enableAlumniLocationSharingSchema,
  getAlumniMapDiscoverySchema,
  reconcileGeoChapterSummariesSchema,
  updateAlumniLocationSchema,
} from './validation';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();
const IS_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';

const CALLABLE_OPTIONS: CallableOptions = {
  enforceAppCheck: !IS_EMULATOR,
};

function parseOrThrow<T>(
  schema: {
    safeParse: (
      input: unknown
    ) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } };
  },
  raw: unknown
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Invalid request payload.';
    throw new HttpsError('invalid-argument', firstMsg);
  }
  return parsed.data;
}

function buildSyncedLocationProfileMetadata(
  alumniData: admin.firestore.DocumentData,
  userData?: admin.firestore.DocumentData
) {
  const branchCode = String(alumniData.branchCode || userData?.branchCode || 'MSEC');
  return {
    branchCode,
    departmentId: String(alumniData.departmentId || userData?.departmentId || 'CSE'),
    batchId: String(alumniData.batchId || userData?.batchId || ''),
    admissionYear:
      typeof alumniData.admissionYear === 'number' ? alumniData.admissionYear : 2018,
    graduationYear:
      typeof alumniData.graduationYear === 'number' ? alumniData.graduationYear : 2022,
    displayName: String(alumniData.displayName || userData?.displayName || 'MSGI Alumnus').trim(),
    headline: typeof alumniData.headline === 'string' ? alumniData.headline.trim() : '',
    currentRole: typeof alumniData.currentRole === 'string' ? alumniData.currentRole.trim() : '',
    company: typeof alumniData.company === 'string' ? alumniData.company.trim() : '',
    industry: typeof alumniData.industry === 'string' ? alumniData.industry.trim() : '',
    bio: typeof alumniData.bio === 'string' ? alumniData.bio : '',
    skills: Array.isArray(alumniData.skills)
      ? alumniData.skills.filter((s): s is string => typeof s === 'string')
      : [],
    mentorTopics: Array.isArray(alumniData.mentorTopics)
      ? alumniData.mentorTopics.filter((s): s is string => typeof s === 'string')
      : [],
    onlyMentors: alumniData.isMentor === true,
    isMentor: alumniData.isMentor === true,
    openToInternships: alumniData.openToInternships === true,
    contactPermitted: alumniData.contactPermitted === true,
    avatarUrl: sanitizeSnapshotHttpsUrl(alumniData.avatarUrl ?? userData?.avatarUrl),
    linkedinUrl: sanitizeSnapshotHttpsUrl(alumniData.linkedinUrl),
  };
}

function serializeTimestampMs(raw: unknown): number | null {
  if (
    raw &&
    typeof raw === 'object' &&
    'toMillis' in raw &&
    typeof (raw as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (raw as { toMillis: () => number }).toMillis();
  }
  return null;
}

function formatOwnerLocationSettings(data: admin.firestore.DocumentData | undefined) {
  if (!data) {
    return {
      sharingEnabled: false,
      countryCode: '',
      countryName: '',
      regionCode: '',
      regionName: '',
      cityId: '',
      cityName: '',
      consentPolicyVersion: LOCATION_CATALOG_VERSION,
      consentAcceptedAtMs: null,
      lastUpdatedAtMs: null,
      revokedReason: null,
    };
  }
  return {
    sharingEnabled: data.sharingEnabled === true && data.eligible === true,
    countryCode: typeof data.countryCode === 'string' ? data.countryCode : '',
    countryName: typeof data.countryName === 'string' ? data.countryName : '',
    regionCode: typeof data.regionCode === 'string' ? data.regionCode : '',
    regionName: typeof data.regionName === 'string' ? data.regionName : '',
    cityId: typeof data.cityId === 'string' ? data.cityId : '',
    cityName: typeof data.cityName === 'string' ? data.cityName : '',
    consentPolicyVersion:
      typeof data.consentPolicyVersion === 'string'
        ? data.consentPolicyVersion
        : LOCATION_CATALOG_VERSION,
    consentAcceptedAtMs: serializeTimestampMs(data.consentAcceptedAt),
    lastUpdatedAtMs: serializeTimestampMs(data.updatedAt),
    revokedReason: typeof data.revokedReason === 'string' ? data.revokedReason : null,
  };
}

function validateEligiblePublisherRole(role: string): void {
  if (role === 'student') {
    throw new HttpsError('permission-denied', 'Students cannot publish alumni map locations.');
  }
  if (role !== 'alumni') {
    throw new HttpsError(
      'permission-denied',
      'Only verified alumni accounts may publish alumni map locations.'
    );
  }
}

export const enableAlumniLocationSharing = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  validateEligiblePublisherRole(caller.role);

  const input = parseOrThrow(enableAlumniLocationSharingSchema, request.data);
  const catalogEntry = resolveCatalogLocation({
    countryCode: input.countryCode,
    regionCode: input.regionCode,
    cityId: input.cityId,
  });
  if (!catalogEntry) {
    throw new HttpsError(
      'invalid-argument',
      'Selected country, region, or city is not in the approved geographic catalog.'
    );
  }

  await enforceRateLimit(db, caller.uid, 'enableAlumniLocationSharing');

  const userRef = db.collection('users').doc(caller.uid);
  const alumniRef = db.collection('alumniProfiles').doc(caller.uid);
  const locRef = db.collection('userLocations').doc(caller.uid);

  const outcome = await db.runTransaction(async (tx) => {
    const [userSnap, alumniSnap, locSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(alumniRef),
      tx.get(locRef),
    ]);

    if (!userSnap.exists) {
      throw new HttpsError('permission-denied', 'Account profile was not found.');
    }
    const userData = userSnap.data()!;
    if (
      userData.isActive !== true ||
      userData.verificationStatus !== 'verified' ||
      userData.role !== 'alumni'
    ) {
      throw new HttpsError(
        'permission-denied',
        'Only active, verified alumni accounts may enable location sharing.'
      );
    }
    if (!alumniSnap.exists || alumniSnap.data()?.profileActive !== true) {
      throw new HttpsError(
        'failed-precondition',
        'An active alumni directory profile is required to publish your city.'
      );
    }

    const alumniData = alumniSnap.data()!;
    const existingData = locSnap.exists ? locSnap.data() : undefined;
    const prevCounted = extractCountedStateFromUserLocation(locSnap);
    const isMentor = alumniData.isMentor === true;

    // Idempotent no-op if already actively enabled for this exact city
    if (
      existingData?.sharingEnabled === true &&
      existingData?.eligible === true &&
      prevCounted.cityId === catalogEntry.cityId
    ) {
      return {
        alreadyEnabled: true,
        location: formatOwnerLocationSettings(existingData),
      };
    }

    const affectedCities = [prevCounted.cityId ?? '', catalogEntry.cityId].filter(Boolean);
    const shardStateMap = await readUserShardsInTransaction(tx, db, caller.uid, affectedCities);

    const now = FieldValue.serverTimestamp();
    const transitions: CityShardDelta[] = [];
    if (prevCounted.cityId && prevCounted.cityId !== catalogEntry.cityId) {
      transitions.push({
        cityId: prevCounted.cityId,
        delta: -1,
        mentorDelta: prevCounted.countedAsMentor ? -1 : 0,
      });
    }
    if (prevCounted.cityId !== catalogEntry.cityId) {
      transitions.push({
        cityId: catalogEntry.cityId,
        delta: 1,
        mentorDelta: isMentor ? 1 : 0,
      });
    } else if (prevCounted.countedAsMentor !== isMentor) {
      transitions.push({
        cityId: catalogEntry.cityId,
        delta: 0,
        mentorDelta: isMentor ? 1 : -1,
      });
    }

    applyUserShardTransitionsInTransaction(tx, db, shardStateMap, transitions, now);

    const syncedMeta = buildSyncedLocationProfileMetadata(alumniData, userData);
    tx.set(
      locRef,
      {
        uid: caller.uid,
        eligible: true,
        sharingEnabled: true,
        countedInSummary: true,
        countedAsMentor: isMentor,
        countryCode: catalogEntry.countryCode,
        countryName: catalogEntry.countryName,
        regionCode: catalogEntry.regionCode,
        regionName: catalogEntry.regionName,
        cityId: catalogEntry.cityId,
        cityName: catalogEntry.cityName,
        locationPrecision: 'city_coarse',
        coarseGeoCell: catalogEntry.coarseGeoCell,
        consentPolicyVersion: LOCATION_CATALOG_VERSION,
        consentAcceptedAt: existingData?.consentAcceptedAt ?? now,
        revokedReason: null,
        ...syncedMeta,
        schemaVersion: LOCATION_SCHEMA_VERSION,
        createdAt: existingData?.createdAt ?? now,
        updatedAt: now,
      },
      { merge: false }
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'ALUMNI_LOCATION_SHARING_ENABLED',
        targetType: 'userLocations',
        targetId: caller.uid,
        metadata: {
          countryCode: catalogEntry.countryCode,
          regionCode: catalogEntry.regionCode,
          cityId: catalogEntry.cityId,
          catalogVersion: LOCATION_CATALOG_VERSION,
        },
      })
    );

    return {
      alreadyEnabled: false,
      location: {
        sharingEnabled: true,
        countryCode: catalogEntry.countryCode,
        countryName: catalogEntry.countryName,
        regionCode: catalogEntry.regionCode,
        regionName: catalogEntry.regionName,
        cityId: catalogEntry.cityId,
        cityName: catalogEntry.cityName,
        consentPolicyVersion: LOCATION_CATALOG_VERSION,
        consentAcceptedAtMs: Date.now(),
        lastUpdatedAtMs: Date.now(),
        revokedReason: null,
      },
    };
  });

  return {
    ok: true,
    ...outcome,
  };
});

export const updateAlumniLocation = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  validateEligiblePublisherRole(caller.role);

  const input = parseOrThrow(updateAlumniLocationSchema, request.data);
  const catalogEntry = resolveCatalogLocation({
    countryCode: input.countryCode,
    regionCode: input.regionCode,
    cityId: input.cityId,
  });
  if (!catalogEntry) {
    throw new HttpsError(
      'invalid-argument',
      'Selected country, region, or city is not in the approved geographic catalog.'
    );
  }

  await enforceRateLimit(db, caller.uid, 'updateAlumniLocation');

  const userRef = db.collection('users').doc(caller.uid);
  const alumniRef = db.collection('alumniProfiles').doc(caller.uid);
  const locRef = db.collection('userLocations').doc(caller.uid);

  const outcome = await db.runTransaction(async (tx) => {
    const [userSnap, alumniSnap, locSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(alumniRef),
      tx.get(locRef),
    ]);

    if (
      !userSnap.exists ||
      userSnap.data()?.isActive !== true ||
      userSnap.data()?.verificationStatus !== 'verified' ||
      userSnap.data()?.role !== 'alumni'
    ) {
      throw new HttpsError(
        'permission-denied',
        'Only active, verified alumni accounts may update map locations.'
      );
    }

    if (!alumniSnap.exists || alumniSnap.data()?.profileActive !== true) {
      throw new HttpsError(
        'failed-precondition',
        'An active alumni directory profile is required before updating your city.'
      );
    }

    if (
      !locSnap.exists ||
      locSnap.data()?.sharingEnabled !== true ||
      locSnap.data()?.eligible !== true
    ) {
      throw new HttpsError(
        'failed-precondition',
        'Enable alumni location sharing with explicit consent before changing your city.'
      );
    }

    const existingData = locSnap.data()!;
    const alumniData = alumniSnap.data()!;
    const isMentor = alumniData.isMentor === true;
    const prevCounted = extractCountedStateFromUserLocation(locSnap);
    if (prevCounted.cityId === catalogEntry.cityId) {
      return {
        unchanged: true,
        location: formatOwnerLocationSettings(existingData),
      };
    }

    const affectedCities = [prevCounted.cityId ?? '', catalogEntry.cityId].filter(Boolean);
    const shardStateMap = await readUserShardsInTransaction(tx, db, caller.uid, affectedCities);

    const now = FieldValue.serverTimestamp();
    const transitions: CityShardDelta[] = [];
    if (prevCounted.cityId) {
      transitions.push({
        cityId: prevCounted.cityId,
        delta: -1,
        mentorDelta: prevCounted.countedAsMentor ? -1 : 0,
      });
    }
    transitions.push({
      cityId: catalogEntry.cityId,
      delta: 1,
      mentorDelta: isMentor ? 1 : 0,
    });

    applyUserShardTransitionsInTransaction(tx, db, shardStateMap, transitions, now);

    const syncedMeta = buildSyncedLocationProfileMetadata(alumniData, userSnap.data()!);
    tx.set(
      locRef,
      {
        ...syncedMeta,
        eligible: true,
        sharingEnabled: true,
        countedInSummary: true,
        countedAsMentor: isMentor,
        countryCode: catalogEntry.countryCode,
        countryName: catalogEntry.countryName,
        regionCode: catalogEntry.regionCode,
        regionName: catalogEntry.regionName,
        cityId: catalogEntry.cityId,
        cityName: catalogEntry.cityName,
        locationPrecision: 'city_coarse',
        coarseGeoCell: catalogEntry.coarseGeoCell,
        revokedReason: null,
        updatedAt: now,
      },
      { merge: true }
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'ALUMNI_LOCATION_UPDATED',
        targetType: 'userLocations',
        targetId: caller.uid,
        metadata: {
          previousCityId: prevCounted.cityId,
          cityId: catalogEntry.cityId,
          regionCode: catalogEntry.regionCode,
          countryCode: catalogEntry.countryCode,
        },
      })
    );

    return {
      unchanged: false,
      location: {
        sharingEnabled: true,
        countryCode: catalogEntry.countryCode,
        countryName: catalogEntry.countryName,
        regionCode: catalogEntry.regionCode,
        regionName: catalogEntry.regionName,
        cityId: catalogEntry.cityId,
        cityName: catalogEntry.cityName,
        consentPolicyVersion: String(existingData.consentPolicyVersion || LOCATION_CATALOG_VERSION),
        consentAcceptedAtMs: serializeTimestampMs(existingData.consentAcceptedAt),
        lastUpdatedAtMs: Date.now(),
        revokedReason: null,
      },
    };
  });

  return {
    ok: true,
    ...outcome,
  };
});

export const disableAlumniLocationSharing = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  parseOrThrow(disableAlumniLocationSharingSchema, request.data ?? {});

  await enforceRateLimit(db, caller.uid, 'disableAlumniLocationSharing');

  const locRef = db.collection('userLocations').doc(caller.uid);

  const outcome = await db.runTransaction(async (tx) => {
    const locSnap = await tx.get(locRef);
    const prev = extractCountedStateFromUserLocation(locSnap);
    if (
      !locSnap.exists ||
      (locSnap.data()?.sharingEnabled !== true && locSnap.data()?.eligible !== true)
    ) {
      return { alreadyDisabled: true };
    }

    const shardStateMap = prev.cityId
      ? await readUserShardsInTransaction(tx, db, caller.uid, [prev.cityId])
      : new Map<string, SingleShardState>();
    const now = FieldValue.serverTimestamp();

    applyRevokeUserLocationInTransaction({
      tx,
      db,
      uid: caller.uid,
      locSnap,
      shardStateMap,
      revokedReason: 'user_disabled',
      now,
    });

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'ALUMNI_LOCATION_SHARING_DISABLED',
        targetType: 'userLocations',
        targetId: caller.uid,
        metadata: { previousCityId: prev.cityId },
      })
    );

    return { alreadyDisabled: false };
  });

  return {
    ok: true,
    ...outcome,
    location: formatOwnerLocationSettings(undefined),
  };
});

/**
 * Privacy-first geographic cluster discovery.
 * Returns only sufficiently large anonymized geographic aggregates (>= 5), omits member
 * identities and suppressed-cluster counts, restricts unsafe secondary attribute filters,
 * and paginates via random 256-bit opaque cursors backed by server-only `mapDiscoveryCursors`.
 */
export const getAlumniMapDiscovery = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  const filters = parseOrThrow(getAlumniMapDiscoverySchema, request.data ?? {});

  await enforceRateLimit(db, caller.uid, 'getAlumniMapDiscovery');

  let myLocation: ReturnType<typeof formatOwnerLocationSettings> | null = null;
  if (filters.includeMyLocation && caller.role === 'alumni') {
    const myLocSnap = await db.collection('userLocations').doc(caller.uid).get();
    myLocation = formatOwnerLocationSettings(myLocSnap.exists ? myLocSnap.data() : undefined);
  }

  const cursorStore: DiscoveryCursorStore = {
    get: async (tokenId) => {
      const snap = await db.collection('mapDiscoveryCursors').doc(tokenId).get();
      if (!snap.exists) return null;
      return snap.data() as OpaqueMapCursorRecord;
    },
    save: async (record) => {
      await db
        .collection('mapDiscoveryCursors')
        .doc(record.tokenId)
        .set({
          ...record,
          expireAt: Timestamp.fromMillis(record.expiresAtMs),
        });
    },
    delete: async (tokenId) => {
      await db.collection('mapDiscoveryCursors').doc(tokenId).delete();
    },
  };

  const discoveryResult = await runPaginatedClusterDiscovery({
    callerUid: caller.uid,
    input: filters,
    cursorStore,
    scanPage: async ({ startAfter, limit }) => {
      let q: FirebaseFirestore.Query = db
        .collection('userLocations')
        .where('eligible', '==', true)
        .where('sharingEnabled', '==', true)
        .orderBy('displayName', 'asc')
        .orderBy(FieldPath.documentId(), 'asc');

      if (startAfter) {
        q = q.startAfter(startAfter.displayName, startAfter.uid);
      }

      const snap = await q.limit(limit).get();
      return snap.docs.map((docSnap) => {
        const data = docSnap.data();
        return {
          uid: docSnap.id,
          displayName: String(data.displayName || ''),
          cityId: typeof data.cityId === 'string' ? data.cityId : '',
          isMentor: data.isMentor === true,
        };
      });
    },
  });

  return {
    myLocation,
    ...discoveryResult,
  };
});

/**
 * Synchronizes active alumni public discovery metadata and mentor-shard counts into
 * `userLocations/{uid}`, verifying authoritative live user & profile eligibility.
 * Immediately revokes map discoverability if the user or alumni profile becomes ineligible.
 */
export const syncAlumniLocationOnProfileWrite = onDocumentWritten(
  'alumniProfiles/{uid}',
  async (event) => {
    const uid = event.params.uid;
    const locRef = db.collection('userLocations').doc(uid);

    await db.runTransaction(async (tx) => {
      const [locSnap, liveProfileSnap, liveUserSnap] = await Promise.all([
        tx.get(locRef),
        tx.get(db.collection('alumniProfiles').doc(uid)),
        tx.get(db.collection('users').doc(uid)),
      ]);

      if (!locSnap.exists) return;

      const locData = locSnap.data() ?? {};
      const userData = liveUserSnap.exists ? liveUserSnap.data() : undefined;
      const isUserEligible =
        Boolean(userData) &&
        userData?.isActive === true &&
        userData?.verificationStatus === 'verified' &&
        userData?.role === 'alumni';
      const isProfileActive =
        liveProfileSnap.exists && liveProfileSnap.data()?.profileActive === true;

      const prevCounted = extractCountedStateFromUserLocation(locSnap);

      if (!isUserEligible || !isProfileActive) {
        const shardStateMap = prevCounted.cityId
          ? await readUserShardsInTransaction(tx, db, uid, [prevCounted.cityId])
          : new Map<string, SingleShardState>();
        const now = FieldValue.serverTimestamp();
        const revokedReason =
          !userData || userData.isActive !== true
            ? 'account_deactivated'
            : userData.verificationStatus === 'rejected'
              ? 'verification_rejected'
              : userData.role !== 'alumni'
                ? 'role_changed'
                : 'profile_inactive';

        const revoked = applyRevokeUserLocationInTransaction({
          tx,
          db,
          uid,
          locSnap,
          shardStateMap,
          revokedReason,
          now,
        });
        if (revoked) {
          tx.set(
            db.collection('auditLogs').doc(),
            buildAuditLogPayload({
              actorUid: uid,
              actorRole: 'system',
              action: 'ALUMNI_LOCATION_REVOKED_TRIGGER',
              targetType: 'userLocations',
              targetId: uid,
              metadata: {
                previousCityId: prevCounted.cityId,
                revokedReason,
              },
            })
          );
        }
        return;
      }

      // Sync only public profile metadata when sharing is already enabled (never re-enable sharing!)
      if (locData.sharingEnabled === true && locData.eligible === true) {
        const profileData = liveProfileSnap.data()!;
        const syncedMeta = buildSyncedLocationProfileMetadata(profileData, userData);
        const now = FieldValue.serverTimestamp();

        if (prevCounted.cityId && syncedMeta.isMentor !== prevCounted.countedAsMentor) {
          const shardStateMap = await readUserShardsInTransaction(tx, db, uid, [
            prevCounted.cityId,
          ]);
          applyUserShardTransitionsInTransaction(
            tx,
            db,
            shardStateMap,
            [
              {
                cityId: prevCounted.cityId,
                delta: 0,
                mentorDelta: syncedMeta.isMentor ? 1 : -1,
              },
            ],
            now
          );
        }

        tx.set(
          locRef,
          {
            ...syncedMeta,
            countedAsMentor: syncedMeta.isMentor,
            updatedAt: now,
          },
          { merge: true }
        );
      }
    });
  }
);

/**
 * Asynchronously materializes anonymized city summaries (`geoChapterSummaries/{cityId}`)
 * from the 4 deterministic shard counters without creating hot writes in user transactions.
 */
export const syncGeoChapterSummaryOnShardWrite = onDocumentWritten(
  'geoChapterSummaries/{cityId}/shards/{shardId}',
  async (event) => {
    const cityId = event.params.cityId;
    if (!cityId || !findCatalogCityById(cityId)) return;
    await syncGeoChapterSummaryFromShards(db, cityId);
  }
);

/**
 * Admin-only idempotent reconciliation endpoint to repair missing/divergent shards,
 * negative count drift, or stale parent `geoChapterSummaries` documents from authoritative
 * `userLocations` state.
 */
export const reconcileGeoChapterSummaries = onCall(CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  await enforceRateLimit(db, adminCaller.uid, 'reconcileGeoChapterSummaries');
  const input = parseOrThrow(reconcileGeoChapterSummariesSchema, request.data ?? {});

  const targetCities = input.cityId
    ? (() => {
        const entry = findCatalogCityById(input.cityId);
        if (!entry) {
          throw new HttpsError('invalid-argument', 'Unknown catalog cityId for reconciliation.');
        }
        return [entry];
      })()
    : [...SERVER_LOCATION_CATALOG];

  const expectedCounts = new Map<
    string,
    Array<{ count: number; mentorCount: number }>
  >();
  for (const city of targetCities) {
    expectedCounts.set(
      city.cityId,
      Array.from({ length: CITY_SHARD_COUNT }, () => ({ count: 0, mentorCount: 0 }))
    );
  }

  let lastPoint: { displayName: string; uid: string } | null = null;
  let hasMore = true;
  while (hasMore) {
    let q: FirebaseFirestore.Query = db
      .collection('userLocations')
      .where('eligible', '==', true)
      .where('sharingEnabled', '==', true)
      .orderBy('displayName', 'asc')
      .orderBy(FieldPath.documentId(), 'asc');

    if (input.cityId) {
      q = db
        .collection('userLocations')
        .where('eligible', '==', true)
        .where('sharingEnabled', '==', true)
        .where('cityId', '==', input.cityId)
        .orderBy('displayName', 'asc')
        .orderBy(FieldPath.documentId(), 'asc');
    }

    if (lastPoint) {
      q = q.startAfter(lastPoint.displayName, lastPoint.uid);
    }

    const snap = await q.limit(200).get();
    for (const docSnap of snap.docs) {
      const data = docSnap.data();
      const cityId = typeof data.cityId === 'string' ? data.cityId : '';
      const buckets = expectedCounts.get(cityId);
      if (buckets) {
        const shardIdx = getShardIndexForUid(docSnap.id);
        buckets[shardIdx].count += 1;
        if (data.isMentor === true) {
          buckets[shardIdx].mentorCount += 1;
        }
      }
      lastPoint = {
        displayName: String(data.displayName || ''),
        uid: docSnap.id,
      };
    }

    hasMore = snap.docs.length === 200;
  }

  let shardsRepaired = 0;
  let summariesRepaired = 0;
  const now = FieldValue.serverTimestamp();

  for (const city of targetCities) {
    const targetBuckets = expectedCounts.get(city.cityId)!;
    const summaryRef = db.collection('geoChapterSummaries').doc(city.cityId);

    const cityShardsChanged = await db.runTransaction(async (tx) => {
      const shardRefs = Array.from({ length: CITY_SHARD_COUNT }, (_, idx) =>
        summaryRef.collection('shards').doc(`shard_${idx}`)
      );
      const shardSnaps = await Promise.all(shardRefs.map((ref) => tx.get(ref)));
      let repairedInCity = 0;

      for (let idx = 0; idx < CITY_SHARD_COUNT; idx += 1) {
        const snap = shardSnaps[idx];
        const expected = targetBuckets[idx];
        const curCount = snap.exists ? snap.data()?.count : undefined;
        const curMentors = snap.exists ? snap.data()?.mentorCount : undefined;

        if (!snap.exists || curCount !== expected.count || curMentors !== expected.mentorCount) {
          tx.set(
            shardRefs[idx],
            {
              cityId: city.cityId,
              shardIndex: idx,
              count: expected.count,
              mentorCount: expected.mentorCount,
              updatedAt: now,
            },
            { merge: true }
          );
          repairedInCity += 1;
        }
      }
      return repairedInCity;
    });

    shardsRepaired += cityShardsChanged;
    const summarySnapBefore = await summaryRef.get();
    const expectedTotal = targetBuckets.reduce((s, b) => s + b.count, 0);
    const expectedMentors = targetBuckets.reduce((s, b) => s + b.mentorCount, 0);
    const curSummary = summarySnapBefore.exists ? summarySnapBefore.data() : undefined;
    const needsSummarySync =
      cityShardsChanged > 0 ||
      !summarySnapBefore.exists ||
      curSummary?.eligibleAlumniCount !== expectedTotal ||
      curSummary?.eligibleMentorCount !== expectedMentors ||
      curSummary?.visible !== (expectedTotal >= 5);

    if (needsSummarySync) {
      await syncGeoChapterSummaryFromShards(db, city.cityId, city);
      summariesRepaired += 1;
    }
  }

  await db.collection('auditLogs').add(
    buildAuditLogPayload({
      actorUid: adminCaller.uid,
      actorRole: 'admin',
      action: 'GEO_CHAPTER_SUMMARIES_RECONCILED',
      targetType: 'geoChapterSummaries',
      targetId: input.cityId || 'all',
      metadata: {
        citiesChecked: targetCities.length,
        shardsRepaired,
        summariesRepaired,
      },
    })
  );

  return {
    ok: true,
    citiesChecked: targetCities.length,
    shardsRepaired,
    summariesRepaired,
  };
});
