import { S3Client } from '@aws-sdk/client-s3';
import { createHash } from 'crypto';
import { resolveFirebaseConfig } from '@/lib/firebase/client';
import {
  checkRateLimitRedis,
  getRedisCache,
  setRedisCache,
} from '@/lib/redis/upstash';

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

const TOKEN_CACHE_TTL_MS = 60_000;
const MEMBERSHIP_CACHE_TTL_MS = 30_000;
const RATE_WINDOW_MS = 60_000;

/**
 * Per-UID sliding-window rate limiter backed by Upstash Redis REST API.
 */
export async function checkAttachmentRateLimit(
  uid: string,
  maxRequestsPerMinute = 120
): Promise<boolean> {
  return checkRateLimitRedis(`attach:${uid}`, maxRequestsPerMinute, RATE_WINDOW_MS);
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

function hashTokenKey(idToken: string): string {
  return createHash('sha256').update(idToken).digest('hex');
}

/**
 * Verifies a Firebase ID token from the Authorization Bearer header using
 * Google Identity Toolkit accounts:lookup endpoint with a 60s Upstash Redis cache.
 */
export async function verifyBearerToken(
  authHeader: string | null
): Promise<{ uid: string; email?: string; emailVerified?: boolean; token: string } | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;

  const tokenCacheKey = `tok:${hashTokenKey(idToken)}`;
  const cached = await getRedisCache<{ uid: string; email?: string; emailVerified?: boolean }>(
    tokenCacheKey
  );
  if (cached && cached.uid) {
    return {
      uid: cached.uid,
      email: cached.email,
      emailVerified: cached.emailVerified,
      token: idToken,
    };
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
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data?.users?.[0];
    if (!user?.localId) return null;

    await setRedisCache(
      tokenCacheKey,
      {
        uid: user.localId,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
      },
      TOKEN_CACHE_TTL_MS
    );

    return {
      uid: user.localId,
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      token: idToken,
    };
  } catch {
    return null;
  }
}

/**
 * Verifies whether a user is a participant of a conversation (group or direct) via Firestore REST API
 * using the caller's verified Firebase ID token, with a 30s Upstash Redis cache.
 */
export async function verifyConversationMembershipWithToken(
  uid: string,
  idToken: string,
  conversationId: string
): Promise<boolean> {
  const cacheKey = `mem:${uid}:${conversationId}`;
  const cached = await getRedisCache<{ allowed: boolean }>(cacheKey);
  if (cached !== null && typeof cached.allowed === 'boolean') {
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
      signal: AbortSignal.timeout(8000),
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

    await setRedisCache(cacheKey, { allowed }, MEMBERSHIP_CACHE_TTL_MS);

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
    const parts = rest.split('_');
    if (parts.length === 2 && parts[0] && parts[1]) {
      return parts[0] === uid || parts[1] === uid;
    }
    return false;
  }
  return false;
}

/**
 * Validates and authorizes an R2 storage path asynchronously (supports both direct chats,
 * group chats, stories, and avatars). No super-admin bypass is permitted for private media.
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
    normalizedCheck.length > 512 ||
    /[\x00-\x1f\x7f]/.test(normalizedCheck) ||
    normalizedCheck.includes('..') ||
    normalizedCheck.startsWith('/') ||
    normalizedCheck.includes('\\')
  ) {
    return { valid: false, reason: 'Invalid storage path.' };
  }

  const syncResult = parseAndAuthorizeStoragePath(uid, storagePath, mode);
  if (syncResult.valid) {
    return syncResult;
  }

  const normalized = storagePath.trim();
  const segments = normalized.split('/');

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
    normalized.length > 512 ||
    /[\x00-\x1f\x7f]/.test(normalized) ||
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
    if (mode === 'write' && ownerId !== uid) {
      return { valid: false, reason: 'Cannot upload story under another user ID.' };
    }
    return { valid: true };
  }

  // Case 2b: Story media path -> story_{userId}/{senderId}/{filename} or story_{userId}/{filename}
  if (segments[0].startsWith('story_') && (segments.length === 2 || segments.length === 3)) {
    const ownerId = segments[0].slice('story_'.length);
    if (!ownerId) {
      return { valid: false, reason: 'Invalid story scope.' };
    }
    if (mode === 'write' && ownerId !== uid) {
      return { valid: false, reason: 'Cannot upload story under another user ID.' };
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
    if (mode === 'write' && !fileName.startsWith(`${uid}_`)) {
      return { valid: false, reason: 'Sender ID mismatch on upload.' };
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
      const ownerId = conversationId.slice('story_'.length);
      if (mode === 'write' && (ownerId !== uid || senderId !== uid)) {
        return { valid: false, reason: 'Sender ID mismatch on story upload.' };
      }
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
  'svg',
  'svgz',
  'html',
  'htm',
  'xhtml',
  'mhtml',
  'js',
  'mjs',
  'cjs',
  'wasm',
  'application',
  'gadget',
  'msp',
  'reg',
  'ps2',
  'lnk',
]);

const EXTENSION_TO_MIME_MAP: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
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
  enc: 'application/octet-stream',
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

export const MAX_SERVER_FILE_SIZE = 100 * 1024 * 1024; // 100 MB

/**
 * Inspects file magic bytes to prevent executable binaries while allowing
 * client-side encrypted AES-GCM ciphertexts and media containers.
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

  if (headerBytes.length < 4) {
    return { valid: false, error: 'File header magic bytes (headerHex) are required.' };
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

  const BLOCKED_ACTIVE_WEB_MIMES = new Set([
    'image/svg+xml',
    'text/html',
    'application/xhtml+xml',
    'text/javascript',
    'application/javascript',
    'application/x-javascript',
    'text/ecmascript',
    'application/ecmascript',
  ]);

  if (BLOCKED_ACTIVE_WEB_MIMES.has(normalizedMime)) {
    return {
      valid: false,
      error: 'Active web or SVG scriptable files are not permitted for security reasons.',
    };
  }

  // Defense-in-depth: block disguised HTML/SVG payloads uploaded with an image MIME type
  if (normalizedMime.startsWith('image/')) {
    const headerAscii = Buffer.from(headerBytes)
      .toString('utf8')
      .trimStart()
      .toLowerCase();
    if (
      headerAscii.startsWith('<svg') ||
      headerAscii.startsWith('<?xml') ||
      headerAscii.startsWith('<!doctype') ||
      headerAscii.startsWith('<html') ||
      headerAscii.startsWith('<script')
    ) {
      return {
        valid: false,
        error: 'SVG and active markup payloads are not permitted as image uploads.',
      };
    }
  }

  const isAllowedCategory =
    ALLOWED_SERVER_MIME_TYPES.has(normalizedMime) ||
    (normalizedMime.startsWith('image/') && normalizedMime !== 'image/svg+xml') ||
    normalizedMime.startsWith('video/') ||
    normalizedMime.startsWith('audio/');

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

/**
 * Returns a safe ResponseContentDisposition header for signed R2 GET URLs.
 * Only non-SVG raster images, videos, and audio files may render inline;
 * everything else (PDF, HTML, SVG, XML, JS, archives, unknown) forces download.
 */
export function getSafeSignedGetDisposition(storagePath: string): string {
  const rawName = storagePath.split('/').pop() || 'attachment';
  const safeName = sanitizeHeaderFileName(rawName);
  const mime = inferServerMimeType(rawName);
  const isInlineSafeMedia =
    (mime.startsWith('image/') && mime !== 'image/svg+xml') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/');
  return isInlineSafeMedia
    ? `inline; filename="${safeName}"`
    : `attachment; filename="${safeName}"`;
}
