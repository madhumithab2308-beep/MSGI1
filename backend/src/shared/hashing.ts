import * as crypto from 'crypto';
import { AppError } from './response';
import { normalizeRegisterNumber } from './normalization';

export function resolveRosterHashPepper(explicitPepper?: string): string {
  const pepper = (explicitPepper ?? process.env.ROSTER_HASH_PEPPER ?? '').trim();
  if (!pepper) {
    throw new AppError(
      503,
      'failed-precondition',
      'Server roster hashing configuration is unavailable.'
    );
  }
  return pepper;
}

export function hashRegisterNumber(registerNumber: string, explicitPepper?: string): string {
  const pepper = resolveRosterHashPepper(explicitPepper);
  return crypto
    .createHmac('sha256', pepper)
    .update(normalizeRegisterNumber(registerNumber))
    .digest('hex');
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
