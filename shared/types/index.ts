export type NavTab =
  | 'dashboard'
  | 'branches'
  | 'directory'
  | 'map'
  | 'mentorship'
  | 'careers'
  | 'internships'
  | 'events'
  | 'messages'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin';

export type ConnectionStatus = 'none' | 'pending' | 'connected';

export type UserRole = 'student' | 'alumni' | 'admin';

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface NotificationItem {
  id: string;
  title: string;
  message?: string;
  time: string;
  unread: boolean;
  category: 'network' | 'job' | 'event' | 'mentor' | 'system';
  targetTab?: NavTab;
}

export type MsgiBranchCode = 'MSEC' | 'MSSM' | 'MCW' | 'IIET' | 'NEST';

export interface MsgiBranch {
  code: MsgiBranchCode;
  name: string;
  shortTagline: string;
  established: number;
  affiliation: string;
  description: string;
  accentColor: string;
}

export interface AlumniProfile {
  id: string;
  name: string;
  headline: string;
  branchCode: MsgiBranchCode;
  branchName: string;
  batch: number; // e.g. 2018
  department: string; // e.g. 'Computer Science & Engineering'
  deptShort: string; // e.g. 'CSE'
  role: string;
  company: string;
  location: string;
  country: string;
  avatar: string;
  bio: string;
  skills: string[];
  isMentor: boolean;
  mentorTopics?: string[];
  connectionStatus: ConnectionStatus;
  mutualConnections: number;
  matchScore?: number;
  contactPermitted: boolean;
  email?: string;
  phone?: string;
  linkedinUrl?: string;
}

export interface JobOpportunity {
  id: string;
  title: string;
  company: string;
  companyLogo?: string;
  location: string;
  workMode: 'Remote' | 'Hybrid' | 'On-site';
  type: 'Full-time' | 'Internship' | 'Contract';
  experience: string;
  salary: string;
  postedDate: string;
  departmentAffinity: string[];
  description: string;
  skills: string[];
  applicantsCount: number;
  postedByAlumni: {
    name: string;
    batch: number;
    role: string;
    avatar: string;
  };
  isApplied: boolean;
  isSaved: boolean;
}

export interface AlumniEvent {
  id: string;
  title: string;
  category: 'Reunion' | 'Networking' | 'Webinar' | 'Mentorship' | 'Sports';
  date: string;
  time: string;
  location: string;
  isVirtual: boolean;
  attendeesCount: number;
  maxCapacity: number;
  image: string;
  description: string;
  speakers?: Array<{
    name: string;
    role: string;
    company: string;
    batch: number;
  }>;
  isRegistered: boolean;
}

export interface PostComment {
  id: string;
  author: string;
  avatar: string;
  role: string;
  text: string;
  timestamp: string;
}

export interface ActivityPost {
  id: string;
  author: {
    id: string;
    name: string;
    role: string;
    company: string;
    batch: number;
    department: string;
    avatar: string;
  };
  timestamp: string;
  category: 'achievement' | 'reunion' | 'mentorship' | 'job' | 'collaboration';
  content: string;
  mediaUrl?: string;
  mediaType?: 'image';
  tags: string[];
  likes: number;
  isLiked: boolean;
  comments: PostComment[];
  shares: number;
}

export interface CountryDistribution {
  country: string;
  code: string;
  alumniCount: number;
  percentage: number;
  coordinates: [number, number]; // [lat, lng]
  topCities: string[];
  growth: string;
}

export interface FilterState {
  searchQuery: string;
  country: string;
  graduationYear: string;
  department: string;
  profession: string;
}

export interface ToastMessage {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'info' | 'warning';
}

export interface DirectMessage {
  id: string;
  senderId: string;
  text: string;
  timestamp: string;
  isSelf: boolean;
}

export interface MessageThread {
  id: string;
  alumni: AlumniProfile;
  lastMessage: string;
  lastTimestamp: string;
  unreadCount: number;
  messages: DirectMessage[];
}
