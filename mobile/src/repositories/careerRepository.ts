import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  QueryConstraint,
  QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  where,
} from 'firebase/firestore';
import { deleteObject, ref, uploadBytesResumable } from 'firebase/storage';
import { mapFirestoreError } from '@shared/firestore/errorUtils';
import { BoundedCursorRegistry, FirestorePageResult } from '@shared/firestore/pagination';
import {
  CareerApplicationDocument,
  CareerApplicationPrivateReview,
  CareerApplicationStatus,
  CareerApplicationStatusHistoryEntry,
  CareerApplicationSubmitInput,
  CareerDiscoveryFilters,
  CareerEmploymentType,
  CareerExperienceLevel,
  CareerJobDocument,
  CareerJobInput,
  CareerJobModerationStatus,
  CareerJobStatus,
  CareerResumeAccessResult,
  CareerSavedJobDocument,
  CareerWorkMode,
} from '@shared/types/careers';
import { extractSearchTokens } from '@shared/utils/searchKeywords';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '@shared/utils/urlSanitizer';
import {
  FIREBASE_COLLECTIONS,
  getMobileFirestore,
  getMobileStorage,
} from '../lib/firebase';
import { callBackendApi } from '../services/apiClient';

const jobsCursorRegistry = new BoundedCursorRegistry<QueryDocumentSnapshot>(80);
const myJobsCursorRegistry = new BoundedCursorRegistry<QueryDocumentSnapshot>(40);
const myAppsCursorRegistry = new BoundedCursorRegistry<QueryDocumentSnapshot>(40);
const jobApplicantsCursorRegistry = new BoundedCursorRegistry<QueryDocumentSnapshot>(40);

function buildFacetToken(kind: 'emp' | 'exp' | 'mode' | 'skill' | 'loc', rawValue: string): string {
  const slug = rawValue
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `facet_${kind}_${slug}`;
}

function asTimestampMs(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (
    raw &&
    typeof raw === 'object' &&
    'toMillis' in raw &&
    typeof (raw as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (raw as { toMillis: () => number }).toMillis();
  }
  return null;
}

function asStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())) : [];
}

