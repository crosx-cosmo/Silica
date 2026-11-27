/**
 * Story Service — Ephemeral 24-Hour Text & Photo Stories
 * Backed by Firebase Firestore (/stories/{storyId} & /stories/{storyId}/views/{viewerId})
 * and private Cloudflare R2 storage (story_{authorId}/{file}).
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
import {
  uploadAttachmentToStorage,
  cleanupOrphanedStorageFile,
  getSignedAttachmentUrl,
} from '@/lib/services/attachment-service';
import type {
  StoryBackgroundStyle,
  StoryGroup,
  StoryItem,
  StoryViewerEntry,
} from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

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
  if (typeof window === 'undefined') return;
  try {
    const set = readLocallyViewedIds();
    set.add(storyId);
    const trimmed = Array.from(set).slice(-200);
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
  const clean = (username || 'whisper_user')
    .toLowerCase()
    .replace(/[^a-z0-9_.]/g, '_')
    .slice(0, 30);
  return clean.length >= 3 ? clean : `${clean}_usr`.slice(0, 30);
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
      authorAvatarUrl: (params.author.avatar_url || '').slice(0, 1000),
      mediaType: 'text',
      textContent: trimmed,
      backgroundStyle: params.backgroundStyle,
      storagePath: '',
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
 * Publishes a 24-hour photo story backed by private Cloudflare R2 storage.
 */
export async function createImageStory(params: {
  author: UserProfile;
  file: File;
  caption?: string;
  backgroundStyle?: StoryBackgroundStyle;
  onProgress?: (percent: number) => void;
}): Promise<{ storyId: string | null; error?: string }> {
  if (!params.file.type.startsWith('image/')) {
    return { storyId: null, error: 'Only image files are supported for photo stories.' };
  }

  const scopeId = `story_${params.author.id}`;
  const uploadRes = await uploadAttachmentToStorage(scopeId, params.file, params.onProgress);
  if (uploadRes.error || !uploadRes.payload) {
    return { storyId: null, error: uploadRes.error || 'Failed to upload story photo.' };
  }

  const storyId = buildStoryId(params.author.id);
  const expiresAt = Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000);
  const caption = (params.caption || '').trim().slice(0, 400);

  try {
    await setDoc(doc(db, 'stories', storyId), {
      authorId: params.author.id,
      authorName: (params.author.display_name || 'Silica User').slice(0, 80),
      authorUsername: normalizeUsername(params.author.username),
      authorAvatarUrl: (params.author.avatar_url || '').slice(0, 1000),
      mediaType: 'image',
      textContent: caption,
      backgroundStyle: params.backgroundStyle || 'obsidian-plum',
      storagePath: uploadRes.payload.storagePath,
      isActive: true,
      createdAt: serverTimestamp(),
      expiresAt,
    });
    return { storyId };
  } catch (err: unknown) {
    await cleanupOrphanedStorageFile(uploadRes.payload.storagePath);
    const msg = err instanceof Error ? err.message : 'Failed to publish photo story.';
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
      viewerAvatarUrl: (params.viewer.avatar_url || '').slice(0, 1000),
      viewedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal receipt write
  }
}

/**
 * Fetches all viewer receipts for a story authored by the current user.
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
    const viewers: StoryViewerEntry[] = snap.docs.map((d) => {
      const data = d.data() as Record<string, unknown>;
      return {
        viewer_id: String(data.viewerId || d.id),
        viewer_name: String(data.viewerName || 'Silica User'),
        viewer_avatar_url: String(data.viewerAvatarUrl || ''),
        viewed_at: tsToIso(data.viewedAt),
      };
    });
    viewers.sort(
      (a, b) => new Date(b.viewed_at).getTime() - new Date(a.viewed_at).getTime()
    );
    return viewers;
  } catch {
    return [];
  }
}

/**
 * Subscribes in real time to all active (unexpired) 24-hour stories and groups them by author.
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

      const rawItems = snapshot.docs
        .map((docSnap) => {
          const data = docSnap.data() as Record<string, unknown>;
          const createdAtIso = tsToIso(data.createdAt);
          const expiresAtIso = tsToIso(data.expiresAt);
          const expiresMs = new Date(expiresAtIso).getTime();

          return {
            id: docSnap.id,
            author_id: String(data.authorId || ''),
            author_name: String(data.authorName || 'Silica User'),
            author_username: String(data.authorUsername || 'user'),
            author_avatar_url: String(data.authorAvatarUrl || ''),
            media_type: (data.mediaType === 'image' ? 'image' : 'text') as 'text' | 'image',
            text_content: String(data.textContent || ''),
            background_style: (data.backgroundStyle || 'lavender-dream') as StoryBackgroundStyle,
            storage_path: String(data.storagePath || ''),
            signed_url: null as string | null,
            created_at: createdAtIso,
            expires_at: expiresAtIso,
            expiresMs,
            has_viewed:
              String(data.authorId || '') === currentUserId || locallyViewed.has(docSnap.id),
          };
        })
        .filter((item) => !Number.isNaN(item.expiresMs) && item.expiresMs > nowMs);

      // Hydrate R2 signed URLs for photo stories and check Firestore view receipts
      const hydratedItems: StoryItem[] = await Promise.all(
        rawItems.map(async (item) => {
          let signedUrl: string | null = null;
          if (item.media_type === 'image' && item.storage_path) {
            signedUrl = await getSignedAttachmentUrl(item.storage_path);
          }

          let hasViewed = item.has_viewed;
          if (!hasViewed && item.author_id !== currentUserId) {
            try {
              const viewSnap = await getDoc(
                doc(db, 'stories', item.id, 'views', currentUserId)
              );
              if (viewSnap.exists()) {
                hasViewed = true;
                saveLocallyViewedId(item.id);
              }
            } catch {
              // Keep local state
            }
          }

          return {
            id: item.id,
            author_id: item.author_id,
            author_name: item.author_name,
            author_username: item.author_username,
            author_avatar_url: item.author_avatar_url,
            media_type: item.media_type,
            text_content: item.text_content,
            background_style: item.background_style,
            storage_path: item.storage_path,
            signed_url: signedUrl,
            created_at: item.created_at,
            expires_at: item.expires_at,
            has_viewed: hasViewed,
          };
        })
      );

      // Group stories by author chronologically
      const byAuthor = new Map<string, StoryGroup>();
      hydratedItems.forEach((story) => {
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
          });
        } else {
          existing.stories.push(story);
          if (!story.has_viewed) existing.has_unseen = true;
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

      // Sort: current user first, then unseen contacts, then newest story first
      groups.sort((a, b) => {
        if (a.author_id === currentUserId) return -1;
        if (b.author_id === currentUserId) return 1;
        if (a.has_unseen !== b.has_unseen) return a.has_unseen ? -1 : 1;
        return new Date(b.latest_at).getTime() - new Date(a.latest_at).getTime();
      });

      onData(groups);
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
