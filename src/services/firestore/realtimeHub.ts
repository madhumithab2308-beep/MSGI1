import { onSnapshot, Query, QueryDocumentSnapshot, Unsubscribe } from 'firebase/firestore';
import { mapFirestoreError } from './errorUtils';

interface ListenerEntry<T> {
  unsubscribe: Unsubscribe | null;
  subscribers: Set<{
    onData: (items: T[]) => void;
    onError: (message: string) => void;
  }>;
  latestItems: T[] | null;
}

const registeredHubs = new Set<FirestoreSubscriptionHub<unknown>>();

/**
 * Ref-counted real-time listener hub that guarantees at most one active Firestore
 * `onSnapshot` per key (e.g., `connections:uid`) and unsubscribes on final unmount.
 * Failed listeners evict their entry so subsequent subscribers can establish a fresh stream.
 */
export class FirestoreSubscriptionHub<T> {
  private readonly entries = new Map<string, ListenerEntry<T>>();

  constructor() {
    registeredHubs.add(this as unknown as FirestoreSubscriptionHub<unknown>);
  }

  clearAll(): void {
    const activeEntries = Array.from(this.entries.entries());
    this.entries.clear();
    for (const [, entry] of activeEntries) {
      entry.subscribers.clear();
      try {
        entry.unsubscribe?.();
      } catch {
        // Ensure listener teardown failures cannot break sign-out cleanup.
      }
      entry.unsubscribe = null;
    }
  }

  subscribe(
    key: string,
    queryFactory: () => Promise<Query>,
    mapper: (docSnap: QueryDocumentSnapshot) => T,
    onData: (items: T[]) => void,
    onError: (message: string) => void,
    fallbackErrorMessage: string
  ): () => void {
    const subscriber = { onData, onError };
    let entry = this.entries.get(key);

    if (!entry) {
      const createdEntry: ListenerEntry<T> = {
        unsubscribe: null,
        subscribers: new Set([subscriber]),
        latestItems: null,
      };
      entry = createdEntry;
      this.entries.set(key, createdEntry);

      const teardownFailedEntry = (err: unknown) => {
        if (this.entries.get(key) !== createdEntry) {
          return;
        }
        const activeSubs = Array.from(createdEntry.subscribers);
        createdEntry.subscribers.clear();
        createdEntry.unsubscribe?.();
        createdEntry.unsubscribe = null;
        this.entries.delete(key);

        const msg = mapFirestoreError(err, fallbackErrorMessage);
        for (const sub of activeSubs) {
          sub.onError(msg);
        }
      };

      void queryFactory()
        .then((q) => {
          if (this.entries.get(key) !== createdEntry || createdEntry.subscribers.size === 0) {
            return;
          }
          createdEntry.unsubscribe = onSnapshot(
            q,
            (snapshot) => {
              if (this.entries.get(key) !== createdEntry) {
                return;
              }
              const items = snapshot.docs.map(mapper);
              createdEntry.latestItems = items;
              for (const sub of createdEntry.subscribers) {
                sub.onData(items);
              }
            },
            (err) => {
              teardownFailedEntry(err);
            }
          );
        })
        .catch((err) => {
          teardownFailedEntry(err);
        });
    } else {
      entry.subscribers.add(subscriber);
      if (entry.latestItems !== null) {
        onData(entry.latestItems);
      }
    }

    const boundEntry = entry;
    return () => {
      if (this.entries.get(key) !== boundEntry) {
        return;
      }
      boundEntry.subscribers.delete(subscriber);
      if (boundEntry.subscribers.size === 0) {
        this.entries.delete(key);
        try {
          boundEntry.unsubscribe?.();
        } catch {
          // Ignore teardown errors during unmount/logout.
        }
        boundEntry.unsubscribe = null;
      }
    };
  }
}

export function clearAllRealtimeSubscriptions(): void {
  for (const hub of registeredHubs) {
    try {
      hub.clearAll();
    } catch {
      // Keep session cleanup resilient even if a hub throws.
    }
  }
}
