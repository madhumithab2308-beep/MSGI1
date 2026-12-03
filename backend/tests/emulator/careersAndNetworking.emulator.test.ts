import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app';
import { BackendEnvironment } from '../../src/config/environment';
import { initializeFirebaseAdmin } from '../../src/config/firebaseAdmin';
import { buildCareerApplicationLockId } from '../../src/modules/careers/careers.schema';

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
  claims: Record<string, unknown>;
}): Promise<string> {
  const auth = admin.auth();
  await auth.createUser({
    uid: params.uid,
    email: params.email,
    password: 'Password@2026!',
    emailVerified: true,
  });
  await auth.setCustomUserClaims(params.uid, params.claims);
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

async function seedVerifiedMembers(db: admin.firestore.Firestore) {
  await db.collection('users').doc('alumni-1').set({
    uid: 'alumni-1',
    fullName: 'Alumni Publisher',
    email: 'alumni1@msec.edu.in',
    role: 'alumni',
    verificationStatus: 'verified',
    branchCode: 'MSEC',
    departmentId: 'CSE',
    isActive: true,
  });
  await db.collection('alumniProfiles').doc('alumni-1').set({
    uid: 'alumni-1',
    fullName: 'Alumni Publisher',
    departmentId: 'CSE',
    graduationYear: 2020,
    profileActive: true,
  });

  await db.collection('users').doc('student-1').set({
    uid: 'student-1',
    fullName: 'Student Applicant',
    email: 'student1@msec.edu.in',
    role: 'student',
    verificationStatus: 'verified',
    branchCode: 'MSEC',
    departmentId: 'ECE',
    isActive: true,
  });
  await db.collection('studentProfiles').doc('student-1').set({
    uid: 'student-1',
    fullName: 'Student Applicant',
    departmentId: 'ECE',
    graduationYear: 2027,
    profileActive: true,
  });
}

describe('Careers & Networking Routes (Firebase Emulator Integration)', () => {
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

  it('executes full Careers lifecycle in Firestore transactions (create -> publish -> apply -> review -> withdraw)', async () => {
    const db = admin.firestore();
    await seedVerifiedMembers(db);

    const alumniToken = await createEmulatorUserAndToken({
      uid: 'alumni-1',
      email: 'alumni1@msec.edu.in',
      claims: {
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
      },
    });
    const studentToken = await createEmulatorUserAndToken({
      uid: 'student-1',
      email: 'student1@msec.edu.in',
      claims: {
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      },
    });

    // 1. Create draft job
    const createRes = await request(app)
      .post('/api/v1/careers/jobs')
      .set('Authorization', `Bearer ${alumniToken}`)
      .send({
        title: 'Embedded Systems Engineer',
        companyName: 'CoreTech India',
        description: 'Work on firmware, RTOS, and hardware bring-up for industrial IoT.',
        responsibilities: ['Develop C/C++ firmware'],
        qualifications: ['B.E. ECE or CSE'],
        requiredSkills: ['C', 'RTOS'],
        employmentType: 'full_time',
        experienceLevel: 'graduate',
        experienceMin: 0,
        experienceMax: 2,
        workMode: 'onsite',
        location: 'Chennai',
        applicationDeadlineMs: Date.now() + 14 * 24 * 60 * 60 * 1000,
        applicationMethod: 'msgi_apply',
        screeningQuestions: ['Describe an embedded project you built.'],
        requireResume: false,
        publishImmediately: false,
      });

    expect(createRes.status).toBe(200);
    expect(createRes.body.data.status).toBe('draft');
    const jobId = createRes.body.data.jobId as string;

    // 2. Publish job
    const publishRes = await request(app)
      .post(`/api/v1/careers/jobs/${jobId}/status`)
      .set('Authorization', `Bearer ${alumniToken}`)
      .send({ targetStatus: 'published' });
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.status).toBe('published');

    // 3. Self-apply rejected
    const selfApply = await request(app)
      .post(`/api/v1/careers/jobs/${jobId}/apply`)
      .set('Authorization', `Bearer ${alumniToken}`)
      .send({
        screeningAnswers: [
          { question: 'Describe an embedded project you built.', answer: 'My own job' },
        ],
      });
    expect(selfApply.status).toBe(400);

    // 4. Student applies
    const applyRes = await request(app)
      .post(`/api/v1/careers/jobs/${jobId}/apply`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        coverLetter: 'Built STM32 motor controller.',
        screeningAnswers: [
          {
            question: 'Describe an embedded project you built.',
            answer: 'STM32 FreeRTOS telemetry node.',
          },
        ],
      });
    expect(applyRes.status).toBe(200);
    const applicationId = applyRes.body.data.applicationId as string;

    const jobAfterApply = await db.collection('careerJobs').doc(jobId).get();
    expect(jobAfterApply.data()?.applicantCount).toBe(1);

    const lockId = buildCareerApplicationLockId(jobId, 'student-1');
    const lockAfterApply = await db.collection('careerApplicationLocks').doc(lockId).get();
    expect(lockAfterApply.exists).toBe(true);
    expect(lockAfterApply.data()?.status).toBe('active');

    // 5. Duplicate apply returns 409
    const dupApply = await request(app)
      .post(`/api/v1/careers/jobs/${jobId}/apply`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        screeningAnswers: [
          {
            question: 'Describe an embedded project you built.',
            answer: 'Duplicate attempt.',
          },
        ],
      });
    expect(dupApply.status).toBe(409);

    // 6. Publisher reviews application (shortlisted + private notes + statusHistory + notification)
    const reviewRes = await request(app)
      .post(`/api/v1/careers/applications/${applicationId}/status`)
      .set('Authorization', `Bearer ${alumniToken}`)
      .send({
        targetStatus: 'shortlisted',
        employerFeedback: 'Strong STM32 experience.',
        internalNotes: 'Invite for technical screen.',
      });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe('shortlisted');

    const privateReview = await db
      .collection('careerApplications')
      .doc(applicationId)
      .collection('private')
      .doc('review')
      .get();
    expect(privateReview.data()?.internalNotes).toBe('Invite for technical screen.');

    const historySnap = await db
      .collection('careerApplications')
      .doc(applicationId)
      .collection('statusHistory')
      .get();
    expect(historySnap.empty).toBe(false);

    // 7. Student withdraws (applicantCount decrements back to 0) + idempotent retry
    const withdrawRes = await request(app)
      .post(`/api/v1/careers/applications/${applicationId}/withdraw`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'Joined another team' });
    expect(withdrawRes.status).toBe(200);
    expect(withdrawRes.body.data.alreadyWithdrawn).toBe(false);

    const jobAfterWithdraw = await db.collection('careerJobs').doc(jobId).get();
    expect(jobAfterWithdraw.data()?.applicantCount).toBe(0);

    const lockAfterWithdraw = await db.collection('careerApplicationLocks').doc(lockId).get();
    expect(lockAfterWithdraw.data()?.status).toBe('withdrawn');

    const withdrawRetry = await request(app)
      .post(`/api/v1/careers/applications/${applicationId}/withdraw`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({});
    expect(withdrawRetry.status).toBe(200);
    expect(withdrawRetry.body.data.alreadyWithdrawn).toBe(true);
  });

  it('enforces connection request locks and userBlocks in Firestore transactions', async () => {
    const db = admin.firestore();
    await seedVerifiedMembers(db);

    const studentToken = await createEmulatorUserAndToken({
      uid: 'student-1',
      email: 'student1@msec.edu.in',
      claims: {
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
      },
    });

    // 1. Valid request succeeds and creates lock + notification + audit log
    const reqRes = await request(app)
      .post('/api/v1/networking/connections/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        receiverUid: 'alumni-1',
        message: 'Hello, would love to connect for career advice.',
      });
    expect(reqRes.status).toBe(200);
    expect(reqRes.body.data.status).toBe('pending');
    expect(typeof reqRes.body.data.requestId).toBe('string');

    const lockId = crypto
      .createHash('sha256')
      .update(JSON.stringify(['alumni-1', 'student-1']))
      .digest('hex')
      .slice(0, 40);
    const lockDoc = await db.collection('connectionActiveLocks').doc(lockId).get();
    expect(lockDoc.exists).toBe(true);
    expect(lockDoc.data()?.status).toBe('pending');

    // 2. Duplicate request rejected with 409
    const dupRes = await request(app)
      .post('/api/v1/networking/connections/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ receiverUid: 'alumni-1' });
    expect(dupRes.status).toBe(409);

    // 3. Blocked user pair rejected with 403
    await db.collection('users').doc('alumni-2').set({
      uid: 'alumni-2',
      fullName: 'Blocked Alumni',
      email: 'alumni2@msec.edu.in',
      role: 'alumni',
      verificationStatus: 'verified',
      isActive: true,
    });
    await db.collection('alumniProfiles').doc('alumni-2').set({
      uid: 'alumni-2',
      fullName: 'Blocked Alumni',
      profileActive: true,
    });
    await db.collection('userBlocks').doc('alumni-2_student-1').set({
      blockerUid: 'alumni-2',
      blockedUid: 'student-1',
    });

    const blockedRes = await request(app)
      .post('/api/v1/networking/connections/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ receiverUid: 'alumni-2' });
    expect(blockedRes.status).toBe(403);
  });
});
