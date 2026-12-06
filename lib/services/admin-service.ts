import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  where,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import {
  mapPublicProfileDoc,
  toIsoString as timestampToIso,
} from '@/lib/services/user-service';
import {
  encryptTextForConversation,
  decryptTextForConversation,
  isE2eePayload,
} from '@/lib/crypto/e2ee-service';
import {
  mapFirestoreMessageDoc,
  decryptExtendedMessage,
  sendMessage as sendEncryptedMessage,
} from '@/lib/services/message-service';
import { cleanupOrphanedStorageFile } from '@/lib/services/attachment-service';
import type { UserProfile, UserStatus } from '@/types/database.types';
import type { ExtendedMessage, MessageReactionGroup } from '@/types/chat.types';

export interface AdminUserRecord extends UserProfile {
  isDiscoverable: boolean;
  liveStatus: UserStatus;
  lastActiveAt: string | null;
}

export interface AdminConversationRecord {
  id: string;
  isGroup: boolean;
  groupName: string | null;
  groupDescription: string | null;
  avatarUrl: string | null;
  participants: string[];
  participantProfiles: UserProfile[];
  groupAdmins: string[];
  createdBy: string | null;
  lastMessageAt: string | null;
  lastMessagePreview: string | null;
  lastMessageSenderId: string | null;
  disappearingTimerSeconds: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminStoryRecord {
  id: string;
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  mediaType: 'text' | 'image' | 'video' | 'voice';
  textContent: string | null;
  mediaUrl: string | null;
  createdAt: string;
  expiresAt: string;
  viewerCount: number;
  reactionCount: number;
}

export interface AdminCallRecord {
  id: string;
  conversationId: string;
  callerId: string;
  callerName: string;
  mode: 'audio' | 'video';
  status: string;
  participants: string[];
  createdAt: string;
}

const SUPER_ADMIN_EMAIL = 'amalpradhan170@gmail.com';
const SUPER_ADMIN_BRIDGE_EMAIL = 'amalpradhan170.superadmin@silica.crosx.in';

function getCurrentAuthSession(): { uid: string | null; isSuperAdmin: boolean } {
  const current = auth.currentUser;
  if (!current) {
    return { uid: null, isSuperAdmin: false };
  }
  const email = (current.email || '').trim().toLowerCase();
  return {
    uid: current.uid,
    isSuperAdmin:
      email === SUPER_ADMIN_EMAIL || email === SUPER_ADMIN_BRIDGE_EMAIL,
  };
}

/**
 * Fetches all registered users across `/publicProfiles`, enriches with `/presence` and `/users` email.
 */
export async function fetchAllUsersForAdmin(): Promise<AdminUserRecord[]> {
  const { uid, isSuperAdmin } = getCurrentAuthSession();
  if (!uid) {
    return [];
  }

  const profilesQuery = isSuperAdmin
    ? query(collection(db, 'publicProfiles'), limit(200))
    : query(collection(db, 'publicProfiles'), where('isDiscoverable', '==', true), limit(200));

  const [profilesSnap, presenceSnap, privateUsersSnap] = await Promise.all([
    getDocs(profilesQuery).catch(() => null),
    isSuperAdmin
      ? getDocs(query(collection(db, 'presence'), limit(200))).catch(() => null)
      : Promise.resolve(null),
    isSuperAdmin
      ? getDocs(query(collection(db, 'users'), limit(200))).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!profilesSnap) {
    return [];
  }

  const presenceByUid = new Map<string, { status: UserStatus; lastSeenAt: string | null }>();
  if (presenceSnap) {
    for (const d of presenceSnap.docs) {
      const data = d.data();
      const rawState = data.state || data.status;
      const status: UserStatus =
        rawState === 'online' || rawState === 'away' ? rawState : 'offline';
      presenceByUid.set(d.id, {
        status,
        lastSeenAt: timestampToIso(data.lastSeenAt || data.updatedAt),
      });
    }
  }

  const emailByUid = new Map<string, string>();
  if (privateUsersSnap) {
    for (const d of privateUsersSnap.docs) {
      const email = typeof d.data()?.email === 'string' ? d.data().email : '';
      if (email) emailByUid.set(d.id, email);
    }
  }

  const records: AdminUserRecord[] = profilesSnap.docs
    .map((docSnap) => {
      const raw = docSnap.data() as Record<string, unknown>;
      const base = mapPublicProfileDoc(docSnap.id, raw);
      const pres = presenceByUid.get(docSnap.id);
      const email = emailByUid.get(docSnap.id) || base.email;
      const isSuperAdminRow =
        (email || '').trim().toLowerCase() === SUPER_ADMIN_EMAIL ||
        base.is_admin === true;
      return {
        ...base,
        email,
        is_admin: isSuperAdminRow || base.is_admin,
        isDiscoverable: raw.isDiscoverable !== false,
        liveStatus: pres?.status || base.status || 'offline',
        lastActiveAt: pres?.lastSeenAt || base.last_seen_at || base.updated_at,
      };
    })
    .filter(
      (r) =>
        (r.email || '').trim().toLowerCase() !== SUPER_ADMIN_BRIDGE_EMAIL &&
        !r.username.startsWith('amalpradhan170_superadmin')
    );

  records.sort(
    (a, b) =>
      new Date(b.lastActiveAt || b.updated_at).getTime() -
      new Date(a.lastActiveAt || a.updated_at).getTime()
  );

  return records;
}

/**
 * Admin override: Update any user's profile fields (Display Name, Username, Bio, Status, Avatar, Discoverability).
 */
export async function adminUpdateUserProfile(
  uid: string,
  updates: {
    display_name?: string;
    username?: string;
    bio?: string;
    avatar_url?: string | null;
    status?: UserStatus;
    isDiscoverable?: boolean;
    read_receipts_enabled?: boolean;
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const publicRef = doc(db, 'publicProfiles', uid);
    const snap = await getDoc(publicRef);
    const existing = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
    const oldUsername = typeof existing.username === 'string' ? existing.username : '';

    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (updates.display_name !== undefined) {
      const cleanName = updates.display_name.trim().slice(0, 80) || 'Silica User';
      payload.displayName = cleanName;
      payload.displayNameLower = cleanName.toLowerCase();
    }

    if (updates.username !== undefined) {
      const cleanHandle = updates.username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 30);
      if (cleanHandle.length >= 3) {
        payload.username = cleanHandle;
        payload.usernameLower = cleanHandle;

        const claimRef = doc(db, 'usernames', cleanHandle);
        await setDoc(claimRef, {
          uid,
          username: cleanHandle,
          createdAt: serverTimestamp(),
        });

        if (oldUsername && oldUsername !== cleanHandle) {
          await deleteDoc(doc(db, 'usernames', oldUsername)).catch(() => {});
        }
      }
    }

    if (updates.bio !== undefined) {
      payload.bio = updates.bio.trim().slice(0, 300);
    }

    if (updates.avatar_url !== undefined) {
      payload.avatarUrl = (updates.avatar_url || '').trim();
    }

    if (updates.status !== undefined) {
      payload.status = updates.status;
      await setDoc(
        doc(db, 'presence', uid),
        {
          uid,
          state: updates.status,
          status: updates.status,
          lastSeenAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      ).catch(() => {});
    }

    if (updates.isDiscoverable !== undefined) {
      payload.isDiscoverable = updates.isDiscoverable;
    }

    if (updates.read_receipts_enabled !== undefined) {
      payload.readReceiptsEnabled = updates.read_receipts_enabled;
    }

    await setDoc(publicRef, { uid, ...payload }, { merge: true });
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update user profile.',
    };
  }
}

/**
 * Admin override: Permanently delete a user's profile, presence, private doc, and username claim.
 */
export async function adminDeleteUserAccount(
  uid: string,
  username?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await Promise.all([
      deleteDoc(doc(db, 'publicProfiles', uid)).catch(() => {}),
      deleteDoc(doc(db, 'users', uid)).catch(() => {}),
      deleteDoc(doc(db, 'presence', uid)).catch(() => {}),
      username
        ? deleteDoc(doc(db, 'usernames', username.toLowerCase())).catch(() => {})
        : Promise.resolve(),
    ]);
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to delete user account.',
    };
  }
}

