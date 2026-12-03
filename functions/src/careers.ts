import * as crypto from 'node:crypto';
import * as path from 'node:path';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { CallableOptions, HttpsError, onCall } from 'firebase-functions/v2/https';
import {
  assertAdmin,
  assertVerifiedMemberCaller,
  buildAuditLogPayload,
} from './helpers';
import { enforceRateLimit } from './rateLimit';
import { assertActiveProfileOwner, assertNotBlocked, assertRoleCaller } from './shared/accessControl';
import {
  CareerApplicationStatus,
  CareerJobStatus,
  assertCanWithdrawApplication,
  assertJobAcceptingApplications,
  assertValidApplicationEmployerTransition,
  assertValidJobStatusTransition,
  buildCareerApplicationLockId,
  buildCareerJobSearchKeywords,
  normalizeStringList,
  validateApplicantResumeStoragePath,
  validateCareerDeadlineMs,
} from './shared/careersCore';
import { enqueueNotificationInTransaction } from './shared/notifications';
import { resolveVerifiedPublicSnapshot, sanitizeSnapshotHttpsUrl } from './shared/snapshots';
import { deleteValidatedStorageObject, validateOwnedStoragePath } from './shared/storageCleanup';
import {
  createCareerJobSchema,
  getCareerApplicationResumeAccessSchema,
  moderateCareerJobSchema,
  submitCareerApplicationSchema,
  transitionCareerJobStatusSchema,
  updateCareerApplicationStatusSchema,
  updateCareerJobSchema,
  withdrawCareerApplicationSchema,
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

function buildNormalizedJobFields(input: {
  title: string;
  companyName: string;
  companyLogoUrl?: string;
  description: string;
  responsibilities: string[];
  qualifications: string[];
  requiredSkills: string[];
  preferredSkills?: string[];
  employmentType: 'full_time' | 'part_time' | 'contract';
  experienceLevel: 'graduate' | 'entry_level' | 'experienced';
  experienceMin: number;
  experienceMax: number;
  workMode: 'onsite' | 'remote' | 'hybrid';
  location: string;
  salaryRange?: string;
  applicationDeadlineMs: number;
  applicationMethod: 'msgi_apply' | 'external_link';
  externalApplyUrl?: string;
  openings?: number | null;
  screeningQuestions?: string[];
  requireResume?: boolean;
}) {
  const title = input.title.trim().replace(/\s+/g, ' ');
  const companyName = input.companyName.trim().replace(/\s+/g, ' ');
  const location = input.location.trim().replace(/\s+/g, ' ');
  const responsibilities = normalizeStringList(input.responsibilities, 20);
  const qualifications = normalizeStringList(input.qualifications, 20);
  const requiredSkills = normalizeStringList(input.requiredSkills, 20);
  const preferredSkills = normalizeStringList(input.preferredSkills, 20);
  const screeningQuestions =
    input.applicationMethod === 'msgi_apply'
      ? normalizeStringList(input.screeningQuestions, 5)
      : [];

  if (responsibilities.length === 0) {
    throw new HttpsError('invalid-argument', 'At least one job responsibility is required.');
  }
  if (qualifications.length === 0) {
    throw new HttpsError('invalid-argument', 'At least one qualification is required.');
  }
  if (requiredSkills.length === 0) {
    throw new HttpsError('invalid-argument', 'At least one required skill is needed.');
  }

  const companyLogoUrl = sanitizeSnapshotHttpsUrl(input.companyLogoUrl);
  const externalApplyUrl =
    input.applicationMethod === 'external_link'
      ? sanitizeSnapshotHttpsUrl(input.externalApplyUrl)
      : '';
  if (input.applicationMethod === 'external_link' && !externalApplyUrl) {
    throw new HttpsError('invalid-argument', 'External apply link must be a valid https:// URL.');
  }

  const searchKeywords = buildCareerJobSearchKeywords({
    title,
    companyName,
    location,
    employmentType: input.employmentType,
    experienceLevel: input.experienceLevel,
    workMode: input.workMode,
    requiredSkills,
    preferredSkills,
  });

  return {
    title,
    companyName,
    companyLogoUrl,
    description: input.description.trim(),
    responsibilities,
    qualifications,
    requiredSkills,
    preferredSkills,
    employmentType: input.employmentType,
    experienceLevel: input.experienceLevel,
    experienceMin: input.experienceMin,
    experienceMax: input.experienceMax,
    workMode: input.workMode,
    location,
    salaryRange: (input.salaryRange || '').trim(),
    applicationDeadlineMs: input.applicationDeadlineMs,
    applicationMethod: input.applicationMethod,
    externalApplyUrl,
    openings: input.openings ?? null,
    screeningQuestions,
    requireResume: input.applicationMethod === 'msgi_apply' ? input.requireResume !== false : false,
    searchKeywords,
  };
}

export const createCareerJob = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertRoleCaller(request, db, ['alumni', 'admin']);
  const input = parseOrThrow(createCareerJobSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'createCareerJob');

  const initialStatus: CareerJobStatus = input.publishImmediately ? 'published' : 'draft';
  validateCareerDeadlineMs(input.applicationDeadlineMs, {
    requireFuture: initialStatus === 'published',
  });

  const normalized = buildNormalizedJobFields(input);
  const jobRef = db.collection('careerJobs').doc();
  const privateContactRef = jobRef.collection('private').doc('recruiterContact');

  await db.runTransaction(async (tx) => {
    await assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: true }, tx);
    const publisherSnapshot = await resolveVerifiedPublicSnapshot(
      db,
      caller.uid,
      { requireActiveProfile: caller.role !== 'admin' },
      tx
    );

    const now = FieldValue.serverTimestamp();
    tx.set(jobRef, {
      jobId: jobRef.id,
      publisherUid: caller.uid,
      publisherSnapshot: {
        uid: publisherSnapshot.uid,
        displayName: publisherSnapshot.displayName,
        role: caller.role,
        branchCode: publisherSnapshot.branchCode,
        departmentId: publisherSnapshot.departmentId,
        batchId: publisherSnapshot.batchId,
        headline: publisherSnapshot.headline,
        company: publisherSnapshot.company,
        avatarUrl: publisherSnapshot.avatarUrl,
      },
      ...normalized,
      status: initialStatus,
      moderationStatus: 'active',
      moderationReason: null,
      moderatedByUid: null,
      applicantCount: 0,
      createdAt: now,
      updatedAt: now,
      publishedAt: initialStatus === 'published' ? now : null,
      closedAt: null,
    });

    tx.set(privateContactRef, {
      recruiterContactEmail: (input.recruiterContactEmail || '').trim(),
      recruiterContactNote: (input.recruiterContactNote || '').trim(),
      updatedAt: now,
    });

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: initialStatus === 'published' ? 'CAREER_JOB_PUBLISHED' : 'CAREER_JOB_DRAFT_CREATED',
        targetType: 'careerJobs',
        targetId: jobRef.id,
        metadata: {
          title: normalized.title,
          companyName: normalized.companyName,
          employmentType: normalized.employmentType,
          status: initialStatus,
        },
      })
    );
  });

  return { ok: true, jobId: jobRef.id, status: initialStatus };
});

