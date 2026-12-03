import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import {
  CITY_SHARD_COUNT,
  LOCATION_SCHEMA_VERSION,
  MAP_ANONYMITY_THRESHOLD,
  ServerGeoCityEntry,
  findCatalogCityById,
} from './locationCatalog';

export interface SingleShardState {
  cityId: string;
  shardIndex: number;
  count: number;
  mentorCount: number;
}

export interface CityShardDelta {
  cityId: string;
  delta: -1 | 0 | 1;
  mentorDelta: -1 | 0 | 1;
}

export function getShardIndexForUid(uid: string): number {
  const hashByte = crypto.createHash('sha256').update(uid).digest()[0] ?? 0;
  return hashByte % CITY_SHARD_COUNT;
}

export function extractCountedStateFromUserLocation(
  locSnap: admin.firestore.DocumentSnapshot<admin.firestore.DocumentData>
): { cityId: string | null; countedAsMentor: boolean } {
  if (!locSnap.exists) {
    return { cityId: null, countedAsMentor: false };
  }
  const data = locSnap.data();
  if (!data || data.countedInSummary !== true) {
    return { cityId: null, countedAsMentor: false };
  }
  const cityId = typeof data.cityId === 'string' && data.cityId.trim() ? data.cityId.trim() : null;
  const countedAsMentor = data.countedAsMentor === true;
  return { cityId, countedAsMentor };
}

export function extractCountedCityFromUserLocation(
  locSnap: admin.firestore.DocumentSnapshot<admin.firestore.DocumentData>
): string | null {
  return extractCountedStateFromUserLocation(locSnap).cityId;
}

/**
 * Reads ONLY the caller's single deterministic shard document per affected city inside an active
 * transaction before any writes execute. Never reads sibling shards or the parent summary doc.
 */
export async function readUserShardsInTransaction(
  tx: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  uid: string,
  cityIds: readonly string[]
): Promise<Map<string, SingleShardState>> {
  const shardIdx = getShardIndexForUid(uid);
  const uniqueCityIds = Array.from(
    new Set(cityIds.map((id) => id.trim()).filter((id) => Boolean(id)))
  );
  const stateMap = new Map<string, SingleShardState>();

  await Promise.all(
    uniqueCityIds.map(async (cityId) => {
      const shardRef = db
        .collection('geoChapterSummaries')
        .doc(cityId)
        .collection('shards')
        .doc(`shard_${shardIdx}`);
      const snap = await tx.get(shardRef);
      const data = snap.exists ? snap.data() : undefined;
      const rawCount = data?.count;
      const rawMentor = data?.mentorCount;

      stateMap.set(cityId, {
        cityId,
        shardIndex: shardIdx,
        count: typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount > 0
          ? Math.floor(rawCount)
          : 0,
        mentorCount:
          typeof rawMentor === 'number' && Number.isFinite(rawMentor) && rawMentor > 0
            ? Math.floor(rawMentor)
            : 0,
      });
    })
  );

  return stateMap;
}

/**
 * Applies shard count & mentorCount deltas strictly to the caller's deterministic shard
 * documents inside the transaction, eliminating shared hot writes on `geoChapterSummaries/{cityId}`.
 */
export function applyUserShardTransitionsInTransaction(
  tx: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  shardStateMap: Map<string, SingleShardState>,
  transitions: readonly CityShardDelta[],
  now: FieldValue
): void {
  for (const transition of transitions) {
    if (transition.delta === 0 && transition.mentorDelta === 0) continue;
    const shardState = shardStateMap.get(transition.cityId);
    if (!shardState) continue;

    const nextCount = Math.max(0, shardState.count + transition.delta);
    const nextMentorCount = Math.max(
      0,
      Math.min(nextCount, shardState.mentorCount + transition.mentorDelta)
    );
    shardState.count = nextCount;
    shardState.mentorCount = nextMentorCount;

    const shardRef = db
      .collection('geoChapterSummaries')
      .doc(transition.cityId)
      .collection('shards')
      .doc(`shard_${shardState.shardIndex}`);

    tx.set(
      shardRef,
      {
        cityId: transition.cityId,
        shardIndex: shardState.shardIndex,
        count: nextCount,
        mentorCount: nextMentorCount,
        updatedAt: now,
      },
      { merge: true }
    );
  }
}

/**
 * Idempotently recomputes a city's anonymized parent summary (`geoChapterSummaries/{cityId}`)
 * strictly by reading all 4 shard snapshots inside a dedicated transaction. Safe against out-of-order
 * triggers, duplicate events, and retries.
 */
