import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticateFirebase';
import { sendSuccess } from '../../shared/response';
import { sendConnectionRequestSchema } from './networking.schema';
import { NetworkingService } from './networking.service';

export function createNetworkingController(service: NetworkingService) {
  return {
    sendConnectionRequest: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const input = sendConnectionRequestSchema.parse(req.body);
        const data = await service.sendConnectionRequest(req.caller!, input);
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },
  };
}
