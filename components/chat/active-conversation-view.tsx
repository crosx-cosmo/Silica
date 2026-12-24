'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/hooks/use-auth';
import { useConversationMessages } from '@/hooks/use-conversation-messages';
import {
  MessageBubble,
  DateSeparator,
  SystemMessagePill,
  type SeenByUserEntry,
} from '@/components/chat/message-bubble';
import { MessageComposer, type MessageComposerHandle } from '@/components/chat/message-composer';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { MessageFeedSkeleton } from '@/components/ui/chat-skeletons';
import { formatLastSeen } from '@/lib/services/presence-service';
import {
  DISAPPEARING_TIMER_OPTIONS,
  formatDisappearingTimerLabel,
  normalizeDisappearingTimerSeconds,
} from '@/lib/services/conversation-service';
import dynamic from 'next/dynamic';
import {
  CHAT_THEME_PRESETS,
  useConversationChatTheme,
} from '@/lib/services/chat-theme-service';
import type { OnlineCallMode } from '@/components/chat/call/online-call-modal';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';
import {
  indexDecryptedConversationMessages,
  searchLocalDecryptedMessages,
} from '@/lib/services/local-search-index';
import {
  getOfflineQueue,
  removeOfflineMessage,
  subscribeOfflineQueue,
  type QueuedOfflineMessage,
} from '@/lib/services/offline-queue-service';
import {
  getScheduledMessages,
  scheduleMessageLocal,
  cancelScheduledMessage,
  subscribeScheduledMessages,
  type ScheduledMessageItem,
} from '@/lib/services/scheduled-messages-service';

