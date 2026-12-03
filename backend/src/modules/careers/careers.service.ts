import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { BackendEnvironment } from '../../config/environment';
import { AuthenticatedCaller } from '../../middleware/authenticateFirebase';
import { enforceRateLimit } from '../../middleware/rateLimit';
import { buildAuditLogPayload } from '../../shared/authorization';
import {
  assertActiveProfileOwner,
  assertNotBlocked,
  assertRoleCaller,
  assertVerifiedMemberCaller,
  enqueueNotificationInTransaction,
  resolveVerifiedPublicSnapshot,
  sanitizeSnapshotHttpsUrl,
} from '../../shared/memberAccess';
import { AppError } from '../../shared/response';
import {
  CareerResumeAccessPayload,
  deleteValidatedResumeObject,
  getAuthorizedResumeAccess,
} from '../../shared/resumeStorage';
import {
  CareerApplicationStatus,
  CareerJobStatus,
  CreateCareerJobInput,
  SubmitCareerApplicationBody,
  assertCanWithdrawApplication,
  assertJobAcceptingApplications,
  assertValidApplicationEmployerTransition,
  assertValidJobStatusTransition,
  buildCareerApplicationLockId,
  buildCareerJobSearchKeywords,
  normalizeStringList,
  validateApplicantResumeStoragePath,
  validateCareerDeadlineMs,
} from './careers.schema';

