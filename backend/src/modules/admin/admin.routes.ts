import { RequestHandler, Router } from 'express';
import { createAdminController } from './admin.controller';
import { AdminVerificationService } from './admin.service';

export function createAdminRouter(params: {
  service: AdminVerificationService;
  authenticate: RequestHandler;
  verifyAppCheckStandard: RequestHandler;
}): Router {
  const router = Router();
  const controller = createAdminController(params.service);

  router.post(
    '/verification/:requestId/approve',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.approve
  );

  router.post(
    '/verification/:requestId/reject',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.reject
  );

  return router;
}
