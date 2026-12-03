import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Briefcase, CalendarDays, MessageSquare } from 'lucide-react';
import { Sidebar } from '../layout/Sidebar';
import { Topbar } from '../layout/Topbar';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { EmptyState, ErrorState, LoadingState } from '../common/StateViews';
import { DashboardView } from '../dashboard/DashboardView';
import { MsgiBranches } from '../dashboard/MsgiBranches';
import { LogoutModal } from '../modals/LogoutModal';
import { ConnectModal } from '../modals/ConnectModal';
import { useAuth } from '../../context/AuthContext';
import { useNavigation } from '../../hooks/useNavigation';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import {
  connectionRepository,
  dashboardRepository,
  DashboardNetworkSummary,
  mentorshipRepository,
} from '../../services/firestore';
import { AlumniProfile, NotificationItem, ToastMessage } from '../../types';
import { PortalIdentity } from '../../types/auth';
import { ConnectionRequestDocument } from '../../types/connection';
import { DirectoryMemberCard } from '../../types/directory';
import { MentorshipRequestDocument } from '../../types/mentorship';

const AlumniDirectoryView = lazy(() =>
  import('../directory/AlumniDirectoryView').then((mod) => ({
    default: mod.AlumniDirectoryView,
  }))
);
const MentorshipView = lazy(() =>
  import('../mentorship/MentorshipView').then((mod) => ({
    default: mod.MentorshipView,
  }))
);
const ProfileView = lazy(() =>
  import('../profile/ProfileView').then((mod) => ({ default: mod.ProfileView }))
);
const SettingsView = lazy(() =>
  import('../settings/SettingsView').then((mod) => ({ default: mod.SettingsView }))
);
const NotificationsView = lazy(() =>
  import('../notifications/NotificationsView').then((mod) => ({
    default: mod.NotificationsView,
  }))
);
const AdminVerificationView = lazy(() =>
  import('../admin/AdminVerificationView').then((mod) => ({
    default: mod.AdminVerificationView,
  }))
);
const GlobalAlumniMap = lazy(() =>
  import('../dashboard/GlobalAlumniMap').then((mod) => ({
    default: mod.GlobalAlumniMap,
  }))
);

export interface AuthenticatedPortalProps {
  identity: PortalIdentity;
  onAddToast: (title: string, message: string, type?: ToastMessage['type']) => void;
  onLogout: () => void;
}

