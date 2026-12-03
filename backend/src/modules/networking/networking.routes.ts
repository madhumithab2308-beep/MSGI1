import { RequestHandler, Router } from 'express';
import { createNetworkingController } from './networking.controller';
import { NetworkingService } from './networking.service';

export function createNetworkingRouter(params: {
  service: NetworkingService;
  authenticate: RequestHandler;
  verifyAppCheckStandard: RequestHandler;
}): Router {
  const router = Router();
  const controller = createNetworkingController(params.service);

  router.post(
    '/connections/request',
    params.verifyAppCheckStandard,
    params.authenticate,
    controller.sendConnectionRequest
  );

  return router;
}