export const updateCareerJob = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertRoleCaller(request, db, ['alumni', 'admin']);
  const input = parseOrThrow(updateCareerJobSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'updateCareerJob');

  const jobRef = db.collection('careerJobs').doc(input.jobId);
  const privateContactRef = jobRef.collection('private').doc('recruiterContact');

  await db.runTransaction(async (tx) => {
    const [, jobSnap] = await Promise.all([
      assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: true }, tx),
      tx.get(jobRef),
    ]);

    if (!jobSnap.exists) {
      throw new HttpsError('not-found', 'Job listing was not found.');
    }

    const jobData = jobSnap.data()!;
    if (jobData.publisherUid !== caller.uid && caller.role !== 'admin') {
      throw new HttpsError('permission-denied', 'You can only edit your own job listings.');
    }
    if (jobData.moderationStatus === 'restricted') {
      throw new HttpsError(
        'failed-precondition',
        'Restricted job listings cannot be edited by the publisher.'
      );
    }
    if (jobData.status === 'archived') {
      throw new HttpsError('failed-precondition', 'Archived job listings cannot be edited.');
    }

    validateCareerDeadlineMs(input.applicationDeadlineMs, {
      requireFuture: jobData.status === 'published',
    });

    const normalized = buildNormalizedJobFields(input);
    const now = FieldValue.serverTimestamp();

    tx.update(jobRef, {
      ...normalized,
      updatedAt: now,
    });

    tx.set(
      privateContactRef,
      {
        recruiterContactEmail: (input.recruiterContactEmail || '').trim(),
        recruiterContactNote: (input.recruiterContactNote || '').trim(),
        updatedAt: now,
      },
      { merge: true }
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CAREER_JOB_UPDATED',
        targetType: 'careerJobs',
        targetId: input.jobId,
        metadata: {
          title: normalized.title,
          status: String(jobData.status),
        },
      })
    );
  });

  return { ok: true, jobId: input.jobId };
});

