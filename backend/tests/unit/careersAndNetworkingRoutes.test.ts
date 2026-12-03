import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app';
import { BackendEnvironment } from '../../src/config/environment';
import { FirebaseAdminContext } from '../../src/config/firebaseAdmin';

const mockBucketFn = vi.fn();

vi.mock('firebase-admin', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase-admin')>();
  return {
    ...actual,
    storage: vi.fn(() => ({
      bucket: mockBucketFn,
    })),
  };
});

function makeEnv(overrides?: Partial<BackendEnvironment>): BackendEnvironment {
  return {
    nodeEnv: 'production',
    port: 8080,
    firebaseProjectId: 'msgi-app-b5dc8',
    firebaseStorageBucket: 'msgi-app-b5dc8.firebasestorage.app',
    rosterHashPepper: 'test-roster-pepper-2026-strong-secret',
    corsOrigins: ['https://msgi-app-b5dc8.web.app'],
    appCheckEnforce: true,
    isEmulator: false,
    ...overrides,
  };
}

interface StoredDoc {
  data: Record<string, unknown>;
}

function createInMemoryDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const collections = new Map<string, Map<string, StoredDoc>>();
  let autoIdSeq = 0;

  for (const [colName, docs] of Object.entries(seed)) {
    const colMap = new Map<string, StoredDoc>();
    for (const [docId, data] of Object.entries(docs)) {
      colMap.set(docId, { data: structuredClone(data) });
    }
    collections.set(colName, colMap);
  }

  function getCol(name: string): Map<string, StoredDoc> {
    let col = collections.get(name);
    if (!col) {
      col = new Map();
      collections.set(name, col);
    }
    return col;
  }

  function makeDocRef(colPath: string, docId: string): any {
    return {
      id: docId,
      path: `${colPath}/${docId}`,
      collection: (sub: string) => makeCollectionRef(`${colPath}/${docId}/${sub}`),
      get: async () => {
        const stored = getCol(colPath).get(docId);
        return {
          id: docId,
          exists: Boolean(stored),
          data: () => (stored ? structuredClone(stored.data) : undefined),
        };
      },
      set: async (payload: Record<string, unknown>, options?: { merge?: boolean }) => {
        const col = getCol(colPath);
        const existing = col.get(docId);
        if (options?.merge && existing) {
          col.set(docId, { data: { ...existing.data, ...structuredClone(payload) } });
        } else {
          col.set(docId, { data: structuredClone(payload) });
        }
      },
      update: async (payload: Record<string, unknown>) => {
        const col = getCol(colPath);
        const existing = col.get(docId);
        if (!existing) {
          throw new Error(`Document not found: ${colPath}/${docId}`);
        }
        col.set(docId, { data: { ...existing.data, ...structuredClone(payload) } });
      },
    };
  }

  function makeCollectionRef(colPath: string): any {
    const filters: Array<{ field: string; value: unknown }> = [];
    let limitCount: number | null = null;

    const queryObj: any = {
      doc: (id?: string) => makeDocRef(colPath, id ?? `auto-${++autoIdSeq}`),
      add: async (payload: Record<string, unknown>) => {
        const id = `auto-${++autoIdSeq}`;
        getCol(colPath).set(id, { data: structuredClone(payload) });
        return makeDocRef(colPath, id);
      },
      where: (field: string, _op: string, value: unknown) => {
        filters.push({ field, value });
        return queryObj;
      },
      limit: (n: number) => {
        limitCount = n;
        return queryObj;
      },
      get: async () => {
        const all = Array.from(getCol(colPath).entries()).filter(([, doc]) =>
          filters.every((f) => doc.data[f.field] === f.value)
        );
        const sliced = limitCount !== null ? all.slice(0, limitCount) : all;
        return {
          empty: sliced.length === 0,
          docs: sliced.map(([id, doc]) => ({
            id,
            exists: true,
            data: () => structuredClone(doc.data),
          })),
        };
      },
    };
    return queryObj;
  }

  const db = {
    collection: (name: string) => makeCollectionRef(name),
    runTransaction: async <T>(fn: (tx: any) => Promise<T>): Promise<T> => {
      const tx = {
        get: (ref: any) => ref.get(),
        set: (ref: any, data: Record<string, unknown>, options?: { merge?: boolean }) =>
          ref.set(data, options),
        update: (ref: any, data: Record<string, unknown>) => ref.update(data),
      };
      return fn(tx);
    },
    _dump: (colPath: string) => getCol(colPath),
  };

  return db;
}

