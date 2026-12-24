'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import {
  Eye,
  EyeOff,
  X,
  Lock,
  Loader2,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import type { MessageAttachment } from '@/types/chat.types';
import { markViewOnceMediaOpened } from '@/lib/services/message-service';
import { resolveAttachmentsSignedUrls } from '@/lib/services/attachment-service';
import { toast } from 'sonner';

interface ViewOnceMediaGateProps {
  conversationId: string;
  messageId: string;
  currentUserId?: string | null;
  isCurrentUser: boolean;
  attachments: MessageAttachment[];
  viewedBy?: string[];
}

interface ResolvedViewOnceItem {
  key: string;
  url: string;
  mimeType: string;
  fileName: string;
}

function resolveItemMimeType(att: MessageAttachment): string {
  const explicit = (att.mime_type || '').trim().toLowerCase();
  if (explicit && explicit !== 'application/octet-stream') return explicit;
  const name = (att.file_name || att.storage_path || '').toLowerCase();
  if (/\.(mp4|webm|mov|m4v|mkv|ogv)(\?|$)/.test(name)) return 'video/mp4';
  if (/\.(mp3|wav|ogg|m4a|aac|opus|flac)(\?|$)/.test(name)) return 'audio/mpeg';
  return explicit || 'image/jpeg';
}

