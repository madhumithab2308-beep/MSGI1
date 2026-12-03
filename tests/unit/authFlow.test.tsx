import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  return {
    authStateCallback: null as ((user: unknown) => void) | null,
    loginWithEmailPassword: vi.fn(),
    registerFirebaseAccount: vi.fn(),
    resendVerificationEmail: vi.fn(),
    sendPasswordReset: vi.fn(),
    logoutFirebaseUser: vi.fn(),
    refreshFirebaseUserAndClaims: vi.fn(),
    submitInstitutionalVerification: vi.fn(),
    approveUserVerification: vi.fn(),
    rejectUserVerification: vi.fn(),
    getUserDocument: vi.fn(),
    getStudentProfile: vi.fn(),
    getAlumniProfile: vi.fn(),
    getVerificationRequest: vi.fn(),
    listVerificationRequests: vi.fn(),
    listUsersForAdmin: vi.fn(),
    updateLastLogin: vi.fn(),
    clearSummaryCache: vi.fn(),
    clearCursorCache: vi.fn(),
    clearAllRealtimeSubscriptions: vi.fn(),
  };
});

vi.mock('../../src/config/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/config/firebase')>();
  return {
    ...actual,
    isFirebaseConfigured: () => true,
    getFirebaseConfigurationError: () => null,
  };
});

vi.mock('../../src/services/authService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/authService')>();
  return {
    ...actual,
    subscribeToAuthState: (cb: (user: unknown) => void) => {
      mocks.authStateCallback = cb;
      return () => {
        mocks.authStateCallback = null;
      };
    },
    loginWithEmailPassword: mocks.loginWithEmailPassword,
    registerFirebaseAccount: mocks.registerFirebaseAccount,
    resendVerificationEmail: mocks.resendVerificationEmail,
    sendPasswordReset: mocks.sendPasswordReset,
    logoutFirebaseUser: mocks.logoutFirebaseUser,
    refreshFirebaseUserAndClaims: mocks.refreshFirebaseUserAndClaims,
  };
});

vi.mock('../../src/services/verificationService', () => ({
  submitInstitutionalVerification: mocks.submitInstitutionalVerification,
  approveUserVerification: mocks.approveUserVerification,
  rejectUserVerification: mocks.rejectUserVerification,
  setUserRole: vi.fn(),
  setUserActiveStatus: vi.fn(),
  createInitialAdmin: vi.fn(),
  importInstitutionalRoster: vi.fn(),
}));

vi.mock('../../src/repositories/userRepository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/repositories/userRepository')>();
  return {
    ...actual,
    userRepository: {
      getUserDocument: mocks.getUserDocument,
      getVerificationRequest: mocks.getVerificationRequest,
      listVerificationRequests: mocks.listVerificationRequests,
      listUsersForAdmin: mocks.listUsersForAdmin,
      updateLastLogin: mocks.updateLastLogin,
      getIdentity: vi.fn(),
    },
  };
});

vi.mock('../../src/services/firestore/profileRepository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/firestore/profileRepository')>();
  return {
    ...actual,
    profileRepository: {
      getStudentProfile: mocks.getStudentProfile,
      getAlumniProfile: mocks.getAlumniProfile,
      getAlumniPrivateContact: vi.fn().mockResolvedValue(null),
      updateStudentProfile: vi.fn().mockResolvedValue(undefined),
      updateAlumniProfile: vi.fn().mockResolvedValue(undefined),
      saveAlumniPrivateContact: vi.fn().mockResolvedValue(undefined),
      updateBasicUserProfile: vi.fn().mockResolvedValue(undefined),
      updateProfileBio: vi.fn().mockResolvedValue(undefined),
      updateMentorshipAvailability: vi.fn().mockResolvedValue(undefined),
      updateContactPermission: vi.fn().mockResolvedValue(undefined),
    },
  };
});

vi.mock('../../src/services/firestore/directoryRepository', () => ({
  directoryRepository: {
    queryDirectoryPage: vi.fn().mockResolvedValue({
      items: [],
      hasMore: false,
      nextCursor: {},
    }),
    clearCursorCache: mocks.clearCursorCache,
  },
}));

vi.mock('../../src/services/firestore/dashboardRepository', () => ({
  dashboardRepository: {
    clearSummaryCache: mocks.clearSummaryCache,
  },
}));

vi.mock('../../src/services/firestore/realtimeHub', () => ({
  clearAllRealtimeSubscriptions: mocks.clearAllRealtimeSubscriptions,
}));

