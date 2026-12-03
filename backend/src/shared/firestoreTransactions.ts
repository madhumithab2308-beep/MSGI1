import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { UserRole } from './authorization';

const BRANCH_NAMES: Record<string, string> = {
  MSEC: 'Meenakshi Sundararajan Engineering College',
  MSSM: 'Meenakshi Sundararajan School of Management',
  MCW: 'Meenakshi College for Women',
  IIET: 'Indian Institute of Engineering Technology',
  NEST: 'The Nest School',
};

function buildProfileSearchKeywords(fields: {
  displayName?: string;
  headline?: string;
  branchCode?: string;
  departmentId?: string;
  batchId?: string;
  currentRole?: string;
  company?: string;
  location?: string;
  country?: string;
  currentEducation?: string;
  skills?: string[];
  careerInterests?: string[];
}): string[] {
  const tokens = new Set<string>();
  const addText = (text?: string) => {
    if (!text) return;
    const normalized = text.toLowerCase().trim();
    if (!normalized) return;
    for (const part of normalized.split(/[^a-z0-9]+/)) {
      if (part.length >= 2) tokens.add(part);
    }
  };
  addText(fields.displayName);
  addText(fields.headline);
  addText(fields.branchCode);
  addText(fields.departmentId);
  addText(fields.batchId);
  addText(fields.currentRole);
  addText(fields.company);
  addText(fields.location);
  addText(fields.country);
  addText(fields.currentEducation);
  for (const s of fields.skills ?? []) addText(s);
  for (const c of fields.careerInterests ?? []) addText(c);
  return Array.from(tokens).slice(0, 40);
}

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
      const headline = `${params.departmentId} Student @ ${BRANCH_NAMES[params.branchCode] || params.branchCode}`;
      const searchKeywords = buildProfileSearchKeywords({
        displayName: params.displayName,
        headline,
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        location: 'Chennai',
        country: 'India',
      });
      tx.set(studentRef, {
        uid: params.uid,
        displayName: params.displayName,
        headline,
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
        searchKeywords,
        profileActive: params.profileActive,
        ...(params.profileActive ? {} : { archivedReason: 'verification_pending' }),
        updatedAt: params.now,
      });
    } else {
      const existingData = params.existingStudentSnap.data() ?? {};
      const searchKeywords = buildProfileSearchKeywords({
        displayName: params.displayName,
        headline: typeof existingData.headline === 'string' ? existingData.headline : '',
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        currentEducation:
          typeof existingData.currentEducation === 'string' ? existingData.currentEducation : '',
        skills: Array.isArray(existingData.skills) ? (existingData.skills as string[]) : [],
        careerInterests: Array.isArray(existingData.careerInterests)
          ? (existingData.careerInterests as string[])
          : [],
      });
      tx.update(studentRef, {
        displayName: params.displayName,
        branchCode: params.branchCode,
        departmentId: params.departmentId,
        batchId: params.batchId,
        admissionYear: params.admissionYear,
        expectedGraduationYear: params.graduationYear,
        ...(typeof params.currentAcademicYear === 'number'
          ? { currentAcademicYear: params.currentAcademicYear }
          : {}),
        avatarUrl: params.avatarUrl || (existingData.avatarUrl ?? ''),
        searchKeywords,
        profileActive: params.profileActive,
        archivedReason: params.profileActive ? FieldValue.delete() : 'verification_pending',
        updatedAt: params.now,
      });
    }

    if (resolvedRegisterNumber || resolvedInstEmail || resolvedDocPath) {
      tx.set(
        studentPrivateRef,
        {
          uid: params.uid,
          registerNumber: resolvedRegisterNumber,
          studentEmail: resolvedInstEmail,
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
        archivedReason: 'role_changed',
        updatedAt: params.now,
      });
    }
    return;
  }

  if (!params.existingAlumniSnap?.exists) {
    const headline =
      params.currentJobTitle && params.currentCompany
        ? `${params.currentJobTitle} @ ${params.currentCompany}`
        : `${params.departmentId} Alumni • ${params.branchCode}`;
    const searchKeywords = buildProfileSearchKeywords({
      displayName: params.displayName,
      headline,
      branchCode: params.branchCode,
      departmentId: params.departmentId,
      batchId: params.batchId,
      currentRole: params.currentJobTitle || '',
      company: params.currentCompany || '',
      location: 'Chennai',
      country: 'India',
    });
    tx.set(alumniRef, {
      uid: params.uid,
      displayName: params.displayName,
      headline,
      branchCode: params.branchCode,
      departmentId: params.departmentId,
      batchId: params.batchId,
      admissionYear: params.admissionYear,
      graduationYear: params.graduationYear,
      currentRole: params.currentJobTitle || '',
      company: params.currentCompany || '',
      industry: 'Technology',
      location: 'Chennai',
      country: 'India',
      bio: '',
      skills: [],
      isMentor: false,
      mentorTopics: [],
      openToInternships: false,
      experienceSummary: '',
      contactPermitted: false,
      avatarUrl: params.avatarUrl,
      searchKeywords,
      profileActive: params.profileActive,
      ...(params.profileActive ? {} : { archivedReason: 'verification_pending' }),
      updatedAt: params.now,
    });
  } else {
    const existingData = params.existingAlumniSnap.data() ?? {};
    const searchKeywords = buildProfileSearchKeywords({
      displayName: params.displayName,
      headline: typeof existingData.headline === 'string' ? existingData.headline : '',
      branchCode: params.branchCode,
      departmentId: params.departmentId,
      batchId: params.batchId,
      currentRole:
        params.currentJobTitle ||
        (typeof existingData.currentRole === 'string' ? existingData.currentRole : ''),
      company:
        params.currentCompany ||
        (typeof existingData.company === 'string' ? existingData.company : ''),
      location: typeof existingData.location === 'string' ? existingData.location : '',
      country: typeof existingData.country === 'string' ? existingData.country : '',
      skills: Array.isArray(existingData.skills) ? (existingData.skills as string[]) : [],
    });
    tx.update(alumniRef, {
      displayName: params.displayName,
      branchCode: params.branchCode,
      departmentId: params.departmentId,
      batchId: params.batchId,
      admissionYear: params.admissionYear,
      graduationYear: params.graduationYear,
      ...(params.currentJobTitle ? { currentRole: params.currentJobTitle } : {}),
      ...(params.currentCompany ? { company: params.currentCompany } : {}),
      avatarUrl: params.avatarUrl || (existingData.avatarUrl ?? ''),
      searchKeywords,
      profileActive: params.profileActive,
      ...(params.profileActive ? {} : { isMentor: false, contactPermitted: false }),
      archivedReason: params.profileActive ? FieldValue.delete() : 'verification_pending',
      updatedAt: params.now,
    });
  }

  if (resolvedRegisterNumber || resolvedInstEmail || resolvedDocPath) {
    tx.set(
      alumniPrivateRef,
      {
        uid: params.uid,
        registerNumber: resolvedRegisterNumber,
        institutionalEmail: resolvedInstEmail,
        verificationDocumentPath: resolvedDocPath,
        updatedAt: params.now,
      },
      { merge: true }
    );
  }

  if (params.targetRole === 'alumni' && params.existingStudentSnap?.exists) {
    tx.update(studentRef, {
      profileActive: false,
      seekingMentorship: false,
      seekingInternship: false,
      archivedReason: 'role_changed',
      updatedAt: params.now,
    });
  }
}

