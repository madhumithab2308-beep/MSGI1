import * as crypto from 'crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { BackendEnvironment } from '../../src/config/environment';
import { FirebaseAdminContext } from '../../src/config/firebaseAdmin';
import { constantTimeStringEqual, hashRegisterNumber } from '../../src/shared/hashing';

const TEST_PEPPER = 'test-roster-pepper-2026-strong-secret';

function makeEnv(overrides?: Partial<BackendEnvironment>): BackendEnvironment {
  return {
    nodeEnv: 'production',
    port: 8080,
    firebaseProjectId: 'msgi-app-b5dc8',
    firebaseStorageBucket: 'msgi-app-b5dc8.firebasestorage.app',
    rosterHashPepper: TEST_PEPPER,
    corsOrigins: ['https://msgi-app-b5dc8.web.app'],
    appCheckEnforce: true,
    isEmulator: false,
    ...overrides,
  };
}

function makeMockFirebase(overrides?: {
  verifyToken?: ReturnType<typeof vi.fn>;
  verifyIdToken?: ReturnType<typeof vi.fn>;
  getUser?: ReturnType<typeof vi.fn>;
  userDocData?: Record<string, unknown> | null;
}) {
  const verifyToken =
    overrides?.verifyToken ??
    vi.fn(async () => ({ appId: '1:123:android:abc', alreadyConsumed: false }));

  const verifyIdToken =
    overrides?.verifyIdToken ??
    vi.fn(async () => ({
      uid: 'uid-student-1',
      email: 'student@msec.edu.in',
      email_verified: true,
      role: 'student',
      verificationStatus: 'pending',
      isActive: true,
    }));

  const getUser =
    overrides?.getUser ??
    vi.fn(async (uid: string) => ({
      uid,
      email: 'student@msec.edu.in',
      emailVerified: true,
      disabled: false,
      photoURL: '',
      customClaims: {},
    }));

  const db = {
    collection: vi.fn((name: string) => ({
      doc: vi.fn(() => ({
        get: vi.fn(async () => ({
          exists: name === 'users' ? overrides?.userDocData !== null : false,
          data: () => overrides?.userDocData ?? { isActive: true, role: 'student' },
        })),
      })),
    })),
    runTransaction: vi.fn(async () => undefined),
  };

  return {
    firebase: {
      app: {} as never,
      auth: { verifyIdToken, getUser, setCustomUserClaims: vi.fn(), revokeRefreshTokens: vi.fn() } as never,
      db: db as never,
      appCheck: { verifyToken } as never,
    } satisfies FirebaseAdminContext,
    verifyToken,
    verifyIdToken,
    getUser,
  };
}

