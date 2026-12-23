'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useSyncExternalStore,
} from 'react';

export type Theme = 'light' | 'reading' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'reading' | 'dark';

interface ThemeProviderState {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  isTransitioningTheme: boolean;
  setTheme: (theme: Theme) => void;
  cycleTheme: () => void;
}

const initialState: ThemeProviderState = {
  theme: 'system',
  resolvedTheme: 'light',
  isTransitioningTheme: false,
  setTheme: () => null,
  cycleTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

function subscribeSystemTheme(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}

function getSystemThemeSnapshot(): 'dark' | 'light' {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function getSystemThemeServerSnapshot(): 'dark' | 'light' {
  return 'light';
}

const VALID_THEMES: Theme[] = ['light', 'reading', 'dark', 'system'];
const themeListeners = new Set<() => void>();

function notifyThemeListeners() {
  themeListeners.forEach((listener) => listener());
}

function subscribeStoredTheme(callback: () => void) {
  themeListeners.add(callback);
  const onStorage = () => callback();
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    themeListeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

function readStoredTheme(storageKey: string, fallback: Theme): Theme {
  if (typeof window === 'undefined') return fallback;
  try {
    const stored = localStorage.getItem(storageKey) as Theme | null;
    return stored && VALID_THEMES.includes(stored) ? stored : fallback;
  } catch {
    return fallback;
  }
}

function applyThemeToDOM(resolved: ResolvedTheme) {
  if (typeof window === 'undefined') return;
  const root = window.document.documentElement;
  if (
    root.getAttribute('data-theme') === resolved &&
    root.classList.contains(resolved)
  ) {
    return;
  }

  root.classList.remove('light', 'dark', 'reading');
  root.classList.add(resolved);
  root.setAttribute('data-theme', resolved);
}

export function ThemeProvider({
  children,
  defaultTheme = 'light',
  storageKey = 'whisper-theme',
}: {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
}) {
  const theme = useSyncExternalStore<Theme>(
    subscribeStoredTheme,
    () => readStoredTheme(storageKey, defaultTheme),
    () => defaultTheme
  );

  const systemTheme = useSyncExternalStore(
    subscribeSystemTheme,
    getSystemThemeSnapshot,
    getSystemThemeServerSnapshot
  );

  const resolvedTheme: ResolvedTheme =
    theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    applyThemeToDOM(resolvedTheme);
  }, [resolvedTheme]);

  const setTheme = useCallback(
    (newTheme: Theme) => {
      const nextResolved: ResolvedTheme =
        newTheme === 'system' ? getSystemThemeSnapshot() : newTheme;

      applyThemeToDOM(nextResolved);

      try {
        localStorage.setItem(storageKey, newTheme);
      } catch {
        // Ignore storage errors
      }

      React.startTransition(() => {
        notifyThemeListeners();
      });
    },
    [storageKey]
  );

  const cycleTheme = useCallback(() => {
    const order: ResolvedTheme[] = ['light', 'reading', 'dark'];
    const currentIndex = order.indexOf(resolvedTheme);
    const nextTheme = order[(currentIndex + 1) % order.length];
    setTheme(nextTheme);
  }, [resolvedTheme, setTheme]);

  const contextValue = React.useMemo(
    () => ({
      theme,
      resolvedTheme,
      isTransitioningTheme: false,
      setTheme,
      cycleTheme,
    }),
    [theme, resolvedTheme, setTheme, cycleTheme]
  );

  return (
    <ThemeProviderContext.Provider value={contextValue}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeProviderContext);
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