export const transitionCareerJobStatus = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertRoleCaller(request, db, ['alumni', 'admin']);
  const input = parseOrThrow(transitionCareerJobStatusSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'updateCareerJob');

  const jobRef = db.collection('careerJobs').doc(input.jobId);

  const result = await db.runTransaction(async (tx) => {
    const [, jobSnap] = await Promise.all([
      assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: true }, tx),
      tx.get(jobRef),
    ]);

    if (!jobSnap.exists) {
      throw new HttpsError('not-found', 'Job listing was not found.');
    }

    const jobData = jobSnap.data()!;
    if (jobData.publisherUid !== caller.uid && caller.role !== 'admin') {
      throw new HttpsError('permission-denied', 'You can only manage your own job listings.');
    }

    if (jobData.moderationStatus === 'restricted' && caller.role !== 'admin') {
      throw new HttpsError(
        'permission-denied',
        'This job listing was restricted by an administrator.'
      );
    }

    const currentStatus = String(jobData.status || 'draft') as CareerJobStatus;
    const { idempotent } = assertValidJobStatusTransition(currentStatus, input.targetStatus);
    if (idempotent) {
      return { status: currentStatus, alreadySet: true };
    }

    if (input.targetStatus === 'published') {
      if (jobData.moderationStatus === 'restricted') {
        throw new HttpsError(
          'failed-precondition',
          'Restore moderation status before republishing a restricted job.'
        );
      }
      validateCareerDeadlineMs(Number(jobData.applicationDeadlineMs), { requireFuture: true });
    }

    const now = FieldValue.serverTimestamp();
    const patch: Record<string, unknown> = {
      status: input.targetStatus,
      updatedAt: now,
    };

    if (input.targetStatus === 'published' && !jobData.publishedAt) {
      patch.publishedAt = now;
      patch.closedAt = null;
    } else if (input.targetStatus === 'published') {
      patch.closedAt = null;
    } else if (input.targetStatus === 'closed' || input.targetStatus === 'archived') {
      patch.closedAt = now;
    }

    tx.update(jobRef, patch);

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CAREER_JOB_STATUS_CHANGED',
        targetType: 'careerJobs',
        targetId: input.jobId,
        metadata: {
          fromStatus: currentStatus,
          toStatus: input.targetStatus,
        },
      })
    );

    return { status: input.targetStatus, alreadySet: false };
  });

  return { ok: true, jobId: input.jobId, ...result };
});

