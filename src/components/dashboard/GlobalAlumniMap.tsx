import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Compass,
  Filter,
  Globe2,
  List,
  Lock,
  Map as MapIcon,
  MapPin,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  LOCATION_CATALOG_CITIES,
  MAP_ANONYMITY_THRESHOLD,
  getCatalogCities,
  getCatalogCountries,
  getCatalogRegions,
} from '../../data/locationCatalog';
import {
  MapDiscoveryCluster,
  MapDiscoveryFilters,
  OwnerLocationSettings,
  locationRepository,
} from '../../services/firestore/locationRepository';
import { ToastMessage } from '../../types';
import { PortalIdentity } from '../../types/auth';
import { EmptyState, ErrorState, LoadingState } from '../common/StateViews';

function createClusterIcon(cluster: MapDiscoveryCluster, isSelected: boolean) {
  const palette =
    cluster.level === 'city'
      ? isSelected
        ? { bg: '#E9B52E', fg: '#09285C', border: '#09285C' }
        : { bg: '#09285C', fg: '#FFFFFF', border: '#E9B52E' }
      : { bg: '#164B91', fg: '#FFFFFF', border: '#93C5FD' };

  const countLabel =
    cluster.alumniCount > 999
      ? `${(cluster.alumniCount / 1000).toFixed(1)}k`
      : String(cluster.alumniCount);

  const size = isSelected ? 40 : 34;

  return L.divIcon({
    className: 'msgi-map-cluster-marker',
    html: `
      <div style="
        display:flex;
        align-items:center;
        justify-content:center;
        width:${size}px;
        height:${size}px;
        border-radius:9999px;
        background:${palette.bg};
        color:${palette.fg};
        border:2px solid ${palette.border};
        box-shadow:0 4px 12px rgba(9,40,92,0.35);
        font-weight:800;
        font-size:11px;
        cursor:pointer;
      ">${countLabel}</div>
    `,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export interface GlobalAlumniMapProps {
  identity: PortalIdentity;
  onOpenDirectory?: () => void;
  onNotice: (title: string, message: string, type?: ToastMessage['type']) => void;
}

export const GlobalAlumniMap: React.FC<GlobalAlumniMapProps> = ({
  identity,
  onOpenDirectory,
  onNotice,
}) => {
  const canPublishLocation = identity.userRole === 'alumni';
  const catalogCountries = useMemo(() => getCatalogCountries(), []);

  // Geographic filter state only (secondary attribute intersections blocked server-side for differencing defense)
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [cityFilter, setCityFilter] = useState<string>('All');

  // View & map state
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [tileError, setTileError] = useState<boolean>(false);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);

  // Discovery payload state
  const [clusters, setClusters] = useState<MapDiscoveryCluster[]>([]);
  const [isComplete, setIsComplete] = useState<boolean>(true);
  const [hasMore, setHasMore] = useState<boolean>(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [anonymityThreshold, setAnonymityThreshold] = useState<number>(MAP_ANONYMITY_THRESHOLD);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isContinuing, setIsContinuing] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [continuationError, setContinuationError] = useState<string | null>(null);

  // Owner privacy settings state
  const [myLocation, setMyLocation] = useState<OwnerLocationSettings | null>(null);
  const [settingsOpen, setSettingsOpen] = useState<boolean>(false);
  const [draftCountry, setDraftCountry] = useState<string>(catalogCountries[0]?.countryCode ?? 'IN');
  const [draftRegion, setDraftRegion] = useState<string>('IN-TN');
  const [draftCity, setDraftCity] = useState<string>('in-tn-chennai');
  const [confirmConsentStep, setConfirmConsentStep] = useState<boolean>(false);
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [isUpdatingLocation, setIsUpdatingLocation] = useState<boolean>(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSuccess, setSettingsSuccess] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const continuingRef = useRef(false);

  const filterRegions = useMemo(
    () => (countryFilter === 'All' ? [] : getCatalogRegions(countryFilter)),
    [countryFilter]
  );

  const filterCities = useMemo(
    () =>
      countryFilter === 'All' || regionFilter === 'All'
        ? []
        : getCatalogCities(countryFilter, regionFilter),
    [countryFilter, regionFilter]
  );

  const draftRegions = useMemo(() => getCatalogRegions(draftCountry), [draftCountry]);
  const draftCities = useMemo(
    () => getCatalogCities(draftCountry, draftRegion),
    [draftCountry, draftRegion]
  );

  const syncDraftFromOwnerLocation = useCallback((loc: OwnerLocationSettings | null) => {
    if (loc && loc.countryCode && loc.regionCode && loc.cityId) {
      setDraftCountry(loc.countryCode);
      setDraftRegion(loc.regionCode);
      setDraftCity(loc.cityId);
    }
  }, []);

  const buildFilters = useCallback(
    (cursor?: string): MapDiscoveryFilters => ({
      countryCode: countryFilter !== 'All' ? countryFilter : undefined,
      regionCode: regionFilter !== 'All' ? regionFilter : undefined,
      cityId: cityFilter !== 'All' ? cityFilter : undefined,
      pageSize: 25,
      cursor,
      includeMyLocation: true,
    }),
    [cityFilter, countryFilter, regionFilter]
  );

  const applyDiscoveryResponse = useCallback(
    (
      res: Awaited<ReturnType<typeof locationRepository.discoverAlumniMap>>,
      appendClusters = false
    ) => {
      setIsComplete(res.isComplete);
      setHasMore(res.hasMore);
      setNextCursor(res.nextCursor);
      setAnonymityThreshold(res.anonymityThreshold || MAP_ANONYMITY_THRESHOLD);
      setMyLocation(res.myLocation);
      syncDraftFromOwnerLocation(res.myLocation);

      if (!res.isComplete) {
        setClusters([]);
        return;
      }

      if (appendClusters) {
        setClusters((prev) => {
          const seen = new Set(prev.map((c) => c.clusterId));
          return [...prev, ...res.clusters.filter((c) => !seen.has(c.clusterId))];
        });
      } else {
        setClusters(res.clusters);
      }
    },
    [syncDraftFromOwnerLocation]
  );

  const loadDiscovery = useCallback(
    async (forceRefresh = false) => {
      const seq = ++requestSeqRef.current;
      continuingRef.current = false;
      setIsLoading(true);
      setIsContinuing(false);
      setErrorMessage(null);
      setContinuationError(null);

      try {
        const res = await locationRepository.discoverAlumniMap(
          identity.uid,
          buildFilters(),
          { forceRefresh }
        );
        if (seq !== requestSeqRef.current) return;
        applyDiscoveryResponse(res, false);
      } catch (err) {
        if (seq !== requestSeqRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load geographic discovery data.'
        );
        setClusters([]);
        setIsComplete(true);
        setHasMore(false);
        setNextCursor(null);
      } finally {
        if (seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [applyDiscoveryResponse, buildFilters, identity.uid]
  );

  useEffect(() => {
    let active = true;
    const seq = ++requestSeqRef.current;
    continuingRef.current = false;

    const runEffectFetch = async () => {
      await Promise.resolve();
      if (!active || seq !== requestSeqRef.current) return;

      setIsLoading(true);
      setIsContinuing(false);
      setErrorMessage(null);
      setContinuationError(null);

      try {
        const res = await locationRepository.discoverAlumniMap(
          identity.uid,
          buildFilters(),
          { forceRefresh: false }
        );
        if (!active || seq !== requestSeqRef.current) return;
        applyDiscoveryResponse(res, false);
      } catch (err) {
        if (!active || seq !== requestSeqRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to load geographic discovery data.'
        );
        setClusters([]);
        setIsComplete(true);
        setHasMore(false);
        setNextCursor(null);
      } finally {
        if (active && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    };

    void runEffectFetch();
    return () => {
      active = false;
    };
  }, [applyDiscoveryResponse, buildFilters, identity.uid]);

  const handleContinueDiscovery = async () => {
    if (!hasMore || !nextCursor || continuingRef.current || isContinuing) return;
    const seq = requestSeqRef.current;
    continuingRef.current = true;
    setIsContinuing(true);
    setContinuationError(null);

    const wasAlreadyComplete = isComplete;
    try {
      const res = await locationRepository.discoverAlumniMap(
        identity.uid,
        buildFilters(nextCursor),
        { forceRefresh: true }
      );
      if (seq !== requestSeqRef.current) return;
      applyDiscoveryResponse(res, wasAlreadyComplete && res.isComplete);
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      const msg =
        err instanceof Error ? err.message : 'Unable to continue geographic discovery scan.';
      setContinuationError(msg);
      onNotice('Discovery Continuation Error', msg, 'warning');
    } finally {
      continuingRef.current = false;
      if (seq === requestSeqRef.current) {
        setIsContinuing(false);
      }
    }
  };

  const handleResetFilters = () => {
    setCountryFilter('All');
    setRegionFilter('All');
    setCityFilter('All');
    setSelectedClusterId(null);
  };

  const handleCountryFilterChange = (nextCountry: string) => {
    setCountryFilter(nextCountry);
    setRegionFilter('All');
    setCityFilter('All');
    setSelectedClusterId(null);
  };

  const handleRegionFilterChange = (nextRegion: string) => {
    setRegionFilter(nextRegion);
    setCityFilter('All');
    setSelectedClusterId(null);
  };

  const handleDraftCountryChange = (nextCountry: string) => {
    setDraftCountry(nextCountry);
    const regions = getCatalogRegions(nextCountry);
    const nextReg = regions[0]?.regionCode ?? '';
    setDraftRegion(nextReg);
    const cities = nextReg ? getCatalogCities(nextCountry, nextReg) : [];
    setDraftCity(cities[0]?.cityId ?? '');
  };

  const handleDraftRegionChange = (nextRegion: string) => {
    setDraftRegion(nextRegion);
    const cities = getCatalogCities(draftCountry, nextRegion);
    setDraftCity(cities[0]?.cityId ?? '');
  };

  const handleEnableSharing = async () => {
    if (!consentChecked) {
      setSettingsError('Please confirm that only your approximate city hub will be shared.');
      return;
    }
    setIsUpdatingLocation(true);
    setSettingsError(null);
    setSettingsSuccess(null);

    try {
      const res = await locationRepository.enableLocationSharing({
        countryCode: draftCountry,
        regionCode: draftRegion,
        cityId: draftCity,
        consentAccepted: true,
      });
      setMyLocation(res.location);
      setConfirmConsentStep(false);
      setConsentChecked(false);
      setSettingsSuccess(`Approximate city sharing enabled for ${res.location.cityName}.`);
      onNotice(
        'Location Sharing Enabled',
        `Your approximate city (${res.location.cityName}) is now included in anonymized alumni discovery.`,
        'success'
      );
      await loadDiscovery(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to enable location sharing.';
      setSettingsError(msg);
      onNotice('Location Update Failed', msg, 'warning');
    } finally {
      setIsUpdatingLocation(false);
    }
  };

  const handleUpdateCity = async () => {
    setIsUpdatingLocation(true);
    setSettingsError(null);
    setSettingsSuccess(null);

    try {
      const res = await locationRepository.updateLocation({
        countryCode: draftCountry,
        regionCode: draftRegion,
        cityId: draftCity,
      });
      setMyLocation(res.location);
      setSettingsSuccess(
        res.unchanged
          ? `Already set to ${res.location.cityName}.`
          : `Updated alumni map city to ${res.location.cityName}.`
      );
      onNotice('City Updated', `Your alumni map hub is set to ${res.location.cityName}.`, 'success');
      if (!res.unchanged) {
        await loadDiscovery(true);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to update your alumni city.';
      setSettingsError(msg);
      onNotice('City Update Failed', msg, 'warning');
    } finally {
      setIsUpdatingLocation(false);
    }
  };

  const handleDisableSharing = async () => {
    setIsUpdatingLocation(true);
    setSettingsError(null);
    setSettingsSuccess(null);

    try {
      const res = await locationRepository.disableLocationSharing();
      setMyLocation(res.location);
      setConfirmConsentStep(false);
      setConsentChecked(false);
      setSettingsSuccess('Location sharing disabled. You were removed from alumni map discovery.');
      onNotice(
        'Location Sharing Disabled',
        'Your approximate city was removed from alumni geographic discovery.',
        'info'
      );
      await loadDiscovery(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to disable location sharing.';
      setSettingsError(msg);
      onNotice('Disable Failed', msg, 'warning');
    } finally {
      setIsUpdatingLocation(false);
    }
  };

  const handleClusterSelect = (cluster: MapDiscoveryCluster) => {
    setSelectedClusterId(cluster.clusterId);
    if (cluster.level === 'city' && cluster.cityId && cluster.regionCode) {
      setCountryFilter(cluster.countryCode);
      setRegionFilter(cluster.regionCode);
      setCityFilter(cluster.cityId);
    } else if (cluster.level === 'region' && cluster.regionCode) {
      setCountryFilter(cluster.countryCode);
      setRegionFilter(cluster.regionCode);
      setCityFilter('All');
    } else {
      setCountryFilter(cluster.countryCode);
      setRegionFilter('All');
      setCityFilter('All');
    }
  };

  const hasActiveFilters =
    countryFilter !== 'All' || regionFilter !== 'All' || cityFilter !== 'All';

  const aggregateStats = useMemo(() => {
    const totalAlumni = clusters.reduce((sum, c) => sum + c.alumniCount, 0);
    const totalMentors = clusters.reduce((sum, c) => sum + c.mentorCount, 0);
    return { totalAlumni, totalMentors };
  }, [clusters]);

  return (
    <div className="space-y-6">
      {/* Header & Summary Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/90 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-slate-100">
          <div className="flex items-start gap-3">
            <span className="p-2.5 rounded-2xl bg-blue-50 text-[#09285C] border border-blue-100 shrink-0">
              <Globe2 className="w-6 h-6 text-[#164B91]" />
            </span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                  Global Alumni Discovery Map
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Aggregate-Only • Privacy-First
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                Verified approximate city, region, and country hubs meeting our{' '}
                {anonymityThreshold}+ member anonymity threshold. Individual member identities and
                exact locations are never disclosed on the map.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-3 bg-slate-50 px-3.5 py-2 rounded-2xl border border-slate-200/80">
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Disclosed Alumni
                </span>
                <span className="text-base font-extrabold text-[#09285C]">
                  {isComplete ? aggregateStats.totalAlumni : '—'}
                </span>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Active Hubs
                </span>
                <span className="text-base font-extrabold text-[#164B91]">
                  {isComplete ? clusters.length : '—'}
                </span>
              </div>
              <div className="h-7 w-px bg-slate-200" />
              <div>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                  Mentors
                </span>
                <span className="text-base font-extrabold text-amber-700">
                  {isComplete ? aggregateStats.totalMentors : '—'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void loadDiscovery(true)}
              disabled={isLoading || isContinuing}
              aria-label="Refresh alumni map"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5 text-[#E9B52E]" />
              <span>
                {canPublishLocation
                  ? myLocation?.sharingEnabled
                    ? `My City: ${myLocation.cityName}`
                    : 'Share My City'
                  : 'Location Privacy'}
              </span>
            </button>
          </div>
        </div>

        {/* Alumni Location Settings Drawer */}
        {settingsOpen && (
          <div className="mt-5 p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200/80">
              <div className="flex items-start gap-2.5">
                <Lock className="w-5 h-5 text-[#164B91] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Alumni Map Location Privacy Settings
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Select a broad city hub manually. Browser GPS is never requested, and locations
                    below {anonymityThreshold} alumni stay hidden.
                  </p>
                </div>
              </div>
              {canPublishLocation && (
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold self-start sm:self-auto ${
                    myLocation?.sharingEnabled
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {myLocation?.sharingEnabled ? 'Sharing Enabled' : 'Sharing Disabled'}
                </span>
              )}
            </div>

            {!canPublishLocation ? (
              <p className="text-xs text-slate-600 leading-relaxed">
                Location publishing is reserved for verified alumni members. As a verified{' '}
                {identity.userRole}, you can browse all aggregate alumni hubs above the{' '}
                {anonymityThreshold}-member anonymity threshold.
              </p>
            ) : (
              <div className="space-y-4">
                {myLocation?.revokedReason && !myLocation.sharingEnabled && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    Your previous location sharing was disabled (
                    {myLocation.revokedReason.replace(/_/g, ' ')}). Re-confirm consent below if you
                    would like to share your city again.
                  </div>
                )}

                {myLocation?.lastUpdatedAtMs && (
                  <p className="text-[11px] text-slate-500">
                    Last updated:{' '}
                    <span className="font-semibold text-slate-700">
                      {new Date(myLocation.lastUpdatedAtMs).toLocaleString()}
                    </span>{' '}
                    • Policy {myLocation.consentPolicyVersion}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="draft-country"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      Country
                    </label>
                    <select
                      id="draft-country"
                      value={draftCountry}
                      onChange={(e) => handleDraftCountryChange(e.target.value)}
                      className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                    >
                      {catalogCountries.map((c) => (
                        <option key={c.countryCode} value={c.countryCode}>
                          {c.countryName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="draft-region"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      State / Region
                    </label>
                    <select
                      id="draft-region"
                      value={draftRegion}
                      onChange={(e) => handleDraftRegionChange(e.target.value)}
                      className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                    >
                      {draftRegions.map((r) => (
                        <option key={r.regionCode} value={r.regionCode}>
                          {r.regionName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="draft-city"
                      className="block text-[11px] font-semibold text-slate-600 mb-1"
                    >
                      City Hub (Approximate)
                    </label>
                    <select
                      id="draft-city"
                      value={draftCity}
                      onChange={(e) => setDraftCity(e.target.value)}
                      className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
                    >
                      {draftCities.map((city) => (
                        <option key={city.cityId} value={city.cityId}>
                          {city.cityName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {settingsError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
                    {settingsError}
                  </div>
                )}
                {settingsSuccess && (
                  <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{settingsSuccess}</span>
                  </div>
                )}

                {!myLocation?.sharingEnabled ? (
                  confirmConsentStep ? (
                    <div className="p-4 rounded-xl bg-white border border-blue-200 space-y-3">
                      <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={consentChecked}
                          onChange={(e) => setConsentChecked(e.target.checked)}
                          className="mt-0.5 rounded border-slate-300"
                        />
                        <span>
                          I consent to contributing my selected approximate city hub (no exact address,
                          GPS coordinates, or map profile card) to anonymized aggregate counts once
                          the hub reaches at least {anonymityThreshold} alumni.
                        </span>
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isUpdatingLocation}
                          onClick={() => void handleEnableSharing()}
                          className="px-4 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer disabled:opacity-50"
                        >
                          {isUpdatingLocation ? 'Saving Consent...' : 'Confirm & Enable Sharing'}
                        </button>
                        <button
                          type="button"
                          disabled={isUpdatingLocation}
                          onClick={() => {
                            setConfirmConsentStep(false);
                            setConsentChecked(false);
                            setSettingsError(null);
                          }}
                          className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSettingsError(null);
                        setSettingsSuccess(null);
                        setConfirmConsentStep(true);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer"
                    >
                      Enable Location Sharing
                    </button>
                  )
                ) : (
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      disabled={isUpdatingLocation}
                      onClick={() => void handleUpdateCity()}
                      className="px-4 py-2 rounded-xl bg-[#164B91] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer disabled:opacity-50"
                    >
                      {isUpdatingLocation ? 'Updating...' : 'Update City'}
                    </button>
                    <button
                      type="button"
                      disabled={isUpdatingLocation}
                      onClick={() => void handleDisableSharing()}
                      className="px-4 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 text-xs font-bold hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                    >
                      Disable Location Sharing
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Geographic Filters Bar */}
        <div className="mt-6 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
              <Filter className="w-4 h-4 text-[#164B91]" />
              <span>Geographic Hub Scope</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setViewMode('map')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'map'
                      ? 'bg-[#09285C] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    viewMode === 'list'
                      ? 'bg-[#09285C] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span>List</span>
                </button>
              </div>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="map-filter-country"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                Country
              </label>
              <select
                id="map-filter-country"
                value={countryFilter}
                onChange={(e) => handleCountryFilterChange(e.target.value)}
                className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800"
              >
                <option value="All">All Countries</option>
                {catalogCountries.map((c) => (
                  <option key={c.countryCode} value={c.countryCode}>
                    {c.countryName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="map-filter-region"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                State / Region
              </label>
              <select
                id="map-filter-region"
                value={regionFilter}
                disabled={countryFilter === 'All'}
                onChange={(e) => handleRegionFilterChange(e.target.value)}
                className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 disabled:opacity-50"
              >
                <option value="All">All Regions</option>
                {filterRegions.map((r) => (
                  <option key={r.regionCode} value={r.regionCode}>
                    {r.regionName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="map-filter-city"
                className="block text-[11px] font-semibold text-slate-500 mb-1"
              >
                City Hub
              </label>
              <select
                id="map-filter-city"
                value={cityFilter}
                disabled={regionFilter === 'All'}
                onChange={(e) => {
                  setCityFilter(e.target.value);
                  setSelectedClusterId(null);
                }}
                className="w-full text-xs font-medium bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 disabled:opacity-50"
              >
                <option value="All">All Cities</option>
                {filterCities.map((c) => (
                  <option key={c.cityId} value={c.cityId}>
                    {c.cityName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
            <span>
              Catalog covers {LOCATION_CATALOG_CITIES.length} approved hubs • Anonymity threshold ≥{' '}
              {anonymityThreshold} alumni per cluster
            </span>
            {onOpenDirectory && (
              <button
                type="button"
                onClick={onOpenDirectory}
                className="inline-flex items-center gap-1 font-bold text-[#164B91] hover:underline cursor-pointer"
              >
                <span>Browse Individual Profiles in Alumni Directory</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {isLoading ? (
        <LoadingState label="Loading privacy-verified alumni hubs..." />
      ) : errorMessage ? (
        <ErrorState
          title="Alumni Map Unavailable"
          message={errorMessage}
          onRetry={() => void loadDiscovery(true)}
        />
      ) : !isComplete ? (
        <div className="bg-white rounded-3xl p-8 border border-amber-200 shadow-xs text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Incomplete Geographic Discovery Scan
            </h2>
            <p className="text-xs text-slate-600 max-w-lg mx-auto leading-relaxed">
              The server completed a partial scan batch. Partial clusters are withheld until the
              complete eligible population is verified against the {anonymityThreshold}+ anonymity
              threshold.
            </p>
          </div>
          {continuationError && (
            <p className="text-xs text-rose-600 font-semibold">{continuationError}</p>
          )}
          {hasMore && nextCursor && (
            <button
              type="button"
              disabled={isContinuing}
              onClick={() => void handleContinueDiscovery()}
              className="px-5 py-2.5 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer disabled:opacity-50"
            >
              {isContinuing
                ? 'Continuing Discovery Scan...'
                : continuationError
                  ? 'Retry Discovery Continuation'
                  : 'Continue Discovery Scan'}
            </button>
          )}
        </div>
      ) : clusters.length === 0 ? (
        <EmptyState
          icon={<Users className="w-6 h-6" />}
          title={
            hasActiveFilters
              ? 'No Disclosed Hubs Match Selected Scope'
              : 'No Disclosed Geographic Hubs Available'
          }
          description="Only locations reaching the minimum anonymity threshold appear here. To connect with individual alumni, browse the verified Alumni Directory."
          actionLabel={hasActiveFilters ? 'Reset Filters' : undefined}
          onAction={hasActiveFilters ? handleResetFilters : undefined}
        />
      ) : (
        <div className="space-y-6">
          {viewMode === 'map' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-8 rounded-3xl overflow-hidden border border-slate-200 shadow-sm bg-slate-100 min-h-[420px] relative flex flex-col">
                <div className="absolute top-3 left-3 z-[400] flex items-center gap-2 bg-white/95 backdrop-blur-sm px-3 py-1.5 rounded-xl border border-slate-200 shadow-xs text-xs font-semibold text-slate-700">
                  <Compass className="w-4 h-4 text-[#164B91]" />
                  <span>Aggregate Geographic Hubs • Click cluster to scope</span>
                </div>

                {tileError ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50">
                    <AlertTriangle className="w-8 h-8 text-amber-500 mb-3" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Map Tiles Temporarily Unavailable
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 max-w-md">
                      The interactive map provider could not load tiles right now. Switch to List
                      View or browse the verified regional clusters beside this panel.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setTileError(false);
                        setViewMode('list');
                      }}
                      className="mt-4 px-4 py-2 rounded-xl bg-[#09285C] text-white text-xs font-bold cursor-pointer"
                    >
                      Switch to List View
                    </button>
                  </div>
                ) : (
                  <div className="w-full h-full min-h-[420px] flex-1">
                    <MapContainer
                      center={[20, 40]}
                      zoom={2}
                      scrollWheelZoom={false}
                      style={{ width: '100%', height: '100%', minHeight: '420px' }}
                    >
                      <TileLayer
                        attribution='&copy; <a href="https://carto.com/">CARTO</a>'
                        url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
                        eventHandlers={{
                          tileerror: () => setTileError(true),
                        }}
                      />
                      {clusters.map((cluster) => (
                        <Marker
                          key={cluster.clusterId}
                          position={[cluster.approxLat, cluster.approxLng]}
                          icon={createClusterIcon(
                            cluster,
                            selectedClusterId === cluster.clusterId
                          )}
                          eventHandlers={{
                            click: () => handleClusterSelect(cluster),
                          }}
                        >
                          <Popup>
                            <div className="text-xs space-y-1 min-w-[160px]">
                              <div className="font-bold text-[#09285C]">{cluster.label}</div>
                              <div className="text-slate-600">
                                {cluster.alumniCount} opted-in alumni
                                {cluster.mentorCount > 0 ? ` • ${cluster.mentorCount} mentors` : ''}
                              </div>
                              <div className="text-[11px] text-slate-400">
                                Coarse grid: {cluster.coarseGeoCell}
                              </div>
                            </div>
                          </Popup>
                        </Marker>
                      ))}
                    </MapContainer>
                  </div>
                )}
              </div>

              {/* Right 4 Cols: Cluster Summary List */}
              <div className="lg:col-span-4 bg-white rounded-3xl p-5 border border-slate-200/90 shadow-sm flex flex-col max-h-[460px]">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h2 className="text-sm font-bold text-slate-900">Disclosed Alumni Hubs</h2>
                  <span className="text-xs font-semibold text-[#164B91]">
                    {clusters.length} Hubs
                  </span>
                </div>
                <div className="mt-3 space-y-2.5 overflow-y-auto pr-1 flex-1">
                  {clusters.map((cluster) => {
                    const isSelected = selectedClusterId === cluster.clusterId;
                    return (
                      <button
                        key={cluster.clusterId}
                        type="button"
                        onClick={() => handleClusterSelect(cluster)}
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50/70 border-[#164B91] shadow-xs'
                            : 'bg-slate-50/80 border-slate-200/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900 truncate">
                            {cluster.label}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#09285C] text-white shrink-0">
                            {cluster.alumniCount}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="capitalize">{cluster.level} hub</span>
                          {cluster.mentorCount > 0 && (
                            <span className="text-amber-700 font-semibold">
                              {cluster.mentorCount} mentor(s)
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {viewMode === 'list' && (
            <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="text-base font-bold text-slate-900">
                  Disclosed Geographic Alumni Hubs ({clusters.length})
                </h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {clusters.map((cluster) => (
                  <button
                    key={cluster.clusterId}
                    type="button"
                    onClick={() => handleClusterSelect(cluster)}
                    className="text-left p-4 rounded-2xl border border-slate-200/90 bg-slate-50/60 hover:bg-white hover:border-[#164B91]/50 hover:shadow-sm transition-all cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 truncate">{cluster.label}</h3>
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#09285C] text-white shrink-0">
                        {cluster.alumniCount} alumni
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <span className="capitalize">{cluster.level} level aggregate</span>
                      {cluster.mentorCount > 0 && (
                        <span className="text-amber-700 font-semibold">
                          {cluster.mentorCount} mentor(s)
                        </span>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {hasMore && nextCursor && (
            <div className="flex flex-col items-center gap-2">
              {continuationError && (
                <p className="text-xs text-rose-600 font-medium">{continuationError}</p>
              )}
              <button
                type="button"
                disabled={isContinuing}
                onClick={() => void handleContinueDiscovery()}
                className="px-5 py-2.5 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer disabled:opacity-50"
              >
                {isContinuing ? 'Loading More Hubs...' : 'Load More Hubs'}
              </button>
            </div>
          )}

          {/* Privacy Guarantee Callout + Directory Handoff */}
          <div className="bg-slate-50 rounded-3xl p-5 border border-slate-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-[#164B91] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Aggregate-Only Map Privacy Boundary
                </h2>
                <p className="text-xs text-slate-600 mt-0.5">
                  To protect individual alumni against small-cohort differencing, individual member
                  identities and profile cards are intentionally withheld from geographic map
                  responses.
                </p>
              </div>
            </div>
            {onOpenDirectory && (
              <button
                type="button"
                onClick={onOpenDirectory}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#09285C] text-white text-xs font-bold hover:bg-[#0f3575] cursor-pointer shrink-0"
              >
                <span>Open Alumni Directory</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#E9B52E]" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
