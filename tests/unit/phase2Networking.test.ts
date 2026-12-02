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
  });
});
