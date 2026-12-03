import * as crypto from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { findCatalogCityById } from './locationCatalog';

export const MAP_CURSOR_VERSION = 1 as const;
export const MAP_CURSOR_TTL_MS = 15 * 60 * 1000;
export const OPAQUE_CURSOR_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,128}$/;

export interface NormalizedMapFilterScope {
  countryCode: string | null;
  regionCode: string | null;
  cityId: string | null;
  pageSize: number;
}

export interface CompactCityTallyRow {
  cityId: string;
  alumniCount: number;
  mentorCount: number;
}

export interface OpaqueMapCursorRecord {
  v: 1;
  tokenId: string;
  ownerUid: string;
  /** SHA-256 hex digest binding this cursor strictly to the normalized filter scope */
  fs: string;
  pageSize: number;
  /** Last scanned Firestore document displayName for deterministic startAfter */
  ld: string;
  /** Last scanned Firestore document UID tie-breaker */
  lu: string;
  /** Accumulated city totals stored strictly server-side */
  cc: CompactCityTallyRow[];
  /** Whether the Firestore scan reached EOF and co tracks cluster-slice offset */
  eof: boolean;
  /** Next cluster slice offset once scan reached EOF */
  co: number;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface DiscoveryCursorStore {
  get: (tokenId: string) => Promise<OpaqueMapCursorRecord | null>;
  save: (record: OpaqueMapCursorRecord) => Promise<void>;
  delete: (tokenId: string) => Promise<void>;
}

/**
 * Generates a cryptographically random 256-bit URL-safe opaque token ID.
 * Contains zero UID, location, filter, count, timestamp, or serialized state.
 */
export function generateOpaqueCursorToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function computeDiscoveryFilterSignature(scope: NormalizedMapFilterScope): string {
  const canonical = JSON.stringify([
    scope.countryCode ?? '',
    scope.regionCode ?? '',
    scope.cityId ?? '',
    scope.pageSize,
  ]);
  return crypto.createHash('sha256').update(canonical).digest('hex').slice(0, 32);
}

export function validateOpaqueCursorTokenFormat(token: string): string {
  const trimmed = token.trim();
  if (!OPAQUE_CURSOR_TOKEN_REGEX.test(trimmed)) {
    throw new HttpsError('invalid-argument', 'Malformed pagination cursor.');
  }
  return trimmed;
}

export function validateServerCursorRecord(params: {
  record: OpaqueMapCursorRecord | null;
  tokenId: string;
  callerUid: string;
  expectedFilterSignature: string;
  expectedPageSize: number;
  nowMs?: number;
}): OpaqueMapCursorRecord {
  const { record, tokenId, callerUid, expectedFilterSignature, expectedPageSize } = params;
  const nowMs = params.nowMs ?? Date.now();

  if (!record) {
    throw new HttpsError('invalid-argument', 'Invalid, expired, or unknown pagination cursor.');
  }

  if (record.v !== MAP_CURSOR_VERSION) {
    throw new HttpsError('invalid-argument', 'Unsupported pagination cursor version.');
  }

  if (typeof record.tokenId !== 'string' || record.tokenId !== tokenId) {
    throw new HttpsError('invalid-argument', 'Corrupted pagination cursor reference.');
  }

  if (typeof record.ownerUid !== 'string' || !record.ownerUid.trim()) {
    throw new HttpsError('invalid-argument', 'Corrupted pagination cursor ownership.');
  }

  if (record.ownerUid !== callerUid) {
    throw new HttpsError(
      'permission-denied',
      'Pagination cursor does not belong to the authenticated caller.'
    );
  }

  if (
    typeof record.fs !== 'string' ||
    typeof record.pageSize !== 'number' ||
    !Number.isInteger(record.pageSize) ||
    typeof record.ld !== 'string' ||
    typeof record.lu !== 'string' ||
    typeof record.eof !== 'boolean' ||
    typeof record.co !== 'number' ||
    !Number.isInteger(record.co) ||
    record.co < 0 ||
    typeof record.createdAtMs !== 'number' ||
    !Number.isFinite(record.createdAtMs) ||
    typeof record.expiresAtMs !== 'number' ||
    !Number.isFinite(record.expiresAtMs) ||
    !Array.isArray(record.cc)
  ) {
    throw new HttpsError('invalid-argument', 'Corrupted pagination cursor state.');
  }

  if (record.eof === false && !record.lu.trim()) {
    throw new HttpsError('invalid-argument', 'Incomplete pagination cursor boundary.');
  }

  if (nowMs > record.expiresAtMs) {
    throw new HttpsError('invalid-argument', 'Pagination cursor expired. Please refresh discovery.');
  }

  if (record.pageSize !== expectedPageSize || record.fs !== expectedFilterSignature) {
    throw new HttpsError(
      'invalid-argument',
      'Pagination cursor does not match active geographic filters.'
    );
  }

  for (const row of record.cc) {
    if (
      !row ||
      typeof row !== 'object' ||
      typeof row.cityId !== 'string' ||
      !findCatalogCityById(row.cityId) ||
      typeof row.alumniCount !== 'number' ||
      !Number.isInteger(row.alumniCount) ||
      row.alumniCount < 0 ||
      typeof row.mentorCount !== 'number' ||
      !Number.isInteger(row.mentorCount) ||
      row.mentorCount < 0 ||
      row.mentorCount > row.alumniCount
    ) {
      throw new HttpsError('invalid-argument', 'Invalid aggregated state in pagination cursor.');
    }
  }

  return record;
}
