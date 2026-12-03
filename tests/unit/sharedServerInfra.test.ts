import { describe, expect, it, vi } from 'vitest';
import type * as admin from 'firebase-admin';

import {
  buildPublicSnapshot,
  resolveVerifiedPublicSnapshot,
} from '../../functions/src/shared/snapshots';
import {
  MAX_NOTIFICATION_FANOUT,
  buildDeterministicNotificationId,
  buildNotificationPayload,
  dispatchNotification,
  dispatchNotificationsBatch,
} from '../../functions/src/shared/notifications';
import {
  assertActiveProfileOwner,
  assertNotBlocked,
  buildUserBlockDocId,
} from '../../functions/src/shared/accessControl';
import {
  deleteValidatedStorageObject,
  validateOwnedStoragePath,
  withServerStorageRollback,
} from '../../functions/src/shared/storageCleanup';

function createFakeFirestore(docs: Record<string, Record<string, unknown>>) {
  let autoId = 0;

  const makeRef = (path: string) => {
    const ref = {
      path,
      id: path.split('/').pop() ?? '',
      get: vi.fn(async () => {
        const data = docs[path];
        return {
          exists: Boolean(data),
          id: ref.id,
          data: () => (data ? { ...data } : undefined),
        };
      }),
      set: vi.fn(async (data: Record<string, unknown>) => {
        docs[path] = { ...data };
      }),
      create: vi.fn(async (data: Record<string, unknown>) => {
        if (docs[path]) {
          const err = new Error('ALREADY_EXISTS') as Error & { code?: number };
          err.code = 6;
          throw err;
        }
        docs[path] = { ...data };
      }),
    };
    return ref;
  };

  const db = {
    collection: (name: string) => ({
      doc: (id?: string) => {
        const docId = id ?? `auto_${++autoId}`;
        return makeRef(`${name}/${docId}`);
      },
    }),
  };

  return db as unknown as admin.firestore.Firestore;
}

