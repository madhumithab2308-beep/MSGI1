// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signOut: vi.fn(),
  authInstance: { currentUser: { uid: 'u1' } as { uid: string } | null },
}));

vi.mock('../../mobile/src/services/apiClient', () => ({
  BackendApiError: class extends Error {},
  callBackendApi: vi.fn(),
}));
vi.mock('../../mobile/src/lib/firebase', () => ({
  getMobileAuth: () => mocks.authInstance,
  getMobileFunctions: vi.fn(),
  getVerificationApiBaseUrl: vi.fn(() => ''),
}));

vi.mock('../../mobile/node_modules/firebase/auth/dist/index.mjs', () => ({
  createUserWithEmailAndPassword: vi.fn(),
  onAuthStateChanged: vi.fn(),
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  signOut: mocks.signOut,
  updateProfile: vi.fn(),
}));

vi.mock('../../mobile/node_modules/firebase/functions/dist/index.mjs', () => ({
  httpsCallable: vi.fn(),
}));

import { logoutFirebaseUser } from '../../mobile/src/services/authService';

describe('Mobile Verification Sign-Out Resilience', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.authInstance.currentUser = { uid: 'u1' };
  });

  it('signs out cleanly with a valid session', async () => {
    mocks.signOut.mockResolvedValueOnce(undefined);
    await expect(logoutFirebaseUser()).resolves.toBeUndefined();
    expect(mocks.signOut).toHaveBeenCalledWith(mocks.authInstance);
  });

  it('handles missing or expired sessions gracefully without throwing', async () => {
    mocks.authInstance.currentUser = null;
    mocks.signOut.mockRejectedValueOnce({ code: 'auth/no-current-user' });
    await expect(logoutFirebaseUser()).resolves.toBeUndefined();

    mocks.authInstance.currentUser = { uid: 'u1' };
    mocks.signOut.mockRejectedValueOnce({ code: 'auth/user-token-expired' });
    await expect(logoutFirebaseUser()).resolves.toBeUndefined();
  });

  it('throws a mapped error when sign-out genuinely fails for an active session', async () => {
    mocks.authInstance.currentUser = { uid: 'u1' };
    mocks.signOut.mockRejectedValueOnce({ code: 'auth/network-request-failed' });
    await expect(logoutFirebaseUser()).rejects.toThrow(
      'Network error communicating with Firebase Authentication. Please check your connection.'
    );
  });
});
