import { MsgiBranchCode, UserRole } from './index';

export interface StudentEditableProfileInput {
  displayName: string;
  avatarUrl: string;
  headline: string;
  bio: string;
  skills: string[];
  careerInterests: string[];
  seekingMentorship: boolean;
  seekingInternship: boolean;
  networkingOpen: boolean;
  currentEducation: string;
  linkedinUrl: string;
  githubUrl: string;
}

export interface AlumniEditableProfileInput {
  displayName: string;
  avatarUrl: string;
  headline: string;
  bio: string;
  currentRole: string;
  company: string;
  industry: string;
  location: string;
  country: string;
  experienceSummary: string;
  skills: string[];
  isMentor: boolean;
  mentorTopics: string[];
  openToInternships: boolean;
  contactPermitted: boolean;
  linkedinUrl: string;
}

export interface AlumniPrivateContact {
  personalEmail: string;
  phone: string;
  linkedinUrl: string;
  updatedAt?: unknown;
}

export interface ProfileCompletionResult {
  percentage: number;
  completedCount: number;
  totalCount: number;
  missingFields: string[];
}

export interface ProfileSnapshot {
  uid: string;
  role: UserRole;
  displayName: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  batchId: string;
  avatarUrl: string;
}
