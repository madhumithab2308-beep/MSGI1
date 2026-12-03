import { describe, expect, it } from 'vitest';
import type * as admin from 'firebase-admin';

import { LOCATION_CATALOG_CITIES } from '../../src/data/locationCatalog';
import {
  CITY_SHARD_COUNT,
  MAP_ANONYMITY_THRESHOLD,
  SERVER_LOCATION_CATALOG,
  findCatalogCityById,
  resolveCatalogLocation,
} from '../../functions/src/shared/locationCatalog';
import {
  applyRevokeUserLocationInTransaction,
  applyUserShardTransitionsInTransaction,
  getShardIndexForUid,
  readUserShardsInTransaction,
  syncGeoChapterSummaryFromShards,
} from '../../functions/src/shared/locationAggregation';
import {
  ScannedLocationRecord,
  runPaginatedClusterDiscovery,
} from '../../functions/src/shared/locationDiscoveryCore';
import {
  computeDiscoveryFilterSignature,
  signMapCursor,
  verifyMapCursor,
} from '../../functions/src/shared/mapCursor';
import {
  enableAlumniLocationSharingSchema,
  getAlumniMapDiscoverySchema,
  updateAlumniLocationSchema,
} from '../../functions/src/validation';

const TEST_HMAC_SECRET = 'unit-test-map-cursor-hmac-secret-2026';

function createFakeAggregationHarness(initial: Record<string, Record<string, unknown>> = {}) {
  const store = new Map<string, Record<string, unknown>>(
    Object.entries(initial).map(([k, v]) => [k, { ...v }])
  );
  const reads: string[] = [];
  const writes: string[] = [];

  const makeRef = (path: string): admin.firestore.DocumentReference =>
    ({
      path,
      id: path.split('/').pop() ?? '',
      collection: (sub: string) => ({
        doc: (subId: string) => makeRef(`${path}/${sub}/${subId}`),
      }),
    }) as unknown as admin.firestore.DocumentReference;

  const makeTx = () => {
    const tx = {
      get: async (ref: admin.firestore.DocumentReference) => {
        reads.push(ref.path);
        const data = store.get(ref.path);
        return {
          exists: Boolean(data),
          id: ref.id,
          data: () => (data ? { ...data } : undefined),
        } as unknown as admin.firestore.DocumentSnapshot;
      },
      set: (
        ref: admin.firestore.DocumentReference,
        data: Record<string, unknown>,
        opts?: { merge?: boolean }
      ) => {
        writes.push(ref.path);
        const prev = opts?.merge ? store.get(ref.path) ?? {} : {};
        store.set(ref.path, { ...prev, ...data });
        return tx;
      },
      update: (ref: admin.firestore.DocumentReference, patch: Record<string, unknown>) => {
        writes.push(ref.path);
        const prev = store.get(ref.path) ?? {};
        store.set(ref.path, { ...prev, ...patch });
        return tx;
      },
    } as unknown as admin.firestore.Transaction;
    return tx;
  };

  const db = {
    collection: (name: string) => ({
      doc: (id: string) => makeRef(`${name}/${id}`),
    }),
    runTransaction: async <T>(fn: (tx: admin.firestore.Transaction) => Promise<T>): Promise<T> =>
      fn(makeTx()),
  } as unknown as admin.firestore.Firestore;

  return { store, db, makeRef, makeTx, reads, writes };
}

function makeMemoryScanner(records: ScannedLocationRecord[]) {
  const sorted = [...records].sort((a, b) => {
    const n = a.displayName.localeCompare(b.displayName);
    return n !== 0 ? n : a.uid.localeCompare(b.uid);
  });

  return async ({
    startAfter,
    limit,
  }: {
    startAfter: { displayName: string; uid: string } | null;
    limit: number;
  }) => {
    let startIdx = 0;
    if (startAfter) {
      startIdx = sorted.findIndex((item) => {
        const cmp = item.displayName.localeCompare(startAfter.displayName);
        if (cmp > 0) return true;
        if (cmp === 0 && item.uid.localeCompare(startAfter.uid) > 0) return true;
        return false;
      });
      if (startIdx < 0) return [];
    }
    return sorted.slice(startIdx, startIdx + limit);
  };
}

