import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const callableFnMock = vi.fn();
  const httpsCallableMock = vi.fn(() => callableFnMock);
  const getFirebaseFunctionsMock = vi.fn().mockResolvedValue({ region: 'us-central1' });
  const getDocsMock = vi.fn();
  const setDocMock = vi.fn();
  const updateDocMock = vi.fn();

  return {
    callableFnMock,
    httpsCallableMock,
    getFirebaseFunctionsMock,
    getDocsMock,
    setDocMock,
    updateDocMock,
  };
});

vi.mock('../../src/config/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/config/firebase')>();
  return {
    ...actual,
    getFirebaseFunctions: mocks.getFirebaseFunctionsMock,
  };
});

vi.mock('firebase/functions', () => ({
  httpsCallable: mocks.httpsCallableMock,
}));

vi.mock('firebase/firestore', () => ({
  getDocs: mocks.getDocsMock,
  setDoc: mocks.setDocMock,
  updateDoc: mocks.updateDocMock,
}));

import { locationRepository } from '../../src/services/firestore/locationRepository';

describe('FirestoreLocationRepository (Phase 3.1.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    locationRepository.clearCache();
  });

  it('sanitizes geographic filters, caches complete first-page responses per UID, and skips incomplete scan caching', async () => {
    const completeResponse = {
      myLocation: null,
      clusters: [
        {
          clusterId: 'city:in-tn-chennai',
          level: 'city' as const,
          label: 'Chennai, IN',
          countryCode: 'IN',
          countryName: 'India',
          regionCode: 'IN-TN',
          regionName: 'Tamil Nadu',
          cityId: 'in-tn-chennai',
          cityName: 'Chennai',
          approxLat: 13.1,
          approxLng: 80.3,
          coarseGeoCell: '13.1_80.3',
          alumniCount: 6,
          mentorCount: 2,
        },
      ],
      isComplete: true,
      hasMore: false,
      nextCursor: null,
      anonymityThreshold: 5,
    };

    mocks.callableFnMock.mockResolvedValue({ data: completeResponse });

    const first = await locationRepository.discoverAlumniMap('user-a', {
      countryCode: 'IN',
      regionCode: 'All',
      cityId: 'All',
      pageSize: 25,
      includeMyLocation: true,
    });
    expect(first).toEqual(completeResponse);
    expect(mocks.httpsCallableMock).toHaveBeenCalledWith(
      { region: 'us-central1' },
      'getAlumniMapDiscovery'
    );
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(1);
    expect(mocks.callableFnMock).toHaveBeenCalledWith({
      countryCode: 'IN',
      pageSize: 25,
      includeMyLocation: true,
    });

    // Cached repeat for same UID and same filter signature
    const cached = await locationRepository.discoverAlumniMap('user-a', {
      countryCode: 'IN',
      pageSize: 25,
      includeMyLocation: true,
    });
    expect(cached).toEqual(completeResponse);
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(1);

    // Different UID must not share cache
    await locationRepository.discoverAlumniMap('user-b', {
      countryCode: 'IN',
      pageSize: 25,
      includeMyLocation: true,
    });
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(2);

    // Incomplete scan response must NOT be cached
    locationRepository.clearCache();
    mocks.callableFnMock.mockResolvedValueOnce({
      data: {
        myLocation: null,
        clusters: [],
        isComplete: false,
        hasMore: true,
        nextCursor: 'body.sig',
        anonymityThreshold: 5,
      },
    });
    const incomplete = await locationRepository.discoverAlumniMap('user-a', { pageSize: 25 });
    expect(incomplete.isComplete).toBe(false);

    mocks.callableFnMock.mockResolvedValueOnce({ data: completeResponse });
    const completed = await locationRepository.discoverAlumniMap('user-a', { pageSize: 25 });
    expect(completed.isComplete).toBe(true);
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(4);

    // Continuation cursor bypasses first-page cache
    await locationRepository.discoverAlumniMap('user-a', {
      pageSize: 25,
      cursor: 'body.sig',
    });
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(5);

    // Zero direct Firestore client calls
    expect(mocks.getDocsMock).not.toHaveBeenCalled();
    expect(mocks.setDocMock).not.toHaveBeenCalled();
    expect(mocks.updateDocMock).not.toHaveBeenCalled();
  });

  it('invalidates cached discovery on enableLocationSharing, updateLocation, and disableLocationSharing', async () => {
    const emptyComplete = {
      myLocation: null,
      clusters: [],
      isComplete: true,
      hasMore: false,
      nextCursor: null,
      anonymityThreshold: 5,
    };
    mocks.callableFnMock.mockResolvedValue({ data: emptyComplete });

    await locationRepository.discoverAlumniMap('alum-1', { pageSize: 25 });
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(1);

    mocks.callableFnMock.mockResolvedValueOnce({
      data: {
        ok: true,
        location: {
          sharingEnabled: true,
          countryCode: 'IN',
          countryName: 'India',
          regionCode: 'IN-TN',
          regionName: 'Tamil Nadu',
          cityId: 'in-tn-chennai',
          cityName: 'Chennai',
          consentPolicyVersion: '2026-03-map-v1',
          consentAcceptedAtMs: 1700000000000,
          lastUpdatedAtMs: 1700000000000,
          revokedReason: null,
        },
      },
    });
    await locationRepository.enableLocationSharing({
      countryCode: 'IN',
      regionCode: 'IN-TN',
      cityId: 'in-tn-chennai',
      consentAccepted: true,
    });
    await locationRepository.discoverAlumniMap('alum-1', { pageSize: 25 });
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(3);

    mocks.callableFnMock.mockResolvedValueOnce({
      data: {
        ok: true,
        location: {
          sharingEnabled: true,
          countryCode: 'IN',
          countryName: 'India',
          regionCode: 'IN-KA',
          regionName: 'Karnataka',
          cityId: 'in-ka-bengaluru',
          cityName: 'Bengaluru',
          consentPolicyVersion: '2026-03-map-v1',
          consentAcceptedAtMs: 1700000000000,
          lastUpdatedAtMs: 1700000005000,
          revokedReason: null,
        },
      },
    });
    await locationRepository.updateLocation({
      countryCode: 'IN',
      regionCode: 'IN-KA',
      cityId: 'in-ka-bengaluru',
    });
    await locationRepository.discoverAlumniMap('alum-1', { pageSize: 25 });
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(5);

    mocks.callableFnMock.mockResolvedValueOnce({
      data: {
        ok: true,
        location: {
          sharingEnabled: false,
          countryCode: '',
          countryName: '',
          regionCode: '',
          regionName: '',
          cityId: '',
          cityName: '',
          consentPolicyVersion: '2026-03-map-v1',
          consentAcceptedAtMs: null,
          lastUpdatedAtMs: 1700000010000,
          revokedReason: 'user_disabled',
        },
      },
    });
    await locationRepository.disableLocationSharing();
    await locationRepository.discoverAlumniMap('alum-1', { pageSize: 25 });
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(7);
  });

  it('prevents an in-flight first-page fetch before clearCache() from repopulating cache after logout', async () => {
    let resolveInFlight!: (val: { data: unknown }) => void;
    mocks.callableFnMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInFlight = resolve;
        })
    );

    const pending = locationRepository.discoverAlumniMap('alum-1', { pageSize: 25 });
    await vi.waitFor(() => expect(mocks.callableFnMock).toHaveBeenCalledTimes(1));
    locationRepository.clearCache();

    resolveInFlight({
      data: {
        myLocation: {
          sharingEnabled: true,
          countryCode: 'IN',
          countryName: 'India',
          regionCode: 'IN-TN',
          regionName: 'Tamil Nadu',
          cityId: 'in-tn-chennai',
          cityName: 'Chennai',
          consentPolicyVersion: '2026-03-map-v1',
          consentAcceptedAtMs: 1,
          lastUpdatedAtMs: 1,
          revokedReason: null,
        },
        clusters: [],
        isComplete: true,
        hasMore: false,
        nextCursor: null,
        anonymityThreshold: 5,
      },
    });
    await pending;

    mocks.callableFnMock.mockResolvedValueOnce({
      data: {
        myLocation: null,
        clusters: [],
        isComplete: true,
        hasMore: false,
        nextCursor: null,
        anonymityThreshold: 5,
      },
    });
    const fresh = await locationRepository.discoverAlumniMap('alum-1', { pageSize: 25 });
    expect(fresh.myLocation).toBeNull();
    expect(mocks.callableFnMock).toHaveBeenCalledTimes(2);
  });

  it('propagates mapped Firebase callable errors loudly', async () => {
    mocks.callableFnMock.mockRejectedValueOnce({
      code: 'functions/invalid-argument',
      message: 'Pagination cursor does not match active geographic filters.',
    });
    await expect(locationRepository.discoverAlumniMap('alum-1')).rejects.toThrow(
      /geographic filters/i
    );

    mocks.callableFnMock.mockRejectedValueOnce({
      code: 'functions/permission-denied',
      message: 'Students cannot publish.',
    });
    await expect(
      locationRepository.enableLocationSharing({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      })
    ).rejects.toThrow(/Access denied/i);
  });
});
