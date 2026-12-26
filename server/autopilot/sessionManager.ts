import crypto from 'crypto';
import net from 'net';
import type express from 'express';
import {
  isValidAdminSessionId,
  parseAdminUserAgent,
  type AdminDeviceType,
  type AdminSecurityEvent,
  type AdminSessionRevokeReason,
  type AdminSessionStatus,
  type PublicAdminSessionView,
} from '../../src/utils/adminSessions.ts';
import { AUTHORIZED_OWNER_UID } from './backendValidator.ts';
import { isAutopilotFirestoreMode, loadAutopilotStore, saveAutopilotStore } from './store.ts';
import {
  loadAdminSessionsFromAdminFirestore,
  saveAdminSessionToAdminFirestore,
  saveAdminSecurityEventToAdminFirestore,
} from './firestoreStore.ts';

export const ADMIN_SESSION_COOKIE_NAME = 'finovax_admin_sid';
export const DEFAULT_SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const REMEMBERED_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
export const ENDED_SESSION_RETENTION_MS = 30 * 24 * 60 * 60 * 1000; // 30 days audit retention
export const MAX_STORED_SESSIONS = 60;
export const MAX_STORED_SECURITY_EVENTS = 120;

export interface AdminSessionRecord {
  sessionId: string;
  ownerUid: string;
  tokenHash: string;
  firebaseAuthTime: number | null;
  authMode: 'firebase' | 'demo-local';
  ipAddress: string;
  lastIpAddress: string;
  userAgent: string;
  browser: string;
  os: string;
  deviceType: AdminDeviceType;
  loginAt: string;
  lastActivityAt: string;
  expiresAt: string;
  status: AdminSessionStatus;
  revokedAt: string | null;
  revokedBySessionId: string | null;
  revokeReason: AdminSessionRevokeReason | null;
}

export interface PresentedSessionCredential {
  sessionId: string;
  rawSecret: string;
  source: 'cookie' | 'header';
}

export type SessionVerificationOutcome =
  | {
      ok: true;
      session: AdminSessionRecord;
    }
  | {
      ok: false;
      status: number;
      code: 'SESSION_REQUIRED' | 'SESSION_INVALID' | 'SESSION_REVOKED' | 'SESSION_EXPIRED';
      error: string;
    };

/**
 * Resolves Express's `trust proxy` setting safely for Render & local development.
 * On Render and AI Studio Cloud Run proxies, exactly 1 reverse proxy hop sits immediately
 * in front of the Node process (`trust proxy = 1`), meaning Express takes the rightmost
 * untrusted hop in X-Forwarded-For and rejects spoofed left-side values.
 * Can be explicitly overridden via FINOVAX_TRUST_PROXY (e.g., `false`, `1`, `2`, `loopback, uniquelocal`).
 */
export function resolveExpressTrustProxySetting(): boolean | number | string {
  const configured = process.env.FINOVAX_TRUST_PROXY?.trim();
  if (!configured) {
    return 1;
  }
  if (configured.toLowerCase() === 'false' || configured === '0') {
    return false;
  }
  if (configured.toLowerCase() === 'true') {
    return 1;
  }
  if (/^\d+$/.test(configured)) {
    const hops = Number(configured);
    return Math.max(0, Math.min(5, hops));
  }
  return configured;
}

/**
 * Validates and normalizes an IPv4 or IPv6 string observed by the server/trusted proxy.
 * Returns `'Unknown'` if invalid or absent. Never trusts client-supplied geolocation claims.
 */
