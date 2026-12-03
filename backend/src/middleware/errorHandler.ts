import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../shared/response';

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      ok: false,
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof ZodError) {
    const firstMsg = err.issues[0]?.message || 'Invalid request payload.';
    res.status(400).json({
      ok: false,
      error: {
        code: 'invalid-argument',
        message: firstMsg,
      },
    });
    return;
  }

  // Never leak stack traces, secret values, or internal details to callers.
  console.error('Unhandled backend error:', err instanceof Error ? err.message : String(err));
  res.status(500).json({
    ok: false,
    error: {
      code: 'internal',
      message: 'An unexpected server error occurred.',
    },
  });
}
