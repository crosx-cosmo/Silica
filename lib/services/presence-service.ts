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

// Strict staleness windows to prevent permanent stuck "Active now" green dots
export const PRESENCE_STALE_MS = 95_000;
export const RTDB_PRESENCE_STALE_MS = 120_000;

const VALID_UID_PATTERN = /^[a-zA-Z0-9_\-]{1,128}$/;

export interface UserPresenceRecord {
  uid: string;
  state: UserStatus;
  isVisible: boolean;
  lastSeenAtMs: number | null;
  lastSeenAtIso: string | null;
  isPendingWrite: boolean;
  source?: 'rtdb' | 'firestore';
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

  // Enforce strict freshness check so stale/abandoned sessions NEVER stay permanently green
  const staleThresholdMs =
    record.source === 'rtdb' ? RTDB_PRESENCE_STALE_MS : PRESENCE_STALE_MS;
  if (
    record.lastSeenAtMs === null ||
    nowMs - record.lastSeenAtMs > staleThresholdMs
  ) {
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
      source: 'firestore',
    };
  } catch {
    return null;
  }
}

/**
 * Updates `presence/{uid}` in Firestore (used on disconnect, visibility change, or RTDB-unavailable fallback).
 */
export async function writeFirestorePresenceHeartbeat(
  uid: string,
  state: UserStatus,
  isVisible: boolean = true
): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const safeState = isVisible ? sanitizeState(state) : 'offline';
  const presenceRef = doc(db, 'presence', uid);

  try {
    await updateDoc(presenceRef, {
      state: safeState,
      isVisible,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    try {
      await setDoc(presenceRef, {
        uid,
        state: safeState,
        isVisible,
        lastSeenAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }
}

/**
 * Updates `lastSeenAt` in Firestore on disconnect or explicit sign-out/offline toggle.
 */
export async function updateFirestoreLastSeenOnDisconnect(
  uid: string,
  options?: { isVisible?: boolean; state?: UserStatus }
): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const safeState = sanitizeState(options?.state ?? 'offline');
  const effectiveVisible = options?.isVisible ?? true;

  await writeFirestorePresenceHeartbeat(uid, safeState, effectiveVisible);

  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      status: effectiveVisible ? safeState : 'offline',
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal
  }
}

/**
 * Writes live presence state to Firebase Realtime Database (`status/{uid}`).
 * Updates Firestore `lastSeenAt` on offline transitions or when `forceFirestoreSync` is requested.
 */
export async function writeUserPresence(
  uid: string,
  state: UserStatus,
  options?: { isVisible?: boolean; syncProfileStatus?: boolean; forceFirestoreSync?: boolean }
): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const safeState = sanitizeState(state);
  const isVisible = options?.isVisible ?? true;
  ownVisibilityByUid.set(uid, isVisible);
  const effectiveState: UserStatus = isVisible ? safeState : 'offline';
  const rtdb = getRtdb();
  let rtdbSucceeded = false;

  if (rtdb) {
    try {
      const statusRef = ref(rtdb, `status/${uid}`);
      await set(statusRef, {
        state: effectiveState,
        isVisible,
        lastChanged: rtdbServerTimestamp(),
      });
      rtdbSucceeded = true;
    } catch {
      rtdbSucceeded = false;
    }
  }

  // Always update Firestore on offline transitions; also sync Firestore if RTDB write failed or requested
  if (effectiveState === 'offline') {
    await updateFirestoreLastSeenOnDisconnect(uid, {
      isVisible,
      state: 'offline',
    });
  } else if (options?.forceFirestoreSync || !rtdbSucceeded) {
    await writeFirestorePresenceHeartbeat(uid, effectiveState, isVisible);
  }
}

/**
 * Connects the authenticated user's presence to Firebase Realtime Database
 * using `.info/connected` and `onDisconnect()`.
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
        const isDocumentVisible =
          typeof document === 'undefined' || document.visibilityState === 'visible';
        onDisconnect(userStatusRef)
          .set({
            state: 'offline',
            isVisible,
            lastChanged: rtdbServerTimestamp(),
          })
          .then(() => {
            void set(userStatusRef, {
              state: isVisible && isDocumentVisible ? 'online' : 'offline',
              isVisible,
              lastChanged: rtdbServerTimestamp(),
            });
          })
          .catch(() => {
            // Non-fatal
          });
      },
      () => {
        onConnectionChange?.(false);
      }
    );

    return () => {
      unsubscribeRtdb();
    };
  } catch {
    return () => {};
  }
}

const ownVisibilityByUid = new Map<string, boolean>();
const lastTouchMsByUid = new Map<string, number>();

export function setTrackedOwnPresenceVisibility(uid: string, isVisible: boolean): void {
  if (!uid) return;
  ownVisibilityByUid.set(uid, isVisible);
}

export function touchUserPresenceActivity(
  uid: string | null | undefined,
  options?: { isVisible?: boolean; rtdbConnected?: boolean; force?: boolean }
): void {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const trackedVisible = ownVisibilityByUid.get(uid);
  if (options?.isVisible === false || trackedVisible === false) return;
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

  const now = Date.now();
  const lastTouch = lastTouchMsByUid.get(uid) ?? 0;
  if (!options?.force && now - lastTouch < 25_000) return;
  lastTouchMsByUid.set(uid, now);

  const rtdb = getRtdb();
  if (rtdb && options?.rtdbConnected !== false) {
    try {
      const statusRef = ref(rtdb, `status/${uid}`);
      void set(statusRef, {
        state: 'online',
        isVisible: true,
        lastChanged: rtdbServerTimestamp(),
      });
      return;
    } catch {
      // Fall through to Firestore fallback if RTDB fails
    }
  }

  void writeFirestorePresenceHeartbeat(uid, 'online', true);
}

export async function markUserOffline(uid: string): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const isVisible = ownVisibilityByUid.get(uid) ?? true;
  await writeUserPresence(uid, 'offline', { isVisible, syncProfileStatus: true });
}

/**
 * Subscribes to live presence in Firebase Realtime Database (`status/{uid}`)
 * with Firestore `presence/{uid}` lastSeenAt fallback and freshest-record resolution.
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

  let flushTimer: ReturnType<typeof setTimeout> | null = null;
  let isDisposed = false;

  const emitNow = () => {
    flushTimer = null;
    if (isDisposed) return;
    const merged: Record<string, UserPresenceRecord | null> = {};
    uniqueIds.forEach((uid) => {
      const rtdbRec = latestRtdb[uid];
      const fsRec = latestFirestore[uid];

      if (rtdbRec && fsRec) {
        const rtdbMs = rtdbRec.lastSeenAtMs ?? 0;
        const fsMs = fsRec.lastSeenAtMs ?? 0;
        const timeDeltaMs = Math.abs(fsMs - rtdbMs);

        // If RTDB & Firestore disagree within 12s clock-skew window, explicit offline / hidden wins
        let preferFs = fsMs > rtdbMs;
        if (timeDeltaMs <= 12_000) {
          if (fsRec.state === 'offline' && rtdbRec.state !== 'offline') {
            preferFs = true;
          } else if (rtdbRec.state === 'offline' && fsRec.state !== 'offline') {
            preferFs = false;
          } else if (!fsRec.isVisible) {
            preferFs = true;
          }
        }

        const primary = preferFs ? fsRec : rtdbRec;
        const secondary = preferFs ? rtdbRec : fsRec;
        merged[uid] = {
          ...primary,
          lastSeenAtMs: primary.lastSeenAtMs ?? secondary.lastSeenAtMs ?? null,
          lastSeenAtIso: primary.lastSeenAtIso ?? secondary.lastSeenAtIso ?? null,
        };
      } else if (rtdbRec) {
        merged[uid] = rtdbRec;
      } else {
        merged[uid] = fsRec;
      }
    });
    onUpdate(merged);
  };

  const emit = () => {
    if (isDisposed || flushTimer !== null) return;
    flushTimer = setTimeout(emitNow, 35);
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
              source: 'rtdb',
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
          source: 'firestore',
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
    isDisposed = true;
    if (flushTimer !== null) {
      clearTimeout(flushTimer);
      flushTimer = null;
    }
    rtdbUnsubscribers.forEach((u) => u());
    fsUnsubscribers.forEach((u) => u());
  };
}
