import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  QueryDocumentSnapshot,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { FIREBASE_COLLECTIONS, getFirebaseFirestore } from '../../config/firebase';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { MsgiBranchCode, NotificationItem } from '../../types';
import { PortalIdentity } from '../../types/auth';
import { DirectoryMemberCard } from '../../types/directory';
import { directoryRepository } from './directoryRepository';
import { mapFirestoreError } from './errorUtils';
import { FirestoreSubscriptionHub } from './realtimeHub';

export interface DashboardNetworkSummary {
  verifiedAlumniCount: number;
  verifiedStudentsCount: number;
  activeMentorsCount: number;
  branchCounts: Record<MsgiBranchCode, number>;
  suggestedProfiles: DirectoryMemberCard[];
}

export type DashboardSummaryIdentity = Pick<PortalIdentity, 'uid' | 'userRole' | 'branchCode'>;

const SUMMARY_CACHE_TTL_MS = 60_000;

function formatNotificationTime(createdAt: unknown): string {
  if (
    typeof createdAt === 'object' &&
    createdAt !== null &&
    'toDate' in createdAt &&
    typeof (createdAt as { toDate: unknown }).toDate === 'function'
  ) {
    const date = (createdAt as { toDate: () => Date }).toDate();
    const diffMs = Math.max(0, Date.now() - date.getTime());
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${Math.floor(diffHours / 24)}d ago`;
  }
  return 'Recent';
}

function mapNotificationDoc(docSnap: QueryDocumentSnapshot): NotificationItem {
  const data = docSnap.data() as Record<string, unknown>;
  const categoryRaw = data.category;
  const category: NotificationItem['category'] =
    categoryRaw === 'mentor' ||
    categoryRaw === 'job' ||
    categoryRaw === 'event' ||
    categoryRaw === 'system'
      ? categoryRaw
      : 'network';

  const targetTab =
    typeof data.targetTab === 'string'
      ? (data.targetTab as NotificationItem['targetTab'])
      : undefined;

  return {
    id: docSnap.id,
    title: typeof data.title === 'string' ? data.title : 'MSGI Update',
    message: typeof data.message === 'string' ? data.message : undefined,
    time: formatNotificationTime(data.createdAt),
    unread: data.unread !== false,
    category,
    targetTab,
  };
}

const notificationsHub = new FirestoreSubscriptionHub<NotificationItem>();

export class FirestoreDashboardRepository {
  private summaryCache = new Map<
    string,
    { summary: DashboardNetworkSummary; cachedAt: number }
  >();
  private summaryInFlight = new Map<
    string,
    { token: object; promise: Promise<DashboardNetworkSummary> }
  >();
  private cacheEpoch = 0;

  clearSummaryCache(): void {
    this.cacheEpoch += 1;
    this.summaryCache.clear();
    this.summaryInFlight.clear();
  }

  async loadNetworkSummary(
    identity: DashboardSummaryIdentity,
    options?: { forceRefresh?: boolean }
  ): Promise<DashboardNetworkSummary> {
    const cacheKey = `${identity.uid}:${identity.userRole}:${identity.branchCode}`;
    const cached = this.summaryCache.get(cacheKey);
    if (!options?.forceRefresh && cached && Date.now() - cached.cachedAt < SUMMARY_CACHE_TTL_MS) {
      return cached.summary;
    }

    if (!options?.forceRefresh) {
      const existingInFlight = this.summaryInFlight.get(cacheKey);
      if (existingInFlight) {
        return existingInFlight.promise;
      }
    }

    const startEpoch = this.cacheEpoch;
    const token = {};
    const loadPromise = this.fetchNetworkSummary(identity, cacheKey, startEpoch).finally(() => {
      if (this.summaryInFlight.get(cacheKey)?.token === token) {
        this.summaryInFlight.delete(cacheKey);
      }
    });

    this.summaryInFlight.set(cacheKey, { token, promise: loadPromise });
    return loadPromise;
  }

  private async fetchNetworkSummary(
    identity: DashboardSummaryIdentity,
    cacheKey: string,
    startEpoch: number
  ): Promise<DashboardNetworkSummary> {
    try {
      const db = await getFirebaseFirestore();
      const alumniCol = collection(db, FIREBASE_COLLECTIONS.alumniProfiles);
      const studentCol = collection(db, FIREBASE_COLLECTIONS.studentProfiles);

      const [
        verifiedAlumniAgg,
        verifiedStudentsAgg,
        activeMentorsAgg,
        branchAggResults,
        suggestionsPage,
      ] = await Promise.all([
        getCountFromServer(query(alumniCol, where('profileActive', '==', true))),
        getCountFromServer(query(studentCol, where('profileActive', '==', true))),
        getCountFromServer(
          query(alumniCol, where('profileActive', '==', true), where('isMentor', '==', true))
        ),
        Promise.all(
          MSGI_BRANCHES.map(async (b) => {
            const agg = await getCountFromServer(
              query(
                alumniCol,
                where('profileActive', '==', true),
                where('branchCode', '==', b.code)
              )
            );
            return [b.code, agg.data().count] as const;
          })
        ),
        directoryRepository.queryDirectoryPage(
          {
            audience: identity.userRole === 'student' ? 'alumni' : 'all',
            branchCode: identity.branchCode,
          },
          8
        ),
      ]);

      const suggestedProfiles = suggestionsPage.items.filter((m) => m.uid !== identity.uid);
      if (suggestedProfiles.length < 4) {
        const broadPage = await directoryRepository.queryDirectoryPage(
          { audience: identity.userRole === 'student' ? 'alumni' : 'all' },
          8
        );
        const seen = new Set(suggestedProfiles.map((m) => m.uid));
        for (const item of broadPage.items) {
          if (item.uid !== identity.uid && !seen.has(item.uid)) {
            suggestedProfiles.push(item);
            seen.add(item.uid);
          }
        }
      }

      const branchCounts: Record<MsgiBranchCode, number> = {
        MSEC: 0,
        MSSM: 0,
        MCW: 0,
        IIET: 0,
        NEST: 0,
      };
      for (const [code, count] of branchAggResults) {
        branchCounts[code] = count;
      }

      const summary: DashboardNetworkSummary = {
        verifiedAlumniCount: verifiedAlumniAgg.data().count,
        verifiedStudentsCount: verifiedStudentsAgg.data().count,
        activeMentorsCount: activeMentorsAgg.data().count,
        branchCounts,
        suggestedProfiles: suggestedProfiles.slice(0, 6),
      };
      if (this.cacheEpoch === startEpoch) {
        this.summaryCache.set(cacheKey, { summary, cachedAt: Date.now() });
      }
      return summary;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load dashboard summary.'));
    }
  }

  subscribeNotifications(
    uid: string,
    onData: (items: NotificationItem[]) => void,
    onError: (message: string) => void
  ): () => void {
    return notificationsHub.subscribe(
      `notif:${uid}`,
      async () => {
        const db = await getFirebaseFirestore();
        return query(
          collection(db, FIREBASE_COLLECTIONS.notifications),
          where('recipientUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(30)
        );
      },
      mapNotificationDoc,
      onData,
      onError,
      'Unable to stream notifications.'
    );
  }

  async markNotificationRead(notificationId: string): Promise<void> {
    try {
      const db = await getFirebaseFirestore();
      await updateDoc(doc(db, FIREBASE_COLLECTIONS.notifications, notificationId), {
        unread: false,
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to mark notification as read.'));
    }
  }

  async markAllNotificationsRead(uid: string): Promise<void> {
    try {
      const db = await getFirebaseFirestore();
      const q = query(
        collection(db, FIREBASE_COLLECTIONS.notifications),
        where('recipientUid', '==', uid),
        where('unread', '==', true),
        limit(30)
      );
      const snap = await getDocs(q);
      if (snap.empty) return;
      const batch = writeBatch(db);
      for (const docSnap of snap.docs) {
        batch.update(docSnap.ref, { unread: false });
      }
      await batch.commit();
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to mark all notifications as read.'));
    }
  }
}

export const dashboardRepository = new FirestoreDashboardRepository();
