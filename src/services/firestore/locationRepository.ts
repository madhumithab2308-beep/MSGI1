import { getFirebaseFunctions } from '../../config/firebase';
import { buildStableFilterKey } from './pagination';
import { mapFirestoreError } from './errorUtils';

export interface OwnerLocationSettings {
  sharingEnabled: boolean;
  countryCode: string;
  countryName: string;
  regionCode: string;
  regionName: string;
  cityId: string;
  cityName: string;
  consentPolicyVersion: string;
  consentAcceptedAtMs: number | null;
  lastUpdatedAtMs: number | null;
  revokedReason: string | null;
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

export interface MapDiscoveryFilters {
  countryCode?: string;
  regionCode?: string;
  cityId?: string;
  pageSize?: number;
  cursor?: string;
  includeMyLocation?: boolean;
}

export interface MapDiscoveryResponse {
  myLocation: OwnerLocationSettings | null;
  clusters: MapDiscoveryCluster[];
  isComplete: boolean;
  hasMore: boolean;
  nextCursor: string | null;
  anonymityThreshold: number;
}

export interface EnableLocationInput {
  countryCode: string;
  regionCode: string;
  cityId: string;
  consentAccepted: true;
}

export interface UpdateLocationInput {
  countryCode: string;
  regionCode: string;
  cityId: string;
}

const DISCOVERY_CACHE_TTL_MS = 30_000;

async function callLocationFunction<TInput, TResult>(name: string, payload: TInput): Promise<TResult> {
  const [{ httpsCallable }, functions] = await Promise.all([
    import('firebase/functions'),
    getFirebaseFunctions(),
  ]);
  const callable = httpsCallable<TInput, TResult>(functions, name);
  const response = await callable(payload);
  return response.data;
}

function sanitizePayload(filters: MapDiscoveryFilters): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  if (filters.countryCode && filters.countryCode !== 'All') {
    payload.countryCode = filters.countryCode.trim();
  }
  if (filters.regionCode && filters.regionCode !== 'All') {
    payload.regionCode = filters.regionCode.trim();
  }
  if (filters.cityId && filters.cityId !== 'All') {
    payload.cityId = filters.cityId.trim();
  }
  if (typeof filters.pageSize === 'number' && Number.isFinite(filters.pageSize)) {
    payload.pageSize = Math.max(1, Math.min(30, Math.floor(filters.pageSize)));
  }
  if (filters.cursor?.trim()) {
    payload.cursor = filters.cursor.trim();
  }
  if (typeof filters.includeMyLocation === 'boolean') {
    payload.includeMyLocation = filters.includeMyLocation;
  }
  return payload;
}

export class FirestoreLocationRepository {
  private cache = new Map<string, { data: MapDiscoveryResponse; cachedAt: number }>();
  private cacheEpoch = 0;

  clearCache(): void {
    this.cacheEpoch += 1;
    this.cache.clear();
  }

  async discoverAlumniMap(
    uid: string,
    filters: MapDiscoveryFilters = {},
    options?: { forceRefresh?: boolean }
  ): Promise<MapDiscoveryResponse> {
    const payload = sanitizePayload(filters);
    const isFirstPage = !payload.cursor;
    const cacheKey = `${uid}::${buildStableFilterKey(payload)}`;

    if (isFirstPage && !options?.forceRefresh) {
      const hit = this.cache.get(cacheKey);
      if (hit && Date.now() - hit.cachedAt < DISCOVERY_CACHE_TTL_MS) {
        return hit.data;
      }
    }

    const startEpoch = this.cacheEpoch;
    try {
      const res = await callLocationFunction<Record<string, unknown>, MapDiscoveryResponse>(
        'getAlumniMapDiscovery',
        payload
      );
      if (isFirstPage && res.isComplete && this.cacheEpoch === startEpoch) {
        this.cache.set(cacheKey, { data: res, cachedAt: Date.now() });
      }
      return res;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load alumni geographic discovery.'));
    }
  }

  async enableLocationSharing(
    input: EnableLocationInput
  ): Promise<{ ok: boolean; alreadyEnabled?: boolean; location: OwnerLocationSettings }> {
    try {
      const res = await callLocationFunction<
        EnableLocationInput,
        { ok: boolean; alreadyEnabled?: boolean; location: OwnerLocationSettings }
      >('enableAlumniLocationSharing', input);
      this.clearCache();
      return res;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to enable alumni location sharing.'));
    }
  }

  async updateLocation(
    input: UpdateLocationInput
  ): Promise<{ ok: boolean; unchanged?: boolean; location: OwnerLocationSettings }> {
    try {
      const res = await callLocationFunction<
        UpdateLocationInput,
        { ok: boolean; unchanged?: boolean; location: OwnerLocationSettings }
      >('updateAlumniLocation', input);
      this.clearCache();
      return res;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to update your alumni map city.'));
    }
  }

  async disableLocationSharing(): Promise<{
    ok: boolean;
    alreadyDisabled?: boolean;
    location: OwnerLocationSettings;
  }> {
    try {
      const res = await callLocationFunction<
        Record<string, never>,
        { ok: boolean; alreadyDisabled?: boolean; location: OwnerLocationSettings }
      >('disableAlumniLocationSharing', {});
      this.clearCache();
      return res;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to disable alumni location sharing.'));
    }
  }
}

export const locationRepository = new FirestoreLocationRepository();
