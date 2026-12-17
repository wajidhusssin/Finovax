import { FormEvent, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Lock,
  LogIn,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  EmailVerificationPendingState,
  createQuickDemoSession,
  getAuthConfigurationStatus,
  refreshSignedInOwnerVerification,
  sendOwnerPasswordReset,
  sendOwnerVerificationEmail,
  signInOwnerWithFirebaseEmail,
  signInWithDemoCredentials,
  signOutOwnerSession,
} from '../services/authService';
import { getFirebaseConfigStatus } from '../services/firebase/firebaseConfig';
import { DemoOwnerSession } from '../types/dashboard';
import { FinovaXLogo } from '../components/FinovaXLogo';
import { ThemeToggleButton } from '../components/ThemeToggleButton';
import { ThemeMode } from '../utils/theme';

interface OwnerLoginPageProps {
  externalError?: string | null;
  externalNotice?: string | null;
  externalVerificationPending?: EmailVerificationPendingState | null;
  onClearExternalState?: () => void;
  onAuthenticated: (session: DemoOwnerSession) => void;
  onBackToSite: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

type AuthViewMode = 'login' | 'reset';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function OwnerLoginPage({
  externalError,
  externalNotice,
  externalVerificationPending,
  onClearExternalState,
  onAuthenticated,
  onBackToSite,
  theme,
  onToggleTheme,
}: OwnerLoginPageProps) {
  const [viewMode, setViewMode] = useState<AuthViewMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [localVerificationPending, setLocalVerificationPending] =
    useState<EmailVerificationPendingState | null>(null);
  const [verificationNotice, setVerificationNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [isSendingVerification, setIsSendingVerification] = useState(false);
  const [isRefreshingVerification, setIsRefreshingVerification] = useState(false);

  const [resetEmail, setResetEmail] = useState('');
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetNotice, setResetNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const authStatus = getAuthConfigurationStatus();
  const firebaseStatus = getFirebaseConfigStatus();
  const visibleError = error || externalError || '';
  const pendingVerification = localVerificationPending ?? externalVerificationPending ?? null;
  const productionMissingFirebase = !authStatus.firebaseConfigured && !authStatus.demoModeAllowed;

  const validateLoginInputs = (): string | null => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return 'Please enter your owner email address.';
    }
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      return 'Please enter a valid email address.';
    }
    if (!password) {
      return 'Please enter your password.';
    }
    if (password.length < 6) {
      return 'Password must be at least 6 characters.';
    }
    return null;
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    setError('');
    setVerificationNotice(null);
    setLocalVerificationPending(null);
    onClearExternalState?.();

    if (productionMissingFirebase) {
      setError(
        'Owner authentication is unavailable because Firebase Authentication is not configured in production.'
      );
      return;
    }

