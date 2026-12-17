import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp);base64,[a-zA-Z0-9+/=\s]+$/i;

/**
 * Validates that a user-supplied avatar or media URL uses a safe scheme
 * (`https:`, `http:`, `blob:`, relative `/`, or base64 raster `data:image/*`),
 * blocking `javascript:`, `vbscript:`, `data:text/html`, and `data:image/svg+xml`.
 */
export function sanitizeSafeMediaUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'blob:') {
      return trimmed;
    }
  } catch {
    return null;
  }
  return null;
}
