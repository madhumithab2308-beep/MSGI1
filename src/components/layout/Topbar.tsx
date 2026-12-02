import React, { useState, useRef, useEffect } from 'react';
import {
  Search,
  Bell,
  MessageSquare,
  UserPlus,
  ChevronDown,
  Menu,
  Briefcase,
  Users,
  Calendar,
  Settings,
  LogOut,
  User,
} from 'lucide-react';
import {
  AlumniEvent,
  AlumniProfile,
  JobOpportunity,
  MessageThread,
  NavTab,
  NotificationItem,
} from '../../types';
import { MsgiLogo } from '../common/MsgiLogo';
import { directoryRepository } from '../../services/firestore/directoryRepository';
import { sanitizeAvatarUrl } from '../../utils/urlSanitizer';

interface TopbarProps {
  onOpenMobileSidebar: () => void;
  onOpenConnectModal: () => void;
  onSelectTab: (tab: NavTab) => void;
  onOpenThread?: (threadId: string) => void;
  alumniList: AlumniProfile[];
  jobsList: JobOpportunity[];
  eventsList: AlumniEvent[];
  messageThreads: MessageThread[];
  notifications: NotificationItem[];
  unreadMessagesCount: number;
  unreadNotificationsCount: number;
  onMarkNotificationRead: (id: string) => void;
  onClearNotifications: () => void;
  onLogoutClick: () => void;
  userName: string;
  userAvatar: string;
  userDeptShort: string;
  userBatch: number;
  userCompany: string;
  isDevelopmentSession?: boolean;
}