/**
 * Admin Privacy Compliance Action ("Clear User's Data From Databases"):
 * Permanently wipes all of a user's stories, uploaded R2 story/chat media files,
 * authored messages across conversations, friendships, presence, and account records.
 */
export async function adminClearUserDataFromDatabases(
  uid: string,
  username?: string
): Promise<{
  success: boolean;
  deletedStories: number;
  deletedMessages: number;
  deletedR2Files: number;
  error?: string;
}> {
  let deletedStories = 0;
  let deletedMessages = 0;
  let deletedR2Files = 0;

  try {
    // 1. Delete all stories authored by this user + their R2 media files
    const storiesSnap = await getDocs(
      query(collection(db, 'stories'), where('userId', '==', uid), limit(150))
    ).catch(() => null);

    if (storiesSnap) {
      for (const sDoc of storiesSnap.docs) {
        const sData = sDoc.data() as Record<string, unknown>;
        const storagePath =
          typeof sData.storagePath === 'string' && sData.storagePath.trim()
            ? sData.storagePath.trim()
            : typeof sData.mediaUrl === 'string' &&
              !sData.mediaUrl.startsWith('http') &&
              !sData.mediaUrl.startsWith('data:')
            ? sData.mediaUrl.trim()
            : '';
        if (storagePath) {
          await cleanupOrphanedStorageFile(storagePath).catch(() => {});
          deletedR2Files += 1;
        }
        await deleteDoc(sDoc.ref).catch(() => {});
        deletedStories += 1;
      }
    }

    // 2. Find all conversations where this user is a participant and purge their messages + R2 attachments
    const convSnap = await getDocs(
      query(
        collection(db, 'conversations'),
        where('participants', 'array-contains', uid),
        limit(120)
      )
    ).catch(() => null);

    if (convSnap) {
      for (const cDoc of convSnap.docs) {
        const msgsSnap = await getDocs(
          query(collection(db, 'conversations', cDoc.id, 'messages'), limit(250))
        ).catch(() => null);

        if (msgsSnap) {
          for (const mDoc of msgsSnap.docs) {
            const mData = mDoc.data() as Record<string, unknown>;
            if (mData.senderId === uid) {
              const rawAttachments = Array.isArray(mData.attachments)
                ? (mData.attachments as Array<Record<string, unknown>>)
                : [];
              for (const att of rawAttachments) {
                const path =
                  typeof att.storagePath === 'string'
                    ? att.storagePath
                    : typeof att.storage_path === 'string'
                    ? att.storage_path
                    : '';
                if (path && !path.startsWith('inline:')) {
                  await cleanupOrphanedStorageFile(path).catch(() => {});
                  deletedR2Files += 1;
                }
              }
              await deleteDoc(mDoc.ref).catch(() => {});
              deletedMessages += 1;
            }
          }
        }

        // Remove user's member preference doc inside the conversation
        await deleteDoc(doc(db, 'conversations', cDoc.id, 'members', uid)).catch(
          () => {}
        );
      }
    }

    // 3. Delete friendships involving this user
    const friendshipsSnap = await getDocs(
      query(
        collection(db, 'friendships'),
        where('users', 'array-contains', uid),
        limit(150)
      )
    ).catch(() => null);
    if (friendshipsSnap) {
      await Promise.all(
        friendshipsSnap.docs.map((fDoc) => deleteDoc(fDoc.ref).catch(() => {}))
      );
    }

    // 4. Delete profile, private user doc, presence, and username reservation
    await Promise.all([
      deleteDoc(doc(db, 'publicProfiles', uid)).catch(() => {}),
      deleteDoc(doc(db, 'users', uid)).catch(() => {}),
      deleteDoc(doc(db, 'presence', uid)).catch(() => {}),
      username
        ? deleteDoc(doc(db, 'usernames', username.toLowerCase())).catch(() => {})
        : Promise.resolve(),
    ]);

    return {
      success: true,
      deletedStories,
      deletedMessages,
      deletedR2Files,
    };
  } catch (err) {
    return {
      success: false,
      deletedStories,
      deletedMessages,
      deletedR2Files,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to clear user data from databases.',
    };
  }
}

