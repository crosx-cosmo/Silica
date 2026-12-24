'use client';

import * as React from 'react';
import {
  Search,
  Pin,
  Volume2,
  VolumeX,
  MessageSquare,
  Plus,
  RefreshCw,
  AlertCircle,
  SlidersHorizontal,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Users,
  Check,
  CheckCheck,
  X,
  Trash2,
  UserMinus,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConversationListSkeleton } from '@/components/ui/chat-skeletons';
import { ConversationSummary } from '@/types/chat.types';
import type { ResolvedPresence } from '@/lib/services/presence-service';
import type { ConversationTypingInfo } from '@/hooks/use-conversations-typing';
import { formatTimestamp } from '@/lib/services/conversation-service';
import type { UserProfile } from '@/types/database.types';
import { useAuth } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';

function highlightMatch(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed || !text) return text;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="rounded bg-[#A855F7]/20 px-0.5 text-[#7E22CE] dark:bg-[#A855F7]/35 dark:text-[#F3E8FF] font-semibold"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

interface ConversationListProps {
  mode?: 'active' | 'archive';
  conversations: ConversationSummary[];
  archivedCount?: number;
  presenceMap?: Record<string, ResolvedPresence>;
  typingMap?: Record<string, ConversationTypingInfo>;
  onlineCount?: number;
  selectedId?: string | null;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
  onSelectConversation?: (id: string) => void;
  onStartNewChat?: () => void;
  onCreateGroup?: () => void;
  storiesTray?: React.ReactNode;
  onOpenArchive?: () => void;
  onBackToChats?: () => void;
  onTogglePin?: (conversationId: string, nextPinned: boolean) => void;
  onToggleMute?: (conversationId: string, nextMuted: boolean) => void;
  onToggleArchive?: (conversationId: string, nextArchived: boolean) => void;
  onDeleteConversation?: (conversation: ConversationSummary) => void;
  onRemoveFriend?: (conversation: ConversationSummary) => void;
  onInspectProfile?: (profile: UserProfile) => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const ConversationList = React.memo(function ConversationList({
  mode = 'active',
  conversations = [],
  archivedCount = 0,
  presenceMap = {},
  typingMap = {},
  onlineCount = 0,
  selectedId,
  searchQuery: externalSearchQuery,
  onSearchQueryChange,
  onSelectConversation,
  onStartNewChat,
  onCreateGroup,
  storiesTray,
  onOpenArchive,
  onBackToChats,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onDeleteConversation,
  onRemoveFriend,
  onInspectProfile,
  isLoading = false,
  error = null,
  onRetry,
}: ConversationListProps) {
  const { user, profile } = useAuth();
  const currentUserId = user?.id || null;
  const myReadReceiptsEnabled = profile?.read_receipts_enabled !== false;
  const [internalSearchQuery, setInternalSearchQuery] = React.useState('');
  const searchQuery =
    externalSearchQuery !== undefined ? externalSearchQuery : internalSearchQuery;
  const setSearchQuery = React.useCallback(
    (value: string) => {
      if (onSearchQueryChange) {
        onSearchQueryChange(value);
      } else {
        setInternalSearchQuery(value);
      }
    },
    [onSearchQueryChange]
  );
  const [activeFilter, setActiveFilter] = React.useState<'all' | 'groups' | 'online' | 'unread'>('all');
  const [showFilters, setShowFilters] = React.useState(false);
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  // Wire "/" keyboard shortcut to focus search input (matching the "/" keycap in the screenshot)
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) {
        return;
      }
      e.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const totalUnread = React.useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [conversations]
  );

