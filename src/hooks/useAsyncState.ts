import { useCallback, useState } from 'react';

export interface AsyncState<T> {
  data: T;
  isLoading: boolean;
  error: string | null;
}

/**
 * Reusable async state wrapper prepared for Phase 1 Firestore & Cloud Functions calls.
 */
export function useAsyncState<T>(initialData: T) {
  const [data, setData] = useState<T>(initialData);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (task: () => Promise<T>): Promise<T | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await task();
      setData(result);
      return result;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'An unexpected error occurred.';
      setError(message);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  return { data, setData, isLoading, error, setError, run };
}
