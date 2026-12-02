import { NavTab } from '../types';

export interface RouteMeta {
  tab: NavTab;
  path: string;
  title: string;
  subtitle: string;
}

export const APP_ROUTES: Record<NavTab, RouteMeta> = {
  dashboard: {
    tab: 'dashboard',
    path: '#/dashboard',
    title: 'Dashboard',
    subtitle: 'Overview of the MSGI global alumni community',
  },
  branches: {
    tab: 'branches',
    path: '#/branches',
    title: 'MSGI Branches',
    subtitle: 'Browse alumni across all 5 constituent MSGI institutions',
  },
  directory: {
    tab: 'directory',
    path: '#/directory',
    title: 'Alumni Directory',
    subtitle: 'Discover and connect with verified MSGI graduates worldwide',
  },
  map: {
    tab: 'map',
    path: '#/map',
    title: 'Global Alumni Map',
    subtitle: 'Explore global MSGI chapters and alumni distribution',
  },
  mentorship: {
    tab: 'mentorship',
    path: '#/mentorship',
    title: 'Mentorship',
    subtitle: '1:1 guidance, career roadmaps, and mock interviews with alumni mentors',
  },
  careers: {
    tab: 'careers',
    path: '#/careers',
    title: 'Careers & Referrals',
    subtitle: 'Full-time roles and alumni-referred career opportunities',
  },
  internships: {
    tab: 'internships',
    path: '#/internships',
    title: 'Internships',
    subtitle: 'Student internships and early-career training opportunities',
  },
  events: {
    tab: 'events',
    path: '#/events',
    title: 'Events & Reunions',
    subtitle: 'Campus reunions, webinars, mixers, and alumni meets',
  },
  messages: {
    tab: 'messages',
    path: '#/messages',
    title: 'Messages',
    subtitle: 'Direct conversations with your MSGI connections',
  },
  notifications: {
    tab: 'notifications',
    path: '#/notifications',
    title: 'Notifications',
    subtitle: 'Activity alerts across your network, referrals, and events',
  },
  profile: {
    tab: 'profile',
    path: '#/profile',
    title: 'My Profile',
    subtitle: 'Manage your public MSGI profile and mentorship status',
  },
  settings: {
    tab: 'settings',
    path: '#/settings',
    title: 'Settings',
    subtitle: 'Privacy preferences, session details, and portal configuration',
  },
  admin: {
    tab: 'admin',
    path: '#/admin',
    title: 'Admin Verification',
    subtitle: 'Review institutional requests, manage roles, and update the roster',
  },
};

const VALID_TABS = new Set<NavTab>(Object.keys(APP_ROUTES) as NavTab[]);

export function parseTabFromHash(hash: string): NavTab {
  const cleaned = hash.replace(/^#\/?/, '').split('?')[0].trim().toLowerCase();
  if (VALID_TABS.has(cleaned as NavTab)) {
    return cleaned as NavTab;
  }
  return 'dashboard';
}

export function getHashForTab(tab: NavTab): string {
  return APP_ROUTES[tab].path;
}
