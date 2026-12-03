import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  return {
    getFirebaseStorage: vi.fn(),
    ref: vi.fn(),
    uploadBytesResumable: vi.fn(),
    getDownloadURL: vi.fn(),
    deleteObject: vi.fn(),
  };
});

vi.mock('../../src/config/firebase', () => ({
  getFirebaseStorage: mocks.getFirebaseStorage,
}));

vi.mock('firebase/storage', () => ({
  ref: mocks.ref,
  uploadBytesResumable: mocks.uploadBytesResumable,
  getDownloadURL: mocks.getDownloadURL,
  deleteObject: mocks.deleteObject,
}));

import {
  MediaUploadError,
  deleteStorageObject,
  uploadEventBanner,
  uploadPostImage,
  uploadProfileImage,
  uploadResume,
  validateStorageObjectPath,
  validateUploadFile,
  withRollbackOnFailure,
} from '../../src/services/storage/mediaUploadService';

function createMockFile(name: string, type: string, sizeBytes: number): File {
  const chunk = new Uint8Array(Math.min(sizeBytes, 16));
  const file = new File([chunk], name, { type });
  Object.defineProperty(file, 'size', { value: sizeBytes });
  return file;
}

describe('mediaUploadService (Phase 3.0)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getFirebaseStorage.mockResolvedValue({ app: 'mock-storage' });
    mocks.ref.mockImplementation((_storage: unknown, path: string) => ({ fullPath: path }));
  });

  it('rejects oversized files, SVG/HTML types, and mismatched extensions cleanly', () => {
    const oversizedImg = createMockFile('big.png', 'image/png', 5 * 1024 * 1024 + 1);
    expect(() => validateUploadFile(oversizedImg, 'postMedia')).toThrowError(MediaUploadError);
    expect(() => validateUploadFile(oversizedImg, 'postMedia')).toThrow(/5 MB limit/i);

    const oversizedPdf = createMockFile('cv.pdf', 'application/pdf', 10 * 1024 * 1024 + 1);
    expect(() => validateUploadFile(oversizedPdf, 'resume')).toThrow(/10 MB limit/i);

    const svgImg = createMockFile('evil.svg', 'image/svg+xml', 1024);
    expect(() => validateUploadFile(svgImg, 'avatar')).toThrow(/Unsupported file format/i);

    const spoofedSvg = createMockFile('evil.svg', 'image/png', 1024);
    expect(() => validateUploadFile(spoofedSvg, 'postMedia')).toThrow(/not permitted/i);

    const emptyFile = createMockFile('empty.jpg', 'image/jpeg', 0);
    expect(() => validateUploadFile(emptyFile, 'eventBanner')).toThrow(/empty/i);
  });

  it('uploads valid media with progress callbacks and UID-scoped sanitized keys', async () => {
    mocks.getDownloadURL.mockResolvedValue('https://firebasestorage.googleapis.com/v0/b/msgi/o/ok');
    mocks.uploadBytesResumable.mockImplementation((storageRef: { fullPath: string }) => {
      return {
        snapshot: { ref: storageRef },
        cancel: vi.fn(),
        on: (
          _event: string,
          onProgress: (snap: { bytesTransferred: number; totalBytes: number }) => void,
          _onError: (err: unknown) => void,
          onComplete: () => void
        ) => {
          onProgress({ bytesTransferred: 512, totalBytes: 1024 });
          onComplete();
        },
      };
    });

    const progressEvents: number[] = [];
    const file = createMockFile('photo.webp', 'image/webp', 1024);
    const result = await uploadPostImage({
      uid: 'user_42',
      file,
      onProgress: (p) => progressEvents.push(p.percent),
    });

    expect(progressEvents).toEqual([50]);
    expect(result.objectPath).toMatch(/^post-media\/user_42\/postMedia-\d+-[a-f0-9]{12}\.webp$/);
    expect(result.downloadUrl).toBe('https://firebasestorage.googleapis.com/v0/b/msgi/o/ok');
    expect(result.contentType).toBe('image/webp');
    expect(result.sizeBytes).toBe(1024);

    await uploadProfileImage({ uid: 'user_42', file: createMockFile('a.png', 'image/png', 512) });
    expect(mocks.ref).toHaveBeenCalledWith(
      { app: 'mock-storage' },
      expect.stringMatching(/^avatars\/user_42\//)
    );

    await uploadResume({ uid: 'user_42', file: createMockFile('cv.pdf', 'application/pdf', 2048) });
    expect(mocks.ref).toHaveBeenCalledWith(
      { app: 'mock-storage' },
      expect.stringMatching(/^resumes\/user_42\/resume-\d+-[a-f0-9]{12}\.pdf$/)
    );

    await uploadEventBanner({ uid: 'user_42', file: createMockFile('b.jpg', 'image/jpeg', 2048) });
    expect(mocks.ref).toHaveBeenCalledWith(
      { app: 'mock-storage' },
      expect.stringMatching(/^event-banners\/user_42\//)
    );
  });

  it('cancels upload cleanly when AbortSignal triggers', async () => {
    const controller = new AbortController();
    const cancelMock = vi.fn();

    mocks.uploadBytesResumable.mockImplementation((storageRef: { fullPath: string }) => ({
      snapshot: { ref: storageRef },
      cancel: cancelMock,
      on: vi.fn(),
    }));

    const uploadPromise = uploadPostImage({
      uid: 'user_42',
      file: createMockFile('pic.png', 'image/png', 1024),
      signal: controller.signal,
    });

    await vi.waitFor(() => expect(mocks.uploadBytesResumable).toHaveBeenCalledTimes(1));
    controller.abort();

    await expect(uploadPromise).rejects.toMatchObject({ code: 'canceled' });
    expect(cancelMock).toHaveBeenCalledTimes(1);
  });

  it('validates storage paths, blocks cross-user delete, and handles object-not-found idempotently', async () => {
    expect(() => validateStorageObjectPath('../avatars/u1/a.png')).toThrow(/Invalid Storage object path/);
    expect(() => validateStorageObjectPath('avatars/u2/a.png', 'u1')).toThrow(/another user/);

    mocks.deleteObject.mockRejectedValueOnce({ code: 'storage/object-not-found' });
    const missingResult = await deleteStorageObject('post-media/u1/img.png', 'u1');
    expect(missingResult).toEqual({ deleted: false, notFound: true });

    mocks.deleteObject.mockResolvedValueOnce(undefined);
    const deletedResult = await deleteStorageObject('post-media/u1/img.png', 'u1');
    expect(deletedResult).toEqual({ deleted: true });
  });

  it('rolls back uploaded storage objects when downstream Firestore write fails', async () => {
    mocks.deleteObject.mockResolvedValue(undefined);

    await expect(
      withRollbackOnFailure(
        ['post-media/u1/pic1.png', 'post-media/u1/pic2.png'],
        async () => {
          throw new Error('Firestore batch failed');
        },
        { expectedUid: 'u1' }
      )
    ).rejects.toThrow('Firestore batch failed');

    expect(mocks.deleteObject).toHaveBeenCalledTimes(2);
    expect(mocks.ref).toHaveBeenCalledWith({ app: 'mock-storage' }, 'post-media/u1/pic1.png');
    expect(mocks.ref).toHaveBeenCalledWith({ app: 'mock-storage' }, 'post-media/u1/pic2.png');

    mocks.deleteObject.mockClear();
    const okResult = await withRollbackOnFailure('post-media/u1/pic1.png', async () => 'saved', {
      expectedUid: 'u1',
    });
    expect(okResult).toBe('saved');
    expect(mocks.deleteObject).not.toHaveBeenCalled();
  });
});
