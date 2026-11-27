import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getAuth, Auth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  setLogLevel,
  Firestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseAppletConfig from '@/firebase-applet-config.json';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email?: string | null;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  };
}

function pickValid(candidate: string | undefined, pattern: RegExp, fallback: string): string {
  const trimmed = (candidate || '').trim();
  if (trimmed && pattern.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function resolveFirebaseConfig() {
  const rawEnvProject = (process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || '').trim();
  const isCustomExternalProject =
    Boolean(rawEnvProject) &&
    /^[a-z][a-z0-9-]{4,29}$/.test(rawEnvProject) &&
    rawEnvProject !== firebaseAppletConfig.projectId;

  if (!isCustomExternalProject && firebaseAppletConfig.apiKey && firebaseAppletConfig.projectId) {
    return {
      apiKey: firebaseAppletConfig.apiKey.trim(),
      authDomain: firebaseAppletConfig.authDomain.trim(),
      projectId: firebaseAppletConfig.projectId.trim(),
      storageBucket: firebaseAppletConfig.storageBucket.trim(),
      messagingSenderId: firebaseAppletConfig.messagingSenderId.trim(),
      appId: firebaseAppletConfig.appId.trim(),
      firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId.trim(),
    };
  }

  const envDbId =
    process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_DATABASE_ID;

  return {
    apiKey: pickValid(
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      /^AIza[0-9A-Za-z_-]{33,45}$/,
      firebaseAppletConfig.apiKey
    ),
    authDomain: pickValid(
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      /^[a-z0-9.-]+\.(firebaseapp\.com|web\.app)$/i,
      firebaseAppletConfig.authDomain
    ),
    projectId: pickValid(
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      /^[a-z][a-z0-9-]{4,29}$/,
      firebaseAppletConfig.projectId
    ),
    storageBucket: pickValid(
      process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      /^[a-z0-9._-]+\.(firebasestorage\.app|appspot\.com)$/i,
      firebaseAppletConfig.storageBucket
    ),
    messagingSenderId: pickValid(
      process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      /^\d{6,20}$/,
      firebaseAppletConfig.messagingSenderId
    ),
    appId: pickValid(
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
      /^1:\d+:web:[a-f0-9]+$/i,
      firebaseAppletConfig.appId
    ),
    firestoreDatabaseId: pickValid(
      envDbId,
      /^(\(default\)|ai-studio-[a-z0-9-]+)$/i,
      firebaseAppletConfig.firestoreDatabaseId
    ),
  };
}

export function isFirebaseConfigured(): boolean {
  const cfg = resolveFirebaseConfig();
  return Boolean(cfg.apiKey && cfg.projectId && cfg.appId);
}

function createFirebaseApp(): FirebaseApp {
  const cfg = resolveFirebaseConfig();
  if (getApps().length > 0) {
    return getApp();
  }
  return initializeApp({
    apiKey: cfg.apiKey,
    authDomain: cfg.authDomain,
    projectId: cfg.projectId,
    storageBucket: cfg.storageBucket,
    messagingSenderId: cfg.messagingSenderId,
    appId: cfg.appId,
  });
}

function createFirestoreInstance(firebaseApp: FirebaseApp): Firestore {
  const cfg = resolveFirebaseConfig();
  const databaseId = cfg.firestoreDatabaseId || '(default)';
  try {
    setLogLevel('silent');
  } catch {
    // Ignore if log level setting is unavailable
  }
  try {
    return initializeFirestore(
      firebaseApp,
      {
        experimentalAutoDetectLongPolling: true,
        ignoreUndefinedProperties: true,
      },
      databaseId
    );
  } catch {
    return getFirestore(firebaseApp, databaseId);
  }
}

export const app: FirebaseApp = createFirebaseApp();
export const auth: Auth = getAuth(app);
export const db: Firestore = createFirestoreInstance(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

async function testConnection() {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore operating in offline-first cache mode until network stabilizes.');
    }
  }
}
void testConnection();

export function getFirebaseApp(): FirebaseApp {
  return app;
}

export function getFirebaseAuth(): Auth {
  return auth;
}

export function getFirestoreDb(): Firestore {
  return db;
}

/**
 * Standardized Firestore error handler that logs structured diagnostics in dev
 * without exposing raw secrets in production.
 */
export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid,
      emailVerified: currentUser?.emailVerified,
      isAnonymous: currentUser?.isAnonymous,
      tenantId: currentUser?.tenantId,
      providerInfo:
        currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          displayName: provider.displayName,
          email: provider.email,
          photoUrl: provider.photoURL,
        })) || [],
    },
    operationType,
    path,
  };

  if (process.env.NODE_ENV !== 'production') {
    console.warn('Firestore Error:', errInfo.operationType, errInfo.path, errInfo.error);
  }
  throw new Error(JSON.stringify(errInfo));
}

export function parseFirestoreErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);
  try {
    const parsed = JSON.parse(raw) as FirestoreErrorInfo;
    if (
      parsed.error?.includes('Missing or insufficient permissions') ||
      parsed.error?.includes('permission-denied')
    ) {
      return 'Missing or insufficient permissions.';
    }
    return parsed.error || 'Database operation failed.';
  } catch {
    if (
      raw.includes('Missing or insufficient permissions') ||
      raw.includes('permission-denied')
    ) {
      return 'Missing or insufficient permissions.';
    }
    return raw || 'An unexpected error occurred.';
  }
}

/**
 * Verifies live network connectivity to Firestore.
 */
export async function testFirestoreConnection(): Promise<{
  connected: boolean;
  error?: string;
}> {
  try {
    await getDocFromServer(doc(db, '_connection_probe', 'ping'));
    return { connected: true };
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error);
    if (
      msg.includes('Missing or insufficient permissions') ||
      msg.includes('permission-denied')
    ) {
      return { connected: true };
    }
    if (msg.includes('the client is offline')) {
      return {
        connected: false,
        error: 'Firestore client is offline or unable to reach Google Cloud.',
      };
    }
    return { connected: false, error: msg };
  }
}

/**
 * Deterministic 1:1 conversation ID from two UIDs (`dm_{minUid}_{maxUid}`).
 */
export function buildDirectConversationId(uid1: string, uid2: string): string {
  const [a, b] = [uid1, uid2].sort();
  return `dm_${a}_${b}`;
}

/**
 * Returns sorted [participantA, participantB] tuple.
 */
export function getSortedParticipants(
  uid1: string,
  uid2: string
): [string, string] {
  const [a, b] = [uid1, uid2].sort();
  return [a, b];
}
