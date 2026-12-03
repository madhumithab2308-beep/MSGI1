import { getFirebaseStorage } from '../../config/firebase';
import { sanitizeHttpsUrl } from '../../utils/urlSanitizer';

export type MediaUploadCategory = 'avatar' | 'resume' | 'postMedia' | 'eventBanner';

export type MediaUploadErrorCode =
  | 'invalid-uid'
  | 'invalid-file'
  | 'file-too-large'
  | 'unsupported-type'
  | 'invalid-path'
  | 'unauthorized'
  | 'canceled'
  | 'quota-exceeded'
  | 'upload-failed'
  | 'delete-failed';

export class MediaUploadError extends Error {
  readonly code: MediaUploadErrorCode;
  readonly causeError?: unknown;

  constructor(code: MediaUploadErrorCode, message: string, causeError?: unknown) {
    super(message);
    this.name = 'MediaUploadError';
    this.code = code;
    this.causeError = causeError;
  }
}

export interface MediaUploadProgress {
  bytesTransferred: number;
  totalBytes: number;
  percent: number;
}

export interface MediaUploadRequest {
  uid: string;
  file: File | Blob;
  onProgress?: (progress: MediaUploadProgress) => void;
  signal?: AbortSignal;
}

export interface MediaUploadResult {
  category: MediaUploadCategory;
  objectPath: string;
  downloadUrl: string;
  contentType: string;
  sizeBytes: number;
}

export interface DeleteStorageObjectResult {
  deleted: boolean;
  notFound?: boolean;
}

interface CategoryRule {
  prefix: 'avatars' | 'resumes' | 'post-media' | 'event-banners';
  maxBytes: number;
  allowedMimeToExt: Record<string, string>;
  allowedExtensions: readonly string[];
  label: string;
}

const IMAGE_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const;

export const MEDIA_CATEGORY_RULES: Record<MediaUploadCategory, CategoryRule> = {
  avatar: {
    prefix: 'avatars',
    maxBytes: 5 * 1024 * 1024,
    allowedMimeToExt: IMAGE_MIME_TO_EXT,
    allowedExtensions: IMAGE_EXTENSIONS,
    label: 'profile avatar',
  },
  resume: {
    prefix: 'resumes',
    maxBytes: 10 * 1024 * 1024,
    allowedMimeToExt: { 'application/pdf': 'pdf' },
    allowedExtensions: ['pdf'],
    label: 'resume PDF',
  },
  postMedia: {
    prefix: 'post-media',
    maxBytes: 5 * 1024 * 1024,
    allowedMimeToExt: IMAGE_MIME_TO_EXT,
    allowedExtensions: IMAGE_EXTENSIONS,
    label: 'post image',
  },
  eventBanner: {
    prefix: 'event-banners',
    maxBytes: 5 * 1024 * 1024,
    allowedMimeToExt: IMAGE_MIME_TO_EXT,
    allowedExtensions: IMAGE_EXTENSIONS,
    label: 'event banner',
  },
};

const SAFE_UID_REGEX = /^[A-Za-z0-9._-]{1,128}$/;
const SAFE_PATH_PREFIXES = ['avatars/', 'resumes/', 'post-media/', 'event-banners/'] as const;
const SAFE_SEGMENT_REGEX = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function validateUid(uid: string): string {
  const trimmed = typeof uid === 'string' ? uid.trim() : '';
  if (!trimmed || trimmed !== uid || trimmed.includes('..') || !SAFE_UID_REGEX.test(trimmed)) {
    throw new MediaUploadError('invalid-uid', 'A valid authenticated user ID is required.');
  }
  return trimmed;
}

function generateRandomToken(): string {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const bytes = new Uint8Array(6);
    cryptoObj.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(16).slice(2, 14).padEnd(12, '0');
}

function extractLowercaseExtension(fileName?: string): string | null {
  if (!fileName) return null;
  const trimmed = fileName.trim();
  const dotIdx = trimmed.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === trimmed.length - 1) {
    return null;
  }
  return trimmed.slice(dotIdx + 1).toLowerCase();
}

