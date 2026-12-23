import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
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
  decryptTextForConversation,
  isE2eePayload,
} from '@/lib/crypto/e2ee-service';
import { cleanupOrphanedStorageFile } from '@/lib/services/attachment-service';
import type { UserProfile, UserStatus } from '@/types/database.types';

export interface AdminReportRecord {
  id: string;
  reporterId: string;
  targetUserId: string;
  reason: string;
  status: 'open' | 'reviewed' | 'resolved' | 'dismissed';
  details: string | null;
  conversationId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminBanRecord {
  uid: string;
  reason: string;
  bannedBy: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

function sanitizeSafeAvatarUrl(raw: string | null): { valid: boolean; value: string; error?: string } {
  const trimmed = (raw || '').trim();
  if (!trimmed) {
    return { valid: true, value: '' };
  }
  if (trimmed.length > 150000) {
    return {
      valid: false,
      value: '',
      error: 'Avatar image is too large. Please upload a smaller image (compressed max ~150KB).',
    };
  }
  if (/^data:image\/(webp|jpeg|jpg|png|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  if (trimmed.startsWith('/')) {
    return { valid: true, value: trimmed };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return { valid: true, value: parsed.toString() };
    }
  } catch {
    // Fall through to invalid URL error
  }
  return {
    valid: false,
    value: '',
    error: 'Invalid avatar URL. Upload an image file or enter a valid https:// image link.',
  };
}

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

const OWNER_ADMIN_EMAIL = 'amalpradhan170@gmail.com';

async function getCurrentAuthSession(): Promise<{ uid: string | null; isSuperAdmin: boolean }> {
  const current = auth.currentUser;
  if (!current) {
    return { uid: null, isSuperAdmin: false };
  }
  const emailLower = (current.email || '').trim().toLowerCase();
  const isVerifiedProvider =
    current.emailVerified ||
    current.providerData.some((p) => p.providerId === 'google.com');
  const isOwnerIdentity = emailLower === OWNER_ADMIN_EMAIL && isVerifiedProvider;
  try {
    const tokenResult = await current.getIdTokenResult();
    const isClaimAdmin = Boolean(
      isOwnerIdentity ||
        (tokenResult.claims?.admin === true && current.emailVerified)
    );
    return {
      uid: current.uid,
      isSuperAdmin: isClaimAdmin,
    };
  } catch {
    return { uid: current.uid, isSuperAdmin: isOwnerIdentity };
  }
}

/**
 * Fetches all registered users across `/publicProfiles`, enriches with `/presence`.
 * Admins only access public profiles, reports, and bans (never private messages or PII).
 */
export async function fetchAllUsersForAdmin(): Promise<AdminUserRecord[]> {
  const { uid, isSuperAdmin } = await getCurrentAuthSession();
  if (!uid) {
    return [];
  }

  const profilesQuery = isSuperAdmin
    ? query(collection(db, 'publicProfiles'), limit(200))
    : query(collection(db, 'publicProfiles'), where('isDiscoverable', '==', true), limit(200));

  const [profilesSnap, presenceSnap] = await Promise.all([
    getDocs(profilesQuery).catch(() => null),
    isSuperAdmin
      ? getDocs(query(collection(db, 'presence'), limit(200))).catch(() => null)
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

  const records: AdminUserRecord[] = profilesSnap.docs.map((docSnap) => {
    const raw = docSnap.data() as Record<string, unknown>;
    const base = mapPublicProfileDoc(docSnap.id, raw);
    const pres = presenceByUid.get(docSnap.id);
    const isSuperAdminRow = base.is_admin === true;
    return {
      ...base,
      is_admin: isSuperAdminRow || base.is_admin,
        isDiscoverable: raw.isDiscoverable !== false,
        liveStatus: pres?.status || base.status || 'offline',
        lastActiveAt: pres?.lastSeenAt || base.last_seen_at || base.updated_at,
      };
    });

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
    const { isSuperAdmin } = await getCurrentAuthSession();
    if (!isSuperAdmin) {
      return { success: false, error: 'Super Admin authentication required.' };
    }

    const publicRef = doc(db, 'publicProfiles', uid);
    const snap = await getDoc(publicRef);
    const existing = snap.exists() ? (snap.data() as Record<string, unknown>) : {};
    const oldUsername =
      typeof existing.username === 'string' ? existing.username.trim().toLowerCase() : '';

    const payload: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (updates.display_name !== undefined) {
      const cleanName = updates.display_name.trim().slice(0, 80);
      if (!cleanName) {
        return { success: false, error: 'Display name cannot be empty.' };
      }
      payload.displayName = cleanName;
      payload.displayNameLower = cleanName.toLowerCase();
    }

    let newHandleToClaim: string | null = null;
    if (updates.username !== undefined) {
      const cleanHandle = updates.username
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_.]/g, '')
        .slice(0, 30);
      if (cleanHandle.length < 3 || !/^[a-z0-9_.]{3,30}$/.test(cleanHandle)) {
        return {
          success: false,
          error: 'Username must be 3-30 characters using letters, numbers, dots, or underscores.',
        };
      }
      payload.username = cleanHandle;
      payload.usernameLower = cleanHandle;

      // Only claim a new username doc when the handle actually changes
      // (Firestore rules disallow overwriting existing /usernames/{handle} docs).
      if (cleanHandle !== oldUsername) {
        const claimRef = doc(db, 'usernames', cleanHandle);
        const claimSnap = await getDoc(claimRef);
        if (claimSnap.exists()) {
          const claimedBy = (claimSnap.data() as Record<string, unknown>).uid;
          if (claimedBy && claimedBy !== uid) {
            return {
              success: false,
              error: `Username @${cleanHandle} is already taken by another account.`,
            };
          }
        } else {
          newHandleToClaim = cleanHandle;
        }
      }
    }

    if (updates.bio !== undefined) {
      payload.bio = updates.bio.trim().slice(0, 300);
    }

    if (updates.avatar_url !== undefined) {
      const safeAvatar = sanitizeSafeAvatarUrl(updates.avatar_url);
      if (!safeAvatar.valid) {
        return { success: false, error: safeAvatar.error };
      }
      payload.avatarUrl = safeAvatar.value;
    }

    if (updates.status !== undefined) {
      const validStatus: UserStatus =
        updates.status === 'online' || updates.status === 'away' ? updates.status : 'offline';
      payload.status = validStatus;
    }

    if (updates.isDiscoverable !== undefined) {
      payload.isDiscoverable = Boolean(updates.isDiscoverable);
    }

    if (updates.read_receipts_enabled !== undefined) {
      payload.readReceiptsEnabled = Boolean(updates.read_receipts_enabled);
    }

    if (newHandleToClaim) {
      await setDoc(doc(db, 'usernames', newHandleToClaim), {
        uid,
        username: newHandleToClaim,
        createdAt: serverTimestamp(),
      });
    }

    await setDoc(publicRef, { uid, ...payload }, { merge: true });

    if (newHandleToClaim && oldUsername && oldUsername !== newHandleToClaim) {
      await deleteDoc(doc(db, 'usernames', oldUsername)).catch(() => {});
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update user profile.',
    };
  }
}

/**
 * Admin override: Permanently delete a user's profile, presence, private doc, ban record, and username claim.
 */
export async function adminDeleteUserAccount(
  uid: string,
  username?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { isSuperAdmin } = await getCurrentAuthSession();
    if (!isSuperAdmin) {
      return { success: false, error: 'Super Admin authentication required.' };
    }

    let handleToDelete = (username || '').trim().toLowerCase();
    if (!handleToDelete) {
      const profileSnap = await getDoc(doc(db, 'publicProfiles', uid)).catch(() => null);
      if (profileSnap && profileSnap.exists()) {
        const rawHandle = (profileSnap.data() as Record<string, unknown>).username;
        if (typeof rawHandle === 'string') {
          handleToDelete = rawHandle.trim().toLowerCase();
        }
      }
    }

    const results = await Promise.allSettled([
      deleteDoc(doc(db, 'publicProfiles', uid)),
      deleteDoc(doc(db, 'users', uid)),
      deleteDoc(doc(db, 'presence', uid)),
      deleteDoc(doc(db, 'bans', uid)),
      handleToDelete ? deleteDoc(doc(db, 'usernames', handleToDelete)) : Promise.resolve(),
    ]);
    const publicProfileFailed = results[0].status === 'rejected';
    if (publicProfileFailed) {
      const reason = (results[0] as PromiseRejectedResult).reason;
      return {
        success: false,
        error: reason instanceof Error ? reason.message : 'Failed to delete user profile.',
      };
    }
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
      query(collection(db, 'stories'), where('authorId', '==', uid), limit(150))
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
          const cleaned = await cleanupOrphanedStorageFile(storagePath).catch(() => false);
          if (cleaned) deletedR2Files += 1;
        }
        try {
          await deleteDoc(sDoc.ref);
          deletedStories += 1;
        } catch {
          // Skip stories rejected by security rules
        }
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
          query(
            collection(db, 'conversations', cDoc.id, 'messages'),
            where('participants', 'array-contains', uid),
            limit(250)
          )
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
                  const cleaned = await cleanupOrphanedStorageFile(path).catch(() => false);
                  if (cleaned) deletedR2Files += 1;
                }
              }
              try {
                await deleteDoc(mDoc.ref);
                deletedMessages += 1;
              } catch {
                // Skip messages rejected by security rules
              }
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
        where('participants', 'array-contains', uid),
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
  const { uid } = await getCurrentAuthSession();
  if (!uid) {
    return [];
  }

  // Admins may only read conversations they personally participate in
  const convQuery = query(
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
 * Admin Delete Entire Conversation (including messages and member docs).
 */
export async function adminDeleteConversation(conversationId: string): Promise<boolean> {
  const actorUid = auth.currentUser?.uid || '';
  if (!actorUid) return false;
  try {
    const [messagesSnap, membersSnap, keysSnap, reactionsSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'conversations', conversationId, 'messages'),
          where('participants', 'array-contains', actorUid)
        )
      ).catch(() => null),
      getDocs(
        query(
          collection(db, 'conversations', conversationId, 'members'),
          where('participants', 'array-contains', actorUid)
        )
      ).catch(() => null),
      getDocs(collection(db, 'conversations', conversationId, 'keys')).catch(() => null),
      getDocs(
        query(
          collection(db, 'conversations', conversationId, 'reactions'),
          where('participants', 'array-contains', actorUid)
        )
      ).catch(() => null),
    ]);

    const refsToDelete = [
      ...(messagesSnap?.docs.map((d) => d.ref) || []),
      ...(membersSnap?.docs.map((d) => d.ref) || []),
      ...(keysSnap?.docs.map((d) => d.ref) || []),
      ...(reactionsSnap?.docs.map((d) => d.ref) || []),
      doc(db, 'conversations', conversationId),
    ];

    const CHUNK_SIZE = 400;
    for (let i = 0; i < refsToDelete.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + CHUNK_SIZE)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches all stories across `/stories` for Admin inspection & moderation.
 */
