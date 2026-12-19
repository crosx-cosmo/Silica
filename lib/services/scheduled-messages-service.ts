'use client';

export interface ScheduledMessageItem {
  id: string;
  userId: string;
  conversationId: string;
  conversationTitle?: string;
  participants: string[];
  content: string;
  replyToMessageId?: string | null;
  isSilent: boolean;
  sendAt: number; // Epoch ms
  createdAt: number;
}

const STORAGE_PREFIX = 'silica_scheduled_msgs_v1_';
const MAX_SCHEDULED_PER_USER = 40;
const listeners = new Set<() => void>();

function getStorageKey(userId: string): string {
  return `${STORAGE_PREFIX}${userId}`;
}

function emitChange(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeScheduledMessages(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getScheduledMessages(userId?: string | null): ScheduledMessageItem[] {
  if (typeof window === 'undefined' || !userId) return [];
  try {
    const raw = window.localStorage.getItem(getStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ScheduledMessageItem =>
          Boolean(item) &&
          typeof item.id === 'string' &&
          typeof item.conversationId === 'string' &&
          typeof item.content === 'string' &&
          typeof item.sendAt === 'number' &&
          Array.isArray(item.participants)
      )
      .sort((a, b) => a.sendAt - b.sendAt);
  } catch {
    return [];
  }
}

function saveScheduledMessages(userId: string, items: ScheduledMessageItem[]): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(
      getStorageKey(userId),
      JSON.stringify(items.slice(0, MAX_SCHEDULED_PER_USER))
    );
  } catch {
    // Ignore quota errors
  }
  emitChange();
}

export function scheduleMessageLocal(params: {
  userId: string;
  conversationId: string;
  conversationTitle?: string;
  participants: string[];
  content: string;
  replyToMessageId?: string | null;
  isSilent?: boolean;
  sendAt: number;
}): ScheduledMessageItem | null {
  const trimmed = params.content.trim();
  if (!params.userId || !params.conversationId || !trimmed) return null;
  const safeSendAt = Math.max(Date.now() + 5_000, params.sendAt);

  const entry: ScheduledMessageItem = {
    id: `sched_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    userId: params.userId,
    conversationId: params.conversationId,
    conversationTitle: params.conversationTitle,
    participants: Array.from(new Set(params.participants.filter(Boolean))),
    content: trimmed,
    replyToMessageId: params.replyToMessageId || null,
    isSilent: params.isSilent !== false,
    sendAt: safeSendAt,
    createdAt: Date.now(),
  };

  const current = getScheduledMessages(params.userId);
  saveScheduledMessages(params.userId, [...current, entry]);
  return entry;
}

export function cancelScheduledMessage(userId: string, scheduledId: string): void {
  if (!userId || !scheduledId) return;
  const next = getScheduledMessages(userId).filter((item) => item.id !== scheduledId);
  saveScheduledMessages(userId, next);
}

export function getDueScheduledMessages(userId: string, nowMs = Date.now()): ScheduledMessageItem[] {
  return getScheduledMessages(userId).filter((item) => item.sendAt <= nowMs);
}