function mapJob(docId: string, data: Record<string, unknown>): CareerJobDocument {
  const pubRaw = (data.publisherSnapshot as Record<string, unknown> | undefined) ?? {};
  const pubName =
    typeof pubRaw.displayName === 'string' && pubRaw.displayName.trim()
      ? pubRaw.displayName.trim()
      : 'MSGI Alumnus';

  const emp: CareerEmploymentType =
    data.employmentType === 'part_time' || data.employmentType === 'contract'
      ? data.employmentType
      : 'full_time';
  const exp: CareerExperienceLevel =
    data.experienceLevel === 'graduate' || data.experienceLevel === 'entry_level'
      ? data.experienceLevel
      : 'experienced';
  const mode: CareerWorkMode =
    data.workMode === 'remote' || data.workMode === 'hybrid' ? data.workMode : 'onsite';
  const status: CareerJobStatus =
    data.status === 'published' || data.status === 'closed' || data.status === 'archived'
      ? data.status
      : 'draft';
  const modStatus: CareerJobModerationStatus =
    data.moderationStatus === 'flagged' || data.moderationStatus === 'restricted'
      ? data.moderationStatus
      : 'active';

  return {
    jobId: typeof data.jobId === 'string' ? data.jobId : docId,
    publisherUid: typeof data.publisherUid === 'string' ? data.publisherUid : '',
    publisherSnapshot: {
      uid: typeof pubRaw.uid === 'string' ? pubRaw.uid : String(data.publisherUid || ''),
      displayName: pubName,
      role: pubRaw.role === 'admin' ? 'admin' : 'alumni',
      branchCode: typeof pubRaw.branchCode === 'string' ? pubRaw.branchCode : 'MSEC',
      departmentId: typeof pubRaw.departmentId === 'string' ? pubRaw.departmentId : 'CSE',
      batchId: typeof pubRaw.batchId === 'string' ? pubRaw.batchId : '',
      headline: typeof pubRaw.headline === 'string' ? pubRaw.headline : '',
      company: typeof pubRaw.company === 'string' ? pubRaw.company : 'MSGI Network',
      avatarUrl: sanitizeAvatarUrl(typeof pubRaw.avatarUrl === 'string' ? pubRaw.avatarUrl : '', pubName),
    },
    companyName: typeof data.companyName === 'string' ? data.companyName : 'Partner Employer',
    companyLogoUrl: sanitizeHttpsUrl(typeof data.companyLogoUrl === 'string' ? data.companyLogoUrl : '') ?? '',
    title: typeof data.title === 'string' ? data.title : 'Career Opportunity',
    description: typeof data.description === 'string' ? data.description : '',
    responsibilities: asStringArray(data.responsibilities),
    qualifications: asStringArray(data.qualifications),
    requiredSkills: asStringArray(data.requiredSkills),
    preferredSkills: asStringArray(data.preferredSkills),
    employmentType: emp,
    experienceLevel: exp,
    experienceMin: typeof data.experienceMin === 'number' ? data.experienceMin : 0,
    experienceMax: typeof data.experienceMax === 'number' ? data.experienceMax : 0,
    workMode: mode,
    location: typeof data.location === 'string' ? data.location : 'India',
    salaryRange: typeof data.salaryRange === 'string' ? data.salaryRange : '',
    applicationDeadlineMs: typeof data.applicationDeadlineMs === 'number' ? data.applicationDeadlineMs : Date.now(),
    applicationMethod: data.applicationMethod === 'external_link' ? 'external_link' : 'msgi_apply',
    externalApplyUrl: sanitizeHttpsUrl(typeof data.externalApplyUrl === 'string' ? data.externalApplyUrl : '') ?? '',
    openings: typeof data.openings === 'number' ? data.openings : null,
    screeningQuestions: asStringArray(data.screeningQuestions),
    requireResume: data.requireResume !== false,
    status,
    moderationStatus: modStatus,
    moderationReason: typeof data.moderationReason === 'string' ? data.moderationReason : null,
    moderatedByUid: typeof data.moderatedByUid === 'string' ? data.moderatedByUid : null,
    applicantCount: typeof data.applicantCount === 'number' ? data.applicantCount : 0,
    searchKeywords: asStringArray(data.searchKeywords),
    createdAtMs: asTimestampMs(data.createdAt),
    updatedAtMs: asTimestampMs(data.updatedAt),
    publishedAtMs: asTimestampMs(data.publishedAt),
    closedAtMs: asTimestampMs(data.closedAt),
  };
}

function mapApplication(docId: string, data: Record<string, unknown>): CareerApplicationDocument {
  const appRaw = (data.applicantSnapshot as Record<string, unknown> | undefined) ?? {};
  const appName =
    typeof appRaw.displayName === 'string' && appRaw.displayName.trim()
      ? appRaw.displayName.trim()
      : 'MSGI Member';

  const statusRaw = data.status;
  const status: CareerApplicationStatus =
    statusRaw === 'under_review' ||
    statusRaw === 'shortlisted' ||
    statusRaw === 'interview' ||
    statusRaw === 'rejected' ||
    statusRaw === 'withdrawn' ||
    statusRaw === 'accepted'
      ? statusRaw
      : 'submitted';

  const rawAnswers = Array.isArray(data.screeningAnswers) ? data.screeningAnswers : [];
  const screeningAnswers = rawAnswers
    .filter(
      (i): i is { question: string; answer: string } =>
        Boolean(i) &&
        typeof i === 'object' &&
        typeof (i as { question?: unknown }).question === 'string' &&
        typeof (i as { answer?: unknown }).answer === 'string'
    )
    .map((i) => ({ question: i.question, answer: i.answer }));

  return {
    applicationId: typeof data.applicationId === 'string' ? data.applicationId : docId,
    jobId: typeof data.jobId === 'string' ? data.jobId : '',
    jobTitleSnapshot: typeof data.jobTitleSnapshot === 'string' ? data.jobTitleSnapshot : 'Career Opportunity',
    companyNameSnapshot: typeof data.companyNameSnapshot === 'string' ? data.companyNameSnapshot : 'Employer',
    publisherUid: typeof data.publisherUid === 'string' ? data.publisherUid : '',
    applicantUid: typeof data.applicantUid === 'string' ? data.applicantUid : '',
    applicantSnapshot: {
      uid: typeof appRaw.uid === 'string' ? appRaw.uid : String(data.applicantUid || ''),
      displayName: appName,
      role: appRaw.role === 'alumni' ? 'alumni' : 'student',
      branchCode: typeof appRaw.branchCode === 'string' ? appRaw.branchCode : 'MSEC',
      departmentId: typeof appRaw.departmentId === 'string' ? appRaw.departmentId : 'CSE',
      batchId: typeof appRaw.batchId === 'string' ? appRaw.batchId : '',
      headline: typeof appRaw.headline === 'string' ? appRaw.headline : '',
      company: typeof appRaw.company === 'string' ? appRaw.company : '',
      avatarUrl: sanitizeAvatarUrl(typeof appRaw.avatarUrl === 'string' ? appRaw.avatarUrl : '', appName),
    },
    status,
    resumeStoragePath:
      typeof data.resumeStoragePath === 'string' && data.resumeStoragePath.trim()
        ? data.resumeStoragePath.trim()
        : null,
    coverLetter: typeof data.coverLetter === 'string' ? data.coverLetter : '',
    screeningAnswers,
    employerFeedback: typeof data.employerFeedback === 'string' ? data.employerFeedback : '',
    lastStatusNote: typeof data.lastStatusNote === 'string' ? data.lastStatusNote : '',
    submittedAtMs: asTimestampMs(data.submittedAt),
    updatedAtMs: asTimestampMs(data.updatedAt),
    statusUpdatedAtMs: asTimestampMs(data.statusUpdatedAt),
  };
}

