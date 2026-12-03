import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { MSGI_BRANCHES } from '@shared/data/msgiBranches';
import { mapFirestoreError } from '@shared/firestore/errorUtils';
import {
  alumniProfileEditSchema,
  formatValidationError,
  studentProfileEditSchema,
} from '@shared/validation/validationSchemas';
import {
  AlumniProfileDocument,
  AuthSessionClaims,
  PortalIdentity,
  StudentProfileDocument,
  UserDocument,
  VerificationRequestDocument,
} from '@shared/types/auth';
import {
  AlumniEditableProfileInput,
  ProfileCompletionResult,
  StudentEditableProfileInput,
} from '@shared/types/profile';
import { buildProfileSearchKeywords } from '@shared/utils/searchKeywords';
import { sanitizeAvatarUrl, sanitizeHttpsUrl } from '@shared/utils/urlSanitizer';
import { FIREBASE_COLLECTIONS, getMobileFirestore } from '../lib/firebase';

function resolveBranchName(branchCode: string): string {
  return (
    MSGI_BRANCHES.find((b) => b.code === branchCode)?.name ??
    'Meenakshi Sundararajan Group of Institutions'
  );
}

export function calculateProfileCompletion(identity: PortalIdentity): ProfileCompletionResult {
  const checks: Array<{ label: string; done: boolean }> =
    identity.userRole === 'student'
      ? [
          { label: 'Full Name', done: identity.displayName.trim().length >= 2 },
          { label: 'Headline', done: identity.headline.trim().length >= 5 },
          { label: 'Bio', done: identity.bio.trim().length >= 20 },
          { label: 'Skills', done: identity.skills.length > 0 },
          { label: 'Career Interests', done: (identity.careerInterests?.length ?? 0) > 0 },
          { label: 'Education Summary', done: Boolean(identity.currentEducation?.trim()) },
          {
            label: 'LinkedIn or GitHub Link',
            done: Boolean(identity.linkedinUrl?.trim() || identity.githubUrl?.trim()),
          },
          { label: 'Profile Avatar', done: Boolean(sanitizeHttpsUrl(identity.avatar)) },
        ]
      : [
          { label: 'Full Name', done: identity.displayName.trim().length >= 2 },
          { label: 'Headline', done: identity.headline.trim().length >= 5 },
          { label: 'Current Role', done: identity.role.trim().length >= 2 },
          { label: 'Company', done: identity.company.trim().length >= 2 },
          { label: 'Location', done: identity.location.trim().length >= 2 },
          { label: 'Bio', done: identity.bio.trim().length >= 20 },
          { label: 'Skills', done: identity.skills.length > 0 },
          {
            label: 'LinkedIn or Avatar',
            done: Boolean(identity.linkedinUrl?.trim() || sanitizeHttpsUrl(identity.avatar)),
          },
        ];

  const completedCount = checks.filter((c) => c.done).length;
  const totalCount = checks.length;
  const percentage = Math.round((completedCount / totalCount) * 100);
  const missingFields = checks.filter((c) => !c.done).map((c) => c.label);

  return { percentage, completedCount, totalCount, missingFields };
}

