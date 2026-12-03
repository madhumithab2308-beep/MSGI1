import { MsgiBranchCode } from './index';

export type DirectoryAudience = 'alumni' | 'students' | 'all';
export type DirectoryFilterMode = 'AND' | 'OR';
export type DirectorySortBy = 'name_asc' | 'name_desc' | 'year_desc' | 'year_asc';

export interface DirectoryFilters {
  audience: DirectoryAudience;
  filterMode?: DirectoryFilterMode;
  sortBy?: DirectorySortBy;
  search?: string;
  branchCode?: MsgiBranchCode | 'All';
  departmentId?: string;
  batchId?: string;
  graduationYear?: number | 'All';
  company?: string;
  designation?: string;
  industry?: string;
  location?: string;
  skill?: string;
  higherStudies?: boolean;
  entrepreneur?: boolean;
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
