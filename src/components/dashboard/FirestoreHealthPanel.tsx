import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, RefreshCw, ShieldCheck } from 'lucide-react';
import { fetchFirestoreHealthStatus } from '../../services/autopilotService';

interface FirestoreHealthPanelProps {
  authMode: 'firebase' | 'demo-local';
}

export function FirestoreHealthPanel({ authMode }: FirestoreHealthPanelProps) {
  const [status, setStatus] = useState<{
    configured: boolean;
    reachable: boolean;
    settingsDocumentExists?: boolean;
    readOnly?: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (authMode !== 'firebase') return;
    setLoading(true);
    setError(null);
    try {
      const result = await fetchFirestoreHealthStatus();
      setStatus(result);
    } catch (err) {
      setStatus(null);
      setError(err instanceof Error ? err.message : 'Unable to check Firestore.');
    } finally {
      setLoading(false);
    }
  }, [authMode]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const connected = status?.configured && status?.reachable;
  return (
    <section className="mb-6 rounded-2xl border border-[#263449] bg-[#151F30] p-5 shadow-sm" aria-labelledby="firestore-health-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#10B981]/10 text-[#10B981]">
            <Database className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="firestore-health-title" className="text-sm font-semibold text-white">Firebase / Firestore Health</h2>
            <p className="mt-0.5 text-xs text-[#94A3B8]">Owner-only connection check · read-only</p>
          </div>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={loading || authMode !== 'firebase'} className="inline-flex items-center gap-2 rounded-lg border border-[#334155] px-3 py-2 text-xs font-semibold text-white transition-colors hover:border-[#10B981] disabled:cursor-not-allowed disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>
      {authMode !== 'firebase' ? (
        <p className="mt-4 text-sm text-amber-300">Sign in with the verified Firebase owner account to run this check.</p>
      ) : loading && !status && !error ? (
        <p className="mt-4 text-sm text-[#CBD5E1]">Checking Firebase Admin and Firestore…</p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-3 py-2 text-[#CBD5E1]">
              {connected ? <CheckCircle2 className="h-4 w-4 text-[#10B981]" /> : <AlertCircle className="h-4 w-4 text-amber-400" />}
              Firestore: {connected ? 'Reachable' : 'Not confirmed'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#0B1220] px-3 py-2 text-[#CBD5E1]">
              <ShieldCheck className="h-4 w-4 text-[#10B981]" />
              Admin SDK: {status?.configured ? 'Configured' : status ? 'Not configured' : 'Unknown'}
            </span>
            {status?.settingsDocumentExists !== undefined && (
              <span className="rounded-lg bg-[#0B1220] px-3 py-2 text-[#CBD5E1]">
                Autopilot settings document: {status.settingsDocumentExists ? 'Exists' : 'Not found'}
              </span>
            )}
          </div>
          {status?.readOnly && <p className="text-xs text-[#94A3B8]">This check only reads the autopilot settings document. It does not create, edit, or delete Firestore data.</p>}
          {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
        </div>
      )}
    </section>
  );
}
