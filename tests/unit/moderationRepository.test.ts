import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const callableFnMock = vi.fn();
  const httpsCallableMock = vi.fn(() => callableFnMock);
  const getFirebaseFunctionsMock = vi.fn().mockResolvedValue({ region: 'us-central1' });
  const getFirebaseFirestoreMock = vi.fn().mockResolvedValue({ name: 'mock-db' });

  const collectionMock = vi.fn((_db: unknown, name: string) => ({ path: name }));
  const whereMock = vi.fn((field: string, op: string, value: unknown) => ({
    type: 'where',
    field,
    op,
    value,
  }));
  const orderByMock = vi.fn((field: string, dir: string) => ({ type: 'orderBy', field, dir }));
  const limitMock = vi.fn((n: number) => ({ type: 'limit', n }));
  const queryMock = vi.fn((...args: unknown[]) => ({ args }));
  const getDocsMock = vi.fn();
  const setDocMock = vi.fn();
  const addDocMock = vi.fn();
  const updateDocMock = vi.fn();
  const deleteDocMock = vi.fn();

  return {
    callableFnMock,
    httpsCallableMock,
    getFirebaseFunctionsMock,
    getFirebaseFirestoreMock,
    collectionMock,
    whereMock,
    orderByMock,
    limitMock,
    queryMock,
    getDocsMock,
    setDocMock,
    addDocMock,
    updateDocMock,
    deleteDocMock,
  };
});

vi.mock('../../src/config/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/config/firebase')>();
  return {
    ...actual,
    getFirebaseFunctions: mocks.getFirebaseFunctionsMock,
    getFirebaseFirestore: mocks.getFirebaseFirestoreMock,
  };
});

vi.mock('firebase/functions', () => ({
  httpsCallable: mocks.httpsCallableMock,
}));

vi.mock('firebase/firestore', () => ({
  collection: mocks.collectionMock,
  where: mocks.whereMock,
  orderBy: mocks.orderByMock,
  limit: mocks.limitMock,
  query: mocks.queryMock,
  getDocs: mocks.getDocsMock,
  setDoc: mocks.setDocMock,
  addDoc: mocks.addDocMock,
  updateDoc: mocks.updateDocMock,
  deleteDoc: mocks.deleteDocMock,
}));

import { moderationRepository } from '../../src/services/firestore/moderationRepository';

