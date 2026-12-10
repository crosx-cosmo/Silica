import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  ref,
  onValue,
  onDisconnect,
  set,
  serverTimestamp as rtdbServerTimestamp,
} from 'firebase/database';
import { db, getRtdb } from '@/lib/firebase/client';
import type { UserStatus } from '@/types/database.types';

export const PRESENCE_STALE_MS = 120_000;

const VALID_UID_PATTERN = /^[a-zA-Z0-9_\-]{1,128}$/;

export interface UserPresenceRecord {
  uid: string;
  state: UserStatus;
  isVisible: boolean;
  lastSeenAtMs: number | null;
  lastSeenAtIso: string | null;
  isPendingWrite: boolean;
}

export interface ResolvedPresence {
  status: UserStatus;
  isOnline: boolean;
  lastSeenAtIso: string | null;
  label: string;
}

function parseTimestamp(val: unknown): { ms: number | null; iso: string | null } {
  if (!val) return { ms: null, iso: null };
  if (typeof val === 'number' && Number.isFinite(val)) {
    return { ms: val, iso: new Date(val).toISOString() };
  }
  if (typeof val === 'string') {
    const ms = new Date(val).getTime();
    return Number.isNaN(ms) ? { ms: null, iso: null } : { ms, iso: val };
  }
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const date = (val as Timestamp).toDate();
    const ms = date.getTime();
    return Number.isNaN(ms) ? { ms: null, iso: null } : { ms, iso: date.toISOString() };
  }
  return { ms: null, iso: null };
}

function sanitizeState(state: unknown): UserStatus {
  return state === 'online' || state === 'away' || state === 'offline' ? state : 'offline';
}

