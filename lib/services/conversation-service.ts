/**
 * Conversation Service — Firebase Firestore
 * Manages deterministic 1:1 private direct conversations (/conversations/dm_{uidA}_{uidB})
 * and multi-participant encrypted group conversations (/conversations/grp_{id}),
 * plus real-time subscription via Firestore onSnapshot.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  db,
  buildDirectConversationId,
  getSortedParticipants,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase/client';
import {
  getCachedUserProfile,
  getUserProfileById,
  toIsoString as tsToIso,
} from '@/lib/services/user-service';
import { decryptTextForConversation } from '@/lib/crypto/e2ee-service';
import type { ConversationSummary } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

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
    }

    // 3. Ensure current user's member document exists, and best-effort initialize recipient's member doc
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
            lastReadAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        )
      )
    );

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
  memberIds: string[];
  currentUserId: string;
  creatorName: string;
}): Promise<CreateConversationResult> {
  const { title, description = '', memberIds, currentUserId, creatorName } = params;

  if (!currentUserId) {
    return { conversationId: null, error: 'Authentication required.' };
  }

  const cleanTitle = title.trim().slice(0, 80);
  if (!cleanTitle) {
    return { conversationId: null, error: 'Please enter a group name.' };
  }

  const cleanDescription = description.trim().slice(0, 300);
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
      avatarUrl: '',
      participants,
      adminIds: [currentUserId],
      createdBy: currentUserId,
      lastMessageText: systemText,
      lastMessageSenderId: currentUserId,
      lastMessageAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Initialize member docs for every participant
    await Promise.all(
      participants.map((uid) =>
        setDoc(doc(db, 'conversations', conversationId, 'members', uid), {
          conversationId,
          userId: uid,
          participants,
          role: uid === currentUserId ? 'owner' : 'member',
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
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

    return { conversationId };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to create group.';
    return { conversationId: null, error: msg };
  }
}

/**
 * Updates group title and/or description (Group Admins only).
 */
export async function updateGroupDetails(
  conversationId: string,
  updates: { title?: string; description?: string }
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId) return { success: false, error: 'Missing conversation ID.' };

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.title === 'string') {
    const cleanTitle = updates.title.trim().slice(0, 80);
    if (!cleanTitle) {
      return { success: false, error: 'Group name cannot be empty.' };
    }
    payload.title = cleanTitle;
  }

  if (typeof updates.description === 'string') {
    payload.description = updates.description.trim().slice(0, 300);
  }

  try {
    await updateDoc(doc(db, 'conversations', conversationId), payload);
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update group details.';
    return { success: false, error: msg };
  }
}

/**
 * Adds one or more new members to an existing group (Group Admins only, max 20 total).
 */
export async function addGroupMembers(
  conversationId: string,
  newMemberIds: string[],
  currentParticipants: string[]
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

    // 2. Create /members docs for newly added users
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
            lastReadAt: serverTimestamp(),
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

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to add members to group.';
    return { success: false, error: msg };
  }
}

/**
 * Removes a member from a group (Group Admins only).
 */
export async function removeGroupMember(
  conversationId: string,
  targetUserId: string,
  currentParticipants: string[],
  currentAdminIds: string[]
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
  currentAdminIds: string[]
): Promise<{ success: boolean; error?: string }> {
  if (!currentParticipants.includes(currentUserId)) {
    return { success: true };
  }

  const remainingParticipants = currentParticipants.filter((uid) => uid !== currentUserId);
  if (remainingParticipants.length < 1) {
    return {
      success: false,
      error: 'You are the only remaining member in this group.',
    };
  }

  const convRef = doc(db, 'conversations', conversationId);
  let effectiveAdmins = [...currentAdminIds];

  try {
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

      const isPinned = Boolean(memberData?.isPinned);
      const isMuted = Boolean(memberData?.isMuted);
      const isArchived = Boolean(memberData?.isArchived);

      const isUnread = Boolean(
        lastMessageText &&
          lastMessageSenderId &&
          lastMessageSenderId !== currentUserId &&
          (!myLastReadIso ||
            new Date(lastMessageAtIso).getTime() > new Date(myLastReadIso).getTime() + 1000)
      );

      if (isGroup) {
        const resolvedProfiles = (
          await Promise.all(participants.map((uid) => resolvePartnerProfile(uid)))
        ).filter((p): p is UserProfile => Boolean(p));

        const summary: ConversationSummary = {
          id,
          type: 'group',
          title: String(data.title || 'Group Chat'),
          description: typeof data.description === 'string' && data.description ? data.description : null,
          avatar_url: typeof data.avatarUrl === 'string' && data.avatarUrl ? data.avatarUrl : null,
          created_by: String(data.createdBy || ''),
          direct_user_a: null,
          direct_user_b: null,
          participants,
          participant_profiles: resolvedProfiles,
          admin_ids: adminIds,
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
                is_read: !isUnread,
              }
            : null,
        };
        return summary;
      }

      const otherUid = participants.find((uid) => uid !== currentUserId) || '';
      const [otherProfile, otherMemberSnap] = await Promise.all([
        otherUid ? resolvePartnerProfile(otherUid) : Promise.resolve(null),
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

      const isOutgoingReadByRecipient =
        lastMessageSenderId === currentUserId
          ? Boolean(
              otherLastReadIso &&
                new Date(otherLastReadIso).getTime() + 1000 >=
                  new Date(lastMessageAtIso).getTime()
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
        participants,
        participant_profiles: otherProfile ? [otherProfile] : [],
        admin_ids: [],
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

  return sortConversationSummaries(summaries);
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
    where('participants', 'array-contains', currentUserId)
  );

  return onSnapshot(
    q,
    async (snapshot) => {
      const rawDocs = snapshot.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      const summaries = await buildConversationSummaries(rawDocs, currentUserId);
      onData(summaries);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'conversations');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped.message : error.message);
      }
    }
  );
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
