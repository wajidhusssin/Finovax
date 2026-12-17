import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { verifyAdminAllowlistViaAdminSdk } from './firestoreStore.ts';
import {
  ADMIN_SESSION_COOKIE_NAME,
  extractPresentedSessionCredential,
  verifyPresentedAdminSession,
} from './sessionManager.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUTHORIZED_OWNER_UID = 'jjSzcoeDcNhewUk5NgL5IyGqU4T2';
const AUTHORIZED_OWNER_EMAIL = 'wajid12.iub@gmail.com';
const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function resolveConfiguredFirebaseProjectId(): string | null {
  const envProj = process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (envProj && !/^(MY_|YOUR_|REPLACE_|demo-|placeholder)/i.test(envProj)) {
    return envProj;
  }

  try {
    const cfgPath = path.resolve(__dirname, '..', '..', 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      const pid = parsed.projectId?.trim();
      if (pid && !/^(MY_|YOUR_|REPLACE_|demo-|placeholder)/i.test(pid)) {
        return pid;
      }
    }
  } catch {
    // Ignore invalid file
  }
  return null;
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const resp = await fetch(GOOGLE_CERTS_URL, { signal: AbortSignal.timeout(8000) });
  if (!resp.ok) {
    throw new Error(`Unable to fetch Firebase verification certificates (${resp.status}).`);
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlSeconds = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = {
    certs,
    expiresAt: Date.now() + Math.max(60, ttlSeconds) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const json = Buffer.from(padded, 'base64').toString('utf8');
  return JSON.parse(json) as T;
}

async function verifyFirebaseOwnerIdToken(
  token: string,
  projectId: string
): Promise<{ valid: true; authTime: number | null } | { valid: false }> {
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false };
  const [headerB64, payloadB64, signatureB64] = parts;

  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    email?: string;
    email_verified?: boolean;
    exp?: number;
    iat?: number;
    auth_time?: number;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) return { valid: false };
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) return { valid: false };
  if (payload.aud !== projectId) return { valid: false };
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return { valid: false };
  if (payload.sub !== AUTHORIZED_OWNER_UID) return { valid: false };
  if ((payload.email || '').toLowerCase() !== AUTHORIZED_OWNER_EMAIL) return { valid: false };
  if (payload.email_verified !== true) return { valid: false };

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) return { valid: false };

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(signatureB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (!verifier.verify(certPem, sigBuf)) return { valid: false };

  const allowed = await verifyAdminAllowlistViaAdminSdk(AUTHORIZED_OWNER_UID);
  if (!allowed) return { valid: false };

  const authTime =
    typeof payload.auth_time === 'number' && Number.isFinite(payload.auth_time)
      ? payload.auth_time
      : typeof payload.iat === 'number' && Number.isFinite(payload.iat)
      ? payload.iat
      : null;

  return { valid: true, authTime };
}

function hasAnySessionHeaderOrCookieAttempt(req: express.Request): boolean {
  if (req.header('x-finovax-session-token') !== undefined) return true;
  if (req.header('x-finovax-session-id') !== undefined) return true;
  const cookieHeader = req.header('cookie') || '';
  return cookieHeader.includes(`${ADMIN_SESSION_COOKIE_NAME}=`);
}

function isSessionRegisterEndpoint(req: express.Request): boolean {
  const cleanPath = (req.path || '').split('?')[0];
  return cleanPath === '/sessions/register' || cleanPath === '/autopilot/sessions/register';
}

function isSessionsManagementEndpoint(req: express.Request): boolean {
  const cleanPath = (req.path || '').split('?')[0];
  return (
    cleanPath === '/sessions' ||
    cleanPath.startsWith('/sessions/') ||
    cleanPath === '/autopilot/sessions' ||
    cleanPath.startsWith('/autopilot/sessions/')
  );
}

export async function requireOwnerApiAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const projectId = resolveConfiguredFirebaseProjectId();
  const isRegisterRoute = isSessionRegisterEndpoint(req);

  if (!projectId) {
    if (process.env.NODE_ENV === 'production') {
      res.status(401).json({
        ok: false,
        error: 'Production owner API requires configured Firebase Authentication.',
      });
      return;
    }

    // Firebase not configured (non-production local development/test only) -> Demo Local Mode only
    if (req.header('x-finovax-demo-owner') !== 'true') {
      res.status(401).json({
        ok: false,
        error: 'Owner authentication is required to access AI Content & Publishing Center.',
      });
      return;
    }

    res.locals.verifiedOwnerUid = AUTHORIZED_OWNER_UID;
    res.locals.authMode = 'demo-local';
    res.locals.firebaseAuthTime = null;

    if (!isRegisterRoute) {
      const mustVerifySession =
        hasAnySessionHeaderOrCookieAttempt(req) ||
        isSessionsManagementEndpoint(req) ||
        req.header('x-finovax-require-session') === 'true' ||
        Boolean(extractPresentedSessionCredential(req));

      if (mustVerifySession) {
        const outcome = await verifyPresentedAdminSession({
          req,
          ownerUid: AUTHORIZED_OWNER_UID,
        });
        if (!outcome.ok) {
          res.status(outcome.status).json({
            ok: false,
            code: outcome.code,
            error: outcome.error,
          });
          return;
        }
        res.locals.adminSession = outcome.session;
      }
    }

    next();
    return;
  }

  const authHeader = req.header('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(authHeader);
  if (!match?.[1]) {
    res.status(401).json({
      ok: false,
      error: 'Missing Firebase Owner ID token. Please sign in to the Owner Dashboard.',
    });
    return;
  }

  try {
    const verification = await verifyFirebaseOwnerIdToken(match[1].trim(), projectId);
    if (!verification.valid) {
      res.status(403).json({
        ok: false,
        error: 'Access denied: verified FinovaX Owner Firebase account is required.',
      });
      return;
    }

    res.locals.verifiedOwnerUid = AUTHORIZED_OWNER_UID;
    res.locals.authMode = 'firebase';
    res.locals.firebaseAuthTime = verification.authTime;

    if (!isRegisterRoute) {
      const outcome = await verifyPresentedAdminSession({
        req,
        ownerUid: AUTHORIZED_OWNER_UID,
        firebaseAuthTime: verification.authTime,
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({
          ok: false,
          code: outcome.code,
          error: outcome.error,
        });
        return;
      }
      res.locals.adminSession = outcome.session;
    }

    next();
  } catch {
    res.status(401).json({
      ok: false,
      error: 'Owner session verification failed. Please sign in again.',
    });
  }
}
