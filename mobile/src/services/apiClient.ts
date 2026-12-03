import {
  ensureMobileFirebaseApp,
  getMobileAuth,
  getVerificationApiBaseUrl,
} from '../lib/firebase';
import { getMobileAppCheckTokenHeader } from '../lib/appCheck';

export const BACKEND_API_TIMEOUT_MS = 45_000;

export interface BackendApiSuccessEnvelope<TResult> {
  ok: true;
  data: TResult;
}

export interface BackendApiErrorEnvelope {
  ok: false;
  error?: {
    code?: unknown;
    message?: unknown;
  };
}

export class BackendApiError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly isTimeout: boolean;

  constructor(code: string, message: string, statusCode = 500, isTimeout = false) {
    super(message);
    this.name = 'BackendApiError';
    this.code = code;
    this.statusCode = statusCode;
    this.isTimeout = isTimeout;
  }
}

export interface BackendApiCallOptions {
  limitedUseAppCheck?: boolean;
  actionLabel?: string;
  timeoutMs?: number;
}

function mapHttpStatusToErrorCode(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'invalid-argument';
    case 401:
      return 'unauthenticated';
    case 403:
      return 'permission-denied';
    case 404:
      return 'not-found';
    case 409:
      return 'already-exists';
    case 412:
      return 'failed-precondition';
    case 429:
      return 'resource-exhausted';
    case 503:
      return 'unavailable';
    case 504:
      return 'deadline-exceeded';
    default:
      return 'internal';
  }
}

function defaultErrorMessageForStatus(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return 'The submitted request is invalid. Please check your input and try again.';
    case 401:
      return 'Your sign-in session is missing or expired. Please sign in again.';
    case 403:
      return 'You are not authorized to perform this action.';
    case 404:
      return 'The requested record could not be found.';
    case 409:
      return 'A conflicting record or request already exists.';
    case 412:
      return 'Required preconditions for this action are not satisfied.';
    case 429:
      return 'Too many requests right now. Please wait a moment and try again.';
    case 503:
      return 'The backend service is temporarily unavailable. Please try again shortly.';
    case 504:
      return 'Server took too long to respond (cold start). Please try again.';
    default:
      return `Request failed with status ${statusCode}.`;
  }
}

export function resolveBackendApiBaseUrl(actionLabel = 'This action'): string {
  let baseUrl: string;
  try {
    baseUrl = getVerificationApiBaseUrl();
  } catch (err) {
    throw new BackendApiError(
      'failed-precondition',
      err instanceof Error ? err.message : 'EXPO_PUBLIC_API_BASE_URL is invalid.',
      503
    );
  }

  if (!baseUrl) {
    throw new BackendApiError(
      'failed-precondition',
      `${actionLabel} is unavailable because EXPO_PUBLIC_API_BASE_URL is not configured for this build.`,
      503
    );
  }

  return baseUrl;
}

export async function callBackendApi<TResult>(
  path: string,
  body: Record<string, unknown> = {},
  options: BackendApiCallOptions = {}
): Promise<TResult> {
  const baseUrl = resolveBackendApiBaseUrl(options.actionLabel);
  const auth = getMobileAuth();
  if (!auth.currentUser && typeof (auth as { authStateReady?: () => Promise<void> }).authStateReady === 'function') {
    await (auth as { authStateReady: () => Promise<void> }).authStateReady();
  }
  const user = auth.currentUser;
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  if (isDev) {
    console.info('[MSGI apiClient] preflight', {
      path,
      currentUserExists: Boolean(user),
      hasUid: Boolean(user?.uid),
    });
  }
  if (!user) {
    throw new BackendApiError(
      'unauthenticated',
      'Your sign-in session is missing or expired. Please sign out and sign in again.',
      401
    );
  }

  const timeoutMs = options.timeoutMs ?? BACKEND_API_TIMEOUT_MS;
  const limitedUse = Boolean(options.limitedUseAppCheck);

  const executeFetch = async (forceRefreshToken: boolean): Promise<TResult> => {
    const app = ensureMobileFirebaseApp();
    let idToken: string;
    try {
      idToken = await user.getIdToken(forceRefreshToken);
      if (isDev) {
        console.info('[MSGI apiClient] token', {
          path,
          forceRefreshToken,
          tokenRetrieved: Boolean(idToken),
        });
      }
    } catch (tokenErr) {
      const tokenCode = String((tokenErr as { code?: unknown })?.code ?? '');
      if (isDev) {
        console.warn('[MSGI apiClient] token-failed', {
          path,
          forceRefreshToken,
          tokenRetrieved: false,
          code: tokenCode || 'unknown',
        });
      }
      throw new BackendApiError(
        'unauthenticated',
        'Your sign-in session is missing or expired. Please sign out and sign in again.',
        401
      );
    }
    const appCheckToken = await getMobileAppCheckTokenHeader(app, limitedUse);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${baseUrl}${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
          ...(appCheckToken ? { 'X-Firebase-AppCheck': appCheckToken } : {}),
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const rawText = await response.text().catch(() => '');
      let parsed: unknown = null;
      if (rawText) {
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
      }

      if (!response.ok) {
        const errEnvelope =
          parsed && typeof parsed === 'object' ? (parsed as BackendApiErrorEnvelope) : null;
        const code =
          typeof errEnvelope?.error?.code === 'string' && errEnvelope.error.code.trim()
            ? errEnvelope.error.code.trim()
            : mapHttpStatusToErrorCode(response.status);
        const message =
          typeof errEnvelope?.error?.message === 'string' && errEnvelope.error.message.trim()
            ? errEnvelope.error.message.trim()
            : defaultErrorMessageForStatus(response.status);
        if (isDev) {
          console.warn('[MSGI apiClient] http-error', {
            path,
            httpStatus: response.status,
            backendCode: code,
            backendMessage: message,
          });
        }
        throw new BackendApiError(code, message, response.status);
      }

      if (
        !parsed ||
        typeof parsed !== 'object' ||
        (parsed as { ok?: unknown }).ok !== true ||
        !('data' in parsed)
      ) {
        throw new BackendApiError(
          'internal',
          'Received an invalid response from the server. Please try again.',
          response.status || 500
        );
      }

      return (parsed as BackendApiSuccessEnvelope<TResult>).data;
    } catch (err) {
      if (err instanceof BackendApiError) {
        throw err;
      }
      if ((err as { name?: string })?.name === 'AbortError') {
        throw new BackendApiError(
          'deadline-exceeded',
          'Server took too long to respond (cold start). Please try again.',
          504,
          true
        );
      }
      throw new BackendApiError(
        'unavailable',
        'Network error communicating with the server. Please check your connection and try again.',
        503
      );
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    return await executeFetch(false);
  } catch (err) {
    if (
      err instanceof BackendApiError &&
      err.statusCode === 401 &&
      err.code === 'unauthenticated'
    ) {
      return executeFetch(true);
    }
    throw err;
  }
}
