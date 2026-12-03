import { RequestHandler, Router } from 'express';
import { createVerificationController } from './verification.controller';
import { VerificationService } from './verification.service';

export function createVerificationRouter(params: {
  service: VerificationService;
  authenticate: RequestHandler;
  verifyAppCheckConsume: RequestHandler;
}): Router {
  const router = Router();
  const controller = createVerificationController(params.service);

  router.post(
    '/submit',
    params.verifyAppCheckConsume,
    params.authenticate,
    controller.submit
  );

  return router;
}
