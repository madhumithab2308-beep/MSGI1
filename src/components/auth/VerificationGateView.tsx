import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { MsgiLogo } from '../common/MsgiLogo';
import { useAuth } from '../../context/AuthContext';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import { MSGI_DEPARTMENTS } from '../../services/authService';
import {
  formatValidationError,
  institutionalVerificationFormSchema,
} from '../../services/validationSchemas';
import { MsgiBranchCode } from '../../types';
import { InstitutionalVerificationPayload } from '../../types/auth';

function readDraftSubmission(uid: string): Partial<Omit<InstitutionalVerificationPayload, 'registerNumber'>> | null {
  try {
    const raw = sessionStorage.getItem(`msgi_pending_submission_${uid}`);
    if (!raw) return null;
    return JSON.parse(raw) as Partial<Omit<InstitutionalVerificationPayload, 'registerNumber'>>;
  } catch {
    return null;
  }
}

export const VerificationGateView: React.FC = () => {
  const {
    firebaseUser,
    verificationStatus,
    verificationRequest,
    isEmailVerified,
    submitInstitutionalVerification,
    getPendingRegisterDraft,
    resendEmailVerification,
    refreshClaims,
    logout,
    authError,
  } = useAuth();

  const draft = firebaseUser ? readDraftSubmission(firebaseUser.uid) : null;
  const inMemoryRegisterDraft = firebaseUser ? getPendingRegisterDraft(firebaseUser.uid) : '';

  const [requestedRole, setRequestedRole] = useState<'student' | 'alumni'>(
    verificationRequest?.requestedRole ?? draft?.requestedRole ?? 'student'
  );
  const [fullName, setFullName] = useState(
    verificationRequest?.fullName ?? draft?.fullName ?? firebaseUser?.displayName ?? ''
  );
  const [institutionalEmail, setInstitutionalEmail] = useState(
    verificationRequest?.institutionalEmail ??
      draft?.institutionalEmail ??
      firebaseUser?.email ??
      ''
  );
  const [registerNumber, setRegisterNumber] = useState(inMemoryRegisterDraft);
  const [branchCode, setBranchCode] = useState<MsgiBranchCode>(
    verificationRequest?.branchCode ?? draft?.branchCode ?? 'MSEC'
  );
  const [departmentId, setDepartmentId] = useState(
    verificationRequest?.departmentId ?? draft?.departmentId ?? 'CSE'
  );
  const [admissionYear, setAdmissionYear] = useState(
    String(verificationRequest?.admissionYear ?? draft?.admissionYear ?? 2021)
  );
  const [graduationYear, setGraduationYear] = useState(
    String(verificationRequest?.graduationYear ?? draft?.graduationYear ?? 2025)
  );
  const [currentAcademicYear, setCurrentAcademicYear] = useState(
    String(verificationRequest?.currentAcademicYear ?? draft?.currentAcademicYear ?? 4)
  );
  const [currentCompany, setCurrentCompany] = useState(
    verificationRequest?.currentCompany ?? draft?.currentCompany ?? ''
  );
  const [currentJobTitle, setCurrentJobTitle] = useState(
    verificationRequest?.currentJobTitle ?? draft?.currentJobTitle ?? ''
  );
  const [isResubmitting, setIsResubmitting] = useState(false);

  const [localError, setLocalError] = useState('');
  const [notice, setNotice] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const handleResendEmail = async () => {
    setLocalError('');
    setNotice('');
    setIsBusy(true);
    try {
      await resendEmailVerification();
      setNotice('A fresh verification link has been sent to your email address.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send verification email.');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCheckStatus = async () => {
    setLocalError('');
    setNotice('');
    setIsBusy(true);
    try {
      await refreshClaims();
    } finally {
      setIsBusy(false);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setNotice('');

    const parsed = institutionalVerificationFormSchema.safeParse({
      requestedRole,
      fullName,
      institutionalEmail,
      registerNumber,
      branchCode,
      departmentId,
      admissionYear,
      graduationYear,
      currentAcademicYear: requestedRole === 'student' ? currentAcademicYear : undefined,
      currentCompany: requestedRole === 'alumni' ? currentCompany : undefined,
      currentJobTitle: requestedRole === 'alumni' ? currentJobTitle : undefined,
    });

    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setIsBusy(true);
    try {
      await submitInstitutionalVerification(parsed.data);
      setIsResubmitting(false);
      setNotice('Institutional verification details submitted.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Verification submission failed.');
    } finally {
      setIsBusy(false);
    }
  };

  const showEmailStep = !isEmailVerified;
  const showRejectedScreen =
    isEmailVerified && verificationStatus === 'rejected' && !isResubmitting;
  const showPendingScreen =
    isEmailVerified &&
    verificationRequest !== null &&
    verificationStatus !== 'rejected' &&
    verificationStatus !== 'verified';
  const showSubmissionForm =
    isEmailVerified && (!verificationRequest || isResubmitting);

  const errorBanner = localError || authError;

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#051737] via-[#09285C] to-[#164B91] flex items-center justify-center p-4 relative overflow-hidden font-sans">
      <div className="relative z-10 w-full max-w-lg">
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden">
          <div className="p-6 bg-[#09285C] text-white text-center border-b border-[#164B91]/60">
            <div className="inline-block rounded-2xl bg-[#FAF9F6] px-5 py-3 border border-[#C6A25A]/70 shadow-xl mb-3">
              <MsgiLogo variant="full" theme="light" />
            </div>
            <h1 className="font-brand text-lg font-bold tracking-wider">Account Verification</h1>
            <p className="text-[11px] text-[#E9B52E] font-semibold mt-1 uppercase tracking-widest">
              {showEmailStep && 'Step 1: Confirm Your Email Address'}
              {showSubmissionForm && 'Step 2: Institutional Verification'}
              {showPendingScreen && 'Verification Under Admin Review'}
              {showRejectedScreen && 'Verification Requires Attention'}
            </p>
          </div>

          <div className="p-6 space-y-4">
            {notice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            {errorBanner && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorBanner}</span>
              </div>
            )}

            {/* STEP 1: EMAIL VERIFICATION */}
            {showEmailStep && (
              <div className="space-y-4 text-center">
                <div className="w-14 h-14 rounded-2xl bg-blue-50 border border-blue-200 text-[#164B91] flex items-center justify-center mx-auto">
                  <MailCheck className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900">Verify Your Email Address</h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    We sent a Firebase verification link to{' '}
                    <strong>{firebaseUser?.email}</strong>. Open the link in your inbox, then
                    continue below.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleCheckStatus}
                    className="w-full py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 text-[#E9B52E] ${isBusy ? 'animate-spin' : ''}`} />
                    <span>I&apos;ve Verified My Email — Continue</span>
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleResendEmail}
                    className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-bold text-[#164B91] cursor-pointer disabled:opacity-60"
                  >
                    Resend Verification Email
                  </button>
                </div>
              </div>
            )}

            {/* STEP 2: INSTITUTIONAL VERIFICATION SUBMISSION */}
            {showSubmissionForm && (
              <form onSubmit={handleSubmitVerification} className="space-y-3.5" noValidate>
                <div className="p-3 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs text-slate-700 leading-relaxed">
                  Confirm your MSGI institutional details. If your record matches the institutional
                  roster, access activates immediately; otherwise an MSGI administrator will review
                  your request.
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(['student', 'alumni'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRequestedRole(r)}
                      className={`py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        requestedRole === r
                          ? 'bg-[#09285C] text-white border-[#09285C]'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r === 'student' ? 'Current Student' : 'MSGI Alumnus'}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="ver-fullname"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="ver-fullname"
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ver-email"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Institutional Email
                    </label>
                    <input
                      id="ver-email"
                      type="email"
                      required
                      value={institutionalEmail}
                      onChange={(e) => setInstitutionalEmail(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="ver-regno"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Register Number
                    </label>
                    <input
                      id="ver-regno"
                      type="text"
                      required
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value)}
                      placeholder="Register number"
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ver-branch"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Branch
                    </label>
                    <select
                      id="ver-branch"
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value as MsgiBranchCode)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      {MSGI_BRANCHES.map((b) => (
                        <option key={b.code} value={b.code}>
                          {b.code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="ver-dept"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Department
                    </label>
                    <select
                      id="ver-dept"
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                    >
                      {MSGI_DEPARTMENTS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="ver-adm"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Admission Year
                    </label>
                    <input
                      id="ver-adm"
                      type="number"
                      value={admissionYear}
                      onChange={(e) => setAdmissionYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="ver-grad"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      {requestedRole === 'student' ? 'Expected Graduation' : 'Graduation Year'}
                    </label>
                    <input
                      id="ver-grad"
                      type="number"
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                  {requestedRole === 'student' && (
                    <div>
                      <label
                        htmlFor="ver-acad-year"
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        Academic Year
                      </label>
                      <select
                        id="ver-acad-year"
                        value={currentAcademicYear}
                        onChange={(e) => setCurrentAcademicYear(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      >
                        <option value="1">1st Year</option>
                        <option value="2">2nd Year</option>
                        <option value="3">3rd Year</option>
                        <option value="4">4th Year</option>
                        <option value="5">5th Year</option>
                      </select>
                    </div>
                  )}
                </div>

                {requestedRole === 'alumni' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="ver-company"
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        Current Company (Optional)
                      </label>
                      <input
                        id="ver-company"
                        type="text"
                        value={currentCompany}
                        onChange={(e) => setCurrentCompany(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="ver-title"
                        className="block text-xs font-bold text-slate-700 mb-1"
                      >
                        Job Title (Optional)
                      </label>
                      <input
                        id="ver-title"
                        type="text"
                        value={currentJobTitle}
                        onChange={(e) => setCurrentJobTitle(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isBusy}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 text-[#E9B52E]" />
                  <span>{isBusy ? 'Submitting Verification...' : 'Submit for Institutional Verification'}</span>
                </button>
              </form>
            )}

            {/* PENDING STATUS SCREEN */}
            {showPendingScreen && verificationRequest && (
              <div className="space-y-4 text-center">
                <div className="w-14 h-14 rounded-2xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center mx-auto">
                  <Clock className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900">
                    Institutional Verification Pending
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Your verification request as a{' '}
                    <strong className="uppercase">{verificationRequest.requestedRole}</strong> for{' '}
                    <strong>
                      {verificationRequest.branchCode} &bull; {verificationRequest.departmentId} (
                      {verificationRequest.batchId})
                    </strong>{' '}
                    is awaiting administrator approval.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleCheckStatus}
                  className="w-full py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 text-[#E9B52E] ${isBusy ? 'animate-spin' : ''}`} />
                  <span>Refresh Verification Status</span>
                </button>
              </div>
            )}

            {/* REJECTED STATUS SCREEN */}
            {showRejectedScreen && (
              <div className="space-y-4 text-center">
                <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center mx-auto">
                  <ShieldAlert className="w-7 h-7" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-base font-bold text-slate-900">
                    Institutional Verification Declined
                  </h2>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {verificationRequest?.rejectionReason ||
                      'Your institutional details could not be verified. Please update your details and resubmit.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsResubmitting(true)}
                  className="w-full py-2.5 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-xs font-bold cursor-pointer"
                >
                  Update &amp; Resubmit Details
                </button>
              </div>
            )}

            <div className="pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => void logout()}
                className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out ({firebaseUser?.email})</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
