import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { CallableOptions, HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  assertVerifiedMemberCaller,
  buildAuditLogPayload,
} from './helpers';
import { enforceRateLimit } from './rateLimit';
import { enqueueNotificationInTransaction } from './shared/notifications';
import { buildPublicSnapshot } from './shared/snapshots';
import {
  cancelConnectionRequestSchema,
  cancelMentorshipRequestSchema,
  respondToConnectionRequestSchema,
  respondToMentorshipRequestSchema,
  sendConnectionRequestSchema,
  submitMentorshipRequestSchema,
} from './validation';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();
const IS_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';

const CALLABLE_OPTIONS: CallableOptions = {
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

function buildPairLock(uidA: string, uidB: string): {
  participantUidsSorted: [string, string];
  lockId: string;
  legacyPairId: string;
} {
  const participantUidsSorted: [string, string] = uidA < uidB ? [uidA, uidB] : [uidB, uidA];
  const pairKey = JSON.stringify(participantUidsSorted);
  const lockId = crypto.createHash('sha256').update(pairKey).digest('hex').slice(0, 40);
  const legacyPairId = `${participantUidsSorted[0]}__${participantUidsSorted[1]}`;
  return { participantUidsSorted, lockId, legacyPairId };
}

export const sendConnectionRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  await enforceRateLimit(db, caller.uid, 'sendConnectionRequest');
  const input = parseOrThrow(sendConnectionRequestSchema, request.data);

  if (input.receiverUid === caller.uid) {
    throw new HttpsError('invalid-argument', 'You cannot send a connection request to yourself.');
  }

  const { participantUidsSorted, lockId, legacyPairId } = buildPairLock(
    caller.uid,
    input.receiverUid
  );
  const lockRef = db.collection('connectionActiveLocks').doc(lockId);
  const legacyConnRef = db.collection('connectionRequests').doc(legacyPairId);
  const connRef = db.collection('connectionRequests').doc();
  const requestId = connRef.id;
  const senderUserRef = db.collection('users').doc(caller.uid);
  const receiverUserRef = db.collection('users').doc(input.receiverUid);
  const senderStudentRef = db.collection('studentProfiles').doc(caller.uid);
  const senderAlumniRef = db.collection('alumniProfiles').doc(caller.uid);
  const receiverStudentRef = db.collection('studentProfiles').doc(input.receiverUid);
  const receiverAlumniRef = db.collection('alumniProfiles').doc(input.receiverUid);

  await db.runTransaction(async (tx) => {
    const [
      lockSnap,
      legacyConnSnap,
      senderUserSnap,
      receiverUserSnap,
      senderStudentSnap,
      senderAlumniSnap,
      receiverStudentSnap,
      receiverAlumniSnap,
    ] = await Promise.all([
      tx.get(lockRef),
      tx.get(legacyConnRef),
      tx.get(senderUserRef),
      tx.get(receiverUserRef),
      tx.get(senderStudentRef),
      tx.get(senderAlumniRef),
      tx.get(receiverStudentRef),
      tx.get(receiverAlumniRef),
    ]);

    if (!senderUserSnap.exists || senderUserSnap.data()?.isActive !== true) {
      throw new HttpsError('permission-denied', 'Your account is not active.');
    }

    if (!receiverUserSnap.exists) {
      throw new HttpsError('not-found', 'Target member account was not found.');
    }

    const receiverUserData = receiverUserSnap.data()!;
    if (
      receiverUserData.isActive !== true ||
      receiverUserData.verificationStatus !== 'verified'
    ) {
      throw new HttpsError(
        'failed-precondition',
        'Connections can only be sent to active, verified MSGI members.'
      );
    }

    const senderSnapshot = buildPublicSnapshot({
      uid: caller.uid,
      userData: senderUserSnap.data()!,
      studentData: senderStudentSnap.exists ? senderStudentSnap.data() : undefined,
      alumniData: senderAlumniSnap.exists ? senderAlumniSnap.data() : undefined,
    });

    const receiverSnapshot = buildPublicSnapshot({
      uid: input.receiverUid,
      userData: receiverUserData,
      studentData: receiverStudentSnap.exists ? receiverStudentSnap.data() : undefined,
      alumniData: receiverAlumniSnap.exists ? receiverAlumniSnap.data() : undefined,
    });

    if (!senderSnapshot.profileActive) {
      throw new HttpsError(
        'failed-precondition',
        'Your profile must be active to send connection requests.'
      );
    }

    if (!receiverSnapshot.profileActive) {
      throw new HttpsError(
        'failed-precondition',
        'This member profile is not currently active in the directory.'
      );
    }

    const activeState = lockSnap.exists
      ? lockSnap.data()!
      : legacyConnSnap.exists
        ? legacyConnSnap.data()!
        : null;

    if (activeState) {
      if (activeState.status === 'accepted') {
        throw new HttpsError('already-exists', 'You are already connected with this member.');
      }
      if (activeState.status === 'pending') {
        if (activeState.senderUid === caller.uid) {
          throw new HttpsError(
            'already-exists',
            'You already have a pending connection request to this member.'
          );
        }
        throw new HttpsError(
          'already-exists',
          'This member has already sent you a pending connection request.'
        );
      }
    }

    const now = FieldValue.serverTimestamp();
    const trimmedMessage = (input.message || '').trim();

    tx.set(connRef, {
      requestId,
      pairLockId: lockId,
      participantUids: [caller.uid, input.receiverUid],
      senderUid: caller.uid,
      receiverUid: input.receiverUid,
      senderName: senderSnapshot.displayName,
      senderRole: senderSnapshot.role,
      senderBranchCode: senderSnapshot.branchCode,
      senderDepartmentId: senderSnapshot.departmentId,
      senderBatchId: senderSnapshot.batchId,
      senderAvatarUrl: senderSnapshot.avatarUrl,
      senderHeadline: senderSnapshot.headline,
      receiverName: receiverSnapshot.displayName,
      receiverRole: receiverSnapshot.role,
      receiverBranchCode: receiverSnapshot.branchCode,
      receiverDepartmentId: receiverSnapshot.departmentId,
      receiverBatchId: receiverSnapshot.batchId,
      receiverAvatarUrl: receiverSnapshot.avatarUrl,
      receiverHeadline: receiverSnapshot.headline,
      status: 'pending',
      message: trimmedMessage,
      createdAt: now,
      updatedAt: now,
      respondedAt: null,
    });

    tx.set(lockRef, {
      lockId,
      participantUids: participantUidsSorted,
      activeRequestId: requestId,
      senderUid: caller.uid,
      receiverUid: input.receiverUid,
      status: 'pending',
      updatedAt: now,
    });

    enqueueNotificationInTransaction(
      db,
      tx,
      {
        recipientUid: input.receiverUid,
        actorUid: caller.uid,
        title: `${senderSnapshot.displayName} sent you a connection request`,
        message: trimmedMessage || `${senderSnapshot.branchCode} • ${senderSnapshot.departmentId}`,
        category: 'network',
        targetTab: 'dashboard',
        relatedId: requestId,
      },
      now
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CONNECTION_REQUEST_SENT',
        targetType: 'connectionRequests',
        targetId: requestId,
        metadata: { receiverUid: input.receiverUid },
      })
    );
  });

  return { ok: true, requestId, status: 'pending' };
});

