import { MsgiBranchCode } from './index';

export type DirectoryAudience = 'alumni' | 'students' | 'all';

export interface DirectoryFilters {
  audience: DirectoryAudience;
  search?: string;
  branchCode?: MsgiBranchCode | 'All';
  departmentId?: string;
  batchId?: string;
  graduationYear?: number | 'All';
  company?: string;
  industry?: string;
  skill?: string;
  onlyMentors?: boolean;
  onlyPermittedContacts?: boolean;
}

export interface DirectoryMemberCard {
  uid: string;
  memberType: 'alumni' | 'student';
  displayName: string;
  headline: string;
  branchCode: MsgiBranchCode;
  branchName: string;
  departmentId: string;
  batchId: string;
  admissionYear: number;
  graduationYear: number;
  currentAcademicYear?: number;
  currentRole: string;
  company: string;
  industry: string;
  location: string;
  country: string;
  experienceSummary?: string;
  bio: string;
  skills: string[];
  careerInterests: string[];
  isMentor: boolean;
  mentorTopics: string[];
  openToInternships: boolean;
  seekingMentorship: boolean;
  seekingInternship: boolean;
  contactPermitted: boolean;
  avatarUrl: string;
  linkedinUrl?: string;
  githubUrl?: string;
}

export interface DirectoryCursor {
  alumniCursor?: string | null;
  studentCursor?: string | null;
}

export interface DirectoryPageResult {
  items: DirectoryMemberCard[];
  hasMore: boolean;
  nextCursor: DirectoryCursor;
  scannedExhausted?: boolean;
}
