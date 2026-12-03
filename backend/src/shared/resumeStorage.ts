import * as path from 'node:path';
import * as admin from 'firebase-admin';
import { AppError } from './response';

export const MAX_RESUME_BYTES = 10 * 1024 * 1024;
export const RESUME_ACCESS_TTL_MS = 3 * 60 * 1000;

export type CareerResumeAccessPayload =
  | {
      mode: 'signed_url';
      contentType: 'application/pdf';
      fileName: string;
      signedUrl: string;
      expiresAtMs: number;
    }
  | {
      mode: 'inline_base64';
      contentType: 'application/pdf';
      fileName: string;
      base64Data: string;
      expiresAtMs: number;
    };

export function validateOwnedStoragePath(
  rawPath: unknown,
  allowedPrefix: string,
  expectedUid: string
): { valid: true; path: string } | { valid: false } {
  if (typeof rawPath !== 'string') return { valid: false };
  const trimmed = rawPath.trim();
  const prefix = `${allowedPrefix}${expectedUid}/`;
  if (
    !trimmed ||
    !trimmed.startsWith(prefix) ||
    trimmed.includes('..') ||
    trimmed.includes('\\') ||
    /[\x00-\x1f]/.test(trimmed)
  ) {
    return { valid: false };
  }
  const rest = trimmed.slice(prefix.length);
  if (!rest || rest.includes('/')) {
    return { valid: false };
  }
  return { valid: true, path: trimmed };
}

function resolveLazyBucket(app: admin.app.App, bucketName?: string) {
  const cleanBucket = (bucketName || app.options.storageBucket || '').trim();
  if (!cleanBucket) {
    throw new AppError(
      503,
      'failed-precondition',
      'Firebase Storage bucket is not configured for resume access.'
    );
  }
  return admin.storage(app).bucket(cleanBucket);
}

export async function deleteValidatedResumeObject(params: {
  app: admin.app.App;
  bucketName?: string;
  objectPath: string;
  expectedUid: string;
}): Promise<boolean> {
  const check = validateOwnedStoragePath(params.objectPath, 'resumes/', params.expectedUid);
  if (!check.valid) return false;
  try {
    const bucket = resolveLazyBucket(params.app, params.bucketName);
    await bucket.file(check.path).delete({ ignoreNotFound: true });
    return true;
  } catch {
    return false;
  }
}

export async function getAuthorizedResumeAccess(params: {
  app: admin.app.App;
  bucketName?: string;
  resumeStoragePath: unknown;
  applicantUid: string;
  isEmulator: boolean;
}): Promise<CareerResumeAccessPayload> {
  const pathCheck = validateOwnedStoragePath(
    params.resumeStoragePath,
    'resumes/',
    params.applicantUid
  );
  if (!pathCheck.valid) {
    throw new AppError(404, 'not-found', 'No resume PDF is attached to this application.');
  }

  let bucket: ReturnType<typeof resolveLazyBucket>;
  try {
    bucket = resolveLazyBucket(params.app, params.bucketName);
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(503, 'unavailable', 'Storage service is unavailable.');
  }

  const file = bucket.file(pathCheck.path);
  let exists = false;
  try {
    const [fileExists] = await file.exists();
    exists = fileExists;
  } catch {
    throw new AppError(503, 'unavailable', 'Resume storage service is temporarily unavailable.');
  }

  if (!exists) {
    throw new AppError(404, 'not-found', 'Resume file no longer exists in storage.');
  }

  const expiresAtMs = Date.now() + RESUME_ACCESS_TTL_MS;
  const fileName = path.posix.basename(pathCheck.path);

  if (!params.isEmulator) {
    try {
      const [signedUrl] = await file.getSignedUrl({
        version: 'v4',
        action: 'read',
        expires: expiresAtMs,
      });
      return {
        mode: 'signed_url',
        contentType: 'application/pdf',
        fileName,
        signedUrl,
        expiresAtMs,
      };
    } catch {
      // Fall back to bounded inline Base64 delivery when IAM signBlob is unavailable.
    }
  }

  let buffer: Buffer;
  try {
    const [metadata] = await file.getMetadata().catch(() => [undefined]);
    const declaredSize = metadata?.size !== undefined ? Number(metadata.size) : 0;
    if (Number.isFinite(declaredSize) && declaredSize > MAX_RESUME_BYTES) {
      throw new AppError(412, 'failed-precondition', 'Resume file exceeds maximum supported size.');
    }
    const [downloaded] = await file.download();
    buffer = downloaded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw new AppError(503, 'unavailable', 'Unable to retrieve resume file from storage.');
  }

  if (buffer.length > MAX_RESUME_BYTES) {
    throw new AppError(412, 'failed-precondition', 'Resume file exceeds maximum supported size.');
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new AppError(412, 'failed-precondition', 'Stored resume failed PDF signature validation.');
  }

  return {
    mode: 'inline_base64',
    contentType: 'application/pdf',
    fileName,
    base64Data: buffer.toString('base64'),
    expiresAtMs,
  };
}
