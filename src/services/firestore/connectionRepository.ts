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
import {
  CancelConnectionRequestInput,
  ConnectionRequestDocument,
  RespondConnectionRequestInput,
  SendConnectionRequestInput,
} from '../../types/connection';
import { formatValidationError, sendConnectionRequestSchema } from '../validationSchemas';
import { mapFirestoreError } from './errorUtils';
import { FirestoreSubscriptionHub } from './realtimeHub';

function mapConnectionDoc(docSnap: QueryDocumentSnapshot): ConnectionRequestDocument {
  const data = docSnap.data() as Partial<ConnectionRequestDocument>;
  return {
    requestId: typeof data.requestId === 'string' ? data.requestId : docSnap.id,
    participantUids: Array.isArray(data.participantUids) ? data.participantUids : [],
    senderUid: String(data.senderUid || ''),
    receiverUid: String(data.receiverUid || ''),
    senderName: String(data.senderName || 'MSGI Member'),
    senderRole: data.senderRole ?? 'student',
    senderBranchCode: data.senderBranchCode ?? 'MSEC',
    senderDepartmentId: String(data.senderDepartmentId || ''),
    senderBatchId: String(data.senderBatchId || ''),
    senderAvatarUrl: String(data.senderAvatarUrl || ''),
    senderHeadline: typeof data.senderHeadline === 'string' ? data.senderHeadline : '',
    receiverName: String(data.receiverName || 'MSGI Member'),
    receiverRole: data.receiverRole ?? 'alumni',
    receiverBranchCode: data.receiverBranchCode ?? 'MSEC',
    receiverDepartmentId: String(data.receiverDepartmentId || ''),
    receiverBatchId: String(data.receiverBatchId || ''),
    receiverAvatarUrl: String(data.receiverAvatarUrl || ''),
    receiverHeadline: typeof data.receiverHeadline === 'string' ? data.receiverHeadline : '',
    status: data.status ?? 'pending',
    message: typeof data.message === 'string' ? data.message : '',
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
    respondedAt: data.respondedAt,
  };
}

const connectionHub = new FirestoreSubscriptionHub<ConnectionRequestDocument>();

export class FirestoreConnectionRepository {
  async listConnectionRequests(uid: string): Promise<ConnectionRequestDocument[]> {
    try {
      const db = await getFirebaseFirestore();
      const q = query(
        collection(db, FIREBASE_COLLECTIONS.connectionRequests),
        where('participantUids', 'array-contains', uid),
        orderBy('updatedAt', 'desc'),
        limit(100)
      );
      const snap = await getDocs(q);
      return snap.docs.map(mapConnectionDoc);
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load connection requests.'));
    }
  }

  subscribeConnectionRequests(
    uid: string,
    onData: (items: ConnectionRequestDocument[]) => void,
    onError: (message: string) => void
  ): () => void {
    return connectionHub.subscribe(
      `conn:${uid}`,
      async () => {
        const db = await getFirebaseFirestore();
        return query(
          collection(db, FIREBASE_COLLECTIONS.connectionRequests),
          where('participantUids', 'array-contains', uid),
          orderBy('updatedAt', 'desc'),
          limit(100)
        );
      },
      mapConnectionDoc,
      onData,
      onError,
      'Unable to stream connection updates.'
    );
  }

  async sendConnectionRequest(
    rawInput: SendConnectionRequestInput
  ): Promise<{ ok: boolean; requestId: string; status: string }> {
    const parsed = sendConnectionRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }

    try {
      const functions = await getFirebaseFunctions();
      const callable = httpsCallable<
        SendConnectionRequestInput,
        { ok: boolean; requestId: string; status: string }
      >(functions, 'sendConnectionRequest');
      const res = await callable(parsed.data);
      return res.data;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to send connection request.'));
    }
  }

  async respondToConnectionRequest(
    input: RespondConnectionRequestInput
  ): Promise<{ ok: boolean; requestId: string; status: string }> {
    try {
      const functions = await getFirebaseFunctions();
      const callable = httpsCallable<
        RespondConnectionRequestInput,
        { ok: boolean; requestId: string; status: string }
      >(functions, 'respondToConnectionRequest');
      const res = await callable(input);
      return res.data;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to update connection request.'));
    }
  }

  async cancelConnectionRequest(
    input: CancelConnectionRequestInput
  ): Promise<{ ok: boolean; requestId: string; status: string }> {
    try {
      const functions = await getFirebaseFunctions();
      const callable = httpsCallable<
        CancelConnectionRequestInput,
        { ok: boolean; requestId: string; status: string }
      >(functions, 'cancelConnectionRequest');
      const res = await callable(input);
      return res.data;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to cancel connection request.'));
    }
  }
}

export const connectionRepository = new FirestoreConnectionRepository();