describe('FirestoreModerationRepository (Phase 3.0.1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('report creation (submitReport)', () => {
    it('invokes reportContent callable and maps valid server response without direct Firestore writes', async () => {
      mocks.callableFnMock.mockResolvedValueOnce({
        data: { ok: true, reportId: 'rep-123', status: 'open' },
      });

      const result = await moderationRepository.submitReport({
        targetType: 'profile',
        targetId: 'alum-99',
        reason: 'impersonation',
        details: 'Uses misleading faculty title in headline.',
      });

      expect(mocks.httpsCallableMock).toHaveBeenCalledWith(
        { region: 'us-central1' },
        'reportContent'
      );
      expect(mocks.callableFnMock).toHaveBeenCalledWith({
        targetType: 'profile',
        targetId: 'alum-99',
        reason: 'impersonation',
        details: 'Uses misleading faculty title in headline.',
      });
      expect(result).toEqual({ ok: true, reportId: 'rep-123', status: 'open' });
      expect(mocks.setDocMock).not.toHaveBeenCalled();
      expect(mocks.addDocMock).not.toHaveBeenCalled();
      expect(mocks.updateDocMock).not.toHaveBeenCalled();
    });

    it('propagates server validation, self-report, and rate-limit errors without fake success', async () => {
      // Empty details / invalid payload rejected by server callable
      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/invalid-argument',
        message: 'You cannot report your own profile.',
      });
      await expect(
        moderationRepository.submitReport({
          targetType: 'profile',
          targetId: 'self-uid',
          reason: 'other',
          details: '',
        })
      ).rejects.toThrow(/report your own profile/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/invalid-argument',
        message: 'Details must be at least 5 characters.',
      });
      await expect(
        moderationRepository.submitReport({
          targetType: 'profile',
          targetId: 'alum-2',
          reason: 'spam',
          details: 'bad',
        })
      ).rejects.toThrow(/at least 5 characters/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/resource-exhausted',
        message: 'Rate limit reached.',
      });
      await expect(
        moderationRepository.submitReport({
          targetType: 'profile',
          targetId: 'alum-2',
          reason: 'spam',
          details: 'Repeated spam activity.',
        })
      ).rejects.toThrow(/Rate limit reached/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/permission-denied',
      });
      await expect(
        moderationRepository.submitReport({
          targetType: 'profile',
          targetId: 'alum-2',
          reason: 'harassment',
          details: 'Harassing messages.',
        })
      ).rejects.toThrow(/Access denied/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/unauthenticated',
      });
      await expect(
        moderationRepository.submitReport({
          targetType: 'profile',
          targetId: 'alum-2',
          reason: 'harassment',
          details: 'Harassing messages.',
        })
      ).rejects.toThrow(/sign in/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'unavailable',
      });
      await expect(
        moderationRepository.submitReport({
          targetType: 'profile',
          targetId: 'alum-2',
          reason: 'spam',
          details: 'Network error case.',
        })
      ).rejects.toThrow(/Network connection error/i);
    });
  });

  describe('report resolution (resolveReport)', () => {
    it('invokes resolveContentReport callable cleanly and handles idempotent alreadyResolved responses', async () => {
      mocks.callableFnMock
        .mockResolvedValueOnce({
          data: {
            ok: true,
            reportId: 'rep-1',
            status: 'acknowledged',
            alreadyResolved: false,
          },
        })
        .mockResolvedValueOnce({
          data: {
            ok: true,
            reportId: 'rep-1',
            status: 'acknowledged',
            alreadyResolved: true,
          },
        });

      const first = await moderationRepository.resolveReport({
        reportId: 'rep-1',
        decision: 'acknowledge',
        resolutionNote: 'Reviewed profile and logged action.',
      });
      expect(mocks.httpsCallableMock).toHaveBeenCalledWith(
        { region: 'us-central1' },
        'resolveContentReport'
      );
      expect(first).toEqual({
        ok: true,
        reportId: 'rep-1',
        status: 'acknowledged',
        alreadyResolved: false,
      });

      const duplicate = await moderationRepository.resolveReport({
        reportId: 'rep-1',
        decision: 'acknowledge',
        resolutionNote: 'Repeated click.',
      });
      expect(duplicate.alreadyResolved).toBe(true);
      expect(mocks.updateDocMock).not.toHaveBeenCalled();
      expect(mocks.deleteDocMock).not.toHaveBeenCalled();
    });

    it('propagates authorization, conflict, auth, and network errors from resolveContentReport', async () => {
      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/failed-precondition',
        message: 'Report has already been acknowledged.',
      });
      await expect(
        moderationRepository.resolveReport({
          reportId: 'rep-1',
          decision: 'dismiss',
          resolutionNote: 'Conflicting decision.',
        })
      ).rejects.toThrow(/already been acknowledged/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/permission-denied',
      });
      await expect(
        moderationRepository.resolveReport({
          reportId: 'rep-1',
          decision: 'dismiss',
          resolutionNote: 'Non-admin attempt.',
        })
      ).rejects.toThrow(/Access denied/i);

      mocks.callableFnMock.mockRejectedValueOnce({
        code: 'functions/unauthenticated',
      });
      await expect(
        moderationRepository.resolveReport({
          reportId: 'rep-1',
          decision: 'dismiss',
          resolutionNote: 'Signed out caller.',
        })
      ).rejects.toThrow(/sign in/i);

      mocks.callableFnMock.mockRejectedValueOnce(new Error('Network dropped'));
      await expect(
        moderationRepository.resolveReport({
          reportId: 'rep-1',
          decision: 'dismiss',
          resolutionNote: 'Transient failure.',
        })
      ).rejects.toThrow(/Network dropped/i);
    });
  });

  describe('query methods (listMyReports & listModerationQueue)', () => {
    it('queries reporter-scoped history and admin moderation queue cleanly and propagates errors', async () => {
      mocks.getDocsMock
        .mockResolvedValueOnce({
          docs: [
            {
              id: 'rep-a',
              data: () => ({
                reportId: 'rep-a',
                reporterUid: 'stu-1',
                targetType: 'profile',
                targetId: 'alum-9',
                targetOwnerUid: 'alum-9',
                reason: 'spam',
                details: 'Spam link in profile.',
                status: 'open',
                evidenceSnapshot: null,
              }),
            },
          ],
        })
        .mockResolvedValueOnce({
          docs: [
            {
              id: 'rep-b',
              data: () => ({
                reportId: 'rep-b',
                reporterUid: 'stu-2',
                targetType: 'profile',
                targetId: 'alum-7',
                targetOwnerUid: 'alum-7',
                reason: 'impersonation',
                details: 'Duplicate claim.',
                status: 'dismissed',
                resolutionDecision: 'dismiss',
                resolutionNote: 'Verified authentic owner.',
                resolvedByUid: 'admin-1',
              }),
            },
          ],
        });

      const myReports = await moderationRepository.listMyReports('stu-1', 100);
      expect(mocks.whereMock).toHaveBeenCalledWith('reporterUid', '==', 'stu-1');
      expect(mocks.orderByMock).toHaveBeenCalledWith('createdAt', 'desc');
      expect(mocks.limitMock).toHaveBeenCalledWith(50);
      expect(myReports[0]).toMatchObject({ reportId: 'rep-a', status: 'open' });

      const queue = await moderationRepository.listModerationQueue({
        status: 'dismissed',
        pageSize: 15,
      });
      expect(mocks.whereMock).toHaveBeenCalledWith('status', '==', 'dismissed');
      expect(mocks.limitMock).toHaveBeenCalledWith(15);
      expect(queue[0]).toMatchObject({
        reportId: 'rep-b',
        status: 'dismissed',
        resolutionDecision: 'dismiss',
      });

      mocks.getDocsMock.mockRejectedValueOnce({ code: 'permission-denied' });
      await expect(moderationRepository.listModerationQueue()).rejects.toThrow(/Access denied/i);
    });
  });
});