export function mapDocumentsToPortalIdentity(params: {
  userDoc: UserDocument;
  claims: AuthSessionClaims;
  studentProfile?: StudentProfileDocument | null;
  alumniProfile?: AlumniProfileDocument | null;
}): PortalIdentity {
  const { userDoc, claims, studentProfile, alumniProfile } = params;
  const effectiveRole = claims.role ?? 'student';
  const effectiveStatus = claims.verificationStatus ?? 'pending';
  const effectiveBranch = claims.branchCode ?? userDoc.branchCode;
  const effectiveDept = claims.departmentId ?? userDoc.departmentId;

  if (effectiveRole === 'student' && studentProfile) {
    return {
      uid: userDoc.uid,
      username: userDoc.email.split('@')[0] || userDoc.uid,
      email: userDoc.email,
      displayName: userDoc.displayName,
      headline: studentProfile.headline,
      branchCode: effectiveBranch,
      branchName: resolveBranchName(effectiveBranch),
      batch: studentProfile.expectedGraduationYear,
      batchLabel: `${studentProfile.admissionYear}-${studentProfile.expectedGraduationYear}`,
      department: effectiveDept,
      deptShort: effectiveDept,
      role: `Year ${studentProfile.currentAcademicYear} Student`,
      userRole: effectiveRole,
      verificationStatus: effectiveStatus,
      company: resolveBranchName(effectiveBranch),
      location: 'Chennai, India',
      avatar: sanitizeAvatarUrl(userDoc.avatarUrl || studentProfile.avatarUrl, userDoc.displayName),
      bio: studentProfile.bio,
      skills: studentProfile.skills ?? [],
      isMentor: false,
      mentorTopics: [],
      contactPermitted: false,
      seekingMentorship: Boolean(studentProfile.seekingMentorship),
      seekingInternship: Boolean(studentProfile.seekingInternship),
      networkingOpen: studentProfile.networkingOpen !== false,
      currentEducation:
        studentProfile.currentEducation ||
        `Year ${studentProfile.currentAcademicYear} ${effectiveDept}`,
      careerInterests: studentProfile.careerInterests ?? [],
      linkedinUrl: studentProfile.linkedinUrl || '',
      githubUrl: studentProfile.githubUrl || '',
      hasAlumniProfile: false,
      isDevelopmentSession: false,
    };
  }

  const batchYear = alumniProfile?.graduationYear ?? new Date().getFullYear();
  const admissionYear = alumniProfile?.admissionYear ?? batchYear - 4;

  return {
    uid: userDoc.uid,
    username: userDoc.email.split('@')[0] || userDoc.uid,
    email: userDoc.email,
    displayName: userDoc.displayName,
    headline:
      alumniProfile?.headline ||
      (effectiveRole === 'admin'
        ? `MSGI Portal Administrator (${effectiveBranch})`
        : `${effectiveDept} Alumnus`),
    branchCode: effectiveBranch,
    branchName: resolveBranchName(effectiveBranch),
    batch: batchYear,
    batchLabel: `${admissionYear}-${batchYear}`,
    department: effectiveDept,
    deptShort: effectiveDept,
    role:
      alumniProfile?.currentRole ||
      (effectiveRole === 'admin' ? 'Portal Administrator' : 'MSGI Alumnus'),
    userRole: effectiveRole,
    verificationStatus: effectiveStatus,
    company:
      alumniProfile?.company ||
      (effectiveRole === 'admin' ? 'MSGI Administration' : 'MSGI Alumni Network'),
    location: alumniProfile?.location || 'Chennai, India',
    country: alumniProfile?.country || 'India',
    industry: alumniProfile?.industry || '',
    avatar: sanitizeAvatarUrl(userDoc.avatarUrl || alumniProfile?.avatarUrl, userDoc.displayName),
    bio: alumniProfile?.bio || '',
    skills: alumniProfile?.skills ?? [],
    isMentor: alumniProfile?.isMentor ?? false,
    mentorTopics: alumniProfile?.mentorTopics ?? [],
    contactPermitted: alumniProfile?.contactPermitted ?? false,
    openToInternships: alumniProfile?.openToInternships ?? false,
    experienceSummary: alumniProfile?.experienceSummary || '',
    linkedinUrl: alumniProfile?.linkedinUrl || '',
    hasAlumniProfile: Boolean(alumniProfile && alumniProfile.profileActive !== false),
    isDevelopmentSession: false,
  };
}