describe('Phase C & D Backend Security, Auth, App Check & Hashing', () => {
  it('returns healthy status from GET /health', async () => {
    const { firebase } = makeMockFirebase();
    const app = createApp({ env: makeEnv(), firebase });
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ok: true,
      service: 'msgi-one-verification-backend',
      projectId: 'msgi-app-b5dc8',
      appCheckEnforced: true,
    });
  });

  it('computes deterministic HMAC-SHA256 with trim + uppercase normalization and fails closed without pepper', () => {
    const expected = crypto
      .createHmac('sha256', TEST_PEPPER)
      .update('243115106121')
      .digest('hex');

    expect(hashRegisterNumber(' 243115106121 ', TEST_PEPPER)).toBe(expected);
    expect(hashRegisterNumber('msec2024a', TEST_PEPPER)).toBe(
      hashRegisterNumber('MSEC2024A', TEST_PEPPER)
    );
    expect(constantTimeStringEqual(expected, expected)).toBe(true);
    expect(constantTimeStringEqual(expected, '0'.repeat(expected.length))).toBe(false);

    const prev = process.env.ROSTER_HASH_PEPPER;
    delete process.env.ROSTER_HASH_PEPPER;
    try {
      expect(() => hashRegisterNumber('243115106121', '')).toThrow(
        /roster hashing configuration is unavailable/i
      );
    } finally {
      if (prev !== undefined) process.env.ROSTER_HASH_PEPPER = prev;
    }
  });

  it('rejects missing, invalid, and replayed App Check tokens on /api/v1/verification/submit', async () => {
    const { firebase, verifyToken } = makeMockFirebase();
    const app = createApp({ env: makeEnv(), firebase });

    // Missing App Check token
    const missing = await request(app)
      .post('/api/v1/verification/submit')
      .set('Authorization', 'Bearer valid-id-token')
      .send({});
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('appcheck/missing-token');

    // Invalid App Check token
    verifyToken.mockRejectedValueOnce(new Error('invalid token'));
    const invalid = await request(app)
      .post('/api/v1/verification/submit')
      .set('Authorization', 'Bearer valid-id-token')
      .set('X-Firebase-AppCheck', 'bad-token')
      .send({});
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('appcheck/invalid-token');

    // Replay attempt (alreadyConsumed: true)
    verifyToken.mockResolvedValueOnce({ appId: '1:123:android:abc', alreadyConsumed: true });
    const replayed = await request(app)
      .post('/api/v1/verification/submit')
      .set('Authorization', 'Bearer valid-id-token')
      .set('X-Firebase-AppCheck', 'replayed-token')
      .send({});
    expect(replayed.status).toBe(401);
    expect(replayed.body.error.code).toBe('appcheck/token-already-consumed');
    expect(verifyToken).toHaveBeenLastCalledWith('replayed-token', { consume: true });
  });

  it('rejects missing, revoked, expired, unverified-email, and inactive Firebase Auth sessions', async () => {
    const { firebase, verifyIdToken, getUser } = makeMockFirebase();
    const app = createApp({ env: makeEnv(), firebase });

    const noAuth = await request(app)
      .post('/api/v1/verification/submit')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .send({});
    expect(noAuth.status).toBe(401);
    expect(noAuth.body.error.code).toBe('unauthenticated');

    verifyIdToken.mockRejectedValueOnce({ code: 'auth/id-token-revoked' });
    const revoked = await request(app)
      .post('/api/v1/verification/submit')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer revoked-token')
      .send({});
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.message).toMatch(/revoked/i);

    verifyIdToken.mockRejectedValueOnce({ code: 'auth/id-token-expired' });
    const expired = await request(app)
      .post('/api/v1/verification/submit')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer expired-token')
      .send({});
    expect(expired.status).toBe(401);
    expect(expired.body.error.message).toMatch(/expired/i);

    verifyIdToken.mockResolvedValueOnce({
      uid: 'uid-1',
      email: 'u@msec.edu.in',
      email_verified: false,
    });
    const unverified = await request(app)
      .post('/api/v1/verification/submit')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer unverified-token')
      .send({});
    expect(unverified.status).toBe(412);
    expect(unverified.body.error.code).toBe('failed-precondition');

    const { firebase: inactiveFb, getUser: inactiveGetUser } = makeMockFirebase({
      userDocData: { isActive: false, role: 'student' },
    });
    const inactiveApp = createApp({ env: makeEnv(), firebase: inactiveFb });
    const inactive = await request(inactiveApp)
      .post('/api/v1/verification/submit')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer active-token')
      .send({});
    expect(inactive.status).toBe(403);
    expect(inactive.body.error.code).toBe('permission-denied');
    expect(inactiveGetUser).toHaveBeenCalled();
  });

  it('blocks non-admin callers on roster import, approve, and reject endpoints', async () => {
    const { firebase } = makeMockFirebase();
    const app = createApp({ env: makeEnv(), firebase });

    const importRes = await request(app)
      .post('/api/v1/admin/roster/import')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer student-token')
      .send({
        records: [
          {
            email: '243115106121@msec.edu.in',
            registerNumber: '243115106121',
            branchCode: 'MSEC',
            departmentId: 'ECE',
            batchId: 'MSEC-2024-2028',
            expectedRole: 'student',
            eligible: true,
          },
        ],
      });
    expect(importRes.status).toBe(403);
    expect(importRes.body.error.code).toBe('permission-denied');

    const approveRes = await request(app)
      .post('/api/v1/admin/verification/target-uid-1/approve')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer student-token')
      .send({});
    expect(approveRes.status).toBe(403);

    const rejectRes = await request(app)
      .post('/api/v1/admin/verification/target-uid-1/reject')
      .set('X-Firebase-AppCheck', 'valid-app-check')
      .set('Authorization', 'Bearer student-token')
      .send({ reason: 'Details did not match institutional records.' });
    expect(rejectRes.status).toBe(403);
  });
});
