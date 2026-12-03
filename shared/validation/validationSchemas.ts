import { z } from 'zod';

export const branchCodeSchema = z.enum(['MSEC', 'MSSM', 'MCW', 'IIET', 'NEST']);

export const passwordPolicySchema = z
  .string()
  .min(8, 'Password must be at least 8 characters long')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must include at least one uppercase letter')
  .regex(/[a-z]/, 'Password must include at least one lowercase letter')
  .regex(/\d/, 'Password must include at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must include at least one special character');

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Please enter your password'),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
});

export const resetPasswordConfirmSchema = z
  .object({
    oobCode: z.string().trim().min(4, 'Invalid or missing password reset code'),
    newPassword: passwordPolicySchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

const registerNumberSchema = z
  .string()
  .trim()
  .min(4, 'Register number must be at least 4 characters')
  .max(32, 'Register number must be at most 32 characters')
  .regex(/^[A-Za-z0-9-]+$/, 'Register number may contain only letters, numbers, and hyphens');

const departmentIdSchema = z
  .string()
  .trim()
  .min(2, 'Please select a department')
  .max(80)
  .regex(/^[A-Za-z0-9& .-]+$/, 'Invalid department identifier');

export const studentRegistrationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    email: z.string().trim().email('Please enter a valid email address').max(160),
    password: passwordPolicySchema,
    confirmPassword: z.string(),
    registerNumber: registerNumberSchema,
    branchCode: branchCodeSchema,
    departmentId: departmentIdSchema,
    admissionYear: z.coerce.number().int().min(2015).max(2035),
    expectedGraduationYear: z.coerce.number().int().min(2019).max(2040),
    currentAcademicYear: z.coerce.number().int().min(1).max(5),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.expectedGraduationYear >= data.admissionYear, {
    message: 'Expected graduation year cannot be earlier than admission year',
    path: ['expectedGraduationYear'],
  });

export const alumniRegistrationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    email: z.string().trim().email('Please enter a valid email address').max(160),
    password: passwordPolicySchema,
    confirmPassword: z.string(),
    registerNumber: registerNumberSchema,
    branchCode: branchCodeSchema,
    departmentId: departmentIdSchema,
    admissionYear: z.coerce.number().int().min(1947).max(2030),
    graduationYear: z.coerce.number().int().min(1950).max(2035),
    currentCompany: z.string().trim().max(120).optional(),
    currentJobTitle: z.string().trim().max(120).optional(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  })
  .refine((data) => data.graduationYear >= data.admissionYear, {
    message: 'Graduation year cannot be earlier than admission year',
    path: ['graduationYear'],
  });

export const institutionalVerificationFormSchema = z
  .object({
    requestedRole: z.enum(['student', 'alumni']),
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    institutionalEmail: z.string().trim().email('Valid email address is required').max(160),
    registerNumber: registerNumberSchema,
    branchCode: branchCodeSchema,
    departmentId: departmentIdSchema,
    admissionYear: z.coerce.number().int().min(1947).max(2035),
    graduationYear: z.coerce.number().int().min(1950).max(2040),
    currentAcademicYear: z.coerce.number().int().min(1).max(5).optional(),
    currentCompany: z.string().trim().max(120).optional(),
    currentJobTitle: z.string().trim().max(120).optional(),
  })
  .refine((data) => data.graduationYear >= data.admissionYear, {
    message: 'Graduation year cannot be earlier than admission year',
    path: ['graduationYear'],
  })
  .refine(
    (data) => data.requestedRole !== 'student' || typeof data.currentAcademicYear === 'number',
    {
      message: 'Please select your current academic year',
      path: ['currentAcademicYear'],
    }
  );

export const rosterCsvRecordSchema = z.object({
  email: z.string().trim().email('Invalid roster email address').max(160),
  registerNumber: registerNumberSchema,
  branchCode: branchCodeSchema,
  departmentId: departmentIdSchema,
  batchId: z
    .string()
    .trim()
    .min(4, 'Batch ID is required')
    .max(40)
    .regex(/^[A-Za-z0-9-]+$/, 'Batch ID must contain only letters, digits, or hyphens'),
  expectedRole: z.enum(['student', 'alumni'], {
    message: 'Expected role must be student or alumni',
  }),
  eligible: z.boolean().default(true),
});

export function formatValidationError(error: z.ZodError): string {
  return error.issues[0]?.message || 'Please review the highlighted fields and try again.';
}

const optionalHttpsUrlSchema = (maxLen: number, label: string) =>
  z
    .string()
    .trim()
    .max(maxLen, `${label} must be at most ${maxLen} characters`)
    .refine(
      (val) =>
        val === '' || /^https:\/\/[A-Za-z0-9.-]+(:[0-9]+)?([/?].*)?$/.test(val),
      { message: `${label} must start with https://` }
    );

export const studentProfileEditSchema = z.object({
  displayName: z.string().trim().min(2, 'Full name is required').max(100),
  avatarUrl: optionalHttpsUrlSchema(500, 'Avatar URL'),
  headline: z.string().trim().max(160, 'Headline must be at most 160 characters'),
  bio: z.string().trim().max(1000, 'Bio must be at most 1000 characters'),
  skills: z.array(z.string().trim().min(1).max(40)).max(20, 'Maximum 20 skills allowed'),
  careerInterests: z
    .array(z.string().trim().min(1).max(50))
    .max(15, 'Maximum 15 career interests allowed'),
  seekingMentorship: z.boolean(),
  seekingInternship: z.boolean(),
  networkingOpen: z.boolean(),
  currentEducation: z.string().trim().max(160, 'Education summary must be at most 160 characters'),
  linkedinUrl: optionalHttpsUrlSchema(300, 'LinkedIn URL'),
  githubUrl: optionalHttpsUrlSchema(300, 'GitHub URL'),
});