export const mobileUserRepository = {
  async getUserDocument(uid: string): Promise<UserDocument | null> {
    const db = getMobileFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.users, uid));
    return snap.exists() ? (snap.data() as UserDocument) : null;
  },

  async getVerificationRequest(uid: string): Promise<VerificationRequestDocument | null> {
    const db = getMobileFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.verificationRequests, uid));
    return snap.exists() ? (snap.data() as VerificationRequestDocument) : null;
  },

  async getStudentProfile(uid: string): Promise<StudentProfileDocument | null> {
    const db = getMobileFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.studentProfiles, uid));
    return snap.exists() ? (snap.data() as StudentProfileDocument) : null;
  },

  async getAlumniProfile(uid: string): Promise<AlumniProfileDocument | null> {
    const db = getMobileFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid));
    return snap.exists() ? (snap.data() as AlumniProfileDocument) : null;
  },

  async updateLastLogin(uid: string): Promise<void> {
    const db = getMobileFirestore();
    await updateDoc(doc(db, FIREBASE_COLLECTIONS.users, uid), {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  },

  async updateStudentProfile(uid: string, rawInput: StudentEditableProfileInput): Promise<void> {
    const parsed = studentProfileEditSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }
    const input = parsed.data;
    try {
      const db = getMobileFirestore();
      const profileRef = doc(db, FIREBASE_COLLECTIONS.studentProfiles, uid);
      const snap = await getDoc(profileRef);
      if (!snap.exists() || snap.data()?.profileActive !== true) {
        throw new Error('Only active verified student profiles can be updated.');
      }
      const existing = snap.data() as StudentProfileDocument;
      const now = serverTimestamp();
      const batch = writeBatch(db);
      batch.update(profileRef, {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
        headline: input.headline,
        bio: input.bio,
        currentEducation: input.currentEducation,
        skills: input.skills,
        careerInterests: input.careerInterests,
        seekingMentorship: input.seekingMentorship,
        seekingInternship: input.seekingInternship,
        networkingOpen: input.networkingOpen,
        linkedinUrl: input.linkedinUrl,
        githubUrl: input.githubUrl,
        searchKeywords: buildProfileSearchKeywords({
          displayName: input.displayName,
          headline: input.headline,
          currentEducation: input.currentEducation,
          skills: input.skills,
          careerInterests: input.careerInterests,
          branchCode: existing.branchCode,
          departmentId: existing.departmentId,
          batchId: existing.batchId,
        }),
        updatedAt: now,
      });
      batch.update(doc(db, FIREBASE_COLLECTIONS.users, uid), {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
        updatedAt: now,
      });
      await batch.commit();
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to update student profile.'));
    }
  },

  async updateAlumniProfile(uid: string, rawInput: AlumniEditableProfileInput): Promise<void> {
    const parsed = alumniProfileEditSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }
    const input = parsed.data;
    try {
      const db = getMobileFirestore();
      const profileRef = doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid);
      const snap = await getDoc(profileRef);
      if (!snap.exists() || snap.data()?.profileActive !== true) {
        throw new Error('Only active verified alumni profiles can be updated.');
      }
      const existing = snap.data() as AlumniProfileDocument;
      const now = serverTimestamp();
      const batch = writeBatch(db);
      batch.update(profileRef, {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
        headline: input.headline,
        bio: input.bio,
        currentRole: input.currentRole,
        company: input.company,
        industry: input.industry,
        location: input.location,
        country: input.country,
        experienceSummary: input.experienceSummary,
        skills: input.skills,
        isMentor: input.isMentor,
        mentorTopics: input.mentorTopics,
        openToInternships: input.openToInternships,
        contactPermitted: input.contactPermitted,
        linkedinUrl: input.linkedinUrl,
        searchKeywords: buildProfileSearchKeywords({
          displayName: input.displayName,
          headline: input.headline,
          currentRole: input.currentRole,
          company: input.company,
          industry: input.industry,
          location: input.location,
          country: input.country,
          skills: input.skills,
          mentorTopics: input.mentorTopics,
          branchCode: existing.branchCode,
          departmentId: existing.departmentId,
          batchId: existing.batchId,
        }),
        updatedAt: now,
      });
      batch.update(doc(db, FIREBASE_COLLECTIONS.users, uid), {
        displayName: input.displayName,
        avatarUrl: input.avatarUrl,
        updatedAt: now,
      });
      await batch.commit();
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to update alumni profile.'));
    }
  },
};
