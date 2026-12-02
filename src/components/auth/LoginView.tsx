import React, { useEffect, useState } from 'react';
import {
  Lock,
  User,
  ArrowRight,
  ShieldCheck,
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  ArrowLeft,
  CheckCircle2,
  MailCheck,
  Clock,
  GraduationCap,
  BadgeCheck,
  RefreshCw,
  Mail,
} from 'lucide-react';
import { MsgiLogo } from '../common/MsgiLogo';
import {
  AlumniVerificationChallenge,
  AuthorizedUser,
  AuthSession,
  MSGI_DEPARTMENTS,
  PasswordResetChallenge,
  completePasswordReset,
  completeSecondVerification,
  createPasswordResetChallenge,
  getLockoutRemainingSeconds,
  refreshAlumniChallengeOtp,
  validatePasswordStrength,
  verifyPrimaryCredentials,
} from '../../services/authService';

interface LoginViewProps {
  onLoginSuccess: (user: AuthorizedUser, session: AuthSession) => void;
  sessionNotice?: string | null;
}

type AuthMode = 'login' | 'alumni-verify' | 'forgot-request' | 'forgot-verify';

export const LoginView: React.FC<LoginViewProps> = ({ onLoginSuccess, sessionNotice }) => {
  const [mode, setMode] = useState<AuthMode>('login');

  // Step 1: Primary credentials state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [lockoutSeconds, setLockoutSeconds] = useState<number>(() => getLockoutRemainingSeconds());

  // Step 2: College alumni identity verification state
  const [alumniChallenge, setAlumniChallenge] = useState<AlumniVerificationChallenge | null>(null);
  const [studentEmail, setStudentEmail] = useState('');
  const [graduationYear, setGraduationYear] = useState('');
  const [department, setDepartment] = useState('');
  const [alumniOtpCode, setAlumniOtpCode] = useState('');
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(0);
  const [showDemoRecordHint, setShowDemoRecordHint] = useState(false);

  // Forgot password state
  const [resetIdentifier, setResetIdentifier] = useState('');
  const [resetChallenge, setResetChallenge] = useState<PasswordResetChallenge | null>(null);
  const [verificationCode, setVerificationCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);

  // Tick down Step-1 brute-force lockout timer
  useEffect(() => {
    if (lockoutSeconds <= 0) return;
    const timer = window.setInterval(() => {
      const remaining = getLockoutRemainingSeconds();
      setLockoutSeconds(remaining);
      if (remaining === 0) {
        setError('');
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [lockoutSeconds]);

  // Tick down Step-2 OTP expiry timer
  useEffect(() => {
    if (mode !== 'alumni-verify' || !alumniChallenge) return;
    const updateRemaining = () => {
      const secs = Math.max(0, Math.ceil((alumniChallenge.otpExpiresAt - Date.now()) / 1000));
      setOtpSecondsLeft(secs);
    };
    updateRemaining();
    const timer = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(timer);
  }, [mode, alumniChallenge]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const currentLockout = getLockoutRemainingSeconds();
    if (currentLockout > 0) {
      setLockoutSeconds(currentLockout);
      setError(`Too many failed sign-in attempts. Please wait ${currentLockout}s before trying again.`);
      return;
    }

    setIsLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 350));
      const result = await verifyPrimaryCredentials(username, password, rememberMe);

      if (result.ok && result.challenge) {
        setPassword('');
        setAlumniChallenge(result.challenge);
        setStudentEmail('');
        setGraduationYear('');
        setDepartment('');
        setAlumniOtpCode('');
        setShowDemoRecordHint(false);
        setMode('alumni-verify');
      } else {
        if (result.lockoutSeconds && result.lockoutSeconds > 0) {
          setLockoutSeconds(result.lockoutSeconds);
        }
        setError(result.errorMessage || 'Authentication failed. Please check your credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSecondVerificationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alumniChallenge) return;
    setError('');
    setSuccessMsg('');

    setIsLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 300));
      const res = await completeSecondVerification(alumniChallenge, {
        studentEmail,
        graduationYear,
        department,
        otpCode: alumniOtpCode,
      });

      if (res.ok && res.user && res.session) {
        onLoginSuccess(res.user, res.session);
        return;
      }

      if (res.shouldResetToLogin) {
        setAlumniChallenge(null);
        setMode('login');
        setError(res.errorMessage || 'Verification failed. Please sign in again.');
        return;
      }

      if (res.updatedChallenge) {
        setAlumniChallenge(res.updatedChallenge);
      }
      setError(res.errorMessage || 'Alumni verification failed.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResendAlumniOtp = () => {
    if (!alumniChallenge) return;
    const refreshed = refreshAlumniChallengeOtp(alumniChallenge);
    setAlumniChallenge(refreshed);
    setAlumniOtpCode('');
    setError('');
    setSuccessMsg('A new 6-digit institutional verification code has been generated.');
  };

  const handleRequestReset = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const cleanId = resetIdentifier.trim();
    if (!cleanId) {
      setError('Please enter your registered alumni username or MSGI email address.');
      return;
    }

    const res = createPasswordResetChallenge(cleanId);
    if (!res.ok || !res.challenge) {
      setError(res.errorMessage || 'Unable to verify alumni account.');
      return;
    }

    setResetChallenge(res.challenge);
    setVerificationCode('');
    setNewPassword('');
    setConfirmPassword('');
    setMode('forgot-verify');
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!resetChallenge) return;

    setIsLoading(true);
    try {
      const res = await completePasswordReset(
        resetChallenge,
        verificationCode,
        newPassword,
        confirmPassword
      );
      if (!res.ok) {
        setError(res.errorMessage || 'Password reset failed.');
        return;
      }

      setSuccessMsg('Password updated securely. Sign in with your new credentials.');
      setUsername(resetChallenge.username);
      setPassword('');
      setResetChallenge(null);
      setMode('login');
    } finally {
      setIsLoading(false);
    }
  };

  const switchMode = (nextMode: AuthMode) => {
    setError('');
    setSuccessMsg('');
    if (nextMode === 'login') {
      setAlumniChallenge(null);
    }
    setMode(nextMode);
  };

  const passwordStrength = validatePasswordStrength(newPassword);
  const isTwoStepFlow = mode === 'login' || mode === 'alumni-verify';

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#051737] via-[#09285C] to-[#164B91] flex items-center justify-center p-4 relative overflow-hidden font-sans">
      {/* Decorative ambient background glows */}
      <div className="absolute top-0 right-0 w-[500px] h-[500px] bg-[#E9B52E]/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-[450px] h-[450px] bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

      {/* Grid pattern overlay */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,#ffffff08_1px,transparent_1px),linear-gradient(to_bottom,#ffffff08_1px,transparent_1px)] bg-[size:32px_32px] pointer-events-none" />

      <div className="relative z-10 w-full max-w-md">
        <div className="bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden">
          {/* Card Header Banner */}
          <div className="p-7 pb-5 bg-[#09285C] text-white text-center relative border-b border-[#164B91]/60">
            <div className="inline-block rounded-2xl bg-[#FAF9F6] px-6 py-4 border border-[#C6A25A]/70 shadow-xl mb-3">
              <MsgiLogo variant="full" theme="light" />
            </div>

            <h1 className="font-brand text-xl font-bold tracking-wider text-white">
              MSGI One
            </h1>
            <p className="text-[11px] text-[#E9B52E] font-semibold mt-1 tracking-widest uppercase">
              {mode === 'alumni-verify'
                ? 'Step 2: College Alumni Verification'
                : mode === 'login'
                  ? '2-Step Verified Alumni Portal'
                  : 'Alumni Password Recovery'}
            </p>

            {/* 2-Step Verification Stepper */}
            {isTwoStepFlow && (
              <div className="mt-4 flex items-center justify-center gap-2 text-[11px] font-semibold">
                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${
                    mode === 'alumni-verify'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                      : 'bg-[#E9B52E]/20 text-[#E9B52E] border-[#E9B52E]/40'
                  }`}
                >
                  {mode === 'alumni-verify' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : (
                    <span className="w-4 h-4 rounded-full bg-[#E9B52E] text-[#09285C] text-[10px] font-bold flex items-center justify-center">
                      1
                    </span>
                  )}
                  <span>Account Login</span>
                </div>

                <span className="w-4 h-[1px] bg-white/25" />

                <div
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full border ${
                    mode === 'alumni-verify'
                      ? 'bg-[#E9B52E]/20 text-[#E9B52E] border-[#E9B52E]/40'
                      : 'bg-white/5 text-blue-200/70 border-white/15'
                  }`}
                >
                  <span
                    className={`w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center ${
                      mode === 'alumni-verify'
                        ? 'bg-[#E9B52E] text-[#09285C]'
                        : 'bg-white/15 text-blue-100'
                    }`}
                  >
                    2
                  </span>
                  <span>Alumni Check</span>
                </div>
              </div>
            )}
          </div>

          {/* Auth Body */}
          <div className="p-7 pt-6">
            {/* Session Expiration / Logout Notice */}
            {sessionNotice && mode === 'login' && !error && !successMsg && (
              <div className="mb-4 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-start gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{sessionNotice}</span>
              </div>
            )}

            {/* Success Banner */}
            {successMsg && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <span>{successMsg}</span>
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {/* STEP 1: PRIMARY ACCOUNT LOGIN */}
            {mode === 'login' && (
              <form onSubmit={handleLoginSubmit} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="login-username"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Username or Alumni Email
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="e.g. madhu or name@alumni.msgi.edu"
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
                        setResetIdentifier(username);
                        switchMode('forgot-request');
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
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (error) setError('');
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
                    <span>Keep me signed in (8h)</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    {rememberMe ? 'Persistent session' : 'Tab session'}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isLoading || lockoutSeconds > 0}
                  className="w-full mt-2 py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 active:scale-98 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>
                    {lockoutSeconds > 0
                      ? `Locked (${lockoutSeconds}s)`
                      : isLoading
                        ? 'Verifying Credentials...'
                        : 'Continue to Alumni Verification'}
                  </span>
                  {!isLoading && lockoutSeconds === 0 && (
                    <ArrowRight className="w-4 h-4 text-[#E9B52E]" />
                  )}
                </button>
              </form>
            )}

            {/* STEP 2: COLLEGE ALUMNI IDENTITY & OTP VERIFICATION */}
            {mode === 'alumni-verify' && alumniChallenge && (
              <form onSubmit={handleSecondVerificationSubmit} className="space-y-4" noValidate>
                {/* Verified Account Identity Strip */}
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3">
                  <img
                    src={alumniChallenge.user.avatar}
                    alt={alumniChallenge.user.name}
                    className="w-10 h-10 rounded-xl object-cover border border-[#C6A25A]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold text-slate-900 truncate">
                        {alumniChallenge.user.name}
                      </p>
                      <BadgeCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Confirm your MSGI college record &amp; email OTP to enter
                    </p>
                  </div>
                </div>

                {/* MSGI Student Email Address */}
                <div>
                  <label
                    htmlFor="verify-student-email"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    MSGI Student Email Address
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="verify-student-email"
                      type="email"
                      required
                      value={studentEmail}
                      onChange={(e) => {
                        setStudentEmail(e.target.value);
                        if (error) setError('');
                      }}
                      placeholder="e.g. madhu.mitha@alumni.msgi.edu"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                    />
                  </div>
                </div>

                {/* Batch Year & Department */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="verify-year"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Graduation Year
                    </label>
                    <div className="relative">
                      <GraduationCap className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="verify-year"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        value={graduationYear}
                        onChange={(e) => {
                          setGraduationYear(e.target.value.replace(/\D/g, ''));
                          if (error) setError('');
                        }}
                        placeholder="e.g. 2019"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="verify-dept"
                      className="block text-xs font-bold text-slate-700 mb-1.5"
                    >
                      Department
                    </label>
                    <select
                      id="verify-dept"
                      required
                      value={department}
                      onChange={(e) => {
                        setDepartment(e.target.value);
                        if (error) setError('');
                      }}
                      className="w-full px-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                    >
                      <option value="">Select Dept</option>
                      {MSGI_DEPARTMENTS.map((dept) => (
                        <option key={dept} value={dept}>
                          {dept}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Institutional Email OTP Verification */}
                <div className="p-3.5 rounded-2xl bg-blue-50/80 border border-blue-200 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-[#09285C]">
                      <MailCheck className="w-4 h-4 text-[#164B91]" />
                      Institutional Email OTP
                    </span>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {otpSecondsLeft > 0 ? `Expires in ${otpSecondsLeft}s` : 'Expired'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    Sent to <strong>{alumniChallenge.maskedEmail}</strong>. Preview code:{' '}
                    <code className="bg-white px-2 py-0.5 rounded border border-blue-200 font-bold tracking-widest text-[#09285C]">
                      {alumniChallenge.otpCode}
                    </code>
                  </p>
                  <div className="flex items-center gap-2">
                    <input
                      id="verify-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={alumniOtpCode}
                      onChange={(e) => {
                        setAlumniOtpCode(e.target.value.replace(/\D/g, ''));
                        if (error) setError('');
                      }}
                      placeholder="Enter 6-digit OTP"
                      className="flex-1 px-3.5 py-2 text-sm tracking-widest font-mono bg-white border border-blue-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleResendAlumniOtp}
                      className="px-3 py-2 rounded-xl bg-white border border-blue-200 text-xs font-bold text-[#164B91] hover:bg-blue-100/60 flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Resend</span>
                    </button>
                  </div>
                </div>

                {/* Collapsible Demo College Record Hint for testing madhu */}
                {alumniChallenge.user.username === 'madhu' && (
                  <div className="text-center">
                    <button
                      type="button"
                      onClick={() => setShowDemoRecordHint(!showDemoRecordHint)}
                      className="text-[11px] font-semibold text-[#164B91] hover:underline cursor-pointer"
                    >
                      {showDemoRecordHint
                        ? 'Hide demo college record'
                        : 'Need demo MSGI record details?'}
                    </button>
                    {showDemoRecordHint && (
                      <div className="mt-1.5 p-2 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                        Student Email: <code className="font-bold">madhu.mitha@alumni.msgi.edu</code> &bull; Year:{' '}
                        <code className="font-bold">2019</code> &bull; Dept:{' '}
                        <code className="font-bold">ECE</code>
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <ShieldCheck className="w-4 h-4 text-[#E9B52E]" />
                  <span>
                    {isLoading ? 'Verifying Alumni Record...' : 'Verify & Enter Alumni Portal'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Use Different Account</span>
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 1 */}
            {mode === 'forgot-request' && (
              <form onSubmit={handleRequestReset} className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs text-slate-600 leading-relaxed">
                  Enter your registered MSGI alumni username or institutional email. Only verified,
                  authorized alumni accounts can reset their password.
                </div>

                <div>
                  <label
                    htmlFor="reset-identifier"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    Registered Username or Alumni Email
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="reset-identifier"
                      type="text"
                      required
                      value={resetIdentifier}
                      onChange={(e) => setResetIdentifier(e.target.value)}
                      placeholder="e.g. madhu or madhu.mitha@alumni.msgi.edu"
                      className="w-full pl-10 pr-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] transition-all text-slate-900"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 text-[#E9B52E]" />
                  <span>Send Verification Code</span>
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

            {/* FORGOT PASSWORD — STEP 2 */}
            {mode === 'forgot-verify' && resetChallenge && (
              <form onSubmit={handleCompleteReset} className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-blue-50 border border-blue-200 text-xs text-blue-950 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-[#09285C]">
                    <MailCheck className="w-4 h-4 text-[#164B91]" />
                    <span>Verification Code Dispatched</span>
                  </div>
                  <p className="text-[11px] text-slate-600">
                    A 6-digit recovery code was generated for <strong>{resetChallenge.maskedEmail}</strong>{' '}
                    (expires in 2 minutes).
                  </p>
                  <p className="text-[11px] text-[#09285C] font-semibold pt-0.5">
                    Demo Verification Code:{' '}
                    <code className="bg-white px-2 py-0.5 rounded border border-blue-200 font-bold tracking-widest">
                      {resetChallenge.code}
                    </code>
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="reset-code"
                    className="block text-xs font-bold text-slate-700 mb-1.5"
                  >
                    6-Digit Verification Code
                  </label>
                  <input
                    id="reset-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 6-digit code"
                    className="w-full px-4 py-2.5 text-sm tracking-widest font-mono bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                  />
                </div>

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
                      className="w-full pl-10 pr-10 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="mt-2 grid grid-cols-2 gap-1 text-[11px]">
                    {[
                      { ok: passwordStrength.minLength, label: '8+ characters' },
                      { ok: passwordStrength.hasUpper, label: 'Uppercase letter' },
                      { ok: passwordStrength.hasLower, label: 'Lowercase letter' },
                      { ok: passwordStrength.hasNumber, label: 'Number (0-9)' },
                      { ok: passwordStrength.hasSpecial, label: 'Special character' },
                    ].map((rule) => (
                      <div
                        key={rule.label}
                        className={`flex items-center gap-1 ${
                          rule.ok ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{rule.label}</span>
                      </div>
                    ))}
                  </div>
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
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter new password"
                    className="w-full px-4 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#164B91]/20 focus:border-[#164B91] text-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-3 rounded-xl bg-[#09285C] hover:bg-[#164B91] text-white text-sm font-bold shadow-lg shadow-[#09285C]/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <span>{isLoading ? 'Updating Password...' : 'Reset Password & Continue'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="w-full py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Cancel</span>
                </button>
              </form>
            )}

            <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-[11px] text-slate-500 text-center">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>2-Step MSGI Alumni Verification • Protected Session</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
