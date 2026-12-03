import * as crypto from 'node:crypto';
import * as admin from 'firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';

export type NotificationCategory =
  | 'network'
  | 'mentor'
  | 'career'
  | 'event'
  | 'community'
  | 'message'
  | 'moderation'
  | 'system';

export const MAX_NOTIFICATION_FANOUT = 25;

export interface NotificationDispatchInput {
  recipientUid: string;
  actorUid: string;
  title: string;
  message: string;
  category: NotificationCategory;
  targetTab: string;
  relatedId: string;
  dedupeKey?: string;
}

export interface NotificationPayload {
  notificationId: string;
  recipientUid: string;
  actorUid: string;
  title: string;
  message: string;
  category: NotificationCategory;
  targetTab: string;
  relatedId: string;
  unread: boolean;
  createdAt: FirebaseFirestore.FieldValue | unknown;
  dedupeKey?: string;
}

export interface NotificationTransactionWriter {
  set(
    ref: admin.firestore.DocumentReference<admin.firestore.DocumentData>,
    data: NotificationPayload
  ): unknown;
}

export interface DispatchBatchResult {
  dispatchedCount: number;
  deduplicatedCount: number;
  skippedCount: number;
  truncatedCount: number;
}

function sanitizeText(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return fallback;
  return trimmed.slice(0, maxLen);
}

export function buildDeterministicNotificationId(recipientUid: string, dedupeKey: string): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${recipientUid}:${dedupeKey}`)
    .digest('hex')
    .slice(0, 32);
  return `notif_${digest}`;
}

export function buildNotificationPayload(
  notificationId: string,
  input: NotificationDispatchInput,
  createdAt: FirebaseFirestore.FieldValue | unknown = FieldValue.serverTimestamp()
): NotificationPayload {
  const payload: NotificationPayload = {
    notificationId,
    recipientUid: sanitizeText(input.recipientUid, 128),
    actorUid: sanitizeText(input.actorUid, 128),
    title: sanitizeText(input.title, 160, 'MSGI One Notification'),
    message: sanitizeText(input.message, 400),
    category: input.category,
    targetTab: sanitizeText(input.targetTab, 64, 'dashboard'),
    relatedId: sanitizeText(input.relatedId, 160),
    unread: true,
    createdAt,
  };

  if (input.dedupeKey && input.dedupeKey.trim()) {
    payload.dedupeKey = sanitizeText(input.dedupeKey, 160);
  }

  return payload;
}

export function enqueueNotificationInTransaction(
  db: admin.firestore.Firestore,
  tx: NotificationTransactionWriter,
  input: NotificationDispatchInput,
  createdAt: FirebaseFirestore.FieldValue | unknown = FieldValue.serverTimestamp()
): string | null {
  const recipientUid = sanitizeText(input.recipientUid, 128);
  if (!recipientUid) {
    return null;
  }

  const col = db.collection('notifications');
  const notifRef =
    input.dedupeKey && input.dedupeKey.trim()
      ? col.doc(buildDeterministicNotificationId(recipientUid, input.dedupeKey.trim()))
      : col.doc();

  tx.set(notifRef, buildNotificationPayload(notifRef.id, input, createdAt));
  return notifRef.id;
}

export async function dispatchNotification(
  db: admin.firestore.Firestore,
  input: NotificationDispatchInput
): Promise<{ dispatched: boolean; deduplicated?: boolean; notificationId: string }> {
  const recipientUid = sanitizeText(input.recipientUid, 128);
  if (!recipientUid) {
    throw new Error('recipientUid is required to dispatch a notification.');
  }

  const col = db.collection('notifications');
  const dedupeKey = input.dedupeKey?.trim();

  if (dedupeKey) {
    const notificationId = buildDeterministicNotificationId(recipientUid, dedupeKey);
    const notifRef = col.doc(notificationId);
    const payload = buildNotificationPayload(notificationId, input);
    try {
      await notifRef.create(payload);
      return { dispatched: true, notificationId };
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? (err as { code?: unknown }).code
          : undefined;
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 6 || code === 'already-exists' || /already exists/i.test(msg)) {
        return { dispatched: false, deduplicated: true, notificationId };
      }
      throw err;
    }
  }

  const notifRef = col.doc();
  const payload = buildNotificationPayload(notifRef.id, input);
  await notifRef.set(payload);
  return { dispatched: true, notificationId: notifRef.id };
}

export async function dispatchNotificationsBatch(
  db: admin.firestore.Firestore,
  inputs: NotificationDispatchInput[],
  options: { maxRecipients?: number; allowSelf?: boolean } = {}
): Promise<DispatchBatchResult> {
  const maxRecipients = Math.min(
    MAX_NOTIFICATION_FANOUT,
    Math.max(1, options.maxRecipients ?? MAX_NOTIFICATION_FANOUT)
  );
  const allowSelf = options.allowSelf ?? false;

  const seenRecipients = new Set<string>();
  const uniqueEligible: NotificationDispatchInput[] = [];
  let skippedCount = 0;

  for (const item of inputs) {
    const recipientUid = sanitizeText(item.recipientUid, 128);
    const actorUid = sanitizeText(item.actorUid, 128);
    if (!recipientUid || (!allowSelf && recipientUid === actorUid)) {
      skippedCount += 1;
      continue;
    }
    const dedupeRecipientKey = item.dedupeKey?.trim()
      ? `${recipientUid}:${item.dedupeKey.trim()}`
      : recipientUid;
    if (seenRecipients.has(dedupeRecipientKey)) {
      skippedCount += 1;
      continue;
    }
    seenRecipients.add(dedupeRecipientKey);
    uniqueEligible.push(item);
  }

  const bounded = uniqueEligible.slice(0, maxRecipients);
  const truncatedCount = Math.max(0, uniqueEligible.length - bounded.length);

  let dispatchedCount = 0;
  let deduplicatedCount = 0;

  for (const item of bounded) {
    const result = await dispatchNotification(db, item);
    if (result.dispatched) {
      dispatchedCount += 1;
    } else if (result.deduplicated) {
      deduplicatedCount += 1;
    }
  }

  return {
    dispatchedCount,
    deduplicatedCount,
    skippedCount,
    truncatedCount,
  };
}