function pickPushdownToken(filters: CareerDiscoveryFilters): string | null {
  const searchTokens = extractSearchTokens(filters.search);
  if (searchTokens.length > 0) return searchTokens.sort((a, b) => b.length - a.length)[0];
  if (filters.employmentType && filters.employmentType !== 'All') {
    return buildFacetToken('emp', filters.employmentType);
  }
  if (filters.workMode && filters.workMode !== 'All') {
    return buildFacetToken('mode', filters.workMode);
  }
  if (filters.experienceLevel && filters.experienceLevel !== 'All') {
    return buildFacetToken('exp', filters.experienceLevel);
  }
  return null;
}

export const mobileCareerRepository = {
  clearCache(): void {
    jobsCursorRegistry.clearAll();
    myJobsCursorRegistry.clearAll();
    myAppsCursorRegistry.clearAll();
    jobApplicantsCursorRegistry.clearAll();
  },

  async queryPublishedJobs(
    uid: string,
    filters: CareerDiscoveryFilters = {},
    pageSize = 12,
    cursor?: string | null
  ): Promise<FirestorePageResult<CareerJobDocument>> {
    try {
      const db = getMobileFirestore();
      const bounded = Math.max(1, Math.min(20, pageSize));
      const constraints: QueryConstraint[] = [
        where('status', '==', 'published'),
        where('moderationStatus', '==', 'active'),
      ];
      const pushdown = pickPushdownToken(filters);
      if (pushdown) {
        constraints.push(where('searchKeywords', 'array-contains', pushdown));
      }
      constraints.push(orderBy('publishedAt', 'desc'));

      const cursorSnap = cursor ? jobsCursorRegistry.get(uid, cursor) : null;
      if (cursorSnap) {
        constraints.push(startAfter(cursorSnap));
      }
      constraints.push(limit(bounded + 1));

      const snap = await getDocs(query(collection(db, FIREBASE_COLLECTIONS.careerJobs), ...constraints));
      const hasMore = snap.docs.length > bounded;
      const docs = hasMore ? snap.docs.slice(0, bounded) : snap.docs;
      const items = docs
        .map((d) => mapJob(d.id, d.data()))
        .filter((job) => {
          if (filters.employmentType && filters.employmentType !== 'All' && job.employmentType !== filters.employmentType) {
            return false;
          }
          if (filters.workMode && filters.workMode !== 'All' && job.workMode !== filters.workMode) {
            return false;
          }
          if (filters.experienceLevel && filters.experienceLevel !== 'All' && job.experienceLevel !== filters.experienceLevel) {
            return false;
          }
          if (filters.search?.trim()) {
            const tokens = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean);
            const haystack = [job.title, job.companyName, job.location, ...job.requiredSkills]
              .join(' ')
              .toLowerCase();
            if (!tokens.every((t) => haystack.includes(t))) return false;
          }
          return true;
        });

      let nextCursor: string | null = null;
      if (hasMore && docs.length > 0) {
        nextCursor = `jobs:${docs[docs.length - 1].id}`;
        jobsCursorRegistry.set(uid, nextCursor, docs[docs.length - 1]);
      }
      return { items, hasMore, nextCursor };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load career opportunities.'));
    }
  },

  async queryMyPublishedJobs(
    uid: string,
    pageSize = 15,
    cursor?: string | null
  ): Promise<FirestorePageResult<CareerJobDocument>> {
    try {
      const db = getMobileFirestore();
      const bounded = Math.max(1, Math.min(25, pageSize));
      const constraints: QueryConstraint[] = [
        where('publisherUid', '==', uid),
        orderBy('updatedAt', 'desc'),
      ];
      const cursorSnap = cursor ? myJobsCursorRegistry.get(uid, cursor) : null;
      if (cursorSnap) constraints.push(startAfter(cursorSnap));
      constraints.push(limit(bounded + 1));

      const snap = await getDocs(query(collection(db, FIREBASE_COLLECTIONS.careerJobs), ...constraints));
      const hasMore = snap.docs.length > bounded;
      const docs = hasMore ? snap.docs.slice(0, bounded) : snap.docs;
      let nextCursor: string | null = null;
      if (hasMore && docs.length > 0) {
        nextCursor = `myjobs:${docs[docs.length - 1].id}`;
        myJobsCursorRegistry.set(uid, nextCursor, docs[docs.length - 1]);
      }
      return { items: docs.map((d) => mapJob(d.id, d.data())), hasMore, nextCursor };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load your job postings.'));
    }
  },

  async listSavedJobs(uid: string): Promise<CareerSavedJobDocument[]> {
    try {
      const db = getMobileFirestore();
      const snap = await getDocs(
        query(
          collection(db, FIREBASE_COLLECTIONS.careerSavedJobs),
          where('uid', '==', uid),
          orderBy('savedAt', 'desc'),
          limit(50)
        )
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          savedId: String(data.savedId || d.id),
          uid: String(data.uid || ''),
          jobId: String(data.jobId || ''),
          titleSnapshot: String(data.titleSnapshot || ''),
          companyNameSnapshot: String(data.companyNameSnapshot || ''),
          locationSnapshot: String(data.locationSnapshot || ''),
          workMode: data.workMode === 'remote' || data.workMode === 'hybrid' ? data.workMode : 'onsite',
          employmentType:
            data.employmentType === 'part_time' || data.employmentType === 'contract'
              ? data.employmentType
              : 'full_time',
          savedAtMs: asTimestampMs(data.savedAt),
        };
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load saved jobs.'));
    }
  },

  async saveJob(uid: string, job: CareerJobDocument): Promise<void> {
    try {
      const db = getMobileFirestore();
      const savedId = `${uid}_${job.jobId}`;
      await setDoc(doc(db, FIREBASE_COLLECTIONS.careerSavedJobs, savedId), {
        savedId,
        uid,
        jobId: job.jobId,
        titleSnapshot: job.title,
        companyNameSnapshot: job.companyName,
        locationSnapshot: job.location,
        workMode: job.workMode,
        employmentType: job.employmentType,
        savedAt: serverTimestamp(),
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to save job bookmark.'));
    }
  },

  async unsaveJob(uid: string, jobId: string): Promise<void> {
    try {
      const db = getMobileFirestore();
      await deleteDoc(doc(db, FIREBASE_COLLECTIONS.careerSavedJobs, `${uid}_${jobId}`));
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to remove saved job bookmark.'));
    }
  },

  async listMyApplications(
    uid: string,
    pageSize = 20,
    cursor?: string | null
  ): Promise<FirestorePageResult<CareerApplicationDocument>> {
    try {
      const db = getMobileFirestore();
      const bounded = Math.max(1, Math.min(30, pageSize));
      const constraints: QueryConstraint[] = [
        where('applicantUid', '==', uid),
        orderBy('submittedAt', 'desc'),
      ];
      const cursorSnap = cursor ? myAppsCursorRegistry.get(uid, cursor) : null;
      if (cursorSnap) constraints.push(startAfter(cursorSnap));
      constraints.push(limit(bounded + 1));

      const snap = await getDocs(
        query(collection(db, FIREBASE_COLLECTIONS.careerApplications), ...constraints)
      );
      const hasMore = snap.docs.length > bounded;
      const docs = hasMore ? snap.docs.slice(0, bounded) : snap.docs;
      let nextCursor: string | null = null;
      if (hasMore && docs.length > 0) {
        nextCursor = `myapps:${docs[docs.length - 1].id}`;
        myAppsCursorRegistry.set(uid, nextCursor, docs[docs.length - 1]);
      }
      return { items: docs.map((d) => mapApplication(d.id, d.data())), hasMore, nextCursor };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load your applications.'));
    }
  },

  async listJobApplicants(
    publisherUid: string,
    jobId: string,
    pageSize = 20,
    cursor?: string | null
  ): Promise<FirestorePageResult<CareerApplicationDocument>> {
    try {
      const db = getMobileFirestore();
      const bounded = Math.max(1, Math.min(30, pageSize));
      const constraints: QueryConstraint[] = [
        where('publisherUid', '==', publisherUid),
        where('jobId', '==', jobId),
        orderBy('submittedAt', 'desc'),
      ];
      const cursorSnap = cursor ? jobApplicantsCursorRegistry.get(publisherUid, cursor) : null;
      if (cursorSnap) constraints.push(startAfter(cursorSnap));
      constraints.push(limit(bounded + 1));

      const snap = await getDocs(
        query(collection(db, FIREBASE_COLLECTIONS.careerApplications), ...constraints)
      );
      const hasMore = snap.docs.length > bounded;
      const docs = hasMore ? snap.docs.slice(0, bounded) : snap.docs;
      let nextCursor: string | null = null;
      if (hasMore && docs.length > 0) {
        nextCursor = `applicants:${jobId}:${docs[docs.length - 1].id}`;
        jobApplicantsCursorRegistry.set(publisherUid, nextCursor, docs[docs.length - 1]);
      }
      return { items: docs.map((d) => mapApplication(d.id, d.data())), hasMore, nextCursor };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load job applicants.'));
    }
  },

  async getApplicationStatusHistory(
    applicationId: string
  ): Promise<CareerApplicationStatusHistoryEntry[]> {
    try {
      const db = getMobileFirestore();
      const snap = await getDocs(
        query(
          collection(db, FIREBASE_COLLECTIONS.careerApplications, applicationId, 'statusHistory'),
          orderBy('createdAt', 'desc'),
          limit(30)
        )
      );
      return snap.docs.map((d) => {
        const data = d.data();
        return {
          historyId: String(data.historyId || d.id),
          fromStatus: (data.fromStatus as CareerApplicationStatus) || null,
          toStatus: (data.toStatus as CareerApplicationStatus) || 'submitted',
          changedByUid: String(data.changedByUid || ''),
          changedByRole: String(data.changedByRole || 'system'),
          note: String(data.note || ''),
          createdAtMs: asTimestampMs(data.createdAt),
        };
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load application status history.'));
    }
  },

  async getApplicationPrivateReview(
    applicationId: string
  ): Promise<CareerApplicationPrivateReview | null> {
    try {
      const db = getMobileFirestore();
      const snap = await getDoc(
        doc(db, FIREBASE_COLLECTIONS.careerApplications, applicationId, 'private', 'review')
      );
      if (!snap.exists()) return null;
      const data = snap.data();
      return {
        internalNotes: typeof data.internalNotes === 'string' ? data.internalNotes : '',
        updatedByUid: typeof data.updatedByUid === 'string' ? data.updatedByUid : null,
        updatedAtMs: asTimestampMs(data.updatedAt),
      };
    } catch {
      return null;
    }
  },

  async uploadPrivateResumeFromUri(uid: string, fileUri: string): Promise<string> {
    const response = await fetch(fileUri);
    const blob = await response.blob();
    if (blob.size <= 0) {
      throw new Error('Selected PDF file is empty.');
    }
    if (blob.size > 10 * 1024 * 1024) {
      throw new Error('Resume PDF exceeds the 10 MB limit.');
    }

    const randHex = Array.from({ length: 12 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    const objectPath = `resumes/${uid}/resume-${Date.now()}-${randHex}.pdf`;
    const storage = getMobileStorage();
    const storageRef = ref(storage, objectPath);

    await new Promise<void>((resolve, reject) => {
      const task = uploadBytesResumable(storageRef, blob, {
        contentType: 'application/pdf',
        customMetadata: { ownerUid: uid, category: 'resume' },
      });
      task.on('state_changed', undefined, reject, () => resolve());
    });

    return objectPath;
  },

  async submitApplication(
    _uid: string,
    input: CareerApplicationSubmitInput
  ): Promise<{ ok: boolean; applicationId: string; status: CareerApplicationStatus }> {
    try {
      const { jobId, ...body } = input;
      return await callBackendApi<{
        ok: boolean;
        applicationId: string;
        status: CareerApplicationStatus;
      }>(`/api/v1/careers/jobs/${encodeURIComponent(jobId)}/apply`, body, {
        limitedUseAppCheck: false,
        actionLabel: 'Job application submission',
      });
    } catch (err) {
      if (input.resumeStoragePath) {
        const storage = getMobileStorage();
        await deleteObject(ref(storage, input.resumeStoragePath)).catch(() => undefined);
      }
      throw new Error(mapFirestoreError(err, 'Unable to submit job application.'));
    }
  },

  async withdrawApplication(
    applicationId: string,
    reason = ''
  ): Promise<{ ok: boolean; applicationId: string; status: 'withdrawn' }> {
    try {
      return await callBackendApi<{ ok: boolean; applicationId: string; status: 'withdrawn' }>(
        `/api/v1/careers/applications/${encodeURIComponent(applicationId)}/withdraw`,
        { reason, deleteResume: false },
        {
          limitedUseAppCheck: false,
          actionLabel: 'Application withdrawal',
        }
      );
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to withdraw application.'));
    }
  },

  async createJob(
    input: CareerJobInput
  ): Promise<{ ok: boolean; jobId: string; status: CareerJobStatus }> {
    try {
      return await callBackendApi<{ ok: boolean; jobId: string; status: CareerJobStatus }>(
        '/api/v1/careers/jobs',
        input as unknown as Record<string, unknown>,
        {
          limitedUseAppCheck: false,
          actionLabel: 'Job creation',
        }
      );
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to create career job.'));
    }
  },

  async transitionJobStatus(
    jobId: string,
    targetStatus: 'published' | 'closed' | 'archived'
  ): Promise<{ ok: boolean; jobId: string; status: CareerJobStatus }> {
    try {
      return await callBackendApi<{ ok: boolean; jobId: string; status: CareerJobStatus }>(
        `/api/v1/careers/jobs/${encodeURIComponent(jobId)}/status`,
        { targetStatus },
        {
          limitedUseAppCheck: false,
          actionLabel: 'Job status update',
        }
      );
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to update job status.'));
    }
  },

  async updateApplicationStatus(params: {
    applicationId: string;
    targetStatus: 'under_review' | 'shortlisted' | 'interview' | 'rejected' | 'accepted';
    employerFeedback?: string;
    internalNotes?: string;
  }): Promise<{ ok: boolean; applicationId: string; status: CareerApplicationStatus }> {
    try {
      const { applicationId, ...body } = params;
      return await callBackendApi<{
        ok: boolean;
        applicationId: string;
        status: CareerApplicationStatus;
      }>(`/api/v1/careers/applications/${encodeURIComponent(applicationId)}/status`, body, {
        limitedUseAppCheck: false,
        actionLabel: 'Application review update',
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to update application status.'));
    }
  },

  async getResumeAccess(applicationId: string): Promise<CareerResumeAccessResult> {
    try {
      return await callBackendApi<CareerResumeAccessResult>(
        `/api/v1/careers/applications/${encodeURIComponent(applicationId)}/resume-access`,
        {},
        {
          limitedUseAppCheck: false,
          actionLabel: 'Resume access',
        }
      );
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to fetch applicant resume.'));
    }
  },
};
