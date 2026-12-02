import { onSnapshot, Query, QueryDocumentSnapshot, Unsubscribe } from 'firebase/firestore';
import { mapFirestoreError } from './errorUtils';

interface ListenerEntry<T> {
  unsubscribe: Unsubscribe | null;
  subscribers: Set<{
    onData: (items: T[]) => void;
    onError: (message: string) => void;
  }>;
  latestItems: T[] | null;
  lastError: string | null;
}

/**
 * Ref-counted real-time listener hub that guarantees at most one active Firestore
 * `onSnapshot` per key (e.g., `connections:uid`) and unsubscribes on final unmount.
 */
export class FirestoreSubscriptionHub<T> {
  private readonly entries = new Map<string, ListenerEntry<T>>();

  subscribe(
    key: string,
    queryFactory: () => Promise<Query>,
    mapper: (docSnap: QueryDocumentSnapshot) => T,
    onData: (items: T[]) => void,
    onError: (message: string) => void,
    fallbackErrorMessage: string
  ): () => void {
    let entry = this.entries.get(key);
    const subscriber = { onData, onError };

    if (!entry) {
      entry = {
        unsubscribe: null,
        subscribers: new Set([subscriber]),
        latestItems: null,
        lastError: null,
      };
      this.entries.set(key, entry);

      let cancelled = false;
      void queryFactory()
        .then((q) => {
          const current = this.entries.get(key);
          if (cancelled || !current || current.subscribers.size === 0) {
            return;
          }
          current.unsubscribe = onSnapshot(
            q,
            (snapshot) => {
              const items = snapshot.docs.map(mapper);
              current.latestItems = items;
              current.lastError = null;
              for (const sub of current.subscribers) {
                sub.onData(items);
              }
            },
            (err) => {
              const msg = mapFirestoreError(err, fallbackErrorMessage);
              current.lastError = msg;
              for (const sub of current.subscribers) {
                sub.onError(msg);
              }
            }
          );
        })
        .catch((err) => {
          const msg = mapFirestoreError(err, fallbackErrorMessage);
          const current = this.entries.get(key);
          if (!current) return;
          current.lastError = msg;
          for (const sub of current.subscribers) {
            sub.onError(msg);
          }
        });

      return () => {
        cancelled = true;
        const current = this.entries.get(key);
        if (!current) return;
        current.subscribers.delete(subscriber);
        if (current.subscribers.size === 0) {
          current.unsubscribe?.();
          this.entries.delete(key);
        }
      };
    }

    entry.subscribers.add(subscriber);
    if (entry.latestItems !== null) {
      onData(entry.latestItems);
    } else if (entry.lastError) {
      onError(entry.lastError);
    }

    return () => {
      const current = this.entries.get(key);
      if (!current) return;
      current.subscribers.delete(subscriber);
      if (current.subscribers.size === 0) {
        current.unsubscribe?.();
        this.entries.delete(key);
      }
    };
  }
}
