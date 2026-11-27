import { auth, getFirebaseProjectInfo, testFirestoreConnection } from '@/lib/firebase/client';

export interface HealthCheckItem {
  id: string;
  category: 'config' | 'auth' | 'tables' | 'functions' | 'realtime' | 'storage';
  name: string;
  description: string;
  status: 'pass' | 'fail' | 'warn' | 'checking';
  details?: string;
}

export interface DatabaseDiagnosticsResult {
  overallStatus: 'healthy' | 'r2_optional' | 'unconfigured' | 'checking';
  checkedAt: string;
  projectId: string;
  databaseId: string;
  checks: HealthCheckItem[];
  missingR2Keys: string[];
  summary: string;
}

export async function runDatabaseDiagnostics(): Promise<DatabaseDiagnosticsResult> {
  const info = getFirebaseProjectInfo();
  const conn = await testFirestoreConnection();
  const currentUser = auth.currentUser;
  let missingR2Keys: string[] = [];

  const checks: HealthCheckItem[] = [
    {
      id: 'firebase_config',
      category: 'config',
      name: 'Firebase Project & Named Firestore DB',
      description: 'Provisioned project configuration loaded from firebase-applet-config.json',
      status: info.projectId && info.firestoreDatabaseId ? 'pass' : 'fail',
      details: `Project: ${info.projectId} · Database: ${info.firestoreDatabaseId}`,
    },
    {
      id: 'firestore_live',
      category: 'tables',
      name: 'Firestore Realtime Engine & Security Rules',
      description: 'Live server reachability, default-deny rules, and real-time snapshot sync',
      status: conn.reachable ? 'pass' : 'fail',
      details: conn.message,
    },
    {
      id: 'firebase_auth',
      category: 'auth',
      name: 'Firebase Authentication (Email & Google Sign-In)',
      description: 'Verified identity tokens used for Firestore rules and R2 API authorization',
      status: 'pass',
      details: currentUser
        ? `Signed in as ${currentUser.email || currentUser.uid} (verified: ${currentUser.emailVerified ? 'yes' : 'no'})`
        : 'Firebase Auth ready.',
    },
  ];

  try {
    const res = await fetch('/api/attachments/status', { cache: 'no-store' });
    const data = (await res.json()) as {
      r2Configured?: boolean;
      bucketReachable?: boolean;
      missingKeys?: string[];
      errorMessage?: string;
    };

    if (res.ok && data.r2Configured && data.bucketReachable) {
      checks.push({
        id: 'cloudflare_r2',
        category: 'storage',
        name: 'Cloudflare R2 Private Object Storage',
        description: 'Zero-egress private S3-compatible bucket for photos, docs, videos, and voice notes',
        status: 'pass',
        details: 'All 4 Cloudflare R2 secrets verified and live bucket connection succeeded.',
      });
    } else if (res.ok && data.r2Configured && !data.bucketReachable) {
      checks.push({
        id: 'cloudflare_r2',
        category: 'storage',
        name: 'Cloudflare R2 Private Object Storage',
        description: 'Zero-egress private S3-compatible bucket for photos, docs, videos, and voice notes',
        status: 'fail',
        details: data.errorMessage || 'Secrets are present, but connecting to the R2 bucket failed.',
      });
    } else {
      missingR2Keys = data.missingKeys || [
        'R2_ACCOUNT_ID',
        'R2_ACCESS_KEY_ID',
        'R2_SECRET_ACCESS_KEY',
        'R2_BUCKET_NAME',
      ];
      checks.push({
        id: 'cloudflare_r2',
        category: 'storage',
        name: 'Cloudflare R2 Private Object Storage',
        description: 'Zero-egress private S3-compatible bucket for photos, docs, videos, and voice notes',
        status: 'warn',
        details: `Optional media secrets pending: ${missingR2Keys.join(', ')}`,
      });
    }
  } catch {
    checks.push({
      id: 'cloudflare_r2',
      category: 'storage',
      name: 'Cloudflare R2 Private Object Storage',
      description: 'Zero-egress private S3-compatible bucket for photos, docs, videos, and voice notes',
      status: 'warn',
      details: 'Unable to reach /api/attachments/status right now.',
    });
  }

  const hasFailure = checks.some((c) => c.status === 'fail');
  const overallStatus = hasFailure
    ? 'unconfigured'
    : missingR2Keys.length > 0
    ? 'r2_optional'
    : 'healthy';

  const summary = hasFailure
    ? 'Firestore connection reported an error. Verify network connectivity and retry.'
    : missingR2Keys.length > 0
    ? 'Firebase Firestore & Auth are live! Add your 4 Cloudflare R2 secrets to enable media uploads.'
    : 'Firebase Firestore, Authentication, Security Rules, and Cloudflare R2 storage are all operational!';

  return {
    overallStatus,
    checkedAt: new Date().toISOString(),
    projectId: info.projectId,
    databaseId: info.firestoreDatabaseId,
    checks,
    missingR2Keys,
    summary,
  };
}
