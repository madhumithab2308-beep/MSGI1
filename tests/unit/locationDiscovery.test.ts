import { describe, expect, it } from 'vitest';
import type * as admin from 'firebase-admin';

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
  DiscoveryCursorStore,
  OpaqueMapCursorRecord,
  computeDiscoveryFilterSignature,
  generateOpaqueCursorToken,
  validateServerCursorRecord,
} from '../../functions/src/shared/mapCursor';
import {
  enableAlumniLocationSharingSchema,
  getAlumniMapDiscoverySchema,
  updateAlumniLocationSchema,
} from '../../functions/src/validation';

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

function createMemoryCursorStore() {
  const backing = new Map<string, OpaqueMapCursorRecord>();
  const store: DiscoveryCursorStore = {
    get: async (tokenId) => {
      const rec = backing.get(tokenId);
      return rec ? structuredClone(rec) : null;
    },
    save: async (record) => {
      backing.set(record.tokenId, structuredClone(record));
    },
    delete: async (tokenId) => {
      backing.delete(tokenId);
    },
  };
  return { store, backing };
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

function assertOpaqueTokenConfidentiality(
  token: string,
  forbiddenSubstrings: readonly string[]
): void {
  expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(token).not.toContain('.');

  const rawBytes = Buffer.from(token.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  expect(rawBytes.length).toBe(32);

  const decodedUtf8 = rawBytes.toString('utf8');
  expect(() => JSON.parse(decodedUtf8)).toThrow();
  expect(() => JSON.parse(token)).toThrow();

  for (const forbidden of forbiddenSubstrings) {
    if (!forbidden) continue;
    expect(token).not.toContain(forbidden);
    expect(decodedUtf8).not.toContain(forbidden);
  }
}

describe('Phase 3.1.3 Opaque Server-Side Cursors, Privacy, Pagination & Sharded Aggregation', () => {
  it('validates server location catalog precision and strict Zod schemas', () => {
    expect(SERVER_LOCATION_CATALOG.length).toBeGreaterThan(0);
    for (const serverItem of SERVER_LOCATION_CATALOG) {
      expect(serverItem.countryCode.length).toBeGreaterThanOrEqual(2);
      expect(serverItem.regionCode.length).toBeGreaterThanOrEqual(2);
      expect(serverItem.cityId.length).toBeGreaterThanOrEqual(2);
      expect(serverItem.cityName.length).toBeGreaterThanOrEqual(2);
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

    // Reject attribute filters & legacy JSON/dotted cursor formats
    for (const unsafePayload of [
      { company: 'Zoho' },
      { departmentId: 'CSE' },
      { graduationYear: 2022 },
      { branchCode: 'MSEC' },
      { onlyMentors: true },
      { batchId: 'MSEC-2018-2022' },
      { industry: 'Software' },
      { cursorUid: 'alum-1' },
      { cursor: 'eyJ2IjoxfQ.abcdef0123456789' },
      { cursor: 'too-short' },
    ]) {
      expect(getAlumniMapDiscoverySchema.safeParse(unsafePayload).success).toBe(false);
    }

    const validOpaque = generateOpaqueCursorToken();
    expect(getAlumniMapDiscoverySchema.safeParse({ cursor: validOpaque }).success).toBe(true);
  });

  it('satisfies the 20-case geographic privacy matrix and never leaks state inside nextCursor tokens', async () => {
    const makeRecords = (cityId: string, count: number, prefix: string): ScannedLocationRecord[] =>
      Array.from({ length: count }, (_, idx) => ({
        uid: `${prefix}-${idx + 1}`,
        displayName: `Alumnus ${prefix} ${idx + 1}`,
        cityId,
        isMentor: idx === 0,
      }));

    const { store: cursorStore, backing } = createMemoryCursorStore();

    const baselineEmpty = await runPaginatedClusterDiscovery({
      callerUid: 'stu-1',
      input: { cityId: 'in-tn-chennai' },
      scanPage: makeMemoryScanner([]),
      cursorStore,
    });
    expect(baselineEmpty).toEqual({
      clusters: [],
      isComplete: true,
      hasMore: false,
      nextCursor: null,
      anonymityThreshold: MAP_ANONYMITY_THRESHOLD,
    });

    for (const subCount of [1, 2, 3, 4]) {
      const subRes = await runPaginatedClusterDiscovery({
        callerUid: 'stu-1',
        input: { cityId: 'in-tn-chennai' },
        scanPage: makeMemoryScanner(makeRecords('in-tn-chennai', subCount, 'sub')),
        cursorStore,
      });
      expect(subRes).toEqual(baselineEmpty);
    }

    const cohort = [
      ...makeRecords('in-tn-chennai', 5, 'ch'),
      ...makeRecords('in-mh-mumbai', 5, 'mb'),
      { uid: 'secret-uid-bg', displayName: 'Secret Bengaluru Alum', cityId: 'in-ka-bengaluru', isMentor: true },
    ];
    const scanner = makeMemoryScanner(cohort);

    // Reproduce former P1 exploit: pageSize: 1 across 2 disclosed clusters + 1 secret sub-threshold city
    const page1 = await runPaginatedClusterDiscovery({
      callerUid: 'stu-1',
      input: { pageSize: 1 },
      scanPage: scanner,
      cursorStore,
    });
    expect(page1.isComplete).toBe(true);
    expect(page1.clusters).toHaveLength(1);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).toBeTruthy();

    // Critical Confidentiality Assertion: token contains ZERO city IDs, UIDs, names, counts, or JSON!
    assertOpaqueTokenConfidentiality(page1.nextCursor!, [
      'in-ka-bengaluru',
      'in-tn-chennai',
      'in-mh-mumbai',
      'secret-uid-bg',
      'Secret Bengaluru',
      'stu-1',
      'alumniCount',
      'mentorCount',
    ]);
    expect(backing.get(page1.nextCursor!)?.ownerUid).toBe('stu-1');

    // Cross-UID caller cannot use stu-1's cursor
    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'stu-attacker',
        input: { pageSize: 1, cursor: page1.nextCursor! },
        scanPage: scanner,
        cursorStore,
      })
    ).rejects.toThrow(/does not belong/i);

    // Cross-pageSize and cross-filter reuse rejected
    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'stu-1',
        input: { pageSize: 2, cursor: page1.nextCursor! },
        scanPage: scanner,
        cursorStore,
      })
    ).rejects.toThrow(/active geographic filters/i);

    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'stu-1',
        input: { pageSize: 1, countryCode: 'US', cursor: page1.nextCursor! },
        scanPage: scanner,
        cursorStore,
      })
    ).rejects.toThrow(/active geographic filters/i);

    // Authorized continuation succeeds and cleans up consumed server cursor
    const page2 = await runPaginatedClusterDiscovery({
      callerUid: 'stu-1',
      input: { pageSize: 1, cursor: page1.nextCursor! },
      scanPage: scanner,
      cursorStore,
    });
    expect(page2.clusters).toHaveLength(1);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
    expect(backing.has(page1.nextCursor!)).toBe(false);
  });

  it('validates cursor integrity, expiry, retry preservation, deleted cursor docs, and >300 doc pagination with duplicate names', async () => {
    // 320 records including duplicate displayNames across multiple city clusters
    const largeCohort: ScannedLocationRecord[] = [
      { uid: 'dup-3', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: true },
      { uid: 'dup-1', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: false },
      { uid: 'dup-2', displayName: 'Alice Sharma', cityId: 'in-tn-chennai', isMentor: false },
      ...Array.from({ length: 315 }, (_, idx) => ({
        uid: `bulk-${String(idx).padStart(3, '0')}`,
        displayName: `Member ${String(idx).padStart(3, '0')}`,
        cityId: idx < 200 ? 'in-tn-chennai' : 'in-ka-bengaluru',
        isMentor: idx % 10 === 0,
      })),
      { uid: 'small-pune', displayName: 'Zara Pune', cityId: 'in-mh-pune', isMentor: true },
    ];
    const { store: cursorStore, backing } = createMemoryCursorStore();
    const t0 = 1_700_000_000_000;

    // Call 1 scans 300 docs (default maxScanPerCall = 300) -> must withhold clusters and issue 256-bit opaque token
    const p1 = await runPaginatedClusterDiscovery({
      callerUid: 'alum-reader',
      input: { pageSize: 25 },
      scanPage: makeMemoryScanner(largeCohort),
      cursorStore,
      nowMs: t0,
    });
    expect(p1.isComplete).toBe(false);
    expect(p1.hasMore).toBe(true);
    expect(p1.clusters).toEqual([]);
    expect(p1.nextCursor).toBeTruthy();

    assertOpaqueTokenConfidentiality(p1.nextCursor!, [
      'Alice Sharma',
      'Zara Pune',
      'in-tn-chennai',
      'in-mh-pune',
      'bulk-',
      'alum-reader',
    ]);

    // Expired token rejected loudly
    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'alum-reader',
        input: { pageSize: 25, cursor: p1.nextCursor! },
        scanPage: makeMemoryScanner(largeCohort),
        cursorStore,
        nowMs: t0 + 16 * 60 * 1000,
      })
    ).rejects.toThrow(/expired/i);

    // Re-seed valid cursor & test retry safety: if scanPage fails mid-continuation, cursor remains valid for retry!
    const p1Fresh = await runPaginatedClusterDiscovery({
      callerUid: 'alum-reader',
      input: { pageSize: 25 },
      scanPage: makeMemoryScanner(largeCohort),
      cursorStore,
      nowMs: t0,
    });
    const token1 = p1Fresh.nextCursor!;

    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'alum-reader',
        input: { pageSize: 25, cursor: token1 },
        scanPage: async () => {
          throw new Error('Transient Firestore timeout');
        },
        cursorStore,
        nowMs: t0 + 1000,
      })
    ).rejects.toThrow(/Transient Firestore timeout/i);
    // Token was NOT deleted on failed attempt!
    expect(backing.has(token1)).toBe(true);

    // Retry succeeds even if a boundary record (`bulk-296`) is removed mid-pagination!
    const p2 = await runPaginatedClusterDiscovery({
      callerUid: 'alum-reader',
      input: { pageSize: 25, cursor: token1 },
      scanPage: makeMemoryScanner(largeCohort.filter((r) => r.uid !== 'bulk-296')),
      cursorStore,
      nowMs: t0 + 2000,
    });
    expect(p2.isComplete).toBe(true);
    expect(p2.hasMore).toBe(false);
    expect(p2.nextCursor).toBeNull();
    expect(backing.has(token1)).toBe(false);

    // Verify exact complete counts (203 Chennai, 115 Bengaluru, Pune=1 suppressed!)
    expect(p2.clusters.map((c) => `${c.cityId}:${c.alumniCount}`)).toEqual([
      'in-tn-chennai:203',
      'in-ka-bengaluru:115',
    ]);

    // Using already-consumed / deleted token fails safely; tampered/unknown tokens fail safely
    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'alum-reader',
        input: { pageSize: 25, cursor: token1 },
        scanPage: makeMemoryScanner(largeCohort),
        cursorStore,
        nowMs: t0 + 3000,
      })
    ).rejects.toThrow(/Invalid, expired, or unknown/i);

    await expect(
      runPaginatedClusterDiscovery({
        callerUid: 'alum-reader',
        input: { pageSize: 25, cursor: generateOpaqueCursorToken() },
        scanPage: makeMemoryScanner(largeCohort),
        cursorStore,
      })
    ).rejects.toThrow(/Invalid, expired, or unknown/i);

    // Corrupted internal server cursor record fails safely
    const sig = computeDiscoveryFilterSignature({
      countryCode: null,
      regionCode: null,
      cityId: null,
      pageSize: 25,
    });
    expect(() =>
      validateServerCursorRecord({
        record: {
          v: 1,
          tokenId: 'tok_0123456789abcdef0123456789abcdef',
          ownerUid: 'alum-reader',
          fs: sig,
          pageSize: 25,
          ld: 'Alice',
          lu: '', // missing tie-breaker on eof:false!
          cc: [],
          eof: false,
          co: 0,
          createdAtMs: t0,
          expiresAtMs: t0 + 60_000,
        },
        tokenId: 'tok_0123456789abcdef0123456789abcdef',
        callerUid: 'alum-reader',
        expectedFilterSignature: sig,
        expectedPageSize: 25,
        nowMs: t0,
      })
    ).toThrow(/Incomplete pagination cursor boundary/i);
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

    expect(await syncGeoChapterSummaryFromShards(harness.db, chennai.cityId, chennai)).toEqual({
      eligibleAlumniCount: 5,
      eligibleMentorCount: 1,
      visible: true,
    });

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
  });
});