export const submitCareerApplication = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertRoleCaller(request, db, ['student', 'alumni']);
  const input = parseOrThrow(submitCareerApplicationSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'submitCareerApplication');

  const jobRef = db.collection('careerJobs').doc(input.jobId);
  const lockId = buildCareerApplicationLockId(input.jobId, caller.uid);
  const lockRef = db.collection('careerApplicationLocks').doc(lockId);
  const appRef = db.collection('careerApplications').doc();
  const historyRef = appRef.collection('statusHistory').doc();

  await db.runTransaction(async (tx) => {
    const [, applicantSnapshot, jobSnap, lockSnap] = await Promise.all([
      assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: false }, tx),
      resolveVerifiedPublicSnapshot(db, caller.uid, { requireActiveProfile: true }, tx),
      tx.get(jobRef),
      tx.get(lockRef),
    ]);

    if (!jobSnap.exists) {
      throw new HttpsError('not-found', 'Job opportunity was not found.');
    }

    const jobData = jobSnap.data()!;
    const publisherUid = String(jobData.publisherUid || '');
    if (!publisherUid) {
      throw new HttpsError('failed-precondition', 'Job publisher metadata is invalid.');
    }

    if (publisherUid === caller.uid) {
      throw new HttpsError('invalid-argument', 'You cannot apply to your own job listing.');
    }

    // Respect bidirectional member blocking
    await assertNotBlocked(db, caller.uid, publisherUid, tx);

    assertJobAcceptingApplications({
      status: jobData.status,
      moderationStatus: jobData.moderationStatus,
      applicationMethod: jobData.applicationMethod,
      applicationDeadlineMs: jobData.applicationDeadlineMs,
    });

    if (lockSnap.exists && lockSnap.data()?.status !== 'withdrawn') {
      throw new HttpsError(
        'already-exists',
        'You have already submitted an application for this job.'
      );
    }

    const requireResume = jobData.requireResume !== false;
    const verifiedResumePath = validateApplicantResumeStoragePath(
      input.resumeStoragePath,
      caller.uid,
      requireResume
    );

    const jobQuestions = Array.isArray(jobData.screeningQuestions)
      ? (jobData.screeningQuestions as string[])
      : [];
    const normalizedAnswers = input.screeningAnswers.map((item) => ({
      question: item.question.trim(),
      answer: item.answer.trim(),
    }));
    if (jobQuestions.length > 0) {
      const answeredByQ = new Map(normalizedAnswers.map((a) => [a.question, a.answer]));
      for (const requiredQ of jobQuestions) {
        if (!answeredByQ.get(requiredQ)?.trim()) {
          throw new HttpsError(
            'invalid-argument',
            'Please answer all screening questions before submitting.'
          );
        }
      }
    }

    const now = FieldValue.serverTimestamp();
    const jobTitleSnapshot = String(jobData.title || 'Career Opportunity');
    const companyNameSnapshot = String(jobData.companyName || 'MSGI Partner');

    tx.set(appRef, {
      applicationId: appRef.id,
      jobId: input.jobId,
      jobTitleSnapshot,
      companyNameSnapshot,
      publisherUid,
      applicantUid: caller.uid,
      applicantSnapshot: {
        uid: applicantSnapshot.uid,
        displayName: applicantSnapshot.displayName,
        role: caller.role,
        branchCode: applicantSnapshot.branchCode,
        departmentId: applicantSnapshot.departmentId,
        batchId: applicantSnapshot.batchId,
        headline: applicantSnapshot.headline,
        company: applicantSnapshot.company,
        avatarUrl: applicantSnapshot.avatarUrl,
      },
      status: 'submitted' as CareerApplicationStatus,
      resumeStoragePath: verifiedResumePath,
      coverLetter: input.coverLetter.trim(),
      screeningAnswers: normalizedAnswers,
      employerFeedback: '',
      lastStatusNote: 'Application submitted.',
      submittedAt: now,
      updatedAt: now,
      statusUpdatedAt: now,
    });

    tx.set(historyRef, {
      historyId: historyRef.id,
      fromStatus: null,
      toStatus: 'submitted',
      changedByUid: caller.uid,
      changedByRole: caller.role,
      note: 'Application submitted.',
      createdAt: now,
    });

    tx.set(lockRef, {
      lockId,
      jobId: input.jobId,
      applicantUid: caller.uid,
      activeApplicationId: appRef.id,
      status: 'active',
      updatedAt: now,
    });

    tx.update(jobRef, {
      applicantCount: FieldValue.increment(1),
    });

    enqueueNotificationInTransaction(
      db,
      tx,
      {
        recipientUid: publisherUid,
        actorUid: caller.uid,
        title: `New application for ${jobTitleSnapshot}`,
        message: `${applicantSnapshot.displayName} applied to ${companyNameSnapshot}.`,
        category: 'career',
        targetTab: 'careers',
        relatedId: appRef.id,
        dedupeKey: `career_app_new:${appRef.id}`,
      },
      now
    );

    enqueueNotificationInTransaction(
      db,
      tx,
      {
        recipientUid: caller.uid,
        actorUid: caller.uid,
        title: 'Job application submitted',
        message: `Your application for ${jobTitleSnapshot} at ${companyNameSnapshot} was received.`,
        category: 'career',
        targetTab: 'careers',
        relatedId: appRef.id,
        dedupeKey: `career_app_confirm:${appRef.id}`,
      },
      now
    );

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CAREER_APPLICATION_SUBMITTED',
        targetType: 'careerApplications',
        targetId: appRef.id,
        metadata: {
          jobId: input.jobId,
          publisherUid,
          hasResume: Boolean(verifiedResumePath),
        },
      })
    );
  });

  return { ok: true, applicationId: appRef.id, status: 'submitted' as const };
});

