/**
 * Story Service — Ephemeral 24-Hour Text, Photo & Video Stories (Up to 5:00 Min Video Duration)
 * Backed by Firebase Firestore (/stories/{storyId} & /stories/{storyId}/views/{viewerId})
 * and private Cloudflare R2 storage (story_{authorId}/{file}) with inline fallback.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '@/lib/firebase/client';
import { toIsoString as tsToIso } from '@/lib/services/user-service';
import { sanitizeSafeMediaUrl } from '@/lib/utils';
import {
  uploadAttachmentToStorage,
  cleanupOrphanedStorageFile,
  getCachedSignedAttachmentUrl,
  getSignedAttachmentUrl,
} from '@/lib/services/attachment-service';
import type {
  EphemeralStoryReactionPayload,
  StoryBackgroundStyle,
  StoryGroup,
  StoryItem,
  StoryViewerEntry,
} from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

/**
 * Maximum video story preview & playback duration: 5 minutes (300 seconds),
 * compared to WhatsApp's 1:30 (90 seconds) default limit.
 */
export const MAX_VIDEO_STORY_DURATION_SECONDS = 300;
const DEFAULT_STORY_DURATION_SECONDS = 6;
const STORY_REACTION_MESSAGE_PREFIX = '[STORY_REACTION]';

/**
 * Encodes an ephemeral story emoji reaction event for encrypted storage in the message database.
 */
export function buildEphemeralStoryReactionContent(
  payload: EphemeralStoryReactionPayload
): string {
  const safePayload: EphemeralStoryReactionPayload = {
    emoji: (payload.emoji || '❤️').slice(0, 16),
    storyId: (payload.storyId || '').slice(0, 128),
    storyAuthorId: (payload.storyAuthorId || '').slice(0, 128),
    mediaType:
      payload.mediaType === 'video'
        ? 'video'
        : payload.mediaType === 'image'
        ? 'image'
        : 'text',
    storyExcerpt: (payload.storyExcerpt || '').slice(0, 140),
    expiresAt:
      payload.expiresAt ||
      new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  };
  return `${STORY_REACTION_MESSAGE_PREFIX}${JSON.stringify(safePayload)}`;
}

/**
 * Decodes an ephemeral story reaction event stored in a message's content field
 * and checks whether its 24-hour story window has expired.
 */
export function parseEphemeralStoryReactionContent(
  content?: string | null
): { payload: EphemeralStoryReactionPayload; isExpired: boolean } | null {
  if (!content || !content.startsWith(STORY_REACTION_MESSAGE_PREFIX)) {
    return null;
  }
  try {
    const rawJson = content.slice(STORY_REACTION_MESSAGE_PREFIX.length);
    const parsed = JSON.parse(rawJson) as Partial<EphemeralStoryReactionPayload>;
    if (!parsed || typeof parsed.emoji !== 'string' || !parsed.storyId) {
      return null;
    }
    const expiresAt =
      typeof parsed.expiresAt === 'string' && parsed.expiresAt
        ? parsed.expiresAt
        : new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const expiresMs = Date.parse(expiresAt);
    const isExpired = Number.isFinite(expiresMs) && Date.now() > expiresMs;

    return {
      payload: {
        emoji: parsed.emoji,
        storyId: String(parsed.storyId),
        storyAuthorId: String(parsed.storyAuthorId || ''),
        mediaType:
          parsed.mediaType === 'video'
            ? 'video'
            : parsed.mediaType === 'image'
            ? 'image'
            : 'text',
        storyExcerpt: String(parsed.storyExcerpt || ''),
        expiresAt,
      },
      isExpired,
    };
  } catch {
    return null;
  }
}

export interface StoryBackgroundConfig {
  id: StoryBackgroundStyle;
  label: string;
  gradientClass: string;
  swatchClass: string;
  textClass: string;
}

