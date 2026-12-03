import * as crypto from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { extractSearchTokens } from '../searchKeywords';
import { validateOwnedStoragePath } from './storageCleanup';

export const MAX_CAREER_SEARCH_KEYWORDS = 100;
export const MAX_JOB_DEADLINE_HORIZON_MS = 2 * 365 * 24 * 60 * 60 * 1000;

export const CAREER_EMPLOYMENT_TYPES = ['full_time', 'part_time', 'contract'] as const;
export type CareerEmploymentType = (typeof CAREER_EMPLOYMENT_TYPES)[number];

export const CAREER_EXPERIENCE_LEVELS = ['graduate', 'entry_level', 'experienced'] as const;
export type CareerExperienceLevel = (typeof CAREER_EXPERIENCE_LEVELS)[number];

export const CAREER_WORK_MODES = ['onsite', 'remote', 'hybrid'] as const;
export type CareerWorkMode = (typeof CAREER_WORK_MODES)[number];

export const CAREER_APPLICATION_METHODS = ['msgi_apply', 'external_link'] as const;
export type CareerApplicationMethod = (typeof CAREER_APPLICATION_METHODS)[number];

export const CAREER_JOB_STATUSES = ['draft', 'published', 'closed', 'archived'] as const;
export type CareerJobStatus = (typeof CAREER_JOB_STATUSES)[number];

export const CAREER_MODERATION_STATUSES = ['active', 'flagged', 'restricted'] as const;
export type CareerModerationStatus = (typeof CAREER_MODERATION_STATUSES)[number];

export const CAREER_APPLICATION_STATUSES = [
  'submitted',
  'under_review',
  'shortlisted',
  'interview',
  'rejected',
  'withdrawn',
  'accepted',
] as const;
export type CareerApplicationStatus = (typeof CAREER_APPLICATION_STATUSES)[number];

export const ALLOWED_JOB_TRANSITIONS: Record<CareerJobStatus, readonly CareerJobStatus[]> = {
  draft: ['published', 'archived'],
  published: ['closed', 'archived'],
  closed: ['published', 'archived'],
  archived: [],
};

export const ALLOWED_APPLICATION_EMPLOYER_TRANSITIONS: Record<
  CareerApplicationStatus,
  readonly CareerApplicationStatus[]
> = {
  submitted: ['under_review', 'shortlisted', 'interview', 'rejected', 'accepted'],
  under_review: ['shortlisted', 'interview', 'rejected', 'accepted'],
  shortlisted: ['interview', 'rejected', 'accepted'],
  interview: ['rejected', 'accepted'],
  rejected: [],
  withdrawn: [],
  accepted: [],
};

export const WITHDRAWABLE_APPLICATION_STATUSES: ReadonlySet<CareerApplicationStatus> = new Set([
  'submitted',
  'under_review',
  'shortlisted',
  'interview',
]);

export function buildFacetSearchToken(
  kind: 'emp' | 'exp' | 'mode' | 'skill' | 'loc',
  rawValue: string
): string {
  const slug = rawValue
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `facet_${kind}_${slug}`;
}

export function normalizeStringList(items: readonly string[] | undefined, maxItems: number): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const dedupe = clean.toLowerCase();
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    normalized.push(clean);
    if (normalized.length >= maxItems) break;
  }
  return normalized;
}

export interface CareerJobKeywordInput {
  title: string;
  companyName: string;
  location: string;
  employmentType: CareerEmploymentType;
  experienceLevel: CareerExperienceLevel;
  workMode: CareerWorkMode;
  requiredSkills: readonly string[];
  preferredSkills?: readonly string[];
}

export function buildCareerJobSearchKeywords(input: CareerJobKeywordInput): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();

  const pushUnique = (token: string) => {
    if (!token || seen.has(token)) return;
    seen.add(token);
    ordered.push(token);
  };

  // Facet tags placed first so structured filter pushdown is always guaranteed inside budget
  pushUnique(buildFacetSearchToken('emp', input.employmentType));
  pushUnique(buildFacetSearchToken('exp', input.experienceLevel));
  pushUnique(buildFacetSearchToken('mode', input.workMode));

  const locFacet = buildFacetSearchToken('loc', input.location);
  if (locFacet !== 'facet_loc_') pushUnique(locFacet);

  for (const skill of input.requiredSkills) {
    const skillFacet = buildFacetSearchToken('skill', skill);
    if (skillFacet !== 'facet_skill_') pushUnique(skillFacet);
  }

  const exactWords: string[] = [];
  const prefixWords: string[] = [];
  const addText = (raw?: string | null, withPrefixes = true) => {
    for (const token of extractSearchTokens(raw)) {
      if (!seen.has(token)) {
        exactWords.push(token);
      }
      if (withPrefixes && token.length >= 2) {
        const maxPrefix = Math.min(token.length - 1, 10);
        for (let len = 2; len <= maxPrefix; len += 1) {
          prefixWords.push(token.slice(0, len));
        }
      }
    }
  };

  addText(input.title, true);
  addText(input.companyName, true);
  addText(input.location, true);
  for (const skill of input.requiredSkills) addText(skill, true);
  for (const skill of input.preferredSkills ?? []) addText(skill, false);

  for (const w of exactWords) pushUnique(w);
  for (const p of prefixWords) pushUnique(p);

  return ordered.slice(0, MAX_CAREER_SEARCH_KEYWORDS);
}

