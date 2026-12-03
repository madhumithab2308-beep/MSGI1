import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { CallableOptions, HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  CustomClaimsPayload,
  INITIAL_ADMIN_BOOTSTRAP_SECRET,
  ROSTER_HASH_PEPPER,
  UserRole,
  VerificationStatus,
  assertActiveVerifiedCaller,
  assertAdmin,
  buildAuditLogPayload,
  cleanupVerificationDocumentObject,
  constantTimeStringEqual,
  getBootstrapSecret,
  hashRegisterNumber,
  normalizeEmail,
  normalizeRegisterNumber,
  revokeAuthClaimsForDeactivatedUser,
  syncAuthClaims,
  writeAuditLog,
} from './helpers';
import { ensureRoleProfileInTransaction } from './profileProvisioning';
import { enforceRateLimit } from './rateLimit';
import {
  applyRevokeUserLocationInTransaction,
  extractCountedCityFromUserLocation,
  readUserShardsInTransaction,
} from './shared/locationAggregation';
import {
  approveUserVerificationSchema,
  createInitialAdminSchema,
  importInstitutionalRosterSchema,
  rejectUserVerificationSchema,
  setUserActiveStatusSchema,
  setUserRoleSchema,
  submitInstitutionalVerificationSchema,
} from './validation';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();

const IS_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';

const BASE_CALLABLE_OPTIONS: CallableOptions = {
  enforceAppCheck: !IS_EMULATOR,
};

function parseOrThrow<T>(
  schema: {
    safeParse: (
      input: unknown
    ) => { success: true; data: T } | { success: false; error: { issues: Array<{ message: string }> } };
  },
  raw: unknown
): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Invalid request payload.';
    throw new HttpsError('invalid-argument', firstMsg);
  }
  return parsed.data;
}

/**
 * Step 2 Server-Authoritative Institutional Verification Submission.
 * Requires verified Firebase Auth email matching institutionalEmail for automated roster matching,
 * and atomically claims register locks and roster entries inside a Firestore transaction.
 */
