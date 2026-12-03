import { describe, expect, it, vi } from 'vitest';
import type * as admin from 'firebase-admin';

import {
  extractAlumniSearchFields,
  extractStudentSearchFields,
  reconcileProfileSearchKeywords,
  syncAlumniSearchKeywords,
  syncStudentSearchKeywords,
} from '../../functions/src/searchKeywordsSync';
import { buildProfileSearchKeywords } from '../../functions/src/searchKeywords';

interface StoredRecord {
  version: number;
  data: Record<string, unknown>;
}

/**
 * In-memory Firestore harness supporting optimistic concurrency transaction retries,
 * selective field updates, deletion, and write-count instrumentation.
 */
function createTransactionalStore(initialDocs: Record<string, Record<string, unknown>>) {
  const store = new Map<string, StoredRecord>();
  for (const [path, docData] of Object.entries(initialDocs)) {
    store.set(path, { version: 1, data: { ...docData } });
  }

  const updateCalls: Array<{ path: string; patch: Record<string, unknown> }> = [];
  let hookBeforeCommit: ((attempt: number) => void) | null = null;

  const makeRef = (docPath: string) => {
    const ref = {
      path: docPath,
      id: docPath.split('/').pop() ?? '',
      firestore: db,
    };
    return ref as unknown as admin.firestore.DocumentReference;
  };

  const db = {
    async runTransaction<T>(fn: (tx: admin.firestore.Transaction) => Promise<T>): Promise<T> {
      const maxAttempts = 5;
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        const readVersions = new Map<string, number>();
        const pendingUpdates: Array<{ path: string; patch: Record<string, unknown> }> = [];

        const tx = {
          get: async (ref: admin.firestore.DocumentReference) => {
            const entry = store.get(ref.path);
            readVersions.set(ref.path, entry ? entry.version : 0);
            return {
              exists: Boolean(entry),
              id: ref.id,
              ref,
              data: () => (entry ? { ...entry.data } : undefined),
            } as unknown as admin.firestore.DocumentSnapshot;
          },
          update: (ref: admin.firestore.DocumentReference, patch: Record<string, unknown>) => {
            pendingUpdates.push({ path: ref.path, patch: { ...patch } });
            return tx;
          },
        } as unknown as admin.firestore.Transaction;

        const result = await fn(tx);

        if (hookBeforeCommit) {
          const hook = hookBeforeCommit;
          hook(attempt);
        }

        let conflicted = false;
        for (const [docPath, expectedVersion] of readVersions.entries()) {
          const currentVersion = store.get(docPath)?.version ?? 0;
          if (currentVersion !== expectedVersion) {
            conflicted = true;
            break;
          }
        }

        if (conflicted) {
          if (attempt === maxAttempts) {
            throw new Error('ABORTED: cross-transaction contention');
          }
          continue;
        }

        for (const op of pendingUpdates) {
          const existing = store.get(op.path);
          if (!existing) {
            const err = new Error(`NOT_FOUND: no entity to update: ${op.path}`) as Error & {
              code?: number;
            };
            err.code = 5;
            throw err;
          }
          store.set(op.path, {
            version: existing.version + 1,
            data: {
              ...existing.data,
              ...op.patch,
            },
          });
          updateCalls.push(op);
        }

        return result;
      }

      throw new Error('Transaction exhausted');
    },
  };

  return {
    db,
    makeRef,
    getDocData: (docPath: string) => store.get(docPath)?.data,
    setDoc: (docPath: string, data: Record<string, unknown>) => {
      const cur = store.get(docPath);
      store.set(docPath, { version: (cur?.version ?? 0) + 1, data: { ...data } });
    },
    deleteDoc: (docPath: string) => {
      store.delete(docPath);
    },
    setBeforeCommitHook: (hook: ((attempt: number) => void) | null) => {
      hookBeforeCommit = hook;
    },
    updateCalls,
  };
}

function makeTriggerEvent(
  ref: admin.firestore.DocumentReference,
  snapshotData: Record<string, unknown>
) {
  return {
    data: {
      after: {
        exists: true,
        ref,
        data: () => ({ ...snapshotData }),
      },
    },
  } as unknown as Parameters<typeof syncStudentSearchKeywords.run>[0];
}

