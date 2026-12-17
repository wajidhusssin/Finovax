import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  Laptop,
  LogOut,
  Monitor,
  RefreshCw,
  Shield,
  ShieldAlert,
  Smartphone,
  Tablet,
} from 'lucide-react';
import {
  AdminSecurityEvent,
  PublicAdminSessionView,
  formatRelativeActivity,
  formatSessionTimestamp,
} from '../../utils/adminSessions';

interface AdminActiveSessionsPanelProps {
  sessions: PublicAdminSessionView[];
  recentSecurityEvents: AdminSecurityEvent[];
  isLoading: boolean;
  error: string | null;
  revokingSessionId: string | null;
  isRevokingAllOthers: boolean;
  onRefresh: () => Promise<void> | void;
  onRevokeSession: (sessionId: string) => Promise<{ ok: boolean; error?: string }>;
  onRevokeAllOtherSessions: () => Promise<{
    ok: boolean;
    revokedCount?: number;
    error?: string;
  }>;
}

function DeviceIcon({ deviceType }: { deviceType: PublicAdminSessionView['deviceType'] }) {
  if (deviceType === 'Mobile') {
    return <Smartphone className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />;
  }
  if (deviceType === 'Tablet') {
    return <Tablet className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />;
  }
  if (deviceType === 'Desktop') {
    return <Laptop className="w-4 h-4 text-[#059669] shrink-0" aria-hidden="true" />;
  }
  return <Monitor className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />;
}

function StatusBadge({ status }: { status: PublicAdminSessionView['status'] }) {
  if (status === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#059669]/10 text-[#059669] border border-[#059669]/30 text-[11px] font-semibold">
        <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" aria-hidden="true" />
        <span>Active</span>
      </span>
    );
  }
  if (status === 'revoked') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-semibold">
        <span>Closed Remotely</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold">
      <span>Expired</span>
    </span>
  );
}

