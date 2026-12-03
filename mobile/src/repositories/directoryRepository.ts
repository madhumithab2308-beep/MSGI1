import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  QueryConstraint,
  QueryDocumentSnapshot,
  startAfter,
  where,
} from 'firebase/firestore';
import { MSGI_BRANCHES } from '@shared/data/msgiBranches';
import { mapFirestoreError } from '@shared/firestore/errorUtils';
import { BoundedCursorRegistry } from '@shared/firestore/pagination';
import { MsgiBranchCode } from '@shared/types';
import { AlumniProfileDocument, StudentProfileDocument } from '@shared/types/auth';
import {
  DirectoryCursor,
  DirectoryFilters,
  DirectoryMemberCard,
  DirectoryPageResult,
} from '@shared/types/directory';
import { extractSearchTokens } from '@shared/utils/searchKeywords';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '@shared/utils/urlSanitizer';
import {
  FIREBASE_COLLECTIONS,
  getMobileFirestore,
} from '../lib/firebase';
import { callBackendApi } from '../services/apiClient';

const mobileDirCursors = new BoundedCursorRegistry<QueryDocumentSnapshot>(100);

function resolveBranchName(branchCode: string): string {
  return (
    MSGI_BRANCHES.find((b) => b.code === branchCode)?.name ??
    'Meenakshi Sundararajan Group of Institutions'
  );
}

function asBranchCode(raw: unknown): MsgiBranchCode {
  if (raw === 'MSSM' || raw === 'MCW' || raw === 'IIET' || raw === 'NEST') return raw;
  return 'MSEC';
}

function asStrings(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string' && Boolean(v.trim())) : [];
}

function mapAlumni(data: Partial<AlumniProfileDocument>, docId: string): DirectoryMemberCard {
  const branchCode = asBranchCode(data.branchCode);
  const displayName =
    typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName.trim()
      : 'MSGI Alumnus';
  const graduationYear = typeof data.graduationYear === 'number' ? data.graduationYear : 2022;
  const admissionYear = typeof data.admissionYear === 'number' ? data.admissionYear : graduationYear - 4;
  const departmentId = typeof data.departmentId === 'string' ? data.departmentId : 'CSE';

  return {
    uid: typeof data.uid === 'string' ? data.uid : docId,
    memberType: 'alumni',
    displayName,
    headline: typeof data.headline === 'string' ? data.headline : `${departmentId} Alumnus`,
    branchCode,
    branchName: resolveBranchName(branchCode),
    departmentId,
    batchId: typeof data.batchId === 'string' ? data.batchId : `${branchCode}-${admissionYear}-${graduationYear}`,
    admissionYear,
    graduationYear,
    currentRole: typeof data.currentRole === 'string' && data.currentRole.trim() ? data.currentRole.trim() : 'MSGI Alumnus',
    company: typeof data.company === 'string' && data.company.trim() ? data.company.trim() : 'MSGI Alumni Network',
    industry: typeof data.industry === 'string' ? data.industry : '',
    location: typeof data.location === 'string' && data.location.trim() ? data.location.trim() : 'Chennai',
    country: typeof data.country === 'string' && data.country.trim() ? data.country.trim() : 'India',
    experienceSummary: typeof data.experienceSummary === 'string' ? data.experienceSummary : '',
    bio: typeof data.bio === 'string' ? data.bio : '',
    skills: asStrings(data.skills),
    careerInterests: [],
    isMentor: data.isMentor === true,
    mentorTopics: asStrings(data.mentorTopics),
    openToInternships: data.openToInternships === true,
    seekingMentorship: false,
    seekingInternship: false,
    contactPermitted: data.contactPermitted === true,
    avatarUrl: sanitizeAvatarUrl(data.avatarUrl, displayName),
    linkedinUrl: sanitizeHttpsUrl(data.linkedinUrl),
  };
}

function mapStudent(data: Partial<StudentProfileDocument>, docId: string): DirectoryMemberCard {
  const branchCode = asBranchCode(data.branchCode);
  const displayName =
    typeof data.displayName === 'string' && data.displayName.trim()
      ? data.displayName.trim()
      : 'MSGI Student';
  const graduationYear = typeof data.expectedGraduationYear === 'number' ? data.expectedGraduationYear : 2026;
  const admissionYear = typeof data.admissionYear === 'number' ? data.admissionYear : graduationYear - 4;
  const academicYear = typeof data.currentAcademicYear === 'number' ? data.currentAcademicYear : 1;
  const departmentId = typeof data.departmentId === 'string' ? data.departmentId : 'CSE';

  return {
    uid: typeof data.uid === 'string' ? data.uid : docId,
    memberType: 'student',
    displayName,
    headline: typeof data.headline === 'string' && data.headline.trim() ? data.headline.trim() : `Year ${academicYear} ${departmentId} Student`,
    branchCode,
    branchName: resolveBranchName(branchCode),
    departmentId,
    batchId: typeof data.batchId === 'string' ? data.batchId : `${branchCode}-${admissionYear}-${graduationYear}`,
    admissionYear,
    graduationYear,
    currentAcademicYear: academicYear,
    currentRole: `Year ${academicYear} Student`,
    company: resolveBranchName(branchCode),
    industry: 'Higher Education',
    location: 'Chennai',
    country: 'India',
    bio: typeof data.bio === 'string' ? data.bio : '',
    skills: asStrings(data.skills),
    careerInterests: asStrings(data.careerInterests),
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    seekingMentorship: data.seekingMentorship === true,
    seekingInternship: data.seekingInternship === true,
    contactPermitted: false,
    avatarUrl: sanitizeAvatarUrl(data.avatarUrl, displayName),
    linkedinUrl: sanitizeHttpsUrl(data.linkedinUrl),
    githubUrl: sanitizeHttpsUrl(data.githubUrl),
  };
}