export function validateCareerDeadlineMs(
  deadlineMs: number,
  options: { requireFuture?: boolean; nowMs?: number } = {}
): number {
  const nowMs = options.nowMs ?? Date.now();
  if (!Number.isFinite(deadlineMs) || !Number.isInteger(deadlineMs) || deadlineMs <= 0) {
    throw new HttpsError('invalid-argument', 'A valid application deadline timestamp is required.');
  }
  if (options.requireFuture && deadlineMs <= nowMs) {
    throw new HttpsError(
      'invalid-argument',
      'Application deadline must be in the future for published listings.'
    );
  }
  if (deadlineMs > nowMs + MAX_JOB_DEADLINE_HORIZON_MS) {
    throw new HttpsError(
      'invalid-argument',
      'Application deadline cannot be more than 2 years in the future.'
    );
  }
  return deadlineMs;
}

export function assertValidJobStatusTransition(
  currentStatus: CareerJobStatus,
  targetStatus: CareerJobStatus
): { idempotent: boolean } {
  if (currentStatus === targetStatus) {
    return { idempotent: true };
  }
  const allowed = ALLOWED_JOB_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new HttpsError(
      'failed-precondition',
      `Cannot transition job listing from "${currentStatus}" to "${targetStatus}".`
    );
  }
  return { idempotent: false };
}

export function assertValidApplicationEmployerTransition(
  currentStatus: CareerApplicationStatus,
  targetStatus: CareerApplicationStatus
): { idempotent: boolean } {
  if (currentStatus === targetStatus) {
    return { idempotent: true };
  }
  const allowed = ALLOWED_APPLICATION_EMPLOYER_TRANSITIONS[currentStatus] ?? [];
  if (!allowed.includes(targetStatus)) {
    throw new HttpsError(
      'failed-precondition',
      `Cannot transition application status from "${currentStatus}" to "${targetStatus}".`
    );
  }
  return { idempotent: false };
}

export function assertCanWithdrawApplication(currentStatus: CareerApplicationStatus): {
  idempotent: boolean;
} {
  if (currentStatus === 'withdrawn') {
    return { idempotent: true };
  }
  if (!WITHDRAWABLE_APPLICATION_STATUSES.has(currentStatus)) {
    throw new HttpsError(
      'failed-precondition',
      `Cannot withdraw an application with status "${currentStatus}".`
    );
  }
  return { idempotent: false };
}

export function assertJobAcceptingApplications(params: {
  status: unknown;
  moderationStatus: unknown;
  applicationMethod: unknown;
  applicationDeadlineMs: unknown;
  nowMs?: number;
}): void {
  const nowMs = params.nowMs ?? Date.now();
  if (params.moderationStatus === 'restricted') {
    throw new HttpsError(
      'failed-precondition',
      'This job listing has been restricted by moderation.'
    );
  }
  if (params.status !== 'published') {
    throw new HttpsError(
      'failed-precondition',
      'This job listing is no longer accepting applications.'
    );
  }
  if (params.applicationMethod !== 'msgi_apply') {
    throw new HttpsError(
      'failed-precondition',
      'This opportunity uses an external application link rather than MSGI direct apply.'
    );
  }
  if (typeof params.applicationDeadlineMs !== 'number' || params.applicationDeadlineMs <= nowMs) {
    throw new HttpsError(
      'failed-precondition',
      'The application deadline for this job listing has passed.'
    );
  }
}

export function buildCareerApplicationLockId(jobId: string, applicantUid: string): string {
  const cleanJob = typeof jobId === 'string' ? jobId.trim() : '';
  const cleanUid = typeof applicantUid === 'string' ? applicantUid.trim() : '';
  if (!cleanJob || !cleanUid || cleanJob.includes('/') || cleanUid.includes('/')) {
    throw new HttpsError('invalid-argument', 'Invalid job or applicant reference.');
  }
  return crypto
    .createHash('sha256')
    .update(`${cleanJob}:${cleanUid}`)
    .digest('hex')
    .slice(0, 40);
}

export function validateApplicantResumeStoragePath(
  resumeStoragePath: unknown,
  applicantUid: string,
  requireResume: boolean
): string | null {
  const trimmed = typeof resumeStoragePath === 'string' ? resumeStoragePath.trim() : '';
  if (!trimmed) {
    if (requireResume) {
      throw new HttpsError(
        'invalid-argument',
        'A PDF resume upload is required for this job application.'
      );
    }
    return null;
  }

  const check = validateOwnedStoragePath(trimmed, 'resumes/', applicantUid);
  if (!check.valid || !trimmed.toLowerCase().endsWith('.pdf')) {
    throw new HttpsError(
      'invalid-argument',
      'Resume attachment must be a valid PDF uploaded to your private resumes folder.'
    );
  }
  return check.path;
}
