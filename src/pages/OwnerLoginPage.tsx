import { FormEvent, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Database,
  Info,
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
  externalVerificationPending?: EmailVerificationPendingState | null;
  onClearExternalState?: () => void;
  onAuthenticated: (session: DemoOwnerSession) => void;
  onBackToSite: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function OwnerLoginPage({
  externalError,
  externalVerificationPending,
  onClearExternalState,
  onAuthenticated,
  onBackToSite,
  theme,
  onToggleTheme,
}: OwnerLoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [resetNotice, setResetNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const authStatus = getAuthConfigurationStatus();
  const firebaseStatus = getFirebaseConfigStatus();
  const visibleError = error || externalError || '';
  const pendingVerification = localVerificationPending ?? externalVerificationPending ?? null;

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setVerificationNotice(null);
    setLocalVerificationPending(null);
    onClearExternalState?.();

    if (authStatus.firebaseConfigured) {
      setIsSubmitting(true);
      const result = await signInOwnerWithFirebaseEmail(email, password);
      setIsSubmitting(false);

      if (result.verificationPending) {
        setLocalVerificationPending(result.verificationPending);
        return;
      }

      if (!result.ok || !result.session) {
        setError(result.error || 'Firebase sign-in failed.');
        return;
      }
      onAuthenticated(result.session);
      return;
    }

    const result = signInWithDemoCredentials(email, password);
    if (!result.ok || !result.session) {
      setError(result.error || 'Please check your email and password.');
      return;
    }
    onAuthenticated(result.session);
  };

  const handleSendVerificationEmail = async () => {
    setVerificationNotice(null);
    setIsSendingVerification(true);
    const res = await sendOwnerVerificationEmail();
    setIsSendingVerification(false);
    setVerificationNotice({
      type: res.ok ? 'success' : 'error',
      text: res.message,
    });
  };

  const handleRefreshVerification = async () => {
    setError('');
    setVerificationNotice(null);
    setIsRefreshingVerification(true);
    const res = await refreshSignedInOwnerVerification();
    setIsRefreshingVerification(false);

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
  };

  const handleCancelPendingVerification = async () => {
    await signOutOwnerSession();
    setLocalVerificationPending(null);
    setVerificationNotice(null);
    setError('');
    onClearExternalState?.();
  };

  const handlePasswordReset = async () => {
    setError('');
    setResetNotice(null);
    setIsSendingReset(true);
    const res = await sendOwnerPasswordReset(email);
    setIsSendingReset(false);
    setResetNotice({
      type: res.ok ? 'success' : 'error',
      text: res.message,
    });
  };

  const handleQuickDemo = () => {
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
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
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
              <span className="text-xs font-semibold text-[#10B981]">Owner Portal</span>
            </div>

            <div className="space-y-1">
              <h1 className="font-display text-2xl font-extrabold text-white tracking-tight">
                Private Owner Sign In
              </h1>
              <p className="text-sm text-[#94A3B8]">
                Access the internal operations workspace, offer catalog, and editorial tools.
              </p>
            </div>
          </div>

          {/* Firebase / Demo Mode Configuration Notice */}
          <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 flex items-start gap-3">
            {firebaseStatus.configured ? (
              <Database className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1 text-xs text-[#94A3B8] leading-relaxed">
              <p className="font-semibold text-white">{authStatus.providerLabel}</p>
              <p>{authStatus.setupInstructions}</p>
            </div>
          </div>

          {pendingVerification ? (
            <div className="space-y-4">
              <div
                role="status"
                className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-4 space-y-2 text-amber-200"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1 text-xs leading-relaxed">
                    <p className="font-bold">Email Verification Required (Not Verified)</p>
                    <p>{pendingVerification.message}</p>
                    <p className="font-mono text-[11px] text-amber-300">
                      Account: {pendingVerification.email} · emailVerified: false
                    </p>
                  </div>
                </div>
              </div>

              {verificationNotice && (
                <div
                  role="status"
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
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError('');
                    if (externalError) onClearExternalState?.();
                  }}
                  placeholder="Enter authorized owner email"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-white placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#10B981]/40"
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
                    onClick={() => void handlePasswordReset()}
                    className="text-xs font-semibold text-[#10B981] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {isSendingReset ? 'Sending reset...' : 'Forgot password?'}
                  </button>
                </div>
                <input
                  id="owner-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                    if (resetNotice) setResetNotice(null);
                    if (externalError) onClearExternalState?.();
                  }}
                  placeholder="Enter your owner password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] text-white placeholder:text-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#10B981]/40"
                />
              </div>

              {resetNotice && (
                <div
                  role={resetNotice.type === 'error' ? 'alert' : 'status'}
                  className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium leading-relaxed ${
                    resetNotice.type === 'success'
                      ? 'bg-[#10B981]/15 border-[#10B981]/40 text-white'
                      : 'bg-rose-950/50 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {resetNotice.text}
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

              <div className="space-y-2.5 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isSubmitting
                      ? 'Checking Account & Verification...'
                      : authStatus.firebaseConfigured
                      ? 'Sign In with Firebase Email'
                      : 'Sign In to Demo Dashboard'}
                  </span>
                </button>

                {!authStatus.firebaseConfigured && (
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

          <div className="pt-3 border-t border-[#263449] flex items-center gap-2 text-xs text-[#94A3B8]">
            <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0" aria-hidden="true" />
            <span>
              {firebaseStatus.configured
                ? 'Owner-only access verified via Firebase Email/Password and Firestore admins/{uid}. Public registration is disabled.'
                : 'Demo Mode active until Firebase credentials are configured. Public admin registration is disabled.'}
            </span>
          </div>
        </div>
      </main>

      <footer className="max-w-[1200px] w-full mx-auto pb-2 text-center text-xs text-[#94A3B8]">
        FinovaX Autopilot · Developed by Wajid Hussain · Private Owner Workspace
      </footer>
    </div>
  );
}
