import { CURRENT_USER } from '../data/mockAlumni';

export interface AuthorizedUser {
  id: string;
  username: string;
  email: string;
  name: string;
  headline: string;
  batch: number;
  department: string;
  deptShort: string;
  role: string;
  company: string;
  location: string;
  avatar: string;
  bio: string;
  salt: string;
  passwordHash: string;
  recordSalt: string;
  registerNumberHash: string;
  isAuthorized: boolean;
}

export interface AuthSession {
  sessionId: string;
  userId: string;
  username: string;
  token: string;
  issuedAt: number;
  expiresAt: number;
  lastActivityAt: number;
  rememberMe: boolean;
  alumniVerified: boolean;
  signature: string;
}

export type AuthErrorCode =
  | 'INVALID_INPUT'
  | 'USER_NOT_FOUND'
  | 'UNAUTHORIZED_ACCOUNT'
  | 'INVALID_PASSWORD'
  | 'RATE_LIMITED'
  | 'ALUMNI_RECORD_MISMATCH'
  | 'INVALID_OTP'
  | 'CHALLENGE_EXPIRED'
  | 'CHALLENGE_LOCKED'
  | 'SESSION_EXPIRED';

export interface AlumniVerificationChallenge {
  challengeId: string;
  user: AuthorizedUser;
  maskedEmail: string;
  otpCode: string;
  otpExpiresAt: number;
  challengeExpiresAt: number;
  attemptsUsed: number;
  maxAttempts: number;
  rememberMe: boolean;
}

export interface PrimaryAuthResult {
  ok: boolean;
  challenge?: AlumniVerificationChallenge;
  errorCode?: AuthErrorCode;
  errorMessage?: string;
  remainingAttempts?: number;
  lockoutSeconds?: number;
}

export interface SecondVerificationResult {
  ok: boolean;
  user?: AuthorizedUser;
  session?: AuthSession;
  updatedChallenge?: AlumniVerificationChallenge;
  errorCode?: AuthErrorCode;
  errorMessage?: string;
  remainingAttempts?: number;
  shouldResetToLogin?: boolean;
}

export interface PasswordResetChallenge {
  username: string;
  maskedEmail: string;
  code: string;
  expiresAt: number;
}

export const MSGI_DEPARTMENTS = ['CSE', 'ECE', 'EEE', 'IT', 'Mech', 'Civil'] as const;

const SESSION_STORAGE_KEY = 'msgi_one_session_v2';
const LEGACY_SESSION_KEY_V1 = 'msgi_one_session_v1';
const PASSWORD_OVERRIDES_KEY = 'msgi_one_cred_overrides_v1';
const ATTEMPTS_KEY = 'msgi_one_login_attempts_v1';
const SESSION_INTEGRITY_PEPPER = 'msgi-one-alumni-portal-session-key-2026';

export const SESSION_DURATION_REMEMBER_MS = 8 * 60 * 60 * 1000; // 8 hours
export const SESSION_DURATION_TRANSIENT_MS = 2 * 60 * 60 * 1000; // 2 hours
export const INACTIVITY_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
export const MAX_FAILED_ATTEMPTS = 5;
export const MAX_STEP2_ATTEMPTS = 3;
export const LOCKOUT_DURATION_MS = 30 * 1000; // 30 seconds
export const STEP2_CHALLENGE_TTL_MS = 5 * 60 * 1000; // 5 minutes
export const STEP2_OTP_TTL_MS = 2 * 60 * 1000; // 2 minutes

/**
 * Pre-registered & authorized MSGI alumni directory records.
 * Both password hashes and college register numbers are stored as salted SHA-256 hex digests.
 */
