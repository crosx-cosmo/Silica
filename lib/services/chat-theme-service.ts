'use client';

/**
 * Chat Theme & Custom Device Wallpaper Service
 * Allows users to upload custom chat background wallpapers directly from their device
 * or select curated luxury atmospheric themes, persisted locally per-conversation or globally.
 */

import * as React from 'react';

export type ChatThemePresetId =
  | 'default'
  | 'custom-upload'
  | 'neon-orchid'
  | 'midnight-obsidian'
  | 'emerald-aurora'
  | 'royal-amber';

export interface ChatThemeConfig {
  presetId: ChatThemePresetId;
  customImageUrl: string | null;
  overlayOpacity: number; // 0.1 to 0.85
  enableBlur: boolean;
  updatedAt: string;
}

export interface ChatThemePresetMeta {
  id: ChatThemePresetId;
  name: string;
  subtitle: string;
  cssBackground: string;
}

export const CHAT_THEME_PRESETS: ChatThemePresetMeta[] = [
  {
    id: 'default',
    name: 'Silica Signature Lattice',
    subtitle: 'Clean adaptive theme canvas',
    cssBackground: '',
  },
  {
    id: 'neon-orchid',
    name: 'Neon Purple Velvet',
    subtitle: 'Deep amethyst & glowing violet aura',
    cssBackground:
      'radial-gradient(circle at 18% 20%, rgba(168, 85, 247, 0.34) 0%, transparent 52%), radial-gradient(circle at 82% 78%, rgba(217, 249, 157, 0.16) 0%, transparent 50%), linear-gradient(135deg, #120d24 0%, #1b1336 52%, #0e0b1a 100%)',
  },
  {
    id: 'midnight-obsidian',
    name: 'Obsidian Nocturne',
    subtitle: 'Ultra-dark carbon & subtle indigo depth',
    cssBackground:
      'radial-gradient(circle at 80% 15%, rgba(99, 102, 241, 0.22) 0%, transparent 45%), linear-gradient(160deg, #09090f 0%, #12121f 55%, #07070c 100%)',
  },
  {
    id: 'emerald-aurora',
    name: 'Cyber Emerald Aurora',
    subtitle: 'Bioluminescent teal & deep forest slate',
    cssBackground:
      'radial-gradient(circle at 22% 75%, rgba(16, 185, 129, 0.28) 0%, transparent 50%), radial-gradient(circle at 75% 22%, rgba(56, 189, 248, 0.2) 0%, transparent 48%), linear-gradient(145deg, #071717 0%, #0d2326 55%, #08121a 100%)',
  },
  {
    id: 'royal-amber',
    name: 'Editorial Dusk Gold',
    subtitle: 'Warm espresso bronze & champagne glow',
    cssBackground:
      'radial-gradient(circle at 25% 25%, rgba(245, 158, 11, 0.26) 0%, transparent 50%), linear-gradient(145deg, #1c140d 0%, #281c12 52%, #130e0a 100%)',
  },
];

const DEFAULT_THEME: ChatThemeConfig = {
  presetId: 'default',
  customImageUrl: null,
  overlayOpacity: 0.42,
  enableBlur: false,
  updatedAt: '',
};

const STORAGE_PREFIX = 'whisper_chat_theme_v1_';
const GLOBAL_THEME_KEY = `${STORAGE_PREFIX}global`;

const themeListeners = new Set<() => void>();
const memoryCache = new Map<string, ChatThemeConfig>();

function emitThemeChange() {
  themeListeners.forEach((listener) => listener());
}

function readStoredTheme(storageKey: string): ChatThemeConfig | null {
  if (typeof window === 'undefined') return null;
  if (memoryCache.has(storageKey)) {
    return memoryCache.get(storageKey)!;
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChatThemeConfig>;
    const config: ChatThemeConfig = {
      presetId: (parsed.presetId as ChatThemePresetId) || 'default',
      customImageUrl:
        typeof parsed.customImageUrl === 'string' && parsed.customImageUrl
          ? parsed.customImageUrl
          : null,
      overlayOpacity:
        typeof parsed.overlayOpacity === 'number'
          ? Math.min(0.88, Math.max(0.05, parsed.overlayOpacity))
          : 0.42,
      enableBlur: Boolean(parsed.enableBlur),
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
    memoryCache.set(storageKey, config);
    return config;
  } catch {
    return null;
  }
}

export function getConversationChatTheme(conversationId?: string | null): ChatThemeConfig {
  if (conversationId) {
    const convTheme = readStoredTheme(`${STORAGE_PREFIX}conv_${conversationId}`);
    if (convTheme && (convTheme.presetId !== 'default' || convTheme.customImageUrl)) {
      return convTheme;
    }
  }
  const globalTheme = readStoredTheme(GLOBAL_THEME_KEY);
  return globalTheme || DEFAULT_THEME;
}

export function saveChatThemeConfig(
  config: Omit<ChatThemeConfig, 'updatedAt'>,
  options: { conversationId?: string | null; applyGlobally?: boolean }
): { success: boolean; error?: string } {
  if (typeof window === 'undefined') {
    return { success: false, error: 'Window unavailable.' };
  }

  const targetKey =
    options.applyGlobally || !options.conversationId
      ? GLOBAL_THEME_KEY
      : `${STORAGE_PREFIX}conv_${options.conversationId}`;

  const fullConfig: ChatThemeConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };

  try {
    window.localStorage.setItem(targetKey, JSON.stringify(fullConfig));
    memoryCache.set(targetKey, fullConfig);
    emitThemeChange();
    return { success: true };
  } catch (err: unknown) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Storage quota reached. Try a smaller wallpaper image.';
    return { success: false, error: msg };
  }
}

export function resetChatThemeConfig(conversationId?: string | null, resetGlobal = false) {
  if (typeof window === 'undefined') return;
  try {
    if (conversationId) {
      const convKey = `${STORAGE_PREFIX}conv_${conversationId}`;
      window.localStorage.removeItem(convKey);
      memoryCache.delete(convKey);
    }
    if (resetGlobal) {
      window.localStorage.removeItem(GLOBAL_THEME_KEY);
      memoryCache.delete(GLOBAL_THEME_KEY);
    }
    emitThemeChange();
  } catch {
    // Ignore storage removal errors
  }
}

export function subscribeChatThemeChanges(callback: () => void): () => void {
  themeListeners.add(callback);
  return () => {
    themeListeners.delete(callback);
  };
}

export function useConversationChatTheme(conversationId?: string | null): ChatThemeConfig {
  const getSnapshot = React.useCallback(
    () => getConversationChatTheme(conversationId),
    [conversationId]
  );

  return React.useSyncExternalStore(
    subscribeChatThemeChanges,
    getSnapshot,
    () => DEFAULT_THEME
  );
}