export function ViewOnceMediaGate({
  conversationId,
  messageId,
  currentUserId,
  isCurrentUser,
  attachments,
  viewedBy = [],
}: ViewOnceMediaGateProps) {
  const [locallyViewed, setLocallyViewed] = React.useState(false);
  const [openModal, setOpenModal] = React.useState(false);
  const [resolvedItems, setResolvedItems] = React.useState<ResolvedViewOnceItem[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [loadedKeys, setLoadedKeys] = React.useState<Record<string, boolean>>({});
  const [failedKeys, setFailedKeys] = React.useState<Record<string, boolean>>({});
  const hasMarkedOpenedRef = React.useRef(false);
  const hasLoadedAnyRef = React.useRef(false);

  const alreadyViewedByMe =
    locallyViewed || Boolean(currentUserId && viewedBy.includes(currentUserId));
  const viewedByRecipient = isCurrentUser && viewedBy.length > 0;
  const primaryMime = attachments[0] ? resolveItemMimeType(attachments[0]) : '';
  const mediaLabel =
    attachments.length > 1
      ? `${attachments.length} View-Once files`
      : primaryMime.startsWith('video/')
      ? 'View-Once Video'
      : primaryMime.startsWith('audio/')
      ? 'View-Once Audio'
      : 'View-Once Photo';

  const commitOpenedLock = React.useCallback(() => {
    if (hasMarkedOpenedRef.current) return;
    hasMarkedOpenedRef.current = true;
    hasLoadedAnyRef.current = true;
    if (currentUserId && messageId && !messageId.startsWith('temp_')) {
      void markViewOnceMediaOpened(conversationId, messageId, currentUserId);
    }
  }, [conversationId, messageId, currentUserId]);

  const handleItemReady = React.useCallback(
    (itemKey: string) => {
      setLoadedKeys((prev) => (prev[itemKey] ? prev : { ...prev, [itemKey]: true }));
      setFailedKeys((prev) => {
        if (!prev[itemKey]) return prev;
        const next = { ...prev };
        delete next[itemKey];
        return next;
      });
      commitOpenedLock();
    },
    [commitOpenedLock]
  );

  const handleItemError = React.useCallback((itemKey: string) => {
    setFailedKeys((prev) => (prev[itemKey] ? prev : { ...prev, [itemKey]: true }));
    setLoadedKeys((prev) => {
      if (!prev[itemKey]) return prev;
      const next = { ...prev };
      delete next[itemKey];
      return next;
    });
  }, []);

  const loadAndOpen = React.useCallback(async () => {
    setIsLoading(true);
    setLoadedKeys({});
    setFailedKeys({});
    try {
      const resolved = await resolveAttachmentsSignedUrls(attachments, conversationId);
      const items: ResolvedViewOnceItem[] = [];
      resolved.forEach((att, idx) => {
        const url = (att.signedUrl || '').trim();
        if (!url) return;
        items.push({
          key: att.id || att.storage_path || `${messageId}_${idx}`,
          url,
          mimeType: resolveItemMimeType(att),
          fileName: att.file_name || `Media ${idx + 1}`,
        });
      });

      if (items.length === 0) {
        toast.error('Could not load view-once media. Please try again.');
        return;
      }

      setResolvedItems(items);
      setOpenModal(true);
    } catch {
      toast.error('Failed to open view-once media. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [attachments, conversationId, messageId]);

  const handleOpenOnce = async () => {
    if (isCurrentUser || alreadyViewedByMe || isLoading || openModal) return;
    await loadAndOpen();
  };

  const handleCloseModal = React.useCallback(() => {
    const didViewMedia = hasLoadedAnyRef.current || hasMarkedOpenedRef.current;
    setOpenModal(false);
    setResolvedItems([]);
    setLoadedKeys({});
    setFailedKeys({});
    if (didViewMedia) {
      setLocallyViewed(true);
    }
  }, []);

  React.useEffect(() => {
    if (!openModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openModal, handleCloseModal]);

  // Sender view: confirmation badge (cannot re-download from view-once lock either)
  if (isCurrentUser) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-white/20 bg-black/20 px-3 py-2 text-xs text-white/95">
        {viewedByRecipient ? (
          <EyeOff className="h-4 w-4 shrink-0 text-[#D9F99D]" />
        ) : (
          <Eye className="h-4 w-4 shrink-0 text-[#D9F99D]" />
        )}
        <div className="min-w-0">
          <p className="font-semibold leading-tight">
            {viewedByRecipient ? 'Opened' : mediaLabel}
          </p>
          <p className="text-[0.625rem] opacity-75">
            {viewedByRecipient
              ? 'Recipient viewed this one-time media'
              : '1× View Once · download disabled'}
          </p>
        </div>
      </div>
    );
  }

  const allFailed =
    resolvedItems.length > 0 &&
    resolvedItems.every((item) => Boolean(failedKeys[item.key]));

  const modalPortal =
    openModal && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={mediaLabel}
            className="fixed inset-0 z-[160] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm select-none"
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                handleCloseModal();
              }
            }}
          >
            <button
              type="button"
              onClick={handleCloseModal}
              className="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
              aria-label="Close view-once media"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="absolute top-4 left-4 z-10 inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-200 ring-1 ring-amber-400/40">
              <Eye className="h-3.5 w-3.5" />
              <span>View Once · Closes permanently on exit</span>
            </div>

            <div className="flex max-h-[82vh] w-full max-w-[92vw] flex-col items-center justify-center gap-4 overflow-auto pt-10 pb-4">
              {allFailed ? (
                <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-6 text-center text-white">
                  <AlertCircle className="h-8 w-8 text-amber-300" />
                  <p className="text-sm font-semibold">
                    Media load nahi ho payi
                  </p>
                  <p className="text-xs text-white/75">
                    Yeh abhi &ldquo;Opened&rdquo; mark nahi hui hai. Retry karke dobara open karein.
                  </p>
                  <button
                    type="button"
                    onClick={() => void loadAndOpen()}
                    disabled={isLoading}
                    className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-4 py-2 text-xs font-bold text-black hover:bg-amber-400 cursor-pointer disabled:opacity-60"
                  >
                    {isLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="h-3.5 w-3.5" />
                    )}
                    <span>Retry</span>
                  </button>
                </div>
              ) : (
                resolvedItems.map((item) => {
                  const isItemLoaded = Boolean(loadedKeys[item.key]);
                  const isItemFailed = Boolean(failedKeys[item.key]);
                  const shouldAutoCloseOnEnd = resolvedItems.length === 1;

                  if (item.mimeType.startsWith('video/')) {
                    return (
                      <div
                        key={item.key}
                        className="relative flex min-h-[160px] max-w-full flex-col items-center justify-center"
                      >
                        {!isItemLoaded && !isItemFailed && (
                          <div className="absolute inset-0 flex items-center justify-center">
                            <Loader2 className="h-8 w-8 animate-spin text-amber-300" />
                          </div>
                        )}
                        {isItemFailed ? (
                          <div className="flex items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs text-amber-200">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>Failed to load video</span>
                          </div>
                        ) : (
                          <video
                            src={item.url}
                            controls
                            autoPlay
                            playsInline
                            controlsList="nodownload noplaybackrate"
                            disablePictureInPicture
                            onLoadedData={() => handleItemReady(item.key)}
                            onCanPlay={() => handleItemReady(item.key)}
                            onError={() => handleItemError(item.key)}
                            onEnded={shouldAutoCloseOnEnd ? handleCloseModal : undefined}
                            className={`max-h-[75vh] max-w-full rounded-xl transition-opacity duration-200 ${
                              isItemLoaded ? 'opacity-100' : 'opacity-0'
                            }`}
                          />
                        )}
                      </div>
                    );
                  }

                  if (item.mimeType.startsWith('audio/')) {
                    return (
                      <div
                        key={item.key}
                        className="flex flex-col items-center gap-2 rounded-2xl bg-white/10 p-5"
                      >
                        {!isItemLoaded && !isItemFailed && (
                          <div className="flex items-center gap-2 text-xs text-amber-200">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Loading audio...</span>
                          </div>
                        )}
                        {isItemFailed ? (
                          <div className="flex items-center gap-2 text-xs text-amber-200">
                            <AlertCircle className="h-4 w-4 shrink-0" />
                            <span>Failed to load audio</span>
                          </div>
                        ) : (
                          <audio
                            src={item.url}
                            controls
                            autoPlay
                            controlsList="nodownload"
                            onLoadedData={() => handleItemReady(item.key)}
                            onCanPlay={() => handleItemReady(item.key)}
                            onError={() => handleItemError(item.key)}
                            onEnded={shouldAutoCloseOnEnd ? handleCloseModal : undefined}
                            className="w-72"
                          />
                        )}
                      </div>
                    );
                  }

                  return (
                    <div
                      key={item.key}
                      className="relative flex min-h-[160px] min-w-[160px] max-w-full items-center justify-center"
                    >
                      {!isItemLoaded && !isItemFailed && (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Loader2 className="h-8 w-8 animate-spin text-amber-300" />
                        </div>
                      )}
                      {isItemFailed ? (
                        <div className="flex items-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs text-amber-200">
                          <AlertCircle className="h-4 w-4 shrink-0" />
                          <span>Failed to load image</span>
                        </div>
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.url}
                          alt={item.fileName || 'View-Once encrypted media'}
                          draggable={false}
                          onLoad={() => handleItemReady(item.key)}
                          onError={() => handleItemError(item.key)}
                          className={`max-h-[78vh] max-w-full rounded-xl object-contain pointer-events-none transition-opacity duration-200 ${
                            isItemLoaded ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  // Receiver already opened AND modal is closed -> permanently locked placeholder
  if (alreadyViewedByMe && !openModal) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-slate-300/60 bg-slate-100/80 px-3 py-2 text-xs text-slate-500 dark:border-white/10 dark:bg-white/5 dark:text-slate-400">
        <EyeOff className="h-4 w-4 shrink-0" />
        <div className="min-w-0">
          <p className="font-semibold italic leading-tight">Opened</p>
          <p className="text-[0.625rem] opacity-80">View-Once media expired</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleOpenOnce()}
        disabled={isLoading || openModal}
        className="flex w-full items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2.5 text-left text-xs text-amber-900 hover:bg-amber-500/25 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-100 transition-colors cursor-pointer disabled:opacity-80"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500/25">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-tight">
            {openModal ? 'Viewing now...' : mediaLabel}
          </p>
          <p className="text-[0.625rem] opacity-80">
            {openModal
              ? 'Closes permanently on exit'
              : 'Tap to view once · no save/download'}
          </p>
        </div>
        <Lock className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>

      {modalPortal}
    </>
  );
}
