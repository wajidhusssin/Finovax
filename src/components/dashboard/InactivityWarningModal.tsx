import { useEffect, useRef } from 'react';
import { Clock, LogOut, ShieldAlert } from 'lucide-react';

interface InactivityWarningModalProps {
  open: boolean;
  secondsRemaining: number;
  totalWarningSeconds: number;
  onStayLoggedIn: () => void;
  onSignOutNow: () => void;
}

export function InactivityWarningModal({
  open,
  secondsRemaining,
  totalWarningSeconds,
  onStayLoggedIn,
  onSignOutNow,
}: InactivityWarningModalProps) {
  const stayButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) {
      requestAnimationFrame(() => stayButtonRef.current?.focus());
    }
  }, [open]);

  if (!open) return null;

  const progressPct = Math.max(
    0,
    Math.min(100, Math.round((secondsRemaining / Math.max(1, totalWarningSeconds)) * 100))
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1220]/80 backdrop-blur-xs">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="inactivity-warning-title"
        aria-describedby="inactivity-warning-desc"
        className="w-full max-w-md rounded-2xl border border-[#263449] bg-[#151F30] shadow-[0_24px_60px_rgba(0,0,0,0.6)] p-6 space-y-5 text-[#F8FAFC]"
      >
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-950/50 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2
              id="inactivity-warning-title"
              className="font-display text-lg font-bold text-white"
            >
              Session Expiring Due to Inactivity
            </h2>
            <p id="inactivity-warning-desc" className="text-xs sm:text-sm text-[#94A3B8] leading-relaxed">
              Your FinovaX Owner Console session has been idle. For security, you will be automatically signed out unless you continue working.
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-[#263449] bg-[#1C293B] p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#94A3B8]">
              <Clock className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span>Automatic Logout Countdown</span>
            </span>
            <span
              aria-live="polite"
              className="font-mono text-sm font-bold text-amber-300 tabular-nums"
            >
              {secondsRemaining}s
            </span>
          </div>

          <progress
            value={secondsRemaining}
            max={Math.max(1, totalWarningSeconds)}
            aria-label="Seconds remaining until automatic sign out"
            className="w-full h-2 rounded-full overflow-hidden bg-[#0A101C] [&::-webkit-progress-bar]:bg-[#0A101C] [&::-webkit-progress-value]:bg-[#10B981] [&::-webkit-progress-value]:transition-all [&::-moz-progress-bar]:bg-[#10B981]"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onSignOutNow}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#263449] bg-[#1C293B] hover:bg-[#263449] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
            <span>Sign Out Now</span>
          </button>

          <button
            ref={stayButtonRef}
            type="button"
            onClick={onStayLoggedIn}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] hover:bg-[#059669] text-xs sm:text-sm font-semibold text-white transition-colors cursor-pointer shadow-xs focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <span>Stay Logged In</span>
          </button>
        </div>
      </div>
    </div>
  );
}
