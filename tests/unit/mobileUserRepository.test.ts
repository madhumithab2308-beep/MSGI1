// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const batchUpdates: Array<{ path: string; data: Record<string, unknown> }> = [];
  const mockCommit = vi.fn(async () => undefined);
  const mockGetDoc = vi.fn();
  return {
    batchUpdates,
    mockCommit,
    mockGetDoc,
    mockWriteBatch: vi.fn(() => ({
      update: vi.fn((ref: { path: string }, data: Record<string, unknown>) => {
        batchUpdates.push({ path: ref.path, data });
      }),
      commit: mockCommit,
    })),
    mockDoc: vi.fn((_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` })),
    mockServerTimestamp: vi.fn(() => 'SERVER_TIMESTAMP'),
  };
});

vi.mock('../../mobile/src/lib/firebase', () => ({
  FIREBASE_COLLECTIONS: {
    users: 'users',
    studentProfiles: 'studentProfiles',
    alumniProfiles: 'alumniProfiles',
    verificationRequests: 'verificationRequests',
  },
  getMobileFirestore: () => ({ name: 'mock-db' }),
}));

vi.mock('../../mobile/node_modules/firebase/firestore/dist/index.mjs', () => ({
  doc: mocks.mockDoc,
  getDoc: mocks.mockGetDoc,
  serverTimestamp: mocks.mockServerTimestamp,
  updateDoc: vi.fn(),
  writeBatch: mocks.mockWriteBatch,
}));

vi.mock('@shared/data/msgiBranches', () => import('../../shared/data/msgiBranches'));
vi.mock('@shared/firestore/errorUtils', () => import('../../shared/firestore/errorUtils'));
vi.mock('@shared/validation/validationSchemas', () =>
  import('../../shared/validation/validationSchemas')
);
vi.mock('@shared/utils/urlSanitizer', () => import('../../shared/utils/urlSanitizer'));

import { mobileUserRepository } from '../../mobile/src/repositories/userRepository';

describe('mobileUserRepository profile updates (no client searchKeywords)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batchUpdates.length = 0;
  });

  it('updates alumni isMentor and contactPermitted without writing searchKeywords and keeps users/{uid} batch atomic', async () => {
    mocks.mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        uid: 'alum-1',
        profileActive: true,
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2016-2020',
      }),
    });

    await mobileUserRepository.updateAlumniProfile('alum-1', {
      displayName: 'Aarav Sundaram',
      avatarUrl: '',
      headline: 'Senior Software Engineer',
      bio: 'Building resilient cloud systems and mentoring MSGI students.',
      currentRole: 'Senior Software Engineer',
      company: 'CloudVerve Systems',
      industry: 'Cloud Computing',
      location: 'Bengaluru',
      country: 'India',
      experienceSummary: '4+ years in Go and Kubernetes',
      skills: ['Go', 'Kubernetes'],
      isMentor: true,
      mentorTopics: ['Backend Systems'],
      openToInternships: false,
      contactPermitted: true,
      linkedinUrl: '',
    });

    expect(mocks.batchUpdates).toHaveLength(2);
    const profileUpdate = mocks.batchUpdates.find((u) => u.path === 'alumniProfiles/alum-1');
    const userUpdate = mocks.batchUpdates.find((u) => u.path === 'users/alum-1');

    expect(profileUpdate).toBeDefined();
    expect(profileUpdate!.data.isMentor).toBe(true);
    expect(profileUpdate!.data.contactPermitted).toBe(true);
    expect('searchKeywords' in profileUpdate!.data).toBe(false);

    expect(userUpdate).toBeDefined();
    expect(userUpdate!.data.displayName).toBe('Aarav Sundaram');
    expect(mocks.mockCommit).toHaveBeenCalledTimes(1);
  });

  it('updates student profile without writing searchKeywords', async () => {
    mocks.mockGetDoc.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({
        uid: 'stu-1',
        profileActive: true,
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2022-2026',
      }),
    });

    await mobileUserRepository.updateStudentProfile('stu-1', {
      displayName: 'Priya Kumar',
      avatarUrl: '',
      headline: 'Final Year CSE Student',
      bio: 'Interested in distributed systems and TypeScript.',
      currentEducation: 'B.E. CSE (2022–2026)',
      skills: ['TypeScript', 'React'],
      careerInterests: ['Backend'],
      seekingMentorship: true,
      seekingInternship: true,
      networkingOpen: true,
      linkedinUrl: '',
      githubUrl: '',
    });

    expect(mocks.batchUpdates).toHaveLength(2);
    const profileUpdate = mocks.batchUpdates.find((u) => u.path === 'studentProfiles/stu-1');
    expect(profileUpdate).toBeDefined();
    expect('searchKeywords' in profileUpdate!.data).toBe(false);
    expect(mocks.mockCommit).toHaveBeenCalledTimes(1);
  });
});
