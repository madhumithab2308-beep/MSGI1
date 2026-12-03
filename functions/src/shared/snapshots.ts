import * as admin from 'firebase-admin';
import { HttpsError } from 'firebase-functions/v2/https';
import { UserRole } from '../helpers';

export interface VerifiedPublicSnapshot {
  uid: string;
  displayName: string;
  role: UserRole;
  branchCode: string;
  departmentId: string;
  batchId: string;
  avatarUrl: string;
  headline: string;
  company: string;
  profileActive: boolean;
  isMentor: boolean;
}

export interface SnapshotDocReader {
  get(
    ref: admin.firestore.DocumentReference<admin.firestore.DocumentData>
  ): Promise<admin.firestore.DocumentSnapshot<admin.firestore.DocumentData>>;
}

export interface ResolvePublicSnapshotOptions {
  expectedRole?: UserRole;
  requireActiveProfile?: boolean;
}

export function sanitizeSnapshotHttpsUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

export function buildPublicSnapshot(params: {
  uid: string;
  userData: admin.firestore.DocumentData;
  studentData?: admin.firestore.DocumentData;
  alumniData?: admin.firestore.DocumentData;
}): VerifiedPublicSnapshot {
  const role: UserRole =
    params.userData.role === 'alumni' || params.userData.role === 'admin'
      ? params.userData.role
      : 'student';

  const roleProfile = role === 'student' ? params.studentData : params.alumniData;
  const displayName = String(
    roleProfile?.displayName || params.userData.displayName || 'MSGI Member'
  ).trim();
  const avatarUrl = sanitizeSnapshotHttpsUrl(
    roleProfile?.avatarUrl ?? params.userData.avatarUrl
  );
  const branchCode = String(roleProfile?.branchCode || params.userData.branchCode || 'MSEC');
  const departmentId = String(roleProfile?.departmentId || params.userData.departmentId || 'CSE');
  const batchId = String(roleProfile?.batchId || params.userData.batchId || '');

  const headline =
    typeof roleProfile?.headline === 'string' && roleProfile.headline.trim()
      ? roleProfile.headline.trim()
      : role === 'admin'
        ? `MSGI Administrator (${branchCode})`
        : `${departmentId} ${role === 'alumni' ? 'Alumnus' : 'Student'}`;

  const company =
    role === 'alumni'
      ? String(params.alumniData?.company || 'MSGI Alumni Network')
      : branchCode;

  const profileActive =
    role === 'admin'
      ? params.userData.isActive === true
      : roleProfile?.profileActive === true;

  const isMentor = role !== 'student' && params.alumniData?.isMentor === true;

  return {
    uid: params.uid,
    displayName,
    role,
    branchCode,
    departmentId,
    batchId,
    avatarUrl,
    headline,
    company,
    profileActive,
    isMentor,
  };
}

export async function resolveVerifiedPublicSnapshot(
  db: admin.firestore.Firestore,
  uid: string,
  options: ResolvePublicSnapshotOptions = {},
  reader?: SnapshotDocReader
): Promise<VerifiedPublicSnapshot> {
  const cleanUid = typeof uid === 'string' ? uid.trim() : '';
  if (!cleanUid || cleanUid.includes('/')) {
    throw new HttpsError('invalid-argument', 'A valid target user ID is required.');
  }

  const docReader: SnapshotDocReader = reader ?? {
    get: (ref) => ref.get(),
  };

  const requireActiveProfile = options.requireActiveProfile ?? true;
  const userRef = db.collection('users').doc(cleanUid);
  const userSnap = await docReader.get(userRef);

  if (!userSnap.exists) {
    throw new HttpsError('not-found', 'Member account was not found.');
  }

  const userData = userSnap.data()!;
  if (userData.isActive !== true) {
    throw new HttpsError('failed-precondition', 'Member account is deactivated.');
  }
  if (userData.verificationStatus !== 'verified') {
    throw new HttpsError('failed-precondition', 'Member account is not institutionally verified.');
  }

  const role = userData.role;
  if (role !== 'student' && role !== 'alumni' && role !== 'admin') {
    throw new HttpsError('failed-precondition', 'Member role is not recognized.');
  }

  if (options.expectedRole && role !== options.expectedRole) {
    throw new HttpsError(
      'failed-precondition',
      `Expected a ${options.expectedRole} account, found ${role}.`
    );
  }

  let studentData: admin.firestore.DocumentData | undefined;
  let alumniData: admin.firestore.DocumentData | undefined;

  if (role === 'student') {
    const studentSnap = await docReader.get(db.collection('studentProfiles').doc(cleanUid));
    if (!studentSnap.exists) {
      throw new HttpsError('failed-precondition', 'Student profile record was not found.');
    }
    studentData = studentSnap.data()!;
    if (studentData.uid && studentData.uid !== cleanUid) {
      throw new HttpsError('failed-precondition', 'Student profile ownership mismatch.');
    }
    if (requireActiveProfile && studentData.profileActive !== true) {
      throw new HttpsError('failed-precondition', 'Student profile is not currently active.');
    }
  } else if (role === 'alumni') {
    const alumniSnap = await docReader.get(db.collection('alumniProfiles').doc(cleanUid));
    if (!alumniSnap.exists) {
      throw new HttpsError('failed-precondition', 'Alumni profile record was not found.');
    }
    alumniData = alumniSnap.data()!;
    if (alumniData.uid && alumniData.uid !== cleanUid) {
      throw new HttpsError('failed-precondition', 'Alumni profile ownership mismatch.');
    }
    if (requireActiveProfile && alumniData.profileActive !== true) {
      throw new HttpsError('failed-precondition', 'Alumni profile is not currently active.');
    }
  } else {
    const alumniSnap = await docReader.get(db.collection('alumniProfiles').doc(cleanUid));
    if (alumniSnap.exists) {
      alumniData = alumniSnap.data();
    }
  }

  return buildPublicSnapshot({
    uid: cleanUid,
    userData,
    studentData,
    alumniData,
  });
}
