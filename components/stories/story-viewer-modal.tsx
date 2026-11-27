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
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import {
  getStoryBackground,
  recordStoryView,
  fetchStoryViewers,
  deleteStory,
  formatStoryRelativeTime,
} from '@/lib/services/story-service';
import type { StoryGroup, StoryViewerEntry } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '😮', '👏'];
const STORY_DURATION_MS = 5500;

interface StoryViewerModalProps {
  storyGroups: StoryGroup[];
  initialGroupIndex: number | null;
  currentUserProfile: UserProfile | null;
  onClose: () => void;
  onAddStory: () => void;
  onReplyToStory: (authorId: string, replyText: string) => Promise<void>;
}

export function StoryViewerModal({
  storyGroups,
  initialGroupIndex,
  currentUserProfile,
  onClose,
  onAddStory,
  onReplyToStory,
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

  const [isPaused, setIsPaused] = React.useState(false);
  const [progress, setProgress] = React.useState(0);
  const [replyText, setReplyText] = React.useState('');
  const [isSendingReply, setIsSendingReply] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [showViewers, setShowViewers] = React.useState(false);
  const [viewers, setViewers] = React.useState<StoryViewerEntry[]>([]);
  const [isLoadingViewers, setIsLoadingViewers] = React.useState(false);

  const goTo = React.useCallback(
    (groupIdx: number, storyIdx: number) => {
      setNavState({ seed: initialGroupIndex, groupIdx, storyIdx });
      setProgress(0);
      setShowViewers(false);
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

  // Auto-advance progress bar timer (pauses while typing, viewing viewers, or holding)
  const shouldPause = isPaused || showViewers || replyText.trim().length > 0 || isSendingReply;

  React.useEffect(() => {
    if (!isOpen || !currentStoryId || shouldPause) return;

    const tickMs = 50;
    const step = (tickMs / STORY_DURATION_MS) * 100;

    const interval = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + step;
        if (next >= 100) {
          window.setTimeout(() => handleNext(), 0);
          return 100;
        }
        return next;
      });
    }, tickMs);

    return () => window.clearInterval(interval);
  }, [isOpen, currentStoryId, shouldPause, handleNext]);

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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose, handleNext, handlePrev]);

  const handleToggleViewers = async () => {
    if (!currentStory || !currentUserProfile) return;
    const nextOpen = !showViewers;
    setShowViewers(nextOpen);
    if (nextOpen) {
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

  if (!isOpen || !activeGroup || !currentStory) return null;

  const bgConfig = getStoryBackground(currentStory.background_style);

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#0C0B14]/92 p-3 sm:p-6 backdrop-blur-md"
        onClick={onClose}
      >
        {/* Left Navigation Arrow (Desktop) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePrev();
          }}
          className="hidden sm:flex mr-4 h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          aria-label="Previous story"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>

        {/* Story Frame */}
        <motion.div
          initial={{ scale: 0.95, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.95, opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={(e) => e.stopPropagation()}
          className="relative flex h-[86vh] max-h-[760px] w-full max-w-[420px] flex-col overflow-hidden rounded-[28px] bg-[#171625] shadow-2xl ring-1 ring-white/15"
        >
          {/* Background Layer */}
          {currentStory.media_type === 'image' && currentStory.signed_url ? (
            <div className="absolute inset-0 bg-[#100F1B]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={currentStory.signed_url}
                alt={currentStory.text_content || `${activeGroup.author_name}'s story`}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/70 to-transparent" />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/35 to-transparent" />
            </div>
          ) : (
            <div className={`absolute inset-0 ${bgConfig.gradientClass}`} />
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
                <p className="text-[10.5px] text-white/80 font-medium">
                  {formatStoryRelativeTime(currentStory.created_at)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/50 backdrop-blur-xs transition-colors"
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
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-red-200 hover:bg-red-500/80 hover:text-white backdrop-blur-xs transition-colors"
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
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/30 text-white hover:bg-black/50 backdrop-blur-xs transition-colors"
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
              <p className="pointer-events-none relative z-10 max-w-[330px] whitespace-pre-wrap break-words text-xl font-bold leading-relaxed text-white drop-shadow">
                {currentStory.text_content}
              </p>
            )}

            {currentStory.media_type === 'image' && currentStory.text_content && (
              <div className="pointer-events-none absolute inset-x-4 bottom-4 z-10 rounded-2xl bg-black/55 px-4 py-2.5 text-center text-sm font-medium text-white backdrop-blur-xs">
                {currentStory.text_content}
              </div>
            )}
          </div>

          {/* Bottom Bar: Viewers (Own Story) OR Quick Reactions + Reply (Contact Story) */}
          <div className="relative z-20 px-4 pb-4 pt-2">
            {isOwnStory ? (
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={handleToggleViewers}
                  className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3.5 py-2 text-xs font-semibold text-white hover:bg-black/65 backdrop-blur-sm transition-colors"
                >
                  <Eye className="h-3.5 w-3.5 text-[#D9F99D]" />
                  <span>{showViewers ? 'Hide Viewers' : 'Viewed by'}</span>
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
                {/* Quick Emoji Reactions */}
                <div className="flex items-center justify-center gap-2">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      disabled={isSendingReply}
                      onClick={() => void handleSendReply(emoji)}
                      className="flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-lg hover:scale-115 hover:bg-black/60 backdrop-blur-xs transition-all active:scale-95"
                      title={`React with ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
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
                    className="h-10 flex-1 rounded-full border border-white/25 bg-black/45 px-4 text-xs text-white placeholder:text-white/65 backdrop-blur-sm focus:border-white/60 focus:outline-none"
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
                className="absolute inset-x-0 bottom-0 z-30 flex max-h-[55%] flex-col rounded-t-3xl bg-[#1A182B]/96 p-4 text-white backdrop-blur-md border-t border-white/15"
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Eye className="h-4 w-4 text-[#D9F99D]" />
                    <span className="text-xs font-bold">
                      Story Viewers ({viewers.length})
                    </span>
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
                        </div>
                        <span className="text-[10px] text-white/60 font-mono">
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
          className="hidden sm:flex ml-4 h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors"
          aria-label="Next story"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </motion.div>
    </AnimatePresence>
  );
}