/**
 * Fetches all conversations across the entire platform and decrypts their latest message preview.
 */
export async function fetchAllConversationsForAdmin(
  usersByUid?: Map<string, UserProfile>
): Promise<AdminConversationRecord[]> {
  const { uid, isSuperAdmin } = getCurrentAuthSession();
  if (!uid) {
    return [];
  }

  const convQuery = isSuperAdmin
    ? query(collection(db, 'conversations'), limit(150))
    : query(
        collection(db, 'conversations'),
        where('participants', 'array-contains', uid),
        limit(150)
      );

  const convSnap = await getDocs(convQuery).catch(() => null);
  if (!convSnap) {
    return [];
  }

  let profileMap = usersByUid;
  if (!profileMap) {
    const allUsers = await fetchAllUsersForAdmin();
    profileMap = new Map(allUsers.map((u) => [u.id, u]));
  }

  const records = await Promise.all(
    convSnap.docs.map(async (d) => {
      const raw = d.data() as Record<string, unknown>;
      const participants = Array.isArray(raw.participants)
        ? (raw.participants as string[])
        : [];
      const participantProfiles = participants.map(
        (uid) =>
          profileMap!.get(uid) || {
            id: uid,
            username: `user_${uid.slice(0, 6)}`,
            display_name: `User ${uid.slice(0, 6)}`,
            avatar_url: null,
            bio: null,
            status: 'offline' as UserStatus,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }
      );

      let lastMessagePreview: string | null = null;
      const rawPreview =
        (typeof raw.lastMessagePreview === 'string' && raw.lastMessagePreview) ||
        (typeof raw.lastMessageContent === 'string' && raw.lastMessageContent) ||
        '';
      if (rawPreview) {
        if (isE2eePayload(rawPreview)) {
          try {
            const dec = await decryptTextForConversation(rawPreview, d.id);
            lastMessagePreview = dec.text;
          } catch {
            lastMessagePreview = '[Encrypted Message]';
          }
        } else {
          lastMessagePreview = rawPreview;
        }
      }

      return {
        id: d.id,
        isGroup: Boolean(raw.isGroup),
        groupName: typeof raw.groupName === 'string' ? raw.groupName : null,
        groupDescription:
          typeof raw.groupDescription === 'string' ? raw.groupDescription : null,
        avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null,
        participants,
        participantProfiles,
        groupAdmins: Array.isArray(raw.groupAdmins)
          ? (raw.groupAdmins as string[])
          : [],
        createdBy: typeof raw.createdBy === 'string' ? raw.createdBy : null,
        lastMessageAt: raw.lastMessageAt ? timestampToIso(raw.lastMessageAt) : null,
        lastMessagePreview,
        lastMessageSenderId:
          typeof raw.lastMessageSenderId === 'string'
            ? raw.lastMessageSenderId
            : null,
        disappearingTimerSeconds:
          typeof raw.disappearingTimerSeconds === 'number'
            ? raw.disappearingTimerSeconds
            : 0,
        createdAt: timestampToIso(raw.createdAt),
        updatedAt: timestampToIso(raw.updatedAt),
      };
    })
  );

  records.sort(
    (a, b) =>
      new Date(b.lastMessageAt || b.updatedAt).getTime() -
      new Date(a.lastMessageAt || a.updatedAt).getTime()
  );

  return records;
}