const ConversationDetailsPanel = dynamic(
  () =>
    import('@/components/chat/conversation-details-panel').then(
      (m) => m.ConversationDetailsPanel
    ),
  { ssr: false }
);
const ContactProfileModal = dynamic(
  () => import('@/components/profile/contact-profile-modal').then((m) => m.ContactProfileModal),
  { ssr: false }
);
const ChatThemePickerModal = dynamic(
  () => import('@/components/chat/chat-theme-picker-modal').then((m) => m.ChatThemePickerModal),
  { ssr: false }
);
const ChatExportModal = dynamic(
  () => import('@/components/chat/chat-export-modal').then((m) => m.ChatExportModal),
  { ssr: false }
);
const ForwardMessageDialog = dynamic(
  () => import('@/components/chat/forward-message-dialog').then((m) => m.ForwardMessageDialog),
  { ssr: false }
);
const OnlineCallModal = dynamic(
  () => import('@/components/chat/call/online-call-modal').then((m) => m.OnlineCallModal),
  { ssr: false }
);
import { unlockCallAudioOutput } from '@/lib/services/call-service';
import type { ConversationSummary, ExtendedMessage } from '@/types/chat.types';
import type { DisappearingTimerSeconds, UserProfile } from '@/types/database.types';
import {
  Lock,
  ArrowLeft,
  KeyRound,
  ArrowDown,
  Loader2,
  AlertTriangle,
  Sparkles,
  RefreshCw,
  PanelRight,
  ImagePlus,
  Search,
  ChevronUp,
  ChevronDown,
  X,
  Pin,
  Volume2,
  VolumeX,
  Archive,
  ArchiveRestore,
  MoreVertical,
  Users,
  Phone,
  Video,
  Palette,
  Download,
  Timer,
  Check,
  Trash2,
  FolderOpen,
  Ban,
  Unlock,
  ShieldAlert,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';

interface ActiveConversationViewProps {
  conversation: ConversationSummary;
  conversations?: ConversationSummary[];
  onBack?: () => void;
  isMobile?: boolean;
  onStartNewChat?: () => void;
  onTogglePin?: (nextPinned: boolean) => void;
  onToggleMute?: (nextMuted: boolean) => void;
  onToggleArchive?: (nextArchived: boolean) => void;
  onBlockUser?: (targetUserId: string) => Promise<void>;
  onUnblockUser?: (targetUserId: string) => Promise<void>;
  onRemoveFriend?: (targetUserId: string) => Promise<void>;
  onDeleteConversation?: (conversationId: string) => Promise<void>;
  onUpdateDisappearingTimer?: (
    conversationId: string,
    timerSeconds: DisappearingTimerSeconds
  ) => Promise<boolean>;
  onUpdateGroup?: (
    conversationId: string,
    updates: { title?: string; description?: string; avatarUrl?: string }
  ) => Promise<boolean>;
  onAddGroupMembers?: (
    conversationId: string,
    newMemberIds: string[]
  ) => Promise<boolean>;
  onRemoveGroupMember?: (
    conversationId: string,
    targetUserId: string
  ) => Promise<boolean>;
  onLeaveGroup?: (conversationId: string) => Promise<boolean>;
  onPinMessage?: (message: ExtendedMessage | null) => Promise<void>;
  onUpdateGroupPrivacy?: (
    conversationId: string,
    settings: { onlyAdminsCanMessage?: boolean; onlyAdminsCanEditInfo?: boolean }
  ) => Promise<boolean>;
  onDeleteGroup?: (conversationId: string) => Promise<boolean>;
  onJoinGroupByInvite?: (inviteCodeOrLink: string) => Promise<boolean>;
}

export const ActiveConversationView = React.memo(function ActiveConversationView({
  conversation,
  conversations = [],
  onBack,
  isMobile = false,
  onStartNewChat,
  onTogglePin,
  onToggleMute,
  onToggleArchive,
  onBlockUser,
  onUnblockUser,
  onRemoveFriend,
  onDeleteConversation,
  onUpdateDisappearingTimer,
  onUpdateGroup,
  onAddGroupMembers,
  onRemoveGroupMember,
  onLeaveGroup,
  onPinMessage,
  onUpdateGroupPrivacy,
  onDeleteGroup,
  onJoinGroupByInvite,
}: ActiveConversationViewProps) {
  const { user, profile, isAdmin } = useAuth();
  const currentUserId = user?.id || null;
  const isGroup = conversation.type === 'group';
  const isGroupAdmin =
    Boolean(currentUserId) &&
    ((conversation.admin_ids || []).includes(currentUserId || '') ||
      conversation.created_by === currentUserId ||
      Boolean(isAdmin));
  const isOnlyAdminsCanMessageLocked =
    isGroup && Boolean(conversation.only_admins_can_message) && !isGroupAdmin;
  const otherUser = conversation.other_participant;
  const blockStatus = !isGroup ? conversation.block_status || 'none' : 'none';
  const isBlockedByThem = blockStatus === 'blocked_by_them';
  const isBlockedByMe = blockStatus === 'blocked_by_me';
  const isAnyBlocked = isBlockedByThem || isBlockedByMe;
  const displayName = conversation.title || otherUser?.display_name || 'Private Chat';
  const handle = !isGroup && otherUser?.username ? `@${otherUser.username}` : '';
  const status = isAnyBlocked ? 'offline' : otherUser?.status || 'offline';
  const presenceLabel = isBlockedByThem
    ? 'Presence & status hidden'
    : isBlockedByMe
    ? 'Blocked by you • Status paused'
    : status === 'online'
    ? 'Active now'
    : status === 'away'
    ? 'Away'
    : formatLastSeen(otherUser?.last_seen_at);
  const effectiveHeaderAvatarUrl = isBlockedByThem
    ? null
    : conversation.avatar_url || otherUser?.avatar_url;

  const groupMemberCount =
    conversation.participants?.length || conversation.participant_profiles?.length || 2;
  const groupOnlineCount = React.useMemo(() => {
    if (!isGroup) return 0;
    const profiles = conversation.participant_profiles || [];
    return profiles.filter((p) => p.id === currentUserId || p.status === 'online').length;
  }, [isGroup, conversation.participant_profiles, currentUserId]);

  const participantProfilesMap = React.useMemo(() => {
    const map: Record<string, typeof profile> = {};
    if (profile) map[profile.id] = profile;
    if (otherUser) {
      map[otherUser.id] = isBlockedByThem
        ? { ...otherUser, avatar_url: null, status: 'offline' }
        : otherUser;
    }
    (conversation.participant_profiles || []).forEach((p) => {
      if (p?.id) {
        map[p.id] =
          isBlockedByThem && otherUser && p.id === otherUser.id
            ? { ...p, avatar_url: null, status: 'offline' }
            : p;
      }
    });
    return map;
  }, [profile, otherUser, conversation.participant_profiles, isBlockedByThem]);

  const [isThemePickerOpen, setIsThemePickerOpen] = React.useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false);
  const [forwardingMessage, setForwardingMessage] = React.useState<ExtendedMessage | null>(null);
  const [activeCallMode, setActiveCallMode] = React.useState<OnlineCallMode | null>(null);
  const [inspectedProfile, setInspectedProfile] = React.useState<UserProfile | null>(null);
  const [showScrollBottom, setShowScrollBottom] = React.useState(false);
  const [showDetailsPanel, setShowDetailsPanel] = React.useState(true);
  const [mobileDetailsOpen, setMobileDetailsOpen] = React.useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = React.useState(false);
  const [showActionsMenu, setShowActionsMenu] = React.useState(false);
  const [showTimerMenu, setShowTimerMenu] = React.useState(false);
  const [isSavingTimer, setIsSavingTimer] = React.useState(false);
  const [actionsMenuCoords, setActionsMenuCoords] = React.useState<{ top: number; right: number }>({
    top: 64,
    right: 16,
  });
  const [timerMenuCoords, setTimerMenuCoords] = React.useState<{ top: number; right: number }>({
    top: 64,
    right: 56,
  });
  const actionsMenuRef = React.useRef<HTMLDivElement>(null);
  const actionsPopoverRef = React.useRef<HTMLDivElement>(null);
  const timerMenuRef = React.useRef<HTMLDivElement>(null);
  const timerPopoverRef = React.useRef<HTMLDivElement>(null);

  const activeDisappearingTimer = normalizeDisappearingTimerSeconds(
    conversation.disappearing_timer_seconds
  );
  const activeDisappearingOpt = React.useMemo(
    () =>
      DISAPPEARING_TIMER_OPTIONS.find((o) => o.seconds === activeDisappearingTimer) ||
      DISAPPEARING_TIMER_OPTIONS[0],
    [activeDisappearingTimer]
  );

  const activeChatTheme = useConversationChatTheme(conversation.id);
  const activePresetMeta = React.useMemo(
    () =>
      CHAT_THEME_PRESETS.find((p) => p.id === activeChatTheme.presetId) ||
      CHAT_THEME_PRESETS[0],
    [activeChatTheme.presetId]
  );

  // In-chat search state scoped to conversation.id so switching chats resets cleanly
  const [searchState, setSearchState] = React.useState<{
    conversationId: string | null;
    open: boolean;
    query: string;
    matchIndex: number;
  }>({ conversationId: null, open: false, query: '', matchIndex: 0 });
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  const isSearchOpen =
    searchState.conversationId === conversation.id && searchState.open;
  const searchQuery =
    searchState.conversationId === conversation.id ? searchState.query : '';
  const rawMatchIndex =
    searchState.conversationId === conversation.id ? searchState.matchIndex : 0;

  const dragDepthRef = React.useRef(0);
  const composerRef = React.useRef<MessageComposerHandle>(null);

  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const bottomAnchorRef = React.useRef<HTMLDivElement>(null);
  const isUserScrolledUpRef = React.useRef(false);

  const {
    messages,
    allMessages,
    isLoading,
    isLoadingMore,
    hasMore,
    error,
    migrationNeeded,
    replyingTo,
    setReplyingTo,
    editingMessageId,
    setEditingMessageId,
    otherParticipantLastReadAt,
    isOtherTyping,
    typingUserNames,
    typingUserProfiles,
    notifyTyping,
    clearTyping,
    markVisibleMessagesAsRead,
    loadOlderMessages,
    ensureMessageLoaded,
    sendMessage,
    editMessage,
    deleteMessage,
    deleteMessageForMe,
    toggleReaction,
    toggleStarMessage,
    clearChat,
    retryMessage,
  } = useConversationMessages({
    conversationId: conversation.id,
    currentUserId: user?.id || null,
    currentUserProfile: profile,
    otherParticipant: otherUser,
    conversationParticipants: conversation.participants,
    participantProfiles: conversation.participant_profiles,
    disappearingTimerSeconds: activeDisappearingTimer,
  });

  // Maintain RAM-only local decrypted search index for instant encrypted history lookup
  React.useEffect(() => {
    if (!conversation.id || allMessages.length === 0) return;
    indexDecryptedConversationMessages(conversation.id, allMessages);
  }, [conversation.id, allMessages]);

  // Subscribe to offline message queue & scheduled silent messages scoped to current chat
  const [offlineItems, setOfflineItems] = React.useState<QueuedOfflineMessage[]>([]);
  const [scheduledItems, setScheduledItems] = React.useState<ScheduledMessageItem[]>([]);
  const [isRetryingOffline, setIsRetryingOffline] = React.useState(false);

  React.useEffect(() => {
    if (!user?.id) {
      setOfflineItems([]);
      setScheduledItems([]);
      return;
    }
    const syncOffline = () => {
      setOfflineItems(
        getOfflineQueue(user.id).filter((q) => q.conversationId === conversation.id)
      );
    };
    const syncSched = () => {
      setScheduledItems(
        getScheduledMessages(user.id).filter((s) => s.conversationId === conversation.id)
      );
    };
    syncOffline();
    syncSched();
    const unsubOff = subscribeOfflineQueue(syncOffline);
    const unsubSched = subscribeScheduledMessages(syncSched);
    return () => {
      unsubOff();
      unsubSched();
    };
  }, [user?.id, conversation.id]);

  const handleRetryOfflineQueue = React.useCallback(async () => {
    if (!user?.id || offlineItems.length === 0 || isRetryingOffline) return;
    setIsRetryingOffline(true);
    let sentCount = 0;
    try {
      for (const item of offlineItems) {
        const res = await sendMessage(
          item.content,
          item.replyToMessageId || null,
          undefined,
          { isSilent: item.isSilent }
        );
        if (res.success && !res.queuedOffline) {
          removeOfflineMessage(user.id, item.id);
          sentCount += 1;
        }
      }
      if (sentCount > 0) {
        toast.success(`Sent ${sentCount} queued offline message${sentCount > 1 ? 's' : ''}!`);
      } else {
        toast.error('Still offline — will auto-retry when connected.');
      }
    } finally {
      setIsRetryingOffline(false);
    }
  }, [user?.id, offlineItems, isRetryingOffline, sendMessage]);

  const typingDisplayText = React.useMemo(() => {
    if (typingUserNames.length === 0) return '';
    if (!isGroup) return `${displayName} is composing a message`;
    if (typingUserNames.length === 1) return `${typingUserNames[0]} is composing a message`;
    if (typingUserNames.length === 2) {
      return `${typingUserNames[0]} & ${typingUserNames[1]} are composing`;
    }
    return `${typingUserNames.length} members are composing`;
  }, [typingUserNames, isGroup, displayName]);

  // Close header actions & disappearing timer popovers on outside click
  React.useEffect(() => {
    if (!showActionsMenu && !showTimerMenu) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        showActionsMenu &&
        actionsMenuRef.current &&
        !actionsMenuRef.current.contains(target) &&
        (!actionsPopoverRef.current || !actionsPopoverRef.current.contains(target))
      ) {
        setShowActionsMenu(false);
      }
      if (
        showTimerMenu &&
        timerMenuRef.current &&
        !timerMenuRef.current.contains(target) &&
        (!timerPopoverRef.current || !timerPopoverRef.current.contains(target))
      ) {
        setShowTimerMenu(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [showActionsMenu, showTimerMenu]);

  // Ctrl+F / Cmd+F opens in-chat search
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchState((prev) => ({
          conversationId: conversation.id,
          open: true,
          query: prev.conversationId === conversation.id ? prev.query : '',
          matchIndex: 0,
        }));
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [conversation.id]);

  const trimmedSearchQuery = searchQuery.trim();

  // Compute matching message IDs across the entire thread (newest match first)
  const searchMatchIds = React.useMemo(() => {
    if (!isSearchOpen || !trimmedSearchQuery) return [] as string[];
    const lower = trimmedSearchQuery.toLowerCase();
    const hits: string[] = [];
    for (let i = allMessages.length - 1; i >= 0; i--) {
      const m = allMessages[i];
      if (m.deleted_at) continue;
      const content = m.content;
      if (content && content.toLowerCase().includes(lower)) {
        hits.push(m.id);
        continue;
      }
      const attachments = m.attachments;
      if (attachments) {
        for (let j = 0; j < attachments.length; j++) {
          if (attachments[j].file_name.toLowerCase().includes(lower)) {
            hits.push(m.id);
            break;
          }
        }
      }
    }
    return hits;
  }, [isSearchOpen, trimmedSearchQuery, allMessages]);

  const activeSearchIndex =
    searchMatchIds.length > 0
      ? Math.min(rawMatchIndex, searchMatchIds.length - 1)
      : 0;
  const activeSearchMatchId =
    searchMatchIds.length > 0 ? searchMatchIds[activeSearchIndex] : null;

  // Enforce reciprocal Read Receipts privacy setting (both current user and 1:1 partner must have read receipts enabled)
  const effectiveReadReceiptsEnabled = React.useMemo(() => {
    const myEnabled = profile?.read_receipts_enabled !== false;
    const partnerEnabled = isGroup ? true : otherUser?.read_receipts_enabled !== false;
    return myEnabled && partnerEnabled;
  }, [profile?.read_receipts_enabled, isGroup, otherUser?.read_receipts_enabled]);

  // Identify the latest outgoing message viewed by the recipient for the subtle "Seen" cue
  const latestReadOutgoingMessageId = React.useMemo(() => {
    if (!currentUserId || !effectiveReadReceiptsEnabled) return null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.sender_id !== currentUserId || m.status === 'sending' || m.status === 'error') continue;
      const isRead =
        Boolean(m.read_at) ||
        Boolean(
          otherParticipantLastReadAt &&
            new Date(otherParticipantLastReadAt).getTime() >= new Date(m.created_at).getTime()
        );
      if (isRead) return m.id;
    }
    return null;
  }, [messages, currentUserId, otherParticipantLastReadAt, effectiveReadReceiptsEnabled]);

  // Observe individual unread incoming messages in the viewport and mark them read in Firestore
  const unreadIncomingKey = React.useMemo(() => {
    if (!currentUserId) return '';
    return messages
      .filter((m) => m.sender_id !== currentUserId && !m.deleted_at && !m.read_at && !m.id.startsWith('temp_'))
      .map((m) => m.id)
      .join(',');
  }, [messages, currentUserId]);

  React.useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || !unreadIncomingKey) return;

    const currentlyVisible = new Set<string>();

    const flushVisibleIfTabActive = () => {
      if (document.visibilityState !== 'visible') return;
      if (currentlyVisible.size > 0) {
        markVisibleMessagesAsRead(Array.from(currentlyVisible));
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const newlyVisible: string[] = [];
        for (const entry of entries) {
          const msgId = (entry.target as HTMLElement).dataset.messageId;
          if (!msgId) continue;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.35) {
            currentlyVisible.add(msgId);
            newlyVisible.push(msgId);
          } else {
            currentlyVisible.delete(msgId);
          }
        }
        if (newlyVisible.length > 0 && document.visibilityState === 'visible') {
          markVisibleMessagesAsRead(newlyVisible);
        }
      },
      {
        root: container,
        threshold: [0.35, 0.75],
      }
    );

    const nodes = container.querySelectorAll<HTMLElement>('[data-unread-incoming="true"]');
    nodes.forEach((node) => observer.observe(node));

    const handleVisibilityOrFocus = () => {
      flushVisibleIfTabActive();
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [unreadIncomingKey, markVisibleMessagesAsRead]);

  // Drag-and-drop handlers for effortless image & media sharing
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer?.types?.includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);

    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length > 0) {
      composerRef.current?.stageFiles(files);
    }
  };

  const hasInitialScrolledForConvRef = React.useRef<string | null>(null);
  const feedContentRef = React.useRef<HTMLDivElement | null>(null);
  const initialPinActiveRef = React.useRef<boolean>(false);
  const initialPinTimerRef = React.useRef<number | null>(null);
  const pendingPrependScrollRef = React.useRef<{
    convId: string;
    prevScrollHeight: number;
    prevScrollTop: number;
  } | null>(null);
  const lastLoadMoreAtRef = React.useRef<number>(0);
  const prevMessagesCountForConvRef = React.useRef<{ convId: string; count: number }>({
    convId: '',
    count: 0,
  });

  const scrollToBottom = React.useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = scrollContainerRef.current;
    if (behavior === 'instant' || behavior === 'auto') {
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
      return;
    }
    if (bottomAnchorRef.current) {
      bottomAnchorRef.current.scrollIntoView({ behavior });
    } else if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, []);

  const scrollToMessageElement = React.useCallback(
    (messageId: string, flashHighlight = true) => {
      const exists = ensureMessageLoaded(messageId);
      if (!exists) {
        toast.info('Referenced message is no longer available.');
        return;
      }

      const tryScroll = (attemptsLeft: number) => {
        const el = document.getElementById(`msg-${messageId}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (flashHighlight) {
            el.classList.add(
              'ring-2',
              'ring-[#8B78F5]',
              'bg-[#F1EEFF]/70',
              'rounded-2xl',
              'transition-all'
            );
            setTimeout(() => {
              el.classList.remove(
                'ring-2',
                'ring-[#8B78F5]',
                'bg-[#F1EEFF]/70',
                'rounded-2xl'
              );
            }, 1500);
          }
        } else if (attemptsLeft > 0) {
          window.setTimeout(() => tryScroll(attemptsLeft - 1), 45);
        }
      };

      requestAnimationFrame(() => tryScroll(6));
    },
    [ensureMessageLoaded]
  );

  const handleJumpToMessage = React.useCallback(
    (messageId: string) => {
      scrollToMessageElement(messageId, true);
    },
    [scrollToMessageElement]
  );

  const handleStepSearchMatch = React.useCallback(
    (delta: number) => {
      if (searchMatchIds.length === 0) return;
      const nextIdx =
        (activeSearchIndex + delta + searchMatchIds.length) % searchMatchIds.length;
      setSearchState({
        conversationId: conversation.id,
        open: true,
        query: searchQuery,
        matchIndex: nextIdx,
      });
      const targetId = searchMatchIds[nextIdx];
      if (targetId) {
        scrollToMessageElement(targetId, false);
      }
    },
    [
      searchMatchIds,
      activeSearchIndex,
      conversation.id,
      searchQuery,
      scrollToMessageElement,
    ]
  );

  const handleToggleSearch = () => {
    const nextOpen = !isSearchOpen;
    setSearchState({
      conversationId: conversation.id,
      open: nextOpen,
      query: nextOpen ? searchQuery : '',
      matchIndex: 0,
    });
    if (nextOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  };

  // Synchronously position at the LAST message before browser paint whenever a conversation opens
  // (zero scroll-from-top animation, zero stuck drop-down) and keep pinned as media expands during initial settle.
  React.useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    // Restore exact scroll offset when older messages are prepended above the viewport
    const pendingPrepend = pendingPrependScrollRef.current;
    if (pendingPrepend && pendingPrepend.convId === conversation.id) {
      const delta = container.scrollHeight - pendingPrepend.prevScrollHeight;
      if (delta > 0) {
        container.scrollTop = Math.max(0, pendingPrepend.prevScrollTop + delta);
        pendingPrependScrollRef.current = null;
        return;
      }
    }

    if (hasInitialScrolledForConvRef.current !== conversation.id) {
      isUserScrolledUpRef.current = false;
      setShowScrollBottom(false);
      initialPinActiveRef.current = true;
      container.scrollTop = container.scrollHeight;

      if (!isLoading) {
        hasInitialScrolledForConvRef.current = conversation.id;
        prevMessagesCountForConvRef.current = {
          convId: conversation.id,
          count: messages.length,
        };
        if (initialPinTimerRef.current !== null) {
          window.clearTimeout(initialPinTimerRef.current);
        }
        initialPinTimerRef.current = window.setTimeout(() => {
          initialPinActiveRef.current = false;
          initialPinTimerRef.current = null;
        }, 1800);
        container.scrollTop = container.scrollHeight;
      }
    }
  }, [conversation.id, isLoading, messages.length]);

  // Keep bottom anchored whenever images, avatars, or decrypted text resize the feed during initial open
  React.useEffect(() => {
    const contentEl = feedContentRef.current;
    const container = scrollContainerRef.current;
    if (!contentEl || !container || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver(() => {
      if (pendingPrependScrollRef.current) return;
      if (initialPinActiveRef.current && !isUserScrolledUpRef.current) {
        container.scrollTop = container.scrollHeight;
      }
    });
    ro.observe(contentEl);
    return () => {
      ro.disconnect();
    };
  }, [conversation.id]);

  // Clean up initial pin timer on unmount
  React.useEffect(() => {
    return () => {
      if (initialPinTimerRef.current !== null) {
        window.clearTimeout(initialPinTimerRef.current);
        initialPinTimerRef.current = null;
      }
    };
  }, []);

  // Scroll to bottom when NEW messages arrive or typing starts in an already-open conversation
  React.useEffect(() => {
    if (isLoading || hasInitialScrolledForConvRef.current !== conversation.id) return;
    if (pendingPrependScrollRef.current) return;

    const prevCount =
      prevMessagesCountForConvRef.current.convId === conversation.id
        ? prevMessagesCountForConvRef.current.count
        : 0;
    prevMessagesCountForConvRef.current = {
      convId: conversation.id,
      count: messages.length,
    };

    if ((messages.length > prevCount || isOtherTyping) && !isUserScrolledUpRef.current && !isSearchOpen) {
      scrollToBottom(initialPinActiveRef.current ? 'instant' : 'smooth');
    }
  }, [conversation.id, isLoading, messages.length, isOtherTyping, isSearchOpen, scrollToBottom]);

  const scrollRafRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const triggerLoadOlder = React.useCallback(async () => {
    const container = scrollContainerRef.current;
    if (!container || !hasMore || isLoadingMore) return;
    lastLoadMoreAtRef.current = Date.now();
    pendingPrependScrollRef.current = {
      convId: conversation.id,
      prevScrollHeight: container.scrollHeight,
      prevScrollTop: container.scrollTop,
    };
    const count = await loadOlderMessages();
    if (count === 0) {
      pendingPrependScrollRef.current = null;
    }
  }, [conversation.id, hasMore, isLoadingMore, loadOlderMessages]);

  const handleScroll = React.useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const container = scrollContainerRef.current;
      if (!container) return;

      const { scrollTop, scrollHeight, clientHeight } = container;
      const distanceFromBottom = scrollHeight - scrollTop - clientHeight;

      const isScrolledUp = distanceFromBottom > 150;
      if (isScrolledUp) {
        initialPinActiveRef.current = false;
      }
      if (isUserScrolledUpRef.current !== isScrolledUp) {
        isUserScrolledUpRef.current = isScrolledUp;
        setShowScrollBottom(isScrolledUp);
      }

      if (
        scrollTop < 120 &&
        hasMore &&
        !isLoadingMore &&
        !initialPinActiveRef.current &&
        scrollHeight > clientHeight + 40 &&
        Date.now() - lastLoadMoreAtRef.current > 350
      ) {
        void triggerLoadOlder();
      }
    });
  }, [hasMore, isLoadingMore, triggerLoadOlder]);

  const handleReplyMessage = React.useCallback(
    (targetMsg: ExtendedMessage) => {
      setReplyingTo(targetMsg);
    },
    [setReplyingTo]
  );

  const handleStartEditMessage = React.useCallback(
    (msgId: string) => {
      setEditingMessageId(msgId);
    },
    [setEditingMessageId]
  );

  const handleCancelEditMessage = React.useCallback(() => {
    setEditingMessageId(null);
  }, [setEditingMessageId]);

  const handleSaveEditMessage = React.useCallback(
    async (msgId: string, newText: string) => {
      const res = await editMessage(msgId, newText);
      return res.success;
    },
    [editMessage]
  );

  const handleDeleteMessage = React.useCallback(
    async (msgId: string) => {
      const res = await deleteMessage(msgId);
      return res.success;
    },
    [deleteMessage]
  );

  const handleDeleteMessageForMe = React.useCallback(
    async (msgId: string) => {
      const res = await deleteMessageForMe(msgId);
      return res.success;
    },
    [deleteMessageForMe]
  );

  const handleForwardMessage = React.useCallback(
    (targetMsg: ExtendedMessage) => {
      setForwardingMessage(targetMsg);
    },
    []
  );

  const handleToggleMessageReaction = React.useCallback(
    (msgId: string, emoji: string) => {
      void toggleReaction(msgId, emoji);
    },
    [toggleReaction]
  );

  const handleToggleStarMessage = React.useCallback(
    async (msgId: string) => {
      const res = await toggleStarMessage(msgId);
      if (res.success) {
        toast.success(res.starred ? 'Message starred ⭐' : 'Removed from Starred');
      }
    },
    [toggleStarMessage]
  );

  const handleTogglePinMessage = React.useCallback(
    (targetMsg: ExtendedMessage) => {
      if (!onPinMessage) return;
      const isAlreadyPinned = conversation.pinned_message_id === targetMsg.id;
      void onPinMessage(isAlreadyPinned ? null : targetMsg);
    },
    [onPinMessage, conversation.pinned_message_id]
  );

  const handleClearChat = React.useCallback(async (): Promise<boolean> => {
    const res = await clearChat();
    if (res.success) {
      toast.success('Chat history cleared for you');
      return true;
    } else {
      toast.error('Could not clear chat history.');
      return false;
    }
  }, [clearChat]);

  const feedRenderItems = React.useMemo(() => {
    return messages.map((msg, index) => {
      const isCurrentUser = msg.sender_id === currentUserId;
      const prevMsg = messages[index - 1];
      const showDate =
        !prevMsg ||
        new Date(msg.created_at).toDateString() !==
          new Date(prevMsg.created_at).toDateString();

      const resolvedSenderProfile =
        participantProfilesMap[msg.sender_id] ||
        msg.sender_profile ||
        (isCurrentUser ? profile : otherUser);

      // Compute who has seen this message across 1:1 and group participants
      const seenByMap = new Map<string, SeenByUserEntry>();
      const msgCreatedMs = new Date(msg.created_at).getTime();

      if (msg.read_by && msg.read_by !== msg.sender_id) {
        const readerProfile = participantProfilesMap[msg.read_by];
        if (readerProfile) {
          seenByMap.set(readerProfile.id, {
            id: readerProfile.id,
            displayName: readerProfile.display_name,
            username: readerProfile.username,
            avatarUrl: readerProfile.avatar_url,
            seenAt: msg.read_at || null,
          });
        }
      }

      if (!isGroup && otherUser && otherUser.id !== msg.sender_id) {
        const otherReadMs = otherParticipantLastReadAt
          ? new Date(otherParticipantLastReadAt).getTime()
          : NaN;
        if (
          msg.read_at ||
          (!Number.isNaN(otherReadMs) &&
            !Number.isNaN(msgCreatedMs) &&
            otherReadMs >= msgCreatedMs)
        ) {
          seenByMap.set(otherUser.id, {
            id: otherUser.id,
            displayName: otherUser.display_name,
            username: otherUser.username,
            avatarUrl: isBlockedByThem ? null : otherUser.avatar_url,
            seenAt: msg.read_at || otherParticipantLastReadAt || null,
          });
        }
      }

      if (isGroup && otherParticipantLastReadAt && !Number.isNaN(msgCreatedMs)) {
        const latestGroupReadMs = new Date(otherParticipantLastReadAt).getTime();
        if (!Number.isNaN(latestGroupReadMs) && latestGroupReadMs >= msgCreatedMs) {
          (conversation.participant_profiles || []).forEach((p) => {
            if (!p?.id || p.id === msg.sender_id || seenByMap.has(p.id)) return;
            if (msg.read_by === p.id || msg.read_at) {
              seenByMap.set(p.id, {
                id: p.id,
                displayName: p.display_name,
                username: p.username,
                avatarUrl: p.avatar_url,
                seenAt: msg.read_at || otherParticipantLastReadAt,
              });
            }
          });
        }
      }

      return {
        key: msg.id || msg.client_id || String(index),
        msg,
        showDate,
        isCurrentUser,
        resolvedSenderProfile,
        otherParticipantName: resolvedSenderProfile?.display_name || displayName,
        seenByUsers: Array.from(seenByMap.values()),
      };
    });
  }, [
    messages,
    currentUserId,
    participantProfilesMap,
    profile,
    otherUser,
    displayName,
    isGroup,
    otherParticipantLastReadAt,
    isBlockedByThem,
    conversation.participant_profiles,
  ]);

  const handleQuickPrompt = async (text: string) => {
    await sendMessage(text);
  };

  const handleToggleDetails = () => {
    if (window.innerWidth < 1280) {
      setMobileDetailsOpen((prev) => !prev);
    } else {
      setShowDetailsPanel((prev) => !prev);
    }
  };

  return (
    <div className="relative flex h-full w-full min-w-0 max-w-full gap-3 overflow-hidden">
      {/* Column 3: Active Chat Card (GPU-composited entrance keyed by conversation.id) */}
      <motion.div
        key={conversation.id}
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className="relative flex h-full flex-1 min-w-0 max-w-full flex-col overflow-hidden rounded-2xl border border-[#ECEAF7] bg-white shadow-xs dark:border-[#242236] dark:bg-[#13131D]"
      >
        {/* Drag-and-Drop Image & File Sharing Overlay */}
        {isDraggingFiles && (
          <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-[#231F3A]/80 backdrop-blur-xs p-6 animate-in fade-in duration-150">
            <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-[#D9F99D]/80 bg-[#1B182D]/90 px-8 py-7 text-center shadow-2xl">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D9F99D]/15 text-[#D9F99D]">
                <ImagePlus className="h-6 w-6" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Drop images or files to share</p>
                <p className="mt-1 text-xs text-[#BEB8D8]">
                  Stored in private cloud storage for this protected conversation
                </p>
              </div>
            </div>
          </div>
        )}
        {/* 1. Signature Pastel Lavender-Orchid / Reading Parchment / Obsidian Dark Chat Header */}
        <div className="flex h-[4rem] items-center justify-between gap-[0.375rem] sm:gap-[0.5rem] bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E2C0FA] px-[0.625rem] sm:px-[1rem] shrink-0 z-10 border-b border-[#EDE6FA] dark:from-[#1B1A2B] dark:via-[#241F3B] dark:to-[#32214A] dark:border-white/8 reading:from-[#FBF6EC] reading:via-[#F3E6CE] reading:to-[#E6D1AE] reading:border-[#DECBB0]">
          <div className="flex flex-1 items-center gap-[0.5rem] sm:gap-[0.75rem] min-w-0 overflow-hidden">
            {isMobile && onBack && (
              <button
                type="button"
                onClick={onBack}
                aria-label="Back to conversations"
                className="flex h-[2rem] w-[2rem] items-center justify-center rounded-full bg-[#242235] text-white hover:bg-[#35324D] shrink-0 transition-colors cursor-pointer"
              >
                <ArrowLeft className="h-[1rem] w-[1rem]" />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (!isGroup && otherUser) {
                  setInspectedProfile(otherUser);
                } else {
                  handleToggleDetails();
                }
              }}
              title={
                !isGroup
                  ? `View ${displayName}'s profile & full-screen DP`
                  : 'View group details'
              }
              className="inline-flex aspect-square items-center justify-center leading-none rounded-full p-[0.125rem] bg-[#242235] shadow-xs shrink-0 transition-transform hover:scale-105 active:scale-95 cursor-pointer focus:outline-none"
            >
              {isGroup && !conversation.avatar_url ? (
                <div className="flex h-10 w-10 aspect-square shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D5CE7] to-[#A78BFA] text-white">
                  <Users className="h-[1rem] w-[1rem]" />
                </div>
              ) : (
                <Avatar
                  src={effectiveHeaderAvatarUrl}
                  fallbackText={displayName}
                  size="md"
                  status={!isGroup ? status : null}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                if (!isGroup && otherUser) {
                  setInspectedProfile(otherUser);
                } else {
                  handleToggleDetails();
                }
              }}
              className="flex-1 min-w-0 text-left overflow-hidden cursor-pointer group/hdr focus:outline-none"
              title={
                !isGroup
                  ? `View ${displayName}'s profile & last seen`
                  : 'View group members'
              }
            >
              <div className="flex items-center gap-[0.375rem] min-w-0">
                <h2 className="text-[0.90625rem] font-bold tracking-tight text-[#1D1B2B] group-hover/hdr:text-[#6D5CE7] dark:text-white dark:group-hover/hdr:text-[#D9F99D] truncate transition-colors">
                  {displayName}
                </h2>
                {!isGroup && isAdminUserProfile(otherUser) && (
                  <AdminBadge size="xs" />
                )}
                {conversation.is_pinned && (
                  <Pin className="h-[0.75rem] w-[0.75rem] shrink-0 text-[#6B5CE7] dark:text-[#C5BAFF]" />
                )}
                {conversation.is_muted && (
                  <VolumeX className="h-[0.75rem] w-[0.75rem] shrink-0 text-[#8D89A6]" />
                )}
              </div>
              <div className="flex items-center gap-[0.375rem] text-[0.71875rem] text-[#665F85] dark:text-[#BDB6DC] min-w-0 overflow-hidden">
                {isOtherTyping ? (
                  <span className="inline-flex items-center gap-[0.375rem] font-semibold text-[#5E4BD8] dark:text-[#D9F99D] truncate">
                    <span className="inline-flex items-center gap-[0.125rem] shrink-0">
                      <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-current animate-bounce [animation-delay:-0.25s]" />
                      <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-current animate-bounce [animation-delay:-0.12s]" />
                      <span className="h-[0.375rem] w-[0.375rem] rounded-full bg-current animate-bounce" />
                    </span>
                    <span className="truncate">{typingDisplayText}...</span>
                  </span>
                ) : isGroup ? (
                  <span className="inline-flex items-center gap-[0.375rem] font-semibold text-[#534B78] dark:text-[#CFC9EA] truncate">
                    <Users className="h-[0.75rem] w-[0.75rem] shrink-0 text-[#6D5CE7] dark:text-[#C5BAFF]" />
                    <span className="truncate">
                      {groupMemberCount} members
                      {groupOnlineCount > 0 ? ` · ${groupOnlineCount} online` : ''}
                    </span>
                  </span>
                ) : (
                  <span
                    className={`inline-flex items-center gap-[0.375rem] font-semibold truncate ${
                      status === 'online'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-[#736D8E] dark:text-[#A49EC0]'
                    }`}
                  >
                    <span
                      className={`h-[0.5rem] w-[0.5rem] shrink-0 rounded-full ${
                        status === 'online'
                          ? 'bg-[#10B981] shadow-[0_0_9px_2px_rgba(16,185,129,0.9)] animate-pulse'
                          : status === 'away'
                          ? 'bg-amber-400'
                          : 'bg-[#A8A3BD] dark:bg-[#615C7C]'
                      }`}
                    />
                    <span className="truncate">{presenceLabel}</span>
                  </span>
                )}
                {handle && !isOtherTyping && (
                  <>
                    <span className="opacity-50 hidden sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span className="truncate font-medium hidden sm:inline">{handle}</span>
                  </>
                )}
                <span className="opacity-50 hidden sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="hidden sm:inline-flex items-center gap-[0.25rem] font-medium text-[#4F449C] dark:text-[#D5C9FF] reading:text-[#7D521E] shrink-0">
                  <Lock className="h-[0.625rem] w-[0.625rem]" />
                  <span>Encrypted</span>
                </span>
                {activeDisappearingTimer > 0 && (
                  <>
                    <span className="opacity-50 hidden sm:inline" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className="inline-flex items-center gap-1 rounded-full bg-[#242138] px-1.5 py-0.5 font-mono text-[0.625rem] font-bold text-[#D9F99D] shrink-0 shadow-2xs"
                      title={`Disappearing messages enabled: Auto-delete after ${formatDisappearingTimerLabel(
                        activeDisappearingTimer
                      )}`}
                    >
                      <Timer className="h-2.5 w-2.5" />
                      <span>{activeDisappearingOpt.shortLabel}</span>
                    </span>
                  </>
                )}
              </div>
            </button>
          </div>

          {/* Right Dark Circular Action Buttons */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Encrypted Online Voice Call */}
            <button
              type="button"
              onClick={() => {
                unlockCallAudioOutput();
                setActiveCallMode('audio');
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#252336] text-white transition-all hover:bg-[#A855F7] hover:shadow-[0_0_12px_rgba(168,85,247,0.65)] active:scale-95 dark:bg-[#191727] dark:hover:bg-[#A855F7] cursor-pointer"
              title={`Start encrypted voice call with ${displayName}`}
              aria-label="Start encrypted voice call"
            >
              <Phone className="h-3.5 w-3.5" />
            </button>

            {/* Encrypted Online Video Call */}
            <button
              type="button"
              onClick={() => {
                unlockCallAudioOutput();
                setActiveCallMode('video');
              }}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-[#252336] text-white transition-all hover:bg-[#A855F7] hover:shadow-[0_0_12px_rgba(168,85,247,0.65)] active:scale-95 dark:bg-[#191727] dark:hover:bg-[#A855F7] cursor-pointer"
              title={`Start encrypted video call with ${displayName}`}
              aria-label="Start encrypted video call"
            >
              <Video className="h-3.5 w-3.5" />
            </button>

            {/* Disappearing Messages Auto-Delete Timer Selector (inline on sm+, inside More menu on mobile) */}
            <div className="relative hidden sm:block" ref={timerMenuRef}>
              <button
                type="button"
                onClick={() => {
                  if (!showTimerMenu && timerMenuRef.current) {
                    const rect = timerMenuRef.current.getBoundingClientRect();
                    setTimerMenuCoords({
                      top: rect.bottom + 8,
                      right: Math.max(12, window.innerWidth - rect.right),
                    });
                  }
                  setShowTimerMenu((prev) => !prev);
                }}
                className={`relative flex h-8 items-center justify-center gap-1 rounded-full transition-all active:scale-95 cursor-pointer ${
                  activeDisappearingTimer > 0
                    ? 'bg-[#231F3A] px-2.5 text-[#D9F99D] ring-1 ring-[#D9F99D]/55 shadow-[0_0_10px_rgba(217,249,157,0.28)] hover:bg-[#2E294D]'
                    : showTimerMenu
                    ? 'w-8 bg-[#6D5CE7] text-white'
                    : 'w-8 bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#191727] dark:hover:bg-[#2C2845]'
                }`}
                title={`Disappearing messages timer (${formatDisappearingTimerLabel(
                  activeDisappearingTimer
                )})`}
                aria-label="Configure disappearing messages auto-delete timer"
              >
                <Timer className="h-3.5 w-3.5" />
                {activeDisappearingTimer > 0 && (
                  <span className="font-mono text-[0.65rem] font-bold tabular-nums">
                    {activeDisappearingOpt.shortLabel}
                  </span>
                )}
              </button>

              {typeof document !== 'undefined' &&
                createPortal(
                  <AnimatePresence>
                    {showTimerMenu && (
                      <motion.div
                        ref={timerPopoverRef}
                        initial={{ opacity: 0, y: 6, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.95 }}
                        transition={{ duration: 0.14 }}
                        style={{
                          top: timerMenuCoords.top,
                          right: timerMenuCoords.right,
                        }}
                        className="fixed z-[100] w-[15.5rem] rounded-2xl border border-[#E4DFF6] bg-white/98 p-2.5 shadow-2xl backdrop-blur-xl dark:border-[#2E294A] dark:bg-[#171625]/98 reading:border-[#DECBB0] reading:bg-[#FBF6EC]/98"
                      >
                        <div className="mb-2 flex items-center justify-between px-1">
                          <div>
                            <p className="text-xs font-bold text-[#1D1B2B] dark:text-white">
                              Disappearing Messages
                            </p>
                            <p className="text-[0.65625rem] text-[#7D7896] dark:text-[#9D98B5]">
                              Auto-delete new messages for everyone
                            </p>
                          </div>
                          <Timer className="h-4 w-4 text-[#6D5CE7] dark:text-[#D9F99D]" />
                        </div>

                        <div className="space-y-1">
                          {DISAPPEARING_TIMER_OPTIONS.map((opt) => {
                            const isSelected = activeDisappearingTimer === opt.seconds;
                            return (
                              <button
                                key={opt.seconds}
                                type="button"
                                disabled={isSavingTimer || !onUpdateDisappearingTimer}
                                onClick={async () => {
                                  if (!onUpdateDisappearingTimer) return;
                                  if (isSelected) {
                                    setShowTimerMenu(false);
                                    return;
                                  }
                                  setIsSavingTimer(true);
                                  try {
                                    await onUpdateDisappearingTimer(conversation.id, opt.seconds);
                                    setShowTimerMenu(false);
                                  } finally {
                                    setIsSavingTimer(false);
                                  }
                                }}
                                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-50 ${
                                  isSelected
                                    ? 'bg-[#6D5CE7] font-bold text-white dark:bg-[#D9F99D] dark:text-[#1A2E05]'
                                    : 'font-medium text-[#2A2740] hover:bg-[#F4F1FF] dark:text-[#E5E2F5] dark:hover:bg-slate-800'
                                }`}
                              >
                                <div className="flex flex-col">
                                  <span>{opt.label}</span>
                                  <span
                                    className={`text-[0.625rem] ${
                                      isSelected
                                        ? 'text-white/85 dark:text-[#1A2E05]/80'
                                        : 'text-[#8A85A5] dark:text-[#9A95B5]'
                                    }`}
                                  >
                                    {opt.description}
                                  </span>
                                </div>
                                {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                              </button>
                            );
                          })}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>,
                  document.body
                )}
            </div>

            {/* Custom Chat Theme & Device Wallpaper Upload (Desktop/Tablet inline, Mobile in menu) */}
            <button
              type="button"
              onClick={() => setIsThemePickerOpen(true)}
              className={`hidden md:flex h-8 w-8 items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${
                activeChatTheme.presetId !== 'default' || activeChatTheme.customImageUrl
                  ? 'bg-[#A855F7] text-white shadow-[0_0_10px_rgba(168,85,247,0.6)] hover:bg-[#9333EA]'
                  : 'bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#191727] dark:hover:bg-[#2C2845]'
              }`}
              title="Custom Chat Theme & Upload Wallpaper from Device"
              aria-label="Custom Chat Theme & Wallpaper"
            >
              <Palette className="h-3.5 w-3.5" />
            </button>

            <div className="hidden md:flex">
              <ThemeToggle />
            </div>

            <button
              type="button"
              onClick={handleToggleSearch}
              className={`hidden sm:flex h-8 w-8 items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${
                isSearchOpen
                  ? 'bg-[#6D5CE7] text-white hover:bg-[#5E4CD9]'
                  : 'bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#191727] dark:hover:bg-[#2C2845]'
              }`}
              title="Search messages (Ctrl+F)"
              aria-label="Search messages in conversation"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <div className="relative" ref={actionsMenuRef}>
              <button
                type="button"
                onClick={() => {
                  if (!showActionsMenu && actionsMenuRef.current) {
                    const rect = actionsMenuRef.current.getBoundingClientRect();
                    setActionsMenuCoords({
                      top: rect.bottom + 8,
                      right: Math.max(12, window.innerWidth - rect.right),
                    });
                  }
                  setShowActionsMenu((prev) => !prev);
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${
                  showActionsMenu
                    ? 'bg-[#6D5CE7] text-white'
                    : 'bg-[#252336] text-white hover:bg-[#37334F] dark:bg-[#191727] dark:hover:bg-[#2C2845]'
                }`}
                title="Conversation actions"
                aria-label="Conversation actions"
              >
                <MoreVertical className="h-3.5 w-3.5" />
              </button>

              {typeof document !== 'undefined' &&
                createPortal(
                  <AnimatePresence>
                    {showActionsMenu && (
                      <motion.div
                        ref={actionsPopoverRef}
                        initial={{ opacity: 0, y: 6, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.96 }}
                        transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
                        style={{
                          top: actionsMenuCoords.top,
                          right: actionsMenuCoords.right,
                        }}
                        className="fixed z-[100] min-w-[13.75rem] rounded-2xl border border-[#E4DFF6] bg-white/98 p-1.5 shadow-2xl backdrop-blur-xl dark:border-[#2E294A] dark:bg-[#171625]/98 reading:border-[#DECBB0] reading:bg-[#FBF6EC]/98"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setShowActionsMenu(false);
                            handleToggleSearch();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Search className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                          <span>Search in Conversation</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowActionsMenu(false);
                            handleToggleDetails();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <FolderOpen className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                          <span>Media & Links</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowActionsMenu(false);
                            if (timerMenuRef.current) {
                              const rect = timerMenuRef.current.getBoundingClientRect();
                              if (rect.width > 0 && rect.height > 0) {
                                setTimerMenuCoords({
                                  top: rect.bottom + 8,
                                  right: Math.max(12, window.innerWidth - rect.right),
                                });
                              } else {
                                setTimerMenuCoords({ top: 64, right: 12 });
                              }
                            } else {
                              setTimerMenuCoords({ top: 64, right: 12 });
                            }
                            setShowTimerMenu(true);
                          }}
                          className="flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <span className="flex items-center gap-2.5">
                            <Timer className="h-3.5 w-3.5 text-violet-600 dark:text-lime-300" />
                            <span>Disappearing Messages</span>
                          </span>
                          <span className="rounded-full bg-violet-100 px-1.5 py-0.5 font-mono text-[0.625rem] font-bold tabular-nums text-violet-700 dark:bg-slate-800 dark:text-lime-300">
                            {activeDisappearingOpt.shortLabel}
                          </span>
                        </button>

                        {onToggleMute && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowActionsMenu(false);
                              onToggleMute(!conversation.is_muted);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {conversation.is_muted ? (
                              <Volume2 className="h-3.5 w-3.5 text-emerald-500" />
                            ) : (
                              <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                            )}
                            <span>
                              {conversation.is_muted
                                ? 'Unmute Notifications'
                                : 'Mute Notifications'}
                            </span>
                          </button>
                        )}

                        {onTogglePin && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowActionsMenu(false);
                              onTogglePin(!conversation.is_pinned);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Pin className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                            <span>{conversation.is_pinned ? 'Unpin Chat' : 'Pin Chat'}</span>
                          </button>
                        )}

                        {onToggleArchive && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowActionsMenu(false);
                              onToggleArchive(!conversation.is_archived);
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {conversation.is_archived ? (
                              <ArchiveRestore className="h-3.5 w-3.5 text-violet-600 dark:text-lime-300" />
                            ) : (
                              <Archive className="h-3.5 w-3.5 text-slate-500" />
                            )}
                            <span>
                              {conversation.is_archived ? 'Unarchive Chat' : 'Archive Chat'}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setShowActionsMenu(false);
                            setIsThemePickerOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Palette className="h-3.5 w-3.5 text-violet-500" />
                          <span>Chat Theme / Wallpaper</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setShowActionsMenu(false);
                            setIsExportModalOpen(true);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-violet-50 active:scale-[0.98] transition-all dark:text-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Download className="h-3.5 w-3.5 text-violet-600 dark:text-lime-300" />
                          <span>Export Encrypted JSON / PDF</span>
                        </button>

                        <div className="my-1 h-px bg-slate-100 dark:bg-slate-800" />

                        <button
                          type="button"
                          onClick={async () => {
                            setShowActionsMenu(false);
                            await handleClearChat();
                          }}
                          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-amber-600 hover:bg-amber-50 active:scale-[0.98] transition-all dark:text-amber-400 dark:hover:bg-amber-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Clear Chat</span>
                        </button>

                        {!isGroup && otherUser && !isBlockedByThem && (
                          <button
                            type="button"
                            onClick={() => {
                              setShowActionsMenu(false);
                              if (isBlockedByMe) {
                                void onUnblockUser?.(otherUser.id);
                              } else {
                                void onBlockUser?.(otherUser.id);
                              }
                            }}
                            className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-rose-600 hover:bg-rose-50 active:scale-[0.98] transition-all dark:text-rose-400 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            <span>
                              {isBlockedByMe ? `Unblock ${displayName}` : `Block ${displayName}`}
                            </span>
                          </button>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>,
                  document.body
                )}
            </div>

            <button
              type="button"
              onClick={() => setIsExportModalOpen(true)}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full bg-[#252336] text-white transition-all hover:bg-[#A855F7] hover:shadow-[0_0_12px_rgba(168,85,247,0.65)] active:scale-95 dark:bg-[#191727] dark:hover:bg-[#A855F7] cursor-pointer"
              title="Export Encrypted Chat History (JSON or PDF)"
              aria-label="Export Encrypted Chat History (JSON or PDF)"
            >
              <Download className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={handleToggleDetails}
              className="hidden sm:flex h-8 w-8 items-center justify-center rounded-full bg-[#252336] text-white transition-all hover:bg-[#37334F] active:scale-95 dark:bg-[#191727] dark:hover:bg-[#2C2845] cursor-pointer"
              title="Toggle conversation details"
              aria-label="Toggle conversation details"
            >
              <PanelRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Pinned Message Banner (WhatsApp-style top bar) */}
        <AnimatePresence>
          {conversation.pinned_message_id && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="overflow-hidden border-b border-[#E5E0FA] bg-[#F8F6FF]/95 dark:border-[#2A2642] dark:bg-[#19172A]/95 shrink-0 z-10"
            >
              <div className="flex items-center justify-between gap-[0.625rem] px-[0.875rem] py-[0.4375rem]">
                <button
                  type="button"
                  onClick={() => {
                    if (conversation.pinned_message_id) {
                      handleJumpToMessage(conversation.pinned_message_id);
                    }
                  }}
                  className="flex flex-1 min-w-0 items-center gap-[0.5rem] text-left cursor-pointer group/pin"
                >
                  <div className="flex h-[1.625rem] w-[1.625rem] shrink-0 items-center justify-center rounded-lg bg-[#6D5CE7]/15 text-[#6D5CE7] dark:bg-[#D9F99D]/15 dark:text-[#D9F99D]">
                    <Pin className="h-[0.8125rem] w-[0.8125rem]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.625rem] font-bold uppercase tracking-wider text-[#6D5CE7] dark:text-[#D9F99D]">
                      Pinned Message
                      {conversation.pinned_by_name ? ` • by ${conversation.pinned_by_name}` : ''}
                    </p>
                    <p className="truncate text-[0.71875rem] font-medium text-[#1D1B2B] group-hover/pin:text-[#6D5CE7] dark:text-[#EAE7F8] dark:group-hover/pin:text-[#D9F99D]">
                      {conversation.pinned_message_preview || 'Jump to pinned message'}
                    </p>
                  </div>
                </button>
                {onPinMessage && (
                  <button
                    type="button"
                    onClick={() => void onPinMessage(null)}
                    title="Unpin message"
                    aria-label="Unpin message"
                    className="flex h-[1.5rem] w-[1.5rem] shrink-0 items-center justify-center rounded-full text-[#7C7699] hover:bg-[#ECE8FA] hover:text-[#1D1B2B] dark:text-[#A09AB8] dark:hover:bg-[#27243D] dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-[0.8125rem] w-[0.8125rem]" />
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Toggleable In-Chat Message Search Bar */}
        <AnimatePresence>
          {isSearchOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="overflow-hidden border-b border-[#ECEAF7] bg-[#FAF9FF] dark:border-[#242236] dark:bg-[#181726] shrink-0 z-10"
            >
              <div className="flex items-center gap-2 px-4 py-2">
                <Search className="h-3.5 w-3.5 text-[#8E89A6] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setSearchState({
                      conversationId: conversation.id,
                      open: true,
                      query: nextVal,
                      matchIndex: 0,
                    });
                    if (nextVal.trim()) {
                      const firstHit = searchLocalDecryptedMessages(nextVal, {
                        conversationId: conversation.id,
                        limit: 1,
                      })[0];
                      if (firstHit) {
                        scrollToMessageElement(firstHit.messageId, false);
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleStepSearchMatch(e.shiftKey ? -1 : 1);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      handleToggleSearch();
                    }
                  }}
                  placeholder="Search encrypted messages locally (RAM-only)..."
                  className="flex-1 min-w-0 bg-transparent text-xs text-[#1D1B2B] placeholder:text-[#9893AE] focus:outline-none dark:text-white"
                />

                {trimmedSearchQuery && (
                  <span className="shrink-0 rounded-md bg-[#EFEAFF] px-2 py-0.5 text-[0.65625rem] font-mono tabular-nums text-[#4E4296] dark:bg-[#2A2644] dark:text-[#D5CEFF]">
                    {searchMatchIds.length > 0
                      ? `${activeSearchIndex + 1} / ${searchMatchIds.length}`
                      : 'No matches'}
                  </span>
                )}

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    disabled={searchMatchIds.length === 0}
                    onClick={() => handleStepSearchMatch(1)}
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-[#6C6785] hover:bg-[#ECE8FA] disabled:opacity-35 dark:text-[#ABA6C4] dark:hover:bg-[#27243B]"
                    title="Older match (Enter)"
                    aria-label="Older match"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={searchMatchIds.length === 0}
                    onClick={() => handleStepSearchMatch(-1)}
                    className="flex h-6 w-6 items-center justify-center rounded-lg text-[#6C6785] hover:bg-[#ECE8FA] disabled:opacity-35 dark:text-[#ABA6C4] dark:hover:bg-[#27243B]"
                    title="Newer match (Shift+Enter)"
                    aria-label="Newer match"
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleSearch}
                    className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-lg text-[#6C6785] hover:bg-[#ECE8FA] dark:text-[#ABA6C4] dark:hover:bg-[#27243B]"
                    title="Close search (Esc)"
                    aria-label="Close search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Connectivity Notice Banner */}
        {migrationNeeded && (
          <div className="flex items-center justify-between gap-3 border-b border-amber-300/80 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/90 dark:text-amber-200">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p className="truncate">
                Reconnecting encrypted real-time channel...
              </p>
            </div>
          </div>
        )}

        {/* 2. Message History Container with Custom Device Wallpaper / Luxury Theme or Subtle Hex Lattice */}
        <div className="relative flex-1 min-w-0 w-full max-w-full overflow-hidden flex flex-col">
          {/* Custom Device Wallpaper or Curated Luxury Atmosphere Backdrop Layer */}
          {activeChatTheme.presetId === 'custom-upload' && activeChatTheme.customImageUrl ? (
            <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeChatTheme.customImageUrl}
                alt="Custom Chat Theme Wallpaper"
                className={`h-full w-full object-cover transition-opacity duration-300 ${
                  activeChatTheme.enableBlur ? 'blur-[2.5px] scale-105' : ''
                }`}
              />
              <div
                className="absolute inset-0 bg-[#0B0A12] transition-opacity duration-300"
                style={{ opacity: activeChatTheme.overlayOpacity }}
              />
            </div>
          ) : activeChatTheme.presetId !== 'default' && activePresetMeta.cssBackground ? (
            <div
              className="pointer-events-none absolute inset-0 z-0 transition-opacity duration-300"
              style={{ background: activePresetMeta.cssBackground }}
            />
          ) : null}

          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            onWheel={(e) => {
              if (e.deltaY < 0) initialPinActiveRef.current = false;
            }}
            onTouchMove={() => {
              initialPinActiveRef.current = false;
            }}
            className={`${
              activeChatTheme.presetId === 'default' ? 'bg-chat-lattice' : ''
            } relative z-10 flex flex-1 flex-col w-full min-w-0 max-w-full overflow-y-auto overflow-x-hidden overscroll-contain [overflow-anchor:none] px-0.5 sm:px-2 py-3 sm:py-4 focus:outline-none`}
          >
            <div ref={feedContentRef} className="mt-auto flex flex-col space-y-1">
            {/* Loading Initial Messages — Premium Whisper Feed Skeleton */}
            {isLoading && <MessageFeedSkeleton />}

            {/* Upward Pagination Spinner */}
            {isLoadingMore && (
              <div className="py-2 text-center text-xs text-[#8D89A6] flex items-center justify-center gap-1.5">
                <Loader2 className="h-3 w-3 animate-spin" />
                <span>Loading older messages...</span>
              </div>
            )}

            {/* Load Older Trigger */}
            {!isLoading && hasMore && !isLoadingMore && (
              <div className="py-2 text-center">
                <button
                  type="button"
                  onClick={() => void triggerLoadOlder()}
                  className="inline-flex items-center gap-1.5 text-[0.6875rem] font-medium text-[#5A5576] hover:text-[#1D1B2B] dark:text-[#A4A0BC] dark:hover:text-white bg-white/90 dark:bg-[#1E1C2E]/90 border border-[#E6E3F4] dark:border-[#2C2A3F] px-3 py-1 rounded-full shadow-2xs transition-colors"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Load older messages</span>
                </button>
              </div>
            )}

            {/* Empty Conversation State */}
            {!isLoading && messages.length === 0 && !error && (
              <div className="my-auto flex flex-col items-center justify-center py-14 px-4 text-center">
                <div className="mb-3.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F0FF] text-[#6D5CE7] dark:bg-[#232038] dark:text-[#C5BAFF] shadow-2xs">
                  <KeyRound className="h-6 w-6" />
                </div>

                <h3 className="text-sm font-bold text-[#1D1B2B] dark:text-white">
                  Secure Thread with {displayName}
                </h3>

                <p className="mt-1.5 text-xs text-[#7D7896] dark:text-[#9D98B5] max-w-sm leading-relaxed">
                  Messages, replies, reactions, and private media in this direct conversation are restricted exclusively to participants via Strict Access Rules and verified private cloud storage.
                </p>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickPrompt(`👋 Hello ${displayName}!`)}
                    className="h-8 gap-1.5 text-xs rounded-full px-4"
                  >
                    <Sparkles className="h-3 w-3 text-[#7A68F0]" />
                    <span>Say Hello 👋</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleQuickPrompt('🔒 Ready for encrypted chat.')}
                    className="h-8 text-xs rounded-full px-4"
                  >
                    <span>Ready for chat 🔒</span>
                  </Button>
                </div>
              </div>
            )}

            {/* Error message */}
            {error && (
              <div className="mx-auto my-4 max-w-md rounded-2xl border border-red-200 bg-red-50/90 p-3.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Could not load message history</span>
                </div>
                <p className="text-[0.6875rem] mt-1 text-red-700 dark:text-red-400">{error}</p>
              </div>
            )}

            {/* Memoized Message Feed with Date Separators */}
            {!isLoading &&
              feedRenderItems.map(
                ({
                  key,
                  msg,
                  showDate,
                  isCurrentUser,
                  resolvedSenderProfile,
                  otherParticipantName,
                  seenByUsers,
                }) => {
                  if (msg.message_type === 'system') {
                    return (
                      <React.Fragment key={key}>
                        {showDate && <DateSeparator dateString={msg.created_at} />}
                        <SystemMessagePill content={msg.content} />
                      </React.Fragment>
                    );
                  }

                  return (
                    <React.Fragment key={key}>
                      {showDate && <DateSeparator dateString={msg.created_at} />}
                      <MessageBubble
                        message={msg}
                        isCurrentUser={isCurrentUser}
                        currentUserId={currentUserId}
                        otherParticipantName={otherParticipantName}
                        senderProfile={resolvedSenderProfile}
                        otherParticipantLastReadAt={otherParticipantLastReadAt}
                        seenByUsers={seenByUsers}
                        readReceiptsEnabled={effectiveReadReceiptsEnabled}
                        isLatestReadMessage={
                          isCurrentUser &&
                          effectiveReadReceiptsEnabled &&
                          msg.id === latestReadOutgoingMessageId
                        }
                        isEditing={editingMessageId === msg.id}
                        onRetry={retryMessage}
                        onReply={handleReplyMessage}
                        onForward={handleForwardMessage}
                        onStartEdit={handleStartEditMessage}
                        onCancelEdit={handleCancelEditMessage}
                        onSaveEdit={handleSaveEditMessage}
                        onDelete={handleDeleteMessage}
                        onDeleteForMe={handleDeleteMessageForMe}
                        onToggleReaction={handleToggleMessageReaction}
                        onJumpToMessage={handleJumpToMessage}
                        onInspectProfile={setInspectedProfile}
                        searchHighlight={isSearchOpen ? trimmedSearchQuery : undefined}
                        isActiveSearchMatch={Boolean(
                          activeSearchMatchId && activeSearchMatchId === msg.id
                        )}
                        showAvatar={true}
                        isAdminOverride={Boolean(isAdmin)}
                        isPinnedMessage={conversation.pinned_message_id === msg.id}
                        onToggleStar={handleToggleStarMessage}
                        onTogglePin={onPinMessage ? handleTogglePinMessage : undefined}
                      />
                    </React.Fragment>
                  );
                }
              )}

            {/* Live Animated In-Feed Typing Indicator Bubble with Participant Avatar Stack */}
            <AnimatePresence>
              {!isLoading && isOtherTyping && (
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.18 }}
                  onAnimationStart={() => {
                    if (!isUserScrolledUpRef.current) {
                      scrollToBottom('smooth');
                    }
                  }}
                  className="flex items-end gap-3 px-4 py-1.5"
                  aria-live="polite"
                >
                  <div className="flex items-center -space-x-2 shrink-0">
                    {typingUserProfiles.length > 0 ? (
                      typingUserProfiles.slice(0, 3).map((tp) => (
                        <Avatar
                          key={tp.id}
                          src={tp.avatar_url}
                          fallbackText={tp.display_name}
                          size="sm"
                          className="ring-2 ring-white dark:ring-[#13131D]"
                        />
                      ))
                    ) : isGroup && !conversation.avatar_url ? (
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#6D5CE7] to-[#A78BFA] text-white ring-2 ring-white dark:ring-[#13131D]">
                        <Users className="h-3.5 w-3.5" />
                      </div>
                    ) : (
                      <Avatar
                        src={effectiveHeaderAvatarUrl}
                        fallbackText={displayName}
                        size="sm"
                        className="ring-2 ring-white dark:ring-[#13131D]"
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-sm border border-slate-100 bg-white px-3.5 py-2.5 text-slate-900 shadow-sm dark:border-slate-700/60 dark:bg-slate-800 dark:text-slate-100 reading:bg-[#FAF3E3]">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-[#D9F99D] animate-bounce [animation-delay:-0.3s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-[#D9F99D] animate-bounce [animation-delay:-0.15s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-violet-600 dark:bg-[#D9F99D] animate-bounce" />
                    </span>
                    <span className="text-[0.71875rem] font-medium text-slate-700 dark:text-slate-200 reading:text-[#47321B]">
                      {typingDisplayText}...
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div ref={bottomAnchorRef} className="h-2" />
            </div>
          </div>
        </div>

        {/* Floating Scroll to Bottom Dark Circle Button with Lime-Mint Badge */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            className="absolute bottom-20 right-5 z-20 flex h-9 w-9 items-center justify-center rounded-full bg-[#3D3A50] text-white shadow-lg transition-transform hover:scale-105 hover:bg-[#4D4966]"
            aria-label="Scroll to newest messages"
          >
            {conversation.unread_count > 0 && (
              <span className="absolute -top-2.5 flex h-4 min-w-5 items-center justify-center rounded-full bg-[#D9F99D] px-1 text-[0.625rem] font-bold text-[#1A2E05] font-mono tabular-nums shadow-xs">
                {conversation.unread_count}
              </span>
            )}
            <ArrowDown className="h-4 w-4" />
          </button>
        )}

        {/* Docked Real-Time Typing Status Pill Above Composer (always visible even when scrolled up) */}
        <AnimatePresence>
          {!isAnyBlocked && isOtherTyping && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="overflow-hidden border-t border-[#E6E2F5] bg-[#F7F5FF]/95 px-4 dark:border-white/8 dark:bg-[#1A1829]/95 reading:border-[#DECBB0] reading:bg-[#F3E9D8]/95 shrink-0 z-10"
              aria-live="polite"
            >
              <div className="flex items-center justify-between py-1.5 text-[0.71875rem]">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#6D5CE7]/15 px-2 py-0.5 text-[#5E4BD8] dark:bg-[#D9F99D]/15 dark:text-[#D9F99D] reading:bg-[#8C5E24]/15 reading:text-[#7D521E]">
                    <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-0.28s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-0.14s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-current animate-bounce" />
                  </span>
                  <span className="font-semibold text-[#3C3566] dark:text-[#DDD6FF] reading:text-[#47321B] truncate">
                    {typingDisplayText}...
                  </span>
                </div>
                {showScrollBottom && (
                  <button
                    type="button"
                    onClick={() => scrollToBottom('smooth')}
                    className="text-[0.65625rem] font-semibold text-[#6D5CE7] hover:underline dark:text-[#D9F99D] shrink-0"
                  >
                    Jump to bottom
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 3. Signature Dark Obsidian Bottom Composer Dock OR Bi-Directional Block Warning Banner */}
        {isBlockedByThem ? (
          <div className="shrink-0 border-t border-rose-500/25 bg-gradient-to-r from-[#2A121B] via-[#23111B] to-[#1A101A] px-4 py-3.5 text-white shadow-inner">
            <div className="mx-auto flex max-w-2xl items-center gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/35">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-[0.8125rem] font-bold tracking-tight text-rose-200">
                  You Have Been Blocked by {displayName}
                </p>
                <p className="mt-0.5 text-[0.6875rem] leading-snug text-rose-200/75">
                  Encrypted messaging, voice &amp; video calls, stories, profile photo, and live
                  online / last-seen activity are unavailable in this conversation.
                </p>
              </div>
            </div>
          </div>
        ) : isBlockedByMe ? (
          <div className="shrink-0 border-t border-amber-500/25 bg-gradient-to-r from-[#271F14] via-[#211B16] to-[#19161E] px-4 py-3.5 text-white shadow-inner">
            <div className="mx-auto flex max-w-2xl flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35">
                  <Ban className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-[0.8125rem] font-bold tracking-tight text-amber-200">
                    You Blocked {displayName} • Unblock to Send a Message or Call
                  </p>
                  <p className="mt-0.5 text-[0.6875rem] leading-snug text-amber-100/75">
                    Please unblock {displayName} to resume encrypted messaging and voice or video
                    calls.
                  </p>
                </div>
              </div>
              {otherUser && onUnblockUser && (
                <button
                  type="button"
                  onClick={() => void onUnblockUser(otherUser.id)}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#D9F99D] px-3.5 py-2 text-xs font-bold text-[#1A2E05] shadow-sm transition-transform hover:bg-[#CCF582] active:scale-95 cursor-pointer"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Unblock Contact</span>
                </button>
              )}
            </div>
          </div>
        ) : isOnlyAdminsCanMessageLocked ? (
          <div className="shrink-0 border-t border-[#E6E2F5] bg-[#F7F5FF] px-[1rem] py-[0.875rem] text-center dark:border-white/10 dark:bg-[#191727]">
            <div className="mx-auto inline-flex items-center gap-[0.5rem] rounded-full border border-[#DDD6FA] bg-white px-[0.875rem] py-[0.375rem] text-[0.75rem] font-semibold text-[#4D447A] shadow-2xs dark:border-[#322C50] dark:bg-[#232038] dark:text-[#D5CEFF]">
              <Lock className="h-[0.8125rem] w-[0.8125rem] text-[#6D5CE7] dark:text-[#D9F99D]" />
              <span>Only admins can send messages to this group</span>
            </div>
          </div>
        ) : (
          <>
            {offlineItems.length > 0 && (
              <div className="shrink-0 flex items-center justify-between gap-2 border-t border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-200">
                <span className="truncate font-medium">
                  {offlineItems.length} message{offlineItems.length > 1 ? 's' : ''} queued offline — auto-sends when back online
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isRetryingOffline}
                    onClick={() => void handleRetryOfflineQueue()}
                    className="rounded-lg bg-amber-600 px-2.5 py-1 text-[0.65rem] font-bold text-white hover:bg-amber-500 disabled:opacity-50 cursor-pointer"
                  >
                    {isRetryingOffline ? 'Sending…' : 'Retry'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!user?.id) return;
                      offlineItems.forEach((it) => removeOfflineMessage(user.id, it.id));
                    }}
                    className="rounded-lg px-2 py-1 text-[0.65rem] font-semibold hover:bg-amber-500/20 cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
            <MessageComposer
              composerRef={composerRef}
              conversationId={conversation.id}
              onSendMessage={sendMessage}
              onScheduleMessage={(sched) => {
                if (!user?.id || !conversation.participants?.length) return;
                scheduleMessageLocal({
                  userId: user.id,
                  conversationId: conversation.id,
                  conversationTitle: displayName,
                  participants: conversation.participants,
                  content: sched.content,
                  replyToMessageId: sched.replyToMessageId,
                  sendAt: sched.sendAt,
                  isSilent: sched.isSilent,
                });
              }}
              scheduledCount={scheduledItems.length}
              scheduledItems={scheduledItems}
              onCancelScheduled={(id) => {
                if (!user?.id) return;
                cancelScheduledMessage(user.id, id);
                toast.success('Scheduled message cancelled');
              }}
              replyingTo={replyingTo}
              onCancelReply={() => setReplyingTo(null)}
              onTyping={notifyTyping}
              onStopTyping={clearTyping}
              disabled={!user || migrationNeeded}
              placeholder={
                migrationNeeded
                  ? 'Check connection diagnostics to enable messaging...'
                  : 'Type a Message'
              }
            />
          </>
        )}
      </motion.div>

      {/* Column 4: Desktop Right Info & Shared Vault Panel */}
      {showDetailsPanel && (
        <div className="hidden xl:flex w-[18.5rem] shrink-0 h-full">
          <ConversationDetailsPanel
            conversation={conversation}
            currentUserProfile={profile}
            isSuperAdmin={Boolean(isAdmin)}
            messages={messages}
            onOpenExportArchive={() => setIsExportModalOpen(true)}
            onStartNewChat={onStartNewChat}
            onUpdateDisappearingTimer={onUpdateDisappearingTimer}
            onUpdateGroup={onUpdateGroup}
            onUpdateGroupPrivacy={onUpdateGroupPrivacy}
            onAddGroupMembers={onAddGroupMembers}
            onRemoveGroupMember={onRemoveGroupMember}
            onLeaveGroup={onLeaveGroup}
            onDeleteGroup={onDeleteGroup}
            onJoinGroupByInvite={onJoinGroupByInvite}
            onClearChat={handleClearChat}
            onJumpToMessage={handleJumpToMessage}
            onInspectProfile={(p) =>
              setInspectedProfile(
                isBlockedByThem && otherUser && p.id === otherUser.id
                  ? { ...p, avatar_url: null, status: 'offline' }
                  : p
              )
            }
            onBlockUser={
              !isGroup && otherUser && onBlockUser
                ? () => void onBlockUser(otherUser.id)
                : undefined
            }
            onUnblockUser={
              !isGroup && otherUser && onUnblockUser
                ? () => void onUnblockUser(otherUser.id)
                : undefined
            }
            onRemoveFriend={
              !isGroup && otherUser && onRemoveFriend
                ? async () => Boolean(await onRemoveFriend(otherUser.id))
                : undefined
            }
            onDeleteChat={
              onDeleteConversation
                ? async () => Boolean(await onDeleteConversation(conversation.id))
                : undefined
            }
          />
        </div>
      )}

      {/* Tablet/Mobile Slide-Over Details Panel */}
      {mobileDetailsOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs xl:hidden"
          onClick={() => setMobileDetailsOpen(false)}
        >
          <div
            className="h-full w-[19.375rem] max-w-[90vw] bg-[#FAF9FF] p-[0.75rem] shadow-2xl dark:bg-[#11111B]"
            onClick={(e) => e.stopPropagation()}
          >
            <ConversationDetailsPanel
              conversation={conversation}
              currentUserProfile={profile}
              isSuperAdmin={Boolean(isAdmin)}
              messages={messages}
              onOpenExportArchive={() => {
                setMobileDetailsOpen(false);
                setIsExportModalOpen(true);
              }}
              onStartNewChat={() => {
                setMobileDetailsOpen(false);
                onStartNewChat?.();
              }}
              onUpdateDisappearingTimer={onUpdateDisappearingTimer}
              onUpdateGroup={onUpdateGroup}
              onUpdateGroupPrivacy={onUpdateGroupPrivacy}
              onAddGroupMembers={onAddGroupMembers}
              onRemoveGroupMember={onRemoveGroupMember}
              onLeaveGroup={async (convId) => {
                const ok = await onLeaveGroup?.(convId);
                if (ok) setMobileDetailsOpen(false);
                return Boolean(ok);
              }}
              onDeleteGroup={async (convId) => {
                const ok = await onDeleteGroup?.(convId);
                if (ok) setMobileDetailsOpen(false);
                return Boolean(ok);
              }}
              onJoinGroupByInvite={onJoinGroupByInvite}
              onClearChat={async () => {
                const ok = await handleClearChat();
                setMobileDetailsOpen(false);
                return ok;
              }}
              onJumpToMessage={(msgId) => {
                setMobileDetailsOpen(false);
                handleJumpToMessage(msgId);
              }}
              onInspectProfile={(p) => {
                setMobileDetailsOpen(false);
                setInspectedProfile(
                  isBlockedByThem && otherUser && p.id === otherUser.id
                    ? { ...p, avatar_url: null, status: 'offline' }
                    : p
                );
              }}
              onBlockUser={
                !isGroup && otherUser && onBlockUser
                  ? () => {
                      setMobileDetailsOpen(false);
                      void onBlockUser(otherUser.id);
                    }
                  : undefined
              }
              onUnblockUser={
                !isGroup && otherUser && onUnblockUser
                  ? () => {
                      setMobileDetailsOpen(false);
                      void onUnblockUser(otherUser.id);
                    }
                  : undefined
              }
              onRemoveFriend={
                !isGroup && otherUser && onRemoveFriend
                  ? async () => {
                      setMobileDetailsOpen(false);
                      return Boolean(await onRemoveFriend(otherUser.id));
                    }
                  : undefined
              }
              onDeleteChat={
                onDeleteConversation
                  ? async () => {
                      setMobileDetailsOpen(false);
                      return Boolean(await onDeleteConversation(conversation.id));
                    }
                  : undefined
              }
              onClose={() => setMobileDetailsOpen(false)}
            />
          </div>
        </div>
      )}

      <ContactProfileModal
        open={inspectedProfile !== null}
        profile={inspectedProfile}
        blockStatus={
          inspectedProfile && otherUser && inspectedProfile.id === otherUser.id
            ? blockStatus
            : 'none'
        }
        onBlockUser={
          inspectedProfile && otherUser && inspectedProfile.id === otherUser.id && onBlockUser
            ? () => void onBlockUser(otherUser.id)
            : undefined
        }
        onUnblockUser={
          inspectedProfile && otherUser && inspectedProfile.id === otherUser.id && onUnblockUser
            ? () => void onUnblockUser(otherUser.id)
            : undefined
        }
        onClose={() => setInspectedProfile(null)}
        onStartVoiceCall={
          !isGroup && !isAnyBlocked
            ? () => {
                unlockCallAudioOutput();
                setActiveCallMode('audio');
              }
            : undefined
        }
        onStartVideoCall={
          !isGroup && !isAnyBlocked
            ? () => {
                unlockCallAudioOutput();
                setActiveCallMode('video');
              }
            : undefined
        }
      />

      <ChatThemePickerModal
        open={isThemePickerOpen}
        onClose={() => setIsThemePickerOpen(false)}
        conversationId={conversation.id}
        conversationTitle={displayName}
      />

      <ChatExportModal
        open={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        conversation={conversation}
        messages={allMessages}
        currentUserProfile={profile}
      />

      <ForwardMessageDialog
        open={forwardingMessage !== null}
        message={forwardingMessage}
        currentUserId={currentUserId || ''}
        conversations={conversations}
        onClose={() => setForwardingMessage(null)}
      />

      <OnlineCallModal
        open={activeCallMode !== null}
        mode={activeCallMode || 'audio'}
        role="caller"
        conversationId={conversation.id}
        title={displayName}
        avatarUrl={conversation.avatar_url || otherUser?.avatar_url}
        isRecipientOnline={status === 'online' || groupOnlineCount > 0}
        currentUserId={currentUserId}
        currentUserName={profile?.display_name || user?.displayName || 'Silica User'}
        currentUserAvatar={profile?.avatar_url || user?.photoURL}
        participants={
          conversation.participants && conversation.participants.length >= 2
            ? conversation.participants
            : otherUser && currentUserId
            ? [currentUserId, otherUser.id]
            : []
        }
        onClose={(durationSeconds, endedMode) => {
          setActiveCallMode(null);
          if (durationSeconds && durationSeconds > 0) {
            const mins = Math.floor(durationSeconds / 60);
            const secs = durationSeconds % 60;
            const timeLabel = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
            void sendMessage(
              `📞 Encrypted ${endedMode === 'video' ? 'video' : 'voice'} call • ${timeLabel}`
            );
          }
        }}
      />
    </div>
  );
});