export function formatLastSeen(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return 'Offline';
  const date = new Date(iso);
  const ts = date.getTime();
  if (Number.isNaN(ts)) return 'Offline';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Last seen just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Last seen ${diffMin} ${diffMin === 1 ? 'min' : 'mins'} ago`;

  const nowDate = new Date(nowMs);
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  const isSameDay =
    date.getFullYear() === nowDate.getFullYear() &&
    date.getMonth() === nowDate.getMonth() &&
    date.getDate() === nowDate.getDate();
  if (isSameDay) {
    return `Last seen today at ${timeStr}`;
  }

  const yesterday = new Date(nowDate);
  yesterday.setDate(nowDate.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `Last seen yesterday at ${timeStr}`;
  }

  const sameYear = date.getFullYear() === nowDate.getFullYear();
  const dateStr = date.toLocaleDateString(
    [],
    sameYear
      ? { month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric', year: 'numeric' }
  );
  return `Last seen ${dateStr} at ${timeStr}`;
}

export function resolvePresence(
  record: UserPresenceRecord | null | undefined,
  nowMs: number = Date.now()
): ResolvedPresence {
  if (!record || !record.isVisible) {
    return { status: 'offline', isOnline: false, lastSeenAtIso: null, label: 'Offline' };
  }
  if (record.state === 'offline') {
    return {
      status: 'offline',
      isOnline: false,
      lastSeenAtIso: record.lastSeenAtIso,
      label: formatLastSeen(record.lastSeenAtIso, nowMs),
    };
  }
  return {
    status: record.state,
    isOnline: record.state === 'online',
    lastSeenAtIso: record.lastSeenAtIso,
    label: record.state === 'online' ? 'Active now' : 'Away',
  };
}

export async function getOwnPresence(uid: string): Promise<UserPresenceRecord | null> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return null;
  try {
    const snap = await getDoc(doc(db, 'presence', uid));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    const parsed = parseTimestamp(data.lastSeenAt || data.updatedAt);
    return {
      uid: snap.id,
      state: sanitizeState(data.state),
      isVisible: data.isVisible !== false,
      lastSeenAtMs: parsed.ms,
      lastSeenAtIso: parsed.iso,
      isPendingWrite: false,
    };
  } catch {
    return null;
  }
}

/**
 * Updates `lastSeenAt` in Firestore ONLY on disconnect or explicit sign-out/offline toggle.
 * No periodic 25s Firestore heartbeat writes are performed.
 */
export async function updateFirestoreLastSeenOnDisconnect(
  uid: string,
  options?: { isVisible?: boolean; state?: UserStatus }
): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const safeState = sanitizeState(options?.state ?? 'offline');
  const presenceRef = doc(db, 'presence', uid);

  try {
    const payload: Record<string, unknown> = {
      state: safeState,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof options?.isVisible === 'boolean') {
      payload.isVisible = options.isVisible;
    }
    await updateDoc(presenceRef, payload);
  } catch {
    try {
      await setDoc(presenceRef, {
        uid,
        state: safeState,
        isVisible: options?.isVisible ?? true,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }

  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      status: options?.isVisible === false ? 'offline' : safeState,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Writes live presence state to Firebase Realtime Database (`status/{uid}`).
 * Only updates Firestore `lastSeenAt` when transitioning to `offline` (disconnect/sign-out).
 */
export async function writeUserPresence(
  uid: string,
  state: UserStatus,
  options?: { isVisible?: boolean; syncProfileStatus?: boolean }
): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const safeState = sanitizeState(state);
  const rtdb = getRtdb();

  if (rtdb) {
    try {
      const statusRef = ref(rtdb, `status/${uid}`);
      await set(statusRef, {
        state: options?.isVisible === false ? 'offline' : safeState,
        isVisible: options?.isVisible ?? true,
        lastChanged: rtdbServerTimestamp(),
      });
    } catch {
      // Non-fatal if RTDB is unconfigured
    }
  }

  // Keep lastSeenAt in Firestore updated only on disconnect / offline transition
  if (safeState === 'offline' || options?.isVisible === false) {
    await updateFirestoreLastSeenOnDisconnect(uid, {
      isVisible: options?.isVisible,
      state: 'offline',
    });
  }
}

/**
 * Connects the authenticated user's presence to Firebase Realtime Database
 * using `.info/connected` and `onDisconnect()`.
 * Removes 25s Firestore heartbeat writes entirely and updates Firestore `lastSeenAt` only on disconnect.
 */
export function registerRtdbPresenceConnection(
  uid: string,
  getIsVisible: () => boolean,
  onConnectionChange?: (connected: boolean) => void
): Unsubscribe {
  if (!uid || !VALID_UID_PATTERN.test(uid)) {
    return () => {};
  }

  const rtdb = getRtdb();
  if (!rtdb) {
    return () => {};
  }

  try {
    const connectedRef = ref(rtdb, '.info/connected');
    const userStatusRef = ref(rtdb, `status/${uid}`);

    const unsubscribeRtdb = onValue(
      connectedRef,
      (snap) => {
        const isConnected = snap.val() === true;
        onConnectionChange?.(isConnected);

        if (!isConnected) {
          return;
        }

        const isVisible = getIsVisible();
        onDisconnect(userStatusRef)
          .set({
            state: 'offline',
            isVisible,
            lastChanged: rtdbServerTimestamp(),
          })
          .then(() => {
            void set(userStatusRef, {
              state: isVisible ? 'online' : 'offline',
              isVisible,
              lastChanged: rtdbServerTimestamp(),
            });
          })
          .catch(() => {
            // Non-fatal
          });
      },
      () => {
        // Ignore RTDB permission or network errors gracefully
      }
    );

    return () => {
      unsubscribeRtdb();
    };
  } catch {
    return () => {};
  }
}

export function touchUserPresenceActivity(uid: string | null | undefined): void {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const rtdb = getRtdb();
  if (!rtdb) return;
  try {
    const statusRef = ref(rtdb, `status/${uid}`);
    void set(statusRef, {
      state: 'online',
      isVisible: true,
      lastChanged: rtdbServerTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

export async function markUserOffline(uid: string): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  await writeUserPresence(uid, 'offline', { syncProfileStatus: true });
}

/**
 * Subscribes to live presence in Firebase Realtime Database (`status/{uid}`)
 * with Firestore `presence/{uid}` lastSeenAt fallback on disconnect.
 */
export function subscribeToUsersPresence(
  userIds: string[],
  onUpdate: (records: Record<string, UserPresenceRecord | null>) => void
): Unsubscribe {
  const uniqueIds = Array.from(
    new Set(userIds.filter((id) => Boolean(id) && VALID_UID_PATTERN.test(id)))
  );
  if (uniqueIds.length === 0) {
    onUpdate({});
    return () => {};
  }

  const latestRtdb: Record<string, UserPresenceRecord | null> = {};
  const latestFirestore: Record<string, UserPresenceRecord | null> = {};
  uniqueIds.forEach((uid) => {
    latestRtdb[uid] = null;
    latestFirestore[uid] = null;
  });

  const emit = () => {
    const merged: Record<string, UserPresenceRecord | null> = {};
    uniqueIds.forEach((uid) => {
      const rtdbRec = latestRtdb[uid];
      const fsRec = latestFirestore[uid];
      if (rtdbRec) {
        merged[uid] = {
          ...rtdbRec,
          lastSeenAtMs: rtdbRec.lastSeenAtMs ?? fsRec?.lastSeenAtMs ?? null,
          lastSeenAtIso: rtdbRec.lastSeenAtIso ?? fsRec?.lastSeenAtIso ?? null,
        };
      } else {
        merged[uid] = fsRec;
      }
    });
    onUpdate(merged);
  };

  const rtdb = getRtdb();
  const rtdbUnsubscribers: Unsubscribe[] = [];

  if (rtdb) {
    uniqueIds.forEach((uid) => {
      try {
        const statusRef = ref(rtdb, `status/${uid}`);
        const unsub = onValue(
          statusRef,
          (snap) => {
            const val = snap.val() as Record<string, unknown> | null;
            if (!val) {
              latestRtdb[uid] = null;
              emit();
              return;
            }
            const parsed = parseTimestamp(val.lastChanged);
            latestRtdb[uid] = {
              uid,
              state: sanitizeState(val.state),
              isVisible: val.isVisible !== false,
              lastSeenAtMs: parsed.ms,
              lastSeenAtIso: parsed.iso,
              isPendingWrite: false,
            };
            emit();
          },
          () => {
            latestRtdb[uid] = null;
            emit();
          }
        );
        rtdbUnsubscribers.push(unsub);
      } catch {
        // Ignore RTDB error
      }
    });
  }

  const fsUnsubscribers = uniqueIds.map((uid) =>
    onSnapshot(
      doc(db, 'presence', uid),
      (snap) => {
        if (!snap.exists()) {
          latestFirestore[uid] = null;
          emit();
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        const parsed = parseTimestamp(data.lastSeenAt || data.updatedAt);
        latestFirestore[uid] = {
          uid: snap.id,
          state: sanitizeState(data.state),
          isVisible: data.isVisible !== false,
          lastSeenAtMs: parsed.ms,
          lastSeenAtIso: parsed.iso,
          isPendingWrite: snap.metadata.hasPendingWrites,
        };
        emit();
      },
      () => {
        latestFirestore[uid] = null;
        emit();
      }
    )
  );

  return () => {
    rtdbUnsubscribers.forEach((u) => u());
    fsUnsubscribers.forEach((u) => u());
  };
}