export const alumniProfileEditSchema = z.object({
  displayName: z.string().trim().min(2, 'Full name is required').max(100),
  avatarUrl: optionalHttpsUrlSchema(500, 'Avatar URL'),
  headline: z.string().trim().max(160, 'Headline must be at most 160 characters'),
  bio: z.string().trim().max(1000, 'Bio must be at most 1000 characters'),
  currentRole: z.string().trim().max(120, 'Job title must be at most 120 characters'),
  company: z.string().trim().max(120, 'Company must be at most 120 characters'),
  industry: z.string().trim().max(100, 'Industry must be at most 100 characters'),
  location: z.string().trim().max(120, 'Location must be at most 120 characters'),
  country: z.string().trim().max(80, 'Country must be at most 80 characters'),
  experienceSummary: z
    .string()
    .trim()
    .max(500, 'Experience summary must be at most 500 characters'),
  skills: z.array(z.string().trim().min(1).max(40)).max(20, 'Maximum 20 skills allowed'),
  isMentor: z.boolean(),
  mentorTopics: z.array(z.string().trim().min(1).max(60)).max(15, 'Maximum 15 mentor topics'),
  openToInternships: z.boolean(),
  contactPermitted: z.boolean(),
  linkedinUrl: optionalHttpsUrlSchema(300, 'LinkedIn URL'),
});

export const alumniPrivateContactSchema = z.object({
  personalEmail: z
    .string()
    .trim()
    .max(160)
    .refine((val) => val === '' || z.string().email().safeParse(val).success, {
      message: 'Please enter a valid contact email address',
    }),
  phone: z.string().trim().max(30, 'Phone number must be at most 30 characters'),
  linkedinUrl: optionalHttpsUrlSchema(300, 'LinkedIn URL'),
});

export const sendConnectionRequestSchema = z.object({
  receiverUid: z.string().trim().min(4).max(128),
  message: z.string().trim().max(500, 'Introduction note must be at most 500 characters').default(''),
});

export const submitMentorshipRequestSchema = z.object({
  mentorUid: z.string().trim().min(4).max(128),
  topic: z.string().trim().min(2, 'Please specify a mentorship topic').max(120),
  preferredFormat: z.enum(['1:1 Video', 'Career Review', 'Mock Interview', 'Async Q&A']),
  message: z
    .string()
    .trim()
    .min(5, 'Please include a brief mentorship note (at least 5 characters)')
    .max(600, 'Mentorship message must be at most 600 characters'),
});

export const careerJobFormSchema = z
  .object({
    title: z.string().trim().min(3, 'Job title must be at least 3 characters').max(120),
    companyName: z.string().trim().min(2, 'Company name is required').max(120),
    companyLogoUrl: optionalHttpsUrlSchema(400, 'Company Logo URL'),
    description: z.string().trim().min(20, 'Description must be at least 20 characters').max(5000),
    responsibilities: z
      .array(z.string().trim().min(2).max(300))
      .min(1, 'Enter at least one responsibility')
      .max(20),
    qualifications: z
      .array(z.string().trim().min(2).max(300))
      .min(1, 'Enter at least one qualification')
      .max(20),
    requiredSkills: z
      .array(z.string().trim().min(1).max(60))
      .min(1, 'Enter at least one required skill')
      .max(20),
    preferredSkills: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
    employmentType: z.enum(['full_time', 'part_time', 'contract']),
    experienceLevel: z.enum(['graduate', 'entry_level', 'experienced']),
    experienceMin: z.coerce.number().int().min(0).max(40),
    experienceMax: z.coerce.number().int().min(0).max(45),
    workMode: z.enum(['onsite', 'remote', 'hybrid']),
    location: z.string().trim().min(2, 'Job location is required').max(120),
    salaryRange: z.string().trim().max(120).optional().default(''),
    applicationDeadlineMs: z.number().int().positive(),
    applicationMethod: z.enum(['msgi_apply', 'external_link']),
    externalApplyUrl: optionalHttpsUrlSchema(400, 'External Application URL'),
    openings: z.number().int().min(1).max(500).nullable().optional().default(null),
    screeningQuestions: z.array(z.string().trim().min(3).max(240)).max(5).default([]),
    requireResume: z.boolean().default(true),
    recruiterContactEmail: z
      .string()
      .trim()
      .max(160)
      .refine((v) => v === '' || z.string().email().safeParse(v).success, {
        message: 'Please enter a valid recruiter contact email',
      })
      .optional()
      .default(''),
    recruiterContactNote: z.string().trim().max(500).optional().default(''),
  })
  .refine((d) => d.experienceMax >= d.experienceMin, {
    message: 'Maximum experience must be greater than or equal to minimum experience',
    path: ['experienceMax'],
  })
  .refine(
    (d) => d.applicationMethod !== 'external_link' || Boolean(d.externalApplyUrl?.trim()),
    {
      message: 'External application URL is required when using external application link',
      path: ['externalApplyUrl'],
    }
  );
