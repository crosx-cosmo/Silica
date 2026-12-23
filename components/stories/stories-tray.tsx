'use client';

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Plus, Sparkles } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { StoriesTraySkeleton } from '@/components/ui/chat-skeletons';
import type { StoryGroup } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { cn } from '@/lib/utils';

interface StoriesTrayProps {
  currentUserProfile: UserProfile | null;
  storyGroups: StoryGroup[];
  isLoading?: boolean;
  onAddStory: () => void;
  onOpenStoryGroup: (groupIndex: number) => void;
}

const INTERACTIVE_SPRING = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 24,
  mass: 0.7,
};

export function StoriesTray({
  currentUserProfile,
  storyGroups,
  isLoading = false,
  onAddStory,
  onOpenStoryGroup,
}: StoriesTrayProps) {
  const prefersReducedMotion = useReducedMotion();
  const currentUserId = currentUserProfile?.id || '';
  const ownGroupIndex = storyGroups.findIndex((g) => g.author_id === currentUserId);
  const ownGroup = ownGroupIndex >= 0 ? storyGroups[ownGroupIndex] : null;
  const ownHasUnseen = Boolean(ownGroup?.has_unseen);
  const otherGroups = storyGroups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => group.author_id !== currentUserId);

  return (
    <div className="border-b border-[#F1EFF9] px-4 py-2.5 dark:border-[#232135]">
      <div className="mb-1.5 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[0.65625rem] font-semibold uppercase tracking-[0.1em] text-[#8E89A6] dark:text-[#8681A1]">
          <Sparkles className="h-3 w-3 text-[#7A68F0] dark:text-[#C5BAFF]" />
          <span>Stories · 24h</span>
        </span>
        {!isLoading && storyGroups.length > 0 && (
          <span className="text-[0.625rem] font-mono tabular-nums text-[#9B96B2] dark:text-[#7C7896]">
            {storyGroups.reduce((acc, g) => acc + g.stories.length, 0)} live
          </span>
        )}
      </div>

      {isLoading ? (
        <StoriesTraySkeleton count={5} />
      ) : (
      <div className="flex items-start gap-3 overflow-x-auto px-0.5 pt-1.5 pb-1 no-scrollbar">
        {/* Slot 1: Your Story */}
        <div className="flex w-[3.625rem] shrink-0 flex-col items-center gap-1">
          <div className="relative">
            {ownHasUnseen && (
              <span
                aria-hidden="true"
                className="story-unread-halo-pulse pointer-events-none absolute -inset-[0.1875rem] rounded-full blur-[5px]"
              />
            )}
            <motion.button
              type="button"
              onClick={() => {
                if (ownGroup && ownGroupIndex >= 0) {
                  onOpenStoryGroup(ownGroupIndex);
                } else {
                  onAddStory();
                }
              }}
              animate={
                ownHasUnseen && !prefersReducedMotion
                  ? { scale: [1, 1.04, 1] }
                  : { scale: 1 }
              }
              transition={
                ownHasUnseen && !prefersReducedMotion
                  ? {
                      duration: 2.8,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }
                  : INTERACTIVE_SPRING
              }
              whileHover={prefersReducedMotion ? undefined : { scale: 1.07 }}
              whileTap={prefersReducedMotion ? undefined : { scale: 0.93 }}
              className={cn(
                'relative flex h-[3.125rem] w-[3.125rem] aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full p-[0.15625rem] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C71F5]',
                ownGroup
                  ? ownHasUnseen
                    ? 'shadow-[0_0_14px_-2px_rgba(124,98,245,0.55)]'
                    : 'bg-gradient-to-tr from-[#6D5CE7] via-[#B47BFF] to-[#D9F99D]'
                  : 'border-2 border-dashed border-[#D3CCF0] dark:border-[#393456]'
              )}
              title={ownGroup ? 'View your story' : 'Add a 24-hour story'}
              aria-label={ownGroup ? 'View your story' : 'Add a 24-hour story'}
            >
              {ownHasUnseen && (
                <span
                  aria-hidden="true"
                  className="story-unread-ring-spin pointer-events-none absolute inset-0 rounded-full"
                />
              )}
              <div className="relative z-10 flex h-full w-full aspect-square items-center justify-center overflow-hidden rounded-full bg-white p-[0.09375rem] dark:bg-[#151520]">
                <Avatar
                  src={currentUserProfile?.avatar_url}
                  fallbackText={currentUserProfile?.display_name || 'You'}
                  size="md"
                  className="h-full w-full aspect-square"
                />
              </div>
            </motion.button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddStory();
              }}
              className="absolute -bottom-0.5 -right-0.5 z-20 flex h-5 w-5 aspect-square items-center justify-center rounded-full bg-[#D9F99D] text-[#1A2E05] ring-2 ring-white shadow-xs transition-transform hover:scale-110 active:scale-95 cursor-pointer dark:ring-[#151520]"
              title="Add new story"
              aria-label="Add new story"
            >
              <Plus className="h-3 w-3" strokeWidth={3} />
            </button>
            {ownGroup && typeof ownGroup.total_views === 'number' && (
              <span
                className="pointer-events-none absolute -top-1 -left-1 z-20 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#242136] px-1 text-[0.5625rem] font-bold font-mono text-[#D9F99D] ring-1 ring-white/40 dark:bg-[#7A68F0] dark:text-white"
                title={`${ownGroup.total_views} total story views`}
              >
                👁 {ownGroup.total_views}
              </span>
            )}
          </div>

          <span className="w-full truncate text-center text-[0.65625rem] font-semibold text-[#3C3854] dark:text-[#D7D3EC]">
            Your Story
          </span>
        </div>

        {/* Subsequent Slots: Active Contact Stories */}
        {otherGroups.map(({ group, index }, orderIdx) => {
          const firstName = group.author_name.split(' ')[0] || group.author_name;
          const isUnread = Boolean(group.has_unseen);
          const staggerDelaySeconds = (orderIdx % 6) * 0.28;
          const pulseDelayStyle = {
            '--story-pulse-delay': `${staggerDelaySeconds.toFixed(2)}s`,
          } as React.CSSProperties;

          return (
            <motion.button
              key={group.author_id}
              type="button"
              onClick={() => onOpenStoryGroup(index)}
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.88 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              whileHover={
                prefersReducedMotion
                  ? undefined
                  : { scale: isUnread ? 1.07 : 1.04, transition: INTERACTIVE_SPRING }
              }
              whileTap={
                prefersReducedMotion
                  ? undefined
                  : { scale: 0.93, transition: INTERACTIVE_SPRING }
              }
              className="group flex w-[3.625rem] shrink-0 flex-col items-center gap-1 cursor-pointer focus-visible:outline-none"
              title={`View ${group.author_name}'s story (${group.stories.length})`}
              aria-label={
                isUnread
                  ? `View ${group.author_name}'s unread story (${group.stories.length})`
                  : `View ${group.author_name}'s story (${group.stories.length})`
              }
            >
              <div className="relative flex h-[3.125rem] w-[3.125rem] aspect-square shrink-0 items-center justify-center">
                {/* Soft Outer Pulsing Gradient Halo (Unread Only) */}
                {isUnread && (
                  <span
                    aria-hidden="true"
                    style={pulseDelayStyle}
                    className="story-unread-halo-pulse pointer-events-none absolute -inset-[0.1875rem] rounded-full blur-[5px]"
                  />
                )}

                {/* Breathing Scale Container for Unread Avatar + Pulsing Gradient Ring */}
                <motion.div
                  animate={
                    isUnread && !prefersReducedMotion
                      ? { scale: [1, 1.045, 1] }
                      : { scale: 1 }
                  }
                  transition={
                    isUnread && !prefersReducedMotion
                      ? {
                          duration: 2.8,
                          delay: staggerDelaySeconds,
                          repeat: Infinity,
                          ease: 'easeInOut',
                        }
                      : INTERACTIVE_SPRING
                  }
                  className={cn(
                    'relative flex h-full w-full aspect-square items-center justify-center overflow-hidden rounded-full p-[0.15625rem] group-focus-visible:ring-2 group-focus-visible:ring-[#8C71F5]',
                    isUnread
                      ? 'shadow-[0_0_14px_-2px_rgba(124,98,245,0.55)]'
                      : 'bg-[#DDD9EC] dark:bg-[#33304A]'
                  )}
                >
                  {isUnread && (
                    <span
                      aria-hidden="true"
                      style={pulseDelayStyle}
                      className="story-unread-ring-spin pointer-events-none absolute inset-0 rounded-full"
                    />
                  )}
                  <div className="relative z-10 flex h-full w-full aspect-square items-center justify-center overflow-hidden rounded-full bg-white p-[0.09375rem] dark:bg-[#151520]">
                    <Avatar
                      src={group.author_avatar_url || null}
                      fallbackText={group.author_name}
                      size="md"
                      className="h-full w-full aspect-square"
                    />
                  </div>
                </motion.div>

                {group.stories.some((s) => s.media_type === 'video') ||
                group.stories.length > 1 ? (
                  <span className="pointer-events-none absolute -bottom-0.5 -right-0.5 z-20 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#242136] px-1 text-[0.5625rem] font-bold font-mono text-white ring-2 ring-white dark:bg-[#7A68F0] dark:ring-[#151520]">
                    {group.stories.some((s) => s.media_type === 'video')
                      ? '▶'
                      : group.stories.length}
                  </span>
                ) : null}
              </div>

              <span
                className={cn(
                  'w-full truncate text-center text-[0.65625rem] transition-colors',
                  isUnread
                    ? 'font-semibold text-[#1D1B2B] dark:text-white'
                    : 'font-medium text-[#8C87A3] dark:text-[#8A85A5]'
                )}
              >
                {firstName}
              </span>
            </motion.button>
          );
        })}
      </div>
      )}
    </div>
  );
}
