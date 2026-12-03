import { NextFunction, Response } from 'express';
import { AuthenticatedRequest } from '../../middleware/authenticateFirebase';
import { sendSuccess } from '../../shared/response';
import {
  applicationIdParamSchema,
  createCareerJobSchema,
  jobIdParamSchema,
  submitCareerApplicationBodySchema,
  transitionCareerJobBodySchema,
  updateCareerApplicationStatusBodySchema,
  withdrawCareerApplicationBodySchema,
} from './careers.schema';
import { CareersService } from './careers.service';

export function createCareersController(service: CareersService) {
  return {
    createJob: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const input = createCareerJobSchema.parse(req.body);
        const data = await service.createJob(req.caller!, input);
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },

    transitionJobStatus: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { jobId } = jobIdParamSchema.parse(req.params);
        const body = transitionCareerJobBodySchema.parse(req.body);
        const data = await service.transitionJobStatus(req.caller!, {
          jobId,
          targetStatus: body.targetStatus,
        });
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },

    submitApplication: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { jobId } = jobIdParamSchema.parse(req.params);
        const body = submitCareerApplicationBodySchema.parse(req.body);
        const data = await service.submitApplication(req.caller!, jobId, body);
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },

    withdrawApplication: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { applicationId } = applicationIdParamSchema.parse(req.params);
        const body = withdrawCareerApplicationBodySchema.parse(req.body ?? {});
        const data = await service.withdrawApplication(req.caller!, {
          applicationId,
          reason: body.reason,
          deleteResume: body.deleteResume,
        });
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },

    updateApplicationStatus: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { applicationId } = applicationIdParamSchema.parse(req.params);
        const body = updateCareerApplicationStatusBodySchema.parse(req.body);
        const data = await service.updateApplicationStatus(req.caller!, {
          applicationId,
          targetStatus: body.targetStatus,
          employerFeedback: body.employerFeedback,
          internalNotes: body.internalNotes,
        });
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },

    getResumeAccess: async (
      req: AuthenticatedRequest,
      res: Response,
      next: NextFunction
    ): Promise<void> => {
      try {
        const { applicationId } = applicationIdParamSchema.parse(req.params);
        const data = await service.getApplicationResumeAccess(req.caller!, applicationId);
        sendSuccess(res, 200, data);
      } catch (err) {
        next(err);
      }
    },
  };
}
