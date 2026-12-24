'use client';

import * as React from 'react';
import { Avatar } from '@/components/ui/avatar';
import { formatTimestamp } from '@/lib/services/conversation-service';
import {
  MAX_MESSAGE_LENGTH,
  EDIT_MESSAGE_WINDOW_MS,
  DELETE_EVERYONE_AFTER_SEEN_WINDOW_MS,
  MEDIA_STORAGE_SHORTAGE_NOTICE,
} from '@/lib/services/message-service';
import type {
  ExtendedMessage,
  MessageAttachment,
  MessageReactionGroup,
} from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import {
  Check,
  Clock,
  AlertCircle,
  Copy,
  CheckCheck,
  RotateCcw,
  Reply,
  Forward,
  Pencil,
  Trash2,
  Smile,
  Plus,
  X,
  CornerDownRight,
  Loader2,
  Users,
  Lock,
  Sparkles,
  Ban,
  Timer,
  Star,
  Pin,
  HardDrive,
  Eye,
  BellOff,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { AttachmentRenderer } from '@/components/chat/media/attachment-renderer';
import { ViewOnceMediaGate } from '@/components/chat/media/view-once-media-gate';
import {
  QuickReactionPicker,
  QUICK_REACTION_EMOJIS,
} from '@/components/chat/emoji-reaction-picker';
import { parseEphemeralStoryReactionContent } from '@/lib/services/story-service';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';

/**
 * Highlights search query terms safely as React nodes without raw HTML injection.
 */
function highlightSearchTerm(segment: string, query?: string): React.ReactNode {
  const trimmed = query?.trim();
  if (!trimmed) return segment;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const pieces = segment.split(regex);
  if (pieces.length <= 1) return segment;
  return pieces.map((piece, i) =>
    i % 2 === 1 ? (
      <mark
        key={i}
        className="rounded bg-[#D9F99D] px-0.5 text-[#1A2E05] font-semibold"
      >
        {piece}
      </mark>
    ) : (
      <React.Fragment key={i}>{piece}</React.Fragment>
    )
  );
}

/**
 * Memoized formatted text renderer for @mentions and search query highlights
 * so regex splitting never re-runs during high-frequency group updates.
 */
const FormattedMessageText = React.memo(function FormattedMessageText({
  text,
  searchHighlight,
  hasAttachments,
  isCurrentUser,
}: {
  text: string;
  searchHighlight?: string;
  hasAttachments: boolean;
  isCurrentUser?: boolean;
}) {
  const renderedNodes = React.useMemo(() => {
    const parts = text.split(/(@[a-zA-Z0-9_.-]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('@') && part.length > 1) {
        return (
          <span
            key={idx}
            className={
              isCurrentUser
                ? 'font-semibold text-[#FDE68A] underline decoration-white/30'
                : 'font-semibold text-violet-600 dark:text-violet-300'
            }
          >
            {highlightSearchTerm(part, searchHighlight)}
          </span>
        );
      }
      return (
        <React.Fragment key={idx}>
          {highlightSearchTerm(part, searchHighlight)}
        </React.Fragment>
      );
    });
  }, [text, searchHighlight, isCurrentUser]);

  return (
    <p
      className={`min-w-0 max-w-full whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-left ${
        hasAttachments ? 'mt-1.5' : ''
      }`}
    >
      {renderedNodes}
    </p>
  );
});

interface InlineMessageEditorProps {
  initialContent: string;
  onSave: (content: string) => Promise<void>;
  onCancel: () => void;
  isSaving: boolean;
}

function InlineMessageEditor({
  initialContent,
  onSave,
  onCancel,
  isSaving,
}: InlineMessageEditorProps) {
  const [content, setContent] = React.useState(initialContent);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    textareaRef.current?.focus();
    textareaRef.current?.select();
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const trimmed = content.trim();
      if (!trimmed) {
        toast.error('Message cannot be empty');
        return;
      }
      void onSave(trimmed);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div className="w-[min(17.5rem,calc(100vw-4.5rem))] max-w-full min-w-0">
      <textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={handleKeyDown}
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        className="w-full resize-none rounded-xl border border-white/20 bg-[#252336] p-2.5 text-xs text-white placeholder:text-[#9D98B5] focus:border-[#B5A8FF] focus:outline-none"
      />
      <div className="mt-2 flex items-center justify-between text-[0.625rem]">
        <span className="text-[#ABA6C4] font-mono tabular-nums">
          {MAX_MESSAGE_LENGTH - content.length} left
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[#CFCBE2] hover:bg-white/10"
          >
            <X className="h-3 w-3" />
            <span>Cancel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const trimmed = content.trim();
              if (!trimmed) {
                toast.error('Message cannot be empty');
                return;
              }
              void onSave(trimmed);
            }}
            disabled={isSaving || !content.trim()}
            className="inline-flex items-center gap-1 rounded-lg bg-[#D9F99D] px-2.5 py-1 font-semibold text-[#1A2E05] hover:bg-[#CCF584] disabled:opacity-50"
          >
            {isSaving ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Check className="h-3 w-3" />
            )}
            <span>Save</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export interface SeenByUserEntry {
  id: string;
  displayName: string;
  username?: string;
  avatarUrl?: string | null;
  seenAt?: string | null;
}

export interface MessageBubbleProps {
  message: ExtendedMessage;
  isCurrentUser: boolean;
  currentUserId?: string | null;
  otherParticipantName?: string;
  senderProfile?: UserProfile | null;
  otherParticipantLastReadAt?: string | null;
  seenByUsers?: SeenByUserEntry[];
  isLatestReadMessage?: boolean;
  readReceiptsEnabled?: boolean;
  isEditing?: boolean;
  isPinnedMessage?: boolean;
  onRetry?: (clientId: string) => void;
  onReply?: (message: ExtendedMessage) => void;
  onForward?: (message: ExtendedMessage) => void;
  onToggleStar?: (messageId: string) => void;
  onTogglePin?: (message: ExtendedMessage) => void;
  onStartEdit?: (messageId: string) => void;
  onCancelEdit?: () => void;
  onSaveEdit?: (messageId: string, newContent: string) => Promise<boolean>;
  onDelete?: (messageId: string) => Promise<boolean>;
  onDeleteForMe?: (messageId: string) => Promise<boolean>;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  onJumpToMessage?: (messageId: string) => void;
  onInspectProfile?: (profile: UserProfile) => void;
  searchHighlight?: string;
  isActiveSearchMatch?: boolean;
  showAvatar?: boolean;
  isAdminOverride?: boolean;
}

export function areReactionGroupsEqual(
  a?: MessageReactionGroup[],
  b?: MessageReactionGroup[]
): boolean {
  const listA = a || [];
  const listB = b || [];
  if (listA === listB) return true;
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    const rA = listA[i];
    const rB = listB[i];
    if (
      rA.emoji !== rB.emoji ||
      rA.count !== rB.count ||
      rA.hasReacted !== rB.hasReacted ||
      rA.userIds.length !== rB.userIds.length
    ) {
      return false;
    }
    for (let j = 0; j < rA.userIds.length; j++) {
      if (rA.userIds[j] !== rB.userIds[j]) return false;
    }
  }
  return true;
}

export function areAttachmentsEqual(
  a?: MessageAttachment[],
  b?: MessageAttachment[]
): boolean {
  const listA = a || [];
  const listB = b || [];
  if (listA === listB) return true;
  if (listA.length !== listB.length) return false;
  for (let i = 0; i < listA.length; i++) {
    const attA = listA[i];
    const attB = listB[i];
    if (
      attA.id !== attB.id ||
      attA.storage_path !== attB.storage_path ||
      attA.file_name !== attB.file_name ||
      attA.file_size !== attB.file_size ||
      attA.mime_type !== attB.mime_type ||
      attA.signedUrl !== attB.signedUrl
    ) {
      return false;
    }
  }
  return true;
}

