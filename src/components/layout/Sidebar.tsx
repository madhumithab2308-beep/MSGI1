import React from 'react';
import {
  LayoutDashboard,
  Users,
  Globe2,
  Share2,
  GraduationCap,
  Briefcase,
  CalendarDays,
  MessageSquare,
  Bell,
  UserCheck,
  Settings,
  LogOut,
  X,
  Building2,
  Sparkles,
} from 'lucide-react';
import { MsgiLogo } from '../common/MsgiLogo';

export type NavTab =
  | 'dashboard'
  | 'branches'
  | 'directory'
  | 'map'
  | 'networking'
  | 'mentorship'
  | 'careers'
  | 'events'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'settings';

interface SidebarProps {
  currentTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onLogoutClick: () => void;
  unreadMessagesCount: number;
  unreadNotificationsCount: number;
  userName: string;
  userAvatar: string;
  userSubtitle: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  onSelectTab,
  isOpenMobile,
  onCloseMobile,
  onLogoutClick,
  unreadMessagesCount,
  unreadNotificationsCount,
  userName,
  userAvatar,
  userSubtitle,
}) => {
  const navItems = [
    { id: 'dashboard' as NavTab, label: 'Dashboard', icon: LayoutDashboard },
    { id: 'branches' as NavTab, label: 'MSGI Branches', icon: Building2, count: 5 },
    { id: 'directory' as NavTab, label: 'Alumni Directory', icon: Users },
    { id: 'map' as NavTab, label: 'Global Alumni Map', icon: Globe2 },
    { id: 'networking' as NavTab, label: 'Networking', icon: Share2 },
    { id: 'mentorship' as NavTab, label: 'Mentorship', icon: GraduationCap, badge: 'Active' },
    { id: 'careers' as NavTab, label: 'Career Opportunities', icon: Briefcase, count: 64 },
    { id: 'events' as NavTab, label: 'Events & Reunions', icon: CalendarDays, badge: 'Dec 19' },
    {
      id: 'messages' as NavTab,
      label: 'Messages',
      icon: MessageSquare,
      count: unreadMessagesCount,
    },
    {
      id: 'notifications' as NavTab,
      label: 'Notifications',
      icon: Bell,
      count: unreadNotificationsCount,
    },
    { id: 'profile' as NavTab, label: 'My Profile', icon: UserCheck },
    { id: 'settings' as NavTab, label: 'Settings', icon: Settings },
  ];

  const handleNavClick = (tabId: NavTab) => {
    onSelectTab(tabId);
    onCloseMobile();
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
    };
    const targetId = sectionMap[tabId];
    if (targetId) {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpenMobile && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-40 lg:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-72 bg-[#09285C] text-white flex flex-col border-r border-[#164B91]/40 shadow-2xl transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {/* College Monogram Crest */}
            <MsgiLogo variant="crest" theme="light" size="md" />

            <div>
              <div className="flex items-center gap-1.5">
                <h1 className="font-brand font-bold text-lg text-white tracking-wide">MSGI One</h1>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#E9B52E] text-[#09285C]">
                  PRO
                </span>
              </div>
              <p className="font-brand text-[10px] tracking-wider uppercase text-blue-200/85 line-clamp-1 font-medium">
                Meenakshi Sundararajan
              </p>
            </div>
          </div>

          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Institution Badge */}
        <div className="px-5 py-2.5 bg-[#051737]/60 border-b border-white/5 flex items-center justify-between text-xs text-blue-200/90">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            Alumni Portal Active
          </span>
          <span className="text-[11px] text-[#E9B52E] font-medium flex items-center gap-1">
            <Sparkles className="w-3 h-3" /> 25+ Batches
          </span>
        </div>

        {/* Nav Links */}
        <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          <div className="px-3 pb-2 text-[10px] font-bold uppercase tracking-wider text-blue-300/60">
            Navigation
          </div>

          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => handleNavClick(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all group ${
                  isActive
                    ? 'bg-gradient-to-r from-[#164B91] to-[#123d78] text-white shadow-md shadow-[#09285C]/50 border-l-4 border-[#E9B52E]'
                    : 'text-slate-200/80 hover:text-white hover:bg-white/5'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 transition-transform group-hover:scale-110 ${
                      isActive ? 'text-[#E9B52E]' : 'text-blue-300/70 group-hover:text-blue-200'
                    }`}
                  />
                  <span>{item.label}</span>
                </div>

                <div className="flex items-center gap-1.5">
                  {item.badge && (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        item.badge === 'Active'
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : 'bg-[#E9B52E]/20 text-[#E9B52E] border border-[#E9B52E]/30'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                  {item.count !== undefined && item.count > 0 && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                        isActive
                          ? 'bg-[#E9B52E] text-[#09285C]'
                          : 'bg-[#164B91] text-blue-100 group-hover:bg-[#E9B52E] group-hover:text-[#09285C]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer / User Profile & Logout */}
        <div className="p-4 border-t border-white/10 bg-[#051737]/80">
          <div
            onClick={() => handleNavClick('profile')}
            className="flex items-center gap-3 p-2 rounded-xl hover:bg-white/5 cursor-pointer transition-colors mb-2"
          >
            <div className="relative">
              <img
                src={userAvatar}
                alt={userName}
                className="w-10 h-10 rounded-full object-cover border-2 border-[#E9B52E]"
              />
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-[#09285C]" />
            </div>
            <div className="flex-1 min-w-0">
              <h4 className="text-sm font-semibold text-white truncate">{userName}</h4>
              <p className="text-xs text-blue-200/70 truncate">{userSubtitle}</p>
            </div>
          </div>

          <button
            onClick={onLogoutClick}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:text-rose-300 hover:bg-rose-500/10 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out of MSGI One</span>
          </button>
        </div>
      </aside>
    </>
  );
};
