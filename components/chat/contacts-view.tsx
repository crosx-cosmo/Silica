'use client';

import * as React from 'react';
import {
  Search,
  UserPlus,
  UserCheck,
  UserX,
  Clock,
  MessageSquare,
  Loader2,
  Users,
  ShieldCheck,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { fetchUserProfilesByIds } from '@/lib/services/user-service';
import { formatLastSeen } from '@/lib/services/presence-service';
import { ContactProfileModal } from '@/components/profile/contact-profile-modal';
import { useAuth } from '@/hooks/use-auth';
import { useUsersPresence } from '@/hooks/use-presence';
import type { UserProfile } from '@/types/database.types';
import type { ContactBlockStatus } from '@/types/chat.types';
import type {
  FriendshipRecord,
  FriendshipRelationState,
} from '@/lib/services/friend-service';

interface ContactsViewProps {
  onStartConversation: (user: UserProfile) => void;
  isStartingConversation?: boolean;
  friendIds?: Set<string>;
  blockedByMeIds?: Set<string>;
  incomingRequests?: FriendshipRecord[];
  outgoingRequests?: FriendshipRecord[];
  relationByUserId?: Record<string, FriendshipRelationState>;
  onOpenUserSearch?: () => void;
  onConfirmFriendRequest?: (targetUser: UserProfile) => Promise<void>;
  onDeclineOrCancelRequest?: (otherUserId: string) => Promise<void>;
  onBlockUser?: (targetUserId: string) => Promise<void> | void;
  onUnblockUser?: (targetUserId: string) => Promise<void> | void;
}

export function ContactsView({
  onStartConversation,
  isStartingConversation = false,
  friendIds = new Set(),
  blockedByMeIds = new Set(),
  incomingRequests = [],
  outgoingRequests = [],
  relationByUserId = {},
  onOpenUserSearch,
  onConfirmFriendRequest,
  onDeclineOrCancelRequest,
  onBlockUser,
  onUnblockUser,
}: ContactsViewProps) {
  const { user: currentUser } = useAuth();
  const [filterQuery, setFilterQuery] = React.useState('');
  const [profilesById, setProfilesById] = React.useState<Record<string, UserProfile>>({});
  const [isLoading, setIsLoading] = React.useState(false);
  const [activeUserId, setActiveUserId] = React.useState<string | null>(null);
  const [inspectedProfile, setInspectedProfile] = React.useState<UserProfile | null>(null);

  // Collect all UIDs we need to hydrate (confirmed friends + incoming requests + outgoing requests + blocked by me)
  const allRelevantUids = React.useMemo(() => {
    const set = new Set<string>();
    friendIds.forEach((id) => set.add(id));
    blockedByMeIds.forEach((id) => set.add(id));
    incomingRequests.forEach((r) => set.add(r.otherUserId));
    outgoingRequests.forEach((r) => set.add(r.otherUserId));
    return Array.from(set);
  }, [friendIds, blockedByMeIds, incomingRequests, outgoingRequests]);

  // STRICT FRIENDS-ONLY PRIVACY: Only subscribe to live online status for confirmed friends!
  const confirmedFriendUids = React.useMemo(() => Array.from(friendIds), [friendIds]);
  const blockedUids = React.useMemo(() => Array.from(blockedByMeIds), [blockedByMeIds]);
  const { presenceMap } = useUsersPresence(confirmedFriendUids);

  React.useEffect(() => {
    let cancelled = false;

    const loadProfiles = async () => {
      if (!currentUser || allRelevantUids.length === 0) {
        await Promise.resolve();
        if (cancelled) return;
        setProfilesById({});
        setIsLoading(false);
        return;
      }

      await Promise.resolve();
      if (cancelled) return;
      setIsLoading(true);

      const map = await fetchUserProfilesByIds(allRelevantUids);
      if (cancelled) return;
      setProfilesById(map);
      setIsLoading(false);
    };

    void loadProfiles();

    return () => {
      cancelled = true;
    };
  }, [currentUser, allRelevantUids]);

  const confirmedFriendProfiles = React.useMemo(() => {
    const q = filterQuery.trim().toLowerCase().replace(/^@/, '');
    return confirmedFriendUids
      .map((uid) => profilesById[uid])
      .filter((p): p is UserProfile => Boolean(p))
      .filter((p) => {
        if (!q) return true;
        return (
          p.display_name.toLowerCase().includes(q) ||
          p.username.toLowerCase().includes(q) ||
          p.id.toLowerCase().includes(q)
        );
      });
  }, [confirmedFriendUids, profilesById, filterQuery]);

  const blockedProfiles = React.useMemo(
    () =>
      blockedUids
        .map((uid) => profilesById[uid])
        .filter((p): p is UserProfile => Boolean(p)),
    [blockedUids, profilesById]
  );

  const incomingRequestProfiles = React.useMemo(
    () =>
      incomingRequests.map((req) => ({
        request: req,
        profile: profilesById[req.otherUserId] || null,
      })),
    [incomingRequests, profilesById]
  );

  const outgoingRequestProfiles = React.useMemo(
    () =>
      outgoingRequests
        .map((req) => ({
          request: req,
          profile: profilesById[req.otherUserId],
        }))
        .filter((item): item is { request: FriendshipRecord; profile: UserProfile } =>
          Boolean(item.profile)
        ),
    [outgoingRequests, profilesById]
  );

  const onlineFriendsCount = React.useMemo(() => {
    return confirmedFriendProfiles.filter(
      (c) => presenceMap[c.id]?.status === 'online'
    ).length;
  }, [confirmedFriendProfiles, presenceMap]);

  return (
    <div className="flex h-full flex-col bg-white dark:bg-[#151520]">
      {/* Header & Add Friend CTA */}
      <div className="p-3.5 border-b border-[#EEECF7] dark:border-[#242236] space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-[1.0625rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
              Friends & Requests
            </h2>
            <p className="text-[0.6875rem] text-[#7E7999] dark:text-[#9D98B5]">
              Only confirmed friends can see your Status, Story & Contacts
            </p>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={onOpenUserSearch}
            className="h-8 gap-1.5 rounded-xl bg-[#6D5CE7] px-3 text-xs font-bold text-white hover:bg-[#5A49D6] cursor-pointer"
          >
            <UserPlus className="h-3.5 w-3.5" />
            <span>Add Friend</span>
          </Button>
        </div>

        {/* Status Summary Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEAFF] px-2.5 py-0.5 text-[0.65625rem] font-bold text-[#5E4FD4] dark:bg-[#25213D] dark:text-[#D9F99D]">
            <Users className="h-3 w-3" />
            <span>{confirmedFriendProfiles.length} Friends</span>
          </span>

          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[0.65625rem] font-bold text-emerald-700 dark:text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>{onlineFriendsCount} Online</span>
          </span>

          {incomingRequests.length > 0 && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[0.65625rem] font-bold text-amber-700 dark:text-amber-300">
              <span>{incomingRequests.length} Pending Confirm</span>
            </span>
          )}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7E7999]" />
          <Input
            placeholder="Filter your confirmed friends..."
            value={filterQuery}
            onChange={(e) => setFilterQuery(e.target.value)}
            className="h-9 pl-8 text-xs"
          />
        </div>
      </div>

      {/* Main Scrollable Friends & Friend Requests List */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-4">
        {/* 1. Incoming Friend Requests (2nd Person Confirms Here) */}
        {incomingRequestProfiles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[0.65625rem] font-extrabold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Incoming Friend Requests ({incomingRequestProfiles.length})
              </span>
              <span className="text-[0.625rem] text-[#7E7999]">Confirm to start chat</span>
            </div>

            <div className="space-y-1.5">
              {incomingRequestProfiles.map(({ request, profile }) => {
                const targetUid = profile?.id || request.otherUserId;
                const isBusy = activeUserId === targetUid;
                if (!profile) {
                  if (isLoading) return null;
                  return (
                    <div
                      key={request.id}
                      className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-2.5 dark:border-amber-400/25 dark:bg-amber-500/10"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          fallbackText="?"
                          size="md"
                          status="offline"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-xs font-bold text-[#1D1B2B] dark:text-white">
                            Pending Friend Request
                          </p>
                          <p className="truncate text-[0.625rem] text-[#7E7999] dark:text-[#9D98B5]">
                            Profile unavailable &middot; {targetUid.slice(0, 8)}...
                          </p>
                        </div>
                      </div>

                      {onDeclineOrCancelRequest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setActiveUserId(targetUid);
                            await onDeclineOrCancelRequest(targetUid);
                            setActiveUserId(null);
                          }}
                          className="inline-flex h-8 items-center gap-1 rounded-xl border border-red-300/60 bg-white px-2.5 text-[0.6875rem] font-bold text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:bg-[#1C1A2E] dark:text-red-400 cursor-pointer shrink-0"
                          title="Remove Pending Friend Request"
                        >
                          {isBusy ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <UserX className="h-3.5 w-3.5" />
                          )}
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  );
                }

                return (
                  <div
                    key={profile.id}
                    className="flex items-center justify-between gap-2.5 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-2.5 dark:border-amber-400/25 dark:bg-amber-500/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={profile.avatar_url}
                        fallbackText={profile.display_name}
                        size="md"
                        status="offline"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#1D1B2B] dark:text-white">
                          {profile.display_name}
                        </p>
                        <p className="truncate text-[0.6875rem] font-semibold text-[#6D5CE7] dark:text-[#C5BAFF]">
                          @{profile.username}
                        </p>
                        <p className="text-[0.625rem] text-[#7E7999] dark:text-[#9D98B5]">
                          Wants to add you as a friend
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={async () => {
                          if (!onConfirmFriendRequest) return;
                          setActiveUserId(profile.id);
                          await onConfirmFriendRequest(profile);
                          setActiveUserId(null);
                        }}
                        className="h-8 gap-1 rounded-xl bg-emerald-600 px-2.5 text-[0.6875rem] font-bold text-white hover:bg-emerald-500 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <UserCheck className="h-3.5 w-3.5" />
                        )}
                        <span>Confirm</span>
                      </Button>

                      {onDeclineOrCancelRequest && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={async () => {
                            setActiveUserId(profile.id);
                            await onDeclineOrCancelRequest(profile.id);
                            setActiveUserId(null);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#E5E0FA] bg-white text-[#7E7999] hover:text-red-500 dark:border-[#2C2846] dark:bg-[#1C1A2E] cursor-pointer"
                          title="Decline Friend Request"
                        >
                          <UserX className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. Outgoing Pending Friend Requests */}
        {outgoingRequestProfiles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[0.65625rem] font-bold uppercase tracking-wider text-[#7E7999] dark:text-[#9D98B5]">
                Sent Requests • Waiting Confirmation ({outgoingRequestProfiles.length})
              </span>
            </div>

            <div className="space-y-1.5">
              {outgoingRequestProfiles.map(({ profile }) => (
                <div
                  key={profile.id}
                  className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] p-2.5 dark:border-[#252338] dark:bg-[#1A1928]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={profile.avatar_url}
                      fallbackText={profile.display_name}
                      size="sm"
                      status="offline"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-[#1D1B2B] dark:text-white">
                        {profile.display_name}
                      </p>
                      <p className="truncate text-[0.6875rem] text-[#6D5CE7] dark:text-[#C5BAFF]">
                        @{profile.username}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/10 px-2 py-1 text-[0.625rem] font-semibold text-amber-700 dark:text-amber-300">
                      <Clock className="h-3 w-3" />
                      <span>Pending</span>
                    </span>
                    {onDeclineOrCancelRequest && (
                      <button
                        type="button"
                        onClick={() => void onDeclineOrCancelRequest(profile.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-[#8D89A3] hover:text-red-500 cursor-pointer"
                        title="Cancel Friend Request"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. Confirmed Friends List */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-1.5">
            <span className="text-[0.65625rem] font-bold uppercase tracking-wider text-[#6D5CE7] dark:text-[#D9F99D]">
              My Confirmed Friends ({confirmedFriendProfiles.length})
            </span>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-2">
              <Loader2 className="h-5 w-5 animate-spin text-[#6D5CE7]" />
              <p className="text-xs text-[#7E7999]">Loading your confirmed friends...</p>
            </div>
          ) : confirmedFriendProfiles.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#DFDBF2] bg-[#FAF9FF] py-10 px-4 text-center dark:border-[#2B2840] dark:bg-[#181726]">
              <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-[#EFEAFF] text-[#6D5CE7] dark:bg-[#25213D] dark:text-[#D9F99D]">
                <Lock className="h-5 w-5" />
              </div>
              <p className="text-xs font-bold text-[#1D1B2B] dark:text-white">
                {filterQuery ? 'No matching friend found' : 'No confirmed friends yet'}
              </p>
              <p className="mt-1 max-w-[14.375rem] text-[0.6875rem] leading-relaxed text-[#7E7999] dark:text-[#9D98B5]">
                Search a person&apos;s User ID or @username, send a friend request, and once they confirm, you can chat and see each other&apos;s Status & Stories.
              </p>
              <Button
                type="button"
                size="sm"
                onClick={onOpenUserSearch}
                className="mt-3.5 h-8 gap-1.5 rounded-xl bg-[#6D5CE7] px-3.5 text-xs font-bold text-white hover:bg-[#5B4AD1] cursor-pointer"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span>Search User ID & Add Friend</span>
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[#F0EEF9] rounded-2xl border border-[#ECEAF7] bg-white dark:divide-[#232136] dark:border-[#252338] dark:bg-[#181726]">
              {confirmedFriendProfiles.map((contact) => {
                const isStartingThis =
                  isStartingConversation && activeUserId === contact.id;
                const livePresence = presenceMap[contact.id];
                const effectiveStatus = livePresence?.status || 'offline';
                const effectiveLastSeen =
                  livePresence?.lastSeenAtIso ||
                  contact.last_seen_at ||
                  contact.updated_at ||
                  contact.created_at;
                const hydratedContact: UserProfile = {
                  ...contact,
                  status: effectiveStatus,
                  last_seen_at: effectiveLastSeen,
                };

                return (
                  <div
                    key={contact.id}
                    className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-[#F8F7FF] dark:hover:bg-[#201E33]"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedProfile(hydratedContact);
                        }}
                        title={`View ${contact.display_name}'s profile & photo`}
                        className="inline-flex items-center justify-center leading-none shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95 cursor-pointer focus:outline-none"
                      >
                        <Avatar
                          src={contact.avatar_url}
                          fallbackText={contact.display_name || contact.username}
                          size="md"
                          status={effectiveStatus}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectedProfile(hydratedContact)}
                        className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                      >
                        <div className="flex items-center gap-1.5">
                          <p className="truncate text-sm font-bold text-[#1D1B2B] hover:text-[#6D5CE7] dark:text-white dark:hover:text-[#D9F99D]">
                            {contact.display_name}
                          </p>
                          <ShieldCheck
                            className="h-3.5 w-3.5 shrink-0 text-[#6D5CE7] dark:text-[#D9F99D]"
                            aria-label="Confirmed Friend"
                          />
                        </div>
                        <p className="truncate text-xs text-[#6D5CE7] dark:text-[#C5BAFF]">
                          @{contact.username}
                        </p>
                        <p className="truncate text-[0.65625rem] font-medium text-[#7E7999] dark:text-[#9D98B5]">
                          {effectiveStatus === 'online'
                            ? 'Online now'
                            : formatLastSeen(effectiveLastSeen)}
                          {contact.bio ? ` • ${contact.bio}` : ''}
                        </p>
                      </button>
                    </div>

                    <button
                      type="button"
                      disabled={isStartingConversation}
                      onClick={() => {
                        setActiveUserId(contact.id);
                        onStartConversation(hydratedContact);
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-[#EFEAFF] px-2.5 py-1.5 text-xs font-bold text-[#5E4FD4] hover:bg-[#E2D9FF] disabled:opacity-50 dark:bg-[#282442] dark:text-[#D9F99D] dark:hover:bg-[#332E54] shrink-0 cursor-pointer"
                    >
                      {isStartingThis ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <>
                          <MessageSquare className="h-3.5 w-3.5" />
                          <span>Chat</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 4. Blocked Contacts List (1-Click Unblock) */}
        {blockedProfiles.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1.5">
              <span className="text-[0.65625rem] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                Blocked Contacts ({blockedProfiles.length})
              </span>
              <span className="text-[0.625rem] text-[#7E7999]">Hidden from Story, DP & Status</span>
            </div>

            <div className="divide-y divide-[#F0EEF9] rounded-2xl border border-red-200/70 bg-red-50/40 dark:divide-[#2A202D] dark:border-red-900/40 dark:bg-red-950/15">
              {blockedProfiles.map((blockedUser) => {
                const isBusy = activeUserId === blockedUser.id;
                return (
                  <div
                    key={blockedUser.id}
                    className="flex w-full items-center justify-between gap-2.5 p-2.5 text-left"
                  >
                    <button
                      type="button"
                      onClick={() => setInspectedProfile(blockedUser)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer focus:outline-none"
                    >
                      <Avatar
                        src={blockedUser.avatar_url}
                        fallbackText={blockedUser.display_name || blockedUser.username}
                        size="sm"
                        status="offline"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#1D1B2B] dark:text-white">
                          {blockedUser.display_name}
                        </p>
                        <p className="truncate text-[0.6875rem] text-[#6D5CE7] dark:text-[#C5BAFF]">
                          @{blockedUser.username}
                        </p>
                      </div>
                    </button>

                    {onUnblockUser && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isBusy}
                        onClick={async () => {
                          setActiveUserId(blockedUser.id);
                          await onUnblockUser(blockedUser.id);
                          setActiveUserId(null);
                        }}
                        className="h-7 gap-1 rounded-xl bg-amber-600 px-2.5 text-[0.6875rem] font-bold text-white hover:bg-amber-500 cursor-pointer"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        <span>Unblock</span>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <ContactProfileModal
        open={inspectedProfile !== null}
        profile={inspectedProfile}
        blockStatus={
          (inspectedProfile
            ? relationByUserId[inspectedProfile.id] === 'blocked_by_me'
              ? 'blocked_by_me'
              : relationByUserId[inspectedProfile.id] === 'blocked_by_them'
              ? 'blocked_by_them'
              : 'none'
            : 'none') as ContactBlockStatus
        }
        onClose={() => setInspectedProfile(null)}
        onStartChat={(targetUser) => {
          setActiveUserId(targetUser.id);
          onStartConversation(targetUser);
        }}
        onBlockUser={
          onBlockUser && inspectedProfile
            ? () => onBlockUser(inspectedProfile.id)
            : undefined
        }
        onUnblockUser={
          onUnblockUser && inspectedProfile
            ? () => onUnblockUser(inspectedProfile.id)
            : undefined
        }
      />
    </div>
  );
}