describe('Phase 3.1.2 Privacy, Pagination, Signed Cursors & Hot-Write-Free Aggregation', () => {
  it('keeps client and server catalogs in parity and rejects attribute-differencing filter schemas', () => {
    expect(SERVER_LOCATION_CATALOG.length).toBe(LOCATION_CATALOG_CITIES.length);
    for (let i = 0; i < LOCATION_CATALOG_CITIES.length; i += 1) {
      const clientItem = LOCATION_CATALOG_CITIES[i];
      const serverItem = SERVER_LOCATION_CATALOG[i];
      expect(serverItem.countryCode).toBe(clientItem.countryCode);
      expect(serverItem.regionCode).toBe(clientItem.regionCode);
      expect(serverItem.cityId).toBe(clientItem.cityId);
      expect(serverItem.cityName).toBe(clientItem.cityName);
      expect(Number(serverItem.approxLat.toFixed(1))).toBe(serverItem.approxLat);
      expect(Number(serverItem.approxLng.toFixed(1))).toBe(serverItem.approxLng);
    }

    expect(
      resolveCatalogLocation({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
      })
    ).toBeTruthy();
    expect(
      resolveCatalogLocation({
        countryCode: 'US',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
      })
    ).toBeNull();
    expect(findCatalogCityById('unknown-city-99')).toBeNull();

    // Location write schemas enforce strict consent and no client coordinates
    expect(
      enableAlumniLocationSharingSchema.safeParse({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: false,
      }).success
    ).toBe(false);
    expect(
      updateAlumniLocationSchema.safeParse({
        countryCode: 'IN',
        regionCode: 'IN-KA',
        cityId: 'in-ka-bengaluru',
        approxLat: 12.9,
      }).success
    ).toBe(false);

    // Discovery schema rejects ALL member-attribute slicing filters & legacy cursorUid (P1 differencing protection)
    for (const unsafePayload of [
      { company: 'Zoho' },
      { departmentId: 'CSE' },
      { graduationYear: 2022 },
      { branchCode: 'MSEC' },
      { onlyMentors: true },
      { batchId: 'MSEC-2018-2022' },
      { industry: 'Software' },
      { cursorUid: 'alum-1' },
      { countryCode: 'IN', company: 'Freshworks' },
    ]) {
      expect(getAlumniMapDiscoverySchema.safeParse(unsafePayload).success).toBe(false);
    }

    expect(
      getAlumniMapDiscoverySchema.safeParse({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        pageSize: 20,
      }).success
    ).toBe(true);
  });

  it('satisfies the 20-case geographic privacy & differencing test matrix without suppressed-count oracles', async () => {
    const makeRecords = (cityId: string, count: number, prefix: string): ScannedLocationRecord[] =>
      Array.from({ length: count }, (_, idx) => ({
        uid: `${prefix}-${idx + 1}`,
        displayName: `Alumnus ${prefix} ${idx + 1}`,
        cityId,
        isMentor: idx === 0,
      }));

    // Cases 1-6: 0, 1, 2, 3, 4, and 5 members in a city produce identical empty response below 5
    const baselineEmpty = await runPaginatedClusterDiscovery({
      input: { cityId: 'in-tn-chennai' },
      scanPage: makeMemoryScanner([]),
      hmacSecret: TEST_HMAC_SECRET,
    });
    expect(baselineEmpty).toEqual({
      clusters: [],
      isComplete: true,
      hasMore: false,
      nextCursor: null,
      anonymityThreshold: MAP_ANONYMITY_THRESHOLD,
    });
    expect(baselineEmpty).not.toHaveProperty('suppressedClusterCount');
    expect(baselineEmpty).not.toHaveProperty('members');
    expect(baselineEmpty).not.toHaveProperty('totalMatchingAlumni');

    for (const subCount of [1, 2, 3, 4]) {
      const subRes = await runPaginatedClusterDiscovery({
        input: { cityId: 'in-tn-chennai' },
        scanPage: makeMemoryScanner(makeRecords('in-tn-chennai', subCount, 'sub')),
        hmacSecret: TEST_HMAC_SECRET,
      });
      // Bit-for-bit indistinguishable from 0 members!
      expect(subRes).toEqual(baselineEmpty);
    }

    const fiveRes = await runPaginatedClusterDiscovery({
      input: { cityId: 'in-tn-chennai' },
      scanPage: makeMemoryScanner(makeRecords('in-tn-chennai', 5, 'five')),
      hmacSecret: TEST_HMAC_SECRET,
    });
    expect(fiveRes.clusters).toHaveLength(1);
    expect(fiveRes.clusters[0].alumniCount).toBe(5);

    // Cases 7-18: Broad vs narrow & roll-up consistency:
    // TN has Chennai (3) + Coimbatore (2) -> region roll-up = 5.
    // KA has Bengaluru (2) -> < 5; MH has Mumbai (3) -> country roll-up (KA + MH) = 5!
    const cohort = [
      ...makeRecords('in-tn-chennai', 3, 'ch'),
      ...makeRecords('in-tn-coimbatore', 2, 'cb'),
      ...makeRecords('in-ka-bengaluru', 2, 'bg'),
      ...makeRecords('in-mh-mumbai', 3, 'mb'),
    ];
    const scanner = makeMemoryScanner(cohort);

    const broad = await runPaginatedClusterDiscovery({
      input: {},
      scanPage: scanner,
      hmacSecret: TEST_HMAC_SECRET,
    });
    expect(broad.clusters.map((c) => `${c.clusterId}:${c.alumniCount}`)).toEqual([
      'country:IN:5',
      'region:IN-TN:5',
    ]);
    // Original city IDs are never attached to rolled-up clusters
    for (const c of broad.clusters) {
      expect(c.cityId).toBeUndefined();
    }

    // Probing sub-threshold cities individually reveals ZERO existence even inside visible region/country!
    for (const smallCity of ['in-tn-chennai', 'in-tn-coimbatore', 'in-ka-bengaluru', 'in-mh-mumbai']) {
      const cityProbe = await runPaginatedClusterDiscovery({
        input: { cityId: smallCity },
        scanPage: scanner,
        hmacSecret: TEST_HMAC_SECRET,
      });
      expect(cityProbe.clusters).toEqual([]);
      expect(cityProbe.hasMore).toBe(false);
    }

    // Different geo filter scope orders yield consistent canonical subsets
    const regionScoped = await runPaginatedClusterDiscovery({
      input: { regionCode: 'IN-TN', countryCode: 'IN' },
      scanPage: scanner,
      hmacSecret: TEST_HMAC_SECRET,
    });
    expect(regionScoped.clusters.map((c) => c.clusterId)).toEqual(['region:IN-TN']);

    // Cases 19-20: Sub-threshold cohort pagination attempt & cross-filter rejection
    const inCompleteSetup = await runPaginatedClusterDiscovery({
      input: { cityId: 'in-ka-bengaluru' },
      scanPage: scanner,
      hmacSecret: TEST_HMAC_SECRET,
      batchSize: 2,
      maxScanPerCall: 4,
    });
    expect(inCompleteSetup.isComplete).toBe(false);
    expect(inCompleteSetup.clusters).toEqual([]); // partial scan never exposes clusters!
    expect(inCompleteSetup.nextCursor).toBeTruthy();

    await expect(
      runPaginatedClusterDiscovery({
        input: { cityId: 'in-tn-chennai', cursor: inCompleteSetup.nextCursor! },
        scanPage: scanner,
        hmacSecret: TEST_HMAC_SECRET,
      })
    ).rejects.toThrow(/active geographic filters/i);
  });

  it('advances deterministically via signed startAfter cursors with duplicate displayNames and rejects tampering', async () => {
    const duplicateRecords: ScannedLocationRecord[] = [
      { uid: 'uid-b', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: true },
      { uid: 'uid-a', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: false },
      { uid: 'uid-d', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: false },
      { uid: 'uid-c', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: false },
      { uid: 'uid-e', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: true },
      { uid: 'uid-f', displayName: 'Bala K', cityId: 'in-tn-chennai', isMentor: false },
    ];
    const scanner = makeMemoryScanner(duplicateRecords);

    // Call 1 scans 3 docs (< 6 total) -> must withhold clusters cleanly and return signed continuation cursor
    const page1 = await runPaginatedClusterDiscovery({
      input: { countryCode: 'IN', pageSize: 10 },
      scanPage: scanner,
      hmacSecret: TEST_HMAC_SECRET,
      batchSize: 2,
      maxScanPerCall: 3,
      nowMs: 1_700_000_000_000,
    });
    expect(page1.isComplete).toBe(false);
    expect(page1.hasMore).toBe(true);
    expect(page1.clusters).toEqual([]);
    expect(page1.nextCursor).toBeTruthy();

    // Tampered cursor & expired cursor & cross-filter cursor rejected loudly (never silent reset!)
    await expect(
      runPaginatedClusterDiscovery({
        input: { countryCode: 'IN', pageSize: 10, cursor: `${page1.nextCursor}tampered` },
        scanPage: scanner,
        hmacSecret: TEST_HMAC_SECRET,
        nowMs: 1_700_000_000_000,
      })
    ).rejects.toThrow(/tampered|Invalid/i);

    await expect(
      runPaginatedClusterDiscovery({
        input: { countryCode: 'IN', pageSize: 10, cursor: page1.nextCursor! },
        scanPage: scanner,
        hmacSecret: TEST_HMAC_SECRET,
        nowMs: 1_700_000_000_000 + 20 * 60 * 1000, // expired
      })
    ).rejects.toThrow(/expired/i);

    // Even if cursor doc (`uid-c`) is later deleted before Call 2, startAfter still advances past uid-c cleanly!
    const remainingScanner = makeMemoryScanner(duplicateRecords.filter((r) => r.uid !== 'uid-c'));
    const page2 = await runPaginatedClusterDiscovery({
      input: { countryCode: 'IN', pageSize: 10, cursor: page1.nextCursor! },
      scanPage: remainingScanner,
      hmacSecret: TEST_HMAC_SECRET,
      batchSize: 2,
      maxScanPerCall: 5,
      nowMs: 1_700_000_001_000,
    });
    expect(page2.isComplete).toBe(true);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
    // Exact count across both pages: 6 total (3 in page1 + 3 after uid-c in page2: uid-d, uid-e, uid-f)
    expect(page2.clusters).toHaveLength(1);
    expect(page2.clusters[0].alumniCount).toBe(6);
    expect(page2.clusters[0].mentorCount).toBe(2);

    // Fail-closed cursor verification when HMAC secret missing
    const sig = computeDiscoveryFilterSignature({
      countryCode: null,
      regionCode: null,
      cityId: null,
      pageSize: 20,
    });
    expect(() =>
      signMapCursor(
        {
          v: 1,
          fs: sig,
          ld: '',
          lu: '',
          cc: [],
          eof: true,
          co: 0,
          exp: Date.now() + 10_000,
        },
        ''
      )
    ).toThrow(/unavailable/i);
    expect(() => verifyMapCursor(page1.nextCursor!, sig, '')).toThrow(/unavailable/i);
  });

  it('writes ONLY the deterministic user shard during transitions (no parent hot-doc reads/writes) and aggregates all 4 shards cleanly', async () => {
    const harness = createFakeAggregationHarness();
    const chennai = findCatalogCityById('in-tn-chennai')!;
    const pune = findCatalogCityById('in-mh-pune')!;

    for (let i = 1; i <= MAP_ANONYMITY_THRESHOLD; i += 1) {
      const uid = `alum-${i}`;
      const shardIdx = getShardIndexForUid(uid);
      expect(shardIdx).toBeGreaterThanOrEqual(0);
      expect(shardIdx).toBeLessThan(CITY_SHARD_COUNT);

      harness.reads.length = 0;
      harness.writes.length = 0;

      const tx = harness.makeTx();
      const map = await readUserShardsInTransaction(tx, harness.db, uid, [chennai.cityId]);
      applyUserShardTransitionsInTransaction(
        tx,
        harness.db,
        map,
        [{ cityId: chennai.cityId, delta: 1, mentorDelta: i === 1 ? 1 : 0 }],
        'NOW' as unknown as admin.firestore.FieldValue
      );

      // Strictly 1 shard read and 1 shard write; parent summary NEVER touched!
      expect(harness.reads).toEqual([`geoChapterSummaries/${chennai.cityId}/shards/shard_${shardIdx}`]);
      expect(harness.writes).toEqual([`geoChapterSummaries/${chennai.cityId}/shards/shard_${shardIdx}`]);

      harness.store.set(`userLocations/${uid}`, {
        uid,
        cityId: chennai.cityId,
        eligible: true,
        sharingEnabled: true,
        countedInSummary: true,
        countedAsMentor: i === 1,
      });
    }

    // Async/trigger materialization reads all 4 shards and populates summary
    const syncedChennai = await syncGeoChapterSummaryFromShards(harness.db, chennai.cityId, chennai);
    expect(syncedChennai).toEqual({
      eligibleAlumniCount: 5,
      eligibleMentorCount: 1,
      visible: true,
    });

    // Move alum-1 (mentor) Chennai -> Pune + verify mentor & alumni shard transitions
    {
      const tx = harness.makeTx();
      const map = await readUserShardsInTransaction(tx, harness.db, 'alum-1', [
        chennai.cityId,
        pune.cityId,
      ]);
      applyUserShardTransitionsInTransaction(
        tx,
        harness.db,
        map,
        [
          { cityId: chennai.cityId, delta: -1, mentorDelta: -1 },
          { cityId: pune.cityId, delta: 1, mentorDelta: 1 },
        ],
        'NOW' as unknown as admin.firestore.FieldValue
      );
    }

    expect(await syncGeoChapterSummaryFromShards(harness.db, chennai.cityId, chennai)).toEqual({
      eligibleAlumniCount: 4,
      eligibleMentorCount: 0,
      visible: false,
    });
    expect(await syncGeoChapterSummaryFromShards(harness.db, pune.cityId, pune)).toEqual({
      eligibleAlumniCount: 1,
      eligibleMentorCount: 1,
      visible: false,
    });

    // Revoke alum-2 cleanly + verify repeated revocation is idempotent & clamps >= 0
    const txRevoke = harness.makeTx();
    const locSnap = await txRevoke.get(harness.makeRef('userLocations/alum-2'));
    const revokeMap = await readUserShardsInTransaction(txRevoke, harness.db, 'alum-2', [
      chennai.cityId,
    ]);
    expect(
      applyRevokeUserLocationInTransaction({
        tx: txRevoke,
        db: harness.db,
        uid: 'alum-2',
        locSnap,
        shardStateMap: revokeMap,
        revokedReason: 'account_deactivated',
        now: 'NOW' as unknown as admin.firestore.FieldValue,
      })
    ).toBe(true);

    expect(await syncGeoChapterSummaryFromShards(harness.db, chennai.cityId, chennai)).toEqual({
      eligibleAlumniCount: 3,
      eligibleMentorCount: 0,
      visible: false,
    });

    const txRepeat = harness.makeTx();
    const repeatLocSnap = await txRepeat.get(harness.makeRef('userLocations/alum-2'));
    const repeatMap = await readUserShardsInTransaction(txRepeat, harness.db, 'alum-2', [
      chennai.cityId,
    ]);
    expect(
      applyRevokeUserLocationInTransaction({
        tx: txRepeat,
        db: harness.db,
        uid: 'alum-2',
        locSnap: repeatLocSnap,
        shardStateMap: repeatMap,
        revokedReason: 'account_deactivated',
        now: 'NOW' as unknown as admin.firestore.FieldValue,
      })
    ).toBe(false);
    expect(await syncGeoChapterSummaryFromShards(harness.db, chennai.cityId, chennai)).toEqual({
      eligibleAlumniCount: 3,
      eligibleMentorCount: 0,
      visible: false,
    });
  });
});