function makeFirebase(
  db: ReturnType<typeof createInMemoryDb>,
  callerOverrides?: Partial<{
    uid: string;
    email: string;
    role: string;
    verificationStatus: string;
    isActive: boolean;
  }>
) {
  const caller = {
    uid: 'uid-alumni-1',
    email: 'alumni1@msec.edu.in',
    email_verified: true,
    role: 'alumni',
    verificationStatus: 'verified',
    isActive: true,
    ...callerOverrides,
  };

  const verifyToken = vi.fn(async () => ({ appId: '1:123:android:abc', alreadyConsumed: false }));
  const verifyIdToken = vi.fn(async () => caller);
  const getUser = vi.fn(async (uid: string) => ({
    uid,
    email: caller.email,
    emailVerified: true,
    disabled: false,
    photoURL: '',
    customClaims: {},
  }));

  return {
    firebase: {
      app: { options: { storageBucket: 'msgi-app-b5dc8.firebasestorage.app' } } as never,
      auth: {
        verifyIdToken,
        getUser,
        setCustomUserClaims: vi.fn(),
        revokeRefreshTokens: vi.fn(),
      } as never,
      db: db as never,
      appCheck: { verifyToken } as never,
    } satisfies FirebaseAdminContext,
    verifyToken,
    verifyIdToken,
  };
}

function baseSeed() {
  return {
    users: {
      'uid-alumni-1': {
        uid: 'uid-alumni-1',
        fullName: 'Alumni One',
        email: 'alumni1@msec.edu.in',
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
        departmentId: 'CSE',
      },
      'uid-alumni-2': {
        uid: 'uid-alumni-2',
        fullName: 'Alumni Two',
        email: 'alumni2@msec.edu.in',
        role: 'alumni',
        verificationStatus: 'verified',
        isActive: true,
        departmentId: 'ECE',
      },
      'uid-student-1': {
        uid: 'uid-student-1',
        fullName: 'Student One',
        email: 'student1@msec.edu.in',
        role: 'student',
        verificationStatus: 'verified',
        isActive: true,
        departmentId: 'CSE',
      },
      'uid-student-unverified': {
        uid: 'uid-student-unverified',
        fullName: 'Unverified User',
        email: 'pending@msec.edu.in',
        role: 'student',
        verificationStatus: 'pending',
        isActive: true,
      },
    },
    alumniProfiles: {
      'uid-alumni-1': {
        uid: 'uid-alumni-1',
        fullName: 'Alumni One',
        profileActive: true,
        departmentId: 'CSE',
        graduationYear: 2021,
      },
      'uid-alumni-2': {
        uid: 'uid-alumni-2',
        fullName: 'Alumni Two',
        profileActive: true,
        departmentId: 'ECE',
        graduationYear: 2020,
      },
    },
    studentProfiles: {
      'uid-student-1': {
        uid: 'uid-student-1',
        fullName: 'Student One',
        profileActive: true,
        departmentId: 'CSE',
        graduationYear: 2027,
      },
    },
  };
}

function validJobBody(overrides?: Record<string, unknown>) {
  return {
    title: 'Backend Software Engineer',
    companyName: 'Acme Labs',
    description: 'Build reliable distributed services in TypeScript and Node.js.',
    responsibilities: ['Design REST APIs'],
    qualifications: ['B.E. / B.Tech in CS or ECE'],
    requiredSkills: ['TypeScript', 'Node.js'],
    employmentType: 'full_time',
    experienceLevel: 'graduate',
    experienceMin: 0,
    experienceMax: 2,
    workMode: 'hybrid',
    location: 'Bengaluru',
    applicationDeadlineMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
    applicationMethod: 'msgi_apply',
    publishImmediately: true,
    ...overrides,
  };
}