export const submitInstitutionalVerification = onCall(
  {
    ...BASE_CALLABLE_OPTIONS,
    consumeAppCheckToken: !IS_EMULATOR,
    secrets: [ROSTER_HASH_PEPPER],
  },
  async (request) => {
    const caller = await assertActiveVerifiedCaller(request, db);
    const input = parseOrThrow(submitInstitutionalVerificationSchema, request.data);

    if (
      input.verificationDocumentPath &&
      !input.verificationDocumentPath.startsWith(`verification-documents/${caller.uid}/`)
    ) {
      throw new HttpsError(
        'permission-denied',
        'Verification document path must belong to your account.'
      );
    }

    await enforceRateLimit(db, caller.uid, 'submitInstitutionalVerification');

    const batchId = `${input.branchCode}-${input.admissionYear}-${input.graduationYear}`;
    const authEmail = caller.email;
    const normalizedInstEmail = normalizeEmail(input.institutionalEmail);
    const emailsMatch = authEmail === normalizedInstEmail;
    const registerHash = hashRegisterNumber(input.registerNumber);
    const lockId = `${input.branchCode}_${registerHash}`;

    const userRef = db.collection('users').doc(caller.uid);
    const verificationReqRef = db.collection('verificationRequests').doc(caller.uid);
    const lockRef = db.collection('registerLocks').doc(lockId);
    const studentRef = db.collection('studentProfiles').doc(caller.uid);
    const alumniRef = db.collection('alumniProfiles').doc(caller.uid);
    const studentPrivateRef = studentRef.collection('private').doc('academic');
    const alumniPrivateRef = alumniRef.collection('private').doc('academic');

    const txResult = await db.runTransaction(async (tx) => {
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
            tx.get(db.collection('users').doc(supersededPendingUid)),
            tx.get(db.collection('studentProfiles').doc(supersededPendingUid)),
            tx.get(db.collection('alumniProfiles').doc(supersededPendingUid)),
          ])
        : [null, null, null];

      // Only query institutionalRoster when the authoritative Auth email matches
      // the submitted institutional email, preventing institutional email spoofing.
      const rosterQuerySnap = emailsMatch
        ? await tx.get(
            db
              .collection('institutionalRoster')
              .where('branchCode', '==', input.branchCode)
              .where('registerNumberHash', '==', registerHash)
              .limit(10)
          )
        : null;

      if (userSnap.exists) {
        const existing = userSnap.data()!;
        if (existing.isActive === false) {
          throw new HttpsError('permission-denied', 'Your account has been deactivated.');
        }
        if (existing.verificationStatus === 'verified') {
          throw new HttpsError('already-exists', 'Your institutional account is already verified.');
        }
      }

      if (reqSnap.exists) {
        const prevReq = reqSnap.data()!;
        if (prevReq.status === 'verified') {
          throw new HttpsError('already-exists', 'Your institutional account is already verified.');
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
            throw new HttpsError(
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
          };
        }
      }

      // Check existing roster claims across matching docs (guards against duplicate roster rows).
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
          throw new HttpsError(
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
            throw new HttpsError(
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
        const staleReqRef = db.collection('verificationRequests').doc(supersededContext.uid);
        const staleUserRef = db.collection('users').doc(supersededContext.uid);
        const staleStudentRef = db.collection('studentProfiles').doc(supersededContext.uid);
        const staleAlumniRef = db.collection('alumniProfiles').doc(supersededContext.uid);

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

      ensureRoleProfileInTransaction(tx, db, {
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
        db.collection('auditLogs').doc(),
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
      await syncAuthClaims(caller.uid, claims);
    }

    if (txResult.supersededContext) {
      const superseded = txResult.supersededContext;
      try {
        await Promise.all([
          syncAuthClaims(superseded.uid, {
            role: superseded.role,
            verificationStatus: 'rejected',
            branchCode: superseded.branchCode,
            departmentId: superseded.departmentId,
            isActive: superseded.isActive,
          }),
          admin.auth().revokeRefreshTokens(superseded.uid),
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
    };
  }
);

/**
 * Admin-only approval of a pending or previously rejected verification request.
 * Handles role-switching profile provisioning and register-lock promotion atomically.
 */
export const approveUserVerification = onCall(BASE_CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  await enforceRateLimit(db, adminCaller.uid, 'approveUserVerification');
  const input = parseOrThrow(approveUserVerificationSchema, request.data);

  const userRef = db.collection('users').doc(input.targetUid);
  const reqRef = db.collection('verificationRequests').doc(input.targetUid);
  const studentRef = db.collection('studentProfiles').doc(input.targetUid);
  const alumniRef = db.collection('alumniProfiles').doc(input.targetUid);
  const studentPrivateRef = studentRef.collection('private').doc('academic');
  const alumniPrivateRef = alumniRef.collection('private').doc('academic');
  const locRef = db.collection('userLocations').doc(input.targetUid);

  const txResult = await db.runTransaction(async (tx) => {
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
      throw new HttpsError('not-found', 'User or verification request not found.');
    }

    const userData = userSnap.data()!;
    const reqData = reqSnap.data()!;
    if (userData.isActive !== true) {
      throw new HttpsError(
        'failed-precondition',
        'Cannot approve a deactivated account. Reactivate the user account first.'
      );
    }
    const lockId =
      typeof reqData.branchCode === 'string' && typeof reqData.registerNumberHash === 'string'
        ? `${reqData.branchCode}_${reqData.registerNumberHash}`
        : null;
    const lockRef = lockId ? db.collection('registerLocks').doc(lockId) : null;
    const lockSnap = lockRef ? await tx.get(lockRef) : null;

    if (lockSnap?.exists) {
      const lockOwner = lockSnap.data()?.claimedByUid;
      if (lockOwner && lockOwner !== input.targetUid && lockSnap.data()?.status === 'claimed') {
        throw new HttpsError(
          'failed-precondition',
          'Cannot approve: institutional register identity is already claimed by another verified user.'
        );
      }
    }

    const finalRole: UserRole =
      input.role ?? (reqData.requestedRole === 'alumni' ? 'alumni' : 'student');
    const shouldRevokeLocation = finalRole !== 'alumni';
    const countedCityId = shouldRevokeLocation
      ? extractCountedCityFromUserLocation(locSnap)
      : null;
    const locShardMap = countedCityId
      ? await readUserShardsInTransaction(tx, db, input.targetUid, [countedCityId])
      : new Map();
    const now = FieldValue.serverTimestamp();
    const branchCode = String(userData.branchCode || reqData.branchCode);
    const departmentId = String(userData.departmentId || reqData.departmentId);
    const batchId = String(userData.batchId || reqData.batchId);

    ensureRoleProfileInTransaction(tx, db, {
      uid: input.targetUid,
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
          claimedByUid: input.targetUid,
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
      reviewedByUid: adminCaller.uid,
      reviewNote: input.note || null,
      rejectionReason: null,
    });

    if (shouldRevokeLocation) {
      applyRevokeUserLocationInTransaction({
        tx,
        db,
        uid: input.targetUid,
        locSnap,
        shardStateMap: locShardMap,
        revokedReason: 'role_changed',
        now,
      });
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: adminCaller.uid,
        actorRole: 'admin',
        action: 'VERIFICATION_APPROVED',
        targetType: 'users',
        targetId: input.targetUid,
        metadata: {
          assignedRole: finalRole,
          previousRequestedRole: reqData.requestedRole,
          note: input.note || null,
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

  await syncAuthClaims(input.targetUid, {
    role: txResult.finalRole,
    verificationStatus: 'verified',
    branchCode: txResult.branchCode,
    departmentId: txResult.departmentId,
    isActive: txResult.isActive,
  });

  return {
    ok: true,
    uid: input.targetUid,
    role: txResult.finalRole,
    verificationStatus: 'verified',
  };
});

/**
 * Admin-only rejection of a verification request.
 * Releases pending register locks held by targetUid, revokes refresh tokens, and cleans up rejected verification docs.
 */
export const rejectUserVerification = onCall(BASE_CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  await enforceRateLimit(db, adminCaller.uid, 'rejectUserVerification');
  const input = parseOrThrow(rejectUserVerificationSchema, request.data);

  const userRef = db.collection('users').doc(input.targetUid);
  const reqRef = db.collection('verificationRequests').doc(input.targetUid);
  const studentRef = db.collection('studentProfiles').doc(input.targetUid);
  const alumniRef = db.collection('alumniProfiles').doc(input.targetUid);
  const locRef = db.collection('userLocations').doc(input.targetUid);

  const txResult = await db.runTransaction(async (tx) => {
    const [userSnap, reqSnap, studentSnap, alumniSnap, locSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(reqRef),
      tx.get(studentRef),
      tx.get(alumniRef),
      tx.get(locRef),
    ]);

    if (!userSnap.exists || !reqSnap.exists) {
      throw new HttpsError('not-found', 'User or verification request not found.');
    }

    const userData = userSnap.data()!;
    const reqData = reqSnap.data()!;
    if (userData.isActive !== true) {
      throw new HttpsError(
        'failed-precondition',
        'Cannot approve a deactivated account. Reactivate the user account first.'
      );
    }
    const lockId =
      typeof reqData.branchCode === 'string' && typeof reqData.registerNumberHash === 'string'
        ? `${reqData.branchCode}_${reqData.registerNumberHash}`
        : null;
    const lockRef = lockId ? db.collection('registerLocks').doc(lockId) : null;
    const lockSnap = lockRef ? await tx.get(lockRef) : null;
    const countedCityId = extractCountedCityFromUserLocation(locSnap);
    const locShardMap = countedCityId
      ? await readUserShardsInTransaction(tx, db, input.targetUid, [countedCityId])
      : new Map();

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
      reviewedByUid: adminCaller.uid,
      rejectionReason: input.reason,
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
      db,
      uid: input.targetUid,
      locSnap,
      shardStateMap: locShardMap,
      revokedReason: 'verification_rejected',
      now,
    });

    let releasedPendingLock = false;
    if (
      lockRef &&
      lockSnap?.exists &&
      lockSnap.data()?.claimedByUid === input.targetUid &&
      lockSnap.data()?.status === 'pending'
    ) {
      tx.delete(lockRef);
      releasedPendingLock = true;
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: adminCaller.uid,
        actorRole: 'admin',
        action: 'VERIFICATION_REJECTED',
        targetType: 'users',
        targetId: input.targetUid,
        metadata: {
          reason: input.reason,
          releasedPendingLock,
        },
      })
    );

    return {
      currentRole,
      branchCode: String(userData.branchCode || reqData.branchCode),
      departmentId: String(userData.departmentId || reqData.departmentId),
      isActive: userData.isActive !== false,
      verificationDocumentPath: reqData.verificationDocumentPath,
    };
  });

  const [, , cleanupResult] = await Promise.all([
    syncAuthClaims(input.targetUid, {
      role: txResult.currentRole,
      verificationStatus: 'rejected',
      branchCode: txResult.branchCode,
      departmentId: txResult.departmentId,
      isActive: txResult.isActive,
    }),
    admin.auth().revokeRefreshTokens(input.targetUid),
    cleanupVerificationDocumentObject(txResult.verificationDocumentPath, input.targetUid),
  ]);

  return {
    ok: true,
    uid: input.targetUid,
    verificationStatus: 'rejected',
    documentCleanedUp: cleanupResult.deleted,
  };
});

/**
 * Admin-only RBAC role management.
 * Provisions missing target role profile, safely archives old role profile, updates claims,
 * and immediately revokes refresh tokens when roles change or admins are demoted.
 */
export const setUserRole = onCall(BASE_CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  await enforceRateLimit(db, adminCaller.uid, 'setUserRole');
  const input = parseOrThrow(setUserRoleSchema, request.data);

  const userRef = db.collection('users').doc(input.targetUid);
  const reqRef = db.collection('verificationRequests').doc(input.targetUid);
  const studentRef = db.collection('studentProfiles').doc(input.targetUid);
  const alumniRef = db.collection('alumniProfiles').doc(input.targetUid);
  const studentPrivateRef = studentRef.collection('private').doc('academic');
  const alumniPrivateRef = alumniRef.collection('private').doc('academic');
  const locRef = db.collection('userLocations').doc(input.targetUid);

  const txResult = await db.runTransaction(async (tx) => {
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

    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Target user document does not exist.');
    }

    const userData = userSnap.data()!;
    const previousRole = userData.role as UserRole;

    // Prevent removing admin role from the sole remaining active verified administrator.
    if (previousRole === 'admin' && input.role !== 'admin') {
      const activeAdminsSnap = await tx.get(
        db
          .collection('users')
          .where('role', '==', 'admin')
          .where('isActive', '==', true)
          .limit(3)
      );
      const otherActiveAdmins = activeAdminsSnap.docs.filter(
        (docSnap) => docSnap.id !== input.targetUid && docSnap.data()?.verificationStatus === 'verified'
      );
      if (otherActiveAdmins.length === 0) {
        throw new HttpsError(
          'failed-precondition',
          'Cannot remove admin role from the sole remaining active administrator.'
        );
      }
    }

    const verificationStatus: VerificationStatus =
      userData.verificationStatus === 'verified' || userData.verificationStatus === 'rejected'
        ? userData.verificationStatus
        : 'pending';

    const now = FieldValue.serverTimestamp();
    const branchCode = String(userData.branchCode || 'MSEC');
    const departmentId = String(userData.departmentId || 'CSE');
    const batchId = String(userData.batchId || `${branchCode}-2021-2025`);
    const reqData = reqSnap.exists ? reqSnap.data() : undefined;

    const shouldRevokeLocationForRole =
      input.role !== 'alumni' || verificationStatus !== 'verified';
    const countedCityIdRole = shouldRevokeLocationForRole
      ? extractCountedCityFromUserLocation(locSnap)
      : null;
    const locShardMapRole = countedCityIdRole
      ? await readUserShardsInTransaction(tx, db, input.targetUid, [countedCityIdRole])
      : new Map();

    if (verificationStatus === 'verified' && (input.role === 'student' || input.role === 'alumni')) {
      ensureRoleProfileInTransaction(tx, db, {
        uid: input.targetUid,
        targetRole: input.role,
        profileActive: userData.isActive === true,
        displayName: String(userData.displayName || 'MSGI Member'),
        avatarUrl: String(userData.avatarUrl || ''),
        branchCode,
        departmentId,
        batchId,
        admissionYear: Number(reqData?.admissionYear || 2021),
        graduationYear: Number(reqData?.graduationYear || 2025),
        currentAcademicYear:
          typeof reqData?.currentAcademicYear === 'number' ? reqData.currentAcademicYear : 1,
        currentCompany:
          typeof reqData?.currentCompany === 'string' ? reqData.currentCompany : undefined,
        currentJobTitle:
          typeof reqData?.currentJobTitle === 'string' ? reqData.currentJobTitle : undefined,
        existingStudentSnap: studentSnap,
        existingAlumniSnap: alumniSnap,
        existingStudentPrivateSnap: studentPrivateSnap,
        existingAlumniPrivateSnap: alumniPrivateSnap,
        now,
      });
    }

    tx.update(userRef, {
      role: input.role,
      updatedAt: now,
    });

    if (shouldRevokeLocationForRole) {
      applyRevokeUserLocationInTransaction({
        tx,
        db,
        uid: input.targetUid,
        locSnap,
        shardStateMap: locShardMapRole,
        revokedReason: 'role_changed',
        now,
      });
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: adminCaller.uid,
        actorRole: 'admin',
        action: 'ROLE_UPDATED',
        targetType: 'users',
        targetId: input.targetUid,
        metadata: {
          previousRole,
          newRole: input.role,
        },
      })
    );

    return {
      previousRole,
      verificationStatus,
      branchCode,
      departmentId,
      isActive: userData.isActive !== false,
    };
  });

  await syncAuthClaims(input.targetUid, {
    role: input.role,
    verificationStatus: txResult.verificationStatus,
    branchCode: txResult.branchCode,
    departmentId: txResult.departmentId,
    isActive: txResult.isActive,
  });

  if (txResult.previousRole !== input.role) {
    await admin.auth().revokeRefreshTokens(input.targetUid);
  }

  return { ok: true, uid: input.targetUid, role: input.role };
});

