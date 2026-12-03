import { HttpsError } from 'firebase-functions/v2/https';
import {
  MAP_ANONYMITY_THRESHOLD,
  SERVER_LOCATION_CATALOG,
  ServerGeoCityEntry,
  findCatalogCityById,
} from './locationCatalog';
import {
  CompactCityTallyRow,
  DiscoveryCursorStore,
  MAP_CURSOR_TTL_MS,
  MAP_CURSOR_VERSION,
  NormalizedMapFilterScope,
  OpaqueMapCursorRecord,
  computeDiscoveryFilterSignature,
  generateOpaqueCursorToken,
  validateOpaqueCursorTokenFormat,
  validateServerCursorRecord,
} from './mapCursor';

export const DEFAULT_DISCOVERY_SCAN_BATCH_SIZE = 100;
export const DEFAULT_MAX_DISCOVERY_SCAN_PER_CALL = 300;

export interface RawMapDiscoveryInput {
  countryCode?: string;
  regionCode?: string;
  cityId?: string;
  pageSize?: number;
  cursor?: string;
  includeMyLocation?: boolean;
}

export interface CityAggregateTally {
  catalog: ServerGeoCityEntry;
  alumniCount: number;
  mentorCount: number;
}

export interface MapDiscoveryCluster {
  clusterId: string;
  level: 'city' | 'region' | 'country';
  label: string;
  countryCode: string;
  countryName: string;
  regionCode?: string;
  regionName?: string;
  cityId?: string;
  cityName?: string;
  approxLat: number;
  approxLng: number;
  coarseGeoCell: string;
  alumniCount: number;
  mentorCount: number;
}

export interface ScannedLocationRecord {
  uid: string;
  displayName: string;
  cityId: string;
  isMentor: boolean;
}

export type PaginatedLocationScanner = (params: {
  startAfter: { displayName: string; uid: string } | null;
  limit: number;
}) => Promise<ScannedLocationRecord[]>;

export function validateAndNormalizeDiscoveryFilters(
  input: RawMapDiscoveryInput
): NormalizedMapFilterScope {
  const rawCountry = input.countryCode && input.countryCode !== 'All' ? input.countryCode.trim() : null;
  const rawRegion = input.regionCode && input.regionCode !== 'All' ? input.regionCode.trim() : null;
  const rawCity = input.cityId && input.cityId !== 'All' ? input.cityId.trim() : null;
  const pageSize =
    typeof input.pageSize === 'number' && Number.isInteger(input.pageSize)
      ? Math.max(1, Math.min(30, input.pageSize))
      : 25;

  if (rawCity) {
    const cityEntry = findCatalogCityById(rawCity);
    if (!cityEntry) {
      throw new HttpsError('invalid-argument', 'Selected city is not in the approved catalog.');
    }
    if (rawCountry && cityEntry.countryCode !== rawCountry) {
      throw new HttpsError('invalid-argument', 'City does not belong to selected country.');
    }
    if (rawRegion && cityEntry.regionCode !== rawRegion) {
      throw new HttpsError('invalid-argument', 'City does not belong to selected region.');
    }
    return {
      countryCode: cityEntry.countryCode,
      regionCode: cityEntry.regionCode,
      cityId: cityEntry.cityId,
      pageSize,
    };
  }

  if (rawRegion) {
    const matches = SERVER_LOCATION_CATALOG.filter(
      (entry) =>
        entry.regionCode === rawRegion && (!rawCountry || entry.countryCode === rawCountry)
    );
    if (matches.length === 0) {
      throw new HttpsError('invalid-argument', 'Selected region is not in the approved catalog.');
    }
    return {
      countryCode: matches[0].countryCode,
      regionCode: matches[0].regionCode,
      cityId: null,
      pageSize,
    };
  }

  if (rawCountry) {
    const exists = SERVER_LOCATION_CATALOG.some((entry) => entry.countryCode === rawCountry);
    if (!exists) {
      throw new HttpsError('invalid-argument', 'Selected country is not in the approved catalog.');
    }
    return {
      countryCode: rawCountry,
      regionCode: null,
      cityId: null,
      pageSize,
    };
  }

  return {
    countryCode: null,
    regionCode: null,
    cityId: null,
    pageSize,
  };
}

