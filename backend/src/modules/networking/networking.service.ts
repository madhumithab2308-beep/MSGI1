import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthenticatedCaller } from '../../middleware/authenticateFirebase';
import { enforceRateLimit } from '../../middleware/rateLimit';
import { buildAuditLogPayload } from '../../shared/authorization';
import {
  assertNotBlocked,
  assertVerifiedMemberCaller,
  buildPublicSnapshot,
  enqueueNotificationInTransaction,
} from '../../shared/memberAccess';
import { AppError } from '../../shared/response';
import { SendConnectionRequestInput } from './networking.schema';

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

export class NetworkingService {
  constructor(private readonly db: admin.firestore.Firestore) {}

  async sendConnectionRequest(
    authCaller: AuthenticatedCaller,
    input: SendConnectionRequestInput
  ): Promise<{ ok: true; requestId: string; status: 'pending' }> {
    const caller = await assertVerifiedMemberCaller(authCaller, this.db);
    await enforceRateLimit(this.db, caller.uid, 'sendConnectionRequest');

    if (input.receiverUid === caller.uid) {
      throw new AppError(400, 'invalid-argument', 'You cannot send a connection request to yourself.');
    }

    const { participantUidsSorted, lockId, legacyPairId } = buildPairLock(
      caller.uid,
      input.receiverUid
    );
    const lockRef = this.db.collection('connectionActiveLocks').doc(lockId);
    const legacyConnRef = this.db.collection('connectionRequests').doc(legacyPairId);
    const connRef = this.db.collection('connectionRequests').doc();
    const requestId = connRef.id;
    const senderUserRef = this.db.collection('users').doc(caller.uid);
    const receiverUserRef = this.db.collection('users').doc(input.receiverUid);
    const senderStudentRef = this.db.collection('studentProfiles').doc(caller.uid);
    const senderAlumniRef = this.db.collection('alumniProfiles').doc(caller.uid);
    const receiverStudentRef = this.db.collection('studentProfiles').doc(input.receiverUid);
    const receiverAlumniRef = this.db.collection('alumniProfiles').doc(input.receiverUid);

    await this.db.runTransaction(async (tx) => {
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

      await assertNotBlocked(this.db, caller.uid, input.receiverUid, tx);

      if (!senderUserSnap.exists || senderUserSnap.data()?.isActive !== true) {
        throw new AppError(403, 'permission-denied', 'Your account is not active.');
      }

      if (!receiverUserSnap.exists) {
        throw new AppError(404, 'not-found', 'Target member account was not found.');
      }

      const receiverUserData = receiverUserSnap.data()!;
      if (
        receiverUserData.isActive !== true ||
        receiverUserData.verificationStatus !== 'verified'
      ) {
        throw new AppError(
          412,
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
        throw new AppError(
          412,
          'failed-precondition',
          'Your profile must be active to send connection requests.'
        );
      }

      if (!receiverSnapshot.profileActive) {
        throw new AppError(
          412,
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
          throw new AppError(409, 'already-exists', 'You are already connected with this member.');
        }
        if (activeState.status === 'pending') {
          if (activeState.senderUid === caller.uid) {
            throw new AppError(
              409,
              'already-exists',
              'You already have a pending connection request to this member.'
            );
          }
          throw new AppError(
            409,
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
        this.db,
        tx,
        {
          recipientUid: input.receiverUid,
          actorUid: caller.uid,
          title: `${senderSnapshot.displayName} sent you a connection request`,
          message:
            trimmedMessage || `${senderSnapshot.branchCode} • ${senderSnapshot.departmentId}`,
          category: 'network',
          targetTab: 'dashboard',
          relatedId: requestId,
        },
        now
      );

      tx.set(
        this.db.collection('auditLogs').doc(),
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
  }
}