/**
 * Admin-only account activation/deactivation toggle.
 * Revokes refresh tokens, clears obsolete claims on deactivation, and prevents locking out the last admin.
 */
export const setUserActiveStatus = onCall(BASE_CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  await enforceRateLimit(db, adminCaller.uid, 'setUserActiveStatus');
  const input = parseOrThrow(setUserActiveStatusSchema, request.data);

  if (input.targetUid === adminCaller.uid && !input.isActive) {
    throw new HttpsError('failed-precondition', 'Administrators cannot deactivate themselves.');
  }

  const userRef = db.collection('users').doc(input.targetUid);
  const studentRef = db.collection('studentProfiles').doc(input.targetUid);
  const alumniRef = db.collection('alumniProfiles').doc(input.targetUid);
  const locRef = db.collection('userLocations').doc(input.targetUid);

  const txResult = await db.runTransaction(async (tx) => {
    const [userSnap, studentSnap, alumniSnap, locSnap] = await Promise.all([
      tx.get(userRef),
      tx.get(studentRef),
      tx.get(alumniRef),
      tx.get(locRef),
    ]);
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Target user document does not exist.');
    }

    const userData = userSnap.data()!;
    if (!input.isActive && userData.role === 'admin') {
      const activeAdminsSnap = await tx.get(
        db
          .collection('users')
          .where('role', '==', 'admin')
          .where('isActive', '==', true)
          .limit(3)
      );
      const remainingAdmins = activeAdminsSnap.docs.filter(
        (docSnap) => docSnap.id !== input.targetUid && docSnap.data()?.verificationStatus === 'verified'
      );
      if (remainingAdmins.length === 0) {
        throw new HttpsError(
          'failed-precondition',
          'Cannot deactivate the sole remaining active administrator.'
        );
      }
    }

    const now = FieldValue.serverTimestamp();
    const role = (userData.role as UserRole) || 'student';
    const verificationStatus = (userData.verificationStatus as VerificationStatus) || 'pending';

    const countedCityIdDeact = !input.isActive
      ? extractCountedCityFromUserLocation(locSnap)
      : null;
    const locShardMapDeact = countedCityIdDeact
      ? await readUserShardsInTransaction(tx, db, input.targetUid, [countedCityIdDeact])
      : new Map();

    tx.update(userRef, {
      isActive: input.isActive,
      updatedAt: now,
    });

    if (!input.isActive) {
      if (studentSnap.exists) {
        tx.update(studentRef, {
          profileActive: false,
          seekingMentorship: false,
          seekingInternship: false,
          archivedReason: 'account_deactivated',
          updatedAt: now,
        });
      }
      if (alumniSnap.exists) {
        tx.update(alumniRef, {
          profileActive: false,
          isMentor: false,
          contactPermitted: false,
          archivedReason: 'account_deactivated',
          updatedAt: now,
        });
      }
      applyRevokeUserLocationInTransaction({
        tx,
        db,
        uid: input.targetUid,
        locSnap,
        shardStateMap: locShardMapDeact,
        revokedReason: 'account_deactivated',
        now,
      });
    } else if (verificationStatus === 'verified') {
      if (role === 'student' && studentSnap.exists) {
        tx.update(studentRef, {
          profileActive: true,
          archivedReason: FieldValue.delete(),
          updatedAt: now,
        });
      } else if (role === 'alumni' && alumniSnap.exists) {
        tx.update(alumniRef, {
          profileActive: true,
          archivedReason: FieldValue.delete(),
          updatedAt: now,
        });
      }
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: adminCaller.uid,
        actorRole: 'admin',
        action: input.isActive ? 'ACCOUNT_ACTIVATED' : 'ACCOUNT_DEACTIVATED',
        targetType: 'users',
        targetId: input.targetUid,
        metadata: { reason: input.reason || null },
      })
    );

    return {
      role,
      verificationStatus,
      branchCode: String(userData.branchCode || 'MSEC'),
      departmentId: String(userData.departmentId || 'CSE'),
    };
  });

  if (!input.isActive) {
    await Promise.all([
      admin.auth().updateUser(input.targetUid, { disabled: true }),
      revokeAuthClaimsForDeactivatedUser(input.targetUid),
      admin.auth().revokeRefreshTokens(input.targetUid),
    ]);
  } else {
    await admin.auth().updateUser(input.targetUid, { disabled: false });
    await syncAuthClaims(input.targetUid, {
      role: txResult.role,
      verificationStatus: txResult.verificationStatus,
      branchCode: txResult.branchCode,
      departmentId: txResult.departmentId,
      isActive: true,
    });
  }

  return { ok: true, uid: input.targetUid, isActive: input.isActive };
});