export const Topbar: React.FC<TopbarProps> = ({
  onOpenMobileSidebar,
  onOpenConnectModal,
  onSelectTab,
  onOpenThread,
  alumniList,
  jobsList,
  eventsList,
  messageThreads,
  notifications,
  unreadMessagesCount,
  unreadNotificationsCount,
  onMarkNotificationRead,
  onClearNotifications,
  onLogoutClick,
  userName,
  userAvatar,
  userDeptShort,
  userBatch,
  userCompany,
  isDevelopmentSession = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isMessagesPreviewOpen, setIsMessagesPreviewOpen] = useState(false);
  const [liveSearchMembers, setLiveSearchMembers] = useState<AlumniProfile[] | null>(null);
  const [isSearchingDirectory, setIsSearchingDirectory] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);

  // Close dropdowns when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setIsSearchFocused(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
      if (messagesRef.current && !messagesRef.current.contains(event.target as Node)) {
        setIsMessagesPreviewOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced live Firestore directory search when user types >= 2 characters
  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      return;
    }

    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      setIsSearchingDirectory(true);
      void directoryRepository
        .queryDirectoryPage({ audience: 'all', search: trimmed }, 5)
        .then((page) => {
          if (!active) return;
          setLiveSearchMembers(
            page.items.map((m) => ({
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
              connectionStatus: 'none',
              mutualConnections: 0,
              contactPermitted: m.contactPermitted,
            }))
          );
        })
        .catch(() => {
          if (active) setLiveSearchMembers(null);
        })
        .finally(() => {
          if (active) setIsSearchingDirectory(false);
        });
    }, 250);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  // Filter search results
  const q = searchQuery.toLowerCase().trim();
  const matchedAlumni =
    q.length >= 2 && liveSearchMembers !== null
      ? liveSearchMembers
      : q
        ? alumniList.filter(
            (a) =>
              a.name.toLowerCase().includes(q) ||
              a.company.toLowerCase().includes(q) ||
              a.role.toLowerCase().includes(q) ||
              a.department.toLowerCase().includes(q) ||
              a.location.toLowerCase().includes(q)
          ).slice(0, 4)
        : [];

  const matchedJobs = q
    ? jobsList.filter(
        (j) =>
          j.title.toLowerCase().includes(q) ||
          j.company.toLowerCase().includes(q) ||
          j.skills.some((s) => s.toLowerCase().includes(q))
      ).slice(0, 3)
    : [];

  const matchedEvents = q
    ? eventsList.filter(
        (e) => e.title.toLowerCase().includes(q) || e.location.toLowerCase().includes(q)
      ).slice(0, 2)
    : [];

  const hasSearchResults =
    q.length > 0 && (matchedAlumni.length > 0 || matchedJobs.length > 0 || matchedEvents.length > 0);

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
      <div className="px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-4">
        {/* Left: Hamburger, Mobile Logo & Welcome */}
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenMobileSidebar}
            className="lg:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Open Navigation"
          >
            <Menu className="w-5 h-5" />
          </button>

          <div className="lg:hidden">
            <MsgiLogo variant="crest" theme="light" size="sm" />
          </div>

          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
                Welcome back, <span className="text-[#09285C]">{userName}!</span>
              </h2>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-[#164B91] border border-blue-200/80">
                {userDeptShort} '{String(userBatch).slice(-2)}
              </span>
            </div>
            <p className="text-xs text-slate-500 hidden md:block">
              Meenakshi Sundararajan Alumni Network • Chennai Hub
            </p>
          </div>
        </div>

        {/* Center: Global Search Bar */}
        <div ref={searchContainerRef} className="relative flex-1 max-w-md hidden sm:block">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="Search alumni, jobs, batches, companies..."
              value={searchQuery}
              onChange={(e) => {
                const next = e.target.value;
                setSearchQuery(next);
                if (next.trim().length < 2) {
                  setLiveSearchMembers(null);
                  setIsSearchingDirectory(false);
                }
              }}
              onFocus={() => setIsSearchFocused(true)}
              className="w-full pl-10 pr-4 py-2 text-sm bg-slate-50 hover:bg-slate-100/80 focus:bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] transition-all text-slate-800 placeholder:text-slate-400"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 hover:text-slate-600"
              >
                Clear
              </button>
            )}
          </div>

          {/* Search Dropdown Results */}
          {isSearchFocused && searchQuery.length > 0 && (
            <div className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-50 animate-in fade-in slide-in-from-top-2 duration-150">
              {isSearchingDirectory ? (
                <div className="p-4 text-center text-xs text-slate-500">
                  Searching verified MSGI directory...
                </div>
              ) : hasSearchResults ? (
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 p-2">
                  {/* Alumni Matches */}
                  {matchedAlumni.length > 0 && (
                    <div className="p-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                        <Users className="w-3.5 h-3.5 text-[#164B91]" />
                        <span>Alumni ({matchedAlumni.length})</span>
                      </div>
                      <div className="space-y-1">
                        {matchedAlumni.map((alumnus) => (
                          <div
                            key={alumnus.id}
                            onClick={() => {
                              onSelectTab('directory');
                              setIsSearchFocused(false);
                            }}
                            className="flex items-center gap-3 p-2 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors"
                          >
                            <img
                              src={sanitizeAvatarUrl(alumnus.avatar, alumnus.name)}
                              alt={alumnus.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200"
                            />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-800 truncate">
                                {alumnus.name}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {alumnus.role} @ {alumnus.company} • Batch of {alumnus.batch}
                              </p>
                            </div>
                            <span className="text-[11px] text-blue-600 font-medium">View</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Job Matches */}
                  {matchedJobs.length > 0 && (
                    <div className="p-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                        <Briefcase className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Opportunities ({matchedJobs.length})</span>
                      </div>
                      <div className="space-y-1">
                        {matchedJobs.map((job) => (
                          <div
                            key={job.id}
                            onClick={() => {
                              onSelectTab(job.type === 'Internship' ? 'internships' : 'careers');
                              setIsSearchFocused(false);
                            }}
                            className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors"
                          >
                            <div>
                              <p className="text-sm font-semibold text-slate-800">{job.title}</p>
                              <p className="text-xs text-slate-500">
                                {job.company} • {job.location} ({job.workMode})
                              </p>
                            </div>
                            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                              {job.salary}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Event Matches */}
                  {matchedEvents.length > 0 && (
                    <div className="p-2">
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                        <Calendar className="w-3.5 h-3.5 text-[#E9B52E]" />
                        <span>Events</span>
                      </div>
                      <div className="space-y-1">
                        {matchedEvents.map((evt) => (
                          <div
                            key={evt.id}
                            onClick={() => {
                              onSelectTab('events');
                              setIsSearchFocused(false);
                            }}
                            className="p-2 rounded-xl hover:bg-slate-50 cursor-pointer transition-colors"
                          >
                            <p className="text-sm font-semibold text-slate-800">{evt.title}</p>
                            <p className="text-xs text-slate-500">
                              {evt.date} • {evt.location}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-6 text-center">
                  <p className="text-sm font-medium text-slate-600">
                    No results found for "{searchQuery}"
                  </p>
                  <p className="text-xs text-slate-400 mt-1">
                    Try searching by name, company, or graduation year.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Quick Action & Icon Controls */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Quick Action: Connect with Alumni */}
          <button
            onClick={onOpenConnectModal}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#09285C] to-[#164B91] hover:from-[#071f47] hover:to-[#123d78] text-white text-xs sm:text-sm font-semibold shadow-md shadow-[#09285C]/20 hover:shadow-lg transition-all active:scale-95 shrink-0"
          >
            <UserPlus className="w-4 h-4 text-[#E9B52E]" />
            <span className="hidden sm:inline">Connect with Alumni</span>
            <span className="sm:hidden">Connect</span>
          </button>

          {/* Messages Dropdown */}
          <div ref={messagesRef} className="relative">
            <button
              onClick={() => setIsMessagesPreviewOpen(!isMessagesPreviewOpen)}
              className="relative p-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
              aria-label="Messages"
            >
              <MessageSquare className="w-5 h-5" />
              {unreadMessagesCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[#164B91] text-white text-[10px] font-bold flex items-center justify-center border-2 border-white">
                  {unreadMessagesCount}
                </span>
              )}
            </button>

            {isMessagesPreviewOpen && (
              <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
                  <h4 className="text-sm font-bold text-slate-900">Direct Messages</h4>
                  <button
                    onClick={() => {
                      onSelectTab('messages');
                      setIsMessagesPreviewOpen(false);
                    }}
                    className="text-xs font-semibold text-[#164B91] hover:underline"
                  >
                    Open Inbox
                  </button>
                </div>

                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {messageThreads.length === 0 ? (
                    <div className="p-4 text-center text-xs text-slate-500">
                      Direct messaging launches in Phase 3. Use Connections and Mentorship to network today.
                    </div>
                  ) : messageThreads.slice(0, 3).map((thread) => (
                    <div
                      key={thread.id}
                      onClick={() => {
                        onOpenThread?.(thread.id);
                        onSelectTab('messages');
                        setIsMessagesPreviewOpen(false);
                      }}
                      className="flex items-start gap-3 p-2 rounded-xl hover:bg-slate-50 cursor-pointer"
                    >
                      <img
                        src={sanitizeAvatarUrl(thread.alumni.avatar, thread.alumni.name)}
                        alt={thread.alumni.name}
                        className="w-9 h-9 rounded-full object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-baseline gap-2">
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {thread.alumni.name}
                          </span>
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {thread.lastTimestamp}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          {thread.lastMessage}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Notifications Dropdown */}
          <div ref={notifRef} className="relative">
            <button
              onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
              className="relative p-2.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-xl transition-colors"
              aria-label="Notifications"
            >
              <Bell className="w-5 h-5" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center border-2 border-white animate-pulse">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            {isNotificationsOpen && (
              <div className="absolute right-0 mt-2 w-84 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-50">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 mb-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Notifications</h4>
                    <p className="text-[11px] text-slate-500">
                      You have {unreadNotificationsCount} unread alerts
                    </p>
                  </div>
                  {unreadNotificationsCount > 0 && (
                    <button
                      onClick={onClearNotifications}
                      className="text-xs font-semibold text-[#164B91] hover:underline"
                    >
                      Mark all as read
                    </button>
                  )}
                </div>

                <div className="max-h-80 overflow-y-auto space-y-2">
                  {notifications.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => {
                        onMarkNotificationRead(item.id);
                        if (item.targetTab) {
                          onSelectTab(item.targetTab);
                        }
                        setIsNotificationsOpen(false);
                      }}
                      className={`p-2.5 rounded-xl transition-colors cursor-pointer ${
                        item.unread ? 'bg-blue-50/70 border border-blue-100' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-medium text-slate-800 leading-snug">
                          {item.title}
                        </p>
                        {item.unread && (
                          <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1" />
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 mt-1 block">{item.time}</span>
                    </div>
                  ))}
                </div>
                <div className="pt-2 mt-2 border-t border-slate-100 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTab('notifications');
                      setIsNotificationsOpen(false);
                    }}
                    className="text-xs font-semibold text-[#164B91] hover:underline cursor-pointer"
                  >
                    View all notifications
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Profile Dropdown */}
          <div ref={profileRef} className="relative">
            <button
              onClick={() => setIsProfileOpen(!isProfileOpen)}
              className="flex items-center gap-2 p-1.5 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <div className="relative">
                <img
                  src={sanitizeAvatarUrl(userAvatar, userName)}
                  alt={userName}
                  className="w-8 h-8 rounded-full object-cover border border-[#164B91]"
                />
                <span className="absolute bottom-0 right-0 w-2 h-2 rounded-full bg-emerald-500 border border-white" />
              </div>
              <ChevronDown className="w-4 h-4 text-slate-500 hidden sm:block" />
            </button>

            {isProfileOpen && (
              <div className="absolute right-0 mt-2 w-56 bg-white rounded-2xl shadow-2xl border border-slate-200 py-2 z-50">
                <div className="px-4 py-3 border-b border-slate-100">
                  <p className="text-sm font-bold text-slate-900">{userName}</p>
                  <p className="text-xs text-slate-500">
                    {userDeptShort} '{String(userBatch).slice(-2)} • {userCompany}
                  </p>
                  <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    {isDevelopmentSession ? 'Dev Session Identity' : 'MSGI Verified Alumni'}
                  </span>
                </div>

                <div className="py-1">
                  <button
                    onClick={() => {
                      onSelectTab('profile');
                      setIsProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <User className="w-4 h-4 text-slate-400" />
                    <span>My Public Profile</span>
                  </button>
                  <button
                    onClick={() => {
                      onSelectTab('settings');
                      setIsProfileOpen(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Settings className="w-4 h-4 text-slate-400" />
                    <span>Account Settings</span>
                  </button>
                </div>

                <div className="pt-1 border-t border-slate-100">
                  <button
                    onClick={() => {
                      setIsProfileOpen(false);
                      onLogoutClick();
                    }}
                    className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
