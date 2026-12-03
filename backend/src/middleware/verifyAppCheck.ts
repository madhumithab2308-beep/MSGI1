import * as admin from 'firebase-admin';
import { NextFunction, Response } from 'express';
import { BackendEnvironment } from '../config/environment';
import { AppError } from '../shared/response';
import { AuthenticatedRequest } from './authenticateFirebase';

export function createVerifyAppCheckMiddleware(
  appCheck: admin.appCheck.AppCheck,
  env: BackendEnvironment,
  options: { consume: boolean }
) {
  return async function verifyAppCheck(
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const token = (req.header('X-Firebase-AppCheck') || '').trim();

      if (!env.appCheckEnforce) {
        if (!token) {
          next();
          return;
        }
      }

      if (!token) {
        throw new AppError(
          401,
          'appcheck/missing-token',
          'Missing Firebase App Check token.'
        );
      }

      let decoded: admin.appCheck.VerifyAppCheckTokenResponse;
      try {
        decoded = await appCheck.verifyToken(
          token,
          options.consume ? { consume: true } : undefined
        );
      } catch {
        throw new AppError(
          401,
          'appcheck/invalid-token',
          'Invalid or expired Firebase App Check token.'
        );
      }

      if (options.consume && decoded.alreadyConsumed === true) {
        throw new AppError(
          401,
          'appcheck/token-already-consumed',
          'App Check token replay detected. Obtain a fresh limited-use token and retry.'
        );
      }

      req.appCheckToken = {
        appId: decoded.appId,
        consumed: options.consume,
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}
