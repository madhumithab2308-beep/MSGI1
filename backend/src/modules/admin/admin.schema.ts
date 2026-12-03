import { z } from 'zod';
import { nonAdminRoleSchema } from '../verification/verification.schema';

export const requestIdParamSchema = z.object({
  requestId: z.string().trim().min(4).max(128),
});

export const approveVerificationBodySchema = z.object({
  role: nonAdminRoleSchema.optional(),
  note: z.string().trim().max(500).optional(),
});

export const rejectVerificationBodySchema = z.object({
  reason: z.string().trim().min(5).max(500),
});
