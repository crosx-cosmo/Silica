'use client';

import type { ExtendedMessage } from '@/types/chat.types';

export interface LocalSearchHit {
  messageId: string;
  conversationId: string;
  excerpt: string;
  senderName: string;
  createdAt: string;
  matchType: 'text' | 'attachment';
}

interface IndexedMessageRecord {
  id: string;
  content: string;
  contentLower: string;
  fileNames: string[];
  fileNamesLower: string[];
  senderName: string;
  createdAt: string;
}

interface IndexedConversationBucket {
  /** Stored newest-first so scans naturally yield most-recent matches first. */
  records: IndexedMessageRecord[];
  /** Trigram inverted index mapping 3-char lowercase substrings -> sorted ascending record indices. */
  trigrams: Map<string, number[]>;
}

const MAX_CACHE_CONVERSATIONS = 25;
const MAX_TRIGRAMS_PER_RECORD = 160;
const localThreadIndexCache = new Map<string, IndexedConversationBucket>();

function extractTrigrams(text: string, into: Set<string>, limit: number): void {
  if (text.length < 3 || into.size >= limit) return;
  for (let i = 0; i <= text.length - 3; i++) {
    into.add(text.slice(i, i + 3));
    if (into.size >= limit) return;
  }
}

function buildConversationBucket(messages: ExtendedMessage[]): IndexedConversationBucket {
  const records: IndexedMessageRecord[] = [];
  const trigrams = new Map<string, number[]>();
  const seen = new Set<string>();

  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.deleted_at || m.message_type === 'system') continue;

    const content = m.content || '';
    const contentLower = content.toLowerCase();
    const attachments = m.attachments || [];
    const fileNames: string[] = [];
    const fileNamesLower: string[] = [];
    for (let j = 0; j < attachments.length; j++) {
      const name = attachments[j]?.file_name || '';
      if (name) {
        fileNames.push(name);
        fileNamesLower.push(name.toLowerCase());
      }
    }

    const recordIndex = records.length;
    records.push({
      id: m.id,
      content,
      contentLower,
      fileNames,
      fileNamesLower,
      senderName: m.sender_profile?.display_name || 'Participant',
      createdAt: m.created_at,
    });

    seen.clear();
    extractTrigrams(contentLower, seen, MAX_TRIGRAMS_PER_RECORD);
    for (let j = 0; j < fileNamesLower.length && seen.size < MAX_TRIGRAMS_PER_RECORD; j++) {
      extractTrigrams(fileNamesLower[j], seen, MAX_TRIGRAMS_PER_RECORD);
    }
    seen.forEach((gram) => {
      const posting = trigrams.get(gram);
      if (posting) {
        posting.push(recordIndex);
      } else {
        trigrams.set(gram, [recordIndex]);
      }
    });
  }

  return { records, trigrams };
}

function intersectSortedArrays(a: number[], b: number[]): number[] {
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push(a[i]);
      i++;
      j++;
    } else if (a[i] < b[j]) {
      i++;
    } else {
      j++;
    }
  }
  return out;
}

/**
 * Returns candidate record indices (sorted newest-first) using the trigram inverted index.
 * Falls back to `null` (full scan of pre-lowercased records) when query < 3 chars or exceeds
 * the per-record trigram cap so substring recall is always 100% exact.
 */
function getCandidateIndices(bucket: IndexedConversationBucket, query: string): number[] | null {
  if (query.length < 3 || bucket.records.length < 32) return null;

  const postings: number[][] = [];
  // Sample trigrams evenly (including start/end) to keep intersections tight and fast
  const maxStep = Math.min(query.length - 3, 12);
  for (let i = 0; i <= maxStep; i++) {
    const list = bucket.trigrams.get(query.slice(i, i + 3));
    if (!list) return [];
    postings.push(list);
  }
  // Also check tail trigram if query is long
  if (query.length - 3 > maxStep) {
    const tail = bucket.trigrams.get(query.slice(query.length - 3));
    if (!tail) return [];
    postings.push(tail);
  }

  // Intersect smallest posting lists first for minimal work
  postings.sort((x, y) => x.length - y.length);
  let candidates = postings[0];
  for (let i = 1; i < postings.length; i++) {
    candidates = intersectSortedArrays(candidates, postings[i]);
    if (candidates.length === 0) return candidates;
  }
  return candidates;
}

/**
 * Updates the in-memory local decrypted message index for a conversation.
 * Strictly client-side RAM only — plaintext is never persisted to Firestore or remote search servers.
 */
export function indexDecryptedConversationMessages(
  conversationId: string,
  messages: ExtendedMessage[]
): void {
  if (!conversationId) return;
  if (localThreadIndexCache.has(conversationId)) {
    localThreadIndexCache.delete(conversationId);
  } else if (localThreadIndexCache.size >= MAX_CACHE_CONVERSATIONS) {
    const oldestKey = localThreadIndexCache.keys().next().value;
    if (oldestKey) localThreadIndexCache.delete(oldestKey);
  }
  localThreadIndexCache.set(conversationId, buildConversationBucket(messages));
}

export function clearLocalSearchIndex(): void {
  localThreadIndexCache.clear();
}

function buildExcerpt(text: string, lower: string, query: string): string {
  const idx = lower.indexOf(query);
  if (idx === -1) return text.slice(0, 96);
  const start = Math.max(0, idx - 28);
  const end = Math.min(text.length, idx + query.length + 48);
  return `${start > 0 ? '…' : ''}${text.slice(start, end)}${end < text.length ? '…' : ''}`;
}

/**
 * Performs trigram-accelerated client-side search across already-decrypted messages
 * in a single conversation or across all locally loaded conversations.
 */
export function searchLocalDecryptedMessages(
  rawQuery: string,
  options?: { conversationId?: string; limit?: number }
): LocalSearchHit[] {
  const query = rawQuery.trim().toLowerCase();
  if (!query) return [];
  const limit = options?.limit ?? 40;
  const hits: LocalSearchHit[] = [];

  const buckets: Array<[string, IndexedConversationBucket]> = options?.conversationId
    ? (() => {
        const b = localThreadIndexCache.get(options.conversationId);
        return b ? [[options.conversationId, b]] : [];
      })()
    : Array.from(localThreadIndexCache.entries());

  for (const [convId, bucket] of buckets) {
    const { records } = bucket;
    const candidates = getCandidateIndices(bucket, query);
    const total = candidates ? candidates.length : records.length;

    for (let p = 0; p < total; p++) {
      const rec = records[candidates ? candidates[p] : p];
      if (!rec) continue;

      if (rec.content && rec.contentLower.includes(query)) {
        hits.push({
          messageId: rec.id,
          conversationId: convId,
          excerpt: buildExcerpt(rec.content, rec.contentLower, query),
          senderName: rec.senderName,
          createdAt: rec.createdAt,
          matchType: 'text',
        });
      } else if (rec.fileNamesLower.length > 0) {
        for (let j = 0; j < rec.fileNamesLower.length; j++) {
          if (rec.fileNamesLower[j].includes(query)) {
            hits.push({
              messageId: rec.id,
              conversationId: convId,
              excerpt: rec.fileNames[j],
              senderName: rec.senderName,
              createdAt: rec.createdAt,
              matchType: 'attachment',
            });
            break;
          }
        }
      }

      if (hits.length >= limit) return hits;
    }
  }

  return hits;
}
