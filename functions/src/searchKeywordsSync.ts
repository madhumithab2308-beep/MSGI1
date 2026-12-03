import * as admin from 'firebase-admin';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { buildProfileSearchKeywords, SearchableProfileFields } from './searchKeywords';

if (admin.apps.length === 0) {
  admin.initializeApp();
}

export interface KeywordSyncResult {
  updated: boolean;
  deleted?: boolean;
  unchanged?: boolean;
}

function keywordsEqual(a: unknown, b: readonly string[]): boolean {
  if (!Array.isArray(a) || a.length !== b.length) return false;
  for (let i = 0; i < b.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function isNotFoundError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? (err as { code?: unknown }).code
      : undefined;
  const msg = err instanceof Error ? err.message : String(err);
  return code === 5 || code === 'not-found' || /NOT_FOUND|no entity to update/i.test(msg);
}

function extractStringArray(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === 'string') : [];
}

export function extractStudentSearchFields(
  data: admin.firestore.DocumentData
): SearchableProfileFields {
  return {
    displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
    headline: typeof data.headline === 'string' ? data.headline : undefined,
    currentEducation:
      typeof data.currentEducation === 'string' ? data.currentEducation : undefined,
    branchCode: typeof data.branchCode === 'string' ? data.branchCode : undefined,
    departmentId: typeof data.departmentId === 'string' ? data.departmentId : undefined,
    batchId: typeof data.batchId === 'string' ? data.batchId : undefined,
    skills: extractStringArray(data.skills),
    careerInterests: extractStringArray(data.careerInterests),
  };
}

export function extractAlumniSearchFields(
  data: admin.firestore.DocumentData
): SearchableProfileFields {
  return {
    displayName: typeof data.displayName === 'string' ? data.displayName : undefined,
    headline: typeof data.headline === 'string' ? data.headline : undefined,
    currentRole: typeof data.currentRole === 'string' ? data.currentRole : undefined,
    company: typeof data.company === 'string' ? data.company : undefined,
    industry: typeof data.industry === 'string' ? data.industry : undefined,
    location: typeof data.location === 'string' ? data.location : undefined,
    country: typeof data.country === 'string' ? data.country : undefined,
    branchCode: typeof data.branchCode === 'string' ? data.branchCode : undefined,
    departmentId: typeof data.departmentId === 'string' ? data.departmentId : undefined,
    batchId: typeof data.batchId === 'string' ? data.batchId : undefined,
    skills: extractStringArray(data.skills),
    mentorTopics: extractStringArray(data.mentorTopics),
  };
}

/**
 * Re-reads the current live Firestore profile inside a transaction before updating
 * `searchKeywords`, eliminating out-of-order snapshot overwrites and stale writes.
 */
export async function reconcileProfileSearchKeywords(
  db: Pick<admin.firestore.Firestore, 'runTransaction'>,
  ref: admin.firestore.DocumentReference,
  extractFields: (data: admin.firestore.DocumentData) => SearchableProfileFields
): Promise<KeywordSyncResult> {
  try {
    return await db.runTransaction(async (tx) => {
      const liveSnap = await tx.get(ref);
      if (!liveSnap.exists) {
        return { updated: false, deleted: true };
      }

      const liveData = liveSnap.data();
      if (!liveData) {
        return { updated: false, deleted: true };
      }

      const nextKeywords = buildProfileSearchKeywords(extractFields(liveData));
      if (keywordsEqual(liveData.searchKeywords, nextKeywords)) {
        return { updated: false, unchanged: true };
      }

      tx.update(ref, { searchKeywords: nextKeywords });
      return { updated: true };
    });
  } catch (err) {
    if (isNotFoundError(err)) {
      return { updated: false, deleted: true };
    }
    throw err;
  }
}

export const syncStudentSearchKeywords = onDocumentWritten(
  'studentProfiles/{uid}',
  async (event) => {
    const afterSnap = event.data?.after;
    if (!afterSnap?.exists) return;
    await reconcileProfileSearchKeywords(
      afterSnap.ref.firestore,
      afterSnap.ref,
      extractStudentSearchFields
    );
  }
);

export const syncAlumniSearchKeywords = onDocumentWritten(
  'alumniProfiles/{uid}',
  async (event) => {
    const afterSnap = event.data?.after;
    if (!afterSnap?.exists) return;
    await reconcileProfileSearchKeywords(
      afterSnap.ref.firestore,
      afterSnap.ref,
      extractAlumniSearchFields
    );
  }
);