export const withdrawCareerApplication = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  const input = parseOrThrow(withdrawCareerApplicationSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'withdrawCareerApplication');

  const appRef = db.collection('careerApplications').doc(input.applicationId);

  const txOutcome = await db.runTransaction(async (tx) => {
    const [, appSnap] = await Promise.all([
      assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: true }, tx),
      tx.get(appRef),
    ]);

    if (!appSnap.exists) {
      throw new HttpsError('not-found', 'Application was not found.');
    }

    const appData = appSnap.data()!;
    if (appData.applicantUid !== caller.uid) {
      throw new HttpsError(
        'permission-denied',
        'Only the applicant can withdraw this application.'
      );
    }

    const currentStatus = String(appData.status || 'submitted') as CareerApplicationStatus;
    const { idempotent } = assertCanWithdrawApplication(currentStatus);
    if (idempotent) {
      return {
        alreadyWithdrawn: true,
        resumeStoragePath:
          typeof appData.resumeStoragePath === 'string' ? appData.resumeStoragePath : null,
      };
    }

    const jobId = String(appData.jobId || '');
    const publisherUid = String(appData.publisherUid || '');
    const jobRef = db.collection('careerJobs').doc(jobId);
    const lockRef = db
      .collection('careerApplicationLocks')
      .doc(buildCareerApplicationLockId(jobId, caller.uid));
    const historyRef = appRef.collection('statusHistory').doc();

    const [jobSnap, lockSnap] = await Promise.all([tx.get(jobRef), tx.get(lockRef)]);

    const now = FieldValue.serverTimestamp();
    const note = input.reason.trim()
      ? `Withdrawn by applicant: ${input.reason.trim()}`
      : 'Withdrawn by applicant.';

    tx.update(appRef, {
      status: 'withdrawn',
      lastStatusNote: note,
      updatedAt: now,
      statusUpdatedAt: now,
      ...(input.deleteResume ? { resumeStoragePath: null } : {}),
    });

    tx.set(historyRef, {
      historyId: historyRef.id,
      fromStatus: currentStatus,
      toStatus: 'withdrawn',
      changedByUid: caller.uid,
      changedByRole: caller.role,
      note,
      createdAt: now,
    });

    if (lockSnap.exists && lockSnap.data()?.activeApplicationId === input.applicationId) {
      tx.update(lockRef, {
        status: 'withdrawn',
        updatedAt: now,
      });
    }

    if (jobSnap.exists) {
      const curCount = Number(jobSnap.data()?.applicantCount ?? 0);
      if (curCount > 0) {
        tx.update(jobRef, {
          applicantCount: FieldValue.increment(-1),
        });
      }
    }

    if (publisherUid && publisherUid !== caller.uid) {
      enqueueNotificationInTransaction(
        db,
        tx,
        {
          recipientUid: publisherUid,
          actorUid: caller.uid,
          title: 'Application withdrawn',
          message: `An applicant withdrew their application for ${String(appData.jobTitleSnapshot || 'your job listing')}.`,
          category: 'career',
          targetTab: 'careers',
          relatedId: input.applicationId,
          dedupeKey: `career_app_withdrawn:${input.applicationId}`,
        },
        now
      );
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CAREER_APPLICATION_WITHDRAWN',
        targetType: 'careerApplications',
        targetId: input.applicationId,
        metadata: {
          jobId,
          fromStatus: currentStatus,
          deleteResume: input.deleteResume,
        },
      })
    );

    return {
      alreadyWithdrawn: false,
      resumeStoragePath:
        typeof appData.resumeStoragePath === 'string' ? appData.resumeStoragePath : null,
    };
  });

  if (!txOutcome.alreadyWithdrawn && input.deleteResume && txOutcome.resumeStoragePath) {
    const otherRefs = await db
      .collection('careerApplications')
      .where('applicantUid', '==', caller.uid)
      .where('resumeStoragePath', '==', txOutcome.resumeStoragePath)
      .limit(1)
      .get();

    if (otherRefs.empty) {
      await deleteValidatedStorageObject(txOutcome.resumeStoragePath, 'resumes/', caller.uid);
    }
  }

  return {
    ok: true,
    applicationId: input.applicationId,
    status: 'withdrawn' as const,
    alreadyWithdrawn: txOutcome.alreadyWithdrawn,
  };
});