export const respondToConnectionRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  await enforceRateLimit(db, caller.uid, 'respondToConnectionRequest');
  const input = parseOrThrow(respondToConnectionRequestSchema, request.data);

  const connRef = db.collection('connectionRequests').doc(input.requestId);
  const nextStatus = input.decision === 'accept' ? 'accepted' : 'rejected';

  await db.runTransaction(async (tx) => {
    const connSnap = await tx.get(connRef);
    if (!connSnap.exists) {
      throw new HttpsError('not-found', 'Connection request was not found.');
    }

    const connData = connSnap.data()!;
    if (connData.receiverUid !== caller.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the intended recipient can accept or reject this connection request.'
      );
    }
    if (connData.status !== 'pending') {
      throw new HttpsError(
        'failed-precondition',
        'Only pending connection requests can be accepted or rejected.'
      );
    }

    const senderUid = String(connData.senderUid);
    const receiverUid = String(connData.receiverUid);
    const { lockId, participantUidsSorted } = buildPairLock(senderUid, receiverUid);
    const lockRef = db.collection('connectionActiveLocks').doc(lockId);
    const lockSnap = await tx.get(lockRef);

    const now = FieldValue.serverTimestamp();
    tx.update(connRef, {
      status: nextStatus,
      updatedAt: now,
      respondedAt: now,
    });

    if (lockSnap.exists && lockSnap.data()?.activeRequestId === input.requestId) {
      tx.update(lockRef, {
        status: nextStatus,
        updatedAt: now,
      });
    } else if (!lockSnap.exists) {
      tx.set(lockRef, {
        lockId,
        participantUids: participantUidsSorted,
        activeRequestId: input.requestId,
        senderUid,
        receiverUid,
        status: nextStatus,
        updatedAt: now,
      });
    }

    if (nextStatus === 'accepted') {
      enqueueNotificationInTransaction(
        db,
        tx,
        {
          recipientUid: String(connData.senderUid),
          actorUid: caller.uid,
          title: `${String(connData.receiverName || 'MSGI Member')} accepted your connection request`,
          message: 'You are now connected in the MSGI One network.',
          category: 'network',
          targetTab: 'dashboard',
          relatedId: input.requestId,
        },
        now
      );
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: nextStatus === 'accepted' ? 'CONNECTION_REQUEST_ACCEPTED' : 'CONNECTION_REQUEST_REJECTED',
        targetType: 'connectionRequests',
        targetId: input.requestId,
        metadata: { senderUid: connData.senderUid },
      })
    );
  });

  return { ok: true, requestId: input.requestId, status: nextStatus };
});

