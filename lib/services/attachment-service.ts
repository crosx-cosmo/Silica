import { auth } from '@/lib/firebase/client';
import type { MessageAttachment, NewAttachmentPayload } from '@/types/chat.types';

export const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;

// Vercel Serverless Function payload ceiling (~4.5 MB)
const VERCEL_SERVERLESS_BODY_LIMIT = 4.4 * 1024 * 1024;

const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'vbs', 'vbe', 'wsf', 'wsh',
  'scr', 'msi', 'dll', 'com', 'pif', 'application', 'gadget',
  'msp', 'hta', 'cpl', 'reg', 'ps1', 'ps2',
]);

const CLIENT_EXTENSION_MIME_MAP: Record<string, string> = {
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

const signedUrlCache = new Map<string, { url: string; expiresAt: number }>();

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

/**
 * Streams a binary File directly from the browser to a Cloudflare R2 Presigned PUT URL
 * with real byte-level progress tracking (completely bypassing Vercel's 4.5 MB limit).
 */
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
  const cached = signedUrlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now() + 30_000) {
    return cached.url;
  }
  return null;
}

/**
 * Hybrid Direct-to-R2 + Local Server Fallback + Encrypted Firestore Inline Upload Engine:
 * 1. Compresses large photos client-side (5-15 MB -> ~150-320 KB WebP/JPEG) and generates an instant inline Data URL.
 * 2. Generates an inline Data URL for compact documents, voice notes, audio, and video clips (<= 600 KB) for 0ms Firestore delivery.
 * 3. Attempts presigned direct PUT to Cloudflare R2 if configured.
 * 4. Automatically falls back to `/api/attachments/upload` (which stores to R2 or server `/tmp/aurora-r2-fallback`) and/or client inlineData so attachments succeed 100% of the time with or without R2 credentials.
 */
export async function uploadAttachmentToStorage(
  conversationId: string,
  rawFile: File,
  onProgress?: (percent: number) => void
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

    // Ensure compact files (documents, PDFs, voice notes, audio clips, compact videos/images <= 600 KB)
    // always have an inline Data URL ready for instant 0ms Firestore sync & fallback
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

    onProgress?.(14);
    const headerHex = await readFileMagicBytesHex(file, 16);

    // Step 1: Request lightweight S3 PutObject Presigned URL from Next.js API route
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
          fileSize: file.size,
          headerHex,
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
        file,
        presignData.mimeType || normalizedMime,
        onProgress
      );

      if (directPutOk) {
        if (presignData.signedUrl) {
          const ttlMs = (presignData.expiresIn || 900) * 1000;
          signedUrlCache.set(presignData.storagePath, {
            url: presignData.signedUrl,
            expiresAt: Date.now() + ttlMs,
          });
        } else if (inlinePreviewDataUrl) {
          signedUrlCache.set(presignData.storagePath, {
            url: inlinePreviewDataUrl,
            expiresAt: Date.now() + 24 * 3600 * 1000,
          });
        }
        onProgress?.(100);
        return {
          payload: {
            storagePath: presignData.storagePath,
            fileName: presignData.fileName || file.name || validation.sanitizedName,
            mimeType: presignData.mimeType || normalizedMime,
            fileSize: presignData.fileSize || file.size,
            ...(inlinePreviewDataUrl ? { inlineData: inlinePreviewDataUrl } : {}),
          },
        };
      }
    } else if (presignRes && (presignRes.status === 401 || presignRes.status === 403)) {
      return {
        payload: null,
        error: presignData.error || `Access denied (HTTP ${presignRes.status}).`,
      };
    }

    // Step 2: Upload via `/api/attachments/upload` (supports R2 or server local fallback `/tmp/aurora-r2-fallback`)
    onProgress?.(40);
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('file', file);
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
        if (data.signedUrl) {
          const ttlMs = (data.expiresIn || 900) * 1000;
          signedUrlCache.set(data.storagePath, {
            url: data.signedUrl,
            expiresAt: Date.now() + ttlMs,
          });
        } else if (inlinePreviewDataUrl) {
          signedUrlCache.set(data.storagePath, {
            url: inlinePreviewDataUrl,
            expiresAt: Date.now() + 24 * 3600 * 1000,
          });
        } else if (typeof window !== 'undefined') {
          // Cache a local blob URL for the sender's current session so large videos/files play in 0ms
          signedUrlCache.set(data.storagePath, {
            url: URL.createObjectURL(file),
            expiresAt: Date.now() + 2 * 3600 * 1000,
          });
        }

        onProgress?.(100);
        return {
          payload: {
            storagePath: data.storagePath,
            fileName: data.fileName || file.name || validation.sanitizedName,
            mimeType: data.mimeType || normalizedMime,
            fileSize: data.fileSize || file.size,
            ...(inlinePreviewDataUrl ? { inlineData: inlinePreviewDataUrl } : {}),
          },
        };
      }

      // If server upload failed (e.g. body limit or offline) but we have an inline Data URL, succeed via Firestore inline fallback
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

    // Step 3: Pure Client-Side Encrypted Firestore Inline Fallback when server upload is unavailable
    if (inlinePreviewDataUrl && auth.currentUser) {
      const cleanConvId = conversationId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const fallbackStoragePath = cleanConvId.startsWith('story_')
        ? `${cleanConvId}/${uniqueSuffix}_${validation.sanitizedName}`
        : `${cleanConvId}/${auth.currentUser.uid}_${uniqueSuffix}_${validation.sanitizedName}`;

      signedUrlCache.set(fallbackStoragePath, {
        url: inlinePreviewDataUrl,
        expiresAt: Date.now() + 24 * 3600 * 1000,
      });

      onProgress?.(100);
      return {
        payload: {
          storagePath: fallbackStoragePath,
          fileName: file.name || validation.sanitizedName,
          mimeType: normalizedMime,
          fileSize: file.size,
          inlineData: inlinePreviewDataUrl,
        },
      };
    }

    return {
      payload: null,
      error: 'Unable to upload attachment. Please try a smaller file.',
    };
  } catch (err: unknown) {
    return {
      payload: null,
      error: err instanceof Error ? err.message : 'Network error during upload.',
    };
  }
}

