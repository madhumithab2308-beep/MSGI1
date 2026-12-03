import * as admin from 'firebase-admin';
import { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/response';

export interface AuthenticatedCaller {
  uid: string;
  email: string;
  emailVerified: boolean;
  token: admin.auth.DecodedIdToken;
  authRecord: admin.auth.UserRecord;
}

export interface AuthenticatedRequest extends Request {
  caller?: AuthenticatedCaller;
  appCheckToken?: {
    appId: string;
    consumed: boolean;
  };
}

export function createAuthenticateFirebaseMiddleware(
  auth: admin.auth.Auth,
  db: admin.firestore.Firestore
) {
  return async function authenticateFirebase(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const authHeader = req.header('Authorization') || '';
      if (!authHeader.startsWith('Bearer ')) {
        throw new AppError(401, 'unauthenticated', 'Missing or malformed Authorization Bearer token.');
      }

      const idToken = authHeader.slice('Bearer '.length).trim();
      if (!idToken) {
        throw new AppError(401, 'unauthenticated', 'Missing Firebase ID token.');
      }

      // checkRevoked=true rejects revoked, expired, or invalid tokens.
      let decoded: admin.auth.DecodedIdToken;
      try {
        decoded = await auth.verifyIdToken(idToken, true);
      } catch (err) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (process.env.NODE_ENV !== 'production') {
          console.warn('[MSGI backend auth] verifyIdToken failed', {
            code: code || 'unknown',
            message: err instanceof Error ? err.message : 'Token verification failed',
          });
        }
        if (code === 'auth/id-token-revoked') {
          throw new AppError(401, 'unauthenticated', 'Your session has been revoked. Please sign in again.');
        }
        if (code === 'auth/id-token-expired') {
          throw new AppError(401, 'unauthenticated', 'Your session has expired. Please sign in again.');
        }
        if (code === 'auth/user-disabled') {
          throw new AppError(403, 'permission-denied', 'Your account has been disabled.');
        }
        throw new AppError(401, 'unauthenticated', 'Invalid or expired authentication token.');
      }

      if (decoded.email_verified !== true) {
        throw new AppError(
          412,
          'failed-precondition',
          'Email verification must be completed before continuing.'
        );
      }

      const authRecord = await auth.getUser(decoded.uid);
      if (authRecord.disabled) {
        throw new AppError(403, 'permission-denied', 'Your account has been disabled.');
      }
      if (!authRecord.emailVerified) {
        throw new AppError(
          412,
          'failed-precondition',
          'Email verification must be completed before continuing.'
        );
      }

      const normalizedEmail = (authRecord.email || decoded.email || '').trim().toLowerCase();
      if (!normalizedEmail) {
        throw new AppError(
          412,
          'failed-precondition',
          'A verified account email address is required.'
        );
      }

      const userSnap = await db.collection('users').doc(decoded.uid).get();
      if (userSnap.exists && userSnap.data()?.isActive === false) {
        throw new AppError(403, 'permission-denied', 'Your account has been deactivated.');
      }

      req.caller = {
        uid: decoded.uid,
        email: normalizedEmail,
        emailVerified: true,
        token: decoded,
        authRecord,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
