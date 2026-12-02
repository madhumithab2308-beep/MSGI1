import { describe, expect, it } from 'vitest';
import { parseCustomClaims } from '../../src/services/authService';
import { mapDocumentsToPortalIdentity } from '../../src/repositories/userRepository';
import {
  canAccessVerifiedPortal,
  isAdminUser,
  isAlumniUser,
  isAuthenticatedUser,
  isEmailVerifiedUser,
  isInstitutionallyVerifiedUser,
  isStudentUser,
} from '../../src/types/auth';
import {
  sanitizeAvatarUrl,
  sanitizeHttpsUrl,
  sanitizeMailtoEmail,
} from '../../src/utils/urlSanitizer';

describe('Custom Claims Parsing, URL Sanitization & RBAC Helpers', () => {
  it('parses only valid server-minted claims and rejects forged/unknown values', () => {
    const valid = parseCustomClaims({
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      isActive: true,
    });
    expect(valid).toEqual({
      role: 'admin',
      verificationStatus: 'verified',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      isActive: true,
    });

    const invalid = parseCustomClaims({
      role: 'superadmin',
      verificationStatus: 'bypassed',
      branchCode: 'UNKNOWN',
      departmentId: 123,
      isActive: 'yes',
    });
    expect(invalid).toEqual({
      role: null,
      verificationStatus: null,
      branchCode: null,
      departmentId: null,
      isActive: null,
    });
  });

  it('enforces multi-stage authentication, email verification, institutional verification, and role checks', () => {
    const unauthenticated = {
      isAuthenticated: false,
      isEmailVerified: false,
      verificationStatus: null,
      role: null,
    };
    expect(isAuthenticatedUser(unauthenticated)).toBe(false);
    expect(canAccessVerifiedPortal(unauthenticated)).toBe(false);

    const unverifiedEmail = {
      isAuthenticated: true,
      isEmailVerified: false,
      verificationStatus: 'pending' as const,
      role: 'student' as const,
    };
    expect(isAuthenticatedUser(unverifiedEmail)).toBe(true);
    expect(isEmailVerifiedUser(unverifiedEmail)).toBe(false);
    expect(canAccessVerifiedPortal(unverifiedEmail)).toBe(false);

    const pendingStudent = {
      isAuthenticated: true,
      isEmailVerified: true,
      verificationStatus: 'pending' as const,
      role: 'student' as const,
    };
    expect(isEmailVerifiedUser(pendingStudent)).toBe(true);
    expect(isInstitutionallyVerifiedUser(pendingStudent)).toBe(false);
    expect(isStudentUser(pendingStudent)).toBe(false);
    expect(canAccessVerifiedPortal(pendingStudent)).toBe(false);

    const verifiedStudent = {
      isAuthenticated: true,
      isEmailVerified: true,
      verificationStatus: 'verified' as const,
      role: 'student' as const,
    };
    expect(isStudentUser(verifiedStudent)).toBe(true);
    expect(isAlumniUser(verifiedStudent)).toBe(false);
    expect(isAdminUser(verifiedStudent)).toBe(false);
    expect(canAccessVerifiedPortal(verifiedStudent)).toBe(true);

    const verifiedAlumni = {
      isAuthenticated: true,
      isEmailVerified: true,
      verificationStatus: 'verified' as const,
      role: 'alumni' as const,
    };
    expect(isAlumniUser(verifiedAlumni)).toBe(true);
    expect(isAdminUser(verifiedAlumni)).toBe(false);

    const deactivatedAdmin = {
      isAuthenticated: true,
      isEmailVerified: true,
      verificationStatus: 'verified' as const,
      role: 'admin' as const,
      isActive: false,
    };
    expect(isAdminUser(deactivatedAdmin)).toBe(false);
    expect(canAccessVerifiedPortal(deactivatedAdmin)).toBe(false);
  });

  it('gives server custom claims precedence over Firestore document fields and fails closed when claims are absent', () => {
    const identity = mapDocumentsToPortalIdentity({
      userDoc: {
        uid: 'u1',
        email: 'u1@msgi.edu.in',
        displayName: 'Test Student',
        avatarUrl: '',
        role: 'admin',
        verificationStatus: 'pending',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2022-2026',
        isActive: true,
      },
      claims: {
        role: 'student',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        isActive: true,
      },
      studentProfile: {
        uid: 'u1',
        displayName: 'Test Student',
        headline: 'CSE Student',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2022-2026',
        admissionYear: 2022,
        expectedGraduationYear: 2026,
        currentAcademicYear: 4,
        bio: 'Learning systems',
        skills: ['React'],
        careerInterests: ['Cloud'],
        seekingMentorship: true,
        seekingInternship: true,
        avatarUrl: '',
      },
    });

    expect(identity.userRole).toBe('student');
    expect(identity.verificationStatus).toBe('verified');
    expect(identity.isDevelopmentSession).toBe(false);
    expect(identity.batchLabel).toBe('2022-2026');

    const missingClaimsIdentity = mapDocumentsToPortalIdentity({
      userDoc: {
        uid: 'u2',
        email: 'u2@msgi.edu.in',
        displayName: 'Missing Claims',
        avatarUrl: 'javascript:alert(1)',
        role: 'admin',
        verificationStatus: 'verified',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2022-2026',
        isActive: true,
      },
      claims: {
        role: null,
        verificationStatus: null,
        branchCode: null,
        departmentId: null,
        isActive: null,
      },
    });
    expect(missingClaimsIdentity.userRole).toBe('student');
    expect(missingClaimsIdentity.verificationStatus).toBe('pending');
    expect(missingClaimsIdentity.avatar.startsWith('https://ui-avatars.com/')).toBe(true);
  });

  it('sanitizes external URLs and rejects javascript:/data:/http: schemes', () => {
    expect(sanitizeHttpsUrl('https://linkedin.com/in/msgi-alum')).toBe(
      'https://linkedin.com/in/msgi-alum'
    );
    expect(sanitizeHttpsUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeHttpsUrl('http://insecure.example.com')).toBeUndefined();
    expect(sanitizeAvatarUrl('javascript:alert(1)', 'Ananya K')).toContain(
      'https://ui-avatars.com/api/'
    );
    expect(sanitizeMailtoEmail('valid@msgi.edu.in')).toBe('valid@msgi.edu.in');
    expect(sanitizeMailtoEmail('bad@msgi.edu.in\nBcc:evil@x.com')).toBeUndefined();
  });
});
