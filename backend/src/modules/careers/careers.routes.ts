import { RequestHandler, Router } from 'express';
import { createCareersController } from './careers.controller';
import { CareersService } from './careers.service';

export function createCareersRouter(params: {
  service: CareersService;
  authenticate: RequestHandler;
  verifyAppCheckStandard: RequestHandler;
}): Router {
  const router = Router();
  const controller = createCareersController(params.service);

  router.post(
    '/jobs',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.createJob
  );

  router.post(
    '/jobs/:jobId/status',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.transitionJobStatus
  );

  router.post(
    '/jobs/:jobId/apply',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.submitApplication
  );

  router.post(
    '/applications/:applicationId/withdraw',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.withdrawApplication
  );

  router.post(
    '/applications/:applicationId/status',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.updateApplicationStatus
  );

  router.post(
    '/applications/:applicationId/resume-access',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.getResumeAccess
  );

  return router;
}
