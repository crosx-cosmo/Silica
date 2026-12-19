'use client';

import * as React from 'react';
import Image from 'next/image';
import {
  FileText,
  Download,
  Maximize2,
  Loader2,
  FileArchive,
  FileCode,
  FileSpreadsheet,
  File as FileIcon,
  ImageOff,
  Play,
  Pause,
  Volume2,
} from 'lucide-react';
import type { MessageAttachment } from '@/types/chat.types';
import {
  resolveAttachmentsSignedUrls,
  downloadAttachmentFile,
  fetchAttachmentBlobUrl,
  formatFileSize,
  inferClientMimeType,
} from '@/lib/services/attachment-service';
import { ImageLightbox } from './image-lightbox';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  decodeWaveformFromFileName,
  extractAudioUrlWaveformPeaks,
  generateDeterministicSpeechWaveform,
  WAVEFORM_BAR_COUNT,
} from '@/lib/audio/waveform-Utils';

interface AttachmentRendererProps {
  attachments: MessageAttachment[];
  isCurrentUser?: boolean;
  isOwnMessage?: boolean;
  hasTextContent?: boolean;
}

const VOICE_PLAYBACK_SPEEDS = [1, 1.25, 1.5, 2] as const;

function parseDurationFromFileName(fileName: string): number {
  const match = fileName.match(/voice_message_(\d+)s_/i);
  if (match && match[1]) {
    const parsed = parseInt(match[1], 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 0;
}

function getMimeType(att: MessageAttachment): string {
  const legacyFileType = (att as unknown as { file_type?: string }).file_type;
  return inferClientMimeType(
    att.file_name,
    att.mime_type || legacyFileType || 'application/octet-stream'
  );
}

export const AttachmentRenderer = React.memo(function AttachmentRenderer({
  attachments,
  isCurrentUser,
  isOwnMessage,
  hasTextContent = false,
}: AttachmentRendererProps) {
  const own = Boolean(isCurrentUser ?? isOwnMessage);

  // Identify only storage paths that do not already carry an inline data:/blob:/https: signedUrl
  const unhydratedPathsKey = React.useMemo(
    () =>
      attachments
        .filter((a) => Boolean(a.storage_path) && !a.signedUrl)
        .map((a) => a.storage_path)
        .join('|'),
    [attachments]
  );

  const [signedState, setSignedState] = React.useState<{
    key: string;
    urls: Record<string, string>;
  }>({ key: '', urls: {} });

  const [downloadingId, setDownloadingId] = React.useState<string | null>(null);
  const [activeLightboxImage, setActiveLightboxImage] = React.useState<{
    url: string;
    fileName: string;
    storagePath: string;
  } | null>(null);

  const attachmentsRef = React.useRef(attachments);
  React.useEffect(() => {
    attachmentsRef.current = attachments;
  }, [attachments]);

  React.useEffect(() => {
    let isMounted = true;
    if (!unhydratedPathsKey) return;

    resolveAttachmentsSignedUrls(attachmentsRef.current)
      .then((resolvedList) => {
        if (!isMounted) return;
        const nextMap: Record<string, string> = {};
        resolvedList.forEach((item) => {
          if (item.storage_path && item.signedUrl) {
            nextMap[item.storage_path] = item.signedUrl;
          }
        });
        setSignedState({ key: unhydratedPathsKey, urls: nextMap });
      })
      .catch(() => {
        if (!isMounted) return;
        setSignedState({ key: unhydratedPathsKey, urls: {} });
      });

    return () => {
      isMounted = false;
    };
  }, [unhydratedPathsKey]);

  const urlMap = React.useMemo(() => {
    const map: Record<string, string> =
      signedState.key === unhydratedPathsKey ? { ...signedState.urls } : {};
    attachments.forEach((att) => {
      if (att.storage_path && att.signedUrl && !map[att.storage_path]) {
        map[att.storage_path] = att.signedUrl;
      }
    });
    return map;
  }, [attachments, signedState, unhydratedPathsKey]);

  const isLoadingUrls =
    Boolean(unhydratedPathsKey) && signedState.key !== unhydratedPathsKey;

  const imageAttachments = React.useMemo(
    () =>
      attachments.filter((a) => {
        const mime = getMimeType(a);
        return mime.startsWith('image/') && mime !== 'image/svg+xml';
      }),
    [attachments]
  );

  const videoAttachments = React.useMemo(
    () => attachments.filter((a) => getMimeType(a).startsWith('video/')),
    [attachments]
  );

  const audioAttachments = React.useMemo(
    () => attachments.filter((a) => getMimeType(a).startsWith('audio/')),
    [attachments]
  );

  const documentAttachments = React.useMemo(
    () =>
      attachments.filter((a) => {
        const mime = getMimeType(a);
        return (
          !mime.startsWith('image/') &&
          !mime.startsWith('video/') &&
          !mime.startsWith('audio/')
        );
      }),
    [attachments]
  );

  const handleDownload = React.useCallback(
    async (attachment: MessageAttachment) => {
      try {
        setDownloadingId(attachment.id);
        const directUrl = urlMap[attachment.storage_path] || attachment.signedUrl || null;
        const res = await downloadAttachmentFile(
          attachment.storage_path,
          attachment.file_name,
          directUrl
        );
        if (!res.success && res.error) {
          toast.error(res.error);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Download failed';
        toast.error(msg);
      } finally {
        setDownloadingId(null);
      }
    },
    [urlMap]
  );

  return (
    <div className={cn('flex flex-col gap-1.5 w-full min-w-0 max-w-full', hasTextContent && 'mb-1.5')}>
      {/* 1. Image Grid / Single Image Preview */}
      {imageAttachments.length > 0 && (
        <div
          className={cn(
            'grid gap-1.5 overflow-hidden rounded-xl w-full min-w-0',
            imageAttachments.length === 1
              ? 'grid-cols-1 max-w-[17rem] sm:max-w-[22rem]'
              : 'grid-cols-2 max-w-[18rem] sm:max-w-[24rem]'
          )}
        >
          {imageAttachments.map((img, index) => {
            const signedUrl = urlMap[img.storage_path];
            const isHeroSpan =
              (imageAttachments.length === 3 || imageAttachments.length === 5) &&
              index === 0;
            return (
              <div
                key={img.id}
                className={cn('min-w-0', isHeroSpan && 'col-span-2')}
              >
                <ImageAttachmentItem
                  attachment={img}
                  signedUrl={signedUrl}
                  isLoading={isLoadingUrls}
                  isSingle={imageAttachments.length === 1 || isHeroSpan}
                  onOpenLightbox={(resolvedUrl) => {
                    setActiveLightboxImage({
                      url: resolvedUrl,
                      fileName: img.file_name,
                      storagePath: img.storage_path,
                    });
                  }}
                  onDownload={() => handleDownload(img)}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 2. Video Players (Single or Multi-Video Grid) */}
      {videoAttachments.length > 0 && (
        <div
          className={cn(
            'grid gap-1.5 w-full min-w-0 max-w-[18rem] sm:max-w-[24rem]',
            videoAttachments.length === 1 ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2'
          )}
        >
          {videoAttachments.map((vid) => (
            <VideoAttachmentItem
              key={vid.id}
              attachment={vid}
              signedUrl={urlMap[vid.storage_path]}
              isLoading={isLoadingUrls}
              isOwnMessage={own}
              onDownload={() => handleDownload(vid)}
            />
          ))}
        </div>
      )}

      {/* 3. Voice / Audio Clip Players */}
      {audioAttachments.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {audioAttachments.map((aud) => (
            <VoiceAudioPlayer
              key={aud.id}
              attachment={aud}
              signedUrl={urlMap[aud.storage_path]}
              isLoading={isLoadingUrls}
              isOwnMessage={own}
              isDownloading={downloadingId === aud.id}
              onDownload={() => handleDownload(aud)}
            />
          ))}
        </div>
      )}

      {/* 4. Document Cards */}
      {documentAttachments.length > 0 && (
        <div className="flex flex-col gap-1.5 w-full min-w-0 max-w-[18rem] sm:max-w-[23rem]">
          {documentAttachments.map((doc) => {
            const isDownloading = downloadingId === doc.id;
            const mime = getMimeType(doc);
            return (
              <div
                key={doc.id}
                onClick={() => handleDownload(doc)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void handleDownload(doc);
                  }
                }}
                className={cn(
                  'group/doc flex w-full min-w-0 items-center gap-2.5 sm:gap-3 rounded-xl border p-2.5 transition-colors cursor-pointer select-none',
                  own
                    ? 'border-[#B8DC7C] bg-[#CEE998]/85 hover:bg-[#C6E58B] text-[#1D2D0C]'
                    : 'border-[#E6E3F4] bg-[#F7F6FC] hover:bg-[#EFEAFA] text-[#1D1B2B] dark:border-[#2C2942] dark:bg-[#232136] dark:hover:bg-[#2A2740] dark:text-[#F4F3FA]'
                )}
              >
                <div
                  className={cn(
                    'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform group-hover/doc:scale-105',
                    own
                      ? 'bg-[#1D2D0C]/10 text-[#1D2D0C]'
                      : 'bg-[#7A68F0]/15 text-[#6D5CE7] dark:bg-[#7A68F0]/20 dark:text-[#B9ADFF]'
                  )}
                >
                  {getDocumentIcon(mime, doc.file_name)}
                </div>

                <div className="flex-1 min-w-0 text-left">
                  <p className="truncate text-xs font-semibold leading-snug">
                    {doc.file_name}
                  </p>
                  <p
                    className={cn(
                      'mt-0.5 font-mono text-[0.6875rem]',
                      own
                        ? 'text-[#314A16]/80'
                        : 'text-[#8E8AA6] dark:text-[#9893B3]'
                    )}
                  >
                    {formatFileSize(doc.file_size)} • {getFileExtension(doc.file_name)}
                  </p>
                </div>

                <div
                  className={cn(
                    'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors',
                    own
                      ? 'bg-[#1D2D0C]/10 text-[#1D2D0C] group-hover/doc:bg-[#1D2D0C]/20'
                      : 'bg-black/5 text-[#5D577A] group-hover/doc:bg-black/10 dark:bg-white/5 dark:text-[#C5C1DC]'
                  )}
                  title="Download file"
                >
                  {isDownloading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal for Images */}
      <ImageLightbox
        isOpen={Boolean(activeLightboxImage)}
        onClose={() => setActiveLightboxImage(null)}
        imageUrl={activeLightboxImage?.url || ''}
        fileName={activeLightboxImage?.fileName}
        storagePath={activeLightboxImage?.storagePath}
      />
    </div>
  );
});

interface ImageAttachmentItemProps {
  attachment: MessageAttachment;
  signedUrl?: string;
  isLoading: boolean;
  isSingle: boolean;
  onOpenLightbox: (resolvedUrl: string) => void;
  onDownload: () => void;
}

const ImageAttachmentItem = React.memo(function ImageAttachmentItem({
  attachment,
  signedUrl,
  isLoading,
  isSingle,
  onOpenLightbox,
  onDownload,
}: ImageAttachmentItemProps) {
  const [imageLoaded, setImageLoaded] = React.useState(false);
  const [imageError, setImageError] = React.useState(false);
  const [proxyBlobUrl, setProxyBlobUrl] = React.useState<string | null>(null);
  const [triedProxy, setTriedProxy] = React.useState(false);
  const triedProxyRef = React.useRef(false);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerProxyFallback = React.useCallback(() => {
    if (triedProxyRef.current) return;
    triedProxyRef.current = true;
    fetchAttachmentBlobUrl(attachment.storage_path, attachment.file_name)
      .then((blobUrl) => {
        if (!mountedRef.current) {
          if (blobUrl && blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(blobUrl);
          }
          return;
        }
        setTriedProxy(true);
        if (blobUrl) {
          setProxyBlobUrl(blobUrl);
          setImageError(false);
        } else {
          setImageError(true);
        }
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setTriedProxy(true);
        setImageError(true);
      });
  }, [attachment.storage_path, attachment.file_name]);

  React.useEffect(() => {
    if (!isLoading && !signedUrl && !triedProxyRef.current) {
      triggerProxyFallback();
    }
  }, [isLoading, signedUrl, triggerProxyFallback]);

  React.useEffect(() => {
    return () => {
      if (proxyBlobUrl && proxyBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(proxyBlobUrl);
      }
    };
  }, [proxyBlobUrl]);

  const effectiveUrl = proxyBlobUrl || signedUrl;

  return (
    <div
      className={cn(
        'group/img relative overflow-hidden rounded-xl w-full min-w-0',
        isSingle
          ? imageLoaded
            ? 'max-h-[20rem] sm:max-h-[22rem]'
            : 'min-h-[11rem] bg-black/5 dark:bg-white/5'
          : 'aspect-square bg-black/5 dark:bg-white/5'
      )}
    >
      {(isLoading || (!imageLoaded && !imageError && (!triedProxy || effectiveUrl))) && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/5 dark:bg-white/5 animate-pulse">
          <Loader2 className="h-5 w-5 animate-spin text-[#7A68F0]" />
        </div>
      )}

      {!isLoading && (!effectiveUrl || imageError) && triedProxy && (
        <div className="flex h-40 w-full flex-col items-center justify-center gap-1.5 bg-black/5 p-4 text-center dark:bg-white/5">
          <ImageOff className="h-6 w-6 text-[#8E8AA6]" />
          <p className="text-xs text-[#8E8AA6] truncate max-w-full">
            {attachment.file_name}
          </p>
        </div>
      )}

      {effectiveUrl && !imageError && (
        <>
          <Image
            src={effectiveUrl}
            alt={attachment.file_name}
            width={720}
            height={540}
            unoptimized
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onClick={() => onOpenLightbox(effectiveUrl)}
            onLoad={() => setImageLoaded(true)}
            onError={() => {
              if (!triedProxyRef.current) {
                triggerProxyFallback();
              } else {
                setImageError(true);
              }
            }}
            className={cn(
              'block cursor-pointer transition-[opacity,transform] duration-200 group-hover/img:scale-[1.02]',
              isSingle
                ? 'w-full h-auto max-h-[20rem] sm:max-h-[22rem] object-cover'
                : 'h-full w-full object-cover',
              imageLoaded ? 'opacity-100' : 'opacity-0'
            )}
          />

          {imageLoaded && (
            <div className="pointer-events-none absolute inset-0 flex items-end justify-between bg-gradient-to-t from-black/60 via-transparent to-transparent p-2.5 opacity-0 transition-opacity duration-150 group-hover/img:opacity-100">
              <span className="truncate text-[0.6875rem] font-medium text-white/90 max-w-[70%]">
                {attachment.file_name}
              </span>
              <div className="pointer-events-auto flex items-center gap-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenLightbox(effectiveUrl);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/75"
                  title="View full screen"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDownload();
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-lg bg-black/50 text-white backdrop-blur-md transition-colors hover:bg-black/75"
                  title="Download image"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
});

interface VideoAttachmentItemProps {
  attachment: MessageAttachment;
  signedUrl?: string;
  isLoading: boolean;
  isOwnMessage: boolean;
  onDownload: () => void;
}

const VideoAttachmentItem = React.memo(function VideoAttachmentItem({
  attachment,
  signedUrl,
  isLoading,
  isOwnMessage,
  onDownload,
}: VideoAttachmentItemProps) {
  const [proxyBlobUrl, setProxyBlobUrl] = React.useState<string | null>(null);
  const triedProxyRef = React.useRef(false);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerProxyFallback = React.useCallback(() => {
    if (triedProxyRef.current) return;
    triedProxyRef.current = true;
    fetchAttachmentBlobUrl(attachment.storage_path, attachment.file_name)
      .then((blobUrl) => {
        if (!mountedRef.current) {
          if (blobUrl && blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(blobUrl);
          }
          return;
        }
        if (blobUrl) {
          setProxyBlobUrl(blobUrl);
        }
      })
      .catch(() => {});
  }, [attachment.storage_path, attachment.file_name]);

  React.useEffect(() => {
    if (!isLoading && !signedUrl && !triedProxyRef.current) {
      triggerProxyFallback();
    }
  }, [isLoading, signedUrl, triggerProxyFallback]);

  React.useEffect(() => {
    return () => {
      if (proxyBlobUrl && proxyBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(proxyBlobUrl);
      }
    };
  }, [proxyBlobUrl]);

  const effectiveUrl = proxyBlobUrl || signedUrl;

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border border-black/10 bg-black/90 dark:border-white/10">
      {isLoading && !effectiveUrl ? (
        <div className="flex h-40 w-full items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-white/60" />
        </div>
      ) : effectiveUrl ? (
        <video
          src={effectiveUrl}
          controls
          playsInline
          preload="metadata"
          onError={() => {
            if (!triedProxyRef.current) {
              triggerProxyFallback();
            }
          }}
          className="block max-h-[17.5rem] w-full rounded-t-xl bg-black object-contain"
        />
      ) : (
        <div className="flex h-36 w-full items-center justify-center text-xs text-white/60">
          Video preview unavailable
        </div>
      )}
      <div
        className={cn(
          'flex min-w-0 items-center justify-between gap-2 px-3 py-1.5 text-xs',
          isOwnMessage
            ? 'bg-[#CBE896] text-[#1D2D0C]'
            : 'bg-[#1D1B2B] text-white/90'
        )}
      >
        <span className="min-w-0 flex-1 truncate font-medium">{attachment.file_name}</span>
        <button
          type="button"
          onClick={onDownload}
          className="flex shrink-0 items-center gap-1 font-mono text-[0.6875rem] opacity-80 hover:opacity-100"
        >
          <Download className="h-3 w-3" />
          <span>{formatFileSize(attachment.file_size)}</span>
        </button>
      </div>
    </div>
  );
});

interface VoiceAudioPlayerProps {
  attachment: MessageAttachment;
  signedUrl?: string;
  isLoading: boolean;
  isOwnMessage: boolean;
  isDownloading?: boolean;
  onDownload: () => void;
}

const VoiceAudioPlayer = React.memo(function VoiceAudioPlayer({
  attachment,
  signedUrl,
  isLoading,
  isOwnMessage,
  isDownloading,
  onDownload,
}: VoiceAudioPlayerProps) {
  const audioRef = React.useRef<HTMLAudioElement | null>(null);
  const waveformTrackRef = React.useRef<HTMLDivElement | null>(null);
  const isDraggingRef = React.useRef(false);
  const triedProxyRef = React.useRef(false);
  const triedDecodePeaksRef = React.useRef(false);

  const [isPlaying, setIsPlaying] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [hoverProgress, setHoverProgress] = React.useState<number | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = React.useState(0);
  const [durationSec, setDurationSec] = React.useState<number>(() =>
    parseDurationFromFileName(attachment.file_name)
  );
  const [playbackRate, setPlaybackRate] =
    React.useState<(typeof VOICE_PLAYBACK_SPEEDS)[number]>(1);
  const [proxyBlobUrl, setProxyBlobUrl] = React.useState<string | null>(null);
  const [audioFailed, setAudioFailed] = React.useState(false);
  const [decodedPeaks, setDecodedPeaks] = React.useState<number[] | null>(null);

  const embeddedOrSeededWaveform = React.useMemo(() => {
    const fromName = decodeWaveformFromFileName(attachment.file_name);
    if (fromName && fromName.length === WAVEFORM_BAR_COUNT) {
      return fromName;
    }
    return generateDeterministicSpeechWaveform(
      `${attachment.id}_${attachment.file_name}`,
      WAVEFORM_BAR_COUNT
    );
  }, [attachment.id, attachment.file_name]);

  const waveformBars = decodedPeaks || embeddedOrSeededWaveform;

  const mountedRef = React.useRef(true);
  const lastUiPctRef = React.useRef(-1);
  const lastUiSecRef = React.useRef(-1);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const triggerProxyFallback = React.useCallback(() => {
    if (triedProxyRef.current) return;
    triedProxyRef.current = true;
    fetchAttachmentBlobUrl(attachment.storage_path, attachment.file_name)
      .then((blobUrl) => {
        if (!mountedRef.current) {
          if (blobUrl && blobUrl.startsWith('blob:')) {
            URL.revokeObjectURL(blobUrl);
          }
          return;
        }
        if (blobUrl) {
          setProxyBlobUrl(blobUrl);
          setAudioFailed(false);
        } else {
          setAudioFailed(true);
        }
      })
      .catch(() => {
        if (!mountedRef.current) return;
        setAudioFailed(true);
      });
  }, [attachment.storage_path, attachment.file_name]);

  React.useEffect(() => {
    if (!isLoading && !signedUrl && !triedProxyRef.current) {
      triggerProxyFallback();
    }
  }, [isLoading, signedUrl, triggerProxyFallback]);

  React.useEffect(() => {
    return () => {
      if (proxyBlobUrl && proxyBlobUrl.startsWith('blob:')) {
        URL.revokeObjectURL(proxyBlobUrl);
      }
    };
  }, [proxyBlobUrl]);

  const effectiveUrl = proxyBlobUrl || signedUrl;

  // If legacy voice clip doesn't have an embedded `wf-` signature and we have a local blob URL, decode real peaks
  React.useEffect(() => {
    if (
      !proxyBlobUrl ||
      triedDecodePeaksRef.current ||
      decodeWaveformFromFileName(attachment.file_name)
    ) {
      return;
    }
    triedDecodePeaksRef.current = true;
    void extractAudioUrlWaveformPeaks(proxyBlobUrl, WAVEFORM_BAR_COUNT).then(
      (peaks) => {
        if (peaks && peaks.length === WAVEFORM_BAR_COUNT) {
          setDecodedPeaks(peaks);
        }
      }
    );
  }, [proxyBlobUrl, attachment.file_name]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio || !effectiveUrl) return;
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      audio.playbackRate = playbackRate;
      void audio.play().catch(() => {
        if (!triedProxyRef.current) {
          triggerProxyFallback();
        }
      });
      setIsPlaying(true);
    }
  };

  const handleCycleSpeed = () => {
    const idx = VOICE_PLAYBACK_SPEEDS.indexOf(playbackRate);
    const nextRate =
      VOICE_PLAYBACK_SPEEDS[(idx + 1) % VOICE_PLAYBACK_SPEEDS.length];
    setPlaybackRate(nextRate);
    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const seekToClientX = React.useCallback(
    (clientX: number) => {
      const track = waveformTrackRef.current;
      const audio = audioRef.current;
      if (!track) return;
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const pct = ratio * 100;
      setProgress(pct);

      const total =
        audio && Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : durationSec;
      if (total > 0) {
        const targetTime = ratio * total;
        setCurrentTimeSec(targetTime);
        if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
          audio.currentTime = targetTime;
        }
      }
    },
    [durationSec]
  );

  const handlePointerDownTrack = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekToClientX(e.clientX);
  };

  const handlePointerMoveTrack = (e: React.PointerEvent<HTMLDivElement>) => {
    const track = waveformTrackRef.current;
    if (track) {
      const rect = track.getBoundingClientRect();
      if (rect.width > 0) {
        setHoverProgress(
          Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
        );
      }
    }
    if (isDraggingRef.current) {
      seekToClientX(e.clientX);
    }
  };

  const handlePointerUpTrack = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const formatTime = (sec: number) => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const mins = Math.floor(sec / 60);
    const secs = Math.floor(sec % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const displayTime =
    isPlaying || currentTimeSec > 0
      ? `${formatTime(currentTimeSec)}${
          durationSec > 0 ? ` / ${formatTime(durationSec)}` : ''
        }`
      : durationSec > 0
      ? formatTime(durationSec)
      : 'Voice Note';

  const activeBarIndex = Math.floor(
    (progress / 100) * Math.max(1, waveformBars.length - 1)
  );

  return (
    <div
      className={cn(
        'flex w-[min(20.5rem,calc(100vw-5.75rem))] sm:w-[21.5rem] max-w-full min-w-0 items-center gap-2 sm:gap-[0.65rem] rounded-[1rem] border px-2.5 sm:px-[0.75rem] py-[0.625rem] transition-colors shadow-2xs',
        isOwnMessage
          ? 'border-[#B8DC7C] bg-gradient-to-r from-[#D5F0A1]/95 via-[#CCE895]/95 to-[#D5F0A1]/95 text-[#1D2D0C]'
          : 'border-[#E6E3F4] bg-gradient-to-r from-[#F9F8FE] via-[#F3F1FC] to-[#F9F8FE] text-[#1D1B2B] dark:border-[#322E4D] dark:from-[#211E34] dark:via-[#27243D] dark:to-[#211E34] dark:text-[#F4F3FA] reading:border-[#D9C8AD] reading:from-[#F6EFE2] reading:via-[#EFE5D4] reading:to-[#F6EFE2] reading:text-[#3A2B1C]'
      )}
    >
      {effectiveUrl && (
        <audio
          ref={audioRef}
          src={effectiveUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDurationSec(d);
            } else {
              const fallback = parseDurationFromFileName(attachment.file_name);
              if (fallback > 0) setDurationSec(fallback);
            }
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDurationSec(d);
            }
          }}
          onTimeUpdate={(e) => {
            if (isDraggingRef.current) return;
            const el = e.currentTarget;
            const secInt = Math.floor(el.currentTime);
            if (secInt !== lastUiSecRef.current) {
              lastUiSecRef.current = secInt;
              setCurrentTimeSec(el.currentTime);
            }
            const effectiveDuration =
              Number.isFinite(el.duration) && el.duration > 0
                ? el.duration
                : durationSec;
            if (effectiveDuration > 0) {
              const nextPct = Math.min(100, (el.currentTime / effectiveDuration) * 100);
              if (Math.abs(nextPct - lastUiPctRef.current) >= 0.6 || nextPct >= 99.5) {
                lastUiPctRef.current = nextPct;
                setProgress(nextPct);
              }
            }
          }}
          onEnded={(e) => {
            const el = e.currentTarget;
            if (
              Number.isFinite(el.currentTime) &&
              el.currentTime > 0 &&
              durationSec === 0
            ) {
              setDurationSec(el.currentTime);
            }
            setIsPlaying(false);
            setProgress(0);
            setCurrentTimeSec(0);
          }}
          onError={() => {
            if (!triedProxyRef.current) {
              triggerProxyFallback();
            } else {
              setAudioFailed(true);
            }
          }}
          className="hidden"
        />
      )}

      {/* Play / Pause Button with Active Pulse Ring */}
      <button
        type="button"
        disabled={(isLoading && !effectiveUrl) || audioFailed}
        onClick={togglePlay}
        className={cn(
          'relative flex h-[2.35rem] w-[2.35rem] shrink-0 items-center justify-center rounded-full shadow-xs transition-all active:scale-95 disabled:opacity-50',
          isOwnMessage
            ? 'bg-[#1D2D0C] text-[#D9F99D] hover:bg-[#142008]'
            : 'bg-[#6D5CE7] text-white hover:bg-[#5B4AD4] dark:bg-[#D9F99D] dark:text-[#1A2E05] reading:bg-[#5E4325] reading:text-[#FFF8EC]'
        )}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
      >
        {isPlaying && (
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-0 rounded-full animate-ping opacity-25',
              isOwnMessage
                ? 'bg-[#1D2D0C]'
                : 'bg-[#6D5CE7] dark:bg-[#D9F99D]'
            )}
          />
        )}
        {isLoading && !effectiveUrl ? (
          <Loader2 className="h-[1rem] w-[1rem] animate-spin" />
        ) : isPlaying ? (
          <Pause className="h-[0.95rem] w-[0.95rem] fill-current" />
        ) : (
          <Play className="h-[0.95rem] w-[0.95rem] translate-x-[0.0625rem] fill-current" />
        )}
      </button>

      {/* Center: Studio 36-Bar Symmetrical Waveform & Time Telemetry */}
      <div className="flex flex-1 flex-col gap-[0.35rem] min-w-0">
        <div
          ref={waveformTrackRef}
          onPointerDown={handlePointerDownTrack}
          onPointerMove={handlePointerMoveTrack}
          onPointerUp={handlePointerUpTrack}
          onPointerLeave={() => setHoverProgress(null)}
          role="slider"
          tabIndex={0}
          aria-label="Seek voice message waveform"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress)}
          onKeyDown={(e) => {
            const audio = audioRef.current;
            const total =
              audio && Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : durationSec;
            if (e.key === 'ArrowRight' && total > 0 && audio) {
              e.preventDefault();
              audio.currentTime = Math.min(total, audio.currentTime + 2);
            } else if (e.key === 'ArrowLeft' && total > 0 && audio) {
              e.preventDefault();
              audio.currentTime = Math.max(0, audio.currentTime - 2);
            }
          }}
          className="relative flex h-[1.85rem] w-full cursor-pointer items-center justify-between gap-[0.11rem] py-[0.125rem] select-none touch-none"
        >
          {/* Subtle Center Acoustic Axis */}
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2',
              isOwnMessage
                ? 'bg-[#1D2D0C]/15'
                : 'bg-[#6D5CE7]/15 dark:bg-white/10'
            )}
          />

          {/* Hover Scrub Time Tooltip */}
          {hoverProgress !== null && durationSec > 0 && (
            <div
              style={{ left: `${Math.max(8, Math.min(92, hoverProgress * 100))}%` }}
              className="pointer-events-none absolute -top-[1.25rem] -translate-x-1/2 rounded bg-[#1D1B2B] px-[0.32rem] py-[0.06rem] font-mono text-[0.56rem] font-semibold text-[#D9F99D] shadow-2xs z-10"
            >
              {formatTime(hoverProgress * durationSec)}
            </div>
          )}

          {/* Floating Playhead Cursor Indicator */}
          {(isPlaying || progress > 0) && (
            <div
              aria-hidden="true"
              style={{ left: `${Math.max(1, Math.min(99, progress))}%` }}
              className={cn(
                'pointer-events-none absolute top-[0.1rem] bottom-[0.1rem] w-[2px] -translate-x-1/2 rounded-full transition-all duration-75 z-10',
                isOwnMessage
                  ? 'bg-[#1D2D0C] shadow-[0_0_6px_rgba(29,45,12,0.5)]'
                  : 'bg-[#6D5CE7] dark:bg-[#D9F99D] reading:bg-[#5E4325]'
              )}
            />
          )}

          {waveformBars.map((barHeight, idx) => {
            const barPct = ((idx + 0.5) / waveformBars.length) * 100;
            const isPlayed = progress >= barPct;
            const isHoverPassed =
              hoverProgress !== null && hoverProgress * 100 >= barPct;
            const isNearPlayhead =
              isPlaying && Math.abs(idx - activeBarIndex) <= 1;

            const dynamicHeight = isNearPlayhead
              ? Math.min(100, barHeight + 10)
              : barHeight;

            return (
              <span
                key={idx}
                style={{ height: `${Math.max(16, dynamicHeight)}%` }}
                className={cn(
                  'flex-1 max-w-[0.2rem] rounded-full transition-[background-color,height] duration-100',
                  isOwnMessage
                    ? isPlayed
                      ? 'bg-[#1D2D0C]'
                      : isHoverPassed
                      ? 'bg-[#1D2D0C]/50'
                      : 'bg-[#1D2D0C]/24'
                    : isPlayed
                    ? 'bg-gradient-to-t from-[#5A48E8] to-[#8C7CF7] dark:from-[#A3E635] dark:to-[#D9F99D] reading:from-[#5E4325] reading:to-[#8B6437]'
                    : isHoverPassed
                    ? 'bg-[#7A68F0]/55 dark:bg-[#D9F99D]/45 reading:bg-[#5E4325]/50'
                    : 'bg-[#D3CDF0] dark:bg-[#3B3658] reading:bg-[#D2C2A8]'
                )}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between text-[0.66rem] font-mono leading-none">
          <span className="inline-flex items-center gap-[0.25rem] opacity-90 tabular-nums font-semibold">
            <Volume2
              className={cn(
                'h-[0.72rem] w-[0.72rem] shrink-0',
                isPlaying && 'animate-pulse'
              )}
            />
            <span>{audioFailed ? 'Audio unavailable' : displayTime}</span>
          </span>
          <span className="opacity-70 tabular-nums">
            {formatFileSize(attachment.file_size)}
          </span>
        </div>
      </div>

      {/* Right: Speed Toggle & Download Action */}
      <div className="flex items-center gap-[0.25rem] shrink-0">
        <button
          type="button"
          onClick={handleCycleSpeed}
          className={cn(
            'rounded-[0.5rem] px-[0.42rem] py-[0.22rem] font-mono text-[0.65rem] font-bold transition-colors',
            isOwnMessage
              ? 'bg-[#1D2D0C]/12 text-[#1D2D0C] hover:bg-[#1D2D0C]/20'
              : 'bg-[#EAE6FA] text-[#5346B8] hover:bg-[#DFD8FA] dark:bg-[#2F2B4A] dark:text-[#D9F99D] reading:bg-[#E5D7C0] reading:text-[#4C361E]'
          )}
          title="Change playback speed"
        >
          {playbackRate}x
        </button>

        <button
          type="button"
          onClick={onDownload}
          disabled={isDownloading}
          className={cn(
            'flex h-[1.75rem] w-[1.75rem] items-center justify-center rounded-[0.5rem] transition-colors',
            isOwnMessage
              ? 'bg-[#1D2D0C]/10 text-[#1D2D0C] hover:bg-[#1D2D0C]/20'
              : 'bg-[#EAE6FA] text-[#5346B8] hover:bg-[#DFD8FA] dark:bg-[#2F2B4A] dark:text-[#CBC3FF] reading:bg-[#E5D7C0] reading:text-[#4C361E]'
          )}
          title="Download voice clip"
          aria-label="Download voice clip"
        >
          {isDownloading ? (
            <Loader2 className="h-[0.85rem] w-[0.85rem] animate-spin" />
          ) : (
            <Download className="h-[0.85rem] w-[0.85rem]" />
          )}
        </button>
      </div>
    </div>
  );
});

function getFileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? (parts.pop() || 'FILE').toUpperCase() : 'FILE';
}

function getDocumentIcon(mimeType: string, fileName: string) {
  const ext = getFileExtension(fileName).toLowerCase();
  if (mimeType.includes('pdf') || ext === 'pdf') {
    return <FileText className="h-5 w-5" />;
  }
  if (
    mimeType.includes('zip') ||
    mimeType.includes('compressed') ||
    ['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)
  ) {
    return <FileArchive className="h-5 w-5" />;
  }
  if (
    mimeType.includes('spreadsheet') ||
    mimeType.includes('csv') ||
    ['xls', 'xlsx', 'csv'].includes(ext)
  ) {
    return <FileSpreadsheet className="h-5 w-5" />;
  }
  if (
    mimeType.includes('json') ||
    mimeType.includes('javascript') ||
    ['json', 'js', 'ts', 'tsx', 'py', 'html', 'css', 'md'].includes(ext)
  ) {
    return <FileCode className="h-5 w-5" />;
  }
  return <FileIcon className="h-5 w-5" />;
}