function computeIsMessageSeen(
  message: ExtendedMessage,
  isCurrentUser: boolean,
  otherParticipantLastReadAt?: string | null,
  readReceiptsEnabled = true
): boolean {
  if (!readReceiptsEnabled) return false;
  const isSending = message.status === 'sending';
  const isError = message.status === 'error';
  if (!isCurrentUser || isSending || isError) return false;
  if (message.read_at) return true;
  if (!otherParticipantLastReadAt) return false;
  return (
    new Date(otherParticipantLastReadAt).getTime() >=
    new Date(message.created_at).getTime()
  );
}

function formatRemainingWindow(remainingMs: number): string {
  if (remainingMs <= 0) return '0s';
  const totalSec = Math.ceil(remainingMs / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function formatAutoDeleteCountdown(expiresAtIso: string, nowMs: number): string {
  const expiresMs = new Date(expiresAtIso).getTime();
  if (Number.isNaN(expiresMs)) return '';
  const remainingMs = Math.max(0, expiresMs - nowMs);
  if (remainingMs <= 0) return 'Expiring';
  const totalSec = Math.ceil(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  if (mins > 0) return totalSec < 600 ? `${mins}m ${secs}s` : `${mins}m`;
  return `${secs}s`;
}

/**
 * Custom domain-aware comparator for MessageBubble memoization.
 * Prevents re-renders across the message feed when unrelated messages,
 * typing indicators, or read-receipt cursors update in high-frequency group chats.
 */
export function areMessageBubblePropsEqual(
  prev: MessageBubbleProps,
  next: MessageBubbleProps
): boolean {
  if (
    prev.isCurrentUser !== next.isCurrentUser ||
    prev.currentUserId !== next.currentUserId ||
    prev.isLatestReadMessage !== next.isLatestReadMessage ||
    prev.readReceiptsEnabled !== next.readReceiptsEnabled ||
    prev.isEditing !== next.isEditing ||
    prev.isPinnedMessage !== next.isPinnedMessage ||
    prev.isActiveSearchMatch !== next.isActiveSearchMatch ||
    prev.searchHighlight !== next.searchHighlight ||
    prev.showAvatar !== next.showAvatar ||
    prev.otherParticipantName !== next.otherParticipantName ||
    prev.isAdminOverride !== next.isAdminOverride
  ) {
    return false;
  }

  const mA = prev.message;
  const mB = next.message;

  if (
    mA.id !== mB.id ||
    mA.client_id !== mB.client_id ||
    mA.content !== mB.content ||
    mA.message_type !== mB.message_type ||
    mA.status !== mB.status ||
    mA.error_message !== mB.error_message ||
    mA.created_at !== mB.created_at ||
    mA.edited_at !== mB.edited_at ||
    mA.deleted_at !== mB.deleted_at ||
    mA.expires_at !== mB.expires_at ||
    mA.ttl_seconds !== mB.ttl_seconds ||
    mA.read_at !== mB.read_at ||
    mA.read_by !== mB.read_by ||
    mA.reply_to_message_id !== mB.reply_to_message_id ||
    mA.is_encrypted !== mB.is_encrypted ||
    mA.e2ee_verified !== mB.e2ee_verified ||
    mA.is_forwarded !== mB.is_forwarded ||
    mA.is_starred !== mB.is_starred ||
    mA.is_media_purged_for_storage !== mB.is_media_purged_for_storage
  ) {
    return false;
  }

  // Compare effective "seen" boolean so older messages don't re-render when the conversation read cursor advances
  const prevSeen = computeIsMessageSeen(
    mA,
    prev.isCurrentUser,
    prev.otherParticipantLastReadAt,
    prev.readReceiptsEnabled !== false
  );
  const nextSeen = computeIsMessageSeen(
    mB,
    next.isCurrentUser,
    next.otherParticipantLastReadAt,
    next.readReceiptsEnabled !== false
  );
  if (prevSeen !== nextSeen) {
    return false;
  }

  const prevSeenCount = prev.seenByUsers?.length || 0;
  const nextSeenCount = next.seenByUsers?.length || 0;
  if (prevSeenCount !== nextSeenCount) {
    return false;
  }

  // Compare quoted reply preview
  const rA = mA.reply_to;
  const rB = mB.reply_to;
  if (Boolean(rA) !== Boolean(rB)) return false;
  if (
    rA &&
    rB &&
    (rA.id !== rB.id ||
      rA.sender_name !== rB.sender_name ||
      rA.content !== rB.content ||
      rA.deleted_at !== rB.deleted_at)
  ) {
    return false;
  }

  // Compare resolved sender profile (display name & avatar)
  const prevDisplayName =
    prev.senderProfile?.display_name || mA.sender_profile?.display_name || '';
  const nextDisplayName =
    next.senderProfile?.display_name || mB.sender_profile?.display_name || '';
  const prevAvatar =
    prev.senderProfile?.avatar_url || mA.sender_profile?.avatar_url || '';
  const nextAvatar =
    next.senderProfile?.avatar_url || mB.sender_profile?.avatar_url || '';
  if (prevDisplayName !== nextDisplayName || prevAvatar !== nextAvatar) {
    return false;
  }

  // Compare reactions and attachments
  if (!areReactionGroupsEqual(mA.reactions, mB.reactions)) {
    return false;
  }
  if (!areAttachmentsEqual(mA.attachments, mB.attachments)) {
    return false;
  }

  // Compare action handler references
  if (
    prev.onRetry !== next.onRetry ||
    prev.onReply !== next.onReply ||
    prev.onForward !== next.onForward ||
    prev.onToggleStar !== next.onToggleStar ||
    prev.onTogglePin !== next.onTogglePin ||
    prev.onStartEdit !== next.onStartEdit ||
    prev.onCancelEdit !== next.onCancelEdit ||
    prev.onSaveEdit !== next.onSaveEdit ||
    prev.onDelete !== next.onDelete ||
    prev.onDeleteForMe !== next.onDeleteForMe ||
    prev.onToggleReaction !== next.onToggleReaction ||
    prev.onJumpToMessage !== next.onJumpToMessage ||
    prev.onInspectProfile !== next.onInspectProfile
  ) {
    return false;
  }

  return true;
}

function MessageBubbleComponent({
  message,
  isCurrentUser,
  currentUserId,
  otherParticipantName,
  senderProfile,
  otherParticipantLastReadAt,
  seenByUsers = [],
  isLatestReadMessage = false,
  readReceiptsEnabled = true,
  isEditing = false,
  isPinnedMessage = false,
  onRetry,
  onReply,
  onForward,
  onToggleStar,
  onTogglePin,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onDeleteForMe,
  onToggleReaction,
  onJumpToMessage,
  onInspectProfile,
  searchHighlight,
  isActiveSearchMatch = false,
  showAvatar = true,
  isAdminOverride = false,
}: MessageBubbleProps) {
  const [copied, setCopied] = React.useState(false);
  const [showReactionPicker, setShowReactionPicker] = React.useState(false);
  const [showHoldMenu, setShowHoldMenu] = React.useState(false);
  const [showSeenByList, setShowSeenByList] = React.useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isDeletingForMe, setIsDeletingForMe] = React.useState(false);
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);
  const [nowTick, setNowTick] = React.useState(() => Date.now());

  // Right-Swipe to Reply state & Long-Press (Hold) gesture refs
  const [swipeOffsetX, setSwipeOffsetX] = React.useState(0);
  const holdTimerRef = React.useRef<number | null>(null);
  const gestureStartRef = React.useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });
  const bubbleContainerRef = React.useRef<HTMLDivElement>(null);

  const isSending = message.status === 'sending';
  const isError = message.status === 'error';
  const isDeleted = Boolean(message.deleted_at);

  const isSeen = computeIsMessageSeen(
    message,
    isCurrentUser,
    otherParticipantLastReadAt,
    readReceiptsEnabled
  );

  // Determine 5-minute Edit timeline & 5-minute after Seen Delete-From-Everyone timeline
  const createdAtMs = React.useMemo(
    () => new Date(message.created_at).getTime(),
    [message.created_at]
  );

  const seenAtIso = message.read_at || (isSeen ? otherParticipantLastReadAt : null);
  const seenAtMs = React.useMemo(
    () => (seenAtIso ? new Date(seenAtIso).getTime() : null),
    [seenAtIso]
  );

  const editRemainingMs = Math.max(0, createdAtMs + EDIT_MESSAGE_WINDOW_MS - nowTick);
  const canEditWithin5Min = Boolean(
    (isCurrentUser || isAdminOverride) &&
      !isDeleted &&
      !isSending &&
      !isError &&
      Boolean(message.content) &&
      message.message_type !== 'system' &&
      (editRemainingMs > 0 || isAdminOverride)
  );

  const deleteEveryoneRemainingMs =
    seenAtMs && !Number.isNaN(seenAtMs)
      ? Math.max(0, seenAtMs + DELETE_EVERYONE_AFTER_SEEN_WINDOW_MS - nowTick)
      : DELETE_EVERYONE_AFTER_SEEN_WINDOW_MS;

  const canDeleteForEveryone = Boolean(
    (isCurrentUser || isAdminOverride) &&
      !isDeleted &&
      !isSending &&
      !isError &&
      (!seenAtMs ||
        Number.isNaN(seenAtMs) ||
        deleteEveryoneRemainingMs > 0 ||
        isAdminOverride)
  );

  // Refresh countdown clock on-demand when hold/delete menu is open or when a disappearing message is in its final 60s
  React.useEffect(() => {
    const now = Date.now();
    const editExpiryRemaining =
      isCurrentUser && !isDeleted
        ? createdAtMs + EDIT_MESSAGE_WINDOW_MS - now
        : -1;
    const seenDeleteExpiryRemaining =
      isCurrentUser && !isDeleted && seenAtMs !== null
        ? seenAtMs + DELETE_EVERYONE_AFTER_SEEN_WINDOW_MS - now
        : -1;
    const autoDeleteRemaining =
      !isDeleted && message.expires_at
        ? new Date(message.expires_at).getTime() - now
        : Infinity;

    const isMenuOpen = showHoldMenu || showDeleteConfirm;
    const isFinalMinuteDisappearing =
      autoDeleteRemaining > 0 && autoDeleteRemaining <= 60_000;

    if (isMenuOpen || isFinalMinuteDisappearing) {
      const intervalId = window.setInterval(() => {
        if (typeof document !== 'undefined' && document.hidden) return;
        setNowTick(Date.now());
      }, 1000);
      return () => window.clearInterval(intervalId);
    }

    // Otherwise, schedule a single lightweight boundary timeout when edit/delete window or disappearing message expires
    const upcomingBoundaries = [
      editExpiryRemaining,
      seenDeleteExpiryRemaining,
      autoDeleteRemaining <= 600_000 ? autoDeleteRemaining : -1,
    ].filter((ms) => ms > 0 && Number.isFinite(ms));

    if (upcomingBoundaries.length === 0) return;

    const nextBoundaryMs = Math.min(...upcomingBoundaries) + 250;
    const timeoutId = window.setTimeout(() => {
      setNowTick(Date.now());
    }, nextBoundaryMs);

    return () => window.clearTimeout(timeoutId);
  }, [
    isCurrentUser,
    isDeleted,
    createdAtMs,
    seenAtMs,
    message.expires_at,
    showHoldMenu,
    showDeleteConfirm,
  ]);

  // Close hold menu on outside click
  React.useEffect(() => {
    if (!showHoldMenu) return;
    const onPointerDownOutside = (e: MouseEvent | TouchEvent) => {
      if (
        bubbleContainerRef.current &&
        !bubbleContainerRef.current.contains(e.target as Node)
      ) {
        setShowHoldMenu(false);
      }
    };
    document.addEventListener('mousedown', onPointerDownOutside);
    document.addEventListener('touchstart', onPointerDownOutside);
    return () => {
      document.removeEventListener('mousedown', onPointerDownOutside);
      document.removeEventListener('touchstart', onPointerDownOutside);
    };
  }, [showHoldMenu]);

  const clearHoldTimer = React.useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => clearHoldTimer();
  }, [clearHoldTimer]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (isEditing || isSending) return;
    const touch = e.touches[0];
    if (!touch) return;
    gestureStartRef.current = { x: touch.clientX, y: touch.clientY, active: true };
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      setNowTick(Date.now());
      setShowHoldMenu(true);
      setSwipeOffsetX(0);
      gestureStartRef.current.active = false;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(18);
        } catch {
          // Ignore vibration permission
        }
      }
    }, 420);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!gestureStartRef.current.active) return;
    const touch = e.touches[0];
    if (!touch) return;
    const dx = touch.clientX - gestureStartRef.current.x;
    const dy = touch.clientY - gestureStartRef.current.y;

    // Cancel long-press hold timer if finger moves more than 10px
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearHoldTimer();
    }

    // If vertical scroll dominates, abort swipe-to-reply
    if (Math.abs(dy) > 28 && Math.abs(dy) > Math.abs(dx)) {
      gestureStartRef.current.active = false;
      setSwipeOffsetX(0);
      return;
    }

    // Right-swipe to reply (dx > 0)
    if (dx > 6 && !isDeleted && onReply) {
      const clamped = Math.min(68, Math.round(dx * 0.82));
      setSwipeOffsetX(clamped);
    } else if (dx <= 0 && swipeOffsetX !== 0) {
      setSwipeOffsetX(0);
    }
  };

  const handleTouchEnd = () => {
    clearHoldTimer();
    if (swipeOffsetX >= 50 && !isDeleted && onReply) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(12);
        } catch {
          // Ignore
        }
      }
      onReply(message);
    }
    gestureStartRef.current.active = false;
    setSwipeOffsetX(0);
  };

  // Mouse pointer right-drag to reply & hold support on desktop/Hybrid touchscreens
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || isEditing || isSending) return;
    const targetTag = (e.target as HTMLElement)?.tagName?.toLowerCase();
    if (targetTag === 'button' || targetTag === 'textarea' || targetTag === 'input' || targetTag === 'a') {
      return;
    }
    gestureStartRef.current = { x: e.clientX, y: e.clientY, active: true };
    clearHoldTimer();
    holdTimerRef.current = window.setTimeout(() => {
      setNowTick(Date.now());
      setShowHoldMenu(true);
      setSwipeOffsetX(0);
      gestureStartRef.current.active = false;
    }, 450);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!gestureStartRef.current.active) return;
    const dx = e.clientX - gestureStartRef.current.x;
    const dy = e.clientY - gestureStartRef.current.y;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
      clearHoldTimer();
    }
    if (dx > 10 && Math.abs(dy) < 28 && !isDeleted && onReply) {
      setSwipeOffsetX(Math.min(68, Math.round(dx * 0.78)));
    }
  };

  const handleMouseUp = () => {
    clearHoldTimer();
    if (swipeOffsetX >= 50 && !isDeleted && onReply) {
      onReply(message);
    }
    gestureStartRef.current.active = false;
    setSwipeOffsetX(0);
  };

  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isEditing || isSending) return;
    e.preventDefault();
    clearHoldTimer();
    setNowTick(Date.now());
    setShowHoldMenu(true);
  };

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setShowHoldMenu(false);
      toast.success('Message copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error('Failed to copy');
    }
  };

  const handleSaveEdit = async (trimmed: string) => {
    if (!onSaveEdit) return;
    if (trimmed === message.content) {
      onCancelEdit?.();
      return;
    }

    setIsSavingEdit(true);
    try {
      const ok = await onSaveEdit(message.id, trimmed);
      if (ok) {
        toast.success('Message updated');
      } else {
        toast.error('Could not update message. Please try again.');
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteForEveryoneConfirmed = async () => {
    if (!onDelete) return;
    setIsDeleting(true);
    try {
      const success = await onDelete(message.id);
      if (success) {
        toast.success("Deleted From Everyone's");
      }
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
      setShowHoldMenu(false);
    }
  };

  const handleDeleteForMeConfirmed = async () => {
    if (!onDeleteForMe) return;
    setIsDeletingForMe(true);
    try {
      const success = await onDeleteForMe(message.id);
      if (success) {
        toast.success('Message deleted for you');
      }
    } finally {
      setIsDeletingForMe(false);
      setShowDeleteConfirm(false);
      setShowHoldMenu(false);
    }
  };

  const displayName =
    senderProfile?.display_name || message.sender_profile?.display_name || 'Encrypted User';
  const avatarUrl = senderProfile?.avatar_url || message.sender_profile?.avatar_url;
  const isSenderAdmin = isAdminUserProfile(senderProfile || message.sender_profile);

  const formattedTimestamp = React.useMemo(
    () => formatTimestamp(message.created_at),
    [message.created_at]
  );

  const readStatusTitle = isError
    ? 'Failed to send'
    : isSending
    ? 'Sending...'
    : !readReceiptsEnabled
    ? 'Sent • Read receipts disabled'
    : isSeen
    ? message.read_at
      ? `Read • ${formatTimestamp(message.read_at)}`
      : 'Read by recipient'
    : 'Sent • Not viewed yet';

  const isUnreadIncoming = !isCurrentUser && !isDeleted && !message.read_at;
  const userReactedEmojis = React.useMemo(
    () => (message.reactions || []).filter((r) => r.hasReacted).map((r) => r.emoji),
    [message.reactions]
  );

  const formatReactorTooltip = (emoji: string, userIds: string[]) => {
    const labels = userIds.map((uid) =>
      uid === currentUserId ? 'You' : otherParticipantName || displayName
    );
    return `${labels.join(' & ')} reacted with ${emoji}`;
  };

  const hasAttachments = Boolean(message.attachments && message.attachments.length > 0);

  const ephemeralStoryReaction = React.useMemo(
    () => parseEphemeralStoryReactionContent(message.content),
    [message.content]
  );

  // Ephemeral story reaction events expire automatically when their 24h story window ends
  if (ephemeralStoryReaction?.isExpired) {
    return null;
  }

  return (
    <div
      id={`msg-${message.id}`}
      ref={bubbleContainerRef}
      data-message-id={message.id}
      data-unread-incoming={isUnreadIncoming ? 'true' : undefined}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        if (gestureStartRef.current.active) {
          clearHoldTimer();
          gestureStartRef.current.active = false;
          setSwipeOffsetX(0);
        }
      }}
      onContextMenu={handleContextMenu}
      className={`group relative flex w-full min-w-0 max-w-full overflow-x-clip gap-2 sm:gap-3 px-2.5 sm:px-4 py-1.5 transition-colors select-none sm:select-text ${
        isCurrentUser ? 'justify-end' : 'justify-start'
      }`}
    >
      {/* Right-Swipe to Reply Visual Indicator Circle */}
      {swipeOffsetX > 8 && (
        <div
          style={{
            opacity: Math.min(1, swipeOffsetX / 48),
            transform: `translateX(${Math.min(28, swipeOffsetX * 0.45)}px) scale(${
              swipeOffsetX >= 50 ? 1.12 : 0.92
            })`,
          }}
          className={`pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 z-30 flex h-8 w-8 items-center justify-center rounded-full shadow-md transition-transform ${
            swipeOffsetX >= 50
              ? 'bg-[#6D5CE7] text-white ring-2 ring-[#D9F99D]'
              : 'bg-white/90 text-[#4E3EC8] dark:bg-[#252238] dark:text-[#D9F99D]'
          }`}
          aria-hidden="true"
        >
          <Reply className="h-4 w-4" />
        </div>
      )}

      {/* Incoming Message Avatar aligned near top */}
      {!isCurrentUser && showAvatar && (
        <div className="shrink-0 pt-0.5">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const resolvedProfile = senderProfile || message.sender_profile;
              if (resolvedProfile && onInspectProfile) {
                onInspectProfile(resolvedProfile);
              }
            }}
            title={`View ${displayName}'s profile & photo`}
            className="inline-flex items-center justify-center leading-none rounded-full transition-transform hover:scale-105 active:scale-95 focus:outline-none"
          >
            <Avatar
              src={avatarUrl}
              fallbackText={displayName}
              size="sm"
              className="ring-2 ring-white dark:ring-[#13131D]"
            />
          </button>
        </div>
      )}

      {/* Bubble Column with Right-Swipe Translation */}
      <div
        style={
          swipeOffsetX > 0
            ? {
                transform: `translate3d(${swipeOffsetX}px, 0, 0)`,
                transition: 'none',
              }
            : undefined
        }
        className={`relative flex min-w-0 flex-col transition-transform duration-150 ${
          isCurrentUser
            ? 'max-w-[88%] sm:max-w-[75%] md:max-w-[68%] items-end'
            : showAvatar
            ? 'max-w-[calc(100%-2.75rem)] sm:max-w-[75%] md:max-w-[68%] items-start'
            : 'max-w-[88%] sm:max-w-[75%] md:max-w-[68%] items-start'
        }`}
      >
        {/* Author + Timestamp Header Row ABOVE Bubble */}
        <div
          className={`mb-1 flex flex-wrap items-center gap-x-1 sm:gap-x-1.5 gap-y-0.5 px-0.5 text-[0.6875rem] max-w-full min-w-0 select-none ${
            isCurrentUser ? 'justify-end' : 'justify-start'
          }`}
        >
          {isCurrentUser && (
            <span
              className="inline-flex shrink-0 items-center gap-1"
              title={readStatusTitle}
              aria-label={readStatusTitle}
            >
              {isSending && <Clock className="h-3 w-3 animate-pulse text-[#9D98B5]" />}
              {!isSending && !isError && (
                <>
                  {isSeen ? (
                    <span className="inline-flex items-center gap-0.5 text-[#3B82F6] dark:text-[#60A5FA]">
                      <CheckCheck className="h-3.5 w-3.5 stroke-[2.4]" />
                      {isLatestReadMessage && (
                        <span className="text-[0.625rem] font-semibold tracking-tight whitespace-nowrap">
                          Seen
                        </span>
                      )}
                    </span>
                  ) : (
                    <Check className="h-3 w-3 text-[#9D98B5] stroke-[2.2]" />
                  )}
                </>
              )}
              {isError && <AlertCircle className="h-3.5 w-3.5 text-red-500" />}
            </span>
          )}

          {!isCurrentUser && (senderProfile || message.sender_profile) && onInspectProfile ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const resolvedProfile = senderProfile || message.sender_profile;
                if (resolvedProfile) onInspectProfile(resolvedProfile);
              }}
              className="max-w-[8.25rem] sm:max-w-[16rem] truncate whitespace-nowrap font-semibold text-[0.75rem] text-[#1D1B2B] hover:text-[#6D5CE7] hover:underline dark:text-[#F4F3FA] dark:hover:text-[#D9F99D]"
            >
              {displayName}
            </button>
          ) : (
            <span className="max-w-[8.25rem] sm:max-w-[16rem] truncate whitespace-nowrap font-semibold text-[0.75rem] text-[#1D1B2B] dark:text-[#F4F3FA]">
              {isCurrentUser ? (
                <>
                  <span className="sm:hidden">You</span>
                  <span className="hidden sm:inline">{displayName} (You)</span>
                </>
              ) : (
                displayName
              )}
            </span>
          )}

          {isSenderAdmin && <AdminBadge size="xs" />}

          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap">
            <span className="shrink-0 text-[#C7C3DA] dark:text-[#4F4B6B]" aria-hidden="true">
              •
            </span>

            <span className="shrink-0 whitespace-nowrap font-mono text-[0.65625rem] tabular-nums text-[#9B96B0] dark:text-[#7E7998]">
              {formattedTimestamp}
            </span>

            {!isDeleted && (
              <span
                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[0.58rem] font-mono tracking-tight ${
                  message.e2ee_verified !== false
                    ? 'text-emerald-600/85 dark:text-[#D9F99D]/85 reading:text-[#4F6815]'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
                title={
                  message.e2ee_verified !== false
                    ? 'Private Message Lock • High Security Verified'
                    : 'Protected message • Unverified device'
                }
              >
                <Lock className="h-2.5 w-2.5 shrink-0" />
                <span className="hidden sm:inline">Protected</span>
              </span>
            )}
          </span>

          {!isDeleted && message.expires_at && (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-[#E2DCFB] bg-[#F5F2FF] px-1.5 py-0.5 font-mono text-[0.58rem] font-semibold tracking-tight text-[#5E4AE3] dark:border-[#352F52] dark:bg-[#231F38] dark:text-[#D9F99D]"
              title={`Disappearing message • Auto-deletes in ${formatAutoDeleteCountdown(
                message.expires_at,
                nowTick
              )}`}
            >
              <Timer className="h-2.5 w-2.5 shrink-0" />
              <span>{formatAutoDeleteCountdown(message.expires_at, nowTick)}</span>
            </span>
          )}

          {message.edited_at && !isDeleted && (
            <span className="text-[0.625rem] italic text-[#9B96B0] dark:text-[#7E7998]">
              (edited)
            </span>
          )}

          {!isDeleted && message.is_starred && (
            <span
              className="inline-flex items-center gap-0.5 rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[0.58rem] font-semibold text-amber-600 dark:text-amber-300"
              title="Starred message"
            >
              <Star className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
              <span>Starred</span>
            </span>
          )}

          {!isDeleted && isPinnedMessage && (
            <span
              className="inline-flex items-center gap-0.5 rounded-full bg-violet-500/15 px-1.5 py-0.5 text-[0.58rem] font-semibold text-violet-600 dark:text-[#D9F99D]"
              title="Pinned in conversation"
            >
              <Pin className="h-2.5 w-2.5" />
              <span>Pinned</span>
            </span>
          )}
        </div>

        {/* WhatsApp-Style Long-Press (Hold) Context Action Sheet */}
        <AnimatePresence>
          {showHoldMenu && !isEditing && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 6 }}
              transition={{ duration: 0.15 }}
              onClick={(e) => e.stopPropagation()}
              className="mb-2 z-30 w-[min(16rem,calc(100vw-2.5rem))] max-w-full rounded-2xl border border-[#E5E1F6] bg-white/98 p-2 shadow-2xl backdrop-blur-md dark:border-[#2F2B46] dark:bg-[#1B192B]/98"
            >
              {/* Quick Emoji Bar inside Hold Menu */}
              {!isDeleted && onToggleReaction && (
                <div className="mb-1.5 flex items-center justify-between gap-1 rounded-xl bg-[#F6F4FF] px-2 py-1.5 dark:bg-[#25223A]">
                  {QUICK_REACTION_EMOJIS.slice(0, 6).map((emoji) => {
                    const isReacted = userReactedEmojis.includes(emoji);
                    return (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          onToggleReaction(message.id, emoji);
                          setShowHoldMenu(false);
                        }}
                        className={`flex h-7 w-7 items-center justify-center rounded-full text-base transition-transform hover:scale-125 active:scale-90 cursor-pointer ${
                          isReacted
                            ? 'bg-[#E5DCFF] ring-1 ring-[#6D5CE7] dark:bg-[#352E5E] dark:ring-[#D9F99D]'
                            : ''
                        }`}
                      >
                        {emoji}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="space-y-0.5 text-xs">
                {/* Who Seen My Message Section inside Click & Hold Menu */}
                {!isDeleted && (
                  <div className="mb-1 rounded-xl border border-[#ECE8FB] bg-[#FAF9FF] p-1.5 dark:border-[#2F2B46] dark:bg-[#221F36]">
                    <button
                      type="button"
                      onClick={() => setShowSeenByList((prev) => !prev)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 font-semibold text-[#1D1B2B] hover:bg-[#EFEAFF] dark:text-[#F4F3FA] dark:hover:bg-[#2C2847] cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Eye className="h-3.5 w-3.5 text-[#3B82F6] dark:text-[#38BDF8]" />
                        <span>Who Seen Message</span>
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#3B82F6]/15 px-2 py-0.5 font-mono text-[0.625rem] font-bold text-[#2563EB] dark:bg-[#38BDF8]/20 dark:text-[#38BDF8]">
                        <CheckCheck className="h-3 w-3" />
                        <span>{seenByUsers.length}</span>
                      </span>
                    </button>

                    {showSeenByList && (
                      <div className="mt-1.5 max-h-36 space-y-1 overflow-y-auto border-t border-[#E6E1F8] pt-1.5 px-1 dark:border-[#342F50]">
                        {seenByUsers.length === 0 ? (
                          <p className="py-1.5 text-center text-[0.6875rem] text-[#8E89A6] dark:text-[#9D98B5]">
                            No one has seen this message yet
                          </p>
                        ) : (
                          seenByUsers.map((viewer) => (
                            <div
                              key={viewer.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1.5 dark:bg-[#191729]"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <Avatar
                                  src={viewer.avatarUrl}
                                  fallbackText={viewer.displayName}
                                  size="xs"
                                />
                                <div className="min-w-0">
                                  <p className="truncate text-[0.71875rem] font-semibold text-[#1D1B2B] dark:text-white">
                                    {viewer.displayName}
                                  </p>
                                  {viewer.username && (
                                    <p className="truncate text-[0.59375rem] text-[#7D7896] dark:text-[#A49FC0]">
                                      @{viewer.username}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <span className="shrink-0 font-mono text-[0.59375rem] font-medium text-[#3B82F6] dark:text-[#38BDF8]">
                                {viewer.seenAt ? formatTimestamp(viewer.seenAt) : 'Seen'}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                )}

                {!isDeleted && onReply && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHoldMenu(false);
                      onReply(message);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium text-[#1D1B2B] hover:bg-[#F3F0FF] dark:text-[#F4F3FA] dark:hover:bg-[#28253E] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Reply className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#C5BAFF]" />
                      <span>Reply</span>
                    </span>
                    <span className="text-[0.625rem] text-[#8E89A6]">Swipe right</span>
                  </button>
                )}

                {!isDeleted && onToggleStar && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHoldMenu(false);
                      onToggleStar(message.id);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium text-[#1D1B2B] hover:bg-[#F3F0FF] dark:text-[#F4F3FA] dark:hover:bg-[#28253E] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Star
                        className={`h-3.5 w-3.5 ${
                          message.is_starred
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-amber-500'
                        }`}
                      />
                      <span>{message.is_starred ? 'Unstar Message' : 'Star Message'}</span>
                    </span>
                  </button>
                )}

                {!isDeleted && onTogglePin && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHoldMenu(false);
                      onTogglePin(message);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium text-[#1D1B2B] hover:bg-[#F3F0FF] dark:text-[#F4F3FA] dark:hover:bg-[#28253E] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Pin className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#D9F99D]" />
                      <span>{isPinnedMessage ? 'Unpin Message' : 'Pin Message'}</span>
                    </span>
                  </button>
                )}

                {!isDeleted && onForward && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHoldMenu(false);
                      onForward(message);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium text-[#1D1B2B] hover:bg-[#F3F0FF] dark:text-[#F4F3FA] dark:hover:bg-[#28253E] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Forward className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#D9F99D]" />
                      <span>Forward Message</span>
                    </span>
                  </button>
                )}

                {(isCurrentUser || isAdminOverride) &&
                  !isDeleted &&
                  Boolean(message.content) &&
                  onStartEdit && (
                    <button
                      type="button"
                      disabled={!canEditWithin5Min}
                      onClick={() => {
                        if (!canEditWithin5Min) return;
                        setShowHoldMenu(false);
                        onStartEdit(message.id);
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium text-[#1D1B2B] hover:bg-[#F3F0FF] disabled:opacity-45 dark:text-[#F4F3FA] dark:hover:bg-[#28253E] cursor-pointer"
                    >
                      <span className="flex items-center gap-2">
                        <Pencil className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#C5BAFF]" />
                        <span>Edit Message</span>
                      </span>
                      <span className="font-mono text-[0.625rem] text-[#7D7896] dark:text-[#A8A3C2]">
                        {isAdminOverride
                          ? 'Admin Override'
                          : canEditWithin5Min
                          ? `${formatRemainingWindow(editRemainingMs)} left`
                          : '5m expired'}
                      </span>
                    </button>
                  )}

                {!isDeleted && message.content && (
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-medium text-[#1D1B2B] hover:bg-[#F3F0FF] dark:text-[#F4F3FA] dark:hover:bg-[#28253E] cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Copy className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#C5BAFF]" />
                      <span>Copy Text</span>
                    </span>
                  </button>
                )}

                {(onDeleteForMe || ((isCurrentUser || isAdminOverride) && onDelete)) && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowHoldMenu(false);
                      setNowTick(Date.now());
                      setShowDeleteConfirm(true);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 font-semibold text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/50 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Options...</span>
                    </span>
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Dual Delete Options Modal Card ("Delete From Me" & "Delete From Everyone's") */}
        {showDeleteConfirm && (
          <div className="mb-2 w-[min(17.1875rem,calc(100vw-3rem))] max-w-full rounded-2xl border border-red-200 bg-white p-3.5 shadow-xl dark:border-red-900/60 dark:bg-[#1B1929] text-xs z-30">
            <div className="flex items-center justify-between mb-1.5">
              <p className="font-bold text-[#1D1B2B] dark:text-white">
                Delete message?
              </p>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="rounded-full p-0.5 text-[#8D89A6] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-[0.6875rem] text-[#7D7896] dark:text-[#A49FC0] mb-3 leading-relaxed">
              {isAdminOverride
                ? "Super Admin Override • You can delete this message from everyone's view or just for yourself."
                : isCurrentUser
                ? seenAtMs
                  ? canDeleteForEveryone
                    ? `Seen by recipient • Delete From Everyone's available for ${formatRemainingWindow(
                        deleteEveryoneRemainingMs
                      )}`
                    : "5-minute window after recipient seen has expired for Delete From Everyone's."
                  : "Not seen yet • You can delete for everyone or just for yourself."
                : 'Remove this message from your view on this device & account.'}
            </p>

            <div className="flex flex-col gap-1.5">
              {(isCurrentUser || isAdminOverride) && onDelete && !isDeleted && (
                <button
                  type="button"
                  onClick={() => void handleDeleteForEveryoneConfirmed()}
                  disabled={isDeleting || isDeletingForMe || !canDeleteForEveryone}
                  className="flex w-full items-center justify-between rounded-xl bg-red-600 px-3 py-2 text-[0.71875rem] font-semibold text-white hover:bg-red-700 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {isDeleting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                    <span>Delete From Everyone&apos;s</span>
                  </span>
                  {isAdminOverride ? (
                    <span className="font-mono text-[0.625rem] opacity-90">Admin</span>
                  ) : (
                    seenAtMs &&
                    canDeleteForEveryone && (
                      <span className="font-mono text-[0.625rem] opacity-90">
                        {formatRemainingWindow(deleteEveryoneRemainingMs)}
                      </span>
                    )
                  )}
                </button>
              )}

              {onDeleteForMe && (
                <button
                  type="button"
                  onClick={() => void handleDeleteForMeConfirmed()}
                  disabled={isDeleting || isDeletingForMe}
                  className="flex w-full items-center justify-between rounded-xl border border-[#E4E0F5] bg-[#F8F7FD] px-3 py-2 text-[0.71875rem] font-semibold text-[#1D1B2B] hover:bg-[#EFEAFF] dark:border-[#322E4B] dark:bg-[#252238] dark:text-white dark:hover:bg-[#2F2B47] transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {isDeletingForMe ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#D9F99D]" />
                    )}
                    <span>Delete From Me</span>
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting || isDeletingForMe}
                className="mt-0.5 rounded-xl py-1.5 text-center text-[0.6875rem] font-medium text-[#6C6786] hover:bg-black/5 dark:text-[#B8B3D1] dark:hover:bg-white/8 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Signature Message Bubble Card (Harmonized Sent Gradient & Clean Received Surface) */}
        <div
          className={`relative min-w-0 max-w-full overflow-hidden rounded-2xl text-[0.8125rem] sm:text-[0.84375rem] leading-relaxed transition-colors ${
            hasAttachments &&
            !isDeleted &&
            !isEditing &&
            !message.content &&
            !message.reply_to &&
            !message.is_forwarded
              ? 'p-1.5 sm:p-2'
              : 'px-3 py-2 sm:px-4 sm:py-2.5'
          } ${
            isDeleted
              ? 'border border-slate-200 bg-slate-100/80 text-slate-500 dark:border-slate-700/70 dark:bg-slate-800/60 dark:text-slate-400 reading:border-[#DFD1B9] reading:bg-[#F2E9D8] reading:text-[#86725B]'
              : isCurrentUser
              ? isError
                ? 'border border-red-300 bg-red-50 text-red-950 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200 rounded-tr-sm'
                : 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-sm reading:from-[#7A542E] reading:to-[#5E3F1F] reading:text-[#FFFBF4] rounded-tr-sm'
              : 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm border border-slate-100 dark:border-slate-700/60 reading:bg-[#FCF8F0] reading:text-[#2B231A] reading:border-[#E5D7BF] rounded-tl-sm'
          } ${
            isActiveSearchMatch
              ? 'ring-2 ring-[#D9F99D] ring-offset-2 ring-offset-white dark:ring-offset-[#0F172A]'
              : ''
          }`}
        >
          {/* WhatsApp-Style Forwarded Message Indicator */}
          {message.is_forwarded && !isDeleted && (
            <div
              className={`mb-1 flex items-center gap-1 text-[0.65625rem] italic select-none ${
                isCurrentUser
                  ? 'text-white/80'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Forward className="h-3 w-3 shrink-0" />
              <span>Forwarded</span>
            </div>
          )}

          {/* Quoted Message Preview inside bubble */}
          {message.reply_to && !isDeleted && (
            <div
              onClick={() => onJumpToMessage?.(message.reply_to!.id)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onJumpToMessage?.(message.reply_to!.id);
                }
              }}
              className={`mb-2 min-w-0 max-w-full overflow-hidden cursor-pointer rounded-xl border px-3 py-1.5 text-[0.6875rem] transition-colors select-none text-left ${
                isCurrentUser
                  ? 'border-white/20 bg-white/12 text-white/90 hover:bg-white/20'
                  : 'border-slate-200/80 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-200 dark:hover:bg-slate-900/90'
              }`}
              title="Click to view quoted message"
            >
              <div
                className={`flex items-center gap-1 min-w-0 font-semibold text-[0.65625rem] ${
                  isCurrentUser
                    ? 'text-[#D9F99D]'
                    : 'text-violet-600 dark:text-violet-300'
                }`}
              >
                <CornerDownRight className="h-2.5 w-2.5 shrink-0" />
                <span className="truncate">{message.reply_to.sender_name || 'Protected User'}</span>
              </div>
              <p
                className={`line-clamp-2 mt-0.5 break-words [overflow-wrap:anywhere] ${
                  isCurrentUser
                    ? 'text-white/80'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {message.reply_to.deleted_at
                  ? "Deleted From Everyone's"
                  : message.reply_to.content || '[Protected attachment]'}
              </p>
            </div>
          )}

          {/* Inline Edit View */}
          {isEditing && !isDeleted ? (
            <InlineMessageEditor
              initialContent={message.content || ''}
              onSave={handleSaveEdit}
              onCancel={() => onCancelEdit?.()}
              isSaving={isSavingEdit}
            />
          ) : isDeleted ? (
            <span className="inline-flex items-center gap-1.5 italic">
              <Ban className="h-3.5 w-3.5 shrink-0 opacity-75" />
              <span>Deleted From Everyone&apos;s</span>
            </span>
          ) : (
            <div className="flex min-w-0 max-w-full flex-col">
              {hasAttachments && message.attachments && (
                message.view_once ? (
                  <ViewOnceMediaGate
                    conversationId={message.conversation_id}
                    messageId={message.id}
                    currentUserId={currentUserId}
                    isCurrentUser={isCurrentUser}
                    attachments={message.attachments}
                    viewedBy={message.viewed_by}
                  />
                ) : (
                  <AttachmentRenderer
                    attachments={message.attachments}
                    isCurrentUser={isCurrentUser}
                    hasTextContent={Boolean(message.content)}
                  />
                )
              )}
              {ephemeralStoryReaction ? (
                <div
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2 ${
                    isCurrentUser
                      ? 'border-white/20 bg-black/20 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-900 dark:border-slate-700 dark:bg-slate-900/60 dark:text-white'
                  }`}
                >
                  <motion.div
                    initial={{ scale: 0.6, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-violet-500/15 text-2xl shadow-inner ring-1 ring-violet-500/25"
                  >
                    {ephemeralStoryReaction.payload.emoji}
                  </motion.div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className={`h-3 w-3 shrink-0 ${
                          isCurrentUser
                            ? 'text-[#D9F99D]'
                            : 'text-violet-600 dark:text-[#D9F99D]'
                        }`}
                      />
                      <span
                        className={`text-[0.6875rem] font-bold tracking-tight ${
                          isCurrentUser
                            ? 'text-[#D9F99D]'
                            : 'text-violet-600 dark:text-[#D9F99D]'
                        }`}
                      >
                        Ephemeral Story Reaction · 24h
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[0.71875rem] font-medium opacity-90">
                      {ephemeralStoryReaction.payload.storyExcerpt ||
                        `${ephemeralStoryReaction.payload.mediaType.toUpperCase()} Story`}
                    </p>
                  </div>
                </div>
              ) : message.is_media_purged_for_storage ||
                message.content === MEDIA_STORAGE_SHORTAGE_NOTICE ? (
                <div
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-[0.71875rem] italic ${
                    isCurrentUser
                      ? 'border-white/25 bg-black/20 text-white/95'
                      : 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <HardDrive className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>{MEDIA_STORAGE_SHORTAGE_NOTICE}</span>
                </div>
              ) : (
                message.content && (
                  <FormattedMessageText
                    text={message.content}
                    searchHighlight={searchHighlight}
                    hasAttachments={hasAttachments}
                    isCurrentUser={isCurrentUser}
                  />
                )
              )}

              {/* Bottom-Right Real-Time Visual Read Receipt (Single / Double Checkmarks) */}
              {isCurrentUser && !isError && (
                <div
                  className="mt-1 flex items-center justify-end gap-1 select-none text-[0.625rem]"
                  title={readStatusTitle}
                >
                  {message.is_starred && (
                    <Star className="h-2.5 w-2.5 fill-amber-300 text-amber-300" />
                  )}
                  {message.is_silent && (
                    <span title="Sent silently" className="inline-flex items-center">
                      <BellOff className="h-2.5 w-2.5 text-white/70" />
                    </span>
                  )}
                  <span className="font-mono text-white/75">{formattedTimestamp}</span>
                  {isSending ? (
                    <Clock className="h-3 w-3 animate-pulse text-white/75" />
                  ) : isSeen ? (
                    <span
                      key="seen-double-check"
                      className="inline-flex items-center gap-0.5 text-[#D9F99D] transition-transform duration-150 ease-out"
                    >
                      <CheckCheck className="h-3.5 w-3.5 stroke-[2.5]" />
                      {isLatestReadMessage && (
                        <span className="font-semibold tracking-tight">Seen</span>
                      )}
                    </span>
                  ) : (
                    <span
                      key="sent-single-check"
                      className="inline-flex items-center text-white/80"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[2.3]" />
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Reaction Badges Row with GPU-Accelerated Transitions & Quick Add Chip */}
        {message.reactions && message.reactions.length > 0 && !isDeleted && (
          <div
            className={`mt-1.5 flex flex-wrap items-center gap-1 ${
              isCurrentUser ? 'justify-end' : 'justify-start'
            }`}
          >
            {message.reactions.map((group) => (
              <button
                key={group.emoji}
                type="button"
                onClick={() => onToggleReaction?.(message.id, group.emoji)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.71875rem] transition-[transform,background-color] duration-150 ease-out hover:scale-105 active:scale-92 cursor-pointer ${
                  group.hasReacted
                    ? 'border border-[#B7A6FF] bg-[#F1EEFF] text-[#3E3285] font-semibold dark:border-[#7B68EE] dark:bg-[#2E2754] dark:text-[#E2DCFF] shadow-2xs'
                    : 'border border-[#E7E5F4] bg-white text-[#403C59] hover:bg-[#F7F6FC] dark:border-[#2C2A3F] dark:bg-[#1E1C2E] dark:text-[#D4D0E8] dark:hover:bg-[#27243A]'
                }`}
                title={formatReactorTooltip(group.emoji, group.userIds)}
                aria-label={formatReactorTooltip(group.emoji, group.userIds)}
              >
                <span className="leading-none">{group.emoji}</span>
                <span className="text-[0.625rem] font-mono tabular-nums">{group.count}</span>
              </button>
            ))}

            {!isSending && !isError && onToggleReaction && (
              <button
                type="button"
                onClick={() => setShowReactionPicker((prev) => !prev)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-[#D8D4EB] bg-white/80 text-[#7D7896] hover:border-[#9E8DF5] hover:bg-[#F3F0FF] hover:text-[#4E3EC8] dark:border-[#34304B] dark:bg-[#1B192B] dark:text-[#9D98B5] dark:hover:border-[#6E5CE6] dark:hover:text-[#D9F99D] transition-[transform,colors] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
                title="Add another reaction"
                aria-label="Add another reaction"
              >
                <Plus className="h-3 w-3" />
              </button>
            )}
          </div>
        )}

        {/* Failed send retry banner */}
        {isCurrentUser && isError && message.client_id && (
          <div className="mt-1 flex max-w-full flex-wrap items-center justify-end gap-x-2 gap-y-0.5 text-right text-[0.6875rem] text-red-600 dark:text-red-400">
            <span className="break-words [overflow-wrap:anywhere]">{message.error_message || 'Could not deliver.'}</span>
            {onRetry && (
              <button
                type="button"
                onClick={() => onRetry(message.client_id!)}
                className="inline-flex shrink-0 items-center gap-1 font-semibold underline hover:text-red-700 dark:hover:text-red-300 transition-transform duration-150 active:scale-95 cursor-pointer"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Retry</span>
              </button>
            )}
          </div>
        )}

        {/* Real-Time Hover Quick-Emoji Reaction & Action Toolbar (desktop hover; mobile uses hold menu + swipe) */}
        {!isDeleted && !isEditing && !isSending && !isError && (
          <div
            className={`absolute -top-3 max-w-[calc(100vw-2rem)] items-center gap-0.5 rounded-full border border-[#E6E3F4] bg-white/96 backdrop-blur-md px-1.5 py-0.5 shadow-lg dark:border-[#2F2C45] dark:bg-[#1D1B2D]/96 z-20 ${
              showReactionPicker ? 'flex' : 'hidden sm:group-hover:flex sm:group-focus-within:flex'
            } ${isCurrentUser ? 'right-1' : 'left-1'}`}
          >
            {/* Direct Hover Quick Emoji Reactions (One-Click Instant Real-Time Sync) */}
            {onToggleReaction && (
              <div className="flex items-center gap-0.5 pr-1 border-r border-[#EAE7F6] dark:border-[#2E2B44]">
                {QUICK_REACTION_EMOJIS.slice(0, 6).map((emoji) => {
                  const isReacted = userReactedEmojis.includes(emoji);
                  return (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => onToggleReaction(message.id, emoji)}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[0.84375rem] leading-none transition-[transform,background-color] duration-150 ease-out hover:scale-125 active:scale-90 cursor-pointer ${
                        isReacted
                          ? 'bg-[#EFEAFF] ring-1 ring-[#7A68F0] dark:bg-[#2F2952] dark:ring-[#D9F99D]'
                          : 'hover:bg-[#F4F1FF] dark:hover:bg-[#292640]'
                      }`}
                      title={`React with ${emoji}`}
                      aria-label={`React with ${emoji}`}
                    >
                      {emoji}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Full All-Emoji Reaction Picker Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowReactionPicker((prev) => !prev)}
                className={`rounded-full p-1.5 transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer ${
                  showReactionPicker
                    ? 'bg-[#F3F0FF] text-[#4E3EC8] dark:bg-[#2C2845] dark:text-[#D9F99D]'
                    : 'text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white'
                }`}
                title="More emoji reactions"
                aria-label="More emoji reactions"
              >
                <Smile className="h-3.5 w-3.5" />
              </button>

              <QuickReactionPicker
                open={showReactionPicker}
                align={isCurrentUser ? 'right' : 'left'}
                activeEmojis={userReactedEmojis}
                onSelect={(emoji) => onToggleReaction?.(message.id, emoji)}
                onClose={() => setShowReactionPicker(false)}
              />
            </div>

            {/* Reply Button */}
            {onReply && (
              <button
                type="button"
                onClick={() => onReply(message)}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
                title="Reply (or swipe right)"
                aria-label="Reply to message"
              >
                <Reply className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Star / Unstar Message Button */}
            {onToggleStar && (
              <button
                type="button"
                onClick={() => onToggleStar(message.id)}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-amber-500 dark:hover:bg-[#2C2845] dark:hover:text-amber-300 transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
                title={message.is_starred ? 'Unstar message' : 'Star message'}
                aria-label={message.is_starred ? 'Unstar message' : 'Star message'}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    message.is_starred ? 'fill-amber-400 text-amber-400' : ''
                  }`}
                />
              </button>
            )}

            {/* Pin / Unpin Message Button */}
            {onTogglePin && (
              <button
                type="button"
                onClick={() => onTogglePin(message)}
                className={`rounded-full p-1.5 transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer ${
                  isPinnedMessage
                    ? 'bg-[#F3F0FF] text-[#4E3EC8] dark:bg-[#2C2845] dark:text-[#D9F99D]'
                    : 'text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white'
                }`}
                title={isPinnedMessage ? 'Unpin message' : 'Pin message'}
                aria-label={isPinnedMessage ? 'Unpin message' : 'Pin message'}
              >
                <Pin className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Forward Button */}
            {onForward && (
              <button
                type="button"
                onClick={() => onForward(message)}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
                title="Forward message"
                aria-label="Forward message"
              >
                <Forward className="h-3.5 w-3.5" />
              </button>
            )}

            {/* Edit Button (Own text messages within 5 minutes OR Super Admin override on any message) */}
            {(isCurrentUser || isAdminOverride) &&
              Boolean(message.content) &&
              onStartEdit &&
              canEditWithin5Min && (
                <button
                  type="button"
                  onClick={() => onStartEdit(message.id)}
                  className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
                  title={
                    isAdminOverride
                      ? 'Edit message (Super Admin Override)'
                      : `Edit message (${formatRemainingWindow(editRemainingMs)} left)`
                  }
                  aria-label="Edit message"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}

            {/* Copy Button */}
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
              title="Copy message"
              aria-label="Copy message"
            >
              {copied ? (
                <CheckCheck className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>

            {/* Delete Button (Opens Delete From Me / Delete From Everyone's options) */}
            {(onDeleteForMe || ((isCurrentUser || isAdminOverride) && onDelete)) && (
              <button
                type="button"
                onClick={() => {
                  setNowTick(Date.now());
                  setShowDeleteConfirm(true);
                }}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 transition-[transform,background-color,color] duration-150 ease-out hover:scale-110 active:scale-90 cursor-pointer"
                title="Delete message options"
                aria-label="Delete message options"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export const MessageBubble = React.memo(
  MessageBubbleComponent,
  areMessageBubblePropsEqual
);

/**
 * Memoized centered date separator over hairline rule
 */
export const DateSeparator = React.memo(function DateSeparator({
  dateString,
  dateStr,
}: {
  dateString?: string;
  dateStr?: string;
}) {
  const rawDate = dateString || dateStr || '';
  const formatted = React.useMemo(() => {
    if (!rawDate) return '';
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) return rawDate;
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Today';
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  }, [rawDate]);

  return (
    <div className="relative my-4 flex items-center justify-center px-6">
      <div className="absolute inset-x-6 flex items-center" aria-hidden="true">
        <div className="w-full border-t border-[#ECEAF7] dark:border-[#242236]" />
      </div>
      <div className="relative rounded-full bg-white/95 px-3 py-0.5 text-[0.6875rem] font-medium text-[#8C87A6] dark:bg-[#13131D]/95 dark:text-[#7E7998]">
        {formatted}
      </div>
    </div>
  );
});

/**
 * Memoized system event banner for group chat announcements
 */
export const SystemMessagePill = React.memo(function SystemMessagePill({
  content,
}: {
  content: string | null;
}) {
  return (
    <div className="my-2 flex justify-center px-4">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E3F7] bg-[#F7F5FF]/90 px-3.5 py-1 text-[0.6875rem] font-medium text-[#5B5382] shadow-2xs dark:border-[#2C2845] dark:bg-[#1E1C30]/90 dark:text-[#C5BFE2]">
        <Users className="h-3 w-3 text-[#7A68F0] dark:text-[#D9F99D]" />
        <span>{content}</span>
      </span>
    </div>
  );
});
