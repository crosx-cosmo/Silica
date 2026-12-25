'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { Avatar } from '@/components/ui/avatar';
import { formatLastSeen } from '@/lib/services/presence-service';
import {
  DISAPPEARING_TIMER_OPTIONS,
  formatDisappearingTimerLabel,
  normalizeDisappearingTimerSeconds,
  rotateGroupInviteCode,
} from '@/lib/services/conversation-service';
import { searchUsers } from '@/lib/services/user-service';
import type {
  ConversationSummary,
  ExtendedMessage,
  MessageAttachment,
} from '@/types/chat.types';
import type { DisappearingTimerSeconds, UserProfile } from '@/types/database.types';
import {
  downloadAttachmentFile,
  formatFileSize,
  inferClientMimeType,
} from '@/lib/services/attachment-service';
import {
  Shield,
  Link2,
  Check,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  FileText,
  Mic,
  Lock,
  X,
  MessageSquarePlus,
  Users,
  UserPlus,
  UserMinus,
  LogOut,
  Pencil,
  Loader2,
  Crown,
  KeyRound,
  Copy,
  ShieldCheck,
  Fingerprint,
  Download,
  Camera,
  Timer,
  Ban,
  Unlock,
  ShieldAlert,
  Star,
  Trash2,
  Share2,
  Settings2,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { compressAvatarImageFile } from '@/lib/utils/image-compressor';
import {
  generateConversationSafetyFingerprint,
  getConversationPassphrase,
  setConversationPassphrase,
  type ConversationSafetyFingerprint,
} from '@/lib/crypto/e2ee-service';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';

const SafetyNumberModal = dynamic(
  () => import('@/components/chat/safety-number-modal').then((m) => m.SafetyNumberModal),
  { ssr: false }
);

interface ConversationDetailsPanelProps {
  conversation: ConversationSummary | null;
  currentUserProfile?: UserProfile | null;
  messages?: ExtendedMessage[];
  isSuperAdmin?: boolean;
  onOpenExportArchive?: () => void;
  onStartNewChat?: () => void;
  onUpdateDisappearingTimer?: (
    conversationId: string,
    timerSeconds: DisappearingTimerSeconds
  ) => Promise<boolean>;
  onUpdateGroup?: (
    conversationId: string,
    updates: { title?: string; description?: string; avatarUrl?: string }
  ) => Promise<boolean>;
  onUpdateGroupPrivacy?: (
    conversationId: string,
    settings: { onlyAdminsCanMessage?: boolean; onlyAdminsCanEditInfo?: boolean }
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
  onDeleteGroup?: (conversationId: string) => Promise<boolean>;
  onJoinGroupByInvite?: (inviteCodeOrLink: string) => Promise<boolean>;
  onClearChat?: () => Promise<boolean>;
  onDeleteChat?: () => Promise<boolean>;
  onRemoveFriend?: () => Promise<boolean>;
  onJumpToMessage?: (messageId: string) => void;
  onInspectProfile?: (profile: UserProfile) => void;
  onBlockUser?: () => void;
  onUnblockUser?: () => void;
  onClose?: () => void;
  className?: string;
}

export function ConversationDetailsPanel({
  conversation,
  currentUserProfile,
  messages = [],
  isSuperAdmin = false,
  onOpenExportArchive,
  onStartNewChat,
  onUpdateDisappearingTimer,
  onUpdateGroup,
  onUpdateGroupPrivacy,
  onAddGroupMembers,
  onRemoveGroupMember,
  onLeaveGroup,
  onDeleteGroup,
  onJoinGroupByInvite,
  onClearChat,
  onDeleteChat,
  onRemoveFriend,
  onJumpToMessage,
  onInspectProfile,
  onBlockUser,
  onUnblockUser,
  onClose,
  className = '',
}: ConversationDetailsPanelProps) {
  const [isBioExpanded, setIsBioExpanded] = React.useState(false);
  const [isSafetyModalOpen, setIsSafetyModalOpen] = React.useState(false);
  const [isRemovingFriend, setIsRemovingFriend] = React.useState(false);
  const [isDeletingChat, setIsDeletingChat] = React.useState(false);
  const [copiedHandle, setCopiedHandle] = React.useState(false);
  const [copiedInviteLink, setCopiedInviteLink] = React.useState(false);
  const [inviteJoinInput, setInviteJoinInput] = React.useState('');
  const [isJoiningByInvite, setIsJoiningByInvite] = React.useState(false);
  const [isUpdatingTimer, setIsUpdatingTimer] = React.useState(false);
  const [isUpdatingPrivacy, setIsUpdatingPrivacy] = React.useState(false);
  const [isDeletingGroup, setIsDeletingGroup] = React.useState(false);
  const [showDeleteGroupConfirm, setShowDeleteGroupConfirm] = React.useState(false);
  const [isClearingChat, setIsClearingChat] = React.useState(false);
  const [activeVaultTab, setActiveVaultTab] = React.useState<
    'media' | 'files' | 'voice' | 'starred' | null
  >(null);
  const [downloadingVaultId, setDownloadingVaultId] = React.useState<string | null>(null);

  // Group management states
  const [isEditingGroup, setIsEditingGroup] = React.useState(false);
  const [draftTitle, setDraftTitle] = React.useState('');
  const [draftDescription, setDraftDescription] = React.useState('');
  const [isSavingGroup, setIsSavingGroup] = React.useState(false);
  const [isUploadingGroupDp, setIsUploadingGroupDp] = React.useState(false);
  const groupDpInputRef = React.useRef<HTMLInputElement>(null);

  const [isAddMemberOpen, setIsAddMemberOpen] = React.useState(false);
  const [memberSearchQuery, setMemberSearchQuery] = React.useState('');
  const [hasSearchedMember, setHasSearchedMember] = React.useState(false);
  const [availableUsers, setAvailableUsers] = React.useState<UserProfile[]>([]);
  const [isLoadingAvailable, setIsLoadingAvailable] = React.useState(false);
  const [busyMemberId, setBusyMemberId] = React.useState<string | null>(null);
  const [isLeaving, setIsLeaving] = React.useState(false);

  // SubtleCrypto E2EE Verification & Optional Custom Shared Passphrase states
  const [safetyFingerprint, setSafetyFingerprint] =
    React.useState<ConversationSafetyFingerprint | null>(null);
  const [copiedFingerprint, setCopiedFingerprint] = React.useState(false);
  const [isPassphraseOpen, setIsPassphraseOpen] = React.useState(false);
  const [passphraseDraft, setPassphraseDraft] = React.useState('');
  const [passphraseVersion, setPassphraseVersion] = React.useState(0);

  const activeConversationId = conversation?.id || '';
  const participantsString = (conversation?.participants || []).join(',');

  React.useEffect(() => {
    if (!activeConversationId) return;
    let cancelled = false;
    const pList = participantsString ? participantsString.split(',').filter(Boolean) : [];
    void generateConversationSafetyFingerprint(activeConversationId, pList).then((fp) => {
      if (!cancelled) {
        setSafetyFingerprint(fp);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeConversationId, participantsString, passphraseVersion]);

  const handleOpenPassphraseEditor = () => {
    if (!activeConversationId) return;
    const nextOpen = !isPassphraseOpen;
    if (nextOpen) {
      setPassphraseDraft(getConversationPassphrase(activeConversationId));
    }
    setIsPassphraseOpen(nextOpen);
  };

  const handleSaveCustomPassphrase = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeConversationId) return;
    const clean = passphraseDraft.trim();
    setConversationPassphrase(activeConversationId, clean);
    setPassphraseVersion((v) => v + 1);
    setIsPassphraseOpen(false);
    toast.success(
      clean
        ? 'Custom High Security shared key activated for this chat'
        : 'Reverted to automatic conversation security key'
    );
  };

  const handleCopySafetyFingerprint = async () => {
    if (!safetyFingerprint) return;
    try {
      await navigator.clipboard.writeText(
        `${safetyFingerprint.formattedNumber} (${safetyFingerprint.hexFingerprint})`
      );
      setCopiedFingerprint(true);
      toast.success('Copied Security Safety Code');
      window.setTimeout(() => setCopiedFingerprint(false), 1800);
    } catch {
      toast.error('Failed to copy safety code');
    }
  };

  const isGroup = conversation?.type === 'group';
  const currentUserId = currentUserProfile?.id || '';
  const isGroupOwner = Boolean(isGroup && currentUserId && conversation?.created_by === currentUserId);
  const isAdmin = Boolean(
    isGroup &&
      (isSuperAdmin ||
        isGroupOwner ||
        (currentUserId && conversation?.admin_ids?.includes(currentUserId)))
  );
  const canEditGroupInfo = Boolean(
    isGroup && (isAdmin || !conversation?.only_admins_can_edit_info)
  );

  const otherUser = conversation?.other_participant || null;
  const blockStatus = !isGroup ? conversation?.block_status || 'none' : 'none';
  const isBlockedByThem = blockStatus === 'blocked_by_them';
  const isBlockedByMe = blockStatus === 'blocked_by_me';
  const isAnyBlocked = isBlockedByThem || isBlockedByMe;
  const displayName =
    conversation?.title || otherUser?.display_name || 'Whisper Vault';
  const username = otherUser?.username || currentUserProfile?.username || 'whisper';
  const avatarUrl = isBlockedByThem
    ? null
    : conversation?.avatar_url || otherUser?.avatar_url;

  const groupMembers = React.useMemo(() => {
    if (!isGroup || !conversation) return [] as UserProfile[];
    const list = [...(conversation.participant_profiles || [])];
    if (
      currentUserProfile &&
      conversation.participants?.includes(currentUserProfile.id) &&
      !list.some((p) => p.id === currentUserProfile.id)
    ) {
      list.unshift(currentUserProfile);
    }
    return list;
  }, [isGroup, conversation, currentUserProfile]);

  const groupOnlineCount = React.useMemo(() => {
    return groupMembers.filter(
      (m) => m.id === currentUserId || m.status === 'online'
    ).length;
  }, [groupMembers, currentUserId]);

  const bioText = isGroup
    ? conversation?.description?.trim() ||
      'Private group conversation protected by Strict Access Rules. Only invited group members can read, react, or share media.'
    : isBlockedByThem
    ? 'This contact has blocked you. Profile photo, stories, live online status, last seen activity, calls, and messaging are unavailable.'
    : isBlockedByMe
    ? 'You have blocked this contact. Messaging and calls are paused until you unblock them.'
    : otherUser?.bio?.trim() ||
      (conversation
        ? 'Private direct conversation protected by Strict Access Rules. Only verified participants in this thread can read, react, or share attachments.'
        : 'Select any private thread to inspect verified participant identity, handle links, and live shared media statistics.');

  const mediaStats = React.useMemo(() => {
    const mediaList: MessageAttachment[] = [];
    const fileList: MessageAttachment[] = [];
    const voiceList: MessageAttachment[] = [];
    const starredList: ExtendedMessage[] = [];

    for (const msg of messages) {
      if (msg.deleted_at) continue;
      if (msg.is_starred) {
        starredList.push(msg);
      }
      if (!msg.attachments) continue;
      for (const att of msg.attachments) {
        const mime = inferClientMimeType(att.file_name, att.mime_type);
        if (mime.startsWith('image/') || mime.startsWith('video/')) {
          mediaList.push(att);
        } else if (mime.startsWith('audio/')) {
          voiceList.push(att);
        } else {
          fileList.push(att);
        }
      }
    }

    return {
      images: mediaList.length,
      files: fileList.length,
      voice: voiceList.length,
      starred: starredList.length,
      mediaList: mediaList.slice().reverse(),
      fileList: fileList.slice().reverse(),
      voiceList: voiceList.slice().reverse(),
      starredList: starredList.slice().reverse(),
      totalMessages: messages.filter((m) => !m.deleted_at && m.message_type !== 'system').length,
    };
  }, [messages]);

  const [localInviteCode, setLocalInviteCode] = React.useState<{
    convId: string;
    code: string;
    expiresAt: string;
  } | null>(null);
  const [isRotatingInvite, setIsRotatingInvite] = React.useState(false);

  const activeInviteCode =
    (localInviteCode && localInviteCode.convId === conversation?.id
      ? localInviteCode.code
      : conversation?.invite_code) || null;
  const activeInviteExpiryIso =
    (localInviteCode && localInviteCode.convId === conversation?.id
      ? localInviteCode.expiresAt
      : conversation?.invite_code_expires_at) || null;

  const ensureInviteCodeAndCopy = async (forceRotate = false) => {
    if (!conversation || !currentUserProfile) return;
    let codeToShare = forceRotate ? null : activeInviteCode;
    const expMs = activeInviteExpiryIso ? new Date(activeInviteExpiryIso).getTime() : 0;
    const isExpired = !expMs || expMs <= Date.now();

    if ((!codeToShare || isExpired || forceRotate) && isAdmin) {
      setIsRotatingInvite(true);
      const res = await rotateGroupInviteCode({
        conversationId: conversation.id,
        actorId: currentUserProfile.id,
        previousCode: activeInviteCode,
        expiresInHours: 168,
      });
      setIsRotatingInvite(false);
      if (!res.success || !res.code) {
        toast.error(res.error || 'Could not generate invite link.');
        return;
      }
      codeToShare = res.code;
      setLocalInviteCode({
        convId: conversation.id,
        code: res.code,
        expiresAt: res.expiresAtIso || new Date(Date.now() + 7 * 86400_000).toISOString(),
      });
      if (forceRotate) {
        toast.success('Old invite link revoked & new 7-day link generated!');
      }
    }

    if (!codeToShare) {
      toast.error('No active invite link yet. Ask a group admin to generate one.');
      return;
    }

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const link = `${origin}/?joinGroup=${encodeURIComponent(conversation.id)}&code=${encodeURIComponent(codeToShare)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInviteLink(true);
      if (!forceRotate) toast.success('Expiring group invite link copied!');
      window.setTimeout(() => setCopiedInviteLink(false), 2000);
    } catch {
      toast.error('Unable to copy group invite link');
    }
  };

  const handleCopyGroupInviteLink = () => ensureInviteCodeAndCopy(false);

  const handleJoinByInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onJoinGroupByInvite || !inviteJoinInput.trim()) return;
    setIsJoiningByInvite(true);
    try {
      const ok = await onJoinGroupByInvite(inviteJoinInput.trim());
      if (ok) {
        setInviteJoinInput('');
      }
    } finally {
      setIsJoiningByInvite(false);
    }
  };

  const handleTogglePrivacySetting = async (
    field: 'onlyAdminsCanMessage' | 'onlyAdminsCanEditInfo',
    nextVal: boolean
  ) => {
    if (!conversation || !onUpdateGroupPrivacy || !isAdmin) return;
    setIsUpdatingPrivacy(true);
    try {
      await onUpdateGroupPrivacy(conversation.id, { [field]: nextVal });
    } finally {
      setIsUpdatingPrivacy(false);
    }
  };

  const handleDeleteGroupConfirmed = async () => {
    if (!conversation || !onDeleteGroup || !isAdmin) return;
    setIsDeletingGroup(true);
    try {
      const ok = await onDeleteGroup(conversation.id);
      if (ok) {
        setShowDeleteGroupConfirm(false);
      }
    } finally {
      setIsDeletingGroup(false);
    }
  };

  const handleClearChatClick = async () => {
    if (!conversation || !onClearChat) return;
    setIsClearingChat(true);
    try {
      await onClearChat();
    } finally {
      setIsClearingChat(false);
    }
  };

  const handleVaultDownload = async (att: MessageAttachment) => {
    try {
      setDownloadingVaultId(att.id);
      const res = await downloadAttachmentFile(
        att.storage_path,
        att.file_name,
        att.signedUrl || null
      );
      if (!res.success && res.error) {
        toast.error(res.error);
      }
    } catch {
      toast.error('Unable to download attachment');
    } finally {
      setDownloadingVaultId(null);
    }
  };

  const handleCopyHandle = async () => {
    const textToCopy = `@${username}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedHandle(true);
      toast.success(`Copied ${textToCopy}`);
      setTimeout(() => setCopiedHandle(false), 1800);
    } catch {
      toast.error('Unable to copy handle');
    }
  };

  const handleStartEditGroup = () => {
    if (!conversation) return;
    setDraftTitle(conversation.title || '');
    setDraftDescription(conversation.description || '');
    setIsEditingGroup(true);
  };

  const handleGroupDpUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !conversation || !onUpdateGroup) return;
    setIsUploadingGroupDp(true);
    try {
      const compressedDataUrl = await compressAvatarImageFile(file);
      const ok = await onUpdateGroup(conversation.id, {
        avatarUrl: compressedDataUrl,
      });
      if (ok) {
        toast.success('Group display picture updated');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to upload group DP');
    } finally {
      setIsUploadingGroupDp(false);
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!conversation || !onUpdateGroup) return;
    if (!draftTitle.trim()) {
      toast.error('Group name cannot be empty.');
      return;
    }
    setIsSavingGroup(true);
    const ok = await onUpdateGroup(conversation.id, {
      title: draftTitle.trim(),
      description: draftDescription.trim(),
    });
    setIsSavingGroup(false);
    if (ok) {
      setIsEditingGroup(false);
    }
  };

  const handleToggleAddMember = () => {
    const nextOpen = !isAddMemberOpen;
    setIsAddMemberOpen(nextOpen);
    if (!nextOpen) {
      setMemberSearchQuery('');
      setHasSearchedMember(false);
      setAvailableUsers([]);
    }
  };

  const handleSearchMemberExact = async () => {
    const trimmed = memberSearchQuery.trim().replace(/^@/, '');
    if (!trimmed || !currentUserId) {
      setAvailableUsers([]);
      setHasSearchedMember(false);
      return;
    }
    setIsLoadingAvailable(true);
    const res = await searchUsers(trimmed, currentUserId, 10);
    const existingSet = new Set(conversation?.participants || []);
    setAvailableUsers((res.users || []).filter((u) => !existingSet.has(u.id)));
    setHasSearchedMember(true);
    setIsLoadingAvailable(false);
  };

  const handleAddSingleMember = async (targetUser: UserProfile) => {
    if (!conversation || !onAddGroupMembers) return;
    setBusyMemberId(targetUser.id);
    const ok = await onAddGroupMembers(conversation.id, [targetUser.id]);
    setBusyMemberId(null);
    if (ok) {
      setAvailableUsers((prev) => prev.filter((u) => u.id !== targetUser.id));
    }
  };

  const handleRemoveSingleMember = async (targetUserId: string) => {
    if (!conversation || !onRemoveGroupMember) return;
    setBusyMemberId(targetUserId);
    await onRemoveGroupMember(conversation.id, targetUserId);
    setBusyMemberId(null);
  };

  const handleLeave = async () => {
    if (!conversation || !onLeaveGroup) return;
    setIsLeaving(true);
    await onLeaveGroup(conversation.id);
    setIsLeaving(false);
  };

  return (
    <aside
      className={`flex h-full w-full flex-col gap-3 shrink-0 overflow-y-auto overflow-x-hidden ${className}`}
      aria-label="Conversation details"
    >
      {/* Top Dark Charcoal-Plum Details Card */}
      <div className="relative rounded-2xl bg-[#262433] p-5 text-white shadow-sm dark:bg-[#1E1C2B] border border-white/6">
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="absolute right-3.5 top-3.5 flex h-7 w-7 items-center justify-center rounded-full bg-white/8 text-[#B8B4CC] hover:bg-white/15 hover:text-white transition-colors"
            aria-label="Close details panel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {/* Centered Avatar / Emblem with Group DP Upload */}
        <div className="flex flex-col items-center text-center pt-1">
          {isGroup && canEditGroupInfo && onUpdateGroup && (
            <input
              ref={groupDpInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleGroupDpUpload(e)}
              className="hidden"
            />
          )}

          {conversation ? (
            <div className="relative mb-3">
              {isGroup && !avatarUrl ? (
                <div className="flex h-14 w-14 aspect-square shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D5CE7] to-[#A78BFA] text-white ring-2 ring-white/15 shadow-sm">
                  <Users className="h-6 w-6" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (!isGroup && !isBlockedByThem && otherUser && onInspectProfile) {
                      onInspectProfile(otherUser);
                    }
                  }}
                  title={
                    !isGroup
                      ? isBlockedByThem
                        ? 'Profile photo hidden'
                        : `Click to view ${displayName}'s full-size DP`
                      : displayName
                  }
                  className={`inline-flex items-center justify-center leading-none aspect-square shrink-0 rounded-full p-1 bg-white/8 ring-1 ring-white/15 ${
                    !isGroup && !isBlockedByThem && otherUser && onInspectProfile
                      ? 'cursor-pointer transition-transform hover:scale-105 active:scale-95'
                      : ''
                  }`}
                >
                  <Avatar
                    src={avatarUrl}
                    fallbackText={displayName}
                    size="lg"
                    status={!isAnyBlocked ? otherUser?.status || 'offline' : null}
                    showStatus={!isGroup && !isAnyBlocked}
                  />
                </button>
              )}

              {isGroup && canEditGroupInfo && onUpdateGroup && (
                <button
                  type="button"
                  disabled={isUploadingGroupDp}
                  onClick={() => groupDpInputRef.current?.click()}
                  className="absolute -bottom-1 -right-1 flex h-7 w-7 aspect-square items-center justify-center rounded-full bg-[#D9F99D] text-[#1A2E05] shadow-md ring-2 ring-[#262433] hover:bg-[#CCF582] transition-transform hover:scale-105 cursor-pointer disabled:opacity-60"
                  title="Upload Group DP"
                  aria-label="Upload Group DP"
                >
                  {isUploadingGroupDp ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
            </div>
          ) : (
            <div className="mb-3 flex h-14 w-14 aspect-square shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/15 text-[#D8CEFF]">
              <Shield className="h-6 w-6" strokeWidth={2} />
            </div>
          )}

          {isEditingGroup ? (
            <form onSubmit={handleSaveGroup} className="w-full space-y-2 mt-1 text-left">
              <input
                type="text"
                maxLength={80}
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Group name"
                className="h-8 w-full rounded-lg border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-white placeholder:text-white/50 focus:border-[#D9F99D] focus:outline-none"
              />
              <input
                type="text"
                maxLength={300}
                value={draftDescription}
                onChange={(e) => setDraftDescription(e.target.value)}
                placeholder="Group description (optional)"
                className="h-8 w-full rounded-lg border border-white/15 bg-white/10 px-2.5 text-[0.6875rem] text-white placeholder:text-white/50 focus:border-[#D9F99D] focus:outline-none"
              />
              <div className="flex items-center justify-end gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => setIsEditingGroup(false)}
                  disabled={isSavingGroup}
                  className="rounded-lg px-2.5 py-1 text-[0.6875rem] text-[#C4C0D8] hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingGroup || !draftTitle.trim()}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#D9F99D] px-2.5 py-1 text-[0.6875rem] font-bold text-[#1A2E05] hover:bg-[#CCF582] disabled:opacity-50"
                >
                  {isSavingGroup && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>Save</span>
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-full">
                <h3 className="text-[0.9375rem] font-semibold tracking-tight text-white truncate">
                  {displayName}
                </h3>
                {!isGroup && isAdminUserProfile(otherUser) && (
                  <AdminBadge size="xs" />
                )}
                {isGroup && canEditGroupInfo && onUpdateGroup ? (
                  <button
                    type="button"
                    onClick={handleStartEditGroup}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-[#B8B4CC] hover:bg-white/10 hover:text-white transition-colors"
                    title="Edit group name & description"
                    aria-label="Edit group name & description"
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                ) : (
                  <Lock className="h-3.5 w-3.5 shrink-0 text-[#B8B4CC]" />
                )}
              </div>

              <p className="mt-0.5 text-[0.6875rem] font-medium text-[#9D98B5]">
                {conversation
                  ? isGroup
                    ? `${conversation.participants?.length || groupMembers.length} members · ${groupOnlineCount} online`
                    : isBlockedByThem
                    ? 'Presence & status hidden'
                    : isBlockedByMe
                    ? 'Blocked by you • Status paused'
                    : `${
                        otherUser?.status === 'online'
                          ? 'Online now'
                          : formatLastSeen(otherUser?.last_seen_at)
                      } · ${mediaStats.totalMessages} ${
                        mediaStats.totalMessages === 1 ? 'message' : 'messages'
                      }`
                  : 'Zero-Leakage Protected Workspace'}
              </p>
            </>
          )}
        </div>

        {/* Bio / Group Description */}
        {!isEditingGroup && (
          <div className="mt-4">
            <p
              className={`text-[0.71875rem] leading-relaxed text-[#B6B2C9] ${
                isBioExpanded ? '' : 'line-clamp-3'
              }`}
            >
              {bioText}
            </p>
            {bioText.length > 95 && (
              <button
                type="button"
                onClick={() => setIsBioExpanded((prev) => !prev)}
                className="mt-2 mx-auto flex items-center gap-1 text-[0.6875rem] font-medium text-[#EAE7FA] hover:text-white transition-colors"
              >
                <span>{isBioExpanded ? 'Show Less' : 'View All'}</span>
                {isBioExpanded ? (
                  <ChevronUp className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            )}
          </div>
        )}

        {/* Direct Chat Copyable Handle Link Row + Block/Unblock Controls */}
        {!isGroup && (
          <div className="mt-4 space-y-2.5 border-t border-white/8 pt-3.5">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={handleCopyHandle}
                className="text-xs font-medium text-[#8EC5FF] hover:text-[#B5DAFF] transition-colors truncate"
              >
                @{username}
              </button>
              <button
                type="button"
                onClick={handleCopyHandle}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-[#ABA6C4] hover:bg-white/10 hover:text-white transition-colors"
                title="Copy handle"
                aria-label="Copy handle"
              >
                {copiedHandle ? (
                  <Check className="h-3.5 w-3.5 text-[#D9F99D]" />
                ) : (
                  <Link2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {conversation && isBlockedByThem && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3 py-2 text-[0.6875rem] font-medium text-rose-200">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                <span>This contact has blocked you.</span>
              </div>
            )}

            {conversation && isBlockedByMe && onUnblockUser && (
              <button
                type="button"
                onClick={onUnblockUser}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D9F99D] px-3 py-2 text-xs font-bold text-[#1A2E05] transition-colors hover:bg-[#CCF582] cursor-pointer"
              >
                <Unlock className="h-3.5 w-3.5" />
                <span>Unblock {displayName}</span>
              </button>
            )}

            {conversation && !isAnyBlocked && onRemoveFriend && (
              <button
                type="button"
                disabled={isRemovingFriend}
                onClick={async () => {
                  setIsRemovingFriend(true);
                  try {
                    await onRemoveFriend();
                  } finally {
                    setIsRemovingFriend(false);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-amber-200 transition-colors hover:bg-amber-500/20 cursor-pointer disabled:opacity-50"
              >
                {isRemovingFriend ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserMinus className="h-3.5 w-3.5" />
                )}
                <span>Remove From Friends</span>
              </button>
            )}

            {conversation && onDeleteChat && (
              <button
                type="button"
                disabled={isDeletingChat}
                onClick={async () => {
                  setIsDeletingChat(true);
                  try {
                    await onDeleteChat();
                  } finally {
                    setIsDeletingChat(false);
                  }
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-rose-200 transition-colors hover:bg-rose-500/20 cursor-pointer disabled:opacity-50"
              >
                {isDeletingChat ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                <span>Delete Friend&apos;s Chat</span>
              </button>
            )}

            {conversation && !isAnyBlocked && onBlockUser && (
              <button
                type="button"
                onClick={onBlockUser}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-[0.6875rem] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 cursor-pointer"
              >
                <Ban className="h-3.5 w-3.5" />
                <span>Block {displayName}</span>
              </button>
            )}
          </div>
        )}

        {/* Group Invite Link & Group Privacy Permissions (WhatsApp-style) */}
        {isGroup && conversation && (
          <div className="mt-4 space-y-2.5 border-t border-white/8 pt-3.5">
            {/* Group Invite Link Card (Expiring & Revocable) */}
            <div className="rounded-xl border border-white/10 bg-[#181623]/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[0.66rem] font-semibold uppercase tracking-wider text-[#D5D1E8]">
                  <Share2 className="h-3.5 w-3.5 text-[#D9F99D]" />
                  <span>Invite Link</span>
                </span>
                <div className="flex items-center gap-1">
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={isRotatingInvite}
                      onClick={() => void ensureInviteCodeAndCopy(true)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-2 py-1 text-[0.62rem] font-semibold text-[#E5E2F5] hover:bg-white/15 disabled:opacity-50 cursor-pointer"
                      title="Revoke old link and create a new 7-day code"
                    >
                      <RotateCcw className={`h-2.5 w-2.5 ${isRotatingInvite ? 'animate-spin' : ''}`} />
                      <span>Reset</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isRotatingInvite}
                    onClick={() => void handleCopyGroupInviteLink()}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#D9F99D] px-2.5 py-1 text-[0.65rem] font-bold text-[#1A2E05] hover:bg-[#CCF582] transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {copiedInviteLink ? (
                      <>
                        <Check className="h-3 w-3" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Link2 className="h-3 w-3" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
              <p className="text-[0.62rem] text-[#9D98B5] leading-snug">
                {activeInviteCode ? (
                  <>
                    Code: <span className="font-mono text-[#E2DEFA]">{activeInviteCode}</span>
                    {activeInviteExpiryIso && (
                      <> · Expires {new Date(activeInviteExpiryIso).toLocaleDateString([], { month: 'short', day: 'numeric' })}</>
                    )}
                  </>
                ) : (
                  'Tap Copy Link to generate a secure 7-day expiring invite link. Admins can revoke it anytime.'
                )}
              </p>

              {onJoinGroupByInvite && (
                <form onSubmit={handleJoinByInviteSubmit} className="flex items-center gap-1.5 pt-0.5">
                  <input
                    type="text"
                    value={inviteJoinInput}
                    onChange={(e) => setInviteJoinInput(e.target.value)}
                    placeholder="Paste group invite link or code to join..."
                    className="h-7 flex-1 rounded-lg border border-white/12 bg-white/6 px-2 text-[0.65rem] text-white placeholder:text-white/40 focus:border-[#D9F99D] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={isJoiningByInvite || !inviteJoinInput.trim()}
                    className="rounded-lg bg-white/12 px-2.5 py-1 text-[0.64rem] font-semibold text-white hover:bg-white/20 disabled:opacity-45 cursor-pointer"
                  >
                    {isJoiningByInvite ? '...' : 'Join'}
                  </button>
                </form>
              )}
            </div>

            {/* Group Privacy Permissions Card */}
            <div className="rounded-xl border border-white/10 bg-[#181623]/90 p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[0.66rem] font-semibold uppercase tracking-wider text-[#D5D1E8]">
                  <Settings2 className="h-3.5 w-3.5 text-[#B5A8FF]" />
                  <span>Group Privacy Permissions</span>
                </span>
                {!isAdmin && (
                  <span className="text-[0.58rem] font-mono text-[#948FAD]">Admins Only</span>
                )}
              </div>

              <label className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-left">
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-semibold text-white">
                    Only Admins Can Send Messages
                  </p>
                  <p className="text-[0.59rem] text-[#9D98B5]">
                    When on, only group admins can post messages in this group
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isAdmin || isUpdatingPrivacy}
                  checked={Boolean(conversation.only_admins_can_message)}
                  onChange={(e) =>
                    void handleTogglePrivacySetting('onlyAdminsCanMessage', e.target.checked)
                  }
                  className="h-4 w-4 shrink-0 accent-[#D9F99D] cursor-pointer disabled:opacity-50"
                />
              </label>

              <label className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-left">
                <div className="min-w-0">
                  <p className="text-[0.68rem] font-semibold text-white">
                    Only Admins Can Edit Group Info &amp; DP
                  </p>
                  <p className="text-[0.59rem] text-[#9D98B5]">
                    Restrict updating group DP, name, description &amp; members to admins
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!isAdmin || isUpdatingPrivacy}
                  checked={Boolean(conversation.only_admins_can_edit_info)}
                  onChange={(e) =>
                    void handleTogglePrivacySetting('onlyAdminsCanEditInfo', e.target.checked)
                  }
                  className="h-4 w-4 shrink-0 accent-[#D9F99D] cursor-pointer disabled:opacity-50"
                />
              </label>
            </div>
          </div>
        )}

        {/* Group Members Roster OR Direct Participants Row */}
        {isGroup && conversation ? (
          <div className="mt-4 border-t border-white/8 pt-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-white">
                Members ({conversation.participants?.length || groupMembers.length})
              </span>
              {canEditGroupInfo && onAddGroupMembers && (conversation.participants?.length || 0) < 20 && (
                <button
                  type="button"
                  onClick={() => void handleToggleAddMember()}
                  className="inline-flex items-center gap-1 rounded-full bg-[#D9F99D]/15 px-2 py-0.5 text-[0.65625rem] font-semibold text-[#D9F99D] hover:bg-[#D9F99D]/25 transition-colors"
                >
                  <UserPlus className="h-3 w-3" />
                  <span>{isAddMemberOpen ? 'Done' : 'Add'}</span>
                </button>
              )}
            </div>

            {/* Expandable Add Member Picker (Exact UID or @username only) */}
            {isAddMemberOpen && canEditGroupInfo && (
              <div className="mb-3 rounded-xl border border-white/12 bg-white/5 p-2 space-y-2 max-h-48 overflow-y-auto">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={memberSearchQuery}
                    onChange={(e) => {
                      setMemberSearchQuery(e.target.value);
                      setHasSearchedMember(false);
                      setAvailableUsers([]);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSearchMemberExact();
                      }
                    }}
                    placeholder="Exact UID or @username"
                    className="h-7 flex-1 min-w-0 rounded-lg border border-white/15 bg-black/25 px-2 text-[0.6875rem] text-white placeholder:text-[#9D98B5] focus:border-[#D9F99D]/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isLoadingAvailable || !memberSearchQuery.trim().replace(/^@/, '')}
                    onClick={() => void handleSearchMemberExact()}
                    className="h-7 shrink-0 rounded-lg bg-[#D9F99D] px-2.5 text-[0.625rem] font-bold text-[#1A2E05] hover:bg-[#CCF582] disabled:opacity-50"
                  >
                    {isLoadingAvailable ? '...' : 'Find'}
                  </button>
                </div>
                {isLoadingAvailable ? (
                  <div className="flex items-center justify-center py-2 text-[0.6875rem] text-[#ABA6C4] gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Searching exact ID...</span>
                  </div>
                ) : !hasSearchedMember ? (
                  <p className="py-1.5 text-center text-[0.65625rem] text-[#9D98B5]">
                    Enter exact full User ID or @username to add a member.
                  </p>
                ) : availableUsers.length === 0 ? (
                  <p className="py-1.5 text-center text-[0.65625rem] text-[#9D98B5]">
                    No matching user found (or already in group).
                  </p>
                ) : (
                  availableUsers.map((candidate) => (
                    <div
                      key={candidate.id}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-white/8"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          src={candidate.avatar_url}
                          fallbackText={candidate.display_name}
                          size="xs"
                        />
                        <div className="min-w-0">
                          <span className="block text-[0.6875rem] font-medium text-white truncate">
                            {candidate.display_name}
                          </span>
                          <span className="block text-[0.59375rem] text-[#ABA6C4] truncate">
                            @{candidate.username}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busyMemberId === candidate.id}
                        onClick={() => void handleAddSingleMember(candidate)}
                        className="rounded-md bg-[#D9F99D] px-2 py-0.5 text-[0.625rem] font-bold text-[#1A2E05] hover:bg-[#CCF582] disabled:opacity-50 shrink-0"
                      >
                        {busyMemberId === candidate.id ? '...' : 'Add'}
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Scrollable Member List */}
            <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
              {groupMembers.map((member) => {
                const memberIsAdmin = Boolean(conversation.admin_ids?.includes(member.id));
                const isSelf = member.id === currentUserId;
                const memberStatus = isSelf ? 'online' : member.status || 'offline';

                return (
                  <div
                    key={member.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (!isSelf && onInspectProfile) {
                          onInspectProfile(member);
                        }
                      }}
                      className={`flex items-center gap-2 min-w-0 text-left ${
                        !isSelf && onInspectProfile ? 'cursor-pointer hover:opacity-90' : ''
                      }`}
                    >
                      <Avatar
                        src={member.avatar_url}
                        fallbackText={member.display_name}
                        size="xs"
                        status={memberStatus}
                        showStatus
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-[0.71875rem] font-semibold text-white truncate">
                            {isSelf ? `${member.display_name} (You)` : member.display_name}
                          </p>
                          {isAdminUserProfile(member) && <AdminBadge size="xs" />}
                        </div>
                        <p className="text-[0.625rem] text-[#9D98B5] truncate">
                          @{member.username}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {memberIsAdmin && !isAdminUserProfile(member) && (
                        <span className="inline-flex items-center gap-0.5 rounded-full bg-[#7A68F0]/25 px-1.5 py-0.5 text-[0.59375rem] font-semibold text-[#D5CEFF]">
                          <Crown className="h-2.5 w-2.5" />
                          <span>Group Host</span>
                        </span>
                      )}
                      {isAdmin && !isSelf && onRemoveGroupMember && (
                        <button
                          type="button"
                          disabled={busyMemberId === member.id}
                          onClick={() => void handleRemoveSingleMember(member.id)}
                          className="flex h-6 w-6 items-center justify-center rounded-lg text-[#ABA6C4] hover:bg-red-500/20 hover:text-red-300 transition-colors"
                          title={`Remove ${member.display_name}`}
                          aria-label={`Remove ${member.display_name}`}
                        >
                          {busyMemberId === member.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <UserMinus className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Leave Group & Delete Group Actions */}
            <div className="mt-3 flex flex-col gap-2">
              {onLeaveGroup && (conversation.participants?.length || 0) > 1 && (
                <button
                  type="button"
                  disabled={isLeaving}
                  onClick={() => void handleLeave()}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/25 bg-amber-500/10 py-2 text-[0.71875rem] font-semibold text-amber-200 hover:bg-amber-500/20 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isLeaving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <LogOut className="h-3.5 w-3.5" />
                  )}
                  <span>Leave Group</span>
                </button>
              )}

              {isAdmin && onDeleteGroup && (
                <>
                  {!showDeleteGroupConfirm ? (
                    <button
                      type="button"
                      onClick={() => setShowDeleteGroupConfirm(true)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-red-400/35 bg-red-500/15 py-2 text-[0.71875rem] font-bold text-red-200 hover:bg-red-500/25 transition-colors cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>Delete Group (Owner / Admin)</span>
                    </button>
                  ) : (
                    <div className="rounded-xl border border-red-500/40 bg-red-950/60 p-2.5 space-y-2">
                      <p className="text-[0.66rem] text-red-200 leading-snug">
                        Permanently delete <strong>{displayName}</strong> and all messages for all members?
                      </p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setShowDeleteGroupConfirm(false)}
                          disabled={isDeletingGroup}
                          className="flex-1 rounded-lg bg-white/10 py-1.5 text-[0.65rem] font-semibold text-white hover:bg-white/20"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteGroupConfirmed()}
                          disabled={isDeletingGroup}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-red-600 py-1.5 text-[0.65rem] font-bold text-white hover:bg-red-500 disabled:opacity-50"
                        >
                          {isDeletingGroup && <Loader2 className="h-3 w-3 animate-spin" />}
                          <span>Confirm Delete</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-4 border-t border-white/8 pt-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-semibold text-white">Participants</span>
              <span className="text-[0.6875rem] text-[#9D98B5] font-mono tabular-nums">
                {conversation ? 'Direct 1:1' : 'Personal'}
              </span>
            </div>

            <div className="flex items-center">
              <div className="flex -space-x-2">
                {currentUserProfile && (
                  <Avatar
                    src={currentUserProfile.avatar_url}
                    fallbackText={currentUserProfile.display_name || 'You'}
                    size="sm"
                    className="ring-2 ring-[#262433] dark:ring-[#1E1C2B]"
                  />
                )}
                {otherUser && (
                  <Avatar
                    src={otherUser.avatar_url}
                    fallbackText={otherUser.display_name}
                    size="sm"
                    className="ring-2 ring-[#262433] dark:ring-[#1E1C2B]"
                  />
                )}
              </div>
              <span className="ml-2 inline-flex h-8 min-w-8 items-center justify-center rounded-full bg-[#D9F99D] px-2 text-[0.6875rem] font-bold text-[#1B2A0A] font-mono tabular-nums">
                {conversation ? '2' : '1'}
              </span>
              <span className="ml-2.5 text-[0.6875rem] text-[#ABA6C4] truncate">
                {conversation ? 'Rules Verified' : 'You'}
              </span>
            </div>
          </div>
        )}

        {/* SubtleCrypto Web API E2EE Safety Fingerprint & Key Verification Section */}
        {conversation && safetyFingerprint && (
          <div className="mt-4 border-t border-white/8 pt-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#D9F99D]/15 text-[#D9F99D]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                </span>
                <span className="text-[0.72rem] font-semibold text-white truncate">
                  High Security Protection
                </span>
              </div>
              <span className="shrink-0 rounded-full border border-[#D9F99D]/30 bg-[#D9F99D]/10 px-2 py-0.5 font-mono text-[0.58rem] font-semibold text-[#D9F99D]">
                Protected
              </span>
            </div>

            <p className="mt-1 text-[0.66rem] leading-relaxed text-[#A7A3BE]">
              Messages are locked directly on your device with High Security protection before being sent.
            </p>

            {/* 6-Block Safety Number Grid */}
            <div className="mt-2.5 rounded-xl border border-white/10 bg-[#181623]/90 p-2.5">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[0.62rem] font-semibold uppercase tracking-wider text-[#B6B1CC]">
                  <Fingerprint className="h-3 w-3 text-[#D9F99D]" />
                  <span>Safety Fingerprint</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopySafetyFingerprint()}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.62rem] font-medium text-[#C5C0DC] hover:bg-white/10 hover:text-white transition-colors"
                  title="Copy Safety Number"
                >
                  {copiedFingerprint ? (
                    <>
                      <Check className="h-2.5 w-2.5 text-[#D9F99D]" />
                      <span className="text-[#D9F99D]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-2.5 w-2.5" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[0.68rem] font-semibold tracking-wider text-[#EDEBF8]">
                {safetyFingerprint.blocks.map((blk, i) => (
                  <div
                    key={i}
                    className="rounded-lg bg-white/5 py-1 border border-white/6 tabular-nums"
                  >
                    {blk}
                  </div>
                ))}
              </div>

              <div className="mt-2 flex items-center justify-between border-t border-white/6 pt-1.5 text-[0.6rem] font-mono text-[#948FAD]">
                <span>KEY ID: {safetyFingerprint.hexFingerprint}</span>
                <button
                  type="button"
                  onClick={handleOpenPassphraseEditor}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-sans font-semibold transition-colors ${
                    safetyFingerprint.hasCustomPassphrase
                      ? 'bg-[#D9F99D]/20 text-[#D9F99D]'
                      : 'text-[#B5A8FF] hover:bg-white/8'
                  }`}
                >
                  <KeyRound className="h-2.5 w-2.5" />
                  <span>
                    {safetyFingerprint.hasCustomPassphrase ? 'Custom Key On' : 'Shared Key'}
                  </span>
                </button>
              </div>
            </div>

            {isPassphraseOpen && (
              <form
                onSubmit={handleSaveCustomPassphrase}
                className="mt-2 rounded-xl border border-[#B5A8FF]/30 bg-[#1B1829] p-2.5 space-y-2"
              >
                <label className="block text-[0.64rem] font-medium text-[#D6D2EA]">
                  Optional Zero-Knowledge Shared Passphrase
                </label>
                <input
                  type="password"
                  value={passphraseDraft}
                  onChange={(e) => setPassphraseDraft(e.target.value)}
                  placeholder="Leave blank for automatic security key..."
                  className="h-7 w-full rounded-lg border border-white/15 bg-white/8 px-2 text-[0.68rem] text-white placeholder:text-white/40 focus:border-[#D9F99D] focus:outline-none"
                />
                <div className="flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIsPassphraseOpen(false)}
                    className="rounded-md px-2 py-0.5 text-[0.64rem] text-[#B8B4CC] hover:bg-white/10"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-[#D9F99D] px-2.5 py-0.5 text-[0.64rem] font-bold text-[#1A2E05] hover:bg-[#CCF582]"
                  >
                    Apply Key
                  </button>
                </div>
              </form>
            )}

            {/* Disappearing Messages (Auto-Delete Timer) Control */}
            <div className="mt-2.5 rounded-xl border border-white/10 bg-[#181623]/90 p-2.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[0.64rem] font-semibold uppercase tracking-wider text-[#D5D1E8]">
                  <Timer className="h-3.5 w-3.5 text-[#D9F99D]" />
                  <span>Disappearing Timer</span>
                </span>
                <span className="rounded-md bg-[#D9F99D]/15 px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-[#D9F99D]">
                  {formatDisappearingTimerLabel(conversation.disappearing_timer_seconds)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {DISAPPEARING_TIMER_OPTIONS.map((opt) => {
                  const activeTimer = normalizeDisappearingTimerSeconds(
                    conversation.disappearing_timer_seconds
                  );
                  const isSelected = activeTimer === opt.seconds;
                  return (
                    <button
                      key={opt.seconds}
                      type="button"
                      disabled={isUpdatingTimer || !onUpdateDisappearingTimer}
                      onClick={async () => {
                        if (!onUpdateDisappearingTimer || isSelected) return;
                        setIsUpdatingTimer(true);
                        try {
                          await onUpdateDisappearingTimer(conversation.id, opt.seconds);
                        } finally {
                          setIsUpdatingTimer(false);
                        }
                      }}
                      className={`rounded-lg py-1.5 px-1.5 text-center text-[0.65rem] font-semibold transition-all cursor-pointer disabled:opacity-60 ${
                        isSelected
                          ? 'bg-[#D9F99D] text-[#1A2E05] shadow-xs font-bold'
                          : 'bg-white/6 text-[#C4C0D8] hover:bg-white/12 hover:text-white'
                      }`}
                      title={`Auto-delete messages: ${opt.description}`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>

              <p className="mt-1.5 text-[0.6rem] leading-snug text-[#948FAD]">
                {normalizeDisappearingTimerSeconds(conversation.disappearing_timer_seconds) > 0
                  ? `New messages automatically self-destruct after ${formatDisappearingTimerLabel(
                      conversation.disappearing_timer_seconds
                    )}.`
                  : 'Turn on a timer to automatically purge new messages after a set duration.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Dark Sculptural Wave Card: Real Shared Vault & Security Status */}
      <div className="relative flex-1 min-h-[13.75rem] rounded-2xl bg-[#13121A] p-5 text-white overflow-hidden flex flex-col justify-between border border-white/6 shadow-sm">
        {/* Sculptural Luminous Wave Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-44 overflow-hidden"
        >
          <div className="absolute -bottom-16 -left-10 h-44 w-[130%] rounded-[100%] bg-gradient-to-tr from-[#2E3127] via-[#595E4A] to-[#D7DEC6]/75 blur-[1px] opacity-85" />
          <div className="absolute -bottom-24 left-8 h-40 w-[115%] rounded-[100%] bg-gradient-to-t from-[#191B15] via-[#3A3E31] to-[#ECEFE4]/60 opacity-90" />
          <div className="absolute bottom-8 left-1/4 h-20 w-40 rounded-full bg-[#EBF4D6]/25 blur-2xl" />
        </div>

        {/* Top Title */}
        <div className="relative z-10 text-center">
          <h4 className="text-[0.875rem] font-semibold tracking-tight text-white">
            Shared Thread Vault
          </h4>
          <p className="mt-1 text-[0.6875rem] text-[#9A96B0] leading-relaxed">
            {conversation
              ? 'Live encrypted media, starred messages & 30-day storage retention'
              : 'Private storage & row-level security diagnostics'}
          </p>
        </div>

        {/* Middle Live Interactive Vault Metrics (Click to Browse Shared Media, Files, Voice & Starred) */}
        <div className="relative z-10 my-3.5 grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={() =>
              setActiveVaultTab((prev) => (prev === 'media' ? null : 'media'))
            }
            className={`rounded-xl border p-2 text-center backdrop-blur-xs transition-all cursor-pointer ${
              activeVaultTab === 'media'
                ? 'bg-[#D9F99D]/20 border-[#D9F99D]/60 ring-1 ring-[#D9F99D]/40'
                : 'bg-white/6 border-white/8 hover:bg-white/12'
            }`}
            title="View shared photos & videos"
          >
            <ImageIcon className="mx-auto h-3.5 w-3.5 text-[#D9F99D] mb-1" />
            <div className="text-xs font-bold font-mono tabular-nums text-white">
              {mediaStats.images}
            </div>
            <div className="text-[0.58rem] text-[#A29EB8]">Media</div>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveVaultTab((prev) => (prev === 'files' ? null : 'files'))
            }
            className={`rounded-xl border p-2 text-center backdrop-blur-xs transition-all cursor-pointer ${
              activeVaultTab === 'files'
                ? 'bg-[#B4A7FF]/20 border-[#B4A7FF]/60 ring-1 ring-[#B4A7FF]/40'
                : 'bg-white/6 border-white/8 hover:bg-white/12'
            }`}
            title="View shared documents & files"
          >
            <FileText className="mx-auto h-3.5 w-3.5 text-[#B4A7FF] mb-1" />
            <div className="text-xs font-bold font-mono tabular-nums text-white">
              {mediaStats.files}
            </div>
            <div className="text-[0.58rem] text-[#A29EB8]">Files</div>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveVaultTab((prev) => (prev === 'voice' ? null : 'voice'))
            }
            className={`rounded-xl border p-2 text-center backdrop-blur-xs transition-all cursor-pointer ${
              activeVaultTab === 'voice'
                ? 'bg-[#93C5FD]/20 border-[#93C5FD]/60 ring-1 ring-[#93C5FD]/40'
                : 'bg-white/6 border-white/8 hover:bg-white/12'
            }`}
            title="View shared voice & audio clips"
          >
            <Mic className="mx-auto h-3.5 w-3.5 text-[#93C5FD] mb-1" />
            <div className="text-xs font-bold font-mono tabular-nums text-white">
              {mediaStats.voice}
            </div>
            <div className="text-[0.58rem] text-[#A29EB8]">Voice</div>
          </button>

          <button
            type="button"
            onClick={() =>
              setActiveVaultTab((prev) => (prev === 'starred' ? null : 'starred'))
            }
            className={`rounded-xl border p-2 text-center backdrop-blur-xs transition-all cursor-pointer ${
              activeVaultTab === 'starred'
                ? 'bg-amber-400/20 border-amber-400/60 ring-1 ring-amber-400/40'
                : 'bg-white/6 border-white/8 hover:bg-white/12'
            }`}
            title="View Star-Marked Messages"
          >
            <Star className="mx-auto h-3.5 w-3.5 text-amber-400 fill-amber-400 mb-1" />
            <div className="text-xs font-bold font-mono tabular-nums text-white">
              {mediaStats.starred}
            </div>
            <div className="text-[0.58rem] text-[#A29EB8]">Starred</div>
          </button>
        </div>

        {/* Expandable Vault Attachment / Starred Messages List */}
        {activeVaultTab && (
          <div className="relative z-10 mb-3.5 rounded-xl border border-white/12 bg-black/45 p-2.5 backdrop-blur-md">
            <div className="mb-2 flex items-center justify-between text-[0.6875rem] font-semibold text-white">
              <span className="capitalize">
                {activeVaultTab === 'starred'
                  ? 'Star-Marked Messages'
                  : `Shared ${activeVaultTab === 'media' ? 'Photos & Videos' : activeVaultTab}`}
              </span>
              <button
                type="button"
                onClick={() => setActiveVaultTab(null)}
                className="rounded-md p-0.5 text-[#A29EB8] hover:bg-white/10 hover:text-white cursor-pointer"
                aria-label="Close vault drawer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {activeVaultTab === 'starred' ? (
              mediaStats.starredList.length === 0 ? (
                <p className="py-3 text-center text-[0.6875rem] text-[#9A96B0]">
                  No star-marked messages in this chat yet. Hover or hold any message to star it.
                </p>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                  {mediaStats.starredList.map((msg) => (
                    <button
                      key={msg.id}
                      type="button"
                      onClick={() => onJumpToMessage?.(msg.id)}
                      className="flex w-full items-start justify-between gap-2 rounded-lg border border-white/8 bg-white/6 px-2.5 py-1.5 text-left text-xs text-white hover:bg-white/14 transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.6875rem] font-semibold text-amber-300">
                          {msg.sender_profile?.display_name || 'Participant'}
                        </p>
                        <p className="line-clamp-2 text-[0.65rem] text-[#E4E1F5]">
                          {msg.content || '[Media attachment]'}
                        </p>
                      </div>
                      <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-400 mt-0.5" />
                    </button>
                  ))}
                </div>
              )
            ) : (
              (() => {
                const activeItems =
                  activeVaultTab === 'media'
                    ? mediaStats.mediaList
                    : activeVaultTab === 'files'
                    ? mediaStats.fileList
                    : mediaStats.voiceList;

                if (activeItems.length === 0) {
                  return (
                    <p className="py-3 text-center text-[0.6875rem] text-[#9A96B0]">
                      No shared {activeVaultTab} in this conversation yet.
                    </p>
                  );
                }

                return (
                  <div className="max-h-40 space-y-1.5 overflow-y-auto pr-0.5">
                    {activeItems.map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => void handleVaultDownload(att)}
                        disabled={downloadingVaultId === att.id}
                        className="flex w-full items-center justify-between gap-2 rounded-lg border border-white/8 bg-white/6 px-2.5 py-1.5 text-left text-xs text-white hover:bg-white/14 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[0.6875rem] font-medium text-white">
                            {att.file_name}
                          </p>
                          <p className="font-mono text-[0.625rem] text-[#A29EB8]">
                            {formatFileSize(att.file_size)}
                          </p>
                        </div>
                        {downloadingVaultId === att.id ? (
                          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#D9F99D]" />
                        ) : (
                          <Download className="h-3.5 w-3.5 shrink-0 text-[#D9F99D]" />
                        )}
                      </button>
                    ))}
                  </div>
                );
              })()
            )}
          </div>
        )}

        {/* Bottom Real Action Buttons */}
        <div className="relative z-10 flex flex-col gap-[0.5rem]">
          {conversation && onClearChat && (
            <button
              type="button"
              disabled={isClearingChat || mediaStats.totalMessages === 0}
              onClick={() => void handleClearChatClick()}
              className="flex w-full items-center justify-center gap-[0.5rem] rounded-[0.75rem] border border-white/15 bg-white/10 px-[0.75rem] py-[0.5rem] text-[0.75rem] font-semibold text-white hover:bg-white/18 transition-all active:scale-[0.98] disabled:opacity-45 cursor-pointer"
            >
              {isClearingChat ? (
                <Loader2 className="h-[0.875rem] w-[0.875rem] animate-spin" />
              ) : (
                <Trash2 className="h-[0.875rem] w-[0.875rem] text-rose-300" />
              )}
              <span>Clear Chat History</span>
            </button>
          )}
          {conversation && onOpenExportArchive && (
            <button
              type="button"
              onClick={onOpenExportArchive}
              className="flex w-full items-center justify-center gap-[0.5rem] rounded-[0.75rem] bg-[#D9F99D] px-[0.75rem] py-[0.5rem] text-[0.75rem] font-bold text-[#1A2E05] shadow-[0_6px_18px_rgba(217,249,157,0.22)] hover:bg-[#CEF486] transition-all active:scale-[0.98] cursor-pointer"
            >
              <Download className="h-[0.875rem] w-[0.875rem]" />
              <span>Export Encrypted Archive (JSON / PDF)</span>
            </button>
          )}
          {!conversation && onStartNewChat ? (
            <button
              type="button"
              onClick={onStartNewChat}
              className="flex w-full items-center justify-center gap-[0.5rem] rounded-[0.75rem] bg-white/14 px-[0.75rem] py-[0.5rem] text-[0.75rem] font-semibold text-white backdrop-blur-md border border-white/15 hover:bg-white/22 transition-all active:scale-[0.98] cursor-pointer"
            >
              <MessageSquarePlus className="h-[0.875rem] w-[0.875rem] text-[#D9F99D]" />
              <span>Start Private Chat</span>
            </button>
          ) : null}
        </div>
      </div>

      {conversation && (
        <SafetyNumberModal
          isOpen={isSafetyModalOpen}
          onClose={() => setIsSafetyModalOpen(false)}
          conversationId={conversation.id}
          conversationTitle={displayName}
          participants={conversation.participants || []}
          participantProfiles={
            isGroup
              ? groupMembers
              : [currentUserProfile, otherUser].filter((p): p is UserProfile => Boolean(p))
          }
          currentUserId={currentUserId}
        />
      )}
    </aside>
  );
}
