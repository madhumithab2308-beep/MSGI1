import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticateFirebase';
import { sendSuccess } from '../../shared/response';
import { importInstitutionalRosterSchema } from './roster.schema';
import { RosterService } from './roster.service';

export function createRosterController(service: RosterService) {
  return {
    importRoster: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const input = importInstitutionalRosterSchema.parse(req.body);
        const result = await service.importRoster(req.caller!, input);
        sendSuccess(res, 200, result);
      } catch (err) {
        next(err);
      }
    },
  };
}
