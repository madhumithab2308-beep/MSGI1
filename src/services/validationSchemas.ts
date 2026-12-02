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
