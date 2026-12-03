import { beforeEach, describe, expect, it, vi } from 'vitest';

const firestoreMocks = vi.hoisted(() => {
  const getDocsMock = vi.fn();
  const queryMock = vi.fn((_col: unknown, ...constraints: unknown[]) => ({ constraints }));
  const whereMock = vi.fn((field: string, op: string, value: unknown) => ({
    type: 'where',
    field,
    op,
    value,
  }));
  const orderByMock = vi.fn((field: string, dir: string) => ({ type: 'orderBy', field, dir }));
  const limitMock = vi.fn((n: number) => ({ type: 'limit', n }));
  const startAfterMock = vi.fn((snap: unknown) => ({ type: 'startAfter', snap }));
  const collectionMock = vi.fn((_db: unknown, name: string) => ({ collectionName: name }));

  return {
    getDocsMock,
    queryMock,
    whereMock,
    orderByMock,
    limitMock,
    startAfterMock,
    collectionMock,
  };
});

vi.mock('../../src/config/firebase', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../src/config/firebase')>();
  return {
    ...actual,
    getFirebaseFirestore: vi.fn().mockResolvedValue({}),
  };
});

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    collection: firestoreMocks.collectionMock,
    query: firestoreMocks.queryMock,
    where: firestoreMocks.whereMock,
    orderBy: firestoreMocks.orderByMock,
    limit: firestoreMocks.limitMock,
    startAfter: firestoreMocks.startAfterMock,
    getDocs: firestoreMocks.getDocsMock,
  };
});

import {
  calculateProfileCompletion,
} from '../../src/services/firestore/profileRepository';
import {
  directoryRepository,
  mapAlumniDocToDirectoryCard,
  mapStudentDocToDirectoryCard,
} from '../../src/services/firestore/directoryRepository';
import {
  alumniPrivateContactSchema,
  alumniProfileEditSchema,
  sendConnectionRequestSchema,
  studentProfileEditSchema,
  submitMentorshipRequestSchema,
} from '../../src/services/validationSchemas';
import { PortalIdentity } from '../../types/auth';
import { buildProfileSearchKeywords, MAX_SEARCH_KEYWORDS } from '../../src/utils/searchKeywords';

