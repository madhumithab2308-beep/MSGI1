// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  approveUserVerificationSchema,
  createInitialAdminSchema,
  importInstitutionalRosterSchema,
  rejectUserVerificationSchema,
  setUserRoleSchema,
  submitInstitutionalVerificationSchema,
} from '../../functions/src/validation';
import {
  cleanupVerificationDocumentObject,
  hashRegisterNumber,
  normalizeEmail,
} from '../../functions/src/helpers';

describe('Cloud Functions v2 Validation & Helpers', () => {
  const originalPepper = process.env.ROSTER_HASH_PEPPER;

  afterEach(() => {
    if (originalPepper === undefined) {
      delete process.env.ROSTER_HASH_PEPPER;
    } else {
      process.env.ROSTER_HASH_PEPPER = originalPepper;
    }
  });

  it('validates student and alumni institutional verification payloads and rejects admin role escalation or path traversal', () => {
    expect(
      submitInstitutionalVerificationSchema.safeParse({
        requestedRole: 'student',
        fullName: 'Ananya K',
        institutionalEmail: 'ananya@msgi.edu.in',
        registerNumber: '311522104001',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
      }).success
    ).toBe(true);

    expect(
      submitInstitutionalVerificationSchema.safeParse({
        requestedRole: 'admin',
        fullName: 'Attacker',
        institutionalEmail: 'attacker@msgi.edu.in',
        registerNumber: '311522104099',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
      }).success
    ).toBe(false);

    expect(
      submitInstitutionalVerificationSchema.safeParse({
        requestedRole: 'student',
        fullName: 'Traversal Test',
        institutionalEmail: 'trav@msgi.edu.in',
        registerNumber: '311522104010',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        admissionYear: 2022,
        graduationYear: 2026,
        currentAcademicYear: 4,
        verificationDocumentPath: 'verification-documents/other/../id.pdf',
      }).success
    ).toBe(false);
  });

  it('validates admin verification, role change, initial admin bootstrap (requiring secret), and roster import schemas', () => {
    expect(approveUserVerificationSchema.safeParse({ targetUid: 'uid-123', role: 'alumni' }).success).toBe(true);
    expect(rejectUserVerificationSchema.safeParse({ targetUid: 'uid-123', reason: 'Invalid' }).success).toBe(true);
    expect(rejectUserVerificationSchema.safeParse({ targetUid: 'uid-123', reason: 'No' }).success).toBe(false);
    expect(setUserRoleSchema.safeParse({ targetUid: 'uid-123', role: 'admin' }).success).toBe(true);
    expect(
      createInitialAdminSchema.safeParse({
        fullName: 'MSGI Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
      }).success
    ).toBe(false);
    expect(
      createInitialAdminSchema.safeParse({
        fullName: 'MSGI Admin',
        branchCode: 'MSEC',
        departmentId: 'CSE',
        bootstrapSecret: 'test-bootstrap-secret-1234',
      }).success
    ).toBe(true);
    expect(
      importInstitutionalRosterSchema.safeParse({
        records: [
          {
            email: 'stu@msgi.edu.in',
            registerNumber: '311522104001',
            branchCode: 'MSEC',
            departmentId: 'CSE',
            batchId: 'MSEC-2022-2026',
            expectedRole: 'student',
            eligible: true,
          },
        ],
      }).success
    ).toBe(true);
  });

  it('normalizes emails, deterministically HMAC-hashes register numbers, and fails closed when pepper is missing', () => {
    delete process.env.ROSTER_HASH_PEPPER;
    expect(() => hashRegisterNumber('311522104001')).toThrow(
      /Server roster hashing configuration is unavailable/i
    );

    process.env.ROSTER_HASH_PEPPER = 'unit-test-strong-roster-pepper';
    expect(normalizeEmail('  User@MSGI.EDU.IN ')).toBe('user@msgi.edu.in');
    expect(hashRegisterNumber('311522104001')).toBe(hashRegisterNumber(' 311522104001 '));
    expect(hashRegisterNumber('msec100a')).toBe(hashRegisterNumber('MSEC100A'));
  });

  it('logs and returns non-fatal failure when verification document cleanup mismatches owner or storage delete fails', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const deleteMock = vi.fn().mockRejectedValue(new Error('storage backend unavailable'));

    const mismatch = await cleanupVerificationDocumentObject(
      'verification-documents/other-uid/id-proof-1.pdf',
      'target-uid',
      deleteMock
    );
    expect(mismatch).toEqual({
      deleted: false,
      skipped: true,
      error: 'ownership_mismatch',
    });
    expect(deleteMock).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      'Skipped verification document cleanup due to ownership mismatch',
      { expectedUid: 'target-uid' }
    );

    const failedDelete = await cleanupVerificationDocumentObject(
      'verification-documents/target-uid/id-proof-1.pdf',
      'target-uid',
      deleteMock
    );
    expect(failedDelete).toEqual({
      deleted: false,
      error: 'storage backend unavailable',
    });
    expect(deleteMock).toHaveBeenCalledWith('verification-documents/target-uid/id-proof-1.pdf');
    expect(warnSpy).toHaveBeenCalledWith('Verification document cleanup failed', {
      expectedUid: 'target-uid',
      error: 'storage backend unavailable',
    });

    warnSpy.mockRestore();
  });
});