export const cancelConnectionRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  await enforceRateLimit(db, caller.uid, 'cancelConnectionRequest');
  const input = parseOrThrow(cancelConnectionRequestSchema, request.data);

  const connRef = db.collection('connectionRequests').doc(input.requestId);

  await db.runTransaction(async (tx) => {
    const connSnap = await tx.get(connRef);
    if (!connSnap.exists) {
      throw new HttpsError('not-found', 'Connection request was not found.');
    }

    const connData = connSnap.data()!;
    if (connData.senderUid !== caller.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the sender can cancel an outgoing connection request.'
      );
    }
    if (connData.status !== 'pending') {
      throw new HttpsError(
        'failed-precondition',
        'Only pending connection requests can be cancelled.'
      );
    }

    const senderUid = String(connData.senderUid);
    const receiverUid = String(connData.receiverUid);
    const { lockId, participantUidsSorted } = buildPairLock(senderUid, receiverUid);
    const lockRef = db.collection('connectionActiveLocks').doc(lockId);
    const lockSnap = await tx.get(lockRef);

    const now = FieldValue.serverTimestamp();
    tx.update(connRef, {
      status: 'cancelled',
      updatedAt: now,
    });

    if (lockSnap.exists && lockSnap.data()?.activeRequestId === input.requestId) {
      tx.update(lockRef, {
        status: 'cancelled',
        updatedAt: now,
      });
    } else if (!lockSnap.exists) {
      tx.set(lockRef, {
        lockId,
        participantUids: participantUidsSorted,
        activeRequestId: input.requestId,
        senderUid,
        receiverUid,
        status: 'cancelled',
        updatedAt: now,
      });
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CONNECTION_REQUEST_CANCELLED',
        targetType: 'connectionRequests',
        targetId: input.requestId,
        metadata: { receiverUid: connData.receiverUid },
      })
    );
  });

  return { ok: true, requestId: input.requestId, status: 'cancelled' };
});

