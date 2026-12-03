import * as admin from 'firebase-admin';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import {
  UserRole,
  VerifiedMemberContext,
  assertVerifiedMemberCaller,
} from '../helpers';

export interface ActiveProfileOwnerContext {
  caller: VerifiedMemberContext;
  profileCollection: 'studentProfiles' | 'alumniProfiles' | null;
  profileData: admin.firestore.DocumentData | null;
}

export interface AccessDocReader {
  get(
    ref: admin.firestore.DocumentReference<admin.firestore.DocumentData>
  ): Promise<admin.firestore.DocumentSnapshot<admin.firestore.DocumentData>>;
}

export async function assertRoleCaller<R extends UserRole>(
  request: CallableRequest<unknown>,
  db: admin.firestore.Firestore,
  allowedRoles: readonly R[]
): Promise<VerifiedMemberContext & { role: R }> {
  const caller = await assertVerifiedMemberCaller(request, db);
  if (!allowedRoles.includes(caller.role as R)) {
    throw new HttpsError(
      'permission-denied',
      'Your account role is not authorized to perform this action.'
    );
  }
  return caller as VerifiedMemberContext & { role: R };
}

export async function assertActiveProfileOwner(
  db: admin.firestore.Firestore,
  caller: VerifiedMemberContext,
  options: { allowAdminWithoutProfile?: boolean } = {},
  reader?: AccessDocReader
): Promise<ActiveProfileOwnerContext> {
  const docReader: AccessDocReader = reader ?? {
    get: (ref) => ref.get(),
  };

  if (caller.role === 'admin') {
    const alumniSnap = await docReader.get(db.collection('alumniProfiles').doc(caller.uid));
    if (alumniSnap.exists && alumniSnap.data()?.profileActive === true) {
      return {
        caller,
        profileCollection: 'alumniProfiles',
        profileData: alumniSnap.data()!,
      };
    }
    if (options.allowAdminWithoutProfile ?? true) {
      return {
        caller,
        profileCollection: null,
        profileData: null,
      };
    }
    throw new HttpsError(
      'failed-precondition',
      'An active administrator profile is required for this action.'
    );
  }

  const profileCollection: 'studentProfiles' | 'alumniProfiles' =
    caller.role === 'student' ? 'studentProfiles' : 'alumniProfiles';
  const snap = await docReader.get(db.collection(profileCollection).doc(caller.uid));
  if (!snap.exists) {
    throw new HttpsError(
      'failed-precondition',
      'Your profile record must exist before performing this action.'
    );
  }
  const data = snap.data()!;
  if (data.uid && data.uid !== caller.uid) {
    throw new HttpsError('permission-denied', 'Profile ownership verification failed.');
  }
  if (data.profileActive !== true) {
    throw new HttpsError(
      'failed-precondition',
      'Your profile must be active before performing this action.'
    );
  }

  return {
    caller,
    profileCollection,
    profileData: data,
  };
}

export function buildUserBlockDocId(blockerUid: string, blockedUid: string): string {
  const cleanBlocker = typeof blockerUid === 'string' ? blockerUid.trim() : '';
  const cleanBlocked = typeof blockedUid === 'string' ? blockedUid.trim() : '';
  if (!cleanBlocker || !cleanBlocked || cleanBlocker === cleanBlocked) {
    throw new HttpsError('invalid-argument', 'Valid distinct member UIDs are required.');
  }
  if (cleanBlocker.includes('/') || cleanBlocked.includes('/')) {
    throw new HttpsError('invalid-argument', 'Invalid member UID format.');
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

  const forwardId = buildUserBlockDocId(uidA, uidB);
  const reverseId = buildUserBlockDocId(uidB, uidA);
  const docReader: AccessDocReader = reader ?? {
    get: (ref) => ref.get(),
  };

  const [forwardSnap, reverseSnap] = await Promise.all([
    docReader.get(db.collection('userBlocks').doc(forwardId)),
    docReader.get(db.collection('userBlocks').doc(reverseId)),
  ]);

  const isForwardActive = forwardSnap.exists && forwardSnap.data()?.active !== false;
  const isReverseActive = reverseSnap.exists && reverseSnap.data()?.active !== false;

  if (isForwardActive || isReverseActive) {
    throw new HttpsError(
      'permission-denied',
      'Interaction is not permitted between these accounts.'
    );
  }
}
