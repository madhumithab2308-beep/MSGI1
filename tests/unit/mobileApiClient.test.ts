// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockGetIdToken,
  mockGetMobileAuth,
  mockEnsureMobileFirebaseApp,
  mockGetVerificationApiBaseUrl,
  mockGetMobileAppCheckTokenHeader,
} = vi.hoisted(() => ({
  mockGetIdToken: vi.fn(),
  mockGetMobileAuth: vi.fn(),
  mockEnsureMobileFirebaseApp: vi.fn(),
  mockGetVerificationApiBaseUrl: vi.fn(),
  mockGetMobileAppCheckTokenHeader: vi.fn(),
}));

vi.mock('../../mobile/src/lib/firebase', () => ({
  FIREBASE_COLLECTIONS: {
    careerJobs: 'careerJobs',
    careerApplications: 'careerApplications',
    careerSavedJobs: 'careerSavedJobs',
    studentProfiles: 'studentProfiles',
    alumniProfiles: 'alumniProfiles',
  },
  ensureMobileFirebaseApp: mockEnsureMobileFirebaseApp,
  getMobileAuth: mockGetMobileAuth,
  getMobileFirestore: vi.fn(),
  getMobileStorage: vi.fn(),
  getVerificationApiBaseUrl: mockGetVerificationApiBaseUrl,
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  deleteDoc: vi.fn(),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  limit: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  serverTimestamp: vi.fn(),
  setDoc: vi.fn(),
  startAfter: vi.fn(),
  where: vi.fn(),
}));

vi.mock('firebase/storage', () => ({
  deleteObject: vi.fn(async () => undefined),
  ref: vi.fn((_s, p) => p),
  uploadBytesResumable: vi.fn(),
}));

vi.mock('@shared/firestore/errorUtils', () => ({
  mapFirestoreError: (err: unknown, fallback = 'Operation failed') =>
    err instanceof Error && err.message ? err.message : fallback,
}));

vi.mock('@shared/firestore/pagination', () => ({
  BoundedCursorRegistry: class {
    clearAll() {}
  },
}));

vi.mock('@shared/utils/searchKeywords', () => ({
  extractSearchTokens: () => [],
}));

vi.mock('@shared/utils/directoryFiltering', () => ({
  filterAndSortDirectoryMembers: (m: unknown[]) => m,
}));

vi.mock('@shared/utils/urlSanitizer', () => ({
  sanitizeAvatarUrl: (u: string) => u,
  sanitizeHttpsUrl: (u: string) => u,
}));

vi.mock('@shared/data/msgiBranches', () => ({
  MSGI_BRANCHES: [],
}));

vi.mock('../../mobile/src/lib/appCheck', () => ({
  getMobileAppCheckTokenHeader: mockGetMobileAppCheckTokenHeader,
}));

import {
  BACKEND_API_TIMEOUT_MS,
  BackendApiError,
  callBackendApi,
} from '../../mobile/src/services/apiClient';
import { mobileCareerRepository } from '../../mobile/src/repositories/careerRepository';
import { mobileDirectoryRepository } from '../../mobile/src/repositories/directoryRepository';

