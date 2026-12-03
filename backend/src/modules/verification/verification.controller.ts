import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticateFirebase';
import { sendSuccess } from '../../shared/response';
import { submitInstitutionalVerificationSchema } from './verification.schema';
import { VerificationService } from './verification.service';

export function createVerificationController(service: VerificationService) {
  return {
    submit: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const input = submitInstitutionalVerificationSchema.parse(req.body);
        const result = await service.submitVerification(req.caller!, input);
        sendSuccess(res, 200, result);
      } catch (err) {
        next(err);
      }
    },
  };
}
