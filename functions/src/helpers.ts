import * as crypto from 'crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';

export const INITIAL_ADMIN_BOOTSTRAP_SECRET = defineSecret('INITIAL_ADMIN_BOOTSTRAP_SECRET');
export const ROSTER_HASH_PEPPER = defineSecret('ROSTER_HASH_PEPPER');

export type UserRole = 'student' | 'alumni' | 'admin';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface CustomClaimsPayload {
  role: UserRole;
  verificationStatus: VerificationStatus;
  branchCode: string;
  departmentId: string;
  isActive: boolean;
}

export interface VerifiedCallerContext {
  uid: string;
  email: string;
  authRecord: admin.auth.UserRecord;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeRegisterNumber(registerNumber: string): string {
  return registerNumber.trim().toUpperCase();
}

function readSecretOrEnv(secretParam: { value: () => string }, envKey: string): string {
  let value = '';
  try {
    value = secretParam.value();
  } catch {
    value = '';
  }
  if (!value) {
    value = process.env[envKey] || '';
  }
  return value.trim();
}

/**
 * Retrieves the Secret Manager-backed roster HMAC pepper.
 * Fails closed when missing so register numbers are never hashed with a weak fallback.
 */
export function getRosterHashPepper(explicitPepper?: string): string {
  const pepper = (explicitPepper ?? readSecretOrEnv(ROSTER_HASH_PEPPER, 'ROSTER_HASH_PEPPER')).trim();
  if (!pepper) {
    throw new HttpsError(
      'failed-precondition',
      'Server roster hashing configuration is unavailable.'
    );
  }
  return pepper;
}

/**
 * Retrieves the Secret Manager-backed initial admin bootstrap secret.
 * Fails closed in both emulator and production environments when missing.
 */
export function getBootstrapSecret(): string {
  const secret = readSecretOrEnv(
    INITIAL_ADMIN_BOOTSTRAP_SECRET,
    'INITIAL_ADMIN_BOOTSTRAP_SECRET'
  );
  if (!secret) {
    throw new HttpsError(
      'failed-precondition',
      'Initial admin bootstrap secret is not configured on the server.'
    );
  }
  return secret;
}

export function hashRegisterNumber(registerNumber: string, explicitPepper?: string): string {
  const pepper = getRosterHashPepper(explicitPepper);
  return crypto
    .createHmac('sha256', pepper)
    .update(normalizeRegisterNumber(registerNumber))
    .digest('hex');
}

export function constantTimeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function assertAuthenticated(request: CallableRequest<unknown>): string {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  return uid;
}

export function assertEmailVerified(request: CallableRequest<unknown>): string {
  const uid = assertAuthenticated(request);
  if (request.auth?.token.email_verified !== true) {
    throw new HttpsError(
      'failed-precondition',
      'Email verification must be completed before continuing.'
    );
  }
  return uid;
}

/**
 * Validates the caller against authoritative Firebase Admin Auth state (disabled status,
 * verified email, and refresh-token revocation timestamps).
 */
export async function assertActiveVerifiedCaller(
  request: CallableRequest<unknown>,
  db?: admin.firestore.Firestore
): Promise<VerifiedCallerContext> {
  const uid = assertEmailVerified(request);

  // If a raw Bearer token is attached to the HTTP request, verify revocation directly.
  const authHeader = request.rawRequest?.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const rawIdToken = authHeader.slice('Bearer '.length).trim();
    if (rawIdToken) {
      try {
        await admin.auth().verifyIdToken(rawIdToken, true);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code: unknown }).code)
            : '';
        if (code === 'auth/user-disabled') {
          throw new HttpsError('permission-denied', 'Your account has been deactivated.');
        }
        throw new HttpsError(
          'unauthenticated',
          'Your session is no longer valid or has been revoked. Please sign in again.'
        );
      }
    }
  }

  const authRecord = await admin.auth().getUser(uid);
  if (authRecord.disabled) {
    throw new HttpsError('permission-denied', 'Your account has been deactivated.');
  }
  if (!authRecord.email) {
    throw new HttpsError(
      'failed-precondition',
      'Authenticated account does not have an email address.'
    );
  }
  if (authRecord.emailVerified !== true) {
    throw new HttpsError(
      'failed-precondition',
      'Email verification must be completed before continuing.'
    );
  }

  // Enforce refresh-token revocation against token issuance time even when verifyIdToken
  // did not run (e.g., direct callable invocations without rawRequest headers).
  if (authRecord.tokensValidAfterTime) {
    const validAfterSec = Math.floor(Date.parse(authRecord.tokensValidAfterTime) / 1000);
    const tokenIat = request.auth?.token.iat;
    if (typeof tokenIat === 'number' && !Number.isNaN(validAfterSec) && tokenIat < validAfterSec) {
      throw new HttpsError(
        'unauthenticated',
        'Your session has been revoked. Please sign in again.'
      );
    }
  }

  if (db) {
    const userSnap = await db.collection('users').doc(uid).get();
    if (userSnap.exists && userSnap.data()?.isActive === false) {
      throw new HttpsError('permission-denied', 'Your account has been deactivated.');
    }
  }

  return {
    uid,
    email: normalizeEmail(authRecord.email),
    authRecord,
  };
}

export interface VerifiedMemberContext extends VerifiedCallerContext {
  role: UserRole;
  branchCode: string;
  departmentId: string;
}