describe('P2-01 Search Keyword Synchronization Concurrency', () => {
  it('Test A: out-of-order student triggers converge strictly to Beta and delayed Trigger A performs no stale write', async () => {
    const harness = createTransactionalStore({
      'studentProfiles/stu-1': {
        uid: 'stu-1',
        displayName: 'Priya S',
        headline: 'Intern at AlphaLabs',
        currentEducation: 'B.E. CSE',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2022-2026',
        skills: ['TypeScript'],
        careerInterests: ['Backend'],
      },
    });

    const ref = harness.makeRef('studentProfiles/stu-1');
    const eventA = makeTriggerEvent(ref, { ...harness.getDocData('studentProfiles/stu-1')! });

    // Update profile headline to Beta before delayed trigger A runs
    harness.setDoc('studentProfiles/stu-1', {
      ...harness.getDocData('studentProfiles/stu-1')!,
      headline: 'Intern at BetaWorks',
    });
    const eventB = makeTriggerEvent(ref, { ...harness.getDocData('studentProfiles/stu-1')! });

    // Trigger B finishes first
    await syncStudentSearchKeywords.run(eventB);
    expect(harness.updateCalls).toHaveLength(1);

    // Delayed Trigger A arrives afterward with stale AlphaLabs snapshot
    await syncStudentSearchKeywords.run(eventA);

    const finalKeywords = harness.getDocData('studentProfiles/stu-1')?.searchKeywords as string[];
    expect(finalKeywords).toContain('betaworks');
    expect(finalKeywords).not.toContain('alphalabs');
    // Delayed Trigger A read live Beta state inside tx and short-circuited with zero writes
    expect(harness.updateCalls).toHaveLength(1);
  });

  it('Test B: out-of-order alumni triggers converge strictly to Beta and discard stale Alpha company keywords', async () => {
    const harness = createTransactionalStore({
      'alumniProfiles/alum-1': {
        uid: 'alum-1',
        displayName: 'Arjun R',
        company: 'AlphaCorp',
        currentRole: 'Engineer',
        industry: 'Software',
        location: 'Chennai',
        country: 'India',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2016-2020',
        skills: ['Go'],
        mentorTopics: ['Architecture'],
      },
    });

    const ref = harness.makeRef('alumniProfiles/alum-1');
    const eventA = makeTriggerEvent(ref, { ...harness.getDocData('alumniProfiles/alum-1')! });

    harness.setDoc('alumniProfiles/alum-1', {
      ...harness.getDocData('alumniProfiles/alum-1')!,
      company: 'BetaSystems',
    });
    const eventB = makeTriggerEvent(ref, { ...harness.getDocData('alumniProfiles/alum-1')! });

    await syncAlumniSearchKeywords.run(eventB);
    expect(harness.updateCalls).toHaveLength(1);

    await syncAlumniSearchKeywords.run(eventA);

    const finalKeywords = harness.getDocData('alumniProfiles/alum-1')?.searchKeywords as string[];
    expect(finalKeywords).toContain('betasystems');
    expect(finalKeywords).not.toContain('alphacorp');
    expect(harness.updateCalls).toHaveLength(1);
  });

  it('Test C: concurrent profile update during transaction retries cleanly and indexes the latest state', async () => {
    const harness = createTransactionalStore({
      'alumniProfiles/alum-race': {
        uid: 'alum-race',
        displayName: 'Karthik V',
        company: 'InitialCo',
        branchCode: 'MSSM',
        departmentId: 'ECE',
        skills: ['Python'],
      },
    });

    // Simulate another writer mutating skills right after tx.get() on attempt 1
    harness.setBeforeCommitHook((attempt) => {
      if (attempt === 1) {
        harness.setDoc('alumniProfiles/alum-race', {
          ...harness.getDocData('alumniProfiles/alum-race')!,
          skills: ['Rust', 'Kubernetes'],
        });
      }
    });

    const ref = harness.makeRef('alumniProfiles/alum-race');
    const res = await reconcileProfileSearchKeywords(harness.db, ref, extractAlumniSearchFields);

    expect(res).toEqual({ updated: true });
    const finalDoc = harness.getDocData('alumniProfiles/alum-race')!;
    expect(finalDoc.skills).toEqual(['Rust', 'Kubernetes']);
    expect(finalDoc.searchKeywords).toEqual(
      buildProfileSearchKeywords(extractAlumniSearchFields(finalDoc))
    );
    expect(finalDoc.searchKeywords).toContain('rust');
    expect(finalDoc.searchKeywords).toContain('kubernetes');
  });

  it('Test D: deleted profile before transaction read returns cleanly without recreating the doc', async () => {
    const harness = createTransactionalStore({
      'studentProfiles/stu-del': {
        uid: 'stu-del',
        displayName: 'Deleted Student',
        branchCode: 'MSEC',
        departmentId: 'CSE',
      },
    });

    const ref = harness.makeRef('studentProfiles/stu-del');
    harness.deleteDoc('studentProfiles/stu-del');

    const res = await reconcileProfileSearchKeywords(harness.db, ref, extractStudentSearchFields);
    expect(res).toEqual({ updated: false, deleted: true });
    expect(harness.getDocData('studentProfiles/stu-del')).toBeUndefined();
    expect(harness.updateCalls).toHaveLength(0);
  });

  it('Test E: unchanged keywords short-circuit and avoid unnecessary writes on repeated invocations', async () => {
    const harness = createTransactionalStore({
      'studentProfiles/stu-same': {
        uid: 'stu-same',
        displayName: 'Kavya R',
        headline: 'Final year CSE',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        skills: ['React'],
      },
    });

    const ref = harness.makeRef('studentProfiles/stu-same');
    const first = await reconcileProfileSearchKeywords(harness.db, ref, extractStudentSearchFields);
    const second = await reconcileProfileSearchKeywords(harness.db, ref, extractStudentSearchFields);

    expect(first).toEqual({ updated: true });
    expect(second).toEqual({ updated: false, unchanged: true });
    expect(harness.updateCalls).toHaveLength(1);
  });

  it('Test F: updates only searchKeywords while preserving unrelated profile fields intact', async () => {
    const harness = createTransactionalStore({
      'alumniProfiles/alum-fields': {
        uid: 'alum-fields',
        displayName: 'Meera N',
        company: 'CloudCo',
        bio: 'Updated bio must remain untouched',
        linkedinUrl: 'https://linkedin.com/in/meeran',
        isMentor: true,
        contactPermitted: true,
        profileActive: true,
      },
    });

    const ref = harness.makeRef('alumniProfiles/alum-fields');
    const spyTx = vi.spyOn(harness.db, 'runTransaction');

    await reconcileProfileSearchKeywords(harness.db, ref, extractAlumniSearchFields);

    expect(spyTx).toHaveBeenCalledTimes(1);
    expect(harness.updateCalls).toHaveLength(1);
    expect(Object.keys(harness.updateCalls[0].patch)).toEqual(['searchKeywords']);
    expect(harness.getDocData('alumniProfiles/alum-fields')).toMatchObject({
      bio: 'Updated bio must remain untouched',
      linkedinUrl: 'https://linkedin.com/in/meeran',
      isMentor: true,
      contactPermitted: true,
      profileActive: true,
    });
  });
});
