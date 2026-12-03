import { z } from 'zod';

export const branchCodeSchema = z.enum(['MSEC', 'MSSM', 'MCW', 'IIET', 'NEST']);
export const nonAdminRoleSchema = z.enum(['student', 'alumni']);
export const userRoleSchema = z.enum(['student', 'alumni', 'admin']);

export const submitInstitutionalVerificationSchema = z
  .object({
    requestedRole: nonAdminRoleSchema,
    fullName: z.string().trim().min(2).max(100),
    institutionalEmail: z.string().trim().email().max(160),
    registerNumber: z
      .string()
      .trim()
      .min(4)
      .max(32)
      .regex(/^[A-Za-z0-9-]+$/, 'Register number must contain only letters, digits, or hyphens'),
    branchCode: branchCodeSchema,
    departmentId: z
      .string()
      .trim()
      .min(2)
      .max(80)
      .regex(/^[A-Za-z0-9& .-]+$/, 'Invalid department identifier'),
    admissionYear: z.number().int().min(1947).max(2035),
    graduationYear: z.number().int().min(1950).max(2040),
    currentAcademicYear: z.number().int().min(1).max(5).optional(),
    currentCompany: z.string().trim().max(120).optional(),
    currentJobTitle: z.string().trim().max(120).optional(),
    verificationDocumentPath: z
      .string()
      .trim()
      .max(300)
      .refine((val) => !val || (!val.includes('..') && !val.startsWith('/')), {
        message: 'Invalid verification document path',
      })
      .optional(),
  })
  .refine((data) => data.graduationYear >= data.admissionYear, {
    message: 'Graduation year must be greater than or equal to admission year',
    path: ['graduationYear'],
  })
  .refine(
    (data) => data.requestedRole !== 'student' || typeof data.currentAcademicYear === 'number',
    {
      message: 'Current academic year is required for students',
      path: ['currentAcademicYear'],
    }
  );

export const approveUserVerificationSchema = z.object({
  targetUid: z.string().trim().min(4).max(128),
  role: nonAdminRoleSchema.optional(),
  note: z.string().trim().max(500).optional(),
});

export const rejectUserVerificationSchema = z.object({
  targetUid: z.string().trim().min(4).max(128),
  reason: z.string().trim().min(5).max(500),
});

export const setUserRoleSchema = z.object({
  targetUid: z.string().trim().min(4).max(128),
  role: userRoleSchema,
});

export const setUserActiveStatusSchema = z.object({
  targetUid: z.string().trim().min(4).max(128),
  isActive: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export const createInitialAdminSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  branchCode: branchCodeSchema,
  departmentId: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z0-9& .-]+$/, 'Invalid department identifier'),
  bootstrapSecret: z.string().trim().min(1).max(256),
});

export const rosterRecordSchema = z.object({
  email: z.string().trim().email().max(160),
  registerNumber: z
    .string()
    .trim()
    .min(4)
    .max(32)
    .regex(/^[A-Za-z0-9-]+$/, 'Register number must contain only letters, digits, or hyphens'),
  branchCode: branchCodeSchema,
  departmentId: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Za-z0-9& .-]+$/, 'Invalid department identifier'),
  batchId: z
    .string()
    .trim()
    .min(4)
    .max(40)
    .regex(/^[A-Za-z0-9-]+$/, 'Invalid batch identifier'),
  expectedRole: nonAdminRoleSchema,
  eligible: z.boolean().default(true),
});

export const importInstitutionalRosterSchema = z.object({
  records: z.array(rosterRecordSchema).min(1).max(200),
});

export const sendConnectionRequestSchema = z.object({
  receiverUid: z.string().trim().min(4).max(128),
  message: z.string().trim().max(500).optional().default(''),
});

export const respondToConnectionRequestSchema = z.object({
  requestId: z.string().trim().min(4).max(260),
  decision: z.enum(['accept', 'reject']),
});

export const cancelConnectionRequestSchema = z.object({
  requestId: z.string().trim().min(4).max(260),
});

export const submitMentorshipRequestSchema = z.object({
  mentorUid: z.string().trim().min(4).max(128),
  topic: z.string().trim().min(2).max(120),
  preferredFormat: z.enum(['1:1 Video', 'Career Review', 'Mock Interview', 'Async Q&A']),
  message: z.string().trim().min(5).max(600),
});

export const respondToMentorshipRequestSchema = z.object({
  requestId: z.string().trim().min(4).max(260),
  decision: z.enum(['accept', 'reject', 'complete']),
  responseNote: z.string().trim().max(500).optional(),
});

export const cancelMentorshipRequestSchema = z.object({
  requestId: z.string().trim().min(4).max(260),
});

export const reportTargetTypeSchema = z.enum(['profile']);

export const reportReasonSchema = z.enum([
  'harassment',
  'spam',
  'impersonation',
  'inappropriate_content',
  'misinformation',
  'other',
]);

export const reportContentSchema = z.object({
  targetType: reportTargetTypeSchema,
  targetId: z.string().trim().min(4).max(160),
  reason: reportReasonSchema,
  details: z.string().trim().min(5).max(800),
});

export const resolveContentReportSchema = z.object({
  reportId: z.string().trim().min(4).max(160),
  decision: z.enum(['dismiss', 'acknowledge']),
  resolutionNote: z.string().trim().min(3).max(600),
});

export const enableAlumniLocationSharingSchema = z
  .object({
    countryCode: z.string().trim().min(2).max(4).regex(/^[A-Z]{2,4}$/, 'Invalid country code'),
    regionCode: z.string().trim().min(2).max(16).regex(/^[A-Z0-9-]+$/, 'Invalid region code'),
    cityId: z.string().trim().min(3).max(64).regex(/^[a-z0-9-]+$/, 'Invalid city identifier'),
    consentAccepted: z.literal(true),
  })
  .strict();

export const updateAlumniLocationSchema = z
  .object({
    countryCode: z.string().trim().min(2).max(4).regex(/^[A-Z]{2,4}$/, 'Invalid country code'),
    regionCode: z.string().trim().min(2).max(16).regex(/^[A-Z0-9-]+$/, 'Invalid region code'),
    cityId: z.string().trim().min(3).max(64).regex(/^[a-z0-9-]+$/, 'Invalid city identifier'),
  })
  .strict();

export const disableAlumniLocationSharingSchema = z.object({}).strict().default({});

export const getAlumniMapDiscoverySchema = z
  .object({
    countryCode: z.string().trim().min(2).max(8).optional(),
    regionCode: z.string().trim().min(2).max(20).optional(),
    cityId: z.string().trim().min(3).max(64).optional(),
    pageSize: z.number().int().min(1).max(30).optional().default(25),
    cursor: z
      .string()
      .trim()
      .min(16)
      .max(4096)
      .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/, 'Invalid pagination cursor format.')
      .optional(),
    includeMyLocation: z.boolean().optional().default(true),
  })
  .strict();

export const reconcileGeoChapterSummariesSchema = z
  .object({
    cityId: z.string().trim().min(3).max(64).regex(/^[a-z0-9-]+$/, 'Invalid city identifier').optional(),
  })
  .strict()
  .default({});