function pickPrimaryToken(filters: DirectoryFilters): string | null {
  const tokens = [...extractSearchTokens(filters.search), ...extractSearchTokens(filters.company)];
  if (tokens.length === 0) return null;
  return tokens.sort((a, b) => b.length - a.length)[0];
}

export const mobileDirectoryRepository = {
  clearCache(): void {
    mobileDirCursors.clearAll();
  },

  async queryDirectoryPage(
    uid: string,
    filters: DirectoryFilters,
    pageSize = 12,
    cursor?: DirectoryCursor
  ): Promise<DirectoryPageResult> {
    try {
      const db = getMobileFirestore();
      const bounded = Math.min(Math.max(pageSize, 1), 24);
      const isPaged = Boolean(cursor && (cursor.alumniCursor || cursor.studentCursor));
      const includeAlumni =
        (filters.audience === 'alumni' || filters.audience === 'all') &&
        (!isPaged || Boolean(cursor?.alumniCursor));
      const includeStudents =
        (filters.audience === 'students' || filters.audience === 'all') &&
        (!isPaged || Boolean(cursor?.studentCursor));
      const perCol = includeAlumni && includeStudents ? Math.max(4, Math.ceil(bounded / 2)) : bounded;
      const primaryToken = pickPrimaryToken(filters);

      const queryCollection = async (
        colName: string,
        prefix: 'alum' | 'stu',
        initialCursorKey: string | null | undefined,
        mapper: (data: Record<string, unknown>, id: string) => DirectoryMemberCard
      ) => {
        const constraints: QueryConstraint[] = [where('profileActive', '==', true)];
        if (filters.branchCode && filters.branchCode !== 'All') {
          constraints.push(where('branchCode', '==', filters.branchCode));
        }
        if (filters.departmentId && filters.departmentId !== 'All') {
          constraints.push(where('departmentId', '==', filters.departmentId));
        }
        if (typeof filters.graduationYear === 'number') {
          constraints.push(
            where(
              prefix === 'alum' ? 'graduationYear' : 'expectedGraduationYear',
              '==',
              filters.graduationYear
            )
          );
        }
        if (prefix === 'alum' && filters.onlyMentors) {
          constraints.push(where('isMentor', '==', true));
        }
        if (primaryToken) {
          constraints.push(where('searchKeywords', 'array-contains', primaryToken));
        }
        constraints.push(orderBy('displayName', 'asc'));

        const cursorSnap = initialCursorKey ? mobileDirCursors.get(uid, initialCursorKey) : null;
        if (cursorSnap) {
          constraints.push(startAfter(cursorSnap));
        }
        constraints.push(limit(perCol + 1));

        const snap = await getDocs(query(collection(db, colName), ...constraints));
        const hasMore = snap.docs.length > perCol;
        const docs = hasMore ? snap.docs.slice(0, perCol) : snap.docs;
        let nextKey: string | null = null;
        if (hasMore && docs.length > 0) {
          nextKey = `${prefix}:${docs[docs.length - 1].id}`;
          mobileDirCursors.set(uid, nextKey, docs[docs.length - 1]);
        }
        return {
          cards: docs.map((d) => mapper(d.data() as Record<string, unknown>, d.id)),
          hasMore,
          nextKey,
        };
      };

      const [alumPage, stuPage] = await Promise.all([
        includeAlumni
          ? queryCollection(FIREBASE_COLLECTIONS.alumniProfiles, 'alum', cursor?.alumniCursor, (d, id) =>
              mapAlumni(d as Partial<AlumniProfileDocument>, id)
            )
          : Promise.resolve({ cards: [] as DirectoryMemberCard[], hasMore: false, nextKey: null }),
        includeStudents && !filters.onlyMentors
          ? queryCollection(FIREBASE_COLLECTIONS.studentProfiles, 'stu', cursor?.studentCursor, (d, id) =>
              mapStudent(d as Partial<StudentProfileDocument>, id)
            )
          : Promise.resolve({ cards: [] as DirectoryMemberCard[], hasMore: false, nextKey: null }),
      ]);

      return {
        items: [...alumPage.cards, ...stuPage.cards].sort((a, b) =>
          a.displayName.localeCompare(b.displayName)
        ),
        hasMore: alumPage.hasMore || stuPage.hasMore,
        scannedExhausted: !(alumPage.hasMore || stuPage.hasMore),
        nextCursor: {
          alumniCursor: alumPage.nextKey,
          studentCursor: stuPage.nextKey,
        },
      };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load directory profiles.'));
    }
  },

  async sendConnectionRequest(receiverUid: string, message = ''): Promise<{ requestId: string }> {
    try {
      return await callBackendApi<{ requestId: string }>(
        '/api/v1/networking/connections/request',
        { receiverUid, message },
        {
          limitedUseAppCheck: false,
          actionLabel: 'Connection request',
        }
      );
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to send connection request.'));
    }
  },
};