    const validationError = validateLoginInputs();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (authStatus.firebaseConfigured) {
      setIsSubmitting(true);
      try {
        const result = await signInOwnerWithFirebaseEmail(email, password, rememberMe);
        if (result.verificationPending) {
          setLocalVerificationPending(result.verificationPending);
          return;
        }
        if (!result.ok || !result.session) {
          setError(result.error || 'Authentication failed. Check your credentials and try again.');
          return;
        }
        onAuthenticated(result.session);
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!authStatus.demoModeAllowed) {
      setError('Demo Mode is disabled. Configure Firebase Authentication to sign in.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = signInWithDemoCredentials(email, password);
      if (!result.ok || !result.session) {
        setError(result.error || 'Please check your email and password.');
        return;
      }
      onAuthenticated(result.session);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenResetView = () => {
    setError('');
    setResetNotice(null);
    onClearExternalState?.();
    setResetEmail(email.trim());
    setViewMode('reset');
  };

  const handleBackToLoginView = () => {
    setError('');
    setResetNotice(null);
    onClearExternalState?.();
    if (resetEmail.trim()) {
      setEmail(resetEmail.trim());
    }
    setViewMode('login');
  };

  const handlePasswordResetSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSendingReset) return;

    setError('');
    setResetNotice(null);

    const targetEmail = resetEmail.trim().toLowerCase();
    if (!targetEmail || !EMAIL_PATTERN.test(targetEmail)) {
      setResetNotice({
        type: 'error',
        text: 'Please enter a valid owner email address to request a reset link.',
      });
      return;
    }

    setIsSendingReset(true);
    try {
      const res = await sendOwnerPasswordReset(targetEmail);
      setResetNotice({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setIsSendingReset(false);
    }
  };

  const handleSendVerificationEmail = async () => {
    if (isSendingVerification || isRefreshingVerification) return;
    setVerificationNotice(null);
    setIsSendingVerification(true);
    try {
      const res = await sendOwnerVerificationEmail();
      setVerificationNotice({
        type: res.ok ? 'success' : 'error',
        text: res.message,
      });
    } finally {
      setIsSendingVerification(false);
    }
  };

  const handleRefreshVerification = async () => {
    if (isSendingVerification || isRefreshingVerification) return;
    setError('');
    setVerificationNotice(null);
    setIsRefreshingVerification(true);
    try {
      const res = await refreshSignedInOwnerVerification();
      if (res.verificationPending) {
        setLocalVerificationPending(res.verificationPending);
        setVerificationNotice({
          type: 'error',
          text: res.verificationPending.message,
        });
        return;
      }

      if (!res.ok || !res.session) {
        setError(res.error || 'Unable to verify owner account status.');
        return;
      }

      setLocalVerificationPending(null);
      onClearExternalState?.();
      onAuthenticated(res.session);
    } finally {
      setIsRefreshingVerification(false);
    }
  };

  const handleCancelPendingVerification = async () => {
    await signOutOwnerSession();
    setLocalVerificationPending(null);
    setVerificationNotice(null);
    setError('');
    onClearExternalState?.();
  };

  const handleQuickDemo = () => {
    if (isSubmitting || !authStatus.demoModeAllowed) return;
    setError('');
    onClearExternalState?.();
    const result = createQuickDemoSession();
    if (!result.ok || !result.session) {
      setError(result.error || 'Demo mode is disabled.');
      return;
    }
    onAuthenticated(result.session);
  };

  return (
    <div className="min-h-screen bg-[#0B1220] bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.14),_transparent_58%)] flex flex-col justify-between p-4 sm:p-6 text-[#F8FAFC]">
      <div className="max-w-[1200px] w-full mx-auto pt-2 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToSite}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] rounded-md"
        >
          <ArrowLeft className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
          <span>Back to Public Website</span>
        </button>

        <ThemeToggleButton theme={theme} onToggle={onToggleTheme} />
      </div>

      <main className="w-full max-w-md mx-auto my-8">
        <div className="bg-[#151F30] rounded-2xl border border-[#263449] shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-6 sm:p-8 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <FinovaXLogo size="sm" />
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Owner Portal</span>
              </span>
            </div>

            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
                {pendingVerification
                  ? 'Verify Owner Email'
                  : viewMode === 'reset'
                  ? 'Reset Owner Password'
                  : 'Private Owner Sign In'}
              </h1>
              <p className="text-sm text-[#94A3B8]">
                {pendingVerification
                  ? 'Complete email verification before accessing the FinovaX Owner Workspace.'
                  : viewMode === 'reset'
                  ? 'Request a Firebase password recovery link for the authorized owner account.'
                  : 'Access the internal operations workspace, offer catalog, and editorial tools.'}
              </p>
            </div>
          </div>



          {externalNotice && !visibleError && (
            <div
              role="status"
              className="rounded-xl border border-amber-500/40 bg-amber-950/30 px-4 py-3 text-xs font-medium text-amber-200 flex items-start gap-2.5 leading-relaxed"
            >
              <Info className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{externalNotice}</span>
            </div>
          )}

          {pendingVerification ? (
            <div className="space-y-4">
              <div
                role="status"
                className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 space-y-2.5 text-amber-200"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1.5 text-xs leading-relaxed">
                    <p className="font-bold">Email Verification Required</p>
                    <p>{pendingVerification.message}</p>
                    <ol className="list-decimal pl-4 space-y-1 text-amber-100/90 pt-1">
                      <li>Send or locate the verification email in your inbox or spam folder.</li>
                      <li>Open the verification link in your email client.</li>
                      <li>Return here and click Refresh Verification Status to continue.</li>
                    </ol>
                  </div>
                </div>
              </div>

              {verificationNotice && (
                <div
                  role={verificationNotice.type === 'error' ? 'alert' : 'status'}
                  className={`rounded-xl border px-4 py-3 text-xs font-medium flex items-start gap-2 leading-relaxed ${
                    verificationNotice.type === 'success'
                      ? 'bg-[#10B981]/15 border-[#10B981]/40 text-white'
                      : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {verificationNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{verificationNotice.text}</span>
                </div>
              )}

              {visibleError && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-3.5 py-2.5 text-xs font-semibold text-rose-200 leading-relaxed"
                >
                  {visibleError}
                </p>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={isSendingVerification || isRefreshingVerification}
                  onClick={handleSendVerificationEmail}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#059669] hover:bg-[#047857] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <MailCheck className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSendingVerification ? 'Sending Verification Email...' : 'Send Verification Email'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSendingVerification || isRefreshingVerification}
                  onClick={handleRefreshVerification}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1C293B] hover:bg-[#263449] border border-[#263449] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <RefreshCw className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <span>
                    {isRefreshingVerification
                      ? 'Checking Verification Status...'
                      : 'Refresh Verification Status'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSendingVerification || isRefreshingVerification}
                  onClick={handleCancelPendingVerification}
                  className="w-full py-2 px-4 rounded-xl border border-[#263449] hover:border-white text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Sign Out &amp; Return to Login
                </button>
              </div>
            </div>
          ) : viewMode === 'reset' ? (
            <form onSubmit={handlePasswordResetSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="owner-reset-email"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Authorized Owner Email
                </label>
                <input
                  id="owner-reset-email"
                  type="email"
                  autoComplete="email"
                  disabled={isSendingReset}
                  value={resetEmail}
                  onChange={(e) => {
                    setResetEmail(e.target.value);
                    if (resetNotice) setResetNotice(null);
                  }}
                  placeholder="Enter authorized owner email"
                  aria-describedby={resetNotice ? 'owner-reset-status' : undefined}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-white placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#10B981]/40 disabled:opacity-60"
                />
              </div>

              {resetNotice && (
                <div
                  id="owner-reset-status"
                  role={resetNotice.type === 'error' ? 'alert' : 'status'}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium flex items-start gap-2 leading-relaxed ${
                    resetNotice.type === 'success'
                      ? 'bg-[#10B981]/15 border-[#10B981]/40 text-white'
                      : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {resetNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{resetNotice.text}</span>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  disabled={isSendingReset || productionMissingFirebase}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <KeyRound className="w-4 h-4" aria-hidden="true" />
                  <span>{isSendingReset ? 'Sending Reset Link...' : 'Send Password Reset Link'}</span>
                </button>

                <button
                  type="button"
                  disabled={isSendingReset}
                  onClick={handleBackToLoginView}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                  <span>Back to Sign In</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="owner-email"
                  className="block text-xs font-semibold text-slate-200 mb-1.5"
                >
                  Owner Email
                </label>
                <input
                  id="owner-email"
                  type="email"
                  autoComplete="email"
                  disabled={isSubmitting || productionMissingFirebase}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                    if (externalError) onClearExternalState?.();
                  }}
                  aria-invalid={Boolean(visibleError)}
                  aria-describedby={visibleError ? 'owner-login-error' : undefined}
                  placeholder="Enter authorized owner email"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-white placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#10B981]/40 disabled:opacity-60"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="owner-password"
                    className="block text-xs font-semibold text-slate-200"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    disabled={isSubmitting || isSendingReset}
                    onClick={handleOpenResetView}
                    className="text-xs font-semibold text-[#10B981] hover:underline disabled:opacity-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] rounded"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="owner-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isSubmitting || productionMissingFirebase}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError('');
                      if (externalError) onClearExternalState?.();
                    }}
                    aria-invalid={Boolean(visibleError)}
                    aria-describedby={visibleError ? 'owner-login-error' : undefined}
                    placeholder="Enter your owner password"
                    className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-white placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#10B981]/40 disabled:opacity-60"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    disabled={isSubmitting || productionMissingFirebase}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[#94A3B8] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#10B981] cursor-pointer disabled:opacity-50"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {authStatus.firebaseConfigured && (
                <div className="flex items-start gap-2.5 pt-0.5">
                  <input
                    id="owner-remember-me"
                    type="checkbox"
                    checked={rememberMe}
                    disabled={isSubmitting}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-[#263449] accent-[#10B981] cursor-pointer"
                  />
                  <label
                    htmlFor="owner-remember-me"
                    className="text-xs text-[#94A3B8] leading-snug cursor-pointer select-none"
                  >
                    Remember me on this trusted browser{' '}
                    <span className="text-slate-400">
                      (unchecked signs out when browser tab/window closes)
                    </span>
                  </label>
                </div>
              )}

              {visibleError && (
                <p
                  id="owner-login-error"
                  role="alert"
                  className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-3.5 py-2.5 text-xs font-semibold text-rose-200 leading-relaxed"
                >
                  {visibleError}
                </p>
              )}

              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting || productionMissingFirebase}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSubmitting
                      ? 'Verifying Account...'
                      : authStatus.firebaseConfigured
                      ? 'Sign In with Firebase Email'
                      : productionMissingFirebase
                      ? 'Firebase Auth Required'
                      : 'Sign In to Demo Dashboard'}
                  </span>
                </button>

                {authStatus.demoModeAllowed && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleQuickDemo}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-[#263449] hover:border-[#10B981] bg-[#1C293B] text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <span>Open Local Demo Mode</span>
                  </button>
                )}
              </div>
            </form>
          )}


        </div>
      </main>

      <footer className="max-w-[1200px] w-full mx-auto pb-2 text-center text-xs text-[#94A3B8]">
        FinovaX Autopilot · Developed by Wajid Hussain · Private Owner Workspace
      </footer>
    </div>
  );
}
