'use client';

import * as React from 'react';
import { Avatar } from '@/components/ui/avatar';
import { formatTimestamp } from '@/lib/services/conversation-service';
import { MAX_MESSAGE_LENGTH } from '@/lib/services/message-service';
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
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { toast } from 'sonner';
import { AttachmentRenderer } from '@/components/chat/media/attachment-renderer';
import {
  QuickReactionPicker,
  QUICK_REACTION_EMOJIS,
} from '@/components/chat/emoji-reaction-picker';
import { parseEphemeralStoryReactionContent } from '@/lib/services/story-service';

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
}: {
  text: string;
  searchHighlight?: string;
  hasAttachments: boolean;
}) {
  const renderedNodes = React.useMemo(() => {
    const parts = text.split(/(@[a-zA-Z0-9_.-]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('@') && part.length > 1) {
        return (
          <span
            key={idx}
            className={
              idx % 2 === 1 && idx > 2
                ? 'font-medium text-[#FCD34D]'
                : 'font-medium text-[#8EC5FF]'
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
  }, [text, searchHighlight]);

  return (
    <p className={`whitespace-pre-wrap break-words ${hasAttachments ? 'mt-1.5' : ''}`}>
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
    <div className="w-full min-w-[220px] sm:min-w-[280px]">
      <textarea
        ref={textareaRef}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={handleKeyDown}
        rows={2}
        maxLength={MAX_MESSAGE_LENGTH}
        className="w-full resize-none rounded-xl border border-white/20 bg-[#252336] p-2.5 text-xs text-white placeholder:text-[#9D98B5] focus:border-[#B5A8FF] focus:outline-none"
      />
      <div className="mt-2 flex items-center justify-between text-[10px]">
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

export interface MessageBubbleProps {
  message: ExtendedMessage;
  isCurrentUser: boolean;
  currentUserId?: string | null;
  otherParticipantName?: string;
  senderProfile?: UserProfile | null;
  otherParticipantLastReadAt?: string | null;
  isLatestReadMessage?: boolean;
  isEditing?: boolean;
  onRetry?: (clientId: string) => void;
  onReply?: (message: ExtendedMessage) => void;
  onStartEdit?: (messageId: string) => void;
  onCancelEdit?: () => void;
  onSaveEdit?: (messageId: string, newContent: string) => Promise<boolean>;
  onDelete?: (messageId: string) => Promise<boolean>;
  onToggleReaction?: (messageId: string, emoji: string) => void;
  onJumpToMessage?: (messageId: string) => void;
  searchHighlight?: string;
  isActiveSearchMatch?: boolean;
  showAvatar?: boolean;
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
  otherParticipantLastReadAt?: string | null
): boolean {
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
    prev.isEditing !== next.isEditing ||
    prev.isActiveSearchMatch !== next.isActiveSearchMatch ||
    prev.searchHighlight !== next.searchHighlight ||
    prev.showAvatar !== next.showAvatar ||
    prev.otherParticipantName !== next.otherParticipantName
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
    mA.read_at !== mB.read_at ||
    mA.read_by !== mB.read_by ||
    mA.reply_to_message_id !== mB.reply_to_message_id ||
    mA.is_encrypted !== mB.is_encrypted ||
    mA.e2ee_verified !== mB.e2ee_verified
  ) {
    return false;
  }

  // Compare effective "seen" boolean so older messages don't re-render when the conversation read cursor advances
  const prevSeen = computeIsMessageSeen(
    mA,
    prev.isCurrentUser,
    prev.otherParticipantLastReadAt
  );
  const nextSeen = computeIsMessageSeen(
    mB,
    next.isCurrentUser,
    next.otherParticipantLastReadAt
  );
  if (prevSeen !== nextSeen) {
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
    prev.onStartEdit !== next.onStartEdit ||
    prev.onCancelEdit !== next.onCancelEdit ||
    prev.onSaveEdit !== next.onSaveEdit ||
    prev.onDelete !== next.onDelete ||
    prev.onToggleReaction !== next.onToggleReaction ||
    prev.onJumpToMessage !== next.onJumpToMessage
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
  isLatestReadMessage = false,
  isEditing = false,
  onRetry,
  onReply,
  onStartEdit,
  onCancelEdit,
  onSaveEdit,
  onDelete,
  onToggleReaction,
  onJumpToMessage,
  searchHighlight,
  isActiveSearchMatch = false,
  showAvatar = true,
}: MessageBubbleProps) {
  const [copied, setCopied] = React.useState(false);
  const [showReactionPicker, setShowReactionPicker] = React.useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);

  const handleCopy = async () => {
    if (!message.content) return;
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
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
      }
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!onDelete) return;
    setIsDeleting(true);
    try {
      const success = await onDelete(message.id);
      if (success) {
        toast.success('Message deleted');
      }
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const displayName =
    senderProfile?.display_name || message.sender_profile?.display_name || 'Encrypted User';
  const avatarUrl = senderProfile?.avatar_url || message.sender_profile?.avatar_url;

  const isSending = message.status === 'sending';
  const isError = message.status === 'error';
  const isDeleted = Boolean(message.deleted_at);

  const isSeen = computeIsMessageSeen(
    message,
    isCurrentUser,
    otherParticipantLastReadAt
  );

  const formattedTimestamp = React.useMemo(
    () => formatTimestamp(message.created_at),
    [message.created_at]
  );

  const readStatusTitle = isError
    ? 'Failed to send'
    : isSending
    ? 'Sending...'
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
      data-message-id={message.id}
      data-unread-incoming={isUnreadIncoming ? 'true' : undefined}
      className={`group relative flex w-full gap-3 px-4 py-1.5 transition-colors ${
        isCurrentUser ? 'justify-end' : 'justify-start'
      }`}
    >
      {/* Incoming Message Avatar aligned near top */}
      {!isCurrentUser && showAvatar && (
        <div className="shrink-0 pt-0.5">
          <Avatar
            src={avatarUrl}
            fallbackText={displayName}
            size="sm"
            className="ring-2 ring-white dark:ring-[#13131D]"
          />
        </div>
      )}

      {/* Bubble Column */}
      <div
        className={`relative flex max-w-[85%] sm:max-w-[75%] md:max-w-[68%] flex-col ${
          isCurrentUser ? 'items-end' : 'items-start'
        }`}
      >
        {/* Author + Timestamp Header Row ABOVE Bubble */}
        <div
          className={`mb-1 flex items-center gap-1.5 px-0.5 text-[11px] select-none ${
            isCurrentUser ? 'justify-end' : 'justify-start'
          }`}
        >
          {isCurrentUser && (
            <span
              className="inline-flex items-center gap-1"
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
                        <span className="text-[10px] font-semibold tracking-tight">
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

          <span className="font-semibold text-[12px] text-[#1D1B2B] dark:text-[#F4F3FA]">
            {isCurrentUser ? 'You' : displayName}
          </span>

          <span className="text-[#C7C3DA] dark:text-[#4F4B6B]" aria-hidden="true">
            •
          </span>

          <span className="font-mono text-[10.5px] tabular-nums text-[#9B96B0] dark:text-[#7E7998]">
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
                  ? 'End-to-End Encrypted • SubtleCrypto AES-256-GCM Verified'
                  : 'Encrypted payload • Key mismatch or unverified'
              }
            >
              <Lock className="h-2.5 w-2.5 shrink-0" />
              <span className="hidden sm:inline">E2EE</span>
            </span>
          )}

          {message.edited_at && !isDeleted && (
            <span className="text-[10px] italic text-[#9B96B0] dark:text-[#7E7998]">
              (edited)
            </span>
          )}
        </div>

        {/* Delete Confirmation Card */}
        {showDeleteConfirm && (
          <div className="mb-2 w-full rounded-2xl border border-red-200 bg-red-50 p-3 shadow-md dark:border-red-900/60 dark:bg-red-950/90 text-xs">
            <p className="font-semibold text-red-900 dark:text-red-200 mb-2">
              Delete this message for everyone?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
                className="rounded-lg px-2.5 py-1 text-[11px] font-medium text-[#5A5673] hover:bg-black/5 dark:text-[#D1CDE4] dark:hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteConfirmed}
                disabled={isDeleting}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {isDeleting && <Loader2 className="h-3 w-3 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}

        {/* Signature Message Bubble Card (Light / Reading Editorial Parchment / Premium Dark) */}
        <div
          className={`relative rounded-2xl px-4 py-2.5 text-[12.5px] leading-relaxed shadow-xs transition-all ${
            isDeleted
              ? 'border border-[#E6E3F3] bg-[#F5F4FB] text-[#8E89A6] dark:border-[#2A283D] dark:bg-[#1B1A28] dark:text-[#7D7896] reading:border-[#DFD1B9] reading:bg-[#F2E9D8] reading:text-[#86725B]'
              : isCurrentUser
              ? isError
                ? 'border border-red-300 bg-red-50 text-red-950 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200 rounded-tr-sm'
                : 'bg-[#35314C] text-[#F7F6FC] dark:bg-[#463E74] dark:text-white reading:bg-[#5E4325] reading:text-[#FFFBF4] rounded-tr-sm'
              : 'bg-[#3E3B52] text-[#F7F6FC] dark:bg-[#2A283D] dark:text-[#F4F3FA] reading:bg-[#473726] reading:text-[#FBF6EE] rounded-tl-sm'
          } ${
            isActiveSearchMatch
              ? 'ring-2 ring-[#D9F99D] ring-offset-2 ring-offset-white dark:ring-offset-[#13131D]'
              : ''
          }`}
        >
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
              className="mb-2 cursor-pointer rounded-xl border border-white/12 bg-white/8 px-3 py-1.5 text-[11px] text-[#DCD8EE] transition-colors hover:bg-white/14 select-none"
              title="Click to view quoted message"
            >
              <div className="flex items-center gap-1 font-semibold text-[10.5px] text-[#D9F99D]">
                <CornerDownRight className="h-2.5 w-2.5" />
                <span>{message.reply_to.sender_name || 'Encrypted User'}</span>
              </div>
              <p className="line-clamp-2 mt-0.5 text-[#C8C3DC]">
                {message.reply_to.deleted_at
                  ? 'This message was deleted.'
                  : message.reply_to.content || '[Encrypted attachment]'}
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
            <span className="italic">This message was deleted.</span>
          ) : (
            <div className="flex flex-col">
              {hasAttachments && message.attachments && (
                <AttachmentRenderer
                  attachments={message.attachments}
                  isCurrentUser={isCurrentUser}
                />
              )}
              {ephemeralStoryReaction ? (
                <div className="flex items-center gap-3 rounded-xl border border-white/15 bg-black/20 px-3 py-2">
                  <motion.div
                    initial={{ scale: 0.6, rotate: -12 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 18 }}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-2xl shadow-inner ring-1 ring-white/20"
                  >
                    {ephemeralStoryReaction.payload.emoji}
                  </motion.div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Sparkles className="h-3 w-3 text-[#D9F99D] shrink-0" />
                      <span className="text-[11px] font-bold tracking-tight text-[#D9F99D]">
                        Ephemeral Story Reaction · 24h
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11.5px] font-medium text-white/90">
                      {ephemeralStoryReaction.payload.storyExcerpt ||
                        `${ephemeralStoryReaction.payload.mediaType.toUpperCase()} Story`}
                    </p>
                  </div>
                </div>
              ) : (
                message.content && (
                  <FormattedMessageText
                    text={message.content}
                    searchHighlight={searchHighlight}
                    hasAttachments={hasAttachments}
                  />
                )
              )}

              {/* Bottom-Right Real-Time Visual Read Receipt (Single / Double Checkmarks) */}
              {isCurrentUser && !isError && (
                <div
                  className="mt-1 flex items-center justify-end gap-1 select-none text-[0.625rem]"
                  title={readStatusTitle}
                >
                  <span className="font-mono opacity-70">{formattedTimestamp}</span>
                  {isSending ? (
                    <Clock className="h-3 w-3 animate-pulse text-white/70" />
                  ) : isSeen ? (
                    <motion.span
                      key="seen-double-check"
                      initial={{ scale: 0.7, opacity: 0.5 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 22 }}
                      className="inline-flex items-center gap-0.5 text-[#38BDF8] dark:text-[#D9F99D] drop-shadow-[0_0_6px_rgba(56,189,248,0.55)]"
                    >
                      <CheckCheck className="h-3.5 w-3.5 stroke-[2.5]" />
                      {isLatestReadMessage && (
                        <span className="font-semibold tracking-tight">Seen</span>
                      )}
                    </motion.span>
                  ) : (
                    <motion.span
                      key="sent-single-check"
                      initial={{ scale: 0.8, opacity: 0.5 }}
                      animate={{ scale: 1, opacity: 1 }}
                      className="inline-flex items-center text-white/75"
                    >
                      <Check className="h-3.5 w-3.5 stroke-[2.3]" />
                    </motion.span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Reaction Badges Row with Real-Time Framer Motion Pop & Quick Add Chip */}
        {message.reactions && message.reactions.length > 0 && !isDeleted && (
          <div
            className={`mt-1.5 flex flex-wrap items-center gap-1 ${
              isCurrentUser ? 'justify-end' : 'justify-start'
            }`}
          >
            <AnimatePresence initial={false}>
              {message.reactions.map((group) => (
                <motion.button
                  key={group.emoji}
                  type="button"
                  layout
                  initial={{ scale: 0.72, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.65, opacity: 0 }}
                  whileHover={{ scale: 1.08, y: -1 }}
                  whileTap={{ scale: 0.88 }}
                  transition={{ type: 'spring', stiffness: 480, damping: 24 }}
                  onClick={() => onToggleReaction?.(message.id, group.emoji)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] transition-colors cursor-pointer ${
                    group.hasReacted
                      ? 'border border-[#B7A6FF] bg-[#F1EEFF] text-[#3E3285] font-semibold dark:border-[#7B68EE] dark:bg-[#2E2754] dark:text-[#E2DCFF] shadow-2xs'
                      : 'border border-[#E7E5F4] bg-white text-[#403C59] hover:bg-[#F7F6FC] dark:border-[#2C2A3F] dark:bg-[#1E1C2E] dark:text-[#D4D0E8] dark:hover:bg-[#27243A]'
                  }`}
                  title={formatReactorTooltip(group.emoji, group.userIds)}
                  aria-label={formatReactorTooltip(group.emoji, group.userIds)}
                >
                  <span className="leading-none">{group.emoji}</span>
                  <span className="text-[10px] font-mono tabular-nums">{group.count}</span>
                </motion.button>
              ))}
            </AnimatePresence>

            {!isSending && !isError && onToggleReaction && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.12, rotate: 90 }}
                whileTap={{ scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                onClick={() => setShowReactionPicker((prev) => !prev)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-[#D8D4EB] bg-white/80 text-[#7D7896] hover:border-[#9E8DF5] hover:bg-[#F3F0FF] hover:text-[#4E3EC8] dark:border-[#34304B] dark:bg-[#1B192B] dark:text-[#9D98B5] dark:hover:border-[#6E5CE6] dark:hover:text-[#D9F99D] transition-colors cursor-pointer"
                title="Add another reaction"
                aria-label="Add another reaction"
              >
                <Plus className="h-3 w-3" />
              </motion.button>
            )}
          </div>
        )}

        {/* Failed send retry banner */}
        {isCurrentUser && isError && message.client_id && (
          <div className="mt-1 flex items-center gap-2 text-[11px] text-red-600 dark:text-red-400">
            <span>{message.error_message || 'Could not deliver.'}</span>
            {onRetry && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.94 }}
                onClick={() => onRetry(message.client_id!)}
                className="inline-flex items-center gap-1 font-semibold underline hover:text-red-700 dark:hover:text-red-300 cursor-pointer"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Retry</span>
              </motion.button>
            )}
          </div>
        )}

        {/* Real-Time Hover Quick-Emoji Reaction & Action Toolbar */}
        {!isDeleted && !isEditing && !isSending && !isError && (
          <div
            className={`absolute -top-3 items-center gap-0.5 rounded-full border border-[#E6E3F4] bg-white/96 backdrop-blur-md px-1.5 py-0.5 shadow-lg dark:border-[#2F2C45] dark:bg-[#1D1B2D]/96 z-20 ${
              showReactionPicker ? 'flex' : 'hidden group-hover:flex group-focus-within:flex'
            } ${isCurrentUser ? 'right-1' : 'left-1'}`}
          >
            {/* Direct Hover Quick Emoji Reactions (One-Click Instant Real-Time Sync) */}
            {onToggleReaction && (
              <div className="flex items-center gap-0.5 pr-1 border-r border-[#EAE7F6] dark:border-[#2E2B44]">
                {QUICK_REACTION_EMOJIS.slice(0, 6).map((emoji) => {
                  const isReacted = userReactedEmojis.includes(emoji);
                  return (
                    <motion.button
                      key={emoji}
                      type="button"
                      whileHover={{ scale: 1.28, y: -2 }}
                      whileTap={{ scale: 0.84 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                      onClick={() => onToggleReaction(message.id, emoji)}
                      className={`flex h-6 w-6 items-center justify-center rounded-full text-[13.5px] leading-none transition-colors cursor-pointer ${
                        isReacted
                          ? 'bg-[#EFEAFF] ring-1 ring-[#7A68F0] dark:bg-[#2F2952] dark:ring-[#D9F99D]'
                          : 'hover:bg-[#F4F1FF] dark:hover:bg-[#292640]'
                      }`}
                      title={`React with ${emoji}`}
                      aria-label={`React with ${emoji}`}
                    >
                      {emoji}
                    </motion.button>
                  );
                })}
              </div>
            )}

            {/* Full All-Emoji Reaction Picker Trigger */}
            <div className="relative">
              <motion.button
                type="button"
                whileHover={{ scale: 1.12 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => setShowReactionPicker((prev) => !prev)}
                className={`rounded-full p-1.5 transition-colors cursor-pointer ${
                  showReactionPicker
                    ? 'bg-[#F3F0FF] text-[#4E3EC8] dark:bg-[#2C2845] dark:text-[#D9F99D]'
                    : 'text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white'
                }`}
                title="More emoji reactions"
                aria-label="More emoji reactions"
              >
                <Smile className="h-3.5 w-3.5" />
              </motion.button>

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
              <motion.button
                type="button"
                whileHover={{ scale: 1.12 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => onReply(message)}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-colors cursor-pointer"
                title="Reply"
                aria-label="Reply to message"
              >
                <Reply className="h-3.5 w-3.5" />
              </motion.button>
            )}

            {/* Edit Button (Own text messages only) */}
            {isCurrentUser && message.message_type === 'text' && onStartEdit && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.12 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => onStartEdit(message.id)}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-colors cursor-pointer"
                title="Edit message"
                aria-label="Edit message"
              >
                <Pencil className="h-3.5 w-3.5" />
              </motion.button>
            )}

            {/* Copy Button */}
            <motion.button
              type="button"
              whileHover={{ scale: 1.12 }}
              whileTap={{ scale: 0.9 }}
              onClick={handleCopy}
              className="rounded-full p-1.5 text-[#7D7896] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#2C2845] dark:hover:text-white transition-colors cursor-pointer"
              title="Copy message"
              aria-label="Copy message"
            >
              {copied ? (
                <CheckCheck className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </motion.button>

            {/* Delete Button (Own messages only) */}
            {isCurrentUser && onDelete && (
              <motion.button
                type="button"
                whileHover={{ scale: 1.12 }}
                whileTap={{ scale: 0.9 }}
                onClick={() => setShowDeleteConfirm(true)}
                className="rounded-full p-1.5 text-[#7D7896] hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/60 dark:hover:text-red-400 transition-colors cursor-pointer"
                title="Delete message"
                aria-label="Delete message"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </motion.button>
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
      <div className="relative rounded-full bg-white/95 px-3 py-0.5 text-[11px] font-medium text-[#8C87A6] dark:bg-[#13131D]/95 dark:text-[#7E7998]">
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
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E3F7] bg-[#F7F5FF]/90 px-3.5 py-1 text-[11px] font-medium text-[#5B5382] shadow-2xs dark:border-[#2C2845] dark:bg-[#1E1C30]/90 dark:text-[#C5BFE2]">
        <Users className="h-3 w-3 text-[#7A68F0] dark:text-[#D9F99D]" />
        <span>{content}</span>
      </span>
    </div>
  );
});