export const updateCareerApplicationStatus = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertRoleCaller(request, db, ['alumni', 'admin']);
  const input = parseOrThrow(updateCareerApplicationStatusSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'updateCareerApplicationStatus');

  const appRef = db.collection('careerApplications').doc(input.applicationId);
  const privateReviewRef = appRef.collection('private').doc('review');
  const historyRef = appRef.collection('statusHistory').doc();

  const txResult = await db.runTransaction(async (tx) => {
    const [, appSnap] = await Promise.all([
      assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: true }, tx),
      tx.get(appRef),
    ]);

    if (!appSnap.exists) {
      throw new HttpsError('not-found', 'Application was not found.');
    }

    const appData = appSnap.data()!;
    if (appData.publisherUid !== caller.uid && caller.role !== 'admin') {
      throw new HttpsError(
        'permission-denied',
        'You can only review applications for your own job listings.'
      );
    }

    const currentStatus = String(appData.status || 'submitted') as CareerApplicationStatus;
    const { idempotent } = assertValidApplicationEmployerTransition(
      currentStatus,
      input.targetStatus
    );

    const now = FieldValue.serverTimestamp();
    const feedback =
      input.employerFeedback !== undefined ? input.employerFeedback.trim() : undefined;

    if (idempotent && feedback === undefined && input.internalNotes === undefined) {
      return { status: currentStatus, alreadySet: true };
    }

    const statusNote =
      feedback || `Status updated from ${currentStatus.replace('_', ' ')} to ${input.targetStatus.replace('_', ' ')}.`;

    const patch: Record<string, unknown> = {
      updatedAt: now,
    };

    if (!idempotent) {
      patch.status = input.targetStatus;
      patch.statusUpdatedAt = now;
      patch.lastStatusNote = statusNote;
    }
    if (feedback !== undefined) {
      patch.employerFeedback = feedback;
    }

    tx.update(appRef, patch);

    if (input.internalNotes !== undefined) {
      tx.set(
        privateReviewRef,
        {
          internalNotes: input.internalNotes.trim(),
          updatedByUid: caller.uid,
          updatedAt: now,
        },
        { merge: true }
      );
    }

    if (!idempotent) {
      tx.set(historyRef, {
        historyId: historyRef.id,
        fromStatus: currentStatus,
        toStatus: input.targetStatus,
        changedByUid: caller.uid,
        changedByRole: caller.role,
        note: statusNote,
        createdAt: now,
      });

      const applicantUid = String(appData.applicantUid || '');
      if (applicantUid && applicantUid !== caller.uid) {
        enqueueNotificationInTransaction(
          db,
          tx,
          {
            recipientUid: applicantUid,
            actorUid: caller.uid,
            title: `Application status: ${input.targetStatus.replace('_', ' ')}`,
            message: `Your application for ${String(appData.jobTitleSnapshot || 'a career listing')} moved to ${input.targetStatus.replace('_', ' ')}.`,
            category: 'career',
            targetTab: 'careers',
            relatedId: input.applicationId,
            dedupeKey: `career_app_status:${input.applicationId}:${input.targetStatus}`,
          },
          now
        );
      }
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CAREER_APPLICATION_STATUS_UPDATED',
        targetType: 'careerApplications',
        targetId: input.applicationId,
        metadata: {
          jobId: String(appData.jobId || ''),
          fromStatus: currentStatus,
          toStatus: input.targetStatus,
          hasPrivateReviewNote: input.internalNotes !== undefined,
        },
      })
    );

    return { status: input.targetStatus, alreadySet: idempotent };
  });

  return { ok: true, applicationId: input.applicationId, ...txResult };
});

