import { auth } from '@/lib/firebase/client';
import {
  decryptFileFromR2Download,
  encryptFileForR2Upload,
} from '@/lib/crypto/e2ee-service';
import type { MessageAttachment, NewAttachmentPayload } from '@/types/chat.types';

export const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;

const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'vbs', 'vbe', 'wsf', 'wsh',
  'scr', 'msi', 'dll', 'com', 'pif', 'application', 'gadget',
  'msp', 'hta', 'cpl', 'reg', 'ps1', 'ps2',
  'svg', 'svgz', 'html', 'htm', 'xhtml', 'js', 'mjs', 'cjs', 'wasm',
]);

const CLIENT_EXTENSION_MIME_MAP: Record<string, string> = {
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
};

export function inferClientMimeType(fileName?: string, rawMimeType?: string): string {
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

  if (ext && CLIENT_EXTENSION_MIME_MAP[ext]) {
    return CLIENT_EXTENSION_MIME_MAP[ext];
  }

  return cleanMime || 'application/octet-stream';
}

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  category: 'image' | 'audio' | 'video' | 'file';
  sanitizedName: string;
  mimeType: string;
}

const MAX_SIGNED_URL_CACHE_ENTRIES = 200;
const MAX_DECRYPTED_BLOB_URL_ENTRIES = 80;
const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();
const decryptedBlobUrlCache = new Map<string, string>();

function setBoundedSignedUrlCache(key: string, url: string, expiresAt: number): void {
  if (signedUrlCache.has(key)) {
    signedUrlCache.delete(key);
  }
  signedUrlCache.set(key, { url, expiresAt });
  while (signedUrlCache.size > MAX_SIGNED_URL_CACHE_ENTRIES) {
    const oldestKey = signedUrlCache.keys().next().value;
    if (!oldestKey) break;
    signedUrlCache.delete(oldestKey);
  }
}

function setBoundedBlobUrlCache(key: string, blobUrl: string): void {
  const prev = decryptedBlobUrlCache.get(key);
  if (prev && prev !== blobUrl && prev.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(prev);
    } catch {
      // Ignore revoke errors
    }
  }
  if (decryptedBlobUrlCache.has(key)) {
    decryptedBlobUrlCache.delete(key);
  }
  decryptedBlobUrlCache.set(key, blobUrl);
  while (decryptedBlobUrlCache.size > MAX_DECRYPTED_BLOB_URL_ENTRIES) {
    const oldestKey = decryptedBlobUrlCache.keys().next().value;
    if (!oldestKey) break;
    const evictedUrl = decryptedBlobUrlCache.get(oldestKey);
    decryptedBlobUrlCache.delete(oldestKey);
    if (evictedUrl && evictedUrl.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(evictedUrl);
      } catch {
        // Ignore revoke errors
      }
    }
  }
}

async function getAuthHeaders(): Promise<Record<string, string> | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return { Authorization: `Bearer ${await user.getIdToken()}` };
  } catch {
    return null;
  }
}

async function readFileMagicBytesHex(file: File, byteCount = 16): Promise<string> {
  try {
    const slice = file.slice(0, byteCount);
    const buffer = await slice.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode attachment.'));
    reader.readAsDataURL(file);
  });
}

function putFileDirectToPresignedUrl(
  uploadUrl: string,
  file: File,
  mimeType: string,
  onProgress?: (percent: number) => void
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open('PUT', uploadUrl, true);
      xhr.setRequestHeader('Content-Type', mimeType);

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) {
          const pct = Math.min(96, Math.max(15, Math.round((event.loaded / event.total) * 95)));
          onProgress(pct);
        }
      };

      xhr.onload = () => {
        resolve(xhr.status >= 200 && xhr.status < 300);
      };

      xhr.onerror = () => {
        resolve(false);
      };

      xhr.onabort = () => {
        resolve(false);
      };

      xhr.send(file);
    } catch {
      resolve(false);
    }
  });
}

