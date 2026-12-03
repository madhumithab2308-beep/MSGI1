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
import { extractSearchTokens } from '../../utils/searchKeywords';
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

export function mapAlumniDocToDirectoryCard(
  docData: Partial<AlumniProfileDocument>,
  docId: string
): DirectoryMemberCard {
  const branchCode = asBranchCode(docData.branchCode);
  const displayName =
    typeof docData.displayName === 'string' && docData.displayName.trim()
      ? docData.displayName.trim()
      : 'MSGI Alumnus';
  const graduationYear = typeof docData.graduationYear === 'number' ? docData.graduationYear : 2022;
  const admissionYear =
    typeof docData.admissionYear === 'number' ? docData.admissionYear : graduationYear - 4;
  const departmentId = typeof docData.departmentId === 'string' ? docData.departmentId : 'CSE';

  return {
    uid: typeof docData.uid === 'string' ? docData.uid : docId,
    memberType: 'alumni',
    displayName,
    headline: typeof docData.headline === 'string' ? docData.headline : `${departmentId} Alumnus`,
    branchCode,
    branchName: resolveBranchName(branchCode),
    departmentId,
    batchId:
      typeof docData.batchId === 'string'
        ? docData.batchId
        : `${branchCode}-${admissionYear}-${graduationYear}`,
    admissionYear,
    graduationYear,
    currentRole:
      typeof docData.currentRole === 'string' && docData.currentRole.trim()
        ? docData.currentRole.trim()
        : 'MSGI Alumnus',
    company:
      typeof docData.company === 'string' && docData.company.trim()
        ? docData.company.trim()
        : 'MSGI Alumni Network',
    industry: typeof docData.industry === 'string' ? docData.industry : '',
    location:
      typeof docData.location === 'string' && docData.location.trim()
        ? docData.location.trim()
        : 'Chennai',
    country:
      typeof docData.country === 'string' && docData.country.trim()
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

export function mapStudentDocToDirectoryCard(
  docData: Partial<StudentProfileDocument>,
  docId: string
): DirectoryMemberCard {
  const branchCode = asBranchCode(docData.branchCode);
  const displayName =
    typeof docData.displayName === 'string' && docData.displayName.trim()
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

function pickPrimarySearchToken(filters: DirectoryFilters): string | null {
  const candidates = [
    ...extractSearchTokens(filters.search),
    ...extractSearchTokens(filters.company),
    ...(filters.industry && filters.industry !== 'All'
      ? extractSearchTokens(filters.industry)
      : []),
  ];
  if (candidates.length === 0) return null;
  // Pick longest token for highest Firestore index selectivity
  return candidates.sort((a, b) => b.length - a.length)[0];
}

export function canPushContactPermittedConstraint(filters: DirectoryFilters): boolean {
  const primarySearchToken = pickPrimarySearchToken(filters);
  return (
    Boolean(filters.branchCode && filters.branchCode !== 'All') &&
    !filters.batchId?.trim() &&
    !(filters.skill?.trim() && !primarySearchToken) &&
    (!filters.onlyMentors ||
      ((!filters.departmentId || filters.departmentId === 'All') &&
        typeof filters.graduationYear !== 'number'))
  );
}

export function buildCollectionDirectoryConstraints(
  target: 'alumni' | 'student',
  filters: DirectoryFilters
): QueryConstraint[] {
  // Security rule requirement: directory queries MUST explicitly constrain profileActive == true.
  const constraints: QueryConstraint[] = [where('profileActive', '==', true)];

  if (filters.batchId?.trim()) {
    constraints.push(where('batchId', '==', filters.batchId.trim()));
  } else {
    if (filters.branchCode && filters.branchCode !== 'All') {
      constraints.push(where('branchCode', '==', filters.branchCode));
    }
    if (typeof filters.graduationYear === 'number') {
      constraints.push(
        where(
          target === 'alumni' ? 'graduationYear' : 'expectedGraduationYear',
          '==',
          filters.graduationYear
        )
      );
    }
  }

  if (filters.departmentId && filters.departmentId !== 'All') {
    constraints.push(where('departmentId', '==', filters.departmentId));
  }

  // Firestore permits at most one array-contains clause per query.
  const primarySearchToken = pickPrimarySearchToken(filters);

  if (target === 'alumni') {
    if (filters.onlyMentors) {
      constraints.push(where('isMentor', '==', true));
    }
    if (filters.onlyPermittedContacts && canPushContactPermittedConstraint(filters)) {
      constraints.push(where('contactPermitted', '==', true));
    }
  }

  if (primarySearchToken) {
    constraints.push(where('searchKeywords', 'array-contains', primarySearchToken));
  } else if (filters.skill?.trim()) {
    constraints.push(where('skills', 'array-contains', filters.skill.trim()));
  }

  constraints.push(orderBy('displayName', 'asc'));
  return constraints;
}

function matchesSearchFilter(card: DirectoryMemberCard, filters: DirectoryFilters): boolean {
  if (filters.branchCode && filters.branchCode !== 'All' && card.branchCode !== filters.branchCode) {
    return false;
  }

  if (typeof filters.graduationYear === 'number' && card.graduationYear !== filters.graduationYear) {
    return false;
  }

  if (filters.batchId?.trim() && card.batchId !== filters.batchId.trim()) {
    return false;
  }

  if (filters.skill?.trim()) {
    const wanted = filters.skill.trim().toLowerCase();
    if (!card.skills.some((s) => s.toLowerCase() === wanted)) {
      return false;
    }
  }

  const search = (filters.search || '').trim().toLowerCase();
  if (search) {
    const haystack = [
      card.displayName,
      card.headline,
      card.company,
      card.currentRole,
      card.industry,
      card.departmentId,
      card.branchCode,
      card.location,
      card.country,
      card.batchId,
      ...card.skills,
      ...card.careerInterests,
      ...card.mentorTopics,
    ]
      .join(' ')
      .toLowerCase();
    const searchTokens = search.split(/\s+/).filter(Boolean);
    if (!searchTokens.every((t) => haystack.includes(t))) {
      return false;
    }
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
  clearCursorCache(): void {
    cursorSnapshotCache.clear();
  }

  async queryDirectoryPage(
    filters: DirectoryFilters,
    pageSize = 12,
    cursor?: DirectoryCursor
  ): Promise<DirectoryPageResult> {
    try {
      const db = await getFirebaseFirestore();
      const boundedLimit = Math.min(Math.max(pageSize, 1), 30);

      const isPagedRequest = Boolean(
        cursor && (cursor.alumniCursor !== undefined || cursor.studentCursor !== undefined)
      );
      const includeAlumni =
        (filters.audience === 'alumni' || filters.audience === 'all') &&
        (!isPagedRequest || Boolean(cursor?.alumniCursor));
      const includeStudents =
        (filters.audience === 'students' || filters.audience === 'all') &&
        (!isPagedRequest || Boolean(cursor?.studentCursor));

      const rememberCursor = (key: string, snap: QueryDocumentSnapshot) => {
        if (cursorSnapshotCache.size >= 150) {
          const oldestKey = cursorSnapshotCache.keys().next().value;
          if (oldestKey) cursorSnapshotCache.delete(oldestKey);
        }
        cursorSnapshotCache.set(key, snap);
      };

      const perCollectionLimit =
        includeAlumni && includeStudents ? Math.max(4, Math.ceil(boundedLimit / 2)) : boundedLimit;

      const primarySearchToken = pickPrimarySearchToken(filters);
      const hasUnpushedContactFilter = Boolean(
        filters.onlyPermittedContacts && !canPushContactPermittedConstraint(filters)
      );
      const hasSecondaryFilter = Boolean(
        filters.search?.trim() ||
          filters.company?.trim() ||
          (filters.industry?.trim() && filters.industry !== 'All') ||
          (primarySearchToken && filters.skill?.trim()) ||
          hasUnpushedContactFilter ||
          (filters.batchId?.trim() &&
            ((filters.branchCode && filters.branchCode !== 'All') ||
              typeof filters.graduationYear === 'number'))
      );

      const runCollectionPage = async (params: {
        collectionName: string;
        cursorKeyPrefix: 'alum' | 'stu';
        initialCursorKey?: string | null;
        baseConstraints: QueryConstraint[];
        mapper: (docData: Record<string, unknown>, id: string) => DirectoryMemberCard;
      }): Promise<{
        cards: DirectoryMemberCard[];
        hasMore: boolean;
        nextKey: string | null;
      }> => {
        const batchSize = hasSecondaryFilter
          ? Math.max(perCollectionLimit * 2, 20)
          : perCollectionLimit;
        const maxBatches = hasSecondaryFilter ? 5 : 1;

        let activeCursorSnap: QueryDocumentSnapshot | undefined = params.initialCursorKey
          ? cursorSnapshotCache.get(params.initialCursorKey)
          : undefined;

        const matchedCards: DirectoryMemberCard[] = [];
        const seenDocIds = new Set<string>();
        let lastScannedDoc: QueryDocumentSnapshot | null = null;
        let hasMoreAfterCursor = false;

        for (let batchIdx = 0; batchIdx < maxBatches; batchIdx += 1) {
          const constraints: QueryConstraint[] = [...params.baseConstraints];
          if (activeCursorSnap) {
            constraints.push(startAfter(activeCursorSnap));
          }
          constraints.push(limit(batchSize + 1));

          const q = query(collection(db, params.collectionName), ...constraints);
          const snap = await getDocs(q);
          const hasMoreInDb = snap.docs.length > batchSize;
          const pageDocs = hasMoreInDb ? snap.docs.slice(0, batchSize) : snap.docs;

          if (pageDocs.length === 0) {
            hasMoreAfterCursor = false;
            break;
          }

          let filledPage = false;
          for (let i = 0; i < pageDocs.length; i += 1) {
            const docSnap = pageDocs[i];
            lastScannedDoc = docSnap;
            if (seenDocIds.has(docSnap.id)) {
              continue;
            }
            seenDocIds.add(docSnap.id);
            const card = params.mapper(docSnap.data() as Record<string, unknown>, docSnap.id);

            if (matchesSearchFilter(card, filters)) {
              matchedCards.push(card);
              if (matchedCards.length >= perCollectionLimit) {
                const hasRemainingInBatch = i < pageDocs.length - 1;
                hasMoreAfterCursor = hasRemainingInBatch || hasMoreInDb;
                filledPage = true;
                break;
              }
            }
          }

          if (filledPage) {
            break;
          }

          if (!hasMoreInDb) {
            hasMoreAfterCursor = false;
            break;
          }

          hasMoreAfterCursor = true;
          activeCursorSnap = pageDocs[pageDocs.length - 1];
        }

        let nextKey: string | null = null;
        if (hasMoreAfterCursor && lastScannedDoc) {
          nextKey = `${params.cursorKeyPrefix}:${lastScannedDoc.id}`;
          rememberCursor(nextKey, lastScannedDoc);
        }

        return {
          cards: matchedCards,
          hasMore: hasMoreAfterCursor,
          nextKey,
        };
      };

      const fetchAlumni = async () => {
        if (!includeAlumni) return { cards: [] as DirectoryMemberCard[], hasMore: false, nextKey: null };

        const baseConstraints = buildCollectionDirectoryConstraints('alumni', filters);

        return runCollectionPage({
          collectionName: FIREBASE_COLLECTIONS.alumniProfiles,
          cursorKeyPrefix: 'alum',
          initialCursorKey: cursor?.alumniCursor,
          baseConstraints,
          mapper: (data, id) => mapAlumniDocToDirectoryCard(data as Partial<AlumniProfileDocument>, id),
        });
      };

      const fetchStudents = async () => {
        if (!includeStudents || filters.onlyMentors || filters.onlyPermittedContacts) {
          return { cards: [] as DirectoryMemberCard[], hasMore: false, nextKey: null };
        }

        const baseConstraints = buildCollectionDirectoryConstraints('student', filters);

        return runCollectionPage({
          collectionName: FIREBASE_COLLECTIONS.studentProfiles,
          cursorKeyPrefix: 'stu',
          initialCursorKey: cursor?.studentCursor,
          baseConstraints,
          mapper: (data, id) =>
            mapStudentDocToDirectoryCard(data as Partial<StudentProfileDocument>, id),
        });
      };

      const [alumniPage, studentPage] = await Promise.all([fetchAlumni(), fetchStudents()]);

      const combined = [...alumniPage.cards, ...studentPage.cards].sort((a, b) =>
        a.displayName.localeCompare(b.displayName)
      );

      const hasMore = alumniPage.hasMore || studentPage.hasMore;

      return {
        items: combined,
        hasMore,
        scannedExhausted: !hasMore,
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
