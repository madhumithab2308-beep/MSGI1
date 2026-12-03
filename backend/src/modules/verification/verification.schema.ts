import { z } from 'zod';

export const branchCodeSchema = z.enum(['MSEC', 'MSSM', 'MCW', 'IIET', 'NEST']);
export const nonAdminRoleSchema = z.enum(['student', 'alumni']);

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

export type SubmitInstitutionalVerificationInput = z.infer<
  typeof submitInstitutionalVerificationSchema
>;