export async function syncGeoChapterSummaryFromShards(
  db: admin.firestore.Firestore,
  cityId: string,
  catalogOverride?: ServerGeoCityEntry
): Promise<{ eligibleAlumniCount: number; eligibleMentorCount: number; visible: boolean }> {
  const normalizedCityId = cityId.trim();
  const catalog = catalogOverride ?? findCatalogCityById(normalizedCityId);

  return db.runTransaction(async (tx) => {
    const summaryRef = db.collection('geoChapterSummaries').doc(normalizedCityId);
    const shardRefs = Array.from({ length: CITY_SHARD_COUNT }, (_, idx) =>
      summaryRef.collection('shards').doc(`shard_${idx}`)
    );

    const [summarySnap, ...shardSnaps] = await Promise.all([
      tx.get(summaryRef),
      ...shardRefs.map((ref) => tx.get(ref)),
    ]);

    let eligibleAlumniCount = 0;
    let eligibleMentorCount = 0;
    for (const snap of shardSnaps) {
      if (!snap.exists) continue;
      const data = snap.data();
      const c =
        typeof data?.count === 'number' && Number.isFinite(data.count) && data.count > 0
          ? Math.floor(data.count)
          : 0;
      const m =
        typeof data?.mentorCount === 'number' &&
        Number.isFinite(data.mentorCount) &&
        data.mentorCount > 0
          ? Math.floor(data.mentorCount)
          : 0;
      eligibleAlumniCount += c;
      eligibleMentorCount += Math.min(c, m);
    }

    const visible = eligibleAlumniCount >= MAP_ANONYMITY_THRESHOLD;
    const now = FieldValue.serverTimestamp();

    if (catalog) {
      tx.set(
        summaryRef,
        {
          summaryId: catalog.cityId,
          level: 'city',
          countryCode: catalog.countryCode,
          countryName: catalog.countryName,
          regionCode: catalog.regionCode,
          regionName: catalog.regionName,
          cityId: catalog.cityId,
          cityName: catalog.cityName,
          coarseGeoCell: catalog.coarseGeoCell,
          approxLat: catalog.approxLat,
          approxLng: catalog.approxLng,
          shardCount: CITY_SHARD_COUNT,
          eligibleAlumniCount,
          eligibleMentorCount,
          visible,
          displayMode: visible ? 'city_cluster' : 'suppressed',
          schemaVersion: LOCATION_SCHEMA_VERSION,
          updatedAt: now,
        },
        { merge: true }
      );
    } else if (summarySnap.exists) {
      tx.update(summaryRef, {
        eligibleAlumniCount,
        eligibleMentorCount,
        visible,
        displayMode: visible ? 'city_cluster' : 'suppressed',
        updatedAt: now,
      });
    }

    return { eligibleAlumniCount, eligibleMentorCount, visible };
  });
}

/**
 * Revokes an account's location sharing & geographic discoverability atomically inside
 * account-lifecycle transactions (deactivation, rejection, role removal, profile deactivation).
 * Writes only to the user's shard and `userLocations/{uid}` — no hot summary write.
 */
export function applyRevokeUserLocationInTransaction(params: {
  tx: admin.firestore.Transaction;
  db: admin.firestore.Firestore;
  uid: string;
  locSnap: admin.firestore.DocumentSnapshot<admin.firestore.DocumentData>;
  shardStateMap: Map<string, SingleShardState>;
  revokedReason:
    | 'user_disabled'
    | 'account_deactivated'
    | 'verification_rejected'
    | 'role_changed'
    | 'profile_inactive';
  now: FieldValue;
}): boolean {
  const { tx, db, uid, locSnap, shardStateMap, revokedReason, now } = params;
  if (!locSnap.exists) return false;

  const data = locSnap.data() ?? {};
  const wasActive =
    data.eligible === true || data.sharingEnabled === true || data.countedInSummary === true;
  if (!wasActive) {
    return false;
  }

  const counted = extractCountedStateFromUserLocation(locSnap);
  if (counted.cityId) {
    applyUserShardTransitionsInTransaction(
      tx,
      db,
      shardStateMap,
      [
        {
          cityId: counted.cityId,
          delta: -1,
          mentorDelta: counted.countedAsMentor ? -1 : 0,
        },
      ],
      now
    );
  }

  tx.set(
    db.collection('userLocations').doc(uid),
    {
      eligible: false,
      sharingEnabled: false,
      countedInSummary: false,
      countedAsMentor: false,
      consentAcceptedAt: null,
      revokedReason,
      updatedAt: now,
    },
    { merge: true }
  );

  return true;
}
