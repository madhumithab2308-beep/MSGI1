import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  where,
} from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  FIREBASE_COLLECTIONS,
  getFirebaseFirestore,
  getFirebaseFunctions,
} from '../../config/firebase';
import { DirectoryCursor, DirectoryMemberCard } from '../../types/directory';
import {
  CancelMentorshipRequestInput,
  MentorshipRequestDocument,
  RespondMentorshipRequestInput,
  SubmitMentorshipRequestInput,
} from '../../types/mentorship';
import { MsgiBranchCode } from '../../types';
import { formatValidationError, submitMentorshipRequestSchema } from '../validationSchemas';
import { directoryRepository } from './directoryRepository';
import { mapFirestoreError } from './errorUtils';
import { FirestoreSubscriptionHub } from './realtimeHub';

function mapMentorshipDoc(docSnap: QueryDocumentSnapshot): MentorshipRequestDocument {
  const data = docSnap.data() as Partial<MentorshipRequestDocument>;
  return {
    requestId: typeof data.requestId === 'string' ? data.requestId : docSnap.id,
    participantUids: Array.isArray(data.participantUids) ? data.participantUids : [],
    menteeUid: String(data.menteeUid || ''),
    menteeName: String(data.menteeName || 'MSGI Member'),
    menteeRole: data.menteeRole ?? 'student',
    menteeBranchCode: data.menteeBranchCode ?? 'MSEC',
    menteeDepartmentId: String(data.menteeDepartmentId || ''),
    menteeBatchId: String(data.menteeBatchId || ''),
    menteeAvatarUrl: String(data.menteeAvatarUrl || ''),
    mentorUid: String(data.mentorUid || ''),
    mentorName: String(data.mentorName || 'MSGI Mentor'),
    mentorHeadline: String(data.mentorHeadline || ''),
    mentorCompany: String(data.mentorCompany || ''),
    mentorBranchCode: data.mentorBranchCode ?? 'MSEC',
    mentorDepartmentId: String(data.mentorDepartmentId || ''),
    mentorBatchId: String(data.mentorBatchId || ''),
    mentorAvatarUrl: String(data.mentorAvatarUrl || ''),
    topic: String(data.topic || ''),
    preferredFormat: data.preferredFormat ?? '1:1 Video',
    message: String(data.message || ''),
    status: data.status ?? 'pending',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    respondedAt: data.respondedAt,
    responseNote: typeof data.responseNote === 'string' ? data.responseNote : null,
  };
}

const mentorshipHub = new FirestoreSubscriptionHub<MentorshipRequestDocument>();

export class FirestoreMentorshipRepository {
  async listAvailableMentors(params?: {
    branchCode?: MsgiBranchCode | 'All';
    departmentId?: string;
    search?: string;
    pageSize?: number;
    cursor?: DirectoryCursor;
  }): Promise<{
    items: DirectoryMemberCard[];
    hasMore: boolean;
    nextCursor: DirectoryCursor;
  }> {
    return directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        onlyMentors: true,
        branchCode: params?.branchCode,
        departmentId: params?.departmentId,
        search: params?.search,
      },
      params?.pageSize ?? 12,
      params?.cursor
    );
  }

  async listMentorshipRequests(uid: string): Promise<MentorshipRequestDocument[]> {
    try {
      const db = await getFirebaseFirestore();
      const q = query(
        collection(db, FIREBASE_COLLECTIONS.mentorshipRequests),
        where('participantUids', 'array-contains', uid),
        orderBy('updatedAt', 'desc'),
        limit(100)
      );
      const snap = await getDocs(q);
      return snap.docs.map(mapMentorshipDoc);
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load mentorship requests.'));
    }
  }

  subscribeMentorshipRequests(
    uid: string,
    onData: (items: MentorshipRequestDocument[]) => void,
    onError: (message: string) => void
  ): () => void {
    return mentorshipHub.subscribe(
      `mentorship:${uid}`,
      async () => {
        const db = await getFirebaseFirestore();
        return query(
          collection(db, FIREBASE_COLLECTIONS.mentorshipRequests),
          where('participantUids', 'array-contains', uid),
          orderBy('updatedAt', 'desc'),
          limit(100)
        );
      },
      mapMentorshipDoc,
      onData,
      onError,
      'Unable to stream mentorship updates.'
    );
  }

  async submitMentorshipRequest(
    rawInput: SubmitMentorshipRequestInput
  ): Promise<{ ok: boolean; requestId: string; status: string }> {
    const parsed = submitMentorshipRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }

    try {
      const functions = await getFirebaseFunctions();
      const callable = httpsCallable<
        SubmitMentorshipRequestInput,
        { ok: boolean; requestId: string; status: string }
      >(functions, 'submitMentorshipRequest');
      const res = await callable(parsed.data);
      return res.data;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to submit mentorship request.'));
    }
  }

  async respondToMentorshipRequest(
    input: RespondMentorshipRequestInput
  ): Promise<{ ok: boolean; requestId: string; status: string }> {
    try {
      const functions = await getFirebaseFunctions();
      const callable = httpsCallable<
        RespondMentorshipRequestInput,
        { ok: boolean; requestId: string; status: string }
      >(functions, 'respondToMentorshipRequest');
      const res = await callable(input);
      return res.data;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to respond to mentorship request.'));
    }
  }

  async cancelMentorshipRequest(
    input: CancelMentorshipRequestInput
  ): Promise<{ ok: boolean; requestId: string; status: string }> {
    try {
      const functions = await getFirebaseFunctions();
      const callable = httpsCallable<
        CancelMentorshipRequestInput,
        { ok: boolean; requestId: string; status: string }
      >(functions, 'cancelMentorshipRequest');
      const res = await callable(input);
      return res.data;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to cancel mentorship request.'));
    }
  }
}

export const mentorshipRepository = new FirestoreMentorshipRepository();
