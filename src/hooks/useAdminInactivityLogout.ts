import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdminAutoLogoutSettings,
  sanitizeAdminAutoLogoutSettings,
} from '../utils/adminSecuritySettings';

export const ADMIN_SYNC_CHANNEL_NAME = 'finovax_admin_session_sync';
export const ADMIN_ACTIVITY_PING_KEY = 'aia_admin_activity_ping_v1';
export const ADMIN_LOGOUT_PING_KEY = 'aia_admin_logout_ping_v1';

export type AdminLogoutReason = 'inactivity' | 'manual' | 'remote-revoked' | 'session-expired';

export type AdminSyncMessage =
  | { type: 'activity'; at: number; senderId: string }
  | { type: 'logout'; reason: AdminLogoutReason; at: number; senderId: string }
  | { type: 'settings-updated'; settings: AdminAutoLogoutSettings; at: number; senderId: string };

export interface InactivityEvaluation {
  phase: 'disabled' | 'active' | 'warning' | 'expired';
  warningVisible: boolean;
  secondsRemaining: number;
  deadlineAtMs: number | null;
  warningStartsAtMs: number | null;
}

export interface InactivityControllerOptions {
  authenticated: boolean;
  settings: AdminAutoLogoutSettings;
  now?: () => number;
  throttleMs?: number;
  onStateChange?: (evalState: InactivityEvaluation) => void;
  onAutoLogout?: () => void;
  onBroadcast?: (msg: AdminSyncMessage) => void;
}

