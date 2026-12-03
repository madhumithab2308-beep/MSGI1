import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { httpsCallable } from 'firebase/functions';
import { MsgiBranchCode, UserRole, VerificationStatus } from '@shared/types';
import {
  AuthSessionClaims,
  InstitutionalVerificationPayload,
} from '@shared/types/auth';
import {
  getMobileAuth,
  getMobileFunctions,
  getVerificationApiBaseUrl,
} from '../lib/firebase';
import { BackendApiError, callBackendApi } from './apiClient';

export const MSGI_DEPARTMENTS = ['CSE', 'ECE', 'EEE', 'IT', 'Mech', 'Civil', 'AI&DS', 'MBA'] as const;

export interface PasswordValidation {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  isValid: boolean;
}

export function validatePasswordStrength(password: string): PasswordValidation {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    isValid: minLength && hasUpper && hasLower && hasNumber && hasSpecial,
  };
}

export function mapFirebaseAuthError(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = String((error as { code: unknown }).code);
    switch (code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Invalid email address or password. Please check your credentials and try again.';
      case 'auth/email-already-in-use':
        return 'An account with this email address already exists. Please sign in instead.';
      case 'auth/weak-password':
        return 'Password is too weak. Use at least 8 characters with uppercase, lowercase, number, and symbol.';
      case 'auth/invalid-email':
        return 'Please enter a valid email address.';
      case 'auth/user-disabled':
        return 'This account has been deactivated by an administrator. Contact alumni@msgi.edu.in.';
      case 'auth/too-many-requests':
        return 'Too many attempts detected. Please wait a few minutes before trying again.';
      case 'auth/network-request-failed':
        return 'Network error communicating with Firebase Authentication. Please check your connection.';
      default:
        break;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Authentication failed. Please try again.';
}

export function parseCustomClaims(claims: Record<string, unknown>): AuthSessionClaims {
  const rawRole = claims.role;
  const role: UserRole | null =
    rawRole === 'student' || rawRole === 'alumni' || rawRole === 'admin' ? rawRole : null;

  const rawStatus = claims.verificationStatus;
  const verificationStatus: VerificationStatus | null =
    rawStatus === 'pending' || rawStatus === 'verified' || rawStatus === 'rejected'
      ? rawStatus
      : null;

  const rawBranch = claims.branchCode;
  const branchCode: MsgiBranchCode | null =
    rawBranch === 'MSEC' ||
    rawBranch === 'MSSM' ||
    rawBranch === 'MCW' ||
    rawBranch === 'IIET' ||
    rawBranch === 'NEST'
      ? rawBranch
      : null;

  const departmentId =
    typeof claims.departmentId === 'string' && claims.departmentId.length > 0
      ? claims.departmentId
      : null;

  const isActive = typeof claims.isActive === 'boolean' ? claims.isActive : null;

  return { role, verificationStatus, branchCode, departmentId, isActive };
}

export async function loginWithEmailPassword(email: string, password: string): Promise<User> {
  const auth = getMobileAuth();
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function registerWithEmailPassword(
  email: string,
  password: string,
  displayName: string
): Promise<User> {
  const auth = getMobileAuth();
  const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
  if (displayName.trim()) {
    await updateProfile(credential.user, { displayName: displayName.trim() });
  }
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const auth = getMobileAuth();
  await sendPasswordResetEmail(auth, email.trim());
}

const MISSING_SESSION_AUTH_CODES = new Set([
  'auth/no-current-user',
  'auth/user-token-expired',
  'auth/invalid-user-token',
  'auth/user-not-found',
]);

export async function logoutFirebaseUser(): Promise<void> {
  const auth = getMobileAuth();
  try {
    await signOut(auth);
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (!auth.currentUser || MISSING_SESSION_AUTH_CODES.has(code)) {
      return;
    }
    throw new Error(mapFirebaseAuthError(err));
  }
}

export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  const auth = getMobileAuth();
  return onAuthStateChanged(auth, callback);
}

export async function fetchAuthSessionClaims(
  user: User,
  forceRefresh = false
): Promise<AuthSessionClaims> {
  const tokenResult = await user.getIdTokenResult(forceRefresh);
  return parseCustomClaims(tokenResult.claims as Record<string, unknown>);
}

async function callVerificationBackend<TResult>(
  path: string,
  body: Record<string, unknown>,
  options: { limitedUseAppCheck: boolean }
): Promise<TResult> {
  return callBackendApi<TResult>(path, body, {
    limitedUseAppCheck: options.limitedUseAppCheck,
    actionLabel: 'Verification service',
  });
}

function isLocalEmulatorFallbackAllowed(): boolean {
  return (
    typeof __DEV__ !== 'undefined' &&
    __DEV__ &&
    process.env.EXPO_PUBLIC_USE_FIREBASE_EMULATORS === 'true'
  );
}

function assertBackendOrLocalEmulator(actionLabel: string): boolean {
  if (getVerificationApiBaseUrl()) {
    return true;
  }
  if (isLocalEmulatorFallbackAllowed()) {
    return false;
  }
  throw new BackendApiError(
    'failed-precondition',
    `${actionLabel} is unavailable because EXPO_PUBLIC_API_BASE_URL is not configured for this build.`,
    503
  );
}

export async function submitInstitutionalVerification(
  payload: InstitutionalVerificationPayload
): Promise<{ status: 'verified' | 'pending'; matchedRosterId: string | null }> {
  if (assertBackendOrLocalEmulator('Institutional verification')) {
    const res = await callVerificationBackend<{
      ok: boolean;
      verificationStatus: VerificationStatus;
      role: UserRole;
      autoVerified: boolean;
      matchedRosterId: string | null;
    }>('/api/v1/verification/submit', payload as unknown as Record<string, unknown>, {
      limitedUseAppCheck: true,
    });
    return {
      status: res.verificationStatus === 'verified' ? 'verified' : 'pending',
      matchedRosterId: res.matchedRosterId ?? null,
    };
  }

  const functions = getMobileFunctions();
  const callable = httpsCallable<
    InstitutionalVerificationPayload,
    { status: 'verified' | 'pending'; matchedRosterId: string | null }
  >(functions, 'submitInstitutionalVerification', {
    limitedUseAppCheckTokens: true,
  });
  const res = await callable(payload);
  return res.data;
}

export async function approveVerificationAdmin(params: {
  targetUid: string;
  role?: 'student' | 'alumni';
  note?: string;
}): Promise<{ ok: boolean; uid: string; role: UserRole; verificationStatus: VerificationStatus }> {
  if (assertBackendOrLocalEmulator('Admin verification approval')) {
    return callVerificationBackend(
      `/api/v1/admin/verification/${encodeURIComponent(params.targetUid)}/approve`,
      { role: params.role, note: params.note },
      { limitedUseAppCheck: false }
    );
  }
  const fn = httpsCallable<
    typeof params,
    { ok: boolean; uid: string; role: UserRole; verificationStatus: VerificationStatus }
  >(getMobileFunctions(), 'approveUserVerification');
  const res = await fn(params);
  return res.data;
}

export async function rejectVerificationAdmin(params: {
  targetUid: string;
  reason: string;
}): Promise<{ ok: boolean; uid: string; verificationStatus: VerificationStatus }> {
  if (assertBackendOrLocalEmulator('Admin verification rejection')) {
    return callVerificationBackend(
      `/api/v1/admin/verification/${encodeURIComponent(params.targetUid)}/reject`,
      { reason: params.reason },
      { limitedUseAppCheck: false }
    );
  }
  const fn = httpsCallable<
    typeof params,
    { ok: boolean; uid: string; verificationStatus: VerificationStatus }
  >(getMobileFunctions(), 'rejectUserVerification');
  const res = await fn(params);
  return res.data;
}

export function mapVerificationSubmissionError(err: unknown): string {
  const code = String((err as { code?: unknown })?.code ?? '').toLowerCase();
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMessage.toLowerCase();

  if (
    code.startsWith('appcheck/') ||
    lower.includes('appcheck') ||
    lower.includes('app check') ||
    lower.includes('play integrity')
  ) {
    return 'App security verification (Play Integrity / App Check) failed. Please ensure you are using an official build with Google Play Services and try again.';
  }

  if (code.includes('not-found') || lower.includes('404')) {
    if (lower.includes('roster') || lower.includes('record')) {
      return 'Institutional roster record was not found. Please verify your register number and branch or contact MSGI Admin.';
    }
    return 'Institutional verification service is not available on the server yet (404). Please contact MSGI Admin or try again later.';
  }

  if (code.includes('unauthenticated')) {
    return 'Your sign-in session is missing or expired. Please sign out and sign in again.';
  }

  if (code.includes('permission-denied')) {
    return 'Permission denied. Confirm your email is verified and the submitted details belong to your account.';
  }

  if (code.includes('invalid-argument')) {
    return rawMessage && !lower.includes('at ')
      ? rawMessage
      : 'Please check your institutional verification details and try again.';
  }

  if (code.includes('resource-exhausted')) {
    return 'Too many verification attempts. Please wait a few minutes before trying again.';
  }

  if (code.includes('failed-precondition')) {
    return rawMessage && !lower.includes('at ')
      ? rawMessage
      : 'Server verification prerequisites are not ready. Please try again later.';
  }

  if (
    code.includes('unavailable') ||
    code.includes('deadline-exceeded') ||
    lower.includes('network') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout')
  ) {
    return 'Network or regional service is temporarily unavailable. Please check your internet connection and try again.';
  }

  return 'An unexpected error occurred while submitting verification. Please try again.';
}