const AUTHORIZED_USERS: AuthorizedUser[] = [
  {
    id: CURRENT_USER.id,
    username: 'madhu',
    email: 'madhu.mitha@alumni.msgi.edu',
    name: CURRENT_USER.name,
    headline: CURRENT_USER.headline,
    batch: CURRENT_USER.batch,
    department: CURRENT_USER.department,
    deptShort: CURRENT_USER.deptShort,
    role: CURRENT_USER.role,
    company: CURRENT_USER.company,
    location: CURRENT_USER.location,
    avatar: CURRENT_USER.avatar,
    bio: CURRENT_USER.bio,
    salt: 'msgi-salt-2019-ece',
    passwordHash: '3ecb10c1651ac81cac2b03d0019627e91625c6b2ad08269b06fdbb17b767a400',
    recordSalt: 'msgi-salt-2019-ece',
    registerNumberHash: '4b425b561e5d9b57a926502e90fb0e362ece5c5dc1b63b524811242beaa64420',
    isAuthorized: true,
  },
  {
    id: 'alm-1',
    username: 'priya',
    email: 'priya.ramaswamy@alumni.msgi.edu',
    name: 'Priya Ramaswamy',
    headline: 'Staff Software Engineer @ Google Cloud | Ex-Microsoft',
    batch: 2016,
    department: 'Computer Science & Engg (CSE)',
    deptShort: 'CSE',
    role: 'Staff Software Engineer',
    company: 'Google',
    location: 'Sunnyvale, CA, USA',
    avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=300&q=80',
    bio: 'Pioneering Kubernetes orchestration at Google. Passionate about women in tech and mentoring MSGI students aiming for tier-1 tech careers.',
    salt: 'msgi-salt-2016-cse',
    passwordHash: 'd73eddb2565f84ffc0888d45e3e0ea5619068e3f7023bff5793d11c33a16da9b',
    recordSalt: 'msgi-salt-2016-cse',
    registerNumberHash: '4acf03fe5d4fc142d663f449b672be733cc5420916353fd7bfa8cd8849901a32',
    isAuthorized: true,
  },
  {
    id: 'alm-2',
    username: 'karthik',
    email: 'karthik.v@alumni.msgi.edu',
    name: 'Karthik Venkatesh',
    headline: 'Principal Infrastructure Lead @ Larsen & Toubro',
    batch: 2014,
    department: 'Civil Engineering',
    deptShort: 'Civil',
    role: 'Principal Structural Lead',
    company: 'Larsen & Toubro',
    location: 'Chennai, India',
    avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=80',
    bio: 'Overseeing metro rail structural integrity projects across Southern India. Dedicated to advancing sustainable construction technologies.',
    salt: 'msgi-salt-2014-civ',
    passwordHash: '52ac8554d1e5915279d96b7bd377f92b403cb89436b66b55c9a4e30d21dc901e',
    recordSalt: 'msgi-salt-2014-civ',
    registerNumberHash: '191592a4630603cbb25851780fd1ff913b9243916295324616a56ffa5acbd495',
    isAuthorized: true,
  },
  {
    id: 'usr-pending',
    username: 'pending.alum',
    email: 'pending@alumni.msgi.edu',
    name: 'Unverified Alumni Account',
    headline: 'Pending Verification',
    batch: 2025,
    department: 'Information Technology',
    deptShort: 'IT',
    role: 'Graduate',
    company: 'Pending',
    location: 'Chennai, India',
    avatar: '',
    bio: '',
    salt: 'msgi-salt-2025-pend',
    passwordHash: '633aec11159bdb78db473ff5b4e8fbb7418fe4f3e5ad87e8f5d6b49c9284ba3b',
    recordSalt: 'msgi-salt-2025-pend',
    registerNumberHash: '',
    isAuthorized: false,
  },
];

