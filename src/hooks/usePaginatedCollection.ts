import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FirestorePageResult,
  PaginationState,
  buildStableFilterKey,
  mergeUniquePaginatedItems,
} from '../services/firestore/pagination';

export interface PaginatedFetchParams<TFilters> {
  cursor: string | null;
  pageSize: number;
  filters: TFilters;
  signal: AbortSignal;
}

export interface UsePaginatedCollectionOptions<T, TFilters> {
  uid?: string | null;
  filters: TFilters;
  filterKey?: string;
  pageSize?: number;
  enabled?: boolean;
  getId: (item: T) => string;
  fetchPage: (params: PaginatedFetchParams<TFilters>) => Promise<FirestorePageResult<T>>;
  formatError?: (err: unknown) => string;
}

export interface UsePaginatedCollectionResult<T> extends PaginationState<T> {
  loadMore: () => Promise<void>;
  refresh: () => Promise<void>;
  retry: () => Promise<void>;
}

const INITIAL_STATE: PaginationState<never> = {
  items: [],
  hasMore: false,
  nextCursor: null,
  isInitialLoading: false,
  isLoadingMore: false,
  isRefreshing: false,
  error: null,
};

function defaultFormatError(err: unknown): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  return 'Unable to load records. Please try again.';
}

export function usePaginatedCollection<T, TFilters>(
  options: UsePaginatedCollectionOptions<T, TFilters>
): UsePaginatedCollectionResult<T> {
  const {
    uid = null,
    filters,
    pageSize = 20,
    enabled = true,
    getId,
    fetchPage,
    formatError = defaultFormatError,
  } = options;

  const normalizedPageSize = Math.max(1, Math.min(50, Math.floor(pageSize)));
  const resolvedFilterKey = options.filterKey ?? buildStableFilterKey(filters);
  const scopeKey = `${uid ?? '__anon__'}|${normalizedPageSize}|${resolvedFilterKey}|${enabled ? '1' : '0'}`;

  const [state, setState] = useState<PaginationState<T>>(() => ({
    ...(INITIAL_STATE as PaginationState<T>),
    isInitialLoading: enabled,
  }));

  const stateRef = useRef(state);
  const filtersRef = useRef(filters);
  const fetchPageRef = useRef(fetchPage);
  const getIdRef = useRef(getId);
  const formatErrorRef = useRef(formatError);

  const mountedRef = useRef(true);
  const generationRef = useRef(0);
  const inFlightKindRef = useRef<'initial' | 'more' | 'refresh' | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    filtersRef.current = filters;
    fetchPageRef.current = fetchPage;
    getIdRef.current = getId;
    formatErrorRef.current = formatError;
  }, [filters, fetchPage, getId, formatError]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      inFlightKindRef.current = null;
    };
  }, []);

  const executePageLoad = useCallback(
    async (mode: 'initial' | 'refresh' | 'more') => {
      if (!enabled) return;

      if (mode === 'more') {
        if (inFlightKindRef.current !== null) return;
        const current = stateRef.current;
        if (!current.hasMore || !current.nextCursor) return;
      }

      if (mode === 'initial' || mode === 'refresh') {
        abortControllerRef.current?.abort();
        generationRef.current += 1;
      }

      const requestGen = generationRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;
      inFlightKindRef.current = mode;

      const cursorToUse = mode === 'more' ? stateRef.current.nextCursor : null;

      if (mountedRef.current) {
        setState((prev) => ({
          ...prev,
          ...(mode === 'initial'
            ? {
                items: [],
                hasMore: false,
                nextCursor: null,
                isInitialLoading: true,
                isLoadingMore: false,
                isRefreshing: false,
                error: null,
              }
            : mode === 'refresh'
              ? {
                  isRefreshing: true,
                  isLoadingMore: false,
                  error: null,
                }
              : {
                  isLoadingMore: true,
                  error: null,
                }),
        }));
      }

      try {
        const result = await fetchPageRef.current({
          cursor: cursorToUse,
          pageSize: normalizedPageSize,
          filters: filtersRef.current,
          signal: controller.signal,
        });

        if (!mountedRef.current || requestGen !== generationRef.current || controller.signal.aborted) {
          return;
        }

        inFlightKindRef.current = null;
        setState((prev) => {
          const nextItems =
            mode === 'more'
              ? mergeUniquePaginatedItems(prev.items, result.items, getIdRef.current)
              : mergeUniquePaginatedItems([], result.items, getIdRef.current);

          return {
            items: nextItems,
            hasMore: result.hasMore,
            nextCursor: result.hasMore ? result.nextCursor : null,
            isInitialLoading: false,
            isLoadingMore: false,
            isRefreshing: false,
            error: null,
          };
        });
      } catch (err) {
        if (!mountedRef.current || requestGen !== generationRef.current || controller.signal.aborted) {
          return;
        }
        inFlightKindRef.current = null;
        const errorMessage = formatErrorRef.current(err);
        setState((prev) => ({
          ...prev,
          isInitialLoading: false,
          isLoadingMore: false,
          isRefreshing: false,
          error: errorMessage,
        }));
      }
    },
    [enabled, normalizedPageSize]
  );

  useEffect(() => {
    if (!enabled) {
      abortControllerRef.current?.abort();
      generationRef.current += 1;
      inFlightKindRef.current = null;
      return;
    }

    void executePageLoad('initial');
  }, [enabled, scopeKey, executePageLoad]);

  const loadMore = useCallback(async () => {
    await executePageLoad('more');
  }, [executePageLoad]);

  const refresh = useCallback(async () => {
    await executePageLoad('refresh');
  }, [executePageLoad]);

  const retry = useCallback(async () => {
    if (stateRef.current.items.length > 0 && stateRef.current.hasMore && stateRef.current.nextCursor) {
      await executePageLoad('more');
      return;
    }
    await executePageLoad('initial');
  }, [executePageLoad]);

  const publicState = enabled ? state : (INITIAL_STATE as PaginationState<T>);

  return {
    ...publicState,
    loadMore,
    refresh,
    retry,
  };
}
