export interface AdminAutoLogoutSettings {
  autoLogoutEnabled: boolean;
  inactivityTimeoutMinutes: number;
  warningBeforeLogoutSeconds: number;
  updatedAt?: string;
}

export const MIN_INACTIVITY_TIMEOUT_MINUTES = 1;
export const MAX_INACTIVITY_TIMEOUT_MINUTES = 60;
export const DEFAULT_INACTIVITY_TIMEOUT_MINUTES = 5;

export const MIN_WARNING_SECONDS = 5;
export const MAX_WARNING_SECONDS = 60;
export const DEFAULT_WARNING_SECONDS = 30;

export const DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS: AdminAutoLogoutSettings = {
  autoLogoutEnabled: true,
  inactivityTimeoutMinutes: DEFAULT_INACTIVITY_TIMEOUT_MINUTES,
  warningBeforeLogoutSeconds: DEFAULT_WARNING_SECONDS,
};

export interface AdminSecurityValidationResult {
  ok: boolean;
  settings?: AdminAutoLogoutSettings;
  error?: string;
}

export function getMaxAllowedWarningSeconds(timeoutMinutes: number): number {
  const safeTimeoutMinutes = Number.isFinite(timeoutMinutes)
    ? Math.max(MIN_INACTIVITY_TIMEOUT_MINUTES, Math.min(MAX_INACTIVITY_TIMEOUT_MINUTES, Math.round(timeoutMinutes)))
    : DEFAULT_INACTIVITY_TIMEOUT_MINUTES;
  return Math.min(MAX_WARNING_SECONDS, safeTimeoutMinutes * 60 - 1);
}

/**
 * Strict validation for client form submission and server PUT /api/autopilot/security-settings.
 * Rejects non-booleans, non-integers, out-of-range timeouts, and warnings >= inactivity timeout.
 */
export function validateAdminAutoLogoutInput(raw: unknown): AdminSecurityValidationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Security settings payload must be a JSON object.' };
  }

  const candidate = raw as Record<string, unknown>;

  if (typeof candidate.autoLogoutEnabled !== 'boolean') {
    return {
      ok: false,
      error: 'Automatic logout toggle must be explicitly enabled or disabled.',
    };
  }

  const rawTimeout = candidate.inactivityTimeoutMinutes;
  if (
    typeof rawTimeout !== 'number' ||
    !Number.isFinite(rawTimeout) ||
    !Number.isInteger(rawTimeout)
  ) {
    return {
      ok: false,
      error: `Inactivity timeout must be a whole number between ${MIN_INACTIVITY_TIMEOUT_MINUTES} and ${MAX_INACTIVITY_TIMEOUT_MINUTES} minutes.`,
    };
  }

  if (rawTimeout < MIN_INACTIVITY_TIMEOUT_MINUTES || rawTimeout > MAX_INACTIVITY_TIMEOUT_MINUTES) {
    return {
      ok: false,
      error: `Inactivity timeout must be between ${MIN_INACTIVITY_TIMEOUT_MINUTES} and ${MAX_INACTIVITY_TIMEOUT_MINUTES} minutes.`,
    };
  }

  const rawWarning = candidate.warningBeforeLogoutSeconds;
  if (
    typeof rawWarning !== 'number' ||
    !Number.isFinite(rawWarning) ||
    !Number.isInteger(rawWarning)
  ) {
    return {
      ok: false,
      error: `Warning countdown must be a whole number between ${MIN_WARNING_SECONDS} and ${MAX_WARNING_SECONDS} seconds.`,
    };
  }

  if (rawWarning < MIN_WARNING_SECONDS || rawWarning > MAX_WARNING_SECONDS) {
    return {
      ok: false,
      error: `Warning countdown must be between ${MIN_WARNING_SECONDS} and ${MAX_WARNING_SECONDS} seconds.`,
    };
  }

  const timeoutTotalSeconds = rawTimeout * 60;
  if (rawWarning >= timeoutTotalSeconds) {
    return {
      ok: false,
      error: `Warning countdown (${rawWarning}s) must be shorter than the selected inactivity timeout (${rawTimeout} min / ${timeoutTotalSeconds}s). Max allowed is ${timeoutTotalSeconds - 1}s.`,
    };
  }

  return {
    ok: true,
    settings: {
      autoLogoutEnabled: candidate.autoLogoutEnabled,
      inactivityTimeoutMinutes: rawTimeout,
      warningBeforeLogoutSeconds: rawWarning,
    },
  };
}

/**
 * Defensive normalizer for persisted/loaded settings: falls back cleanly to safe defaults
 * whenever fields are missing or invalid.
 */
export function sanitizeAdminAutoLogoutSettings(raw: unknown): AdminAutoLogoutSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS };
  }

  const candidate = raw as Record<string, unknown>;
  const autoLogoutEnabled =
    typeof candidate.autoLogoutEnabled === 'boolean'
      ? candidate.autoLogoutEnabled
      : DEFAULT_ADMIN_AUTO_LOGOUT_SETTINGS.autoLogoutEnabled;

  const rawTimeout = Number(candidate.inactivityTimeoutMinutes);
  const inactivityTimeoutMinutes =
    Number.isFinite(rawTimeout) &&
    Number.isInteger(rawTimeout) &&
    rawTimeout >= MIN_INACTIVITY_TIMEOUT_MINUTES &&
    rawTimeout <= MAX_INACTIVITY_TIMEOUT_MINUTES
      ? rawTimeout
      : DEFAULT_INACTIVITY_TIMEOUT_MINUTES;

  const maxWarning = getMaxAllowedWarningSeconds(inactivityTimeoutMinutes);
  const rawWarning = Number(candidate.warningBeforeLogoutSeconds);
  const warningBeforeLogoutSeconds =
    Number.isFinite(rawWarning) &&
    Number.isInteger(rawWarning) &&
    rawWarning >= MIN_WARNING_SECONDS &&
    rawWarning <= maxWarning
      ? rawWarning
      : Math.min(DEFAULT_WARNING_SECONDS, maxWarning);

  const updatedAt =
    typeof candidate.updatedAt === 'string' && candidate.updatedAt.trim()
      ? candidate.updatedAt.trim()
      : undefined;

  return {
    autoLogoutEnabled,
    inactivityTimeoutMinutes,
    warningBeforeLogoutSeconds,
    ...(updatedAt ? { updatedAt } : {}),
  };
}

export function formatActiveAutoLogoutSummary(settings: AdminAutoLogoutSettings): string {
  if (!settings.autoLogoutEnabled) {
    return 'Automatic logout disabled (explicit owner setting — manual sign-out required)';
  }
  const unit = settings.inactivityTimeoutMinutes === 1 ? 'minute' : 'minutes';
  return `${settings.inactivityTimeoutMinutes} ${unit} (${settings.warningBeforeLogoutSeconds}s countdown warning)`;
}