export const getCareerApplicationResumeAccess = onCall(CALLABLE_OPTIONS, async (request) => {
  const caller = await assertVerifiedMemberCaller(request, db);
  const input = parseOrThrow(getCareerApplicationResumeAccessSchema, request.data);
  await enforceRateLimit(db, caller.uid, 'getCareerApplicationResumeAccess');

  await assertActiveProfileOwner(db, caller, { allowAdminWithoutProfile: true });

  const appSnap = await db.collection('careerApplications').doc(input.applicationId).get();
  if (!appSnap.exists) {
    throw new HttpsError('not-found', 'Application was not found.');
  }

  const appData = appSnap.data()!;
  const applicantUid = String(appData.applicantUid || '');
  const publisherUid = String(appData.publisherUid || '');
  const status = String(appData.status || 'submitted');

  const isApplicantOwner = applicantUid === caller.uid;
  const isAdminCaller = caller.role === 'admin';
  const isAuthorizedPublisher = publisherUid === caller.uid && status !== 'withdrawn';

  if (!isApplicantOwner && !isAdminCaller && !isAuthorizedPublisher) {
    throw new HttpsError(
      'permission-denied',
      'You are not authorized to access this applicant resume.'
    );
  }

  const resumePathCheck = validateOwnedStoragePath(
    appData.resumeStoragePath,
    'resumes/',
    applicantUid
  );
  if (!resumePathCheck.valid) {
    throw new HttpsError('not-found', 'No resume PDF is attached to this application.');
  }

  const bucket = admin.storage().bucket();
  const file = bucket.file(resumePathCheck.path);
  const [exists] = await file.exists();
  if (!exists) {
    throw new HttpsError('not-found', 'Resume file no longer exists in storage.');
  }

  const expiresAtMs = Date.now() + 3 * 60 * 1000;
  const fileName = path.posix.basename(resumePathCheck.path);

  if (!isApplicantOwner) {
    await db.collection('auditLogs').add(
      buildAuditLogPayload({
        actorUid: caller.uid,
        actorRole: caller.role,
        action: 'CAREER_RESUME_ACCESSED',
        targetType: 'careerApplications',
        targetId: input.applicationId,
        metadata: {
          jobId: String(appData.jobId || ''),
          applicantUid,
        },
      })
    );
  }

  if (!IS_EMULATOR) {
    try {
      const [signedUrl] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: expiresAtMs,
      });
      return {
        mode: 'signed_url' as const,
        contentType: 'application/pdf' as const,
        fileName,
        signedUrl,
        expiresAtMs,
      };
    } catch {
      // Fall back to direct authorized byte delivery if Cloud IAM signBlob is unavailable.
    }
  }

  const [buffer] = await file.download();
  if (buffer.length > 10 * 1024 * 1024) {
    throw new HttpsError('failed-precondition', 'Resume file exceeds maximum supported size.');
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new HttpsError('failed-precondition', 'Stored resume failed PDF signature validation.');
  }

  return {
    mode: 'inline_base64' as const,
    contentType: 'application/pdf' as const,
    fileName,
    base64Data: buffer.toString('base64'),
    expiresAtMs,
  };
});