describe('Phase 3.0 shared server infrastructure', () => {
  describe('snapshots helper', () => {
    it('resolves verified student, alumni, admin-with-profile, and admin-without-profile while stripping PII & unsafe URLs', async () => {
      const db = createFakeFirestore({
        'users/stu-1': {
          role: 'student',
          isActive: true,
          verificationStatus: 'verified',
          displayName: 'Priya',
          email: 'priya@msgi.edu.in',
          registerNumber: '311522104001',
          phone: '9999999999',
        },
        'studentProfiles/stu-1': {
          uid: 'stu-1',
          displayName: 'Priya S',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          batchId: 'MSEC-2022-2026',
          headline: 'Final Year CSE',
          avatarUrl: 'javascript:alert(1)',
          profileActive: true,
        },
        'users/alu-1': {
          role: 'alumni',
          isActive: true,
          verificationStatus: 'verified',
          email: 'arjun@alumni.msgi.edu.in',
        },
        'alumniProfiles/alu-1': {
          uid: 'alu-1',
          displayName: 'Arjun',
          branchCode: 'MSSM',
          departmentId: 'ECE',
          batchId: 'MSSM-2016-2020',
          company: 'Zoho',
          headline: 'Staff Engineer @ Zoho',
          avatarUrl: 'https://cdn.example.com/arjun.png',
          isMentor: true,
          profileActive: true,
        },
        'users/adm-with': {
          role: 'admin',
          isActive: true,
          verificationStatus: 'verified',
          branchCode: 'MSEC',
          departmentId: 'CSE',
        },
        'alumniProfiles/adm-with': {
          uid: 'adm-with',
          displayName: 'Dean Kumar',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          company: 'MSGI',
          isMentor: true,
          profileActive: true,
        },
        'users/adm-bare': {
          role: 'admin',
          isActive: true,
          verificationStatus: 'verified',
          displayName: 'Platform Admin',
          branchCode: 'NEST',
          departmentId: 'IT',
          avatarUrl: 'https://cdn.example.com/adm.png',
        },
      });

      const stu = await resolveVerifiedPublicSnapshot(db, 'stu-1');
      expect(stu).toMatchObject({
        uid: 'stu-1',
        displayName: 'Priya S',
        role: 'student',
        branchCode: 'MSEC',
        avatarUrl: '',
        profileActive: true,
        isMentor: false,
      });
      expect(stu).not.toHaveProperty('email');
      expect(stu).not.toHaveProperty('registerNumber');
      expect(stu).not.toHaveProperty('phone');

      const alu = await resolveVerifiedPublicSnapshot(db, 'alu-1');
      expect(alu).toMatchObject({
        uid: 'alu-1',
        displayName: 'Arjun',
        role: 'alumni',
        company: 'Zoho',
        avatarUrl: 'https://cdn.example.com/arjun.png',
        isMentor: true,
        profileActive: true,
      });

      const admWith = await resolveVerifiedPublicSnapshot(db, 'adm-with');
      expect(admWith.displayName).toBe('Dean Kumar');
      expect(admWith.isMentor).toBe(true);
      expect(admWith.profileActive).toBe(true);

      const admBare = await resolveVerifiedPublicSnapshot(db, 'adm-bare');
      expect(admBare).toMatchObject({
        uid: 'adm-bare',
        displayName: 'Platform Admin',
        role: 'admin',
        branchCode: 'NEST',
        profileActive: true,
        isMentor: false,
      });
    });

    it('fails closed for pending, deactivated, missing profile, inactive profile, and role mismatch', async () => {
      const db = createFakeFirestore({
        'users/pending-1': {
          role: 'student',
          isActive: true,
          verificationStatus: 'pending',
        },
        'users/deact-1': {
          role: 'student',
          isActive: false,
          verificationStatus: 'verified',
        },
        'users/no-prof': {
          role: 'alumni',
          isActive: true,
          verificationStatus: 'verified',
        },
        'users/inactive-prof': {
          role: 'alumni',
          isActive: true,
          verificationStatus: 'verified',
        },
        'alumniProfiles/inactive-prof': {
          uid: 'inactive-prof',
          profileActive: false,
        },
        'users/stu-only': {
          role: 'student',
          isActive: true,
          verificationStatus: 'verified',
        },
        'studentProfiles/stu-only': {
          uid: 'stu-only',
          profileActive: true,
        },
      });

      await expect(resolveVerifiedPublicSnapshot(db, 'missing-uid')).rejects.toMatchObject({
        code: 'not-found',
      });
      await expect(resolveVerifiedPublicSnapshot(db, 'pending-1')).rejects.toMatchObject({
        code: 'failed-precondition',
      });
      await expect(resolveVerifiedPublicSnapshot(db, 'deact-1')).rejects.toMatchObject({
        code: 'failed-precondition',
      });
      await expect(resolveVerifiedPublicSnapshot(db, 'no-prof')).rejects.toMatchObject({
        code: 'failed-precondition',
      });
      await expect(resolveVerifiedPublicSnapshot(db, 'inactive-prof')).rejects.toMatchObject({
        code: 'failed-precondition',
      });
      await expect(
        resolveVerifiedPublicSnapshot(db, 'stu-only', { expectedRole: 'alumni' })
      ).rejects.toMatchObject({
        code: 'failed-precondition',
      });

      const fallbackSnap = buildPublicSnapshot({
        uid: 'admin-1',
        userData: { role: 'admin', isActive: true, avatarUrl: 'http://insecure.local/a.png' },
      });
      expect(fallbackSnap.avatarUrl).toBe('');
      expect(fallbackSnap.profileActive).toBe(true);
    });
  });

  describe('notifications helper', () => {
    it('supports deduplication keys, self-skip, and bounded fan-out caps', async () => {
      const store: Record<string, Record<string, unknown>> = {};
      const db = createFakeFirestore(store);

      const first = await dispatchNotification(db, {
        recipientUid: 'u-1',
        actorUid: 'u-2',
        title: '  Event   Reminder ',
        message: 'Tomorrow at 10am',
        category: 'event',
        targetTab: 'events',
        relatedId: 'evt-1',
        dedupeKey: 'evt-1:reminder',
      });
      expect(first.dispatched).toBe(true);
      expect(first.notificationId).toBe(
        buildDeterministicNotificationId('u-1', 'evt-1:reminder')
      );

      const dup = await dispatchNotification(db, {
        recipientUid: 'u-1',
        actorUid: 'u-2',
        title: 'Event Reminder',
        message: 'Tomorrow at 10am',
        category: 'event',
        targetTab: 'events',
        relatedId: 'evt-1',
        dedupeKey: 'evt-1:reminder',
      });
      expect(dup).toEqual({
        dispatched: false,
        deduplicated: true,
        notificationId: first.notificationId,
      });

      const batchInputs = [
        {
          recipientUid: 'actor-1',
          actorUid: 'actor-1',
          title: 'Self notification',
          message: 'Should skip',
          category: 'community' as const,
          targetTab: 'feed',
          relatedId: 'post-1',
        },
        ...Array.from({ length: MAX_NOTIFICATION_FANOUT + 5 }, (_, idx) => ({
          recipientUid: `user-${idx}`,
          actorUid: 'actor-1',
          title: `Notice ${idx}`,
          message: 'Body',
          category: 'community' as const,
          targetTab: 'feed',
          relatedId: 'post-1',
        })),
      ];

      const batchSummary = await dispatchNotificationsBatch(db, batchInputs);
      expect(batchSummary).toEqual({
        dispatchedCount: MAX_NOTIFICATION_FANOUT,
        deduplicatedCount: 0,
        skippedCount: 1,
        truncatedCount: 5,
      });

      const built = buildNotificationPayload('id-1', {
        recipientUid: 'u-9',
        actorUid: 'u-8',
        title: 'Title',
        message: 'Msg',
        category: 'system',
        targetTab: 'dashboard',
        relatedId: 'rel-1',
      });
      expect(built.unread).toBe(true);
      expect(built.notificationId).toBe('id-1');
    });
  });

  describe('accessControl & storageCleanup helpers', () => {
    it('enforces bidirectional userBlocks checks and active profile owner validation', async () => {
      const db = createFakeFirestore({
        'userBlocks/u1_u2': { blockerUid: 'u1', blockedUid: 'u2', active: true },
        'studentProfiles/u1': { uid: 'u1', profileActive: true },
        'studentProfiles/u3': { uid: 'u3', profileActive: false },
      });

      expect(buildUserBlockDocId('u1', 'u2')).toBe('u1_u2');
      await expect(assertNotBlocked(db, 'u1', 'u2')).rejects.toMatchObject({
        code: 'permission-denied',
      });
      await expect(assertNotBlocked(db, 'u2', 'u1')).rejects.toMatchObject({
        code: 'permission-denied',
      });
      await expect(assertNotBlocked(db, 'u1', 'u3')).resolves.toBeUndefined();

      const ownerCtx = await assertActiveProfileOwner(db, {
        uid: 'u1',
        email: 'u1@msgi.edu.in',
        role: 'student',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        authRecord: {} as admin.auth.UserRecord,
      });
      expect(ownerCtx.profileCollection).toBe('studentProfiles');

      await expect(
        assertActiveProfileOwner(db, {
          uid: 'u3',
          email: 'u3@msgi.edu.in',
          role: 'student',
          branchCode: 'MSEC',
          departmentId: 'CSE',
          authRecord: {} as admin.auth.UserRecord,
        })
      ).rejects.toMatchObject({ code: 'failed-precondition' });
    });

    it('validates storage cleanup ownership and executes server rollback without masking root errors', async () => {
      expect(
        validateOwnedStoragePath('post-media/u1/img.png', 'post-media/', 'u1').valid
      ).toBe(true);
      expect(validateOwnedStoragePath('post-media/../u1/img.png', 'post-media/', 'u1')).toEqual({
        valid: false,
        reason: 'unsafe_path',
      });

      const deleteMock = vi.fn().mockResolvedValue(undefined);
      const mismatch = await deleteValidatedStorageObject(
        'post-media/other/img.png',
        'post-media/',
        'u1',
        deleteMock
      );
      expect(mismatch).toEqual({ deleted: false, skipped: true, error: 'ownership_mismatch' });
      expect(deleteMock).not.toHaveBeenCalled();

      await expect(
        withServerStorageRollback({
          storagePaths: [{ path: 'event-banners/u1/banner.png', prefix: 'event-banners/', expectedUid: 'u1' }],
          operation: async () => {
            throw new Error('tx_failed');
          },
          deleteFile: deleteMock,
        })
      ).rejects.toThrow('tx_failed');
      expect(deleteMock).toHaveBeenCalledWith('event-banners/u1/banner.png');
    });
  });
});