/**
 * Fetches and decrypts all messages in any conversation for the Admin Inspector.
 */
export async function fetchConversationMessagesForAdmin(
  conversationId: string
): Promise<ExtendedMessage[]> {
  const { uid } = getCurrentAuthSession();
  if (!uid) {
    return [];
  }
  const messagesRef = collection(db, 'conversations', conversationId, 'messages');
  const q = query(messagesRef, orderBy('createdAt', 'asc'), limit(200));
  const snap = await getDocs(q).catch(() => null);
  if (!snap) {
    return [];
  }
  const emptyReactions = new Map<string, MessageReactionGroup[]>();

  const decrypted = await Promise.all(
    snap.docs.map(async (docSnap) => {
      const data = {
        ...(docSnap.data() as Record<string, unknown>),
        conversationId,
      };
      const mapped = mapFirestoreMessageDoc(docSnap.id, data, emptyReactions);
      return decryptExtendedMessage(mapped);
    })
  );

  return decrypted;
}

/**
 * Admin Universal Edit: Edits ANY message in ANY conversation regardless of original sender or 5m/24h time window.
 */
export async function adminEditAnyMessage(
  conversationId: string,
  messageId: string,
  newPlaintextContent: string
): Promise<boolean> {
  const trimmed = newPlaintextContent.trim().slice(0, 4000);
  if (!trimmed) return false;

  const encryptedContent = await encryptTextForConversation(trimmed, conversationId);
  const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);

  await updateDoc(msgRef, {
    content: encryptedContent,
    isEdited: true,
    editedAt: serverTimestamp(),
    isDeleted: false,
    deletedAt: null,
    updatedAt: serverTimestamp(),
  });

  return true;
}