export const STORY_BACKGROUNDS: StoryBackgroundConfig[] = [
  {
    id: 'lavender-dream',
    label: 'Lavender Dream',
    gradientClass: 'bg-gradient-to-br from-[#6D5CE7] via-[#9D7BF7] to-[#E2B4FA]',
    swatchClass: 'bg-gradient-to-br from-[#6D5CE7] to-[#E2B4FA]',
    textClass: 'text-white',
  },
  {
    id: 'obsidian-plum',
    label: 'Obsidian Plum',
    gradientClass: 'bg-gradient-to-br from-[#191727] via-[#342B58] to-[#56438C]',
    swatchClass: 'bg-gradient-to-br from-[#191727] to-[#56438C]',
    textClass: 'text-white',
  },
  {
    id: 'mint-aurora',
    label: 'Mint Aurora',
    gradientClass: 'bg-gradient-to-br from-[#134E4A] via-[#0F766E] to-[#A3E635]',
    swatchClass: 'bg-gradient-to-br from-[#0F766E] to-[#A3E635]',
    textClass: 'text-white',
  },
  {
    id: 'sunset-orchid',
    label: 'Sunset Orchid',
    gradientClass: 'bg-gradient-to-br from-[#9D174D] via-[#C026D3] to-[#F59E0B]',
    swatchClass: 'bg-gradient-to-br from-[#C026D3] to-[#F59E0B]',
    textClass: 'text-white',
  },
  {
    id: 'midnight-indigo',
    label: 'Midnight Indigo',
    gradientClass: 'bg-gradient-to-br from-[#0F172A] via-[#1E3A8A] to-[#6366F1]',
    swatchClass: 'bg-gradient-to-br from-[#0F172A] to-[#6366F1]',
    textClass: 'text-white',
  },
  {
    id: 'emerald-velvet',
    label: 'Emerald Velvet',
    gradientClass: 'bg-gradient-to-br from-[#064E3B] via-[#047857] to-[#34D399]',
    swatchClass: 'bg-gradient-to-br from-[#064E3B] to-[#34D399]',
    textClass: 'text-white',
  },
];

export function getStoryBackground(style: StoryBackgroundStyle): StoryBackgroundConfig {
  return STORY_BACKGROUNDS.find((b) => b.id === style) || STORY_BACKGROUNDS[0];
}

const VIEWED_STORAGE_KEY = 'whisper_viewed_story_ids_v1';
// In-memory cache of checked story IDs for the current session to prevent N+1 Firestore receipt queries
const checkedReceiptCache = new Map<string, boolean>();

function readLocallyViewedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(VIEWED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
    return new Set();
  } catch {
    return new Set();
  }
}

