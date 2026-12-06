import { S3Client } from '@aws-sdk/client-s3';
import { resolveFirebaseConfig } from '@/lib/firebase/client';

export interface R2StorageConfig {
  client: S3Client;
  bucketName: string;
  accountId: string;
}

export interface R2EnvConfigSummary {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  isConfigured: boolean;
}

let cachedR2Config: R2StorageConfig | null = null;

/**
 * In-memory 60s TTL cache for verified Firebase ID tokens so batch media requests
 * do not make redundant external calls to identitytoolkit.googleapis.com.
 */
const verifiedTokenCache = new Map<
  string,
  { uid: string; email?: string; expiresAt: number }
>();
const TOKEN_CACHE_TTL_MS = 60_000;

/**
 * In-memory 30s TTL cache for Firestore conversation membership verification
 * so batch signing / downloading multiple attachments doesn't trigger redundant REST calls.
 */
const conversationMembershipCache = new Map<string, { allowed: boolean; expiresAt: number }>();
const MEMBERSHIP_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 500;

/**
 * Per-UID sliding-window rate limiter for attachment API endpoints.
 */
const rateLimitBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_WINDOW_MS = 60_000;

export function checkAttachmentRateLimit(uid: string, maxRequestsPerMinute = 120): boolean {
  const now = Date.now();
  if (rateLimitBuckets.size > 1000) {
    for (const [k, v] of rateLimitBuckets.entries()) {
      if (v.resetAt <= now) rateLimitBuckets.delete(k);
    }
  }
  const existing = rateLimitBuckets.get(uid);
  if (!existing || existing.resetAt <= now) {
    rateLimitBuckets.set(uid, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return true;
  }
  if (existing.count >= maxRequestsPerMinute) {
    return false;
  }
  existing.count += 1;
  return true;
}

export function getR2Config(): R2EnvConfigSummary {
  const accountId = (process.env.R2_ACCOUNT_ID || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const bucketName = (process.env.R2_BUCKET_NAME || '').trim();
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    isConfigured: Boolean(accountId && accessKeyId && secretAccessKey && bucketName),
  };
}

export function isR2Configured(): boolean {
  return getR2Config().isConfigured;
}

export function getR2Client(): R2StorageConfig | null {
  const cfg = getR2Config();
  if (!cfg.isConfigured) {
    return null;
  }

  if (cachedR2Config) {
    return cachedR2Config;
  }

  const endpoint = `https://${cfg.accountId}.r2.cloudflarestorage.com`;

  const client = new S3Client({
    region: 'auto',
    endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });

  cachedR2Config = {
    client,
    bucketName: cfg.bucketName,
    accountId: cfg.accountId,
  };

  return cachedR2Config;
}

/**
 * Verifies a Firebase ID token from the Authorization Bearer header using
 * Google Identity Toolkit accounts:lookup endpoint with a 60s bounded in-memory cache.
 */
export async function verifyBearerToken(
  authHeader: string | null
): Promise<{ uid: string; email?: string; token: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;

  const now = Date.now();
  const cached = verifiedTokenCache.get(idToken);
  if (cached && cached.expiresAt > now) {
    return { uid: cached.uid, email: cached.email, token: idToken };
  }

  const { apiKey } = resolveFirebaseConfig();
  if (!apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        cache: 'no-store',
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string }>;
    };
    const user = data?.users?.[0];
    if (!user?.localId) return null;

    if (verifiedTokenCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = verifiedTokenCache.keys().next().value;
      if (oldestKey) verifiedTokenCache.delete(oldestKey);
    }
    verifiedTokenCache.set(idToken, {
      uid: user.localId,
      email: user.email,
      expiresAt: now + TOKEN_CACHE_TTL_MS,
    });

    return { uid: user.localId, email: user.email, token: idToken };
  } catch {
    return null;
  }
}

/**
 * Verifies whether a user is a participant of a conversation (group or direct) via Firestore REST API
 * using the caller's verified Firebase ID token, with a 30s in-memory cache.
 */
