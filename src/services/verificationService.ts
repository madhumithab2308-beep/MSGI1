import { getFirebaseFunctions } from '../config/firebase';
import { InstitutionalVerificationPayload } from '../types/auth';
import { MsgiBranchCode, UserRole, VerificationStatus } from '../types';

export interface SubmitVerificationResult {
  ok: boolean;
  verificationStatus: VerificationStatus;
  role: 'student' | 'alumni';
  autoVerified: boolean;
}

export interface RosterImportRecord {
  email: string;
  registerNumber: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  batchId: string;
  expectedRole: 'student' | 'alumni';
  eligible: boolean;
}

async function callCloudFunction<TInput, TResult>(name: string, payload: TInput): Promise<TResult> {
  const [{ httpsCallable }, functions] = await Promise.all([
    import('firebase/functions'),
    getFirebaseFunctions(),
  ]);
  const callable = httpsCallable<TInput, TResult>(functions, name);
  const response = await callable(payload);
  return response.data;
}

export async function submitInstitutionalVerification(
  payload: InstitutionalVerificationPayload
): Promise<SubmitVerificationResult> {
  return callCloudFunction<InstitutionalVerificationPayload, SubmitVerificationResult>(
    'submitInstitutionalVerification',
    payload
  );
}

export async function approveUserVerification(params: {
  targetUid: string;
  role?: 'student' | 'alumni';
  note?: string;
}): Promise<{ ok: boolean; uid: string; role: UserRole; verificationStatus: VerificationStatus }> {
  return callCloudFunction('approveUserVerification', params);
}

export async function rejectUserVerification(params: {
  targetUid: string;
  reason: string;
}): Promise<{ ok: boolean; uid: string; verificationStatus: VerificationStatus }> {
  return callCloudFunction('rejectUserVerification', params);
}

export async function setUserRole(params: {
  targetUid: string;
  role: UserRole;
}): Promise<{ ok: boolean; uid: string; role: UserRole }> {
  return callCloudFunction('setUserRole', params);
}

export async function setUserActiveStatus(params: {
  targetUid: string;
  isActive: boolean;
  reason?: string;
}): Promise<{ ok: boolean; uid: string; isActive: boolean }> {
  return callCloudFunction('setUserActiveStatus', params);
}

export async function createInitialAdmin(params: {
  fullName: string;
  branchCode: MsgiBranchCode;
  departmentId: string;
  bootstrapSecret: string;
}): Promise<{ ok: boolean; uid: string; role: 'admin'; verificationStatus: 'verified' }> {
  return callCloudFunction('createInitialAdmin', params);
}

export async function importInstitutionalRoster(
  records: RosterImportRecord[]
): Promise<{ ok: boolean; importedCount: number }> {
  return callCloudFunction('importInstitutionalRoster', { records });
}
