import * as crypto from 'crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

export interface RateLimitConfig {
  maxAttempts: number;
  windowMs: number;
  cooldownMs: number;
}

export type RateLimitedAction =
  | 'submitInstitutionalVerification'
  | 'createInitialAdmin'
  | 'importInstitutionalRoster'
  | 'approveUserVerification'
  | 'rejectUserVerification'
  | 'setUserRole'
  | 'setUserActiveStatus'
  | 'sendConnectionRequest'
  | 'respondToConnectionRequest'
  | 'cancelConnectionRequest'
  | 'submitMentorshipRequest'
  | 'respondToMentorshipRequest'
  | 'cancelMentorshipRequest'
  | 'reportContent'
  | 'resolveContentReport'
  | 'enableAlumniLocationSharing'
  | 'updateAlumniLocation'
  | 'disableAlumniLocationSharing'
  | 'getAlumniMapDiscovery'
  | 'reconcileGeoChapterSummaries'
  | 'createCareerJob'
  | 'updateCareerJob'
  | 'submitCareerApplication'
  | 'withdrawCareerApplication'
  | 'updateCareerApplicationStatus'
  | 'getCareerApplicationResumeAccess'
  | 'moderateCareerJob';

export const RATE_LIMIT_CONFIGS: Record<RateLimitedAction, RateLimitConfig> = {
  submitInstitutionalVerification: {
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 15 * 60 * 1000,
  },
  createInitialAdmin: {
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 30 * 60 * 1000,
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
  setUserRole: {
    maxAttempts: 30,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  setUserActiveStatus: {
    maxAttempts: 30,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  sendConnectionRequest: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  respondToConnectionRequest: {
    maxAttempts: 40,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  cancelConnectionRequest: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  submitMentorshipRequest: {
    maxAttempts: 15,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 10 * 60 * 1000,
  },
  respondToMentorshipRequest: {
    maxAttempts: 30,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  cancelMentorshipRequest: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  reportContent: {
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 15 * 60 * 1000,
  },
  resolveContentReport: {
    maxAttempts: 40,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  enableAlumniLocationSharing: {
    maxAttempts: 10,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 15 * 60 * 1000,
  },
  updateAlumniLocation: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 10 * 60 * 1000,
  },
  disableAlumniLocationSharing: {
    maxAttempts: 20,
    windowMs: 15 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
  getAlumniMapDiscovery: {
    maxAttempts: 60,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 2 * 60 * 1000,
  },
  reconcileGeoChapterSummaries: {
    maxAttempts: 10,
    windowMs: 10 * 60 * 1000,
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
  moderateCareerJob: {
    maxAttempts: 40,
    windowMs: 5 * 60 * 1000,
    cooldownMs: 5 * 60 * 1000,
  },
};

function buildRateLimitDocId(action: RateLimitedAction, uid: string): string {
  const uidHash = crypto.createHash('sha256').update(uid).digest('hex').slice(0, 32);
  return `${action}_${uidHash}`;
}

/**
 * Enforces atomic per-UID server-side rate limiting with exponential backoff cooldowns.
 * Runs in its own transaction so failed caller attempts still count toward the rate limit.
 */
export async function enforceRateLimit(
  db: admin.firestore.Firestore,
  uid: string,
  action: RateLimitedAction,
  overrideConfig?: RateLimitConfig,
  clock: () => number = Date.now
): Promise<void> {
  const config = overrideConfig ?? RATE_LIMIT_CONFIGS[action];
  const docRef = db.collection('rateLimits').doc(buildRateLimitDocId(action, uid));

  const outcome = await db.runTransaction(async (tx) => {
    const snap = await tx.get(docRef);
    const nowMs = clock();
    const data = snap.exists ? snap.data() : undefined;

    const blockedUntilMs = typeof data?.blockedUntilMs === 'number' ? data.blockedUntilMs : 0;
    const windowStartMs = typeof data?.windowStartMs === 'number' ? data.windowStartMs : 0;
    const attemptCount = typeof data?.attemptCount === 'number' ? data.attemptCount : 0;
    const totalAttempts = typeof data?.totalAttempts === 'number' ? data.totalAttempts : 0;

    if (blockedUntilMs > nowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((blockedUntilMs - nowMs) / 1000)),
      };
    }

    const windowExpired = windowStartMs === 0 || nowMs - windowStartMs >= config.windowMs;
    const nextWindowStartMs = windowExpired ? nowMs : windowStartMs;
    const nextAttemptCount = windowExpired ? 1 : attemptCount + 1;

    if (nextAttemptCount > config.maxAttempts) {
      const overage = nextAttemptCount - config.maxAttempts - 1;
      const backoffFactor = Math.min(8, 2 ** Math.max(0, overage));
      const nextBlockedUntilMs = nowMs + config.cooldownMs * backoffFactor;

      tx.set(
        docRef,
        {
          uid,
          action,
          windowStartMs: nextWindowStartMs,
          attemptCount: nextAttemptCount,
          blockedUntilMs: nextBlockedUntilMs,
          totalAttempts: totalAttempts + 1,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((nextBlockedUntilMs - nowMs) / 1000)),
      };
    }

    tx.set(
      docRef,
      {
        uid,
        action,
        windowStartMs: nextWindowStartMs,
        attemptCount: nextAttemptCount,
        blockedUntilMs: 0,
        totalAttempts: totalAttempts + 1,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    return { allowed: true, retryAfterSeconds: 0 };
  });

  if (!outcome.allowed) {
    throw new HttpsError(
      'resource-exhausted',
      'Too many attempts detected. Please wait before trying again.',
      { retryAfterSeconds: outcome.retryAfterSeconds }
    );
  }
}
