import {
  User,
  browserLocalPersistence,
  browserSessionPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  verifyPasswordResetCode,
} from 'firebase/auth';
import { getFirebaseServices, requireFirebaseServices } from '../config/firebase';
import { AuthSessionClaims } from '../types/auth';
import { MsgiBranchCode, UserRole, VerificationStatus } from '../types';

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
      case 'auth/expired-action-code':
      case 'auth/invalid-action-code':
        return 'This verification or password reset link is invalid or has expired. Please request a new one.';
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

  const isActive =
    typeof claims.isActive === 'boolean' ? claims.isActive : null;

  return {
    role,
    verificationStatus,
    branchCode,
    departmentId,
    isActive,
  };
}

export async function loginWithEmailPassword(
  email: string,
  password: string,
  rememberMe: boolean
): Promise<User> {
  const { auth } = requireFirebaseServices();
  await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence);
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function registerFirebaseAccount(params: {
  email: string;
  password: string;
  displayName: string;
}): Promise<User> {
  const { auth } = requireFirebaseServices();
  await setPersistence(auth, browserLocalPersistence);
  const credential = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
  await updateProfile(credential.user, { displayName: params.displayName.trim() });
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function resendVerificationEmail(user: User): Promise<void> {
  await sendEmailVerification(user);
}

export async function sendPasswordReset(email: string): Promise<void> {
  const { auth } = requireFirebaseServices();
  await sendPasswordResetEmail(auth, email.trim());
}

export async function verifyPasswordResetActionCode(oobCode: string): Promise<string> {
  const { auth } = requireFirebaseServices();
  return verifyPasswordResetCode(auth, oobCode.trim());
}

export async function confirmPasswordResetWithCode(
  oobCode: string,
  newPassword: string
): Promise<void> {
  const { auth } = requireFirebaseServices();
  await confirmPasswordReset(auth, oobCode.trim(), newPassword);
}

export async function logoutFirebaseUser(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  await signOut(services.auth);
}

export async function refreshFirebaseUserAndClaims(user: User): Promise<{
  user: User;
  claims: AuthSessionClaims;
}> {
  await user.reload();
  const tokenResult = await user.getIdTokenResult(true);
  return {
    user,
    claims: parseCustomClaims(tokenResult.claims as Record<string, unknown>),
  };
}

export function subscribeToAuthState(callback: (user: User | null) => void): () => void {
  const services = getFirebaseServices();
  if (!services) {
    callback(null);
    return () => undefined;
  }
  return onAuthStateChanged(services.auth, callback);
}
