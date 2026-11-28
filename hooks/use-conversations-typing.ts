'use client';

import * as React from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import type { ConversationSummary } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

export interface ConversationTypingInfo {
  conversationId: string;
  userIds: string[];
  userNames: string[];
  label: string;
}

const TYPING_TTL_MS = 6500;

/**
 * Real-time subscription hook that tracks active typing indicators across the user's
 * conversation list via /conversations/{id}/members snapshots.
 */
export function useConversationsTyping(
  conversations: ConversationSummary[],
  currentUserId: string | null | undefined
): Record<string, ConversationTypingInfo> {
  const [rawTypingByConv, setRawTypingByConv] = React.useState<
    Record<string, Array<{ uid: string; typingMs: number }>>
  >({});

  const timersByConvRef = React.useRef<Map<string, number>>(new Map());
  const unsubsByConvRef = React.useRef<Map<string, () => void>>(new Map());

  // Build stable primitive key of top 8 recent conversation IDs to subscribe to
  const conversationIdsKey = React.useMemo(() => {
    if (!currentUserId || conversations.length === 0) return '';
    return conversations
      .slice(0, 8)
      .map((c) => c.id)
      .join(',');
  }, [conversations, currentUserId]);

  // Map conversationId -> participant profiles for fast display name lookup
  const profilesByConvAndUid = React.useMemo(() => {
    const map: Record<string, Record<string, UserProfile>> = {};
    for (const conv of conversations) {
      const inner: Record<string, UserProfile> = {};
      if (conv.other_participant?.id) {
        inner[conv.other_participant.id] = conv.other_participant;
      }
      for (const p of conv.participant_profiles || []) {
        if (p?.id) inner[p.id] = p;
      }
      map[conv.id] = inner;
    }
    return map;
  }, [conversations]);

  const convTypeMap = React.useMemo(() => {
    const map: Record<string, 'direct' | 'group'> = {};
    for (const conv of conversations) {
      map[conv.id] = conv.type;
    }
    return map;
  }, [conversations]);

  React.useEffect(() => {
    const unsubsMap = unsubsByConvRef.current;
    const timersMap = timersByConvRef.current;

    if (!currentUserId || !conversationIdsKey) {
      unsubsMap.forEach((u) => u());
      unsubsMap.clear();
      timersMap.forEach((t) => window.clearTimeout(t));
      timersMap.clear();
      return;
    }

    const desiredIds = new Set(conversationIdsKey.split(',').filter(Boolean));

    // Remove subscriptions for conversations no longer in the active list
    for (const [convId, unsub] of unsubsMap.entries()) {
      if (!desiredIds.has(convId)) {
        unsub();
        unsubsMap.delete(convId);
        const timer = timersMap.get(convId);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          timersMap.delete(convId);
        }
      }
    }

    const scheduleConvExpiry = (
      convId: string,
      entries: Array<{ uid: string; typingMs: number }>
    ) => {
      const existingTimer = timersMap.get(convId);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        timersMap.delete(convId);
      }
      if (entries.length === 0) return;

      const now = Date.now();
      const earliestRemaining = Math.min(
        ...entries.map((e) => Math.max(400, TYPING_TTL_MS - Math.max(0, now - e.typingMs)))
      );

      const timerId = window.setTimeout(() => {
        timersMap.delete(convId);
        const checkNow = Date.now();
        setRawTypingByConv((prev) => {
          const current = prev[convId];
          if (!current || current.length === 0) return prev;
          const remaining = current.filter((e) => checkNow - e.typingMs < TYPING_TTL_MS);
          if (remaining.length > 0) {
            scheduleConvExpiry(convId, remaining);
          }
          if (remaining.length === current.length) return prev;
          const next = { ...prev };
          if (remaining.length === 0) {
            delete next[convId];
          } else {
            next[convId] = remaining;
          }
          return next;
        });
      }, earliestRemaining + 60);

      timersMap.set(convId, timerId);
    };

    for (const convId of desiredIds) {
      if (unsubsMap.has(convId)) continue;

      const membersQuery = query(
        collection(db, 'conversations', convId, 'members'),
        where('participants', 'array-contains', currentUserId)
      );

      const unsub = onSnapshot(
        membersQuery,
        (snapshot) => {
          const nowMs = Date.now();
          const freshEntries: Array<{ uid: string; typingMs: number }> = [];

          snapshot.docs.forEach((docSnap) => {
            const data = docSnap.data() as {
              userId?: string;
              typingAt?: unknown;
            };
            if (!data.userId || data.userId === currentUserId || !data.typingAt) return;

            let typingMs: number | null = null;
            const rawTyping = data.typingAt;
            if (
              typeof rawTyping === 'object' &&
              rawTyping !== null &&
              'toMillis' in rawTyping
            ) {
              typingMs = (rawTyping as { toMillis: () => number }).toMillis();
            } else if (typeof rawTyping === 'string') {
              const parsed = Date.parse(rawTyping);
              if (!Number.isNaN(parsed)) typingMs = parsed;
            }

            if (typingMs !== null) {
              const ageMs = nowMs - typingMs;
              if (ageMs < TYPING_TTL_MS && ageMs > -15000) {
                freshEntries.push({ uid: data.userId, typingMs });
              }
            }
          });

          setRawTypingByConv((prev) => {
            const existing = prev[convId] || [];
            if (
              existing.length === freshEntries.length &&
              existing.every(
                (item, idx) =>
                  item.uid === freshEntries[idx]?.uid &&
                  item.typingMs === freshEntries[idx]?.typingMs
              )
            ) {
              return prev;
            }
            const next = { ...prev };
            if (freshEntries.length === 0) {
              delete next[convId];
            } else {
              next[convId] = freshEntries;
            }
            return next;
          });

          scheduleConvExpiry(convId, freshEntries);
        },
        () => {
          // Non-fatal if member doc query is not yet initialized
        }
      );

      unsubsMap.set(convId, unsub);
    }
  }, [conversationIdsKey, currentUserId]);

  // Cleanup all listeners and timers on unmount
  React.useEffect(() => {
    const unsubsMap = unsubsByConvRef.current;
    const timersMap = timersByConvRef.current;
    return () => {
      unsubsMap.forEach((u) => u());
      unsubsMap.clear();
      timersMap.forEach((t) => window.clearTimeout(t));
      timersMap.clear();
    };
  }, []);

  return React.useMemo(() => {
    const result: Record<string, ConversationTypingInfo> = {};
    for (const [convId, entries] of Object.entries(rawTypingByConv)) {
      if (!entries || entries.length === 0) continue;
      const isGroup = convTypeMap[convId] === 'group';
      const profilesMap = profilesByConvAndUid[convId] || {};
      const userIds = entries.map((e) => e.uid);
      const userNames = userIds.map((uid) => {
        const profile = profilesMap[uid];
        if (!profile) return 'Someone';
        return profile.display_name.split(' ')[0] || profile.display_name;
      });

      let label = 'typing...';
      if (isGroup) {
        if (userNames.length === 1) {
          label = `${userNames[0]} is typing...`;
        } else if (userNames.length === 2) {
          label = `${userNames[0]} & ${userNames[1]} are typing...`;
        } else {
          label = `${userNames.length} people typing...`;
        }
      } else {
        label = 'typing a message...';
      }

      result[convId] = {
        conversationId: convId,
        userIds,
        userNames,
        label,
      };
    }
    return result;
  }, [rawTypingByConv, convTypeMap, profilesByConvAndUid]);
}
