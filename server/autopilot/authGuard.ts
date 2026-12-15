import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

import { verifyAdminAllowlistViaAdminSdk } from './firestoreStore.ts';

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

async function verifyFirebaseOwnerIdToken(token: string, projectId: string): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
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
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) return false;
  if (payload.aud !== projectId) return false;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return false;
  if (payload.sub !== AUTHORIZED_OWNER_UID) return false;
  if ((payload.email || '').toLowerCase() !== AUTHORIZED_OWNER_EMAIL) return false;
  if (payload.email_verified !== true) return false;

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) return false;

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigBuf = Buffer.from(signatureB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
  if (!verifier.verify(certPem, sigBuf)) return false;

  return verifyAdminAllowlistViaAdminSdk(AUTHORIZED_OWNER_UID);
}

export async function requireOwnerApiAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
): Promise<void> {
  const projectId = resolveConfiguredFirebaseProjectId();
  if (!projectId) {
    // Firebase not configured -> Demo Local Mode only
    if (req.header('x-finovax-demo-owner') === 'true') {
      res.locals.verifiedOwnerUid = AUTHORIZED_OWNER_UID;
      next();
      return;
    }
    res.status(401).json({
      ok: false,
      error: 'Owner authentication is required to access AI Content & Publishing Center.',
    });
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
    const valid = await verifyFirebaseOwnerIdToken(match[1].trim(), projectId);
    if (!valid) {
      res.status(403).json({
        ok: false,
        error: 'Access denied: verified FinovaX Owner Firebase account is required.',
      });
      return;
    }
    res.locals.verifiedOwnerUid = AUTHORIZED_OWNER_UID;
    next();
  } catch (err) {
    res.status(401).json({
      ok: false,
      error: `Authentication check failed: ${err instanceof Error ? err.message : String(err)}`,
    });
  }
}
