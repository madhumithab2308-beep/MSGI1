import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthenticatedCaller } from '../../middleware/authenticateFirebase';
import { enforceRateLimit } from '../../middleware/rateLimit';
import {
  CustomClaimsPayload,
  UserRole,
  VerificationStatus,
  buildAuditLogPayload,
  syncAuthClaims,
} from '../../shared/authorization';
import { ensureRoleProfileInTransaction } from '../../shared/firestoreTransactions';
import { constantTimeStringEqual, hashRegisterNumber } from '../../shared/hashing';
import { normalizeEmail, normalizeRegisterNumber } from '../../shared/normalization';
import { AppError } from '../../shared/response';
import { SubmitInstitutionalVerificationInput } from './verification.schema';

export interface SubmitVerificationResult {
  ok: true;
  verificationStatus: VerificationStatus;
  role: UserRole;
  autoVerified: boolean;
  matchedRosterId: string | null;
}

export class VerificationService {
  constructor(
    private readonly db: admin.firestore.Firestore,
    private readonly auth: admin.auth.Auth,
    private readonly rosterHashPepper?: string
  ) {}

  async submitVerification(
    caller: AuthenticatedCaller,
    input: SubmitInstitutionalVerificationInput
  ): Promise<SubmitVerificationResult> {
    if (
      input.verificationDocumentPath &&
      !input.verificationDocumentPath.startsWith(`verification-documents/${caller.uid}/`)
    ) {
      throw new AppError(
        403,
        'permission-denied',
        'Verification document path must belong to your account.'
      );
    }

    await enforceRateLimit(this.db, caller.uid, 'submitInstitutionalVerification');

    const batchId = `${input.branchCode}-${input.admissionYear}-${input.graduationYear}`;
    const authEmail = caller.email;
    const normalizedInstEmail = normalizeEmail(input.institutionalEmail);
    const emailsMatch = authEmail === normalizedInstEmail;
    const registerHash = hashRegisterNumber(input.registerNumber, this.rosterHashPepper);
    const lockId = `${input.branchCode}_${registerHash}`;

    const userRef = this.db.collection('users').doc(caller.uid);
    const verificationReqRef = this.db.collection('verificationRequests').doc(caller.uid);
    const lockRef = this.db.collection('registerLocks').doc(lockId);
    const studentRef = this.db.collection('studentProfiles').doc(caller.uid);
    const alumniRef = this.db.collection('alumniProfiles').doc(caller.uid);
    const studentPrivateRef = studentRef.collection('private').doc('academic');
    const alumniPrivateRef = alumniRef.collection('private').doc('academic');

    const txResult = await this.db.runTransaction(async (tx) => {
      const [
        userSnap,
        reqSnap,
        lockSnap,
        studentSnap,
        alumniSnap,
        studentPrivateSnap,
        alumniPrivateSnap,
      ] = await Promise.all([
        tx.get(userRef),
        tx.get(verificationReqRef),
        tx.get(lockRef),
        tx.get(studentRef),
        tx.get(alumniRef),
        tx.get(studentPrivateRef),
        tx.get(alumniPrivateRef),
      ]);

      const supersededPendingUid =
        lockSnap.exists &&
        typeof lockSnap.data()?.claimedByUid === 'string' &&
        lockSnap.data()?.claimedByUid !== caller.uid &&
        lockSnap.data()?.status === 'pending'
          ? String(lockSnap.data()?.claimedByUid)
          : null;

      const [staleUserSnap, staleStudentSnap, staleAlumniSnap] = supersededPendingUid
        ? await Promise.all([
            tx.get(this.db.collection('users').doc(supersededPendingUid)),
            tx.get(this.db.collection('studentProfiles').doc(supersededPendingUid)),
            tx.get(this.db.collection('alumniProfiles').doc(supersededPendingUid)),
          ])
        : [null, null, null];

      const rosterQuerySnap = emailsMatch
        ? await tx.get(
            this.db
              .collection('institutionalRoster')
              .where('branchCode', '==', input.branchCode)
              .where('registerNumberHash', '==', registerHash)
              .limit(10)
          )
        : null;

      if (userSnap.exists) {
        const existing = userSnap.data()!;
        if (existing.isActive === false) {
          throw new AppError(403, 'permission-denied', 'Your account has been deactivated.');
        }
        if (existing.verificationStatus === 'verified') {
          throw new AppError(409, 'already-exists', 'Your institutional account is already verified.');
        }
      }

      if (reqSnap.exists) {
        const prevReq = reqSnap.data()!;
        if (prevReq.status === 'verified') {
          throw new AppError(409, 'already-exists', 'Your institutional account is already verified.');
        }
        if (prevReq.status === 'pending') {
          const sameIdentity =
            prevReq.registerNumberHash === registerHash &&
            prevReq.branchCode === input.branchCode &&
            prevReq.requestedRole === input.requestedRole &&
            prevReq.departmentId === input.departmentId &&
            prevReq.batchId === batchId &&
            prevReq.institutionalEmail === normalizedInstEmail;

          if (!sameIdentity) {
            throw new AppError(
              412,
              'failed-precondition',
              'A verification request is already pending review. Wait for review before changing institutional details.'
            );
          }

          return {
            autoVerified: false,
            verificationStatus: 'pending' as VerificationStatus,
            assignedRole: input.requestedRole as UserRole,
            matchedRosterId: (prevReq.matchedRosterId as string | null) ?? null,
            idempotentRetry: true,
            supersededContext: null,
          };
        }
      }

      if (rosterQuerySnap && !rosterQuerySnap.empty) {
        const claimedByOther = rosterQuerySnap.docs.some((docSnap) => {
          const data = docSnap.data();
          return (
            typeof data.claimedByUid === 'string' &&
            data.claimedByUid.length > 0 &&
            data.claimedByUid !== caller.uid
          );
        });
        if (claimedByOther) {
          throw new AppError(
            412,
            'failed-precondition',
            'Unable to verify these institutional details. Contact alumni@msgi.edu.in for assistance.'
          );
        }
      }

      let autoVerified = false;
      let matchedRosterId: string | null = null;
      let matchedRosterRef: admin.firestore.DocumentReference | null = null;

      if (emailsMatch && rosterQuerySnap && !rosterQuerySnap.empty) {
        for (const rosterDoc of rosterQuerySnap.docs) {
          const rosterData = rosterDoc.data();
          const unclaimed =
            (!rosterData.claimedByUid || rosterData.claimedByUid === caller.uid) &&
            (rosterData.claimStatus !== 'claimed' || rosterData.claimedByUid === caller.uid);

          if (
            unclaimed &&
            rosterData.eligible === true &&
            rosterData.normalizedEmail === authEmail &&
            rosterData.branchCode === input.branchCode &&
            rosterData.departmentId === input.departmentId &&
            rosterData.expectedRole === input.requestedRole &&
            rosterData.batchId === batchId &&
            typeof rosterData.registerNumberHash === 'string' &&
            constantTimeStringEqual(rosterData.registerNumberHash, registerHash)
          ) {
            autoVerified = true;
            matchedRosterId = rosterDoc.id;
            matchedRosterRef = rosterDoc.ref;
            break;
          }
        }
      }

      let supersededContext: {
        uid: string;
        role: UserRole;
        branchCode: string;
        departmentId: string;
        isActive: boolean;
      } | null = null;

      if (lockSnap.exists) {
        const lockData = lockSnap.data()!;
        const lockOwner = typeof lockData.claimedByUid === 'string' ? lockData.claimedByUid : '';
        if (lockOwner && lockOwner !== caller.uid) {
          const canSupersedePending = lockData.status === 'pending' && autoVerified;
          if (!canSupersedePending) {
            throw new AppError(
              412,
              'failed-precondition',
              'Unable to verify these institutional details. Contact alumni@msgi.edu.in for assistance.'
            );
          }
          const staleUserData = staleUserSnap?.exists ? staleUserSnap.data() : undefined;
          const staleRole: UserRole =
            staleUserData?.role === 'alumni' || staleUserData?.role === 'admin'
              ? staleUserData.role
              : 'student';
          supersededContext = {
            uid: lockOwner,
            role: staleRole,
            branchCode: String(staleUserData?.branchCode || input.branchCode),
            departmentId: String(staleUserData?.departmentId || input.departmentId),
            isActive: staleUserData?.isActive !== false,
          };
        }
      }

      const verificationStatus: VerificationStatus = autoVerified ? 'verified' : 'pending';
      const assignedRole: UserRole = input.requestedRole;
      const now = FieldValue.serverTimestamp();
      const displayName = input.fullName;
      const avatarUrl = caller.authRecord.photoURL || '';

      if (supersededContext) {
        const staleReqRef = this.db.collection('verificationRequests').doc(supersededContext.uid);
        const staleUserRef = this.db.collection('users').doc(supersededContext.uid);
        const staleStudentRef = this.db.collection('studentProfiles').doc(supersededContext.uid);
        const staleAlumniRef = this.db.collection('alumniProfiles').doc(supersededContext.uid);

        tx.set(
          staleReqRef,
          {
            status: 'rejected',
            reviewedAt: now,
            reviewedByUid: 'system:owner-verified',
            rejectionReason: 'Superseded after verified institutional owner claimed this record.',
          },
          { merge: true }
        );
        tx.set(
          staleUserRef,
          {
            verificationStatus: 'rejected',
            updatedAt: now,
          },
          { merge: true }
        );

        if (staleStudentSnap?.exists) {
          tx.update(staleStudentRef, {
            profileActive: false,
            seekingMentorship: false,
            seekingInternship: false,
            archivedReason: 'superseded_by_verified_owner',
            updatedAt: now,
          });
        }
        if (staleAlumniSnap?.exists) {
          tx.update(staleAlumniRef, {
            profileActive: false,
            isMentor: false,
            contactPermitted: false,
            archivedReason: 'superseded_by_verified_owner',
            updatedAt: now,
          });
        }
      }

      if (matchedRosterRef) {
        tx.update(matchedRosterRef, {
          claimedByUid: caller.uid,
          claimedAt: now,
          claimStatus: 'claimed',
          updatedAt: now,
        });
      }

      tx.set(lockRef, {
        lockId,
        branchCode: input.branchCode,
        registerNumberHash: registerHash,
        claimedByUid: caller.uid,
        claimedAt:
          lockSnap.exists && lockSnap.data()?.claimedByUid === caller.uid
            ? lockSnap.data()?.claimedAt ?? now
            : now,
        status: autoVerified ? 'claimed' : 'pending',
        matchedRosterId,
        updatedAt: now,
      });

      tx.set(
        userRef,
        {
          uid: caller.uid,
          email: authEmail,
          displayName,
          avatarUrl,
          role: assignedRole,
          verificationStatus,
          branchCode: input.branchCode,
          departmentId: input.departmentId,
          batchId,
          isActive: true,
          createdAt: userSnap.exists ? userSnap.data()?.createdAt ?? now : now,
          updatedAt: now,
          lastLoginAt: now,
        },
        { merge: true }
      );

      ensureRoleProfileInTransaction(tx, this.db, {
        uid: caller.uid,
        targetRole: assignedRole,
        profileActive: autoVerified,
        displayName,
        avatarUrl,
        branchCode: input.branchCode,
        departmentId: input.departmentId,
        batchId,
        admissionYear: input.admissionYear,
        graduationYear: input.graduationYear,
        currentAcademicYear: input.currentAcademicYear,
        currentCompany: input.currentCompany,
        currentJobTitle: input.currentJobTitle,
        registerNumber: normalizeRegisterNumber(input.registerNumber),
        institutionalEmail: normalizedInstEmail,
        verificationDocumentPath: input.verificationDocumentPath || '',
        existingStudentSnap: studentSnap,
        existingAlumniSnap: alumniSnap,
        existingStudentPrivateSnap: studentPrivateSnap,
        existingAlumniPrivateSnap: alumniPrivateSnap,
        now,
      });

      tx.set(verificationReqRef, {
        uid: caller.uid,
        email: authEmail,
        institutionalEmail: normalizedInstEmail,
        emailMismatch: !emailsMatch,
        fullName: displayName,
        requestedRole: assignedRole,
        branchCode: input.branchCode,
        departmentId: input.departmentId,
        batchId,
        admissionYear: input.admissionYear,
        graduationYear: input.graduationYear,
        currentAcademicYear: input.currentAcademicYear ?? null,
        currentCompany: input.currentCompany ?? null,
        currentJobTitle: input.currentJobTitle ?? null,
        registerNumberHash: registerHash,
        verificationDocumentPath: input.verificationDocumentPath || '',
        status: verificationStatus,
        matchedRosterId,
        submittedAt: now,
        reviewedAt: autoVerified ? now : null,
        reviewedByUid: autoVerified ? 'system:roster-auto' : null,
        rejectionReason: null,
      });

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: assignedRole,
          action: autoVerified
            ? 'INSTITUTIONAL_VERIFICATION_AUTO_APPROVED'
            : 'INSTITUTIONAL_VERIFICATION_SUBMITTED',
          targetType: 'verificationRequests',
          targetId: caller.uid,
          metadata: {
            branchCode: input.branchCode,
            departmentId: input.departmentId,
            batchId,
            matchedRosterId,
            emailMismatch: !emailsMatch,
          },
        })
      );

