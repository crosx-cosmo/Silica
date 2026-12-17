'use client';

import * as React from 'react';
import { X, Download, ZoomIn, ZoomOut, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { downloadAttachmentFile } from '@/lib/services/attachment-service';
import { sanitizeSafeMediaUrl } from '@/lib/utils';

export interface ImageLightboxProps {
  isOpen: boolean;
  onClose: () => void;
  imageUrl: string;
  altText?: string;
  fileName?: string;
  storagePath?: string;
}

export function ImageLightbox({
  isOpen,
  onClose,
  imageUrl,
  altText = 'Image attachment',
  fileName = 'image.png',
  storagePath,
}: ImageLightboxProps) {
  const [zoom, setZoom] = React.useState(1);
  const [rotation, setRotation] = React.useState(0);
  const [isDownloading, setIsDownloading] = React.useState(false);

  // Keyboard escape handler
  const handleClose = React.useCallback(() => {
    setZoom(1);
    setRotation(0);
    onClose();
  }, [onClose]);

  // Keyboard escape handler
  React.useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const safeImageUrl = sanitizeSafeMediaUrl(imageUrl);

  const handleZoomIn = () => setZoom((prev) => Math.min(prev + 0.25, 3));
  const handleZoomOut = () => setZoom((prev) => Math.max(prev - 0.25, 0.5));
  const handleRotate = () => setRotation((prev) => (prev + 90) % 360);

  const handleDownload = async () => {
    if (storagePath) {
      setIsDownloading(true);
      await downloadAttachmentFile(storagePath, fileName, safeImageUrl || undefined);
      setIsDownloading(false);
    } else if (safeImageUrl) {
      const link = document.createElement('a');
      link.href = safeImageUrl;
      link.download = fileName;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Image preview"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 backdrop-blur-md animate-in fade-in duration-150"
      onClick={handleClose}
    >
      {/* Top action bar */}
      <div
        className="absolute top-0 inset-x-0 flex items-center justify-between p-4 bg-gradient-to-b from-black/80 via-black/40 to-transparent z-10"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="text-sm font-medium text-white/90 truncate max-w-[50vw]">
          {fileName}
        </span>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleZoomIn}
            className="text-white/80 hover:text-white hover:bg-white/10"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleZoomOut}
            className="text-white/80 hover:text-white hover:bg-white/10"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleRotate}
            className="text-white/80 hover:text-white hover:bg-white/10"
            title="Rotate"
            aria-label="Rotate"
          >
            <RotateCw className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleDownload}
            disabled={isDownloading}
            className="text-white/80 hover:text-white hover:bg-white/10"
            title="Download Image"
            aria-label="Download Image"
          >
            <Download className="size-4" />
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleClose}
            className="text-white/80 hover:text-white hover:bg-white/10 ml-2"
            title="Close (Esc)"
            aria-label="Close image preview"
          >
            <X className="size-5" />
          </Button>
        </div>
      </div>

      {/* Main Image Viewport */}
      <div
        className="relative max-w-[90vw] max-h-[85vh] flex items-center justify-center overflow-hidden select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {safeImageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={safeImageUrl}
            alt={altText}
            referrerPolicy="no-referrer"
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              transition: 'transform 0.15s ease-out',
            }}
            className="max-w-full max-h-[85vh] object-contain rounded-lg shadow-2xl"
            draggable={false}
          />
        ) : (
          <div className="rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm text-white/75">
            Unable to preview this media safely.
          </div>
        )}
      </div>
    </div>
  );
}
