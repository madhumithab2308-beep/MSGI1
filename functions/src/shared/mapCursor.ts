import * as crypto from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { findCatalogCityById } from './locationCatalog';

export const MAP_CURSOR_VERSION = 1 as const;
export const MAP_CURSOR_TTL_MS = 15 * 60 * 1000;

export interface NormalizedMapFilterScope {
  countryCode: string | null;
  regionCode: string | null;
  cityId: string | null;
  pageSize: number;
}

export interface SignedMapCursorPayload {
  v: 1;
  /** SHA-256 hex digest binding this cursor strictly to the normalized filter scope */
  fs: string;
  /** Last scanned Firestore document displayName for deterministic startAfter */
  ld: string;
  /** Last scanned Firestore document UID tie-breaker */
  lu: string;
  /** Compact validated city tally entries carried across multi-batch scans: [cityId, alumni, mentors] */
  cc: Array<[string, number, number]>;
  /** Whether the Firestore scan reached EOF and co indicates cluster-slice offset */
  eof: boolean;
  /** Next cluster slice offset once scan reached EOF */
  co: number;
  /** Expiration epoch millis */
  exp: number;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Buffer {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  return Buffer.from(padded, 'base64');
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

export function signMapCursor(payload: SignedMapCursorPayload, hmacSecret: string): string {
  if (!hmacSecret || !hmacSecret.trim()) {
    throw new HttpsError('failed-precondition', 'Server map cursor configuration is unavailable.');
  }
  const body = toBase64Url(JSON.stringify(payload));
  const sig = toBase64Url(crypto.createHmac('sha256', hmacSecret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyMapCursor(
  token: string,
  expectedFilterSignature: string,
  hmacSecret: string,
  nowMs: number = Date.now()
): SignedMapCursorPayload {
  if (!hmacSecret || !hmacSecret.trim()) {
    throw new HttpsError('failed-precondition', 'Server map cursor configuration is unavailable.');
  }

  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new HttpsError('invalid-argument', 'Malformed pagination cursor.');
  }

  const [body, providedSig] = parts;
  const expectedSig = toBase64Url(crypto.createHmac('sha256', hmacSecret).update(body).digest());

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    throw new HttpsError('invalid-argument', 'Invalid or tampered pagination cursor.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(fromBase64Url(body).toString('utf8'));
  } catch {
    throw new HttpsError('invalid-argument', 'Corrupted pagination cursor payload.');
  }

  if (typeof parsed !== 'object' || parsed === null) {
    throw new HttpsError('invalid-argument', 'Invalid pagination cursor structure.');
  }

  const candidate = parsed as Partial<SignedMapCursorPayload>;
  if (candidate.v !== MAP_CURSOR_VERSION) {
    throw new HttpsError('invalid-argument', 'Unsupported pagination cursor version.');
  }
  if (
    typeof candidate.fs !== 'string' ||
    typeof candidate.ld !== 'string' ||
    typeof candidate.lu !== 'string' ||
    typeof candidate.eof !== 'boolean' ||
    typeof candidate.co !== 'number' ||
    !Number.isInteger(candidate.co) ||
    candidate.co < 0 ||
    typeof candidate.exp !== 'number' ||
    !Number.isFinite(candidate.exp) ||
    !Array.isArray(candidate.cc)
  ) {
    throw new HttpsError('invalid-argument', 'Malformed pagination cursor state.');
  }

  if (candidate.eof === false && !candidate.lu.trim()) {
    throw new HttpsError('invalid-argument', 'Incomplete pagination cursor reference.');
  }

  if (nowMs > candidate.exp) {
    throw new HttpsError('invalid-argument', 'Pagination cursor expired. Please refresh discovery.');
  }

  if (candidate.fs !== expectedFilterSignature) {
    throw new HttpsError(
      'invalid-argument',
      'Pagination cursor does not match active geographic filters.'
    );
  }

  for (const row of candidate.cc) {
    if (
      !Array.isArray(row) ||
      row.length !== 3 ||
      typeof row[0] !== 'string' ||
      !findCatalogCityById(row[0]) ||
      typeof row[1] !== 'number' ||
      !Number.isInteger(row[1]) ||
      row[1] < 0 ||
      typeof row[2] !== 'number' ||
      !Number.isInteger(row[2]) ||
      row[2] < 0 ||
      row[2] > row[1]
    ) {
      throw new HttpsError('invalid-argument', 'Invalid aggregated state in pagination cursor.');
    }
  }

  return candidate as SignedMapCursorPayload;
}