/**
 * Admin Universal Delete: Soft-deletes for everyone OR permanently purges ANY message regardless of sender or time window.
 */
export async function adminDeleteAnyMessage(
  conversationId: string,
  messageId: string,
  mode: 'everyone' | 'purge' = 'everyone'
): Promise<boolean> {
  const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);

  if (mode === 'purge') {
    await deleteDoc(msgRef);
    return true;
  }

  await updateDoc(msgRef, {
    content: '',
    attachments: [],
    isDeleted: true,
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return true;
}

/**
 * Admin Universal Forward: Forwards ANY message into any target conversation as the specified sender.
 */
export async function adminForwardAnyMessage(
  sourceMessage: ExtendedMessage,
  targetConversationId: string,
  targetParticipants: string[],
  actAsSenderId: string
): Promise<ExtendedMessage | null> {
  const res = await sendEncryptedMessage({
    conversationId: targetConversationId,
    senderId: actAsSenderId,
    participants: targetParticipants,
    content: sourceMessage.content,
    messageType:
      sourceMessage.message_type === 'system' ? 'text' : sourceMessage.message_type,
    isForwarded: true,
    attachments: (sourceMessage.attachments || []).map((a) => ({
      storagePath: a.storage_path,
      fileName: a.file_name,
      mimeType: a.mime_type,
      fileSize: a.file_size,
      inlineData:
        a.signedUrl && a.signedUrl.startsWith('data:') ? a.signedUrl : undefined,
    })),
  });
  return res.message;
}

/**
 * Admin Inject/Send Message: Sends an encrypted message into any conversation acting as any participant.
 */
export async function adminSendMessageAsUser(
  conversationId: string,
  participants: string[],
  actAsSenderId: string,
  plaintextContent: string
): Promise<ExtendedMessage | null> {
  const res = await sendEncryptedMessage({
    conversationId,
    senderId: actAsSenderId,
    participants,
    content: plaintextContent,
    messageType: 'text',
  });
  return res.message;
}

/**
 * Admin Delete Entire Conversation (including messages and member docs).
 */
export async function adminDeleteConversation(conversationId: string): Promise<boolean> {
  try {
    const messagesSnap = await getDocs(
      collection(db, 'conversations', conversationId, 'messages')
    ).catch(() => null);
    const membersSnap = await getDocs(
      collection(db, 'conversations', conversationId, 'members')
    ).catch(() => null);

    const batch = writeBatch(db);
    let count = 0;

    if (messagesSnap) {
      for (const m of messagesSnap.docs) {
        if (count < 450) {
          batch.delete(m.ref);
          count++;
        }
      }
    }
    if (membersSnap) {
      for (const mem of membersSnap.docs) {
        if (count < 450) {
          batch.delete(mem.ref);
          count++;
        }
      }
    }

    batch.delete(doc(db, 'conversations', conversationId));
    await batch.commit();
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches all stories across `/stories` for Admin inspection & moderation.
 */
export async function fetchAllStoriesForAdmin(): Promise<AdminStoryRecord[]> {
  const { uid, isSuperAdmin } = getCurrentAuthSession();
  if (!uid) {
    return [];
  }
  const storiesQuery = isSuperAdmin
    ? query(collection(db, 'stories'), limit(150))
    : query(collection(db, 'stories'), where('isActive', '==', true), limit(150));
  const snap = await getDocs(storiesQuery).catch(() => null);
  if (!snap) {
    return [];
  }
  const items: AdminStoryRecord[] = snap.docs.map((d) => {
    const raw = d.data() as Record<string, unknown>;
    const viewers = Array.isArray(raw.viewerIds) ? raw.viewerIds.length : 0;
    const reactions =
      raw.reactions && typeof raw.reactions === 'object'
        ? Object.keys(raw.reactions as Record<string, unknown>).length
        : 0;
    return {
      id: d.id,
      userId: typeof raw.userId === 'string' ? raw.userId : '',
      username: typeof raw.username === 'string' ? raw.username : 'user',
      displayName:
        typeof raw.displayName === 'string' ? raw.displayName : 'Silica User',
      avatarUrl: typeof raw.avatarUrl === 'string' ? raw.avatarUrl : null,
      mediaType:
        raw.mediaType === 'image' ||
        raw.mediaType === 'video' ||
        raw.mediaType === 'voice'
          ? raw.mediaType
          : 'text',
      textContent: typeof raw.textContent === 'string' ? raw.textContent : null,
      mediaUrl: typeof raw.mediaUrl === 'string' ? raw.mediaUrl : null,
      createdAt: timestampToIso(raw.createdAt),
      expiresAt: timestampToIso(raw.expiresAt),
      viewerCount: viewers,
      reactionCount: reactions,
    };
  });

  items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return items;
}

export async function adminDeleteStory(storyId: string): Promise<boolean> {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches all call sessions across `/calls` for Admin inspection & control.
 */
export async function fetchAllCallsForAdmin(): Promise<AdminCallRecord[]> {
  const { uid, isSuperAdmin } = getCurrentAuthSession();
  if (!uid) {
    return [];
  }
  const callsQuery = isSuperAdmin
    ? query(collection(db, 'calls'), limit(150))
    : query(
        collection(db, 'calls'),
        where('participants', 'array-contains', uid),
        limit(150)
      );
  const snap = await getDocs(callsQuery).catch(() => null);
  if (!snap) {
    return [];
  }
  const items: AdminCallRecord[] = snap.docs.map((d) => {
    const raw = d.data() as Record<string, unknown>;
    return {
      id: d.id,
      conversationId:
        typeof raw.conversationId === 'string' ? raw.conversationId : '',
      callerId: typeof raw.callerId === 'string' ? raw.callerId : '',
      callerName:
        typeof raw.callerName === 'string' ? raw.callerName : 'Silica Caller',
      mode: raw.mode === 'video' ? 'video' : 'audio',
      status: typeof raw.status === 'string' ? raw.status : 'ended',
      participants: Array.isArray(raw.participants)
        ? (raw.participants as string[])
        : [],
      createdAt: timestampToIso(raw.createdAt),
    };
  });

  items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return items;
}

export async function adminTerminateCall(callId: string): Promise<boolean> {
  try {
    await updateDoc(doc(db, 'calls', callId), {
      status: 'ended',
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch {
    return false;
  }
}
