import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { FIREBASE_COLLECTIONS, getFirebaseFirestore } from '../config/firebase';
import { MSGI_BRANCHES } from '../data/msgiBranches';
import { IUserRepository } from '../repositories/interfaces';
import {
  AlumniProfileDocument,
  AuthSessionClaims,
  PortalIdentity,
  StudentProfileDocument,
  UserDocument,
  VerificationRequestDocument,
} from '../types/auth';
import { VerificationStatus } from '../types';
import { sanitizeAvatarUrl } from '../utils/urlSanitizer';

function resolveBranchName(branchCode: string): string {
  return (
    MSGI_BRANCHES.find((b) => b.code === branchCode)?.name ??
    'Meenakshi Sundararajan Group of Institutions'
  );
}

export function mapDocumentsToPortalIdentity(params: {
  userDoc: UserDocument;
  claims: AuthSessionClaims;
  studentProfile?: StudentProfileDocument | null;
  alumniProfile?: AlumniProfileDocument | null;
}): PortalIdentity {
  const { userDoc, claims, studentProfile, alumniProfile } = params;
  // Server-minted custom claims are authoritative; fail closed to least-privileged defaults when absent.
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
    openToInternships: Boolean(alumniProfile?.openToInternships),
    experienceSummary: alumniProfile?.experienceSummary || '',
    linkedinUrl: alumniProfile?.linkedinUrl || '',
    isDevelopmentSession: false,
  };
}

export class FirestoreUserRepository implements IUserRepository {
  async getUserDocument(uid: string): Promise<UserDocument | null> {
    const db = await getFirebaseFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.users, uid));
    if (!snap.exists()) return null;
    return snap.data() as UserDocument;
  }

  async getStudentProfile(uid: string): Promise<StudentProfileDocument | null> {
    const db = await getFirebaseFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.studentProfiles, uid));
    if (!snap.exists()) return null;
    return snap.data() as StudentProfileDocument;
  }

  async getAlumniProfile(uid: string): Promise<AlumniProfileDocument | null> {
    const db = await getFirebaseFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid));
    if (!snap.exists()) return null;
    return snap.data() as AlumniProfileDocument;
  }

  async getVerificationRequest(uid: string): Promise<VerificationRequestDocument | null> {
    const db = await getFirebaseFirestore();
    const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.verificationRequests, uid));
    if (!snap.exists()) return null;
    return snap.data() as VerificationRequestDocument;
  }

  async listVerificationRequests(
    statusFilter?: VerificationStatus
  ): Promise<VerificationRequestDocument[]> {
    const db = await getFirebaseFirestore();
    const baseRef = collection(db, FIREBASE_COLLECTIONS.verificationRequests);
    const q = statusFilter
      ? query(baseRef, where('status', '==', statusFilter), orderBy('submittedAt', 'desc'), limit(50))
      : query(baseRef, orderBy('submittedAt', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VerificationRequestDocument);
  }

  async listUsersForAdmin(): Promise<UserDocument[]> {
    const db = await getFirebaseFirestore();
    const q = query(
      collection(db, FIREBASE_COLLECTIONS.users),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as UserDocument);
  }

  async updateLastLogin(uid: string): Promise<void> {
    const db = await getFirebaseFirestore();
    await updateDoc(doc(db, FIREBASE_COLLECTIONS.users, uid), {
      lastLoginAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  async getIdentity(uid: string): Promise<PortalIdentity | null> {
    const userDoc = await this.getUserDocument(uid);
    if (!userDoc) return null;
    const [studentProfile, alumniProfile] = await Promise.all([
      userDoc.role === 'student' ? this.getStudentProfile(uid) : Promise.resolve(null),
      userDoc.role === 'alumni' ? this.getAlumniProfile(uid) : Promise.resolve(null),
    ]);
    return mapDocumentsToPortalIdentity({
      userDoc,
      claims: {
        role: userDoc.role,
        verificationStatus: userDoc.verificationStatus,
        branchCode: userDoc.branchCode,
        departmentId: userDoc.departmentId,
        isActive: userDoc.isActive,
      },
      studentProfile,
      alumniProfile,
    });
  }

  async updateProfileBio(uid: string, bio: string): Promise<void> {
    const userDoc = await this.getUserDocument(uid);
    if (!userDoc) return;
    const db = await getFirebaseFirestore();
    const targetCollection =
      userDoc.role === 'student'
        ? FIREBASE_COLLECTIONS.studentProfiles
        : FIREBASE_COLLECTIONS.alumniProfiles;
    await updateDoc(doc(db, targetCollection, uid), {
      bio: bio.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
  }

  async updateMentorshipAvailability(uid: string, isMentor: boolean): Promise<void> {
    const db = await getFirebaseFirestore();
    await updateDoc(doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid), {
      isMentor,
      updatedAt: serverTimestamp(),
    });
  }

  async updateContactPermission(uid: string, contactPermitted: boolean): Promise<void> {
    const db = await getFirebaseFirestore();
    await updateDoc(doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid), {
      contactPermitted,
      updatedAt: serverTimestamp(),
    });
  }
}

export const userRepository = new FirestoreUserRepository();