export const moderateCareerJob = onCall(CALLABLE_OPTIONS, async (request) => {
  const adminCaller = await assertAdmin(request, db);
  const input = parseOrThrow(moderateCareerJobSchema, request.data);
  await enforceRateLimit(db, adminCaller.uid, 'moderateCareerJob');

  const jobRef = db.collection('careerJobs').doc(input.jobId);
  const reportRef = input.reportId ? db.collection('contentReports').doc(input.reportId) : null;

  const outcome = await db.runTransaction(async (tx) => {
    const [jobSnap, reportSnap] = await Promise.all([
      tx.get(jobRef),
      reportRef ? tx.get(reportRef) : Promise.resolve(null),
    ]);

    if (!jobSnap.exists) {
      throw new HttpsError('not-found', 'Job listing was not found.');
    }

    const jobData = jobSnap.data()!;
    const currentStatus = String(jobData.status || 'draft') as CareerJobStatus;
    const publisherUid = String(jobData.publisherUid || '');
    const now = FieldValue.serverTimestamp();

    const patch: Record<string, unknown> = {
      moderationReason: input.reason.trim(),
      moderatedByUid: adminCaller.uid,
      moderatedAt: now,
      updatedAt: now,
    };

    if (input.action === 'restrict') {
      patch.moderationStatus = 'restricted';
      if (currentStatus !== 'archived') {
        patch.status = 'closed';
        patch.closedAt = now;
      }
    } else if (input.action === 'close') {
      if (currentStatus !== 'archived') {
        patch.status = 'closed';
        patch.closedAt = now;
      }
    } else {
      patch.moderationStatus = 'active';
      patch.moderationReason = null;
    }

    tx.update(jobRef, patch);

    if (reportRef && reportSnap?.exists && reportSnap.data()?.status === 'open') {
      const repData = reportSnap.data()!;
      tx.update(reportRef, {
        status: 'acknowledged',
        resolutionDecision: 'acknowledge',
        resolutionNote: input.reason.trim(),
        resolvedByUid: adminCaller.uid,
        resolvedAt: now,
        updatedAt: now,
      });

      const repReporterUid = String(repData.reporterUid || '');
      const repTargetType = String(repData.targetType || 'career_job');
      const repTargetId = String(repData.targetId || input.jobId);
      if (repReporterUid) {
        const repLockId = crypto
          .createHash('sha256')
          .update(`${repReporterUid}:${repTargetType}:${repTargetId}`)
          .digest('hex')
          .slice(0, 40);
        tx.set(
          db.collection('contentReportLocks').doc(repLockId),
          { status: 'acknowledged', updatedAt: now },
          { merge: true }
        );
      }

      const reporterUid = String(repData.reporterUid || '');
      if (reporterUid && reporterUid !== adminCaller.uid) {
        enqueueNotificationInTransaction(
          db,
          tx,
          {
            recipientUid: reporterUid,
            actorUid: adminCaller.uid,
            title: 'Action recorded on reported job listing',
            message: input.reason.trim(),
            category: 'moderation',
            targetTab: 'careers',
            relatedId: reportRef.id,
            dedupeKey: `moderation_resolved:${reportRef.id}`,
          },
          now
        );
      }
    }

    if (publisherUid && publisherUid !== adminCaller.uid) {
      enqueueNotificationInTransaction(
        db,
        tx,
        {
          recipientUid: publisherUid,
          actorUid: adminCaller.uid,
          title:
            input.action === 'restore'
              ? 'Job listing moderation restored'
              : 'Job listing moderated by administration',
          message: input.reason.trim(),
          category: 'moderation',
          targetTab: 'careers',
          relatedId: input.jobId,
          dedupeKey: `career_job_mod:${input.jobId}:${input.action}`,
        },
        now
      );
    }

    tx.set(
      db.collection('auditLogs').doc(),
      buildAuditLogPayload({
        actorUid: adminCaller.uid,
        actorRole: 'admin',
        action: 'CAREER_JOB_MODERATED',
        targetType: 'careerJobs',
        targetId: input.jobId,
        metadata: {
          action: input.action,
          reason: input.reason.trim(),
          reportId: input.reportId ?? null,
        },
      })
    );

    return {
      moderationStatus:
        input.action === 'restrict'
          ? 'restricted'
          : input.action === 'restore'
            ? 'active'
            : String(jobData.moderationStatus || 'active'),
      status: patch.status ? String(patch.status) : currentStatus,
    };
  });

  return { ok: true, jobId: input.jobId, ...outcome };
});