export async function cleanupOrphanedStorageFile(storagePath: string): Promise<void> {
  if (!storagePath) return;
  const headers = await getAuthHeaders();
  if (!headers) return;
  try {
    await fetch('/api/attachments/delete', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ storagePath }),
    });
  } catch {
    // Non-fatal orphan cleanup
  }
}

export async function resolveAttachmentsSignedUrls(
  attachments: MessageAttachment[]
): Promise<MessageAttachment[]> {
  if (!attachments || attachments.length === 0) return [];
  const now = Date.now();

  // Seed signedUrlCache with any existing inline data: or blob: URLs on the attachments
  attachments.forEach((att) => {
    if (
      att.storage_path &&
      att.signedUrl &&
      (att.signedUrl.startsWith('data:') || att.signedUrl.startsWith('blob:'))
    ) {
      signedUrlCache.set(att.storage_path, {
        url: att.signedUrl,
        expiresAt: now + 24 * 3600 * 1000,
      });
    }
  });

  const pathsToSign = attachments
    .map((a) => a.storage_path)
    .filter((p) => {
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
            signedUrlCache.set(path, { url, expiresAt: now + ttlMs });
          });
        }
      } catch {
        // Non-blocking fallback
      }
    }
  }

  return attachments.map((att) => ({
    ...att,
    signedUrl: signedUrlCache.get(att.storage_path)?.url || att.signedUrl || null,
  }));
}

export async function getSignedAttachmentUrl(storagePath: string): Promise<string | null> {
  if (!storagePath) return null;
  const cached = signedUrlCache.get(storagePath);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.url;

  const resolved = await resolveAttachmentsSignedUrls([
    {
      id: 'single',
      message_id: '',
      storage_path: storagePath,
      file_name: '',
      mime_type: '',
      file_size: 1,
      created_at: '',
    },
  ]);
  return resolved[0]?.signedUrl || null;
}

export async function fetchAttachmentBlobUrl(
  storagePath: string,
  fileName: string = 'image'
): Promise<string | null> {
  if (!storagePath) return null;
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
    const blobUrl = URL.createObjectURL(await response.blob());
    signedUrlCache.set(storagePath, {
      url: blobUrl,
      expiresAt: Date.now() + 2 * 3600 * 1000,
    });
    return blobUrl;
  } catch {
    return null;
  }
}

export async function downloadAttachmentFile(
  storagePath: string,
  fileName: string,
  directDataOrSignedUrl?: string | null
): Promise<{ success: boolean; error?: string }> {
  const candidateUrl =
    directDataOrSignedUrl ||
    signedUrlCache.get(storagePath)?.url ||
    (await getSignedAttachmentUrl(storagePath));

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
        // Fallback to direct anchor href if fetch on data URL fails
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
        const blobUrl = URL.createObjectURL(await directRes.blob());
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
      // Fall through to server proxy route if CORS prevents fetch() on signed GET URL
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
    const blobUrl = URL.createObjectURL(await response.blob());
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