function createSenderId(): string {
  return `tab-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
}

/**
 * Pure, deterministic core inactivity state machine used by both the React hook
 * and automated test suites (supports fake clocks and simulated multi-tab events).
 */
export function createInactivityController(options: InactivityControllerOptions) {
  const now = options.now ?? (() => Date.now());
  const throttleMs = options.throttleMs ?? 1000;
  const senderId = createSenderId();

  let authenticated = options.authenticated;
  let settings = sanitizeAdminAutoLogoutSettings(options.settings);
  let lastActivityAtMs = now();
  let lastBroadcastAtMs = 0;
  let expiredTriggered = false;
  let lastWarningVisible = false;
  let lastSecondsRemaining = 0;

  const computeEvaluation = (currentMs: number): InactivityEvaluation => {
    if (!authenticated || !settings.autoLogoutEnabled) {
      return {
        phase: 'disabled',
        warningVisible: false,
        secondsRemaining: 0,
        deadlineAtMs: null,
        warningStartsAtMs: null,
      };
    }

    const timeoutMs = settings.inactivityTimeoutMinutes * 60_000;
    const warningMs = settings.warningBeforeLogoutSeconds * 1000;
    const deadlineAtMs = lastActivityAtMs + timeoutMs;
    const warningStartsAtMs = deadlineAtMs - warningMs;

    if (currentMs >= deadlineAtMs) {
      return {
        phase: 'expired',
        warningVisible: false,
        secondsRemaining: 0,
        deadlineAtMs,
        warningStartsAtMs,
      };
    }

    if (currentMs >= warningStartsAtMs) {
      const secondsRemaining = Math.max(1, Math.ceil((deadlineAtMs - currentMs) / 1000));
      return {
        phase: 'warning',
        warningVisible: true,
        secondsRemaining,
        deadlineAtMs,
        warningStartsAtMs,
      };
    }

    return {
      phase: 'active',
      warningVisible: false,
      secondsRemaining: Math.ceil((deadlineAtMs - currentMs) / 1000),
      deadlineAtMs,
      warningStartsAtMs,
    };
  };

  const emitChangeIfNeeded = (evalState: InactivityEvaluation, force = false) => {
    if (
      force ||
      evalState.warningVisible !== lastWarningVisible ||
      (evalState.warningVisible && evalState.secondsRemaining !== lastSecondsRemaining)
    ) {
      lastWarningVisible = evalState.warningVisible;
      lastSecondsRemaining = evalState.secondsRemaining;
      options.onStateChange?.(evalState);
    }
  };

  const evaluate = (): InactivityEvaluation => {
    const currentMs = now();
    const evalState = computeEvaluation(currentMs);
    emitChangeIfNeeded(evalState);

    if (evalState.phase === 'expired' && !expiredTriggered) {
      expiredTriggered = true;
      options.onBroadcast?.({
        type: 'logout',
        reason: 'inactivity',
        at: currentMs,
        senderId,
      });
      options.onAutoLogout?.();
    }

    return evalState;
  };

  const recordUserActivity = (forceReset = false): boolean => {
    if (!authenticated || !settings.autoLogoutEnabled || expiredTriggered) {
      return false;
    }

    const currentMs = now();
    const currentEval = computeEvaluation(currentMs);

    // Passive cursor movement while warning modal is visible shouldn't accidentally hide it;
    // explicit Stay Logged In (forceReset=true) resets from warning state cleanly.
    if (currentEval.warningVisible && !forceReset) {
      return false;
    }

    lastActivityAtMs = currentMs;
    const nextEval = computeEvaluation(currentMs);
    emitChangeIfNeeded(nextEval, true);

    if (forceReset || currentMs - lastBroadcastAtMs >= throttleMs) {
      lastBroadcastAtMs = currentMs;
      options.onBroadcast?.({
        type: 'activity',
        at: currentMs,
        senderId,
      });
    }

    return true;
  };

  const stayLoggedIn = () => {
    if (!authenticated) return;
    expiredTriggered = false;
    recordUserActivity(true);
  };

  const updateSettings = (next: AdminAutoLogoutSettings, broadcast = true) => {
    settings = sanitizeAdminAutoLogoutSettings(next);
    expiredTriggered = false;
    const currentMs = now();
    // Apply immediately from the moment the owner saves settings
    lastActivityAtMs = currentMs;
    const evalState = computeEvaluation(currentMs);
    emitChangeIfNeeded(evalState, true);

    if (broadcast && authenticated) {
      options.onBroadcast?.({
        type: 'settings-updated',
        settings,
        at: currentMs,
        senderId,
      });
    }
  };

  const setAuthenticated = (nextAuth: boolean) => {
    authenticated = nextAuth;
    expiredTriggered = false;
    lastActivityAtMs = now();
    emitChangeIfNeeded(computeEvaluation(lastActivityAtMs), true);
  };

  const receiveRemoteMessage = (msg: AdminSyncMessage): { logoutReason?: AdminLogoutReason; settings?: AdminAutoLogoutSettings } => {
    if (!msg || msg.senderId === senderId) return {};

    if (msg.type === 'activity' && authenticated && settings.autoLogoutEnabled && !expiredTriggered) {
      if (msg.at > lastActivityAtMs) {
        lastActivityAtMs = msg.at;
        emitChangeIfNeeded(computeEvaluation(now()), true);
      }
      return {};
    }

    if (msg.type === 'settings-updated') {
      updateSettings(msg.settings, false);
      return { settings: sanitizeAdminAutoLogoutSettings(msg.settings) };
    }

    if (msg.type === 'logout' && !expiredTriggered) {
      expiredTriggered = true;
      return { logoutReason: msg.reason };
    }

    return {};
  };

  const getSenderId = () => senderId;
  const getSettings = () => settings;
  const getLastActivityAtMs = () => lastActivityAtMs;

  return {
    evaluate,
    recordUserActivity,
    stayLoggedIn,
    updateSettings,
    setAuthenticated,
    receiveRemoteMessage,
    getSenderId,
    getSettings,
    getLastActivityAtMs,
  };
}

export interface UseAdminInactivityLogoutParams {
  authenticated: boolean;
  settings: AdminAutoLogoutSettings;
  onAutoLogout: () => void;
  onRemoteLogout: (reason: AdminLogoutReason) => void;
  onRemoteSettingsUpdate: (settings: AdminAutoLogoutSettings) => void;
}

export interface UseAdminInactivityLogoutResult {
  warningVisible: boolean;
  secondsRemaining: number;
  stayLoggedIn: () => void;
  broadcastManualLogout: () => void;
  broadcastSettingsUpdated: (settings: AdminAutoLogoutSettings) => void;
}

export function useAdminInactivityLogout({
  authenticated,
  settings,
  onAutoLogout,
  onRemoteLogout,
  onRemoteSettingsUpdate,
}: UseAdminInactivityLogoutParams): UseAdminInactivityLogoutResult {
  const [warningVisible, setWarningVisible] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(0);

  const onAutoLogoutRef = useRef(onAutoLogout);
  const onRemoteLogoutRef = useRef(onRemoteLogout);
  const onRemoteSettingsUpdateRef = useRef(onRemoteSettingsUpdate);
  onAutoLogoutRef.current = onAutoLogout;
  onRemoteLogoutRef.current = onRemoteLogout;
  onRemoteSettingsUpdateRef.current = onRemoteSettingsUpdate;

  const channelRef = useRef<BroadcastChannel | null>(null);
  const controllerRef = useRef<ReturnType<typeof createInactivityController> | null>(null);

  const dispatchCrossTabMessage = useCallback((msg: AdminSyncMessage) => {
    try {
      channelRef.current?.postMessage(msg);
    } catch {
      // Ignore closed channel errors
    }

    // Fallback numeric ping synchronization for contexts without BroadcastChannel.
    // Only numeric timestamps and logout reason pings are stored; no auth data or PII.
    if (typeof window !== 'undefined') {
      try {
        if (msg.type === 'activity') {
          window.localStorage.setItem(ADMIN_ACTIVITY_PING_KEY, String(msg.at));
        } else if (msg.type === 'logout') {
          window.localStorage.removeItem(ADMIN_ACTIVITY_PING_KEY);
          window.localStorage.setItem(ADMIN_LOGOUT_PING_KEY, `${msg.reason}:${msg.at}`);
        }
      } catch {
        // Ignore storage quota / privacy mode errors
      }
    }
  }, []);

  // Create controller once per authenticated session
  useEffect(() => {
    if (!authenticated) {
      setWarningVisible(false);
      setSecondsRemaining(0);
      controllerRef.current = null;
      return;
    }

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(ADMIN_SYNC_CHANNEL_NAME);
      } catch {
        channel = null;
      }
    }
    channelRef.current = channel;

    const controller = createInactivityController({
      authenticated: true,
      settings,
      throttleMs: 1000,
      onStateChange: (evalState) => {
        setWarningVisible(evalState.warningVisible);
        setSecondsRemaining(evalState.secondsRemaining);
      },
      onAutoLogout: () => {
        onAutoLogoutRef.current();
      },
      onBroadcast: dispatchCrossTabMessage,
    });
    controllerRef.current = controller;

    // Broadcast initial fresh login/tab activity so existing idle tabs sync smoothly
    dispatchCrossTabMessage({
      type: 'activity',
      at: Date.now(),
      senderId: controller.getSenderId(),
    });

    if (channel) {
      channel.onmessage = (event: MessageEvent<AdminSyncMessage>) => {
        const outcome = controller.receiveRemoteMessage(event.data);
        if (outcome.settings) {
          onRemoteSettingsUpdateRef.current(outcome.settings);
        }
        if (outcome.logoutReason) {
          onRemoteLogoutRef.current(outcome.logoutReason);
        }
      };
    }

    const handleStoragePing = (event: StorageEvent) => {
      if (event.key === ADMIN_ACTIVITY_PING_KEY && event.newValue) {
        const parsedAt = Number(event.newValue);
        if (Number.isFinite(parsedAt)) {
          controller.receiveRemoteMessage({
            type: 'activity',
            at: parsedAt,
            senderId: 'storage-peer',
          });
        }
      } else if (event.key === ADMIN_LOGOUT_PING_KEY && event.newValue) {
        const rawReason = event.newValue.split(':')[0];
        const reasonPart: AdminLogoutReason =
          rawReason === 'inactivity'
            ? 'inactivity'
            : rawReason === 'remote-revoked'
            ? 'remote-revoked'
            : rawReason === 'session-expired'
            ? 'session-expired'
            : 'manual';
        const outcome = controller.receiveRemoteMessage({
          type: 'logout',
          reason: reasonPart,
          at: Date.now(),
          senderId: 'storage-peer',
        });
        if (outcome.logoutReason) {
          onRemoteLogoutRef.current(outcome.logoutReason);
        }
      }
    };

    window.addEventListener('storage', handleStoragePing);

    return () => {
      window.removeEventListener('storage', handleStoragePing);
      if (channel) {
        try {
          channel.close();
        } catch {
          // Ignore close errors
        }
      }
      channelRef.current = null;
      controllerRef.current = null;
    };
    // Intentionally initialize per authenticated transition; settings updates flow via updateSettings effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authenticated, dispatchCrossTabMessage]);

  // Apply updated security settings immediately when saved or restored from backend
  useEffect(() => {
    const controller = controllerRef.current;
    if (!controller || !authenticated) return;
    controller.updateSettings(settings, false);
  }, [authenticated, settings]);

  // Bind real user activity listeners & countdown ticker ONLY when authenticated & enabled
  useEffect(() => {
    const controller = controllerRef.current;
    if (!authenticated || !settings.autoLogoutEnabled || !controller) {
      setWarningVisible(false);
      setSecondsRemaining(0);
      return;
    }

    const handleUserActivity = () => {
      controller.recordUserActivity(false);
    };

    const passiveOpts: AddEventListenerOptions = { passive: true };
    const activityEvents: (keyof WindowEventMap)[] = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'wheel',
      'touchstart',
      'touchmove',
    ];

    for (const evName of activityEvents) {
      window.addEventListener(evName, handleUserActivity, passiveOpts);
    }

    const intervalId = window.setInterval(() => {
      controller.evaluate();
    }, 500);

    return () => {
      window.clearInterval(intervalId);
      for (const evName of activityEvents) {
        window.removeEventListener(evName, handleUserActivity);
      }
    };
  }, [
    authenticated,
    settings.autoLogoutEnabled,
    settings.inactivityTimeoutMinutes,
    settings.warningBeforeLogoutSeconds,
  ]);

  const stayLoggedIn = useCallback(() => {
    controllerRef.current?.stayLoggedIn();
  }, []);

  const broadcastManualLogout = useCallback(
    (reason: AdminLogoutReason = 'manual') => {
      const senderId = controllerRef.current?.getSenderId() ?? createSenderId();
      dispatchCrossTabMessage({
        type: 'logout',
        reason,
        at: Date.now(),
        senderId,
      });
    },
    [dispatchCrossTabMessage]
  );

  const broadcastSettingsUpdated = useCallback(
    (next: AdminAutoLogoutSettings) => {
      const sanitized = sanitizeAdminAutoLogoutSettings(next);
      controllerRef.current?.updateSettings(sanitized, true);
    },
    []
  );

  return {
    warningVisible,
    secondsRemaining,
    stayLoggedIn,
    broadcastManualLogout,
    broadcastSettingsUpdated,
  };
}