export function normalizeObservedIp(rawIp: unknown): string {
  if (typeof rawIp !== 'string') return 'Unknown';
  let candidate = rawIp.trim();
  if (!candidate) return 'Unknown';

  // Handle RFC 7239 / socket bracketed IPv6 or port suffixes cautiously
  if (candidate.startsWith('[') && candidate.includes(']')) {
    candidate = candidate.slice(1, candidate.indexOf(']'));
  }

  // Strip IPv6 zone index (e.g., fe80::1%eth0)
  const pctIndex = candidate.indexOf('%');
  if (pctIndex > 0) {
    candidate = candidate.slice(0, pctIndex);
  }

  // Unwrap IPv4-mapped IPv6 addresses (e.g. ::ffff:203.0.113.10 -> 203.0.113.10)
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    const v4Part = candidate.slice(7);
    if (net.isIPv4(v4Part)) {
      return v4Part;
    }
  }

  // Strip IPv4 :port suffix if present (e.g. 203.0.113.10:54321)
  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.split(':')[0];
  }

  if (net.isIP(candidate) === 0) {
    return 'Unknown';
  }
  return candidate;
}

/**
 * Extracts the client IP solely from Express's trusted `req.ip` (governed by `app.set('trust proxy', ...)`),
 * falling back to the raw TCP `req.socket.remoteAddress`.
 * NEVER reads untrusted client-spoofable headers (`X-Real-IP`, `True-Client-IP`, `CF-Connecting-IP`, etc.)
 * and NEVER reads raw `X-Forwarded-For` when `trust proxy` is disabled.
 */
export function resolveTrustedClientIp(req: express.Request): string {
  const trustProxy = req.app?.get?.('trust proxy');
  const candidate = trustProxy ? req.ip || req.socket?.remoteAddress : req.socket?.remoteAddress;
  return normalizeObservedIp(candidate);
}

function hashSessionSecret(secret: string): string {
  return crypto.createHash('sha256').update(secret, 'utf8').digest('hex');
}

function timingSafeHexEquals(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'utf8'), Buffer.from(b, 'utf8'));
  } catch {
    return false;
  }
}

function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function parseSessionCredentialToken(
  raw: string | undefined
): { sessionId: string; rawSecret: string } | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const dotIdx = trimmed.indexOf('.');
  if (dotIdx <= 0) return null;
  const sessionId = trimmed.slice(0, dotIdx);
  const rawSecret = trimmed.slice(dotIdx + 1);
  if (!isValidAdminSessionId(sessionId)) return null;
  if (!/^[a-fA-F0-9]{32,128}$/.test(rawSecret)) return null;
  return { sessionId, rawSecret };
}

/**
 * Extracts session credentials strictly from:
 * 1) Server-issued HttpOnly cookie (`finovax_admin_sid`)
 * 2) In-memory client session token header (`x-finovax-session-token`)
 * Both carry `<sessionId>.<secret>` which is hashed and compared against server-stored `tokenHash`.
 */
export function extractPresentedSessionCredential(
  req: express.Request
): PresentedSessionCredential | null {
  const headerToken = req.header('x-finovax-session-token');
  const parsedHeader = parseSessionCredentialToken(headerToken);
  if (parsedHeader) {
    return { ...parsedHeader, source: 'header' };
  }

  const cookies = parseCookieHeader(req.header('cookie'));
  const parsedCookie = parseSessionCredentialToken(cookies[ADMIN_SESSION_COOKIE_NAME]);
  if (parsedCookie) {
    return { ...parsedCookie, source: 'cookie' };
  }

  return null;
}