export async function fetchAllStoriesForAdmin(): Promise<AdminStoryRecord[]> {
  const { uid } = await getCurrentAuthSession();
  if (!uid) {
    return [];
  }
  const storiesQuery = query(
    collection(db, 'stories'),
    where('isActive', '==', true),
    limit(150)
  );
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
    const mediaCandidate =
      (typeof raw.inlineData === 'string' && raw.inlineData) ||
      (typeof raw.storagePath === 'string' && raw.storagePath) ||
      (typeof raw.mediaUrl === 'string' && raw.mediaUrl) ||
      null;
    return {
      id: d.id,
      userId:
        typeof raw.authorId === 'string'
          ? raw.authorId
          : typeof raw.userId === 'string'
          ? raw.userId
          : '',
      username:
        typeof raw.authorUsername === 'string'
          ? raw.authorUsername
          : typeof raw.username === 'string'
          ? raw.username
          : 'user',
      displayName:
        typeof raw.authorName === 'string'
          ? raw.authorName
          : typeof raw.displayName === 'string'
          ? raw.displayName
          : 'Silica User',
      avatarUrl:
        typeof raw.authorAvatarUrl === 'string'
          ? raw.authorAvatarUrl
          : typeof raw.avatarUrl === 'string'
          ? raw.avatarUrl
          : null,
      mediaType:
        raw.mediaType === 'image' ||
        raw.mediaType === 'video' ||
        raw.mediaType === 'voice'
          ? raw.mediaType
          : 'text',
      textContent: typeof raw.textContent === 'string' ? raw.textContent : null,
      mediaUrl: mediaCandidate,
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

export async function fetchAllCallsForAdmin(): Promise<AdminCallRecord[]> {
  const { uid } = await getCurrentAuthSession();
  if (!uid) {
    return [];
  }
  const callsQuery = query(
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

/**
 * Fetches user-submitted safety reports for Super Admin review.
 */
export async function fetchReportsForAdmin(): Promise<AdminReportRecord[]> {
  const { isSuperAdmin } = await getCurrentAuthSession();
  if (!isSuperAdmin) {
    return [];
  }
  const snap = await getDocs(query(collection(db, 'reports'), limit(150))).catch(() => null);
  if (!snap) {
    return [];
  }
  const records: AdminReportRecord[] = snap.docs.map((d) => {
    const raw = d.data() as Record<string, unknown>;
    const rawStatus = raw.status;
    const status: AdminReportRecord['status'] =
      rawStatus === 'reviewed' || rawStatus === 'resolved' || rawStatus === 'dismissed'
        ? rawStatus
        : 'open';
    return {
      id: d.id,
      reporterId: typeof raw.reporterId === 'string' ? raw.reporterId : '',
      targetUserId: typeof raw.targetUserId === 'string' ? raw.targetUserId : '',
      reason: typeof raw.reason === 'string' ? raw.reason : 'Unspecified report',
      status,
      details: typeof raw.details === 'string' ? raw.details : null,
      conversationId: typeof raw.conversationId === 'string' ? raw.conversationId : null,
      createdAt: timestampToIso(raw.createdAt),
      updatedAt: timestampToIso(raw.updatedAt || raw.createdAt),
    };
  });
  records.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  return records;
}

export async function adminUpdateReportStatus(
  reportId: string,
  status: AdminReportRecord['status']
): Promise<{ success: boolean; error?: string }> {
  try {
    const { isSuperAdmin } = await getCurrentAuthSession();
    if (!isSuperAdmin) {
      return { success: false, error: 'Super Admin authentication required.' };
    }
    await updateDoc(doc(db, 'reports', reportId), {
      status,
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to update report status.',
    };
  }
}

export async function adminDeleteReport(reportId: string): Promise<boolean> {
  try {
    const { isSuperAdmin } = await getCurrentAuthSession();
    if (!isSuperAdmin) return false;
    await deleteDoc(doc(db, 'reports', reportId));
    return true;
  } catch {
    return false;
  }
}

/**
 * Fetches active user bans from `/bans`.
 */
export async function fetchBansForAdmin(): Promise<AdminBanRecord[]> {
  const { isSuperAdmin } = await getCurrentAuthSession();
  if (!isSuperAdmin) {
    return [];
  }
  const snap = await getDocs(query(collection(db, 'bans'), limit(200))).catch(() => null);
  if (!snap) {
    return [];
  }
  const records: AdminBanRecord[] = snap.docs.map((d) => {
    const raw = d.data() as Record<string, unknown>;
    return {
      uid: d.id,
      reason:
        typeof raw.reason === 'string' && raw.reason.trim()
          ? raw.reason.trim()
          : 'Suspended by Admin',
      bannedBy: typeof raw.bannedBy === 'string' ? raw.bannedBy : OWNER_ADMIN_EMAIL,
      active: raw.active !== false,
      createdAt: timestampToIso(raw.createdAt),
      updatedAt: timestampToIso(raw.updatedAt || raw.createdAt),
    };
  });
  return records;
}

export async function adminBanUser(
  uid: string,
  reason: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { uid: actorUid, isSuperAdmin } = await getCurrentAuthSession();
    if (!isSuperAdmin || !actorUid) {
      return { success: false, error: 'Super Admin authentication required.' };
    }
    const cleanReason = reason.trim().slice(0, 500) || 'Violated platform safety policy';
    await setDoc(
      doc(db, 'bans', uid),
      {
        uid,
        reason: cleanReason,
        bannedBy: auth.currentUser?.email || actorUid,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await setDoc(
      doc(db, 'publicProfiles', uid),
      { isDiscoverable: false, status: 'offline', updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => {});
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to ban user.',
    };
  }
}

export async function adminUnbanUser(
  uid: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const { isSuperAdmin } = await getCurrentAuthSession();
    if (!isSuperAdmin) {
      return { success: false, error: 'Super Admin authentication required.' };
    }
    await deleteDoc(doc(db, 'bans', uid));
    await setDoc(
      doc(db, 'publicProfiles', uid),
      { isDiscoverable: true, updatedAt: serverTimestamp() },
      { merge: true }
    ).catch(() => {});
    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to unban user.',
    };
  }
}

