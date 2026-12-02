import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { UserRole } from './helpers';

const BRANCH_NAMES: Record<string, string> = {
  MSEC: 'Meenakshi Sundararajan Engineering College',
  MSSM: 'Meenakshi Sundararajan School of Management',
  MCW: 'Meenakshi College for Women',
  IIET: 'Indian Institute of Engineering Technology',
  NEST: 'The Nest School',
};

export interface ProfileProvisioningParams {
  uid: string;
  targetRole: UserRole;
  profileActive: boolean;
  displayName: string;
  avatarUrl: string;
  branchCode: string;
  departmentId: string;
  batchId: string;
  admissionYear: number;
  graduationYear: number;
  currentAcademicYear?: number | null;
  currentCompany?: string | null;
  currentJobTitle?: string | null;
  registerNumber?: string;
  institutionalEmail?: string;
  verificationDocumentPath?: string;
  existingStudentSnap?: admin.firestore.DocumentSnapshot;
  existingAlumniSnap?: admin.firestore.DocumentSnapshot;
  existingStudentPrivateSnap?: admin.firestore.DocumentSnapshot;
  existingAlumniPrivateSnap?: admin.firestore.DocumentSnapshot;
  now: FieldValue;
}

/**
 * Atomically provisions or updates the target role profile inside a Firestore transaction
 * using an explicit server-authoritative `profileActive` flag, and safely marks any
 * obsolete role-specific profile inactive without deleting historical data.
 */
export function ensureRoleProfileInTransaction(
  tx: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  params: ProfileProvisioningParams
): void {
  const studentRef = db.collection('studentProfiles').doc(params.uid);
  const alumniRef = db.collection('alumniProfiles').doc(params.uid);
  const studentPrivateRef = studentRef.collection('private').doc('academic');
  const alumniPrivateRef = alumniRef.collection('private').doc('academic');

  const resolvedRegisterNumber =
    params.registerNumber ||
    (params.existingStudentPrivateSnap?.data()?.registerNumber as string | undefined) ||
    (params.existingAlumniPrivateSnap?.data()?.registerNumber as string | undefined) ||
    '';

  const resolvedInstEmail =
    params.institutionalEmail ||
    (params.existingStudentPrivateSnap?.data()?.studentEmail as string | undefined) ||
    (params.existingAlumniPrivateSnap?.data()?.institutionalEmail as string | undefined) ||
    '';

  const resolvedDocPath =
    params.verificationDocumentPath ||
    (params.existingStudentPrivateSnap?.data()?.verificationDocumentPath as string | undefined) ||
    (params.existingAlumniPrivateSnap?.data()?.verificationDocumentPath as string | undefined) ||
    '';

  if (params.targetRole === 'student') {
    if (!params.existingStudentSnap?.exists) {
      tx.set(studentRef, {
        uid: params.uid,
        displayName: params.displayName,
        headline: `${params.departmentId} Student @ ${BRANCH_NAMES[params.branchCode] || params.branchCode}`,
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        admissionYear: params.admissionYear,
        expectedGraduationYear: params.graduationYear,
        currentAcademicYear: params.currentAcademicYear ?? 1,
        bio: '',
        skills: [],
        careerInterests: [],
        seekingMentorship: params.profileActive,
        seekingInternship: params.profileActive,
        networkingOpen: params.profileActive,
        currentEducation: '',
        avatarUrl: params.avatarUrl,
        profileActive: params.profileActive,
        ...(params.profileActive ? {} : { archivedReason: 'verification_pending' }),
        updatedAt: params.now,
      });
    } else {
      tx.update(studentRef, {
        displayName: params.displayName,
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        admissionYear: params.admissionYear,
        expectedGraduationYear: params.graduationYear,
        currentAcademicYear:
          params.currentAcademicYear ??
          (params.existingStudentSnap.data()?.currentAcademicYear as number | undefined) ??
          1,
        profileActive: params.profileActive,
        ...(params.profileActive
          ? { archivedReason: FieldValue.delete() }
          : {
              seekingMentorship: false,
              seekingInternship: false,
              archivedReason: 'verification_pending',
            }),
        updatedAt: params.now,
      });
    }

    if (resolvedRegisterNumber || resolvedInstEmail) {
      tx.set(
        studentPrivateRef,
        {
          registerNumber: resolvedRegisterNumber,
          studentEmail: resolvedInstEmail,
          resumePath:
            (params.existingStudentPrivateSnap?.data()?.resumePath as string | undefined) ?? '',
          verificationDocumentPath: resolvedDocPath,
          updatedAt: params.now,
        },
        { merge: true }
      );
    }

    if (params.existingAlumniSnap?.exists) {
      tx.update(alumniRef, {
        profileActive: false,
        isMentor: false,
        contactPermitted: false,
        archivedReason: 'role_switched_to_student',
        updatedAt: params.now,
      });
    }
    return;
  }

  if (params.targetRole === 'alumni') {
    const jobTitle = params.currentJobTitle || 'MSGI Alumnus';
    const company = params.currentCompany || 'MSGI Alumni Network';

    if (!params.existingAlumniSnap?.exists) {
      tx.set(alumniRef, {
        uid: params.uid,
        displayName: params.displayName,
        headline: params.currentCompany ? `${jobTitle} @ ${company}` : `${params.departmentId} Alumnus`,
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        admissionYear: params.admissionYear,
        graduationYear: params.graduationYear,
        currentRole: jobTitle,
        company,
        industry: '',
        location: 'Chennai, India',
        country: 'India',
        bio: '',
        skills: [],
        isMentor: false,
        mentorTopics: [],
        openToInternships: false,
        experienceSummary: '',
        contactPermitted: false,
        avatarUrl: params.avatarUrl,
        profileActive: params.profileActive,
        ...(params.profileActive ? {} : { archivedReason: 'verification_pending' }),
        updatedAt: params.now,
      });
    } else {
      tx.update(alumniRef, {
        displayName: params.displayName,
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        admissionYear: params.admissionYear,
        graduationYear: params.graduationYear,
        profileActive: params.profileActive,
        ...(params.profileActive
          ? { archivedReason: FieldValue.delete() }
          : {
              isMentor: false,
              contactPermitted: false,
              archivedReason: 'verification_pending',
            }),
        updatedAt: params.now,
      });
    }

    if (resolvedRegisterNumber || resolvedInstEmail) {
      tx.set(
        alumniPrivateRef,
        {
          registerNumber: resolvedRegisterNumber,
          institutionalEmail: resolvedInstEmail,
          verificationDocumentPath: resolvedDocPath,
          updatedAt: params.now,
        },
        { merge: true }
      );
    }

    if (params.existingStudentSnap?.exists) {
      tx.update(studentRef, {
        profileActive: false,
        seekingMentorship: false,
        seekingInternship: false,
        archivedReason: 'role_switched_to_alumni',
        updatedAt: params.now,
      });
    }
  }
}
