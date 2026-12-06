'use client';

import * as React from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import type { StoryGroup } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { cn } from '@/lib/utils';

interface StoriesTrayProps {
  currentUserProfile: UserProfile | null;
  storyGroups: StoryGroup[];
  onAddStory: () => void;
  onOpenStoryGroup: (groupIndex: number) => void;
}

export function StoriesTray({
  currentUserProfile,
  storyGroups,
  onAddStory,
  onOpenStoryGroup,
}: StoriesTrayProps) {
  const currentUserId = currentUserProfile?.id || '';
  const ownGroupIndex = storyGroups.findIndex((g) => g.author_id === currentUserId);
  const ownGroup = ownGroupIndex >= 0 ? storyGroups[ownGroupIndex] : null;
  const otherGroups = storyGroups
    .map((group, index) => ({ group, index }))
    .filter(({ group }) => group.author_id !== currentUserId);

  return (
    <div className="border-b border-[#F1EFF9] px-4 py-2.5 dark:border-[#232135]">
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[0.65625rem] font-semibold uppercase tracking-[0.1em] text-[#8E89A6] dark:text-[#8681A1]">
          <Sparkles className="h-3 w-3 text-[#7A68F0] dark:text-[#C5BAFF]" />
          <span>Stories · 24h</span>
        </span>
        {storyGroups.length > 0 && (
          <span className="text-[0.625rem] font-mono tabular-nums text-[#9B96B2] dark:text-[#7C7896]">
            {storyGroups.reduce((acc, g) => acc + g.stories.length, 0)} live
          </span>
        )}
      </div>

      <div className="flex items-start gap-3 overflow-x-auto pb-1 no-scrollbar">
        {/* Slot 1: Your Story */}
        <div className="flex w-[3.625rem] shrink-0 flex-col items-center gap-1">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (ownGroup && ownGroupIndex >= 0) {
                  onOpenStoryGroup(ownGroupIndex);
                } else {
                  onAddStory();
                }
              }}
              className={cn(
                'relative flex h-[3.125rem] w-[3.125rem] aspect-square shrink-0 items-center justify-center rounded-full p-[0.15625rem] transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8C71F5]',
                ownGroup
                  ? 'bg-gradient-to-tr from-[#6D5CE7] via-[#B47BFF] to-[#D9F99D]'
                  : 'border-2 border-dashed border-[#D3CCF0] dark:border-[#393456]'
              )}
              title={ownGroup ? 'View your story' : 'Add a 24-hour story'}
              aria-label={ownGroup ? 'View your story' : 'Add a 24-hour story'}
            >
              <div className="flex h-full w-full aspect-square items-center justify-center overflow-hidden rounded-full bg-white p-[0.09375rem] dark:bg-[#151520]">
                <Avatar
                  src={currentUserProfile?.avatar_url}
                  fallbackText={currentUserProfile?.display_name || 'You'}
                  size="md"
                  className="h-full w-full aspect-square"
                />
              </div>
            </button>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddStory();
              }}
              className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 aspect-square items-center justify-center rounded-full bg-[#D9F99D] text-[#1A2E05] ring-2 ring-white shadow-xs transition-transform hover:scale-110 active:scale-95 dark:ring-[#151520]"
              title="Add new story"
              aria-label="Add new story"
            >
              <Plus className="h-3 w-3" strokeWidth={3} />
            </button>
            {ownGroup && typeof ownGroup.total_views === 'number' && (
              <span
                className="pointer-events-none absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#242136] px-1 text-[0.5625rem] font-bold font-mono text-[#D9F99D] ring-1 ring-white/40 dark:bg-[#7A68F0] dark:text-white"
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
        {otherGroups.map(({ group, index }) => {
          const firstName = group.author_name.split(' ')[0] || group.author_name;
          return (
            <button
              key={group.author_id}
              type="button"
              onClick={() => onOpenStoryGroup(index)}
              className="group flex w-[3.625rem] shrink-0 flex-col items-center gap-1 focus-visible:outline-none"
              title={`View ${group.author_name}'s story (${group.stories.length})`}
            >
              <div
                className={cn(
                  'relative flex h-[3.125rem] w-[3.125rem] aspect-square shrink-0 items-center justify-center rounded-full p-[0.15625rem] transition-transform group-hover:scale-105 group-active:scale-95',
                  group.has_unseen
                    ? 'bg-gradient-to-tr from-[#6D5CE7] via-[#C084FC] to-[#D9F99D] shadow-[0_0_12px_-3px_rgba(124,98,245,0.5)]'
                    : 'bg-[#DDD9EC] dark:bg-[#33304A]'
                )}
              >
                <div className="flex h-full w-full aspect-square items-center justify-center overflow-hidden rounded-full bg-white p-[0.09375rem] dark:bg-[#151520]">
                  <Avatar
                    src={group.author_avatar_url || null}
                    fallbackText={group.author_name}
                    size="md"
                    className="h-full w-full aspect-square"
                  />
                </div>
                {group.stories.some((s) => s.media_type === 'video') ||
                group.stories.length > 1 ? (
                  <span className="absolute -bottom-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#242136] px-1 text-[0.5625rem] font-bold font-mono text-white ring-2 ring-white dark:bg-[#7A68F0] dark:ring-[#151520]">
                    {group.stories.some((s) => s.media_type === 'video')
                      ? '▶'
                      : group.stories.length}
                  </span>
                ) : null}
              </div>
              <span
                className={cn(
                  'w-full truncate text-center text-[0.65625rem]',
                  group.has_unseen
                    ? 'font-semibold text-[#1D1B2B] dark:text-white'
                    : 'font-medium text-[#8C87A3] dark:text-[#8A85A5]'
                )}
              >
                {firstName}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
