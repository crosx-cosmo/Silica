'use client';

import * as React from 'react';
import {
  getOwnPresence,
  markUserOffline,
  registerRtdbPresenceConnection,
  resolvePresence,
  subscribeToUsersPresence,
  writeUserPresence,
  type ResolvedPresence,
  type UserPresenceRecord,
} from '@/lib/services/presence-service';
import type { UserStatus } from '@/types/database.types';

/**
 * Publishes the authenticated user's live presence to Firebase Realtime Database
 * using `.info/connected` and `onDisconnect()`, with `lastSeenAt` in Firestore
 * updated ONLY on disconnect or offline toggle (zero 25s Firestore heartbeat writes).
 */
export function useOwnPresence(userId: string | null, emailVerified: boolean) {
  const [appearOffline, setAppearOfflineState] = React.useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = React.useState(true);
  const appearOfflineRef = React.useRef(false);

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
      });
    },
    [userId, emailVerified]
  );

  React.useEffect(() => {
    if (!userId || !emailVerified) return;

    let isCancelled = false;

    // Restore user's saved visibility preference from Firestore once on startup
    void getOwnPresence(userId).then((existing) => {
      if (isCancelled) return;
      const shouldHide = existing ? !existing.isVisible : false;
      appearOfflineRef.current = shouldHide;
      setAppearOfflineState(shouldHide);
      void writeUserPresence(userId, shouldHide ? 'offline' : 'online', {
        isVisible: !shouldHide,
      });
    });

    // Subscribe to Firebase Realtime Database `.info/connected` with `onDisconnect()`
    const unsubscribeRtdb = registerRtdbPresenceConnection(
      userId,
      () => !appearOfflineRef.current,
      (connected) => {
        if (!isCancelled) {
          setIsBrowserOnline(connected);
        }
      }
    );

    const handleOnline = () => {
      setIsBrowserOnline(true);
      const hidden = appearOfflineRef.current;
      void writeUserPresence(userId, hidden ? 'offline' : 'online', {
        isVisible: !hidden,
      });
    };

    const handleOffline = () => {
      setIsBrowserOnline(false);
      if (!appearOfflineRef.current) {
        void markUserOffline(userId);
      }
    };

    const handlePageHide = () => {
      if (!appearOfflineRef.current) {
        void markUserOffline(userId);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);

    return () => {
      isCancelled = true;
      unsubscribeRtdb();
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
 * for a list of partner user IDs.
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
            prevVal.lastSeenAtIso === nextVal.lastSeenAtIso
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

    return () => {
      unsubscribe();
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