/**
 * Restricted Initial Administrator Bootstrap.
 * Uses Secret Manager (`INITIAL_ADMIN_BOOTSTRAP_SECRET`), fails closed when unavailable,
 * enforces rate limits, and uses a transactional `system/bootstrap` singleton lock.
 */
export const createInitialAdmin = onCall(
  {
    ...BASE_CALLABLE_OPTIONS,
    consumeAppCheckToken: !IS_EMULATOR,
    secrets: [INITIAL_ADMIN_BOOTSTRAP_SECRET],
  },
  async (request) => {
    const caller = await assertActiveVerifiedCaller(request, db);
    const input = parseOrThrow(createInitialAdminSchema, request.data);

    await enforceRateLimit(db, caller.uid, 'createInitialAdmin');

    // Fail closed if bootstrap secret is unavailable; never log secret values.
    const configuredSecret = getBootstrapSecret();
    if (!constantTimeStringEqual(input.bootstrapSecret, configuredSecret)) {
      await writeAuditLog(db, {
        actorUid: caller.uid,
        actorRole: 'unprivileged',
        action: 'INITIAL_ADMIN_BOOTSTRAP_DENIED',
        targetType: 'system',
        targetId: 'bootstrap',
        metadata: { reason: 'invalid_secret' },
      });
      throw new HttpsError('permission-denied', 'Invalid bootstrap secret.');
    }

    const bootstrapRef = db.collection('system').doc('bootstrap');
    const userRef = db.collection('users').doc(caller.uid);
    const batchId = `${input.branchCode}-ADMIN`;

    await db.runTransaction(async (tx) => {
      const [bootstrapSnap, existingAdminsSnap, existingUserSnap] = await Promise.all([
        tx.get(bootstrapRef),
        tx.get(db.collection('users').where('role', '==', 'admin').limit(1)),
        tx.get(userRef),
      ]);

      if (bootstrapSnap.exists && bootstrapSnap.data()?.initialized === true) {
        throw new HttpsError(
          'failed-precondition',
          'Initial administrator bootstrap has already been completed.'
        );
      }

      if (!existingAdminsSnap.empty) {
        throw new HttpsError(
          'failed-precondition',
          'An administrator already exists. Further role changes require an existing admin.'
        );
      }

      const now = FieldValue.serverTimestamp();

      tx.set(bootstrapRef, {
        initialized: true,
        adminUid: caller.uid,
        branchCode: input.branchCode,
        departmentId: input.departmentId,
        bootstrappedAt: now,
      });

      tx.set(userRef, {
        uid: caller.uid,
        email: caller.email,
        displayName: input.fullName,
        avatarUrl: caller.authRecord.photoURL || '',
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: input.branchCode,
        departmentId: input.departmentId,
        batchId,
        isActive: true,
        createdAt: existingUserSnap.exists ? existingUserSnap.data()?.createdAt ?? now : now,
        updatedAt: now,
        lastLoginAt: now,
      });

      tx.set(
        db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: 'admin',
          action: 'INITIAL_ADMIN_BOOTSTRAPPED',
          targetType: 'system',
          targetId: 'bootstrap',
          metadata: {
            adminUid: caller.uid,
            branchCode: input.branchCode,
            departmentId: input.departmentId,
          },
        })
      );
    });

    await syncAuthClaims(caller.uid, {
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: input.branchCode,
      departmentId: input.departmentId,
      isActive: true,
    });

    return { ok: true, uid: caller.uid, role: 'admin', verificationStatus: 'verified' };
  }
);

