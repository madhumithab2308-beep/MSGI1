export interface FirestorePageResult<T> {
  items: T[];
  hasMore: boolean;
  nextCursor: string | null;
}

export interface PaginationState<T> {
  items: T[];
  hasMore: boolean;
  nextCursor: string | null;
  isInitialLoading: boolean;
  isLoadingMore: boolean;
  isRefreshing: boolean;
  error: string | null;
}

export interface CursorRegistryEntry<TCursor> {
  cursor: TCursor;
  storedAt: number;
}

const DEFAULT_MAX_CURSORS = 100;
const registeredCursorRegistries = new Set<{ clearAll: () => void }>();

export function clearAllCursorRegistries(): void {
  for (const registry of registeredCursorRegistries) {
    try {
      registry.clearAll();
    } catch {
      // Safe best-effort teardown during session reset.
    }
  }
}

export function buildStableFilterKey(filters: unknown): string {
  if (filters === null || filters === undefined) return 'null';
  if (typeof filters !== 'object') return String(filters);
  if (Array.isArray(filters)) {
    return `[${filters.map((item) => buildStableFilterKey(item)).join(',')}]`;
  }
  const record = filters as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys
    .map((key) => `${JSON.stringify(key)}:${buildStableFilterKey(record[key])}`)
    .join(',')}}`;
}

export function mergeUniquePaginatedItems<T>(
  existing: readonly T[],
  incoming: readonly T[],
  getId: (item: T) => string
): T[] {
  const seen = new Set<string>();
  const merged: T[] = [];

  for (const item of existing) {
    const id = getId(item);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(item);
    }
  }

  for (const item of incoming) {
    const id = getId(item);
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(item);
    }
  }

  return merged;
}

export class BoundedCursorRegistry<TCursor = unknown> {
  private readonly maxEntries: number;
  private entries = new Map<string, CursorRegistryEntry<TCursor>>();

  constructor(maxEntries = DEFAULT_MAX_CURSORS) {
    this.maxEntries = Math.max(1, maxEntries);
    registeredCursorRegistries.add(this);
  }

  private static scopeKey(uid: string | null | undefined, cursorId: string): string {
    const scope = uid && uid.trim() ? uid.trim() : '__anon__';
    return `${scope}::${cursorId}`;
  }

  set(uid: string | null | undefined, cursorId: string, cursor: TCursor): void {
    const fullKey = BoundedCursorRegistry.scopeKey(uid, cursorId);
    if (this.entries.has(fullKey)) {
      this.entries.delete(fullKey);
    }
    this.entries.set(fullKey, {
      cursor,
      storedAt: Date.now(),
    });
    while (this.entries.size > this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      this.entries.delete(oldestKey);
    }
  }

  get(uid: string | null | undefined, cursorId: string): TCursor | null {
    const fullKey = BoundedCursorRegistry.scopeKey(uid, cursorId);
    const entry = this.entries.get(fullKey);
    if (!entry) return null;
    // Refresh LRU ordering.
    this.entries.delete(fullKey);
    this.entries.set(fullKey, entry);
    return entry.cursor;
  }

  clearForUid(uid: string | null | undefined): void {
    const prefix = `${uid && uid.trim() ? uid.trim() : '__anon__'}::`;
    for (const key of this.entries.keys()) {
      if (key.startsWith(prefix)) {
        this.entries.delete(key);
      }
    }
  }

  clearAll(): void {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }
}

export function sliceOverfetchedPage<TSnapshot, TItem>(params: {
  docs: readonly TSnapshot[];
  pageSize: number;
  mapDoc: (docSnap: TSnapshot) => TItem;
  getCursorId: (docSnap: TSnapshot) => string;
  registerCursor?: (cursorId: string, docSnap: TSnapshot) => void;
}): FirestorePageResult<TItem> {
  const safeLimit = Math.max(1, Math.min(50, Math.floor(params.pageSize)));
  const hasMore = params.docs.length > safeLimit;
  const pageDocs = params.docs.slice(0, safeLimit);
  const items = pageDocs.map((docSnap) => params.mapDoc(docSnap));

  let nextCursor: string | null = null;
  if (hasMore && pageDocs.length > 0) {
    const lastDoc = pageDocs[pageDocs.length - 1];
    const cursorId = params.getCursorId(lastDoc);
    params.registerCursor?.(cursorId, lastDoc);
    nextCursor = cursorId;
  }

  return {
    items,
    hasMore,
    nextCursor,
  };
}
