/**
 * Conversation Service — Firebase Firestore
 * Manages deterministic 1:1 private direct conversations (/conversations/dm_{uidA}_{uidB})
 * and multi-participant encrypted group conversations (/conversations/grp_{id}),
 * plus real-time subscription via Firestore onSnapshot.
 */

import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  auth,
  db,
  buildDirectConversationId,
  getSortedParticipants,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase/client';
import {
  getCachedUserProfile,
  getLocalReadReceiptsPreference,
  getUserProfileById,
  toIsoString as tsToIso,
} from '@/lib/services/user-service';
import {
  decryptTextForConversation,
  ensureConversationKeysSynced,
  isE2eePayload,
  rotateConversationKey,
  unwrapConversationKeyBundleDoc,
} from '@/lib/crypto/e2ee-service';
import { addLocallyHiddenMessageId } from '@/lib/services/message-service';
import { sanitizeSafeMediaUrl } from '@/lib/utils';
import type { ConversationSummary } from '@/types/chat.types';
import type { DisappearingTimerSeconds, UserProfile } from '@/types/database.types';

export interface DisappearingTimerOption {
  seconds: DisappearingTimerSeconds;
  label: string;
  shortLabel: string;
  description: string;
}

export const DISAPPEARING_TIMER_OPTIONS: DisappearingTimerOption[] = [
  {
    seconds: 0,
    label: 'Off',
    shortLabel: 'Off',
    description: 'Messages are kept unless manually deleted',
  },
  {
    seconds: 300,
    label: '5 Minutes',
    shortLabel: '5m',
    description: 'Messages auto-delete 5 minutes after sending',
  },
  {
    seconds: 3600,
    label: '1 Hour',
    shortLabel: '1h',
    description: 'Messages auto-delete 1 hour after sending',
  },
  {
    seconds: 86400,
    label: '24 Hours',
    shortLabel: '24h',
    description: 'Messages auto-delete 24 hours after sending',
  },
  {
    seconds: 604800,
    label: '7 Days',
    shortLabel: '7d',
    description: 'Messages auto-delete 7 days after sending',
  },
  {
    seconds: 2592000,
    label: '30 Days',
    shortLabel: '30d',
    description: 'Messages auto-delete 30 days after sending',
  },
];

const ALLOWED_TIMER_VALUES = new Set<number>([0, 300, 3600, 86400, 604800, 2592000]);

export function normalizeDisappearingTimerSeconds(val: unknown): DisappearingTimerSeconds {
  const num = Number(val || 0);
  return ALLOWED_TIMER_VALUES.has(num) ? (num as DisappearingTimerSeconds) : 0;
}

export function formatDisappearingTimerLabel(seconds?: number | null, short = false): string {
  const norm = normalizeDisappearingTimerSeconds(seconds);
  const found = DISAPPEARING_TIMER_OPTIONS.find((o) => o.seconds === norm);
  if (!found) return short ? 'Off' : 'Off';
  return short ? found.shortLabel : found.label;
}

export interface CreateConversationResult {
  conversationId: string | null;
  error?: string;
  migrationNeeded?: boolean;
}

export interface FetchConversationsResult {
  conversations: ConversationSummary[];
  error?: string;
  migrationNeeded?: boolean;
}

async function resolvePartnerProfile(uid: string): Promise<UserProfile | null> {
  const cached = getCachedUserProfile(uid);
  if (cached) return cached;
  const { profile } = await getUserProfileById(uid);
  return profile;
}

// In-memory map of the latest local read timestamp (epoch ms) per `${userId}:${conversationId}`
// Prevents race conditions where a parent conversation snapshot arrives before the member sub-doc write completes.
const localConversationReadMsMap = new Map<string, number>();

