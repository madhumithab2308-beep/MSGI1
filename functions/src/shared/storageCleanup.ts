import * as admin from 'firebase-admin';

export const ALLOWED_STORAGE_PREFIXES = [
  'verification-documents/',
  'avatars/',
  'resumes/',
  'post-media/',
  'event-banners/',
] as const;

export type AllowedStoragePrefix = (typeof ALLOWED_STORAGE_PREFIXES)[number];

export interface CleanupStorageObjectResult {
  deleted: boolean;
  skipped?: boolean;
  error?: string;
}

const VALID_SEGMENT_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

export function validateOwnedStoragePath(
  storagePath: unknown,
  allowedPrefix: AllowedStoragePrefix,
  expectedUid?: string
): { valid: true; path: string } | { valid: false; reason: string } {
  if (typeof storagePath !== 'string') {
    return { valid: false, reason: 'invalid_type' };
  }
  const trimmed = storagePath.trim();
  if (!trimmed || trimmed !== storagePath || trimmed.includes('..') || trimmed.includes('\\')) {
    return { valid: false, reason: 'unsafe_path' };
  }
  if (!trimmed.startsWith(allowedPrefix)) {
    return { valid: false, reason: 'prefix_mismatch' };
  }

  const remainder = trimmed.slice(allowedPrefix.length);
  const parts = remainder.split('/');
  if (parts.length !== 2) {
    return { valid: false, reason: 'invalid_depth' };
  }

  const [ownerUid, fileName] = parts;
  if (!VALID_SEGMENT_REGEX.test(ownerUid) || !VALID_SEGMENT_REGEX.test(fileName)) {
    return { valid: false, reason: 'invalid_segment' };
  }
  if (expectedUid && ownerUid !== expectedUid) {
    return { valid: false, reason: 'ownership_mismatch' };
  }

  return { valid: true, path: trimmed };
}

export async function deleteValidatedStorageObject(
  storagePath: unknown,
  allowedPrefix: AllowedStoragePrefix,
  expectedUid?: string,
  deleteFile: (path: string) => Promise<unknown> = (path) =>
    admin.storage().bucket().file(path).delete({ ignoreNotFound: true })
): Promise<CleanupStorageObjectResult> {
  const validation = validateOwnedStoragePath(storagePath, allowedPrefix, expectedUid);
  const isVerificationDoc = allowedPrefix === 'verification-documents/';

  if (!validation.valid) {
    if (validation.reason === 'ownership_mismatch') {
      if (isVerificationDoc) {
        console.warn('Skipped verification document cleanup due to ownership mismatch', {
          expectedUid: expectedUid ?? null,
        });
      } else {
        console.warn('Skipped storage object cleanup due to ownership mismatch', {
          allowedPrefix,
          expectedUid: expectedUid ?? null,
        });
      }
      return { deleted: false, skipped: true, error: 'ownership_mismatch' };
    }
    return { deleted: false, skipped: true };
  }

  try {
    await deleteFile(validation.path);
    return { deleted: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (isVerificationDoc) {
      console.warn('Verification document cleanup failed', {
        expectedUid: expectedUid ?? null,
        error: message,
      });
    } else {
      console.warn('Storage object cleanup failed', {
        allowedPrefix,
        expectedUid: expectedUid ?? null,
        error: message,
      });
    }
    return { deleted: false, error: message };
  }
}

export async function withServerStorageRollback<T>(params: {
  storagePaths: Array<{ path: unknown; prefix: AllowedStoragePrefix; expectedUid?: string }>;
  operation: () => Promise<T>;
  deleteFile?: (path: string) => Promise<unknown>;
}): Promise<T> {
  try {
    return await params.operation();
  } catch (err) {
    await Promise.allSettled(
      params.storagePaths.map((entry) =>
        deleteValidatedStorageObject(
          entry.path,
          entry.prefix,
          entry.expectedUid,
          params.deleteFile
        )
      )
    );
    throw err;
  }
}