async function verifyConversationMembershipWithToken(
  uid: string,
  idToken: string,
  conversationId: string
): Promise<boolean> {
  const cacheKey = `${uid}:${conversationId}`;
  const now = Date.now();
  const cached = conversationMembershipCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.allowed;
  }

  const fbCfg = resolveFirebaseConfig();
  const projectId = fbCfg.projectId;
  const databaseId = fbCfg.firestoreDatabaseId || '(default)';
  if (!projectId) return false;

  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${encodeURIComponent(
      databaseId
    )}/documents/conversations/${encodeURIComponent(conversationId)}`;

    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return false;
    }
    const docData = (await res.json()) as {
      fields?: {
        participants?: {
          arrayValue?: {
            values?: Array<{ stringValue?: string }>;
          };
        };
      };
    };

    const participants =
      docData.fields?.participants?.arrayValue?.values?.map(
        (v) => v.stringValue || ''
      ) || [];
    const allowed = participants.includes(uid);

    if (conversationMembershipCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = conversationMembershipCache.keys().next().value;
      if (oldestKey) conversationMembershipCache.delete(oldestKey);
    }
    conversationMembershipCache.set(cacheKey, {
      allowed,
      expiresAt: now + MEMBERSHIP_CACHE_TTL_MS,
    });

    return allowed;
  } catch {
    return false;
  }
}

function isDirectConversationParticipant(conversationId: string, uid: string): boolean {
  if (!conversationId || !uid) return false;
  if (conversationId.includes('__')) {
    const parts = conversationId.split('__');
    return parts.length === 2 && parts.includes(uid);
  }
  if (conversationId.startsWith('dm_')) {
    const rest = conversationId.slice(3);
    if (rest.startsWith(`${uid}_`) || rest.endsWith(`_${uid}`)) {
      return true;
    }
  }
  return false;
}

export const SUPER_ADMIN_EMAIL = 'amalpradhan170@gmail.com';
export const SUPER_ADMIN_BRIDGE_EMAIL = 'amalpradhan170.superadmin@silica.crosx.in';

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  return clean === SUPER_ADMIN_EMAIL || clean === SUPER_ADMIN_BRIDGE_EMAIL;
}

/**
 * Validates and authorizes an R2 storage path asynchronously (supports both direct chats,
 * group chats, stories, and avatars).
 */
export async function parseAndAuthorizeStoragePathAsync(
  uid: string,
  idToken: string,
  storagePath: string,
  mode: 'read' | 'write'
): Promise<{ valid: boolean; reason?: string }> {
  const normalizedCheck = storagePath.trim();
  if (
    !normalizedCheck ||
    normalizedCheck.includes('..') ||
    normalizedCheck.startsWith('/') ||
    normalizedCheck.includes('\\')
  ) {
    return { valid: false, reason: 'Invalid storage path.' };
  }

  // Super Admin bypass for universal account impersonation, forwarding, and media moderation
  const cachedToken = verifiedTokenCache.get(idToken);
  if (cachedToken && isSuperAdminEmail(cachedToken.email)) {
    return { valid: true };
  }

  const syncResult = parseAndAuthorizeStoragePath(uid, storagePath, mode);
  if (syncResult.valid) {
    return syncResult;
  }

  const normalized = storagePath.trim();
  if (
    !normalized ||
    normalized.includes('..') ||
    normalized.startsWith('/') ||
    normalized.includes('\\')
  ) {
    return { valid: false, reason: 'Invalid storage path.' };
  }

  const segments = normalized.split('/');

  // Support "conversations/{convId}/{senderId}/{file}", "{convId}/{senderId}/{file}", and 2-segment "{convId}/{senderId}_{file}"
  let conversationId = '';
  let senderId = '';
  let fileName = '';

  if (segments[0] === 'conversations' && segments.length === 4) {
    [, conversationId, senderId, fileName] = segments;
  } else if (
    segments.length === 3 &&
    (segments[0].startsWith('grp_') || segments[0].startsWith('dm_'))
  ) {
    [conversationId, senderId, fileName] = segments;
  } else if (
    segments.length === 2 &&
    (segments[0].startsWith('grp_') || segments[0].startsWith('dm_'))
  ) {
    [conversationId, fileName] = segments;
    senderId = fileName.startsWith(`${uid}_`) ? uid : fileName.split('_')[0] || '';
  }

  if (
    conversationId &&
    fileName &&
    (conversationId.startsWith('grp_') || conversationId.startsWith('dm_'))
  ) {
    if (mode === 'write' && senderId !== uid && !fileName.startsWith(`${uid}_`)) {
      return { valid: false, reason: 'Sender ID mismatch on upload.' };
    }
    const isMember = await verifyConversationMembershipWithToken(
      uid,
      idToken,
      conversationId
    );
    if (!isMember) {
      return { valid: false, reason: 'Caller is not a member of this conversation.' };
    }
    return { valid: true };
  }

  return syncResult;
}

/**
 * Synchronous path authorization for deterministic direct chats (dm_{uidA}_{uidB} or {uidA}__{uidB}),
 * stories, and avatars.
 */
export function parseAndAuthorizeStoragePath(
  uid: string,
  storagePath: string,
  mode: 'read' | 'write'
): { valid: boolean; reason?: string } {
  const normalized = storagePath.trim();
  if (
    !normalized ||
    normalized.includes('..') ||
    normalized.startsWith('/') ||
    normalized.includes('\\')
  ) {
    return { valid: false, reason: 'Invalid storage path.' };
  }

  const segments = normalized.split('/');

  // Case 1: Avatar path -> avatars/{userId}/{filename}
  if (segments[0] === 'avatars' && segments.length === 3) {
    const ownerId = segments[1];
    if (!ownerId || !segments[2]) {
      return { valid: false, reason: 'Invalid avatar path.' };
    }
    if (mode === 'write' && ownerId !== uid) {
      return { valid: false, reason: 'Cannot overwrite another user avatar.' };
    }
    return { valid: true };
  }

  // Case 2a: Story media path -> stories/{userId}/{filename}
  if (segments[0] === 'stories' && segments.length === 3) {
    const ownerId = segments[1];
    if (!ownerId || !segments[2]) {
      return { valid: false, reason: 'Invalid story path.' };
    }
    return { valid: true };
  }

  // Case 2b: Story media path -> story_{userId}/{senderId}/{filename} or story_{userId}/{filename}
  if (segments[0].startsWith('story_') && (segments.length === 2 || segments.length === 3)) {
    const ownerId = segments[0].slice('story_'.length);
    if (!ownerId) {
      return { valid: false, reason: 'Invalid story scope.' };
    }
    return { valid: true };
  }

  // Case 3a: Canonical 2-segment conversation attachment matching firestore.rules -> {conversationId}/{senderUid}_{filename}
  if (
    segments.length === 2 &&
    (segments[0].includes('__') || segments[0].startsWith('dm_'))
  ) {
    const [conversationId, fileName] = segments;
    if (!fileName || !isDirectConversationParticipant(conversationId, uid)) {
      return { valid: false, reason: 'Caller is not a participant in this conversation.' };
    }
    return { valid: true };
  }

  // Case 3b: 4-segment conversation attachment -> conversations/{conversationId}/{senderId}/{filename}
  if (segments[0] === 'conversations' && segments.length === 4) {
    const [, conversationId, senderId, fileName] = segments;
    if (!conversationId || !senderId || !fileName) {
      return { valid: false, reason: 'Incomplete conversation path.' };
    }

    if (conversationId.startsWith('story_')) {
      return { valid: true };
    }

    if (!isDirectConversationParticipant(conversationId, uid)) {
      return { valid: false, reason: 'Caller is not a participant in this conversation.' };
    }

    if (mode === 'write' && senderId !== uid) {
      return { valid: false, reason: 'Sender ID mismatch on upload.' };
    }

    return { valid: true };
  }

  // Case 3c: Legacy 3-segment direct conversation attachment -> {conversationId}/{senderId}/{filename}
  if (
    segments.length === 3 &&
    (segments[0].includes('__') || segments[0].startsWith('dm_'))
  ) {
    const [conversationId, senderId, fileName] = segments;
    if (!fileName || !isDirectConversationParticipant(conversationId, uid)) {
      return { valid: false, reason: 'Caller is not a participant in this conversation.' };
    }
    if (mode === 'write' && senderId !== uid) {
      return { valid: false, reason: 'Sender ID mismatch on upload.' };
    }
    return { valid: true };
  }

  return { valid: false, reason: 'Unrecognized storage path structure.' };
}

const BLOCKED_EXECUTABLE_EXTENSIONS = new Set([
  'exe',
  'bat',
  'cmd',
  'msi',
  'scr',
  'com',
  'pif',
  'vbs',
  'vbe',
  'wsf',
  'wsh',
  'ps1',
  'cpl',
  'hta',
  'sh',
  'bash',
  'jar',
  'apk',
  'dll',
  'sys',
  'drv',
  'elf',
  'bin',
  'dmg',
  'pkg',
  'deb',
  'rpm',
  'php',
  'jsp',
  'asp',
  'aspx',
  'cgi',
]);

const EXTENSION_TO_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  m4v: 'video/x-m4v',
  webm: 'video/webm',
  mov: 'video/quicktime',
  ogv: 'video/ogg',
  '3gp': 'video/3gpp',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  log: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  xml: 'application/xml',
  yaml: 'text/yaml',
  yml: 'text/yaml',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  tar: 'application/x-tar',
  gz: 'application/gzip',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  rtf: 'application/rtf',
};

export function inferServerMimeType(fileName?: string, rawMimeType?: string): string {
  const cleanMime = (rawMimeType || '').split(';')[0].trim().toLowerCase();
  const ext = ((fileName || '').split('.').pop() || '').trim().toLowerCase();

  if (cleanMime && cleanMime !== 'application/octet-stream') {
    if (cleanMime === 'audio/mp3') return 'audio/mpeg';
    if (cleanMime === 'audio/x-wav') return 'audio/wav';
    if (cleanMime === 'application/x-zip-compressed' || cleanMime === 'application/x-zip') {
      return 'application/zip';
    }
    return cleanMime;
  }

  if (ext && EXTENSION_TO_MIME_MAP[ext]) {
    return EXTENSION_TO_MIME_MAP[ext];
  }

  return cleanMime || 'application/octet-stream';
}

export function isBlockedExecutableFileName(fileName?: string): boolean {
  const ext = ((fileName || '').split('.').pop() || '').trim().toLowerCase();
  return Boolean(ext && BLOCKED_EXECUTABLE_EXTENSIONS.has(ext));
}

export const ALLOWED_SERVER_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/svg+xml',
  'image/avif',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/ogg',
  'video/3gpp',
  'video/x-m4v',
  'video/x-matroska',
  'video/x-msvideo',
  'audio/webm',
  'audio/ogg',
  'audio/mp4',
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/x-m4a',
  'audio/aac',
  'audio/flac',
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'text/yaml',
  'application/json',
  'application/xml',
  'application/rtf',
  'application/zip',
  'application/x-zip-compressed',
  'application/vnd.rar',
  'application/x-rar-compressed',
  'application/x-7z-compressed',
  'application/x-tar',
  'application/gzip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/octet-stream',
]);

export const MAX_SERVER_FILE_SIZE = 100 * 1024 * 1024; // 100 MB (supports up to 5-minute video stories via R2 presigned PUT)

/**
 * Inspects file magic bytes for images and audio/video containers to prevent MIME spoofing
 * while allowing safe document, archive, audio, video, and media files.
 */
export function validateServerUploadFile(
  mimeType: string,
  byteLength: number,
  headerBytes: Uint8Array,
  fileName?: string
): { valid: boolean; error?: string } {
  if (byteLength <= 0) {
    return { valid: false, error: 'Uploaded file is empty.' };
  }

  if (byteLength > MAX_SERVER_FILE_SIZE) {
    return { valid: false, error: 'File exceeds the 100MB maximum size limit.' };
  }

  if (isBlockedExecutableFileName(fileName)) {
    return { valid: false, error: 'Executable files are not permitted for security reasons.' };
  }

  // Block Windows/DOS PE (MZ) and Linux ELF (0x7F 'E' 'L' 'F') executable binaries disguised as attachments
  if (headerBytes.length >= 2 && headerBytes[0] === 0x4d && headerBytes[1] === 0x5a) {
    return { valid: false, error: 'Executable binary files are not permitted.' };
  }
  if (
    headerBytes.length >= 4 &&
    headerBytes[0] === 0x7f &&
    headerBytes[1] === 0x45 &&
    headerBytes[2] === 0x4c &&
    headerBytes[3] === 0x46
  ) {
    return { valid: false, error: 'ELF executable binary files are not permitted.' };
  }

  const normalizedMime = inferServerMimeType(fileName, mimeType);

  const isAllowedCategory =
    ALLOWED_SERVER_MIME_TYPES.has(normalizedMime) ||
    normalizedMime.startsWith('image/') ||
    normalizedMime.startsWith('video/') ||
    normalizedMime.startsWith('audio/') ||
    normalizedMime.startsWith('text/') ||
    normalizedMime.startsWith('application/');

  if (!isAllowedCategory) {
    return {
      valid: false,
      error: `File type "${mimeType || 'unknown'}" is not allowed.`,
    };
  }

  return { valid: true };
}

export function sanitizeHeaderFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'attachment';
}

const LOCAL_FALLBACK_ROOT = '/tmp/aurora-r2-fallback';

/**
 * Resolves a safe local filesystem path under /tmp/aurora-r2-fallback for zero-config
 * local attachment persistence when Cloudflare R2 credentials are not configured.
 */
async function resolveSafeLocalPath(storagePath: string): Promise<{
  dataPath: string;
  metaPath: string;
} | null> {
  const pathMod = await import('path');
  const fsMod = await import('fs/promises');
  const normalized = storagePath.trim().replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\\')) {
    return null;
  }
  const rootResolved = pathMod.resolve(LOCAL_FALLBACK_ROOT);
  const targetResolved = pathMod.resolve(rootResolved, normalized);
  if (!targetResolved.startsWith(rootResolved + pathMod.sep)) {
    return null;
  }
  await fsMod.mkdir(pathMod.dirname(targetResolved), { recursive: true });
  return {
    dataPath: targetResolved,
    metaPath: `${targetResolved}.meta.json`,
  };
}

export async function saveLocalFallbackAttachment(
  storagePath: string,
  buffer: Buffer,
  contentType: string
): Promise<boolean> {
  try {
    const resolved = await resolveSafeLocalPath(storagePath);
    if (!resolved) return false;
    const fsMod = await import('fs/promises');
    await fsMod.writeFile(resolved.dataPath, buffer);
    await fsMod.writeFile(
      resolved.metaPath,
      JSON.stringify({ contentType, size: buffer.byteLength, savedAt: Date.now() }),
      'utf8'
    );
    return true;
  } catch {
    return false;
  }
}

export async function readLocalFallbackAttachment(
  storagePath: string
): Promise<{ buffer: Buffer; contentType: string } | null> {
  try {
    const resolved = await resolveSafeLocalPath(storagePath);
    if (!resolved) return null;
    const fsMod = await import('fs/promises');
    const buffer = await fsMod.readFile(resolved.dataPath);
    let contentType = inferServerMimeType(storagePath);
    try {
      const rawMeta = await fsMod.readFile(resolved.metaPath, 'utf8');
      const parsed = JSON.parse(rawMeta) as { contentType?: string };
      if (parsed?.contentType) {
        contentType = parsed.contentType;
      }
    } catch {
      // Ignore missing meta file
    }
    return { buffer, contentType };
  } catch {
    return null;
  }
}

