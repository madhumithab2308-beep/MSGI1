import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  GraduationCap,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { MsgiLogo } from '../common/MsgiLogo';
import { PasswordStrengthChecklist } from './PasswordStrengthChecklist';
import { useAuth } from '../../context/AuthContext';
import { MSGI_BRANCHES } from '../../data/msgiBranches';
import {
  MSGI_DEPARTMENTS,
  confirmPasswordResetWithCode,
  mapFirebaseAuthError,
  verifyPasswordResetActionCode,
} from '../../services/authService';
import {
  alumniRegistrationSchema,
  forgotPasswordSchema,
  formatValidationError,
  loginSchema,
  resetPasswordConfirmSchema,
  studentRegistrationSchema,
} from '../../services/validationSchemas';
import { MsgiBranchCode } from '../../types';

type AuthScreenMode =
  | 'login'
  | 'register-student'
  | 'register-alumni'
  | 'forgot-password'
  | 'reset-password';

interface LoginViewProps {
  onSuccessToast?: (title: string, message: string) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({ onSuccessToast }) => {
  const {
    login,
    registerStudent,
    registerAlumni,
    sendPasswordReset,
    isConfigured,
    configError,
    authError,
    sessionNotice,
    clearAuthError,
  } = useAuth();

  const [mode, setMode] = useState<AuthScreenMode>(() => {
    if (typeof window === 'undefined') return 'login';
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'resetPassword' && params.get('oobCode')) {
      return 'reset-password';
    }
    return 'login';
  });