/**
 * Admin-only institutional roster import for automated student/alumni verification.
 * Uses Secret Manager pepper (`ROSTER_HASH_PEPPER`), rejects duplicate register numbers within batch,
 * and preserves existing claim metadata on re-import.
 */
export const importInstitutionalRoster = onCall(
  {
    ...BASE_CALLABLE_OPTIONS,
    secrets: [ROSTER_HASH_PEPPER],
  },
  async (request) => {
    const adminCaller = await assertAdmin(request, db);
    await enforceRateLimit(db, adminCaller.uid, 'importInstitutionalRoster');
    const input = parseOrThrow(importInstitutionalRosterSchema, request.data);

    const prepared = input.records.map((record) => {
      const normalizedEmail = normalizeEmail(record.email);
      const regHash = hashRegisterNumber(record.registerNumber);
      const docId = `${record.branchCode}_${regHash}`;
      return {
        docId,
        normalizedEmail,
        regHash,
        record,
      };
    });

    const seenDocIds = new Set<string>();
    for (const item of prepared) {
      if (seenDocIds.has(item.docId)) {
        throw new HttpsError(
          'invalid-argument',
          'Duplicate register number detected within roster import batch.'
        );
      }
      seenDocIds.add(item.docId);
    }

    await db.runTransaction(async (tx) => {
      const docRefs = prepared.map((item) => db.collection('institutionalRoster').doc(item.docId));
      const existingSnaps = await Promise.all(docRefs.map((ref) => tx.get(ref)));
      const now = FieldValue.serverTimestamp();

      for (let i = 0; i < prepared.length; i += 1) {
        const item = prepared[i];
        const snap = existingSnaps[i];
        const existingData = snap.exists ? snap.data() : undefined;

        tx.set(
          docRefs[i],
          {
            normalizedEmail: item.normalizedEmail,
            registerNumberHash: item.regHash,
            branchCode: item.record.branchCode,
            departmentId: item.record.departmentId,
            batchId: item.record.batchId,
            expectedRole: item.record.expectedRole,
            eligible: item.record.eligible,
            claimStatus: existingData?.claimStatus ?? 'unclaimed',
            claimedByUid: existingData?.claimedByUid ?? null,
            claimedAt: existingData?.claimedAt ?? null,
            updatedAt: now,
            importedByUid: adminCaller.uid,
          },
          { merge: true }
        );
      }

      tx.set(
        db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: adminCaller.uid,
          actorRole: 'admin',
          action: 'ROSTER_IMPORTED',
          targetType: 'institutionalRoster',
          targetId: 'batch',
          metadata: { count: prepared.length },
        })
      );
    });

    return { ok: true, importedCount: prepared.length };
  }
);

export {
  sendConnectionRequest,
  respondToConnectionRequest,
  cancelConnectionRequest,
  submitMentorshipRequest,
  respondToMentorshipRequest,
  cancelMentorshipRequest,
} from './networking';

export {
  reportContent,
  resolveContentReport,
} from './moderation';

export {
  syncStudentSearchKeywords,
  syncAlumniSearchKeywords,
} from './searchKeywordsSync';

export {
  enableAlumniLocationSharing,
  updateAlumniLocation,
  disableAlumniLocationSharing,
  getAlumniMapDiscovery,
  syncAlumniLocationOnProfileWrite,
  syncGeoChapterSummaryOnShardWrite,
  reconcileGeoChapterSummaries,
} from './locationDiscovery';

export {
  createCareerJob,
  updateCareerJob,
  transitionCareerJobStatus,
  submitCareerApplication,
  withdrawCareerApplication,
  updateCareerApplicationStatus,
  getCareerApplicationResumeAccess,
  moderateCareerJob,
} from './careers';