export const submitMentorshipRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  await enforceRateLimit(db, caller.uid, 'submitMentorshipRequest');
  const input = parseOrThrow(submitMentorshipRequestSchema, request.data);

  if (input.mentorUid === caller.uid) {
    throw new HttpsError('invalid-argument', 'You cannot request mentorship from yourself.');
  }

  const lockId = `${caller.uid}__${input.mentorUid}`;
  const lockRef = db.collection('mentorshipActiveLocks').doc(lockId);
  const mentorshipRef = db.collection('mentorshipRequests').doc();
  const menteeUserRef = db.collection('users').doc(caller.uid);
  const mentorUserRef = db.collection('users').doc(input.mentorUid);
  const menteeStudentRef = db.collection('studentProfiles').doc(caller.uid);
  const menteeAlumniRef = db.collection('alumniProfiles').doc(caller.uid);
  const mentorAlumniRef = db.collection('alumniProfiles').doc(input.mentorUid);

  await db.runTransaction(async (tx) => {
    const [
      lockSnap,
      menteeUserSnap,
      mentorUserSnap,
      menteeStudentSnap,
      menteeAlumniSnap,
      mentorAlumniSnap,
    ] = await Promise.all([
      tx.get(lockRef),
      tx.get(menteeUserRef),
      tx.get(mentorUserRef),
      tx.get(menteeStudentRef),
      tx.get(menteeAlumniRef),
      tx.get(mentorAlumniRef),
    ]);

    if (!menteeUserSnap.exists || menteeUserSnap.data()?.isActive !== true) {
      throw new HttpsError('permission-denied', 'Your account is not active.');
    }

    if (!mentorUserSnap.exists) {
      throw new HttpsError('not-found', 'Requested mentor account was not found.');
    }

    const mentorUserData = mentorUserSnap.data()!;
    if (
      mentorUserData.isActive !== true ||
      mentorUserData.verificationStatus !== 'verified' ||
      (mentorUserData.role !== 'alumni' && mentorUserData.role !== 'admin')
    ) {
      throw new HttpsError(
        'failed-precondition',
        'Mentorship requests can only be sent to verified active alumni mentors.'
      );
    }

    if (!mentorAlumniSnap.exists) {
      throw new HttpsError('failed-precondition', 'Mentor profile is not available.');
    }

    const mentorAlumniData = mentorAlumniSnap.data()!;
    if (mentorAlumniData.profileActive !== true || mentorAlumniData.isMentor !== true) {
      throw new HttpsError(
        'failed-precondition',
        'This alumnus is not currently accepting mentorship requests.'
      );
    }

    if (lockSnap.exists) {
      const lockStatus = lockSnap.data()?.status;
      if (lockStatus === 'pending' || lockStatus === 'accepted') {
        throw new HttpsError(
          'already-exists',
          'You already have an active or pending mentorship request with this mentor.'
        );
      }
    }

    const menteeSnapshot = buildPublicSnapshot({
      uid: caller.uid,
      userData: menteeUserSnap.data()!,
      studentData: menteeStudentSnap.exists ? menteeStudentSnap.data() : undefined,
      alumniData: menteeAlumniSnap.exists ? menteeAlumniSnap.data() : undefined,
    });

    const mentorSnapshot = buildPublicSnapshot({
      uid: input.mentorUid,
      userData: mentorUserData,
      alumniData: mentorAlumniData,
    });

    if (!menteeSnapshot.profileActive) {
      throw new HttpsError(
        'failed-precondition',
        'Your profile must be active to submit mentorship requests.'
      );
    }

    const now = FieldValue.serverTimestamp();
    tx.set(mentorshipRef, {
      requestId: mentorshipRef.id,
      participantUids: [caller.uid, input.mentorUid],
      menteeUid: caller.uid,
      menteeName: menteeSnapshot.displayName,
      menteeRole: menteeSnapshot.role,
      menteeBranchCode: menteeSnapshot.branchCode,
      menteeDepartmentId: menteeSnapshot.departmentId,
      menteeBatchId: menteeSnapshot.batchId,
      menteeAvatarUrl: menteeSnapshot.avatarUrl,
      mentorUid: input.mentorUid,
      mentorName: mentorSnapshot.displayName,
      mentorHeadline: mentorSnapshot.headline,
      mentorCompany: mentorSnapshot.company,
      mentorBranchCode: mentorSnapshot.branchCode,
      mentorDepartmentId: mentorSnapshot.departmentId,
      mentorBatchId: mentorSnapshot.batchId,
      mentorAvatarUrl: mentorSnapshot.avatarUrl,
      topic: input.topic,
      preferredFormat: input.preferredFormat,
      message: input.message,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
      respondedAt: null,
      responseNote: null,
    });

    tx.set(lockRef, {
      lockId,
      menteeUid: caller.uid,
      mentorUid: input.mentorUid,
      activeRequestId: mentorshipRef.id,
      status: 'pending',
      updatedAt: now,
    });

    enqueueNotificationInTransaction(
      db,
      tx,
      {
        recipientUid: input.mentorUid,
        actorUid: caller.uid,
        title: `New mentorship request from ${menteeSnapshot.displayName}`,
        message: `${input.topic} (${input.preferredFormat})`,
        category: 'mentor',
        targetTab: 'mentorship',
        relatedId: mentorshipRef.id,
      },
      now
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'MENTORSHIP_REQUEST_SUBMITTED',
        targetType: 'mentorshipRequests',
        targetId: mentorshipRef.id,
        metadata: {
          mentorUid: input.mentorUid,
          preferredFormat: input.preferredFormat,
        },
      })
    );
  });

  return { ok: true, requestId: mentorshipRef.id, status: 'pending' };
});

