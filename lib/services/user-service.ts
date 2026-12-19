/**
 * User Service — Firestore Public Profile Discovery, Shared TTL Cache & Handle Registry
 * Queries non-PII /publicProfiles with strict isDiscoverable == true filter.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  where,
  type Timestamp,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase/client';
import type { UserProfile } from '@/types/database.types';

export interface SearchUsersResult {
  users: UserProfile[];
  error?: string;
}

const PROFILE_CACHE_TTL_MS = 120_000;
const MAX_PROFILE_CACHE_SIZE = 500;
const sharedProfileCache = new Map<string, { profile: UserProfile; expiresAt: number }>();

export function setCachedUserProfile(profile: UserProfile): void {
  if (!profile?.id) return;
  if (sharedProfileCache.size >= MAX_PROFILE_CACHE_SIZE) {
    const oldestKey = sharedProfileCache.keys().next().value;
    if (oldestKey) sharedProfileCache.delete(oldestKey);
  }
  sharedProfileCache.set(profile.id, {
    profile,
    expiresAt: Date.now() + PROFILE_CACHE_TTL_MS,
  });
}

export function getCachedUserProfile(uid: string): UserProfile | undefined {
  if (!uid) return undefined;
  const entry = sharedProfileCache.get(uid);
  if (!entry) return undefined;
  if (entry.expiresAt <= Date.now()) {
    sharedProfileCache.delete(uid);
    return undefined;
  }
  return entry.profile;
}

export function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    return (val as Timestamp).toDate().toISOString();
  }
  return new Date().toISOString();
}

const READ_RECEIPTS_LOCAL_KEY = 'silica_read_receipts_pref_v1';

export function getLocalReadReceiptsPreference(uid?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const key = uid ? `${READ_RECEIPTS_LOCAL_KEY}_${uid}` : READ_RECEIPTS_LOCAL_KEY;
    const raw = window.localStorage.getItem(key);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
    const globalRaw = window.localStorage.getItem(READ_RECEIPTS_LOCAL_KEY);
    if (globalRaw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

export function setLocalReadReceiptsPreference(enabled: boolean, uid?: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(READ_RECEIPTS_LOCAL_KEY, enabled ? 'true' : 'false');
    if (uid) {
      window.localStorage.setItem(
        `${READ_RECEIPTS_LOCAL_KEY}_${uid}`,
        enabled ? 'true' : 'false'
      );
      const cached = sharedProfileCache.get(uid);
      if (cached) {
        sharedProfileCache.set(uid, {
          ...cached,
          profile: {
            ...cached.profile,
            read_receipts_enabled: enabled,
          },
        });
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function mapPublicProfileDoc(id: string, data: Record<string, unknown>): UserProfile {
  const readReceiptsEnabled =
    typeof data.readReceiptsEnabled === 'boolean' ? data.readReceiptsEnabled : true;
  const username = String(data.username || `user_${id.slice(0, 8)}`);
  const displayName = String(data.displayName || data.username || 'Encrypted User');
  const emailLower =
    typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const isAdmin =
    data.isAdmin === true || emailLower === 'amalpradhan170@gmail.com';

  const profile: UserProfile = {
    id,
    email: typeof data.email === 'string' && data.email ? data.email : undefined,
    username,
    display_name: displayName,
    avatar_url: typeof data.avatarUrl === 'string' && data.avatarUrl ? data.avatarUrl : null,
    bio: typeof data.bio === 'string' && data.bio ? data.bio : null,
    status: 'offline',
    last_seen_at: data.lastSeenAt ? toIsoString(data.lastSeenAt) : undefined,
    is_admin: isAdmin,
    read_receipts_enabled: readReceiptsEnabled,
    created_at: toIsoString(data.createdAt),
    updated_at: toIsoString(data.updatedAt),
  };
  setCachedUserProfile(profile);
  return profile;
}

/**
 * Searches discoverable users strictly by EXACT full User ID (UID), exact @username,
 * or exact full display name. Partial prefixes never return suggestions.
 * Always filters by isDiscoverable == true to comply with Firestore list rules.
 */
