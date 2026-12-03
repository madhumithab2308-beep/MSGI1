import React from 'react';
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const getCountFromServerMock = vi.fn();
  const queryDirectoryPageMock = vi.fn();
  const subscribeConnectionRequestsMock = vi.fn();
  const subscribeMentorshipRequestsMock = vi.fn();
  const subscribeNotificationsMock = vi.fn();

  return {
    getCountFromServerMock,
    queryDirectoryPageMock,
    subscribeConnectionRequestsMock,
    subscribeMentorshipRequestsMock,
    subscribeNotificationsMock,
  };
});

vi.mock('../../src/config/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/config/firebase')>();
  return {
    ...actual,
    getFirebaseFirestore: vi.fn().mockResolvedValue({}),
  };
});

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    collection: vi.fn((_db: unknown, name: string) => ({ name })),
    query: vi.fn((col: unknown, ...rest: unknown[]) => ({ col, rest })),
    where: vi.fn((field: string, op: string, value: unknown) => ({ field, op, value })),
    orderBy: vi.fn(),
    limit: vi.fn(),
    onSnapshot: vi.fn(() => () => undefined),
    getCountFromServer: mocks.getCountFromServerMock,
  };
});

vi.mock('../../src/services/firestore/directoryRepository', () => ({
  directoryRepository: {
    queryDirectoryPage: mocks.queryDirectoryPageMock,
  },
}));

vi.mock('../../src/services/firestore/connectionRepository', () => ({
  connectionRepository: {
    subscribeConnectionRequests: mocks.subscribeConnectionRequestsMock,
    sendConnectionRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'r-1', status: 'pending' }),
    respondToConnectionRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'r-1', status: 'accepted' }),
    cancelConnectionRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'r-1', status: 'cancelled' }),
  },
}));

vi.mock('../../src/services/firestore/mentorshipRepository', () => ({
  mentorshipRepository: {
    subscribeMentorshipRequests: mocks.subscribeMentorshipRequestsMock,
    listAvailableMentors: vi.fn().mockResolvedValue({ items: [], hasMore: false, nextCursor: {} }),
  },
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: () => ({
    isEmailVerified: true,
    refreshClaims: vi.fn().mockResolvedValue(undefined),
    refreshIdentity: vi.fn().mockResolvedValue(undefined),
    toggleMentorAvailability: vi.fn().mockResolvedValue(true),
    toggleContactPermission: vi.fn().mockResolvedValue(true),
  }),
}));

vi.mock('../../src/context/NavigationContext', () => ({
  useNavigation: () => ({
    currentTab: 'dashboard',
    navigate: vi.fn(),
  }),
}));

import { dashboardRepository } from '../../src/services/firestore/dashboardRepository';
import { AuthenticatedPortal } from '../../src/components/portal/AuthenticatedPortal';
import { PortalIdentity } from '../../src/types/auth';

const baseIdentity: PortalIdentity = {
  uid: 'alum-eff-1',
  username: 'priya',
  email: 'priya@msgi.edu.in',
  displayName: 'Priya N',
  headline: 'Staff Engineer',
  branchCode: 'MSEC',
  branchName: 'Meenakshi Sundararajan Engineering College',
  batch: 2016,
  batchLabel: '2012-2016',
  department: 'CSE',
  deptShort: 'CSE',
  role: 'Staff Engineer',
  userRole: 'alumni',
  verificationStatus: 'verified',
  company: 'Acme Corp',
  location: 'Chennai',
  avatar: 'https://ui-avatars.com/api/?name=Priya',
  bio: 'Initial bio',
  skills: ['Go'],
  isMentor: false,
  mentorTopics: [],
  contactPermitted: false,
  hasAlumniProfile: true,
  isDevelopmentSession: false,
};

