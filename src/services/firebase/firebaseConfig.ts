export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  firestoreDatabaseId?: string;
}

export interface FirebaseConfigStatus {
  configured: boolean;
  source: 'applet-config' | 'env' | 'none';
  projectId: string | null;
  databaseId: string | null;
  missingFields: string[];
  setupMessage: string;
}

const PLACEHOLDER_PATTERN = /^(MY_|YOUR_|REPLACE_|demo-|placeholder|remixed-project-id)/i;

function cleanValue(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_PATTERN.test(trimmed)) return '';
  return trimmed;
}

/**
 * Optional runtime discovery of /firebase-applet-config.json without breaking builds
 * when the file has not been provisioned yet.
 */
function readAppletConfigFile(): FirebaseWebConfig | null {
  try {
    const modules = import.meta.glob('/firebase-applet-config.json', { eager: true }) as Record<
      string,
      { default?: Partial<FirebaseWebConfig> } | Partial<FirebaseWebConfig>
    >;
    const rawEntry = modules['/firebase-applet-config.json'];
    if (!rawEntry) return null;
    const raw =
      'default' in rawEntry && rawEntry.default ? rawEntry.default : (rawEntry as Partial<FirebaseWebConfig>);

    const apiKey = cleanValue(raw.apiKey);
    const authDomain = cleanValue(raw.authDomain);
    const projectId = cleanValue(raw.projectId);
    const appId = cleanValue(raw.appId);

    if (!apiKey || !authDomain || !projectId || !appId) {
      return null;
    }

    return {
      apiKey,
      authDomain,
      projectId,
      storageBucket: cleanValue(raw.storageBucket) || undefined,
      messagingSenderId: cleanValue(raw.messagingSenderId) || undefined,
      appId,
      firestoreDatabaseId: cleanValue(raw.firestoreDatabaseId) || undefined,
    };
  } catch {
    return null;
  }
}

function readEnvConfig(): { config: FirebaseWebConfig | null; missingFields: string[] } {
  const env: Partial<ImportMetaEnv> =
    typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
  const apiKey = cleanValue(env.VITE_FIREBASE_API_KEY);
  const authDomain = cleanValue(env.VITE_FIREBASE_AUTH_DOMAIN);
  const projectId = cleanValue(env.VITE_FIREBASE_PROJECT_ID);
  const appId = cleanValue(env.VITE_FIREBASE_APP_ID);
  const storageBucket = cleanValue(env.VITE_FIREBASE_STORAGE_BUCKET);
  const messagingSenderId = cleanValue(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const firestoreDatabaseId = cleanValue(env.VITE_FIREBASE_DATABASE_ID);

  const missingFields: string[] = [];
  if (!apiKey) missingFields.push('VITE_FIREBASE_API_KEY');
  if (!authDomain) missingFields.push('VITE_FIREBASE_AUTH_DOMAIN');
  if (!projectId) missingFields.push('VITE_FIREBASE_PROJECT_ID');
  if (!appId) missingFields.push('VITE_FIREBASE_APP_ID');

  if (missingFields.length > 0) {
    return { config: null, missingFields };
  }

  return {
    config: {
      apiKey,
      authDomain,
      projectId,
      storageBucket: storageBucket || undefined,
      messagingSenderId: messagingSenderId || undefined,
      appId,
      firestoreDatabaseId: firestoreDatabaseId || undefined,
    },
    missingFields: [],
  };
}

export function resolveFirebaseWebConfig(): FirebaseWebConfig | null {
  return readAppletConfigFile() ?? readEnvConfig().config;
}

export function getFirebaseConfigStatus(): FirebaseConfigStatus {
  const appletConfig = readAppletConfigFile();
  if (appletConfig) {
    return {
      configured: true,
      source: 'applet-config',
      projectId: appletConfig.projectId,
      databaseId: appletConfig.firestoreDatabaseId || '(default)',
      missingFields: [],
      setupMessage:
        'Firebase web configuration detected. Owner sign-in via Firebase Authentication is required to access live Firestore collections.',
    };
  }

  const envResult = readEnvConfig();
  if (envResult.config) {
    return {
      configured: true,
      source: 'env',
      projectId: envResult.config.projectId,
      databaseId: envResult.config.firestoreDatabaseId || '(default)',
      missingFields: [],
      setupMessage:
        'Firebase environment configuration detected. Owner sign-in via Firebase Authentication is required to access live Firestore collections.',
    };
  }

  return {
    configured: false,
    source: 'none',
    projectId: null,
    databaseId: null,
    missingFields: envResult.missingFields,
    setupMessage:
      'Firebase credentials are not configured yet. The Owner Dashboard is running in Demo Mode with temporary browser storage. Configure Firebase credentials (via Firebase setup or VITE_FIREBASE_* environment variables) and deploy firestore.rules to activate permanent database persistence.',
  };
}