/**
 * Computes canonical geographic aggregates across the complete opted-in set:
 * city (>= 5) -> region (>= 5) -> country (>= 5), silently dropping remaining < 5 cohorts
 * with zero suppressed-count exposure.
 */
export function computeCanonicalClusters(
  cityTallies: Map<string, CityAggregateTally>,
  threshold: number = MAP_ANONYMITY_THRESHOLD
): MapDiscoveryCluster[] {
  const clusters: MapDiscoveryCluster[] = [];
  const undisclosedByRegion = new Map<string, CityAggregateTally[]>();

  for (const tally of cityTallies.values()) {
    const sample = tally.catalog;
    if (tally.alumniCount >= threshold) {
      clusters.push({
        clusterId: `city:${sample.cityId}`,
        level: 'city',
        label: `${sample.cityName}, ${sample.countryCode}`,
        countryCode: sample.countryCode,
        countryName: sample.countryName,
        regionCode: sample.regionCode,
        regionName: sample.regionName,
        cityId: sample.cityId,
        cityName: sample.cityName,
        approxLat: sample.approxLat,
        approxLng: sample.approxLng,
        coarseGeoCell: sample.coarseGeoCell,
        alumniCount: tally.alumniCount,
        mentorCount: tally.mentorCount,
      });
    } else if (tally.alumniCount > 0) {
      const list = undisclosedByRegion.get(sample.regionCode) ?? [];
      list.push(tally);
      undisclosedByRegion.set(sample.regionCode, list);
    }
  }

  const undisclosedByCountry = new Map<string, CityAggregateTally[]>();

  for (const [regionCode, tallies] of undisclosedByRegion.entries()) {
    const sample = tallies[0].catalog;
    const totalAlumni = tallies.reduce((sum, item) => sum + item.alumniCount, 0);
    const totalMentors = tallies.reduce((sum, item) => sum + item.mentorCount, 0);

    if (totalAlumni >= threshold) {
      clusters.push({
        clusterId: `region:${regionCode}`,
        level: 'region',
        label: `${sample.regionName}, ${sample.countryName}`,
        countryCode: sample.countryCode,
        countryName: sample.countryName,
        regionCode: sample.regionCode,
        regionName: sample.regionName,
        approxLat: sample.regionApproxLat,
        approxLng: sample.regionApproxLng,
        coarseGeoCell: `${sample.regionApproxLat.toFixed(1)}_${sample.regionApproxLng.toFixed(1)}`,
        alumniCount: totalAlumni,
        mentorCount: totalMentors,
      });
    } else {
      const cList = undisclosedByCountry.get(sample.countryCode) ?? [];
      cList.push(...tallies);
      undisclosedByCountry.set(sample.countryCode, cList);
    }
  }

  for (const [countryCode, tallies] of undisclosedByCountry.entries()) {
    const sample = tallies[0].catalog;
    const totalAlumni = tallies.reduce((sum, item) => sum + item.alumniCount, 0);
    const totalMentors = tallies.reduce((sum, item) => sum + item.mentorCount, 0);

    if (totalAlumni >= threshold) {
      clusters.push({
        clusterId: `country:${countryCode}`,
        level: 'country',
        label: sample.countryName,
        countryCode: sample.countryCode,
        countryName: sample.countryName,
        approxLat: sample.countryApproxLat,
        approxLng: sample.countryApproxLng,
        coarseGeoCell: `${sample.countryApproxLat.toFixed(1)}_${sample.countryApproxLng.toFixed(1)}`,
        alumniCount: totalAlumni,
        mentorCount: totalMentors,
      });
    }
  }

  clusters.sort((a, b) => b.alumniCount - a.alumniCount || a.label.localeCompare(b.label));
  return clusters;
}

