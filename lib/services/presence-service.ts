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
import { db } from '@/lib/firebase/client';
import type { UserStatus } from '@/types/database.types';

export const PRESENCE_HEARTBEAT_MS = 25_000;
export const PRESENCE_STALE_MS = 55_000;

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
  if (record.isPendingWrite && record.lastSeenAtMs === null) {
    return {
      status: record.state,
      isOnline: record.state === 'online',
      lastSeenAtIso: record.lastSeenAtIso,
      label: record.state === 'online' ? 'Active now' : 'Away',
    };
  }
  if (record.lastSeenAtMs === null || nowMs - record.lastSeenAtMs > PRESENCE_STALE_MS) {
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

let lastActivityTouchUid: string | null = null;
let lastActivityTouchMs = 0;

export async function writeUserPresence(
  uid: string,
  state: UserStatus,
  options?: { isVisible?: boolean; syncProfileStatus?: boolean }
): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const safeState = sanitizeState(state);
  const presenceRef = doc(db, 'presence', uid);
  if (safeState === 'online') {
    lastActivityTouchUid = uid;
    lastActivityTouchMs = Date.now();
  }

  try {
    const updatePayload: Record<string, unknown> = {
      state: safeState,
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof options?.isVisible === 'boolean') updatePayload.isVisible = options.isVisible;
    await updateDoc(presenceRef, updatePayload);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : '';
    if (code === 'not-found' || msg.includes('No document to update')) {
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
  }

  if (options?.syncProfileStatus) {
    try {
      await updateDoc(doc(db, 'publicProfiles', uid), {
        status: options.isVisible === false ? 'offline' : safeState,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  }
}

/**
 * Throttled activity heartbeat triggered when the user sends a message or types,
 * guaranteeing active senders always appear online immediately.
 */
export function touchUserPresenceActivity(uid: string | null | undefined): void {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  const now = Date.now();
  if (lastActivityTouchUid === uid && now - lastActivityTouchMs < 15_000) {
    return;
  }
  lastActivityTouchUid = uid;
  lastActivityTouchMs = now;
  void writeUserPresence(uid, 'online', { syncProfileStatus: true });
}

export async function markUserOffline(uid: string): Promise<void> {
  if (!uid || !VALID_UID_PATTERN.test(uid)) return;
  await writeUserPresence(uid, 'offline', { syncProfileStatus: true });
}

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

  const latestRecords: Record<string, UserPresenceRecord | null> = {};
  uniqueIds.forEach((uid) => {
    latestRecords[uid] = null;
  });

  const emit = () => onUpdate({ ...latestRecords });

  const unsubscribers = uniqueIds.map((uid) =>
    onSnapshot(
      doc(db, 'presence', uid),
      (snap) => {
        if (!snap.exists()) {
          latestRecords[uid] = null;
          emit();
          return;
        }
        const data = snap.data() as Record<string, unknown>;
        const parsed = parseTimestamp(data.lastSeenAt || data.updatedAt);
        latestRecords[uid] = {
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
        latestRecords[uid] = null;
        emit();
      }
    )
  );

  return () => unsubscribers.forEach((unsub) => unsub());
}
