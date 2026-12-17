export type AdminSessionStatus = 'active' | 'revoked' | 'expired';

export type AdminDeviceType = 'Desktop' | 'Mobile' | 'Tablet' | 'Unknown';

export type AdminSessionRevokeReason =
  | 'manual-remote'
  | 'sign-out-all-others'
  | 'manual-logout'
  | 'inactivity-timeout'
  | 'expired';

export interface PublicAdminSessionView {
  sessionId: string;
  authMode: 'firebase' | 'demo-local';
  ipAddress: string;
  lastIpAddress: string;
  browser: string;
  os: string;
  deviceType: AdminDeviceType;
  loginAt: string;
  lastActivityAt: string;
  expiresAt: string;
  status: AdminSessionStatus;
  revokedAt: string | null;
  revokeReason: AdminSessionRevokeReason | null;
  isCurrent: boolean;
}

export interface AdminSecurityEvent {
  id: string;
  timestamp: string;
  eventType:
    | 'session-created'
    | 'session-revoked'
    | 'sessions-revoked-all-others'
    | 'session-signed-out'
    | 'session-expired'
    | 'revoked-session-rejected'
    | 'invalid-session-rejected';
  sessionId: string | null;
  actorSessionId: string | null;
  ipAddress: string;
  summary: string;
}

export interface ParsedUserAgentInfo {
  userAgent: string;
  browser: string;
  os: string;
  deviceType: AdminDeviceType;
}

export function isValidAdminSessionId(id: string): boolean {
  return typeof id === 'string' && /^sess_[a-zA-Z0-9_-]{8,80}$/.test(id.trim());
}

/**
 * Parses standard browser, OS, and device category strictly from the HTTP User-Agent string.
 * Never performs invasive browser/hardware fingerprinting.
 */
export function parseAdminUserAgent(rawUserAgent: unknown): ParsedUserAgentInfo {
  const ua = typeof rawUserAgent === 'string' ? rawUserAgent.trim().slice(0, 512) : '';
  if (!ua) {
    return {
      userAgent: '',
      browser: 'Unknown Browser',
      os: 'Unknown OS',
      deviceType: 'Unknown',
    };
  }

  let os = 'Unknown OS';
  if (/Windows NT 10\.0|Windows NT 11\.0/i.test(ua)) {
    os = 'Windows';
  } else if (/Windows/i.test(ua)) {
    os = 'Windows';
  } else if (/iPhone|iPod/i.test(ua)) {
    os = 'iOS';
  } else if (/iPad/i.test(ua)) {
    os = 'iPadOS';
  } else if (/Android/i.test(ua)) {
    os = 'Android';
  } else if (/CrOS/i.test(ua)) {
    os = 'ChromeOS';
  } else if (/Mac OS X|Macintosh/i.test(ua)) {
    os = 'macOS';
  } else if (/Linux/i.test(ua)) {
    os = 'Linux';
  }

  let deviceType: AdminDeviceType = 'Desktop';
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = 'Tablet';
  } else if (/Mobi|iPhone|iPod|Android.*Mobile|Windows Phone/i.test(ua)) {
    deviceType = 'Mobile';
  } else if (os === 'Unknown OS' && /curl|node|undici|fetch|postman|insomnia|bot/i.test(ua)) {
    deviceType = 'Unknown';
  }

  let browser = 'Unknown Browser';
  const edg = /Edg(?:A|iOS)?\/(\d+)/i.exec(ua);
  const opr = /(?:OPR|Opera)\/(\d+)/i.exec(ua);
  const brave = /Brave\/(\d+)/i.exec(ua);
  const chrome = /(?:Chrome|CriOS)\/(\d+)/i.exec(ua);
  const firefox = /(?:Firefox|FxiOS)\/(\d+)/i.exec(ua);
  const safari = /Version\/(\d+)(?:\.\d+)?\s+Safari\//i.exec(ua);

  if (edg) {
    browser = `Edge ${edg[1]}`;
  } else if (opr) {
    browser = `Opera ${opr[1]}`;
  } else if (brave) {
    browser = `Brave ${brave[1]}`;
  } else if (chrome && !/Edg|OPR/i.test(ua)) {
    browser = `Chrome ${chrome[1]}`;
  } else if (firefox) {
    browser = `Firefox ${firefox[1]}`;
  } else if (safari && !/Chrome|CriOS|Android/i.test(ua)) {
    browser = `Safari ${safari[1]}`;
  } else if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) {
    browser = 'Safari';
  } else if (/node|undici|curl/i.test(ua)) {
    browser = 'Automated Client';
  }

  return {
    userAgent: ua,
    browser,
    os,
    deviceType,
  };
}

export function formatSessionTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Unknown';
  return new Date(ms).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeActivity(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return 'Unknown';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Unknown';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}
