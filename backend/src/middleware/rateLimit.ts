import * as crypto from 'crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AppError } from '../shared/response';

export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  cooldownMs: number;
}

export type RateLimitedAction =
  | 'submitInstitutionalVerification'
  | 'importInstitutionalRoster'
  | 'approveUserVerification'
  | 'rejectUserVerification'
  | 'createCareerJob'
  | 'updateCareerJob'
  | 'submitCareerApplication'
  | 'withdrawCareerApplication'
  | 'updateCareerApplicationStatus'
  | 'getCareerApplicationResumeAccess'
  | 'sendConnectionRequest';

export const RATE_LIMIT_CONFIGS: Record<RateLimitedAction, RateLimitConfig> = {
  submitInstitutionalVerification: {
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 15 * 60 * 1000,
  },
  importInstitutionalRoster: {
    maxAttempts: 10,
    windowMs: 10 * 60 * 1000,
    cooldownMs: 10 * 60 * 1000,
  },
  approveUserVerification: {
    maxAttempts: 30,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  rejectUserVerification: {
    maxAttempts: 30,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  createCareerJob: {
    maxAttempts: 15,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 10 * 60 * 1000,
  },
  updateCareerJob: {
    maxAttempts: 40,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  submitCareerApplication: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 10 * 60 * 1000,
  },
  withdrawCareerApplication: {
    maxAttempts: 30,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  updateCareerApplicationStatus: {
    maxAttempts: 60,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  getCareerApplicationResumeAccess: {
    maxAttempts: 60,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 2 * 60 * 1000,
  },
  sendConnectionRequest: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
};

function sanitizeKeyComponent(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex').slice(0, 24);
}

export async function enforceRateLimit(
  db: admin.firestore.Firestore,
  actorKey: string,
  action: RateLimitedAction,
  overrideConfig?: Partial<RateLimitConfig>
): Promise<void> {
  const base = RATE_LIMIT_CONFIGS[action];
  const cfg: RateLimitConfig = {
    maxAttempts: overrideConfig?.maxAttempts ?? base.maxAttempts,
    windowMs: overrideConfig?.windowMs ?? base.windowMs,
    cooldownMs: overrideConfig?.cooldownMs ?? base.cooldownMs,
  };

  const docId = `${action}_${sanitizeKeyComponent(actorKey)}`;
  const ref = db.collection('rateLimits').doc(docId);

  await db.runTransaction(async (tx) => {
    const nowMs = Date.now();
    const snap = await tx.get(ref);
    const data = snap.exists ? snap.data() : undefined;

    const blockedUntilMs =
      typeof data?.blockedUntilMs === 'number' ? data.blockedUntilMs : 0;
    if (blockedUntilMs > nowMs) {
      const remainingSec = Math.max(1, Math.ceil((blockedUntilMs - nowMs) / 1000));
      throw new AppError(
        429,
        'resource-exhausted',
        `Rate limit exceeded. Try again in ${remainingSec} seconds.`
      );
    }

    const windowStartMs =
      typeof data?.windowStartMs === 'number' ? data.windowStartMs : nowMs;
    const withinWindow = nowMs - windowStartMs < cfg.windowMs;
    const prevCount = withinWindow && typeof data?.count === 'number' ? data.count : 0;
    const nextCount = prevCount + 1;

    if (nextCount > cfg.maxAttempts) {
      tx.set(
        ref,
        {
          action,
          count: nextCount,
          windowStartMs: withinWindow ? windowStartMs : nowMs,
          blockedUntilMs: nowMs + cfg.cooldownMs,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
      throw new AppError(
        429,
        'resource-exhausted',
        'Too many attempts in a short window. Please wait before trying again.'
      );
    }

    tx.set(
      ref,
      {
        action,
        count: nextCount,
        windowStartMs: withinWindow ? windowStartMs : nowMs,
        blockedUntilMs: 0,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  });
}