export const AuthenticatedPortal: React.FC<AuthenticatedPortalProps> = ({
  identity,
  onAddToast,
  onLogout,
}) => {
  const {
    isEmailVerified,
    refreshClaims,
    refreshIdentity,
    toggleMentorAvailability,
    toggleContactPermission,
  } = useAuth();
  const { currentTab, navigate } = useNavigation('dashboard');

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [preselectedMentor, setPreselectedMentor] = useState<DirectoryMemberCard | null>(null);

  const [dashboardSummary, setDashboardSummary] = useState<DashboardNetworkSummary | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const [connectionRequests, setConnectionRequests] = useState<ConnectionRequestDocument[]>([]);
  const [mentorshipRequests, setMentorshipRequests] = useState<MentorshipRequestDocument[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const [notificationRetrySeq, setNotificationRetrySeq] = useState(0);

  const { uid: identityUid, userRole: identityRole, branchCode: identityBranchCode } = identity;

  const loadSummary = useCallback(
    async (forceRefresh = false) => {
      setIsLoadingSummary(true);
      setSummaryError(null);
      try {
        const summary = await dashboardRepository.loadNetworkSummary(
          {
            uid: identityUid,
            userRole: identityRole,
            branchCode: identityBranchCode,
          },
          { forceRefresh }
        );
        setDashboardSummary(summary);
      } catch (err) {
        setSummaryError(
          err instanceof Error ? err.message : 'Unable to load verified network summary.'
        );
      } finally {
        setIsLoadingSummary(false);
      }
    },
    [identityUid, identityRole, identityBranchCode]
  );

  useEffect(() => {
    void Promise.resolve().then(() => loadSummary(false));
  }, [loadSummary]);

  // Real-time listeners for connections, mentorship requests, and notifications (unsubscribed on unmount)
  useEffect(() => {
    let active = true;

    const unsubConnections = connectionRepository.subscribeConnectionRequests(
      identity.uid,
      (items) => {
        if (active) setConnectionRequests(items);
      },
      (errMsg) => {
        if (active) onAddToast('Connections Sync Notice', errMsg, 'warning');
      }
    );

    const unsubMentorship = mentorshipRepository.subscribeMentorshipRequests(
      identity.uid,
      (items) => {
        if (active) setMentorshipRequests(items);
      },
      (errMsg) => {
        if (active) onAddToast('Mentorship Sync Notice', errMsg, 'warning');
      }
    );

    const unsubNotifications = dashboardRepository.subscribeNotifications(
      identity.uid,
      (items) => {
        if (!active) return;
        setNotificationError(null);
        setNotifications(items);
      },
      (errMsg) => {
        if (!active) return;
        setNotificationError(errMsg);
        onAddToast('Notifications Sync Notice', errMsg, 'warning');
      }
    );

    return () => {
      active = false;
      unsubConnections();
      unsubMentorship();
      unsubNotifications();
    };
  }, [identity.uid, onAddToast, notificationRetrySeq]);

  const { connectionsByPartnerUid, existingPartnerUids } = useMemo(() => {
    const map: Record<string, ConnectionRequestDocument> = {};
    const partnerSet = new Set<string>();
    for (const req of connectionRequests) {
      const partnerUid = req.senderUid === identity.uid ? req.receiverUid : req.senderUid;
      const existing = map[partnerUid];
      const isIncomingPendingOrAccepted = req.status === 'accepted' || req.status === 'pending';
      const isExistingActive = existing?.status === 'accepted' || existing?.status === 'pending';
      if (!existing || (isIncomingPendingOrAccepted && !isExistingActive)) {
        map[partnerUid] = req;
      }
      if (isIncomingPendingOrAccepted) {
        partnerSet.add(partnerUid);
      }
    }
    return { connectionsByPartnerUid: map, existingPartnerUids: partnerSet };
  }, [connectionRequests, identity.uid]);

  const topbarAlumniSuggestions: AlumniProfile[] = useMemo(() => {
    return (dashboardSummary?.suggestedProfiles ?? []).map((m) => ({
      id: m.uid,
      name: m.displayName,
      headline: m.headline,
      branchCode: m.branchCode,
      branchName: m.branchName,
      batch: m.graduationYear,
      department: m.departmentId,
      deptShort: m.departmentId,
      role: m.currentRole,
      company: m.company,
      location: m.location,
      country: m.country,
      avatar: m.avatarUrl,
      bio: m.bio,
      skills: m.skills,
      isMentor: m.isMentor,
      mentorTopics: m.mentorTopics,
      connectionStatus:
        connectionsByPartnerUid[m.uid]?.status === 'accepted'
          ? 'connected'
          : connectionsByPartnerUid[m.uid]?.status === 'pending'
            ? 'pending'
            : 'none',
      mutualConnections: 0,
      contactPermitted: m.contactPermitted,
    }));
  }, [connectionsByPartnerUid, dashboardSummary?.suggestedProfiles]);

  const unreadNotificationsCount = notifications.filter((n) => n.unread).length;

  const handleSendConnection = useCallback(
    async (member: DirectoryMemberCard) => {
      try {
        await connectionRepository.sendConnectionRequest({
          receiverUid: member.uid,
          message: `Hi ${member.displayName}, would love to connect on MSGI One!`,
        });
        onAddToast(
          'Connection Request Sent',
          `Request sent to ${member.displayName}.`,
          'success'
        );
      } catch (err) {
        onAddToast(
          'Connection Failed',
          err instanceof Error ? err.message : 'Unable to send connection request.',
          'warning'
        );
      }
    },
    [onAddToast]
  );

  const handleSendModalConnection = useCallback(
    async (receiverUid: string, receiverName: string, note: string) => {
      await connectionRepository.sendConnectionRequest({
        receiverUid,
        message: note,
      });
      onAddToast('Connection Request Sent', `Request sent to ${receiverName}.`, 'success');
    },
    [onAddToast]
  );

  const handleAcceptConnection = useCallback(
    async (requestId: string) => {
      try {
        await connectionRepository.respondToConnectionRequest({
          requestId,
          decision: 'accept',
        });
        onAddToast('Connection Accepted', 'You are now connected on MSGI One.', 'success');
      } catch (err) {
        onAddToast(
          'Accept Failed',
          err instanceof Error ? err.message : 'Unable to accept request.',
          'warning'
        );
      }
    },
    [onAddToast]
  );

  const handleRejectConnection = useCallback(
    async (requestId: string) => {
      try {
        await connectionRepository.respondToConnectionRequest({
          requestId,
          decision: 'reject',
        });
        onAddToast('Request Declined', 'Connection request declined.', 'info');
      } catch (err) {
        onAddToast(
          'Decline Failed',
          err instanceof Error ? err.message : 'Unable to decline request.',
          'warning'
        );
      }
    },
    [onAddToast]
  );

  const handleCancelConnection = useCallback(
    async (requestId: string) => {
      try {
        await connectionRepository.cancelConnectionRequest({ requestId });
        onAddToast('Request Cancelled', 'Your pending connection request was cancelled.', 'info');
      } catch (err) {
        onAddToast(
          'Cancel Failed',
          err instanceof Error ? err.message : 'Unable to cancel request.',
          'warning'
        );
      }
    },
    [onAddToast]
  );

  const handleBookMentorshipFromDirectory = useCallback(
    (member: DirectoryMemberCard) => {
      setPreselectedMentor(member);
      navigate('mentorship');
    },
    [navigate]
  );

  const handleMarkNotificationRead = useCallback(
    (notifId: string) => {
      void dashboardRepository.markNotificationRead(notifId).catch((err) => {
        onAddToast(
          'Notification Update Failed',
          err instanceof Error ? err.message : 'Unable to mark notification as read.',
          'warning'
        );
      });
    },
    [onAddToast]
  );

  const handleClearNotifications = useCallback(() => {
    void dashboardRepository
      .markAllNotificationsRead(identity.uid)
      .then(() => onAddToast('Notifications Cleared', 'All alerts marked as read.', 'info'))
      .catch((err) =>
        onAddToast(
          'Update Failed',
          err instanceof Error ? err.message : 'Unable to mark notifications read.',
          'warning'
        )
      );
  }, [identity.uid, onAddToast]);

  const handleToggleMentorRole = useCallback(async () => {
    try {
      const nextState = await toggleMentorAvailability();
      onAddToast(
        nextState ? 'Mentor Status Active' : 'Mentor Status Paused',
        nextState
          ? 'You are now listed as accepting mentorship requests.'
          : 'Mentorship bookings are paused on your profile.',
        'info'
      );
    } catch (err) {
      onAddToast(
        'Update Failed',
        err instanceof Error ? err.message : 'Unable to update mentorship availability.',
        'warning'
      );
    }
  }, [onAddToast, toggleMentorAvailability]);

  const handleToggleContactVisibility = useCallback(async () => {
    try {
      const nextState = await toggleContactPermission();
      onAddToast(
        nextState ? 'Contact Details Visible' : 'Contact Details Restricted',
        nextState
          ? 'Verified MSGI members can view your permitted contact details.'
          : 'Your contact details are hidden from directory previews.',
        'info'
      );
    } catch (err) {
      onAddToast(
        'Update Failed',
        err instanceof Error ? err.message : 'Unable to update privacy preference.',
        'warning'
      );
    }
  }, [onAddToast, toggleContactPermission]);

  const batchShort = String(identity.batch).slice(-2);

  const renderActiveRoute = () => {
    switch (currentTab) {
      case 'dashboard':
        return (
          <DashboardView
            identity={identity}
            summary={dashboardSummary}
            isLoadingSummary={isLoadingSummary}
            summaryError={summaryError}
            onRetrySummary={() => void loadSummary(true)}
            connectionRequests={connectionRequests}
            mentorshipRequests={mentorshipRequests}
            connectionsByPartnerUid={connectionsByPartnerUid}
            onSelectTab={navigate}
            onSendConnection={handleSendConnection}
            onAcceptConnection={handleAcceptConnection}
            onRejectConnection={handleRejectConnection}
            onCancelConnection={handleCancelConnection}
            onBookMentorship={handleBookMentorshipFromDirectory}
          />
        );
      case 'branches':
        return (
          <MsgiBranches
            currentUid={identity.uid}
            branchCounts={
              dashboardSummary?.branchCounts ?? {
                MSEC: 0,
                MSSM: 0,
                MCW: 0,
                IIET: 0,
                NEST: 0,
              }
            }
            connectionsByPartnerUid={connectionsByPartnerUid}
            onSendConnection={handleSendConnection}
            onAcceptConnection={handleAcceptConnection}
            onCancelConnection={handleCancelConnection}
            onBookMentorship={handleBookMentorshipFromDirectory}
          />
        );
      case 'directory':
        return (
          <AlumniDirectoryView
            currentUid={identity.uid}
            connectionsByPartnerUid={connectionsByPartnerUid}
            onSendConnection={handleSendConnection}
            onCancelConnection={handleCancelConnection}
            onAcceptConnection={handleAcceptConnection}
            onRejectConnection={handleRejectConnection}
            onBookMentorship={handleBookMentorshipFromDirectory}
          />
        );
      case 'mentorship':
        return (
          <MentorshipView
            currentUid={identity.uid}
            canRegisterAsMentor={
              identity.userRole === 'alumni' ||
              (identity.userRole === 'admin' && Boolean(identity.hasAlumniProfile))
            }
            isCurrentUserMentor={identity.isMentor}
            mentorshipRequests={mentorshipRequests}
            onToggleMentorAvailability={handleToggleMentorRole}
            onNotice={onAddToast}
            preselectedMentor={preselectedMentor}
            onClearPreselectedMentor={() => setPreselectedMentor(null)}
          />
        );
      case 'map':
        return (
          <GlobalAlumniMap
            identity={identity}
            onOpenDirectory={() => navigate('directory')}
            onNotice={onAddToast}
          />
        );
      case 'careers':
      case 'internships':
        return (
          <EmptyState
            icon={<Briefcase className="w-6 h-6" />}
            title="Careers & Internships Board Launching in Phase 3"
            description="Verified job and internship referral postings will go live in Phase 3. Connect directly with alumni mentors in the Directory for career guidance today."
            actionLabel="Explore Mentorship"
            onAction={() => navigate('mentorship')}
          />
        );
      case 'events':
        return (
          <EmptyState
            icon={<CalendarDays className="w-6 h-6" />}
            title="Alumni Events & RSVPs Launching in Phase 3"
            description="No upcoming MSGI events are published in Firestore yet. Chapter reunions and registration workflows will arrive in Phase 3."
            actionLabel="Return to Dashboard"
            onAction={() => navigate('dashboard')}
          />
        );
      case 'messages':
        return (
          <EmptyState
            icon={<MessageSquare className="w-6 h-6" />}
            title="Direct Messaging Launching in Phase 3"
            description="End-to-end member conversations between accepted connections will be introduced in Phase 3. Manage your connection and mentorship requests from the Dashboard or Mentorship tab."
            actionLabel="View My Connections"
            onAction={() => navigate('dashboard')}
          />
        );
      case 'notifications':
        return (
          <NotificationsView
            notifications={notifications}
            error={notificationError}
            onRetry={() => {
              setNotificationError(null);
              setNotificationRetrySeq((seq) => seq + 1);
            }}
            onMarkAsRead={handleMarkNotificationRead}
            onMarkAllAsRead={handleClearNotifications}
            onNavigate={navigate}
          />
        );
      case 'profile':
        return (
          <ProfileView
            identity={identity}
            onProfileSaved={async () => {
              await refreshIdentity();
              await loadSummary(true);
            }}
            onToggleMentorship={handleToggleMentorRole}
            onNotice={onAddToast}
          />
        );
      case 'settings':
        return (
          <SettingsView
            identity={identity}
            isEmailVerified={isEmailVerified}
            onRefreshClaims={async () => {
              await refreshClaims();
              onAddToast('Claims Refreshed', 'Session claims synchronized.', 'info');
            }}
            onToggleContactPermission={() => void handleToggleContactVisibility()}
            onToggleMentorship={() => void handleToggleMentorRole()}
            onLogoutClick={() => setIsLogoutModalOpen(true)}
          />
        );
      case 'admin':
        if (identity.userRole !== 'admin') {
          return (
            <ErrorState
              title="Administrator Access Required"
              message="Your account does not have verified administrator privileges."
              onRetry={() => navigate('dashboard')}
            />
          );
        }
        return (
          <AdminVerificationView
            currentAdminUid={identity.uid}
            onNotice={onAddToast}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans">
      <LogoutModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={() => {
          setIsLogoutModalOpen(false);
          onLogout();
        }}
        userName={identity.displayName}
        userDepartment={identity.deptShort}
        userBatch={identity.batch}
      />

      <ConnectModal
        isOpen={isConnectModalOpen}
        currentUid={identity.uid}
        existingPartnerUids={existingPartnerUids}
        onClose={() => setIsConnectModalOpen(false)}
        onSendRequest={handleSendModalConnection}
      />

      <Sidebar
        currentTab={currentTab}
        onSelectTab={navigate}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onLogoutClick={() => setIsLogoutModalOpen(true)}
        branchesCount={MSGI_BRANCHES.length}
        jobsCount={0}
        internshipsCount={0}
        unreadMessagesCount={0}
        unreadNotificationsCount={unreadNotificationsCount}
        userName={identity.displayName}
        userAvatar={identity.avatar}
        userSubtitle={`${identity.deptShort} Batch '${batchShort} • ${identity.company}`}
        userRole={identity.userRole}
      />

      <div className="flex-1 flex flex-col min-w-0 lg:pl-72">
        <Topbar
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenConnectModal={() => setIsConnectModalOpen(true)}
          onSelectTab={navigate}
          alumniList={topbarAlumniSuggestions}
          jobsList={[]}
          eventsList={[]}
          messageThreads={[]}
          notifications={notifications}
          unreadMessagesCount={0}
          unreadNotificationsCount={unreadNotificationsCount}
          onMarkNotificationRead={handleMarkNotificationRead}
          onClearNotifications={handleClearNotifications}
          onLogoutClick={() => setIsLogoutModalOpen(true)}
          userName={identity.displayName}
          userAvatar={identity.avatar}
          userDeptShort={identity.deptShort}
          userBatch={identity.batch}
          userCompany={identity.company}
          isDevelopmentSession={identity.isDevelopmentSession}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <ErrorBoundary onReset={() => navigate('dashboard')}>
            <Suspense fallback={<LoadingState />}>{renderActiveRoute()}</Suspense>
          </ErrorBoundary>
        </main>
      </div>
    </div>
  );
};

export default AuthenticatedPortal;