/**
 * Applies geographic display scope strictly AFTER global anonymity clustering so no filter
 * combination can alter cluster boundaries or leak sub-threshold cohort membership.
 */
export function filterCanonicalClusters(
  canonicalClusters: readonly MapDiscoveryCluster[],
  scope: NormalizedMapFilterScope
): MapDiscoveryCluster[] {
  return canonicalClusters.filter((cluster) => {
    if (scope.countryCode && cluster.countryCode !== scope.countryCode) {
      return false;
    }
    if (scope.regionCode) {
      if (cluster.level === 'country') {
        return false;
      }
      if (cluster.regionCode !== scope.regionCode) {
        return false;
      }
    }
    if (scope.cityId) {
      if (cluster.level !== 'city' || cluster.cityId !== scope.cityId) {
        return false;
      }
    }
    return true;
  });
}

function hydrateTalliesFromServerRows(
  rows: ReadonlyArray<CompactCityTallyRow>
): Map<string, CityAggregateTally> {
  const map = new Map<string, CityAggregateTally>();
  for (const row of rows) {
    const catalog = findCatalogCityById(row.cityId);
    if (!catalog) continue;
    map.set(row.cityId, {
      catalog,
      alumniCount: row.alumniCount,
      mentorCount: row.mentorCount,
    });
  }
  return map;
}

function serializeTalliesForServerCursor(
  tallies: Map<string, CityAggregateTally>
): CompactCityTallyRow[] {
  return Array.from(tallies.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([cityId, val]) => ({
      cityId,
      alumniCount: val.alumniCount,
      mentorCount: val.mentorCount,
    }));
}