  const filteredConversations = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((c) => {
      if (activeFilter === 'unread' && c.unread_count === 0) return false;
      if (activeFilter === 'groups' && c.type !== 'group') return false;
      if (activeFilter === 'online') {
        if (c.type === 'group') {
          const profiles = c.participant_profiles;
          let anyMemberOnline = false;
          if (profiles) {
            for (let i = 0; i < profiles.length; i++) {
              const p = profiles[i];
              if (presenceMap[p.id]?.isOnline || p.status === 'online') {
                anyMemberOnline = true;
                break;
              }
            }
          }
          if (!anyMemberOnline) return false;
        } else {
          const partnerId = c.other_participant?.id;
          const resolved = partnerId ? presenceMap[partnerId] : undefined;
          const isOnline = resolved
            ? resolved.isOnline
            : c.other_participant?.status === 'online';
          if (!isOnline) return false;
        }
      }

      if (!q) return true;
      const title = c.title || c.other_participant?.display_name || '';
      if (title.toLowerCase().includes(q)) return true;
      const handle = c.other_participant?.username || '';
      if (handle.toLowerCase().includes(q)) return true;
      const lastMsg = c.last_message?.content || '';
      if (lastMsg.toLowerCase().includes(q)) return true;
      const profiles = c.participant_profiles;
      if (profiles) {
        for (let i = 0; i < profiles.length; i++) {
          const p = profiles[i];
          if (
            p.display_name.toLowerCase().includes(q) ||
            p.username.toLowerCase().includes(q)
          ) {
            return true;
          }
        }
      }
      return false;
    });
  }, [conversations, activeFilter, searchQuery, presenceMap]);

  return (
    <div className="flex h-full w-full flex-col bg-white dark:bg-[#151520]">
      {/* Header Row: "My chats" + count pill + dark circular action buttons */}
      <div className="px-4 pt-4 pb-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {mode === 'archive' && onBackToChats && (
              <button
                type="button"
                onClick={onBackToChats}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F3F0FF] text-[#3C3566] hover:bg-[#E7E1FF] dark:bg-[#25223B] dark:text-[#D5CEFF] shrink-0 transition-colors"
                title="Back to My chats"
                aria-label="Back to My chats"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
              </button>
            )}
            <h2 className="text-[1.0625rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white truncate">
              {mode === 'archive' ? 'Archived' : 'My chats'}
            </h2>
            <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-[#F1EEFF] px-2 text-xs font-semibold text-[#48407A] font-mono tabular-nums dark:bg-[#272340] dark:text-[#D5CEFF]">
              {conversations.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onCreateGroup && mode === 'active' && (
              <button
                type="button"
                onClick={onCreateGroup}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#EFEAFF] text-[#4D3EC8] transition-all hover:bg-[#E2D9FF] active:scale-95 dark:bg-[#2A2546] dark:text-[#D5CEFF] dark:hover:bg-[#352F59]"
                title="Create Group Chat"
                aria-label="Create Group Chat"
              >
                <Users className="h-3.5 w-3.5" />
              </button>
            )}
            {onStartNewChat && (
              <button
                type="button"
                onClick={onStartNewChat}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#232133] text-white transition-all hover:bg-[#35324D] active:scale-95 dark:bg-[#29273D] dark:hover:bg-[#3B3857]"
                title="New Direct Chat"
                aria-label="New Direct Chat"
              >
                <Plus className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowFilters((prev) => !prev)}
              className={cn(
                'relative flex h-8 w-8 items-center justify-center rounded-full transition-all active:scale-95',
                showFilters || activeFilter !== 'all'
                  ? 'bg-[#6D5CE7] text-white hover:bg-[#5E4CD9]'
                  : 'bg-[#232133] text-white hover:bg-[#35324D] dark:bg-[#29273D] dark:hover:bg-[#3B3857]'
              )}
              title="Filter conversations"
              aria-label="Filter conversations"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Search Conversation Input with "/" Shortcut Keycap & Clear Button */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#9D99B2]" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search conversation, @handle, or message..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && searchQuery) {
                e.preventDefault();
                setSearchQuery('');
              }
            }}
            className="h-10 w-full rounded-xl bg-[#F5F4FA] pl-10 pr-16 text-xs text-[#1D1B2B] placeholder:text-[#9D99B2] border border-transparent focus:border-[#A855F7] focus:bg-white focus:outline-none transition-all dark:bg-[#1E1D2C] dark:text-white dark:placeholder:text-[#787492] dark:focus:border-[#A855F7] dark:focus:bg-[#222033]"
          />
          {searchQuery ? (
            <div className="absolute right-2 flex items-center gap-1">
              <span className="rounded bg-[#EFEAFF] px-1.5 py-0.5 font-mono text-[0.625rem] font-semibold text-[#5E4CD9] dark:bg-[#2D2948] dark:text-[#D8B4FE]">
                {filteredConversations.length}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  searchInputRef.current?.focus();
                }}
                className="flex h-5 w-5 items-center justify-center rounded-md text-[#8E89A8] hover:bg-[#EAE6FA] hover:text-[#1D1B2B] dark:hover:bg-[#2D2948] dark:hover:text-white cursor-pointer"
                title="Clear search"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <kbd className="pointer-events-none absolute right-2.5 flex h-5 w-5 items-center justify-center rounded-md bg-[#EAE6FA] text-[0.625rem] font-semibold text-[#6F66A3] font-mono dark:bg-[#2D2948] dark:text-[#C5BAFF]">
              /
            </kbd>
          )}
        </div>

        {/* Summary Counter + Neon Purple Glowing Online Indicator + Optional Filter Tabs */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold text-[#3C3952] dark:text-[#D4D1E6] truncate">
              {totalUnread > 0
                ? `${totalUnread} New ${totalUnread === 1 ? 'Message' : 'Messages'}`
                : `${filteredConversations.length} ${
                    filteredConversations.length === 1 ? 'Conversation' : 'Conversations'
                  }`}
            </span>

            {conversations.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setActiveFilter((prev) => (prev === 'online' ? 'all' : 'online'))
                }
                title={
                  activeFilter === 'online'
                    ? 'Show all conversations'
                    : 'Filter online contacts'
                }
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.65625rem] font-semibold transition-all shrink-0 cursor-pointer',
                  activeFilter === 'online'
                    ? 'bg-emerald-500/20 text-emerald-700 ring-1 ring-emerald-500/40 dark:bg-emerald-500/25 dark:text-emerald-300'
                    : onlineCount > 0
                    ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/50'
                    : 'bg-[#F4F3FA] text-[#8A85A1] hover:bg-[#ECEAF7] dark:bg-[#222033] dark:text-[#9691B0]'
                )}
              >
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    onlineCount > 0
                      ? 'bg-[#10B981] shadow-[0_0_8px_2px_rgba(16,185,129,0.9)] animate-pulse'
                      : 'bg-[#B4B0C8] dark:bg-[#5A5675]'
                  )}
                />
                <span className="font-mono tabular-nums">{onlineCount}</span>
                <span>online</span>
              </button>
            )}
          </div>

          {(showFilters || activeFilter !== 'all') && (
            <div className="flex items-center gap-1 shrink-0">
              {(['all', 'groups', 'online', 'unread'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setActiveFilter(tab)}
                  className={cn(
                    'rounded-lg px-2 py-0.5 text-[0.6875rem] font-medium capitalize transition-colors',
                    activeFilter === tab
                      ? 'bg-[#EFEAFF] text-[#3C327A] dark:bg-[#2D284D] dark:text-[#DCD5FF]'
                      : 'text-[#8C88A3] hover:text-[#1D1B2B] dark:hover:text-white'
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Ephemeral 24-Hour Stories Strip (Active Chats mode) */}
      {mode === 'active' && storiesTray}

      {/* Error State */}
      {error && (
        <div className="mx-3 mb-2 rounded-xl border border-red-200 bg-red-50/80 p-2.5 text-xs text-red-700 dark:border-red-900/40 dark:bg-red-950/40 dark:text-red-300 flex items-center justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span className="truncate">{error}</span>
          </div>
          {onRetry && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onRetry}
              className="h-6 w-6 text-red-700 hover:bg-red-100 dark:text-red-300"
              title="Retry"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      )}

      {/* Conversation List Viewport */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {/* Archived Quick-Access Banner inside Active Chats */}
        {!isLoading && mode === 'active' && archivedCount > 0 && !searchQuery && onOpenArchive && (
          <button
            type="button"
            onClick={onOpenArchive}
            className="mb-1 flex w-full items-center justify-between rounded-2xl border border-[#EFEDF8] bg-[#FAF9FF] px-3 py-2.5 text-left transition-colors hover:bg-[#F3F0FF] dark:border-[#242236] dark:bg-[#1B1A28] dark:hover:bg-[#222034]"
          >
            <span className="flex items-center gap-2.5 text-xs font-semibold text-[#3C3566] dark:text-[#D9D4F5]">
              <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#ECE6FF] text-[#5F4FD4] dark:bg-[#2C274B] dark:text-[#C5BAFF]">
                <Archive className="h-3.5 w-3.5" />
              </span>
              <span>Archived chats</span>
            </span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E8E3FF] px-1.5 text-[0.65625rem] font-bold text-[#3C3566] font-mono tabular-nums dark:bg-[#322C52] dark:text-[#DDD6FF]">
              {archivedCount}
            </span>
          </button>
        )}

        {/* Premium Whisper Conversation Skeletons */}
        {isLoading && <ConversationListSkeleton count={6} showActiveHighlight />}

        {/* Empty state */}
        {!isLoading && filteredConversations.length === 0 && (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F0FF] text-[#6B5CE7] dark:bg-[#232038] dark:text-[#C5BAFF]">
              {mode === 'archive' ? (
                <Archive className="h-5 w-5" />
              ) : (
                <MessageSquare className="h-5 w-5" />
              )}
            </div>
            <p className="text-sm font-semibold text-[#1D1B2B] dark:text-white">
              {searchQuery
                ? 'No matching chats'
                : mode === 'archive'
                ? 'No archived chats'
                : 'No conversations yet'}
            </p>
            <p className="mt-1 text-xs text-[#8D89A3] max-w-[13.75rem]">
              {searchQuery
                ? 'Try searching a different contact name or handle.'
                : mode === 'archive'
                ? 'Archive any conversation from your chat list to keep your inbox focused.'
                : 'Start a direct encrypted conversation with any verified user.'}
            </p>
            {mode === 'active' && onStartNewChat && !searchQuery && (
              <Button
                variant="default"
                size="sm"
                onClick={onStartNewChat}
                className="mt-4 gap-1.5 text-xs h-8 rounded-full px-4"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Start Conversation</span>
              </Button>
            )}
          </div>
        )}

        {/* Conversation Rows — with Signature Active Highlight, Neon Purple Online Glow, Read Receipts & Quick Actions */}
        {!isLoading &&
          filteredConversations.map((chat) => {
            const isSelected = selectedId === chat.id;
            const isGroup = chat.type === 'group';
            const displayName =
              chat.title || chat.other_participant?.display_name || 'Private Chat';
            const handle = chat.other_participant?.username
              ? `@${chat.other_participant.username}`
              : '';
            const partnerId = chat.other_participant?.id;
            const blockStatus = !isGroup ? chat.block_status || 'none' : 'none';
            const isBlockedByThem = blockStatus === 'blocked_by_them';
            const isBlockedByMe = blockStatus === 'blocked_by_me';
            const isAnyBlocked = isBlockedByThem || isBlockedByMe;
            const resolvedPresence =
              partnerId && !isAnyBlocked ? presenceMap[partnerId] : undefined;
            const status = isAnyBlocked
              ? 'offline'
              : resolvedPresence?.status || chat.other_participant?.status || 'offline';
            const presenceLabel = isBlockedByThem
              ? 'Blocked you'
              : isBlockedByMe
              ? 'Blocked'
              : resolvedPresence?.label || (status === 'online' ? 'Active now' : 'Offline');
            const effectiveAvatarUrl = isBlockedByThem
              ? null
              : chat.avatar_url || chat.other_participant?.avatar_url;
            const groupMemberCount =
              chat.participants?.length || chat.participant_profiles?.length || 2;
            const isOutgoingLastMessage = Boolean(
              currentUserId &&
                chat.last_message?.sender_id &&
                chat.last_message.sender_id === currentUserId
            );
            const partnerReadReceiptsEnabled =
              isGroup ||
              (!isAnyBlocked && chat.other_participant?.read_receipts_enabled !== false);
            const isOutgoingSeen = Boolean(
              myReadReceiptsEnabled &&
                partnerReadReceiptsEnabled &&
                chat.last_message?.is_read
            );

            return (
              <div
                key={chat.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectConversation?.(chat.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectConversation?.(chat.id);
                  }
                }}
                className={cn(
                  'group w-full flex items-center gap-3 rounded-2xl px-3 py-3 text-left transition-[background-color,transform] duration-150 ease-out active:scale-[0.99] relative cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B5A8FF]',
                  isSelected
                    ? 'bg-[#E9F9EA] dark:bg-[#192F23]'
                    : 'hover:bg-[#F7F6FC] dark:hover:bg-[#1D1C2B]'
                )}
              >
                {isGroup && !chat.avatar_url ? (
                  <div
                    className={cn(
                      'flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 ring-black/5 dark:ring-white/10',
                      isSelected
                        ? 'bg-[#235333] text-[#D9F99D]'
                        : 'bg-gradient-to-br from-[#6D5CE7] to-[#9E7BFF] text-white'
                    )}
                  >
                    <Users className="h-4 w-4" />
                  </div>
                ) : (
                  <div
                    role={
                      onInspectProfile && !isGroup && !isBlockedByThem && chat.other_participant
                        ? 'button'
                        : undefined
                    }
                    tabIndex={
                      onInspectProfile && !isGroup && !isBlockedByThem && chat.other_participant
                        ? 0
                        : undefined
                    }
                    onClick={(e) => {
                      if (
                        onInspectProfile &&
                        !isGroup &&
                        !isBlockedByThem &&
                        chat.other_participant
                      ) {
                        e.stopPropagation();
                        onInspectProfile(chat.other_participant);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (
                        (e.key === 'Enter' || e.key === ' ') &&
                        onInspectProfile &&
                        !isGroup &&
                        !isBlockedByThem &&
                        chat.other_participant
                      ) {
                        e.preventDefault();
                        e.stopPropagation();
                        onInspectProfile(chat.other_participant);
                      }
                    }}
                    className="inline-flex items-center justify-center leading-none shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95"
                    title={
                      !isGroup
                        ? isBlockedByThem
                          ? 'Profile photo hidden'
                          : `Tap to view ${displayName}'s full-screen DP`
                        : undefined
                    }
                  >
                    <Avatar
                      src={effectiveAvatarUrl}
                      fallbackText={displayName}
                      size="md"
                      status={!isGroup && !isAnyBlocked ? status : null}
                      showStatus={!isGroup && !isAnyBlocked}
                    />
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className={cn(
                          'text-[0.84375rem] font-semibold truncate',
                          isSelected
                            ? 'text-[#1F4A2B] dark:text-[#B8F3C5]'
                            : 'text-[#1D1B2B] dark:text-white'
                        )}
                      >
                        {highlightMatch(displayName, searchQuery)}
                      </span>
                      {!isGroup && isAdminUserProfile(chat.other_participant) && (
                        <AdminBadge size="xs" showVerifiedIcon={false} />
                      )}
                      {isGroup ? (
                        <span
                          className={cn(
                            'shrink-0 rounded-full px-1.5 py-0.5 text-[0.59375rem] font-semibold font-mono tabular-nums',
                            isSelected
                              ? 'bg-[#D3F3D8] text-[#1F542E] dark:bg-[#234733] dark:text-[#B8F3C5]'
                              : 'bg-[#F0ECFF] text-[#5B4BD6] dark:bg-[#272342] dark:text-[#CFC5FF]'
                          )}
                        >
                          {groupMemberCount}
                        </span>
                      ) : (
                        <span
                          title={presenceLabel}
                          className={cn(
                            'shrink-0 inline-flex items-center gap-1 text-[0.625rem] font-medium max-w-[8.4375rem] truncate',
                            isAnyBlocked
                              ? 'text-rose-600 dark:text-rose-400 font-semibold'
                              : status === 'online'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : isSelected
                              ? 'text-[#5C8668] dark:text-[#7BB08A]'
                              : 'text-[#9F9BB3] dark:text-[#726E8A]'
                          )}
                        >
                          {status === 'online' && !isAnyBlocked ? (
                            <>
                              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                              <span>Active now</span>
                            </>
                          ) : (
                            <span className="truncate">• {presenceLabel}</span>
                          )}
                        </span>
                      )}
                    </div>
                    {chat.last_message?.created_at && (
                      <span
                        className={cn(
                          'text-[0.65625rem] shrink-0 font-mono tabular-nums group-hover:opacity-0 transition-opacity',
                          isSelected
                            ? 'text-[#4D7C5A] dark:text-[#86C997]'
                            : 'text-[#9F9BB3] dark:text-[#787491]'
                        )}
                      >
                        {formatTimestamp(chat.last_message.created_at)}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    {typingMap[chat.id] ? (
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 text-xs font-semibold truncate',
                          isSelected
                            ? 'text-[#1B5E2E] dark:text-[#D9F99D]'
                            : 'text-[#5E4BD8] dark:text-[#D9F99D] reading:text-[#8C5E24]'
                        )}
                        aria-live="polite"
                      >
                        <span className="inline-flex items-center gap-0.5 shrink-0">
                          <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-0.28s]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-0.14s]" />
                          <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce" />
                        </span>
                        <span className="truncate">{typingMap[chat.id].label}</span>
                      </span>
                    ) : (
                      <div className="flex items-center gap-1 min-w-0">
                        {isOutgoingLastMessage && chat.last_message?.content && (
                          <span
                            className="shrink-0 inline-flex items-center"
                            title={
                              isOutgoingSeen
                                ? 'Seen by recipient (Double Check)'
                                : 'Sent (Single Check)'
                            }
                          >
                            {isOutgoingSeen ? (
                              <CheckCheck className="h-3.5 w-3.5 text-[#3B82F6] dark:text-[#38BDF8] stroke-[2.4]" />
                            ) : (
                              <Check className="h-3.5 w-3.5 text-[#9F9BB3] dark:text-[#787491] stroke-[2.2]" />
                            )}
                          </span>
                        )}
                        <p
                          className={cn(
                            'text-xs truncate',
                            isSelected
                              ? 'text-[#3F6B4B] dark:text-[#9FD8AE]'
                              : 'text-[#7F7B94] dark:text-[#9894B0]'
                          )}
                        >
                          {chat.last_message?.content
                            ? highlightMatch(chat.last_message.content, searchQuery)
                            : isGroup
                            ? `${groupMemberCount} members · Encrypted group`
                            : status === 'offline' && presenceLabel !== 'Offline'
                            ? presenceLabel
                            : handle || 'Encrypted conversation ready'}
                        </p>
                      </div>
                    )}

                    <div className="flex items-center gap-1 shrink-0 group-hover:opacity-0 transition-opacity">
                      {chat.is_pinned && (
                        <Pin className="h-3 w-3 text-[#6D5CE7] dark:text-[#C5BAFF]" />
                      )}
                      {chat.is_muted && (
                        <VolumeX className="h-3 w-3 text-[#9F9BB3]" />
                      )}
                      {chat.unread_count > 0 && (
                        <Badge variant="count">{chat.unread_count}</Badge>
                      )}
                    </div>
                  </div>
                </div>

                {/* Hover Quick Actions Strip (Pin / Mute / Archive / Remove Friend / Delete Chat) */}
                {(onTogglePin ||
                  onToggleMute ||
                  onToggleArchive ||
                  onDeleteConversation ||
                  onRemoveFriend) && (
                  <div
                    className={cn(
                      'absolute right-2 top-1/2 -translate-y-1/2 hidden group-hover:flex group-focus-within:flex items-center gap-0.5 rounded-xl border px-1 py-0.5 shadow-sm backdrop-blur-xs',
                      isSelected
                        ? 'border-[#C5ECC9] bg-[#E9F9EA]/95 dark:border-[#264936] dark:bg-[#192F23]/95'
                        : 'border-[#E6E3F4] bg-white/95 dark:border-[#2D2A42] dark:bg-[#1D1C2B]/95'
                    )}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {onTogglePin && mode === 'active' && (
                      <button
                        type="button"
                        onClick={() => onTogglePin(chat.id, !chat.is_pinned)}
                        className={cn(
                          'flex h-6 w-6 items-center justify-center rounded-lg transition-colors cursor-pointer',
                          chat.is_pinned
                            ? 'bg-[#EFEAFF] text-[#5E4CD9] dark:bg-[#312B54] dark:text-[#D5CEFF]'
                            : 'text-[#7C7794] hover:bg-[#F3F0FF] hover:text-[#1D1B2B] dark:hover:bg-[#2A2742] dark:hover:text-white'
                        )}
                        title={chat.is_pinned ? 'Unpin chat' : 'Pin chat'}
                        aria-label={chat.is_pinned ? 'Unpin chat' : 'Pin chat'}
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                    )}

                    {onToggleMute && (
                      <button
                        type="button"
                        onClick={() => onToggleMute(chat.id, !chat.is_muted)}
                        className={cn(
                          'flex h-6 w-6 items-center justify-center rounded-lg transition-colors cursor-pointer',
                          chat.is_muted
                            ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'text-[#7C7794] hover:bg-[#F3F0FF] hover:text-[#1D1B2B] dark:hover:bg-[#2A2742] dark:hover:text-white'
                        )}
                        title={chat.is_muted ? 'Unmute alerts' : 'Mute alerts'}
                        aria-label={chat.is_muted ? 'Unmute alerts' : 'Mute alerts'}
                      >
                        {chat.is_muted ? (
                          <Volume2 className="h-3 w-3" />
                        ) : (
                          <VolumeX className="h-3 w-3" />
                        )}
                      </button>
                    )}

                    {onToggleArchive && (
                      <button
                        type="button"
                        onClick={() => onToggleArchive(chat.id, !chat.is_archived)}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-[#7C7794] hover:bg-[#F3F0FF] hover:text-[#1D1B2B] dark:hover:bg-[#2A2742] dark:hover:text-white transition-colors cursor-pointer"
                        title={chat.is_archived ? 'Unarchive chat' : 'Archive chat'}
                        aria-label={chat.is_archived ? 'Unarchive chat' : 'Archive chat'}
                      >
                        {chat.is_archived ? (
                          <ArchiveRestore className="h-3 w-3 text-[#6D5CE7] dark:text-[#D9F99D]" />
                        ) : (
                          <Archive className="h-3 w-3" />
                        )}
                      </button>
                    )}

                    {onRemoveFriend && !isGroup && chat.other_participant && (
                      <button
                        type="button"
                        onClick={() => onRemoveFriend(chat)}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-[#7C7794] hover:bg-amber-50 hover:text-amber-700 dark:hover:bg-amber-950/50 dark:hover:text-amber-300 transition-colors cursor-pointer"
                        title={`Remove ${displayName} from friends`}
                        aria-label={`Remove ${displayName} from friends`}
                      >
                        <UserMinus className="h-3 w-3" />
                      </button>
                    )}

                    {onDeleteConversation && (
                      <button
                        type="button"
                        onClick={() => onDeleteConversation(chat)}
                        className="flex h-6 w-6 items-center justify-center rounded-lg text-[#7C7794] hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-300 transition-colors cursor-pointer"
                        title="Delete chat from chat list"
                        aria-label="Delete chat from chat list"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
      </div>
    </div>
  );
});
