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
import { FIREBASE_COLLECTIONS, getFirebaseFirestore } from '../../config/firebase';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { MsgiBranchCode } from '../../types';
import { AlumniProfileDocument, StudentProfileDocument } from '../../types/auth';
import {
  DirectoryCursor,
  DirectoryFilters,
  DirectoryMemberCard,
  DirectoryPageResult,
} from '../../types/directory';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '../../utils/urlSanitizer';
import { mapFirestoreError } from './errorUtils';

const cursorSnapshotCache = new Map<string, QueryDocumentSnapshot>();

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

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
}

export function mapAlumniDocToDirectoryCard(docData: Partial<AlumniProfileDocument>, docId: string): DirectoryMemberCard {
  const branchCode = asBranchCode(docData.branchCode);
  const displayName = typeof docData.displayName === 'string' && docData.displayName.trim()
    ? docData.displayName.trim()
    : 'MSGI Alumnus';
  const graduationYear = typeof docData.graduationYear === 'number' ? docData.graduationYear : 2022;
  const admissionYear = typeof docData.admissionYear === 'number' ? docData.admissionYear : graduationYear - 4;
  const departmentId = typeof docData.departmentId === 'string' ? docData.departmentId : 'CSE';

  return {
    uid: typeof docData.uid === 'string' ? docData.uid : docId,
    memberType: 'alumni',
    displayName,
    headline: typeof docData.headline === 'string' ? docData.headline : `${departmentId} Alumnus`,
    branchCode,
    branchName: resolveBranchName(branchCode),
    departmentId,
    batchId: typeof docData.batchId === 'string' ? docData.batchId : `${branchCode}-${admissionYear}-${graduationYear}`,
    admissionYear,
    graduationYear,
    currentRole: typeof docData.currentRole === 'string' && docData.currentRole.trim()
      ? docData.currentRole.trim()
      : 'MSGI Alumnus',
    company: typeof docData.company === 'string' && docData.company.trim()
      ? docData.company.trim()
      : 'MSGI Alumni Network',
    industry: typeof docData.industry === 'string' ? docData.industry : '',
    location: typeof docData.location === 'string' && docData.location.trim()
      ? docData.location.trim()
      : 'Chennai',
    country: typeof docData.country === 'string' && docData.country.trim()
      ? docData.country.trim()
      : 'India',
    experienceSummary: typeof docData.experienceSummary === 'string' ? docData.experienceSummary : '',
    bio: typeof docData.bio === 'string' ? docData.bio : '',
    skills: normalizeStringArray(docData.skills),
    careerInterests: [],
    isMentor: docData.isMentor === true,
    mentorTopics: normalizeStringArray(docData.mentorTopics),
    openToInternships: docData.openToInternships === true,
    seekingMentorship: false,
    seekingInternship: false,
    contactPermitted: docData.contactPermitted === true,
    avatarUrl: sanitizeAvatarUrl(docData.avatarUrl, displayName),
    linkedinUrl: sanitizeHttpsUrl(docData.linkedinUrl),
  };
}

export function mapStudentDocToDirectoryCard(docData: Partial<StudentProfileDocument>, docId: string): DirectoryMemberCard {
  const branchCode = asBranchCode(docData.branchCode);
  const displayName = typeof docData.displayName === 'string' && docData.displayName.trim()
    ? docData.displayName.trim()
    : 'MSGI Student';
  const graduationYear =
    typeof docData.expectedGraduationYear === 'number' ? docData.expectedGraduationYear : 2026;
  const admissionYear =
    typeof docData.admissionYear === 'number' ? docData.admissionYear : graduationYear - 4;
  const academicYear =
    typeof docData.currentAcademicYear === 'number' ? docData.currentAcademicYear : 1;
  const departmentId = typeof docData.departmentId === 'string' ? docData.departmentId : 'CSE';

  return {
    uid: typeof docData.uid === 'string' ? docData.uid : docId,
    memberType: 'student',
    displayName,
    headline:
      typeof docData.headline === 'string' && docData.headline.trim()
        ? docData.headline
        : `Year ${academicYear} ${departmentId} Student`,
    branchCode,
    branchName: resolveBranchName(branchCode),
    departmentId,
    batchId:
      typeof docData.batchId === 'string'
        ? docData.batchId
        : `${branchCode}-${admissionYear}-${graduationYear}`,
    admissionYear,
    graduationYear,
    currentAcademicYear: academicYear,
    currentRole: `Year ${academicYear} Student`,
    company: resolveBranchName(branchCode),
    industry: 'Higher Education',
    location: 'Chennai',
    country: 'India',
    bio: typeof docData.bio === 'string' ? docData.bio : '',
    skills: normalizeStringArray(docData.skills),
    careerInterests: normalizeStringArray(docData.careerInterests),
    isMentor: false,
    mentorTopics: [],
    openToInternships: false,
    seekingMentorship: docData.seekingMentorship === true,
    seekingInternship: docData.seekingInternship === true,
    contactPermitted: false,
    avatarUrl: sanitizeAvatarUrl(docData.avatarUrl, displayName),
    linkedinUrl: sanitizeHttpsUrl(docData.linkedinUrl),
    githubUrl: sanitizeHttpsUrl(docData.githubUrl),
  };
}

