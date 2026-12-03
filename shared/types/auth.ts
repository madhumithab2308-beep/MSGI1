import { MsgiBranchCode, UserRole, VerificationStatus } from './index';

export interface AuthSessionClaims {
  role: UserRole | null;
  verificationStatus: VerificationStatus | null;
  branchCode: MsgiBranchCode | null;
  departmentId: string | null;
  isActive?: boolean | null;
}

export interface UserDocument {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  role: UserRole;
  verificationStatus: VerificationStatus;
  branchCode: MsgiBranchCode;
  departmentId: string;
  batchId: string;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  lastLoginAt?: unknown;
}

export interface StudentProfileDocument {
  uid: string;
  displayName: string;
  headline: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  batchId: string;
  admissionYear: number;
  expectedGraduationYear: number;
  currentAcademicYear: number;
  bio: string;
  skills: string[];
  careerInterests: string[];
  seekingMentorship: boolean;
  seekingInternship: boolean;
  networkingOpen?: boolean;
  currentEducation?: string;
  avatarUrl: string;
  linkedinUrl?: string;
  githubUrl?: string;
  searchKeywords?: string[];
  profileActive?: boolean;
  archivedReason?: string;
  updatedAt?: unknown;
}

export interface AlumniProfileDocument {
  uid: string;
  displayName: string;
  headline: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  batchId: string;
  admissionYear: number;
  graduationYear: number;
  currentRole: string;
  company: string;
  industry: string;
  location: string;
  country: string;
  bio: string;
  skills: string[];
  isMentor: boolean;
  mentorTopics: string[];
  openToInternships?: boolean;
  experienceSummary?: string;
  contactPermitted: boolean;
  avatarUrl: string;
  linkedinUrl?: string;
  searchKeywords?: string[];
  profileActive?: boolean;
  archivedReason?: string;
  updatedAt?: unknown;
}

export interface VerificationRequestDocument {
  uid: string;
  email: string;
  institutionalEmail: string;
  fullName: string;
  requestedRole: 'student' | 'alumni';
  branchCode: MsgiBranchCode;
  departmentId: string;
  batchId: string;
  admissionYear: number;
  graduationYear: number;
  currentAcademicYear: number | null;
  currentCompany: string | null;
  currentJobTitle: string | null;
  verificationDocumentPath: string;
  status: VerificationStatus;
  emailMismatch?: boolean;
  matchedRosterId: string | null;
  submittedAt?: unknown;
  reviewedAt?: unknown;
  reviewedByUid?: string | null;
  rejectionReason?: string | null;
  reviewNote?: string | null;
}

export interface InstitutionalVerificationPayload {
  requestedRole: 'student' | 'alumni';
  fullName: string;
  institutionalEmail: string;
  registerNumber: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  admissionYear: number;
  graduationYear: number;
  currentAcademicYear?: number;
  currentCompany?: string;
  currentJobTitle?: string;
  verificationDocumentPath?: string;
}

export interface StudentRegistrationInput {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  registerNumber: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  admissionYear: number;
  expectedGraduationYear: number;
  currentAcademicYear: number;
}

export interface AlumniRegistrationInput {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
  registerNumber: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  admissionYear: number;
  graduationYear: number;
  currentCompany?: string;
  currentJobTitle?: string;
}

/**
 * Unified user identity contract consumed by the MSGI One UI.
 * Hydrated from Firebase Auth, server-minted Custom Claims, and Firestore profile docs.
 */
export interface PortalIdentity {
  uid: string;
  username: string;
  email: string;
  displayName: string;
  headline: string;
  branchCode: MsgiBranchCode;
  branchName: string;
  batch: number;
  batchLabel: string;
  department: string;
  deptShort: string;
  role: string;
  userRole: UserRole;
  verificationStatus: VerificationStatus;
  company: string;
  location: string;
  avatar: string;
  bio: string;
  skills: string[];
  isMentor: boolean;
  mentorTopics: string[];
  contactPermitted: boolean;
  openToInternships?: boolean;
  experienceSummary?: string;
  seekingMentorship?: boolean;
  seekingInternship?: boolean;
  networkingOpen?: boolean;
  currentEducation?: string;
  careerInterests?: string[];
  industry?: string;
  country?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  hasAlumniProfile?: boolean;
  isDevelopmentSession: boolean;
}

export interface AuthorizationState {
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  verificationStatus: VerificationStatus | null;
  role: UserRole | null;
  isActive?: boolean;
}

export function isAuthenticatedUser(state: AuthorizationState): boolean {
  return state.isAuthenticated && state.isActive !== false;
}

export function isEmailVerifiedUser(state: AuthorizationState): boolean {
  return isAuthenticatedUser(state) && state.isEmailVerified;
}

export function isInstitutionallyVerifiedUser(state: AuthorizationState): boolean {
  return isEmailVerifiedUser(state) && state.verificationStatus === 'verified';
}

export function isStudentUser(state: AuthorizationState): boolean {
  return isInstitutionallyVerifiedUser(state) && state.role === 'student';
}

export function isAlumniUser(state: AuthorizationState): boolean {
  return isInstitutionallyVerifiedUser(state) && state.role === 'alumni';
}

export function isAdminUser(state: AuthorizationState): boolean {
  return isInstitutionallyVerifiedUser(state) && state.role === 'admin';
}

export function canAccessVerifiedPortal(state: AuthorizationState): boolean {
  return (
    isInstitutionallyVerifiedUser(state) &&
    (state.role === 'student' || state.role === 'alumni' || state.role === 'admin')
  );
}
