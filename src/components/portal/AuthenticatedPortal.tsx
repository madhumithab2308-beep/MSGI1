import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Sidebar } from '../layout/Sidebar';
import { Topbar } from '../layout/Topbar';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { LoadingState, ErrorState } from '../common/StateViews';
import { DashboardView } from '../dashboard/DashboardView';
import { MsgiBranches } from '../dashboard/MsgiBranches';
import { LogoutModal } from '../modals/LogoutModal';
import { ConnectModal } from '../modals/ConnectModal';
import { JobApplyModal } from '../modals/JobApplyModal';
import { EventRegisterModal } from '../modals/EventRegisterModal';
import { useAuth } from '../../context/AuthContext';
import { useNavigation } from '../../hooks/useNavigation';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import {
  ActivityPost,
  AlumniEvent,
  AlumniProfile,
  DirectMessage,
  JobOpportunity,
  MessageThread,
  NotificationItem,
  ToastMessage,
} from '../../types';
import { PortalIdentity } from '../../types/auth';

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
const CareersView = lazy(() =>
  import('../careers/CareersView').then((mod) => ({ default: mod.CareersView }))
);
const EventsView = lazy(() =>
  import('../events/EventsView').then((mod) => ({ default: mod.EventsView }))
);
const MessagesView = lazy(() =>
  import('../messages/MessagesView').then((mod) => ({ default: mod.MessagesView }))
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
const GlobalAlumniMap = lazy(() =>
  import('../dashboard/GlobalAlumniMap').then((mod) => ({
    default: mod.GlobalAlumniMap,
  }))
);
const AdminVerificationView = lazy(() =>
  import('../admin/AdminVerificationView').then((mod) => ({
    default: mod.AdminVerificationView,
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
    updateBio,
    toggleMentorAvailability,
    toggleContactPermission,
  } = useAuth();
  const { currentTab, navigate } = useNavigation('dashboard');

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [selectedJobForApply, setSelectedJobForApply] = useState<JobOpportunity | null>(null);
  const [selectedEventForRegister, setSelectedEventForRegister] = useState<AlumniEvent | null>(
    null
  );

  // Temporary Phase 1+ demo preview datasets loaded dynamically ONLY after verification.
  const [alumniList, setAlumniList] = useState<AlumniProfile[]>([]);
  const [jobsList, setJobsList] = useState<JobOpportunity[]>([]);
  const [eventsList, setEventsList] = useState<AlumniEvent[]>([]);
  const [postsList, setPostsList] = useState<ActivityPost[]>([]);
  const [messageThreads, setMessageThreads] = useState<MessageThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      import('../../data/mockAlumni'),
      import('../../data/mockJobs'),
      import('../../data/mockEvents'),
      import('../../data/mockPosts'),
      import('../../data/mockMessages'),
    ]).then(([alumniMod, jobsMod, eventsMod, postsMod, messagesMod]) => {
      if (!active) return;
      setAlumniList(alumniMod.MOCK_ALUMNI);
      setJobsList(jobsMod.MOCK_JOBS);
      setEventsList(eventsMod.MOCK_EVENTS);
      setPostsList(postsMod.MOCK_POSTS);
      setMessageThreads(messagesMod.MOCK_MESSAGE_THREADS);
      setActiveThreadId((prev) => prev ?? messagesMod.MOCK_MESSAGE_THREADS[0]?.id ?? null);
      setNotifications([
        {
          id: 'notif-1',
          title: 'Welcome to the verified MSGI One network',
          time: 'Just now',
          unread: true,
          category: 'network',
          targetTab: 'directory',
        },
        {
          id: 'notif-2',
          title: 'Explore verified alumni career referrals & opportunities',
          time: '1h ago',
          unread: false,
          category: 'job',
          targetTab: 'careers',
        },
        {
          id: 'notif-3',
          title: 'MSGI Grand Annual Alumni Reunion 2026 schedule available',
          time: '3h ago',
          unread: false,
          category: 'event',
          targetTab: 'events',
        },
      ]);
    });
    return () => {
      active = false;
    };
  }, []);

  const unreadMessagesCount = messageThreads.reduce((sum, t) => sum + t.unreadCount, 0);
  const unreadNotificationsCount = notifications.filter((n) => n.unread).length;
  const jobsCount = jobsList.filter((j) => j.type !== 'Internship').length;
  const internshipsCount = jobsList.filter((j) => j.type === 'Internship').length;

  const handleToggleConnect = (alumniId: string) => {
    setAlumniList((prev) =>
      prev.map((alumnus) => {
        if (alumnus.id === alumniId) {
          const nextStatus = alumnus.connectionStatus === 'none' ? 'pending' : 'none';
          onAddToast(
            nextStatus === 'pending' ? 'Connection Request Sent' : 'Request Withdrawn',
            `${alumnus.name} (${alumnus.company})`,
            nextStatus === 'pending' ? 'success' : 'info'
          );
          return { ...alumnus, connectionStatus: nextStatus };
        }
        return alumnus;
      })
    );
  };

  const handleSendConnectModalRequest = (targetName: string, _note: string) => {
    let matched = false;
    setAlumniList((prev) =>
      prev.map((alumnus) => {
        if (alumnus.name === targetName && alumnus.connectionStatus === 'none') {
          matched = true;
          return { ...alumnus, connectionStatus: 'pending' };
        }
        return alumnus;
      })
    );
    onAddToast(
      'Connection Request Sent',
      matched
        ? `Sent connection request to ${targetName}.`
        : `Invitation prepared for ${targetName}.`,
      'success'
    );
  };

  const handleOpenMessage = (alumni: AlumniProfile) => {
    const existing = messageThreads.find((t) => t.alumni.id === alumni.id);
    if (existing) {
      setActiveThreadId(existing.id);
      setMessageThreads((prev) =>
        prev.map((t) => (t.id === existing.id ? { ...t, unreadCount: 0 } : t))
      );
    } else {
      const newThread: MessageThread = {
        id: `thread-${alumni.id}`,
        alumni,
        lastMessage: `Started conversation with ${alumni.name}`,
        lastTimestamp: 'Just now',
        unreadCount: 0,
        messages: [],
      };
      setMessageThreads((prev) => [newThread, ...prev]);
      setActiveThreadId(newThread.id);
    }
    navigate('messages');
  };

  const handleSendDirectMessage = (threadId: string, text: string) => {
    const newMsg: DirectMessage = {
      id: `msg-${Date.now()}`,
      senderId: identity.uid,
      text,
      timestamp: 'Just now',
      isSelf: true,
    };
    setMessageThreads((prev) =>
      prev.map((thread) =>
        thread.id === threadId
          ? {
              ...thread,
              lastMessage: text,
              lastTimestamp: 'Just now',
              unreadCount: 0,
              messages: [...thread.messages, newMsg],
            }
          : thread
      )
    );
  };

  const handleSubmitJobApplication = (jobId: string, _note: string) => {
    const targetJob = jobsList.find((j) => j.id === jobId);
    setJobsList((prev) =>
      prev.map((j) =>
        j.id === jobId ? { ...j, isApplied: true, applicantsCount: j.applicantsCount + 1 } : j
      )
    );
    if (targetJob) {
      onAddToast(
        'Referral Application Submitted',
        `Applied for ${targetJob.title} at ${targetJob.company}`,
        'success'
      );
    }
  };

  const handleToggleSaveJob = (jobId: string) => {
    setJobsList((prev) =>
      prev.map((j) => {
        if (j.id === jobId) {
          const newState = !j.isSaved;
          onAddToast(newState ? 'Saved Opportunity' : 'Removed Bookmark', j.title, 'info');
          return { ...j, isSaved: newState };
        }
        return j;
      })
    );
  };

  const handleConfirmEventRegistration = (eventId: string, _guestCount: number) => {
    const targetEvent = eventsList.find((e) => e.id === eventId);
    setEventsList((prev) =>
      prev.map((e) =>
        e.id === eventId && !e.isRegistered
          ? { ...e, isRegistered: true, attendeesCount: e.attendeesCount + 1 }
          : e
      )
    );
    if (targetEvent) {
      onAddToast(
        'Event Registration Confirmed!',
        `Pass generated for ${targetEvent.title}`,
        'success'
      );
    }
  };

  const handleToggleLike = (postId: string) => {
    setPostsList((prev) =>
      prev.map((p) => {
        if (p.id === postId) {
          const isLiked = !p.isLiked;
          return {
            ...p,
            isLiked,
            likes: isLiked ? p.likes + 1 : p.likes - 1,
          };
        }
        return p;
      })
    );
  };

  const handleAddComment = (postId: string, text: string) => {
    const newComment = {
      id: Date.now().toString(),
      author: identity.displayName,
      avatar: identity.avatar,
      role: `${identity.role} @ ${identity.company}`,
      text,
      timestamp: 'Just now',
    };

    setPostsList((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p
      )
    );
    onAddToast('Comment Posted', 'Your reply has been added to the discussion.', 'info');
  };

  const handleSharePost = (postId: string) => {
    setPostsList((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, shares: p.shares + 1 } : p))
    );
    onAddToast('Link Copied!', 'Post URL copied to clipboard.', 'info');
  };

  const handleCreatePost = (content: string) => {
    const newPost: ActivityPost = {
      id: `post-${Date.now()}`,
      author: {
        id: identity.uid,
        name: identity.displayName,
        role: identity.role,
        company: identity.company,
        batch: identity.batch,
        department: identity.deptShort,
        avatar: identity.avatar,
      },
      timestamp: 'Just now',
      category: 'achievement',
      content,
      tags: ['#MSGIAlumni', '#Networking', '#MeenakshiFamily'],
      likes: 1,
      isLiked: true,
      comments: [],
      shares: 0,
    };

    setPostsList((prev) => [newPost, ...prev]);
    onAddToast('Post Published!', 'Your update is now live on the MSGI Community Feed.', 'success');
  };

  const handleMarkNotificationRead = (notifId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, unread: false } : n))
    );
  };

  const handleClearNotifications = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    onAddToast('Notifications Cleared', 'All alerts marked as read.', 'info');
  };

  const handleBookMentorship = (mentor: AlumniProfile) => {
    onAddToast(
      'Mentorship Request Queued',
      `Session request prepared for ${mentor.name} (${mentor.company}).`,
      'success'
    );
  };

  const handleToggleMentorRole = async () => {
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
  };

  const handleToggleContactVisibility = async () => {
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
  };

  const batchShort = String(identity.batch).slice(-2);

  const renderActiveRoute = () => {
    switch (currentTab) {
      case 'dashboard':
        return (
          <DashboardView
            identity={identity}
            alumniList={alumniList}
            jobsList={jobsList}
            eventsList={eventsList}
            postsList={postsList}
            onSelectTab={navigate}
            onToggleConnect={handleToggleConnect}
            onOpenMessage={handleOpenMessage}
            onApplyClick={setSelectedJobForApply}
            onToggleSaveJob={handleToggleSaveJob}
            onRegisterClick={setSelectedEventForRegister}
            onToggleLike={handleToggleLike}
            onAddComment={handleAddComment}
            onSharePost={handleSharePost}
            onCreatePost={handleCreatePost}
            onFeatureNotice={(title, msg) => onAddToast(title, msg, 'info')}
          />
        );
      case 'branches':
        return (
          <MsgiBranches
            alumni={alumniList}
            onToggleConnect={handleToggleConnect}
            onOpenMessage={handleOpenMessage}
          />
        );
      case 'directory':
        return (
          <AlumniDirectoryView
            alumniList={alumniList}
            onToggleConnect={handleToggleConnect}
            onOpenMessage={handleOpenMessage}
          />
        );
      case 'map':
        return <GlobalAlumniMap />;
      case 'mentorship':
        return (
          <MentorshipView
            mentors={alumniList}
            canRegisterAsMentor={identity.userRole === 'alumni' || identity.userRole === 'admin'}
            onBookSession={handleBookMentorship}
            onRegisterMentor={() => void handleToggleMentorRole()}
          />
        );
      case 'careers':
        return (
          <CareersView
            jobs={jobsList}
            opportunityMode="jobs"
            canPostOpportunity={identity.userRole === 'alumni' || identity.userRole === 'admin'}
            onApplyClick={setSelectedJobForApply}
            onToggleSave={handleToggleSaveJob}
            onPostOpportunityClick={() =>
              onAddToast(
                'Alumni Opportunity Posting',
                'Job creation will persist to Cloud Firestore in Phase 3.',
                'info'
              )
            }
          />
        );
      case 'internships':
        return (
          <CareersView
            jobs={jobsList}
            opportunityMode="internships"
            canPostOpportunity={identity.userRole === 'alumni' || identity.userRole === 'admin'}
            onApplyClick={setSelectedJobForApply}
            onToggleSave={handleToggleSaveJob}
            onPostOpportunityClick={() =>
              onAddToast(
                'Internship Posting',
                'Student internship creation will persist to Cloud Firestore in Phase 3.',
                'info'
              )
            }
          />
        );
      case 'events':
        return (
          <EventsView events={eventsList} onRegisterClick={setSelectedEventForRegister} />
        );
      case 'messages':
        return (
          <MessagesView
            threads={messageThreads}
            selectedThreadId={activeThreadId}
            onSelectThread={setActiveThreadId}
            onSendMessage={handleSendDirectMessage}
            onActionNotice={(title, msg) => onAddToast(title, msg, 'info')}
          />
        );
      case 'notifications':
        return (
          <NotificationsView
            notifications={notifications}
            onMarkAsRead={handleMarkNotificationRead}
            onMarkAllAsRead={handleClearNotifications}
            onNavigate={navigate}
          />
        );
      case 'profile':
        return (
          <ProfileView
            identity={identity}
            onUpdateBio={(bio) => {
              void updateBio(bio)
                .then(() => onAddToast('Profile Updated', 'Profile bio saved.', 'success'))
                .catch((err) =>
                  onAddToast(
                    'Save Failed',
                    err instanceof Error ? err.message : 'Unable to save bio.',
                    'warning'
                  )
                );
            }}
            onToggleMentorship={() => void handleToggleMentorRole()}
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
        onClose={() => setIsConnectModalOpen(false)}
        alumniList={alumniList.filter((a) => a.id !== identity.uid)}
        onSendRequest={handleSendConnectModalRequest}
      />

      <JobApplyModal
        key={selectedJobForApply?.id ?? 'job-apply-none'}
        job={selectedJobForApply}
        identity={identity}
        onClose={() => setSelectedJobForApply(null)}
        onSubmitApplication={handleSubmitJobApplication}
      />

      <EventRegisterModal
        key={selectedEventForRegister?.id ?? 'event-register-none'}
        event={selectedEventForRegister}
        identity={identity}
        onClose={() => setSelectedEventForRegister(null)}
        onConfirmRegistration={handleConfirmEventRegistration}
      />

      <Sidebar
        currentTab={currentTab}
        onSelectTab={navigate}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onLogoutClick={() => setIsLogoutModalOpen(true)}
        branchesCount={MSGI_BRANCHES.length}
        jobsCount={jobsCount}
        internshipsCount={internshipsCount}
        unreadMessagesCount={unreadMessagesCount}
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
          onOpenThread={(threadId) => setActiveThreadId(threadId)}
          alumniList={alumniList}
          jobsList={jobsList}
          eventsList={eventsList}
          messageThreads={messageThreads}
          notifications={notifications}
          unreadMessagesCount={unreadMessagesCount}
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
