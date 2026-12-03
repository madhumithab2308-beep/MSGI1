export interface BackendEnvironment {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  firebaseProjectId: string;
  firebaseClientEmail?: string;
  firebasePrivateKey?: string;
  firebaseServiceAccountJson?: string;
  firebaseStorageBucket: string;
  rosterHashPepper: string;
  corsOrigins: string[];
  appCheckEnforce: boolean;
  isEmulator: boolean;
}

const EXPECTED_PRODUCTION_PROJECT_ID = 'msgi-app-b5dc8';

export function loadEnvironment(env: NodeJS.ProcessEnv = process.env): BackendEnvironment {
  const rawNodeEnv = (env.NODE_ENV || 'development').trim().toLowerCase();
  const nodeEnv: BackendEnvironment['nodeEnv'] =
    rawNodeEnv === 'production' ? 'production' : rawNodeEnv === 'test' ? 'test' : 'development';

  const port = Number(env.PORT || 8080);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error('Invalid PORT environment variable.');
  }

  const isEmulator = Boolean(env.FIREBASE_AUTH_EMULATOR_HOST || env.FIRESTORE_EMULATOR_HOST);
  const firebaseProjectId = (env.FIREBASE_PROJECT_ID || '').trim();
  if (!firebaseProjectId) {
    throw new Error('FIREBASE_PROJECT_ID is required.');
  }

  if (nodeEnv === 'production') {
    if (isEmulator) {
      throw new Error('Firebase emulators cannot be enabled when NODE_ENV=production.');
    }
    if (firebaseProjectId !== EXPECTED_PRODUCTION_PROJECT_ID) {
      throw new Error(
        `FIREBASE_PROJECT_ID must be "${EXPECTED_PRODUCTION_PROJECT_ID}" in production.`
      );
    }
  }

  const firebaseServiceAccountJson = env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim() || undefined;
  const firebaseClientEmail = env.FIREBASE_CLIENT_EMAIL?.trim() || undefined;
  const firebasePrivateKey = env.FIREBASE_PRIVATE_KEY
    ? env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n').trim()
    : undefined;

  if (!isEmulator && !firebaseServiceAccountJson && (!firebaseClientEmail || !firebasePrivateKey)) {
    throw new Error(
      'Firebase Admin credentials are required (FIREBASE_SERVICE_ACCOUNT_JSON or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY).'
    );
  }

  const rosterHashPepper = (env.ROSTER_HASH_PEPPER || '').trim();
  if (!rosterHashPepper && nodeEnv === 'production') {
    throw new Error('ROSTER_HASH_PEPPER is required in production.');
  }

  const firebaseStorageBucket =
    (env.FIREBASE_STORAGE_BUCKET || `${firebaseProjectId}.firebasestorage.app`).trim();

  const corsOrigins = (env.CORS_ORIGINS || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  // Never allow disabling App Check in production.
  const appCheckEnforce =
    nodeEnv === 'production'
      ? true
      : isEmulator
        ? env.APP_CHECK_ENFORCE === 'true'
        : env.APP_CHECK_ENFORCE !== 'false';

  return {
    nodeEnv,
    port,
    firebaseProjectId,
    firebaseClientEmail,
    firebasePrivateKey,
    firebaseServiceAccountJson,
    firebaseStorageBucket,
    rosterHashPepper,
    corsOrigins,
    appCheckEnforce,
    isEmulator,
  };
}
