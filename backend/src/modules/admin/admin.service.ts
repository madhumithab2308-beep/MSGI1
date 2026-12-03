import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthenticatedCaller } from '../../middleware/authenticateFirebase';
import { enforceRateLimit } from '../../middleware/rateLimit';
import {
  UserRole,
  VerificationStatus,
  assertAdminCaller,
  buildAuditLogPayload,
  syncAuthClaims,
} from '../../shared/authorization';
import {
  applyRevokeUserLocationInTransaction,
  ensureRoleProfileInTransaction,
  extractCountedCityFromUserLocation,
  readLocationShardForRevocation,
} from '../../shared/firestoreTransactions';
import { AppError } from '../../shared/response';

export class AdminVerificationService {
  constructor(
    private readonly db: admin.firestore.Firestore,
    private readonly auth: admin.auth.Auth
  ) {}

  async approveVerification(
    caller: AuthenticatedCaller,
    params: { targetUid: string; role?: 'student' | 'alumni'; note?: string }
  ): Promise<{
    ok: true;
    uid: string;
    role: UserRole;
    verificationStatus: VerificationStatus;
  }> {
    await assertAdminCaller(caller, this.db);
    await enforceRateLimit(this.db, caller.uid, 'approveUserVerification');

    const userRef = this.db.collection('users').doc(params.targetUid);
    const reqRef = this.db.collection('verificationRequests').doc(params.targetUid);
    const studentRef = this.db.collection('studentProfiles').doc(params.targetUid);
    const alumniRef = this.db.collection('alumniProfiles').doc(params.targetUid);
    const studentPrivateRef = studentRef.collection('private').doc('academic');
    const alumniPrivateRef = alumniRef.collection('private').doc('academic');
    const locRef = this.db.collection('userLocations').doc(params.targetUid);

    const txResult = await this.db.runTransaction(async (tx) => {
      const [
        userSnap,
        reqSnap,
        studentSnap,
        alumniSnap,
        studentPrivateSnap,
        alumniPrivateSnap,
        locSnap,
      ] = await Promise.all([
        tx.get(userRef),
        tx.get(reqRef),
        tx.get(studentRef),
        tx.get(alumniRef),
        tx.get(studentPrivateRef),
        tx.get(alumniPrivateRef),
        tx.get(locRef),
      ]);

      if (!userSnap.exists || !reqSnap.exists) {
        throw new AppError(404, 'not-found', 'User or verification request not found.');
      }

      const userData = userSnap.data()!;
      const reqData = reqSnap.data()!;
      if (userData.isActive !== true) {
        throw new AppError(
          412,
          'failed-precondition',
          'Cannot approve a deactivated account. Reactivate the user account first.'
        );
      }

      const lockId =
        typeof reqData.branchCode === 'string' && typeof reqData.registerNumberHash === 'string'
          ? `${reqData.branchCode}_${reqData.registerNumberHash}`
          : null;
      const lockRef = lockId ? this.db.collection('registerLocks').doc(lockId) : null;
      const lockSnap = lockRef ? await tx.get(lockRef) : null;

      if (lockSnap?.exists) {
        const lockOwner = lockSnap.data()?.claimedByUid;
        if (lockOwner && lockOwner !== params.targetUid && lockSnap.data()?.status === 'claimed') {
          throw new AppError(
            412,
            'failed-precondition',
            'Cannot approve: institutional register identity is already claimed by another verified user.'
          );
        }
      }

      const finalRole: UserRole =
        params.role ?? (reqData.requestedRole === 'alumni' ? 'alumni' : 'student');
      const shouldRevokeLocation = finalRole !== 'alumni';
      const countedCityId = shouldRevokeLocation
        ? extractCountedCityFromUserLocation(locSnap)
        : null;
      const shardInfo = countedCityId
        ? await readLocationShardForRevocation(tx, this.db, params.targetUid, countedCityId)
        : null;
      const now = FieldValue.serverTimestamp();
      const branchCode = String(userData.branchCode || reqData.branchCode);
      const departmentId = String(userData.departmentId || reqData.departmentId);
      const batchId = String(userData.batchId || reqData.batchId);

      ensureRoleProfileInTransaction(tx, this.db, {
        uid: params.targetUid,
        targetRole: finalRole,
        profileActive: true,
        displayName: String(userData.displayName || reqData.fullName || 'MSGI Member'),
        avatarUrl: String(userData.avatarUrl || ''),
        branchCode,
        departmentId,
        batchId,
        admissionYear: Number(reqData.admissionYear || 2021),
        graduationYear: Number(reqData.graduationYear || 2025),
        currentAcademicYear:
          typeof reqData.currentAcademicYear === 'number' ? reqData.currentAcademicYear : 1,
        currentCompany:
          typeof reqData.currentCompany === 'string' ? reqData.currentCompany : undefined,
        currentJobTitle:
          typeof reqData.currentJobTitle === 'string' ? reqData.currentJobTitle : undefined,
        existingStudentSnap: studentSnap,
        existingAlumniSnap: alumniSnap,
        existingStudentPrivateSnap: studentPrivateSnap,
        existingAlumniPrivateSnap: alumniPrivateSnap,
        now,
      });

      if (lockRef) {
        tx.set(
          lockRef,
          {
            lockId,
            branchCode,
            registerNumberHash: reqData.registerNumberHash,
            claimedByUid: params.targetUid,
            claimedAt: lockSnap?.data()?.claimedAt ?? now,
            status: 'claimed',
            updatedAt: now,
          },
          { merge: true }
        );
      }

      tx.update(userRef, {
        role: finalRole,
        verificationStatus: 'verified',
        updatedAt: now,
      });

      tx.update(reqRef, {
        status: 'verified',
        reviewedAt: now,
        reviewedByUid: caller.uid,
        reviewNote: params.note || null,
        rejectionReason: null,
      });

      if (shouldRevokeLocation) {
        applyRevokeUserLocationInTransaction({
          tx,
          db: this.db,
          uid: params.targetUid,
          locSnap,
          shardInfo,
          revokedReason: 'role_changed',
          now,
        });
      }

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'admin',
          action: 'VERIFICATION_APPROVED',
          targetType: 'users',
          targetId: params.targetUid,
          metadata: {
            assignedRole: finalRole,
            previousRequestedRole: reqData.requestedRole,
            note: params.note || null,
          },
        })
      );

