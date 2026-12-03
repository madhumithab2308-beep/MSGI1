import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BoundedCursorRegistry,
  FirestorePageResult,
  clearAllCursorRegistries,
  mergeUniquePaginatedItems,
  sliceOverfetchedPage,
} from '../../src/services/firestore/pagination';
import { usePaginatedCollection } from '../../src/hooks/usePaginatedCollection';

interface Row {
  id: string;
  label: string;
}

function createDeferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('Phase 3.0 generic cursor pagination & usePaginatedCollection', () => {
  beforeEach(() => {
    clearAllCursorRegistries();
  });

  it('loads first page, next page, handles empty and final pages, and deduplicates overlap', async () => {
    const fetchPage = vi.fn(
      async ({ cursor }: { cursor: string | null }): Promise<FirestorePageResult<Row>> => {
        if (!cursor) {
          return {
            items: [
              { id: '1', label: 'First' },
              { id: '2', label: 'Second' },
            ],
            hasMore: true,
            nextCursor: 'cursor-2',
          };
        }
        return {
          items: [
            { id: '2', label: 'Second duplicate' },
            { id: '3', label: 'Third' },
          ],
          hasMore: false,
          nextCursor: null,
        };
      }
    );

    const { result } = renderHook(() =>
      usePaginatedCollection({
        uid: 'u1',
        filters: { branch: 'MSEC' },
        pageSize: 2,
        getId: (item) => item.id,
        fetchPage,
      })
    );

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });
    expect(result.current.items.map((x) => x.id)).toEqual(['1', '2']);
    expect(result.current.hasMore).toBe(true);

    await act(async () => {
      await result.current.loadMore();
    });
    expect(result.current.items.map((x) => x.id)).toEqual(['1', '2', '3']);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.nextCursor).toBeNull();

    // Subsequent loadMore at final page is a no-op
    await act(async () => {
      await result.current.loadMore();
    });
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('handles empty result sets cleanly', async () => {
    const fetchPage = vi.fn(async () => ({
      items: [],
      hasMore: false,
      nextCursor: null,
    }));

    const { result } = renderHook(() =>
      usePaginatedCollection({
        uid: 'u1',
        filters: {},
        getId: (r: Row) => r.id,
        fetchPage,
      })
    );

    await waitFor(() => {
      expect(result.current.isInitialLoading).toBe(false);
    });
    expect(result.current.items).toEqual([]);
    expect(result.current.hasMore).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('prevents duplicate concurrent loadMore calls while in flight', async () => {
    const page2Deferred = createDeferred<FirestorePageResult<Row>>();
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ id: '1', label: 'One' }],
        hasMore: true,
        nextCursor: 'c1',
      })
      .mockReturnValueOnce(page2Deferred.promise);

    const { result } = renderHook(() =>
      usePaginatedCollection({
        uid: 'u1',
        filters: { tab: 'all' },
        getId: (r) => r.id,
        fetchPage,
      })
    );

    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(async () => {
      const p1 = result.current.loadMore();
      const p2 = result.current.loadMore();
      page2Deferred.resolve({
        items: [{ id: '2', label: 'Two' }],
        hasMore: false,
        nextCursor: null,
      });
      await Promise.all([p1, p2]);
    });

    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(result.current.items.map((x) => x.id)).toEqual(['1', '2']);
  });

  it('discards stale responses when filters or UID change mid-flight', async () => {
    const slowOldPage = createDeferred<FirestorePageResult<Row>>();
    const fetchPage = vi.fn(async ({ filters }: { filters: { dept: string } }) => {
      if (filters.dept === 'CSE') {
        return slowOldPage.promise;
      }
      return {
        items: [{ id: 'ece-1', label: 'ECE Item' }],
        hasMore: false,
        nextCursor: null,
      };
    });

    const { result, rerender } = renderHook(
      ({ uid, dept }: { uid: string; dept: string }) =>
        usePaginatedCollection({
          uid,
          filters: { dept },
          getId: (r) => r.id,
          fetchPage,
        }),
      { initialProps: { uid: 'u1', dept: 'CSE' } }
    );

    // Filter changes before first request completes
    rerender({ uid: 'u1', dept: 'ECE' });
    await waitFor(() => expect(result.current.isInitialLoading).toBe(false));
    expect(result.current.items).toEqual([{ id: 'ece-1', label: 'ECE Item' }]);

    // Resolve stale CSE request; must NOT overwrite ECE results
    await act(async () => {
      slowOldPage.resolve({
        items: [{ id: 'cse-stale', label: 'Stale' }],
        hasMore: true,
        nextCursor: 'c-stale',
      });
    });
    expect(result.current.items).toEqual([{ id: 'ece-1', label: 'ECE Item' }]);

    // UID change triggers clean reset and reload
    rerender({ uid: 'u2', dept: 'ECE' });
    await waitFor(() => expect(fetchPage).toHaveBeenCalledTimes(3));
  });

  it('recovers from query errors via retry without losing already loaded items', async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce({
        items: [{ id: '1', label: 'One' }],
        hasMore: true,
        nextCursor: 'c1',
      })
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({
        items: [{ id: '2', label: 'Two' }],
        hasMore: false,
        nextCursor: null,
      });

    const { result } = renderHook(() =>
      usePaginatedCollection({
        uid: 'u1',
        filters: {},
        getId: (r) => r.id,
        fetchPage,
      })
    );

    await waitFor(() => expect(result.current.hasMore).toBe(true));

    await act(async () => {
      await result.current.loadMore();
    });

    expect(result.current.error).toBe('Network unavailable');
    expect(result.current.items).toEqual([{ id: '1', label: 'One' }]);
    expect(result.current.nextCursor).toBe('c1');

    await act(async () => {
      await result.current.retry();
    });

    expect(result.current.error).toBeNull();
    expect(result.current.items.map((x) => x.id)).toEqual(['1', '2']);
    expect(result.current.hasMore).toBe(false);
  });

  it('aborts in-flight fetch on unmount and avoids state updates', async () => {
    const pending = createDeferred<FirestorePageResult<Row>>();
    let observedSignal: AbortSignal | undefined;

    const fetchPage = vi.fn(async ({ signal }: { signal: AbortSignal }) => {
      observedSignal = signal;
      return pending.promise;
    });

    const { unmount } = renderHook(() =>
      usePaginatedCollection({
        uid: 'u1',
        filters: {},
        getId: (r) => r.id,
        fetchPage,
      })
    );

    expect(observedSignal?.aborted).toBe(false);
    unmount();
    expect(observedSignal?.aborted).toBe(true);

    pending.resolve({ items: [{ id: '1', label: 'Late' }], hasMore: false, nextCursor: null });
    await Promise.resolve();
  });

  it('bounds cursor cache size, scopes by UID, and slices overfetched pages accurately', () => {
    const registry = new BoundedCursorRegistry<string>(2);
    registry.set('u1', 'k1', 'cur1');
    registry.set('u1', 'k2', 'cur2');
    registry.set('u2', 'k3', 'cur3');
    expect(registry.size()).toBe(2);
    expect(registry.get('u1', 'k1')).toBeNull();
    expect(registry.get('u2', 'k3')).toBe('cur3');

    registry.clearForUid('u1');
    expect(registry.get('u1', 'k2')).toBeNull();
    expect(registry.get('u2', 'k3')).toBe('cur3');

    clearAllCursorRegistries();
    expect(registry.size()).toBe(0);

    const sliced = sliceOverfetchedPage({
      docs: [
        { id: 'a', val: 1 },
        { id: 'b', val: 2 },
        { id: 'c', val: 3 },
      ],
      pageSize: 2,
      mapDoc: (d) => d.val,
      getCursorId: (d) => d.id,
      registerCursor: (id, snap) => registry.set('u1', id, snap.id),
    });
    expect(sliced).toEqual({
      items: [1, 2],
      hasMore: true,
      nextCursor: 'b',
    });
    expect(registry.get('u1', 'b')).toBe('b');

    expect(
      mergeUniquePaginatedItems([{ id: '1' }], [{ id: '1' }, { id: '2' }], (x) => x.id)
    ).toEqual([{ id: '1' }, { id: '2' }]);
  });
});
