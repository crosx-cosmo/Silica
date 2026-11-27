/**
 * Client-Side Image Compression Utilities (HTML5 Canvas)
 * Enables zero-latency DP (Display Picture) uploads and custom Chat Theme
 * wallpaper uploads directly from the user's device.
 */

const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB input safety ceiling

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (PNG, JPG, WebP, GIF).'));
      return;
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
      reject(new Error('Image file is too large (max 15 MB).'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode the selected image file.'));
    };
    img.src = objectUrl;
  });
}

/**
 * Center-crops and compresses a user's uploaded Display Picture (DP) into a
 * crisp 240×240 square WebP/JPEG Data URL (~12–30 KB) ready for Firestore & real-time sync.
 */
export async function compressAvatarImageFile(
  file: File,
  targetSize = 240
): Promise<string> {
  const img = await loadImageElement(file);
  const canvas = document.createElement('canvas');
  canvas.width = targetSize;
  canvas.height = targetSize;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }

  // Center-crop square region from source image
  const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
  const sx = Math.max(0, ((img.naturalWidth || img.width) - minSide) / 2);
  const sy = Math.max(0, ((img.naturalHeight || img.height) - minSide) / 2);

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, targetSize, targetSize);
  ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, targetSize, targetSize);

  // Try WebP first, fallback to JPEG if WebP encoding isn't supported
  let dataUrl = canvas.toDataURL('image/webp', 0.84);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.84);
  }

  // Ensure it stays comfortably below 120,000 characters
  if (dataUrl.length > 120000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.68);
  }

  return dataUrl;
}

/**
 * Compresses an uploaded Chat Theme wallpaper from the user's device into
 * an optimized high-definition Data URL for instant local persistence.
 */
export async function compressChatThemeWallpaperFile(
  file: File,
  maxWidth = 1440,
  maxHeight = 1080
): Promise<string> {
  const img = await loadImageElement(file);
  const srcW = img.naturalWidth || img.width || 1280;
  const srcH = img.naturalHeight || img.height || 720;

  const ratio = Math.min(1, maxWidth / srcW, maxHeight / srcH);
  const targetW = Math.max(1, Math.round(srcW * ratio));
  const targetH = Math.max(1, Math.round(srcH * ratio));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = canvas.toDataURL('image/webp', 0.8);
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.8);
  }

  // Keep under ~1.2 MB in localStorage so quota is never exceeded
  if (dataUrl.length > 1_200_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.62);
  }

  return dataUrl;
}