export function extractCountedCityFromUserLocation(
  locSnap: admin.firestore.DocumentSnapshot
): string | null {
  if (!locSnap.exists) return null;
  const data = locSnap.data() ?? {};
  const isActive = data.sharingEnabled === true || data.isVisible === true;
  if (!isActive) return null;
  const cityId = typeof data.cityId === 'string' ? data.cityId.trim() : '';
  return cityId || null;
}

export async function readLocationShardForRevocation(
  tx: admin.firestore.Transaction,
  db: admin.firestore.Firestore,
  uid: string,
  cityId: string
): Promise<{ shardRef: admin.firestore.DocumentReference; count: number } | null> {
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  const shardId = `s${hash % 4}`;
  const shardRef = db
    .collection('geoChapterSummaries')
    .doc(cityId)
    .collection('shards')
    .doc(shardId);
  const shardSnap = await tx.get(shardRef);
  if (!shardSnap.exists) return null;
  const data = shardSnap.data() ?? {};
  const count = typeof data.alumniCount === 'number' ? data.alumniCount : 0;
  return { shardRef, count };
}

export function applyRevokeUserLocationInTransaction(params: {
  tx: admin.firestore.Transaction;
  db: admin.firestore.Firestore;
  uid: string;
  locSnap: admin.firestore.DocumentSnapshot;
  shardInfo: { shardRef: admin.firestore.DocumentReference; count: number } | null;
  revokedReason: string;
  now: FieldValue;
}): void {
  const { tx, db, uid, locSnap, shardInfo, revokedReason, now } = params;
  if (!locSnap.exists) return;

  tx.set(
    db.collection('userLocations').doc(uid),
    {
      sharingEnabled: false,
      isVisible: false,
      revokedReason,
      updatedAt: now,
    },
    { merge: true }
  );

  if (shardInfo && shardInfo.count > 0) {
    tx.set(
      shardInfo.shardRef,
      {
        alumniCount: Math.max(0, shardInfo.count - 1),
        updatedAt: now,
      },
      { merge: true }
    );
  }
}
