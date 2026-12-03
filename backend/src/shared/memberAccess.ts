import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { AuthenticatedCaller } from '../middleware/authenticateFirebase';
import { UserRole } from './authorization';
import { AppError } from './response';

export interface VerifiedMemberContext {
  uid: string;
  email: string;
  role: UserRole;
}

export interface AccessDocReader {
  get(
    ref: admin.firestore.DocumentReference<admin.firestore.DocumentData>
  ): Promise<admin.firestore.DocumentSnapshot<admin.firestore.DocumentData>>;
}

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

export async function assertVerifiedMemberCaller(
  caller: AuthenticatedCaller,
  db: admin.firestore.Firestore
): Promise<VerifiedMemberContext> {
  const userSnap = await db.collection('users').doc(caller.uid).get();
  if (!userSnap.exists) {
    throw new AppError(403, 'permission-denied', 'Your user profile record was not found.');
  }

  const userData = userSnap.data()!;
  if (userData.isActive !== true) {
    throw new AppError(403, 'permission-denied', 'Your account has been deactivated.');
  }
  if (userData.verificationStatus !== 'verified') {
    throw new AppError(
      412,
      'failed-precondition',
      'Institutional verification is required before performing this action.'
    );
  }

  const role: UserRole =
    userData.role === 'admin' || userData.role === 'alumni' ? userData.role : 'student';

  return {
    uid: caller.uid,
    email: caller.email,
    role,
  };
}

export async function assertRoleCaller<R extends UserRole>(
  caller: AuthenticatedCaller,
  db: admin.firestore.Firestore,
  allowedRoles: readonly R[]
): Promise<VerifiedMemberContext & { role: R }> {
  const member = await assertVerifiedMemberCaller(caller, db);
  if (!allowedRoles.includes(member.role as R)) {
    throw new AppError(
      403,
      'permission-denied',
      'Your account role is not authorized to perform this action.'
    );
  }
  return member as VerifiedMemberContext & { role: R };
}

export async function assertActiveProfileOwner(
  db: admin.firestore.Firestore,
  caller: VerifiedMemberContext,
  options: { allowAdminWithoutProfile?: boolean } = {},
  reader?: AccessDocReader
): Promise<void> {
  const docReader: AccessDocReader = reader ?? { get: (ref) => ref.get() };

  if (caller.role === 'admin') {
    const alumniSnap = await docReader.get(db.collection('alumniProfiles').doc(caller.uid));
    if (alumniSnap.exists && alumniSnap.data()?.profileActive === true) {
      return;
    }
    if (options.allowAdminWithoutProfile ?? true) {
      return;
    }
    throw new AppError(
      412,
      'failed-precondition',
      'An active administrator profile is required for this action.'
    );
  }

  const profileCollection =
    caller.role === 'student' ? 'studentProfiles' : 'alumniProfiles';
  const snap = await docReader.get(db.collection(profileCollection).doc(caller.uid));
  if (!snap.exists) {
    throw new AppError(
      412,
      'failed-precondition',
      'Your profile record must exist before performing this action.'
    );
  }

  const data = snap.data()!;
  if (data.uid && data.uid !== caller.uid) {
    throw new AppError(403, 'permission-denied', 'Profile ownership verification failed.');
  }
  if (data.profileActive !== true) {
    throw new AppError(
      412,
      'failed-precondition',
      'Your profile must be active before performing this action.'
    );
  }
}

export function buildUserBlockDocId(blockerUid: string, blockedUid: string): string {
  const cleanBlocker = blockerUid.trim();
  const cleanBlocked = blockedUid.trim();
  if (!cleanBlocker || !cleanBlocked || cleanBlocker === cleanBlocked) {
    throw new AppError(400, 'invalid-argument', 'Valid distinct member UIDs are required.');
  }
  if (cleanBlocker.includes('/') || cleanBlocked.includes('/')) {
    throw new AppError(400, 'invalid-argument', 'Invalid member UID format.');
  }
  return `${cleanBlocker}_${cleanBlocked}`;
}