function matchesSearchFilter(card: DirectoryMemberCard, filters: DirectoryFilters): boolean {
  const search = (filters.search || '').trim().toLowerCase();
  if (search) {
    const haystack = [
      card.displayName,
      card.headline,
      card.company,
      card.currentRole,
      card.industry,
      card.departmentId,
      card.location,
      card.batchId,
      ...card.skills,
      ...card.careerInterests,
      ...card.mentorTopics,
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(search)) return false;
  }

  if (filters.company?.trim()) {
    if (!card.company.toLowerCase().includes(filters.company.trim().toLowerCase())) {
      return false;
    }
  }

  if (filters.industry?.trim() && filters.industry !== 'All') {
    if (!card.industry.toLowerCase().includes(filters.industry.trim().toLowerCase())) {
      return false;
    }
  }

  if (filters.onlyPermittedContacts && !card.contactPermitted) {
    return false;
  }

  return true;
}

export class FirestoreDirectoryRepository {
  async queryDirectoryPage(
    filters: DirectoryFilters,
    pageSize = 12,
    cursor?: DirectoryCursor
  ): Promise<DirectoryPageResult> {
    try {
      const db = await getFirebaseFirestore();
      const boundedLimit = Math.min(Math.max(pageSize, 1), 30);

      const isPagedRequest = Boolean(cursor && (cursor.alumniCursor !== undefined || cursor.studentCursor !== undefined));
      const includeAlumni =
        (filters.audience === 'alumni' || filters.audience === 'all') &&
        (!isPagedRequest || Boolean(cursor?.alumniCursor));
      const includeStudents =
        (filters.audience === 'students' || filters.audience === 'all') &&
        (!isPagedRequest || Boolean(cursor?.studentCursor));

      const rememberCursor = (key: string, snap: QueryDocumentSnapshot) => {
        if (cursorSnapshotCache.size >= 100) {
          const oldestKey = cursorSnapshotCache.keys().next().value;
          if (oldestKey) cursorSnapshotCache.delete(oldestKey);
        }
        cursorSnapshotCache.set(key, snap);
      };

      const perCollectionLimit =
        includeAlumni && includeStudents ? Math.max(4, Math.ceil(boundedLimit / 2)) : boundedLimit;

      const fetchAlumni = async (): Promise<{
        cards: DirectoryMemberCard[];
        hasMore: boolean;
        nextKey: string | null;
      }> => {
        if (!includeAlumni) return { cards: [], hasMore: false, nextKey: null };

        // Security rule requirement: directory queries MUST explicitly constrain profileActive == true.
        const constraints: QueryConstraint[] = [where('profileActive', '==', true)];

        if (filters.branchCode && filters.branchCode !== 'All') {
          constraints.push(where('branchCode', '==', filters.branchCode));
        }
        if (filters.departmentId && filters.departmentId !== 'All') {
          constraints.push(where('departmentId', '==', filters.departmentId));
        }
        if (filters.batchId && filters.batchId !== 'All') {
          constraints.push(where('batchId', '==', filters.batchId));
        }
        if (typeof filters.graduationYear === 'number') {
          constraints.push(where('graduationYear', '==', filters.graduationYear));
        }
        if (filters.onlyMentors) {
          constraints.push(where('isMentor', '==', true));
        }
        if (filters.skill?.trim()) {
          constraints.push(where('skills', 'array-contains', filters.skill.trim()));
        }

        constraints.push(orderBy('displayName', 'asc'));

        if (cursor?.alumniCursor) {
          const snapCursor = cursorSnapshotCache.get(cursor.alumniCursor);
          if (snapCursor) {
            constraints.push(startAfter(snapCursor));
          }
        }

        constraints.push(limit(perCollectionLimit + 1));

        const q = query(collection(db, FIREBASE_COLLECTIONS.alumniProfiles), ...constraints);
        const snap = await getDocs(q);
        const hasMore = snap.docs.length > perCollectionLimit;
        const pageDocs = hasMore ? snap.docs.slice(0, perCollectionLimit) : snap.docs;

        let nextKey: string | null = null;
        if (hasMore && pageDocs.length > 0) {
          const lastDoc = pageDocs[pageDocs.length - 1];
          nextKey = `alum:${lastDoc.id}`;
          rememberCursor(nextKey, lastDoc);
        }

        const cards = pageDocs
          .map((d) => mapAlumniDocToDirectoryCard(d.data() as Partial<AlumniProfileDocument>, d.id))
          .filter((card) => matchesSearchFilter(card, filters));

        return { cards, hasMore, nextKey };
      };

      const fetchStudents = async (): Promise<{
        cards: DirectoryMemberCard[];
        hasMore: boolean;
        nextKey: string | null;
      }> => {
        if (!includeStudents || filters.onlyMentors) {
          return { cards: [], hasMore: false, nextKey: null };
        }

        // Security rule requirement: directory queries MUST explicitly constrain profileActive == true.
        const constraints: QueryConstraint[] = [where('profileActive', '==', true)];

        if (filters.branchCode && filters.branchCode !== 'All') {
          constraints.push(where('branchCode', '==', filters.branchCode));
        }
        if (filters.departmentId && filters.departmentId !== 'All') {
          constraints.push(where('departmentId', '==', filters.departmentId));
        }
        if (filters.batchId && filters.batchId !== 'All') {
          constraints.push(where('batchId', '==', filters.batchId));
        }
        if (typeof filters.graduationYear === 'number') {
          constraints.push(where('expectedGraduationYear', '==', filters.graduationYear));
        }
        if (filters.skill?.trim()) {
          constraints.push(where('skills', 'array-contains', filters.skill.trim()));
        }

        constraints.push(orderBy('displayName', 'asc'));

        if (cursor?.studentCursor) {
          const snapCursor = cursorSnapshotCache.get(cursor.studentCursor);
          if (snapCursor) {
            constraints.push(startAfter(snapCursor));
          }
        }

        constraints.push(limit(perCollectionLimit + 1));

        const q = query(collection(db, FIREBASE_COLLECTIONS.studentProfiles), ...constraints);
        const snap = await getDocs(q);
        const hasMore = snap.docs.length > perCollectionLimit;
        const pageDocs = hasMore ? snap.docs.slice(0, perCollectionLimit) : snap.docs;

        let nextKey: string | null = null;
        if (hasMore && pageDocs.length > 0) {
          const lastDoc = pageDocs[pageDocs.length - 1];
          nextKey = `stu:${lastDoc.id}`;
          rememberCursor(nextKey, lastDoc);
        }

        const cards = pageDocs
          .map((d) => mapStudentDocToDirectoryCard(d.data() as Partial<StudentProfileDocument>, d.id))
          .filter((card) => matchesSearchFilter(card, filters));

        return { cards, hasMore, nextKey };
      };

      const [alumniPage, studentPage] = await Promise.all([fetchAlumni(), fetchStudents()]);

      const combined = [...alumniPage.cards, ...studentPage.cards].sort((a, b) =>
        a.displayName.localeCompare(b.displayName)
      );

      return {
        items: combined,
        hasMore: alumniPage.hasMore || studentPage.hasMore,
        nextCursor: {
          alumniCursor: alumniPage.nextKey,
          studentCursor: studentPage.nextKey,
        },
      };
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load directory profiles.'));
    }
  }
}

export const directoryRepository = new FirestoreDirectoryRepository();
