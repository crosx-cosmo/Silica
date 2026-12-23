'use client';

import * as React from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  db,
  getSortedParticipants,
  handleFirestoreError,
  OperationType,
} from '@/lib/firebase/client';
import {
  sendMessage as serviceSendMessage,
  editMessage as serviceEditMessage,
  deleteMessage as serviceDeleteMessage,
  deleteMessageForMe as serviceDeleteMessageForMe,
  getLocallyHiddenMessageIds,
  getLocallyStarredMessageIds,
  toggleStarMessage as serviceToggleStarMessage,
  clearConversationChat as serviceClearConversationChat,
  toggleMessageReaction as serviceToggleReaction,
  markConversationAsRead,
  markMessagesAsRead,
  setTypingIndicator,
  cacheUserProfile,
  mapFirestoreMessageDoc,
  decryptExtendedMessage,
  firestoreTimestampToIso,
  purgeExpiredMessage,
  purgeOldMediaAttachmentForStorage,
  THIRTY_DAYS_MS,
  MEDIA_STORAGE_SHORTAGE_NOTICE,
} from '@/lib/services/message-service';
import { normalizeDisappearingTimerSeconds } from '@/lib/services/conversation-service';
import {
  ensureConversationKeysSynced,
  invalidateConversationWrapSyncCache,
  isE2eePayload,
  syncAllKnownEpochsForConversation,
  unwrapConversationKeyBundleDoc,
} from '@/lib/crypto/e2ee-service';
import { resolveAttachmentsSignedUrls } from '@/lib/services/attachment-service';
import {
  getLocalReadReceiptsPreference,
} from '@/lib/services/user-service';
import { touchUserPresenceActivity } from '@/lib/services/presence-service';
import type {
  ExtendedMessage,
  MessageReactionGroup,
  NewAttachmentPayload,
  QuotedMessageSummary,
  MessageAttachment,
} from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

interface UseConversationMessagesProps {
  conversationId: string | null;
  currentUserId: string | null;
  currentUserProfile?: UserProfile | null;
  otherParticipant?: UserProfile | null;
  conversationParticipants?: string[];
  participantProfiles?: UserProfile[];
  disappearingTimerSeconds?: number;
}

function parseParticipantsFromConversationId(
  conversationId: string,
  currentUserId: string,
  otherUid?: string
): string[] | null {
  if (otherUid && currentUserId && otherUid !== currentUserId) {
    return getSortedParticipants(currentUserId, otherUid);
  }
  if (!conversationId.startsWith('dm_')) return null;

  const prefix = `dm_${currentUserId}_`;
  if (conversationId.startsWith(prefix)) {
    const second = conversationId.slice(prefix.length);
    if (second) return [currentUserId, second];
  }
  const suffix = `_${currentUserId}`;
  if (conversationId.endsWith(suffix)) {
    const first = conversationId.slice(3, conversationId.length - suffix.length);
    if (first) return [first, currentUserId];
  }
  return null;
}

