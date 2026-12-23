'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Trash2,
  Eye,
  Send,
  Plus,
  Loader2,
  Volume2,
  VolumeX,
  Maximize2,
  Film,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import {
  MAX_VIDEO_STORY_DURATION_SECONDS,
  getStoryBackground,
  recordStoryView,
  recordStoryReaction,
  fetchStoryViewers,
  subscribeStoryViewers,
  deleteStory,
  formatStoryRelativeTime,
  formatStoryDurationBadge,
} from '@/lib/services/story-service';
import {
  fetchAttachmentBlobUrl,
  getSignedAttachmentUrl,
} from '@/lib/services/attachment-service';
import type { StoryGroup, StoryItem, StoryViewerEntry } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '😮', '👏', '😍', '🎉', '💯'];
const DEFAULT_STORY_DURATION_MS = 6000;
const MAX_VIDEO_STORY_DURATION_MS = MAX_VIDEO_STORY_DURATION_SECONDS * 1000; // 5:00 minutes (300,000 ms)

interface StoryViewerModalProps {
  storyGroups: StoryGroup[];
  initialGroupIndex: number | null;
  currentUserProfile: UserProfile | null;
  onClose: () => void;
  onAddStory: () => void;
  onReplyToStory: (authorId: string, replyText: string) => Promise<void>;
  onReactToStory?: (story: StoryItem, emoji: string) => Promise<void>;
}

interface FloatingReactionBurst {
  id: string;
  emoji: string;
  offsetX: number;
}