/**
 * Authorizes an institutionally verified active member (student, alumni, or admin)
 * using both token claims, live Auth custom claims, and authoritative Firestore user status.
 */
export async function assertVerifiedMemberCaller(
  request: CallableRequest<unknown>,
  db: admin.firestore.Firestore
): Promise<VerifiedMemberContext> {
  const caller = await assertActiveVerifiedCaller(request, db);
  const token = request.auth?.token;
  const tokenRole = token?.role;

  if (
    (tokenRole !== 'student' && tokenRole !== 'alumni' && tokenRole !== 'admin') ||
    token?.verificationStatus !== 'verified' ||
    token?.isActive !== true
  ) {
    throw new HttpsError(
      'permission-denied',
      'Institutionally verified active membership is required.'
    );
  }

  const liveClaims = caller.authRecord.customClaims;
  if (
    (liveClaims?.role !== 'student' && liveClaims?.role !== 'alumni' && liveClaims?.role !== 'admin') ||
    liveClaims?.verificationStatus !== 'verified' ||
    liveClaims?.isActive !== true
  ) {
    throw new HttpsError(
      'permission-denied',
      'Your institutional membership privileges are not active.'
    );
  }

  const userSnap = await db.collection('users').doc(caller.uid).get();
  if (!userSnap.exists) {
    throw new HttpsError('permission-denied', 'Account profile record was not found.');
  }
  const userData = userSnap.data()!;
  if (
    userData.isActive !== true ||
    userData.verificationStatus !== 'verified' ||
    (userData.role !== 'student' && userData.role !== 'alumni' && userData.role !== 'admin')
  ) {
    throw new HttpsError(
      'permission-denied',
      'Your account must be active and institutionally verified.'
    );
  }

  return {
    ...caller,
    role: userData.role as UserRole,
    branchCode: String(userData.branchCode || 'MSEC'),
    departmentId: String(userData.departmentId || 'CSE'),
  };
}

/**
 * Authorizes an administrator independently of App Check, checking token claims,
 * authoritative Auth Custom Claims (blocks immediately demoted admins), and Firestore user state.
 */
export async function assertAdmin(
  request: CallableRequest<unknown>,
  db?: admin.firestore.Firestore
): Promise<VerifiedCallerContext> {
  const caller = await assertActiveVerifiedCaller(request, db);
  const token = request.auth?.token;
  if (
    token?.role !== 'admin' ||
    token?.verificationStatus !== 'verified' ||
    token?.isActive === false
  ) {
    throw new HttpsError('permission-denied', 'Administrator privileges are required.');
  }

  const liveClaims = caller.authRecord.customClaims;
  if (
    liveClaims?.role !== 'admin' ||
    liveClaims?.verificationStatus !== 'verified' ||
    liveClaims?.isActive === false
  ) {
    throw new HttpsError('permission-denied', 'Administrator privileges have been revoked.');
  }

  if (db) {
    const userSnap = await db.collection('users').doc(caller.uid).get();
    if (!userSnap.exists) {
      throw new HttpsError('permission-denied', 'Administrator account record was not found.');
    }
    const userData = userSnap.data();
    if (
      userData?.role !== 'admin' ||
      userData?.verificationStatus !== 'verified' ||
      userData?.isActive !== true
    ) {
      throw new HttpsError('permission-denied', 'Administrator privileges are no longer active.');
    }
  }

  return caller;
}

export function buildAuditLogPayload(params: {
  actorUid: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}) {
  return {
    actorUid: params.actorUid,
    actorRole: params.actorRole,
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    metadata: params.metadata ?? {},
    createdAt: FieldValue.serverTimestamp(),
  };
}

export async function writeAuditLog(
  db: admin.firestore.Firestore,
  params: {
    actorUid: string;
    actorRole: string;
    action: string;
    targetType: string;
    targetId: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await db.collection('auditLogs').add(buildAuditLogPayload(params));
}

export async function syncAuthClaims(
  uid: string,
  claims: CustomClaimsPayload
): Promise<void> {
  await admin.auth().setCustomUserClaims(uid, claims);
}

export async function revokeAuthClaimsForDeactivatedUser(uid: string): Promise<void> {
  await admin.auth().setCustomUserClaims(uid, { isActive: false });
}

export interface CleanupDocumentResult {
  deleted: boolean;
  skipped?: boolean;
  error?: string;
}

export async function cleanupVerificationDocumentObject(
  storagePath: unknown,
  expectedUid?: string,
  deleteFile: (path: string) => Promise<unknown> = (path) =>
    admin.storage().bucket().file(path).delete({ ignoreNotFound: true })
): Promise<CleanupDocumentResult> {
  if (typeof storagePath !== 'string' || !storagePath.startsWith('verification-documents/')) {
    return { deleted: false, skipped: true };
  }
  if (expectedUid && !storagePath.startsWith(`verification-documents/${expectedUid}/`)) {
    console.warn('Skipped verification document cleanup due to ownership mismatch', {
      expectedUid,
    });
    return { deleted: false, skipped: true, error: 'ownership_mismatch' };
  }
  try {
    await deleteFile(storagePath);
    return { deleted: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('Verification document cleanup failed', {
      expectedUid: expectedUid ?? null,
      error: message,
    });
    return { deleted: false, error: message };
  }
}
