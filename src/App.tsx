import React, { useCallback, useEffect, useState } from 'react';
import { Sidebar, NavTab } from './components/layout/Sidebar';
import { Topbar } from './components/layout/Topbar';
import { ToastContainer } from './components/common/Toast';
import { HeroSection } from './components/dashboard/HeroSection';
import { StatCards } from './components/dashboard/StatCards';
import { MsgiBranches } from './components/dashboard/MsgiBranches';
import { GlobalAlumniMap } from './components/dashboard/GlobalAlumniMap';
import { AnalyticsCharts } from './components/dashboard/AnalyticsCharts';
import { RecentConnections } from './components/dashboard/RecentConnections';
import { RecommendedConnections } from './components/dashboard/RecommendedConnections';
import { CareerOpportunities } from './components/dashboard/CareerOpportunities';
import { UpcomingEvents } from './components/dashboard/UpcomingEvents';
import { ActivityFeed } from './components/dashboard/ActivityFeed';
import { LoginView } from './components/auth/LoginView';
import { LogoutModal } from './components/modals/LogoutModal';

import { MOCK_ALUMNI } from './data/mockAlumni';
import { MOCK_JOBS } from './data/mockJobs';
import { MOCK_EVENTS } from './data/mockEvents';
import { MOCK_POSTS } from './data/mockPosts';
import {
  AlumniProfile,
  JobOpportunity,
  AlumniEvent,
  ActivityPost,
  ToastMessage,
} from './types';
import {
  AuthorizedUser,
  SESSION_STORAGE_KEY,
  clearAuthSession,
  touchSessionActivity,
  validateActiveSession,
} from './services/authService';
import { Award, Compass, ShieldCheck } from 'lucide-react';

interface AuthenticatedPortalProps {
  user: AuthorizedUser;
  toasts: ToastMessage[];
  onAddToast: (title: string, message: string, type?: 'success' | 'info' | 'warning') => void;
  onDismissToast: (id: string) => void;
  onLogout: () => void;
}

