// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  initializeApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  getApp: vi.fn(() => ({ name: '[DEFAULT]' })),
  getApps: vi.fn(() => []),
  initializeAuth: vi.fn(() => ({ name: 'auth-instance' })),
  getAuth: vi.fn(() => ({ name: 'auth-instance' })),
  getReactNativePersistence: vi.fn((s: unknown) => ({ storage: s })),
  connectAuthEmulator: vi.fn(),
  getFirestore: vi.fn(() => ({ name: 'firestore-instance' })),
  connectFirestoreEmulator: vi.fn(),
  getStorage: vi.fn(() => ({ name: 'storage-instance' })),
  connectStorageEmulator: vi.fn(),
  getFunctions: vi.fn(() => ({ name: 'functions-instance' })),
  ensureMobileAppCheckInitialized: vi.fn(() => null),
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(), setItem: vi.fn(), removeItem: vi.fn() },
}));
vi.mock('../../mobile/node_modules/firebase/app/dist/index.mjs', () => ({
  initializeApp: mocks.initializeApp,
  getApp: mocks.getApp,
  getApps: mocks.getApps,
}));
vi.mock('../../mobile/node_modules/firebase/auth/dist/index.mjs', () => ({
  initializeAuth: mocks.initializeAuth,
  getAuth: mocks.getAuth,
  getReactNativePersistence: mocks.getReactNativePersistence,
  connectAuthEmulator: mocks.connectAuthEmulator,
}));
vi.mock('../../mobile/node_modules/firebase/firestore/dist/index.mjs', () => ({
  getFirestore: mocks.getFirestore,
  connectFirestoreEmulator: mocks.connectFirestoreEmulator,
}));
vi.mock('../../mobile/node_modules/firebase/storage/dist/index.mjs', () => ({
  getStorage: mocks.getStorage,
  connectStorageEmulator: mocks.connectStorageEmulator,
}));
vi.mock('../../mobile/node_modules/firebase/functions/dist/index.mjs', () => ({
  getFunctions: mocks.getFunctions,
}));
vi.mock('../../mobile/src/lib/appCheck', () => ({
  ensureMobileAppCheckInitialized: mocks.ensureMobileAppCheckInitialized,
}));

const ENV_KEYS = [
  'EXPO_PUBLIC_FIREBASE_API_KEY',
  'EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN',
  'EXPO_PUBLIC_FIREBASE_PROJECT_ID',
  'EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET',
  'EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID',
  'EXPO_PUBLIC_FIREBASE_APP_ID',
  'EXPO_PUBLIC_USE_FIREBASE_EMULATORS',
] as const;

describe('Mobile Firebase Emulator Wiring', () => {
  const originalEnv: Record<string, string | undefined> = {};
  const originalDev = (globalThis as Record<string, unknown>).__DEV__;

  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    delete (globalThis as Record<string, unknown>).__MSGI_CONNECTED_FIREBASE_EMULATORS__;
    for (const key of ENV_KEYS) {
      originalEnv[key] = process.env[key];
    }
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY = 'test-api-key';
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN = 'msgi-app-b5dc8.firebaseapp.com';
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID = 'msgi-app-b5dc8';
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET = 'msgi-app-b5dc8.firebasestorage.app';
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID = '123456789';
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID = '1:123456789:android:abc';
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS = 'true';
    (globalThis as Record<string, unknown>).__DEV__ = true;
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
    (globalThis as Record<string, unknown>).__DEV__ = originalDev;
    delete (globalThis as Record<string, unknown>).__MSGI_CONNECTED_FIREBASE_EMULATORS__;
  });

  it('connects Auth, Firestore, and Storage to LAN IP emulators once in dev mode and survives Fast Refresh', async () => {
    const fb1 = await import('../../mobile/src/lib/firebase');
    expect(fb1.shouldUseFirebaseEmulators()).toBe(true);

    fb1.getMobileAuth();
    fb1.getMobileFirestore();
    fb1.getMobileStorage();

    expect(mocks.initializeAuth).toHaveBeenCalledTimes(1);
    expect(mocks.connectAuthEmulator).toHaveBeenCalledTimes(1);
    expect(mocks.connectAuthEmulator).toHaveBeenCalledWith(
      expect.anything(),
      'http://10.186.224.29:9099',
      { disableWarnings: true }
    );
    expect(mocks.connectFirestoreEmulator).toHaveBeenCalledTimes(1);
    expect(mocks.connectFirestoreEmulator).toHaveBeenCalledWith(
      expect.anything(),
      '10.186.224.29',
      8080
    );
    expect(mocks.connectStorageEmulator).toHaveBeenCalledTimes(1);
    expect(mocks.connectStorageEmulator).toHaveBeenCalledWith(
      expect.anything(),
      '10.186.224.29',
      9199
    );

    // Simulate Expo Fast Refresh re-evaluating the module while globalThis persists.
    vi.resetModules();
    const fb2 = await import('../../mobile/src/lib/firebase');
    fb2.getMobileAuth();
    fb2.getMobileFirestore();
    fb2.getMobileStorage();

    expect(mocks.connectAuthEmulator).toHaveBeenCalledTimes(1);
    expect(mocks.connectFirestoreEmulator).toHaveBeenCalledTimes(1);
    expect(mocks.connectStorageEmulator).toHaveBeenCalledTimes(1);
  });

  it('never connects to emulators when __DEV__ is false (production build)', async () => {
    (globalThis as Record<string, unknown>).__DEV__ = false;
    const fb = await import('../../mobile/src/lib/firebase');

    expect(fb.shouldUseFirebaseEmulators()).toBe(false);
    fb.getMobileAuth();
    fb.getMobileFirestore();
    fb.getMobileStorage();

    expect(mocks.connectAuthEmulator).not.toHaveBeenCalled();
    expect(mocks.connectFirestoreEmulator).not.toHaveBeenCalled();
    expect(mocks.connectStorageEmulator).not.toHaveBeenCalled();
  });

  it('never connects to emulators when EXPO_PUBLIC_USE_FIREBASE_EMULATORS is false', async () => {
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS = 'false';
    const fb = await import('../../mobile/src/lib/firebase');

    expect(fb.shouldUseFirebaseEmulators()).toBe(false);
    fb.getMobileAuth();
    fb.getMobileFirestore();
    fb.getMobileStorage();

    expect(mocks.connectAuthEmulator).not.toHaveBeenCalled();
    expect(mocks.connectFirestoreEmulator).not.toHaveBeenCalled();
    expect(mocks.connectStorageEmulator).not.toHaveBeenCalled();
  });
});
