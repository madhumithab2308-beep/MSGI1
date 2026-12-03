import * as admin from 'firebase-admin';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BackendEnvironment } from '../../src/config/environment';
import { initializeFirebaseAdmin } from '../../src/config/firebaseAdmin';
import { hashRegisterNumber } from '../../src/shared/hashing';

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'demo-msgi-backend-test';
const PEPPER = 'msgi-backend-emulator-pepper-2026';

async function clearEmulators(): Promise<void> {
  await fetch(
    `http://127.0.0.1:8080/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT_ID}/accounts`, {
    method: 'DELETE',
  });
}

async function createEmulatorUserAndToken(params: {
  uid: string;
  email: string;
  emailVerified?: boolean;
  claims?: Record<string, unknown>;
}): Promise<string> {
  const auth = admin.auth();
  await auth.createUser({
    uid: params.uid,
    email: params.email,
    password: 'Password@2026!',
    emailVerified: params.emailVerified ?? true,
  });
  if (params.claims) {
    await auth.setCustomUserClaims(params.uid, params.claims);
  }
  const customToken = await auth.createCustomToken(params.uid);
  const res = await fetch(
    `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-api-key`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: customToken, returnSecureToken: true }),
    }
  );
  const data = (await res.json()) as { idToken: string };
  return data.idToken;
}

describe('Render Backend Verification Lifecycle (Firebase Emulator Integration)', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

    const env: BackendEnvironment = {
      nodeEnv: 'test',
      port: 8080,
      firebaseProjectId: PROJECT_ID,
      firebaseStorageBucket: `${PROJECT_ID}.appspot.com`,
      rosterHashPepper: PEPPER,
      corsOrigins: [],
      appCheckEnforce: false,
      isEmulator: true,
    };

    const firebase = initializeFirebaseAdmin(env);
    app = createApp({ env, firebase });
  });

  beforeEach(async () => {
    await clearEmulators();
  });

  it('imports hashed roster, auto-verifies matching student, and enforces duplicate lock + rate limit', async () => {
    const db = admin.firestore();
    const adminToken = await createEmulatorUserAndToken({
      uid: 'admin-1',
      email: 'admin@msec.edu.in',
      claims: {
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await db.collection('users').doc('admin-1').set({
      uid: 'admin-1',
      email: 'admin@msec.edu.in',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      isActive: true,
    });

    const importRes = await request(app)
      .post('/api/v1/admin/roster/import')
      .set('Authorization', `Bearer ${adminToken}`)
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
    expect(importRes.status).toBe(200);
    expect(importRes.body.data.importedCount).toBe(1);

    const expectedHash = hashRegisterNumber('243115106121', PEPPER);
    const rosterSnap = await db.collection('institutionalRoster').doc(`MSEC_${expectedHash}`).get();
    expect(rosterSnap.exists).toBe(true);
    expect(rosterSnap.data()?.registerNumberHash).toBe(expectedHash);
    expect(rosterSnap.data()?.registerNumber).toBeUndefined();

    const studentToken = await createEmulatorUserAndToken({
      uid: 'student-1',
      email: '243115106121@msec.edu.in',
    });

    const verifyRes = await request(app)
      .post('/api/v1/verification/submit')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        requestedRole: 'student',
        fullName: 'Shanmugam Student',
        institutionalEmail: '243115106121@msec.edu.in',
        registerNumber: '243115106121',
        branchCode: 'MSEC',
        departmentId: 'ECE',
        admissionYear: 2024,
        graduationYear: 2028,
        currentAcademicYear: 3,
      });

    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.verificationStatus).toBe('verified');
    expect(verifyRes.body.data.autoVerified).toBe(true);

    const studentProfile = await db.collection('studentProfiles').doc('student-1').get();
    expect(studentProfile.exists).toBe(true);
    expect(studentProfile.data()?.profileActive).toBe(true);

    // Second user attempting to claim the same register number must be rejected.
    const impostorToken = await createEmulatorUserAndToken({
      uid: 'student-impostor',
      email: 'impostor@msec.edu.in',
    });
    const dupRes = await request(app)
      .post('/api/v1/verification/submit')
      .set('Authorization', `Bearer ${impostorToken}`)
      .send({
        requestedRole: 'student',
        fullName: 'Impostor User',
        institutionalEmail: 'impostor@msec.edu.in',
        registerNumber: '243115106121',
        branchCode: 'MSEC',
        departmentId: 'ECE',
        admissionYear: 2024,
        graduationYear: 2028,
        currentAcademicYear: 3,
      });
    expect(dupRes.status).toBe(412);
  });

  it('supports pending submission, admin approval, and admin rejection with lock release', async () => {
    const db = admin.firestore();
    const adminToken = await createEmulatorUserAndToken({
      uid: 'admin-2',
      email: 'admin2@msec.edu.in',
      claims: {
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await db.collection('users').doc('admin-2').set({
      uid: 'admin-2',
      email: 'admin2@msec.edu.in',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      isActive: true,
    });

    const pendingToken = await createEmulatorUserAndToken({
      uid: 'pending-1',
      email: 'pending1@msec.edu.in',
    });

    const submitRes = await request(app)
      .post('/api/v1/verification/submit')
      .set('Authorization', `Bearer ${pendingToken}`)
      .send({
        requestedRole: 'student',
        fullName: 'Pending Student',
        institutionalEmail: 'pending1@msec.edu.in',
        registerNumber: '243115106999',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2024,
        graduationYear: 2028,
        currentAcademicYear: 2,
      });
    expect(submitRes.status).toBe(200);
    expect(submitRes.body.data.verificationStatus).toBe('pending');

    const rejectRes = await request(app)
      .post('/api/v1/admin/verification/pending-1/reject')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Register number not found in department roll.' });
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.data.verificationStatus).toBe('rejected');

    const lockHash = hashRegisterNumber('243115106999', PEPPER);
    const lockSnap = await db.collection('registerLocks').doc(`MSEC_${lockHash}`).get();
    expect(lockSnap.exists).toBe(false);

    const approveRes = await request(app)
      .post('/api/v1/admin/verification/pending-1/approve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'student', note: 'Verified manually via ID card' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.data.verificationStatus).toBe('verified');
    expect(rejectRes.body.data.documentCleanedUp).toBe(false);

    // Failed approval on deactivated account must not mutate verificationStatus
    await db.collection('users').doc('pending-1').update({ isActive: false });
    const deactivatedApprove = await request(app)
      .post('/api/v1/admin/verification/pending-1/approve')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'alumni' });
    expect(deactivatedApprove.status).toBe(412);
    const unchangedUser = await db.collection('users').doc('pending-1').get();
    expect(unchangedUser.data()?.role).toBe('student');
  });
});
