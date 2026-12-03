import { beforeEach, describe, expect, it, vi } from 'vitest';

const snapMocks = vi.hoisted(() => ({
  onSnapshotMock: vi.fn(),
}));

vi.mock('firebase/firestore', () => ({
  onSnapshot: snapMocks.onSnapshotMock,
}));

import { FirestoreSubscriptionHub, clearAllRealtimeSubscriptions } from '../../src/services/firestore/realtimeHub';

describe('FirestoreSubscriptionHub error recovery and ref-counting', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('clears failed listener entry on onSnapshot error so subsequent subscribers can recover', async () => {
    const hub = new FirestoreSubscriptionHub<{ id: string }>();
    const unsub1 = vi.fn();
    const unsub2 = vi.fn();

    let capturedOnError1: ((err: unknown) => void) | null = null;
    let capturedOnNext2: ((snap: { docs: Array<{ id: string }> }) => void) | null = null;

    snapMocks.onSnapshotMock
      .mockImplementationOnce((_q, _onNext, onError) => {
        capturedOnError1 = onError;
        return unsub1;
      })
      .mockImplementationOnce((_q, onNext) => {
        capturedOnNext2 = onNext;
        return unsub2;
      });

    const onData1 = vi.fn();
    const onError1 = vi.fn();
    const detach1 = hub.subscribe(
      'notif:u1',
      async () => ({}) as never,
      (docSnap) => ({ id: docSnap.id }),
      onData1,
      onError1,
      'Failed to load stream.'
    );

    await vi.waitFor(() => {
      expect(snapMocks.onSnapshotMock).toHaveBeenCalledTimes(1);
    });

    // Simulate listener error
    capturedOnError1?.({ code: 'unavailable', message: 'Temporary outage' });
    expect(onError1).toHaveBeenCalledTimes(1);
    expect(unsub1).toHaveBeenCalledTimes(1);

    // Subsequent subscriber must attach a fresh onSnapshot instead of receiving a stale cached error
    const onData2 = vi.fn();
    const onError2 = vi.fn();
    const detach2 = hub.subscribe(
      'notif:u1',
      async () => ({}) as never,
      (docSnap) => ({ id: docSnap.id }),
      onData2,
      onError2,
      'Failed to load stream.'
    );

    await vi.waitFor(() => {
      expect(snapMocks.onSnapshotMock).toHaveBeenCalledTimes(2);
    });
    expect(onError2).not.toHaveBeenCalled();

    capturedOnNext2?.({ docs: [{ id: 'n-1' }] });
    expect(onData2).toHaveBeenCalledWith([{ id: 'n-1' }]);

    detach1();
    expect(unsub2).not.toHaveBeenCalled();
    detach2();
    expect(unsub2).toHaveBeenCalledTimes(1);
  });

  it('evicts failed entry when queryFactory rejects and attaches cleanly on retry', async () => {
    const hub = new FirestoreSubscriptionHub<{ id: string }>();
    const unsub = vi.fn();

    snapMocks.onSnapshotMock.mockImplementationOnce((_q, onNext) => {
      onNext({ docs: [{ id: 'c-1' }] });
      return unsub;
    });

    const onError1 = vi.fn();
    hub.subscribe(
      'conn:u1',
      async () => {
        throw new Error('Network unavailable');
      },
      (docSnap) => ({ id: docSnap.id }),
      vi.fn(),
      onError1,
      'Unable to stream connections.'
    );

    await vi.waitFor(() => {
      expect(onError1).toHaveBeenCalledTimes(1);
    });

    const onData2 = vi.fn();
    const onError2 = vi.fn();
    const detach2 = hub.subscribe(
      'conn:u1',
      async () => ({}) as never,
      (docSnap) => ({ id: docSnap.id }),
      onData2,
      onError2,
      'Unable to stream connections.'
    );

    await vi.waitFor(() => {
      expect(onData2).toHaveBeenCalledWith([{ id: 'c-1' }]);
    });
    expect(onError2).not.toHaveBeenCalled();
    detach2();
    expect(unsub).toHaveBeenCalledTimes(1);
  });

  it('keeps attaching onSnapshot when an earlier subscriber detaches during async query setup while another remains', async () => {
    const hub = new FirestoreSubscriptionHub<{ id: string }>();
    const unsub = vi.fn();
    let resolveQuery!: (q: never) => void;
    const deferredQuery = new Promise<never>((resolve) => {
      resolveQuery = resolve;
    });

    snapMocks.onSnapshotMock.mockImplementationOnce((_q, onNext) => {
      onNext({ docs: [{ id: 'm-1' }] });
      return unsub;
    });

    const onData1 = vi.fn();
    const onData2 = vi.fn();
    const detach1 = hub.subscribe(
      'mentor:u1',
      () => deferredQuery,
      (docSnap) => ({ id: docSnap.id }),
      onData1,
      vi.fn(),
      'Stream failed'
    );
    const detach2 = hub.subscribe(
      'mentor:u1',
      () => deferredQuery,
      (docSnap) => ({ id: docSnap.id }),
      onData2,
      vi.fn(),
      'Stream failed'
    );

    // Sub 1 unsubscribes before queryFactory resolves, Sub 2 remains active
    detach1();
    resolveQuery({} as never);

    await vi.waitFor(() => {
      expect(snapMocks.onSnapshotMock).toHaveBeenCalledTimes(1);
      expect(onData2).toHaveBeenCalledWith([{ id: 'm-1' }]);
    });
    expect(onData1).not.toHaveBeenCalled();

    detach2();
    expect(unsub).toHaveBeenCalledTimes(1);
  });

  it('clearAll safely unsubscribes active listeners, cancels pending async queries, and tolerates teardown throws', async () => {
    const hub = new FirestoreSubscriptionHub<{ id: string }>();
    const unsubThrowing = vi.fn(() => {
      throw new Error('Unsubscribe throw');
    });
    let resolvePending!: (q: never) => void;
    const pendingQuery = new Promise<never>((resolve) => {
      resolvePending = resolve;
    });

    snapMocks.onSnapshotMock.mockImplementationOnce((_q, onNext) => {
      onNext({ docs: [{ id: 'x-1' }] });
      return unsubThrowing;
    });

    const onDataActive = vi.fn();
    const onDataPending = vi.fn();
    hub.subscribe(
      'active:u1',
      async () => ({}) as never,
      (d) => ({ id: d.id }),
      onDataActive,
      vi.fn(),
      'err'
    );
    hub.subscribe(
      'pending:u1',
      () => pendingQuery,
      (d) => ({ id: d.id }),
      onDataPending,
      vi.fn(),
      'err'
    );

    await vi.waitFor(() => {
      expect(onDataActive).toHaveBeenCalledWith([{ id: 'x-1' }]);
    });

    // Global clear must not throw even if an unsub callback throws, and is idempotent
    expect(() => clearAllRealtimeSubscriptions()).not.toThrow();
    expect(() => hub.clearAll()).not.toThrow();
    expect(unsubThrowing).toHaveBeenCalledTimes(1);

    // Resolving pending async query after clearAll must NOT attach onSnapshot
    resolvePending({} as never);
    await new Promise((r) => setTimeout(r, 20));
    expect(snapMocks.onSnapshotMock).toHaveBeenCalledTimes(1);
    expect(onDataPending).not.toHaveBeenCalled();
  });
});
