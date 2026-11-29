import {
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  | 'friends';

export interface FriendshipRecord {
  id: string;
  participantA: string;
  participantB: string;
  participants: [string, string];
  requesterId: string;
  receiverId: string;
  status: 'pending' | 'accepted';
  otherUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface FriendshipsSnapshot {
  records: FriendshipRecord[];
  friendIds: Set<string>;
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

    const now = Timestamp.now();
    await setDoc(friendshipRef, {
      participantA,
      participantB,
      participants: [participantA, participantB],
      requesterId,
      receiverId,
      status: 'pending',
      createdAt: now,
      updatedAt: now,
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
  otherUserId: string
): Promise<{ success: boolean; error: string | null }> {
  if (!currentUserId || !otherUserId || currentUserId === otherUserId) {
    return { success: false, error: 'Invalid friend request.' };
  }

  const friendshipId = buildFriendshipDocId(currentUserId, otherUserId);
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
 */
export async function removeOrCancelFriendship(
  currentUserId: string,
  otherUserId: string
): Promise<{ success: boolean; error: string | null }> {
  if (!currentUserId || !otherUserId) {
    return { success: false, error: 'Invalid user ID.' };
  }

  const friendshipId = buildFriendshipDocId(currentUserId, otherUserId);
  const friendshipRef = doc(db, 'friendships', friendshipId);

  try {
    await deleteDoc(friendshipRef);
    return { success: true, error: null };
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.DELETE, `friendships/${friendshipId}`);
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
 * Real-time subscription to all friendships & pending friend requests involving `currentUserId`.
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
      const incomingRequests: FriendshipRecord[] = [];
      const outgoingRequests: FriendshipRecord[] = [];
      const relationByUserId: Record<string, FriendshipRelationState> = {};

      snap.docs.forEach((docSnap) => {
        const data = docSnap.data();
        const participantA = String(data.participantA || '');
        const participantB = String(data.participantB || '');
        const requesterId = String(data.requesterId || '');
        const receiverId = String(data.receiverId || '');
        const status: 'pending' | 'accepted' =
          data.status === 'accepted' ? 'accepted' : 'pending';
        const otherUserId = participantA === currentUserId ? participantB : participantA;
        if (!otherUserId) return;

        const record: FriendshipRecord = {
          id: docSnap.id,
          participantA,
          participantB,
          participants: [participantA, participantB],
          requesterId,
          receiverId,
          status,
          otherUserId,
          createdAt: toIsoString(data.createdAt),
          updatedAt: toIsoString(data.updatedAt),
        };

        records.push(record);

        if (status === 'accepted') {
          friendIds.add(otherUserId);
          relationByUserId[otherUserId] = 'friends';
        } else if (receiverId === currentUserId) {
          incomingRequests.push(record);
          relationByUserId[otherUserId] = 'pending_incoming';
        } else {
          outgoingRequests.push(record);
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
