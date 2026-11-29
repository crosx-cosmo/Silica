import { auth } from '@/lib/firebase/client';
import type { MessageAttachment, NewAttachmentPayload } from '@/types/chat.types';

export const MAX_IMAGE_SIZE = 15 * 1024 * 1024;
export const MAX_AUDIO_SIZE = 25 * 1024 * 1024;
export const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
export const MAX_DOCUMENT_SIZE = 25 * 1024 * 1024;
export const MAX_FILE_SIZE = 25 * 1024 * 1024;

// Vercel Serverless Function payload ceiling (~4.5 MB)
const VERCEL_SERVERLESS_BODY_LIMIT = 4.4 * 1024 * 1024;

const DANGEROUS_EXTENSIONS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'php', 'vbs', 'js', 'mjs', 'cjs',
  'scr', 'msi', 'dll', 'com', 'pif', 'application', 'gadget',
  'msp', 'hta', 'cpl', 'jar', 'reg', 'ps1', 'ps2', 'vbe', 'wsf',
  'html', 'htm', 'svg', 'xhtml',
]);

export interface FileValidationResult {
  valid: boolean;
  error?: string;
  category: 'image' | 'audio' | 'video' | 'file';
  sanitizedName: string;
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
    return { valid: false, error: 'No file provided.', category: 'file', sanitizedName: '' };
  }
  const name = file.name || 'attachment';
  const parts = name.split('.');
  const ext = (parts.length > 1 ? parts.pop() : '')?.toLowerCase() || '';

  if (DANGEROUS_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: `Executable or active file type (.${ext}) is not permitted for security reasons.`,
      category: 'file',
      sanitizedName: name,
    };
  }

  const mime = file.type?.toLowerCase() || '';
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
    return { valid: false, error: 'File is empty (0 bytes).', category, sanitizedName: name };
  }
  if (file.size > maxSize) {
    return {
      valid: false,
      error: `File exceeds maximum allowed size of ${Math.round(maxSize / (1024 * 1024))}MB for ${category} attachments.`,
      category,
      sanitizedName: name,
    };
  }

  return { valid: true, category, sanitizedName: name.replace(/[^\w.-]/g, '_') };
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
 * Hybrid Direct-to-R2 Presigned Upload Engine (Vercel 4.5 MB Serverless Bypass):
 * 1. Compresses large photos client-side (5-12 MB -> ~180-320 KB WebP/JPEG) and generates an instant inline preview.
 * 2. Requests a signed PutObject URL from `/api/attachments/presign-upload` (~300B JSON request).
 * 3. Streams the binary file directly from the browser to Cloudflare R2 with real XHR progress.
 * 4. Automatically falls back to `/api/attachments/upload` for files < 4.4 MB if direct R2 PUT is blocked by network/CORS.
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

    onProgress?.(12);
    const headerHex = await readFileMagicBytesHex(file, 16);
    const normalizedMime = (file.type || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();

    // Step 1: Request lightweight S3 PutObject Presigned URL from Next.js API route
    const presignRes = await fetch('/api/attachments/presign-upload', {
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

    const presignData = (await presignRes.json().catch(() => ({}))) as {
      uploadUrl?: string;
      storagePath?: string;
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
      signedUrl?: string;
      expiresIn?: number;
      error?: string;
    };

    if (presignRes.ok && presignData.uploadUrl && presignData.storagePath) {
      onProgress?.(20);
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

      // If file > 4.4MB and direct R2 PUT failed (e.g. network firewall blocked R2 endpoint)
      if (file.size > VERCEL_SERVERLESS_BODY_LIMIT) {
        return {
          payload: null,
          error:
            'Direct upload to Cloudflare R2 failed. Ensure your R2 bucket allows PUT requests in CORS settings for files over 4.5MB.',
        };
      }
    } else if (
      presignRes.status === 503 &&
      file.size <= 580 * 1024 &&
      auth.currentUser
    ) {
      // Automatic encrypted Firestore inline fallback for voice messages & compact media when R2 is not configured
      onProgress?.(45);
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to encode media attachment.'));
        reader.readAsDataURL(file);
      });

      const cleanConvId = conversationId.trim().replace(/[^a-zA-Z0-9_-]/g, '');
      const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const fallbackStoragePath = cleanConvId.startsWith('story_')
        ? `${cleanConvId}/${uniqueSuffix}_${validation.sanitizedName}`
        : `${cleanConvId}/${auth.currentUser.uid}_${uniqueSuffix}_${validation.sanitizedName}`;

      signedUrlCache.set(fallbackStoragePath, {
        url: dataUrl,
        expiresAt: Date.now() + 24 * 3600 * 1000,
      });

      onProgress?.(100);
      return {
        payload: {
          storagePath: fallbackStoragePath,
          fileName: file.name || validation.sanitizedName,
          mimeType: normalizedMime,
          fileSize: file.size,
          inlineData: dataUrl,
        },
      };
    } else if (!presignRes.ok && presignRes.status !== 404) {
      // If presign returned a 400/401/403/503 validation or config error, surface it immediately
      return {
        payload: null,
        error: presignData.error || `Upload failed (HTTP ${presignRes.status}).`,
      };
    }

    // Step 2: Fallback to server-proxied multipart upload for files within the 4.4 MB limit
    onProgress?.(35);
    const formData = new FormData();
    formData.append('conversationId', conversationId);
    formData.append('file', file);
    onProgress?.(60);

    const response = await fetch('/api/attachments/upload', {
      method: 'POST',
      headers,
      body: formData,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { payload: null, error: data?.error || `Upload failed (HTTP ${response.status}).` };
    }

    if (data.storagePath && data.signedUrl) {
      const ttlMs = (data.expiresIn || 900) * 1000;
      signedUrlCache.set(data.storagePath, {
        url: data.signedUrl,
        expiresAt: Date.now() + ttlMs,
      });
    } else if (data.storagePath && inlinePreviewDataUrl) {
      signedUrlCache.set(data.storagePath, {
        url: inlinePreviewDataUrl,
        expiresAt: Date.now() + 24 * 3600 * 1000,
      });
    }

    onProgress?.(100);
    return {
      payload: {
        storagePath: data.storagePath,
        fileName: data.fileName || file.name || validation.sanitizedName,
        mimeType: data.mimeType || file.type || 'application/octet-stream',
        fileSize: data.fileSize || file.size,
        ...(inlinePreviewDataUrl ? { inlineData: inlinePreviewDataUrl } : {}),
      },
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
  const headers = await getAuthHeaders();
  if (!headers) return null;
  try {
    const params = new URLSearchParams({ path: storagePath, name: fileName || 'image' });
    const response = await fetch(`/api/attachments/download?${params.toString()}`, {
      method: 'GET',
      headers,
    });
    if (!response.ok) return null;
    return URL.createObjectURL(await response.blob());
  } catch {
    return null;
  }
}

export async function downloadAttachmentFile(
  storagePath: string,
  fileName: string
): Promise<{ success: boolean; error?: string }> {
  // First try direct signed R2 URL download to avoid Vercel 4.5MB response streaming limits for large videos/files
  const directSignedUrl = await getSignedAttachmentUrl(storagePath);
  if (directSignedUrl) {
    try {
      const directRes = await fetch(directSignedUrl);
      if (directRes.ok) {
        const blobUrl = URL.createObjectURL(await directRes.blob());
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = fileName || 'download';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(blobUrl);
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
    URL.revokeObjectURL(blobUrl);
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
