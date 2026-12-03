import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseApp, getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuthModule from 'firebase/auth';
import type { Auth } from 'firebase/auth';
import { Firestore, connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { Functions, getFunctions } from 'firebase/functions';
import { FirebaseStorage, connectStorageEmulator, getStorage } from 'firebase/storage';
import { ensureMobileAppCheckInitialized } from './appCheck';

export const FIREBASE_FUNCTIONS_REGION =
  process.env.EXPO_PUBLIC_FIREBASE_FUNCTIONS_REGION || 'us-central1';

export const LOCAL_FIREBASE_EMULATOR_HOST = '10.186.224.29';
export const LOCAL_AUTH_EMULATOR_PORT = 9099;
export const LOCAL_FIRESTORE_EMULATOR_PORT = 8080;
export const LOCAL_STORAGE_EMULATOR_PORT = 9199;

const GLOBAL_EMULATOR_SET_KEY = '__MSGI_CONNECTED_FIREBASE_EMULATORS__';

export function shouldUseFirebaseEmulators(): boolean {
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  return isDev && process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
}

function getConnectedEmulatorSet(): Set<string> {
  const g = globalThis as Record<string, unknown>;
  if (!(g[GLOBAL_EMULATOR_SET_KEY] instanceof Set)) {
    g[GLOBAL_EMULATOR_SET_KEY] = new Set<string>();
  }
  return g[GLOBAL_EMULATOR_SET_KEY] as Set<string>;
}

export function getVerificationApiBaseUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!raw) return '';
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('EXPO_PUBLIC_API_BASE_URL is not a valid URL.');
  }
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  if (parsed.protocol !== 'https:' && !(isDev && parsed.protocol === 'http:')) {
    throw new Error('EXPO_PUBLIC_API_BASE_URL must use HTTPS in release builds.');
  }
  return raw;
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
  careerJobs: 'careerJobs',
  careerApplications: 'careerApplications',
  careerSavedJobs: 'careerSavedJobs',
  notifications: 'notifications',
  contentReports: 'contentReports',
  userBlocks: 'userBlocks',
  auditLogs: 'auditLogs',
} as const;

export interface MobileFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
}

export function getMobileFirebaseConfig(): MobileFirebaseConfig {
  return {
    apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
    authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
    projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
    storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? '',
    messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? '',
    appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
    measurementId: process.env.EXPO_PUBLIC_FIREBASE_MEASUREMENT_ID || undefined,
  };
}

export function isFirebaseConfigured(): boolean {
  const cfg = getMobileFirebaseConfig();
  return Boolean(
    cfg.apiKey &&
      cfg.authDomain &&
      cfg.projectId &&
      cfg.storageBucket &&
      cfg.messagingSenderId &&
      cfg.appId
  );
}

let cachedApp: FirebaseApp | null = null;
let cachedAuth: Auth | null = null;
let cachedDb: Firestore | null = null;
let cachedFunctions: Functions | null = null;
let cachedStorage: FirebaseStorage | null = null;

function ensureApp(): FirebaseApp {
  if (cachedApp) return cachedApp;
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase configuration is incomplete. Check mobile/.env EXPO_PUBLIC_FIREBASE_* values.'
    );
  }
  const existing = getApps();
  cachedApp = existing.length > 0 ? getApp() : initializeApp(getMobileFirebaseConfig());
  return cachedApp;
}

export function getMobileAuth(): Auth {
  if (cachedAuth) return cachedAuth;
  const app = ensureApp();

  const getRnPersistence = (
    FirebaseAuthModule as unknown as {
      getReactNativePersistence?: (storage: typeof AsyncStorage) => FirebaseAuthModule.Persistence;
    }
  ).getReactNativePersistence;

  try {
    cachedAuth = getRnPersistence
      ? FirebaseAuthModule.initializeAuth(app, {
          persistence: getRnPersistence(AsyncStorage),
        })
      : FirebaseAuthModule.getAuth(app);
  } catch {
    cachedAuth = FirebaseAuthModule.getAuth(app);
  }

  if (shouldUseFirebaseEmulators()) {
    const connected = getConnectedEmulatorSet();
    const authWithConfig = cachedAuth as Auth & { emulatorConfig?: unknown };
    if (!connected.has('auth') && !authWithConfig.emulatorConfig) {
      FirebaseAuthModule.connectAuthEmulator(
        cachedAuth,
        `http://${LOCAL_FIREBASE_EMULATOR_HOST}:${LOCAL_AUTH_EMULATOR_PORT}`,
        { disableWarnings: true }
      );
      connected.add('auth');
    }
  }

  return cachedAuth;
}

export function getMobileFirestore(): Firestore {
  if (cachedDb) return cachedDb;
  const app = ensureApp();
  ensureMobileAppCheckInitialized(app);
  cachedDb = getFirestore(app);
  if (shouldUseFirebaseEmulators()) {
    const connected = getConnectedEmulatorSet();
    if (!connected.has('firestore')) {
      connectFirestoreEmulator(
        cachedDb,
        LOCAL_FIREBASE_EMULATOR_HOST,
        LOCAL_FIRESTORE_EMULATOR_PORT
      );
      connected.add('firestore');
    }
  }
  return cachedDb;
}

export function getMobileFunctions(): Functions {
  if (cachedFunctions) return cachedFunctions;
  const app = ensureApp();
  ensureMobileAppCheckInitialized(app);
  cachedFunctions = getFunctions(app, FIREBASE_FUNCTIONS_REGION);
  return cachedFunctions;
}

export function ensureMobileFirebaseApp(): FirebaseApp {
  return ensureApp();
}

export function getMobileStorage(): FirebaseStorage {
  if (cachedStorage) return cachedStorage;
  const app = ensureApp();
  ensureMobileAppCheckInitialized(app);
  cachedStorage = getStorage(app);
  if (shouldUseFirebaseEmulators()) {
    const connected = getConnectedEmulatorSet();
    if (!connected.has('storage')) {
      connectStorageEmulator(
        cachedStorage,
        LOCAL_FIREBASE_EMULATOR_HOST,
        LOCAL_STORAGE_EMULATOR_PORT
      );
      connected.add('storage');
    }
  }
  return cachedStorage;
}