export function AdminActiveSessionsPanel({
  sessions = [],
  recentSecurityEvents = [],
  isLoading,
  error,
  revokingSessionId,
  isRevokingAllOthers,
  onRefresh,
  onRevokeSession,
  onRevokeAllOtherSessions,
}: AdminActiveSessionsPanelProps) {
  const [confirmRevokeAllOpen, setConfirmRevokeAllOpen] = useState(false);
  const [actionNotice, setActionNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const sessionList = sessions || [];
  const eventsList = recentSecurityEvents || [];

  const currentSession = sessionList.find((s) => s.isCurrent) ?? null;
  const otherActiveSessions = sessionList.filter((s) => !s.isCurrent && s.status === 'active');
  const endedSessions = sessionList.filter((s) => s.status !== 'active').slice(0, 8);

  const handleCloseSingleSession = async (target: PublicAdminSessionView) => {
    setActionNotice(null);
    const res = await onRevokeSession(target.sessionId);
    if (!res.ok) {
      setActionNotice({
        type: 'error',
        text: res.error || 'Unable to close the selected session.',
      });
      return;
    }
    setActionNotice({
      type: 'success',
      text: `Closed session on ${target.browser} (${target.os}). That device will be signed out and blocked from protected Owner API requests immediately.`,
    });
  };

  const handleConfirmRevokeAllOthers = async () => {
    setActionNotice(null);
    const res = await onRevokeAllOtherSessions();
    setConfirmRevokeAllOpen(false);
    if (!res.ok) {
      setActionNotice({
        type: 'error',
        text: res.error || 'Unable to sign out other sessions.',
      });
      return;
    }
    const count = res.revokedCount ?? 0;
    setActionNotice({
      type: 'success',
      text:
        count === 0
          ? 'No other active admin sessions needed to be signed out. Your current session remains active.'
          : `Signed out ${count} other active admin session${count === 1 ? '' : 's'}. Your current session was preserved.`,
    });
  };

  return (
    <section
      id="admin-active-sessions"
      aria-labelledby="admin-active-sessions-heading"
      className="fintech-card p-6 space-y-5"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-100">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
            <Shield className="w-4 h-4 text-[#059669]" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Settings · Security · Active Sessions
            </p>
            <h2
              id="admin-active-sessions-heading"
              className="font-display text-base font-bold text-[#10243A]"
            >
              Active Admin Sessions Monitor
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Review devices signed in to your FinovaX Owner Console and close unrecognized or inactive sessions remotely.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={isLoading || isRevokingAllOthers}
            onClick={() => void onRefresh()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 hover:border-[#10243A] disabled:opacity-60 text-xs font-semibold text-[#10243A] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isLoading ? 'Refreshing...' : 'Refresh Sessions'}</span>
          </button>

          <button
            type="button"
            disabled={otherActiveSessions.length === 0 || isRevokingAllOthers}
            onClick={() => {
              setActionNotice(null);
              setConfirmRevokeAllOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out All Other Sessions ({otherActiveSessions.length})</span>
          </button>
        </div>
      </div>

      {confirmRevokeAllOpen && (
        <div
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="confirm-revoke-all-title"
          className="rounded-xl border border-rose-200 bg-rose-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-2.5 text-xs sm:text-sm text-rose-800">
            <ShieldAlert className="w-5 h-5 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p id="confirm-revoke-all-title" className="font-bold">
                Sign out all {otherActiveSessions.length} other active admin session
                {otherActiveSessions.length === 1 ? '' : 's'}?
              </p>
              <p className="text-xs text-rose-800 mt-0.5">
                Every other browser or device will lose protected API access immediately and be signed out. This current session will stay signed in.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={isRevokingAllOthers}
              onClick={() => setConfirmRevokeAllOpen(false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isRevokingAllOthers}
              onClick={() => void handleConfirmRevokeAllOthers()}
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-xs font-semibold text-white cursor-pointer"
            >
              {isRevokingAllOthers ? 'Signing Out Others...' : 'Confirm Sign Out Others'}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-xs font-semibold text-rose-700 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {actionNotice && (
        <div
          role={actionNotice.type === 'error' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 text-xs font-semibold flex items-start gap-2 ${
            actionNotice.type === 'success'
              ? 'bg-[#059669]/[0.08] border-[#059669]/30 text-[#10243A]'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {actionNotice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <span>{actionNotice.text}</span>
        </div>
      )}

      {/* Current Session Card */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            This Device (Current Session)
          </h3>
        </div>

        {currentSession ? (
          <div
            data-testid="current-admin-session-card"
            className="rounded-xl border-2 border-[#059669]/40 bg-[#059669]/[0.04] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
          >
            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <DeviceIcon deviceType={currentSession.deviceType} />
                <span className="font-display text-sm font-bold text-[#10243A]">
                  {currentSession.browser} on {currentSession.os}
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#059669] text-white text-[10px] font-bold uppercase tracking-wide">
                  Current Session
                </span>
                <StatusBadge status={currentSession.status} />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600 pt-1">
                <div>
                  <span className="block text-[11px] text-slate-500">Observed IP</span>
                  <span className="font-mono font-semibold text-[#10243A] inline-flex items-center gap-1">
                    <Globe className="w-3 h-3 text-[#059669]" aria-hidden="true" />
                    {currentSession.lastIpAddress || currentSession.ipAddress || 'Unknown'}
                  </span>
                  {currentSession.lastIpAddress &&
                    currentSession.ipAddress &&
                    currentSession.lastIpAddress !== currentSession.ipAddress && (
                      <span className="block text-[10px] text-slate-500 font-mono">
                        Login IP: {currentSession.ipAddress}
                      </span>
                    )}
                </div>

                <div>
                  <span className="block text-[11px] text-slate-500">Device &amp; Mode</span>
                  <span className="font-medium text-[#10243A]">
                    {currentSession.deviceType} ·{' '}
                    {currentSession.authMode === 'firebase' ? 'Firebase Auth' : 'Demo Local'}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-slate-500">Signed In</span>
                  <span className="font-mono text-[#10243A] tabular-nums">
                    {formatSessionTimestamp(currentSession.loginAt)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-slate-500">Last Activity</span>
                  <span className="font-mono text-[#10243A] tabular-nums">
                    {formatSessionTimestamp(currentSession.lastActivityAt)} (
                    {formatRelativeActivity(currentSession.lastActivityAt)})
                  </span>
                </div>
              </div>
            </div>

            <div className="shrink-0 text-xs font-semibold text-[#059669] px-3 py-1.5 rounded-lg bg-[#059669]/10 border border-[#059669]/25 self-start md:self-center">
              Protected Current Device
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
            {isLoading
              ? 'Registering current Owner session with the server...'
              : 'Current session record not available yet. Click Refresh Sessions to check server state.'}
          </div>
        )}
      </div>

      {/* Other Active Admin Sessions */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Other Active Admin Sessions ({otherActiveSessions.length})
        </h3>

        {otherActiveSessions.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs text-slate-600">
            No other browsers or devices currently hold an active session for this owner account.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 overflow-hidden">
            {otherActiveSessions.map((item) => {
              const isRevokingThis = revokingSessionId === item.sessionId;
              return (
                <div
                  key={item.sessionId}
                  data-testid={`other-session-row-${item.sessionId}`}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white hover:bg-slate-50/70"
                >
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <DeviceIcon deviceType={item.deviceType} />
                      <span className="font-display text-sm font-bold text-[#10243A]">
                        {item.browser} on {item.os}
                      </span>
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        Other Device
                      </span>
                      <StatusBadge status={item.status} />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-slate-600">
                      <div>
                        <span className="block text-[11px] text-slate-500">Observed IP</span>
                        <span className="font-mono font-semibold text-[#10243A]">
                          {item.lastIpAddress || item.ipAddress || 'Unknown'}
                        </span>
                      </div>

                      <div>
                        <span className="block text-[11px] text-slate-500">Device</span>
                        <span className="font-medium text-[#10243A]">{item.deviceType}</span>
                      </div>

                      <div>
                        <span className="block text-[11px] text-slate-500">Signed In</span>
                        <span className="font-mono text-[#10243A] tabular-nums">
                          {formatSessionTimestamp(item.loginAt)}
                        </span>
                      </div>

                      <div>
                        <span className="block text-[11px] text-slate-500">Last Activity</span>
                        <span className="font-mono text-[#10243A] tabular-nums">
                          {formatSessionTimestamp(item.lastActivityAt)} (
                          {formatRelativeActivity(item.lastActivityAt)})
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={isRevokingThis || isRevokingAllOthers}
                    onClick={() => void handleCloseSingleSession(item)}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 disabled:opacity-50 text-xs font-semibold shrink-0 self-start md:self-center cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isRevokingThis ? 'Closing...' : 'Close Session'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Recently Closed / Expired Sessions */}
      {endedSessions.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recently Ended Sessions ({endedSessions.length})
          </h3>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-4">Browser &amp; OS</th>
                  <th className="py-2.5 px-3">Observed IP</th>
                  <th className="py-2.5 px-3">Signed In</th>
                  <th className="py-2.5 px-3">Ended At</th>
                  <th className="py-2.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {endedSessions.map((ended) => (
                  <tr key={ended.sessionId}>
                    <td className="py-2.5 px-4 font-medium text-[#10243A]">
                      {ended.browser} on {ended.os} ({ended.deviceType})
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600">
                      {ended.lastIpAddress || ended.ipAddress || 'Unknown'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums">
                      {formatSessionTimestamp(ended.loginAt)}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-600 tabular-nums">
                      {formatSessionTimestamp(ended.revokedAt || ended.expiresAt)}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <StatusBadge status={ended.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Recent Security Events Audit (Zero Credentials) */}
      {recentSecurityEvents.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Recent Security Audit Events
          </h3>
          <ul className="space-y-1.5 text-xs text-slate-600">
            {recentSecurityEvents.slice(0, 5).map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50/70 border border-slate-200 px-3 py-2"
              >
                <span className="font-medium text-[#10243A]">{ev.summary}</span>
                <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                  IP {ev.ipAddress || 'Unknown'} · {formatSessionTimestamp(ev.timestamp)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="text-xs text-slate-500 pt-2 border-t border-slate-100">
        IP addresses reflect what the trusted server proxy observed (`Unknown` if unavailable) without asserting geographic location. Switching VPNs or mobile networks updates your session&apos;s IP automatically without disconnecting you, while remote revocation blocks protected server requests immediately.
      </p>
    </section>
  );
}
