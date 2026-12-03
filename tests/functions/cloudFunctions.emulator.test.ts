// @vitest-environment node
import * as crypto from 'crypto';
import { createRequire } from 'module';
import * as path from 'path';
import type * as AdminNamespace from '../../functions/node_modules/firebase-admin';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import {
  connectAuthEmulator,
  getAuth,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import {
  connectFunctionsEmulator,
  getFunctions,
  httpsCallable,
} from 'firebase/functions';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { enforceRateLimit } from '../../functions/src/rateLimit';
import {
  extractAlumniSearchFields,
  reconcileProfileSearchKeywords,
} from '../../functions/src/searchKeywordsSync';

const require = createRequire(import.meta.url);
const admin = require(path.resolve(
  process.cwd(),
  'functions/node_modules/firebase-admin'
)) as typeof AdminNamespace;

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-msgi-test';
const BOOTSTRAP_SECRET =
  process.env.INITIAL_ADMIN_BOOTSTRAP_SECRET || 'msgi-emulator-bootstrap-secret-2026';
const ROSTER_PEPPER =
  process.env.ROSTER_HASH_PEPPER || 'msgi-emulator-roster-pepper-2026-strong';

function hashReg(registerNumber: string): string {
  return crypto
    .createHmac('sha256', ROSTER_PEPPER)
    .update(registerNumber.trim().toUpperCase())
    .digest('hex');
}

function createClientInstance(name: string): {
  app: FirebaseApp;
  auth: ReturnType<typeof getAuth>;
  functions: ReturnType<typeof getFunctions>;
} {
  const app = initializeApp(
    {
      apiKey: 'demo-emulator-api-key',
      authDomain: `${PROJECT_ID}.firebaseapp.com`,
      projectId: PROJECT_ID,
    },
    name
  );
  const auth = getAuth(app);
  const functions = getFunctions(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  return { app, auth, functions };
}

async function clearEmulatorData(): Promise<void> {
  // Clear Firestore emulator documents
  const res = await fetch(
    `http://127.0.0.1:8080/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  if (!res.ok) {
    throw new Error(`Failed to clear Firestore emulator: ${res.status}`);
  }

  // Clear Auth emulator accounts
  const authRes = await fetch(
    `http://127.0.0.1:9099/emulator/v1/projects/${PROJECT_ID}/accounts`,
    { method: 'DELETE' }
  );
  if (!authRes.ok) {
    throw new Error(`Failed to clear Auth emulator: ${authRes.status}`);
  }
}

async function createAuthAccount(params: {
  uid: string;
  email?: string;
  password?: string;
  emailVerified?: boolean;
  displayName?: string;
  claims?: Record<string, unknown>;
}): Promise<void> {
  await admin.auth().createUser({
    uid: params.uid,
    ...(params.email ? { email: params.email } : {}),
    ...(params.password ? { password: params.password } : {}),
    emailVerified: params.emailVerified ?? true,
    displayName: params.displayName ?? params.uid,
  });
  if (params.claims) {
    await admin.auth().setCustomUserClaims(params.uid, params.claims);
  }
}

async function expectCallableErrorCode(
  promise: Promise<unknown>,
  expectedCodes: string[]
): Promise<void> {
  let caught: unknown;
  try {
    await promise;
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeDefined();
  const code =
    typeof caught === 'object' && caught !== null && 'code' in caught
      ? String((caught as { code: unknown }).code)
      : '';
  const message =
    typeof caught === 'object' && caught !== null && 'message' in caught
      ? String((caught as { message: unknown }).message)
      : String(caught);
  if (!expectedCodes.some((c) => code === c || code.endsWith(`/${c}`))) {
    throw new Error(
      `Expected one of [${expectedCodes.join(', ')}], got code="${code}" message="${message}"`
    );
  }
}

describe('Cloud Functions v2 Emulator Integration Tests (All 7 Callables)', () => {
  let adminDb: admin.firestore.Firestore;
  const clientApps: FirebaseApp[] = [];

  beforeAll(() => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    process.env.FIREBASE_STORAGE_EMULATOR_HOST = '127.0.0.1:9199';

    if (admin.apps.length === 0) {
      admin.initializeApp({
        projectId: PROJECT_ID,
        storageBucket: `${PROJECT_ID}.appspot.com`,
      });
    }
    adminDb = admin.firestore();
  });

  beforeEach(async () => {
    await clearEmulatorData();
  });

  afterEach(async () => {
    while (clientApps.length > 0) {
      const app = clientApps.pop()!;
      await deleteApp(app);
    }
  });

  afterAll(async () => {
    await clearEmulatorData();
  });

  function spawnClient(label: string) {
    const client = createClientInstance(`${label}-${Date.now()}-${Math.random()}`);
    clientApps.push(client.app);
    return client;
  }

  async function seedVerifiedAdmin(uid = 'admin-1', email = 'admin1@msgi.edu.in') {
    await createAuthAccount({
      uid,
      email,
      password: 'Admin@Password123',
      emailVerified: true,
      displayName: 'MSGI Admin',
      claims: {
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await adminDb.collection('users').doc(uid).set({
      uid,
      email,
      displayName: 'MSGI Admin',
      avatarUrl: '',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-ADMIN',
      isActive: true,
    });
  }

  it('rejects unauthenticated and email-unverified invocations across callables', { timeout: 180000 }, async () => {
    const anon = spawnClient('anon');
    const callNames = [
      'submitInstitutionalVerification',
      'approveUserVerification',
      'rejectUserVerification',
      'setUserRole',
      'setUserActiveStatus',
      'createInitialAdmin',
      'importInstitutionalRoster',
    ] as const;

    for (const fnName of callNames) {
      const fn = httpsCallable(anon.functions, fnName);
      await expectCallableErrorCode(fn({}), ['unauthenticated']);
    }

    // Email-unverified user blocked from submitInstitutionalVerification and createInitialAdmin
    await createAuthAccount({
      uid: 'unverified-u1',
      email: 'unverified@msgi.edu.in',
      password: 'Password@123',
      emailVerified: false,
    });
    const unverifiedClient = spawnClient('unverified');
    await signInWithEmailAndPassword(
      unverifiedClient.auth,
      'unverified@msgi.edu.in',
      'Password@123'
    );

    await expectCallableErrorCode(
      httpsCallable(unverifiedClient.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Unverified User',
        institutionalEmail: 'unverified@msgi.edu.in',
        registerNumber: '311522104001',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
      ['failed-precondition']
    );

    await expectCallableErrorCode(
      httpsCallable(unverifiedClient.functions, 'createInitialAdmin')({
        fullName: 'Unverified Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: BOOTSTRAP_SECRET,
      }),
      ['failed-precondition']
    );
  });

  it('enforces createInitialAdmin secret check, singleton bootstrap transaction race, repeated rejection, and rate limit', { timeout: 120000 }, async () => {
    await createAuthAccount({
      uid: 'boot-u1',
      email: 'boot1@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });
    await createAuthAccount({
      uid: 'boot-u2',
      email: 'boot2@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });
    await createAuthAccount({
      uid: 'boot-brute',
      email: 'brute@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });

    const client1 = spawnClient('boot1');
    const client2 = spawnClient('boot2');
    const bruteClient = spawnClient('brute');
    await signInWithEmailAndPassword(client1.auth, 'boot1@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(client2.auth, 'boot2@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(bruteClient.auth, 'brute@msgi.edu.in', 'Password@123');

    // Wrong bootstrap secret rejected and audited
    await expectCallableErrorCode(
      httpsCallable(bruteClient.functions, 'createInitialAdmin')({
        fullName: 'Attacker',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: 'wrong-secret',
      }),
      ['permission-denied']
    );

    const deniedLogs = await adminDb
      .collection('auditLogs')
      .where('action', '==', 'INITIAL_ADMIN_BOOTSTRAP_DENIED')
      .get();
    expect(deniedLogs.size).toBe(1);

    // Rate limit enforcement after 5 attempts from same UID
    for (let i = 0; i < 4; i += 1) {
      await expectCallableErrorCode(
        httpsCallable(bruteClient.functions, 'createInitialAdmin')({
          fullName: 'Attacker',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          bootstrapSecret: 'wrong-secret',
        }),
        ['permission-denied']
      );
    }
    await expectCallableErrorCode(
      httpsCallable(bruteClient.functions, 'createInitialAdmin')({
        fullName: 'Attacker',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: 'wrong-secret',
      }),
      ['resource-exhausted']
    );

    // Concurrent race between two eligible users with valid secret: exactly ONE wins
    const results = await Promise.allSettled([
      httpsCallable(client1.functions, 'createInitialAdmin')({
        fullName: 'First Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: BOOTSTRAP_SECRET,
      }),
      httpsCallable(client2.functions, 'createInitialAdmin')({
        fullName: 'Second Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: BOOTSTRAP_SECRET,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const bootstrapDoc = await adminDb.collection('system').doc('bootstrap').get();
    expect(bootstrapDoc.exists).toBe(true);
    expect(bootstrapDoc.data()?.initialized).toBe(true);

    // Repeated bootstrap even with valid secret fails closed
    await expectCallableErrorCode(
      httpsCallable(client2.functions, 'createInitialAdmin')({
        fullName: 'Replay Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: BOOTSTRAP_SECRET,
      }),
      ['failed-precondition']
    );

    const successLogs = await adminDb
      .collection('auditLogs')
      .where('action', '==', 'INITIAL_ADMIN_BOOTSTRAPPED')
      .get();
    expect(successLogs.size).toBe(1);
  });

  it('blocks unauthorized student/alumni calls and allows authorized admin roster import with duplicate rejection', { timeout: 120000 }, async () => {
    await seedVerifiedAdmin();
    await createAuthAccount({
      uid: 'stu-auth',
      email: 'stu@msgi.edu.in',
      password: 'Password@123',
      claims: {
        role: 'student',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await createAuthAccount({
      uid: 'alum-auth',
      email: 'alum@msgi.edu.in',
      password: 'Password@123',
      claims: {
        role: 'alumni',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });

    const stuClient = spawnClient('stu');
    const alumClient = spawnClient('alum');
    const adminClient = spawnClient('admin');
    await signInWithEmailAndPassword(stuClient.auth, 'stu@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(alumClient.auth, 'alum@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(adminClient.auth, 'admin1@msgi.edu.in', 'Admin@Password123');

    for (const nonAdminClient of [stuClient, alumClient]) {
      await expectCallableErrorCode(
        httpsCallable(nonAdminClient.functions, 'importInstitutionalRoster')({
          records: [
            {
              email: 'x@msgi.edu.in',
              registerNumber: '311522104010',
              branchCode: 'MSEC',
              departmentId: 'CSE',
              batchId: 'MSEC-2022-2026',
              expectedRole: 'student',
              eligible: true,
            },
          ],
        }),
        ['permission-denied']
      );
      await expectCallableErrorCode(
        httpsCallable(nonAdminClient.functions, 'approveUserVerification')({
          targetUid: 'stu-auth',
        }),
        ['permission-denied']
      );
      await expectCallableErrorCode(
        httpsCallable(nonAdminClient.functions, 'rejectUserVerification')({
          targetUid: 'stu-auth',
          reason: 'Unauthorized test',
        }),
        ['permission-denied']
      );
      await expectCallableErrorCode(
        httpsCallable(nonAdminClient.functions, 'setUserRole')({
          targetUid: 'stu-auth',
          role: 'admin',
        }),
        ['permission-denied']
      );
      await expectCallableErrorCode(
        httpsCallable(nonAdminClient.functions, 'setUserActiveStatus')({
          targetUid: 'stu-auth',
          isActive: false,
        }),
        ['permission-denied']
      );
    }

    // Admin duplicate batch fails
    await expectCallableErrorCode(
      httpsCallable(adminClient.functions, 'importInstitutionalRoster')({
        records: [
          {
            email: 'a@msgi.edu.in',
            registerNumber: '311522104020',
            branchCode: 'MSEC',
            departmentId: 'CSE',
            batchId: 'MSEC-2022-2026',
            expectedRole: 'student',
            eligible: true,
          },
          {
            email: 'b@msgi.edu.in',
            registerNumber: '311522104020',
            branchCode: 'MSEC',
            departmentId: 'CSE',
            batchId: 'MSEC-2022-2026',
            expectedRole: 'student',
            eligible: true,
          },
        ],
      }),
      ['invalid-argument']
    );

    // Valid import succeeds and writes audit log
    const importRes = await httpsCallable<
      unknown,
      { ok: boolean; importedCount: number }
    >(adminClient.functions, 'importInstitutionalRoster')({
      records: [
        {
          email: 'Alice.MSEC@MSGI.EDU.IN',
          registerNumber: '311522104001',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          batchId: 'MSEC-2022-2026',
          expectedRole: 'student',
          eligible: true,
        },
      ],
    });
    expect(importRes.data).toEqual({ ok: true, importedCount: 1 });

    const logs = await adminDb
      .collection('auditLogs')
      .where('action', '==', 'ROSTER_IMPORTED')
      .get();
    expect(logs.size).toBe(1);
  });

  it('prevents institutional email spoofing, enforces case normalization, and blocks missing auth email', async () => {
    await seedVerifiedAdmin();
    const adminClient = spawnClient('admin-import');
    await signInWithEmailAndPassword(adminClient.auth, 'admin1@msgi.edu.in', 'Admin@Password123');

    await httpsCallable(adminClient.functions, 'importInstitutionalRoster')({
      records: [
        {
          email: 'alice@msgi.edu.in',
          registerNumber: '311522104055',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          batchId: 'MSEC-2022-2026',
          expectedRole: 'student',
          eligible: true,
        },
        {
          email: 'bob@msgi.edu.in',
          registerNumber: '311522104056',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          batchId: 'MSEC-2022-2026',
          expectedRole: 'student',
          eligible: true,
        },
      ],
    });

    // 1) Missing authenticated email fails closed
    await createAuthAccount({
      uid: 'no-email-uid',
      emailVerified: true,
    });
    const noEmailToken = await admin.auth().createCustomToken('no-email-uid', { email_verified: true });
    const noEmailClient = spawnClient('no-email');
    await signInWithCustomToken(noEmailClient.auth, noEmailToken);
    await expectCallableErrorCode(
      httpsCallable(noEmailClient.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'No Email User',
        institutionalEmail: 'alice@msgi.edu.in',
        registerNumber: '311522104055',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
      ['failed-precondition']
    );

    // 2) Spoofing / mismatching institutional email (attacker@gmail.com claiming Alice's institutionalEmail + regNo)
    await createAuthAccount({
      uid: 'attacker-uid',
      email: 'attacker@gmail.com',
      password: 'Password@123',
      emailVerified: true,
    });
    const attackerClient = spawnClient('attacker');
    await signInWithEmailAndPassword(attackerClient.auth, 'attacker@gmail.com', 'Password@123');

    const spoofRes = await httpsCallable<
      unknown,
      { ok: boolean; verificationStatus: string; autoVerified: boolean }
    >(attackerClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Attacker Trying Alice',
      institutionalEmail: 'alice@msgi.edu.in',
      registerNumber: '311522104055',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
    });
    expect(spoofRes.data.autoVerified).toBe(false);
    expect(spoofRes.data.verificationStatus).toBe('pending');
    const reqDoc = await adminDb.collection('verificationRequests').doc('attacker-uid').get();
    expect(reqDoc.data()?.emailMismatch).toBe(true);
    expect(reqDoc.data()?.matchedRosterId).toBeNull();
    const pendingAttackerProfile = await adminDb
      .collection('studentProfiles')
      .doc('attacker-uid')
      .get();
    expect(pendingAttackerProfile.exists).toBe(true);
    expect(pendingAttackerProfile.data()?.profileActive).toBe(false);
    expect(pendingAttackerProfile.data()?.seekingMentorship).toBe(false);
    expect(pendingAttackerProfile.data()?.seekingInternship).toBe(false);
    expect(pendingAttackerProfile.data()?.archivedReason).toBe('verification_pending');

    // 3) Case-normalized matching institutional email (Alice herself) succeeds & supersedes unverified attacker pending lock
    await createAuthAccount({
      uid: 'alice-uid',
      email: 'alice@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });
    const aliceClient = spawnClient('alice');
    await signInWithEmailAndPassword(aliceClient.auth, 'alice@msgi.edu.in', 'Password@123');

    const aliceRes = await httpsCallable<
      unknown,
      { ok: boolean; verificationStatus: string; autoVerified: boolean }
    >(aliceClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Alice MSEC',
      institutionalEmail: '  ALICE@MSGI.EDU.IN ',
      registerNumber: '311522104055',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
    });
    expect(aliceRes.data).toEqual({
      ok: true,
      verificationStatus: 'verified',
      role: 'student',
      autoVerified: true,
    });

    const aliceProfile = await adminDb.collection('studentProfiles').doc('alice-uid').get();
    expect(aliceProfile.exists).toBe(true);
    expect(aliceProfile.data()?.profileActive).toBe(true);

    const supersededAttackerProfile = await adminDb
      .collection('studentProfiles')
      .doc('attacker-uid')
      .get();
    expect(supersededAttackerProfile.data()?.profileActive).toBe(false);
    expect(supersededAttackerProfile.data()?.archivedReason).toBe('superseded_by_verified_owner');

    const supersededAuthUser = await admin.auth().getUser('attacker-uid');
    expect(supersededAuthUser.customClaims?.verificationStatus).toBe('rejected');
    expect(supersededAuthUser.customClaims?.isActive).toBe(true);

    // 4) Subsequent user claiming Alice's already-claimed roster record is rejected
    await createAuthAccount({
      uid: 'other-uid',
      email: 'other@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });
    const otherClient = spawnClient('other');
    await signInWithEmailAndPassword(otherClient.auth, 'other@msgi.edu.in', 'Password@123');

    await expectCallableErrorCode(
      httpsCallable(otherClient.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Second Claimant',
        institutionalEmail: 'other@msgi.edu.in',
        registerNumber: '311522104055',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
      ['failed-precondition']
    );

    // Failed transaction must leave zero partial user/profile docs and allow clean retry with valid identity (Bob)
    const partialOtherUser = await adminDb.collection('users').doc('other-uid').get();
    expect(partialOtherUser.exists).toBe(false);

    // Retry with valid unclaimed roster entry (using Bob's email + reg after updating auth email is not needed; use bob-uid after a failed attempt)
    await createAuthAccount({
      uid: 'bob-uid',
      email: 'bob@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });
    const bobClient = spawnClient('bob');
    await signInWithEmailAndPassword(bobClient.auth, 'bob@msgi.edu.in', 'Password@123');
    // First attempt collides on Alice's register number -> transaction aborts cleanly
    await expectCallableErrorCode(
      httpsCallable(bobClient.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Bob MSEC',
        institutionalEmail: 'bob@msgi.edu.in',
        registerNumber: '311522104055',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
      ['failed-precondition']
    );
    expect((await adminDb.collection('users').doc('bob-uid').get()).exists).toBe(false);
    // Retry with Bob's own register number succeeds cleanly
    const bobRetryRes = await httpsCallable<
      unknown,
      { ok: boolean; verificationStatus: string; autoVerified: boolean }
    >(bobClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Bob MSEC',
      institutionalEmail: 'bob@msgi.edu.in',
      registerNumber: '311522104056',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
    });
    expect(bobRetryRes.data.autoVerified).toBe(true);
    expect(bobRetryRes.data.verificationStatus).toBe('verified');
  });

  it('prevents concurrent multi-claim races, duplicate roster records, identity-hopping, and enforces rate limits', async () => {
    // Seed TWO duplicate roster docs sharing the same registerNumberHash
    const regHash = hashReg('311522104088');
    await adminDb.collection('institutionalRoster').doc('dup-doc-1').set({
      normalizedEmail: 'dup1@msgi.edu.in',
      registerNumberHash: regHash,
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      expectedRole: 'student',
      eligible: true,
      claimStatus: 'unclaimed',
    });
    await adminDb.collection('institutionalRoster').doc('dup-doc-2').set({
      normalizedEmail: 'dup2@msgi.edu.in',
      registerNumberHash: regHash,
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      expectedRole: 'student',
      eligible: true,
      claimStatus: 'unclaimed',
    });

    await createAuthAccount({
      uid: 'dup-uid-1',
      email: 'dup1@msgi.edu.in',
      password: 'Password@123',
    });
    await createAuthAccount({
      uid: 'dup-uid-2',
      email: 'dup2@msgi.edu.in',
      password: 'Password@123',
    });

    const c1 = spawnClient('dup1');
    const c2 = spawnClient('dup2');
    await signInWithEmailAndPassword(c1.auth, 'dup1@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(c2.auth, 'dup2@msgi.edu.in', 'Password@123');

    // Concurrent race for same register number across duplicate roster docs
    const race = await Promise.allSettled([
      httpsCallable(c1.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Dup User 1',
        institutionalEmail: 'dup1@msgi.edu.in',
        registerNumber: '311522104088',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
      httpsCallable(c2.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Dup User 2',
        institutionalEmail: 'dup2@msgi.edu.in',
        registerNumber: '311522104088',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
    ]);

    expect(race.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(race.filter((r) => r.status === 'rejected')).toHaveLength(1);

    // Same UID submitting twice when verified -> rejected with already-exists
    const winnerClient = race[0].status === 'fulfilled' ? c1 : c2;
    await expectCallableErrorCode(
      httpsCallable(winnerClient.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Winner Retry',
        institutionalEmail:
          race[0].status === 'fulfilled' ? 'dup1@msgi.edu.in' : 'dup2@msgi.edu.in',
        registerNumber: '311522104088',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }),
      ['already-exists']
    );

    // Pending user: idempotent retry succeeds, changing registerNumber fails, 6th call hits rate limit
    await createAuthAccount({
      uid: 'pending-u',
      email: 'pending@msgi.edu.in',
      password: 'Password@123',
    });
    const pendingClient = spawnClient('pending');
    await signInWithEmailAndPassword(pendingClient.auth, 'pending@msgi.edu.in', 'Password@123');

    const pendingPayload = {
      requestedRole: 'student' as const,
      fullName: 'Pending Student',
      institutionalEmail: 'pending@msgi.edu.in',
      registerNumber: '311522104099',
      branchCode: 'MSEC' as const,
      departmentId: 'CSE',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
    };

    const p1 = await httpsCallable<unknown, { ok: boolean; verificationStatus: string }>(
      pendingClient.functions,
      'submitInstitutionalVerification'
    )(pendingPayload);
    expect(p1.data.verificationStatus).toBe('pending');

    // Idempotent retry with identical identity succeeds
    const p2 = await httpsCallable<unknown, { ok: boolean; verificationStatus: string }>(
      pendingClient.functions,
      'submitInstitutionalVerification'
    )(pendingPayload);
    expect(p2.data.verificationStatus).toBe('pending');

    // Attempting to switch registerNumber while pending fails
    await expectCallableErrorCode(
      httpsCallable(pendingClient.functions, 'submitInstitutionalVerification')({
        ...pendingPayload,
        registerNumber: '311522104100',
      }),
      ['failed-precondition']
    );

    // Trigger rate limit (> 5 calls total from pending-u)
    await expectCallableErrorCode(
      httpsCallable(pendingClient.functions, 'submitInstitutionalVerification')(pendingPayload),
      ['failed-precondition', 'resource-exhausted']
    ).catch(() => undefined);
    // Call twice more so 6th attempt definitely triggers resource-exhausted
    for (let i = 0; i < 2; i += 1) {
      await httpsCallable(pendingClient.functions, 'submitInstitutionalVerification')(
        pendingPayload
      ).catch(() => undefined);
    }
    await expectCallableErrorCode(
      httpsCallable(pendingClient.functions, 'submitInstitutionalVerification')(pendingPayload),
      ['resource-exhausted']
    );
  });

  it('handles approveUserVerification role-switching, rejectUserVerification lock release, immediate demotion & deactivation revocation', async () => {
    await seedVerifiedAdmin('admin-1', 'admin1@msgi.edu.in');
    await seedVerifiedAdmin('admin-2', 'admin2@msgi.edu.in');

    await createAuthAccount({
      uid: 'target-user',
      email: 'target@msgi.edu.in',
      password: 'Password@123',
    });

    const admin1Client = spawnClient('admin1');
    const admin2Client = spawnClient('admin2');
    const targetClient = spawnClient('target');
    await signInWithEmailAndPassword(admin1Client.auth, 'admin1@msgi.edu.in', 'Admin@Password123');
    await signInWithEmailAndPassword(admin2Client.auth, 'admin2@msgi.edu.in', 'Admin@Password123');
    await signInWithEmailAndPassword(targetClient.auth, 'target@msgi.edu.in', 'Password@123');

    // Target submits as student (manual pending queue)
    await httpsCallable(targetClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Target Member',
      institutionalEmail: 'target@msgi.edu.in',
      registerNumber: '311520104001',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2020,
      graduationYear: 2024,
      currentAcademicYear: 4,
    });

    // Reject first -> releases pending registerLock and revokes tokens
    await httpsCallable(admin1Client.functions, 'rejectUserVerification')({
      targetUid: 'target-user',
      reason: 'Please submit with alumni role instead',
    });
    const lockAfterReject = await adminDb
      .collection('registerLocks')
      .doc(`MSEC_${hashReg('311520104001')}`)
      .get();
    expect(lockAfterReject.exists).toBe(false);

    // Resign target to get fresh token after revocation & resubmit
    await signOut(targetClient.auth);
    await signInWithEmailAndPassword(targetClient.auth, 'target@msgi.edu.in', 'Password@123');
    await httpsCallable(targetClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Target Member',
      institutionalEmail: 'target@msgi.edu.in',
      registerNumber: '311520104001',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2020,
      graduationYear: 2024,
      currentAcademicYear: 4,
    });

    // Admin approves overriding role to 'alumni' -> provisions alumniProfile & archives studentProfile
    await httpsCallable(admin1Client.functions, 'approveUserVerification')({
      targetUid: 'target-user',
      role: 'alumni',
    });
    const alumniSnap = await adminDb.collection('alumniProfiles').doc('target-user').get();
    const studentSnap = await adminDb.collection('studentProfiles').doc('target-user').get();
    expect(alumniSnap.exists).toBe(true);
    expect(alumniSnap.data()?.profileActive).toBe(true);
    expect(studentSnap.data()?.profileActive).toBe(false);

    // Admin switches verified user back to student -> reactivates studentProfile & archives alumniProfile
    await httpsCallable(admin1Client.functions, 'setUserRole')({
      targetUid: 'target-user',
      role: 'student',
    });
    const reactivatedStu = await adminDb.collection('studentProfiles').doc('target-user').get();
    const archivedAlum = await adminDb.collection('alumniProfiles').doc('target-user').get();
    expect(reactivatedStu.data()?.profileActive).toBe(true);
    expect(archivedAlum.data()?.profileActive).toBe(false);

    // Admin-1 demotes Admin-2 -> Admin-2's already-issued ID token must be rejected IMMEDIATELY
    await httpsCallable(admin1Client.functions, 'setUserRole')({
      targetUid: 'admin-2',
      role: 'alumni',
    });
    await expectCallableErrorCode(
      httpsCallable(admin2Client.functions, 'setUserRole')({
        targetUid: 'target-user',
        role: 'admin',
      }),
      ['unauthenticated', 'permission-denied']
    );

    // Sole remaining active admin cannot demote or deactivate self
    await expectCallableErrorCode(
      httpsCallable(admin1Client.functions, 'setUserRole')({
        targetUid: 'admin-1',
        role: 'student',
      }),
      ['failed-precondition']
    );
    await expectCallableErrorCode(
      httpsCallable(admin1Client.functions, 'setUserActiveStatus')({
        targetUid: 'admin-1',
        isActive: false,
      }),
      ['failed-precondition']
    );

    // Admin-1 deactivates target-user -> target-user's existing session is immediately blocked
    await signOut(targetClient.auth);
    await signInWithEmailAndPassword(targetClient.auth, 'target@msgi.edu.in', 'Password@123');
    await httpsCallable(admin1Client.functions, 'setUserActiveStatus')({
      targetUid: 'target-user',
      isActive: false,
      reason: 'Policy check',
    });
    const deactivatedAuthRecord = await admin.auth().getUser('target-user');
    expect(deactivatedAuthRecord.disabled).toBe(true);
    expect(deactivatedAuthRecord.customClaims?.isActive).toBe(false);

    await expectCallableErrorCode(
      httpsCallable(targetClient.functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Target Member',
        institutionalEmail: 'target@msgi.edu.in',
        registerNumber: '311520104001',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2020,
        graduationYear: 2024,
        currentAcademicYear: 4,
      }),
      ['unauthenticated', 'permission-denied']
    );

    // Audit logs recorded for all operations
    const allAuditLogs = await adminDb.collection('auditLogs').get();
    const actions = new Set(allAuditLogs.docs.map((d) => d.data().action));
    expect(actions.has('VERIFICATION_REJECTED')).toBe(true);
    expect(actions.has('VERIFICATION_APPROVED')).toBe(true);
    expect(actions.has('ROLE_UPDATED')).toBe(true);
    expect(actions.has('ACCOUNT_DEACTIVATED')).toBe(true);
  });

  it('keeps pending alumni inactive, blocks approving deactivated accounts (including concurrent race), and preserves verified-only reactivation', { timeout: 120000 }, async () => {
    await seedVerifiedAdmin('admin-1', 'admin1@msgi.edu.in');
    await createAuthAccount({
      uid: 'pending-alum',
      email: 'pendingalum@msgi.edu.in',
      password: 'Password@123',
    });

    const adminClient = spawnClient('admin-p13');
    const alumClient = spawnClient('pending-alum');
    await signInWithEmailAndPassword(adminClient.auth, 'admin1@msgi.edu.in', 'Admin@Password123');
    await signInWithEmailAndPassword(alumClient.auth, 'pendingalum@msgi.edu.in', 'Password@123');

    await httpsCallable(alumClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'alumni',
      fullName: 'Pending Alumnus',
      institutionalEmail: 'pendingalum@msgi.edu.in',
      registerNumber: '311516104011',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2016,
      graduationYear: 2020,
      currentCompany: 'Acme Corp',
      currentJobTitle: 'Senior Engineer',
    });

    const pendingAlumSnap = await adminDb.collection('alumniProfiles').doc('pending-alum').get();
    expect(pendingAlumSnap.exists).toBe(true);
    expect(pendingAlumSnap.data()?.profileActive).toBe(false);
    expect(pendingAlumSnap.data()?.isMentor).toBe(false);
    expect(pendingAlumSnap.data()?.contactPermitted).toBe(false);
    expect(pendingAlumSnap.data()?.archivedReason).toBe('verification_pending');

    // Deactivate before approval -> approveUserVerification MUST reject
    await httpsCallable(adminClient.functions, 'setUserActiveStatus')({
      targetUid: 'pending-alum',
      isActive: false,
      reason: 'Deactivated prior to approval',
    });
    await expectCallableErrorCode(
      httpsCallable(adminClient.functions, 'approveUserVerification')({
        targetUid: 'pending-alum',
      }),
      ['failed-precondition']
    );
    const deactivatedPendingSnap = await adminDb
      .collection('alumniProfiles')
      .doc('pending-alum')
      .get();
    expect(deactivatedPendingSnap.data()?.profileActive).toBe(false);

    // Reactivating a still-pending user must NOT activate their profile
    await httpsCallable(adminClient.functions, 'setUserActiveStatus')({
      targetUid: 'pending-alum',
      isActive: true,
    });
    const reactivatedPendingSnap = await adminDb
      .collection('alumniProfiles')
      .doc('pending-alum')
      .get();
    expect(reactivatedPendingSnap.data()?.profileActive).toBe(false);

    // Once approved, deactivating archives profile and reactivating restores profileActive: true
    await httpsCallable(adminClient.functions, 'approveUserVerification')({
      targetUid: 'pending-alum',
    });
    expect(
      (await adminDb.collection('alumniProfiles').doc('pending-alum').get()).data()?.profileActive
    ).toBe(true);

    await httpsCallable(adminClient.functions, 'setUserActiveStatus')({
      targetUid: 'pending-alum',
      isActive: false,
    });
    const archivedVerifiedSnap = await adminDb
      .collection('alumniProfiles')
      .doc('pending-alum')
      .get();
    expect(archivedVerifiedSnap.data()?.profileActive).toBe(false);
    expect(archivedVerifiedSnap.data()?.archivedReason).toBe('account_deactivated');

    await httpsCallable(adminClient.functions, 'setUserActiveStatus')({
      targetUid: 'pending-alum',
      isActive: true,
    });
    const restoredVerifiedSnap = await adminDb
      .collection('alumniProfiles')
      .doc('pending-alum')
      .get();
    expect(restoredVerifiedSnap.data()?.profileActive).toBe(true);
    expect(restoredVerifiedSnap.data()?.archivedReason).toBeUndefined();

    // Concurrent race between deactivation and approval never yields an active deactivated profile
    await createAuthAccount({
      uid: 'race-stu',
      email: 'racestu@msgi.edu.in',
      password: 'Password@123',
    });
    const raceClient = spawnClient('race-stu');
    await signInWithEmailAndPassword(raceClient.auth, 'racestu@msgi.edu.in', 'Password@123');
    await httpsCallable(raceClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Race Student',
      institutionalEmail: 'racestu@msgi.edu.in',
      registerNumber: '311522104123',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
    });

    await Promise.allSettled([
      httpsCallable(adminClient.functions, 'setUserActiveStatus')({
        targetUid: 'race-stu',
        isActive: false,
      }),
      httpsCallable(adminClient.functions, 'approveUserVerification')({
        targetUid: 'race-stu',
      }),
    ]);

    const raceUserSnap = await adminDb.collection('users').doc('race-stu').get();
    const raceProfileSnap = await adminDb.collection('studentProfiles').doc('race-stu').get();
    expect(raceUserSnap.data()?.isActive).toBe(false);
    expect(raceProfileSnap.data()?.profileActive).toBe(false);
  });

  it('deletes owned verification document on rejectUserVerification in Storage Emulator without touching unrelated user files', { timeout: 120000 }, async () => {
    await seedVerifiedAdmin('admin-1', 'admin1@msgi.edu.in');
    await createAuthAccount({
      uid: 'stu-doc',
      email: 'studoc@msgi.edu.in',
      password: 'Password@123',
    });

    const bucket = admin.storage().bucket();
    const ownedPath = 'verification-documents/stu-doc/id-proof-1.pdf';
    const unrelatedPath = 'verification-documents/other-stu/id-proof-1.pdf';
    await bucket.file(ownedPath).save(Buffer.from('%PDF-1.4 owned'), {
      contentType: 'application/pdf',
    });
    await bucket.file(unrelatedPath).save(Buffer.from('%PDF-1.4 other'), {
      contentType: 'application/pdf',
    });

    const stuClient = spawnClient('stu-doc');
    const adminClient = spawnClient('admin-doc');
    await signInWithEmailAndPassword(stuClient.auth, 'studoc@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(adminClient.auth, 'admin1@msgi.edu.in', 'Admin@Password123');

    await httpsCallable(stuClient.functions, 'submitInstitutionalVerification')({
      requestedRole: 'student',
      fullName: 'Doc Student',
      institutionalEmail: 'studoc@msgi.edu.in',
      registerNumber: '311522104155',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      graduationYear: 2026,
      currentAcademicYear: 4,
      verificationDocumentPath: ownedPath,
    });

    const rejectRes = await httpsCallable<
      unknown,
      { ok: boolean; documentCleanedUp: boolean }
    >(adminClient.functions, 'rejectUserVerification')({
      targetUid: 'stu-doc',
      reason: 'Unreadable document',
    });
    expect(rejectRes.data.ok).toBe(true);
    expect(rejectRes.data.documentCleanedUp).toBe(true);

    const [ownedExists] = await bucket.file(ownedPath).exists();
    const [unrelatedExists] = await bucket.file(unrelatedPath).exists();
    expect(ownedExists).toBe(false);
    expect(unrelatedExists).toBe(true);

    // Clean up test fixture object
    await bucket.file(unrelatedPath).delete({ ignoreNotFound: true });
  });

  it('resets rate limit counters cleanly when the window and cooldown expire using deterministic clock injection', async () => {
    let fakeNowMs = 1_000_000;
    const config = {
      maxAttempts: 2,
      windowMs: 1_000,
      cooldownMs: 5_000,
    };

    await enforceRateLimit(adminDb, 'clock-user', 'submitInstitutionalVerification', config, () => fakeNowMs);
    fakeNowMs += 100;
    await enforceRateLimit(adminDb, 'clock-user', 'submitInstitutionalVerification', config, () => fakeNowMs);
    fakeNowMs += 100;

    await expect(
      enforceRateLimit(adminDb, 'clock-user', 'submitInstitutionalVerification', config, () => fakeNowMs)
    ).rejects.toMatchObject({ code: 'resource-exhausted' });

    // Before cooldown finishes -> still blocked
    fakeNowMs += 3_000;
    await expect(
      enforceRateLimit(adminDb, 'clock-user', 'submitInstitutionalVerification', config, () => fakeNowMs)
    ).rejects.toMatchObject({ code: 'resource-exhausted' });

    // After cooldown & window expiry -> counter resets to 1
    fakeNowMs += 3_000;
    await enforceRateLimit(adminDb, 'clock-user', 'submitInstitutionalVerification', config, () => fakeNowMs);

    const docId = `submitInstitutionalVerification_${crypto.createHash('sha256').update('clock-user').digest('hex').slice(0, 32)}`;
    const rateSnap = await adminDb.collection('rateLimits').doc(docId).get();
    expect(rateSnap.data()?.attemptCount).toBe(1);
    expect(rateSnap.data()?.blockedUntilMs).toBe(0);
    expect(rateSnap.data()?.windowStartMs).toBe(fakeNowMs);
  });
});

describe('Phase 2 Networking & Mentorship Cloud Functions (Emulator)', () => {
  let adminDb: admin.firestore.Firestore;
  const spawnedApps: FirebaseApp[] = [];

  function spawnClient(name: string) {
    const client = createClientInstance(`${name}-${Date.now()}-${Math.random()}`);
    spawnedApps.push(client.app);
    return client;
  }

  async function seedVerifiedMember(params: {
    uid: string;
    email: string;
    password: string;
    role: 'student' | 'alumni';
    displayName: string;
    isMentor?: boolean;
  }) {
    await createAuthAccount({
      uid: params.uid,
      email: params.email,
      password: params.password,
      emailVerified: true,
      displayName: params.displayName,
      claims: {
        role: params.role,
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await adminDb.collection('users').doc(params.uid).set({
      uid: params.uid,
      email: params.email,
      displayName: params.displayName,
      avatarUrl: '',
      role: params.role,
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: params.role === 'student' ? 'MSEC-2022-2026' : 'MSEC-2016-2020',
      isActive: true,
    });
    if (params.role === 'student') {
      await adminDb.collection('studentProfiles').doc(params.uid).set({
        uid: params.uid,
        displayName: params.displayName,
        headline: 'CSE Student @ MSEC',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2022-2026',
        admissionYear: 2022,
        expectedGraduationYear: 2026,
        currentAcademicYear: 4,
        bio: 'Verified student',
        skills: ['TypeScript'],
        careerInterests: ['Backend'],
        seekingMentorship: true,
        seekingInternship: true,
        networkingOpen: true,
        avatarUrl: '',
        profileActive: true,
      });
    } else {
      await adminDb.collection('alumniProfiles').doc(params.uid).set({
        uid: params.uid,
        displayName: params.displayName,
        headline: 'Senior Engineer @ CloudCo',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2016-2020',
        admissionYear: 2016,
        graduationYear: 2020,
        currentRole: 'Senior Engineer',
        company: 'CloudCo',
        industry: 'Software',
        location: 'Chennai',
        country: 'India',
        bio: 'Verified alumnus',
        skills: ['Go'],
        isMentor: params.isMentor ?? false,
        mentorTopics: params.isMentor ? ['System Design'] : [],
        openToInternships: true,
        contactPermitted: false,
        avatarUrl: '',
        profileActive: true,
      });
    }
  }

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({
        projectId: PROJECT_ID,
        storageBucket: `${PROJECT_ID}.appspot.com`,
      });
    }
    adminDb = admin.firestore();
  });

  beforeEach(async () => {
    await clearEmulatorData();
  });

  afterEach(async () => {
    while (spawnedApps.length > 0) {
      const app = spawnedApps.pop();
      if (app) await deleteApp(app);
    }
  });

  it('enforces self-connection, duplicate prevention, authorization checks, cancellation, rejection, and concurrency safety', { timeout: 120000 }, async () => {
    await seedVerifiedMember({
      uid: 'p2-stu-1',
      email: 'p2stu1@msgi.edu.in',
      password: 'Password@123',
      role: 'student',
      displayName: 'Student One',
    });
    await seedVerifiedMember({
      uid: 'p2-alum-1',
      email: 'p2alum1@msgi.edu.in',
      password: 'Password@123',
      role: 'alumni',
      displayName: 'Alumni One',
    });
    await seedVerifiedMember({
      uid: 'p2-stu-2',
      email: 'p2stu2@msgi.edu.in',
      password: 'Password@123',
      role: 'student',
      displayName: 'Student Two',
    });

    const stu1Client = spawnClient('p2-stu1');
    const alum1Client = spawnClient('p2-alum1');
    const stu2Client = spawnClient('p2-stu2');
    await signInWithEmailAndPassword(stu1Client.auth, 'p2stu1@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(alum1Client.auth, 'p2alum1@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(stu2Client.auth, 'p2stu2@msgi.edu.in', 'Password@123');

    // Self-connection fails
    await expectCallableErrorCode(
      httpsCallable(stu1Client.functions, 'sendConnectionRequest')({
        receiverUid: 'p2-stu-1',
        message: 'Self',
      }),
      ['invalid-argument']
    );

    // Concurrent send from both directions: exactly one succeeds
    const pairResults = await Promise.allSettled([
      httpsCallable<unknown, { ok: boolean; requestId: string; status: string }>(
        stu1Client.functions,
        'sendConnectionRequest'
      )({
        receiverUid: 'p2-alum-1',
        message: 'Hi Alumni One!',
      }),
      httpsCallable<unknown, { ok: boolean; requestId: string; status: string }>(
        alum1Client.functions,
        'sendConnectionRequest'
      )({
        receiverUid: 'p2-stu-1',
        message: 'Hi Student One!',
      }),
    ]);
    const fulfilled = pairResults.filter(
      (
        r
      ): r is PromiseFulfilledResult<{
        data: { ok: boolean; requestId: string; status: string };
      }> => r.status === 'fulfilled'
    );
    const rejected = pairResults.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const requestId1 = fulfilled[0].value.data.requestId;
    expect(requestId1).not.toBe('p2-alum-1__p2-stu-1');
    const connSnap = await adminDb.collection('connectionRequests').doc(requestId1).get();
    expect(connSnap.exists).toBe(true);
    const connData = connSnap.data()!;
    expect(connData.status).toBe('pending');
    expect(typeof connData.pairLockId).toBe('string');

    // Third party cannot accept or cancel
    await expectCallableErrorCode(
      httpsCallable(stu2Client.functions, 'respondToConnectionRequest')({
        requestId: requestId1,
        decision: 'accept',
      }),
      ['permission-denied']
    );
    await expectCallableErrorCode(
      httpsCallable(stu2Client.functions, 'cancelConnectionRequest')({ requestId: requestId1 }),
      ['permission-denied']
    );

    // Sender cannot accept own request; receiver cannot cancel sender's request
    const senderClient = connData.senderUid === 'p2-stu-1' ? stu1Client : alum1Client;
    const receiverClient = connData.receiverUid === 'p2-alum-1' ? alum1Client : stu1Client;

    await expectCallableErrorCode(
      httpsCallable(senderClient.functions, 'respondToConnectionRequest')({
        requestId: requestId1,
        decision: 'accept',
      }),
      ['permission-denied']
    );
    await expectCallableErrorCode(
      httpsCallable(receiverClient.functions, 'cancelConnectionRequest')({ requestId: requestId1 }),
      ['permission-denied']
    );

    // Sender cancels -> status becomes cancelled and cannot be accepted after cancellation
    await httpsCallable(senderClient.functions, 'cancelConnectionRequest')({ requestId: requestId1 });
    expect(
      (await adminDb.collection('connectionRequests').doc(requestId1).get()).data()?.status
    ).toBe('cancelled');
    await expectCallableErrorCode(
      httpsCallable(receiverClient.functions, 'respondToConnectionRequest')({
        requestId: requestId1,
        decision: 'accept',
      }),
      ['failed-precondition']
    );

    // Student sends fresh request (new history doc), Alumni rejects, then Student sends again and Alumni accepts
    const secondRes = await httpsCallable<
      unknown,
      { ok: boolean; requestId: string; status: string }
    >(stu1Client.functions, 'sendConnectionRequest')({
      receiverUid: 'p2-alum-1',
      message: 'Second try',
    });
    const requestId2 = secondRes.data.requestId;
    expect(requestId2).not.toBe(requestId1);

    await httpsCallable(alum1Client.functions, 'respondToConnectionRequest')({
      requestId: requestId2,
      decision: 'reject',
    });
    expect(
      (await adminDb.collection('connectionRequests').doc(requestId2).get()).data()?.status
    ).toBe('rejected');

    const thirdRes = await httpsCallable<
      unknown,
      { ok: boolean; requestId: string; status: string }
    >(stu1Client.functions, 'sendConnectionRequest')({
      receiverUid: 'p2-alum-1',
      message: 'Third try',
    });
    const requestId3 = thirdRes.data.requestId;
    expect(requestId3).not.toBe(requestId1);
    expect(requestId3).not.toBe(requestId2);

    await httpsCallable(alum1Client.functions, 'respondToConnectionRequest')({
      requestId: requestId3,
      decision: 'accept',
    });
    expect(
      (await adminDb.collection('connectionRequests').doc(requestId3).get()).data()?.status
    ).toBe('accepted');

    // Confirm all 3 immutable request history records still exist with their distinct statuses
    expect(
      (await adminDb.collection('connectionRequests').doc(requestId1).get()).data()?.status
    ).toBe('cancelled');
    expect(
      (await adminDb.collection('connectionRequests').doc(requestId2).get()).data()?.status
    ).toBe('rejected');

    // Duplicate send after acceptance is rejected
    await expectCallableErrorCode(
      httpsCallable(stu1Client.functions, 'sendConnectionRequest')({
        receiverUid: 'p2-alum-1',
        message: 'Duplicate',
      }),
      ['already-exists']
    );
  });

  it('enforces mentor availability, duplicate active mentorship prevention, and lifecycle transitions', { timeout: 120000 }, async () => {
    await seedVerifiedMember({
      uid: 'm-stu-1',
      email: 'mstu1@msgi.edu.in',
      password: 'Password@123',
      role: 'student',
      displayName: 'Mentee Student',
    });
    await seedVerifiedMember({
      uid: 'm-alum-off',
      email: 'malumoff@msgi.edu.in',
      password: 'Password@123',
      role: 'alumni',
      displayName: 'Unavailable Alum',
      isMentor: false,
    });
    await seedVerifiedMember({
      uid: 'm-alum-on',
      email: 'malumon@msgi.edu.in',
      password: 'Password@123',
      role: 'alumni',
      displayName: 'Mentor Alum',
      isMentor: true,
    });

    const stuClient = spawnClient('m-stu');
    const mentorClient = spawnClient('m-mentor');
    await signInWithEmailAndPassword(stuClient.auth, 'mstu1@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(mentorClient.auth, 'malumon@msgi.edu.in', 'Password@123');

    // Request to alumnus with isMentor == false fails
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'submitMentorshipRequest')({
        mentorUid: 'm-alum-off',
        topic: 'Career Advice',
        preferredFormat: '1:1 Video',
        message: 'Would appreciate career guidance.',
      }),
      ['failed-precondition']
    );

    // Valid mentorship request succeeds
    const submitRes = await httpsCallable<
      unknown,
      { ok: boolean; requestId: string; status: string }
    >(stuClient.functions, 'submitMentorshipRequest')({
      mentorUid: 'm-alum-on',
      topic: 'System Design',
      preferredFormat: 'Mock Interview',
      message: 'Preparing for backend interviews next month.',
    });
    expect(submitRes.data.ok).toBe(true);
    expect(submitRes.data.status).toBe('pending');
    const reqId = submitRes.data.requestId;

    // Duplicate active request fails
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'submitMentorshipRequest')({
        mentorUid: 'm-alum-on',
        topic: 'Resume Review',
        preferredFormat: 'Career Review',
        message: 'Sending a second active request.',
      }),
      ['already-exists']
    );

    // Mentee cannot accept own request
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'respondToMentorshipRequest')({
        requestId: reqId,
        decision: 'accept',
      }),
      ['permission-denied']
    );

    // Mentor accepts, then marks completed
    await httpsCallable(mentorClient.functions, 'respondToMentorshipRequest')({
      requestId: reqId,
      decision: 'accept',
      responseNote: 'Happy to help this weekend.',
    });
    await httpsCallable(mentorClient.functions, 'respondToMentorshipRequest')({
      requestId: reqId,
      decision: 'complete',
    });

    const completedSnap = await adminDb.collection('mentorshipRequests').doc(reqId).get();
    expect(completedSnap.data()?.status).toBe('completed');
    expect(completedSnap.data()?.responseNote).toBe('Happy to help this weekend.');

    // After completion, mentee can submit a new mentorship request while history is preserved
    const secondRes = await httpsCallable<
      unknown,
      { ok: boolean; requestId: string; status: string }
    >(stuClient.functions, 'submitMentorshipRequest')({
      mentorUid: 'm-alum-on',
      topic: 'Follow-up Review',
      preferredFormat: 'Async Q&A',
      message: 'Thanks for the mock interview! Quick follow-up question.',
    });
    expect(secondRes.data.requestId).not.toBe(reqId);

    await httpsCallable(stuClient.functions, 'cancelMentorshipRequest')({
      requestId: secondRes.data.requestId,
    });
    const cancelledSnap = await adminDb.collection('mentorshipRequests').doc(secondRes.data.requestId).get();
    expect(cancelledSnap.data()?.status).toBe('cancelled');
  });

  it('enforces Phase 3.0 moderation callables: authoritative snapshot, duplicate open-report lock, admin-only idempotent resolution', async () => {
    await createAuthAccount({
      uid: 'mod-admin',
      email: 'modadmin@msgi.edu.in',
      password: 'Admin@Password123',
      emailVerified: true,
      displayName: 'Mod Admin',
      claims: {
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await adminDb.collection('users').doc('mod-admin').set({
      uid: 'mod-admin',
      email: 'modadmin@msgi.edu.in',
      displayName: 'Mod Admin',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'ADMIN',
      isActive: true,
    });
    await createAuthAccount({
      uid: 'mod-reporter',
      email: 'modrep@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
      displayName: 'Reporter Student',
      claims: {
        role: 'student',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
    });
    await createAuthAccount({
      uid: 'mod-target',
      email: 'modtarget@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
      displayName: 'Target Alum',
      claims: {
        role: 'alumni',
        verificationStatus: 'verified',
        branchCode: 'MSSM',
        departmentId: 'ECE',
        isActive: true,
      },
    });

    await adminDb.collection('users').doc('mod-reporter').set({
      uid: 'mod-reporter',
      role: 'student',
      verificationStatus: 'verified',
      isActive: true,
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2023-2027',
    });
    await adminDb.collection('studentProfiles').doc('mod-reporter').set({
      uid: 'mod-reporter',
      displayName: 'Reporter Student',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2023-2027',
      profileActive: true,
    });

    await adminDb.collection('users').doc('mod-target').set({
      uid: 'mod-target',
      role: 'alumni',
      verificationStatus: 'verified',
      isActive: true,
      email: 'private-secret@alumni.msgi.edu.in',
      registerNumber: 'PRIVATE9999',
      branchCode: 'MSSM',
      departmentId: 'ECE',
      batchId: 'MSSM-2017-2021',
    });
    await adminDb.collection('alumniProfiles').doc('mod-target').set({
      uid: 'mod-target',
      displayName: 'Target Alum',
      branchCode: 'MSSM',
      departmentId: 'ECE',
      batchId: 'MSSM-2017-2021',
      headline: 'Senior Engineer',
      company: 'Acme Corp',
      profileActive: true,
    });

    const reporterClient = spawnClient('mod-rep');
    const targetClient = spawnClient('mod-tgt');
    const adminClient = spawnClient('mod-adm');
    await signInWithEmailAndPassword(reporterClient.auth, 'modrep@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(targetClient.auth, 'modtarget@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(adminClient.auth, 'modadmin@msgi.edu.in', 'Admin@Password123');

    // Unsupported Phase 3.2-3.6 targetType rejected cleanly before mutating state
    await expectCallableErrorCode(
      httpsCallable(reporterClient.functions, 'reportContent')({
        targetType: 'post',
        targetId: 'post-1',
        reason: 'spam',
        details: 'Unsupported future target type check.',
      }),
      ['invalid-argument']
    );

    // Self-report rejected
    await expectCallableErrorCode(
      httpsCallable(reporterClient.functions, 'reportContent')({
        targetType: 'profile',
        targetId: 'mod-reporter',
        reason: 'other',
        details: 'Self report should not be accepted.',
      }),
      ['invalid-argument']
    );

    // Valid report writes authoritative server evidenceSnapshot with no PII
    const reportRes = await httpsCallable<
      unknown,
      { ok: boolean; reportId: string; status: string }
    >(reporterClient.functions, 'reportContent')({
      targetType: 'profile',
      targetId: 'mod-target',
      reason: 'impersonation',
      details: 'Profile bio appears to impersonate another alumnus.',
    });
    expect(reportRes.data.ok).toBe(true);
    expect(reportRes.data.status).toBe('open');

    const repDoc = await adminDb.collection('contentReports').doc(reportRes.data.reportId).get();
    expect(repDoc.exists).toBe(true);
    expect(repDoc.data()?.evidenceSnapshot).toMatchObject({
      targetType: 'profile',
      targetUid: 'mod-target',
      displayName: 'Target Alum',
      company: 'Acme Corp',
    });
    expect(repDoc.data()?.evidenceSnapshot).not.toHaveProperty('email');
    expect(repDoc.data()?.evidenceSnapshot).not.toHaveProperty('registerNumber');

    // Duplicate open report blocked
    await expectCallableErrorCode(
      httpsCallable(reporterClient.functions, 'reportContent')({
        targetType: 'profile',
        targetId: 'mod-target',
        reason: 'spam',
        details: 'Duplicate report while open.',
      }),
      ['already-exists']
    );

    // Non-admin cannot resolve report
    await expectCallableErrorCode(
      httpsCallable(targetClient.functions, 'resolveContentReport')({
        reportId: reportRes.data.reportId,
        decision: 'dismiss',
        resolutionNote: 'Unauthorized user attempting dismiss.',
      }),
      ['permission-denied']
    );

    // Admin resolves report, releasing open lock and sending moderation notification
    const resolveRes = await httpsCallable<
      unknown,
      { ok: boolean; reportId: string; status: string; alreadyResolved: boolean }
    >(adminClient.functions, 'resolveContentReport')({
      reportId: reportRes.data.reportId,
      decision: 'acknowledge',
      resolutionNote: 'Verified concern and logged review.',
    });
    expect(resolveRes.data).toEqual({
      ok: true,
      reportId: reportRes.data.reportId,
      status: 'acknowledged',
      alreadyResolved: false,
    });

    // Idempotent duplicate same-decision call succeeds without duplicating side effects
    const idempotentRes = await httpsCallable<
      unknown,
      { ok: boolean; reportId: string; status: string; alreadyResolved: boolean }
    >(adminClient.functions, 'resolveContentReport')({
      reportId: reportRes.data.reportId,
      decision: 'acknowledge',
      resolutionNote: 'Repeated click.',
    });
    expect(idempotentRes.data.alreadyResolved).toBe(true);

    // Conflicting resolution fails closed
    await expectCallableErrorCode(
      httpsCallable(adminClient.functions, 'resolveContentReport')({
        reportId: reportRes.data.reportId,
        decision: 'dismiss',
        resolutionNote: 'Conflicting decision.',
      }),
      ['failed-precondition']
    );

    // Trigger syncAlumniSearchKeywords populates normalized tokens server-side and filters numeric PII
    await adminDb.collection('alumniProfiles').doc('mod-target').update({
      headline: 'Staff Architect 9876543210',
      skills: ['Rust', 'Kubernetes'],
    });

    await vi.waitFor(
      async () => {
        const snap = await adminDb.collection('alumniProfiles').doc('mod-target').get();
        const kws = snap.data()?.searchKeywords as string[] | undefined;
        expect(kws).toEqual(expect.arrayContaining(['target', 'acme', 'rust', 'kubernetes']));
        expect(kws).not.toContain('9876543210');
      },
      { timeout: 6000, interval: 150 }
    );

    // Transactional keyword reconciliation converges to latest live Firestore state cleanly
    const targetRef = adminDb.collection('alumniProfiles').doc('mod-target');
    await targetRef.update({ company: 'GammaSystems', skills: ['Go'] });
    await vi.waitFor(
      async () => {
        const snap = await targetRef.get();
        expect(snap.data()?.searchKeywords).toEqual(
          expect.arrayContaining(['gammasystems', 'go'])
        );
      },
      { timeout: 6000, interval: 150 }
    );
    const secondSyncOutcome = await reconcileProfileSearchKeywords(
      adminDb,
      targetRef,
      extractAlumniSearchFields
    );
    expect(secondSyncOutcome).toEqual({ updated: false, unchanged: true });

    const missingRef = adminDb.collection('alumniProfiles').doc('nonexistent-profile');
    const deletedOutcome = await reconcileProfileSearchKeywords(
      adminDb,
      missingRef,
      extractAlumniSearchFields
    );
    expect(deletedOutcome).toEqual({ updated: false, deleted: true });
    expect((await missingRef.get()).exists).toBe(false);
  });
});

describe('Phase 3.1 Alumni Map & Privacy-First Geographic Discovery (Emulator)', () => {
  const emulatorApps: FirebaseApp[] = [];
  let adminDb: AdminNamespace.firestore.Firestore;

  beforeAll(() => {
    if (admin.apps.length === 0) {
      admin.initializeApp({
        projectId: PROJECT_ID,
        storageBucket: `${PROJECT_ID}.appspot.com`,
      });
    }
    adminDb = admin.firestore();
  });

  beforeEach(async () => {
    await clearEmulatorData();
  });

  function spawnMapClient(tag: string) {
    const app = initializeApp(
      {
        apiKey: 'fake-api-key',
        authDomain: 'localhost',
        projectId: PROJECT_ID,
      },
      `map-${tag}-${Date.now()}-${Math.random()}`
    );
    emulatorApps.push(app);
    const auth = getAuth(app);
    const functions = getFunctions(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    return { auth, functions };
  }

  afterEach(async () => {
    await Promise.all(emulatorApps.splice(0).map((a) => deleteApp(a).catch(() => undefined)));
  });

  async function createVerifiedMemberForMap(params: {
    uid: string;
    email: string;
    role: 'student' | 'alumni' | 'admin';
    verificationStatus?: 'verified' | 'pending';
    isActive?: boolean;
    branchCode?: string;
    departmentId?: string;
    isMentor?: boolean;
  }) {
    const verificationStatus = params.verificationStatus ?? 'verified';
    const isActive = params.isActive ?? true;
    const branchCode = params.branchCode ?? 'MSEC';
    const departmentId = params.departmentId ?? 'CSE';

    await createAuthAccount({
      uid: params.uid,
      email: params.email,
      password: 'Password@123',
      emailVerified: true,
      displayName: `User ${params.uid}`,
      claims: {
        role: params.role,
        verificationStatus,
        branchCode,
        departmentId,
        isActive,
      },
    });
    await adminDb.collection('users').doc(params.uid).set({
      uid: params.uid,
      email: params.email,
      displayName: `User ${params.uid}`,
      role: params.role,
      verificationStatus,
      branchCode,
      departmentId,
      batchId: `${branchCode}-2016-2020`,
      isActive,
    });
    if (params.role === 'alumni') {
      await adminDb.collection('alumniProfiles').doc(params.uid).set({
        uid: params.uid,
        displayName: `User ${params.uid}`,
        headline: `Engineer (${departmentId})`,
        branchCode,
        departmentId,
        batchId: `${branchCode}-2016-2020`,
        admissionYear: 2016,
        graduationYear: 2020,
        currentRole: 'Engineer',
        company: 'CloudCo',
        industry: 'Software',
        bio: 'Verified alumnus',
        skills: ['TypeScript'],
        isMentor: params.isMentor ?? false,
        mentorTopics: [],
        openToInternships: false,
        contactPermitted: false,
        avatarUrl: '',
        profileActive: verificationStatus === 'verified' && isActive,
      });
    } else if (params.role === 'student') {
      await adminDb.collection('studentProfiles').doc(params.uid).set({
        uid: params.uid,
        displayName: `User ${params.uid}`,
        branchCode,
        departmentId,
        batchId: `${branchCode}-2022-2026`,
        admissionYear: 2022,
        expectedGraduationYear: 2026,
        currentAcademicYear: 4,
        profileActive: true,
      });
    }
  }

  it('enforces eligibility, consent, catalog validation, idempotency, anonymity threshold (>=5), revocation & concurrency', async () => {
    await createVerifiedMemberForMap({
      uid: 'map-admin',
      email: 'mapadmin@msgi.edu.in',
      role: 'admin',
    });
    await createVerifiedMemberForMap({
      uid: 'map-stu',
      email: 'mapstu@msgi.edu.in',
      role: 'student',
    });
    await createVerifiedMemberForMap({
      uid: 'map-pend',
      email: 'mappend@msgi.edu.in',
      role: 'alumni',
      verificationStatus: 'pending',
    });
    await createVerifiedMemberForMap({
      uid: 'map-deact',
      email: 'mapdeact@msgi.edu.in',
      role: 'alumni',
      isActive: false,
    });

    // Seed 6 verified alumni: 5 will share Chennai (meeting >= 5 threshold), 1 will share Bengaluru (< 5 suppressed)
    const alumniUids = ['map-a1', 'map-a2', 'map-a3', 'map-a4', 'map-a5', 'map-a6'];
    for (let i = 0; i < alumniUids.length; i += 1) {
      await createVerifiedMemberForMap({
        uid: alumniUids[i],
        email: `${alumniUids[i]}@alumni.msgi.edu.in`,
        role: 'alumni',
        departmentId: i === 4 ? 'ECE' : 'CSE',
        isMentor: i < 2,
      });
    }

    const stuClient = spawnMapClient('stu');
    const pendClient = spawnMapClient('pend');
    const deactClient = spawnMapClient('deact');
    const adminClient = spawnMapClient('admin');
    await signInWithEmailAndPassword(stuClient.auth, 'mapstu@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(pendClient.auth, 'mappend@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(deactClient.auth, 'mapdeact@msgi.edu.in', 'Password@123');
    await signInWithEmailAndPassword(adminClient.auth, 'mapadmin@msgi.edu.in', 'Password@123');

    // Students, pending alumni, and deactivated alumni cannot enable sharing
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      }),
      ['permission-denied']
    );
    await expectCallableErrorCode(
      httpsCallable(pendClient.functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      }),
      ['permission-denied']
    );
    await expectCallableErrorCode(
      httpsCallable(deactClient.functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      }),
      ['permission-denied']
    );
    // Unverified map viewer denied discovery
    await expectCallableErrorCode(
      httpsCallable(pendClient.functions, 'getAlumniMapDiscovery')({}),
      ['permission-denied']
    );

    const aClients = await Promise.all(
      alumniUids.map(async (uid) => {
        const c = spawnMapClient(uid);
        await signInWithEmailAndPassword(c.auth, `${uid}@alumni.msgi.edu.in`, 'Password@123');
        return c;
      })
    );

    // Missing consent, arbitrary coordinates, and invalid city rejected
    await expectCallableErrorCode(
      httpsCallable(aClients[0].functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: false,
      }),
      ['invalid-argument']
    );
    await expectCallableErrorCode(
      httpsCallable(aClients[0].functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
        lat: 13.0827,
        lng: 80.2707,
      }),
      ['invalid-argument']
    );
    await expectCallableErrorCode(
      httpsCallable(aClients[0].functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'nonexistent-city',
        consentAccepted: true,
      }),
      ['invalid-argument']
    );

    // Concurrent enables for 5 alumni in Chennai update shards cleanly & async trigger materializes summary (=5)
    await Promise.all(
      aClients.slice(0, 5).map((c) =>
        httpsCallable(c.functions, 'enableAlumniLocationSharing')({
          countryCode: 'IN',
          regionCode: 'IN-TN',
          cityId: 'in-tn-chennai',
          consentAccepted: true,
        })
      )
    );
    // Repeated enable is idempotent (still 5)
    const repeatRes = await httpsCallable<unknown, { alreadyEnabled: boolean }>(
      aClients[0].functions,
      'enableAlumniLocationSharing'
    )({
      countryCode: 'IN',
      regionCode: 'IN-TN',
      cityId: 'in-tn-chennai',
      consentAccepted: true,
    });
    expect(repeatRes.data.alreadyEnabled).toBe(true);

    // 6th alumnus shares Bengaluru (< 5 -> suppressed)
    await httpsCallable(aClients[5].functions, 'enableAlumniLocationSharing')({
      countryCode: 'IN',
      regionCode: 'IN-KA',
      cityId: 'in-ka-bengaluru',
      consentAccepted: true,
    });

    await vi.waitFor(async () => {
      const chennaiSummary = await adminDb.collection('geoChapterSummaries').doc('in-tn-chennai').get();
      expect(chennaiSummary.data()?.eligibleAlumniCount).toBe(5);
      expect(chennaiSummary.data()?.eligibleMentorCount).toBe(2);
      expect(chennaiSummary.data()?.visible).toBe(true);
    }, { timeout: 15000 });

    await vi.waitFor(async () => {
      const blrSummary = await adminDb.collection('geoChapterSummaries').doc('in-ka-bengaluru').get();
      expect(blrSummary.data()?.eligibleAlumniCount).toBe(1);
      expect(blrSummary.data()?.visible).toBe(false);
    }, { timeout: 15000 });

    // Verified student reads aggregate-only discovery: Chennai shown (>=5), Bengaluru suppressed (<5), zero members/suppressed counts
    const discRes = await httpsCallable<
      unknown,
      {
        clusters: Array<{ cityId?: string; alumniCount: number; mentorCount: number }>;
        isComplete: boolean;
        hasMore: boolean;
        nextCursor: string | null;
      }
    >(stuClient.functions, 'getAlumniMapDiscovery')({});
    expect(discRes.data.isComplete).toBe(true);
    expect(discRes.data.clusters.map((c) => c.cityId)).toEqual(['in-tn-chennai']);
    expect(discRes.data.clusters[0].alumniCount).toBe(5);
    expect(discRes.data.clusters[0].mentorCount).toBe(2);
    expect(discRes.data).not.toHaveProperty('suppressedClusterCount');
    expect(discRes.data).not.toHaveProperty('members');
    expect(discRes.data).not.toHaveProperty('totalMatchingAlumni');

    // P1 Differencing Guard: secondary attribute filters rejected, and suppressed vs empty city responses are identical
    for (const badFilter of [
      { departmentId: 'ECE' },
      { company: 'Zoho' },
      { onlyMentors: true },
      { branchCode: 'MSEC' },
      { graduationYear: 2022 },
    ]) {
      await expectCallableErrorCode(
        httpsCallable(stuClient.functions, 'getAlumniMapDiscovery')(badFilter),
        ['invalid-argument']
      );
    }

    const blrProbe = await httpsCallable<unknown, Record<string, unknown>>(
      stuClient.functions,
      'getAlumniMapDiscovery'
    )({ cityId: 'in-ka-bengaluru' });
    const zeroProbe = await httpsCallable<unknown, Record<string, unknown>>(
      stuClient.functions,
      'getAlumniMapDiscovery'
    )({ cityId: 'in-mh-pune' });
    expect(blrProbe).toEqual(zeroProbe);

    // Phase 3.1.3 Opaque Server-Side Cursor Security & >300 Document Pagination (Emulator):
    // Seed 305 alumni in Berlin so Chennai(5)+Berlin(305)+Bengaluru(1) triggers multi-page scan (>300 docs)
    const bulkUids: string[] = [];
    const batch = adminDb.batch();
    for (let idx = 0; idx < 305; idx += 1) {
      const bulkUid = `map-bulk-${String(idx).padStart(3, '0')}`;
      bulkUids.push(bulkUid);
      batch.set(adminDb.collection('userLocations').doc(bulkUid), {
        uid: bulkUid,
        eligible: true,
        sharingEnabled: true,
        countedInSummary: false,
        countryCode: 'DE',
        regionCode: 'DE-BE',
        cityId: 'de-be-berlin',
        displayName: idx < 5 ? 'Duplicate Name Test' : `Bulk Alumnus ${String(idx).padStart(3, '0')}`,
        isMentor: idx === 0,
      });
    }
    await batch.commit();

    const scanPage1 = await httpsCallable<
      unknown,
      {
        clusters: unknown[];
        isComplete: boolean;
        hasMore: boolean;
        nextCursor: string | null;
      }
    >(stuClient.functions, 'getAlumniMapDiscovery')({ pageSize: 1 });
    expect(scanPage1.data.isComplete).toBe(false);
    expect(scanPage1.data.clusters).toEqual([]);
    expect(scanPage1.data.hasMore).toBe(true);
    expect(scanPage1.data.nextCursor).toMatch(/^[A-Za-z0-9_-]{43}$/);

    // Decode opaque cursor bytes & verify ZERO leakage of cityId, UIDs, names, counts, or JSON
    const tokenBytesUtf8 = Buffer.from(
      scanPage1.data.nextCursor!.replace(/-/g, '+').replace(/_/g, '/'),
      'base64'
    ).toString('utf8');
    expect(() => JSON.parse(tokenBytesUtf8)).toThrow();
    for (const secretText of [
      'in-ka-bengaluru',
      'in-tn-chennai',
      'de-be-berlin',
      'Duplicate Name Test',
      'map-stu',
      'alumniCount',
    ]) {
      expect(scanPage1.data.nextCursor).not.toContain(secretText);
      expect(tokenBytesUtf8).not.toContain(secretText);
    }

    // Authorization checks: different UID cannot reuse cursor; mismatched filter/pageSize/unknown/malformed rejected
    await expectCallableErrorCode(
      httpsCallable(aClients[0].functions, 'getAlumniMapDiscovery')({
        pageSize: 1,
        cursor: scanPage1.data.nextCursor,
      }),
      ['permission-denied']
    );
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'getAlumniMapDiscovery')({
        pageSize: 2,
        cursor: scanPage1.data.nextCursor,
      }),
      ['invalid-argument']
    );
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'getAlumniMapDiscovery')({
        pageSize: 1,
        countryCode: 'DE',
        cursor: scanPage1.data.nextCursor,
      }),
      ['invalid-argument']
    );
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'getAlumniMapDiscovery')({
        pageSize: 1,
        cursor: 'unknownOpaqueCursorToken0123456789abcdef0123',
      }),
      ['invalid-argument']
    );
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'getAlumniMapDiscovery')({
        pageSize: 1,
        cursor: 'eyJ2IjoxfQ.abcdef0123456789abcdef',
      }),
      ['invalid-argument']
    );

    // Valid continuation scans remaining docs cleanly -> returns first cluster page (isComplete: true) + deletes consumed cursor
    const scanPage2 = await httpsCallable<
      unknown,
      {
        clusters: Array<{ cityId?: string; alumniCount: number }>;
        isComplete: boolean;
        hasMore: boolean;
        nextCursor: string | null;
      }
    >(stuClient.functions, 'getAlumniMapDiscovery')({
      pageSize: 1,
      cursor: scanPage1.data.nextCursor,
    });
    expect(scanPage2.data.isComplete).toBe(true);
    expect(scanPage2.data.clusters.map((c) => `${c.cityId}:${c.alumniCount}`)).toEqual(['de-be-berlin:305']);
    expect(scanPage2.data.hasMore).toBe(true);
    expect(scanPage2.data.nextCursor).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await adminDb.collection('mapDiscoveryCursors').doc(scanPage1.data.nextCursor!).get()).exists).toBe(false);

    // Page 2 of cluster slice returns Chennai(5) and cleans up second cursor
    const scanPage3 = await httpsCallable<
      unknown,
      {
        clusters: Array<{ cityId?: string; alumniCount: number }>;
        isComplete: boolean;
        hasMore: boolean;
        nextCursor: string | null;
      }
    >(stuClient.functions, 'getAlumniMapDiscovery')({
      pageSize: 1,
      cursor: scanPage2.data.nextCursor,
    });
    expect(scanPage3.data.isComplete).toBe(true);
    expect(scanPage3.data.clusters.map((c) => `${c.cityId}:${c.alumniCount}`)).toEqual(['in-tn-chennai:5']);
    expect(scanPage3.data.hasMore).toBe(false);
    expect(scanPage3.data.nextCursor).toBeNull();
    expect((await adminDb.collection('mapDiscoveryCursors').doc(scanPage2.data.nextCursor!).get()).exists).toBe(false);

    // Retrying already-consumed/deleted cursor fails safely
    await expectCallableErrorCode(
      httpsCallable(stuClient.functions, 'getAlumniMapDiscovery')({
        pageSize: 1,
        cursor: scanPage1.data.nextCursor,
      }),
      ['invalid-argument']
    );

    // Clean up synthetic bulk docs before running roll-up & revocation assertions
    const delBatch = adminDb.batch();
    for (const bulkUid of bulkUids) {
      delBatch.delete(adminDb.collection('userLocations').doc(bulkUid));
    }
    await delBatch.commit();

    // Move map-a5 from Chennai -> Bengaluru updates shards cleanly (Chennai=4, Bengaluru=2)
    await httpsCallable(aClients[4].functions, 'updateAlumniLocation')({
      countryCode: 'IN',
      regionCode: 'IN-KA',
      cityId: 'in-ka-bengaluru',
    });
    const sameMoveRes = await httpsCallable<unknown, { unchanged: boolean }>(
      aClients[4].functions,
      'updateAlumniLocation'
    )({
      countryCode: 'IN',
      regionCode: 'IN-KA',
      cityId: 'in-ka-bengaluru',
    });
    expect(sameMoveRes.data.unchanged).toBe(true);

    // Immediate discovery roll-up: Chennai(4) + Bengaluru(2) rolls up to India country cluster = 6 (never leaks cityId)
    const rollupRes = await httpsCallable<
      unknown,
      { clusters: Array<{ clusterId: string; cityId?: string; alumniCount: number }> }
    >(stuClient.functions, 'getAlumniMapDiscovery')({});
    expect(rollupRes.data.clusters.map((c) => `${c.clusterId}:${c.alumniCount}`)).toEqual(['country:IN:6']);
    expect(rollupRes.data.clusters[0].cityId).toBeUndefined();

    // Mentor toggle on active alumniProfile syncs mentorCount to shard & summary via trigger
    await adminDb.collection('alumniProfiles').doc('map-a4').update({ isMentor: true });
    await vi.waitFor(async () => {
      const chSum = await adminDb.collection('geoChapterSummaries').doc('in-tn-chennai').get();
      expect(chSum.data()?.eligibleAlumniCount).toBe(4);
      expect(chSum.data()?.eligibleMentorCount).toBe(3);
    }, { timeout: 15000 });

    // Admin reconciliation repairs deliberately corrupted shard & parent drift cleanly
    await adminDb
      .collection('geoChapterSummaries')
      .doc('in-tn-chennai')
      .collection('shards')
      .doc('shard_0')
      .set({ cityId: 'in-tn-chennai', shardIndex: 0, count: 99, mentorCount: 99 });
    const recRes = await httpsCallable<
      unknown,
      { ok: boolean; shardsRepaired: number; summariesRepaired: number }
    >(adminClient.functions, 'reconcileGeoChapterSummaries')({ cityId: 'in-tn-chennai' });
    expect(recRes.data.ok).toBe(true);
    expect(recRes.data.shardsRepaired).toBeGreaterThanOrEqual(1);
    expect(
      (await adminDb.collection('geoChapterSummaries').doc('in-tn-chennai').get()).data()
        ?.eligibleAlumniCount
    ).toBe(4);

    // Synchronous lifecycle revocation paths:
    // 1. Deactivate & Reactivate map-a1 (Chennai: 4 -> 3; reactivation stays sharingEnabled=false)
    await httpsCallable(adminClient.functions, 'setUserActiveStatus')({
      targetUid: 'map-a1',
      isActive: false,
      reason: 'Suspended test',
    });
    expect((await adminDb.collection('userLocations').doc('map-a1').get()).data()?.sharingEnabled).toBe(false);
    await httpsCallable(adminClient.functions, 'setUserActiveStatus')({
      targetUid: 'map-a1',
      isActive: true,
    });
    expect((await adminDb.collection('userLocations').doc('map-a1').get()).data()?.sharingEnabled).toBe(false);

    // Delayed trigger write while map-a1 sharing is disabled NEVER re-enables sharing
    await adminDb.collection('alumniProfiles').doc('map-a1').update({ headline: 'Delayed Profile Edit' });
    await new Promise((r) => setTimeout(r, 800));
    expect((await adminDb.collection('userLocations').doc('map-a1').get()).data()?.sharingEnabled).toBe(false);

    // 2. Alumni -> Student via approveUserVerification synchronously revokes location sharing (AUD-P2-03)
    await adminDb.collection('verificationRequests').doc('map-a2').set({
      uid: 'map-a2',
      requestedRole: 'alumni',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2016-2020',
      status: 'pending',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await httpsCallable(adminClient.functions, 'approveUserVerification')({
      targetUid: 'map-a2',
      role: 'student',
    });
    const a2LocAfterApproveStu = (await adminDb.collection('userLocations').doc('map-a2').get()).data();
    expect(a2LocAfterApproveStu?.sharingEnabled).toBe(false);
    expect(a2LocAfterApproveStu?.eligible).toBe(false);
    expect(a2LocAfterApproveStu?.revokedReason).toBe('role_changed');

    // 3. approveUserVerification enforces nonAdminRoleSchema; Alumni -> Admin via setUserRole synchronously revokes Bengaluru sharing
    await expectCallableErrorCode(
      httpsCallable(adminClient.functions, 'approveUserVerification')({
        targetUid: 'map-a5',
        role: 'admin',
      }),
      ['invalid-argument']
    );
    await httpsCallable(adminClient.functions, 'setUserRole')({
      targetUid: 'map-a5',
      role: 'admin',
    });
    const a5LocAfterAdmin = (await adminDb.collection('userLocations').doc('map-a5').get()).data();
    expect(a5LocAfterAdmin?.sharingEnabled).toBe(false);
    expect(a5LocAfterAdmin?.revokedReason).toBe('role_changed');

    // 4. Alumni -> Student via setUserRole synchronously revokes map-a6 (Bengaluru: 2 -> 0)
    await httpsCallable(adminClient.functions, 'setUserRole')({
      targetUid: 'map-a6',
      role: 'student',
    });
    expect((await adminDb.collection('userLocations').doc('map-a6').get()).data()?.revokedReason).toBe(
      'role_changed'
    );

    // 5. Verification rejection synchronously revokes map-a3 (Chennai: 2 -> 1)
    await adminDb.collection('verificationRequests').doc('map-a3').set({
      uid: 'map-a3',
      requestedRole: 'alumni',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      status: 'approved',
      verificationDocumentPath: 'verificationDocs/map-a3/id.pdf',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await httpsCallable(adminClient.functions, 'rejectUserVerification')({
      targetUid: 'map-a3',
      reason: 'Audit revocation test',
    });
    const a3LocAfterReject = (await adminDb.collection('userLocations').doc('map-a3').get()).data();
    expect(a3LocAfterReject?.sharingEnabled).toBe(false);
    expect(a3LocAfterReject?.eligible).toBe(false);
    expect(a3LocAfterReject?.revokedReason).toBe('verification_rejected');

    await vi.waitFor(async () => {
      expect(
        (await adminDb.collection('geoChapterSummaries').doc('in-tn-chennai').get()).data()
          ?.eligibleAlumniCount
      ).toBe(1);
    }, { timeout: 15000 });

    // Disable & repeated disable on map-a4 -> idempotent & Chennai hits 0 (never negative)
    await httpsCallable(aClients[3].functions, 'disableAlumniLocationSharing')({});
    const repeatDis = await httpsCallable<unknown, { alreadyDisabled: boolean }>(
      aClients[3].functions,
      'disableAlumniLocationSharing'
    )({});
    expect(repeatDis.data.alreadyDisabled).toBe(true);
    await vi.waitFor(async () => {
      expect(
        (await adminDb.collection('geoChapterSummaries').doc('in-tn-chennai').get()).data()
          ?.eligibleAlumniCount
      ).toBe(0);
    }, { timeout: 15000 });

    // Rate limit enforcement on location callables (maxAttempts = 10 for enableAlumniLocationSharing)
    for (let attempt = 0; attempt < 9; attempt += 1) {
      await httpsCallable(aClients[3].functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      });
    }
    await expectCallableErrorCode(
      httpsCallable(aClients[3].functions, 'enableAlumniLocationSharing')({
        countryCode: 'IN',
        regionCode: 'IN-TN',
        cityId: 'in-tn-chennai',
        consentAccepted: true,
      }),
      ['resource-exhausted']
    );
  });
});
