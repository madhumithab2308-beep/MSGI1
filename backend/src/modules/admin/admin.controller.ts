import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticateFirebase';
import { sendSuccess } from '../../shared/response';
import {
  approveVerificationBodySchema,
  rejectVerificationBodySchema,
  requestIdParamSchema,
} from './admin.schema';
import { AdminVerificationService } from './admin.service';

export function createAdminController(service: AdminVerificationService) {
  return {
    approve: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { requestId } = requestIdParamSchema.parse(req.params);
        const body = approveVerificationBodySchema.parse(req.body ?? {});
        const result = await service.approveVerification(req.caller!, {
          targetUid: requestId,
          role: body.role,
          note: body.note,
        });
        sendSuccess(res, 200, result);
      } catch (err) {
        next(err);
      }
    },

    reject: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { requestId } = requestIdParamSchema.parse(req.params);
        const body = rejectVerificationBodySchema.parse(req.body);
        const result = await service.rejectVerification(req.caller!, {
          targetUid: requestId,
          reason: body.reason,
        });
        sendSuccess(res, 200, result);
      } catch (err) {
        next(err);
      }
    },
  };
}