export function useConversationMessages({
  conversationId,
  currentUserId,
  currentUserProfile,
  otherParticipant,
  conversationParticipants,
  participantProfiles,
  disappearingTimerSeconds = 0,
}: UseConversationMessagesProps) {
  const [threadState, setThreadState] = React.useState<{
    conversationId: string | null;
    rawMessages: ExtendedMessage[];
    nestedReactionsByMsg: Record<string, Array<{ emoji: string; userId: string }>>;
    legacyReactionsByMsg: Record<string, Array<{ emoji: string; userId: string }>>;
    otherLastReadAt: string | null;
    error: string | null;
  }>({
    conversationId: null,
    rawMessages: [],
    nestedReactionsByMsg: {},
    legacyReactionsByMsg: {},
    otherLastReadAt: null,
    error: null,
  });

  const [optimisticMessages, setOptimisticMessages] = React.useState<ExtendedMessage[]>([]);
  const [signedUrlsByPath, setSignedUrlsByPath] = React.useState<Record<string, string>>({});
  const [hiddenRevision, setHiddenRevision] = React.useState(0);
  const [expiryTick, setExpiryTick] = React.useState<number>(() => Date.now());

  // Real-time multi-user typing indicator state (maps userId -> typingAt epoch ms)
  const [typingUsersState, setTypingUsersState] = React.useState<{
    conversationId: string | null;
    entries: Array<{ uid: string; typingMs: number }>;
  }>({ conversationId: null, entries: [] });

  // Older-message pagination window per conversation (opens at latest 30, lazily loads 25 older on scroll up)
  const INITIAL_PAGE_SIZE = 30;
  const PAGE_INCREMENT = 25;
  const [pageLimitState, setPageLimitState] = React.useState<{
    conversationId: string | null;
    limit: number;
  }>({ conversationId: null, limit: INITIAL_PAGE_SIZE });
  const [olderState, setOlderState] = React.useState<{
    conversationId: string | null;
    mode: 'cursor' | 'client';
    messages: ExtendedMessage[];
    hasMore: boolean;
    isLoadingMore: boolean;
  }>({
    conversationId: null,
    mode: 'cursor',
    messages: [],
    hasMore: false,
    isLoadingMore: false,
  });
  const serverPaginationModeRef = React.useRef<'cursor' | 'client'>('cursor');
  const oldestCursorDocRef = React.useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const olderLoadingLockRef = React.useRef<boolean>(false);
  const olderMessagesConvRef = React.useRef<string | null>(null);

  // Track message IDs already queued/marked as read for the active conversation
  const markedReadIdsRef = React.useRef<Set<string>>(new Set());
  const pendingReadIdsRef = React.useRef<Set<string>>(new Set());
  const flushReadTimerRef = React.useRef<number | null>(null);
  const purgedExpiredIdsRef = React.useRef<Set<string>>(new Set());
  // Active per-message reactions sub-collection unsubscribers + coalesced state flush
  const messageReactionUnsubsRef = React.useRef<Map<string, () => void>>(new Map());
  const pendingReactionUpdatesRef = React.useRef<{
    conversationId: string | null;
    entriesByMsg: Record<string, Array<{ emoji: string; userId: string }>>;
  }>({ conversationId: null, entriesByMsg: {} });
  const flushReactionsTimerRef = React.useRef<number | null>(null);
  // Typing heartbeat refs
  const otherTypingExpiryTimerRef = React.useRef<number | null>(null);
  const stopLocalTypingTimerRef = React.useRef<number | null>(null);
  const lastTypingSentAtRef = React.useRef<number>(0);
  const isLocallyTypingRef = React.useRef<boolean>(false);
  const allMessagesRef = React.useRef<ExtendedMessage[]>([]);
  const optimisticMessagesRef = React.useRef<ExtendedMessage[]>([]);
  const rawMappedMessagesRef = React.useRef<{
    conversationId: string | null;
    docs: ExtendedMessage[];
  }>({ conversationId: null, docs: [] });
  const decryptRunSeqRef = React.useRef<number>(0);

  const [replyState, setReplyState] = React.useState<{
    conversationId: string | null;
    message: ExtendedMessage | null;
  }>({ conversationId: null, message: null });

  const [editState, setEditState] = React.useState<{
    conversationId: string | null;
    messageId: string | null;
  }>({ conversationId: null, messageId: null });

  const replyingTo =
    replyState.conversationId === conversationId ? replyState.message : null;
  const setReplyingTo = React.useCallback(
    (msg: ExtendedMessage | null) => {
      setReplyState({ conversationId, message: msg });
    },
    [conversationId]
  );

  const editingMessageId =
    editState.conversationId === conversationId ? editState.messageId : null;
  const setEditingMessageId = React.useCallback(
    (msgId: string | null) => {
      setEditState({ conversationId, messageId: msgId });
    },
    [conversationId]
  );

  const isCurrentThreadLoaded = Boolean(
    conversationId && threadState.conversationId === conversationId
  );
  const isLoading = Boolean(conversationId && currentUserId && !isCurrentThreadLoaded);
  const error = isCurrentThreadLoaded ? threadState.error : null;
  const otherParticipantLastReadAt = isCurrentThreadLoaded ? threadState.otherLastReadAt : null;

  const currentPageLimit =
    pageLimitState.conversationId === conversationId ? pageLimitState.limit : INITIAL_PAGE_SIZE;

  // Map of participant profiles by UID for fast group & DM sender lookup
  const profilesById = React.useMemo(() => {
    const map: Record<string, UserProfile> = {};
    if (currentUserProfile) map[currentUserProfile.id] = currentUserProfile;
    if (otherParticipant) map[otherParticipant.id] = otherParticipant;
    if (participantProfiles) {
      participantProfiles.forEach((p) => {
        if (p?.id) map[p.id] = p;
      });
    }
    return map;
  }, [currentUserProfile, otherParticipant, participantProfiles]);

  // Cache participant profiles for synchronous bubble rendering
  React.useEffect(() => {
    if (currentUserProfile) cacheUserProfile(currentUserProfile);
    if (otherParticipant) cacheUserProfile(otherParticipant);
    if (participantProfiles) {
      participantProfiles.forEach((p) => {
        if (p?.id) cacheUserProfile(p);
      });
    }
  }, [currentUserProfile, otherParticipant, participantProfiles]);

  // Stable primitive key for conversationParticipants array
  const participantsKey = conversationParticipants ? conversationParticipants.join(',') : '';
  const otherParticipantId = otherParticipant?.id;

  const participantsList = React.useMemo<string[] | null>(() => {
    if (!conversationId || !currentUserId) return null;
    if (participantsKey) {
      const list = participantsKey.split(',').filter(Boolean);
      if (list.length > 0) return list;
    }
    return parseParticipantsFromConversationId(conversationId, currentUserId, otherParticipantId);
  }, [conversationId, currentUserId, participantsKey, otherParticipantId]);

  const activeTypingUserIds = React.useMemo(() => {
    if (!conversationId || typingUsersState.conversationId !== conversationId) return [];
    return typingUsersState.entries.map((e) => e.uid);
  }, [conversationId, typingUsersState]);

  const typingUserProfiles = React.useMemo<UserProfile[]>(() => {
    return activeTypingUserIds
      .map((uid) => profilesById[uid])
      .filter((p): p is UserProfile => Boolean(p));
  }, [activeTypingUserIds, profilesById]);

  const typingUserNames = React.useMemo(() => {
    return activeTypingUserIds.map((uid) => {
      const p = profilesById[uid];
      if (!p) return otherParticipant?.display_name?.split(' ')[0] || 'Recipient';
      return p.display_name.split(' ')[0] || p.display_name;
    });
  }, [activeTypingUserIds, profilesById, otherParticipant]);

  const isOtherTyping = typingUserNames.length > 0;

  // Real-time Firestore subscriptions for messages, legacy reactions, and member read receipts
  React.useEffect(() => {
    if (!conversationId || !currentUserId) {
      return;
    }

    const activeConvId = conversationId;
    let isEffectActive = true;
    const messagesPath = `conversations/${activeConvId}/messages`;
    const legacyReactionsPath = `conversations/${activeConvId}/reactions`;
    const membersPath = `conversations/${activeConvId}/members`;

    serverPaginationModeRef.current = 'cursor';
    oldestCursorDocRef.current = null;
    olderLoadingLockRef.current = false;
    olderMessagesConvRef.current = activeConvId;

    const latestMessagesQuery = query(
      collection(db, 'conversations', activeConvId, 'messages'),
      where('participants', 'array-contains', currentUserId),
      orderBy('createdAt', 'desc'),
      limit(INITIAL_PAGE_SIZE)
    );

    const fallbackMessagesQuery = query(
      collection(db, 'conversations', activeConvId, 'messages'),
      where('participants', 'array-contains', currentUserId)
    );

    const legacyReactionsQuery = query(
      collection(db, 'conversations', activeConvId, 'reactions'),
      where('participants', 'array-contains', currentUserId)
    );

    const membersQuery = query(
      collection(db, 'conversations', activeConvId, 'members'),
      where('participants', 'array-contains', currentUserId)
    );

    const emptyReactions = new Map<string, MessageReactionGroup[]>();

    const applyMessagesState = (resolvedMessages: ExtendedMessage[]) => {
      if (!isEffectActive) return;
      setThreadState((prev) => ({
        conversationId: activeConvId,
        rawMessages: resolvedMessages,
        nestedReactionsByMsg:
          prev.conversationId === activeConvId ? prev.nestedReactionsByMsg : {},
        legacyReactionsByMsg:
          prev.conversationId === activeConvId ? prev.legacyReactionsByMsg : {},
        otherLastReadAt:
          prev.conversationId === activeConvId ? prev.otherLastReadAt : null,
        error: null,
      }));
    };

    const decryptAndApplyDocs = (sourceDocs: ExtendedMessage[]) => {
      if (!isEffectActive) return;
      const runSeq = ++decryptRunSeqRef.current;

      const needsAsyncDecryption = sourceDocs.some(
        (m) => isE2eePayload(m.content) || isE2eePayload(m.reply_to?.content)
      );

      if (!needsAsyncDecryption) {
        applyMessagesState(sourceDocs);
        return;
      }

      void Promise.all(sourceDocs.map((m) => decryptExtendedMessage(m))).then((decrypted) => {
        if (!isEffectActive || decryptRunSeqRef.current !== runSeq) return;
        applyMessagesState(decrypted);
      });
    };

    const resolveAndCacheAttachments = (sourceDocs: ExtendedMessage[]) => {
      const allAttachments = sourceDocs.flatMap((m) => m.attachments || []);
      if (allAttachments.length === 0) return;

      resolveAttachmentsSignedUrls(allAttachments, activeConvId).then((hydrated) => {
        if (!isEffectActive) return;
        const updates: Record<string, string> = {};
        hydrated.forEach((att) => {
          if (att.signedUrl) {
            updates[att.storage_path] = att.signedUrl;
          }
        });
        if (Object.keys(updates).length > 0) {
          setSignedUrlsByPath((prev) => {
            let changed = false;
            for (const [k, v] of Object.entries(updates)) {
              if (prev[k] !== v) {
                changed = true;
                break;
              }
            }
            return changed ? { ...prev, ...updates } : prev;
          });
        }
      });
    };

    const reDecryptActiveRawDocs = (retryAttachments = false) => {
      if (!isEffectActive) return;
      const snapshotState = rawMappedMessagesRef.current;
      if (snapshotState.conversationId !== activeConvId || snapshotState.docs.length === 0) {
        return;
      }
      decryptAndApplyDocs(snapshotState.docs);
      if (
        retryAttachments &&
        snapshotState.docs.some((m) => m.attachments?.some((a) => a.is_encrypted))
      ) {
        resolveAndCacheAttachments(snapshotState.docs);
      }
    };

    // Proactively sync E2EE keys & wrapped device entries when opening the conversation
    void ensureConversationKeysSynced(activeConvId, participantsList || undefined);

    let hasSwitchedToFallback = false;
    let unsubMessages: () => void = () => undefined;

    const handleMessagesSnapshot = (
      snapshot: { docs: Array<QueryDocumentSnapshot<DocumentData>> },
      isCursorMode: boolean
    ) => {
      if (!isEffectActive) return;
      const parsed = snapshot.docs.map((docSnap) =>
        mapFirestoreMessageDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
          emptyReactions
        )
      );

      // Chronological sort client-side (oldest -> newest)
      parsed.sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

      if (isCursorMode) {
        if (!oldestCursorDocRef.current && snapshot.docs.length > 0) {
          oldestCursorDocRef.current = snapshot.docs[snapshot.docs.length - 1] || null;
          const mightHaveMore = snapshot.docs.length >= INITIAL_PAGE_SIZE;
          setOlderState((prev) =>
            prev.conversationId === activeConvId
              ? { ...prev, mode: 'cursor', hasMore: mightHaveMore }
              : {
                  conversationId: activeConvId,
                  mode: 'cursor',
                  messages: [],
                  hasMore: mightHaveMore,
                  isLoadingMore: false,
                }
          );
        } else if (snapshot.docs.length === 0) {
          setOlderState({
            conversationId: activeConvId,
            mode: 'cursor',
            messages: [],
            hasMore: false,
            isLoadingMore: false,
          });
        }
      }

      // Preserve raw ciphertexts so incoming key updates can immediately re-decrypt pending messages
      rawMappedMessagesRef.current = {
        conversationId: activeConvId,
        docs: parsed,
      };

      decryptAndApplyDocs(parsed);
      resolveAndCacheAttachments(parsed);

      // Only update conversation read cursor when tab is actively visible
      const lastMsg = parsed[parsed.length - 1];
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        (!lastMsg || lastMsg.sender_id !== currentUserId)
      ) {
        void markConversationAsRead(
          activeConvId,
          currentUserId,
          participantsList || undefined
        );
      }
    };

    const handleMessagesError = (err: { code?: string; message: string }) => {
      if (!isEffectActive) return;
      let errorMessage = err.message;
      try {
        handleFirestoreError(err, OperationType.LIST, messagesPath);
      } catch (wrapped) {
        errorMessage = wrapped instanceof Error ? wrapped.message : err.message;
      }
      setThreadState((prev) => ({
        conversationId: activeConvId,
        rawMessages: prev.conversationId === activeConvId ? prev.rawMessages : [],
        nestedReactionsByMsg:
          prev.conversationId === activeConvId ? prev.nestedReactionsByMsg : {},
        legacyReactionsByMsg:
          prev.conversationId === activeConvId ? prev.legacyReactionsByMsg : {},
        otherLastReadAt:
          prev.conversationId === activeConvId ? prev.otherLastReadAt : null,
        error: errorMessage,
      }));
    };

    const attachFallbackListener = () => {
      if (!isEffectActive || hasSwitchedToFallback) return;
      hasSwitchedToFallback = true;
      serverPaginationModeRef.current = 'client';
      oldestCursorDocRef.current = null;
      setOlderState({
        conversationId: activeConvId,
        mode: 'client',
        messages: [],
        hasMore: false,
        isLoadingMore: false,
      });
      unsubMessages();
      unsubMessages = onSnapshot(
        fallbackMessagesQuery,
        (snap) => handleMessagesSnapshot(snap, false),
        handleMessagesError
      );
    };

    unsubMessages = onSnapshot(
      latestMessagesQuery,
      (snap) => handleMessagesSnapshot(snap, true),
      (err) => {
        if (!isEffectActive) return;
        const code = String((err as { code?: string })?.code || '');
        const msg = String(err?.message || '').toLowerCase();
        if (code === 'failed-precondition' || msg.includes('index')) {
          attachFallbackListener();
          return;
        }
        handleMessagesError(err);
      }
    );

    const unsubLegacyReactions = onSnapshot(
      legacyReactionsQuery,
      (snapshot) => {
        if (!isEffectActive) return;
        const nextLegacy: Record<string, Array<{ emoji: string; userId: string }>> = {};
        snapshot.docs.forEach((d) => {
          const data = d.data() as { messageId?: string; emoji?: string; userId?: string };
          if (!data.messageId || !data.emoji || !data.userId) return;
          if (!nextLegacy[data.messageId]) nextLegacy[data.messageId] = [];
          nextLegacy[data.messageId].push({ emoji: data.emoji, userId: data.userId });
        });

        setThreadState((prev) => {
          if (
            prev.conversationId === activeConvId &&
            Object.keys(prev.legacyReactionsByMsg).length === 0 &&
            Object.keys(nextLegacy).length === 0
          ) {
            return prev;
          }
          return {
            conversationId: activeConvId,
            rawMessages: prev.conversationId === activeConvId ? prev.rawMessages : [],
            nestedReactionsByMsg:
              prev.conversationId === activeConvId ? prev.nestedReactionsByMsg : {},
            legacyReactionsByMsg: nextLegacy,
            otherLastReadAt:
              prev.conversationId === activeConvId ? prev.otherLastReadAt : null,
            error: prev.conversationId === activeConvId ? prev.error : null,
          };
        });
      },
      (err) => {
        console.warn(`Legacy reactions listener note (${legacyReactionsPath}):`, err.message);
      }
    );

    const unsubMembers = onSnapshot(
      membersQuery,
      (snapshot) => {
        if (!isEffectActive) return;
        let latestOtherReadIso: string | null = null;
        let latestOtherReadMs = 0;

        const TYPING_TTL_MS = 6500;
        const nowMs = Date.now();
        const freshTypingEntries: Array<{ uid: string; typingMs: number }> = [];

        snapshot.docs.forEach((d) => {
          const data = d.data() as {
            userId?: string;
            lastReadAt?: unknown;
            typingAt?: unknown;
          };
          if (data.userId && data.userId !== currentUserId) {
            if (data.lastReadAt) {
              const iso = firestoreTimestampToIso(data.lastReadAt);
              const ms = new Date(iso).getTime();
              if (!Number.isNaN(ms) && ms > latestOtherReadMs) {
                latestOtherReadMs = ms;
                latestOtherReadIso = iso;
              }
            }
            if (data.typingAt) {
              let typingMs: number | null = null;
              const rawTyping = data.typingAt;
              if (
                typeof rawTyping === 'object' &&
                rawTyping !== null &&
                'toMillis' in rawTyping
              ) {
                typingMs = (rawTyping as { toMillis: () => number }).toMillis();
              } else if (typeof rawTyping === 'string') {
                const parsedMs = Date.parse(rawTyping);
                if (!Number.isNaN(parsedMs)) typingMs = parsedMs;
              }
              if (typingMs !== null) {
                const ageMs = nowMs - typingMs;
                if (ageMs < TYPING_TTL_MS && ageMs > -15000) {
                  freshTypingEntries.push({
                    uid: data.userId,
                    typingMs,
                  });
                }
              }
            }
          }
        });

        setThreadState((prev) => {
          if (
            prev.conversationId === activeConvId &&
            prev.otherLastReadAt === latestOtherReadIso
          ) {
            return prev;
          }
          return {
            conversationId: activeConvId,
            rawMessages: prev.conversationId === activeConvId ? prev.rawMessages : [],
            nestedReactionsByMsg:
              prev.conversationId === activeConvId ? prev.nestedReactionsByMsg : {},
            legacyReactionsByMsg:
              prev.conversationId === activeConvId ? prev.legacyReactionsByMsg : {},
            otherLastReadAt: latestOtherReadIso,
            error: prev.conversationId === activeConvId ? prev.error : null,
          };
        });

        if (latestOtherReadIso && typeof window !== 'undefined') {
          window.dispatchEvent(
            new CustomEvent('silica:recipient-read-update', {
              detail: {
                conversationId: activeConvId,
                otherLastReadAt: latestOtherReadIso,
              },
            })
          );
        }

        const scheduleExpiryCheck = (entries: Array<{ uid: string; typingMs: number }>) => {
          if (otherTypingExpiryTimerRef.current !== null) {
            window.clearTimeout(otherTypingExpiryTimerRef.current);
            otherTypingExpiryTimerRef.current = null;
          }
          if (entries.length === 0) return;

          const currentNow = Date.now();
          const earliestRemaining = Math.min(
            ...entries.map((e) => Math.max(400, TYPING_TTL_MS - Math.max(0, currentNow - e.typingMs)))
          );

          otherTypingExpiryTimerRef.current = window.setTimeout(() => {
            otherTypingExpiryTimerRef.current = null;
            const checkNow = Date.now();
            setTypingUsersState((prev) => {
              if (prev.conversationId !== activeConvId) return prev;
              const remaining = prev.entries.filter(
                (e) => checkNow - e.typingMs < TYPING_TTL_MS
              );
              if (remaining.length > 0) {
                scheduleExpiryCheck(remaining);
              }
              if (remaining.length === prev.entries.length) return prev;
              return { conversationId: activeConvId, entries: remaining };
            });
          }, earliestRemaining + 60);
        };

        if (freshTypingEntries.length > 0) {
          setTypingUsersState((prev) => {
            if (
              prev.conversationId === activeConvId &&
              prev.entries.length === freshTypingEntries.length &&
              prev.entries.every(
                (e, idx) =>
                  e.uid === freshTypingEntries[idx]?.uid &&
                  e.typingMs === freshTypingEntries[idx]?.typingMs
              )
            ) {
              return prev;
            }
            return { conversationId: activeConvId, entries: freshTypingEntries };
          });
          scheduleExpiryCheck(freshTypingEntries);
        } else {
          if (otherTypingExpiryTimerRef.current !== null) {
            window.clearTimeout(otherTypingExpiryTimerRef.current);
            otherTypingExpiryTimerRef.current = null;
          }
          setTypingUsersState((prev) =>
            prev.conversationId === activeConvId && prev.entries.length === 0
              ? prev
              : { conversationId: activeConvId, entries: [] }
          );
        }
      },
      (err) => {
        console.warn(`Members listener note (${membersPath}):`, err.message);
      }
    );

    const keysRef = collection(db, 'conversations', activeConvId, 'keys');
    let hasSyncedInitialKeysSnap = false;
    const unsubKeys = onSnapshot(
      keysRef,
      (snapshot) => {
        if (!isEffectActive) return;
        void Promise.all(
          snapshot.docs.map((d) =>
            unwrapConversationKeyBundleDoc(activeConvId, d.data() as Record<string, unknown>)
          )
        ).then((unwrappedFlags) => {
          if (!isEffectActive) return;
          const unwrappedAny = unwrappedFlags.some(Boolean);
          const hasPendingEncrypted =
            rawMappedMessagesRef.current.conversationId === activeConvId &&
            rawMappedMessagesRef.current.docs.some(
              (m) => isE2eePayload(m.content) || isE2eePayload(m.reply_to?.content)
            );

          if (unwrappedAny || (hasPendingEncrypted && snapshot.docs.length > 0)) {
            reDecryptActiveRawDocs(true);
          }

          if (!hasSyncedInitialKeysSnap && snapshot.docs.length > 0) {
            hasSyncedInitialKeysSnap = true;
            void syncAllKnownEpochsForConversation(
              activeConvId,
              participantsList || undefined,
              false
            );
          }
        });
      },
      (err) => {
        console.warn(`Keys listener note (conversations/${activeConvId}/keys):`, err.message);
      }
    );

    const deviceWatchUids = Array.from(
      new Set([
        ...(participantsList || []).filter((uid) => uid && uid !== currentUserId).slice(0, 5),
        currentUserId,
      ])
    ).filter(Boolean);

    const lastDeviceSigByUid = new Map<string, string>();
    const unsubPeerDevices = deviceWatchUids.map((watchUid) => {
      const devicesRef = collection(db, 'publicProfiles', watchUid, 'devices');
      return onSnapshot(
        devicesRef,
        (snapshot) => {
          if (!isEffectActive) return;
          const sig = snapshot.docs
            .map((d) => {
              const data = d.data() as Record<string, unknown>;
              return `${d.id}:${String(data.thumbprint || '')}`;
            })
            .sort()
            .join(',');

          const prevSig = lastDeviceSigByUid.get(watchUid);
          lastDeviceSigByUid.set(watchUid, sig);

          if (prevSig === undefined) {
            if (snapshot.docs.length > 0) {
              void syncAllKnownEpochsForConversation(
                activeConvId,
                participantsList || undefined,
                false
              );
            }
          } else if (prevSig !== sig) {
            invalidateConversationWrapSyncCache(activeConvId);
            void syncAllKnownEpochsForConversation(
              activeConvId,
              participantsList || undefined,
              true
            );
          }
        },
        (err) => {
          console.warn(
            `Device listener note (publicProfiles/${watchUid}/devices):`,
            err.message
          );
        }
      );
    });

    let keyEventDebounceTimer: number | null = null;
    const handleKeysUpdated = (event: Event) => {
      if (!isEffectActive) return;
      const customEvent = event as CustomEvent<{ conversationId?: string }>;
      if (
        customEvent.detail?.conversationId &&
        customEvent.detail.conversationId !== activeConvId
      ) {
        return;
      }
      if (keyEventDebounceTimer !== null) {
        window.clearTimeout(keyEventDebounceTimer);
      }
      keyEventDebounceTimer = window.setTimeout(() => {
        keyEventDebounceTimer = null;
        reDecryptActiveRawDocs(true);
      }, 40);
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('silica:e2ee-keys-updated', handleKeysUpdated);
    }

    // Reset per-conversation read tracking & per-message reaction listeners when switching conversations
    markedReadIdsRef.current.clear();
    pendingReadIdsRef.current.clear();
    if (flushReadTimerRef.current !== null) {
      window.clearTimeout(flushReadTimerRef.current);
      flushReadTimerRef.current = null;
    }

    const activeSubs = messageReactionUnsubsRef.current;

    // Mark conversation read immediately on open if tab is visible
    if (typeof document === 'undefined' || document.visibilityState === 'visible') {
      void markConversationAsRead(activeConvId, currentUserId, participantsList || undefined);
    }

    return () => {
      isEffectActive = false;
      unsubMessages();
      unsubLegacyReactions();
      unsubMembers();
      unsubKeys();
      unsubPeerDevices.forEach((unsub) => unsub());
      if (keyEventDebounceTimer !== null) {
        window.clearTimeout(keyEventDebounceTimer);
        keyEventDebounceTimer = null;
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('silica:e2ee-keys-updated', handleKeysUpdated);
      }
      activeSubs.forEach((unsub) => unsub());
      activeSubs.clear();
      if (flushReadTimerRef.current !== null) {
        window.clearTimeout(flushReadTimerRef.current);
        flushReadTimerRef.current = null;
      }
      if (otherTypingExpiryTimerRef.current !== null) {
        window.clearTimeout(otherTypingExpiryTimerRef.current);
        otherTypingExpiryTimerRef.current = null;
      }
      if (stopLocalTypingTimerRef.current !== null) {
        window.clearTimeout(stopLocalTypingTimerRef.current);
        stopLocalTypingTimerRef.current = null;
      }
      if (isLocallyTypingRef.current) {
        isLocallyTypingRef.current = false;
        void setTypingIndicator(activeConvId, currentUserId, false, participantsList || undefined);
      }
    };
  }, [conversationId, currentUserId, participantsList]);

  // Stable key of latest 60 active persisted message IDs for per-message 'reactions' sub-collections
  const activeMessageIdsKey = React.useMemo(() => {
    if (!isCurrentThreadLoaded) return '';
    return threadState.rawMessages
      .filter((m) => !m.deleted_at && !m.id.startsWith('temp_') && m.message_type !== 'system')
      .slice(-60)
      .map((m) => m.id)
      .join(',');
  }, [isCurrentThreadLoaded, threadState.rawMessages]);

  // Subscribe to each active message's nested /messages/{messageId}/reactions sub-collection
  React.useEffect(() => {
    if (!conversationId || !currentUserId) return;

    const activeConvId = conversationId;
    const desiredIds = new Set(activeMessageIdsKey ? activeMessageIdsKey.split(',') : []);
    const subsMap = messageReactionUnsubsRef.current;

    if (pendingReactionUpdatesRef.current.conversationId !== activeConvId) {
      pendingReactionUpdatesRef.current = { conversationId: activeConvId, entriesByMsg: {} };
      if (flushReactionsTimerRef.current !== null) {
        window.clearTimeout(flushReactionsTimerRef.current);
        flushReactionsTimerRef.current = null;
      }
    }

    const flushPendingReactionUpdates = () => {
      flushReactionsTimerRef.current = null;
      const queued = pendingReactionUpdatesRef.current;
      if (queued.conversationId !== activeConvId) return;
      const batch = queued.entriesByMsg;
      const keys = Object.keys(batch);
      if (keys.length === 0) return;
      queued.entriesByMsg = {};

      setThreadState((prev) => {
        if (prev.conversationId !== activeConvId) return prev;
        let nextMap: Record<string, Array<{ emoji: string; userId: string }>> | null = null;

        for (const msgId of keys) {
          const entries = batch[msgId];
          const prevEntries = prev.nestedReactionsByMsg[msgId];
          if (
            prevEntries &&
            prevEntries.length === entries.length &&
            prevEntries.every(
              (item, idx) =>
                item.emoji === entries[idx]?.emoji && item.userId === entries[idx]?.userId
            )
          ) {
            continue;
          }
          if (!prevEntries && entries.length === 0) {
            continue;
          }
          if (!nextMap) {
            nextMap = { ...prev.nestedReactionsByMsg };
          }
          nextMap[msgId] = entries;
        }

        if (!nextMap) return prev;
        return {
          ...prev,
          nestedReactionsByMsg: nextMap,
        };
      });
    };

    // Unsubscribe from messages that were deleted or fell outside the active 60-message window
    for (const [msgId, unsub] of subsMap.entries()) {
      if (!desiredIds.has(msgId)) {
        unsub();
        subsMap.delete(msgId);
      }
    }

    // Attach real-time sub-collection listeners for newly loaded messages
    for (const msgId of desiredIds) {
      if (subsMap.has(msgId)) continue;

      const subPath = `conversations/${activeConvId}/messages/${msgId}/reactions`;
      const q = query(
        collection(db, 'conversations', activeConvId, 'messages', msgId, 'reactions'),
        where('participants', 'array-contains', currentUserId)
      );

      const unsub = onSnapshot(
        q,
        (snap) => {
          const entries: Array<{ emoji: string; userId: string }> = [];
          snap.docs.forEach((d) => {
            const data = d.data() as { emoji?: string; userId?: string };
            if (data.emoji && data.userId) {
              entries.push({ emoji: data.emoji, userId: data.userId });
            }
          });

          if (pendingReactionUpdatesRef.current.conversationId !== activeConvId) {
            pendingReactionUpdatesRef.current = {
              conversationId: activeConvId,
              entriesByMsg: {},
            };
          }
          pendingReactionUpdatesRef.current.entriesByMsg[msgId] = entries;
          if (flushReactionsTimerRef.current === null) {
            flushReactionsTimerRef.current = window.setTimeout(flushPendingReactionUpdates, 40);
          }
        },
        (err) => {
          console.warn(`Message reactions sub-collection note (${subPath}):`, err.message);
        }
      );

      subsMap.set(msgId, unsub);
    }

    return () => {
      if (flushReactionsTimerRef.current !== null) {
        window.clearTimeout(flushReactionsTimerRef.current);
        flushReactionsTimerRef.current = null;
      }
    };
  }, [conversationId, currentUserId, activeMessageIdsKey]);

  /**
   * Queues individual visible incoming messages to be marked read in Firestore via writeBatch.
   * Only commits when the browser tab is actively visible.
   */
  const markVisibleMessagesAsRead = React.useCallback(
    (messageIds: string[]) => {
      if (!conversationId || !currentUserId || messageIds.length === 0) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;

      let addedAny = false;
      for (const id of messageIds) {
        if (!id || id.startsWith('temp_') || markedReadIdsRef.current.has(id)) continue;
        markedReadIdsRef.current.add(id);
        pendingReadIdsRef.current.add(id);
        addedAny = true;
      }

      if (!addedAny) return;

      if (flushReadTimerRef.current !== null) {
        window.clearTimeout(flushReadTimerRef.current);
      }

      const targetConvId = conversationId;
      const targetUserId = currentUserId;
      const targetParticipants = participantsList || undefined;
      const shouldSendReadReceipts =
        currentUserProfile?.read_receipts_enabled !== false &&
        getLocalReadReceiptsPreference(currentUserId);

      flushReadTimerRef.current = window.setTimeout(() => {
        flushReadTimerRef.current = null;
        const batchIds = Array.from(pendingReadIdsRef.current);
        pendingReadIdsRef.current.clear();
        if (batchIds.length === 0) return;

        if (shouldSendReadReceipts) {
          void markMessagesAsRead(targetConvId, batchIds, targetUserId);
        }
        void markConversationAsRead(targetConvId, targetUserId, targetParticipants);
      }, 180);
    },
    [conversationId, currentUserId, participantsList, currentUserProfile?.read_receipts_enabled]
  );

  // Group merged per-message nested sub-collection + legacy reactions into MessageReactionGroup[]
  const groupedReactionsByMsg = React.useMemo(() => {
    const result = new Map<string, MessageReactionGroup[]>();
    if (!isCurrentThreadLoaded || !currentUserId) return result;

    const allMessageIds = new Set([
      ...Object.keys(threadState.nestedReactionsByMsg),
      ...Object.keys(threadState.legacyReactionsByMsg),
    ]);

    allMessageIds.forEach((msgId) => {
      const combined = [
        ...(threadState.nestedReactionsByMsg[msgId] || []),
        ...(threadState.legacyReactionsByMsg[msgId] || []),
      ];
      if (combined.length === 0) return;

      const byEmoji = new Map<string, Set<string>>();
      for (const entry of combined) {
        if (!byEmoji.has(entry.emoji)) {
          byEmoji.set(entry.emoji, new Set());
        }
        byEmoji.get(entry.emoji)!.add(entry.userId);
      }

      const groups: MessageReactionGroup[] = [];
      byEmoji.forEach((userSet, emoji) => {
        const userIds = Array.from(userSet);
        groups.push({
          emoji,
          count: userIds.length,
          userIds,
          hasReacted: userSet.has(currentUserId),
        });
      });

      result.set(msgId, groups);
    });

    return result;
  }, [
    isCurrentThreadLoaded,
    currentUserId,
    threadState.nestedReactionsByMsg,
    threadState.legacyReactionsByMsg,
  ]);

  const [starredRevision, setStarredRevision] = React.useState(0);
  const purgedThirtyDayMediaIdsRef = React.useRef<Set<string>>(new Set());

  // Combine persisted Firestore messages + reactions + signed URLs + pending optimistic entries
  const allMessages = React.useMemo<ExtendedMessage[]>(() => {
    void hiddenRevision;
    void starredRevision;
    const nowMs = expiryTick;
    const localHiddenSet = currentUserId
      ? getLocallyHiddenMessageIds(currentUserId)
      : new Set<string>();
    const localStarredSet = currentUserId
      ? getLocallyStarredMessageIds(currentUserId)
      : new Set<string>();
    const liveRaw = isCurrentThreadLoaded ? threadState.rawMessages : [];
    const olderRaw =
      olderState.conversationId === conversationId ? olderState.messages : [];
    const activeRaw =
      olderRaw.length > 0
        ? (() => {
            const byId = new Map<string, ExtendedMessage>();
            for (const m of olderRaw) byId.set(m.id, m);
            for (const m of liveRaw) byId.set(m.id, m);
            return Array.from(byId.values()).sort(
              (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
            );
          })()
        : liveRaw;
    const persistedIds = new Set(activeRaw.map((m) => m.id));

    const hydratedPersisted = activeRaw
      .filter((msg) => {
        if (localHiddenSet.has(msg.id)) return false;
        if (currentUserId && msg.hidden_by?.includes(currentUserId)) return false;
        if (msg.expires_at) {
          const expiresMs = new Date(msg.expires_at).getTime();
          if (!Number.isNaN(expiresMs) && expiresMs <= nowMs) {
            return false;
          }
        }
        return true;
      })
      .map((msg) => {
        const createdMs = new Date(msg.created_at).getTime();
        const isOlderThan30Days =
          !Number.isNaN(createdMs) && nowMs - createdMs >= THIRTY_DAYS_MS;
        const hadMediaAttachments =
          (msg.attachments && msg.attachments.length > 0) ||
          msg.message_type === 'image' ||
          msg.message_type === 'video' ||
          msg.message_type === 'file' ||
          msg.message_type === 'audio';
        const isPurgedFor30DayStorage =
          Boolean(msg.is_media_purged_for_storage) ||
          msg.content === MEDIA_STORAGE_SHORTAGE_NOTICE ||
          (isOlderThan30Days && hadMediaAttachments);

        const isStarred = Boolean(
          localStarredSet.has(msg.id) ||
            (currentUserId && msg.starred_by?.includes(currentUserId))
        );

        return {
          ...msg,
          content: isPurgedFor30DayStorage ? MEDIA_STORAGE_SHORTAGE_NOTICE : msg.content,
          is_media_purged_for_storage: isPurgedFor30DayStorage,
          is_starred: isStarred,
          sender_profile:
            profilesById[msg.sender_id] ||
            (msg.sender_id === currentUserId
              ? currentUserProfile || msg.sender_profile
              : otherParticipant || msg.sender_profile),
          reactions: groupedReactionsByMsg.get(msg.id) || [],
          attachments: isPurgedFor30DayStorage
            ? []
            : (msg.attachments || []).map((att) => ({
                ...att,
                signedUrl: signedUrlsByPath[att.storage_path] || att.signedUrl || null,
              })),
        };
      });

    const stillPending = optimisticMessages.filter((opt) => {
      if (opt.conversation_id !== conversationId) return false;
      if (persistedIds.has(opt.id)) return false;
      if (opt.client_id && persistedIds.has(opt.client_id)) return false;
      if (localHiddenSet.has(opt.id)) return false;
      // Fallback match in case a persisted doc arrives before client_id mapping completes
      if (opt.status === 'sending') {
        const optMs = new Date(opt.created_at).getTime();
        const optContent = (opt.content || '').trim();
        const optAttCount = opt.attachments?.length || 0;
        const matchedPersisted = hydratedPersisted.some((p) => {
          if (p.sender_id !== opt.sender_id) return false;
          if (p.message_type !== opt.message_type) return false;
          if ((p.attachments?.length || 0) !== optAttCount) return false;
          if ((p.content || '').trim() !== optContent) return false;
          const pMs = new Date(p.created_at).getTime();
          return (
            !Number.isNaN(optMs) &&
            !Number.isNaN(pMs) &&
            Math.abs(pMs - optMs) <= 15_000
          );
        });
        if (matchedPersisted) return false;
      }
      return true;
    });
    return [...hydratedPersisted, ...stillPending];
  }, [
    isCurrentThreadLoaded,
    threadState.rawMessages,
    olderState.conversationId,
    olderState.messages,
    groupedReactionsByMsg,
    optimisticMessages,
    conversationId,
    signedUrlsByPath,
    currentUserId,
    currentUserProfile,
    otherParticipant,
    profilesById,
    hiddenRevision,
    starredRevision,
    expiryTick,
  ]);

  // Periodically check and purge expired disappearing messages AND >30-day old media attachments from Firestore and R2
  React.useEffect(() => {
    if (!conversationId || !isCurrentThreadLoaded) return;

    const activeConvId = conversationId;
    const rawList = threadState.rawMessages;

    // 1. Automatically purge any media attachments older than 30 days from Firestore & Cloudflare R2
    const nowInitMs = Date.now();
    for (const msg of rawList) {
      if (msg.id.startsWith('temp_')) continue;
      const createdMs = new Date(msg.created_at).getTime();
      const isOlderThan30Days =
        !Number.isNaN(createdMs) && nowInitMs - createdMs >= THIRTY_DAYS_MS;
      const hasLiveAttachments = Boolean(msg.attachments && msg.attachments.length > 0);
      if (
        isOlderThan30Days &&
        hasLiveAttachments &&
        !purgedThirtyDayMediaIdsRef.current.has(msg.id)
      ) {
        purgedThirtyDayMediaIdsRef.current.add(msg.id);
        const attachmentPaths = (msg.attachments || [])
          .map((a) => a.storage_path)
          .filter(Boolean);
        void purgeOldMediaAttachmentForStorage(activeConvId, msg.id, attachmentPaths);
      }
    }

    const hasExpiringMessages = rawList.some((m) => Boolean(m.expires_at));
    if (!hasExpiringMessages) return;

    const sweepExpired = () => {
      const nowMs = Date.now();
      let hasNewlyExpired = false;

      for (const msg of rawList) {
        if (!msg.expires_at || msg.id.startsWith('temp_')) continue;

        const expiresMs = new Date(msg.expires_at).getTime();
        if (!Number.isNaN(expiresMs) && nowMs >= expiresMs) {
          hasNewlyExpired = true;
        }

        if (purgedExpiredIdsRef.current.has(msg.id)) continue;

        // Wait 2.5s after expiration before calling deleteDoc so Firestore server time is guaranteed >= expiresAt
        if (!Number.isNaN(expiresMs) && nowMs >= expiresMs + 2500) {
          purgedExpiredIdsRef.current.add(msg.id);
          const attachmentPaths = (msg.attachments || []).map((a) => a.storage_path);
          void purgeExpiredMessage(activeConvId, msg.id, attachmentPaths);
        }
      }

      if (hasNewlyExpired) {
        setExpiryTick(nowMs);
      }
    };

    sweepExpired();
    const intervalId = window.setInterval(sweepExpired, 3000);
    return () => window.clearInterval(intervalId);
  }, [conversationId, isCurrentThreadLoaded, threadState.rawMessages]);

  const activePaginationMode =
    olderState.conversationId === conversationId ? olderState.mode : 'cursor';
  const activeOlderHasMore =
    olderState.conversationId === conversationId && olderState.hasMore;
  const activeIsLoadingMore =
    olderState.conversationId === conversationId && olderState.isLoadingMore;
  const hasMore =
    activePaginationMode === 'cursor'
      ? activeOlderHasMore
      : allMessages.length > currentPageLimit;

  const messages = React.useMemo<ExtendedMessage[]>(() => {
    if (activePaginationMode === 'cursor') {
      return allMessages;
    }
    if (allMessages.length <= currentPageLimit) return allMessages;
    return allMessages.slice(allMessages.length - currentPageLimit);
  }, [allMessages, activePaginationMode, currentPageLimit]);

  React.useEffect(() => {
    allMessagesRef.current = allMessages;
  }, [allMessages]);

  React.useEffect(() => {
    optimisticMessagesRef.current = optimisticMessages;
  }, [optimisticMessages]);

  const clearTyping = React.useCallback(() => {
    if (stopLocalTypingTimerRef.current !== null) {
      window.clearTimeout(stopLocalTypingTimerRef.current);
      stopLocalTypingTimerRef.current = null;
    }
    if (!isLocallyTypingRef.current) return;
    isLocallyTypingRef.current = false;
    lastTypingSentAtRef.current = 0;
    if (conversationId && currentUserId) {
      void setTypingIndicator(
        conversationId,
        currentUserId,
        false,
        participantsList || undefined
      );
    }
  }, [conversationId, currentUserId, participantsList]);

  const notifyTyping = React.useCallback(() => {
    if (!conversationId || !currentUserId) return;
    touchUserPresenceActivity(currentUserId);
    const now = Date.now();
    if (!isLocallyTypingRef.current || now - lastTypingSentAtRef.current >= 2000) {
      isLocallyTypingRef.current = true;
      lastTypingSentAtRef.current = now;
      void setTypingIndicator(
        conversationId,
        currentUserId,
        true,
        participantsList || undefined
      );
    }

    if (stopLocalTypingTimerRef.current !== null) {
      window.clearTimeout(stopLocalTypingTimerRef.current);
    }
    stopLocalTypingTimerRef.current = window.setTimeout(() => {
      stopLocalTypingTimerRef.current = null;
      if (!isLocallyTypingRef.current) return;
      isLocallyTypingRef.current = false;
      lastTypingSentAtRef.current = 0;
      void setTypingIndicator(
        conversationId,
        currentUserId,
        false,
        participantsList || undefined
      );
    }, 3500);
  }, [conversationId, currentUserId, participantsList]);

  // Clear local typing indicator immediately if user hides tab or closes page
  React.useEffect(() => {
    const handleVisibilityOrHide = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        clearTyping();
      }
    };
    window.addEventListener('pagehide', clearTyping);
    document.addEventListener('visibilitychange', handleVisibilityOrHide);
    return () => {
      window.removeEventListener('pagehide', clearTyping);
      document.removeEventListener('visibilitychange', handleVisibilityOrHide);
    };
  }, [clearTyping]);

  const sendMessage = React.useCallback(
    async (
      content?: string | null,
      replyToMessageId?: string | null,
      attachments?: NewAttachmentPayload[],
      options?: { viewOnce?: boolean; isSilent?: boolean }
    ): Promise<{ success: boolean; error?: string; migrationNeeded?: boolean; queuedOffline?: boolean }> => {
      if (!conversationId || !currentUserId || !participantsList || participantsList.length === 0) {
        return { success: false, error: 'Cannot send message without an active session.' };
      }

      const trimmed = content?.trim() || null;
      const hasAttachments = Boolean(attachments && attachments.length > 0);
      if (!trimmed && !hasAttachments) {
        return { success: false, error: 'Cannot send empty message.' };
      }

      clearTyping();

      let quotedSummary: QuotedMessageSummary | null = null;
      if (replyToMessageId) {
        const target = allMessagesRef.current.find((m) => m.id === replyToMessageId);
        if (target) {
          quotedSummary = {
            id: target.id,
            sender_id: target.sender_id,
            sender_name: target.sender_profile?.display_name || 'Participant',
            content: target.deleted_at ? null : target.content,
            deleted_at: target.deleted_at || null,
          };
        }
      }

      let resolvedType: 'text' | 'image' | 'file' | 'audio' | 'video' = 'text';
      if (hasAttachments && attachments) {
        const mime = attachments[0].mimeType.toLowerCase();
        if (mime.startsWith('image/')) resolvedType = 'image';
        else if (mime.startsWith('audio/')) resolvedType = 'audio';
        else if (mime.startsWith('video/')) resolvedType = 'video';
        else resolvedType = 'file';
      }

      const clientMessageId = doc(
        collection(db, 'conversations', conversationId, 'messages')
      ).id;
      const tempId = `temp_${clientMessageId}`;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const activeTtlSeconds = normalizeDisappearingTimerSeconds(disappearingTimerSeconds);
      const expiresAtIso =
        activeTtlSeconds > 0 ? new Date(nowMs + activeTtlSeconds * 1000).toISOString() : null;

      const optimisticAttachments: MessageAttachment[] = (attachments || []).map((att, idx) => ({
        id: `opt_${tempId}_${idx}`,
        message_id: tempId,
        storage_path: att.storagePath,
        file_name: att.fileName,
        mime_type: att.mimeType,
        file_size: att.fileSize,
        created_at: nowIso,
        signedUrl: att.inlineData || null,
      }));

      const optimisticEntry: ExtendedMessage = {
        id: tempId,
        client_id: clientMessageId,
        conversation_id: conversationId,
        sender_id: currentUserId,
        content: trimmed,
        message_type: resolvedType,
        reply_to_message_id: replyToMessageId || null,
        reply_to: quotedSummary,
        attachments: optimisticAttachments,
        edited_at: null,
        deleted_at: null,
        expires_at: expiresAtIso,
        ttl_seconds: activeTtlSeconds > 0 ? activeTtlSeconds : null,
        created_at: nowIso,
        updated_at: nowIso,
        status: 'sending',
        view_once: Boolean(options?.viewOnce && hasAttachments),
        viewed_by: [],
        is_silent: Boolean(options?.isSilent),
        reactions: [],
        sender_profile: currentUserProfile || undefined,
        is_encrypted: true,
        e2ee_verified: true,
      };

      setOptimisticMessages((prev) => [...prev, optimisticEntry]);
      touchUserPresenceActivity(currentUserId);

      if (typeof window !== 'undefined') {
        const snippetText =
          trimmed ||
          (resolvedType === 'image'
            ? '📷 Photo'
            : resolvedType === 'video'
            ? '🎬 Video'
            : resolvedType === 'audio'
            ? '🎙️ Voice message'
            : '📎 Attachment');
        window.dispatchEvent(
          new CustomEvent('silica:conversation-snippet-update', {
            detail: {
              conversationId,
              lastMessage: {
                id: tempId,
                content: snippetText,
                created_at: nowIso,
                sender_id: currentUserId,
                message_type: resolvedType,
                is_read: false,
              },
            },
          })
        );
      }

      const result = await serviceSendMessage({
        conversationId,
        senderId: currentUserId,
        participants: participantsList,
        content: trimmed,
        messageType: resolvedType,
        replyToMessageId: replyToMessageId || null,
        replySenderName: quotedSummary?.sender_name || '',
        replyExcerpt: quotedSummary?.content || '',
        attachments,
        ttlSeconds: activeTtlSeconds,
        viewOnce: Boolean(options?.viewOnce && hasAttachments),
        isSilent: Boolean(options?.isSilent),
        clientMessageId,
      });

      if (result.error || !result.message) {
        const offlineFail =
          !hasAttachments &&
          Boolean(trimmed) &&
          typeof window !== 'undefined' &&
          (window.navigator?.onLine === false ||
            /network|offline|unavailable|fetch|timeout/i.test(result.error || ''));
        if (offlineFail && trimmed) {
          const { enqueueOfflineMessage } = await import('@/lib/services/offline-queue-service');
          enqueueOfflineMessage({
            userId: currentUserId,
            conversationId,
            participants: participantsList,
            content: trimmed,
            replyToMessageId: replyToMessageId || null,
            isSilent: Boolean(options?.isSilent),
            lastError: result.error,
          });
          setOptimisticMessages((prev) => prev.filter((m) => m.id !== tempId));
          setReplyingTo(null);
          return { success: true, queuedOffline: true };
        }
        setOptimisticMessages((prev) =>
          prev.map((m) =>
            m.id === tempId
              ? { ...m, status: 'error', error_message: result.error || 'Failed to send' }
              : m
          )
        );
        return { success: false, error: result.error || 'Failed to send message.' };
      }

      // Remove optimistic placeholder; onSnapshot delivers the persisted Firestore document
      setOptimisticMessages((prev) => prev.filter((m) => m.id !== tempId));
      setReplyingTo(null);
      return { success: true };
    },
    [
      conversationId,
      currentUserId,
      participantsList,
      currentUserProfile,
      setReplyingTo,
      clearTyping,
      disappearingTimerSeconds,
    ]
  );

  const editMessage = React.useCallback(
    async (
      messageId: string,
      newContent: string
    ): Promise<{ success: boolean; error?: string }> => {
      if (!conversationId || !currentUserId) {
        return { success: false, error: 'Unauthorized.' };
      }
      const trimmed = newContent.trim();
      if (!trimmed) {
        return { success: false, error: 'Message content cannot be empty.' };
      }

      const activeConvId = conversationId;
      const nowIso = new Date().toISOString();
      let previousContent: string | null = null;
      let previousEditedAt: string | null = null;

      // Instant 0ms optimistic update on rawMessages and close edit box immediately
      setThreadState((prev) => {
        if (prev.conversationId !== activeConvId) return prev;
        return {
          ...prev,
          rawMessages: prev.rawMessages.map((msg) => {
            if (msg.id !== messageId) return msg;
            previousContent = msg.content;
            previousEditedAt = msg.edited_at || null;
            return {
              ...msg,
              content: trimmed,
              edited_at: nowIso,
              updated_at: nowIso,
            };
          }),
        };
      });
      setEditingMessageId(null);
      touchUserPresenceActivity(currentUserId);

      if (typeof window !== 'undefined') {
        const latestMsg = allMessagesRef.current[allMessagesRef.current.length - 1];
        if (!latestMsg || latestMsg.id === messageId) {
          window.dispatchEvent(
            new CustomEvent('silica:conversation-snippet-update', {
              detail: {
                conversationId: activeConvId,
                lastMessage: {
                  id: messageId,
                  content: trimmed,
                  created_at: nowIso,
                  sender_id: currentUserId,
                  message_type: 'text',
                  is_read: false,
                },
              },
            })
          );
        }
      }

      const res = await serviceEditMessage(activeConvId, messageId, currentUserId, trimmed);
      if (!res.success) {
        // Revert optimistic edit if Firestore rejected the update
        setThreadState((prev) => {
          if (prev.conversationId !== activeConvId) return prev;
          return {
            ...prev,
            rawMessages: prev.rawMessages.map((msg) =>
              msg.id === messageId
                ? {
                    ...msg,
                    content: previousContent ?? msg.content,
                    edited_at: previousEditedAt,
                  }
                : msg
            ),
          };
        });
      }
      return res;
    },
    [conversationId, currentUserId, setEditingMessageId]
  );

  const deleteMessage = React.useCallback(
    async (messageId: string): Promise<{ success: boolean; error?: string }> => {
      if (!conversationId || !currentUserId) {
        return { success: false, error: 'Unauthorized.' };
      }
      const target = allMessagesRef.current.find((m) => m.id === messageId);
      const attachmentPaths = (target?.attachments || []).map((a) => a.storage_path);
      return serviceDeleteMessage(conversationId, messageId, currentUserId, attachmentPaths);
    },
    [conversationId, currentUserId]
  );

  const deleteMessageForMe = React.useCallback(
    async (messageId: string): Promise<{ success: boolean; error?: string }> => {
      if (!conversationId || !currentUserId) {
        return { success: false, error: 'Unauthorized.' };
      }
      const res = await serviceDeleteMessageForMe(conversationId, messageId, currentUserId);
      setHiddenRevision((n) => n + 1);
      return res;
    },
    [conversationId, currentUserId]
  );

  const toggleReaction = React.useCallback(
    async (
      messageId: string,
      emoji: string
    ): Promise<{ success: boolean; error?: string }> => {
      if (!conversationId || !currentUserId || !participantsList || participantsList.length === 0) {
        return { success: false, error: 'Unauthorized.' };
      }
      const res = await serviceToggleReaction(
        conversationId,
        messageId,
        currentUserId,
        participantsList,
        emoji
      );
      return { success: res.success, error: res.error };
    },
    [conversationId, currentUserId, participantsList]
  );

  const retryMessage = React.useCallback(
    async (clientId: string) => {
      const failed = optimisticMessagesRef.current.find(
        (m) => m.id === clientId || m.client_id === clientId
      );
      if (!failed || !conversationId || !currentUserId || !participantsList) return;

      setOptimisticMessages((prev) => prev.filter((m) => m.id !== failed.id));
      await sendMessage(
        failed.content,
        failed.reply_to_message_id,
        (failed.attachments || []).map((a) => ({
          storagePath: a.storage_path,
          fileName: a.file_name,
          mimeType: a.mime_type,
          fileSize: a.file_size,
        }))
      );
    },
    [conversationId, currentUserId, participantsList, sendMessage]
  );

  const loadOlderMessages = React.useCallback(async () => {
    if (!conversationId || !currentUserId || !hasMore || olderLoadingLockRef.current) {
      return 0;
    }

    if (serverPaginationModeRef.current === 'client') {
      const prevVisible = Math.min(allMessages.length, currentPageLimit);
      const nextLimit = currentPageLimit + PAGE_INCREMENT;
      setPageLimitState({ conversationId, limit: nextLimit });
      const nextVisible = Math.min(allMessages.length, nextLimit);
      return Math.max(0, nextVisible - prevVisible);
    }

    const cursorDoc = oldestCursorDocRef.current;
    if (!cursorDoc) {
      setOlderState((prev) =>
        prev.conversationId === conversationId ? { ...prev, hasMore: false } : prev
      );
      return 0;
    }

    const activeConvId = conversationId;
    olderLoadingLockRef.current = true;
    setOlderState((prev) => ({
      conversationId: activeConvId,
      mode: 'cursor',
      messages: prev.conversationId === activeConvId ? prev.messages : [],
      hasMore: prev.conversationId === activeConvId ? prev.hasMore : true,
      isLoadingMore: true,
    }));

    try {
      const olderQuery = query(
        collection(db, 'conversations', activeConvId, 'messages'),
        where('participants', 'array-contains', currentUserId),
        orderBy('createdAt', 'desc'),
        startAfter(cursorDoc),
        limit(PAGE_INCREMENT)
      );
      const snap = await getDocs(olderQuery);

      if (olderMessagesConvRef.current !== activeConvId) {
        return 0;
      }

      if (snap.docs.length === 0) {
        setOlderState((prev) => ({
          conversationId: activeConvId,
          mode: 'cursor',
          messages: prev.conversationId === activeConvId ? prev.messages : [],
          hasMore: false,
          isLoadingMore: false,
        }));
        return 0;
      }

      oldestCursorDocRef.current = snap.docs[snap.docs.length - 1] || cursorDoc;
      const emptyReactions = new Map<string, MessageReactionGroup[]>();
      const mappedOlder = snap.docs.map((docSnap) =>
        mapFirestoreMessageDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
          emptyReactions
        )
      );
      const decryptedOlder = await Promise.all(
        mappedOlder.map((m) =>
          isE2eePayload(m.content) || isE2eePayload(m.reply_to?.content)
            ? decryptExtendedMessage(m)
            : Promise.resolve(m)
        )
      );

      if (olderMessagesConvRef.current !== activeConvId) {
        return 0;
      }

      // Resolve signed media URLs in the background without blocking upward scroll reveal
      const olderAtts = decryptedOlder.flatMap((m) => m.attachments || []);
      if (olderAtts.length > 0) {
        void resolveAttachmentsSignedUrls(olderAtts, activeConvId).then((hydrated) => {
          if (olderMessagesConvRef.current !== activeConvId) return;
          const updates: Record<string, string> = {};
          hydrated.forEach((att) => {
            if (att.signedUrl) updates[att.storage_path] = att.signedUrl;
          });
          if (Object.keys(updates).length > 0) {
            setSignedUrlsByPath((prev) => ({ ...prev, ...updates }));
          }
        });
      }

      const nextHasMore = snap.docs.length >= PAGE_INCREMENT;
      setOlderState((prev) => {
        const existing = prev.conversationId === activeConvId ? prev.messages : [];
        const byId = new Map<string, ExtendedMessage>();
        for (const m of decryptedOlder) byId.set(m.id, m);
        for (const m of existing) byId.set(m.id, m);
        const merged = Array.from(byId.values()).sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
        );
        return {
          conversationId: activeConvId,
          mode: 'cursor',
          messages: merged,
          hasMore: nextHasMore,
          isLoadingMore: false,
        };
      });

      return decryptedOlder.length;
    } catch {
      setOlderState((prev) =>
        prev.conversationId === activeConvId
          ? { ...prev, isLoadingMore: false }
          : prev
      );
      return 0;
    } finally {
      olderLoadingLockRef.current = false;
    }
  }, [conversationId, currentUserId, hasMore, allMessages.length, currentPageLimit]);

  const ensureMessageLoaded = React.useCallback(
    (messageId: string): boolean => {
      if (!conversationId) return false;
      const idx = allMessages.findIndex((m) => m.id === messageId);
      if (idx === -1) return false;
      const neededFromEnd = allMessages.length - idx;
      if (neededFromEnd > currentPageLimit) {
        setPageLimitState({
          conversationId,
          limit: Math.min(allMessages.length, neededFromEnd + 15),
        });
      }
      return true;
    },
    [conversationId, allMessages, currentPageLimit]
  );

  const toggleStarMessage = React.useCallback(
    async (messageId: string): Promise<{ success: boolean; starred: boolean }> => {
      if (!conversationId || !currentUserId) {
        return { success: false, starred: false };
      }
      const target = allMessagesRef.current.find((m) => m.id === messageId);
      const currentlyStarred = Boolean(target?.is_starred);
      const res = await serviceToggleStarMessage(
        conversationId,
        messageId,
        currentUserId,
        currentlyStarred
      );
      setStarredRevision((n) => n + 1);
      return res;
    },
    [conversationId, currentUserId]
  );

  const clearChat = React.useCallback(async (): Promise<{
    success: boolean;
    clearedCount: number;
  }> => {
    if (!conversationId || !currentUserId) {
      return { success: false, clearedCount: 0 };
    }
    const allIds = allMessagesRef.current.map((m) => m.id);
    const res = await serviceClearConversationChat(conversationId, currentUserId, allIds);
    setOptimisticMessages((prev) => prev.filter((m) => m.conversation_id !== conversationId));
    setHiddenRevision((n) => n + 1);
    return res;
  }, [conversationId, currentUserId]);

  return {
    messages,
    allMessages,
    totalMessagesCount: allMessages.length,
    isLoading,
    isLoadingMore: activeIsLoadingMore,
    hasMore,
    error,
    migrationNeeded: false,
    replyingTo,
    setReplyingTo,
    editingMessageId,
    setEditingMessageId,
    otherParticipantLastReadAt,
    isOtherTyping,
    typingUserNames,
    typingUserProfiles,
    notifyTyping,
    clearTyping,
    markVisibleMessagesAsRead,
    loadOlderMessages,
    ensureMessageLoaded,
    sendMessage,
    editMessage,
    deleteMessage,
    deleteMessageForMe,
    toggleStarMessage,
    clearChat,
    toggleReaction,
    retryMessage,
  };
}
