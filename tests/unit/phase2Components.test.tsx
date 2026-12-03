import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const repoMocks = vi.hoisted(() => ({
  getStudentProfile: vi.fn(),
  getAlumniProfile: vi.fn(),
  getAlumniPrivateContact: vi.fn(),
  updateStudentProfile: vi.fn(),
  updateAlumniProfile: vi.fn(),
  saveAlumniPrivateContact: vi.fn(),
  updateBasicUserProfile: vi.fn(),
  queryDirectoryPage: vi.fn(),
  listAvailableMentors: vi.fn(),
  submitMentorshipRequest: vi.fn(),
  respondToMentorshipRequest: vi.fn(),
  cancelMentorshipRequest: vi.fn(),
}));

vi.mock('../../src/services/firestore/profileRepository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/firestore/profileRepository')>();
  return {
    ...actual,
    profileRepository: {
      getStudentProfile: repoMocks.getStudentProfile,
      getAlumniProfile: repoMocks.getAlumniProfile,
      getAlumniPrivateContact: repoMocks.getAlumniPrivateContact,
      updateStudentProfile: repoMocks.updateStudentProfile,
      updateAlumniProfile: repoMocks.updateAlumniProfile,
      saveAlumniPrivateContact: repoMocks.saveAlumniPrivateContact,
      updateBasicUserProfile: repoMocks.updateBasicUserProfile,
    },
  };
});

vi.mock('../../src/services/firestore/directoryRepository', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/services/firestore/directoryRepository')>();
  return {
    ...actual,
    directoryRepository: {
      queryDirectoryPage: repoMocks.queryDirectoryPage,
    },
  };
});

vi.mock('../../src/services/firestore/mentorshipRepository', () => ({
  mentorshipRepository: {
    listAvailableMentors: repoMocks.listAvailableMentors,
    submitMentorshipRequest: repoMocks.submitMentorshipRequest,
    respondToMentorshipRequest: repoMocks.respondToMentorshipRequest,
    cancelMentorshipRequest: repoMocks.cancelMentorshipRequest,
  },
}));

import { ProfileView } from '../../src/components/profile/ProfileView';
import { AlumniDirectoryView } from '../../src/components/directory/AlumniDirectoryView';
import { MentorshipView } from '../../src/components/mentorship/MentorshipView';
import { DashboardView } from '../../src/components/dashboard/DashboardView';
import { SettingsView } from '../../src/components/settings/SettingsView';
import { NotificationsView } from '../../src/components/notifications/NotificationsView';
import { PortalIdentity } from '../../src/types/auth';
import { DirectoryMemberCard } from '../../src/types/directory';
import { ConnectionRequestDocument } from '../../src/types/connection';
import { MentorshipRequestDocument } from '../../src/types/mentorship';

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
  bio: 'Interested in distributed systems and cloud engineering.',
  skills: ['TypeScript', 'React'],
  isMentor: false,
  mentorTopics: [],
  contactPermitted: false,
  seekingMentorship: true,
  seekingInternship: true,
  networkingOpen: true,
  currentEducation: 'B.E. CSE Final Year',
  careerInterests: ['Backend'],
  linkedinUrl: 'https://linkedin.com/in/kavya',
  githubUrl: 'https://github.com/kavya',
  isDevelopmentSession: false,
};

const mentorCard: DirectoryMemberCard = {
  uid: 'alum-1',
  memberType: 'alumni',
  displayName: 'Priya Ramaswamy',
  headline: 'Principal Engineer @ CloudScale',
  branchCode: 'MSEC',
  branchName: 'Meenakshi Sundararajan Engineering College',
  departmentId: 'CSE',
  batchId: 'MSEC-2012-2016',
  admissionYear: 2012,
  graduationYear: 2016,
  currentRole: 'Principal Engineer',
  company: 'CloudScale',
  industry: 'Cloud Computing',
  location: 'Bengaluru',
  country: 'India',
  bio: 'Happy to mentor MSEC students on backend architecture.',
  skills: ['Go', 'Kubernetes'],
  careerInterests: [],
  isMentor: true,
  mentorTopics: ['System Design', 'Resume Review'],
  openToInternships: true,
  seekingMentorship: false,
  seekingInternship: false,
  contactPermitted: false,
  avatarUrl: 'https://ui-avatars.com/api/?name=Priya',
};