export async function runPaginatedClusterDiscovery(params: {
  callerUid: string;
  input: RawMapDiscoveryInput;
  scanPage: PaginatedLocationScanner;
  cursorStore: DiscoveryCursorStore;
  batchSize?: number;
  maxScanPerCall?: number;
  nowMs?: number;
}): Promise<{
  clusters: MapDiscoveryCluster[];
  isComplete: boolean;
  hasMore: boolean;
  nextCursor: string | null;
  anonymityThreshold: number;
}> {
  const scope = validateAndNormalizeDiscoveryFilters(params.input);
  const filterSig = computeDiscoveryFilterSignature(scope);
  const nowMs = params.nowMs ?? Date.now();
  const batchSize = Math.max(1, params.batchSize ?? DEFAULT_DISCOVERY_SCAN_BATCH_SIZE);
  const maxScanPerCall = Math.max(batchSize, params.maxScanPerCall ?? DEFAULT_MAX_DISCOVERY_SCAN_PER_CALL);

  let consumedTokenId: string | null = null;
  let serverCursor: OpaqueMapCursorRecord | null = null;

  if (params.input.cursor) {
    const tokenId = validateOpaqueCursorTokenFormat(params.input.cursor);
    const loaded = await params.cursorStore.get(tokenId);
    try {
      serverCursor = validateServerCursorRecord({
        record: loaded,
        tokenId,
        callerUid: params.callerUid,
        expectedFilterSignature: filterSig,
        expectedPageSize: scope.pageSize,
        nowMs,
      });
    } catch (err) {
      if (loaded && loaded.ownerUid === params.callerUid && nowMs > loaded.expiresAtMs) {
        await params.cursorStore.delete(tokenId).catch(() => undefined);
      }
      throw err;
    }
    consumedTokenId = tokenId;
  }

  const cityTallies = serverCursor
    ? hydrateTalliesFromServerRows(serverCursor.cc)
    : new Map<string, CityAggregateTally>();

  let lastCursorPoint: { displayName: string; uid: string } | null =
    serverCursor && !serverCursor.eof
      ? { displayName: serverCursor.ld, uid: serverCursor.lu }
      : null;

  let scanReachedEof = Boolean(serverCursor?.eof);
  let docsScannedThisCall = 0;

  while (!scanReachedEof && docsScannedThisCall < maxScanPerCall) {
    const remaining = maxScanPerCall - docsScannedThisCall;
    const takeLimit = Math.min(batchSize, remaining);
    const rows = await params.scanPage({
      startAfter: lastCursorPoint,
      limit: takeLimit + 1,
    });

    const hasMoreAfterBatch = rows.length > takeLimit;
    const batch = hasMoreAfterBatch ? rows.slice(0, takeLimit) : rows;

    for (const row of batch) {
      const catalog = findCatalogCityById(row.cityId);
      if (!catalog) continue;
      const prev = cityTallies.get(catalog.cityId);
      if (prev) {
        prev.alumniCount += 1;
        if (row.isMentor) prev.mentorCount += 1;
      } else {
        cityTallies.set(catalog.cityId, {
          catalog,
          alumniCount: 1,
          mentorCount: row.isMentor ? 1 : 0,
        });
      }
      lastCursorPoint = {
        displayName: row.displayName,
        uid: row.uid,
      };
    }

    docsScannedThisCall += batch.length;

    if (!hasMoreAfterBatch) {
      scanReachedEof = true;
    } else if (docsScannedThisCall >= maxScanPerCall && lastCursorPoint) {
      const nextToken = generateOpaqueCursorToken();
      await params.cursorStore.save({
        v: MAP_CURSOR_VERSION,
        tokenId: nextToken,
        ownerUid: params.callerUid,
        fs: filterSig,
        pageSize: scope.pageSize,
        ld: lastCursorPoint.displayName,
        lu: lastCursorPoint.uid,
        cc: serializeTalliesForServerCursor(cityTallies),
        eof: false,
        co: 0,
        createdAtMs: nowMs,
        expiresAtMs: nowMs + MAP_CURSOR_TTL_MS,
      });

      if (consumedTokenId) {
        await params.cursorStore.delete(consumedTokenId).catch(() => undefined);
      }

      // Never disclose partial clusters or internal state while population scan is incomplete
      return {
        clusters: [],
        isComplete: false,
        hasMore: true,
        nextCursor: nextToken,
        anonymityThreshold: MAP_ANONYMITY_THRESHOLD,
      };
    }
  }

  const canonical = computeCanonicalClusters(cityTallies, MAP_ANONYMITY_THRESHOLD);
  const scoped = filterCanonicalClusters(canonical, scope);

  const offset = serverCursor?.eof ? serverCursor.co : 0;
  if (offset > scoped.length) {
    throw new HttpsError('invalid-argument', 'Pagination cursor offset is out of range.');
  }

  const pageClusters = scoped.slice(offset, offset + scope.pageSize);
  const nextOffset = offset + pageClusters.length;
  const hasMoreClusters = nextOffset < scoped.length;

  let nextCursor: string | null = null;
  if (hasMoreClusters) {
    const nextToken = generateOpaqueCursorToken();
    await params.cursorStore.save({
      v: MAP_CURSOR_VERSION,
      tokenId: nextToken,
      ownerUid: params.callerUid,
      fs: filterSig,
      pageSize: scope.pageSize,
      ld: '',
      lu: '',
      cc: serializeTalliesForServerCursor(cityTallies),
      eof: true,
      co: nextOffset,
      createdAtMs: nowMs,
      expiresAtMs: nowMs + MAP_CURSOR_TTL_MS,
    });
    nextCursor = nextToken;
  }

  // Delete consumed cursor only after replacement cursor / final result succeeds safely
  if (consumedTokenId) {
    await params.cursorStore.delete(consumedTokenId).catch(() => undefined);
  }

  return {
    clusters: pageClusters,
    isComplete: true,
    hasMore: hasMoreClusters,
    nextCursor,
    anonymityThreshold: MAP_ANONYMITY_THRESHOLD,
  };
}
