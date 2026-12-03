import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import { BackendEnvironment } from './config/environment';
import { FirebaseAdminContext } from './config/firebaseAdmin';
import { createAuthenticateFirebaseMiddleware } from './middleware/authenticateFirebase';
import { errorHandler } from './middleware/errorHandler';
import { createVerifyAppCheckMiddleware } from './middleware/verifyAppCheck';
import { createAdminRouter } from './modules/admin/admin.routes';
import { AdminVerificationService } from './modules/admin/admin.service';
import { createCareersRouter } from './modules/careers/careers.routes';
import { CareersService } from './modules/careers/careers.service';
import { createNetworkingRouter } from './modules/networking/networking.routes';
import { NetworkingService } from './modules/networking/networking.service';
import { createRosterRouter } from './modules/roster/roster.routes';
import { RosterService } from './modules/roster/roster.service';
import { createVerificationRouter } from './modules/verification/verification.routes';
import { VerificationService } from './modules/verification/verification.service';
import { AppError } from './shared/response';

export function createApp(params: {
  env: BackendEnvironment;
  firebase: FirebaseAdminContext;
}): Express {
  const { env, firebase } = params;
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        // Mobile clients and curl health probes do not send an Origin header.
        if (!origin) {
          callback(null, true);
          return;
        }
        if (env.nodeEnv !== 'production' && env.corsOrigins.length === 0) {
          callback(null, true);
          return;
        }
        if (env.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, 'permission-denied', 'Origin not allowed by CORS policy.'));
      },
      methods: ['GET', 'POST', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Firebase-AppCheck'],
      maxAge: 86400,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  app.get('/health', (_req, res) => {
    res.status(200).json({
      ok: true,
      service: 'msgi-one-verification-backend',
      projectId: env.firebaseProjectId,
      appCheckEnforced: env.appCheckEnforce,
    });
  });

  const authenticate = createAuthenticateFirebaseMiddleware(firebase.auth, firebase.db);
  const verifyAppCheckConsume = createVerifyAppCheckMiddleware(firebase.appCheck, env, {
    consume: true,
  });
  const verifyAppCheckStandard = createVerifyAppCheckMiddleware(firebase.appCheck, env, {
    consume: false,
  });

  const verificationService = new VerificationService(
    firebase.db,
    firebase.auth,
    env.rosterHashPepper
  );
  const rosterService = new RosterService(firebase.db, env.rosterHashPepper);
  const adminService = new AdminVerificationService(firebase.db, firebase.auth);
  const careersService = new CareersService(firebase.db, firebase.app, env);
  const networkingService = new NetworkingService(firebase.db);

  app.use(
    '/api/v1/verification',
    createVerificationRouter({
      service: verificationService,
      authenticate,
      verifyAppCheckConsume,
    })
  );

  app.use(
    '/api/v1/admin/roster',
    createRosterRouter({
      service: rosterService,
      authenticate,
      verifyAppCheckStandard,
    })
  );

  app.use(
    '/api/v1/admin',
    createAdminRouter({
      service: adminService,
      authenticate,
      verifyAppCheckStandard,
    })
  );

  app.use(
    '/api/v1/careers',
    createCareersRouter({
      service: careersService,
      authenticate,
      verifyAppCheckStandard,
    })
  );

  app.use(
    '/api/v1/networking',
    createNetworkingRouter({
      service: networkingService,
      authenticate,
      verifyAppCheckStandard,
    })
  );

  app.use((_req, _res, next) => {
    next(new AppError(404, 'not-found', 'Endpoint not found.'));
  });

  app.use(errorHandler);
  return app;
}