export function validateUploadFile(
  file: File | Blob | null | undefined,
  category: MediaUploadCategory
): { contentType: string; sizeBytes: number; extension: string } {
  const rule = MEDIA_CATEGORY_RULES[category];
  if (!file || typeof file.size !== 'number' || typeof file.type !== 'string') {
    throw new MediaUploadError('invalid-file', `Please choose a valid ${rule.label} file.`);
  }

  if (file.size <= 0) {
    throw new MediaUploadError('invalid-file', `The selected ${rule.label} file is empty.`);
  }

  if (file.size > rule.maxBytes) {
    const maxMb = Math.round((rule.maxBytes / (1024 * 1024)) * 10) / 10;
    throw new MediaUploadError(
      'file-too-large',
      `${rule.label} exceeds the ${maxMb} MB limit.`
    );
  }

  const normalizedType = file.type.trim().toLowerCase();
  const mappedExtension = rule.allowedMimeToExt[normalizedType];
  if (!mappedExtension) {
    throw new MediaUploadError(
      'unsupported-type',
      `Unsupported file format (${normalizedType || 'unknown'}) for ${rule.label}.`
    );
  }

  const candidateName = 'name' in file && typeof file.name === 'string' ? file.name : undefined;
  const fileExt = extractLowercaseExtension(candidateName);
  if (fileExt && !rule.allowedExtensions.includes(fileExt)) {
    throw new MediaUploadError(
      'unsupported-type',
      `File extension ".${fileExt}" is not permitted for ${rule.label}.`
    );
  }

  return {
    contentType: normalizedType,
    sizeBytes: file.size,
    extension: mappedExtension,
  };
}

export function buildMediaObjectPath(
  uid: string,
  category: MediaUploadCategory,
  extension: string
): string {
  const cleanUid = validateUid(uid);
  const rule = MEDIA_CATEGORY_RULES[category];
  const fileName = `${category}-${Date.now()}-${generateRandomToken()}.${extension}`;
  return `${rule.prefix}/${cleanUid}/${fileName}`;
}

export function validateStorageObjectPath(
  objectPath: string,
  expectedUid?: string
): { prefix: string; ownerUid: string; fileName: string } {
  if (
    typeof objectPath !== 'string' ||
    !objectPath ||
    objectPath.trim() !== objectPath ||
    objectPath.includes('..') ||
    objectPath.includes('\\')
  ) {
    throw new MediaUploadError('invalid-path', 'Invalid Storage object path.');
  }

  const matchedPrefix = SAFE_PATH_PREFIXES.find((prefix) => objectPath.startsWith(prefix));
  if (!matchedPrefix) {
    throw new MediaUploadError('invalid-path', 'Storage path is outside permitted media prefixes.');
  }

  const parts = objectPath.slice(matchedPrefix.length).split('/');
  if (parts.length !== 2) {
    throw new MediaUploadError('invalid-path', 'Storage path must contain owner UID and file name.');
  }

  const [ownerUid, fileName] = parts;
  if (!SAFE_SEGMENT_REGEX.test(ownerUid) || !SAFE_SEGMENT_REGEX.test(fileName)) {
    throw new MediaUploadError('invalid-path', 'Storage path contains invalid path characters.');
  }

  if (expectedUid && ownerUid !== expectedUid) {
    throw new MediaUploadError('unauthorized', 'Cannot modify media owned by another user.');
  }

  return { prefix: matchedPrefix, ownerUid, fileName };
}

function validateDownloadUrl(rawUrl: string): string {
  const httpsUrl = sanitizeHttpsUrl(rawUrl);
  if (httpsUrl) return httpsUrl;

  if (import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true') {
    try {
      const parsed = new URL(rawUrl);
      if (
        parsed.protocol === 'http:' &&
        (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
      ) {
        return parsed.toString();
      }
    } catch {
      // Fall through to throw below.
    }
  }

  throw new MediaUploadError('upload-failed', 'Storage returned an invalid download URL.');
}

function mapStorageError(
  err: unknown,
  fallbackCode: 'upload-failed' | 'delete-failed',
  fallbackMessage: string
): MediaUploadError {
  if (err instanceof MediaUploadError) {
    return err;
  }
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'storage/canceled':
      return new MediaUploadError('canceled', 'Upload canceled.', err);
    case 'storage/unauthorized':
    case 'storage/unauthenticated':
      return new MediaUploadError(
        'unauthorized',
        'You do not have permission to perform this media action.',
        err
      );
    case 'storage/quota-exceeded':
      return new MediaUploadError('quota-exceeded', 'Storage quota exceeded.', err);
    default:
      return new MediaUploadError(fallbackCode, fallbackMessage, err);
  }
}

