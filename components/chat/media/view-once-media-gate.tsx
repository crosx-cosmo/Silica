'use client';

import * as React from 'react';
import { Eye, EyeOff, X, Lock, Loader2 } from 'lucide-react';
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
  const [resolvedUrls, setResolvedUrls] = React.useState<string[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);

  const alreadyViewedByMe =
    locallyViewed || Boolean(currentUserId && viewedBy.includes(currentUserId));
  const viewedByRecipient = isCurrentUser && viewedBy.length > 0;
  const mediaLabel =
    attachments.length > 1
      ? `${attachments.length} View-Once files`
      : attachments[0]?.mime_type?.startsWith('video/')
      ? 'View-Once Video'
      : attachments[0]?.mime_type?.startsWith('audio/')
      ? 'View-Once Audio'
      : 'View-Once Photo';

  const handleOpenOnce = async () => {
    if (isCurrentUser || alreadyViewedByMe || isLoading) return;
    setIsLoading(true);
    try {
      const resolved = await resolveAttachmentsSignedUrls(attachments, conversationId);
      const urls = resolved.map((a) => a.signedUrl || '').filter(Boolean);
      if (urls.length === 0) {
        toast.error('Could not load view-once media.');
        setIsLoading(false);
        return;
      }
      setResolvedUrls(urls);
      setOpenModal(true);
      if (currentUserId && messageId && !messageId.startsWith('temp_')) {
        void markViewOnceMediaOpened(conversationId, messageId, currentUserId);
      }
    } catch {
      toast.error('Failed to open view-once media.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCloseModal = () => {
    setOpenModal(false);
    setResolvedUrls([]);
    setLocallyViewed(true);
  };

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

  // Receiver already opened -> permanently locked placeholder
  if (alreadyViewedByMe) {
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
        disabled={isLoading}
        className="flex w-full items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2.5 text-left text-xs text-amber-900 hover:bg-amber-500/25 dark:border-amber-400/35 dark:bg-amber-400/15 dark:text-amber-100 transition-colors cursor-pointer"
      >
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500/25">
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-tight">{mediaLabel}</p>
          <p className="text-[0.625rem] opacity-80">
            Tap to view once · no save/download
          </p>
        </div>
        <Lock className="h-3.5 w-3.5 shrink-0 opacity-70" />
      </button>

      {openModal && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/95 p-4 backdrop-blur-sm select-none"
          onContextMenu={(e) => e.preventDefault()}
        >
          <button
            type="button"
            onClick={handleCloseModal}
            className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
            aria-label="Close view-once media"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="absolute top-4 left-4 inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-200 ring-1 ring-amber-400/40">
            <Eye className="h-3.5 w-3.5" />
            <span>View Once · Closes permanently on exit</span>
          </div>

          <div className="flex max-h-[82vh] max-w-[92vw] flex-col items-center gap-3 overflow-auto">
            {resolvedUrls.map((url, idx) => {
              const mime = (attachments[idx]?.mime_type || '').toLowerCase();
              if (mime.startsWith('video/')) {
                return (
                  <video
                    key={idx}
                    src={url}
                    controls
                    autoPlay
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    onEnded={handleCloseModal}
                    className="max-h-[75vh] max-w-full rounded-xl"
                  />
                );
              }
              if (mime.startsWith('audio/')) {
                return (
                  <audio
                    key={idx}
                    src={url}
                    controls
                    autoPlay
                    controlsList="nodownload"
                    onEnded={handleCloseModal}
                    className="w-72"
                  />
                );
              }
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={idx}
                  src={url}
                  alt="View-Once encrypted media"
                  draggable={false}
                  className="max-h-[78vh] max-w-full rounded-xl object-contain pointer-events-none"
                />
              );
            })}
          </div>
        </div>
      )}
    </>
  );
}