      return {
        finalRole,
        branchCode,
        departmentId,
        isActive: userData.isActive !== false,
      };
    });

    await syncAuthClaims(this.auth, params.targetUid, {
      role: txResult.finalRole,
      verificationStatus: 'verified',
      branchCode: txResult.branchCode,
      departmentId: txResult.departmentId,
      isActive: txResult.isActive,
    });

    return {
      ok: true,
      uid: params.targetUid,
      role: txResult.finalRole,
      verificationStatus: 'verified',
    };
  }

  async rejectVerification(
    caller: AuthenticatedCaller,
    params: { targetUid: string; reason: string }
  ): Promise<{
    ok: true;
    uid: string;
    verificationStatus: VerificationStatus;
    documentCleanedUp: boolean;
  }> {
    await assertAdminCaller(caller, this.db);
    await enforceRateLimit(this.db, caller.uid, 'rejectUserVerification');

    const userRef = this.db.collection('users').doc(params.targetUid);
    const reqRef = this.db.collection('verificationRequests').doc(params.targetUid);
    const studentRef = this.db.collection('studentProfiles').doc(params.targetUid);
    const alumniRef = this.db.collection('alumniProfiles').doc(params.targetUid);
    const locRef = this.db.collection('userLocations').doc(params.targetUid);

    const txResult = await this.db.runTransaction(async (tx) => {
      const [userSnap, reqSnap, studentSnap, alumniSnap, locSnap] = await Promise.all([
        tx.get(userRef),
        tx.get(reqRef),
        tx.get(studentRef),
        tx.get(alumniRef),
        tx.get(locRef),
      ]);

      if (!userSnap.exists || !reqSnap.exists) {
        throw new AppError(404, 'not-found', 'User or verification request not found.');
      }

      const userData = userSnap.data()!;
      const reqData = reqSnap.data()!;
      if (userData.isActive !== true) {
        throw new AppError(
          412,
          'failed-precondition',
          'Cannot reject a deactivated account. Reactivate the user account first.'
        );
      }

      const lockId =
        typeof reqData.branchCode === 'string' && typeof reqData.registerNumberHash === 'string'
          ? `${reqData.branchCode}_${reqData.registerNumberHash}`
          : null;
      const lockRef = lockId ? this.db.collection('registerLocks').doc(lockId) : null;
      const lockSnap = lockRef ? await tx.get(lockRef) : null;
      const countedCityId = extractCountedCityFromUserLocation(locSnap);
      const shardInfo = countedCityId
        ? await readLocationShardForRevocation(tx, this.db, params.targetUid, countedCityId)
        : null;

      const currentRole: UserRole =
        userData.role === 'alumni' || userData.role === 'admin' ? userData.role : 'student';
      const now = FieldValue.serverTimestamp();

      tx.update(userRef, {
        verificationStatus: 'rejected',
        updatedAt: now,
      });

      tx.update(reqRef, {
        status: 'rejected',
        reviewedAt: now,
        reviewedByUid: caller.uid,
        rejectionReason: params.reason,
      });

      if (studentSnap.exists) {
        tx.update(studentRef, {
          profileActive: false,
          archivedReason: 'verification_rejected',
          updatedAt: now,
        });
      }
      if (alumniSnap.exists) {
        tx.update(alumniRef, {
          profileActive: false,
          isMentor: false,
          contactPermitted: false,
          archivedReason: 'verification_rejected',
          updatedAt: now,
        });
      }

      applyRevokeUserLocationInTransaction({
        tx,
        db: this.db,
        uid: params.targetUid,
        locSnap,
        shardInfo,
        revokedReason: 'verification_rejected',
        now,
      });

      let releasedPendingLock = false;
      if (
        lockRef &&
        lockSnap?.exists &&
        lockSnap.data()?.claimedByUid === params.targetUid &&
        lockSnap.data()?.status === 'pending'
      ) {
        tx.delete(lockRef);
        releasedPendingLock = true;
      }

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'admin',
          action: 'VERIFICATION_REJECTED',
          targetType: 'users',
          targetId: params.targetUid,
          metadata: {
            reason: params.reason,
            releasedPendingLock,
          },
        })
      );

      return {
        currentRole,
        branchCode: String(userData.branchCode || reqData.branchCode),
        departmentId: String(userData.departmentId || reqData.departmentId),
        isActive: userData.isActive !== false,
      };
    });

    await Promise.all([
      syncAuthClaims(this.auth, params.targetUid, {
        role: txResult.currentRole,
        verificationStatus: 'rejected',
        branchCode: txResult.branchCode,
        departmentId: txResult.departmentId,
        isActive: txResult.isActive,
      }),
      this.auth.revokeRefreshTokens(params.targetUid),
    ]);

    return {
      ok: true,
      uid: params.targetUid,
      verificationStatus: 'rejected',
      documentCleanedUp: false,
    };
  }
}
