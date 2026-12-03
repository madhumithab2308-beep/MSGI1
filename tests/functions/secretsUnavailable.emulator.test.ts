// @vitest-environment node
import { createRequire } from 'module';
import * as path from 'path';
import type * as AdminNamespace from '../../functions/node_modules/firebase-admin';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const admin = require(path.resolve(
  process.cwd(),
  'functions/node_modules/firebase-admin'
)) as typeof AdminNamespace;

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'demo-msgi-secrets-test';

async function clearEmulatorData(): Promise<void> {
  await fetch(
    `http://127.0.0.1:8080/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`,
    { method: 'DELETE' }
  );
  await fetch(`http://127.0.0.1:9099/emulator/v1/projects/${PROJECT_ID}/accounts`, {
    method: 'DELETE',
  });
}

async function expectFailedPrecondition(promise: Promise<unknown>): Promise<void> {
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
  if (!(code === 'failed-precondition' || code.endsWith('/failed-precondition'))) {
    throw new Error(`Expected failed-precondition, got code="${code}" message="${message}"`);
  }
}

describe('Cloud Functions Fail-Closed Behavior When Secrets Are Unavailable', () => {
  const clientApps: FirebaseApp[] = [];

  beforeAll(() => {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId: PROJECT_ID });
    }
  });

  beforeEach(async () => {
    await clearEmulatorData();
  });

  afterEach(async () => {
    while (clientApps.length > 0) {
      await deleteApp(clientApps.pop()!);
    }
  });

  afterAll(async () => {
    await clearEmulatorData();
  });

  it('fails closed on createInitialAdmin and submitInstitutionalVerification when server secrets are missing', { timeout: 120000 }, async () => {
    await admin.auth().createUser({
      uid: 'secret-test-u1',
      email: 'secretcheck@msgi.edu.in',
      password: 'Password@123',
      emailVerified: true,
    });

    const app = initializeApp(
      {
        apiKey: 'demo-emulator-api-key',
        authDomain: `${PROJECT_ID}.firebaseapp.com`,
        projectId: PROJECT_ID,
      },
      `secrets-client-${Date.now()}`
    );
    clientApps.push(app);
    const auth = getAuth(app);
    const functions = getFunctions(app);
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);

    await signInWithEmailAndPassword(auth, 'secretcheck@msgi.edu.in', 'Password@123');

    await expectFailedPrecondition(
      httpsCallable(functions, 'createInitialAdmin')({
        fullName: 'Missing Secret Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: 'anything',
      })
    );

    await expectFailedPrecondition(
      httpsCallable(functions, 'submitInstitutionalVerification')({
        requestedRole: 'student',
        fullName: 'Missing Pepper User',
        institutionalEmail: 'secretcheck@msgi.edu.in',
        registerNumber: '311522104001',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      })
    );

    // Promote user in Auth/Firestore to verified member so getAlumniMapDiscovery reaches fail-closed cursor secret check
    await admin.auth().setCustomUserClaims('secret-test-u1', {
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      isActive: true,
    });
    await admin.firestore().collection('users').doc('secret-test-u1').set({
      uid: 'secret-test-u1',
      email: 'secretcheck@msgi.edu.in',
      role: 'student',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-2022-2026',
      isActive: true,
    });
    await auth.currentUser?.getIdToken(true);

    await expectFailedPrecondition(
      httpsCallable(functions, 'getAlumniMapDiscovery')({})
    );
  });
});
