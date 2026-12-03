import { RequestHandler, Router } from 'express';
import { createRosterController } from './roster.controller';
import { RosterService } from './roster.service';

export function createRosterRouter(params: {
  service: RosterService;
  authenticate: RequestHandler;
  verifyAppCheckStandard: RequestHandler;
}): Router {
  const router = Router();
  const controller = createRosterController(params.service);

  router.post(
    '/import',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.importRoster
  );

  return router;
}
