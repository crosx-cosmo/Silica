'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';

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
let themeTransitionTimeoutId: number | null = null;

function applyThemeToDOM(resolved: ResolvedTheme, animateTransition = false) {
  if (typeof window === 'undefined') return;
  const root = window.document.documentElement;
  const alreadyApplied =
    root.getAttribute('data-theme') === resolved && root.classList.contains(resolved);

  if (alreadyApplied && !animateTransition) {
    return;
  }

  if (animateTransition) {
    if (themeTransitionTimeoutId !== null) {
      window.clearTimeout(themeTransitionTimeoutId);
    }
    root.classList.add('theme-transitioning');
    themeTransitionTimeoutId = window.setTimeout(() => {
      root.classList.remove('theme-transitioning');
      themeTransitionTimeoutId = null;
    }, 420);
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
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof window === 'undefined') return defaultTheme;
    try {
      const stored = localStorage.getItem(storageKey) as Theme | null;
      return stored && VALID_THEMES.includes(stored) ? stored : defaultTheme;
    } catch {
      return defaultTheme;
    }
  });

  const [transitionVeil, setTransitionVeil] = useState<{
    key: number;
    target: ResolvedTheme;
  } | null>(null);
  const veilTimerRef = useRef<number | null>(null);

  const systemTheme = useSyncExternalStore(
    subscribeSystemTheme,
    getSystemThemeSnapshot,
    getSystemThemeServerSnapshot
  );

  const resolvedTheme: ResolvedTheme =
    theme === 'system' ? systemTheme : theme;

  useEffect(() => {
    applyThemeToDOM(resolvedTheme, false);
  }, [resolvedTheme]);

  useEffect(() => {
    return () => {
      if (veilTimerRef.current !== null) {
        window.clearTimeout(veilTimerRef.current);
      }
    };
  }, []);

  const setTheme = useCallback(
    (newTheme: Theme) => {
      const nextResolved: ResolvedTheme =
        newTheme === 'system' ? getSystemThemeSnapshot() : newTheme;

      const currentAttr =
        typeof window !== 'undefined'
          ? (window.document.documentElement.getAttribute('data-theme') as ResolvedTheme | null)
          : null;
      const isChangingResolved = currentAttr !== nextResolved;

      // Apply DOM class with smooth transition choreography
      applyThemeToDOM(nextResolved, isChangingResolved);

      if (isChangingResolved && typeof window !== 'undefined') {
        if (veilTimerRef.current !== null) {
          window.clearTimeout(veilTimerRef.current);
        }
        setTransitionVeil({ key: Date.now(), target: nextResolved });
        veilTimerRef.current = window.setTimeout(() => {
          setTransitionVeil(null);
          veilTimerRef.current = null;
        }, 380);
      }

      try {
        localStorage.setItem(storageKey, newTheme);
      } catch {
        // Ignore storage errors
      }

      React.startTransition(() => {
        setThemeState(newTheme);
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

  const isTransitioningTheme = transitionVeil !== null;

  const contextValue = React.useMemo(
    () => ({
      theme,
      resolvedTheme,
      isTransitioningTheme,
      setTheme,
      cycleTheme,
    }),
    [theme, resolvedTheme, isTransitioningTheme, setTheme, cycleTheme]
  );

  return (
    <ThemeProviderContext.Provider value={contextValue}>
      {children}
      {/* Ambient Atmospheric Theme Transition Veil */}
      <AnimatePresence>
        {transitionVeil && (
          <motion.div
            key={transitionVeil.key}
            initial={{ opacity: 0.22 }}
            animate={{ opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-[9999]"
            style={{
              background:
                transitionVeil.target === 'dark'
                  ? 'radial-gradient(circle at 82% 10%, rgba(217, 249, 157, 0.16), rgba(18, 17, 28, 0.38) 65%)'
                  : transitionVeil.target === 'reading'
                  ? 'radial-gradient(circle at 82% 10%, rgba(212, 184, 140, 0.28), rgba(239, 231, 214, 0.26) 65%)'
                  : 'radial-gradient(circle at 82% 10%, rgba(122, 104, 240, 0.2), rgba(236, 238, 255, 0.24) 65%)',
            }}
          />
        )}
      </AnimatePresence>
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