export async function searchUsers(
  searchQuery: string,
  currentUserId?: string,
  maxResults = 20
): Promise<SearchUsersResult> {
  const rawTrimmed = searchQuery.trim().replace(/^@/, '');
  const clean = rawTrimmed.toLowerCase();
  if (!clean) {
    return { users: [] };
  }

  try {
    const matched: UserProfile[] = [];
    const seenIds = new Set<string>();

    // 1. Direct User ID (UID) exact lookup
    if (/^[a-zA-Z0-9_-]{6,128}$/.test(rawTrimmed) && rawTrimmed !== currentUserId) {
      const directProfileRes = await getUserProfileById(rawTrimmed);
      if (directProfileRes.profile) {
        matched.push(directProfileRes.profile);
        seenIds.add(directProfileRes.profile.id);
      }
    }

    // 2. Direct exact @username registry lookup (/usernames/{handle})
    if (/^[a-z0-9_.]{3,30}$/.test(clean)) {
      try {
        const usernameSnap = await getDoc(doc(db, 'usernames', clean));
        if (usernameSnap.exists()) {
          const unameData = usernameSnap.data() as Record<string, unknown>;
          const mappedUid = typeof unameData.uid === 'string' ? unameData.uid : '';
          if (mappedUid && mappedUid !== currentUserId && !seenIds.has(mappedUid)) {
            const profileRes = await getUserProfileById(mappedUid);
            if (profileRes.profile) {
              matched.push(profileRes.profile);
              seenIds.add(profileRes.profile.id);
            }
          }
        }
      } catch {
        // Fallback to exact discoverable directory query below
      }
    }

    // 3. Exact match against discoverable profiles (exact UID, exact usernameLower, or exact displayNameLower)
    if (matched.length === 0) {
      const profilesRef = collection(db, 'publicProfiles');
      const [byUsernameSnap, byDisplayNameSnap] = await Promise.all([
        getDocs(
          query(
            profilesRef,
            where('isDiscoverable', '==', true),
            where('usernameLower', '==', clean),
            limit(maxResults)
          )
        ).catch(() => null),
        getDocs(
          query(
            profilesRef,
            where('isDiscoverable', '==', true),
            where('displayNameLower', '==', clean),
            limit(maxResults)
          )
        ).catch(() => null),
      ]);

      const collectExact = (snap: typeof byUsernameSnap) => {
        if (!snap) return;
        snap.forEach((docSnap) => {
          if (currentUserId && docSnap.id === currentUserId) return;
          if (seenIds.has(docSnap.id)) return;
          const data = docSnap.data() as Record<string, unknown>;
          const uidLower = docSnap.id.toLowerCase();
          const uname = String(data.usernameLower || data.username || '').trim().toLowerCase();
          const dname = String(data.displayNameLower || data.displayName || '').trim().toLowerCase();
          if (uidLower === clean || uname === clean || dname === clean) {
            matched.push(mapPublicProfileDoc(docSnap.id, data));
            seenIds.add(docSnap.id);
          }
        });
      };

      collectExact(byUsernameSnap);
      collectExact(byDisplayNameSnap);
    }

    return { users: matched.slice(0, maxResults) };
  } catch (err: unknown) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'publicProfiles');
    } catch {
      const msg = err instanceof Error ? err.message : 'Failed to search users.';
      return { users: [], error: msg };
    }
  }
}

export async function searchUsersByQuery(
  searchQuery: string,
  currentUserId?: string,
  maxResults = 20
): Promise<{ data: UserProfile[]; error: string | null }> {
  const res = await searchUsers(searchQuery, currentUserId, maxResults);
  return {
    data: res.users,
    error: res.error || null,
  };
}

/**
 * Batch-fetches multiple user profiles by UID with shared TTL cache.
 */
export async function fetchUserProfilesByIds(
  uids: string[]
): Promise<Record<string, UserProfile>> {
  const uniqueIds = Array.from(new Set(uids.filter(Boolean)));
  const resultMap: Record<string, UserProfile> = {};
  if (uniqueIds.length === 0) return resultMap;

  await Promise.all(
    uniqueIds.map(async (uid) => {
      const { profile } = await getUserProfileById(uid);
      if (profile) {
        resultMap[uid] = profile;
      }
    })
  );

  return resultMap;
}

/**
 * Fetches discoverable users for contact pickers (e.g. Create Group & Add Members).
 */
export async function fetchDiscoverableUsers(
  currentUserId?: string,
  maxCount = 40
): Promise<SearchUsersResult> {
  try {
    const profilesRef = collection(db, 'publicProfiles');
    const q = query(profilesRef, where('isDiscoverable', '==', true), limit(maxCount));
    const snapshot = await getDocs(q);

    const users: UserProfile[] = [];
    snapshot.forEach((docSnap) => {
      if (currentUserId && docSnap.id === currentUserId) return;
      users.push(mapPublicProfileDoc(docSnap.id, docSnap.data() as Record<string, unknown>));
    });

    users.sort((a, b) => a.display_name.localeCompare(b.display_name));
    return { users };
  } catch (err: unknown) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'publicProfiles');
    } catch {
      const msg = err instanceof Error ? err.message : 'Failed to load contacts.';
      return { users: [], error: msg };
    }
  }
}

/**
 * Fetch a single user profile by UID from /publicProfiles/{userId} with shared TTL cache.
 */
export async function getUserProfileById(
  userId: string
): Promise<{ profile: UserProfile | null; error?: string }> {
  if (!userId) return { profile: null };
  const cached = getCachedUserProfile(userId);
  if (cached) {
    return { profile: cached };
  }
  try {
    const ref = doc(db, 'publicProfiles', userId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { profile: null };
    }
    return { profile: mapPublicProfileDoc(snap.id, snap.data() as Record<string, unknown>) };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to load profile.';
    return { profile: null, error: msg };
  }
}

/**
 * Checks whether a lowercase handle is available in /usernames/{username}.
 */
export async function checkUsernameAvailabilityInFirestore(
  username: string,
  currentUserId?: string
): Promise<{ isAvailable: boolean; message?: string }> {
  const clean = username.trim().toLowerCase();
  if (!clean || clean.length < 3 || clean.length > 30 || !/^[a-z0-9_.]+$/.test(clean)) {
    return {
      isAvailable: false,
      message: 'Handle must be 3-30 lowercase letters, numbers, dots, or underscores.',
    };
  }

  try {
    const claimRef = doc(db, 'usernames', clean);
    const snap = await getDoc(claimRef);
    if (!snap.exists()) {
      return { isAvailable: true };
    }
    const ownerUid = (snap.data() as { uid?: string }).uid;
    if (currentUserId && ownerUid === currentUserId) {
      return { isAvailable: true, message: 'Current handle' };
    }
    return { isAvailable: false, message: 'This username is already taken.' };
  } catch {
    return { isAvailable: false, message: 'Could not verify username availability.' };
  }
}
