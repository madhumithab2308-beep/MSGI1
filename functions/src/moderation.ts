import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { CallableOptions, HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  assertAdmin,
  assertVerifiedMemberCaller,
  buildAuditLogPayload,
} from './helpers';
import { enforceRateLimit } from './rateLimit';
import { enqueueNotificationInTransaction } from './shared/notifications';
import { resolveVerifiedPublicSnapshot } from './shared/snapshots';
import {
  reportContentSchema,
  resolveContentReportSchema,
} from './validation';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

const db = admin.firestore();
const IS_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true';

const CALLABLE_OPTIONS: CallableOptions = {
  enforceAppCheck: !IS_EMULATOR,
};

export const SUPPORTED_PHASE_3_0_REPORT_TARGETS = ['profile'] as const;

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

function buildReportLockId(reporterUid: string, targetType: string, targetId: string): string {
  return crypto
    .createHash('sha256')
    .update(`${reporterUid}:${targetType}:${targetId}`)
    .digest('hex')
    .slice(0, 40);
}

export const reportContent = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  const input = parseOrThrow(reportContentSchema, request.data);

  if (input.targetType === 'profile' && input.targetId === caller.uid) {
    throw new HttpsError('invalid-argument', 'You cannot report your own profile.');
  }

  await enforceRateLimit(db, caller.uid, 'reportContent');

  const reportRef = db.collection('contentReports').doc();
  const lockId = buildReportLockId(caller.uid, input.targetType, input.targetId);
  const lockRef = db.collection('contentReportLocks').doc(lockId);

  await db.runTransaction(async (tx) => {
    const [reporterSnapshot, targetSnapshot, lockSnap] = await Promise.all([
      resolveVerifiedPublicSnapshot(db, caller.uid, { requireActiveProfile: false }, tx),
      resolveVerifiedPublicSnapshot(db, input.targetId, { requireActiveProfile: true }, tx),
      tx.get(lockRef),
    ]);

    if (lockSnap.exists && lockSnap.data()?.status === 'open') {
      throw new HttpsError(
        'already-exists',
        'You already have an open report pending review for this member.'
      );
    }

    const now = FieldValue.serverTimestamp();
    const evidenceSnapshot = {
      targetType: input.targetType,
      targetUid: targetSnapshot.uid,
      displayName: targetSnapshot.displayName,
      role: targetSnapshot.role,
      branchCode: targetSnapshot.branchCode,
      departmentId: targetSnapshot.departmentId,
      headline: targetSnapshot.headline,
      company: targetSnapshot.company,
      profileActive: targetSnapshot.profileActive,
    };

    tx.set(reportRef, {
      reportId: reportRef.id,
      reporterUid: caller.uid,
      reporterSnapshot: {
        uid: reporterSnapshot.uid,
        displayName: reporterSnapshot.displayName,
        role: reporterSnapshot.role,
        branchCode: reporterSnapshot.branchCode,
      },
      targetType: input.targetType,
      targetId: input.targetId,
      targetOwnerUid: targetSnapshot.uid,
      reason: input.reason,
      details: input.details,
      evidenceSnapshot,
      status: 'open',
      resolutionDecision: null,
      resolutionNote: null,
      resolvedByUid: null,
      resolvedAt: null,
      createdAt: now,
      updatedAt: now,
    });

    tx.set(lockRef, {
      lockId,
      reporterUid: caller.uid,
      targetType: input.targetType,
      targetId: input.targetId,
      activeReportId: reportRef.id,
      status: 'open',
      updatedAt: now,
    });

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CONTENT_REPORT_SUBMITTED',
        targetType: 'contentReports',
        targetId: reportRef.id,
        metadata: {
          reportedTargetType: input.targetType,
          reportedTargetId: input.targetId,
          reason: input.reason,
        },
      })
    );
  });

  return { ok: true, reportId: reportRef.id, status: 'open' as const };
});

export const resolveContentReport = onCall(CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  const input = parseOrThrow(resolveContentReportSchema, request.data);

  await enforceRateLimit(db, adminCaller.uid, 'resolveContentReport');

  const reportRef = db.collection('contentReports').doc(input.reportId);
  const targetStatus = input.decision === 'dismiss' ? 'dismissed' : 'acknowledged';

  const result = await db.runTransaction(async (tx) => {
    const reportSnap = await tx.get(reportRef);
    if (!reportSnap.exists) {
      throw new HttpsError('not-found', 'Content report was not found.');
    }

    const reportData = reportSnap.data()!;
    const currentStatus = String(reportData.status || 'open');

    if (currentStatus !== 'open') {
      if (currentStatus === targetStatus) {
        return {
          status: currentStatus,
          alreadyResolved: true,
        };
      }
      throw new HttpsError(
        'failed-precondition',
        `Report has already been ${currentStatus}.`
      );
    }

    const reporterUid = String(reportData.reporterUid || '');
    const targetType = String(reportData.targetType || 'profile');
    const targetId = String(reportData.targetId || '');
    const lockRef = db
      .collection('contentReportLocks')
      .doc(buildReportLockId(reporterUid, targetType, targetId));
    const lockSnap = await tx.get(lockRef);

    const now = FieldValue.serverTimestamp();

    tx.update(reportRef, {
      status: targetStatus,
      resolutionDecision: input.decision,
      resolutionNote: input.resolutionNote,
      resolvedByUid: adminCaller.uid,
      resolvedAt: now,
      updatedAt: now,
    });

    if (lockSnap.exists && lockSnap.data()?.activeReportId === input.reportId) {
      tx.update(lockRef, {
        status: targetStatus,
        updatedAt: now,
      });
    }

    if (reporterUid && reporterUid !== adminCaller.uid) {
      enqueueNotificationInTransaction(
        db,
        tx,
        {
          recipientUid: reporterUid,
          actorUid: adminCaller.uid,
          title:
            targetStatus === 'dismissed'
              ? 'Your moderation report was reviewed'
              : 'Action recorded on your moderation report',
          message: input.resolutionNote,
          category: 'moderation',
          targetTab: 'dashboard',
          relatedId: input.reportId,
          dedupeKey: `moderation_resolved:${input.reportId}`,
        },
        now
      );
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: adminCaller.uid,
        actorRole: 'admin',
        action:
          targetStatus === 'dismissed'
            ? 'CONTENT_REPORT_DISMISSED'
            : 'CONTENT_REPORT_ACKNOWLEDGED',
        targetType: 'contentReports',
        targetId: input.reportId,
        metadata: {
          reportedTargetType: targetType,
          reportedTargetId: targetId,
          decision: input.decision,
        },
      })
    );

    return {
      status: targetStatus,
      alreadyResolved: false,
    };
  });

  return {
    ok: true,
    reportId: input.reportId,
    status: result.status,
    alreadyResolved: result.alreadyResolved,
  };
});
