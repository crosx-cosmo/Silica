'use client';

import * as React from 'react';
import {
  PRESENCE_HEARTBEAT_MS,
  getOwnPresence,
  markUserOffline,
  resolvePresence,
  subscribeToUsersPresence,
  writeUserPresence,
  type ResolvedPresence,
  type UserPresenceRecord,
} from '@/lib/services/presence-service';
import type { UserStatus } from '@/types/database.types';

/**
 * Publishes the authenticated user's live presence heartbeat to Firestore (/presence/{uid}),
 * handles browser online/offline/focus/pagehide lifecycle events, and supports an
 * optional "Appear Offline" privacy toggle synced across sessions.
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

    const publishHeartbeat = (syncProfileStatus = false) => {
      if (isCancelled) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setIsBrowserOnline(false);
        return;
      }
      setIsBrowserOnline(true);

      const hidden = appearOfflineRef.current;
      void writeUserPresence(userId, hidden ? 'offline' : 'online', {
        isVisible: !hidden,
        syncProfileStatus,
      });
    };

    // Restore user's saved visibility preference before starting heartbeat
    void getOwnPresence(userId).then((existing) => {
      if (isCancelled) return;
      const shouldHide = existing ? !existing.isVisible : false;
      appearOfflineRef.current = shouldHide;
      setAppearOfflineState(shouldHide);
      publishHeartbeat(true);
    });

    const heartbeatTimer = window.setInterval(() => {
      if (!appearOfflineRef.current && navigator.onLine) {
        publishHeartbeat(false);
      }
    }, PRESENCE_HEARTBEAT_MS);

    const handleOnline = () => {
      setIsBrowserOnline(true);
      publishHeartbeat(true);
    };

    const handleOffline = () => {
      setIsBrowserOnline(false);
      if (!appearOfflineRef.current) {
        void markUserOffline(userId);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && !appearOfflineRef.current) {
        publishHeartbeat(true);
      }
    };

    const handleFocus = () => {
      if (!appearOfflineRef.current && navigator.onLine) {
        publishHeartbeat(false);
      }
    };

    const handlePageHide = () => {
      if (!appearOfflineRef.current) {
        void markUserOffline(userId);
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      isCancelled = true;
      window.clearInterval(heartbeatTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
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
 * Subscribes in real time to Firestore presence documents for a list of partner user IDs
 * and periodically re-evaluates heartbeat freshness so disconnected users flip offline cleanly
 * without triggering unnecessary re-renders when no user's online/offline status changed.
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

    const interval = window.setInterval(() => {
      recomputePresence(latestRecordsRef.current, Date.now());
    }, 20_000);

    return () => {
      unsubscribe();
      window.clearInterval(interval);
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

