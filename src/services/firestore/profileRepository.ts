import { doc, getDoc, serverTimestamp, updateDoc, writeBatch } from 'firebase/firestore';
import { FIREBASE_COLLECTIONS, getFirebaseFirestore } from '../../config/firebase';
import { UserRole } from '../../types';
import { AlumniProfileDocument, PortalIdentity, StudentProfileDocument } from '../../types/auth';
import {
  AlumniEditableProfileInput,
  AlumniPrivateContact,
  ProfileCompletionResult,
  StudentEditableProfileInput,
} from '../../types/profile';
import {
  alumniPrivateContactSchema,
  alumniProfileEditSchema,
  formatValidationError,
  studentProfileEditSchema,
} from '../validationSchemas';
import { sanitizeHttpsUrl } from '../../utils/urlSanitizer';
import { mapFirestoreError } from './errorUtils';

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
          { label: 'LinkedIn or Avatar', done: Boolean(identity.linkedinUrl?.trim() || sanitizeHttpsUrl(identity.avatar)) },
        ];

  const completedCount = checks.filter((c) => c.done).length;
  const totalCount = checks.length;
  const percentage = Math.round((completedCount / totalCount) * 100);
  const missingFields = checks.filter((c) => !c.done).map((c) => c.label);

  return {
    percentage,
    completedCount,
    totalCount,
    missingFields,
  };
}

