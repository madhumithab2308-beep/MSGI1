import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repoMocks = vi.hoisted(() => ({
  discoverAlumniMap: vi.fn(),
  enableLocationSharing: vi.fn(),
  updateLocation: vi.fn(),
  disableLocationSharing: vi.fn(),
  clearCache: vi.fn(),
}));

vi.mock('../../src/services/firestore/locationRepository', () => ({
  locationRepository: repoMocks,
}));

vi.mock('leaflet', () => ({
  default: {
    divIcon: vi.fn((opts: unknown) => ({ _mockIcon: true, opts })),
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="leaflet-map-container">{children}</div>
  ),
  TileLayer: ({
    eventHandlers,
  }: {
    url: string;
    attribution?: string;
    eventHandlers?: { tileerror?: () => void };
  }) => (
    <button
      type="button"
      data-testid="mock-tile-error-trigger"
      onClick={() => eventHandlers?.tileerror?.()}
    >
      Trigger Tile Error
    </button>
  ),
  Marker: ({
    children,
    eventHandlers,
  }: {
    children?: React.ReactNode;
    position: [number, number];
    eventHandlers?: { click?: () => void };
  }) => (
    <div data-testid="leaflet-marker">
      <button type="button" onClick={() => eventHandlers?.click?.()}>
        Select Cluster Pin
      </button>
      {children}
    </div>
  ),
  Popup: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

import { GlobalAlumniMap } from '../../src/components/dashboard/GlobalAlumniMap';
import { PortalIdentity } from '../../src/types/auth';
import { MapDiscoveryResponse } from '../../src/services/firestore/locationRepository';

const studentIdentity: PortalIdentity = {
  uid: 'stu-1',
  username: 'kavya',
  email: 'kavya@msgi.edu.in',
  displayName: 'Kavya R',
  headline: 'CSE Student @ MSEC',
  branchCode: 'MSEC',
  branchName: 'Meenakshi Sundararajan Engineering College',
  batch: 2026,
  batchLabel: '2022-2026',
  department: 'CSE',
  deptShort: 'CSE',
  role: 'Year 4 Student',
  userRole: 'student',
  verificationStatus: 'verified',
  company: 'Meenakshi Sundararajan Engineering College',
  location: 'Chennai, India',
  avatar: 'https://ui-avatars.com/api/?name=Kavya',
  bio: 'Interested in distributed systems.',
  skills: ['TypeScript'],
  isMentor: false,
  mentorTopics: [],
  contactPermitted: false,
  seekingMentorship: true,
};

const alumniIdentity: PortalIdentity = {
  ...studentIdentity,
  uid: 'alum-1',
  username: 'arjun',
  email: 'arjun@alumni.msgi.edu.in',
  displayName: 'Arjun Menon',
  role: 'Staff Engineer @ Freshworks',
  userRole: 'alumni',
  company: 'Freshworks',
  isMentor: true,
  mentorTopics: ['Cloud Architecture'],
  contactPermitted: true,
  seekingMentorship: false,
};

const sampleResponse: MapDiscoveryResponse = {
  myLocation: null,
  clusters: [
    {
      clusterId: 'city:in-tn-chennai',
      level: 'city',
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
      mentorCount: 3,
    },
  ],
  isComplete: true,
  hasMore: false,
  nextCursor: null,
  anonymityThreshold: 5,
};

describe('GlobalAlumniMap UI (Phase 3.1.2)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    repoMocks.discoverAlumniMap.mockReset();
    repoMocks.enableLocationSharing.mockReset();
    repoMocks.updateLocation.mockReset();
    repoMocks.disableLocationSharing.mockReset();
  });

  it('renders aggregate-only cluster markers without member cards or suppressed-count oracles', async () => {
    const user = userEvent.setup();
    const onOpenDirectory = vi.fn();
    repoMocks.discoverAlumniMap.mockResolvedValue(sampleResponse);

    render(
      <GlobalAlumniMap
        identity={studentIdentity}
        onOpenDirectory={onOpenDirectory}
        onNotice={vi.fn()}
      />
    );

    expect(await screen.findByText('Chennai, IN', { selector: 'div.font-bold' })).toBeInTheDocument();
    expect(screen.getByTestId('leaflet-map-container')).toBeInTheDocument();
    expect(screen.getByText(/Aggregate-Only Map Privacy Boundary/i)).toBeInTheDocument();
    expect(screen.queryByText(/Privacy guard active/i)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Open Alumni Directory/i }));
    expect(onOpenDirectory).toHaveBeenCalledTimes(1);

    // Student sees read-only Location Privacy drawer without opt-in controls
    await user.click(screen.getByRole('button', { name: /Location Privacy/i }));
    expect(
      screen.getByText(/Location publishing is reserved for verified alumni members/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Enable Location Sharing/i })).not.toBeInTheDocument();
  });

  it('distinguishes incomplete scans from empty states and supports retryable opaque cursor continuation', async () => {
    const user = userEvent.setup();
    const onNotice = vi.fn();

    repoMocks.discoverAlumniMap
      .mockResolvedValueOnce({
        myLocation: null,
        clusters: [],
        isComplete: false,
        hasMore: true,
        nextCursor: 'cursor-page-1.hmac',
        anonymityThreshold: 5,
      })
      .mockRejectedValueOnce(new Error('Continuation failed transiently'))
      .mockResolvedValueOnce(sampleResponse);

    render(
      <GlobalAlumniMap
        identity={studentIdentity}
        onNotice={onNotice}
      />
    );

    expect(await screen.findByText(/Incomplete Geographic Discovery Scan/i)).toBeInTheDocument();
    expect(screen.queryByText(/No Disclosed Geographic Hubs Available/i)).not.toBeInTheDocument();

    // First continuation click fails -> shows retry button & inline error without fake completion
    await user.click(screen.getByRole('button', { name: /Continue Discovery Scan/i }));
    expect(await screen.findByText(/Continuation failed transiently/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Retry Discovery Continuation/i })
    ).toBeInTheDocument();

    // Retry continuation succeeds -> renders complete clusters
    await user.click(screen.getByRole('button', { name: /Retry Discovery Continuation/i }));
    expect(await screen.findByText('Chennai, IN', { selector: 'div.font-bold' })).toBeInTheDocument();
    expect(repoMocks.discoverAlumniMap).toHaveBeenLastCalledWith(
      'stu-1',
      expect.objectContaining({ cursor: 'cursor-page-1.hmac' }),
      { forceRefresh: true }
    );
  });

  it('handles map tileerror fallback cleanly, geo filtering, Reset Filters, and stale async discard', async () => {
    const user = userEvent.setup();
    let resolveInitial!: (v: MapDiscoveryResponse) => void;

    repoMocks.discoverAlumniMap
      .mockImplementationOnce(
        () =>
          new Promise<MapDiscoveryResponse>((resolve) => {
            resolveInitial = resolve;
          })
      )
      .mockResolvedValueOnce({
        ...sampleResponse,
        clusters: [
          {
            ...sampleResponse.clusters[0],
            clusterId: 'city:us-ny-new-york',
            label: 'New York Metro, US',
            countryCode: 'US',
            countryName: 'United States',
            regionCode: 'US-NY',
            regionName: 'New York',
            cityId: 'us-ny-new-york',
            cityName: 'New York Metro',
            alumniCount: 8,
            mentorCount: 4,
          },
        ],
      })
      .mockResolvedValue(sampleResponse);

    render(<GlobalAlumniMap identity={studentIdentity} onNotice={vi.fn()} />);

    await waitFor(() => expect(repoMocks.discoverAlumniMap).toHaveBeenCalledTimes(1));
    await user.selectOptions(document.getElementById('map-filter-country') as HTMLSelectElement, 'US');

    expect(await screen.findByText('New York Metro, US', { selector: 'div.font-bold' })).toBeInTheDocument();

    // Stale first response must NOT overwrite US filter result
    resolveInitial(sampleResponse);
    await Promise.resolve();
    expect(screen.queryByText('Chennai, IN', { selector: 'div.font-bold' })).not.toBeInTheDocument();

    // Reset filters restores All Countries cleanly
    await user.click(screen.getByRole('button', { name: /Reset Filters/i }));
    expect(await screen.findByText('Chennai, IN', { selector: 'div.font-bold' })).toBeInTheDocument();

    // Tile error triggers Map fallback -> List View
    fireEvent.click(screen.getByTestId('mock-tile-error-trigger'));
    expect(await screen.findByText(/Map Tiles Temporarily Unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Switch to List View/i }));
    expect(screen.queryByTestId('leaflet-map-container')).not.toBeInTheDocument();
    expect(screen.getByText(/Disclosed Geographic Alumni Hubs/i)).toBeInTheDocument();
  });

  it('supports verified alumni opt-in consent, city update, disable sharing, and error/empty recovery', async () => {
    const user = userEvent.setup();
    const onNotice = vi.fn();

    repoMocks.discoverAlumniMap
      .mockRejectedValueOnce(new Error('Discovery temporarily unavailable'))
      .mockResolvedValueOnce({
        ...sampleResponse,
        clusters: [],
      });

    const { rerender } = render(<GlobalAlumniMap identity={alumniIdentity} onNotice={onNotice} />);

    expect(await screen.findByText(/Discovery temporarily unavailable/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(await screen.findByText(/No Disclosed Geographic Hubs Available/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Share My City/i }));
    await user.click(screen.getByRole('button', { name: /Enable Location Sharing/i }));
    await user.click(screen.getByRole('button', { name: /Confirm & Enable Sharing/i }));
    expect(
      screen.getByText(/Please confirm that only your approximate city hub will be shared/i)
    ).toBeInTheDocument();

    const enabledLoc = {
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
    };
    repoMocks.enableLocationSharing.mockResolvedValueOnce({ ok: true, location: enabledLoc });
    repoMocks.discoverAlumniMap.mockResolvedValueOnce({ ...sampleResponse, myLocation: enabledLoc });

    await user.click(
      screen.getByRole('checkbox', {
        name: /I consent to contributing my selected approximate city hub/i,
      })
    );
    await user.click(screen.getByRole('button', { name: /Confirm & Enable Sharing/i }));

    await waitFor(() =>
      expect(repoMocks.enableLocationSharing).toHaveBeenCalledWith({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      })
    );
    expect(await screen.findByText(/My City: Chennai/i)).toBeInTheDocument();

    const updatedLoc = {
      ...enabledLoc,
      regionCode: 'IN-KA',
      regionName: 'Karnataka',
      cityId: 'in-ka-bengaluru',
      cityName: 'Bengaluru',
    };
    repoMocks.updateLocation.mockResolvedValueOnce({
      ok: true,
      unchanged: false,
      location: updatedLoc,
    });
    repoMocks.discoverAlumniMap.mockResolvedValueOnce({ ...sampleResponse, myLocation: updatedLoc });

    await user.selectOptions(document.getElementById('draft-region') as HTMLSelectElement, 'IN-KA');
    await user.selectOptions(
      document.getElementById('draft-city') as HTMLSelectElement,
      'in-ka-bengaluru'
    );
    await user.click(screen.getByRole('button', { name: /Update City/i }));
    await waitFor(() =>
      expect(repoMocks.updateLocation).toHaveBeenCalledWith({
        countryCode: 'IN',
        regionCode: 'IN-KA',
        cityId: 'in-ka-bengaluru',
      })
    );

    const disabledLoc = {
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
    };
    repoMocks.disableLocationSharing.mockResolvedValueOnce({ ok: true, location: disabledLoc });
    repoMocks.discoverAlumniMap.mockResolvedValueOnce({ ...sampleResponse, myLocation: disabledLoc });

    await user.click(screen.getByRole('button', { name: /Disable Location Sharing/i }));
    expect(await screen.findByRole('button', { name: /Share My City/i })).toBeInTheDocument();
    expect(onNotice).toHaveBeenCalledWith('Location Sharing Disabled', expect.any(String), 'info');

    repoMocks.discoverAlumniMap.mockResolvedValueOnce(sampleResponse);
    rerender(<GlobalAlumniMap identity={studentIdentity} onNotice={onNotice} />);
    expect(await screen.findByRole('button', { name: /Location Privacy/i })).toBeInTheDocument();
  });
});
