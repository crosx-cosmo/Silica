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

/**
 * Optimizes an outgoing chat or story photo before network upload:
 * - Resizes ultra-large camera photos (e.g. 4000x3000 8MB) to max 1600px while preserving crisp aspect ratio.
 * - Encodes to WebP/JPEG (~120–320 KB) so uploads complete 5-10x faster on 4G/low network.
 * - Generates an instant compact inline preview Data URL so both sender and receiver render in 0ms without waiting for R2 signing.
 */
export async function compressChatImageAttachment(
  file: File,
  maxDimension = 1600
): Promise<{ file: File; inlinePreviewDataUrl?: string }> {
  const lowerType = (file.type || '').toLowerCase();
  // Skip GIFs (preserve animation) or non-images
  if (!lowerType.startsWith('image/') || lowerType === 'image/gif') {
    return { file };
  }

  try {
    const img = await loadImageElement(file);
    const srcW = img.naturalWidth || img.width || 1280;
    const srcH = img.naturalHeight || img.height || 720;

    const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { file };

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let outMime = 'image/webp';
    let dataUrl = canvas.toDataURL(outMime, 0.84);
    if (!dataUrl.startsWith('data:image/webp')) {
      outMime = 'image/jpeg';
      dataUrl = canvas.toDataURL(outMime, 0.84);
    }

    // Build a compact inline Data URL (<= 260 KB chars) for 0ms instant P2P-like Firestore delivery
    let inlinePreviewDataUrl: string | undefined =
      dataUrl.length <= 260_000 ? dataUrl : undefined;
    if (!inlinePreviewDataUrl) {
      const previewScale = Math.min(1, 960 / Math.max(targetW, targetH));
      const pW = Math.max(1, Math.round(targetW * previewScale));
      const pH = Math.max(1, Math.round(targetH * previewScale));
      const pCanvas = document.createElement('canvas');
      pCanvas.width = pW;
      pCanvas.height = pH;
      const pCtx = pCanvas.getContext('2d');
      if (pCtx) {
        pCtx.imageSmoothingEnabled = true;
        pCtx.imageSmoothingQuality = 'medium';
        pCtx.drawImage(canvas, 0, 0, pW, pH);
        let pUrl = pCanvas.toDataURL('image/webp', 0.74);
        if (!pUrl.startsWith('data:image/webp')) {
          pUrl = pCanvas.toDataURL('image/jpeg', 0.74);
        }
        if (pUrl.length <= 260_000) {
          inlinePreviewDataUrl = pUrl;
        }
      }
    }

    // Only replace original file if original was > 280 KB and compressed blob is smaller
    if (file.size <= 280 * 1024 && scale === 1) {
      return { file, inlinePreviewDataUrl };
    }

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), outMime, 0.84)
    );
    if (!blob || blob.size >= file.size) {
      return { file, inlinePreviewDataUrl };
    }

    const baseName = (file.name || 'photo').replace(/\.[^.]+$/, '');
    const ext = outMime === 'image/webp' ? 'webp' : 'jpg';
    const optimizedFile = new File([blob], `${baseName}.${ext}`, {
      type: outMime,
      lastModified: Date.now(),
    });

    return { file: optimizedFile, inlinePreviewDataUrl };
  } catch {
    return { file };
  }
}

