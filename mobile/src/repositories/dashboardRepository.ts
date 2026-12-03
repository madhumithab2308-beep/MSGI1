import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { mapFirestoreError } from '@shared/firestore/errorUtils';
import { NotificationItem } from '@shared/types';
import { FIREBASE_COLLECTIONS, getMobileFirestore } from '../lib/firebase';

export interface MobileDashboardSummary {
  verifiedAlumniCount: number;
  verifiedStudentsCount: number;
  activeMentorsCount: number;
  publishedJobsCount: number;
}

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

export const mobileDashboardRepository = {
  async loadSummary(): Promise<MobileDashboardSummary> {
    try {
      const db = getMobileFirestore();
      const alumniCol = collection(db, FIREBASE_COLLECTIONS.alumniProfiles);
      const studentCol = collection(db, FIREBASE_COLLECTIONS.studentProfiles);
      const jobsCol = collection(db, FIREBASE_COLLECTIONS.careerJobs);

      const [alumniAgg, studentsAgg, mentorsAgg, jobsAgg] = await Promise.all([
        getCountFromServer(query(alumniCol, where('profileActive', '==', true))),
        getCountFromServer(query(studentCol, where('profileActive', '==', true))),
        getCountFromServer(
          query(alumniCol, where('profileActive', '==', true), where('isMentor', '==', true))
        ),
        getCountFromServer(
          query(
            jobsCol,
            where('status', '==', 'published'),
            where('moderationStatus', '==', 'active')
          )
        ),
      ]);

      return {
        verifiedAlumniCount: alumniAgg.data().count,
        verifiedStudentsCount: studentsAgg.data().count,
        activeMentorsCount: mentorsAgg.data().count,
        publishedJobsCount: jobsAgg.data().count,
      };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load network summary.'));
    }
  },

  async listNotifications(uid: string): Promise<NotificationItem[]> {
    try {
      const db = getMobileFirestore();
      const snap = await getDocs(
        query(
          collection(db, FIREBASE_COLLECTIONS.notifications),
          where('recipientUid', '==', uid),
          orderBy('createdAt', 'desc'),
          limit(30)
        )
      );
      return snap.docs.map((docSnap) => {
        const data = docSnap.data() as Record<string, unknown>;
        const categoryRaw = data.category;
        const category: NotificationItem['category'] =
          categoryRaw === 'mentor'
            ? 'mentor'
            : categoryRaw === 'career' || categoryRaw === 'job'
              ? 'job'
              : categoryRaw === 'event'
                ? 'event'
                : categoryRaw === 'moderation' || categoryRaw === 'system'
                  ? 'system'
                  : 'network';
        return {
          id: docSnap.id,
          title: typeof data.title === 'string' ? data.title : 'MSGI Update',
          message: typeof data.message === 'string' ? data.message : undefined,
          time: formatNotificationTime(data.createdAt),
          unread: data.unread !== false,
          category,
          targetTab:
            typeof data.targetTab === 'string'
              ? (data.targetTab as NotificationItem['targetTab'])
              : undefined,
        };
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load notifications.'));
    }
  },

  async markNotificationRead(notificationId: string): Promise<void> {
    try {
      const db = getMobileFirestore();
      await updateDoc(doc(db, FIREBASE_COLLECTIONS.notifications, notificationId), {
        unread: false,
      });
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to mark notification as read.'));
    }
  },

  async markAllNotificationsRead(uid: string): Promise<void> {
    try {
      const db = getMobileFirestore();
      const snap = await getDocs(
        query(
          collection(db, FIREBASE_COLLECTIONS.notifications),
          where('recipientUid', '==', uid),
          where('unread', '==', true),
          limit(50)
        )
      );
      if (snap.empty) return;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.update(d.ref, { unread: false });
      }
      await batch.commit();
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to clear notifications.'));
    }
  },
};