describe('Mobile API Client & Stage 2B Repositories', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    mockEnsureMobileFirebaseApp.mockReturnValue({ name: 'mock-mobile-app' });
    mockGetVerificationApiBaseUrl.mockReturnValue('https://msgi-backend.onrender.com');
    mockGetIdToken.mockResolvedValue('mock-id-token');
    mockGetMobileAuth.mockReturnValue({
      currentUser: {
        uid: 'uid-student-1',
        getIdToken: mockGetIdToken,
      },
    });
    mockGetMobileAppCheckTokenHeader.mockResolvedValue('mock-appcheck-token');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  it('constructs URL, sends ID token + App Check headers, and unwraps { ok: true, data }', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, data: { requestId: 'req-1' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const result = await callBackendApi<{ requestId: string }>(
      '/api/v1/networking/connections/request',
      { receiverUid: 'uid-alumni-1', message: 'Hello' }
    );

    expect(result).toEqual({ requestId: 'req-1' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://msgi-backend.onrender.com/api/v1/networking/connections/request');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer mock-id-token',
      'X-Firebase-AppCheck': 'mock-appcheck-token',
    });
  });

  it('fails closed when EXPO_PUBLIC_API_BASE_URL is missing or invalid', async () => {
    mockGetVerificationApiBaseUrl.mockReturnValue('');
    await expect(
      callBackendApi('/api/v1/careers/jobs', {}, { actionLabel: 'Job creation' })
    ).rejects.toMatchObject({
      name: 'BackendApiError',
      code: 'failed-precondition',
      statusCode: 503,
    });

    mockGetVerificationApiBaseUrl.mockImplementation(() => {
      throw new Error('EXPO_PUBLIC_API_BASE_URL must use HTTPS in release builds.');
    });
    await expect(callBackendApi('/api/v1/careers/jobs', {})).rejects.toMatchObject({
      name: 'BackendApiError',
      code: 'failed-precondition',
      statusCode: 503,
      message: 'EXPO_PUBLIC_API_BASE_URL must use HTTPS in release builds.',
    });
  });

  it('rejects malformed JSON and invalid success envelopes', async () => {
    globalThis.fetch = vi.fn(async () => new Response('not-json', { status: 200 })) as unknown as typeof fetch;

    await expect(callBackendApi('/api/v1/careers/jobs', {})).rejects.toMatchObject({
      name: 'BackendApiError',
      code: 'internal',
    });

    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ ok: false }), { status: 200 })
    ) as unknown as typeof fetch;

    await expect(callBackendApi('/api/v1/careers/jobs', {})).rejects.toMatchObject({
      name: 'BackendApiError',
      code: 'internal',
    });
  });

  it('maps HTTP error status codes and backend error envelopes accurately', async () => {
    const cases: Array<{ status: number; body: unknown; expectedCode: string }> = [
      { status: 400, body: { ok: false, error: { code: 'invalid-argument', message: 'Bad input' } }, expectedCode: 'invalid-argument' },
      { status: 403, body: { ok: false, error: { code: 'permission-denied', message: 'Forbidden' } }, expectedCode: 'permission-denied' },
      { status: 404, body: { ok: false, error: { code: 'not-found', message: 'Missing' } }, expectedCode: 'not-found' },
      { status: 409, body: { ok: false, error: { code: 'already-exists', message: 'Duplicate' } }, expectedCode: 'already-exists' },
      { status: 412, body: { ok: false, error: { code: 'failed-precondition', message: 'Not ready' } }, expectedCode: 'failed-precondition' },
      { status: 429, body: null, expectedCode: 'resource-exhausted' },
      { status: 503, body: null, expectedCode: 'unavailable' },
    ];

    for (const c of cases) {
      globalThis.fetch = vi.fn(async () =>
        new Response(c.body ? JSON.stringify(c.body) : '', { status: c.status })
      ) as unknown as typeof fetch;

      await expect(callBackendApi('/api/v1/careers/jobs', {})).rejects.toMatchObject({
        name: 'BackendApiError',
        code: c.expectedCode,
        statusCode: c.status,
      });
    }
  });

  it('refreshes Firebase ID token once on 401 unauthenticated and does not retry infinitely on second 401', async () => {
    mockGetIdToken
      .mockResolvedValueOnce('stale-token')
      .mockResolvedValueOnce('fresh-token');

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ ok: false, error: { code: 'unauthenticated', message: 'Expired' } }),
          { status: 401 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true, data: { ok: true } }), { status: 200 })
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const okRes = await callBackendApi<{ ok: boolean }>('/api/v1/careers/jobs', {});
    expect(okRes).toEqual({ ok: true });
    expect(mockGetIdToken).toHaveBeenNthCalledWith(1, false);
    expect(mockGetIdToken).toHaveBeenNthCalledWith(2, true);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Second 401 after refresh must not loop
    vi.clearAllMocks();
    mockEnsureMobileFirebaseApp.mockReturnValue({ name: 'mock-mobile-app' });
    mockGetVerificationApiBaseUrl.mockReturnValue('https://msgi-backend.onrender.com');
    mockGetMobileAppCheckTokenHeader.mockResolvedValue('mock-appcheck-token');
    mockGetIdToken.mockResolvedValue('still-bad-token');

    const double401Fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ ok: false, error: { code: 'unauthenticated', message: 'Still invalid' } }),
        { status: 401 }
      )
    );
    globalThis.fetch = double401Fetch as unknown as typeof fetch;

    await expect(callBackendApi('/api/v1/careers/jobs', {})).rejects.toMatchObject({
      name: 'BackendApiError',
      code: 'unauthenticated',
      statusCode: 401,
    });
    expect(double401Fetch).toHaveBeenCalledTimes(2);
  });

  it('aborts and maps 45-second timeout to BackendApiError(deadline-exceeded)', async () => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('The operation was aborted.');
          err.name = 'AbortError';
          reject(err);
        });
      });
    }) as unknown as typeof fetch;

    const promise = callBackendApi('/api/v1/careers/jobs', {});
    const expectation = expect(promise).rejects.toMatchObject({
      name: 'BackendApiError',
      code: 'deadline-exceeded',
      statusCode: 504,
      isTimeout: true,
    });
    await vi.advanceTimersByTimeAsync(BACKEND_API_TIMEOUT_MS + 50);
    await expectation;
  });

  it('routes all 6 Careers operations and 1 Networking operation through callBackendApi and handles both resume modes', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/resume-access')) {
        return new Response(
          JSON.stringify({
            ok: true,
            data: {
              mode: 'signed_url',
              contentType: 'application/pdf',
              fileName: 'cv.pdf',
              signedUrl: 'https://storage.googleapis.com/signed-cv',
              expiresAtMs: 1_800_000_000_000,
            },
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          data: { ok: true, jobId: 'job-1', applicationId: 'app-1', requestId: 'req-1', status: 'published' },
        }),
        { status: 200 }
      );
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await mobileCareerRepository.createJob({
      title: 'Engineer',
      companyName: 'Acme',
      description: 'Build reliable TypeScript services for students.',
      responsibilities: ['Build APIs'],
      qualifications: ['B.E.'],
      requiredSkills: ['TypeScript'],
      preferredSkills: [],
      employmentType: 'full_time',
      experienceLevel: 'graduate',
      experienceMin: 0,
      experienceMax: 2,
      workMode: 'remote',
      location: 'Remote',
      salaryRange: '',
      applicationDeadlineMs: Date.now() + 86_400_000,
      applicationMethod: 'msgi_apply',
      externalApplyUrl: '',
      openings: 1,
      screeningQuestions: [],
      requireResume: true,
      recruiterContactEmail: '',
      recruiterContactNote: '',
      publishImmediately: true,
    });

    await mobileCareerRepository.transitionJobStatus('job-1', 'closed');
    await mobileCareerRepository.submitApplication('uid-student-1', {
      jobId: 'job-1',
      resumeStoragePath: 'resumes/uid-student-1/cv.pdf',
      coverLetter: 'Hi',
      screeningAnswers: [],
    });
    await mobileCareerRepository.withdrawApplication('app-1', 'No longer needed');
    await mobileCareerRepository.updateApplicationStatus({
      applicationId: 'app-1',
      targetStatus: 'shortlisted',
      employerFeedback: 'Strong fit',
    });

    const signedResume = await mobileCareerRepository.getResumeAccess('app-1');
    expect(signedResume.mode).toBe('signed_url');

    // Inline base64 resume response
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ok: true,
          data: {
            mode: 'inline_base64',
            contentType: 'application/pdf',
            fileName: 'cv.pdf',
            base64Data: 'JVBERi0xLjQ=',
            expiresAtMs: 1_800_000_000_000,
          },
        }),
        { status: 200 }
      )
    );
    const inlineResume = await mobileCareerRepository.getResumeAccess('app-1');
    expect(inlineResume.mode).toBe('inline_base64');

    const connRes = await mobileDirectoryRepository.sendConnectionRequest('uid-alumni-1', 'Hello');
    expect(connRes.requestId).toBe('req-1');

    const calledUrls = fetchMock.mock.calls.map((c) => c[0] as string);
    expect(calledUrls).toEqual([
      'https://msgi-backend.onrender.com/api/v1/careers/jobs',
      'https://msgi-backend.onrender.com/api/v1/careers/jobs/job-1/status',
      'https://msgi-backend.onrender.com/api/v1/careers/jobs/job-1/apply',
      'https://msgi-backend.onrender.com/api/v1/careers/applications/app-1/withdraw',
      'https://msgi-backend.onrender.com/api/v1/careers/applications/app-1/status',
      'https://msgi-backend.onrender.com/api/v1/careers/applications/app-1/resume-access',
      'https://msgi-backend.onrender.com/api/v1/careers/applications/app-1/resume-access',
      'https://msgi-backend.onrender.com/api/v1/networking/connections/request',
    ]);

    // Verify submitApplication stripped jobId from body (strict backend schema)
    const applyBody = JSON.parse((fetchMock.mock.calls[2][1] as RequestInit).body as string);
    expect(applyBody).not.toHaveProperty('jobId');
  });
});
