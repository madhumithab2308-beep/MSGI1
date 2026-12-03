import { describe, expect, it } from 'vitest';
import {
  alumniRegistrationSchema,
  institutionalVerificationFormSchema,
  loginSchema,
  resetPasswordConfirmSchema,
  rosterCsvRecordSchema,
  studentRegistrationSchema,
} from '../../shared/validation/validationSchemas';
import {
  buildProfileSearchKeywords,
  extractSearchTokens,
} from '../../shared/utils/searchKeywords';

describe('Phase 1 Zod Validation Schemas', () => {
  it('validates login credentials', () => {
    expect(loginSchema.safeParse({ email: 'student@msgi.edu.in', password: 'Secret' }).success).toBe(true);
    expect(loginSchema.safeParse({ email: 'not-an-email', password: 'Secret' }).success).toBe(false);
    expect(loginSchema.safeParse({ email: 'student@msgi.edu.in', password: '' }).success).toBe(false);
  });

  it('validates student registration payload and rejects weak passwords or invalid years', () => {
    const valid = studentRegistrationSchema.safeParse({
      fullName: 'Ananya K',
      email: 'ananya.k@msgi.edu.in',
      password: 'Password@2026',
      confirmPassword: 'Password@2026',
      registerNumber: '311522104001',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
    });
    expect(valid.success).toBe(true);

    const badYears = studentRegistrationSchema.safeParse({
      fullName: 'Ananya K',
      email: 'ananya.k@msgi.edu.in',
      password: 'Password@2026',
      confirmPassword: 'Password@2026',
      registerNumber: '311522104001',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2025,
      expectedGraduationYear: 2022,
      currentAcademicYear: 1,
    });
    expect(badYears.success).toBe(false);

    const mismatchedPassword = studentRegistrationSchema.safeParse({
      fullName: 'Ananya K',
      email: 'ananya.k@msgi.edu.in',
      password: 'Password@2026',
      confirmPassword: 'Other@Password1',
      registerNumber: '311522104001',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2022,
      expectedGraduationYear: 2026,
      currentAcademicYear: 4,
    });
    expect(mismatchedPassword.success).toBe(false);
  });

  it('validates alumni registration with optional company and job title', () => {
    const valid = alumniRegistrationSchema.safeParse({
      fullName: 'Karthik V',
      email: 'karthik.v@alumni.msgi.edu',
      password: 'Password@2026',
      confirmPassword: 'Password@2026',
      registerNumber: '311510103019',
      branchCode: 'MSEC',
      departmentId: 'Civil',
      admissionYear: 2010,
      graduationYear: 2014,
      currentCompany: '',
      currentJobTitle: '',
    });
    expect(valid.success).toBe(true);
  });

  it('rejects arbitrary admin role in institutional verification form schema', () => {
    const attemptAdmin = institutionalVerificationFormSchema.safeParse({
      requestedRole: 'admin',
      fullName: 'Attacker',
      institutionalEmail: 'attacker@msgi.edu.in',
      registerNumber: '311521104099',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      admissionYear: 2021,
      graduationYear: 2025,
    });
    expect(attemptAdmin.success).toBe(false);
  });

  it('validates password reset confirmation schema', () => {
    expect(
      resetPasswordConfirmSchema.safeParse({
        oobCode: 'valid-code-123',
        newPassword: 'Strong@Password1',
        confirmPassword: 'Strong@Password1',
      }).success
    ).toBe(true);
  });

  it('validates roster CSV rows with Zod before import', () => {
    expect(
      rosterCsvRecordSchema.safeParse({
        email: 'alum@msgi.edu.in',
        registerNumber: '311518104002',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        batchId: 'MSEC-2018-2022',
        expectedRole: 'alumni',
        eligible: true,
      }).success
    ).toBe(true);

    expect(
      rosterCsvRecordSchema.safeParse({
        email: 'bad-email',
        registerNumber: '31',
        branchCode: 'INVALID',
        departmentId: 'CSE',
        batchId: 'MSEC-2018-2022',
        expectedRole: 'admin',
      }).success
    ).toBe(false);
  });

  it('filters >=8-digit numeric PII and oversized tokens from generated searchKeywords', () => {
    const tokens = extractSearchTokens('Priya 311522104011 9876543210 CSE 2026');
    expect(tokens).toEqual(['priya', 'cse', '2026']);

    const keywords = buildProfileSearchKeywords({
      displayName: 'Priya S',
      headline: 'Contact 9876543210 or 311522104011',
      branchCode: 'MSEC',
      departmentId: 'CSE',
      skills: ['TypeScript', 'a'.repeat(55)],
    });
    expect(keywords).not.toContain('9876543210');
    expect(keywords).not.toContain('311522104011');
    expect(keywords).not.toContain('a'.repeat(55));
    expect(keywords).toContain('typescript');
  });
});