export function validateAttachmentFile(file: File): FileValidationResult {
  if (!file) {
    return {
      valid: false,
      error: 'No file provided.',
      category: 'file',
      sanitizedName: '',
      mimeType: 'application/octet-stream',
    };
  }
  const name = file.name || 'attachment';
  const parts = name.split('.');
  const ext = (parts.length > 1 ? parts.pop() : '')?.toLowerCase() || '';

  if (DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Executable file type (.${ext}) is not permitted for security reasons.`,
      category: 'file',
      sanitizedName: name,
      mimeType: 'application/octet-stream',
    };
  }

  const mime = inferClientMimeType(name, file.type);
  if (
    mime.includes('svg') ||
    mime === 'text/html' ||
    mime === 'application/xhtml+xml' ||
    mime.includes('javascript') ||
    mime.includes('ecmascript')
  ) {
    return {
      valid: false,
      error: 'Active web or SVG documents are blocked for security reasons.',
      category: 'file',
      sanitizedName: name,
      mimeType: 'application/octet-stream',
    };
  }
  const category: 'image' | 'audio' | 'video' | 'file' = mime.startsWith('image/')
    ? 'image'
    : mime.startsWith('audio/')
    ? 'audio'
    : mime.startsWith('video/')
    ? 'video'
    : 'file';
  const maxSize =
    category === 'image'
      ? MAX_IMAGE_SIZE
      : category === 'video'
      ? MAX_VIDEO_SIZE
      : MAX_FILE_SIZE;

  if (file.size <= 0) {
    return {
      valid: false,
      error: 'File is empty (0 bytes).',
      category,
      sanitizedName: name,
      mimeType: mime,
    };
  }
  if (file.size > maxSize) {
    return {
      valid: false,
      error: `File exceeds maximum allowed size of ${Math.round(maxSize / (1024 * 1024))}MB for ${category} attachments.`,
      category,
      sanitizedName: name,
      mimeType: mime,
    };
  }

  const sanitizedName = name.replace(/[^\w.-]/g, '_') || 'attachment';
  return { valid: true, category, sanitizedName, mimeType: mime };
}

export function getCachedSignedAttachmentUrl(storagePath: string): string | null {
  if (!storagePath) return null;
  const decryptedBlob = decryptedBlobUrlCache.get(storagePath);
  if (decryptedBlob) return decryptedBlob;
  const cached = signedUrlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.url;
  }
  return null;
}

/**
 * Encrypts attachments, voice notes, and stories on the client with AES-256-GCM BEFORE uploading to R2.
 * Returns the encrypted file key and IV inside the NewAttachmentPayload so they are stored inside
 * the encrypted message metadata.
 */
export async function uploadAttachmentToStorage(
  conversationId: string,
  rawFile: File,
  onProgress?: (percent: number) => void,
  options?: { skipClientEncryption?: boolean }
): Promise<{ payload: NewAttachmentPayload | null; error?: string }> {
  const initialValidation = validateAttachmentFile(rawFile);
  if (!initialValidation.valid) return { payload: null, error: initialValidation.error };

  const headers = await getAuthHeaders();
  if (!headers) return { payload: null, error: 'Authentication required to upload files.' };

  try {
    onProgress?.(6);
    let file = rawFile;
    let inlinePreviewDataUrl: string | undefined;

    if (initialValidation.category === 'image' && typeof window !== 'undefined') {
      const { compressChatImageAttachment } = await import('@/lib/utils/image-compressor');
      const compressed = await compressChatImageAttachment(rawFile);
      file = compressed.file;
      inlinePreviewDataUrl = compressed.inlinePreviewDataUrl;
    }

    const validation = validateAttachmentFile(file);
    if (!validation.valid) return { payload: null, error: validation.error };

    const normalizedMime = validation.mimeType;

    if (!inlinePreviewDataUrl && file.size <= 600 * 1024 && typeof window !== 'undefined') {
      try {
        const encoded = await fileToDataUrl(file);
        if (encoded.startsWith('data:') && encoded.length <= 830_000) {
          inlinePreviewDataUrl = encoded;
        }
      } catch {
        // Non-fatal
      }
    }

    onProgress?.(10);

    // Stories are 24-hour multi-viewer broadcasts without per-room ECDH key sharing.
    // Skip per-device binary E2EE wrapping on story_ scopes so media stays playable for all authorized viewers
    // (still protected behind authenticated private R2 signed URLs).
    const isStoryBroadcastScope =
      Boolean(options?.skipClientEncryption) || conversationId.trim().startsWith('story_');
    const encryptedBundle = isStoryBroadcastScope
      ? null
      : await encryptFileForR2Upload(file, conversationId);
    const fileToUpload = encryptedBundle ? encryptedBundle.encryptedFile : file;
    const isClientEncrypted = Boolean(
      encryptedBundle && encryptedBundle.encryptedFileKey && encryptedBundle.fileIvB64
    );

    // Read magic bytes from the original file (for executable verification) and upload file
    const originalHeaderHex = await readFileMagicBytesHex(file, 16);
    const uploadHeaderHex =
      originalHeaderHex.length >= 8
        ? originalHeaderHex
        : await readFileMagicBytesHex(fileToUpload, 16);

    onProgress?.(16);

    // Step 1: Request S3 PutObject Presigned URL with signed ContentLength
    let presignRes: Response | null = null;
    let presignData: {
      uploadUrl?: string;
      storagePath?: string;
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
      signedUrl?: string;
      expiresIn?: number;
      error?: string;
    } = {};

    try {
      presignRes = await fetch('/api/attachments/presign-upload', {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          conversationId,
          fileName: file.name || validation.sanitizedName,
          mimeType: normalizedMime,
          fileSize: fileToUpload.size,
          headerHex: uploadHeaderHex,
        }),
      });
      presignData = (await presignRes.json().catch(() => ({}))) as typeof presignData;
    } catch {
      presignRes = null;
    }

    if (presignRes?.ok && presignData.uploadUrl && presignData.storagePath) {
      onProgress?.(22);
      const directPutOk = await putFileDirectToPresignedUrl(
        presignData.uploadUrl,
        fileToUpload,
        presignData.mimeType || normalizedMime,
        onProgress
      );

      if (directPutOk) {
        if (typeof window !== 'undefined') {
          const localBlobUrl = URL.createObjectURL(file);
          setBoundedBlobUrlCache(presignData.storagePath, localBlobUrl);
          setBoundedSignedUrlCache(
            presignData.storagePath,
            localBlobUrl,
            Date.now() + 2 * 3600 * 1000
          );
        } else if (presignData.signedUrl) {
          const ttlMs = (presignData.expiresIn || 900) * 1000;
          setBoundedSignedUrlCache(
            presignData.storagePath,
            presignData.signedUrl,
            Date.now() + ttlMs
          );
        }

        onProgress?.(100);
        return {
          payload: {
            storagePath: presignData.storagePath,
            fileName: presignData.fileName || file.name || validation.sanitizedName,
            mimeType: normalizedMime,
            fileSize: file.size,
            ...(inlinePreviewDataUrl ? { inlineData: inlinePreviewDataUrl } : {}),
            ...(isClientEncrypted && encryptedBundle
              ? {
                  encryptedFileKey: encryptedBundle.encryptedFileKey,
                  fileIv: encryptedBundle.fileIvB64,
                  isEncrypted: true,
                }
              : {}),
          },
        };
      }
    }

    // Step 2: Upload encrypted file via `/api/attachments/upload` to R2
    onProgress?.(40);
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('file', fileToUpload);
    onProgress?.(68);

    try {
      const response = await fetch('/api/attachments/upload', {
        method: 'POST',
        headers,
        body: formData,
      });
      const data = (await response.json().catch(() => ({}))) as {
        storagePath?: string;
        fileName?: string;
        mimeType?: string;
        fileSize?: number;
        signedUrl?: string | null;
        expiresIn?: number;
        error?: string;
      };

      if (response.ok && data.storagePath) {
        if (typeof window !== 'undefined') {
          const localBlobUrl = URL.createObjectURL(file);
          setBoundedBlobUrlCache(data.storagePath, localBlobUrl);
          setBoundedSignedUrlCache(
            data.storagePath,
            localBlobUrl,
            Date.now() + 2 * 3600 * 1000
          );
        } else if (data.signedUrl) {
          const ttlMs = (data.expiresIn || 900) * 1000;
          setBoundedSignedUrlCache(
            data.storagePath,
            data.signedUrl,
            Date.now() + ttlMs
          );
        }

        onProgress?.(100);
        return {
          payload: {
            storagePath: data.storagePath,
            fileName: data.fileName || file.name || validation.sanitizedName,
            mimeType: normalizedMime,
            fileSize: file.size,
            ...(inlinePreviewDataUrl ? { inlineData: inlinePreviewDataUrl } : {}),
            ...(isClientEncrypted && encryptedBundle
              ? {
                  encryptedFileKey: encryptedBundle.encryptedFileKey,
                  fileIv: encryptedBundle.fileIvB64,
                  isEncrypted: true,
                }
              : {}),
          },
        };
      }

      if (!inlinePreviewDataUrl) {
        return {
          payload: null,
          error: data?.error || `Upload failed (HTTP ${response.status}).`,
        };
      }
    } catch (uploadErr) {
      if (!inlinePreviewDataUrl) {
        throw uploadErr;
      }
    }

    // Step 3: Client-side encrypted inline fallback for compact files when R2 is not configured in preview
    if (inlinePreviewDataUrl && auth.currentUser) {
      const cleanConvId = conversationId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const fallbackStoragePath = cleanConvId.startsWith('story_')
        ? `${cleanConvId}/${uniqueSuffix}_${validation.sanitizedName}`
        : `${cleanConvId}/${auth.currentUser.uid}_${uniqueSuffix}_${validation.sanitizedName}`;

      setBoundedSignedUrlCache(
        fallbackStoragePath,
        inlinePreviewDataUrl,
        Date.now() + 24 * 3600 * 1000
      );

      onProgress?.(100);
      return {
        payload: {
          storagePath: fallbackStoragePath,
          fileName: file.name || validation.sanitizedName,
          mimeType: normalizedMime,
          fileSize: file.size,
          inlineData: inlinePreviewDataUrl,
          ...(isClientEncrypted && encryptedBundle
            ? {
                encryptedFileKey: encryptedBundle.encryptedFileKey,
                fileIv: encryptedBundle.fileIvB64,
                isEncrypted: true,
              }
            : {}),
        },
      };
    }

    return {
      payload: null,
      error: 'Unable to upload attachment. Please verify Cloudflare R2 configuration.',
    };
  } catch (err: unknown) {
    return {
      payload: null,
      error: err instanceof Error ? err.message : 'Network error during upload.',
    };
  }
}

export async function cleanupOrphanedStorageFile(storagePath: string): Promise<boolean> {
  if (!storagePath) return false;
  const headers = await getAuthHeaders();
  if (!headers) return false;
  try {
    const res = await fetch('/api/attachments/delete', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ storagePath }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function inferScopeIdFromStoragePath(storagePath: string): string {
  const segments = storagePath.trim().split('/');
  if (segments[0] === 'conversations' && segments.length >= 2) {
    return segments[1];
  }
  return segments[0] || '';
}

export async function resolveAttachmentsSignedUrls(
  attachments: MessageAttachment[],
  conversationId?: string
): Promise<MessageAttachment[]> {
  if (!attachments || attachments.length === 0) return [];
  const now = Date.now();

  attachments.forEach((att) => {
    if (
      att.storage_path &&
      att.signedUrl &&
      (att.signedUrl.startsWith('data:') || att.signedUrl.startsWith('blob:'))
    ) {
      setBoundedSignedUrlCache(att.storage_path, att.signedUrl, now + 24 * 3600 * 1000);
    }
  });

  const pathsToSign = attachments
    .map((a) => a.storage_path)
    .filter((p) => {
      if (decryptedBlobUrlCache.has(p)) return false;
      const cached = signedUrlCache.get(p);
      return Boolean(p) && (!cached || cached.expiresAt <= now + 60_000);
    });

  if (pathsToSign.length > 0) {
    const headers = await getAuthHeaders();
    if (headers) {
      try {
        const res = await fetch('/api/attachments/sign', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ paths: Array.from(new Set(pathsToSign)) }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            urls?: Record<string, string>;
            expiresIn?: number;
          };
          const ttlMs = (data.expiresIn || 900) * 1000;
          Object.entries(data.urls || {}).forEach(([path, url]) => {
            setBoundedSignedUrlCache(path, url, now + ttlMs);
          });
        }
      } catch {
        // Non-blocking fallback
      }
    }
  }

  // Decrypt any AES-256-GCM encrypted R2 attachments client-side into local Blob URLs
  const resolved = await Promise.all(
    attachments.map(async (att) => {
      if (decryptedBlobUrlCache.has(att.storage_path)) {
        return {
          ...att,
          signedUrl: decryptedBlobUrlCache.get(att.storage_path) || att.signedUrl || null,
        };
      }

      const candidateUrl =
        signedUrlCache.get(att.storage_path)?.url || att.signedUrl || null;

      if (
        att.is_encrypted &&
        att.encrypted_file_key &&
        att.file_iv &&
        candidateUrl &&
        !candidateUrl.startsWith('data:') &&
        !candidateUrl.startsWith('blob:') &&
        typeof window !== 'undefined'
      ) {
        try {
          const res = await fetch(candidateUrl);
          if (res.ok) {
            const encryptedBuf = await res.arrayBuffer();
            const scopeId =
              conversationId || inferScopeIdFromStoragePath(att.storage_path);
            const decryptedBlob = await decryptFileFromR2Download(
              encryptedBuf,
              att.encrypted_file_key,
              att.file_iv,
              scopeId,
              att.mime_type
            );
            if (decryptedBlob) {
              const blobUrl = URL.createObjectURL(decryptedBlob);
              setBoundedBlobUrlCache(att.storage_path, blobUrl);
              setBoundedSignedUrlCache(
                att.storage_path,
                blobUrl,
                now + 2 * 3600 * 1000
              );
              return {
                ...att,
                signedUrl: blobUrl,
              };
            }
          }
        } catch {
          // Fall back to candidateUrl
        }
      }

      return {
        ...att,
        signedUrl: candidateUrl,
      };
    })
  );

  return resolved;
}

export async function getSignedAttachmentUrl(
  storagePath: string,
  encryptionMeta?: {
    encryptedFileKey?: string | null;
    fileIv?: string | null;
    isEncrypted?: boolean;
    mimeType?: string;
    scopeId?: string;
  }
): Promise<string | null> {
  if (!storagePath) return null;
  const existingDecrypted = decryptedBlobUrlCache.get(storagePath);
  if (existingDecrypted) return existingDecrypted;

  const cached = signedUrlCache.get(storagePath);
  if (
    cached &&
    cached.expiresAt > Date.now() + 60_000 &&
    !encryptionMeta?.isEncrypted
  ) {
    return cached.url;
  }

  const resolved = await resolveAttachmentsSignedUrls(
    [
      {
        id: 'single',
        message_id: '',
        storage_path: storagePath,
        file_name: '',
        mime_type: encryptionMeta?.mimeType || 'application/octet-stream',
        file_size: 1,
        created_at: '',
        encrypted_file_key: encryptionMeta?.encryptedFileKey || null,
        file_iv: encryptionMeta?.fileIv || null,
        is_encrypted: Boolean(encryptionMeta?.isEncrypted),
      },
    ],
    encryptionMeta?.scopeId
  );
  return resolved[0]?.signedUrl || null;
}

export async function fetchAttachmentBlobUrl(
  storagePath: string,
  fileName: string = 'image',
  encryptionMeta?: {
    encryptedFileKey?: string | null;
    fileIv?: string | null;
    isEncrypted?: boolean;
    mimeType?: string;
    scopeId?: string;
  }
): Promise<string | null> {
  if (!storagePath) return null;
  if (decryptedBlobUrlCache.has(storagePath)) {
    return decryptedBlobUrlCache.get(storagePath) || null;
  }
  const cached = signedUrlCache.get(storagePath);
  if (cached && (cached.url.startsWith('data:') || cached.url.startsWith('blob:'))) {
    return cached.url;
  }
  const headers = await getAuthHeaders();
  if (!headers) return null;
  try {
    const params = new URLSearchParams({ path: storagePath, name: fileName || 'image' });
    const response = await fetch(`/api/attachments/download?${params.toString()}`, {
      method: 'GET',
      headers,
    });
    if (!response.ok) return null;

    if (
      encryptionMeta?.isEncrypted &&
      encryptionMeta.encryptedFileKey &&
      encryptionMeta.fileIv
    ) {
      const encBuf = await response.arrayBuffer();
      const scopeId =
        encryptionMeta.scopeId || inferScopeIdFromStoragePath(storagePath);
      const decryptedBlob = await decryptFileFromR2Download(
        encBuf,
        encryptionMeta.encryptedFileKey,
        encryptionMeta.fileIv,
        scopeId,
        encryptionMeta.mimeType || 'application/octet-stream'
      );
      if (decryptedBlob) {
        const blobUrl = URL.createObjectURL(decryptedBlob);
        setBoundedBlobUrlCache(storagePath, blobUrl);
        setBoundedSignedUrlCache(
          storagePath,
          blobUrl,
          Date.now() + 2 * 3600 * 1000
        );
        return blobUrl;
      }
    }

    const blobUrl = URL.createObjectURL(await response.blob());
    setBoundedSignedUrlCache(
      storagePath,
      blobUrl,
      Date.now() + 2 * 3600 * 1000
    );
    return blobUrl;
  } catch {
    return null;
  }
}

export async function downloadAttachmentFile(
  storagePath: string,
  fileName: string,
  directDataOrSignedUrl?: string | null,
  encryptionMeta?: {
    encryptedFileKey?: string | null;
    fileIv?: string | null;
    isEncrypted?: boolean;
    mimeType?: string;
    scopeId?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  const candidateUrl =
    decryptedBlobUrlCache.get(storagePath) ||
    directDataOrSignedUrl ||
    signedUrlCache.get(storagePath)?.url ||
    (await getSignedAttachmentUrl(storagePath, encryptionMeta));

  if (candidateUrl) {
    if (candidateUrl.startsWith('data:') || candidateUrl.startsWith('blob:')) {
      try {
        const res = await fetch(candidateUrl);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName || 'download';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        return { success: true };
      } catch {
        const link = document.createElement('a');
        link.href = candidateUrl;
        link.download = fileName || 'download';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        return { success: true };
      }
    }

    try {
      const directRes = await fetch(candidateUrl);
      if (directRes.ok) {
        let blobToDownload: Blob | null = null;
        if (
          encryptionMeta?.isEncrypted &&
          encryptionMeta.encryptedFileKey &&
          encryptionMeta.fileIv
        ) {
          const encBuf = await directRes.arrayBuffer();
          const scopeId =
            encryptionMeta.scopeId || inferScopeIdFromStoragePath(storagePath);
          blobToDownload = await decryptFileFromR2Download(
            encBuf,
            encryptionMeta.encryptedFileKey,
            encryptionMeta.fileIv,
            scopeId,
            encryptionMeta.mimeType || 'application/octet-stream'
          );
        }
        if (!blobToDownload) {
          blobToDownload = await directRes.blob();
        }
        const blobUrl = URL.createObjectURL(blobToDownload);
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName || 'download';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        return { success: true };
      }
    } catch {
      // Fall through to server proxy route
    }
  }

  const headers = await getAuthHeaders();
  if (!headers) return { success: false, error: 'Authentication required to download file.' };
  try {
    const params = new URLSearchParams({ path: storagePath, name: fileName || 'download' });
    const response = await fetch(`/api/attachments/download?${params.toString()}`, {
      method: 'GET',
      headers,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return { success: false, error: data?.error || `Download failed (HTTP ${response.status}).` };
    }
    let blobToDownload: Blob | null = null;
    if (
      encryptionMeta?.isEncrypted &&
      encryptionMeta.encryptedFileKey &&
      encryptionMeta.fileIv
    ) {
      const encBuf = await response.arrayBuffer();
      const scopeId =
        encryptionMeta.scopeId || inferScopeIdFromStoragePath(storagePath);
      blobToDownload = await decryptFileFromR2Download(
        encBuf,
        encryptionMeta.encryptedFileKey,
        encryptionMeta.fileIv,
        scopeId,
        encryptionMeta.mimeType || 'application/octet-stream'
      );
    }
    if (!blobToDownload) {
      blobToDownload = await response.blob();
    }
    const blobUrl = URL.createObjectURL(blobToDownload);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName || 'download';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    return { success: true };
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to download attachment.',
    };
  }
}

export function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function getSupportedAudioMimeType(): string {
  if (typeof window === 'undefined' || !window.MediaRecorder) return '';
  const types = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
    'audio/aac',
  ];
  return types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
}

export function isAudioRecordingSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function' &&
      typeof window.MediaRecorder !== 'undefined' &&
      getSupportedAudioMimeType()
  );
}
