import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import {
  FIREBASE_COLLECTIONS,
  getFirebaseFirestore,
  getFirebaseFunctions,
} from '../../config/firebase';
import { mapFirestoreError } from './errorUtils';

export type ContentReportTargetType = 'profile';

export type ContentReportReason =
  | 'harassment'
  | 'spam'
  | 'impersonation'
  | 'inappropriate_content'
  | 'misinformation'
  | 'other';

export type ContentReportStatus = 'open' | 'dismissed' | 'acknowledged';

export interface ContentReportEvidenceSnapshot {
  targetType: ContentReportTargetType;
  targetUid: string;
  displayName: string;
  role: 'student' | 'alumni' | 'admin';
  branchCode: string;
  departmentId: string;
  headline: string;
  company: string;
  profileActive: boolean;
}

export interface ContentReportRecord {
  reportId: string;
  reporterUid: string;
  targetType: ContentReportTargetType;
  targetId: string;
  targetOwnerUid: string;
  reason: ContentReportReason;
  details: string;
  evidenceSnapshot: ContentReportEvidenceSnapshot | null;
  status: ContentReportStatus;
  resolutionDecision: 'dismiss' | 'acknowledge' | null;
  resolutionNote: string | null;
  resolvedByUid: string | null;
}

export interface SubmitContentReportInput {
  targetType: ContentReportTargetType;
  targetId: string;
  reason: ContentReportReason;
  details: string;
}

export interface ResolveContentReportInput {
  reportId: string;
  decision: 'dismiss' | 'acknowledge';
  resolutionNote: string;
}

async function callModerationFunction<TInput, TResult>(
  name: string,
  payload: TInput
): Promise<TResult> {
  const [{ httpsCallable }, functions] = await Promise.all([
    import('firebase/functions'),
    getFirebaseFunctions(),
  ]);
  const callable = httpsCallable<TInput, TResult>(functions, name);
  const response = await callable(payload);
  return response.data;
}

function mapReportDoc(docId: string, data: Record<string, unknown>): ContentReportRecord {
  return {
    reportId: String(data.reportId || docId),
    reporterUid: String(data.reporterUid || ''),
    targetType: 'profile',
    targetId: String(data.targetId || ''),
    targetOwnerUid: String(data.targetOwnerUid || ''),
    reason: (data.reason as ContentReportReason) || 'other',
    details: String(data.details || ''),
    evidenceSnapshot:
      (data.evidenceSnapshot as ContentReportEvidenceSnapshot | undefined) ?? null,
    status: (data.status as ContentReportStatus) || 'open',
    resolutionDecision:
      (data.resolutionDecision as 'dismiss' | 'acknowledge' | null) ?? null,
    resolutionNote: typeof data.resolutionNote === 'string' ? data.resolutionNote : null,
    resolvedByUid: typeof data.resolvedByUid === 'string' ? data.resolvedByUid : null,
  };
}

export class FirestoreModerationRepository {
  async submitReport(
    input: SubmitContentReportInput
  ): Promise<{ ok: boolean; reportId: string; status: 'open' }> {
    try {
      return await callModerationFunction<
        SubmitContentReportInput,
        { ok: boolean; reportId: string; status: 'open' }
      >('reportContent', input);
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to submit moderation report.'));
    }
  }

  async resolveReport(input: ResolveContentReportInput): Promise<{
    ok: boolean;
    reportId: string;
    status: string;
    alreadyResolved: boolean;
  }> {
    try {
      return await callModerationFunction<
        ResolveContentReportInput,
        { ok: boolean; reportId: string; status: string; alreadyResolved: boolean }
      >('resolveContentReport', input);
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to resolve moderation report.'));
    }
  }

  async listMyReports(uid: string, pageSize = 20): Promise<ContentReportRecord[]> {
    try {
      const db = await getFirebaseFirestore();
      const q = query(
        collection(db, FIREBASE_COLLECTIONS.contentReports),
        where('reporterUid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(Math.max(1, Math.min(50, pageSize)))
      );
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) => mapReportDoc(docSnap.id, docSnap.data()));
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load your submitted reports.'));
    }
  }

  async listModerationQueue(options?: {
    status?: ContentReportStatus;
    pageSize?: number;
  }): Promise<ContentReportRecord[]> {
    try {
      const db = await getFirebaseFirestore();
      const status = options?.status ?? 'open';
      const safeLimit = Math.max(1, Math.min(50, options?.pageSize ?? 25));
      const q = query(
        collection(db, FIREBASE_COLLECTIONS.contentReports),
        where('status', '==', status),
        orderBy('createdAt', 'desc'),
        limit(safeLimit)
      );
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) => mapReportDoc(docSnap.id, docSnap.data()));
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load moderation queue.'));
    }
  }
}

export const moderationRepository = new FirestoreModerationRepository();