export class FirestoreProfileRepository {
  private async assertActiveProfileDoc(
    collectionName: string,
    uid: string,
    missingMessage: string,
    inactiveMessage: string
  ) {
    const db = await getFirebaseFirestore();
    const profileRef = doc(db, collectionName, uid);
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      throw new Error(missingMessage);
    }
    if (snap.data()?.profileActive !== true) {
      throw new Error(inactiveMessage);
    }
    return { db, profileRef };
  }

  async getStudentProfile(uid: string): Promise<StudentProfileDocument | null> {
    try {
      const db = await getFirebaseFirestore();
      const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.studentProfiles, uid));
      if (!snap.exists()) return null;
      return snap.data() as StudentProfileDocument;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load student profile.'));
    }
  }

  async getAlumniProfile(uid: string): Promise<AlumniProfileDocument | null> {
    try {
      const db = await getFirebaseFirestore();
      const snap = await getDoc(doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid));
      if (!snap.exists()) return null;
      return snap.data() as AlumniProfileDocument;
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Unable to load alumni profile.'));
    }
  }

  async updateStudentProfile(
    uid: string,
    rawInput: StudentEditableProfileInput,
    _context?: { branchCode?: string; departmentId?: string; batchId?: string }
  ): Promise<void> {
    const parsed = studentProfileEditSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }
    const input = parsed.data;

    try {
      const { db, profileRef } = await this.assertActiveProfileDoc(
        FIREBASE_COLLECTIONS.studentProfiles,
        uid,
        'Active verified student profile record was not found.',
        'Only active verified student profiles can be updated.'
      );
      const batch = writeBatch(db);
      const now = serverTimestamp();

      batch.update(doc(db, FIREBASE_COLLECTIONS.users, uid), {
        displayName: input.displayName,
        avatarUrl: sanitizeHttpsUrl(input.avatarUrl) ?? '',
        updatedAt: now,
      });

      batch.update(profileRef, {
        displayName: input.displayName,
        avatarUrl: sanitizeHttpsUrl(input.avatarUrl) ?? '',
        headline: input.headline,
        bio: input.bio,
        skills: input.skills,
        careerInterests: input.careerInterests,
        seekingMentorship: input.seekingMentorship,
        seekingInternship: input.seekingInternship,
        networkingOpen: input.networkingOpen,
        currentEducation: input.currentEducation,
        linkedinUrl: sanitizeHttpsUrl(input.linkedinUrl) ?? '',
        githubUrl: sanitizeHttpsUrl(input.githubUrl) ?? '',
        updatedAt: now,
      });

      await batch.commit();
    } catch (err) {
      if (err instanceof Error && err.message.includes('student profile')) {
        throw err;
      }
      throw new Error(mapFirestoreError(err, 'Failed to save student profile changes.'));
    }
  }

  async updateAlumniProfile(
    uid: string,
    rawInput: AlumniEditableProfileInput,
    _context?: { branchCode?: string; departmentId?: string; batchId?: string }
  ): Promise<void> {
    const parsed = alumniProfileEditSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }
    const input = parsed.data;

    try {
      const { db, profileRef } = await this.assertActiveProfileDoc(
        FIREBASE_COLLECTIONS.alumniProfiles,
        uid,
        'Active verified alumni profile record was not found.',
        'Only active verified alumni profiles can be updated.'
      );
      const batch = writeBatch(db);
      const now = serverTimestamp();

      batch.update(doc(db, FIREBASE_COLLECTIONS.users, uid), {
        displayName: input.displayName,
        avatarUrl: sanitizeHttpsUrl(input.avatarUrl) ?? '',
        updatedAt: now,
      });

      batch.update(profileRef, {
        displayName: input.displayName,
        avatarUrl: sanitizeHttpsUrl(input.avatarUrl) ?? '',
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
        linkedinUrl: sanitizeHttpsUrl(input.linkedinUrl) ?? '',
        updatedAt: now,
      });

      await batch.commit();
    } catch (err) {
      if (err instanceof Error && err.message.includes('alumni profile')) {
        throw err;
      }
      throw new Error(mapFirestoreError(err, 'Failed to save alumni profile changes.'));
    }
  }

  async getAlumniPrivateContact(uid: string): Promise<AlumniPrivateContact | null> {
    try {
      const db = await getFirebaseFirestore();
      const snap = await getDoc(
        doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid, 'private', 'contact')
      );
      if (!snap.exists()) return null;
      const data = snap.data() as Partial<AlumniPrivateContact>;
      return {
        personalEmail: typeof data.personalEmail === 'string' ? data.personalEmail : '',
        phone: typeof data.phone === 'string' ? data.phone : '',
        linkedinUrl:
          typeof data.linkedinUrl === 'string' ? (sanitizeHttpsUrl(data.linkedinUrl) ?? '') : '',
        updatedAt: data.updatedAt,
      };
    } catch (err) {
      const message = mapFirestoreError(err, 'Unable to access private contact details.');
      if (message.startsWith('Access denied')) {
        return null;
      }
      throw new Error(message);
    }
  }

  async saveAlumniPrivateContact(uid: string, rawInput: AlumniPrivateContact): Promise<void> {
    const parsed = alumniPrivateContactSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new Error(formatValidationError(parsed.error));
    }
    const input = parsed.data;

    try {
      const db = await getFirebaseFirestore();
      const batch = writeBatch(db);
      const contactRef = doc(db, FIREBASE_COLLECTIONS.alumniProfiles, uid, 'private', 'contact');
      batch.set(
        contactRef,
        {
          personalEmail: input.personalEmail,
          phone: input.phone,
          linkedinUrl: sanitizeHttpsUrl(input.linkedinUrl) ?? '',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await batch.commit();
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to save private contact preferences.'));
    }
  }

  async updateBasicUserProfile(uid: string, displayName: string, avatarUrl: string): Promise<void> {
    const trimmedName = displayName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 100) {
      throw new Error('Full name must be between 2 and 100 characters.');
    }
    const safeAvatar = avatarUrl.trim() ? sanitizeHttpsUrl(avatarUrl.trim()) : '';
    if (avatarUrl.trim() && !safeAvatar) {
      throw new Error('Avatar URL must start with https://');
    }

    try {
      const db = await getFirebaseFirestore();
      const batch = writeBatch(db);
      batch.update(doc(db, FIREBASE_COLLECTIONS.users, uid), {
        displayName: trimmedName,
        avatarUrl: safeAvatar ?? '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      throw new Error(mapFirestoreError(err, 'Failed to update account profile.'));
    }
  }

  async updateProfileBio(uid: string, role: UserRole, bio: string): Promise<void> {
    const cleanBio = bio.trim().slice(0, 1000);
    const targetCollection =
      role === 'student'
        ? FIREBASE_COLLECTIONS.studentProfiles
        : FIREBASE_COLLECTIONS.alumniProfiles;

    try {
      const { profileRef } = await this.assertActiveProfileDoc(
        targetCollection,
        uid,
        role === 'admin'
          ? 'Administrator accounts without an alumni directory profile cannot update a directory bio.'
          : 'Active verified directory profile was not found.',
        'Only active verified directory profiles can update bio details.'
      );
      await updateDoc(profileRef, {
        bio: cleanBio,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (
        err instanceof Error &&
        (err.message.includes('directory profile') || err.message.includes('directory bio'))
      ) {
        throw err;
      }
      throw new Error(mapFirestoreError(err, 'Failed to update profile bio.'));
    }
  }

  async updateMentorshipAvailability(uid: string, isMentor: boolean): Promise<void> {
    try {
      const { profileRef } = await this.assertActiveProfileDoc(
        FIREBASE_COLLECTIONS.alumniProfiles,
        uid,
        'An active verified alumni directory profile is required before toggling mentorship availability.',
        'Only active verified alumni directory profiles can update mentorship availability.'
      );
      await updateDoc(profileRef, {
        isMentor: Boolean(isMentor),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('alumni directory profile')) {
        throw err;
      }
      throw new Error(mapFirestoreError(err, 'Failed to update mentorship availability.'));
    }
  }

  async updateContactPermission(uid: string, contactPermitted: boolean): Promise<void> {
    try {
      const { profileRef } = await this.assertActiveProfileDoc(
        FIREBASE_COLLECTIONS.alumniProfiles,
        uid,
        'An active verified alumni directory profile is required before toggling contact visibility.',
        'Only active verified alumni directory profiles can update contact visibility.'
      );
      await updateDoc(profileRef, {
        contactPermitted: Boolean(contactPermitted),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      if (err instanceof Error && err.message.includes('alumni directory profile')) {
        throw err;
      }
      throw new Error(mapFirestoreError(err, 'Failed to update contact visibility.'));
    }
  }
}

export const profileRepository = new FirestoreProfileRepository();
