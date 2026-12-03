export function mapFirestoreError(error: unknown, fallback = 'Operation could not be completed.'): string {
  if (typeof error === 'object' && error !== null) {
    const errObj = error as { code?: unknown; message?: unknown };
    const code = typeof errObj.code === 'string' ? errObj.code : '';
    const message = typeof errObj.message === 'string' ? errObj.message : '';

    if (code.includes('permission-denied')) {
      return 'Access denied. Ensure your account is verified, active, and authorized for this action.';
    }
    if (code.includes('unauthenticated')) {
      return 'Your session has expired. Please sign in again to continue.';
    }
    if (code.includes('already-exists')) {
      return message || 'A request or record already exists for this action.';
    }
    if (code.includes('failed-precondition')) {
      return message || 'Required conditions or indexes are not yet satisfied for this operation.';
    }
    if (code.includes('resource-exhausted')) {
      return message || 'Too many requests right now. Please wait a moment and try again.';
    }
    if (code.includes('not-found')) {
      return message || 'The requested record could not be found.';
    }
    if (code.includes('unavailable') || code.includes('network-request-failed')) {
      return 'Network connection error. Please check your connection and retry.';
    }
    if (message) {
      return message;
    }
  }

  return error instanceof Error && error.message ? error.message : fallback;
}
