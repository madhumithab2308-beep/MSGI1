import * as crypto from 'node:crypto';
import { z } from 'zod';
import { AppError } from '../../shared/response';
import { validateOwnedStoragePath } from '../../shared/resumeStorage';

export const MAX_CAREER_SEARCH_KEYWORDS = 100;
export const MAX_JOB_DEADLINE_HORIZON_MS = 2 * 365 * 24 * 60 * 60 * 1000;

export type CareerJobStatus = 'draft' | 'published' | 'closed' | 'archived';
export type CareerApplicationStatus =
  | 'submitted'
  | 'under_review'
  | 'shortlisted'
  | 'interview'
  | 'rejected'
  | 'withdrawn'
  | 'accepted';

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

const optionalHttpsUrlSchema = z
  .string()
  .trim()
  .max(400)
  .refine(
    (val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:';
      } catch {
        return false;
      }
    },
    { message: 'URL must be a valid https:// link.' }
  );

export const jobIdParamSchema = z.object({
  jobId: z.string().trim().min(4).max(128),
});

export const applicationIdParamSchema = z.object({
  applicationId: z.string().trim().min(4).max(128),
});

export const createCareerJobSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    companyName: z.string().trim().min(2).max(120),
    companyLogoUrl: optionalHttpsUrlSchema.optional().default(''),
    description: z.string().trim().min(20).max(5000),
    responsibilities: z.array(z.string().trim().min(2).max(300)).min(1).max(20),
    qualifications: z.array(z.string().trim().min(2).max(300)).min(1).max(20),
    requiredSkills: z.array(z.string().trim().min(1).max(60)).min(1).max(20),
    preferredSkills: z.array(z.string().trim().min(1).max(60)).max(20).optional().default([]),
    employmentType: z.enum(['full_time', 'part_time', 'contract']),
    experienceLevel: z.enum(['graduate', 'entry_level', 'experienced']),
    experienceMin: z.number().int().min(0).max(40),
    experienceMax: z.number().int().min(0).max(45),
    workMode: z.enum(['onsite', 'remote', 'hybrid']),
    location: z.string().trim().min(2).max(120),
    salaryRange: z.string().trim().max(120).optional().default(''),
    applicationDeadlineMs: z.number().int().positive(),
    applicationMethod: z.enum(['msgi_apply', 'external_link']),
    externalApplyUrl: optionalHttpsUrlSchema.optional().default(''),
    openings: z.number().int().min(1).max(500).nullable().optional().default(null),
    screeningQuestions: z.array(z.string().trim().min(3).max(240)).max(5).optional().default([]),
    requireResume: z.boolean().optional().default(true),
    recruiterContactEmail: z
      .union([z.literal(''), z.string().trim().email().max(160)])
      .optional()
      .default(''),
    recruiterContactNote: z.string().trim().max(500).optional().default(''),
    publishImmediately: z.boolean().optional().default(false),
  })
  .strict()
  .refine((d) => d.experienceMax >= d.experienceMin, {
    message: 'Maximum years of experience must be >= minimum experience.',
    path: ['experienceMax'],
  })
  .refine((d) => d.applicationMethod !== 'external_link' || Boolean(d.externalApplyUrl?.trim()), {
    message: 'External application URL is required when application method is external link.',
    path: ['externalApplyUrl'],
  });

export const transitionCareerJobBodySchema = z
  .object({
    targetStatus: z.enum(['published', 'closed', 'archived']),
  })
  .strict();

export const submitCareerApplicationBodySchema = z
  .object({
    resumeStoragePath: z
      .string()
      .trim()
      .max(300)
      .refine((val) => !val || (!val.includes('..') && val.startsWith('resumes/')), {
        message: 'Invalid resume storage path.',
      })
      .optional()
      .default(''),
    coverLetter: z.string().trim().max(2500).optional().default(''),
    screeningAnswers: z
      .array(
        z
          .object({
            question: z.string().trim().min(1).max(240),
            answer: z.string().trim().min(1).max(1000),
          })
          .strict()
      )
      .max(5)
      .optional()
      .default([]),
  })
  .strict();

export const withdrawCareerApplicationBodySchema = z
  .object({
    reason: z.string().trim().max(400).optional().default(''),
    deleteResume: z.boolean().optional().default(false),
  })
  .strict();

export const updateCareerApplicationStatusBodySchema = z
  .object({
    targetStatus: z.enum(['under_review', 'shortlisted', 'interview', 'rejected', 'accepted']),
    employerFeedback: z.string().trim().max(800).optional(),
    internalNotes: z.string().trim().max(1500).optional(),
  })
  .strict();

export type CreateCareerJobInput = z.infer<typeof createCareerJobSchema>;
export type SubmitCareerApplicationBody = z.infer<typeof submitCareerApplicationBodySchema>;

export function normalizeStringList(
  items: readonly string[] | undefined,
  maxItems: number
): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function buildFacetToken(kind: 'emp' | 'exp' | 'mode' | 'skill' | 'loc', rawValue: string): string {
  const slug = rawValue
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `facet_${kind}_${slug}`;
}

