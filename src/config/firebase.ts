import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import { Auth, connectAuthEmulator, getAuth } from 'firebase/auth';
import type { Firestore } from 'firebase/firestore';
import type { Functions } from 'firebase/functions';
import type { FirebaseStorage } from 'firebase/storage';

export interface FirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

export const FIREBASE_COLLECTIONS = {
  users: 'users',
  studentProfiles: 'studentProfiles',
  alumniProfiles: 'alumniProfiles',
  verificationRequests: 'verificationRequests',
  institutionalRoster: 'institutionalRoster',
  departments: 'departments',
  batches: 'batches',
  connections: 'connections',
  connectionRequests: 'connectionRequests',
  mentorshipRequests: 'mentorshipRequests',
  conversations: 'conversations',
  messages: 'messages',
  jobs: 'jobs',
  internships: 'internships',
  referralRequests: 'referralRequests',
  applications: 'applications',
  posts: 'posts',
  comments: 'comments',
  events: 'events',
  registrations: 'registrations',
  notifications: 'notifications',
  reports: 'reports',
  contentReports: 'contentReports',
  userBlocks: 'userBlocks',
  userLocations: 'userLocations',
  geoChapterSummaries: 'geoChapterSummaries',
  auditLogs: 'auditLogs',
} as const;

export function getFirebaseEnvConfig(): Partial<FirebaseClientConfig> {
  return {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
  };
}

export function isEmulatorModeEnabled(): boolean {
  return import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true';
}

export function getMissingFirebaseConfigKeys(): string[] {
  if (isEmulatorModeEnabled()) {
    return [];
  }
  const cfg = getFirebaseEnvConfig();
  const required: Array<keyof FirebaseClientConfig> = [
    'apiKey',
    'authDomain',
    'projectId',
    'storageBucket',
    'messagingSenderId',
    'appId',
  ];
  return required.filter((key) => !cfg[key]);
}

export function isFirebaseConfigured(): boolean {
  return getMissingFirebaseConfigKeys().length === 0;
}

export function getFirebaseConfigurationError(): string | null {
  const missing = getMissingFirebaseConfigKeys();
  if (missing.length === 0) return null;
  return `Firebase client configuration is incomplete. Missing environment variable(s) for: ${missing.join(', ')}. Configure .env.local from .env.example or enable VITE_USE_FIREBASE_EMULATORS=true.`;
}

interface CoreFirebaseServices {
  app: FirebaseApp;
  auth: Auth;
}

let cachedCoreServices: CoreFirebaseServices | null = null;
let authEmulatorConnected = false;
let firestoreEmulatorConnected = false;
let storageEmulatorConnected = false;
let functionsEmulatorConnected = false;
let appCheckPromise: Promise<void> | null = null;
let firestorePromise: Promise<Firestore> | null = null;
let storagePromise: Promise<FirebaseStorage> | null = null;
let functionsPromise: Promise<Functions> | null = null;

function ensureAppCheckInitialized(app: FirebaseApp): void {
  const appCheckSiteKey = import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY;
  if (
    typeof window === 'undefined' ||
    !appCheckSiteKey ||
    isEmulatorModeEnabled() ||
    appCheckPromise
  ) {
    return;
  }

  appCheckPromise = import('firebase/app-check')
    .then(({ ReCaptchaEnterpriseProvider, initializeAppCheck }) => {
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
    })
    .catch(() => {
      appCheckPromise = null;
    });
}

export function getFirebaseServices(): CoreFirebaseServices | null {
  if (!isFirebaseConfigured()) {
    return null;
  }

  if (cachedCoreServices) {
    return cachedCoreServices;
  }

  const envConfig = getFirebaseEnvConfig();
  const config: FirebaseClientConfig = isEmulatorModeEnabled()
    ? {
        apiKey: envConfig.apiKey || 'demo-emulator-api-key',
        authDomain: envConfig.authDomain || 'msgi-one-dev.firebaseapp.com',
        projectId: envConfig.projectId || 'msgi-one-dev',
        storageBucket: envConfig.storageBucket || 'msgi-one-dev.appspot.com',
        messagingSenderId: envConfig.messagingSenderId || '000000000000',
        appId: envConfig.appId || '1:000000000000:web:emulator',
      }
    : {
        apiKey: envConfig.apiKey!,
        authDomain: envConfig.authDomain!,
        projectId: envConfig.projectId!,
        storageBucket: envConfig.storageBucket!,
        messagingSenderId: envConfig.messagingSenderId!,
        appId: envConfig.appId!,
        measurementId: envConfig.measurementId,
      };

  const app = getApps().length > 0 ? getApp() : initializeApp(config);
  const auth = getAuth(app);

  if (isEmulatorModeEnabled() && !authEmulatorConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    authEmulatorConnected = true;
  }

  ensureAppCheckInitialized(app);

  cachedCoreServices = { app, auth };
  return cachedCoreServices;
}

export function requireFirebaseServices(): CoreFirebaseServices {
  const services = getFirebaseServices();
  if (!services) {
    throw new Error(
      getFirebaseConfigurationError() || 'Firebase services are not configured.'
    );
  }
  return services;
}

export async function getFirebaseFirestore(): Promise<Firestore> {
  const { app } = requireFirebaseServices();
  if (!firestorePromise) {
    firestorePromise = import('firebase/firestore').then(
      ({ connectFirestoreEmulator, getFirestore }) => {
        const db = getFirestore(app);
        if (isEmulatorModeEnabled() && !firestoreEmulatorConnected) {
          connectFirestoreEmulator(db, '127.0.0.1', 8080);
          firestoreEmulatorConnected = true;
        }
        return db;
      }
    );
  }
  return firestorePromise;
}

export async function getFirebaseFunctions(): Promise<Functions> {
  const { app } = requireFirebaseServices();
  if (!functionsPromise) {
    functionsPromise = import('firebase/functions').then(
      ({ connectFunctionsEmulator, getFunctions }) => {
        const functions = getFunctions(app);
        if (isEmulatorModeEnabled() && !functionsEmulatorConnected) {
          connectFunctionsEmulator(functions, '127.0.0.1', 5001);
          functionsEmulatorConnected = true;
        }
        return functions;
      }
    );
  }
  return functionsPromise;
}

export async function getFirebaseStorage(): Promise<FirebaseStorage> {
  const { app } = requireFirebaseServices();
  if (!storagePromise) {
    storagePromise = import('firebase/storage').then(
      ({ connectStorageEmulator, getStorage }) => {
        const storage = getStorage(app);
        if (isEmulatorModeEnabled() && !storageEmulatorConnected) {
          connectStorageEmulator(storage, '127.0.0.1', 9199);
          storageEmulatorConnected = true;
        }
        return storage;
      }
    );
  }
  return storagePromise;
}