export function isRequestSecureForCookie(req: express.Request): boolean {
  const forwardedProto = req.header('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return Boolean(req.secure || forwardedProto === 'https' || process.env.NODE_ENV === 'production');
}

export function setAdminSessionCookie(
  req: express.Request,
  res: express.Response,
  sessionToken: string,
  maxAgeMs: number
): void {
  const isSecure = isRequestSecureForCookie(req);
  const maxAgeSec = Math.max(60, Math.floor(maxAgeMs / 1000));
  const attrs = [
    `${ADMIN_SESSION_COOKIE_NAME}=${encodeURIComponent(sessionToken)}`,
    'Path=/api',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isSecure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function clearAdminSessionCookie(req: express.Request, res: express.Response): void {
  const isSecure = isRequestSecureForCookie(req);
  const attrs = [
    `${ADMIN_SESSION_COOKIE_NAME}=`,
    'Path=/api',
    'HttpOnly',
    'Max-Age=0',
  ];
  if (isSecure) {
    attrs.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    attrs.push('SameSite=Lax');
  }
  res.append('Set-Cookie', attrs.join('; '));
}

export function toPublicAdminSessionView(
  record: AdminSessionRecord,
  currentSessionId: string | null
): PublicAdminSessionView {
  return {
    sessionId: record.sessionId,
    authMode: record.authMode,
    ipAddress: record.ipAddress || 'Unknown',
    lastIpAddress: record.lastIpAddress || record.ipAddress || 'Unknown',
    browser: record.browser,
    os: record.os,
    deviceType: record.deviceType,
    loginAt: record.loginAt,
    lastActivityAt: record.lastActivityAt,
    expiresAt: record.expiresAt,
    status: record.status,
    revokedAt: record.revokedAt,
    revokeReason: record.revokeReason,
    isCurrent: Boolean(currentSessionId && record.sessionId === currentSessionId),
  };
}

async function appendSecurityEventToStore(
  event: Omit<AdminSecurityEvent, 'id' | 'timestamp'>,
  nowMs = Date.now()
): Promise<AdminSecurityEvent> {
  const store = loadAutopilotStore();
  if (!Array.isArray(store.adminSecurityEvents)) {
    store.adminSecurityEvents = [];
  }
  const fullEvent: AdminSecurityEvent = {
    id: `sec_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: new Date(nowMs).toISOString(),
    ...event,
  };
  store.adminSecurityEvents = [fullEvent, ...store.adminSecurityEvents].slice(
    0,
    MAX_STORED_SECURITY_EVENTS
  );
  saveAutopilotStore(store);

  const persisted = await saveAdminSecurityEventToAdminFirestore(fullEvent);
  if (isAutopilotFirestoreMode() && !persisted) {
    throw new Error('Admin security event could not be saved to durable Firestore storage.');
  }
  return fullEvent;
}

async function hydrateSessionsStoreIfNeeded(): Promise<AdminSessionRecord[]> {
  const store = loadAutopilotStore();
  if (!Array.isArray(store.adminSessions)) {
    store.adminSessions = [];
  }

  const remoteSessions = await loadAdminSessionsFromAdminFirestore();
  if (remoteSessions === null && isAutopilotFirestoreMode()) {
    throw new Error('Admin sessions could not be loaded from durable Firestore storage.');
  }
  if (remoteSessions && remoteSessions.length > 0) {
    const byId = new Map<string, AdminSessionRecord>();
    for (const s of store.adminSessions) {
      byId.set(s.sessionId, s);
    }
    for (const remote of remoteSessions) {
      const local = byId.get(remote.sessionId);
      // Preserve revoked/expired status monotonically; otherwise prefer newer lastActivityAt
      if (!local) {
        byId.set(remote.sessionId, remote);
      } else if (remote.status === 'revoked' && local.status !== 'revoked') {
        byId.set(remote.sessionId, remote);
      } else if (local.status === 'revoked' && remote.status !== 'revoked') {
        byId.set(local.sessionId, local);
      } else if (Date.parse(remote.lastActivityAt) > Date.parse(local.lastActivityAt)) {
        byId.set(remote.sessionId, remote);
      }
    }
    store.adminSessions = Array.from(byId.values());
  }

  return store.adminSessions;
}

/**
 * Transitions past-TTL active sessions to `'expired'` and prunes very old ended records.
 */
export async function cleanupExpiredAdminSessions(nowMs = Date.now()): Promise<{
  expiredCount: number;
  prunedCount: number;
}> {
  const store = loadAutopilotStore();
  if (!Array.isArray(store.adminSessions)) {
    store.adminSessions = [];
    return { expiredCount: 0, prunedCount: 0 };
  }

  let expiredCount = 0;
  let dirty = false;
  const nowIso = new Date(nowMs).toISOString();

  for (const session of store.adminSessions) {
    const expMs = Date.parse(session.expiresAt);
    if (session.status === 'active' && Number.isFinite(expMs) && expMs <= nowMs) {
      session.status = 'expired';
      session.revokeReason = 'expired';
      session.revokedAt = session.revokedAt || nowIso;
      expiredCount += 1;
      dirty = true;
      const persisted = await saveAdminSessionToAdminFirestore(session);
      if (isAutopilotFirestoreMode() && !persisted) {
        throw new Error('Expired admin session could not be saved to durable Firestore storage.');
      }
    }
  }

  const beforeLen = store.adminSessions.length;
  store.adminSessions = store.adminSessions
    .filter((s) => {
      if (s.status === 'active') return true;
      const refIso = s.revokedAt || s.lastActivityAt || s.loginAt;
      const refMs = Date.parse(refIso);
      if (!Number.isFinite(refMs)) return false;
      return nowMs - refMs <= ENDED_SESSION_RETENTION_MS;
    })
    .sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt))
    .slice(0, MAX_STORED_SESSIONS);

  const prunedCount = Math.max(0, beforeLen - store.adminSessions.length);
  if (prunedCount > 0) dirty = true;

  if (dirty) {
    saveAutopilotStore(store);
  }

  return { expiredCount, prunedCount };
}

export async function verifyPresentedAdminSession(params: {
  req: express.Request;
  ownerUid: string;
  firebaseAuthTime?: number | null;
  nowMs?: number;
}): Promise<SessionVerificationOutcome> {
  const nowMs = params.nowMs ?? Date.now();
  await hydrateSessionsStoreIfNeeded();
  await cleanupExpiredAdminSessions(nowMs);

  const presented = extractPresentedSessionCredential(params.req);
  if (!presented) {
    return {
      ok: false,
      status: 401,
      code: 'SESSION_REQUIRED',
      error: 'Active admin session registration is required. Please sign in again.',
    };
  }

  const store = loadAutopilotStore();
  const record = store.adminSessions?.find((s) => s.sessionId === presented.sessionId);
  if (!record) {
    return {
      ok: false,
      status: 401,
      code: 'SESSION_INVALID',
      error: 'Admin session record not found or no longer valid. Please sign in again.',
    };
  }

  if (record.ownerUid !== params.ownerUid || record.ownerUid !== AUTHORIZED_OWNER_UID) {
    return {
      ok: false,
      status: 403,
      code: 'SESSION_INVALID',
      error: 'Access denied: session owner mismatch.',
    };
  }

  const presentedHash = hashSessionSecret(presented.rawSecret);
  if (!timingSafeHexEquals(presentedHash, record.tokenHash)) {
    await appendSecurityEventToStore(
      {
        eventType: 'invalid-session-rejected',
        sessionId: record.sessionId,
        actorSessionId: null,
        ipAddress: resolveTrustedClientIp(params.req),
        summary: 'Rejected request presenting an invalid session proof token.',
      },
      nowMs
    );
    return {
      ok: false,
      status: 401,
      code: 'SESSION_INVALID',
      error: 'Session signature verification failed. Please sign in again.',
    };
  }

  if (record.status === 'revoked') {
    return {
      ok: false,
      status: 401,
      code: 'SESSION_REVOKED',
      error: 'This admin session was terminated remotely. Please sign in again.',
    };
  }

  const expMs = Date.parse(record.expiresAt);
  if (record.status === 'expired' || (Number.isFinite(expMs) && expMs <= nowMs)) {
    if (record.status !== 'expired') {
      record.status = 'expired';
      record.revokeReason = 'expired';
      record.revokedAt = new Date(nowMs).toISOString();
      saveAutopilotStore(store);
      const persisted = await saveAdminSessionToAdminFirestore(record);
      if (isAutopilotFirestoreMode() && !persisted) {
        throw new Error('Expired admin session could not be saved to durable Firestore storage.');
      }
    }
    return {
      ok: false,
      status: 401,
      code: 'SESSION_EXPIRED',
      error: 'Your admin session expired. Please sign in again.',
    };
  }

  return { ok: true, session: record };
}

export async function registerOrResumeAdminSession(params: {
  req: express.Request;
  ownerUid: string;
  authMode: 'firebase' | 'demo-local';
  firebaseAuthTime: number | null;
  rememberMe?: boolean;
  nowMs?: number;
}): Promise<
  | {
      ok: true;
      session: AdminSessionRecord;
      sessionToken: string | null;
      ttlMs: number;
      createdNew: boolean;
    }
  | {
      ok: false;
      status: number;
      code: 'SESSION_REVOKED' | 'SESSION_EXPIRED';
      error: string;
    }
> {
  const nowMs = params.nowMs ?? Date.now();
  await hydrateSessionsStoreIfNeeded();
  await cleanupExpiredAdminSessions(nowMs);

  const store = loadAutopilotStore();
  if (!Array.isArray(store.adminSessions)) {
    store.adminSessions = [];
  }

  const observedIp = resolveTrustedClientIp(params.req);
  const parsedUa = parseAdminUserAgent(params.req.header('user-agent'));
  const ttlMs = params.rememberMe ? REMEMBERED_SESSION_TTL_MS : DEFAULT_SESSION_TTL_MS;

  // 1. Check if caller already presented a session credential
  const presented = extractPresentedSessionCredential(params.req);
  if (presented) {
    const existing = store.adminSessions.find((s) => s.sessionId === presented.sessionId);
    if (existing && timingSafeHexEquals(hashSessionSecret(presented.rawSecret), existing.tokenHash)) {
      if (existing.ownerUid === params.ownerUid && existing.status === 'active') {
        // Notice: changing IP (e.g. VPN / mobile) does NOT terminate the session!
        existing.lastIpAddress = observedIp;
        existing.lastActivityAt = new Date(nowMs).toISOString();
        existing.userAgent = parsedUa.userAgent || existing.userAgent;
        existing.browser = parsedUa.browser !== 'Unknown Browser' ? parsedUa.browser : existing.browser;
        existing.os = parsedUa.os !== 'Unknown OS' ? parsedUa.os : existing.os;
        existing.deviceType =
          parsedUa.deviceType !== 'Unknown' ? parsedUa.deviceType : existing.deviceType;
        saveAutopilotStore(store);
        const persisted = await saveAdminSessionToAdminFirestore(existing);
        if (isAutopilotFirestoreMode() && !persisted) {
          throw new Error('Admin session activity could not be saved to durable Firestore storage.');
        }

        return {
          ok: true,
          session: existing,
          sessionToken: `${existing.sessionId}.${presented.rawSecret}`,
          ttlMs,
          createdNew: false,
        };
      }

      // If existing session was revoked and user has NOT performed a newer Firebase login, block re-issue
      if (existing.status === 'revoked') {
        const hasNewerFirebaseLogin =
          params.authMode === 'firebase' &&
          params.firebaseAuthTime !== null &&
          existing.firebaseAuthTime !== null &&
          params.firebaseAuthTime > existing.firebaseAuthTime;

        if (!hasNewerFirebaseLogin) {
          return {
            ok: false,
            status: 401,
            code: 'SESSION_REVOKED',
            error: 'This admin session was terminated remotely. Please sign in again.',
          };
        }
      }
    }
  }

  // 2. Also prevent a stale revoked Firebase ID token (without cookie) from quietly minting a new session
  if (params.authMode === 'firebase' && params.firebaseAuthTime !== null) {
    const revokedSameLogin = store.adminSessions.find(
      (s) =>
        s.ownerUid === params.ownerUid &&
        s.authMode === 'firebase' &&
        s.firebaseAuthTime === params.firebaseAuthTime &&
        s.status === 'revoked' &&
        s.revokeReason !== 'manual-logout'
    );
    if (revokedSameLogin) {
      return {
        ok: false,
        status: 401,
        code: 'SESSION_REVOKED',
        error: 'This login session was terminated remotely. Please sign in again.',
      };
    }
  }

  // 3. Create a brand new unique server-managed session
  const sessionId = `sess_${crypto.randomUUID().replace(/-/g, '')}`;
  const rawSecret = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionSecret(rawSecret);
  const nowIso = new Date(nowMs).toISOString();

  const newSession: AdminSessionRecord = {
    sessionId,
    ownerUid: params.ownerUid,
    tokenHash,
    firebaseAuthTime: params.firebaseAuthTime,
    authMode: params.authMode,
    ipAddress: observedIp,
    lastIpAddress: observedIp,
    userAgent: parsedUa.userAgent,
    browser: parsedUa.browser,
    os: parsedUa.os,
    deviceType: parsedUa.deviceType,
    loginAt: nowIso,
    lastActivityAt: nowIso,
    expiresAt: new Date(nowMs + ttlMs).toISOString(),
    status: 'active',
    revokedAt: null,
    revokedBySessionId: null,
    revokeReason: null,
  };

  store.adminSessions = [newSession, ...store.adminSessions].slice(0, MAX_STORED_SESSIONS);
  saveAutopilotStore(store);
  const persisted = await saveAdminSessionToAdminFirestore(newSession);
  if (isAutopilotFirestoreMode() && !persisted) {
    throw new Error('New admin session could not be saved to durable Firestore storage.');
  }

  await appendSecurityEventToStore(
    {
      eventType: 'session-created',
      sessionId: newSession.sessionId,
      actorSessionId: newSession.sessionId,
      ipAddress: observedIp,
      summary: `Admin session started (${newSession.browser} on ${newSession.os}).`,
    },
    nowMs
  );

  return {
    ok: true,
    session: newSession,
    sessionToken: `${sessionId}.${rawSecret}`,
    ttlMs,
    createdNew: true,
  };
}

export async function listOwnerAdminSessions(params: {
  ownerUid: string;
  currentSessionId: string | null;
  nowMs?: number;
}): Promise<{
  sessions: PublicAdminSessionView[];
  recentSecurityEvents: AdminSecurityEvent[];
}> {
  const nowMs = params.nowMs ?? Date.now();
  await hydrateSessionsStoreIfNeeded();
  cleanupExpiredAdminSessions(nowMs);

  const store = loadAutopilotStore();
  const ownerSessions = (store.adminSessions || [])
    .filter((s) => s.ownerUid === params.ownerUid)
    .sort((a, b) => {
      if (a.sessionId === params.currentSessionId) return -1;
      if (b.sessionId === params.currentSessionId) return 1;
      if (a.status === 'active' && b.status !== 'active') return -1;
      if (b.status === 'active' && a.status !== 'active') return 1;
      return Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt);
    })
    .map((s) => toPublicAdminSessionView(s, params.currentSessionId));

  const recentSecurityEvents = (store.adminSecurityEvents || []).slice(0, 20);

  return {
    sessions: ownerSessions,
    recentSecurityEvents,
  };
}

export async function touchAdminSessionActivity(params: {
  sessionId: string;
  observedIp: string;
  nowMs?: number;
}): Promise<AdminSessionRecord | null> {
  const nowMs = params.nowMs ?? Date.now();
  const store = loadAutopilotStore();
  const target = store.adminSessions?.find((s) => s.sessionId === params.sessionId);
  if (!target || target.status !== 'active') return null;

  target.lastActivityAt = new Date(nowMs).toISOString();
  // IP transitions (e.g. mobile roam / VPN) update observed IP without disconnecting session
  if (params.observedIp && params.observedIp !== 'Unknown') {
    target.lastIpAddress = params.observedIp;
  }
  saveAutopilotStore(store);
  const persisted = await saveAdminSessionToAdminFirestore(target);
  if (isAutopilotFirestoreMode() && !persisted) {
    throw new Error('Admin session activity could not be saved to durable Firestore storage.');
  }
  return target;
}

export async function revokeSingleAdminSession(params: {
  ownerUid: string;
  targetSessionId: string;
  actorSessionId: string;
  actorIp: string;
  reason?: AdminSessionRevokeReason;
  allowSelf?: boolean;
  nowMs?: number;
}): Promise<
  | { ok: true; revokedSession: AdminSessionRecord }
  | { ok: false; status: number; error: string }
> {
  const nowMs = params.nowMs ?? Date.now();
  if (!isValidAdminSessionId(params.targetSessionId)) {
    return { ok: false, status: 400, error: 'Invalid session ID format.' };
  }

  if (!params.allowSelf && params.targetSessionId === params.actorSessionId) {
    return {
      ok: false,
      status: 400,
      error: 'Cannot remotely close your current active session. Use Sign Out instead.',
    };
  }

  const store = loadAutopilotStore();
  const target = store.adminSessions?.find((s) => s.sessionId === params.targetSessionId);
  if (!target) {
    return { ok: false, status: 404, error: 'Target admin session was not found.' };
  }

  if (target.ownerUid !== params.ownerUid || target.ownerUid !== AUTHORIZED_OWNER_UID) {
    return { ok: false, status: 403, error: 'Access denied: session belongs to a different owner.' };
  }

  if (target.status === 'active') {
    target.status = 'revoked';
    target.revokedAt = new Date(nowMs).toISOString();
    target.revokedBySessionId = params.actorSessionId;
    target.revokeReason = params.reason || 'manual-remote';
    saveAutopilotStore(store);
    const persisted = await saveAdminSessionToAdminFirestore(target);
    if (isAutopilotFirestoreMode() && !persisted) {
      throw new Error('Revoked admin session could not be saved to durable Firestore storage.');
    }

    await appendSecurityEventToStore(
      {
        eventType:
          params.reason === 'manual-logout' || params.reason === 'inactivity-timeout'
            ? 'session-signed-out'
            : 'session-revoked',
        sessionId: target.sessionId,
        actorSessionId: params.actorSessionId,
        ipAddress: params.actorIp,
        summary:
          params.reason === 'manual-logout'
            ? `Admin signed out cleanly (${target.browser} on ${target.os}).`
            : params.reason === 'inactivity-timeout'
            ? `Admin session signed out due to inactivity (${target.browser} on ${target.os}).`
            : `Closed admin session remotely (${target.browser} on ${target.os}).`,
      },
      nowMs
    );
  }

  return { ok: true, revokedSession: target };
}

export async function revokeAllOtherOwnerSessions(params: {
  ownerUid: string;
  currentSessionId: string;
  actorIp: string;
  nowMs?: number;
}): Promise<{ revokedCount: number }> {
  const nowMs = params.nowMs ?? Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const store = loadAutopilotStore();
  let revokedCount = 0;

  for (const session of store.adminSessions || []) {
    if (
      session.ownerUid === params.ownerUid &&
      session.sessionId !== params.currentSessionId &&
      session.status === 'active'
    ) {
      session.status = 'revoked';
      session.revokedAt = nowIso;
      session.revokedBySessionId = params.currentSessionId;
      session.revokeReason = 'sign-out-all-others';
      revokedCount += 1;
      const persisted = await saveAdminSessionToAdminFirestore(session);
      if (isAutopilotFirestoreMode() && !persisted) {
        throw new Error('Admin session revocation could not be saved to durable Firestore storage.');
      }
    }
  }

  if (revokedCount > 0) {
    saveAutopilotStore(store);
    await appendSecurityEventToStore(
      {
        eventType: 'sessions-revoked-all-others',
        sessionId: null,
        actorSessionId: params.currentSessionId,
        ipAddress: params.actorIp,
        summary: `Signed out ${revokedCount} other active admin session${revokedCount === 1 ? '' : 's'}.`,
      },
      nowMs
    );
  }

  return { revokedCount };
}