export function buildCareerJobSearchKeywords(input: {
  title: string;
  companyName: string;
  location: string;
  employmentType: string;
  experienceLevel: string;
  workMode: string;
  requiredSkills: readonly string[];
  preferredSkills?: readonly string[];
}): string[] {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const push = (token: string) => {
    if (!token || seen.has(token)) return;
    seen.add(token);
    ordered.push(token);
  };

  push(buildFacetToken('emp', input.employmentType));
  push(buildFacetToken('exp', input.experienceLevel));
  push(buildFacetToken('mode', input.workMode));
  const locFacet = buildFacetToken('loc', input.location);
  if (locFacet !== 'facet_loc_') push(locFacet);
  for (const s of input.requiredSkills) {
    const f = buildFacetToken('skill', s);
    if (f !== 'facet_skill_') push(f);
  }

  const exactWords: string[] = [];
  const prefixes: string[] = [];
  const addText = (raw: string, withPrefixes: boolean) => {
    const tokens = raw
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 2);
    for (const t of tokens) {
      if (!seen.has(t)) exactWords.push(t);
      if (withPrefixes && t.length >= 2) {
        const maxP = Math.min(t.length - 1, 10);
        for (let len = 2; len <= maxP; len += 1) {
          prefixes.push(t.slice(0, len));
        }
      }
    }
  };

  addText(input.title, true);
  addText(input.companyName, true);
  addText(input.location, true);
  for (const s of input.requiredSkills) addText(s, true);
  for (const s of input.preferredSkills ?? []) addText(s, false);

  for (const w of exactWords) push(w);
  for (const p of prefixes) push(p);
  return ordered.slice(0, MAX_CAREER_SEARCH_KEYWORDS);
}

export function validateCareerDeadlineMs(
  deadlineMs: number,
  options: { requireFuture?: boolean; nowMs?: number } = {}
): number {
  const nowMs = options.nowMs ?? Date.now();
  if (!Number.isFinite(deadlineMs) || !Number.isInteger(deadlineMs) || deadlineMs <= 0) {
    throw new AppError(400, 'invalid-argument', 'A valid application deadline timestamp is required.');
  }
  if (options.requireFuture && deadlineMs <= nowMs) {
    throw new AppError(
      400,
      'invalid-argument',
      'Application deadline must be in the future for published listings.'
    );
  }
  if (deadlineMs > nowMs + MAX_JOB_DEADLINE_HORIZON_MS) {
    throw new AppError(
      400,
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
  if (currentStatus === targetStatus) return { idempotent: true };
  if (!(ALLOWED_JOB_TRANSITIONS[currentStatus] ?? []).includes(targetStatus)) {
    throw new AppError(
      412,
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
  if (currentStatus === targetStatus) return { idempotent: true };
  if (!(ALLOWED_APPLICATION_EMPLOYER_TRANSITIONS[currentStatus] ?? []).includes(targetStatus)) {
    throw new AppError(
      412,
      'failed-precondition',
      `Cannot transition application status from "${currentStatus}" to "${targetStatus}".`
    );
  }
  return { idempotent: false };
}

export function assertCanWithdrawApplication(currentStatus: CareerApplicationStatus): {
  idempotent: boolean;
} {
  if (currentStatus === 'withdrawn') return { idempotent: true };
  if (!WITHDRAWABLE_APPLICATION_STATUSES.has(currentStatus)) {
    throw new AppError(
      412,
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
}): void {
  const nowMs = Date.now();
  if (params.moderationStatus === 'restricted') {
    throw new AppError(412, 'failed-precondition', 'This job listing has been restricted by moderation.');
  }
  if (params.status !== 'published') {
    throw new AppError(412, 'failed-precondition', 'This job listing is no longer accepting applications.');
  }
  if (params.applicationMethod !== 'msgi_apply') {
    throw new AppError(
      412,
      'failed-precondition',
      'This opportunity uses an external application link rather than MSGI direct apply.'
    );
  }
  if (typeof params.applicationDeadlineMs !== 'number' || params.applicationDeadlineMs <= nowMs) {
    throw new AppError(412, 'failed-precondition', 'The application deadline for this job listing has passed.');
  }
}

export function buildCareerApplicationLockId(jobId: string, applicantUid: string): string {
  const cleanJob = jobId.trim();
  const cleanUid = applicantUid.trim();
  if (!cleanJob || !cleanUid || cleanJob.includes('/') || cleanUid.includes('/')) {
    throw new AppError(400, 'invalid-argument', 'Invalid job or applicant reference.');
  }
  return crypto.createHash('sha256').update(`${cleanJob}:${cleanUid}`).digest('hex').slice(0, 40);
}

export function validateApplicantResumeStoragePath(
  resumeStoragePath: unknown,
  applicantUid: string,
  requireResume: boolean
): string | null {
  const trimmed = typeof resumeStoragePath === 'string' ? resumeStoragePath.trim() : '';
  if (!trimmed) {
    if (requireResume) {
      throw new AppError(
        400,
        'invalid-argument',
        'A PDF resume upload is required for this job application.'
      );
    }
    return null;
  }
  const check = validateOwnedStoragePath(trimmed, 'resumes/', applicantUid);
  if (!check.valid || !trimmed.toLowerCase().endsWith('.pdf')) {
    throw new AppError(
      400,
      'invalid-argument',
      'Resume attachment must be a valid PDF uploaded to your private resumes folder.'
    );
  }
  return check.path;
}