export async function assertNotBlocked(
  db: admin.firestore.Firestore,
  uidA: string,
  uidB: string,
  reader?: AccessDocReader
): Promise<void> {
  if (uidA === uidB) return;
  const docReader: AccessDocReader = reader ?? { get: (ref) => ref.get() };
  const [forwardSnap, reverseSnap] = await Promise.all([
    docReader.get(db.collection('userBlocks').doc(buildUserBlockDocId(uidA, uidB))),
    docReader.get(db.collection('userBlocks').doc(buildUserBlockDocId(uidB, uidA))),
  ]);
  if (forwardSnap.exists || reverseSnap.exists) {
    throw new AppError(
      403,
      'permission-denied',
      'This action is unavailable because one member has blocked the other.'
    );
  }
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
  options: { requireActiveProfile?: boolean } = {},
  reader?: AccessDocReader
): Promise<VerifiedPublicSnapshot> {
  const cleanUid = uid.trim();
  if (!cleanUid || cleanUid.includes('/')) {
    throw new AppError(400, 'invalid-argument', 'A valid target user ID is required.');
  }

  const docReader: AccessDocReader = reader ?? { get: (ref) => ref.get() };
  const [userSnap, studentSnap, alumniSnap] = await Promise.all([
    docReader.get(db.collection('users').doc(cleanUid)),
    docReader.get(db.collection('studentProfiles').doc(cleanUid)),
    docReader.get(db.collection('alumniProfiles').doc(cleanUid)),
  ]);

  if (!userSnap.exists) {
    throw new AppError(404, 'not-found', 'Member profile was not found.');
  }

  const userData = userSnap.data()!;
  if (userData.isActive !== true || userData.verificationStatus !== 'verified') {
    throw new AppError(
      412,
      'failed-precondition',
      'Target member account is not active and verified.'
    );
  }

  const snapshot = buildPublicSnapshot({
    uid: cleanUid,
    userData,
    studentData: studentSnap.exists ? studentSnap.data() : undefined,
    alumniData: alumniSnap.exists ? alumniSnap.data() : undefined,
  });

  if (options.requireActiveProfile && !snapshot.profileActive) {
    throw new AppError(
      412,
      'failed-precondition',
      'An active profile is required for this operation.'
    );
  }

  return snapshot;
}

export function enqueueNotificationInTransaction(
  db: admin.firestore.Firestore,
  tx: admin.firestore.Transaction,
  input: {
    recipientUid: string;
    actorUid: string;
    title: string;
    message: string;
    category: 'network' | 'career';
    targetTab: string;
    relatedId: string;
    dedupeKey?: string;
  },
  createdAt: FirebaseFirestore.FieldValue = FieldValue.serverTimestamp()
): string | null {
  const recipientUid = input.recipientUid.trim().slice(0, 128);
  if (!recipientUid) return null;

  const col = db.collection('notifications');
  const notifRef =
    input.dedupeKey && input.dedupeKey.trim()
      ? col.doc(
          `notif_${crypto
            .createHash('sha256')
            .update(`${recipientUid}:${input.dedupeKey.trim()}`)
            .digest('hex')
            .slice(0, 32)}`
        )
      : col.doc();

  tx.set(notifRef, {
    notificationId: notifRef.id,
    recipientUid,
    actorUid: input.actorUid.trim().slice(0, 128),
    title: input.title.trim().replace(/\s+/g, ' ').slice(0, 160),
    message: input.message.trim().replace(/\s+/g, ' ').slice(0, 400),
    category: input.category,
    targetTab: input.targetTab.trim().slice(0, 64),
    relatedId: input.relatedId.trim().slice(0, 160),
    unread: true,
    createdAt,
    ...(input.dedupeKey?.trim()
      ? { dedupeKey: input.dedupeKey.trim().slice(0, 160) }
      : {}),
  });

  return notifRef.id;
}