export const respondToMentorshipRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  await enforceRateLimit(db, caller.uid, 'respondToMentorshipRequest');
  const input = parseOrThrow(respondToMentorshipRequestSchema, request.data);

  const mentorshipRef = db.collection('mentorshipRequests').doc(input.requestId);
  const nextStatus =
    input.decision === 'accept'
      ? 'accepted'
      : input.decision === 'reject'
        ? 'rejected'
        : 'completed';

  await db.runTransaction(async (tx) => {
    const reqSnap = await tx.get(mentorshipRef);
    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Mentorship request was not found.');
    }

    const reqData = reqSnap.data()!;
    if (reqData.mentorUid !== caller.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the requested mentor can update this mentorship request.'
      );
    }

    if (
      (input.decision === 'accept' || input.decision === 'reject') &&
      reqData.status !== 'pending'
    ) {
      throw new HttpsError(
        'failed-precondition',
        'Only pending mentorship requests can be accepted or rejected.'
      );
    }

    if (input.decision === 'complete' && reqData.status !== 'accepted') {
      throw new HttpsError(
        'failed-precondition',
        'Only accepted mentorship sessions can be marked completed.'
      );
    }

    const lockId = `${String(reqData.menteeUid)}__${String(reqData.mentorUid)}`;
    const lockRef = db.collection('mentorshipActiveLocks').doc(lockId);
    const lockSnap = await tx.get(lockRef);

    const now = FieldValue.serverTimestamp();
    const responseNote = input.responseNote?.trim() || reqData.responseNote || null;

    tx.update(mentorshipRef, {
      status: nextStatus,
      updatedAt: now,
      ...(input.decision !== 'complete' ? { respondedAt: now } : {}),
      responseNote,
    });

    if (lockSnap.exists && lockSnap.data()?.activeRequestId === input.requestId) {
      tx.update(lockRef, {
        status: nextStatus,
        updatedAt: now,
      });
    }

    const title =
      nextStatus === 'accepted'
        ? `${String(reqData.mentorName || 'Mentor')} accepted your mentorship request`
        : nextStatus === 'rejected'
          ? `${String(reqData.mentorName || 'Mentor')} declined your mentorship request`
          : `Mentorship session with ${String(reqData.mentorName || 'Mentor')} marked completed`;

    enqueueNotificationInTransaction(
      db,
      tx,
      {
        recipientUid: String(reqData.menteeUid),
        actorUid: caller.uid,
        title,
        message: String(reqData.topic || 'Mentorship session'),
        category: 'mentor',
        targetTab: 'mentorship',
        relatedId: input.requestId,
      },
      now
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action:
          nextStatus === 'accepted'
            ? 'MENTORSHIP_REQUEST_ACCEPTED'
            : nextStatus === 'rejected'
              ? 'MENTORSHIP_REQUEST_REJECTED'
              : 'MENTORSHIP_REQUEST_COMPLETED',
        targetType: 'mentorshipRequests',
        targetId: input.requestId,
        metadata: { menteeUid: reqData.menteeUid },
      })
    );
  });

  return { ok: true, requestId: input.requestId, status: nextStatus };
});

export const cancelMentorshipRequest = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  await enforceRateLimit(db, caller.uid, 'cancelMentorshipRequest');
  const input = parseOrThrow(cancelMentorshipRequestSchema, request.data);

  const mentorshipRef = db.collection('mentorshipRequests').doc(input.requestId);

  await db.runTransaction(async (tx) => {
    const reqSnap = await tx.get(mentorshipRef);
    if (!reqSnap.exists) {
      throw new HttpsError('not-found', 'Mentorship request was not found.');
    }

    const reqData = reqSnap.data()!;
    if (reqData.menteeUid !== caller.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the mentee who submitted this request can cancel it.'
      );
    }

    if (reqData.status !== 'pending') {
      throw new HttpsError(
        'failed-precondition',
        'Only pending mentorship requests can be cancelled.'
      );
    }

    const lockId = `${String(reqData.menteeUid)}__${String(reqData.mentorUid)}`;
    const lockRef = db.collection('mentorshipActiveLocks').doc(lockId);
    const lockSnap = await tx.get(lockRef);

    const now = FieldValue.serverTimestamp();
    tx.update(mentorshipRef, {
      status: 'cancelled',
      updatedAt: now,
    });

    if (lockSnap.exists && lockSnap.data()?.activeRequestId === input.requestId) {
      tx.update(lockRef, {
        status: 'cancelled',
        updatedAt: now,
      });
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'MENTORSHIP_REQUEST_CANCELLED',
        targetType: 'mentorshipRequests',
        targetId: input.requestId,
        metadata: { mentorUid: reqData.mentorUid },
      })
    );
  });

  return { ok: true, requestId: input.requestId, status: 'cancelled' };
});
