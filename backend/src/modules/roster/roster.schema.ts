import { z } from 'zod';
import { branchCodeSchema, nonAdminRoleSchema } from '../verification/verification.schema';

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

export type ImportInstitutionalRosterInput = z.infer<typeof importInstitutionalRosterSchema>;
