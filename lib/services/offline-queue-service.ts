'use client';

export interface QueuedOfflineMessage {
  id: string;
  userId: string;
  conversationId: string;
  participants: string[];
  content: string;
  replyToMessageId?: string | null;
  isSilent?: boolean;
  createdAt: number;
  retries: number;
  lastError?: string;
}

const STORAGE_PREFIX = 'silica_offline_queue_v1_';
const MAX_QUEUED_PER_USER = 50;
const listeners = new Set<() => void>();

function getStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function emitChange(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeOfflineQueue(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getOfflineQueue(userId?: string | null): QueuedOfflineMessage[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is QueuedOfflineMessage =>
        Boolean(item) &&
        typeof item.id === 'string' &&
        typeof item.conversationId === 'string' &&
        typeof item.content === 'string' &&
        Array.isArray(item.participants)
    );
  } catch {
    return [];
  }
}

function saveOfflineQueue(userId: string, items: QueuedOfflineMessage[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(items.slice(0, MAX_QUEUED_PER_USER))
    );
  } catch {
    // Ignore storage quota errors
  }
  emitChange();
}

export function enqueueOfflineMessage(params: {
  userId: string;
  conversationId: string;
  participants: string[];
  content: string;
  replyToMessageId?: string | null;
  isSilent?: boolean;
  lastError?: string;
}): QueuedOfflineMessage | null {
  const trimmed = params.content.trim();
  if (!params.userId || !params.conversationId || !trimmed) return null;

  const entry: QueuedOfflineMessage = {
    id: `offq_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    userId: params.userId,
    conversationId: params.conversationId,
    participants: Array.from(new Set(params.participants.filter(Boolean))),
    content: trimmed,
    replyToMessageId: params.replyToMessageId || null,
    isSilent: Boolean(params.isSilent),
    createdAt: Date.now(),
    retries: 0,
    lastError: params.lastError,
  };

  const current = getOfflineQueue(params.userId);
  saveOfflineQueue(params.userId, [...current, entry]);
  return entry;
}

export function removeOfflineMessage(userId: string, queueId: string): void {
  if (!userId || !queueId) return;
  const next = getOfflineQueue(userId).filter((item) => item.id !== queueId);
  saveOfflineQueue(userId, next);
}

export function incrementOfflineRetry(
  userId: string,
  queueId: string,
  lastError?: string
): void {
  if (!userId || !queueId) return;
  const next = getOfflineQueue(userId).map((item) =>
    item.id === queueId
      ? { ...item, retries: item.retries + 1, lastError }
      : item
  );
  saveOfflineQueue(userId, next);
}