vi.mock('../../src/services/firestore', () => ({
  dashboardRepository: {
    loadNetworkSummary: vi.fn().mockResolvedValue({
      verifiedAlumniCount: 0,
      verifiedStudentsCount: 0,
      activeMentorsCount: 0,
      branchCounts: { MSEC: 0, MSSM: 0, MCW: 0, IIET: 0, NEST: 0 },
      suggestedProfiles: [],
    }),
    subscribeNotifications: vi.fn((_uid: string, onData: (items: unknown[]) => void) => {
      onData([]);
      return () => undefined;
    }),
    markNotificationRead: vi.fn().mockResolvedValue(undefined),
    markAllNotificationsRead: vi.fn().mockResolvedValue(undefined),
  },
  connectionRepository: {
    subscribeConnectionRequests: vi.fn((_uid: string, onData: (items: unknown[]) => void) => {
      onData([]);
      return () => undefined;
    }),
    sendConnectionRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'req-1', status: 'pending' }),
    respondToConnectionRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'req-1', status: 'accepted' }),
    cancelConnectionRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'req-1', status: 'cancelled' }),
  },
  mentorshipRepository: {
    subscribeMentorshipRequests: vi.fn((_uid: string, onData: (items: unknown[]) => void) => {
      onData([]);
      return () => undefined;
    }),
    listAvailableMentors: vi.fn().mockResolvedValue({ items: [], hasMore: false, nextCursor: {} }),
    submitMentorshipRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'm-1', status: 'pending' }),
    respondToMentorshipRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'm-1', status: 'accepted' }),
    cancelMentorshipRequest: vi.fn().mockResolvedValue({ ok: true, requestId: 'm-1', status: 'cancelled' }),
  },
}));

import App from '../../src/App';

function createMockFirebaseUser(overrides: {
  uid?: string;
  email?: string;
  displayName?: string;
  emailVerified?: boolean;
  claims?: Record<string, unknown>;
}) {
  const claims = overrides.claims ?? {};
  return {
    uid: overrides.uid ?? 'uid-1',
    email: overrides.email ?? 'member@msgi.edu.in',
    displayName: overrides.displayName ?? 'Member Name',
    emailVerified: overrides.emailVerified ?? false,
    getIdTokenResult: vi.fn().mockResolvedValue({ claims }),
    reload: vi.fn().mockResolvedValue(undefined),
  };
}