  const [resetOobCode] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('oobCode') || '';
  });
  const [resetEmailLabel, setResetEmailLabel] = useState<string>('');

  // Shared banner state
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Shared registration fields
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [registerNumber, setRegisterNumber] = useState('');
  const [branchCode, setBranchCode] = useState<MsgiBranchCode>('MSEC');
  const [departmentId, setDepartmentId] = useState<string>('CSE');
  const [admissionYear, setAdmissionYear] = useState('2021');
  const [graduationYear, setGraduationYear] = useState('2025');
  const [currentAcademicYear, setCurrentAcademicYear] = useState('4');
  const [currentCompany, setCurrentCompany] = useState('');
  const [currentJobTitle, setCurrentJobTitle] = useState('');

  // Forgot & Reset password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  useEffect(() => {
    if (mode !== 'reset-password' || !resetOobCode || !isConfigured) return;
    verifyPasswordResetActionCode(resetOobCode)
      .then((email) => setResetEmailLabel(email))
      .catch((err) => setLocalError(mapFirebaseAuthError(err)));
  }, [mode, resetOobCode, isConfigured]);

  const switchMode = (nextMode: AuthScreenMode) => {
    setLocalError('');
    setSuccessMsg('');
    clearAuthError();
    if (nextMode === 'register-student') {
      setAdmissionYear('2022');
      setGraduationYear('2026');
    } else if (nextMode === 'register-alumni') {
      setAdmissionYear('2015');
      setGraduationYear('2019');
    }
    setMode(nextMode);
  };

  const activeError = localError || authError;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');
    clearAuthError();

    const parsed = loginSchema.safeParse({ email: loginEmail, password: loginPassword });
    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      await login(parsed.data.email, parsed.data.password, rememberMe);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStudentRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');
    clearAuthError();

    const parsed = studentRegistrationSchema.safeParse({
      fullName,
      email: regEmail,
      password: regPassword,
      confirmPassword: regConfirmPassword,
      registerNumber,
      branchCode,
      departmentId,
      admissionYear,
      expectedGraduationYear: graduationYear,
      currentAcademicYear,
    });

    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      await registerStudent(parsed.data);
      onSuccessToast?.(
        'Account Created',
        'A verification email has been sent to your inbox.'
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Student registration failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAlumniRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');
    clearAuthError();

    const parsed = alumniRegistrationSchema.safeParse({
      fullName,
      email: regEmail,
      password: regPassword,
      confirmPassword: regConfirmPassword,
      registerNumber,
      branchCode,
      departmentId,
      admissionYear,
      graduationYear,
      currentCompany,
      currentJobTitle,
    });

    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      await registerAlumni(parsed.data);
      onSuccessToast?.(
        'Account Created',
        'A verification email has been sent to your inbox.'
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Alumni registration failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');
    clearAuthError();

    const parsed = forgotPasswordSchema.safeParse({ email: forgotEmail });
    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      await sendPasswordReset(parsed.data.email);
      setSuccessMsg(
        'If an account exists for that email address, Firebase has sent a password reset link.'
      );
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');

    const parsed = resetPasswordConfirmSchema.safeParse({
      oobCode: resetOobCode,
      newPassword,
      confirmPassword: confirmNewPassword,
    });

    if (!parsed.success) {
      setLocalError(formatValidationError(parsed.error));
      return;
    }

    setIsSubmitting(true);
    try {
      await confirmPasswordResetWithCode(parsed.data.oobCode, parsed.data.newPassword);
      setSuccessMsg('Password updated successfully. You can now sign in with your new password.');
      setMode('login');
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch (err) {
      setLocalError(mapFirebaseAuthError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const isWideForm = mode === 'register-student' || mode === 'register-alumni';

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#051737] via-[#09285C] to-[#164B91] flex items-center justify-center p-4 relative overflow-hidden font-sans">
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-[#E9B52E]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[450px] h-[450px] bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none" />

      <div className={`relative z-10 w-full ${isWideForm ? 'max-w-xl' : 'max-w-md'}`}>
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden">
          <div className="p-7 pb-5 bg-[#09285C] text-white text-center relative border-b border-[#164B91]/60">
            <div className="inline-block rounded-2xl bg-[#FAF9F6] px-6 py-4 border border-[#C6A25A]/70 shadow-xl mb-3">
              <MsgiLogo variant="full" theme="light" />
            </div>

            <h1 className="font-brand text-xl font-bold tracking-wider text-white">MSGI One</h1>
            <p className="text-[11px] text-[#E9B52E] font-semibold mt-1 tracking-widest uppercase">
              {mode === 'login' && 'Verified Student & Alumni Portal'}
              {mode === 'register-student' && 'Student Onboarding & Registration'}
              {mode === 'register-alumni' && 'Alumni Onboarding & Registration'}
              {mode === 'forgot-password' && 'Password Recovery'}
              {mode === 'reset-password' && 'Set New Password'}
            </p>
          </div>

          <div className="p-7 pt-6">
            {!isConfigured && configError && (
              <div
                role="alert"
                className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs leading-relaxed flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Firebase Configuration Required</p>
                  <p className="mt-0.5">{configError}</p>
                </div>
              </div>
            )}

            {sessionNotice && mode === 'login' && !activeError && !successMsg && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-start gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {successMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {activeError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{activeError}</span>
              </div>
            )}

            {/* LOGIN FORM */}
            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={loginEmail}
                      onChange={(e) => {
                        setLoginEmail(e.target.value);
                        if (localError) setLocalError('');
                      }}
                      placeholder="name@msgi.edu.in"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] transition-all text-slate-900"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="login-password"
                      className="block text-xs font-bold text-slate-700"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(loginEmail);
                        switchMode('forgot-password');
                      }}
                      className="text-xs font-semibold text-[#164B91] hover:text-[#09285C] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>

                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={loginPassword}
                      onChange={(e) => {
                        setLoginPassword(e.target.value);
                        if (localError) setLocalError('');
                      }}
                      placeholder="Enter your password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] transition-all text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-600 pt-1">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 text-[#164B91] focus:ring-[#164B91]"
                    />
                    <span>Keep me signed in</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {rememberMe ? 'Persistent session' : 'Tab session'}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !isConfigured}
                  className="w-full mt-2 py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>{isSubmitting ? 'Signing In...' : 'Sign In to MSGI One'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4 text-[#E9B52E]" />}
                </button>

                <div className="pt-4 border-t border-slate-100 space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 text-center">
                    New to MSGI One? Create an Account
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => switchMode('register-student')}
                      className="py-2.5 px-3 rounded-xl border border-slate-200 hover:border-[#164B91] hover:bg-blue-50/50 text-xs font-bold text-[#09285C] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <GraduationCap className="w-4 h-4 text-[#164B91]" />
                      <span>Student Sign Up</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => switchMode('register-alumni')}
                      className="py-2.5 px-3 rounded-xl border border-slate-200 hover:border-[#E9B52E] hover:bg-amber-50/50 text-xs font-bold text-[#09285C] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-4 h-4 text-[#A68346]" />
                      <span>Alumni Sign Up</span>
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* STUDENT REGISTRATION FORM */}
            {mode === 'register-student' && (
              <form onSubmit={handleStudentRegisterSubmit} className="space-y-3.5" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="student-fullname"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="student-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="student-email"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Personal or Institutional Email
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="student-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="student@msgi.edu.in"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="student-regno"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Student Register No.
                    </label>
                    <input
                      id="student-regno"
                      type="text"
                      required
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value)}
                      placeholder="Register number"
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-branch"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      College Branch
                    </label>
                    <select
                      id="student-branch"
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value as MsgiBranchCode)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    >
                      {MSGI_BRANCHES.map((branch) => (
                        <option key={branch.code} value={branch.code}>
                          {branch.code}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="student-dept"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Department
                    </label>
                    <select
                      id="student-dept"
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    >
                      {MSGI_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="student-adm-year"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Admission Year
                    </label>
                    <input
                      id="student-adm-year"
                      type="number"
                      min={2015}
                      max={2035}
                      required
                      value={admissionYear}
                      onChange={(e) => setAdmissionYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-grad-year"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Expected Graduation
                    </label>
                    <input
                      id="student-grad-year"
                      type="number"
                      min={2019}
                      max={2040}
                      required
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-curr-year"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Academic Year
                    </label>
                    <select
                      id="student-curr-year"
                      value={currentAcademicYear}
                      onChange={(e) => setCurrentAcademicYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    >
                      <option value="1">1st Year</option>
                      <option value="2">2nd Year</option>
                      <option value="3">3rd Year</option>
                      <option value="4">4th Year</option>
                      <option value="5">5th Year</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="student-password"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Password
                    </label>
                    <input
                      id="student-password"
                      type="password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create strong password"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="student-confirm-password"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="student-confirm-password"
                      type="password"
                      required
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>
                </div>

                <PasswordStrengthChecklist password={regPassword} />

                <button
                  type="submit"
                  disabled={isSubmitting || !isConfigured}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>{isSubmitting ? 'Creating Student Account...' : 'Create Student Account'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4 text-[#E9B52E]" />}
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            )}

            {/* ALUMNI REGISTRATION FORM */}
            {mode === 'register-alumni' && (
              <form onSubmit={handleAlumniRegisterSubmit} className="space-y-3.5" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="alumni-fullname"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="alumni-fullname"
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Full name"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-email"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Email Address
                    </label>
                    <div className="relative">
                      <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="alumni-email"
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="alumni@domain.com"
                        className="w-full pl-9 pr-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor="alumni-regno"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Register / Grad ID
                    </label>
                    <input
                      id="alumni-regno"
                      type="text"
                      required
                      value={registerNumber}
                      onChange={(e) => setRegisterNumber(e.target.value)}
                      placeholder="Register or Grad ID"
                      className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-branch"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      College Branch
                    </label>
                    <select
                      id="alumni-branch"
                      value={branchCode}
                      onChange={(e) => setBranchCode(e.target.value as MsgiBranchCode)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    >
                      {MSGI_BRANCHES.map((branch) => (
                        <option key={branch.code} value={branch.code}>
                          {branch.code}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-dept"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Department
                    </label>
                    <select
                      id="alumni-dept"
                      value={departmentId}
                      onChange={(e) => setDepartmentId(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    >
                      {MSGI_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label
                      htmlFor="alumni-adm-year"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Admission Year
                    </label>
                    <input
                      id="alumni-adm-year"
                      type="number"
                      min={1947}
                      max={2030}
                      required
                      value={admissionYear}
                      onChange={(e) => setAdmissionYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-grad-year"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Graduation Year
                    </label>
                    <input
                      id="alumni-grad-year"
                      type="number"
                      min={1950}
                      max={2035}
                      required
                      value={graduationYear}
                      onChange={(e) => setGraduationYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-company"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Company (Optional)
                    </label>
                    <div className="relative">
                      <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="alumni-company"
                        type="text"
                        value={currentCompany}
                        onChange={(e) => setCurrentCompany(e.target.value)}
                        placeholder="Company"
                        className="w-full pl-8 pr-2 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-title"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Job Title (Optional)
                    </label>
                    <div className="relative">
                      <Briefcase className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="alumni-title"
                        type="text"
                        value={currentJobTitle}
                        onChange={(e) => setCurrentJobTitle(e.target.value)}
                        placeholder="Role"
                        className="w-full pl-8 pr-2 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="alumni-password"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Password
                    </label>
                    <input
                      id="alumni-password"
                      type="password"
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Create strong password"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="alumni-confirm-password"
                      className="block text-xs font-bold text-slate-700 mb-1"
                    >
                      Confirm Password
                    </label>
                    <input
                      id="alumni-confirm-password"
                      type="password"
                      required
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                  </div>
                </div>

                <PasswordStrengthChecklist password={regPassword} />

                <button
                  type="submit"
                  disabled={isSubmitting || !isConfigured}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>{isSubmitting ? 'Creating Alumni Account...' : 'Create Alumni Account'}</span>
                  {!isSubmitting && <ArrowRight className="w-4 h-4 text-[#E9B52E]" />}
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD */}
            {mode === 'forgot-password' && (
              <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 leading-relaxed">
                  Enter the email address associated with your MSGI One account. Firebase Auth will
                  send a secure password reset link to your inbox.
                </div>

                <div>
                  <label
                    htmlFor="forgot-email"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Registered Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="forgot-email"
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="name@msgi.edu.in"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !isConfigured}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <KeyRound className="w-4 h-4 text-[#E9B52E]" />
                  <span>{isSubmitting ? 'Sending Reset Link...' : 'Send Password Reset Email'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            )}

            {/* PASSWORD RESET CONFIRMATION (FROM FIREBASE EMAIL LINK) */}
            {mode === 'reset-password' && (
              <form onSubmit={handleResetConfirmSubmit} className="space-y-4" noValidate>
                {resetEmailLabel && (
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-[#09285C] font-semibold">
                    Resetting password for <strong>{resetEmailLabel}</strong>
                  </div>
                )}

                <div>
                  <label
                    htmlFor="reset-new-password"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    New Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reset-new-password"
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Create a strong password"
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <PasswordStrengthChecklist password={newPassword} />
                </div>

                <div>
                  <label
                    htmlFor="reset-confirm-password"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="reset-confirm-password"
                    type="password"
                    required
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting || !isConfigured}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>{isSubmitting ? 'Updating Password...' : 'Reset Password'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Sign In</span>
                </button>
              </form>
            )}

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-500 text-center">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Firebase Authenticated &bull; Server-Verified MSGI Portal</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