describe('Phase 2 Validation, Profile Completion & Directory Repository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces safe HTTPS URLs and length bounds in profile, connection, and mentorship schemas', () => {
    expect(
      studentProfileEditSchema.safeParse({
        displayName: 'Kavya R',
        avatarUrl: 'javascript:alert(1)',
        headline: 'Final year CSE student',
        bio: 'Building distributed systems',
        skills: ['TypeScript', 'React'],
        careerInterests: ['Backend'],
        seekingMentorship: true,
        seekingInternship: true,
        networkingOpen: true,
        currentEducation: 'B.E. CSE',
        linkedinUrl: 'https://linkedin.com/in/kavya',
        githubUrl: 'https://github.com/kavya',
      }).success
    ).toBe(false);

    expect(
      alumniProfileEditSchema.safeParse({
        displayName: 'Arjun S',
        avatarUrl: 'https://cdn.example.com/arjun.png',
        headline: 'Staff Engineer @ Acme',
        bio: 'Mentoring MSGI students since 2021',
        currentRole: 'Staff Engineer',
        company: 'Acme Corp',
        industry: 'Software',
        location: 'Chennai',
        country: 'India',
        experienceSummary: '8 years in cloud systems',
        skills: ['Go', 'Kubernetes'],
        isMentor: true,
        mentorTopics: ['System Design'],
        openToInternships: true,
        contactPermitted: true,
        linkedinUrl: 'https://linkedin.com/in/arjun',
      }).success
    ).toBe(true);

    expect(
      alumniPrivateContactSchema.safeParse({
        personalEmail: 'invalid-email',
        phone: '+91-9999999999',
        linkedinUrl: '',
      }).success
    ).toBe(false);

    expect(
      sendConnectionRequestSchema.safeParse({
        receiverUid: 'alum-1',
        message: 'Hello!',
      }).success
    ).toBe(true);

    expect(
      submitMentorshipRequestSchema.safeParse({
        mentorUid: 'alum-1',
        topic: 'System Design',
        preferredFormat: '1:1 Video',
        message: 'Too', // < 5 chars
      }).success
    ).toBe(false);
  });

  it('calculates accurate profile completion for student and alumni identities', () => {
    const partialStudent: PortalIdentity = {
      uid: 'stu-1',
      username: 'stu1',
      email: 'stu1@msgi.edu.in',
      displayName: 'Kavya R',
      headline: 'CSE Student',
      branchCode: 'MSEC',
      branchName: 'Meenakshi Sundararajan Engineering College',
      batch: 2026,
      batchLabel: '2022-2026',
      department: 'CSE',
      deptShort: 'CSE',
      role: 'Year 4 Student',
      userRole: 'student',
      verificationStatus: 'verified',
      company: 'MSEC',
      location: 'Chennai',
      avatar: 'https://ui-avatars.com/api/?name=Kavya',
      bio: '',
      skills: [],
      isMentor: false,
      mentorTopics: [],
      contactPermitted: false,
      currentEducation: '',
      careerInterests: [],
      isDevelopmentSession: false,
    };

    const result = calculateProfileCompletion(partialStudent);
    expect(result.totalCount).toBe(8);
    expect(result.completedCount).toBe(3);
    expect(result.percentage).toBe(38);
    expect(result.missingFields).toContain('Bio');
    expect(result.missingFields).toContain('Skills');
  });

  it('sanitizes URLs and handles missing optional fields when mapping directory cards', () => {
    const alumCard = mapAlumniDocToDirectoryCard(
      {
        uid: 'alum-1',
        displayName: 'Priya N',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2018,
        avatarUrl: 'javascript:alert(1)',
        linkedinUrl: 'http://insecure.example.com/in/priya',
        isMentor: true,
      },
      'alum-1'
    );

    expect(alumCard.avatarUrl).toMatch(/^https:\/\/ui-avatars\.com\//);
    expect(alumCard.linkedinUrl).toBeUndefined();
    expect(alumCard.skills).toEqual([]);
    expect(alumCard.isMentor).toBe(true);

    const stuCard = mapStudentDocToDirectoryCard(
      {
        uid: 'stu-1',
        displayName: 'Rohan K',
        branchCode: 'MSSM',
        departmentId: 'MBA',
        expectedGraduationYear: 2026,
        githubUrl: 'https://github.com/rohank',
      },
      'stu-1'
    );

    expect(stuCard.memberType).toBe('student');
    expect(stuCard.githubUrl).toBe('https://github.com/rohank');
    expect(stuCard.contactPermitted).toBe(false);
  });

  it('constrains every directory query with profileActive == true and supports cursor pagination without duplicates', async () => {
    const docSnap1 = {
      id: 'alum-1',
      data: () => ({
        uid: 'alum-1',
        displayName: 'Ananya S',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2019,
        profileActive: true,
        isMentor: true,
        contactPermitted: true,
        skills: ['React'],
      }),
    };
    const docSnap2 = {
      id: 'alum-2',
      data: () => ({
        uid: 'alum-2',
        displayName: 'Bala K',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2020,
        profileActive: true,
        isMentor: true,
        contactPermitted: true,
        skills: ['Go'],
      }),
    };
    const docSnap3 = {
      id: 'alum-3',
      data: () => ({
        uid: 'alum-3',
        displayName: 'Charan V',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2021,
        profileActive: true,
        isMentor: true,
        contactPermitted: true,
        skills: ['Python'],
      }),
    };

    // Page 1 (limit 2 -> asks for 3, returns 3 -> hasMore=true, slice 2)
    firestoreMocks.getDocsMock.mockResolvedValueOnce({
      docs: [docSnap1, docSnap2, docSnap3],
    });

    const page1 = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        branchCode: 'MSEC',
        onlyMentors: true,
        onlyPermittedContacts: true,
      },
      2
    );

    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('profileActive', '==', true);
    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('branchCode', '==', 'MSEC');
    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('isMentor', '==', true);
    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('contactPermitted', '==', true);
    expect(page1.items.map((m) => m.uid)).toEqual(['alum-1', 'alum-2']);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor.alumniCursor).toBe('alum:alum-2');

    // Page 2 using nextCursor
    firestoreMocks.getDocsMock.mockResolvedValueOnce({
      docs: [docSnap3],
    });

    const page2 = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        branchCode: 'MSEC',
        onlyMentors: true,
      },
      2,
      page1.nextCursor
    );

    expect(firestoreMocks.startAfterMock).toHaveBeenCalledWith(docSnap2);
    expect(page2.items.map((m) => m.uid)).toEqual(['alum-3']);
    expect(page2.hasMore).toBe(false);
    expect(page2.scannedExhausted).toBe(true);
  });

  it('uses searchKeywords array-contains for indexed search and scans batches without dropping tail docs', async () => {
    const makeAlumSnap = (idx: number, company: string) => ({
      id: `alum-${idx}`,
      data: () => ({
        uid: `alum-${idx}`,
        displayName: `Alum ${idx}`,
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2020,
        company,
        profileActive: true,
        isMentor: false,
        contactPermitted: true,
        skills: ['Go'],
      }),
    });

    // 1. Indexed search query constrains searchKeywords with the longest normalized token
    const targetSnap = makeAlumSnap(85, 'CloudScale');
    firestoreMocks.getDocsMock.mockResolvedValueOnce({ docs: [targetSnap] });

    const indexedResult = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        search: 'CloudScale',
      },
      12
    );

    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('profileActive', '==', true);
    expect(firestoreMocks.whereMock).toHaveBeenCalledWith(
      'searchKeywords',
      'array-contains',
      'cloudscale'
    );
    expect(indexedResult.items.map((i) => i.uid)).toEqual(['alum-85']);
    expect(indexedResult.hasMore).toBe(false);
    expect(indexedResult.scannedExhausted).toBe(true);

    // 2. Batch 1 has 0 in-memory matches (company mismatch) and batch 2 has matches
    vi.clearAllMocks();
    const nonMatchingBatch = Array.from({ length: 21 }, (_, idx) =>
      makeAlumSnap(idx + 1, 'OtherCorp')
    );
    const matchingBatch = [
      makeAlumSnap(50, 'CloudScale Systems India'),
      makeAlumSnap(51, 'CloudScale Systems Labs'),
      makeAlumSnap(52, 'CloudScale Systems Corp'),
      makeAlumSnap(53, 'OtherCorp'),
    ];
    firestoreMocks.getDocsMock
      .mockResolvedValueOnce({ docs: nonMatchingBatch })
      .mockResolvedValueOnce({ docs: matchingBatch });

    const multiBatchResult = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        search: 'CloudScale Systems',
      },
      2
    );

    // Page size 2 fills at alum-51 while alum-52 remains in matchingBatch -> hasMore=true, cursor at alum-51
    expect(multiBatchResult.items.map((i) => i.uid)).toEqual(['alum-50', 'alum-51']);
    expect(multiBatchResult.hasMore).toBe(true);
    expect(multiBatchResult.scannedExhausted).toBe(false);
    expect(multiBatchResult.nextCursor.alumniCursor).toBe('alum:alum-51');

    // Next page starts strictly after alum-51 and yields alum-52 without tail drop
    firestoreMocks.getDocsMock.mockResolvedValueOnce({
      docs: [matchingBatch[2], matchingBatch[3]],
    });
    const nextPage = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        search: 'CloudScale Systems',
      },
      2,
      multiBatchResult.nextCursor
    );
    expect(firestoreMocks.startAfterMock).toHaveBeenCalledWith(matchingBatch[1]);
    expect(nextPage.items.map((i) => i.uid)).toEqual(['alum-52']);
    expect(nextPage.hasMore).toBe(false);
  });

  it('supports combined alumni + student queries while excluding private PII from searchKeywords and cards', async () => {
    const alumSnap = {
      id: 'alum-9',
      data: () => ({
        uid: 'alum-9',
        displayName: 'Meera N',
        branchCode: 'MSEC',
        departmentId: 'ECE',
        graduationYear: 2018,
        company: 'Qualcomm',
        profileActive: true,
        personalEmail: 'secret@gmail.com',
        phone: '+91-9876543210',
      }),
    };
    const stuSnap = {
      id: 'stu-9',
      data: () => ({
        uid: 'stu-9',
        displayName: 'Aravind P',
        branchCode: 'MSEC',
        departmentId: 'ECE',
        expectedGraduationYear: 2026,
        profileActive: true,
        registerNumber: '211522104001',
        officialEmail: 'aravind@msgi.edu.in',
      }),
    };

    firestoreMocks.getDocsMock
      .mockResolvedValueOnce({ docs: [alumSnap] })
      .mockResolvedValueOnce({ docs: [stuSnap] });

    const combined = await directoryRepository.queryDirectoryPage(
      {
        audience: 'all',
        branchCode: 'MSEC',
      },
      10
    );

    expect(combined.items.map((m) => m.uid)).toEqual(['stu-9', 'alum-9']);
    const serialized = JSON.stringify(combined.items);
    expect(serialized).not.toContain('secret@gmail.com');
    expect(serialized).not.toContain('+91-9876543210');
    expect(serialized).not.toContain('211522104001');
    expect(serialized).not.toContain('aravind@msgi.edu.in');

    const keywords = buildProfileSearchKeywords({
      displayName: 'Priya-Ramaswamy!',
      company: 'CloudScale Corp',
      skills: Array.from({ length: 40 }, (_, idx) => `SkillToken${idx}`),
    });
    expect(keywords).toContain('priya');
    expect(keywords).toContain('ramaswamy');
    expect(keywords).toContain('cloudscale');
    expect(keywords).toContain('cloud');
    expect(keywords.length).toBeLessThanOrEqual(MAX_SEARCH_KEYWORDS);
  });

  it('P2-02 Tests A & B: scans across multiple batches when unpushed onlyPermittedContacts yields underfilled first batch', async () => {
    const makeAlumSnap = (id: string, contactPermitted: boolean) => ({
      id,
      data: () => ({
        uid: id,
        displayName: `Alum ${id}`,
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2018-2022',
        graduationYear: 2022,
        skills: ['TypeScript'],
        profileActive: true,
        contactPermitted,
      }),
    });

    // batchId + onlyPermittedContacts cannot be pushed to Firestore -> triggers secondary scanning (maxBatches=5)
    // Batch 1 (20 docs, plus 1 overfetch = 21 docs): only 1 contactPermitted:true match
    const batch1Docs = [
      makeAlumSnap('a-01', true),
      ...Array.from({ length: 20 }, (_, i) => makeAlumSnap(`a-${String(i + 2).padStart(2, '0')}`, false)),
    ];
    // Batch 2 (21 docs): 1 more match -> now fills pageSize 2, still more in DB
    const batch2Docs = [
      ...Array.from({ length: 19 }, (_, i) => makeAlumSnap(`b-${String(i + 1).padStart(2, '0')}`, false)),
      makeAlumSnap('b-20', true),
      makeAlumSnap('b-21', true),
    ];

    firestoreMocks.getDocsMock
      .mockResolvedValueOnce({ docs: batch1Docs })
      .mockResolvedValueOnce({ docs: batch2Docs });

    const result = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        batchId: 'MSEC-2018-2022',
        onlyPermittedContacts: true,
      },
      2
    );

    expect(firestoreMocks.getDocsMock).toHaveBeenCalledTimes(2);
    expect(firestoreMocks.whereMock).not.toHaveBeenCalledWith('contactPermitted', '==', true);
    expect(result.items.map((m) => m.uid)).toEqual(['a-01', 'b-20']);
    expect(result.hasMore).toBe(true);
    expect(result.nextCursor.alumniCursor).toBe('alum:b-20');
  });

  it('P2-02 Tests C & F: marks hasMore false only on DB exhaustion and handles empty unpushed contact-permitted results cleanly', async () => {
    const nonPermittedBatch = Array.from({ length: 20 }, (_, i) => ({
      id: `np-${i}`,
      data: () => ({
        uid: `np-${i}`,
        displayName: `Alum ${i}`,
        branchCode: 'MSEC',
        departmentId: 'CSE',
        skills: ['Go'],
        profileActive: true,
        contactPermitted: false,
      }),
    }));

    // Total docs = 20 (< batchSize + 1) -> database exhausted cleanly in 1 query with 0 infinite loops
    firestoreMocks.getDocsMock.mockResolvedValueOnce({ docs: nonPermittedBatch });

    const emptyResult = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        skill: 'Go',
        onlyPermittedContacts: true,
      },
      4
    );

    expect(firestoreMocks.getDocsMock).toHaveBeenCalledTimes(1);
    expect(emptyResult.items).toEqual([]);
    expect(emptyResult.hasMore).toBe(false);
    expect(emptyResult.nextCursor.alumniCursor).toBeNull();
  });

  it('P2-02 Tests D, E & G: deduplicates overlapping batch docs, preserves indexed contactPermitted shortcut, and handles multi-filter cursor pagination', async () => {
    const makeDoc = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      data: () => ({
        uid: id,
        displayName: `Member ${id}`,
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2021,
        batchId: 'MSEC-2017-2021',
        skills: ['Rust'],
        profileActive: true,
        contactPermitted: true,
        ...overrides,
      }),
    });

    // Test E: Indexed shortcut (branchCode + departmentId + graduationYear + onlyPermittedContacts) pushes contactPermitted == true
    firestoreMocks.getDocsMock.mockResolvedValueOnce({
      docs: [makeDoc('idx-1')],
    });
    const shortcutPage = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        graduationYear: 2021,
        onlyPermittedContacts: true,
      },
      5
    );
    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('contactPermitted', '==', true);
    expect(shortcutPage.items.map((x) => x.uid)).toEqual(['idx-1']);

    vi.clearAllMocks();

    // Tests D & G: Unpushed combination (batchId + branchCode + skill + onlyPermittedContacts) deduplicates overlap
    const overlapDoc = makeDoc('dup-1');
    const batch1 = [
      overlapDoc,
      ...Array.from({ length: 20 }, (_, i) => makeDoc(`skip-${i}`, { contactPermitted: false })),
    ];
    const batch2 = [
      overlapDoc, // duplicate doc ID returned across batch boundary
      makeDoc('match-2', { branchCode: 'MSSM' }), // excluded by branchCode secondary filter
      makeDoc('match-3'), // valid second match, final doc -> hasMore false
    ];

    firestoreMocks.getDocsMock
      .mockResolvedValueOnce({ docs: batch1 })
      .mockResolvedValueOnce({ docs: batch2 });

    const filtered = await directoryRepository.queryDirectoryPage(
      {
        audience: 'alumni',
        branchCode: 'MSEC',
        batchId: 'MSEC-2017-2021',
        skill: 'Rust',
        onlyPermittedContacts: true,
      },
      3
    );

    expect(firestoreMocks.getDocsMock).toHaveBeenCalledTimes(2);
    expect(firestoreMocks.whereMock).toHaveBeenCalledWith('skills', 'array-contains', 'Rust');
    expect(firestoreMocks.whereMock).not.toHaveBeenCalledWith('contactPermitted', '==', true);
    expect(filtered.items.map((x) => x.uid)).toEqual(['dup-1', 'match-3']);
    expect(filtered.hasMore).toBe(false);
  });
});
