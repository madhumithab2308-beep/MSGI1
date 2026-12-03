import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const getDocMock = vi.fn();
  const updateDocMock = vi.fn();
  const batchUpdateMock = vi.fn();
  const batchCommitMock = vi.fn();
  const docMock = vi.fn((_db: unknown, ...segments: string[]) => ({
    path: segments.join('/'),
  }));
  const writeBatchMock = vi.fn(() => ({
    update: batchUpdateMock,
    set: vi.fn(),
    commit: batchCommitMock,
  }));

  return {
    getDocMock,
    updateDocMock,
    batchUpdateMock,
    batchCommitMock,
    docMock,
    writeBatchMock,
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
    doc: mocks.docMock,
    getDoc: mocks.getDocMock,
    updateDoc: mocks.updateDocMock,
    writeBatch: mocks.writeBatchMock,
    serverTimestamp: vi.fn(() => 'SERVER_TS'),
  };
});

import { profileRepository } from '../../src/services/firestore/profileRepository';
import { mapDocumentsToPortalIdentity } from '../../src/repositories/userRepository';
import { UserDocument } from '../../src/types/auth';

describe('Canonical ProfileRepository & Identity Mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batchCommitMock.mockResolvedValue(undefined);
    mocks.updateDocMock.mockResolvedValue(undefined);
  });

  it('rejects mentor/contact/bio toggles when alumniProfiles document is missing or inactive', async () => {
    mocks.getDocMock.mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    });
    await expect(
      profileRepository.updateMentorshipAvailability('admin-only-1', true)
    ).rejects.toThrow(/active verified alumni directory profile is required/i);
    expect(mocks.updateDocMock).not.toHaveBeenCalled();

    mocks.getDocMock.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ profileActive: false }),
    });
    await expect(
      profileRepository.updateContactPermission('alum-inactive', true)
    ).rejects.toThrow(/Only active verified alumni directory profiles/i);
    expect(mocks.updateDocMock).not.toHaveBeenCalled();

    mocks.getDocMock.mockResolvedValueOnce({
      exists: () => false,
      data: () => undefined,
    });
    await expect(
      profileRepository.updateProfileBio('admin-only-1', 'admin', 'Bio attempt')
    ).rejects.toThrow(/Administrator accounts without an alumni directory profile/i);
    expect(mocks.updateDocMock).not.toHaveBeenCalled();
  });

  it('updates active alumni mentorship, contact visibility, and profile searchKeywords', async () => {
    mocks.getDocMock.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ profileActive: true }),
    });
    await profileRepository.updateMentorshipAvailability('alum-1', true);
    expect(mocks.updateDocMock).toHaveBeenCalledWith(
      { path: 'alumniProfiles/alum-1' },
      expect.objectContaining({ isMentor: true })
    );

    mocks.getDocMock.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ profileActive: true }),
    });
    await profileRepository.updateContactPermission('alum-1', true);
    expect(mocks.updateDocMock).toHaveBeenCalledWith(
      { path: 'alumniProfiles/alum-1' },
      expect.objectContaining({ contactPermitted: true })
    );

    mocks.getDocMock.mockResolvedValueOnce({
      exists: () => true,
      data: () => ({ profileActive: true }),
    });
    await profileRepository.updateStudentProfile(
      'stu-1',
      {
        displayName: 'Kavya R',
        avatarUrl: 'https://cdn.example.com/kavya.png',
        headline: 'Final year CSE student',
        bio: 'Distributed systems enthusiast',
        skills: ['TypeScript', 'React'],
        careerInterests: ['Backend'],
        seekingMentorship: true,
        seekingInternship: true,
        networkingOpen: true,
        currentEducation: 'B.E. CSE',
        linkedinUrl: 'https://linkedin.com/in/kavya',
        githubUrl: 'https://github.com/kavya',
      },
      { branchCode: 'MSEC', departmentId: 'CSE', batchId: 'MSEC-2022-2026' }
    );
    expect(mocks.batchUpdateMock).toHaveBeenCalledWith(
      { path: 'studentProfiles/stu-1' },
      expect.objectContaining({
        displayName: 'Kavya R',
        skills: ['TypeScript', 'React'],
      })
    );
    const profilePayload = mocks.batchUpdateMock.mock.calls.find(
      (call) => call[0]?.path === 'studentProfiles/stu-1'
    )?.[1];
    expect(profilePayload).not.toHaveProperty('searchKeywords');
    expect(mocks.batchCommitMock).toHaveBeenCalledTimes(1);
  });

  it('sets hasAlumniProfile accurately in mapDocumentsToPortalIdentity for admins, alumni, and students', () => {
    const baseUser: UserDocument = {
      uid: 'u-1',
      email: 'u1@msgi.edu.in',
      displayName: 'Registrar',
      avatarUrl: '',
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      batchId: 'MSEC-ADMIN',
      isActive: true,
    };

    const adminNoProfile = mapDocumentsToPortalIdentity({
      userDoc: baseUser,
      claims: {
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
      alumniProfile: null,
    });
    expect(adminNoProfile.hasAlumniProfile).toBe(false);

    const adminWithProfile = mapDocumentsToPortalIdentity({
      userDoc: baseUser,
      claims: {
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
      alumniProfile: {
        uid: 'u-1',
        displayName: 'Registrar',
        headline: 'Principal Architect',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2012-2016',
        admissionYear: 2012,
        graduationYear: 2016,
        currentRole: 'Architect',
        company: 'Acme',
        location: 'Chennai',
        country: 'India',
        experienceSummary: '10 years',
        bio: 'Mentoring engineers',
        skills: ['Go'],
        isMentor: true,
        mentorTopics: ['Architecture'],
        contactPermitted: true,
        profileActive: true,
      },
    });
    expect(adminWithProfile.hasAlumniProfile).toBe(true);
    expect(adminWithProfile.isMentor).toBe(true);
  });
});