function saveLocallyViewedId(storyId: string): void {
  checkedReceiptCache.set(storyId, true);
  if (typeof window === 'undefined') return;
  try {
    const set = readLocallyViewedIds();
    set.add(storyId);
    const trimmed = Array.from(set).slice(-250);
    window.localStorage.setItem(VIEWED_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Non-fatal
  }
}

function buildStoryId(uid: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `st_${uid.slice(0, 10)}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
}

function normalizeUsername(username?: string | null): string {
  const clean = (username || 'silica_user')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '_')
    .slice(0, 30);
  return clean.length >= 3 ? clean : `${clean}_usr`.slice(0, 30);
}

function sanitizeAvatarUrl(avatarUrl?: string | null): string {
  const safe = sanitizeSafeMediaUrl(avatarUrl);
  if (!safe) return '';
  return safe.length <= 145000 ? safe : '';
}

/**
 * Publishes a 24-hour text story with a curated gradient backdrop.
 */
export async function createTextStory(params: {
  author: UserProfile;
  textContent: string;
  backgroundStyle: StoryBackgroundStyle;
}): Promise<{ storyId: string | null; error?: string }> {
  const trimmed = params.textContent.trim().slice(0, 400);
  if (!trimmed) {
    return { storyId: null, error: 'Write something to share on your story.' };
  }

  const storyId = buildStoryId(params.author.id);
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);

  try {
    await setDoc(doc(db, 'stories', storyId), {
      authorId: params.author.id,
      authorName: (params.author.display_name || 'Silica User').slice(0, 80),
      authorUsername: normalizeUsername(params.author.username),
      authorAvatarUrl: sanitizeAvatarUrl(params.author.avatar_url),
      mediaType: 'text',
      textContent: trimmed,
      backgroundStyle: params.backgroundStyle,
      storagePath: '',
      durationSeconds: DEFAULT_STORY_DURATION_SECONDS,
      isActive: true,
      createdAt: serverTimestamp(),
      expiresAt,
    });
    return { storyId };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to publish story.';
    return { storyId: null, error: msg };
  }
}

/**
 * Publishes a 24-hour photo or video story (up to 5:00 minutes / 300 seconds for video)
 * backed by private Cloudflare R2 storage (with automatic inline fallback for compact files).
 */
export async function createMediaStory(params: {
  author: UserProfile;
  file: File;
  mediaType?: 'image' | 'video';
  durationSeconds?: number;
  caption?: string;
  backgroundStyle?: StoryBackgroundStyle;
  onProgress?: (percent: number) => void;
}): Promise<{ storyId: string | null; error?: string }> {
  const isVideo =
    params.mediaType === 'video' || params.file.type.toLowerCase().startsWith('video/');
  const isImage =
    params.mediaType === 'image' || params.file.type.toLowerCase().startsWith('image/');

  if (!isVideo && !isImage) {
    return {
      storyId: null,
      error: 'Only image or video files are supported for media stories.',
    };
  }

  const clampedDuration = isVideo
    ? Math.min(
        MAX_VIDEO_STORY_DURATION_SECONDS,
        Math.max(1, Math.round(params.durationSeconds || 15))
      )
    : DEFAULT_STORY_DURATION_SECONDS;

  if (
    isVideo &&
    params.durationSeconds &&
    params.durationSeconds > MAX_VIDEO_STORY_DURATION_SECONDS + 0.5
  ) {
    return {
      storyId: null,
      error: 'Video story exceeds the 5:00 minute (300s) maximum duration.',
    };
  }

  const scopeId = `story_${params.author.id}`;
  const uploadRes = await uploadAttachmentToStorage(
    scopeId,
    params.file,
    params.onProgress,
    { skipClientEncryption: true }
  );
  if (uploadRes.error || !uploadRes.payload) {
    return {
      storyId: null,
      error:
        uploadRes.error ||
        `Failed to upload story ${isVideo ? 'video' : 'photo'}.`,
    };
  }

  const storyId = buildStoryId(params.author.id);
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  const caption = (params.caption || '').trim().slice(0, 400);

  const storyDocPayload: Record<string, unknown> = {
    authorId: params.author.id,
    authorName: (params.author.display_name || 'Silica User').slice(0, 80),
    authorUsername: normalizeUsername(params.author.username),
    authorAvatarUrl: sanitizeAvatarUrl(params.author.avatar_url),
    mediaType: isVideo ? 'video' : 'image',
    textContent: caption,
    backgroundStyle: params.backgroundStyle || 'obsidian-plum',
    storagePath: uploadRes.payload.storagePath,
    durationSeconds: clampedDuration,
    isActive: true,
    createdAt: serverTimestamp(),
    expiresAt,
  };

  if (
    uploadRes.payload.isEncrypted &&
    uploadRes.payload.encryptedFileKey &&
    uploadRes.payload.fileIv
  ) {
    storyDocPayload.isEncrypted = true;
    storyDocPayload.encryptedFileKey = uploadRes.payload.encryptedFileKey;
    storyDocPayload.fileIv = uploadRes.payload.fileIv;
  }

  if (
    uploadRes.payload.inlineData &&
    uploadRes.payload.inlineData.length <= 840000
  ) {
    storyDocPayload.inlineData = uploadRes.payload.inlineData;
  }

  try {
    await setDoc(doc(db, 'stories', storyId), storyDocPayload);
    return { storyId };
  } catch (err: unknown) {
    if (!uploadRes.payload.inlineData) {
      await cleanupOrphanedStorageFile(uploadRes.payload.storagePath);
    }
    const msg =
      err instanceof Error
        ? err.message
        : `Failed to publish ${isVideo ? 'video' : 'photo'} story.`;
    return { storyId: null, error: msg };
  }
}

/**
 * Deletes an active story owned by the current user and cleans up any R2 media.
 */
export async function deleteStory(
  storyId: string,
  storagePath?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    await deleteDoc(doc(db, 'stories', storyId));
    if (storagePath) {
      await cleanupOrphanedStorageFile(storagePath);
    }
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete story.';
    return { success: false, error: msg };
  }
}

/**
 * Records that the current user viewed a story (idempotent).
 */
export async function recordStoryView(params: {
  storyId: string;
  storyAuthorId: string;
  viewer: UserProfile;
}): Promise<void> {
  const alreadyViewedLocally = readLocallyViewedIds().has(params.storyId);
  saveLocallyViewedId(params.storyId);
  if (params.viewer.id === params.storyAuthorId || alreadyViewedLocally) return;

  const viewRef = doc(db, 'stories', params.storyId, 'views', params.viewer.id);
  try {
    const existing = await getDoc(viewRef);
    if (existing.exists()) return;

    await setDoc(viewRef, {
      storyId: params.storyId,
      storyAuthorId: params.storyAuthorId,
      viewerId: params.viewer.id,
      viewerName: (params.viewer.display_name || 'Silica User').slice(0, 80),
      viewerAvatarUrl: sanitizeAvatarUrl(params.viewer.avatar_url),
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal receipt write
  }
}

/**
 * Records a viewer's quick emoji reaction on a story receipt (/stories/{storyId}/views/{viewerId}).
 */
export async function recordStoryReaction(params: {
  storyId: string;
  storyAuthorId: string;
  viewer: UserProfile;
  emoji: string;
}): Promise<void> {
  if (params.viewer.id === params.storyAuthorId) return;
  saveLocallyViewedId(params.storyId);

  const viewRef = doc(db, 'stories', params.storyId, 'views', params.viewer.id);
  try {
    await setDoc(viewRef, {
      storyId: params.storyId,
      storyAuthorId: params.storyAuthorId,
      viewerId: params.viewer.id,
      viewerName: (params.viewer.display_name || 'Silica User').slice(0, 80),
      viewerAvatarUrl: sanitizeAvatarUrl(params.viewer.avatar_url),
      reactionEmoji: params.emoji.slice(0, 16),
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal reaction receipt write
  }
}

function mapStoryViewerDoc(
  docId: string,
  data: Record<string, unknown>
): StoryViewerEntry {
  return {
    viewer_id: String(data.viewerId || docId),
    viewer_name: String(data.viewerName || 'Silica User'),
    viewer_avatar_url: String(data.viewerAvatarUrl || ''),
    viewed_at: tsToIso(data.viewedAt),
    reaction_emoji:
      typeof data.reactionEmoji === 'string' && data.reactionEmoji
        ? data.reactionEmoji
        : null,
  };
}

/**
 * Fetches all viewer receipts (and their emoji reactions) for a story authored by the current user.
 */
export async function fetchStoryViewers(
  storyId: string,
  storyAuthorId: string
): Promise<StoryViewerEntry[]> {
  try {
    const q = query(
      collection(db, 'stories', storyId, 'views'),
      where('storyAuthorId', '==', storyAuthorId)
    );
    const snap = await getDocs(q);
    const viewers: StoryViewerEntry[] = snap.docs.map((d) =>
      mapStoryViewerDoc(d.id, d.data() as Record<string, unknown>)
    );
    viewers.sort(
      (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime()
    );
    return viewers;
  } catch {
    return [];
  }
}

/**
 * Real-time subscription to viewer receipts & view counts for an author's active story.
 */
export function subscribeStoryViewers(
  storyId: string,
  storyAuthorId: string,
  onUpdate: (viewers: StoryViewerEntry[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'stories', storyId, 'views'),
    where('storyAuthorId', '==', storyAuthorId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const viewers: StoryViewerEntry[] = snap.docs.map((d) =>
        mapStoryViewerDoc(d.id, d.data() as Record<string, unknown>)
      );
      viewers.sort(
        (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime()
      );
      onUpdate(viewers);
    },
    () => {
      // Ignore transient listener error
    }
  );
}

const autoPurgedStoryIds = new Set<string>();
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

/**
 * Subscribes in real time to all active (unexpired) 24-hour stories, automatically purges
 * any expired (>24h) stories from Firestore & Cloudflare R2 for all users (including Admin
 * and legacy stories created before this rule), and groups active stories by author.
 */
export function subscribeActiveStories(
  currentUserId: string,
  onData: (groups: StoryGroup[]) => void,
  onError?: (errorMessage: string) => void
): Unsubscribe {
  const q = query(collection(db, 'stories'), where('isActive', '==', true));

  return onSnapshot(
    q,
    async (snapshot) => {
      const nowMs = Date.now();
      const locallyViewed = readLocallyViewedIds();
      const expiredDocsToPurge: Array<{ id: string; storagePath: string }> = [];

      const rawItems = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          const createdAtIso = tsToIso(data.createdAt);
          const createdAtMs = new Date(createdAtIso).getTime();
          const hasExplicitExpiresAt = Boolean(data.expiresAt);
          const expiresAtIso = hasExplicitExpiresAt
            ? tsToIso(data.expiresAt)
            : new Date(
                (Number.isFinite(createdAtMs) ? createdAtMs : nowMs) + TWENTY_FOUR_HOURS_MS
              ).toISOString();
          const rawExpiresMs = new Date(expiresAtIso).getTime();
          // Enforce strict 24-hour max lifespan for ALL stories (including Admin & legacy stories)
          const maxAllowedExpiresMs = Number.isFinite(createdAtMs)
            ? createdAtMs + TWENTY_FOUR_HOURS_MS
            : rawExpiresMs;
          const expiresMs = Number.isFinite(rawExpiresMs)
            ? Math.min(rawExpiresMs, maxAllowedExpiresMs)
            : maxAllowedExpiresMs;

          const storagePath = String(data.storagePath || '');

          if (
            (Number.isNaN(expiresMs) ||
              expiresMs <= nowMs ||
              (Number.isFinite(createdAtMs) && createdAtMs + TWENTY_FOUR_HOURS_MS <= nowMs)) &&
            !autoPurgedStoryIds.has(docSnap.id)
          ) {
            autoPurgedStoryIds.add(docSnap.id);
            expiredDocsToPurge.push({ id: docSnap.id, storagePath });
          }

          const rawMediaType = String(data.mediaType || 'text');
          const mediaType: 'text' | 'image' | 'video' =
            rawMediaType === 'video'
              ? 'video'
              : rawMediaType === 'image'
              ? 'image'
              : 'text';
          const rawDuration = Number(data.durationSeconds);
          const durationSeconds =
            Number.isFinite(rawDuration) && rawDuration > 0
              ? Math.min(MAX_VIDEO_STORY_DURATION_SECONDS, rawDuration)
              : mediaType === 'video'
              ? 30
              : DEFAULT_STORY_DURATION_SECONDS;

          const authorId = String(data.authorId || '');
          const isViewedLocalOrCached =
            authorId === currentUserId ||
            locallyViewed.has(docSnap.id) ||
            checkedReceiptCache.get(docSnap.id) === true;

          return {
            id: docSnap.id,
            author_id: authorId,
            author_name: String(data.authorName || 'Silica User'),
            author_username: String(data.authorUsername || 'user'),
            author_avatar_url: String(data.authorAvatarUrl || ''),
            media_type: mediaType,
            text_content: String(data.textContent || ''),
            background_style: (data.backgroundStyle || 'lavender-dream') as StoryBackgroundStyle,
            storage_path: storagePath,
            inline_data: typeof data.inlineData === 'string' ? data.inlineData : null,
            encrypted_file_key:
              typeof data.encryptedFileKey === 'string' ? data.encryptedFileKey : null,
            file_iv: typeof data.fileIv === 'string' ? data.fileIv : null,
            is_encrypted: Boolean(data.isEncrypted && data.encryptedFileKey && data.fileIv),
            duration_seconds: durationSeconds,
            signed_url: null as string | null,
            created_at: createdAtIso,
            expires_at: new Date(expiresMs).toISOString(),
            expiresMs,
            has_viewed: isViewedLocalOrCached,
          };
        })
        .filter((item) => !Number.isNaN(item.expiresMs) && item.expiresMs > nowMs);

      // Automatically purge expired (>24h) stories from Firestore & Cloudflare R2 in background
      if (expiredDocsToPurge.length > 0) {
        void Promise.allSettled(
          expiredDocsToPurge.map(async (expired) => {
            try {
              await deleteDoc(doc(db, 'stories', expired.id));
            } catch {
              // Ignore if another client deleted concurrently
            }
            if (expired.storagePath) {
              try {
                await cleanupOrphanedStorageFile(expired.storagePath);
              } catch {
                // Non-fatal R2 cleanup
              }
            }
          })
        );
      }

      const buildStoryGroups = (items: StoryItem[]): StoryGroup[] => {
        const byAuthor = new Map<string, StoryGroup>();
        items.forEach((story) => {
          const existing = byAuthor.get(story.author_id);
          if (!existing) {
            byAuthor.set(story.author_id, {
              author_id: story.author_id,
              author_name: story.author_name,
              author_username: story.author_username,
              author_avatar_url: story.author_avatar_url,
              stories: [story],
              has_unseen: !story.has_viewed,
              latest_at: story.created_at,
              total_views: story.view_count ?? 0,
            });
          } else {
            existing.stories.push(story);
            if (!story.has_viewed) existing.has_unseen = true;
            existing.total_views = (existing.total_views || 0) + (story.view_count ?? 0);
            if (
              new Date(story.created_at).getTime() > new Date(existing.latest_at).getTime()
            ) {
              existing.latest_at = story.created_at;
            }
          }
        });

        const groups = Array.from(byAuthor.values()).map((group) => ({
          ...group,
          stories: [...group.stories].sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          ),
        }));

        groups.sort((a, b) => {
          if (a.author_id === currentUserId) return -1;
          if (b.author_id === currentUserId) return 1;
          if (a.has_unseen !== b.has_unseen) return a.has_unseen ? -1 : 1;
          return new Date(b.latest_at).getTime() - new Date(a.latest_at).getTime();
        });

        return groups;
      };

      // Emit instant 0ms story groups using inline_data or cached R2 signed URLs
      const initialItems: StoryItem[] = rawItems.map((item) => ({
        id: item.id,
        author_id: item.author_id,
        author_name: item.author_name,
        author_username: item.author_username,
        author_avatar_url: item.author_avatar_url,
        media_type: item.media_type,
        text_content: item.text_content,
        background_style: item.background_style,
        storage_path: item.storage_path,
        inline_data: item.inline_data,
        encrypted_file_key: item.encrypted_file_key,
        file_iv: item.file_iv,
        is_encrypted: item.is_encrypted,
        duration_seconds: item.duration_seconds,
        view_count: undefined,
        signed_url:
          item.inline_data ||
          (item.storage_path ? getCachedSignedAttachmentUrl(item.storage_path) : null),
        created_at: item.created_at,
        expires_at: item.expires_at,
        has_viewed: item.has_viewed,
      }));

      onData(buildStoryGroups(initialItems));

      // Background hydration for uncached R2 URLs, own viewer counts, and first-time view receipt checks
      const needsBackgroundHydration = initialItems.some(
        (item) =>
          (!item.signed_url &&
            (item.media_type === 'image' || item.media_type === 'video') &&
            Boolean(item.storage_path)) ||
          item.author_id === currentUserId ||
          (!item.has_viewed && !checkedReceiptCache.has(item.id))
      );

      if (!needsBackgroundHydration) return;

      let anyHydratedChange = false;
      const hydratedItems: StoryItem[] = await Promise.all(
        initialItems.map(async (item) => {
          let signedUrl: string | null = item.signed_url || null;
          if (
            !signedUrl &&
            (item.media_type === 'image' || item.media_type === 'video') &&
            item.storage_path
          ) {
            signedUrl = await getSignedAttachmentUrl(item.storage_path, {
              encryptedFileKey: item.encrypted_file_key,
              fileIv: item.file_iv,
              isEncrypted: item.is_encrypted,
              mimeType: item.media_type === 'video' ? 'video/mp4' : 'image/jpeg',
              scopeId: `story_${item.author_id}`,
            });
            if (signedUrl) anyHydratedChange = true;
          }

          let viewCount: number | undefined = item.view_count;
          let hasViewed = item.has_viewed;

          if (item.author_id === currentUserId) {
            const ownViewers = await fetchStoryViewers(item.id, currentUserId);
            viewCount = ownViewers.length;
            anyHydratedChange = true;
          } else if (!hasViewed && !checkedReceiptCache.has(item.id)) {
            try {
              const viewSnap = await getDoc(
                doc(db, 'stories', item.id, 'views', currentUserId)
              );
              const exists = viewSnap.exists();
              checkedReceiptCache.set(item.id, exists);
              if (exists) {
                hasViewed = true;
                anyHydratedChange = true;
                saveLocallyViewedId(item.id);
              }
            } catch {
              // Keep local state
            }
          }

          return {
            ...item,
            view_count: viewCount,
            signed_url: signedUrl,
            has_viewed: hasViewed,
          };
        })
      );

      if (anyHydratedChange) {
        onData(buildStoryGroups(hydratedItems));
      }
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, 'stories');
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped.message : err.message);
      }
    }
  );
}

/**
 * Formats seconds as MM:SS (e.g., 300 -> "05:00", 90 -> "01:30").
 */
export function formatStoryDurationBadge(seconds?: number): string {
  const total = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Formats relative time for story headers ("Just now", "12m ago", "3h ago").
 */
export function formatStoryRelativeTime(isoDate: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ago`;
}