describe('Dashboard Summary Caching & Read Efficiency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dashboardRepository.clearSummaryCache();
    mocks.getCountFromServerMock.mockResolvedValue({ data: () => ({ count: 5 }) });
    mocks.queryDirectoryPageMock.mockResolvedValue({
      items: [],
      hasMore: false,
      nextCursor: {},
    });
    mocks.subscribeConnectionRequestsMock.mockImplementation((_uid, onData) => {
      onData([]);
      return () => undefined;
    });
    mocks.subscribeMentorshipRequestsMock.mockImplementation((_uid, onData) => {
      onData([]);
      return () => undefined;
    });
  });

  it('caches dashboard aggregate counts for stable user/branch key unless forceRefresh is requested', async () => {
    await dashboardRepository.loadNetworkSummary({
      uid: 'alum-eff-1',
      userRole: 'alumni',
      branchCode: 'MSEC',
    });
    expect(mocks.getCountFromServerMock).toHaveBeenCalledTimes(8);

    // Repeat call uses cache -> 0 new count queries
    await dashboardRepository.loadNetworkSummary({
      uid: 'alum-eff-1',
      userRole: 'alumni',
      branchCode: 'MSEC',
    });
    expect(mocks.getCountFromServerMock).toHaveBeenCalledTimes(8);

    // Force refresh hits Firestore again -> +8 count queries
    await dashboardRepository.loadNetworkSummary(
      {
        uid: 'alum-eff-1',
        userRole: 'alumni',
        branchCode: 'MSEC',
      },
      { forceRefresh: true }
    );
    expect(mocks.getCountFromServerMock).toHaveBeenCalledTimes(16);
  });

  it('does not re-fetch dashboard summary in AuthenticatedPortal when unrelated identity fields toggle', async () => {
    const loadSpy = vi.spyOn(dashboardRepository, 'loadNetworkSummary');

    const { rerender } = render(
      <AuthenticatedPortal
        identity={baseIdentity}
        onAddToast={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(loadSpy).toHaveBeenCalledTimes(1);
    });

    // Mutate bio, isMentor, and contactPermitted (same uid/userRole/branchCode)
    rerender(
      <AuthenticatedPortal
        identity={{
          ...baseIdentity,
          bio: 'Updated bio text',
          isMentor: true,
          contactPermitted: true,
        }}
        onAddToast={vi.fn()}
        onLogout={vi.fn()}
      />
    );

    // Wait a tick to ensure no extra effect-driven fetch occurs
    await new Promise((r) => setTimeout(r, 30));
    expect(loadSpy).toHaveBeenCalledTimes(1);
    loadSpy.mockRestore();
  });

  it('prevents an in-flight load from poisoning cache after clearSummaryCache and isolates users after cache clear', async () => {
    let resolveCount!: (val: { data: () => { count: number } }) => void;
    mocks.getCountFromServerMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveCount = resolve;
        })
    );

    const inFlightA = dashboardRepository.loadNetworkSummary({
      uid: 'uid-a',
      userRole: 'student',
      branchCode: 'MSEC',
    });

    await waitFor(() => {
      expect(typeof resolveCount).toBe('function');
    });

    // Clear summary cache while User A's load is still in flight (e.g. logout / UID switch)
    dashboardRepository.clearSummaryCache();
    resolveCount({ data: () => ({ count: 99 }) });
    await inFlightA;

    // A subsequent request for User A (or User B) must NOT reuse the invalidated pre-logout result
    mocks.getCountFromServerMock.mockResolvedValue({ data: () => ({ count: 7 }) });
    const freshAfterClear = await dashboardRepository.loadNetworkSummary({
      uid: 'uid-a',
      userRole: 'student',
      branchCode: 'MSEC',
    });
    expect(freshAfterClear.verifiedAlumniCount).toBe(7);

    const userB = await dashboardRepository.loadNetworkSummary({
      uid: 'uid-b',
      userRole: 'alumni',
      branchCode: 'MSSM',
    });
    expect(userB.verifiedAlumniCount).toBe(7);
  });
});
