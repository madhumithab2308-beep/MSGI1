import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthenticatedCaller } from '../middleware/authenticateFirebase';
import { AppError } from '../shared/response';

export type UserRole = 'student' | 'alumni' | 'admin';
export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface CustomClaimsPayload {
  role: UserRole;
  verificationStatus: VerificationStatus;
  branchCode: string;
  departmentId: string;
  isActive: boolean;
}

export async function assertAdminCaller(
  caller: AuthenticatedCaller,
  db: admin.firestore.Firestore
): Promise<void> {
  const roleClaim = caller.token.role;
  const statusClaim = caller.token.verificationStatus;
  const activeClaim = caller.token.isActive;

  if (roleClaim !== 'admin' || statusClaim !== 'verified' || activeClaim !== true) {
    throw new AppError(403, 'permission-denied', 'Administrator privileges are required.');
  }

  const userSnap = await db.collection('users').doc(caller.uid).get();
  if (!userSnap.exists) {
    throw new AppError(403, 'permission-denied', 'Administrator user record not found.');
  }

  const userData = userSnap.data()!;
  if (
    userData.role !== 'admin' ||
    userData.verificationStatus !== 'verified' ||
    userData.isActive !== true
  ) {
    throw new AppError(403, 'permission-denied', 'Administrator privileges are required.');
  }
}

export async function syncAuthClaims(
  auth: admin.auth.Auth,
  uid: string,
  claims: CustomClaimsPayload
): Promise<void> {
  const userRecord = await auth.getUser(uid);
  const existing = (userRecord.customClaims || {}) as Record<string, unknown>;
  await auth.setCustomUserClaims(uid, {
    ...existing,
    ...claims,
  });
}

export function buildAuditLogPayload(params: {
  actorUid: string;
  actorRole: UserRole | 'system';
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}): Record<string, unknown> {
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