export function recordLocalConversationRead(conversationId: string, userId: string, readMs = Date.now()): void {
  if (!conversationId || !userId) return;
  const key = `${userId}:${conversationId}`;
  const prev = localConversationReadMsMap.get(key) ?? 0;
  if (readMs > prev) {
    localConversationReadMsMap.set(key, readMs);
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('silica:conversation-read-update', (event: Event) => {
    const custom = event as CustomEvent<{
      conversationId?: string;
      userId?: string;
      readAt?: string;
    }>;
    const convId = custom.detail?.conversationId;
    const uid = custom.detail?.userId;
    if (convId && uid) {
      const parsedMs = custom.detail?.readAt ? Date.parse(custom.detail.readAt) : Date.now();
      recordLocalConversationRead(convId, uid, Number.isNaN(parsedMs) ? Date.now() : parsedMs);
    }
  });
}

const LOCAL_DELETED_CHATS_KEY = 'silica_deleted_chats_v1';

export function getLocallyDeletedConversationsMap(userId: string): Record<string, number> {
  if (typeof window === 'undefined' || !userId) return {};
  try {
    const raw = window.localStorage.getItem(`${LOCAL_DELETED_CHATS_KEY}_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function setLocallyDeletedConversation(
  userId: string,
  conversationId: string,
  deletedAtMs: number | null
): void {
  if (typeof window === 'undefined' || !userId || !conversationId) return;
  try {
    const map = getLocallyDeletedConversationsMap(userId);
    if (deletedAtMs === null) {
      delete map[conversationId];
    } else {
      map[conversationId] = deletedAtMs;
    }
    window.localStorage.setItem(`${LOCAL_DELETED_CHATS_KEY}_${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

/**
 * Deletes a friend's chat (or group chat) from the current user's Chat List,
 * hiding all existing messages for the user and removing the thread from their active list.
 */
export async function deleteConversationForUser(
  conversationId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !userId) {
    return { success: false, error: 'Missing conversation or user ID.' };
  }

  const deletedAtMs = Date.now();
  setLocallyDeletedConversation(userId, conversationId, deletedAtMs);

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('silica:conversation-deleted', {
        detail: { conversationId, userId, deletedAtMs },
      })
    );
  }

  try {
    const messagesSnap = await getDocs(
      query(
        collection(db, 'conversations', conversationId, 'messages'),
        where('participants', 'array-contains', userId)
      )
    ).catch(() => null);

    if (messagesSnap && !messagesSnap.empty) {
      messagesSnap.docs.forEach((d) => addLocallyHiddenMessageId(userId, d.id));
      await Promise.allSettled(
        messagesSnap.docs.map((d) =>
          updateDoc(d.ref, {
            hiddenBy: arrayUnion(userId),
            updatedAt: serverTimestamp(),
          })
        )
      );
    }

    await updateDoc(doc(db, 'conversations', conversationId, 'members', userId), {
      isPinned: false,
      isArchived: false,
      lastReadAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    return { success: true };
  } catch {
    return { success: true };
  }
}

/**
 * Atomically creates or retrieves the deterministic 1:1 direct conversation between two users.
 */
export async function createOrGetDirectConversation(
  targetUserId: string,
  currentUserId: string
): Promise<CreateConversationResult> {
  if (!currentUserId) {
    return { conversationId: null, error: 'Authentication required.' };
  }

  if (targetUserId === currentUserId) {
    return { conversationId: null, error: 'Cannot start a private conversation with yourself.' };
  }

  const [participantA, participantB] = getSortedParticipants(currentUserId, targetUserId);
  const conversationId = buildDirectConversationId(currentUserId, targetUserId);
  setLocallyDeletedConversation(currentUserId, conversationId, null);
  const convRef = doc(db, 'conversations', conversationId);
  const participantsPair = [participantA, participantB];

  try {
    // 1. Check if conversation already exists. Wrap in try/catch because Firestore rules
    // evaluating resource.data on a non-existent document may throw permission-denied.
    let alreadyExists = false;
    try {
      const existing = await getDoc(convRef);
      alreadyExists = existing.exists();
    } catch {
      alreadyExists = false;
    }

    if (!alreadyExists) {
      // 2. Create the canonical conversation document first
      await setDoc(convRef, {
        type: 'direct',
        participantA,
        participantB,
        participants: participantsPair,
        createdBy: currentUserId,
        lastMessageText: '',
        lastMessageSenderId: '',
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      // 3. Initialize member docs on new conversation creation:
      // Only the creator (currentUserId) has read the chat right now; targetUserId starts with lastReadAt: null
      await Promise.allSettled(
        participantsPair.map((uid) =>
          setDoc(
            doc(db, 'conversations', conversationId, 'members', uid),
            {
              conversationId,
              userId: uid,
              participants: participantsPair,
              role: 'member',
              joinedAt: serverTimestamp(),
              lastReadAt: uid === currentUserId ? serverTimestamp() : null,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          )
        )
      );
      await ensureConversationKeysSynced(conversationId, participantsPair);
    } else {
      // Conversation already exists: ONLY update currentUserId's member doc so we NEVER overwrite the recipient's lastReadAt!
      await setDoc(
        doc(db, 'conversations', conversationId, 'members', currentUserId),
        {
          conversationId,
          userId: currentUserId,
          participants: participantsPair,
          role: 'member',
          lastReadAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
      await ensureConversationKeysSynced(conversationId, participantsPair);
    }

    return { conversationId };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to initiate conversation.';
    return { conversationId: null, error: msg };
  }
}

/**
 * Creates a new multi-participant Group Conversation (2 to 20 verified members).
 */
export async function createGroupConversation(params: {
  title: string;
  description?: string;
  avatarUrl?: string;
  memberIds: string[];
  currentUserId: string;
  creatorName: string;
}): Promise<CreateConversationResult> {
  const { title, description = '', avatarUrl = '', memberIds, currentUserId, creatorName } = params;

  if (!currentUserId) {
    return { conversationId: null, error: 'Authentication required.' };
  }

  const cleanTitle = title.trim().slice(0, 80);
  if (!cleanTitle) {
    return { conversationId: null, error: 'Please enter a group name.' };
  }

  const cleanDescription = description.trim().slice(0, 300);
  const safeAvatar = sanitizeSafeMediaUrl(avatarUrl) || '';
  const cleanAvatarUrl = safeAvatar.length <= 150000 ? safeAvatar : '';
  const participants = Array.from(new Set([currentUserId, ...memberIds.filter(Boolean)])).slice(
    0,
    20
  );

  if (participants.length < 2) {
    return {
      conversationId: null,
      error: 'Select at least one other contact to create a group.',
    };
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const conversationId = `grp_${Date.now()}_${rand}`;
  const convRef = doc(db, 'conversations', conversationId);
  const systemText = `${creatorName.trim() || 'Someone'} created the group "${cleanTitle}"`.slice(
    0,
    240
  );

  try {
    // 1. Create canonical group conversation document
    await setDoc(convRef, {
      type: 'group',
      title: cleanTitle,
      description: cleanDescription,
      avatarUrl: cleanAvatarUrl,
      participants,
      adminIds: [currentUserId],
      createdBy: currentUserId,
      lastMessageText: systemText,
      lastMessageSenderId: currentUserId,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Initialize member docs for every participant (only creator has read at creation time)
    await Promise.all(
      participants.map((uid) =>
        setDoc(doc(db, 'conversations', conversationId, 'members', uid), {
          conversationId,
          userId: uid,
          participants,
          role: uid === currentUserId ? 'owner' : 'member',
          joinedAt: serverTimestamp(),
          lastReadAt: uid === currentUserId ? serverTimestamp() : null,
          updatedAt: serverTimestamp(),
        })
      )
    );

    // 3. Post a clean system welcome message inside the group thread
    const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
    await setDoc(msgRef, {
      conversationId,
      senderId: currentUserId,
      participants,
      content: systemText,
      messageType: 'system',
      replyToMessageId: '',
      replySenderName: '',
      replyExcerpt: '',
      attachments: [],
      isEdited: false,
      editedAt: null,
      isDeleted: false,
      deletedAt: null,
      readBy: '',
      readAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await rotateConversationKey(conversationId, participants);

    return { conversationId };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create group.';
    return { conversationId: null, error: msg };
  }
}

/**
 * Posts a WhatsApp-style system action message into a conversation thread and updates the conversation preview.
 */
export async function postGroupSystemActionMessage(params: {
  conversationId: string;
  actorId: string;
  participants: string[];
  systemNotice: string;
}): Promise<void> {
  const { conversationId, actorId, participants, systemNotice } = params;
  if (!conversationId || !actorId || participants.length === 0 || !systemNotice.trim()) return;
  const cleanNotice = systemNotice.trim().slice(0, 240);
  try {
    const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
    await setDoc(msgRef, {
      conversationId,
      senderId: actorId,
      participants,
      content: cleanNotice,
      messageType: 'system',
      replyToMessageId: '',
      replySenderName: '',
      replyExcerpt: '',
      attachments: [],
      isEdited: false,
      editedAt: null,
      isDeleted: false,
      deletedAt: null,
      readBy: '',
      readAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'conversations', conversationId), {
      lastMessageText: cleanNotice,
      lastMessageSenderId: actorId,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  } catch {
    // Non-fatal system notice
  }
}

/**
 * Updates group title, description, and/or Group DP avatarUrl, and posts WhatsApp-style action messages.
 */
export async function updateGroupDetails(
  conversationId: string,
  updates: { title?: string; description?: string; avatarUrl?: string },
  auditContext?: {
    actorId?: string;
    actorName?: string;
    participants?: string[];
    previousTitle?: string | null;
    previousDescription?: string | null;
    previousAvatarUrl?: string | null;
  }
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId) return { success: false, error: 'Missing conversation ID.' };

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  let cleanTitle = '';
  if (typeof updates.title === 'string') {
    cleanTitle = updates.title.trim().slice(0, 80);
    if (!cleanTitle) {
      return { success: false, error: 'Group name cannot be empty.' };
    }
    payload.title = cleanTitle;
  }

  if (typeof updates.description === 'string') {
    payload.description = updates.description.trim().slice(0, 300);
  }

  if (typeof updates.avatarUrl === 'string') {
    const trimmedUrl = updates.avatarUrl.trim();
    if (trimmedUrl.length > 150000) {
      return { success: false, error: 'Group DP image is too large.' };
    }
    const sanitizedUrl = trimmedUrl ? sanitizeSafeMediaUrl(trimmedUrl) : '';
    if (trimmedUrl && !sanitizedUrl) {
      return { success: false, error: 'Unsupported group avatar URL format.' };
    }
    payload.avatarUrl = sanitizedUrl || '';
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId), payload);

    if (
      auditContext?.actorId &&
      auditContext.participants &&
      auditContext.participants.length > 0
    ) {
      const actor = (auditContext.actorName || 'Admin').trim().slice(0, 50);
      const notices: string[] = [];

      if (
        typeof updates.avatarUrl === 'string' &&
        updates.avatarUrl.trim() !== (auditContext.previousAvatarUrl || '').trim()
      ) {
        notices.push(
          updates.avatarUrl.trim()
            ? `📸 ${actor} changed this group's icon`
            : `📸 ${actor} removed this group's icon`
        );
      }

      if (
        typeof updates.title === 'string' &&
        cleanTitle &&
        cleanTitle !== (auditContext.previousTitle || '').trim()
      ) {
        notices.push(`✏️ ${actor} changed the group name to "${cleanTitle}"`);
      }

      if (
        typeof updates.description === 'string' &&
        updates.description.trim() !== (auditContext.previousDescription || '').trim()
      ) {
        notices.push(`📝 ${actor} updated the group description`);
      }

      for (const notice of notices) {
        await postGroupSystemActionMessage({
          conversationId,
          actorId: auditContext.actorId,
          participants: auditContext.participants,
          systemNotice: notice,
        });
      }
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update group details.';
    return { success: false, error: msg };
  }
}

/**
 * Updates group privacy controls (Only Admins Can Send Messages / Only Admins Can Edit Group Info & Manage Members)
 * and posts a WhatsApp-style action message in the chat.
 */
export async function updateGroupPrivacySettings(params: {
  conversationId: string;
  actorId: string;
  actorName?: string;
  participants: string[];
  onlyAdminsCanMessage?: boolean;
  onlyAdminsCanEditInfo?: boolean;
}): Promise<{ success: boolean; error?: string }> {
  const {
    conversationId,
    actorId,
    actorName,
    participants,
    onlyAdminsCanMessage,
    onlyAdminsCanEditInfo,
  } = params;
  if (!conversationId || !actorId) {
    return { success: false, error: 'Missing required group privacy parameters.' };
  }

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  const actor = (actorName || 'Admin').trim().slice(0, 50);
  const notices: string[] = [];

  if (typeof onlyAdminsCanMessage === 'boolean') {
    payload.onlyAdminsCanMessage = onlyAdminsCanMessage;
    notices.push(
      onlyAdminsCanMessage
        ? `🔒 ${actor} changed this group's settings to allow only admins to send messages`
        : `🔓 ${actor} changed this group's settings to allow all participants to send messages`
    );
  }

  if (typeof onlyAdminsCanEditInfo === 'boolean') {
    payload.onlyAdminsCanEditInfo = onlyAdminsCanEditInfo;
    notices.push(
      onlyAdminsCanEditInfo
        ? `🛡️ ${actor} changed this group's settings to allow only admins to edit group info, DP & members`
        : `🌐 ${actor} changed this group's settings to allow all participants to edit group info & DP`
    );
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId), payload);
    for (const notice of notices) {
      await postGroupSystemActionMessage({
        conversationId,
        actorId,
        participants,
        systemNotice: notice,
      });
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update group privacy settings.';
    return { success: false, error: msg };
  }
}

/**
 * Pins or unpins a message in a conversation and posts a WhatsApp-style action notice.
 */
export async function pinConversationMessage(params: {
  conversationId: string;
  actorId: string;
  actorName?: string;
  participants: string[];
  messageId: string | null;
  messagePreview?: string | null;
}): Promise<{ success: boolean; error?: string }> {
  const { conversationId, actorId, actorName, participants, messageId, messagePreview } = params;
  if (!conversationId || !actorId) {
    return { success: false, error: 'Missing required pin parameters.' };
  }
  const actor = (actorName || 'A participant').trim().slice(0, 50);
  const cleanPreview = (messagePreview || 'Pinned message').trim().slice(0, 140);

  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      pinnedMessageId: messageId || '',
      pinnedMessagePreview: messageId ? cleanPreview : '',
      pinnedByName: messageId ? actor : '',
      updatedAt: serverTimestamp(),
    });

    if (messageId) {
      await postGroupSystemActionMessage({
        conversationId,
        actorId,
        participants,
        systemNotice: `📌 ${actor} pinned a message: "${cleanPreview.slice(0, 60)}"`,
      });
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to pin message.';
    return { success: false, error: msg };
  }
}

function generateSecureInviteCode(length = 16): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let code = '';
  for (let i = 0; i < length; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

/**
 * Generates (or rotates & revokes the old) expiring group invite code.
 * Only group admins or the group creator can rotate the link.
 */
export async function rotateGroupInviteCode(params: {
  conversationId: string;
  actorId: string;
  previousCode?: string | null;
  expiresInHours?: number;
}): Promise<{ success: boolean; code?: string; expiresAtIso?: string; error?: string }> {
  const { conversationId, actorId, previousCode, expiresInHours = 168 } = params;
  if (!conversationId || !actorId) {
    return { success: false, error: 'Missing group or user context.' };
  }
  const safeHours = Math.max(1, Math.min(expiresInHours, 24 * 30));
  const expiresAtDate = new Date(Date.now() + safeHours * 60 * 60 * 1000);
  const newCode = generateSecureInviteCode(16);

  try {
    // 1. Revoke old code if provided (best-effort)
    if (previousCode && previousCode.trim().length >= 10) {
      await updateDoc(doc(db, 'groupInvites', previousCode.trim()), {
        isRevoked: true,
      }).catch(() => {});
    }

    // 2. Create fresh unguessable invite token doc
    await setDoc(doc(db, 'groupInvites', newCode), {
      code: newCode,
      conversationId,
      createdBy: actorId,
      isRevoked: false,
      createdAt: serverTimestamp(),
      expiresAt: Timestamp.fromDate(expiresAtDate),
    });

    // 3. Persist current code metadata on group doc so admins can copy/share it
    await updateDoc(doc(db, 'conversations', conversationId), {
      inviteCode: newCode,
      inviteCodeExpiresAt: Timestamp.fromDate(expiresAtDate),
      updatedAt: serverTimestamp(),
    });

    return {
      success: true,
      code: newCode,
      expiresAtIso: expiresAtDate.toISOString(),
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to rotate group invite link.';
    return { success: false, error: msg };
  }
}

/**
 * Allows a user to join a group via its expiring/revocable Group Invite Code and posts a join message.
 */
export async function joinGroupViaInviteLink(params: {
  conversationId?: string;
  inviteCode?: string;
  userId: string;
  userName?: string;
}): Promise<{ success: boolean; conversationId?: string; error?: string }> {
  const cleanCode = (params.inviteCode || '').trim();
  let cleanId = (params.conversationId || '').trim();

  if (!params.userId) {
    return { success: false, error: 'Sign in required to join a group.' };
  }
  if (!cleanCode) {
    return {
      success: false,
      error: 'A valid invite code is required. Ask a group admin for a fresh invite link.',
    };
  }

  try {
    // Look up the unguessable invite code document
    const inviteSnap = await getDoc(doc(db, 'groupInvites', cleanCode));
    if (!inviteSnap.exists()) {
      return { success: false, error: 'Invite link is invalid or has been reset.' };
    }
    const inviteData = inviteSnap.data() as Record<string, unknown>;
    if (inviteData.isRevoked === true) {
      return { success: false, error: 'This invite link has been revoked by a group admin.' };
    }
    const inviteExpIso = inviteData.expiresAt ? tsToIso(inviteData.expiresAt) : '';
    const inviteExpMs = inviteExpIso ? new Date(inviteExpIso).getTime() : 0;
    if (!inviteExpMs || inviteExpMs <= Date.now()) {
      return { success: false, error: 'This invite link has expired. Ask an admin for a new one.' };
    }

    const tokenConvId = String(inviteData.conversationId || '').trim();
    if (!tokenConvId.startsWith('grp_')) {
      return { success: false, error: 'Invite link does not point to a valid group.' };
    }
    if (cleanId && cleanId !== tokenConvId) {
      return { success: false, error: 'Invite code does not match this group.' };
    }
    cleanId = tokenConvId;

    const convRef = doc(db, 'conversations', cleanId);
    let alreadyMember = false;
    try {
      const existingSnap = await getDoc(convRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data() as Record<string, unknown>;
        const existingParts = Array.isArray(existingData.participants)
          ? (existingData.participants as string[])
          : [];
        if (existingParts.includes(params.userId)) {
          alreadyMember = true;
        }
      }
    } catch {
      // Non-members cannot getDoc prior to joining; proceed with Action 4 verified join
    }

    if (alreadyMember) {
      return { success: true, conversationId: cleanId };
    }

    await updateDoc(convRef, {
      participants: arrayUnion(params.userId),
      joinedViaInviteCode: cleanCode,
      updatedAt: serverTimestamp(),
    });

    const snap = await getDoc(convRef);
    if (!snap.exists()) {
      return { success: false, error: 'Group not found or invite link has expired.' };
    }
    const data = snap.data() as Record<string, unknown>;
    const nextParticipants = Array.isArray(data.participants)
      ? (data.participants as string[])
      : [params.userId];
    const currentParticipants = nextParticipants.filter((uid) => uid !== params.userId);

    await setDoc(doc(db, 'conversations', cleanId, 'members', params.userId), {
      conversationId: cleanId,
      userId: params.userId,
      participants: nextParticipants,
      role: 'member',
      joinedAt: serverTimestamp(),
      lastReadAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await Promise.allSettled(
      currentParticipants.map((uid) =>
        updateDoc(doc(db, 'conversations', cleanId, 'members', uid), {
          participants: nextParticipants,
          updatedAt: serverTimestamp(),
        })
      )
    );

    const joinerName = (params.userName || 'A user').trim().slice(0, 50);
    await postGroupSystemActionMessage({
      conversationId: cleanId,
      actorId: params.userId,
      participants: nextParticipants,
      systemNotice: `🔗 ${joinerName} joined using this group's invite link`,
    });

    await ensureConversationKeysSynced(cleanId, nextParticipants);

    return { success: true, conversationId: cleanId };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to join group via invite link.';
    return { success: false, error: msg };
  }
}

/**
 * Permanently deletes a group conversation (Group Owner, Group Admin, or Super Admin).
 */
export async function deleteGroupConversation(
  conversationId: string
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId) return { success: false, error: 'Missing conversation ID.' };

  const actorUid = auth.currentUser?.uid || '';
  try {
    const [messagesSnap, membersSnap, reactionsSnap] = await Promise.all([
      actorUid
        ? getDocs(
            query(
              collection(db, 'conversations', conversationId, 'messages'),
              where('participants', 'array-contains', actorUid)
            )
          ).catch(() => null)
        : Promise.resolve(null),
      actorUid
        ? getDocs(
            query(
              collection(db, 'conversations', conversationId, 'members'),
              where('participants', 'array-contains', actorUid)
            )
          ).catch(() => null)
        : Promise.resolve(null),
      actorUid
        ? getDocs(
            query(
              collection(db, 'conversations', conversationId, 'reactions'),
              where('participants', 'array-contains', actorUid)
            )
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const deletions: Promise<unknown>[] = [];
    messagesSnap?.docs.forEach((d) => deletions.push(deleteDoc(d.ref)));
    membersSnap?.docs.forEach((d) => deletions.push(deleteDoc(d.ref)));
    reactionsSnap?.docs.forEach((d) => deletions.push(deleteDoc(d.ref)));
    await Promise.allSettled(deletions);

    await deleteDoc(doc(db, 'conversations', conversationId));
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete group.';
    return { success: false, error: msg };
  }
}

/**
 * Updates the conversation-level disappearing message auto-delete timer (Off, 5m, 1h, 24h, 7d, 30d)
 * and posts a system audit notice in the thread.
 */
export async function updateConversationDisappearingTimer(params: {
  conversationId: string;
  timerSeconds: DisappearingTimerSeconds;
  currentUserId: string;
  actorName?: string;
  participants: string[];
}): Promise<{ success: boolean; error?: string }> {
  const { conversationId, timerSeconds, currentUserId, actorName, participants } = params;
  if (!conversationId || !currentUserId) {
    return { success: false, error: 'Authentication and active conversation required.' };
  }

  const normalizedSeconds = normalizeDisappearingTimerSeconds(timerSeconds);
  const label = formatDisappearingTimerLabel(normalizedSeconds, false);
  const cleanActor = (actorName || 'A participant').trim().slice(0, 50);
  const systemNotice =
    normalizedSeconds > 0
      ? `⏱️ ${cleanActor} set disappearing messages to ${label}. New messages will auto-delete after ${label.toLowerCase()}.`
      : `⏱️ ${cleanActor} turned off disappearing messages.`;

  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      disappearingTimerSeconds: normalizedSeconds,
      lastMessageText: systemNotice.slice(0, 240),
      lastMessageSenderId: currentUserId,
      lastMessageAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (participants.length > 0) {
      const msgRef = doc(collection(db, 'conversations', conversationId, 'messages'));
      await setDoc(msgRef, {
        conversationId,
        senderId: currentUserId,
        participants,
        content: systemNotice,
        messageType: 'system',
        replyToMessageId: '',
        replySenderName: '',
        replyExcerpt: '',
        attachments: [],
        isEdited: false,
        editedAt: null,
        isDeleted: false,
        deletedAt: null,
        readBy: '',
        readAt: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    return { success: true };
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : 'Failed to update disappearing message timer.';
    return { success: false, error: msg };
  }
}

/**
 * Adds one or more new members to an existing group (max 20 total) and posts a WhatsApp-style action message.
 */
export async function addGroupMembers(
  conversationId: string,
  newMemberIds: string[],
  currentParticipants: string[],
  auditContext?: {
    actorId?: string;
    actorName?: string;
    addedMemberNames?: string[];
  }
): Promise<{ success: boolean; error?: string }> {
  const uniqueAdditions = newMemberIds.filter(
    (uid) => uid && !currentParticipants.includes(uid)
  );
  if (uniqueAdditions.length === 0) {
    return { success: true };
  }

  const nextParticipants = Array.from(
    new Set([...currentParticipants, ...uniqueAdditions])
  ).slice(0, 20);

  if (nextParticipants.length === currentParticipants.length) {
    return { success: false, error: 'Group already reached the 20-member limit.' };
  }

  try {
    // 1. Update parent group's participants list (Action 2)
    await updateDoc(doc(db, 'conversations', conversationId), {
      participants: nextParticipants,
      updatedAt: serverTimestamp(),
    });

    // 2. Create /members docs for newly added users (lastReadAt: null until they actually open the group)
    await Promise.all(
      uniqueAdditions
        .filter((uid) => nextParticipants.includes(uid))
        .map((uid) =>
          setDoc(doc(db, 'conversations', conversationId, 'members', uid), {
            conversationId,
            userId: uid,
            participants: nextParticipants,
            role: 'member',
            joinedAt: serverTimestamp(),
            lastReadAt: null,
            updatedAt: serverTimestamp(),
          })
        )
    );

    // 3. Sync cached participants array on existing member docs (Action 4)
    await Promise.allSettled(
      currentParticipants.map((uid) =>
        updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
          participants: nextParticipants,
          updatedAt: serverTimestamp(),
        })
      )
    );

    if (auditContext?.actorId) {
      const actor = (auditContext.actorName || 'Admin').trim().slice(0, 50);
      const targetNames =
        auditContext.addedMemberNames && auditContext.addedMemberNames.length > 0
          ? auditContext.addedMemberNames.join(', ')
          : `${uniqueAdditions.length} member${uniqueAdditions.length > 1 ? 's' : ''}`;
      await postGroupSystemActionMessage({
        conversationId,
        actorId: auditContext.actorId,
        participants: nextParticipants,
        systemNotice: `➕ ${actor} added ${targetNames}`,
      });
    }

    await rotateConversationKey(conversationId, nextParticipants);

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to add members to group.';
    return { success: false, error: msg };
  }
}

/**
 * Removes a member from a group and posts a WhatsApp-style action message.
 */
export async function removeGroupMember(
  conversationId: string,
  targetUserId: string,
  currentParticipants: string[],
  currentAdminIds: string[],
  auditContext?: {
    actorId?: string;
    actorName?: string;
    removedMemberName?: string;
  }
): Promise<{ success: boolean; error?: string }> {
  if (!currentParticipants.includes(targetUserId)) {
    return { success: true };
  }

  const nextParticipants = currentParticipants.filter((uid) => uid !== targetUserId);
  if (nextParticipants.length < 1) {
    return { success: false, error: 'Cannot remove the last member from a group.' };
  }

  let nextAdminIds = currentAdminIds.filter((uid) => uid !== targetUserId);
  if (nextAdminIds.length === 0) {
    nextAdminIds = [nextParticipants[0]];
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId), {
      participants: nextParticipants,
      adminIds: nextAdminIds,
      updatedAt: serverTimestamp(),
    });

    await deleteDoc(doc(db, 'conversations', conversationId, 'members', targetUserId)).catch(
      () => {
        // Non-fatal if member doc didn't exist
      }
    );

    // Sync cached participants array on remaining member docs
    await Promise.allSettled(
      nextParticipants.map((uid) =>
        updateDoc(doc(db, 'conversations', conversationId, 'members', uid), {
          participants: nextParticipants,
          updatedAt: serverTimestamp(),
        })
      )
    );

    if (auditContext?.actorId) {
      const actor = (auditContext.actorName || 'Admin').trim().slice(0, 50);
      const removedName = (auditContext.removedMemberName || 'a participant').trim().slice(0, 50);
      await postGroupSystemActionMessage({
        conversationId,
        actorId: auditContext.actorId,
        participants: nextParticipants,
        systemNotice: `➖ ${actor} removed ${removedName}`,
      });
    }

    await rotateConversationKey(conversationId, nextParticipants);

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to remove member.';
    return { success: false, error: msg };
  }
}

/**
 * Removes the current user from a group conversation.
 * If the leaving user is the sole admin while others remain, automatically promotes
 * the next remaining member to admin first so the group stays healthy.
 */
export async function leaveGroupConversation(
  conversationId: string,
  currentUserId: string,
  currentParticipants: string[],
  currentAdminIds: string[],
  actorName?: string
): Promise<{ success: boolean; error?: string }> {
  if (!currentParticipants.includes(currentUserId)) {
    return { success: true };
  }

  const remainingParticipants = currentParticipants.filter((uid) => uid !== currentUserId);
  if (remainingParticipants.length < 1) {
    return {
      success: false,
      error: 'You are the only remaining member in this group. Use Delete Group instead.',
    };
  }

  const convRef = doc(db, 'conversations', conversationId);
  let effectiveAdmins = [...currentAdminIds];

  try {
    const leaverName = (actorName || 'A participant').trim().slice(0, 50);
    await postGroupSystemActionMessage({
      conversationId,
      actorId: currentUserId,
      participants: currentParticipants,
      systemNotice: `👋 ${leaverName} left the group`,
    });

    // If leaving user is the sole admin, promote another member first (Action 2)
    if (
      effectiveAdmins.includes(currentUserId) &&
      effectiveAdmins.filter((uid) => uid !== currentUserId).length === 0
    ) {
      const nextAdmin = remainingParticipants[0];
      effectiveAdmins = Array.from(new Set([...effectiveAdmins, nextAdmin]));
      await updateDoc(convRef, {
        adminIds: effectiveAdmins,
        updatedAt: serverTimestamp(),
      });
    }

    const nextAdminIds = effectiveAdmins.filter((uid) => uid !== currentUserId);

    // Self-leave (Action 3)
    await updateDoc(convRef, {
      participants: remainingParticipants,
      adminIds: nextAdminIds,
      updatedAt: serverTimestamp(),
    });

    await deleteDoc(doc(db, 'conversations', conversationId, 'members', currentUserId)).catch(
      () => {
        // Non-fatal
      }
    );

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to leave group.';
    return { success: false, error: msg };
  }
}

async function buildConversationSummaries(
  docs: Array<{ id: string; data: Record<string, unknown> }>,
  currentUserId: string
): Promise<ConversationSummary[]> {
  const profilePromiseCache = new Map<string, Promise<UserProfile | null>>();
  const getProfileDeduplicated = (uid: string): Promise<UserProfile | null> => {
    if (!uid) return Promise.resolve(null);
    let existing = profilePromiseCache.get(uid);
    if (!existing) {
      existing = resolvePartnerProfile(uid);
      profilePromiseCache.set(uid, existing);
    }
    return existing;
  };

  const summaries = await Promise.all(
    docs.map(async ({ id, data }) => {
      const isGroup = data.type === 'group';
      const participants = Array.isArray(data.participants)
        ? (data.participants as string[])
        : [];
      const adminIds = Array.isArray(data.adminIds) ? (data.adminIds as string[]) : [];

      const myMemberSnap = await getDoc(
        doc(db, 'conversations', id, 'members', currentUserId)
      ).catch(() => null);

      const rawLastMessageText = String(data.lastMessageText || '');
      const decryptedPreview = rawLastMessageText
        ? await decryptTextForConversation(rawLastMessageText, id)
        : null;
      const lastMessageText = decryptedPreview ? decryptedPreview.text : rawLastMessageText;
      const lastMessageSenderId = String(data.lastMessageSenderId || '');
      const lastMessageAtIso = tsToIso(data.lastMessageAt || data.updatedAt);
      const createdAtIso = tsToIso(data.createdAt);
      const updatedAtIso = tsToIso(data.updatedAt);

      const memberData =
        myMemberSnap && myMemberSnap.exists()
          ? (myMemberSnap.data() as Record<string, unknown>)
          : null;

      const myLastReadIso = memberData?.lastReadAt
        ? tsToIso(memberData.lastReadAt)
        : null;
      const firestoreLastReadMs = myLastReadIso ? new Date(myLastReadIso).getTime() : 0;
      const localLastReadMs =
        localConversationReadMsMap.get(`${currentUserId}:${id}`) ?? 0;
      const effectiveMyLastReadMs = Math.max(
        Number.isNaN(firestoreLastReadMs) ? 0 : firestoreLastReadMs,
        localLastReadMs
      );
      const lastMessageAtMs = new Date(lastMessageAtIso).getTime();

      const isPinned = Boolean(memberData?.isPinned);
      const isMuted = Boolean(memberData?.isMuted);
      const isArchived = Boolean(memberData?.isArchived);
      const disappearingTimerSeconds = normalizeDisappearingTimerSeconds(
        data.disappearingTimerSeconds
      );
      const pinnedMessageId =
        typeof data.pinnedMessageId === 'string' && data.pinnedMessageId
          ? data.pinnedMessageId
          : null;
      const pinnedMessagePreview =
        typeof data.pinnedMessagePreview === 'string' && data.pinnedMessagePreview
          ? data.pinnedMessagePreview
          : null;
      const pinnedByName =
        typeof data.pinnedByName === 'string' && data.pinnedByName ? data.pinnedByName : null;

      const isUnread = Boolean(
        lastMessageText &&
          lastMessageSenderId &&
          lastMessageSenderId !== currentUserId &&
          (effectiveMyLastReadMs === 0 ||
            (!Number.isNaN(lastMessageAtMs) && lastMessageAtMs > effectiveMyLastReadMs + 1000))
      );

      const myReadReceiptsEnabled = getLocalReadReceiptsPreference(currentUserId);

      if (isGroup) {
        const otherMemberUids = participants.filter((uid) => uid !== currentUserId);
        const [resolvedProfiles, otherGroupMemberSnaps] = await Promise.all([
          Promise.all(participants.map((uid) => getProfileDeduplicated(uid))),
          lastMessageSenderId === currentUserId && otherMemberUids.length > 0
            ? Promise.all(
                otherMemberUids.map((uid) =>
                  getDoc(doc(db, 'conversations', id, 'members', uid)).catch(() => null)
                )
              )
            : Promise.resolve([]),
        ]);
        const validProfiles = resolvedProfiles.filter((p): p is UserProfile => Boolean(p));

        let isGroupOutgoingSeenByAnyMember = false;
        if (lastMessageSenderId === currentUserId && myReadReceiptsEnabled && !Number.isNaN(lastMessageAtMs)) {
          isGroupOutgoingSeenByAnyMember = otherGroupMemberSnaps.some((snap) => {
            if (!snap || !snap.exists()) return false;
            const mData = snap.data() as Record<string, unknown>;
            if (!mData?.lastReadAt) return false;
            const memberReadIso = tsToIso(mData.lastReadAt);
            const memberReadMs = new Date(memberReadIso).getTime();
            return !Number.isNaN(memberReadMs) && memberReadMs >= lastMessageAtMs;
          });
        }

        const isGroupLastMessageRead =
          lastMessageSenderId === currentUserId
            ? isGroupOutgoingSeenByAnyMember
            : !isUnread;

        const summary: ConversationSummary = {
          id,
          type: 'group',
          title: String(data.title || 'Group Chat'),
          description: typeof data.description === 'string' && data.description ? data.description : null,
          avatar_url: typeof data.avatarUrl === 'string' && data.avatarUrl ? data.avatarUrl : null,
          created_by: String(data.createdBy || ''),
          direct_user_a: null,
          direct_user_b: null,
          disappearing_timer_seconds: disappearingTimerSeconds,
          participants,
          participant_profiles: validProfiles,
          admin_ids: adminIds,
          only_admins_can_message: Boolean(data.onlyAdminsCanMessage),
          only_admins_can_edit_info: Boolean(data.onlyAdminsCanEditInfo),
          invite_code: typeof data.inviteCode === 'string' && data.inviteCode ? data.inviteCode : null,
          invite_code_expires_at: data.inviteCodeExpiresAt ? tsToIso(data.inviteCodeExpiresAt) : null,
          pinned_message_id: pinnedMessageId,
          pinned_message_preview: pinnedMessagePreview,
          pinned_by_name: pinnedByName,
          created_at: createdAtIso,
          updated_at: updatedAtIso,
          last_message_at: lastMessageAtIso,
          unread_count: isUnread ? 1 : 0,
          is_pinned: isPinned,
          is_muted: isMuted,
          is_archived: isArchived,
          other_participant: null,
          last_message: lastMessageText
            ? {
                content: lastMessageText,
                sender_id: lastMessageSenderId,
                created_at: formatTimestamp(lastMessageAtIso),
                is_read: isGroupLastMessageRead,
              }
            : null,
        };
        return summary;
      }

      const otherUid = participants.find((uid) => uid !== currentUserId) || '';
      const [otherProfile, otherMemberSnap] = await Promise.all([
        otherUid ? getProfileDeduplicated(otherUid) : Promise.resolve(null),
        !isGroup && otherUid && lastMessageSenderId === currentUserId
          ? getDoc(doc(db, 'conversations', id, 'members', otherUid)).catch(() => null)
          : Promise.resolve(null),
      ]);

      const otherMemberData =
        otherMemberSnap && otherMemberSnap.exists()
          ? (otherMemberSnap.data() as Record<string, unknown>)
          : null;
      const otherLastReadIso = otherMemberData?.lastReadAt
        ? tsToIso(otherMemberData.lastReadAt)
        : null;
      const otherLastReadMs = otherLastReadIso ? new Date(otherLastReadIso).getTime() : 0;

      const partnerReadReceiptsEnabled = otherProfile?.read_receipts_enabled !== false;

      const isOutgoingReadByRecipient =
        lastMessageSenderId === currentUserId
          ? Boolean(
              myReadReceiptsEnabled &&
                partnerReadReceiptsEnabled &&
                otherLastReadIso &&
                !Number.isNaN(otherLastReadMs) &&
                !Number.isNaN(lastMessageAtMs) &&
                otherLastReadMs >= lastMessageAtMs
            )
          : !isUnread;

      const summary: ConversationSummary = {
        id,
        type: 'direct',
        title: otherProfile?.display_name || 'Private Chat',
        description: null,
        avatar_url: otherProfile?.avatar_url || null,
        created_by: String(data.createdBy || ''),
        direct_user_a: String(data.participantA || ''),
        direct_user_b: String(data.participantB || ''),
        disappearing_timer_seconds: disappearingTimerSeconds,
        participants,
        participant_profiles: otherProfile ? [otherProfile] : [],
        admin_ids: [],
        pinned_message_id: pinnedMessageId,
        pinned_message_preview: pinnedMessagePreview,
        pinned_by_name: pinnedByName,
        created_at: createdAtIso,
        updated_at: updatedAtIso,
        last_message_at: lastMessageAtIso,
        unread_count: isUnread ? 1 : 0,
        is_pinned: isPinned,
        is_muted: isMuted,
        is_archived: isArchived,
        other_participant: otherProfile,
        last_message: lastMessageText
          ? {
              content: lastMessageText,
              sender_id: lastMessageSenderId,
              created_at: formatTimestamp(lastMessageAtIso),
              is_read: isOutgoingReadByRecipient,
            }
          : null,
      };

      return summary;
    })
  );

  return sortConversationSummaries(
    summaries.filter((s): s is ConversationSummary => Boolean(s))
  );
}

/**
 * Deterministically sorts conversations with pinned threads first,
 * followed by most recent message timestamp descending.
 */
export function sortConversationSummaries(
  summaries: ConversationSummary[]
): ConversationSummary[] {
  return [...summaries].sort((a, b) => {
    const pinnedA = Boolean(a.is_pinned);
    const pinnedB = Boolean(b.is_pinned);
    if (pinnedA !== pinnedB) {
      return pinnedA ? -1 : 1;
    }
    const timeA = new Date(a.last_message_at || a.updated_at).getTime();
    const timeB = new Date(b.last_message_at || b.updated_at).getTime();
    return timeB - timeA;
  });
}

export interface ConversationPreferenceUpdate {
  isPinned?: boolean;
  isMuted?: boolean;
  isArchived?: boolean;
}

/**
 * Persists per-user pin, mute, and archive preferences on
 * /conversations/{conversationId}/members/{userId}.
 */
export async function updateConversationPreferences(
  conversationId: string,
  userId: string,
  prefs: ConversationPreferenceUpdate,
  participants?: string[]
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !userId) {
    return { success: false, error: 'Missing required parameters.' };
  }

  const sanitized: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof prefs.isPinned === 'boolean') sanitized.isPinned = prefs.isPinned;
  if (typeof prefs.isMuted === 'boolean') sanitized.isMuted = prefs.isMuted;
  if (typeof prefs.isArchived === 'boolean') sanitized.isArchived = prefs.isArchived;

  const memberRef = doc(db, 'conversations', conversationId, 'members', userId);
  try {
    await updateDoc(memberRef, sanitized);
    return { success: true };
  } catch (err: unknown) {
    if (participants && participants.length > 0) {
      try {
        await setDoc(memberRef, {
          conversationId,
          userId,
          participants,
          role: 'member',
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          ...sanitized,
        });
        return { success: true };
      } catch (fallbackErr: unknown) {
        const msg =
          fallbackErr instanceof Error
            ? fallbackErr.message
            : 'Failed to update conversation preferences.';
        return { success: false, error: msg };
      }
    }
    const msg = err instanceof Error ? err.message : 'Failed to update conversation preferences.';
    return { success: false, error: msg };
  }
}

/**
 * One-shot fetch of all conversations belonging to currentUserId.
 */
export async function fetchUserConversations(
  currentUserId: string
): Promise<FetchConversationsResult> {
  if (!currentUserId) return { conversations: [] };

  try {
    const q = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', currentUserId)
    );
    const snap = await getDocs(q);
    const rawDocs = snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as Record<string, unknown>,
    }));
    const summaries = await buildConversationSummaries(rawDocs, currentUserId);
    return { conversations: summaries };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load conversations.';
    return { conversations: [], error: msg };
  }
}

/**
 * Real-time Firestore onSnapshot subscription for the user's conversations list.
 */
export function subscribeUserConversations(
  currentUserId: string,
  onData: (conversations: ConversationSummary[]) => void,
  onError?: (errorMessage: string) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('participants', 'array-contains', currentUserId),
    limit(60)
  );

  let latestRawDocs: Array<{ id: string; data: Record<string, unknown> }> = [];
  const memberUnsubsByConv = new Map<string, Unsubscribe>();
  const keyUnsubsByConv = new Map<string, Unsubscribe>();
  const syncedConvOnSession = new Set<string>();
  let isActive = true;
  let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
  let rebuildSeq = 0;

  const scheduleRebuild = () => {
    if (!isActive || latestRawDocs.length === 0) return;
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(async () => {
      if (!isActive) return;
      const mySeq = ++rebuildSeq;
      const summaries = await buildConversationSummaries(latestRawDocs, currentUserId);
      if (isActive && mySeq === rebuildSeq) {
        onData(summaries);
      }
    }, 80);
  };

  const unsubConversations = onSnapshot(
    q,
    async (snapshot) => {
      if (!isActive) return;
      const rawDocs = snapshot.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      latestRawDocs = rawDocs;

      // Maintain real-time listeners on /members for conversations where currentUserId sent the last message
      // and on /keys/latest for encrypted conversations so chat previews unlock in real time
      const activeIds = new Set(rawDocs.map((d) => d.id));
      for (const [convId, unsub] of memberUnsubsByConv.entries()) {
        if (!activeIds.has(convId)) {
          unsub();
          memberUnsubsByConv.delete(convId);
        }
      }
      for (const [convId, unsub] of keyUnsubsByConv.entries()) {
        if (!activeIds.has(convId)) {
          unsub();
          keyUnsubsByConv.delete(convId);
        }
      }

      rawDocs.slice(0, 25).forEach(({ id, data }) => {
        const lastSenderId = String(data.lastMessageSenderId || '');
        const lastText = String(data.lastMessageText || '');
        const participants = Array.isArray(data.participants)
          ? (data.participants as unknown[]).map(String).filter(Boolean)
          : [];

        if (lastSenderId === currentUserId && !memberUnsubsByConv.has(id)) {
          const membersQ = query(
            collection(db, 'conversations', id, 'members'),
            where('participants', 'array-contains', currentUserId)
          );
          let isInitialMemberSnap = true;
          const unsubMem = onSnapshot(
            membersQ,
            () => {
              if (isInitialMemberSnap) {
                isInitialMemberSnap = false;
                return;
              }
              scheduleRebuild();
            },
            () => {}
          );
          memberUnsubsByConv.set(id, unsubMem);
        }

        if (isE2eePayload(lastText) && !keyUnsubsByConv.has(id) && keyUnsubsByConv.size < 15) {
          const latestKeyRef = doc(db, 'conversations', id, 'keys', 'latest');
          const unsubKey = onSnapshot(
            latestKeyRef,
            (keySnap) => {
              if (!isActive || !keySnap.exists()) return;
              void unwrapConversationKeyBundleDoc(
                id,
                keySnap.data() as Record<string, unknown>
              ).then((didUpdate) => {
                if (didUpdate && isActive) {
                  scheduleRebuild();
                }
              });
            },
            () => {}
          );
          keyUnsubsByConv.set(id, unsubKey);
        }

        if (
          isE2eePayload(lastText) &&
          !syncedConvOnSession.has(id) &&
          syncedConvOnSession.size < 12
        ) {
          syncedConvOnSession.add(id);
          void ensureConversationKeysSynced(id, participants.length > 0 ? participants : undefined);
        }
      });

      const mySeq = ++rebuildSeq;
      const summaries = await buildConversationSummaries(rawDocs, currentUserId);
      if (isActive && mySeq === rebuildSeq) {
        onData(summaries);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'conversations');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped.message : error.message);
      }
    }
  );

  const handleLocalDeleted = () => {
    scheduleRebuild();
  };
  const handleKeysUpdated = () => {
    scheduleRebuild();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('silica:conversation-deleted', handleLocalDeleted);
    window.addEventListener('silica:e2ee-keys-updated', handleKeysUpdated);
  }

  return () => {
    isActive = false;
    if (rebuildTimer) clearTimeout(rebuildTimer);
    if (typeof window !== 'undefined') {
      window.removeEventListener('silica:conversation-deleted', handleLocalDeleted);
      window.removeEventListener('silica:e2ee-keys-updated', handleKeysUpdated);
    }
    unsubConversations();
    for (const unsub of memberUnsubsByConv.values()) {
      unsub();
    }
    memberUnsubsByConv.clear();
    for (const unsub of keyUnsubsByConv.values()) {
      unsub();
    }
    keyUnsubsByConv.clear();
  };
}

/**
 * Format timestamp cleanly:
 * - Today: "2:30 PM"
 * - Yesterday: "Yesterday"
 * - Within a week: "Tue"
 * - Older: "Oct 12"
 */
export function formatTimestamp(dateStr?: string | null): string {
  if (!dateStr) return '';
  const date = new Date(dateStr);
  const now = new Date();

  if (isNaN(date.getTime())) return '';

  const isToday =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();

  if (isToday) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    date.getDate() === yesterday.getDate() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getFullYear() === yesterday.getFullYear();

  if (isYesterday) {
    return 'Yesterday';
  }

  const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  }

  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
