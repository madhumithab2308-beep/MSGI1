import { z } from 'zod';

export const sendConnectionRequestSchema = z
  .object({
    receiverUid: z.string().trim().min(4).max(128),
    message: z.string().trim().max(500).optional().default(''),
  })
  .strict();

export type SendConnectionRequestInput = z.infer<typeof sendConnectionRequestSchema>;