const AUTH_HEADERS = {
  Authorization: 'Bearer valid-id-token',
  'X-Firebase-AppCheck': 'valid-app-check-token',
};

describe('Careers & Networking Express Routes (Stage 2A)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects missing Auth and missing App Check across all 7 routes', async () => {
    const db = createInMemoryDb(baseSeed());
    const { firebase } = makeFirebase(db);
    const app = createApp({ env: makeEnv(), firebase });

    const routes = [
      '/api/v1/careers/jobs',
      '/api/v1/careers/jobs/job-1/status',
      '/api/v1/careers/jobs/job-1/apply',
      '/api/v1/careers/applications/app-1/withdraw',
      '/api/v1/careers/applications/app-1/status',
      '/api/v1/careers/applications/app-1/resume-access',
      '/api/v1/networking/connections/request',
    ];

    for (const route of routes) {
      const noAppCheck = await request(app).post(route).set('Authorization', 'Bearer t').send({});
      expect(noAppCheck.status).toBe(401);
      expect(noAppCheck.body.error.code).toBe('appcheck/missing-token');

      const noAuth = await request(app)
        .post(route)
        .set('X-Firebase-AppCheck', 'valid-app-check')
        .send({});
      expect(noAuth.status).toBe(401);
      expect(noAuth.body.error.code).toBe('unauthenticated');
    }
  });

  it('allows verified alumni to create a career job, blocks students, and validates payloads', async () => {
    const db = createInMemoryDb(baseSeed());
    const alumniCtx = makeFirebase(db, { uid: 'uid-alumni-1', role: 'alumni' });
    const alumniApp = createApp({ env: makeEnv(), firebase: alumniCtx.firebase });

    const createRes = await request(alumniApp)
      .post('/api/v1/careers/jobs')
      .set(AUTH_HEADERS)
      .send(validJobBody());

    expect(createRes.status).toBe(200);
    expect(createRes.body.ok).toBe(true);
    expect(createRes.body.data.status).toBe('published');
    expect(typeof createRes.body.data.jobId).toBe('string');

    const badExp = await request(alumniApp)
      .post('/api/v1/careers/jobs')
      .set(AUTH_HEADERS)
      .send(validJobBody({ experienceMin: 5, experienceMax: 2 }));
    expect(badExp.status).toBe(400);

    const studentCtx = makeFirebase(db, { uid: 'uid-student-1', role: 'student' });
    const studentApp = createApp({ env: makeEnv(), firebase: studentCtx.firebase });
    const studentRes = await request(studentApp)
      .post('/api/v1/careers/jobs')
      .set(AUTH_HEADERS)
      .send(validJobBody());
    expect(studentRes.status).toBe(403);
    expect(studentRes.body.error.code).toBe('permission-denied');
  });

  it('enforces ownership, valid transitions, and idempotency on POST /careers/jobs/:jobId/status', async () => {
    const db = createInMemoryDb({
      ...baseSeed(),
      careerJobs: {
        'job-1': {
          publisherUid: 'uid-alumni-1',
          status: 'draft',
          title: 'Test Role',
          applicationDeadlineMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
        },
      },
    });

    const otherAlumni = makeFirebase(db, { uid: 'uid-alumni-2', role: 'alumni' });
    const otherApp = createApp({ env: makeEnv(), firebase: otherAlumni.firebase });
    const forbidden = await request(otherApp)
      .post('/api/v1/careers/jobs/job-1/status')
      .set(AUTH_HEADERS)
      .send({ targetStatus: 'published' });
    expect(forbidden.status).toBe(403);

    const ownerCtx = makeFirebase(db, { uid: 'uid-alumni-1', role: 'alumni' });
    const ownerApp = createApp({ env: makeEnv(), firebase: ownerCtx.firebase });
    const publishRes = await request(ownerApp)
      .post('/api/v1/careers/jobs/job-1/status')
      .set(AUTH_HEADERS)
      .send({ targetStatus: 'published' });
    expect(publishRes.status).toBe(200);
    expect(publishRes.body.data.status).toBe('published');

    const idempotentRes = await request(ownerApp)
      .post('/api/v1/careers/jobs/job-1/status')
      .set(AUTH_HEADERS)
      .send({ targetStatus: 'published' });
    expect(idempotentRes.status).toBe(200);
    expect(idempotentRes.body.data.status).toBe('published');

    const archiveRes = await request(ownerApp)
      .post('/api/v1/careers/jobs/job-1/status')
      .set(AUTH_HEADERS)
      .send({ targetStatus: 'archived' });
    expect(archiveRes.status).toBe(200);

    const invalidAfterArchive = await request(ownerApp)
      .post('/api/v1/careers/jobs/job-1/status')
      .set(AUTH_HEADERS)
      .send({ targetStatus: 'published' });
    expect(invalidAfterArchive.status).toBe(412);
  });

  it('handles apply, duplicate lock, withdraw idempotency, and employer review status', async () => {
    const db = createInMemoryDb({
      ...baseSeed(),
      careerJobs: {
        'job-open': {
          publisherUid: 'uid-alumni-1',
          publisherName: 'Alumni One',
          title: 'Backend Software Engineer',
          companyName: 'Acme Labs',
          status: 'published',
          applicationMethod: 'msgi_apply',
          applicationDeadlineMs: Date.now() + 86_400_000,
          requireResume: true,
          screeningQuestions: ['Why Acme?'],
          applicantCount: 0,
        },
      },
    });

    // Self-apply rejected
    const publisherCtx = makeFirebase(db, { uid: 'uid-alumni-1', role: 'alumni' });
    const publisherApp = createApp({ env: makeEnv(), firebase: publisherCtx.firebase });
    const selfApply = await request(publisherApp)
      .post('/api/v1/careers/jobs/job-open/apply')
      .set(AUTH_HEADERS)
      .send({
        resumeStoragePath: 'resumes/uid-alumni-1/cv.pdf',
        screeningAnswers: [{ question: 'Why Acme?', answer: 'Me' }],
      });
    expect(selfApply.status).toBe(400);

    // Student missing screening answer rejected
    const studentCtx = makeFirebase(db, { uid: 'uid-student-1', role: 'student' });
    const studentApp = createApp({ env: makeEnv(), firebase: studentCtx.firebase });
    const missingAnswer = await request(studentApp)
      .post('/api/v1/careers/jobs/job-open/apply')
      .set(AUTH_HEADERS)
      .send({
        resumeStoragePath: 'resumes/uid-student-1/cv.pdf',
        screeningAnswers: [],
      });
    expect(missingAnswer.status).toBe(400);

    // Valid application
    const applyRes = await request(studentApp)
      .post('/api/v1/careers/jobs/job-open/apply')
      .set(AUTH_HEADERS)
      .send({
        resumeStoragePath: 'resumes/uid-student-1/cv.pdf',
        coverLetter: 'Excited to apply.',
        screeningAnswers: [{ question: 'Why Acme?', answer: 'Great engineering culture.' }],
      });
    expect(applyRes.status).toBe(200);
    const applicationId = applyRes.body.data.applicationId;
    expect(typeof applicationId).toBe('string');

    // Duplicate lock rejected with 409
    const dupApply = await request(studentApp)
      .post('/api/v1/careers/jobs/job-open/apply')
      .set(AUTH_HEADERS)
      .send({
        resumeStoragePath: 'resumes/uid-student-1/cv.pdf',
        screeningAnswers: [{ question: 'Why Acme?', answer: 'Again' }],
      });
    expect(dupApply.status).toBe(409);

    // Non-publisher cannot review
    const otherCtx = makeFirebase(db, { uid: 'uid-alumni-2', role: 'alumni' });
    const otherApp = createApp({ env: makeEnv(), firebase: otherCtx.firebase });
    const nonPubReview = await request(otherApp)
      .post(`/api/v1/careers/applications/${applicationId}/status`)
      .set(AUTH_HEADERS)
      .send({ targetStatus: 'shortlisted' });
    expect(nonPubReview.status).toBe(403);

    // Publisher shortlists
    const pubReview = await request(publisherApp)
      .post(`/api/v1/careers/applications/${applicationId}/status`)
      .set(AUTH_HEADERS)
      .send({
        targetStatus: 'shortlisted',
        employerFeedback: 'Strong profile.',
        internalNotes: 'Schedule round 1',
      });
    expect(pubReview.status).toBe(200);
    expect(pubReview.body.data.status).toBe('shortlisted');

    // Non-applicant cannot withdraw
    const nonApplicantWithdraw = await request(otherApp)
      .post(`/api/v1/careers/applications/${applicationId}/withdraw`)
      .set(AUTH_HEADERS)
      .send({});
    expect(nonApplicantWithdraw.status).toBe(403);

    // Applicant withdraws + idempotent retry
    const withdraw1 = await request(studentApp)
      .post(`/api/v1/careers/applications/${applicationId}/withdraw`)
      .set(AUTH_HEADERS)
      .send({ reason: 'Accepted another offer' });
    expect(withdraw1.status).toBe(200);
    expect(withdraw1.body.data.alreadyWithdrawn).toBe(false);

    const withdraw2 = await request(studentApp)
      .post(`/api/v1/careers/applications/${applicationId}/withdraw`)
      .set(AUTH_HEADERS)
      .send({});
    expect(withdraw2.status).toBe(200);
    expect(withdraw2.body.data.alreadyWithdrawn).toBe(true);
  });

  it('handles resume access: signed_url, inline_base64 fallback, withdrawn block, >10MB, non-PDF, and missing bucket', async () => {
    const db = createInMemoryDb({
      ...baseSeed(),
      careerApplications: {
        'app-active': {
          jobId: 'job-1',
          applicantUid: 'uid-student-1',
          publisherUid: 'uid-alumni-1',
          status: 'submitted',
          resumeStoragePath: 'resumes/uid-student-1/cv.pdf',
        },
        'app-withdrawn': {
          jobId: 'job-1',
          applicantUid: 'uid-student-1',
          publisherUid: 'uid-alumni-1',
          status: 'withdrawn',
          resumeStoragePath: 'resumes/uid-student-1/cv.pdf',
        },
      },
    });

    const pdfBytes = Buffer.from('%PDF-1.7\n%mock-pdf-content');
    const mockFile = {
      exists: vi.fn(async () => [true]),
      getMetadata: vi.fn(async () => [{ size: pdfBytes.length, contentType: 'application/pdf' }]),
      download: vi.fn(async () => [pdfBytes]),
      getSignedUrl: vi.fn(async () => ['https://storage.googleapis.com/signed-resume-url']),
    };
    mockBucketFn.mockReturnValue({ file: vi.fn(() => mockFile) });

    const publisherCtx = makeFirebase(db, { uid: 'uid-alumni-1', role: 'alumni' });
    const publisherApp = createApp({ env: makeEnv(), firebase: publisherCtx.firebase });

    // 1. signed_url success + audit log
    const signedRes = await request(publisherApp)
      .post('/api/v1/careers/applications/app-active/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(signedRes.status).toBe(200);
    expect(signedRes.body.data.mode).toBe('signed_url');
    expect(signedRes.body.data.signedUrl).toBe('https://storage.googleapis.com/signed-resume-url');
    expect(db._dump('auditLogs').size).toBe(1);

    // 2. inline_base64 fallback when getSignedUrl throws
    mockFile.getSignedUrl.mockRejectedValueOnce(new Error('signBlob permission denied'));
    const fallbackRes = await request(publisherApp)
      .post('/api/v1/careers/applications/app-active/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(fallbackRes.status).toBe(200);
    expect(fallbackRes.body.data.mode).toBe('inline_base64');
    expect(fallbackRes.body.data.base64Data).toBe(pdfBytes.toString('base64'));

    // 3. Withdrawn application blocked for publisher, allowed for applicant
    const withdrawnPub = await request(publisherApp)
      .post('/api/v1/careers/applications/app-withdrawn/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(withdrawnPub.status).toBe(403);

    const studentCtx = makeFirebase(db, { uid: 'uid-student-1', role: 'student' });
    const studentApp = createApp({ env: makeEnv(), firebase: studentCtx.firebase });
    const withdrawnOwner = await request(studentApp)
      .post('/api/v1/careers/applications/app-withdrawn/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(withdrawnOwner.status).toBe(200);

    // 4. Cross-user access denied
    const otherCtx = makeFirebase(db, { uid: 'uid-alumni-2', role: 'alumni' });
    const otherApp = createApp({ env: makeEnv(), firebase: otherCtx.firebase });
    const crossUser = await request(otherApp)
      .post('/api/v1/careers/applications/app-active/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(crossUser.status).toBe(403);

    // 5. Oversized file (>10MB) rejected with 412 (on inline fallback path)
    mockFile.getSignedUrl.mockRejectedValueOnce(new Error('signBlob unavailable'));
    mockFile.getMetadata.mockResolvedValueOnce([{ size: 11 * 1024 * 1024, contentType: 'application/pdf' }]);
    const oversized = await request(publisherApp)
      .post('/api/v1/careers/applications/app-active/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(oversized.status).toBe(412);

    // 6. Non-%PDF- signature rejected with 412 (on inline fallback path)
    mockFile.getSignedUrl.mockRejectedValueOnce(new Error('signBlob unavailable'));
    mockFile.download.mockResolvedValueOnce([Buffer.from('NOT-A-PDF-HEADER')]);
    const nonPdf = await request(publisherApp)
      .post('/api/v1/careers/applications/app-active/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(nonPdf.status).toBe(412);

    // 7. Missing storage bucket returns 503
    const noBucketApp = createApp({
      env: makeEnv({ firebaseStorageBucket: '' }),
      firebase: {
        ...publisherCtx.firebase,
        app: { options: {} } as never,
      },
    });
    const noBucketRes = await request(noBucketApp)
      .post('/api/v1/careers/applications/app-active/resume-access')
      .set(AUTH_HEADERS)
      .send({});
    expect(noBucketRes.status).toBe(503);
    expect(noBucketRes.body.error.code).toBe('failed-precondition');
  });

  it('handles networking connection requests, self-request, blocks, unverified receiver, and duplicate locks', async () => {
    const db = createInMemoryDb({
      ...baseSeed(),
      userBlocks: {
        'uid-alumni-2_uid-student-1': {
          blockerUid: 'uid-alumni-2',
          blockedUid: 'uid-student-1',
        },
      },
    });

    const studentCtx = makeFirebase(db, { uid: 'uid-student-1', role: 'student' });
    const studentApp = createApp({ env: makeEnv(), firebase: studentCtx.firebase });

    // Self-connection -> 400
    const selfReq = await request(studentApp)
      .post('/api/v1/networking/connections/request')
      .set(AUTH_HEADERS)
      .send({ receiverUid: 'uid-student-1', message: 'Hi me' });
    expect(selfReq.status).toBe(400);

    // Unverified receiver -> 412
    const unverifiedReq = await request(studentApp)
      .post('/api/v1/networking/connections/request')
      .set(AUTH_HEADERS)
      .send({ receiverUid: 'uid-student-unverified' });
    expect(unverifiedReq.status).toBe(412);

    // Blocked receiver -> 403
    const blockedReq = await request(studentApp)
      .post('/api/v1/networking/connections/request')
      .set(AUTH_HEADERS)
      .send({ receiverUid: 'uid-alumni-2' });
    expect(blockedReq.status).toBe(403);

    // Valid connection request -> 200
    const okReq = await request(studentApp)
      .post('/api/v1/networking/connections/request')
      .set(AUTH_HEADERS)
      .send({ receiverUid: 'uid-alumni-1', message: 'Hello, would love to connect!' });
    expect(okReq.status).toBe(200);
    expect(okReq.body.data.status).toBe('pending');
    expect(typeof okReq.body.data.requestId).toBe('string');

    // Duplicate lock -> 409
    const dupReq = await request(studentApp)
      .post('/api/v1/networking/connections/request')
      .set(AUTH_HEADERS)
      .send({ receiverUid: 'uid-alumni-1' });
    expect(dupReq.status).toBe(409);
  });
});