function purgeLegacyAuthFlags(): void {
  try {
    localStorage.removeItem('msgi_auth');
    localStorage.removeItem(LEGACY_SESSION_KEY_V1);
    sessionStorage.removeItem(LEGACY_SESSION_KEY_V1);
  } catch {
    // Ignore storage access errors
  }
}

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function generateRandomHex(byteLength: number): string {
  const arr = new Uint8Array(byteLength);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSixDigitOtp(): string {
  const randomBuffer = new Uint32Array(1);
  crypto.getRandomValues(randomBuffer);
  return String(100000 + (randomBuffer[0] % 900000));
}

interface StoredCredentialOverride {
  salt: string;
  passwordHash: string;
  updatedAt: number;
}

function getCredentialOverrides(): Record<string, StoredCredentialOverride> {
  try {
    const raw = localStorage.getItem(PASSWORD_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function saveCredentialOverride(userId: string, override: StoredCredentialOverride): void {
  const current = getCredentialOverrides();
  current[userId] = override;
  localStorage.setItem(PASSWORD_OVERRIDES_KEY, JSON.stringify(current));
}

function resolveUserCredentials(user: AuthorizedUser): AuthorizedUser {
  const override = getCredentialOverrides()[user.id];
  if (!override) return user;
  return {
    ...user,
    salt: override.salt,
    passwordHash: override.passwordHash,
  };
}

export function findRegisteredUser(identifier: string): AuthorizedUser | null {
  const normalized = identifier.trim().toLowerCase();
  if (!normalized) return null;
  const match = AUTHORIZED_USERS.find(
    (u) => u.username.toLowerCase() === normalized || u.email.toLowerCase() === normalized
  );
  return match ? resolveUserCredentials(match) : null;
}

export function getAuthorizedUserById(userId: string): AuthorizedUser | null {
  const match = AUTHORIZED_USERS.find((u) => u.id === userId && u.isAuthorized);
  return match ? resolveUserCredentials(match) : null;
}

interface AttemptState {
  count: number;
  lockedUntil: number;
}

function getAttemptState(): AttemptState {
  try {
    const raw = sessionStorage.getItem(ATTEMPTS_KEY);
    if (!raw) return { count: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<AttemptState>;
    return {
      count: typeof parsed.count === 'number' ? parsed.count : 0,
      lockedUntil: typeof parsed.lockedUntil === 'number' ? parsed.lockedUntil : 0,
    };
  } catch {
    return { count: 0, lockedUntil: 0 };
  }
}

function setAttemptState(state: AttemptState): void {
  try {
    sessionStorage.setItem(ATTEMPTS_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage write errors
  }
}

export function getLockoutRemainingSeconds(): number {
  const state = getAttemptState();
  const remainingMs = state.lockedUntil - Date.now();
  return remainingMs > 0 ? Math.ceil(remainingMs / 1000) : 0;
}

async function signSessionPayload(
  sessionId: string,
  userId: string,
  token: string,
  issuedAt: number,
  expiresAt: number,
  alumniVerified: boolean
): Promise<string> {
  return sha256Hex(
    `${sessionId}|${userId}|${token}|${issuedAt}|${expiresAt}|${alumniVerified}|${SESSION_INTEGRITY_PEPPER}`
  );
}

function persistSession(session: AuthSession): void {
  purgeLegacyAuthFlags();
  const serialized = JSON.stringify(session);
  if (session.rememberMe) {
    localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } else {
    sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    localStorage.removeItem(SESSION_STORAGE_KEY);
  }
}

function readRawSession(): AuthSession | null {
  try {
    const raw =
      sessionStorage.getItem(SESSION_STORAGE_KEY) || localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession>;
    if (
      !parsed.sessionId ||
      !parsed.userId ||
      !parsed.username ||
      !parsed.token ||
      typeof parsed.issuedAt !== 'number' ||
      typeof parsed.expiresAt !== 'number' ||
      typeof parsed.lastActivityAt !== 'number' ||
      typeof parsed.rememberMe !== 'boolean' ||
      parsed.alumniVerified !== true ||
      !parsed.signature
    ) {
      return null;
    }
    return parsed as AuthSession;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  purgeLegacyAuthFlags();
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage cleanup errors
  }
}

/**
 * Step 1 Verification: Validates username/email, authorization status, and salted SHA-256 password.
 * Does NOT create a dashboard session yet — issues a short-lived Step-2 College Alumni Challenge.
 */
export async function verifyPrimaryCredentials(
  identifier: string,
  password: string,
  rememberMe: boolean
): Promise<PrimaryAuthResult> {
  purgeLegacyAuthFlags();

  const cleanIdentifier = identifier.trim();
  const cleanPassword = password;

  if (!cleanIdentifier || !cleanPassword) {
    return {
      ok: false,
      errorCode: 'INVALID_INPUT',
      errorMessage: 'Please enter both your alumni username (or email) and password.',
    };
  }

  const lockoutSec = getLockoutRemainingSeconds();
  if (lockoutSec > 0) {
    return {
      ok: false,
      errorCode: 'RATE_LIMITED',
      lockoutSeconds: lockoutSec,
      errorMessage: `Too many failed sign-in attempts. Please wait ${lockoutSec}s before trying again.`,
    };
  }

  const user = findRegisteredUser(cleanIdentifier);
  if (!user) {
    return registerFailedAttempt(
      'USER_NOT_FOUND',
      'Unregistered username or alumni email. Only registered MSGI alumni can access this portal.'
    );
  }

  if (!user.isAuthorized) {
    return {
      ok: false,
      errorCode: 'UNAUTHORIZED_ACCOUNT',
      errorMessage:
        'Your alumni account is pending verification and is not yet authorized. Contact alumni@msgi.edu.in.',
    };
  }

  const candidateHash = await sha256Hex(`${user.salt}:${cleanPassword}`);
  if (!constantTimeEqual(candidateHash, user.passwordHash)) {
    return registerFailedAttempt(
      'INVALID_PASSWORD',
      'Incorrect password for this alumni account. Please verify your password or use Forgot Password.'
    );
  }

  // Primary credentials verified — clear Step-1 brute-force counter & issue Step-2 challenge
  setAttemptState({ count: 0, lockedUntil: 0 });

  const now = Date.now();
  const challenge: AlumniVerificationChallenge = {
    challengeId: generateRandomHex(12),
    user,
    maskedEmail: maskEmail(user.email),
    otpCode: generateSixDigitOtp(),
    otpExpiresAt: now + STEP2_OTP_TTL_MS,
    challengeExpiresAt: now + STEP2_CHALLENGE_TTL_MS,
    attemptsUsed: 0,
    maxAttempts: MAX_STEP2_ATTEMPTS,
    rememberMe,
  };

  return {
    ok: true,
    challenge,
  };
}

export function refreshAlumniChallengeOtp(
  challenge: AlumniVerificationChallenge
): AlumniVerificationChallenge {
  return {
    ...challenge,
    otpCode: generateSixDigitOtp(),
    otpExpiresAt: Date.now() + STEP2_OTP_TTL_MS,
  };
}

/**
 * Step 2 Verification: Confirms the user genuinely belongs to MSGI by verifying:
 * 1) MSGI Student Email Address (exact match against alumni record)
 * 2) Student Batch (4-year period, e.g. 2015-2019) & Department
 * 3) 6-digit Institutional Verification OTP sent to their @alumni.msgi.edu email
 */
export async function completeSecondVerification(
  challenge: AlumniVerificationChallenge,
  params: {
    studentEmail: string;
    studentBatch: string;
    department: string;
    otpCode: string;
  }
): Promise<SecondVerificationResult> {
  const now = Date.now();

  if (now > challenge.challengeExpiresAt) {
    return {
      ok: false,
      errorCode: 'CHALLENGE_EXPIRED',
      shouldResetToLogin: true,
      errorMessage: 'Verification session timed out. Please sign in again to restart verification.',
    };
  }

  const cleanEmail = params.studentEmail.trim().toLowerCase();
  const cleanBatch = params.studentBatch.trim();
  const cleanDept = params.department.trim();
  const cleanOtp = params.otpCode.trim();

  if (!cleanEmail || !cleanBatch || !cleanDept || !cleanOtp) {
    return {
      ok: false,
      updatedChallenge: challenge,
      errorCode: 'INVALID_INPUT',
      errorMessage:
        'Please enter your MSGI student email address, student batch, department, and 6-digit verification code.',
    };
  }

  const batchRange = parseFourYearBatch(cleanBatch);
  if (!batchRange) {
    return {
      ok: false,
      updatedChallenge: challenge,
      errorCode: 'INVALID_INPUT',
      errorMessage: 'Please enter your student batch as a 4-year period (e.g. 2020-2024).',
    };
  }

  const recordMatch = verifyCollegeRecord(
    challenge.user,
    cleanEmail,
    batchRange.endYear,
    cleanDept
  );

  if (!recordMatch) {
    return handleStep2Failure(
      challenge,
      'ALUMNI_RECORD_MISMATCH',
      'College alumni record mismatch. Student email address, student batch, or department does not match official MSGI records.'
    );
  }

  if (now > challenge.otpExpiresAt) {
    return {
      ok: false,
      updatedChallenge: challenge,
      errorCode: 'INVALID_OTP',
      errorMessage: 'Institutional verification code expired. Click "Resend Code" for a new 6-digit code.',
    };
  }

  if (!constantTimeEqual(cleanOtp, challenge.otpCode)) {
    return handleStep2Failure(
      challenge,
      'INVALID_OTP',
      'Invalid 6-digit institutional verification code. Please check the code sent to your MSGI email.'
    );
  }

  // Both Verification 1 & Verification 2 passed -> Issue signed session with alumniVerified = true
  const sessionId = generateRandomHex(16);
  const token = generateRandomHex(32);
  const ttl = challenge.rememberMe ? SESSION_DURATION_REMEMBER_MS : SESSION_DURATION_TRANSIENT_MS;
  const expiresAt = now + ttl;
  const alumniVerified = true;
  const signature = await signSessionPayload(
    sessionId,
    challenge.user.id,
    token,
    now,
    expiresAt,
    alumniVerified
  );

  const session: AuthSession = {
    sessionId,
    userId: challenge.user.id,
    username: challenge.user.username,
    token,
    issuedAt: now,
    expiresAt,
    lastActivityAt: now,
    rememberMe: challenge.rememberMe,
    alumniVerified,
    signature,
  };

  persistSession(session);

  return {
    ok: true,
    user: challenge.user,
    session,
  };
}

function parseFourYearBatch(batch: string): { startYear: number; endYear: number } | null {
  const match = batch.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
  if (!match) return null;
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  if (!Number.isInteger(startYear) || !Number.isInteger(endYear) || endYear - startYear !== 4) {
    return null;
  }
  return { startYear, endYear };
}

function verifyCollegeRecord(
  user: AuthorizedUser,
  studentEmail: string,
  batchEndYear: number,
  department: string
): boolean {
  if (!Number.isInteger(batchEndYear) || batchEndYear !== user.batch) {
    return false;
  }
  if (department.toLowerCase() !== user.deptShort.toLowerCase()) {
    return false;
  }
  const normalizedInputEmail = studentEmail.trim().toLowerCase();
  const normalizedUserEmail = user.email.trim().toLowerCase();
  return constantTimeEqual(normalizedInputEmail, normalizedUserEmail);
}

function handleStep2Failure(
  challenge: AlumniVerificationChallenge,
  errorCode: AuthErrorCode,
  baseMessage: string
): SecondVerificationResult {
  const nextAttempts = challenge.attemptsUsed + 1;
  const remainingAttempts = challenge.maxAttempts - nextAttempts;

  if (remainingAttempts <= 0) {
    return {
      ok: false,
      errorCode: 'CHALLENGE_LOCKED',
      remainingAttempts: 0,
      shouldResetToLogin: true,
      errorMessage:
        'Alumni verification failed 3 times. For portal security, please re-authenticate from Step 1.',
    };
  }

  const updatedChallenge: AlumniVerificationChallenge = {
    ...challenge,
    attemptsUsed: nextAttempts,
  };

  return {
    ok: false,
    updatedChallenge,
    errorCode,
    remainingAttempts,
    errorMessage: `${baseMessage} (${remainingAttempts} ${
      remainingAttempts === 1 ? 'attempt' : 'attempts'
    } remaining)`,
  };
}

function registerFailedAttempt(errorCode: AuthErrorCode, baseMessage: string): PrimaryAuthResult {
  const prev = getAttemptState();
  const nextCount = prev.lockedUntil > 0 && prev.lockedUntil <= Date.now() ? 1 : prev.count + 1;

  if (nextCount >= MAX_FAILED_ATTEMPTS) {
    const lockedUntil = Date.now() + LOCKOUT_DURATION_MS;
    setAttemptState({ count: nextCount, lockedUntil });
    const lockoutSeconds = Math.ceil(LOCKOUT_DURATION_MS / 1000);
    return {
      ok: false,
      errorCode: 'RATE_LIMITED',
      lockoutSeconds,
      remainingAttempts: 0,
      errorMessage: `Too many failed attempts. Sign-in is temporarily locked for ${lockoutSeconds} seconds.`,
    };
  }

  setAttemptState({ count: nextCount, lockedUntil: 0 });
  const remainingAttempts = MAX_FAILED_ATTEMPTS - nextCount;
  return {
    ok: false,
    errorCode,
    remainingAttempts,
    errorMessage: `${baseMessage} (${remainingAttempts} ${
      remainingAttempts === 1 ? 'attempt' : 'attempts'
    } remaining)`,
  };
}

export async function validateActiveSession(): Promise<{
  valid: boolean;
  user?: AuthorizedUser;
  session?: AuthSession;
  reason?: 'expired' | 'inactive' | 'tampered' | 'unauthorized';
}> {
  purgeLegacyAuthFlags();

  const session = readRawSession();
  if (!session) {
    return { valid: false };
  }

  const now = Date.now();
  if (now > session.expiresAt) {
    clearAuthSession();
    return { valid: false, reason: 'expired' };
  }

  if (now - session.lastActivityAt > INACTIVITY_TIMEOUT_MS) {
    clearAuthSession();
    return { valid: false, reason: 'inactive' };
  }

  const expectedSig = await signSessionPayload(
    session.sessionId,
    session.userId,
    session.token,
    session.issuedAt,
    session.expiresAt,
    session.alumniVerified
  );

  if (!constantTimeEqual(expectedSig, session.signature)) {
    clearAuthSession();
    return { valid: false, reason: 'tampered' };
  }

  const user = getAuthorizedUserById(session.userId);
  if (!user || !user.isAuthorized || user.username !== session.username || !session.alumniVerified) {
    clearAuthSession();
    return { valid: false, reason: 'unauthorized' };
  }

  return { valid: true, user, session };
}

export function touchSessionActivity(): void {
  const session = readRawSession();
  if (!session) return;
  const now = Date.now();
  if (now - session.lastActivityAt < 15 * 1000) return;
  session.lastActivityAt = now;
  persistSession(session);
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(3, local.length - visible.length))}@${domain}`;
}

export function createPasswordResetChallenge(identifier: string): {
  ok: boolean;
  challenge?: PasswordResetChallenge;
  errorMessage?: string;
} {
  const user = findRegisteredUser(identifier);
  if (!user) {
    return {
      ok: false,
      errorMessage: 'No registered alumni account matches that username or email address.',
    };
  }
  if (!user.isAuthorized) {
    return {
      ok: false,
      errorMessage:
        'This account is not authorized for self-service reset. Please contact alumni@msgi.edu.in.',
    };
  }

  return {
    ok: true,
    challenge: {
      username: user.username,
      maskedEmail: maskEmail(user.email),
      code: generateSixDigitOtp(),
      expiresAt: Date.now() + STEP2_OTP_TTL_MS,
    },
  };
}

export interface PasswordValidation {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  isValid: boolean;
}

export function validatePasswordStrength(password: string): PasswordValidation {
  const minLength = password.length >= 8;
  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasNumber = /\d/.test(password);
  const hasSpecial = /[^A-Za-z0-9]/.test(password);
  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    isValid: minLength && hasUpper && hasLower && hasNumber && hasSpecial,
  };
}

export async function completePasswordReset(
  challenge: PasswordResetChallenge,
  submittedCode: string,
  newPassword: string,
  confirmPassword: string
): Promise<{ ok: boolean; errorMessage?: string }> {
  if (Date.now() > challenge.expiresAt) {
    return {
      ok: false,
      errorMessage: 'Verification code has expired. Please request a new reset code.',
    };
  }

  if (submittedCode.trim() !== challenge.code) {
    return {
      ok: false,
      errorMessage: 'Invalid verification code. Please check the 6-digit code and try again.',
    };
  }

  const strength = validatePasswordStrength(newPassword);
  if (!strength.isValid) {
    return {
      ok: false,
      errorMessage:
        'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      ok: false,
      errorMessage: 'Passwords do not match. Please re-enter carefully.',
    };
  }

  const user = findRegisteredUser(challenge.username);
  if (!user || !user.isAuthorized) {
    return { ok: false, errorMessage: 'Unable to locate authorized alumni account.' };
  }

  const newSalt = `msgi-salt-${generateRandomHex(8)}`;
  const passwordHash = await sha256Hex(`${newSalt}:${newPassword}`);
  saveCredentialOverride(user.id, {
    salt: newSalt,
    passwordHash,
    updatedAt: Date.now(),
  });

  clearAuthSession();

  return { ok: true };
}

export { SESSION_STORAGE_KEY };