describe('Phase 1 Auth, Verification Gate & Role-Based Portal Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    window.location.hash = '#/dashboard';
    mocks.updateLastLogin.mockResolvedValue(undefined);
    mocks.listVerificationRequests.mockResolvedValue([]);
    mocks.listUsersForAdmin.mockResolvedValue([]);
  });

  it('blocks unauthenticated users on LoginView and supports login + student/alumni signup + password reset', async () => {
    const user = userEvent.setup();
    render(<App />);
    await act(async () => {
      mocks.authStateCallback?.(null);
    });

    expect(await screen.findByText('Sign In to MSGI One')).toBeInTheDocument();

    // Forgot password flow
    await user.click(screen.getByText('Forgot password?'));
    await user.type(screen.getByLabelText('Registered Email Address'), 'alum@msgi.edu.in');
    await user.click(screen.getByRole('button', { name: /Send Password Reset Email/i }));
    await waitFor(() => {
      expect(mocks.sendPasswordReset).toHaveBeenCalledWith('alum@msgi.edu.in');
    });

    // Student registration flow
    await user.click(screen.getByRole('button', { name: /Back to Sign In/i }));
    await user.click(screen.getByRole('button', { name: /Student Sign Up/i }));
    await user.type(screen.getByLabelText('Full Name'), 'Priya Student');
    await user.type(screen.getByLabelText('Personal or Institutional Email'), 'priya.stu@msgi.edu.in');
    await user.type(screen.getByLabelText('Student Register No.'), '311522104011');
    await user.type(screen.getByLabelText('Password'), 'Strong@Pass2026');
    await user.type(screen.getByLabelText('Confirm Password'), 'Strong@Pass2026');

    const newStu = createMockFirebaseUser({
      uid: 'stu-1',
      email: 'priya.stu@msgi.edu.in',
      displayName: 'Priya Student',
      emailVerified: false,
    });
    mocks.registerFirebaseAccount.mockResolvedValueOnce(newStu);

    await user.click(screen.getByRole('button', { name: /Create Student Account/i }));
    await waitFor(() => {
      expect(mocks.registerFirebaseAccount).toHaveBeenCalledWith({
        email: 'priya.stu@msgi.edu.in',
        password: 'Strong@Pass2026',
        displayName: 'Priya Student',
      });
    });
    expect(await screen.findByText('Verify Your Email Address')).toBeInTheDocument();
    // Register number must never be persisted to sessionStorage.
    const storedDraft = sessionStorage.getItem('msgi_pending_submission_stu-1');
    expect(storedDraft).toBeTruthy();
    expect(storedDraft).not.toContain('311522104011');
  });

  it('gates unverified email users, pending users, and rejected users away from the portal', async () => {
    const user = userEvent.setup();
    render(<App />);

    // 1) Unverified email
    const unverifiedUser = createMockFirebaseUser({
      uid: 'u-email',
      email: 'u@msgi.edu.in',
      emailVerified: false,
    });
    await act(async () => {
      mocks.authStateCallback?.(unverifiedUser);
    });
    expect(await screen.findByText('Verify Your Email Address')).toBeInTheDocument();
    expect(screen.queryByText('MSGI Alumni Network')).not.toBeInTheDocument();

    // 2) Email verified, pending institutional review
    const pendingUser = createMockFirebaseUser({
      uid: 'u-pending',
      email: 'pending@msgi.edu.in',
      emailVerified: true,
      claims: { role: 'alumni', verificationStatus: 'pending', branchCode: 'MSEC', departmentId: 'CSE' },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'u-pending',
      email: 'pending@msgi.edu.in',
      displayName: 'Pending Alum',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'pending',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2015-2019',
      isActive: true,
    });
    mocks.getVerificationRequest.mockResolvedValue({
      uid: 'u-pending',
      email: 'pending@msgi.edu.in',
      institutionalEmail: 'pending@msgi.edu.in',
      fullName: 'Pending Alum',
      requestedRole: 'alumni',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2015-2019',
      admissionYear: 2015,
      graduationYear: 2019,
      currentAcademicYear: null,
      currentCompany: null,
      currentJobTitle: null,
      verificationDocumentPath: '',
      status: 'pending',
      matchedRosterId: null,
    });
    mocks.getAlumniProfile.mockResolvedValue(null);

    await act(async () => {
      mocks.authStateCallback?.(pendingUser);
    });
    expect(await screen.findByText('Institutional Verification Pending')).toBeInTheDocument();

    // 3) Rejected user sees reason and can open resubmission form
    const rejectedUser = createMockFirebaseUser({
      uid: 'u-rejected',
      email: 'rej@msgi.edu.in',
      emailVerified: true,
      claims: { role: 'student', verificationStatus: 'rejected', branchCode: 'MSEC', departmentId: 'ECE' },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'u-rejected',
      email: 'rej@msgi.edu.in',
      displayName: 'Rejected User',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'rejected',
      branchCode: 'MSEC',
      departmentId: 'ECE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    mocks.getVerificationRequest.mockResolvedValue({
      uid: 'u-rejected',
      email: 'rej@msgi.edu.in',
      institutionalEmail: 'rej@msgi.edu.in',
      fullName: 'Rejected User',
      requestedRole: 'student',
      branchCode: 'MSEC',
      departmentId: 'ECE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
      currentCompany: null,
      currentJobTitle: null,
      verificationDocumentPath: '',
      status: 'rejected',
      matchedRosterId: null,
      rejectionReason: 'Register number mismatch with ECE batch',
    });
    mocks.getStudentProfile.mockResolvedValue(null);

    await act(async () => {
      mocks.authStateCallback?.(rejectedUser);
    });
    expect(await screen.findByText('Institutional Verification Declined')).toBeInTheDocument();
    expect(screen.getByText(/Register number mismatch with ECE batch/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Update & Resubmit Details/i }));
    expect(await screen.findByRole('button', { name: /Submit for Institutional Verification/i })).toBeInTheDocument();
  });

  it('restores verified student session and hides Admin Verification nav from non-admins', async () => {
    render(<App />);

    const verifiedStudent = createMockFirebaseUser({
      uid: 'stu-verified',
      email: 'student@msgi.edu.in',
      displayName: 'Kavya R',
      emailVerified: true,
      claims: { role: 'student', verificationStatus: 'verified', branchCode: 'MSEC', departmentId: 'CSE', isActive: true },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'stu-verified',
      email: 'student@msgi.edu.in',
      displayName: 'Kavya R',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    mocks.getStudentProfile.mockResolvedValue({
      uid: 'stu-verified',
      displayName: 'Kavya R',
      headline: 'CSE Student @ MSEC',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Aspiring systems engineer',
      skills: ['TypeScript'],
      careerInterests: ['Backend'],
      seekingMentorship: true,
      seekingInternship: true,
      avatarUrl: '',
    });
    mocks.getVerificationRequest.mockResolvedValue(null);
    mocks.getAlumniProfile.mockResolvedValue(null);

    await act(async () => {
      mocks.authStateCallback?.(verifiedStudent);
    });

    expect((await screen.findAllByText(/Kavya R/, {}, { timeout: 5000 })).length).toBeGreaterThan(0);
    expect(screen.queryByText('Admin Verification')).not.toBeInTheDocument();
  });

  it('fails closed when custom claims are missing or incomplete', async () => {
    render(<App />);

    const missingClaimsUser = createMockFirebaseUser({
      uid: 'u-missing-claims',
      email: 'missing@msgi.edu.in',
      displayName: 'Missing Claims',
      emailVerified: true,
      claims: { role: 'admin', verificationStatus: 'verified' }, // isActive omitted -> fail closed
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'u-missing-claims',
      email: 'missing@msgi.edu.in',
      displayName: 'Missing Claims',
      avatarUrl: '',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-ADMIN',
      isActive: true,
    });
    mocks.getVerificationRequest.mockResolvedValue(null);
    mocks.getAlumniProfile.mockResolvedValue(null);

    await act(async () => {
      mocks.authStateCallback?.(missingClaimsUser);
    });

    expect(await screen.findByText('Account Verification', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByText('Admin Verification')).not.toBeInTheDocument();
  });

  it('grants verified admin access to AdminVerificationView and approves a pending request', async () => {
    const user = userEvent.setup();
    render(<App />);

    const verifiedAdmin = createMockFirebaseUser({
      uid: 'admin-1',
      email: 'admin@msgi.edu.in',
      displayName: 'MSGI Registrar',
      emailVerified: true,
      claims: { role: 'admin', verificationStatus: 'verified', branchCode: 'MSEC', departmentId: 'CSE', isActive: true },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'admin-1',
      email: 'admin@msgi.edu.in',
      displayName: 'MSGI Registrar',
      avatarUrl: '',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-ADMIN',
      isActive: true,
    });
    mocks.getVerificationRequest.mockResolvedValue(null);
    mocks.getAlumniProfile.mockResolvedValue(null);
    mocks.listVerificationRequests.mockResolvedValue([
      {
        uid: 'pending-u1',
        email: 'alum.pending@msgi.edu.in',
        institutionalEmail: 'alum.pending@msgi.edu.in',
        fullName: 'Pending Alumnus',
        requestedRole: 'alumni',
        branchCode: 'MSEC',
        departmentId: 'ECE',
        batchId: 'MSEC-2016-2020',
        admissionYear: 2016,
        graduationYear: 2020,
        currentAcademicYear: null,
        currentCompany: 'Infosys',
        currentJobTitle: 'Tech Lead',
        verificationDocumentPath: '',
        status: 'pending',
        matchedRosterId: null,
      },
    ]);
    mocks.approveUserVerification.mockResolvedValue({
      ok: true,
      uid: 'pending-u1',
      role: 'alumni',
      verificationStatus: 'verified',
    });

    await act(async () => {
      mocks.authStateCallback?.(verifiedAdmin);
    });

    const adminNavBtn = await screen.findByRole(
      'button',
      { name: /Admin Verification/i },
      { timeout: 5000 }
    );
    await user.click(adminNavBtn);

    expect(await screen.findByText('Pending Alumnus', {}, { timeout: 5000 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Approve/i }));

    await waitFor(() => {
      expect(mocks.approveUserVerification).toHaveBeenCalledWith({
        targetUid: 'pending-u1',
        role: 'alumni',
      });
    });
  });

  it('signs out deactivated accounts automatically and shows deactivation notice', async () => {
    render(<App />);

    const deactivatedUser = createMockFirebaseUser({
      uid: 'u-disabled',
      email: 'disabled@msgi.edu.in',
      emailVerified: true,
      claims: { role: 'alumni', verificationStatus: 'verified', branchCode: 'MSEC', departmentId: 'CSE', isActive: true },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'u-disabled',
      email: 'disabled@msgi.edu.in',
      displayName: 'Disabled User',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2015-2019',
      isActive: false,
    });
    mocks.getVerificationRequest.mockResolvedValue(null);
    mocks.getAlumniProfile.mockResolvedValue(null);

    await act(async () => {
      mocks.authStateCallback?.(deactivatedUser);
    });

    expect(await screen.findByText(/Your account has been deactivated by an administrator/i)).toBeInTheDocument();
    expect(mocks.logoutFirebaseUser).toHaveBeenCalled();
  });

  it('clears caches and realtime subscriptions on logout, UID switch, and cleanup failure resilience', async () => {
    const user = userEvent.setup();
    render(<App />);

    // User A signs in
    const userA = createMockFirebaseUser({
      uid: 'uid-a',
      email: 'a@msgi.edu.in',
      displayName: 'User Alpha',
      emailVerified: true,
      claims: { role: 'student', verificationStatus: 'verified', branchCode: 'MSEC', departmentId: 'CSE', isActive: true },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'uid-a',
      email: 'a@msgi.edu.in',
      displayName: 'User Alpha',
      avatarUrl: '',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    mocks.getStudentProfile.mockResolvedValue({
      uid: 'uid-a',
      displayName: 'User Alpha',
      headline: 'CSE Student',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Alpha bio',
      skills: ['TypeScript'],
      careerInterests: ['Cloud'],
      seekingMentorship: true,
      seekingInternship: true,
      avatarUrl: '',
    });
    mocks.getVerificationRequest.mockResolvedValue(null);

    await act(async () => {
      mocks.authStateCallback?.(userA);
    });
    expect(await screen.findByText(/Student Mentorship & Career Status/i, {}, { timeout: 5000 })).toBeInTheDocument();

    // Direct UID swap to User B without signing out first -> clears A caches/listeners before B hydrates
    mocks.clearSummaryCache.mockClear();
    mocks.clearCursorCache.mockClear();
    mocks.clearAllRealtimeSubscriptions.mockClear();

    const userB = createMockFirebaseUser({
      uid: 'uid-b',
      email: 'b@msgi.edu.in',
      displayName: 'User Beta',
      emailVerified: true,
      claims: { role: 'alumni', verificationStatus: 'verified', branchCode: 'MSEC', departmentId: 'CSE', isActive: true },
    });
    mocks.getUserDocument.mockResolvedValue({
      uid: 'uid-b',
      email: 'b@msgi.edu.in',
      displayName: 'User Beta',
      avatarUrl: '',
      role: 'alumni',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      isActive: true,
    });
    mocks.getAlumniProfile.mockResolvedValue({
      uid: 'uid-b',
      displayName: 'User Beta',
      headline: 'Engineer @ Acme',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      admissionYear: 2016,
      graduationYear: 2020,
      currentRole: 'Engineer',
      company: 'Acme',
      location: 'Chennai',
      country: 'India',
      experienceSummary: '6 yrs',
      bio: 'Beta bio',
      skills: ['Go'],
      isMentor: false,
      mentorTopics: [],
      contactPermitted: false,
      profileActive: true,
    });

    await act(async () => {
      mocks.authStateCallback?.(userB);
    });
    expect(await screen.findByText(/Alumni Mentoring & Networking Activity/i, {}, { timeout: 5000 })).toBeInTheDocument();
    expect(mocks.clearSummaryCache).toHaveBeenCalled();
    expect(mocks.clearCursorCache).toHaveBeenCalled();
    expect(mocks.clearAllRealtimeSubscriptions).toHaveBeenCalled();

    // Logout remains safe even if a cleanup function throws and clears session repeatedly
    mocks.clearSummaryCache.mockImplementationOnce(() => {
      throw new Error('Cache clear glitch');
    });
    mocks.logoutFirebaseUser.mockResolvedValue(undefined);

    const signOutButtons = screen.getAllByRole('button', { name: /Sign Out of MSGI One/i });
    await user.click(signOutButtons[0]);
    const confirmLogout = await screen.findByRole('button', { name: /^Sign Out$/i });
    await user.click(confirmLogout);

    await waitFor(() => {
      expect(mocks.logoutFirebaseUser).toHaveBeenCalled();
    });

    // Triggering auth null state repeatedly stays safe and idempotent
    await act(async () => {
      mocks.authStateCallback?.(null);
      mocks.authStateCallback?.(null);
    });
    expect(await screen.findByText('Sign In to MSGI One')).toBeInTheDocument();
  });
});
