'use client';

import * as React from 'react';
import {
  Search,
  UserPlus,
  UserCheck,
  Clock,
  MessageSquare,
  Loader2,
  AtSign,
  AlertCircle,
  Copy,
  Check,
  Lock,
  Sparkles,
} from 'lucide-react';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { searchUsersByQuery } from '@/lib/services/user-service';
import { useAuth } from '@/hooks/use-auth';
import { useUsersPresence } from '@/hooks/use-presence';
import type { UserProfile } from '@/types/database.types';
import type { FriendshipRelationState } from '@/lib/services/friend-service';
import { toast } from 'sonner';

interface UserSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectUser: (user: UserProfile) => void;
  isStartingConversation?: boolean;
  relationByUserId?: Record<string, FriendshipRelationState>;
  onSendFriendRequest?: (targetUser: UserProfile) => Promise<void>;
  onConfirmFriendRequest?: (targetUser: UserProfile) => Promise<void>;
}

export function UserSearchDialog({
  open,
  onOpenChange,
  onSelectUser,
  isStartingConversation = false,
  relationByUserId = {},
  onSendFriendRequest,
  onConfirmFriendRequest,
}: UserSearchDialogProps) {
  const { user: currentUser, profile: currentProfile } = useAuth();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [lastSearchedQuery, setLastSearchedQuery] = React.useState('');
  const [hasSearched, setHasSearched] = React.useState(false);
  const [results, setResults] = React.useState<UserProfile[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = React.useState<string | null>(null);
  const [actionUserId, setActionUserId] = React.useState<string | null>(null);
  const [copiedId, setCopiedId] = React.useState(false);

  // Only query live presence for users who are confirmed friends!
  const confirmedFriendResultIds = React.useMemo(
    () =>
      results
        .map((u) => u.id)
        .filter((uid) => relationByUserId[uid] === 'friends'),
    [results, relationByUserId]
  );
  const { presenceMap } = useUsersPresence(confirmedFriendResultIds);

  const handleDialogOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        setSearchQuery('');
        setLastSearchedQuery('');
        setHasSearched(false);
        setResults([]);
        setError(null);
        setSelectedUserId(null);
        setActionUserId(null);
        setIsSearching(false);
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange]
  );

  const handleSearchSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = searchQuery.trim();
    const cleaned = trimmed.replace(/^@/, '');
    if (!cleaned) {
      setResults([]);
      setHasSearched(false);
      setLastSearchedQuery('');
      setError(null);
      return;
    }

    setIsSearching(true);
    setError(null);
    setResults([]);
    setLastSearchedQuery(trimmed);

    const response = await searchUsersByQuery(trimmed, currentUser?.id, 15);
    setIsSearching(false);
    setHasSearched(true);

    if (response.error) {
      setError(response.error);
      setResults([]);
    } else {
      setResults(response.data);
    }
  };

  const handleCopyMyUserId = async () => {
    const idToCopy = currentProfile?.username
      ? `@${currentProfile.username}`
      : currentUser?.id || '';
    if (!idToCopy) return;
    try {
      await navigator.clipboard.writeText(idToCopy);
      setCopiedId(true);
      toast.success(`Copied your User ID (${idToCopy})`);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      toast.error('Could not copy User ID');
    }
  };

  const handleAction = async (targetUser: UserProfile) => {
    const relation: FriendshipRelationState =
      relationByUserId[targetUser.id] || 'none';

    if (relation === 'friends') {
      setSelectedUserId(targetUser.id);
      onSelectUser(targetUser);
      return;
    }

    if (relation === 'pending_incoming' && onConfirmFriendRequest) {
      setActionUserId(targetUser.id);
      await onConfirmFriendRequest(targetUser);
      setActionUserId(null);
      return;
    }

    if (relation === 'none' && onSendFriendRequest) {
      setActionUserId(targetUser.id);
      await onSendFriendRequest(targetUser);
      setActionUserId(null);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleDialogOpenChange}
      title="Find & Add Friend by User ID"
      description="1. Search User ID or @handle → 2. Add Friend → 3. Friend Confirms → Both can Converse & view Status/Story."
    >

      <div className="space-y-3.5">
        {/* Current User's Shareable User ID Pill */}
        {currentUser && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E5E0FA] bg-[#F7F5FF] px-3 py-2 text-xs dark:border-[#2C2846] dark:bg-[#1B182E]">
            <div className="min-w-0">
              <span className="text-[0.625rem] font-bold uppercase tracking-wider text-[#6D5CE7] dark:text-[#D9F99D]">
                Your Shareable User ID
              </span>
              <p className="truncate font-mono text-xs font-semibold text-[#1D1B2B] dark:text-white">
                @{currentProfile?.username || 'user'}{' '}
                <span className="text-[0.65625rem] font-normal text-[#7E7999] dark:text-[#9D98B5]">
                  ({currentUser.id.slice(0, 12)}…)
                </span>
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyMyUserId}
              className="h-7 shrink-0 gap-1 rounded-lg px-2.5 text-[0.6875rem] cursor-pointer"
            >
              {copiedId ? (
                <>
                  <Check className="h-3 w-3 text-emerald-500" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3 text-[#6D5CE7]" />
                  <span>Copy ID</span>
                </>
              )}
            </Button>
          </div>
        )}

        {/* Search Form — Exact Match Only (no live suggestions while typing) */}
        <form onSubmit={(e) => void handleSearchSubmit(e)} className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7E7999]" />
            <Input
              placeholder="Enter exact full User ID, @username, or full name..."
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setResults([]);
                setHasSearched(false);
                setError(null);
              }}
              className="pl-9 pr-3"
              autoFocus
            />
          </div>
          <Button
            type="submit"
            disabled={isSearching || !searchQuery.trim().replace(/^@/, '')}
            className="h-9 shrink-0 rounded-xl bg-[#6D5CE7] px-3.5 text-xs font-bold text-white hover:bg-[#5B4AD1] disabled:opacity-50 cursor-pointer"
          >
            {isSearching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              'Search'
            )}
          </Button>
        </form>

        {/* Error Display */}
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-xs text-red-600 dark:text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Results Container — Hidden suggestions until exact search is submitted */}
        <div className="max-h-72 overflow-y-auto divide-y divide-[#ECEAF7] rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] dark:divide-[#26243A] dark:border-[#26243A] dark:bg-[#151422]">
          {!hasSearched && !isSearching ? (
            <div className="flex flex-col items-center justify-center py-9 px-4 text-center">
              <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-[#EFEAFF] text-[#6D5CE7] dark:bg-[#25213D] dark:text-[#D9F99D]">
                <AtSign className="h-5 w-5" />
              </div>
              <p className="text-xs font-semibold text-[#1D1B2B] dark:text-white">
                Type exact full User ID, @username, or full name
              </p>
              <p className="mt-1 text-[0.6875rem] text-[#7E7999] dark:text-[#9D98B5]">
                Press Search (or Enter). No suggestions appear until an exact match is found.
              </p>
            </div>
          ) : isSearching ? (
            <div className="flex items-center justify-center gap-2 py-9 px-4 text-xs text-[#7E7999] dark:text-[#9D98B5]">
              <Loader2 className="h-4 w-4 animate-spin text-[#6D5CE7]" />
              <span>Searching exact match…</span>
            </div>
          ) : hasSearched && results.length === 0 && !error ? (
            <div className="flex flex-col items-center justify-center py-9 px-4 text-center">
              <p className="text-xs font-semibold text-[#1D1B2B] dark:text-white">
                No exact user found for &ldquo;{lastSearchedQuery}&rdquo;
              </p>
              <p className="mt-1 text-[0.6875rem] text-[#7E7999] dark:text-[#9D98B5]">
                Enter the complete, exact User ID, @username, or full display name.
              </p>
            </div>
          ) : (
            results.map((profile) => {
              const relation: FriendshipRelationState =
                relationByUserId[profile.id] || 'none';
              const isConfirmedFriend = relation === 'friends';
              const isBlockedByThem = relation === 'blocked_by_them';
              const isBlockedByMe = relation === 'blocked_by_me';
              const isSelectingThis =
                (isStartingConversation && selectedUserId === profile.id) ||
                actionUserId === profile.id;
              const liveStatus = isConfirmedFriend
                ? presenceMap[profile.id]?.status || 'offline'
                : 'offline';

              return (
                <div
                  key={profile.id}
                  className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-white dark:hover:bg-[#1C1A2E]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={isBlockedByThem ? null : profile.avatar_url}
                      fallbackText={profile.display_name || profile.username}
                      size="md"
                      status={liveStatus}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-[#1D1B2B] dark:text-white">
                          {profile.display_name}
                        </p>
                        {isConfirmedFriend && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[0.59375rem] font-bold text-emerald-700 dark:text-emerald-300">
                            <UserCheck className="h-2.5 w-2.5" />
                            <span>Friend</span>
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs font-medium text-[#6D5CE7] dark:text-[#C5BAFF]">
                        @{profile.username}
                      </p>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[0.65625rem] text-[#7E7999] dark:text-[#9D98B5]">
                        {isConfirmedFriend ? (
                          <>
                            <Sparkles className="h-2.5 w-2.5 text-[#6D5CE7]" />
                            <span>
                              {liveStatus === 'online'
                                ? 'Online now • Confirmed Friend'
                                : 'Confirmed Friend'}
                            </span>
                          </>
                        ) : isBlockedByThem ? (
                          <>
                            <Lock className="h-2.5 w-2.5 shrink-0 text-red-500" />
                            <span className="text-red-500 font-semibold">
                              This user has blocked you
                            </span>
                          </>
                        ) : isBlockedByMe ? (
                          <>
                            <Lock className="h-2.5 w-2.5 shrink-0 text-amber-500" />
                            <span className="text-amber-600 dark:text-amber-400 font-semibold">
                              Blocked by you
                            </span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-2.5 w-2.5 shrink-0 text-[#8D89A3]" />
                            <span>Status & Story hidden until friends</span>
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Step-by-Step Friend Flow Action Button */}
                  <div className="shrink-0">
                    {relation === 'none' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSelectingThis}
                        onClick={() => void handleAction(profile)}
                        className="h-8 gap-1.5 rounded-xl bg-[#6D5CE7] px-3 text-xs font-bold text-white hover:bg-[#5B4AD1] cursor-pointer"
                      >
                        {isSelectingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="h-3.5 w-3.5" />
                        )}
                        <span>Add Friend</span>
                      </Button>
                    )}

                    {relation === 'pending_outgoing' && (
                      <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[0.6875rem] font-bold text-amber-700 dark:text-amber-300">
                        <Clock className="h-3.5 w-3.5" />
                        <span>Request Sent</span>
                      </span>
                    )}

                    {relation === 'pending_incoming' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSelectingThis}
                        onClick={() => void handleAction(profile)}
                        className="h-8 gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        {isSelectingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5" />
                        )}
                        <span>Confirm Friend</span>
                      </Button>
                    )}

                    {relation === 'friends' && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isSelectingThis}
                        onClick={() => void handleAction(profile)}
                        className="h-8 gap-1.5 rounded-xl bg-[#1D1B2B] px-3 text-xs font-bold text-white hover:bg-[#2F2B46] dark:bg-[#D9F99D] dark:text-[#14141F] cursor-pointer"
                      >
                        {isSelectingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MessageSquare className="h-3.5 w-3.5" />
                        )}
                        <span>Message</span>
                      </Button>
                    )}

                    {(isBlockedByMe || isBlockedByThem) && (
                      <span className="inline-flex items-center gap-1 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[0.6875rem] font-bold text-red-600 dark:text-red-300">
                        <Lock className="h-3 w-3" />
                        <span>{isBlockedByMe ? 'Blocked' : 'Unavailable'}</span>
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Dialog>
  );
}