export function StoryViewerModal({
  storyGroups,
  initialGroupIndex,
  currentUserProfile,
  onClose,
  onAddStory,
  onReplyToStory,
  onReactToStory,
}: StoryViewerModalProps) {
  const isOpen = initialGroupIndex !== null && storyGroups.length > 0;

  // Navigation state keyed to initialGroupIndex so opening a new author resets cleanly
  const [navState, setNavState] = React.useState<{
    seed: number | null;
    groupIdx: number;
    storyIdx: number;
  }>({ seed: null, groupIdx: 0, storyIdx: 0 });

  const activeGroupIdx =
    navState.seed === initialGroupIndex
      ? Math.min(navState.groupIdx, Math.max(0, storyGroups.length - 1))
      : Math.min(initialGroupIndex ?? 0, Math.max(0, storyGroups.length - 1));

  const activeGroup = isOpen ? storyGroups[activeGroupIdx] || null : null;
  const activeStories = activeGroup?.stories || [];

  const activeStoryIdx =
    navState.seed === initialGroupIndex
      ? Math.min(navState.storyIdx, Math.max(0, activeStories.length - 1))
      : 0;

  const currentStory = activeStories[activeStoryIdx] || null;
  const isOwnStory = Boolean(
    currentStory && currentUserProfile && currentStory.author_id === currentUserProfile.id
  );
  const isVideoStory = currentStory?.media_type === 'video';

  const [isPaused, setIsPaused] = React.useState(false);
  const [isMuted, setIsMuted] = React.useState(false);
  const [fitContain, setFitContain] = React.useState(true);
  const [progress, setProgress] = React.useState(0);
  const [videoElapsedSec, setVideoElapsedSec] = React.useState(0);
  const [videoTotalSec, setVideoTotalSec] = React.useState(0);
  const [replyText, setReplyText] = React.useState('');
  const [isSendingReply, setIsSendingReply] = React.useState(false);
  const [selectedReactionEmoji, setSelectedReactionEmoji] = React.useState<string | null>(null);
  const [floatingBursts, setFloatingBursts] = React.useState<FloatingReactionBurst[]>([]);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [showViewers, setShowViewers] = React.useState(false);
  const [viewers, setViewers] = React.useState<StoryViewerEntry[]>([]);
  const [isLoadingViewers, setIsLoadingViewers] = React.useState(false);

  const videoRef = React.useRef<HTMLVideoElement | null>(null);

  const goTo = React.useCallback(
    (groupIdx: number, storyIdx: number) => {
      setNavState({ seed: initialGroupIndex, groupIdx, storyIdx });
      setProgress(0);
      setVideoElapsedSec(0);
      setVideoTotalSec(0);
      setShowViewers(false);
      setSelectedReactionEmoji(null);
    },
    [initialGroupIndex]
  );

  const handleNext = React.useCallback(() => {
    if (!activeGroup) {
      onClose();
      return;
    }
    if (activeStoryIdx + 1 < activeGroup.stories.length) {
      goTo(activeGroupIdx, activeStoryIdx + 1);
    } else if (activeGroupIdx + 1 < storyGroups.length) {
      goTo(activeGroupIdx + 1, 0);
    } else {
      onClose();
    }
  }, [activeGroup, activeStoryIdx, activeGroupIdx, storyGroups.length, goTo, onClose]);

  const handlePrev = React.useCallback(() => {
    if (activeStoryIdx > 0) {
      goTo(activeGroupIdx, activeStoryIdx - 1);
    } else if (activeGroupIdx > 0) {
      const prevGroup = storyGroups[activeGroupIdx - 1];
      goTo(activeGroupIdx - 1, Math.max(0, (prevGroup?.stories.length || 1) - 1));
    } else {
      setProgress(0);
      if (videoRef.current) {
        videoRef.current.currentTime = 0;
      }
    }
  }, [activeStoryIdx, activeGroupIdx, storyGroups, goTo]);

  // Record view receipt whenever a story becomes active
  const currentStoryId = currentStory?.id || null;
  const currentStoryAuthorId = currentStory?.author_id || null;

  React.useEffect(() => {
    if (!isOpen || !currentStoryId || !currentStoryAuthorId || !currentUserProfile) return;
    void recordStoryView({
      storyId: currentStoryId,
      storyAuthorId: currentStoryAuthorId,
      viewer: currentUserProfile,
    });
  }, [isOpen, currentStoryId, currentStoryAuthorId, currentUserProfile]);

  // Real-time live subscription to viewer count & reactions for own stories
  React.useEffect(() => {
    if (!isOpen || !isOwnStory || !currentStoryId || !currentUserProfile) {
      return;
    }
    const unsub = subscribeStoryViewers(currentStoryId, currentUserProfile.id, (liveViewers) => {
      setViewers(liveViewers);
      setIsLoadingViewers(false);
    });
    return () => unsub();
  }, [isOpen, isOwnStory, currentStoryId, currentUserProfile]);

  const [mediaLoadStateMap, setMediaLoadStateMap] = React.useState<
    Record<string, 'loading' | 'ready' | 'error'>
  >({});
  const isMediaStory = Boolean(
    currentStory && (currentStory.media_type === 'image' || currentStory.media_type === 'video')
  );
  const currentMediaLoadState: 'loading' | 'ready' | 'error' = !isMediaStory
    ? 'ready'
    : (currentStory && mediaLoadStateMap[currentStory.id]) || 'loading';

  const shouldPause =
    isPaused ||
    showViewers ||
    replyText.trim().length > 0 ||
    isSendingReply ||
    (isMediaStory && currentMediaLoadState !== 'ready');

  // Synchronize HTML5 <video> play/pause with story viewer pause state
  React.useEffect(() => {
    const vid = videoRef.current;
    if (!vid || !isVideoStory) return;
    if (shouldPause) {
      vid.pause();
    } else {
      vid.play().catch(() => {
        // If browser blocks unmuted autoplay, fallback to muted playback
        vid.muted = true;
        setIsMuted(true);
        vid.play().catch(() => undefined);
      });
    }
  }, [shouldPause, isVideoStory, currentStoryId]);

  // Auto-advance timer for text & photo stories (and fallback timer up to 5:00 min for video stories)
  const targetDurationMs = React.useMemo(() => {
    if (!currentStory) return DEFAULT_STORY_DURATION_MS;
    if (currentStory.media_type === 'video') {
      const sec = Math.min(
        MAX_VIDEO_STORY_DURATION_SECONDS,
        Math.max(1, videoTotalSec || currentStory.duration_seconds || 30)
      );
      return Math.min(MAX_VIDEO_STORY_DURATION_MS, sec * 1000);
    }
    return DEFAULT_STORY_DURATION_MS;
  }, [currentStory, videoTotalSec]);

  React.useEffect(() => {
    if (!isOpen || !currentStoryId || shouldPause || isVideoStory) return;

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedMs = 0;
    let lastUiCommitTs = 0;
    let cancelled = false;

    const tick = (nowTs: number) => {
      if (cancelled) return;
      const deltaMs = Math.max(0, Math.min(250, nowTs - lastTs));
      lastTs = nowTs;
      elapsedMs += deltaMs;

      const pct = Math.min(100, (elapsedMs / targetDurationMs) * 100);
      if (pct >= 100) {
        setProgress(100);
        cancelled = true;
        handleNext();
        return;
      }

      if (nowTs - lastUiCommitTs >= 33) {
        lastUiCommitTs = nowTs;
        setProgress(pct);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [isOpen, currentStoryId, shouldPause, isVideoStory, targetDurationMs, handleNext]);

  // Keyboard navigation
  React.useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') onClose();
        return;
      }
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      } else if (e.key === 'm' || e.key === 'M') {
        setIsMuted((m) => !m);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, handleNext, handlePrev]);

  const handleToggleViewers = async () => {
    if (!currentStory || !currentUserProfile) return;
    const nextOpen = !showViewers;
    setShowViewers(nextOpen);
    if (nextOpen && viewers.length === 0) {
      setIsLoadingViewers(true);
      const list = await fetchStoryViewers(currentStory.id, currentUserProfile.id);
      setViewers(list);
      setIsLoadingViewers(false);
    }
  };

  const handleDeleteCurrentStory = async () => {
    if (!currentStory || !isOwnStory) return;
    setIsDeleting(true);
    const res = await deleteStory(currentStory.id, currentStory.storage_path || undefined);
    setIsDeleting(false);

    if (!res.success) {
      toast.error(res.error || 'Could not delete story.');
      return;
    }

    toast.success('Story removed');
    if (activeStories.length <= 1) {
      onClose();
    } else {
      goTo(activeGroupIdx, Math.max(0, activeStoryIdx - 1));
    }
  };

  const handleSendReply = async (text: string) => {
    if (!currentStory || !text.trim() || isSendingReply) return;
    setIsSendingReply(true);
    await onReplyToStory(currentStory.author_id, text.trim());
    setIsSendingReply(false);
    setReplyText('');
  };

  const burstSeqRef = React.useRef(0);

  const handleQuickEmojiReaction = async (emoji: string) => {
    if (!currentStory || !currentUserProfile || isSendingReply) return;
    setSelectedReactionEmoji(emoji);

    // Spawn 3 floating emoji particles
    burstSeqRef.current += 1;
    const baseId = `burst_${burstSeqRef.current}`;
    const bursts: FloatingReactionBurst[] = [
      { id: `${baseId}_0`, emoji, offsetX: -28 },
      { id: `${baseId}_1`, emoji, offsetX: 0 },
      { id: `${baseId}_2`, emoji, offsetX: 28 },
    ];
    setFloatingBursts((prev) => [...prev.slice(-9), ...bursts]);
    window.setTimeout(() => {
      setFloatingBursts((prev) =>
        prev.filter((b) => !bursts.some((created) => created.id === b.id))
      );
    }, 1150);

    // Record reaction on the story viewer receipt in Firestore
    void recordStoryReaction({
      storyId: currentStory.id,
      storyAuthorId: currentStory.author_id,
      viewer: currentUserProfile,
      emoji,
    });

    // Store ephemeral story reaction event in the message database
    setIsSendingReply(true);
    try {
      if (onReactToStory) {
        await onReactToStory(currentStory, emoji);
      } else {
        await onReplyToStory(currentStory.author_id, emoji);
      }
    } finally {
      setIsSendingReply(false);
    }
  };

  const [fallbackMediaMap, setFallbackMediaMap] = React.useState<Record<string, string>>({});
  const recoveringStoryIdsRef = React.useRef<Set<string>>(new Set());
  const retryCountMapRef = React.useRef<Map<string, number>>(new Map());

  const setStoryMediaState = React.useCallback(
    (storyId: string, state: 'loading' | 'ready' | 'error') => {
      setMediaLoadStateMap((prev) => (prev[storyId] === state ? prev : { ...prev, [storyId]: state }));
    },
    []
  );

  const handleRecoverStoryMedia = React.useCallback(
    async (story: StoryItem, forceRetry = false) => {
      if (!story) return;
      if (story.inline_data && fallbackMediaMap[story.id] !== story.inline_data) {
        setFallbackMediaMap((prev) => ({ ...prev, [story.id]: story.inline_data! }));
        setStoryMediaState(story.id, 'loading');
        return;
      }
      if (!story.storage_path) {
        setStoryMediaState(story.id, 'error');
        return;
      }
      if (recoveringStoryIdsRef.current.has(story.id)) return;

      const attempts = forceRetry ? 0 : retryCountMapRef.current.get(story.id) || 0;
      if (attempts >= 2) {
        setStoryMediaState(story.id, 'error');
        return;
      }

      retryCountMapRef.current.set(story.id, attempts + 1);
      recoveringStoryIdsRef.current.add(story.id);
      setStoryMediaState(story.id, 'loading');

      const encryptionMeta = {
        encryptedFileKey: story.encrypted_file_key,
        fileIv: story.file_iv,
        isEncrypted: story.is_encrypted,
        mimeType: story.media_type === 'video' ? 'video/mp4' : 'image/jpeg',
        scopeId: `story_${story.author_id}`,
      };

      try {
        // Prefer fresh signed R2 URL first for smoother video streaming
        const freshSigned = await getSignedAttachmentUrl(story.storage_path, encryptionMeta);
        if (freshSigned && freshSigned !== fallbackMediaMap[story.id]) {
          setFallbackMediaMap((prev) => ({ ...prev, [story.id]: freshSigned }));
          return;
        }
        const blobUrl = await fetchAttachmentBlobUrl(
          story.storage_path,
          story.media_type === 'video' ? 'story.mp4' : 'story.jpg',
          encryptionMeta
        );
        if (blobUrl) {
          setFallbackMediaMap((prev) => ({ ...prev, [story.id]: blobUrl }));
          return;
        }
        setStoryMediaState(story.id, 'error');
      } catch {
        setStoryMediaState(story.id, 'error');
      } finally {
        recoveringStoryIdsRef.current.delete(story.id);
      }
    },
    [fallbackMediaMap, setStoryMediaState]
  );

  // Automatically trigger recovery if a photo/video story opens without an initial signed_url or inline_data
  React.useEffect(() => {
    if (!isOpen || !currentStory || currentStory.media_type === 'text') return;
    const hasSrc = Boolean(
      fallbackMediaMap[currentStory.id] || currentStory.inline_data || currentStory.signed_url
    );
    if (!hasSrc) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) {
          void handleRecoverStoryMedia(currentStory);
        }
      });
      return () => {
        cancelled = true;
      };
    }
  }, [isOpen, currentStory, fallbackMediaMap, handleRecoverStoryMedia]);

  // Safety timeout: never let a story stay stuck in 'loading' state forever
  React.useEffect(() => {
    if (!isOpen || !currentStory || currentStory.media_type === 'text') return;
    if (currentMediaLoadState !== 'loading') return;
    const timerId = window.setTimeout(() => {
      setStoryMediaState(currentStory.id, 'error');
    }, 12_000);
    return () => window.clearTimeout(timerId);
  }, [isOpen, currentStory, currentMediaLoadState, setStoryMediaState]);

  if (!isOpen || !activeGroup || !currentStory) return null;

  const bgConfig = getStoryBackground(currentStory.background_style);
  const mediaSrc =
    fallbackMediaMap[currentStory.id] ||
    currentStory.inline_data ||
    currentStory.signed_url ||
    null;
  const effectiveVideoCapSec = Math.min(
    MAX_VIDEO_STORY_DURATION_SECONDS,
    Math.max(1, videoTotalSec || currentStory.duration_seconds || 30)
  );
  const liveViewCount = isOwnStory
    ? Math.max(viewers.length, currentStory.view_count ?? 0)
    : currentStory.view_count ?? 0;
  const reactionViewersCount = viewers.filter((v) => Boolean(v.reaction_emoji)).length;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0B14]/94 p-1.5 sm:p-4 backdrop-blur-md"
        onClick={onClose}
      >
        {/* Left Navigation Arrow (Desktop) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePrev();
          }}
          className="hidden sm:flex mr-4 h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          aria-label="Previous story"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        {/* Maximized Story Stage Frame */}
        <motion.div
          initial={{ scale: 0.96, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.96, opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => e.stopPropagation()}
          className="relative flex h-[95dvh] max-h-[58rem] w-full max-w-[33rem] sm:max-w-[35rem] flex-col overflow-hidden rounded-[1.75rem] bg-[#141322] shadow-2xl ring-1 ring-white/15"
        >
          {/* Background / Media Layer */}
          {currentStory.media_type === 'video' && mediaSrc ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#090810]">
              <video
                key={`${currentStory.id}_${mediaSrc}`}
                ref={videoRef}
                src={mediaSrc}
                autoPlay
                playsInline
                muted={isMuted}
                onCanPlay={() => setStoryMediaState(currentStory.id, 'ready')}
                onLoadedData={() => setStoryMediaState(currentStory.id, 'ready')}
                onError={() => {
                  void handleRecoverStoryMedia(currentStory);
                }}
                onLoadedMetadata={(e) => {
                  const vid = e.currentTarget;
                  if (Number.isFinite(vid.duration) && vid.duration > 0) {
                    setVideoTotalSec(
                      Math.min(MAX_VIDEO_STORY_DURATION_SECONDS, Math.round(vid.duration))
                    );
                  }
                  setStoryMediaState(currentStory.id, 'ready');
                }}
                onTimeUpdate={(e) => {
                  const vid = e.currentTarget;
                  const current = vid.currentTime || 0;
                  const maxAllowed = Math.min(
                    MAX_VIDEO_STORY_DURATION_SECONDS,
                    Number.isFinite(vid.duration) && vid.duration > 0
                      ? vid.duration
                      : currentStory.duration_seconds || 30
                  );
                  setVideoElapsedSec(Math.floor(current));
                  if (current >= maxAllowed) {
                    handleNext();
                    return;
                  }
                  setProgress(Math.min(100, (current / Math.max(1, maxAllowed)) * 100));
                }}
                onEnded={() => handleNext()}
                className={`h-full w-full ${
                  fitContain ? 'object-contain' : 'object-cover'
                }`}
              />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/75 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
            </div>
          ) : currentStory.media_type === 'image' && mediaSrc ? (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0D0C17]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={mediaSrc}
                alt={currentStory.text_content || `${activeGroup.author_name}'s story`}
                referrerPolicy="no-referrer"
                onLoad={() => setStoryMediaState(currentStory.id, 'ready')}
                onError={() => {
                  void handleRecoverStoryMedia(currentStory);
                }}
                className={`h-full w-full ${
                  fitContain ? 'object-contain' : 'object-cover'
                }`}
              />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
            </div>
          ) : (
            <div className={`absolute inset-0 ${bgConfig.gradientClass}`} />
          )}

          {/* Story Media Loading / Error Overlay (Prevents Infinite Stuck Loading) */}
          {isMediaStory && currentMediaLoadState === 'loading' && (
            <div className="pointer-events-none absolute inset-0 z-[15] flex flex-col items-center justify-center gap-2 bg-black/35">
              <Loader2 className="h-8 w-8 animate-spin text-white/90" />
              <span className="text-xs font-medium text-white/80">
                Loading {currentStory.media_type === 'video' ? 'video' : 'photo'} story...
              </span>
            </div>
          )}

          {isMediaStory && currentMediaLoadState === 'error' && (
            <div className="absolute inset-0 z-[18] flex flex-col items-center justify-center gap-3 bg-[#141322]/92 px-6 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/10">
                <AlertCircle className="h-6 w-6 text-amber-300" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-white">
                  Could not load this story media
                </p>
                <p className="text-xs text-white/65 max-w-[16rem]">
                  The story file may still be syncing, unavailable, or from an older encrypted upload.
                </p>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  retryCountMapRef.current.delete(currentStory.id);
                  void handleRecoverStoryMedia(currentStory, true);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#D9F99D] px-4 py-2 text-xs font-bold text-[#1A2E05] hover:bg-[#CCF582] transition-colors cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retry</span>
              </button>
            </div>
          )}

          {/* Top Segmented Progress Bars */}
          <div className="relative z-20 flex gap-1.5 px-3.5 pt-3.5">
            {activeStories.map((story, idx) => {
              const fillPct =
                idx < activeStoryIdx ? 100 : idx === activeStoryIdx ? progress : 0;
              return (
                <div
                  key={story.id}
                  className="h-1 flex-1 overflow-hidden rounded-full bg-white/30"
                >
                  <div
                    className="h-full rounded-full bg-white transition-[width] duration-75"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          {/* Author Header */}
          <div className="relative z-20 flex items-center justify-between gap-2 px-4 pt-3 pb-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <Avatar
                src={activeGroup.author_avatar_url || null}
                fallbackText={activeGroup.author_name}
                size="sm"
                className="ring-2 ring-white/40"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate drop-shadow-xs">
                  {isOwnStory ? 'Your Story' : activeGroup.author_name}
                </p>
                <div className="flex flex-wrap items-center gap-1.5 text-[0.65rem] text-white/80 font-medium">
                  <span>{formatStoryRelativeTime(currentStory.created_at)}</span>
                  {isOwnStory && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 font-mono text-[0.625rem] text-white">
                      <Eye className="h-2.5 w-2.5 text-[#D9F99D]" />
                      {liveViewCount} {liveViewCount === 1 ? 'view' : 'views'}
                    </span>
                  )}
                  {isVideoStory && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-0.5 font-mono text-[0.625rem] text-[#D9F99D]">
                      <Film className="h-2.5 w-2.5" />
                      {formatStoryDurationBadge(videoElapsedSec)} /{' '}
                      {formatStoryDurationBadge(effectiveVideoCapSec)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {(currentStory.media_type === 'image' || currentStory.media_type === 'video') && (
                <button
                  type="button"
                  onClick={() => setFitContain((prev) => !prev)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 backdrop-blur-xs transition-colors"
                  title={fitContain ? 'Fill screen' : 'Fit full media'}
                  aria-label="Toggle story aspect fit"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                </button>
              )}

              {isVideoStory && (
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 backdrop-blur-xs transition-colors"
                  title={isMuted ? 'Unmute video' : 'Mute video'}
                  aria-label={isMuted ? 'Unmute video' : 'Mute video'}
                >
                  {isMuted ? (
                    <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5 text-[#D9F99D]" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 backdrop-blur-xs transition-colors"
                title={isPaused ? 'Resume' : 'Pause'}
                aria-label={isPaused ? 'Resume story' : 'Pause story'}
              >
                {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              </button>

              {isOwnStory && (
                <button
                  type="button"
                  onClick={handleDeleteCurrentStory}
                  disabled={isDeleting}
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-red-200 hover:bg-red-500/80 hover:text-white backdrop-blur-xs transition-colors"
                  title="Delete story"
                  aria-label="Delete story"
                >
                  {isDeleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={onClose}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white hover:bg-black/55 backdrop-blur-xs transition-colors"
                aria-label="Close story viewer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Interactive Story Body with Tap Left/Right & Hold-to-Pause */}
          <div
            className="relative z-10 flex flex-1 items-center justify-center px-6 text-center select-none"
            onMouseDown={() => setIsPaused(true)}
            onMouseUp={() => setIsPaused(false)}
            onMouseLeave={() => setIsPaused(false)}
            onTouchStart={() => setIsPaused(true)}
            onTouchEnd={() => setIsPaused(false)}
          >
            {/* Left & Right Invisible Tap Zones */}
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous story"
              className="absolute inset-y-0 left-0 w-1/3 cursor-pointer focus:outline-none"
            />
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next story"
              className="absolute inset-y-0 right-0 w-2/3 cursor-pointer focus:outline-none"
            />

            {currentStory.media_type === 'text' && (
              <p className="pointer-events-none relative z-10 max-w-[24rem] whitespace-pre-wrap break-words text-xl sm:text-2xl font-bold leading-relaxed text-white drop-shadow">
                {currentStory.text_content}
              </p>
            )}

            {(currentStory.media_type === 'image' || currentStory.media_type === 'video') &&
              currentStory.text_content && (
                <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 rounded-2xl bg-black/60 px-4 py-2.5 text-center text-sm font-medium text-white backdrop-blur-xs">
                  {currentStory.text_content}
                </div>
              )}

            {/* Floating Emoji Burst Overlay */}
            <div className="pointer-events-none absolute inset-x-0 bottom-8 z-30 flex items-center justify-center">
              <AnimatePresence>
                {floatingBursts.map((burst) => (
                  <motion.span
                    key={burst.id}
                    initial={{ opacity: 0, y: 16, x: burst.offsetX, scale: 0.6 }}
                    animate={{ opacity: [0, 1, 1, 0], y: -150, x: burst.offsetX * 1.4, scale: [0.8, 1.45, 1.2] }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 1.05, ease: 'easeOut' }}
                    className="absolute text-4xl drop-shadow-lg"
                  >
                    {burst.emoji}
                  </motion.span>
                ))}
              </AnimatePresence>
            </div>
          </div>

          {/* Bottom Bar: Viewers + View Count (Own Story) OR Quick Reactions + Reply (Contact Story) */}
          <div className="relative z-20 px-4 pb-4 pt-2">
            {isOwnStory ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleViewers}
                  className="inline-flex items-center gap-2 rounded-full bg-black/55 px-3.5 py-2 text-xs font-semibold text-white hover:bg-black/75 backdrop-blur-sm transition-colors ring-1 ring-white/15"
                >
                  <Eye className="h-3.5 w-3.5 text-[#D9F99D]" />
                  <span>
                    {showViewers ? 'Hide Viewers' : 'Viewed by'}{' '}
                    <strong className="font-mono text-[#D9F99D]">({liveViewCount})</strong>
                  </span>
                  {reactionViewersCount > 0 && (
                    <span className="ml-0.5 rounded-full bg-white/15 px-1.5 py-0.5 text-[0.65rem] font-bold text-white">
                      {viewers
                        .filter((v) => v.reaction_emoji)
                        .slice(0, 3)
                        .map((v) => v.reaction_emoji)
                        .join('')}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onAddStory();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#D9F99D] px-3.5 py-2 text-xs font-bold text-[#1A2E05] hover:bg-[#CCF582] transition-colors shadow-xs"
                >
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                  <span>Add Story</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {/* Quick Emoji Reactions (Stored as Ephemeral Reaction Events in Message DB) */}
                <div className="flex items-center justify-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar py-0.5">
                  {QUICK_REACTIONS.map((emoji) => {
                    const isSelected = selectedReactionEmoji === emoji;
                    return (
                      <motion.button
                        key={emoji}
                        type="button"
                        whileHover={{ scale: 1.18, y: -2 }}
                        whileTap={{ scale: 0.88 }}
                        disabled={isSendingReply}
                        onClick={() => void handleQuickEmojiReaction(emoji)}
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg backdrop-blur-xs transition-colors ${
                          isSelected
                            ? 'bg-[#D9F99D]/30 ring-2 ring-[#D9F99D]'
                            : 'bg-black/45 hover:bg-black/70 ring-1 ring-white/12'
                        }`}
                        title={`Send ephemeral ${emoji} story reaction`}
                      >
                        {emoji}
                      </motion.button>
                    );
                  })}
                </div>

                {/* Direct Reply to Story -> DM */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendReply(replyText);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Reply to ${activeGroup.author_name.split(' ')[0]}...`}
                    className="h-10 flex-1 rounded-full border border-white/25 bg-black/50 px-4 text-xs text-white placeholder:text-white/65 backdrop-blur-sm focus:border-white/60 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!replyText.trim() || isSendingReply}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-[#D9F99D] text-[#1A2E05] hover:bg-[#CCF582] disabled:opacity-45 transition-all"
                    aria-label="Send story reply"
                  >
                    {isSendingReply ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Own Story Viewers Drawer */}
          <AnimatePresence>
            {isOwnStory && showViewers && (
              <motion.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ duration: 0.2 }}
                className="absolute inset-x-0 bottom-0 z-30 flex max-h-[58%] flex-col rounded-t-3xl bg-[#1A182B]/96 p-4 text-white backdrop-blur-md border-t border-white/15"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[#D9F99D]" />
                    <span className="text-xs font-bold">
                      Story Viewers ({liveViewCount})
                    </span>
                    {reactionViewersCount > 0 && (
                      <span className="rounded-full bg-[#D9F99D]/20 px-2 py-0.5 text-[0.65rem] font-semibold text-[#D9F99D]">
                        {reactionViewersCount} reacted
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowViewers(false)}
                    className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 hover:bg-white/20"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-2">
                  {isLoadingViewers ? (
                    <div className="flex items-center justify-center py-6 text-xs text-white/65 gap-2">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Loading viewers...</span>
                    </div>
                  ) : viewers.length === 0 ? (
                    <p className="py-6 text-center text-xs text-white/60">
                      No viewers yet. Your story stays visible for 24 hours.
                    </p>
                  ) : (
                    viewers.map((viewer) => (
                      <div
                        key={viewer.viewer_id}
                        className="flex items-center justify-between rounded-2xl bg-white/6 px-3 py-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar
                            src={viewer.viewer_avatar_url || null}
                            fallbackText={viewer.viewer_name}
                            size="xs"
                          />
                          <span className="text-xs font-semibold truncate">
                            {viewer.viewer_name}
                          </span>
                          {viewer.reaction_emoji && (
                            <span
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-white/12 text-sm shadow-xs"
                              title={`Reacted with ${viewer.reaction_emoji}`}
                            >
                              {viewer.reaction_emoji}
                            </span>
                          )}
                        </div>
                        <span className="text-[0.625rem] text-white/60 font-mono">
                          {formatStoryRelativeTime(viewer.viewed_at)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Right Navigation Arrow (Desktop) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleNext();
          }}
          className="hidden sm:flex ml-4 h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          aria-label="Next story"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </motion.div>
    </AnimatePresence>
  );
}