export async function uploadMediaFile(
  category: MediaUploadCategory,
  request: MediaUploadRequest
): Promise<MediaUploadResult> {
  const uid = validateUid(request.uid);
  if (request.signal?.aborted) {
    throw new MediaUploadError('canceled', 'Upload canceled before start.');
  }

  const validated = validateUploadFile(request.file, category);
  const objectPath = buildMediaObjectPath(uid, category, validated.extension);

  const [{ ref, uploadBytesResumable, getDownloadURL }, storage] = await Promise.all([
    import('firebase/storage'),
    getFirebaseStorage(),
  ]);

  if (request.signal?.aborted) {
    throw new MediaUploadError('canceled', 'Upload canceled before transfer.');
  }

  const storageRef = ref(storage, objectPath);
  const uploadTask = uploadBytesResumable(storageRef, request.file, {
    contentType: validated.contentType,
    customMetadata: {
      ownerUid: uid,
      category,
    },
  });

  const resultUrl = await new Promise<string>((resolve, reject) => {
    let settled = false;

    const cleanupSignal = () => {
      request.signal?.removeEventListener('abort', onAbort);
    };

    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      cleanupSignal();
      reject(mapStorageError(err, 'upload-failed', 'Failed to upload media file.'));
    };

    const onAbort = () => {
      uploadTask.cancel();
      fail(new MediaUploadError('canceled', 'Upload canceled by caller.'));
    };

    if (request.signal) {
      if (request.signal.aborted) {
        onAbort();
        return;
      }
      request.signal.addEventListener('abort', onAbort, { once: true });
    }

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (!request.onProgress) return;
        const totalBytes = snapshot.totalBytes || validated.sizeBytes;
        const percent =
          totalBytes > 0 ? Math.min(100, Math.round((snapshot.bytesTransferred / totalBytes) * 100)) : 0;
        request.onProgress({
          bytesTransferred: snapshot.bytesTransferred,
          totalBytes,
          percent,
        });
      },
      (err) => {
        fail(err);
      },
      () => {
        void getDownloadURL(uploadTask.snapshot.ref)
          .then((rawUrl) => {
            if (settled) return;
            settled = true;
            cleanupSignal();
            resolve(validateDownloadUrl(rawUrl));
          })
          .catch((err) => {
            fail(err);
          });
      }
    );
  });

  return {
    category,
    objectPath,
    downloadUrl: resultUrl,
    contentType: validated.contentType,
    sizeBytes: validated.sizeBytes,
  };
}

export async function uploadProfileImage(
  request: MediaUploadRequest
): Promise<MediaUploadResult> {
  return uploadMediaFile('avatar', request);
}

export async function uploadResume(request: MediaUploadRequest): Promise<MediaUploadResult> {
  return uploadMediaFile('resume', request);
}

export async function uploadPostImage(request: MediaUploadRequest): Promise<MediaUploadResult> {
  return uploadMediaFile('postMedia', request);
}

export async function uploadEventBanner(
  request: MediaUploadRequest
): Promise<MediaUploadResult> {
  return uploadMediaFile('eventBanner', request);
}

export async function deleteStorageObject(
  objectPath: string,
  expectedUid?: string
): Promise<DeleteStorageObjectResult> {
  validateStorageObjectPath(objectPath, expectedUid);

  const [{ ref, deleteObject }, storage] = await Promise.all([
    import('firebase/storage'),
    getFirebaseStorage(),
  ]);

  try {
    await deleteObject(ref(storage, objectPath));
    return { deleted: true };
  } catch (err) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    if (code === 'storage/object-not-found') {
      return { deleted: false, notFound: true };
    }
    throw mapStorageError(err, 'delete-failed', 'Failed to delete media file.');
  }
}

export async function withRollbackOnFailure<T>(
  uploadedPaths: string | string[],
  operation: () => Promise<T>,
  options?: {
    expectedUid?: string;
    onRollbackError?: (path: string, err: unknown) => void;
  }
): Promise<T> {
  const paths = Array.isArray(uploadedPaths) ? uploadedPaths : [uploadedPaths];
  try {
    return await operation();
  } catch (err) {
    await Promise.allSettled(
      paths
        .filter((path) => Boolean(path))
        .map(async (path) => {
          try {
            await deleteStorageObject(path, options?.expectedUid);
          } catch (rollbackErr) {
            options?.onRollbackError?.(path, rollbackErr);
          }
        })
    );
    throw err;
  }
}
