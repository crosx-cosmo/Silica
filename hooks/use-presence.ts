'use client';

import * as React from 'react';
import {
  getOwnPresence,
  markUserOffline,
  registerRtdbPresenceConnection,
  resolvePresence,
  subscribeToUsersPresence,
  touchUserPresenceActivity,
  writeFirestorePresenceHeartbeat,
  writeUserPresence,
  type ResolvedPresence,
  type UserPresenceRecord,
} from '@/lib/services/presence-service';
import type { UserStatus } from '@/types/database.types';

const HIDDEN_OFFLINE_GRACE_MS = 8_000;
const ACTIVE_HEARTBEAT_INTERVAL_MS = 55_000;
const STALENESS_SWEEP_INTERVAL_MS = 15_000;

/**
 * Publishes the authenticated user's live presence to Firebase Realtime Database
 * using `.info/connected` and `onDisconnect()`, handles mobile/desktop tab backgrounding
 * via `visibilitychange`, and falls back to Firestore heartbeats only if RTDB is unreachable.
 */
export function useOwnPresence(userId: string | null, emailVerified: boolean) {
  const [appearOffline, setAppearOfflineState] = React.useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = React.useState(true);
  const appearOfflineRef = React.useRef(false);
  const rtdbConnectedRef = React.useRef(false);

  React.useEffect(() => {
    appearOfflineRef.current = appearOffline;
  }, [appearOffline]);

  const setAppearOffline = React.useCallback(
    async (nextOffline: boolean) => {
      appearOfflineRef.current = nextOffline;
      setAppearOfflineState(nextOffline);

      if (!userId || !emailVerified) return;

      await writeUserPresence(userId, nextOffline ? 'offline' : 'online', {
        isVisible: !nextOffline,
        syncProfileStatus: true,
        forceFirestoreSync: !rtdbConnectedRef.current,
      });
    },
    [userId, emailVerified]
  );

  React.useEffect(() => {
    if (!userId || !emailVerified) return;

    let isCancelled = false;
    let hiddenTimerId: number | null = null;

    const clearHiddenTimer = () => {
      if (hiddenTimerId !== null) {
        window.clearTimeout(hiddenTimerId);
        hiddenTimerId = null;
      }
    };

    const publishVisibleOnline = () => {
      if (isCancelled) return;
      const hidden = appearOfflineRef.current;
      const docVisible =
        typeof document === 'undefined' || document.visibilityState === 'visible';
      const nextState: UserStatus =
        !hidden && docVisible && navigator.onLine !== false ? 'online' : 'offline';
      void writeUserPresence(userId, nextState, {
        isVisible: !hidden,
        forceFirestoreSync: !rtdbConnectedRef.current,
      });
    };

    // Restore user's saved visibility preference from Firestore once on startup
    void getOwnPresence(userId).then((existing) => {
      if (isCancelled) return;
      const shouldHide = existing ? !existing.isVisible : false;
      appearOfflineRef.current = shouldHide;
      setAppearOfflineState(shouldHide);
      publishVisibleOnline();
    });

    // Subscribe to Firebase Realtime Database `.info/connected` with `onDisconnect()`
    const unsubscribeRtdb = registerRtdbPresenceConnection(
      userId,
      () => !appearOfflineRef.current,
      (connected) => {
        rtdbConnectedRef.current = connected;
        if (!isCancelled) {
          setIsBrowserOnline(connected || navigator.onLine !== false);
        }
      }
    );

    // Keep live presence fresh ONLY while tab is visible (RTDB first; Firestore only if RTDB unavailable)
    const heartbeatTimerId = window.setInterval(() => {
      if (isCancelled || appearOfflineRef.current) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (navigator.onLine === false) return;

      if (rtdbConnectedRef.current) {
        touchUserPresenceActivity(userId, { isVisible: true, rtdbConnected: true, force: true });
      } else {
        void writeFirestorePresenceHeartbeat(userId, 'online', true);
      }
    }, ACTIVE_HEARTBEAT_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearHiddenTimer();
        // Wait briefly so quick app switches don't flicker, then mark offline cleanly
        hiddenTimerId = window.setTimeout(() => {
          hiddenTimerId = null;
          if (!isCancelled && document.visibilityState === 'hidden') {
            void writeUserPresence(userId, 'offline', {
              isVisible: !appearOfflineRef.current,
            });
          }
        }, HIDDEN_OFFLINE_GRACE_MS);
      } else {
        clearHiddenTimer();
        setIsBrowserOnline(navigator.onLine !== false);
        publishVisibleOnline();
      }
    };

    const handleOnline = () => {
      clearHiddenTimer();
      setIsBrowserOnline(true);
      publishVisibleOnline();
    };

    const handleOffline = () => {
      clearHiddenTimer();
      setIsBrowserOnline(false);
      if (!appearOfflineRef.current) {
        void markUserOffline(userId);
      }
    };

    const handlePageHide = () => {
      clearHiddenTimer();
      if (!appearOfflineRef.current) {
        void markUserOffline(userId);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      isCancelled = true;
      clearHiddenTimer();
      window.clearInterval(heartbeatTimerId);
      unsubscribeRtdb();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [userId, emailVerified]);

  const ownStatus: UserStatus =
    !userId || !emailVerified || appearOffline || !isBrowserOnline ? 'offline' : 'online';

  return {
    ownStatus,
    appearOffline,
    isBrowserOnline,
    setAppearOffline,
  };
}

/**
 * Subscribes in real time to Firebase Realtime Database (`status/{uid}`) and Firestore (`presence/{uid}`)
 * for a list of partner user IDs, with a client-side staleness sweep so inactive contacts immediately turn offline.
 */
export function useUsersPresence(partnerIds: string[]) {
  const idsKey = React.useMemo(() => {
    return Array.from(new Set(partnerIds.filter(Boolean))).sort().join(',');
  }, [partnerIds]);

  const [presenceState, setPresenceState] = React.useState<{
    key: string;
    map: Record<string, ResolvedPresence>;
  }>({ key: '', map: {} });

  const latestRecordsRef = React.useRef<Record<string, UserPresenceRecord | null>>({});

  React.useEffect(() => {
    if (!idsKey) return;
    const ids = idsKey.split(',').filter(Boolean);

    const recomputePresence = (
      records: Record<string, UserPresenceRecord | null>,
      nowMs: number
    ) => {
      setPresenceState((prev) => {
        const prevMap = prev.key === idsKey ? prev.map : {};
        const nextMap: Record<string, ResolvedPresence> = {};
        const recordEntries = Object.entries(records);
        let hasChanged =
          prev.key !== idsKey ||
          Object.keys(prevMap).length !== recordEntries.length;

        for (const [uid, record] of recordEntries) {
          const nextVal = resolvePresence(record, nowMs);
          const prevVal = prevMap[uid];
          if (
            prevVal &&
            prevVal.isOnline === nextVal.isOnline &&
            prevVal.status === nextVal.status &&
            prevVal.lastSeenAtIso === nextVal.lastSeenAtIso &&
            prevVal.label === nextVal.label
          ) {
            nextMap[uid] = prevVal;
          } else {
            nextMap[uid] = nextVal;
            hasChanged = true;
          }
        }

        if (!hasChanged) {
          return prev;
        }
        return { key: idsKey, map: nextMap };
      });
    };

    const unsubscribe = subscribeToUsersPresence(ids, (records) => {
      latestRecordsRef.current = records;
      recomputePresence(records, Date.now());
    });

    // Pure client-side sweep (0 DB reads) to flip stale online dots to offline & refresh "Last seen" labels
    const sweepTimerId = window.setInterval(() => {
      recomputePresence(latestRecordsRef.current, Date.now());
    }, STALENESS_SWEEP_INTERVAL_MS);

    return () => {
      unsubscribe();
      window.clearInterval(sweepTimerId);
    };
  }, [idsKey]);

  const presenceMap = React.useMemo<Record<string, ResolvedPresence>>(() => {
    if (!idsKey || presenceState.key !== idsKey) return {};
    return presenceState.map;
  }, [idsKey, presenceState]);

  const onlineCount = React.useMemo(() => {
    return Object.values(presenceMap).filter((p) => p.isOnline).length;
  }, [presenceMap]);

  return {
    presenceMap,
    onlineCount,
  };
}
