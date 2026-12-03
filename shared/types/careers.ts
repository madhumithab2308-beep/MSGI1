export type CareerEmploymentType = 'full_time' | 'part_time' | 'contract';
export type CareerExperienceLevel = 'graduate' | 'entry_level' | 'experienced';
export type CareerWorkMode = 'onsite' | 'remote' | 'hybrid';
export type CareerApplicationMethod = 'msgi_apply' | 'external_link';
export type CareerJobStatus = 'draft' | 'published' | 'closed' | 'archived';
export type CareerJobModerationStatus = 'active' | 'flagged' | 'restricted';

export type CareerApplicationStatus =
  | 'submitted'
  | 'under_review'
  | 'shortlisted'
  | 'interview'
  | 'rejected'
  | 'withdrawn'
  | 'accepted';

export interface CareerPublisherSnapshot {
  uid: string;
  displayName: string;
  role: 'alumni' | 'admin';
  branchCode: string;
  departmentId: string;
  batchId: string;
  headline: string;
  company: string;
  avatarUrl: string;
}

export interface CareerApplicantSnapshot {
  uid: string;
  displayName: string;
  role: 'student' | 'alumni';
  branchCode: string;
  departmentId: string;
  batchId: string;
  headline: string;
  company: string;
  avatarUrl: string;
}

export interface CareerJobDocument {
  jobId: string;
  publisherUid: string;
  publisherSnapshot: CareerPublisherSnapshot;
  companyName: string;
  companyLogoUrl: string;
  title: string;
  description: string;
  responsibilities: string[];
  qualifications: string[];
  requiredSkills: string[];
  preferredSkills: string[];
  employmentType: CareerEmploymentType;
  experienceLevel: CareerExperienceLevel;
  experienceMin: number;
  experienceMax: number;
  workMode: CareerWorkMode;
  location: string;
  salaryRange: string;
  applicationDeadlineMs: number;
  applicationMethod: CareerApplicationMethod;
  externalApplyUrl: string;
  openings: number | null;
  screeningQuestions: string[];
  requireResume: boolean;
  status: CareerJobStatus;
  moderationStatus: CareerJobModerationStatus;
  moderationReason: string | null;
  moderatedByUid: string | null;
  applicantCount: number;
  searchKeywords: string[];
  createdAtMs: number | null;
  updatedAtMs: number | null;
  publishedAtMs: number | null;
  closedAtMs: number | null;
}

export interface CareerPrivateRecruiterContact {
  recruiterContactEmail: string;
  recruiterContactNote: string;
  updatedAtMs: number | null;
}

export interface CareerScreeningAnswer {
  question: string;
  answer: string;
}

export interface CareerApplicationDocument {
  applicationId: string;
  jobId: string;
  jobTitleSnapshot: string;
  companyNameSnapshot: string;
  publisherUid: string;
  applicantUid: string;
  applicantSnapshot: CareerApplicantSnapshot;
  status: CareerApplicationStatus;
  resumeStoragePath: string | null;
  coverLetter: string;
  screeningAnswers: CareerScreeningAnswer[];
  employerFeedback: string;
  lastStatusNote: string;
  submittedAtMs: number | null;
  updatedAtMs: number | null;
  statusUpdatedAtMs: number | null;
}

export interface CareerApplicationPrivateReview {
  internalNotes: string;
  updatedByUid: string | null;
  updatedAtMs: number | null;
}

export interface CareerApplicationStatusHistoryEntry {
  historyId: string;
  fromStatus: CareerApplicationStatus | null;
  toStatus: CareerApplicationStatus;
  changedByUid: string;
  changedByRole: string;
  note: string;
  createdAtMs: number | null;
}

export interface CareerSavedJobDocument {
  savedId: string;
  uid: string;
  jobId: string;
  titleSnapshot: string;
  companyNameSnapshot: string;
  locationSnapshot: string;
  workMode: CareerWorkMode;
  employmentType: CareerEmploymentType;
  savedAtMs: number | null;
}

export interface CareerDiscoveryFilters {
  search?: string;
  employmentType?: CareerEmploymentType | 'All';
  experienceLevel?: CareerExperienceLevel | 'All';
  workMode?: CareerWorkMode | 'All';
  location?: string;
  skill?: string;
}

export interface CareerJobInput {
  title: string;
  companyName: string;
  companyLogoUrl?: string;
  description: string;
  responsibilities: string[];
  qualifications: string[];
  requiredSkills: string[];
  preferredSkills?: string[];
  employmentType: CareerEmploymentType;
  experienceLevel: CareerExperienceLevel;
  experienceMin: number;
  experienceMax: number;
  workMode: CareerWorkMode;
  location: string;
  salaryRange?: string;
  applicationDeadlineMs: number;
  applicationMethod: CareerApplicationMethod;
  externalApplyUrl?: string;
  openings?: number | null;
  screeningQuestions?: string[];
  requireResume?: boolean;
  recruiterContactEmail?: string;
  recruiterContactNote?: string;
  publishImmediately?: boolean;
}

export interface CareerApplicationSubmitInput {
  jobId: string;
  resumeStoragePath?: string;
  coverLetter?: string;
  screeningAnswers?: CareerScreeningAnswer[];
}

export interface CareerResumeAccessResult {
  mode: 'signed_url' | 'inline_base64';
  contentType: 'application/pdf';
  fileName: string;
  signedUrl?: string;
  base64Data?: string;
  expiresAtMs: number;
}