function buildNormalizedJobFields(input: CreateCareerJobInput) {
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
    throw new AppError(400, 'invalid-argument', 'At least one job responsibility is required.');
  }
  if (qualifications.length === 0) {
    throw new AppError(400, 'invalid-argument', 'At least one qualification is required.');
  }
  if (requiredSkills.length === 0) {
    throw new AppError(400, 'invalid-argument', 'At least one required skill is needed.');
  }

  const companyLogoUrl = sanitizeSnapshotHttpsUrl(input.companyLogoUrl);
  const externalApplyUrl =
    input.applicationMethod === 'external_link'
      ? sanitizeSnapshotHttpsUrl(input.externalApplyUrl)
      : '';
  if (input.applicationMethod === 'external_link' && !externalApplyUrl) {
    throw new AppError(400, 'invalid-argument', 'External apply link must be a valid https:// URL.');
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

export class CareersService {
  constructor(
    private readonly db: admin.firestore.Firestore,
    private readonly app: admin.app.App,
    private readonly env: BackendEnvironment
  ) {}

  async createJob(
    authCaller: AuthenticatedCaller,
    input: CreateCareerJobInput
  ): Promise<{ ok: true; jobId: string; status: CareerJobStatus }> {
    const caller = await assertRoleCaller(authCaller, this.db, ['alumni', 'admin']);
    await enforceRateLimit(this.db, caller.uid, 'createCareerJob');

    const initialStatus: CareerJobStatus = input.publishImmediately ? 'published' : 'draft';
    validateCareerDeadlineMs(input.applicationDeadlineMs, {
      requireFuture: initialStatus === 'published',
    });

    const normalized = buildNormalizedJobFields(input);
    const jobRef = this.db.collection('careerJobs').doc();
    const privateContactRef = jobRef.collection('private').doc('recruiterContact');

    await this.db.runTransaction(async (tx) => {
      await assertActiveProfileOwner(this.db, caller, { allowAdminWithoutProfile: true }, tx);
      const publisherSnapshot = await resolveVerifiedPublicSnapshot(
        this.db,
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
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action:
            initialStatus === 'published' ? 'CAREER_JOB_PUBLISHED' : 'CAREER_JOB_DRAFT_CREATED',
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
  }

  async transitionJobStatus(
    authCaller: AuthenticatedCaller,
    params: { jobId: string; targetStatus: 'published' | 'closed' | 'archived' }
  ): Promise<{ ok: true; jobId: string; status: CareerJobStatus; alreadySet: boolean }> {
    const caller = await assertRoleCaller(authCaller, this.db, ['alumni', 'admin']);
    await enforceRateLimit(this.db, caller.uid, 'updateCareerJob');

    const jobRef = this.db.collection('careerJobs').doc(params.jobId);

    const result = await this.db.runTransaction(async (tx) => {
      const [, jobSnap] = await Promise.all([
        assertActiveProfileOwner(this.db, caller, { allowAdminWithoutProfile: true }, tx),
        tx.get(jobRef),
      ]);

      if (!jobSnap.exists) {
        throw new AppError(404, 'not-found', 'Job listing was not found.');
      }

      const jobData = jobSnap.data()!;
      if (jobData.publisherUid !== caller.uid && caller.role !== 'admin') {
        throw new AppError(403, 'permission-denied', 'You can only manage your own job listings.');
      }

      if (jobData.moderationStatus === 'restricted' && caller.role !== 'admin') {
        throw new AppError(
          403,
          'permission-denied',
          'This job listing was restricted by an administrator.'
        );
      }

      const currentStatus = String(jobData.status || 'draft') as CareerJobStatus;
      const { idempotent } = assertValidJobStatusTransition(currentStatus, params.targetStatus);
      if (idempotent) {
        return { status: currentStatus, alreadySet: true };
      }

      if (params.targetStatus === 'published') {
        if (jobData.moderationStatus === 'restricted') {
          throw new AppError(
            412,
            'failed-precondition',
            'Restore moderation status before republishing a restricted job.'
          );
        }
        validateCareerDeadlineMs(Number(jobData.applicationDeadlineMs), { requireFuture: true });
      }

      const now = FieldValue.serverTimestamp();
      const patch: Record<string, unknown> = {
        status: params.targetStatus,
        updatedAt: now,
      };

      if (params.targetStatus === 'published' && !jobData.publishedAt) {
        patch.publishedAt = now;
        patch.closedAt = null;
      } else if (params.targetStatus === 'published') {
        patch.closedAt = null;
      } else if (params.targetStatus === 'closed' || params.targetStatus === 'archived') {
        patch.closedAt = now;
      }

      tx.update(jobRef, patch);

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action: 'CAREER_JOB_STATUS_CHANGED',
          targetType: 'careerJobs',
          targetId: params.jobId,
          metadata: {
            fromStatus: currentStatus,
            toStatus: params.targetStatus,
          },
        })
      );

      return { status: params.targetStatus as CareerJobStatus, alreadySet: false };
    });

    return { ok: true, jobId: params.jobId, ...result };
  }

  async submitApplication(
    authCaller: AuthenticatedCaller,
    jobId: string,
    input: SubmitCareerApplicationBody
  ): Promise<{ ok: true; applicationId: string; status: 'submitted' }> {
    const caller = await assertRoleCaller(authCaller, this.db, ['student', 'alumni']);
    await enforceRateLimit(this.db, caller.uid, 'submitCareerApplication');

    const jobRef = this.db.collection('careerJobs').doc(jobId);
    const lockId = buildCareerApplicationLockId(jobId, caller.uid);
    const lockRef = this.db.collection('careerApplicationLocks').doc(lockId);
    const appRef = this.db.collection('careerApplications').doc();
    const historyRef = appRef.collection('statusHistory').doc();

    await this.db.runTransaction(async (tx) => {
      const [, applicantSnapshot, jobSnap, lockSnap] = await Promise.all([
        assertActiveProfileOwner(this.db, caller, { allowAdminWithoutProfile: false }, tx),
        resolveVerifiedPublicSnapshot(this.db, caller.uid, { requireActiveProfile: true }, tx),
        tx.get(jobRef),
        tx.get(lockRef),
      ]);

      if (!jobSnap.exists) {
        throw new AppError(404, 'not-found', 'Job opportunity was not found.');
      }

      const jobData = jobSnap.data()!;
      const publisherUid = String(jobData.publisherUid || '');
      if (!publisherUid) {
        throw new AppError(412, 'failed-precondition', 'Job publisher metadata is invalid.');
      }

      if (publisherUid === caller.uid) {
        throw new AppError(400, 'invalid-argument', 'You cannot apply to your own job listing.');
      }

      await assertNotBlocked(this.db, caller.uid, publisherUid, tx);

      assertJobAcceptingApplications({
        status: jobData.status,
        moderationStatus: jobData.moderationStatus,
        applicationMethod: jobData.applicationMethod,
        applicationDeadlineMs: jobData.applicationDeadlineMs,
      });

      if (lockSnap.exists && lockSnap.data()?.status !== 'withdrawn') {
        throw new AppError(
          409,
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
            throw new AppError(
              400,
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
        jobId,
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
        jobId,
        applicantUid: caller.uid,
        activeApplicationId: appRef.id,
        status: 'active',
        updatedAt: now,
      });

      tx.update(jobRef, {
        applicantCount: FieldValue.increment(1),
      });

      enqueueNotificationInTransaction(
        this.db,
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
        this.db,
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
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action: 'CAREER_APPLICATION_SUBMITTED',
          targetType: 'careerApplications',
          targetId: appRef.id,
          metadata: {
            jobId,
            publisherUid,
            hasResume: Boolean(verifiedResumePath),
          },
        })
      );
    });

    return { ok: true, applicationId: appRef.id, status: 'submitted' };
  }

  async withdrawApplication(
    authCaller: AuthenticatedCaller,
    params: { applicationId: string; reason: string; deleteResume: boolean }
  ): Promise<{
    ok: true;
    applicationId: string;
    status: 'withdrawn';
    alreadyWithdrawn: boolean;
  }> {
    const caller = await assertVerifiedMemberCaller(authCaller, this.db);
    await enforceRateLimit(this.db, caller.uid, 'withdrawCareerApplication');

    const appRef = this.db.collection('careerApplications').doc(params.applicationId);

    const txOutcome = await this.db.runTransaction(async (tx) => {
      const [, appSnap] = await Promise.all([
        assertActiveProfileOwner(this.db, caller, { allowAdminWithoutProfile: true }, tx),
        tx.get(appRef),
      ]);

      if (!appSnap.exists) {
        throw new AppError(404, 'not-found', 'Application was not found.');
      }

      const appData = appSnap.data()!;
      if (appData.applicantUid !== caller.uid) {
        throw new AppError(403, 'permission-denied', 'Only the applicant can withdraw this application.');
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
      const jobRef = this.db.collection('careerJobs').doc(jobId);
      const lockRef = this.db
        .collection('careerApplicationLocks')
        .doc(buildCareerApplicationLockId(jobId, caller.uid));
      const historyRef = appRef.collection('statusHistory').doc();

      const [jobSnap, lockSnap] = await Promise.all([tx.get(jobRef), tx.get(lockRef)]);

      const now = FieldValue.serverTimestamp();
      const note = params.reason.trim()
        ? `Withdrawn by applicant: ${params.reason.trim()}`
        : 'Withdrawn by applicant.';

      tx.update(appRef, {
        status: 'withdrawn',
        lastStatusNote: note,
        updatedAt: now,
        statusUpdatedAt: now,
        ...(params.deleteResume ? { resumeStoragePath: null } : {}),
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

      if (lockSnap.exists && lockSnap.data()?.activeApplicationId === params.applicationId) {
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
          this.db,
          tx,
          {
            recipientUid: publisherUid,
            actorUid: caller.uid,
            title: 'Application withdrawn',
            message: `An applicant withdrew their application for ${String(
              appData.jobTitleSnapshot || 'your job listing'
            )}.`,
            category: 'career',
            targetTab: 'careers',
            relatedId: params.applicationId,
            dedupeKey: `career_app_withdrawn:${params.applicationId}`,
          },
          now
        );
      }

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action: 'CAREER_APPLICATION_WITHDRAWN',
          targetType: 'careerApplications',
          targetId: params.applicationId,
          metadata: {
            jobId,
            fromStatus: currentStatus,
            deleteResume: params.deleteResume,
          },
        })
      );

      return {
        alreadyWithdrawn: false,
        resumeStoragePath:
          typeof appData.resumeStoragePath === 'string' ? appData.resumeStoragePath : null,
      };
    });

    if (!txOutcome.alreadyWithdrawn && params.deleteResume && txOutcome.resumeStoragePath) {
      const otherRefs = await this.db
        .collection('careerApplications')
        .where('applicantUid', '==', caller.uid)
        .where('resumeStoragePath', '==', txOutcome.resumeStoragePath)
        .limit(1)
        .get();

      if (otherRefs.empty) {
        await deleteValidatedResumeObject({
          app: this.app,
          bucketName: this.env.firebaseStorageBucket,
          objectPath: txOutcome.resumeStoragePath,
          expectedUid: caller.uid,
        });
      }
    }

    return {
      ok: true,
      applicationId: params.applicationId,
      status: 'withdrawn',
      alreadyWithdrawn: txOutcome.alreadyWithdrawn,
    };
  }

  async updateApplicationStatus(
    authCaller: AuthenticatedCaller,
    params: {
      applicationId: string;
      targetStatus: 'under_review' | 'shortlisted' | 'interview' | 'rejected' | 'accepted';
      employerFeedback?: string;
      internalNotes?: string;
    }
  ): Promise<{ ok: true; applicationId: string; status: CareerApplicationStatus; alreadySet: boolean }> {
    const caller = await assertRoleCaller(authCaller, this.db, ['alumni', 'admin']);
    await enforceRateLimit(this.db, caller.uid, 'updateCareerApplicationStatus');

    const appRef = this.db.collection('careerApplications').doc(params.applicationId);
    const privateReviewRef = appRef.collection('private').doc('review');
    const historyRef = appRef.collection('statusHistory').doc();

    const txResult = await this.db.runTransaction(async (tx) => {
      const [, appSnap] = await Promise.all([
        assertActiveProfileOwner(this.db, caller, { allowAdminWithoutProfile: true }, tx),
        tx.get(appRef),
      ]);

      if (!appSnap.exists) {
        throw new AppError(404, 'not-found', 'Application was not found.');
      }

      const appData = appSnap.data()!;
      if (appData.publisherUid !== caller.uid && caller.role !== 'admin') {
        throw new AppError(
          403,
          'permission-denied',
          'You can only review applications for your own job listings.'
        );
      }

      const currentStatus = String(appData.status || 'submitted') as CareerApplicationStatus;
      const { idempotent } = assertValidApplicationEmployerTransition(
        currentStatus,
        params.targetStatus
      );

      const now = FieldValue.serverTimestamp();
      const feedback =
        params.employerFeedback !== undefined ? params.employerFeedback.trim() : undefined;

      if (idempotent && feedback === undefined && params.internalNotes === undefined) {
        return { status: currentStatus, alreadySet: true };
      }

      const statusNote =
        feedback ||
        `Status updated from ${currentStatus.replace('_', ' ')} to ${params.targetStatus.replace('_', ' ')}.`;

      const patch: Record<string, unknown> = {
        updatedAt: now,
      };

      if (!idempotent) {
        patch.status = params.targetStatus;
        patch.statusUpdatedAt = now;
        patch.lastStatusNote = statusNote;
      }
      if (feedback !== undefined) {
        patch.employerFeedback = feedback;
      }

      tx.update(appRef, patch);

      if (params.internalNotes !== undefined) {
        tx.set(
          privateReviewRef,
          {
            internalNotes: params.internalNotes.trim(),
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
          toStatus: params.targetStatus,
          changedByUid: caller.uid,
          changedByRole: caller.role,
          note: statusNote,
          createdAt: now,
        });

        const applicantUid = String(appData.applicantUid || '');
        if (applicantUid) {
          enqueueNotificationInTransaction(
            this.db,
            tx,
            {
              recipientUid: applicantUid,
              actorUid: caller.uid,
              title: `Application update: ${String(appData.jobTitleSnapshot || 'Career Opportunity')}`,
              message: `Your application status is now ${params.targetStatus.replace('_', ' ')}.`,
              category: 'career',
              targetTab: 'careers',
              relatedId: params.applicationId,
              dedupeKey: `career_app_status:${params.applicationId}:${params.targetStatus}`,
            },
            now
          );
        }
      }

      tx.set(
        this.db.collection('auditLogs').doc(),
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action: 'CAREER_APPLICATION_STATUS_UPDATED',
          targetType: 'careerApplications',
          targetId: params.applicationId,
          metadata: {
            fromStatus: currentStatus,
            toStatus: params.targetStatus,
          },
        })
      );

      return { status: params.targetStatus as CareerApplicationStatus, alreadySet: idempotent };
    });

    return { ok: true, applicationId: params.applicationId, ...txResult };
  }

  async getApplicationResumeAccess(
    authCaller: AuthenticatedCaller,
    applicationId: string
  ): Promise<CareerResumeAccessPayload> {
    const caller = await assertVerifiedMemberCaller(authCaller, this.db);
    await enforceRateLimit(this.db, caller.uid, 'getCareerApplicationResumeAccess');
    await assertActiveProfileOwner(this.db, caller, { allowAdminWithoutProfile: true });

    const appSnap = await this.db.collection('careerApplications').doc(applicationId).get();
    if (!appSnap.exists) {
      throw new AppError(404, 'not-found', 'Application was not found.');
    }

    const appData = appSnap.data()!;
    const applicantUid = String(appData.applicantUid || '');
    const publisherUid = String(appData.publisherUid || '');
    const status = String(appData.status || 'submitted');

    const isApplicantOwner = applicantUid === caller.uid;
    const isAdminCaller = caller.role === 'admin';
    const isAuthorizedPublisher = publisherUid === caller.uid && status !== 'withdrawn';

    if (!isApplicantOwner && !isAdminCaller && !isAuthorizedPublisher) {
      throw new AppError(
        403,
        'permission-denied',
        'You are not authorized to access this applicant resume.'
      );
    }

    const accessResult = await getAuthorizedResumeAccess({
      app: this.app,
      bucketName: this.env.firebaseStorageBucket,
      resumeStoragePath: appData.resumeStoragePath,
      applicantUid,
      isEmulator: this.env.isEmulator,
    });

    if (!isApplicantOwner) {
      await this.db.collection('auditLogs').add(
        buildAuditLogPayload({
          actorUid: caller.uid,
          actorRole: caller.role,
          action: 'CAREER_RESUME_ACCESSED',
          targetType: 'careerApplications',
          targetId: applicationId,
          metadata: {
            jobId: String(appData.jobId || ''),
            applicantUid,
          },
        })
      );
    }

    return accessResult;
  }
}