      return {
        autoVerified,
        verificationStatus,
        assignedRole,
        matchedRosterId,
        idempotentRetry: false,
        supersededContext,
      };
    });

    if (!txResult.idempotentRetry) {
      const claims: CustomClaimsPayload = {
        role: txResult.assignedRole,
        verificationStatus: txResult.verificationStatus,
        branchCode: input.branchCode,
        departmentId: input.departmentId,
        isActive: true,
      };
      await syncAuthClaims(this.auth, caller.uid, claims);
    }

    if (txResult.supersededContext) {
      const superseded = txResult.supersededContext;
      try {
        await Promise.all([
          syncAuthClaims(this.auth, superseded.uid, {
            role: superseded.role,
            verificationStatus: 'rejected',
            branchCode: superseded.branchCode,
            departmentId: superseded.departmentId,
            isActive: superseded.isActive,
          }),
          this.auth.revokeRefreshTokens(superseded.uid),
        ]);
      } catch (err) {
        console.error('Failed to synchronize claims for superseded user', {
          supersededUid: superseded.uid,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    return {
      ok: true,
      verificationStatus: txResult.verificationStatus,
      role: txResult.assignedRole,
      autoVerified: txResult.autoVerified,
      matchedRosterId: txResult.matchedRosterId,
    };
  }
}
