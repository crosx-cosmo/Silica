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
  getSortedParticipants,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase/client';
import { toIsoString } from '@/lib/services/user-service';

export type FriendshipRelationState =
  | 'none'
  | 'pending_outgoing'
  | 'pending_incoming'
  | 'friends'
  | 'blocked_by_me'
  | 'blocked_by_them';

export interface FriendshipRecord {
  id: string;
  participantA: string;
  participantB: string;
  participants: [string, string];
  requesterId: string;
  receiverId: string;
  status: 'pending' | 'accepted' | 'blocked';
  previousStatus?: 'pending' | 'accepted' | 'none';
  otherUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FriendshipsSnapshot {
  records: FriendshipRecord[];
  friendIds: Set<string>;
  blockedByMeIds: Set<string>;
  blockedByThemIds: Set<string>;
  incomingRequests: FriendshipRecord[];
  outgoingRequests: FriendshipRecord[];
  relationByUserId: Record<string, FriendshipRelationState>;
}

export function buildFriendshipDocId(uid1: string, uid2: string): string {
  const [a, b] = getSortedParticipants(uid1, uid2);
  return `fr_${a}_${b}`;
}

/**
 * Step 1 of Friend System:
 * 1st Person searches User ID -> clicks "Add Friend" -> creates `/friendships/fr_{uidA}_{uidB}` with status='pending'.
 */
export async function sendFriendRequest(
  requesterId: string,
  receiverId: string
): Promise<{ success: boolean; status?: 'pending' | 'accepted'; error: string | null }> {
  if (!requesterId || !receiverId || requesterId === receiverId) {
    return { success: false, error: 'Cannot add yourself as a friend.' };
  }

  const [participantA, participantB] = getSortedParticipants(requesterId, receiverId);
  const friendshipId = buildFriendshipDocId(requesterId, receiverId);
  const friendshipRef = doc(db, 'friendships', friendshipId);

  try {
    const existingSnap = await getDoc(friendshipRef);
    if (existingSnap.exists()) {
      const data = existingSnap.data();
      if (data.status === 'blocked') {
        return {
          success: false,
          error:
            data.requesterId === requesterId
              ? 'Please unblock this contact first.'
              : 'You cannot send a friend request to this contact.',
        };
      }
      if (data.status === 'accepted') {
        return { success: true, status: 'accepted', error: null };
      }
      // If the other person already sent a request to us, confirm it right away!
      if (data.status === 'pending' && data.receiverId === requesterId) {
        await updateDoc(friendshipRef, {
          status: 'accepted',
          updatedAt: serverTimestamp(),
        });
        return { success: true, status: 'accepted', error: null };
      }
      return { success: true, status: 'pending', error: null };
    }

    await setDoc(friendshipRef, {
      participantA,
      participantB,
      participants: [participantA, participantB],
      requesterId,
      receiverId,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return { success: true, status: 'pending', error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${friendshipId}`);
    } catch (formatted) {
      return {
        success: false,
        error: formatted instanceof Error ? formatted.message : 'Failed to send friend request.',
      };
    }
    return { success: false, error: 'Failed to send friend request.' };
  }
}

/**
 * Step 2 of Friend System:
 * 2nd Person confirms the friend request -> status becomes 'accepted' -> Both can now converse & see status/stories/contacts.
 */
export async function confirmFriendRequest(
  currentUserId: string,
  otherUserId: string,
  friendshipDocId?: string
): Promise<{ success: boolean; error: string | null }> {
  if (!currentUserId || !otherUserId || currentUserId === otherUserId) {
    return { success: false, error: 'Invalid friend request.' };
  }

  const friendshipId = friendshipDocId || buildFriendshipDocId(currentUserId, otherUserId);
  const friendshipRef = doc(db, 'friendships', friendshipId);

  try {
    await updateDoc(friendshipRef, {
      status: 'accepted',
      updatedAt: serverTimestamp(),
    });
    return { success: true, error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.UPDATE, `friendships/${friendshipId}`);
    } catch (formatted) {
      return {
        success: false,
        error:
          formatted instanceof Error ? formatted.message : 'Failed to confirm friend request.',
      };
    }
    return { success: false, error: 'Failed to confirm friend request.' };
  }
}

/**
 * Decline a pending friend request or cancel/remove an existing friendship.
 * Deletes canonical, explicit, and any lingering duplicate docs for this participant pair.
 */
export async function removeOrCancelFriendship(
  currentUserId: string,
  otherUserId: string,
  friendshipDocId?: string
): Promise<{ success: boolean; error: string | null }> {
  if (!currentUserId || !otherUserId) {
    return { success: false, error: 'Invalid user ID.' };
  }

  const canonicalId = buildFriendshipDocId(currentUserId, otherUserId);
  const targetIds = new Set<string>([canonicalId]);
  if (friendshipDocId && friendshipDocId.trim()) {
    targetIds.add(friendshipDocId.trim());
  }

  try {
    // Also discover any legacy/non-canonical duplicate docs linking these two users
    try {
      const q = query(
        collection(db, 'friendships'),
        where('participants', 'array-contains', currentUserId)
      );
      const snap = await getDocs(q);
      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const participants = Array.isArray(data.participants) ? data.participants : [];
        const matchesOther =
          participants.includes(otherUserId) ||
          data.participantA === otherUserId ||
          data.participantB === otherUserId ||
          data.requesterId === otherUserId ||
          data.receiverId === otherUserId;
        if (matchesOther) {
          targetIds.add(docSnap.id);
        }
      });
    } catch {
      // Proceed with deleting known explicit/canonical doc IDs
    }

    await Promise.all(
      Array.from(targetIds).map((id) => deleteDoc(doc(db, 'friendships', id)))
    );
    return { success: true, error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, `friendships/${canonicalId}`);
    } catch (formatted) {
      return {
        success: false,
        error: formatted instanceof Error ? formatted.message : 'Failed to remove friend request.',
      };
    }
    return { success: false, error: 'Failed to remove friend request.' };
  }
}

/**
 * Block a contact in real time:
 * - 1st Person (blockerId) blocks 2nd Person (targetUserId).
 * - Immediately hides 1st Person's Story, DP, Online status, and Last Seen from 2nd Person.
 * - Prevents both 1st Person and 2nd Person from messaging or calling each other until 1st Person unblocks.
 */
export async function blockUser(
  blockerId: string,
  targetUserId: string
): Promise<{ success: boolean; error: string | null }> {
  if (!blockerId || !targetUserId || blockerId === targetUserId) {
    return { success: false, error: 'Invalid user ID to block.' };
  }

  const [participantA, participantB] = getSortedParticipants(blockerId, targetUserId);
  const friendshipId = buildFriendshipDocId(blockerId, targetUserId);
  const friendshipRef = doc(db, 'friendships', friendshipId);

  try {
    const existingSnap = await getDoc(friendshipRef);

    if (existingSnap.exists()) {
      const existingData = existingSnap.data();
      const prevStatus: 'pending' | 'accepted' | 'none' =
        existingData.status === 'accepted'
          ? 'accepted'
          : existingData.status === 'pending'
          ? 'pending'
          : existingData.previousStatus === 'accepted'
          ? 'accepted'
          : 'none';

      await updateDoc(friendshipRef, {
        requesterId: blockerId,
        receiverId: targetUserId,
        status: 'blocked',
        previousStatus: prevStatus,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(friendshipRef, {
        participantA,
        participantB,
        participants: [participantA, participantB],
        requesterId: blockerId,
        receiverId: targetUserId,
        status: 'blocked',
        previousStatus: 'none',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return { success: true, error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${friendshipId}`);
    } catch (formatted) {
      return {
        success: false,
        error: formatted instanceof Error ? formatted.message : 'Failed to block user.',
      };
    }
    return { success: false, error: 'Failed to block user.' };
  }
}

/**
 * Unblock a contact in real time:
 * - Only the 1st Person (unblockerId === requesterId) who placed the block can unblock.
 * - Restores confirmed friendship if they were previously friends, or deletes the block record if they were not.
 */
export async function unblockUser(
  unblockerId: string,
  targetUserId: string
): Promise<{ success: boolean; error: string | null }> {
  if (!unblockerId || !targetUserId || unblockerId === targetUserId) {
    return { success: false, error: 'Invalid user ID to unblock.' };
  }

  const friendshipId = buildFriendshipDocId(unblockerId, targetUserId);
  const friendshipRef = doc(db, 'friendships', friendshipId);

  try {
    const existingSnap = await getDoc(friendshipRef);
    if (!existingSnap.exists()) {
      return { success: true, error: null };
    }

    const data = existingSnap.data();
    if (data.status === 'blocked' && data.requesterId !== unblockerId) {
      return {
        success: false,
        error: 'Only the person who initiated the block can unblock this contact.',
      };
    }

    if (data.previousStatus === 'accepted') {
      await updateDoc(friendshipRef, {
        status: 'accepted',
        previousStatus: 'accepted',
        updatedAt: serverTimestamp(),
      });
    } else {
      await deleteDoc(friendshipRef);
    }

    return { success: true, error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, `friendships/${friendshipId}`);
    } catch (formatted) {
      return {
        success: false,
        error: formatted instanceof Error ? formatted.message : 'Failed to unblock user.',
      };
    }
    return { success: false, error: 'Failed to unblock user.' };
  }
}

/**
 * Real-time subscription to all friendships, pending friend requests, and block relationships involving `currentUserId`.
 */
export function subscribeUserFriendships(
  currentUserId: string,
  onUpdate: (snapshot: FriendshipsSnapshot) => void
): Unsubscribe {
  const friendshipsRef = collection(db, 'friendships');
  const q = query(friendshipsRef, where('participants', 'array-contains', currentUserId));

  return onSnapshot(
    q,
    (snap) => {
      const records: FriendshipRecord[] = [];
      const friendIds = new Set<string>();
      const blockedByMeIds = new Set<string>();
      const blockedByThemIds = new Set<string>();
      const incomingRequests: FriendshipRecord[] = [];
      const outgoingRequests: FriendshipRecord[] = [];
      const relationByUserId: Record<string, FriendshipRelationState> = {};

      const seenIncomingIds = new Set<string>();
      const seenOutgoingIds = new Set<string>();

      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const participantA = String(data.participantA || '');
        const participantB = String(data.participantB || '');
        const requesterId = String(data.requesterId || '');
        const receiverId = String(data.receiverId || '');
        const rawStatus = data.status;
        if (rawStatus !== 'blocked' && rawStatus !== 'accepted' && rawStatus !== 'pending') {
          return;
        }
        const status: 'pending' | 'accepted' | 'blocked' = rawStatus;
        const previousStatus: 'pending' | 'accepted' | 'none' | undefined =
          data.previousStatus === 'accepted'
            ? 'accepted'
            : data.previousStatus === 'pending'
            ? 'pending'
            : data.previousStatus === 'none'
            ? 'none'
            : undefined;
        const otherUserId = participantA === currentUserId ? participantB : participantA;
        if (!otherUserId || otherUserId === currentUserId) return;

        const record: FriendshipRecord = {
          id: docSnap.id,
          participantA,
          participantB,
          participants: [participantA, participantB],
          requesterId,
          receiverId,
          status,
          ...(previousStatus ? { previousStatus } : {}),
          otherUserId,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };

        records.push(record);

        if (status === 'blocked') {
          if (requesterId === currentUserId) {
            blockedByMeIds.add(otherUserId);
            relationByUserId[otherUserId] = 'blocked_by_me';
          } else {
            blockedByThemIds.add(otherUserId);
            relationByUserId[otherUserId] = 'blocked_by_them';
          }
        } else if (status === 'accepted') {
          friendIds.add(otherUserId);
          relationByUserId[otherUserId] = 'friends';
        } else if (receiverId === currentUserId && requesterId !== currentUserId) {
          if (!seenIncomingIds.has(otherUserId)) {
            seenIncomingIds.add(otherUserId);
            incomingRequests.push(record);
          }
          relationByUserId[otherUserId] = 'pending_incoming';
        } else if (requesterId === currentUserId && receiverId !== currentUserId) {
          if (!seenOutgoingIds.has(otherUserId)) {
            seenOutgoingIds.add(otherUserId);
            outgoingRequests.push(record);
          }
          relationByUserId[otherUserId] = 'pending_outgoing';
        }
      });

      // Sort newest requests first
      incomingRequests.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );
      outgoingRequests.sort(
        (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      );

      onUpdate({
        records,
        friendIds,
        blockedByMeIds,
        blockedByThemIds,
        incomingRequests,
        outgoingRequests,
        relationByUserId,
      });
    },
    (error) => {
      console.warn('Friendships subscription warning:', error);
    }
  );
}