describe('Phase 2 Real Firestore UI Integration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads and saves student profile fields while keeping server-verified fields locked', async () => {
    const user = userEvent.setup();
    const onProfileSaved = vi.fn().mockResolvedValue(undefined);
    const onNotice = vi.fn();

    repoMocks.getStudentProfile.mockResolvedValue({
      uid: 'stu-1',
      displayName: 'Kavya R',
      headline: 'CSE Student @ MSEC',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
      bio: 'Interested in distributed systems and cloud engineering.',
      skills: ['TypeScript', 'React'],
      careerInterests: ['Backend'],
      seekingMentorship: true,
      seekingInternship: true,
      networkingOpen: true,
      currentEducation: 'B.E. CSE Final Year',
      avatarUrl: '',
      linkedinUrl: 'https://linkedin.com/in/kavya',
      githubUrl: 'https://github.com/kavya',
      profileActive: true,
    });
    repoMocks.updateStudentProfile.mockResolvedValue(undefined);

    render(
      <ProfileView
        identity={studentIdentity}
        onProfileSaved={onProfileSaved}
        onToggleMentorship={vi.fn().mockResolvedValue(undefined)}
        onNotice={onNotice}
      />
    );

    expect(await screen.findByText(/Profile Completion/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Edit Profile/i }));
    expect(screen.getByText(/server-verified and locked/i)).toBeInTheDocument();

    const bioInput = screen.getByDisplayValue(/Interested in distributed systems/i);
    await user.clear(bioInput);
    await user.type(bioInput, 'Updated Firestore bio for final year CSE.');
    await user.click(screen.getByRole('button', { name: /Save Profile Changes/i }));

    await waitFor(() => {
      expect(repoMocks.updateStudentProfile).toHaveBeenCalledWith(
        'stu-1',
        expect.objectContaining({
          bio: 'Updated Firestore bio for final year CSE.',
        }),
        {
          branchCode: 'MSEC',
          departmentId: 'CSE',
          batchId: 'MSEC-2022-2026',
        }
      );
    });
    expect(onProfileSaved).toHaveBeenCalled();
  });

  it('renders directory cards, error states, and connection actions without duplicate pages', async () => {
    const user = userEvent.setup();
    const onSendConnection = vi.fn().mockResolvedValue(undefined);

    repoMocks.queryDirectoryPage
      .mockResolvedValueOnce({
        items: [mentorCard],
        hasMore: true,
        nextCursor: { alumniCursor: 'alum:alum-1' },
      })
      .mockResolvedValueOnce({
        items: [
          mentorCard,
          { ...mentorCard, uid: 'alum-2', displayName: 'Vikram Menon' },
        ],
        hasMore: false,
        nextCursor: {},
      });

    render(
      <AlumniDirectoryView
        currentUid="stu-1"
        connectionsByPartnerUid={{}}
        onSendConnection={onSendConnection}
        onCancelConnection={vi.fn().mockResolvedValue(undefined)}
        onAcceptConnection={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(await screen.findByText('Priya Ramaswamy')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Load More Verified Members/i }));
    expect(await screen.findByText('Vikram Menon')).toBeInTheDocument();
    expect(screen.getAllByText('Priya Ramaswamy')).toHaveLength(1);

    await user.click(screen.getAllByRole('button', { name: /^Connect$/i })[0]);
    expect(onSendConnection).toHaveBeenCalledWith(mentorCard);
  });

  it('supports mentorship discovery, booking submission, and mentor/mentee request management', async () => {
    const user = userEvent.setup();
    const onNotice = vi.fn();

    repoMocks.listAvailableMentors.mockResolvedValue({
      items: [mentorCard],
      hasMore: false,
      nextCursor: {},
    });
    repoMocks.submitMentorshipRequest.mockResolvedValue({
      ok: true,
      requestId: 'm-new',
      status: 'pending',
    });
    repoMocks.respondToMentorshipRequest.mockResolvedValue({
      ok: true,
      requestId: 'm-in',
      status: 'accepted',
    });

    const requests: MentorshipRequestDocument[] = [
      {
        requestId: 'm-in',
        participantUids: ['stu-2', 'stu-1'],
        menteeUid: 'stu-2',
        menteeName: 'Asha S',
        menteeRole: 'student',
        menteeBranchCode: 'MSEC',
        menteeDepartmentId: 'CSE',
        menteeBatchId: 'MSEC-2023-2027',
        menteeAvatarUrl: '',
        mentorUid: 'stu-1',
        mentorName: 'Kavya R',
        mentorHeadline: 'CSE',
        mentorCompany: 'MSEC',
        mentorBranchCode: 'MSEC',
        mentorDepartmentId: 'CSE',
        mentorBatchId: 'MSEC-2022-2026',
        mentorAvatarUrl: '',
        topic: 'Internship Prep',
        preferredFormat: '1:1 Video',
        message: 'Looking for guidance on projects.',
        status: 'pending',
      },
    ];

    render(
      <MentorshipView
        currentUid="stu-1"
        canRegisterAsMentor={false}
        isCurrentUserMentor={false}
        mentorshipRequests={requests}
        onToggleMentorAvailability={vi.fn().mockResolvedValue(undefined)}
        onNotice={onNotice}
      />
    );

    expect(await screen.findByText('Priya Ramaswamy')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Request Session/i }));

    const msgBox = screen.getByPlaceholderText(/Share your background/i);
    await user.type(msgBox, 'Would love to review my distributed systems project.');
    await user.click(screen.getByRole('button', { name: /Submit Mentorship Request/i }));

    await waitFor(() => {
      expect(repoMocks.submitMentorshipRequest).toHaveBeenCalledWith({
        mentorUid: 'alum-1',
        topic: 'System Design',
        preferredFormat: '1:1 Video',
        message: 'Would love to review my distributed systems project.',
      });
    });

    // Switched to Requests & History tab automatically after submit
    expect(await screen.findByText(/Incoming Mentorship Requests \(1\)/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Accept/i }));
    await waitFor(() => {
      expect(repoMocks.respondToMentorshipRequest).toHaveBeenCalledWith({
        requestId: 'm-in',
        decision: 'accept',
      });
    });
  });

  it('renders authenticated student dashboard with real summary counts, connections, and empty states', async () => {
    repoMocks.queryDirectoryPage.mockResolvedValue({
      items: [],
      hasMore: false,
      nextCursor: {},
    });

    const connections: ConnectionRequestDocument[] = [
      {
        requestId: 'alum-1__stu-1',
        participantUids: ['stu-1', 'alum-1'],
        senderUid: 'alum-1',
        receiverUid: 'stu-1',
        senderName: 'Priya Ramaswamy',
        senderRole: 'alumni',
        senderBranchCode: 'MSEC',
        senderDepartmentId: 'CSE',
        senderBatchId: 'MSEC-2012-2016',
        senderAvatarUrl: '',
        receiverName: 'Kavya R',
        receiverRole: 'student',
        receiverBranchCode: 'MSEC',
        receiverDepartmentId: 'CSE',
        receiverBatchId: 'MSEC-2022-2026',
        receiverAvatarUrl: '',
        status: 'pending',
        message: 'Happy to connect!',
      },
    ];

    render(
      <DashboardView
        identity={studentIdentity}
        summary={{
          verifiedAlumniCount: 12,
          verifiedStudentsCount: 25,
          activeMentorsCount: 4,
          branchCounts: { MSEC: 10, MSSM: 2, MCW: 0, IIET: 0, NEST: 0 },
          suggestedProfiles: [mentorCard],
        }}
        isLoadingSummary={false}
        summaryError={null}
        onRetrySummary={vi.fn()}
        connectionRequests={connections}
        mentorshipRequests={[]}
        connectionsByPartnerUid={{ 'alum-1': connections[0] }}
        onSelectTab={vi.fn()}
        onSendConnection={vi.fn().mockResolvedValue(undefined)}
        onAcceptConnection={vi.fn().mockResolvedValue(undefined)}
        onRejectConnection={vi.fn().mockResolvedValue(undefined)}
        onCancelConnection={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText('Student Mentorship & Career Status')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.getByText('25')).toBeInTheDocument();
    expect(screen.getByText(/Incoming Requests \(1\)/i)).toBeInTheDocument();
    expect(screen.getAllByText('Priya Ramaswamy').length).toBeGreaterThan(0);
    expect(screen.queryByText(/12,500\+/)).not.toBeInTheDocument();
    expect(
      await screen.findByText(/No verified MSEC alumni matched your search or filters/i)
    ).toBeInTheDocument();
  });

  it('shows Continue Searching when directory scan limit yields 0 items with more batches remaining and resets on filter change', async () => {
    const user = userEvent.setup();
    const continueCursor = { alumniCursor: 'alum:alum-40' };

    repoMocks.queryDirectoryPage
      .mockResolvedValueOnce({
        items: [],
        hasMore: true,
        scannedExhausted: false,
        nextCursor: continueCursor,
      })
      .mockResolvedValueOnce({
        items: [mentorCard],
        hasMore: false,
        scannedExhausted: true,
        nextCursor: {},
      })
      .mockResolvedValueOnce({
        items: [{ ...mentorCard, uid: 'alum-2', displayName: 'Deepak K' }],
        hasMore: false,
        scannedExhausted: true,
        nextCursor: {},
      });

    render(
      <AlumniDirectoryView
        currentUid="stu-1"
        connectionsByPartnerUid={{}}
        onSendConnection={vi.fn().mockResolvedValue(undefined)}
        onCancelConnection={vi.fn().mockResolvedValue(undefined)}
        onAcceptConnection={vi.fn().mockResolvedValue(undefined)}
      />
    );

    const continueBtn = await screen.findByRole('button', { name: /Continue Searching/i });
    expect(screen.queryByText(/No matching verified members found/i)).not.toBeInTheDocument();

    await user.click(continueBtn);
    expect(await screen.findByText('Priya Ramaswamy')).toBeInTheDocument();

    // Changing search filter resets pagination cursor and renders fresh results
    const searchInput = screen.getByPlaceholderText(/Search by name/i);
    await user.type(searchInput, 'Deepak');

    expect(await screen.findByText('Deepak K')).toBeInTheDocument();
    expect(screen.queryByText('Priya Ramaswamy')).not.toBeInTheDocument();
  });

  it('hides alumni toggles and shows guidance for admin without alumni profile, while enabling toggles for promoted admin', async () => {
    const user = userEvent.setup();
    const adminOnlyIdentity: PortalIdentity = {
      ...studentIdentity,
      uid: 'admin-only-1',
      displayName: 'MSGI Registrar',
      role: 'Portal Administrator',
      userRole: 'admin',
      hasAlumniProfile: false,
    };

    const { rerender } = render(
      <SettingsView
        identity={adminOnlyIdentity}
        isEmailVerified={true}
        onRefreshClaims={vi.fn().mockResolvedValue(undefined)}
        onToggleContactPermission={vi.fn()}
        onToggleMentorship={vi.fn()}
        onLogoutClick={vi.fn()}
      />
    );

    expect(
      screen.getByText(/Your administrator account does not have a public alumni directory profile/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Visible|Restricted/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accepting|Paused/i })).not.toBeInTheDocument();

    const onToggleContact = vi.fn();
    const onToggleMentorship = vi.fn();
    rerender(
      <SettingsView
        identity={{
          ...adminOnlyIdentity,
          uid: 'admin-promoted-1',
          hasAlumniProfile: true,
          contactPermitted: true,
          isMentor: false,
        }}
        isEmailVerified={true}
        onRefreshClaims={vi.fn().mockResolvedValue(undefined)}
        onToggleContactPermission={onToggleContact}
        onToggleMentorship={onToggleMentorship}
        onLogoutClick={vi.fn()}
      />
    );

    await user.click(screen.getByRole('button', { name: /Visible/i }));
    await user.click(screen.getByRole('button', { name: /Paused/i }));
    expect(onToggleContact).toHaveBeenCalledTimes(1);
    expect(onToggleMentorship).toHaveBeenCalledTimes(1);
  });

  it('displays non-sensitive ErrorState with retry action in NotificationsView when sync fails', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <NotificationsView
        notifications={[]}
        error="Permission denied while loading alerts."
        onRetry={onRetry}
        onMarkAsRead={vi.fn()}
        onMarkAllAsRead={vi.fn()}
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByText('Unable to Sync Notifications')).toBeInTheDocument();
    expect(screen.getByText('Permission denied while loading alerts.')).toBeInTheDocument();
    expect(screen.queryByText('No notifications')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Try Again/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