const AuthenticatedPortal: React.FC<AuthenticatedPortalProps> = ({
  user,
  toasts,
  onAddToast,
  onDismissToast,
  onLogout,
}) => {
  const [currentTab, setCurrentTab] = useState<NavTab>('dashboard');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);

  // Private alumni state — only mounted after verified session authentication
  const [alumniList, setAlumniList] = useState<AlumniProfile[]>(MOCK_ALUMNI);
  const [jobsList, setJobsList] = useState<JobOpportunity[]>(MOCK_JOBS);
  const [eventsList, setEventsList] = useState<AlumniEvent[]>(MOCK_EVENTS);
  const [postsList, setPostsList] = useState<ActivityPost[]>(MOCK_POSTS);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(2);

  // Track user activity to refresh sliding session inactivity window
  useEffect(() => {
    const handleActivity = () => touchSessionActivity();
    const events: Array<keyof WindowEventMap> = ['mousedown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, handleActivity, { passive: true }));
    return () => {
      events.forEach((evt) => window.removeEventListener(evt, handleActivity));
    };
  }, []);

  const handleSelectTab = (tab: NavTab) => {
    setCurrentTab('dashboard');
    const sectionMap: Record<string, string> = {
      dashboard: 'hero-section',
      branches: 'msgi-branches-section',
      directory: 'recent-connections-section',
      networking: 'recent-connections-section',
      map: 'global-map-section',
      mentorship: 'recommended-connections-section',
      careers: 'careers-section',
      events: 'events-section',
      messages: 'activity-feed-section',
      notifications: 'activity-feed-section',
      profile: 'profile-card-section',
      settings: 'hero-section',
    };
    const targetId = sectionMap[tab];
    if (targetId) {
      setTimeout(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 50);
    }
  };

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

  const handleOpenMessage = (alumni: AlumniProfile) => {
    onAddToast('Direct Chat', `Connected with ${alumni.name}. Starting direct messaging.`, 'info');
  };

  const handleApplyClick = (job: JobOpportunity) => {
    setJobsList((prev) =>
      prev.map((j) => (j.id === job.id ? { ...j, isApplied: true } : j))
    );
    onAddToast('Application Submitted', `Applied for ${job.title} at ${job.company}`, 'success');
  };

  const handleToggleSaveJob = (jobId: string) => {
    setJobsList((prev) =>
      prev.map((j) => {
        if (j.id === jobId) {
          const newState = !j.isSaved;
          onAddToast(newState ? 'Saved Job' : 'Removed Bookmark', j.title, 'info');
          return { ...j, isSaved: newState };
        }
        return j;
      })
    );
  };

  const handleRegisterClick = (event: AlumniEvent) => {
    const currentlyRegistered = event.isRegistered;
    setEventsList((prev) =>
      prev.map((e) =>
        e.id === event.id
          ? {
              ...e,
              isRegistered: !e.isRegistered,
              attendeesCount: e.isRegistered ? e.attendeesCount - 1 : e.attendeesCount + 1,
            }
          : e
      )
    );
    if (currentlyRegistered) {
      onAddToast('Registration Cancelled', event.title, 'info');
    } else {
      onAddToast('Event Registration Confirmed!', `Pass confirmed for ${event.title}`, 'success');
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
      author: user.name,
      avatar: user.avatar,
      role: `${user.role} @ ${user.company}`,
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
        id: user.id,
        name: user.name,
        role: user.role,
        company: user.company,
        batch: user.batch,
        department: user.deptShort,
        avatar: user.avatar,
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

  const batchShort = String(user.batch).slice(-2);

  return (
    <div className="min-h-screen bg-slate-50 flex font-sans">
      {/* Toast Notifications */}
      <ToastContainer toasts={toasts} onDismiss={onDismissToast} />

      {/* Logout Confirmation Modal */}
      <LogoutModal
        isOpen={isLogoutModalOpen}
        onClose={() => setIsLogoutModalOpen(false)}
        onConfirm={() => {
          setIsLogoutModalOpen(false);
          onLogout();
        }}
        userName={user.name}
        userDepartment={user.deptShort}
        userBatch={user.batch}
      />

      {/* Sidebar Navigation */}
      <Sidebar
        currentTab={currentTab}
        onSelectTab={handleSelectTab}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
        onLogoutClick={() => setIsLogoutModalOpen(true)}
        unreadMessagesCount={1}
        unreadNotificationsCount={unreadNotificationsCount}
        userName={user.name}
        userAvatar={user.avatar}
        userSubtitle={`${user.deptShort} Batch '${batchShort} • ${user.company}`}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-72">
        {/* Top Navigation Bar */}
        <Topbar
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenConnectModal={() => handleSelectTab('directory')}
          onSelectTab={handleSelectTab}
          alumniList={alumniList}
          jobsList={jobsList}
          eventsList={eventsList}
          unreadMessagesCount={1}
          unreadNotificationsCount={unreadNotificationsCount}
          onClearNotifications={() => {
            setUnreadNotificationsCount(0);
            onAddToast('Notifications Cleared', 'All alerts marked as read.', 'info');
          }}
          onLogoutClick={() => setIsLogoutModalOpen(true)}
          userName={user.name}
          userAvatar={user.avatar}
          userDeptShort={user.deptShort}
          userBatch={user.batch}
          userCompany={user.company}
        />

        {/* Dashboard Main View */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-8">
          <div id="hero-section">
            <HeroSection
              onSelectTab={handleSelectTab}
              onExploreMap={() => {
                const mapElement = document.getElementById('global-map-section');
                if (mapElement) {
                  mapElement.scrollIntoView({ behavior: 'smooth' });
                }
              }}
            />
          </div>

          <div id="stats-section">
            <StatCards onSelectTab={handleSelectTab} />
          </div>

          <MsgiBranches
            alumni={alumniList}
            onToggleConnect={handleToggleConnect}
            onOpenMessage={handleOpenMessage}
          />

          <div id="global-map-section">
            <GlobalAlumniMap />
          </div>

          <div id="analytics-section">
            <AnalyticsCharts />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-8">
              <div id="recent-connections-section">
                <RecentConnections
                  alumni={alumniList}
                  onToggleConnect={handleToggleConnect}
                  onOpenMessage={handleOpenMessage}
                  onSelectTab={handleSelectTab}
                />
              </div>

              <div id="careers-section">
                <CareerOpportunities
                  jobs={jobsList}
                  onApplyClick={handleApplyClick}
                  onToggleSave={handleToggleSaveJob}
                  onSelectTab={handleSelectTab}
                />
              </div>

              <div id="events-section">
                <UpcomingEvents
                  events={eventsList}
                  onRegisterClick={handleRegisterClick}
                  onSelectTab={handleSelectTab}
                />
              </div>

              <div id="activity-feed-section">
                <ActivityFeed
                  posts={postsList}
                  onToggleLike={handleToggleLike}
                  onAddComment={handleAddComment}
                  onSharePost={handleSharePost}
                  onCreatePost={handleCreatePost}
                />
              </div>
            </div>

            <div className="lg:col-span-4 space-y-6">
              <div
                id="profile-card-section"
                className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm text-center relative overflow-hidden"
              >
                <div className="h-16 -mx-6 -mt-6 bg-gradient-to-r from-[#09285C] to-[#164B91]" />
                <div className="relative -mt-10 mb-3 inline-block">
                  <img
                    src={user.avatar}
                    alt={user.name}
                    className="w-20 h-20 rounded-2xl object-cover border-4 border-white shadow-md mx-auto"
                  />
                  <span className="absolute bottom-1 right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white" />
                </div>
                <h3 className="text-base font-extrabold text-slate-900">{user.name}</h3>
                <p className="text-xs font-semibold text-[#164B91] mt-0.5">{user.role}</p>
                <p className="text-xs text-slate-500">
                  {user.company} &bull; {user.deptShort} '{batchShort}
                </p>

                <div className="mt-3 py-2 px-3 rounded-xl bg-emerald-50 border border-emerald-200/80 text-[11px] font-semibold text-emerald-800">
                  MSGI Verified Alumni &bull; 2-Step Verified
                </div>
              </div>

              <div id="recommended-connections-section">
                <RecommendedConnections
                  alumni={alumniList}
                  onToggleConnect={handleToggleConnect}
                  onOpenMessage={handleOpenMessage}
                />
              </div>

              <div className="bg-gradient-to-br from-[#09285C] to-[#164B91] rounded-3xl p-6 text-white border border-white/10 shadow-md">
                <div className="flex items-center gap-2 mb-3">
                  <Award className="w-5 h-5 text-[#E9B52E]" />
                  <span className="text-xs font-bold text-[#E9B52E] uppercase tracking-wider">
                    MSGI Hall of Fame
                  </span>
                </div>

                <h4 className="text-base font-bold">2026 Distinguished Alumnus Award</h4>
                <p className="text-xs text-blue-100/80 mt-1 leading-relaxed">
                  Nominations are now open for the MSGI Lifetime Achievement &amp; Global Impact
                  Alumni Awards to be presented at the Grand Reunion on Dec 19.
                </p>
              </div>

              <div className="bg-white rounded-3xl p-6 border border-slate-200/90 shadow-sm">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-100 mb-3">
                  <Compass className="w-5 h-5 text-[#164B91]" />
                  <h4 className="text-sm font-bold text-slate-900">Active City Chapters</h4>
                </div>

                <div className="space-y-2.5 text-xs">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-800">Chennai Core Chapter</p>
                      <p className="text-slate-500">8,420 Alumni &bull; Kodambakkam</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      Main Hub
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-800">Silicon Valley &amp; Bay Area</p>
                      <p className="text-slate-500">1,240 Alumni &bull; US Chapter</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                      Active
                    </span>
                  </div>

                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
                    <div>
                      <p className="font-bold text-slate-800">London &amp; EMEA Chapter</p>
                      <p className="text-slate-500">620 Alumni &bull; UK Chapter</p>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                      Active
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 text-xs text-slate-600 space-y-1.5">
                <div className="flex items-center gap-2 font-bold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Alumni Relations Office</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Meenakshi Sundararajan Group of Institutions, Kodambakkam, Chennai
                </p>
                <p className="text-[11px] text-[#164B91] font-bold">
                  alumni@msgi.edu.in &bull; +91 44 2480 1636
                </p>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export function App() {
  const [authenticatedUser, setAuthenticatedUser] = useState<AuthorizedUser | null>(null);
  const [isVerifyingSession, setIsVerifyingSession] = useState(true);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = useCallback(
    (title: string, message: string, type: 'success' | 'info' | 'warning' = 'success') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, title, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3500);
    },
    []
  );

  const removeToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const applySessionCheck = useCallback(
    (check: Awaited<ReturnType<typeof validateActiveSession>>) => {
      if (check.valid && check.user) {
        setAuthenticatedUser(check.user);
        setSessionNotice(null);
      } else {
        setAuthenticatedUser(null);
        if (check.reason === 'expired') {
          setSessionNotice('Your session expired. Please sign in again to access alumni records.');
        } else if (check.reason === 'inactive') {
          setSessionNotice('You were signed out due to 30 minutes of inactivity.');
        } else if (check.reason === 'tampered' || check.reason === 'unauthorized') {
          setSessionNotice('Session verification failed. Please sign in with valid credentials.');
        }
      }
      setIsVerifyingSession(false);
    },
    []
  );

  const verifySession = useCallback(async () => {
    const check = await validateActiveSession();
    applySessionCheck(check);
  }, [applySessionCheck]);

  // Verify session on startup
  useEffect(() => {
    let active = true;
    validateActiveSession().then((check) => {
      if (active) {
        applySessionCheck(check);
      }
    });
    return () => {
      active = false;
    };
  }, [applySessionCheck]);

  // Periodically enforce session validity & listen for cross-tab storage changes / tampering
  useEffect(() => {
    if (!authenticatedUser) return;

    const intervalId = window.setInterval(() => {
      void verifySession();
    }, 15000);

    const handleStorage = (e: StorageEvent) => {
      if (e.key === SESSION_STORAGE_KEY || e.key === null) {
        void verifySession();
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('storage', handleStorage);
    };
  }, [authenticatedUser, verifySession]);

  const handleLoginSuccess = (user: AuthorizedUser) => {
    setAuthenticatedUser(user);
    setSessionNotice(null);
    addToast(
      '2-Step Verification Complete',
      `Welcome, ${user.name} (${user.deptShort} '${String(user.batch).slice(-2)}).`,
      'success'
    );
  };

  const handleLogout = () => {
    clearAuthSession();
    setAuthenticatedUser(null);
    setSessionNotice('You have signed out securely.');
    addToast('Signed Out', 'Your session has been terminated.', 'info');
  };

  if (isVerifyingSession) {
    return (
      <div className="min-h-screen bg-[#09285C] flex flex-col items-center justify-center text-white font-sans gap-3">
        <div className="w-10 h-10 rounded-full border-3 border-[#E9B52E] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold tracking-wider uppercase text-blue-200">
          Verifying Secure Session...
        </p>
      </div>
    );
  }

  // Strict Auth Gate: Block all private alumni data unless session is verified
  if (!authenticatedUser) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={removeToast} />
        <LoginView onLoginSuccess={handleLoginSuccess} sessionNotice={sessionNotice} />
      </>
    );
  }

  return (
    <AuthenticatedPortal
      user={authenticatedUser}
      toasts={toasts}
      onAddToast={addToast}
      onDismissToast={removeToast}
      onLogout={handleLogout}
    />
  );
}

export default App;
