'use client';

import * as React from 'react';
import {
  Moon,
  Sun,
  BookOpen,
  Sparkles,
  Check,
  Monitor,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { useTheme, type ResolvedTheme, type Theme } from '@/components/theme-provider';
import { cn } from '@/lib/utils';

export interface ThemeOptionMeta {
  id: ResolvedTheme;
  label: string;
  shortLabel: string;
  tagline: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  accentBadge: string;
  dotColor: string;
}

export const LUXURY_THEMES: ThemeOptionMeta[] = [
  {
    id: 'light',
    label: 'Light Mode',
    shortLabel: 'Light',
    tagline: 'Pastel Lavender & Alabaster Silk',
    icon: Sun,
    accentBadge: 'bg-[#EDE9FE] text-[#5B46E5] border-[#DDD6FE]',
    dotColor: 'bg-[#7A68F0]',
  },
  {
    id: 'reading',
    label: 'Reading Mode',
    shortLabel: 'Reading',
    tagline: 'Warm Editorial Parchment & Low Blue Light',
    icon: BookOpen,
    accentBadge: 'bg-[#F5E8D3] text-[#8C5E24] border-[#E4CFAF]',
    dotColor: 'bg-[#B8803B]',
  },
  {
    id: 'dark',
    label: 'Premium Dark',
    shortLabel: 'Dark',
    tagline: 'Obsidian Plum & Lime-Orchid Night',
    icon: Moon,
    accentBadge: 'bg-[#26233B] text-[#D9F99D] border-[#393456]',
    dotColor: 'bg-[#D9F99D]',
  },
];

interface ThemeToggleProps {
  variant?: 'orb' | 'pill' | 'compact-pill';
  showLabels?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export function ThemeToggle({
  variant = 'orb',
  showLabels = false,
  align = 'right',
  className,
}: ThemeToggleProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const activeMeta =
    LUXURY_THEMES.find((t) => t.id === resolvedTheme) || LUXURY_THEMES[0];

  // 1. Segmented Luxury Pill Switcher (Fast GPU-accelerated hover & tap)
  if (variant === 'pill' || variant === 'compact-pill') {
    const isCompact = variant === 'compact-pill';
    return (
      <div
        role="radiogroup"
        aria-label="Luxury Theme Mode Switcher"
        className={cn(
          'relative inline-flex items-center rounded-full border p-[0.1875rem] shadow-xs backdrop-blur-md transition-colors',
          'border-[#E4E0F5] bg-[#F4F2FC]/95 dark:border-[#2C2942] dark:bg-[#171625]/95 reading:border-[#DECDB4] reading:bg-[#EFE5D2]/95',
          className
        )}
      >
        {LUXURY_THEMES.map((item) => {
          const Icon = item.icon;
          const isActive = resolvedTheme === item.id;

          return (
            <motion.button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={isActive}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.94 }}
              transition={{ type: 'spring', stiffness: 520, damping: 28 }}
              onClick={() => setTheme(item.id)}
              title={`${item.label} — ${item.tagline}`}
              className={cn(
                'relative z-10 inline-flex items-center justify-center gap-[0.375rem] rounded-full font-semibold transition-colors focus-visible:outline-none cursor-pointer',
                isCompact
                  ? 'h-[1.75rem] px-[0.55rem] text-[0.6875rem]'
                  : 'h-[2rem] px-[0.75rem] text-[0.75rem]',
                isActive
                  ? item.id === 'dark'
                    ? 'bg-gradient-to-r from-[#232038] via-[#2D2847] to-[#232038] text-[#D9F99D] ring-1 ring-[#D9F99D]/30 shadow-xs'
                    : item.id === 'reading'
                    ? 'bg-gradient-to-r from-[#FFFDF8] via-[#FBF3E4] to-[#F5E6CC] text-[#47321B] ring-1 ring-[#D4B88C] shadow-xs'
                    : 'bg-white text-[#1D1B2B] ring-1 ring-[#E2DDF8] shadow-xs'
                  : 'text-[#7A7594] hover:text-[#1D1B2B] dark:text-[#9691B0] dark:hover:text-white reading:text-[#7A6852] reading:hover:text-[#2B231A]'
              )}
            >
              <Icon
                className={cn(
                  isCompact ? 'h-[0.8125rem] w-[0.8125rem]' : 'h-[0.875rem] w-[0.875rem]',
                  isActive && item.id === 'light' && 'text-[#6D5CE7]',
                  isActive && item.id === 'reading' && 'text-[#A66E29]',
                  isActive && item.id === 'dark' && 'text-[#D9F99D]'
                )}
                strokeWidth={2.2}
              />

              {(showLabels || !isCompact) && (
                <span className="tracking-tight">{item.shortLabel}</span>
              )}
            </motion.button>
          );
        })}
      </div>
    );
  }

  // 2. Luxury Animated Orb Button + Floating Popover Studio Card
  return (
    <div ref={containerRef} className={cn('relative inline-flex', className)}>
      <motion.button
        type="button"
        whileHover={{ scale: 1.07 }}
        whileTap={{ scale: 0.92 }}
        transition={{ type: 'spring', stiffness: 520, damping: 26 }}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Current theme: ${activeMeta.label}. Click to switch theme mode`}
        title={`Theme: ${activeMeta.label} (${activeMeta.tagline})`}
        className={cn(
          'group relative flex h-[2rem] w-[2rem] items-center justify-center overflow-hidden rounded-full transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A89BFF] cursor-pointer',
          resolvedTheme === 'dark'
            ? 'bg-gradient-to-br from-[#232038] to-[#171526] text-[#D9F99D] ring-1 ring-[#383356] hover:ring-[#D9F99D]/50'
            : resolvedTheme === 'reading'
            ? 'bg-gradient-to-br from-[#F7EBD6] to-[#EAD7B7] text-[#7D521E] ring-1 ring-[#D4BC94] hover:ring-[#A87638]'
            : 'bg-gradient-to-br from-[#252336] to-[#34304B] text-white ring-1 ring-[#3D3859] hover:bg-[#35324D]'
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          {resolvedTheme === 'light' && (
            <motion.span
              key="sun"
              initial={{ y: 8, opacity: 0, rotate: -60, scale: 0.65 }}
              animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              exit={{ y: -8, opacity: 0, rotate: 60, scale: 0.65 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center"
            >
              <Sun className="h-[0.9375rem] w-[0.9375rem] text-[#FDE68A]" strokeWidth={2.2} />
            </motion.span>
          )}
          {resolvedTheme === 'reading' && (
            <motion.span
              key="book"
              initial={{ y: 8, opacity: 0, rotate: -35, scale: 0.65 }}
              animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              exit={{ y: -8, opacity: 0, rotate: 35, scale: 0.65 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center"
            >
              <BookOpen className="h-[0.9375rem] w-[0.9375rem] text-[#7D521E]" strokeWidth={2.2} />
            </motion.span>
          )}
          {resolvedTheme === 'dark' && (
            <motion.span
              key="moon"
              initial={{ y: 8, opacity: 0, rotate: 60, scale: 0.65 }}
              animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              exit={{ y: -8, opacity: 0, rotate: -60, scale: 0.65 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="flex items-center justify-center"
            >
              <Moon className="h-[0.9375rem] w-[0.9375rem] text-[#D9F99D]" strokeWidth={2.2} />
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 4, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.13, ease: [0.16, 1, 0.3, 1] }}
            className={cn(
              'absolute top-[2.5rem] z-50 w-[15.5rem] rounded-2xl border p-[0.5rem] shadow-2xl backdrop-blur-xl',
              align === 'left' ? 'left-0' : 'right-0',
              'border-[#E5E1F6] bg-white/95 dark:border-[#2E2A45] dark:bg-[#181726]/95 reading:border-[#DCCBB0] reading:bg-[#FBF6EC]/95'
            )}
          >
            <div className="mb-[0.375rem] flex items-center justify-between px-[0.5rem] pt-[0.25rem]">
              <span className="inline-flex items-center gap-[0.3125rem] text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[#8A85A3] dark:text-[#8E89AB] reading:text-[#856B4D]">
                <Sparkles className="h-[0.75rem] w-[0.75rem] text-[#7A68F0] dark:text-[#D9F99D] reading:text-[#A66E29]" />
                <span>Luxury Atmosphere</span>
              </span>
              <span className="rounded-full bg-[#F3F0FF] px-[0.45rem] py-[0.1rem] text-[0.625rem] font-semibold text-[#5E4FD4] dark:bg-[#27233D] dark:text-[#C5BAFF] reading:bg-[#EFE3CE] reading:text-[#855821]">
                {activeMeta.shortLabel}
              </span>
            </div>

            <div className="flex flex-col gap-[0.25rem]">
              {LUXURY_THEMES.map((item) => {
                const Icon = item.icon;
                const isSelected = resolvedTheme === item.id;

                return (
                  <motion.button
                    key={item.id}
                    type="button"
                    whileHover={{ x: 2, scale: 1.01 }}
                    whileTap={{ scale: 0.97 }}
                    onClick={() => {
                      setTheme(item.id);
                      setOpen(false);
                    }}
                    className={cn(
                      'group flex w-full items-center justify-between rounded-xl px-[0.625rem] py-[0.5rem] text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-[#F3F0FF] text-[#1D1B2B] dark:bg-[#25223B] dark:text-white reading:bg-[#EFE3CE] reading:text-[#2B231A]'
                        : 'text-[#5A5573] hover:bg-[#F8F7FC] dark:text-[#B4B0CC] dark:hover:bg-[#201E33] reading:text-[#685743] reading:hover:bg-[#F4EBDC]'
                    )}
                  >
                    <div className="flex items-center gap-[0.625rem] min-w-0">
                      <span
                        className={cn(
                          'flex h-[1.875rem] w-[1.875rem] shrink-0 items-center justify-center rounded-xl border transition-transform group-hover:scale-105',
                          item.id === 'light' &&
                            'border-[#E2DCFA] bg-gradient-to-br from-[#FAF9FF] to-[#EDE8FF] text-[#6D5CE7]',
                          item.id === 'reading' &&
                            'border-[#E2CFAF] bg-gradient-to-br from-[#FBF5E8] to-[#EDDDC2] text-[#946224]',
                          item.id === 'dark' &&
                            'border-[#342F50] bg-gradient-to-br from-[#232036] to-[#141320] text-[#D9F99D]'
                        )}
                      >
                        <Icon className="h-[0.9375rem] w-[0.9375rem]" strokeWidth={2.1} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[0.75rem] font-bold leading-tight truncate">
                          {item.label}
                        </p>
                        <p className="mt-[0.125rem] text-[0.65rem] text-[#86819E] dark:text-[#8E89A8] reading:text-[#856F56] truncate">
                          {item.tagline}
                        </p>
                      </div>
                    </div>

                    {isSelected && (
                      <motion.span
                        initial={{ scale: 0.5, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        className="flex h-[1.25rem] w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-[#6D5CE7] text-white dark:bg-[#D9F99D] dark:text-[#151421] reading:bg-[#9C6B30] reading:text-white"
                      >
                        <Check className="h-[0.75rem] w-[0.75rem]" strokeWidth={2.6} />
                      </motion.span>
                    )}
                  </motion.button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Interactive 3-Card Visual Theme Studio for Settings Panel
 */
export function ThemeStudioSelector({ className }: { className?: string }) {
  const { theme, resolvedTheme, setTheme } = useTheme();

  const cards: Array<{
    id: Theme;
    title: string;
    subtitle: string;
    badge: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
    canvasClass: string;
    headerClass: string;
    bubbleInClass: string;
    bubbleOutClass: string;
  }> = [
    {
      id: 'light',
      title: 'Light Mode',
      subtitle: 'Crisp Alabaster & Lavender-Orchid',
      badge: 'Daylight',
      icon: Sun,
      canvasClass: 'bg-[#FAF9FF] border-[#E5E0FA]',
      headerClass: 'bg-gradient-to-r from-[#F3EEFF] to-[#E5D4FF]',
      bubbleInClass: 'bg-white border border-[#EAE6F8]',
      bubbleOutClass: 'bg-[#232038]',
    },
    {
      id: 'reading',
      title: 'Reading Mode',
      subtitle: 'Warm Editorial Parchment & Eye Comfort',
      badge: 'Eye Care',
      icon: BookOpen,
      canvasClass: 'bg-[#F6EFE0] border-[#DFCDAE]',
      headerClass: 'bg-gradient-to-r from-[#EFE3CC] to-[#E4D1B0]',
      bubbleInClass: 'bg-[#FCF8F0] border border-[#E5D7BF]',
      bubbleOutClass: 'bg-[#5E4325]',
    },
    {
      id: 'dark',
      title: 'Premium Dark',
      subtitle: 'Obsidian Plum & Lime-Mint Accents',
      badge: 'OLED Night',
      icon: Moon,
      canvasClass: 'bg-[#12111C] border-[#2C2844]',
      headerClass: 'bg-gradient-to-r from-[#1D1B2E] to-[#2D2142]',
      bubbleInClass: 'bg-[#1E1C2E] border border-[#2E2A45]',
      bubbleOutClass: 'bg-[#D9F99D]',
    },
  ];

  return (
    <div className={cn('space-y-[0.625rem]', className)}>
      <div className="grid grid-cols-1 gap-[0.5rem]">
        {cards.map((card) => {
          const Icon = card.icon;
          const isActive = resolvedTheme === card.id;

          return (
            <motion.button
              key={card.id}
              type="button"
              whileHover={{ y: -1 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => setTheme(card.id)}
              className={cn(
                'group relative flex items-center gap-[0.75rem] overflow-hidden rounded-2xl border p-[0.625rem] text-left transition-all focus-visible:outline-none',
                isActive
                  ? 'border-[#7A68F0] bg-[#F7F5FF]/90 ring-2 ring-[#7A68F0]/25 dark:border-[#D9F99D] dark:bg-[#1E1C30] dark:ring-[#D9F99D]/20 reading:border-[#9C6B30] reading:bg-[#F3E9D7] reading:ring-[#9C6B30]/25'
                  : 'border-[#EAE8F6] bg-white hover:border-[#CFC8F4] dark:border-[#262438] dark:bg-[#171624] dark:hover:border-[#393554] reading:border-[#E2D6C1] reading:bg-[#FBF7EE]'
              )}
            >
              {/* Miniature Live Chat UI Preview */}
              <div
                className={cn(
                  'flex h-[3.25rem] w-[4.25rem] shrink-0 flex-col justify-between overflow-hidden rounded-xl border p-[0.375rem] shadow-2xs',
                  card.canvasClass
                )}
              >
                <div
                  className={cn(
                    'flex h-[0.625rem] w-full items-center gap-[0.1875rem] rounded-xs px-[0.25rem]',
                    card.headerClass
                  )}
                >
                  <span className="h-[0.25rem] w-[0.25rem] rounded-full bg-current opacity-40" />
                  <span className="h-[0.1875rem] w-[1.5rem] rounded-full bg-current opacity-25" />
                </div>
                <div className="flex flex-col gap-[0.1875rem] px-[0.0625rem]">
                  <div
                    className={cn(
                      'h-[0.5rem] w-[65%] rounded-xs',
                      card.bubbleInClass
                    )}
                  />
                  <div
                    className={cn(
                      'ml-auto h-[0.5rem] w-[50%] rounded-xs',
                      card.bubbleOutClass
                    )}
                  />
                </div>
              </div>

              <div className="flex flex-1 items-center justify-between gap-[0.5rem] min-w-0">
                <div className="min-w-0">
                  <div className="flex items-center gap-[0.375rem]">
                    <Icon
                      className={cn(
                        'h-[0.875rem] w-[0.875rem] shrink-0',
                        card.id === 'light' && 'text-[#6D5CE7]',
                        card.id === 'reading' && 'text-[#9C6B30]',
                        card.id === 'dark' && 'text-[#7A68F0] dark:text-[#D9F99D]'
                      )}
                      strokeWidth={2.2}
                    />
                    <span className="text-[0.78125rem] font-bold text-[#1D1B2B] dark:text-white truncate">
                      {card.title}
                    </span>
                    <span className="rounded-full bg-[#EFEAFF] px-[0.375rem] py-[0.0625rem] text-[0.5625rem] font-semibold text-[#5E4FD4] dark:bg-[#292542] dark:text-[#C5BAFF] reading:bg-[#EADBC2] reading:text-[#7D521E]">
                      {card.badge}
                    </span>
                  </div>
                  <p className="mt-[0.125rem] text-[0.6875rem] leading-snug text-[#746F8E] dark:text-[#9C97B8] truncate">
                    {card.subtitle}
                  </p>
                </div>

                <span
                  className={cn(
                    'flex h-[1.25rem] w-[1.25rem] shrink-0 items-center justify-center rounded-full border transition-colors',
                    isActive
                      ? 'border-transparent bg-[#6D5CE7] text-white dark:bg-[#D9F99D] dark:text-[#141320] reading:bg-[#9C6B30] reading:text-white'
                      : 'border-[#D9D5EC] bg-transparent dark:border-[#35314F]'
                  )}
                >
                  {isActive && <Check className="h-[0.75rem] w-[0.75rem]" strokeWidth={2.6} />}
                </span>
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* System Sync Option */}
      <div className="flex items-center justify-between rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] px-[0.75rem] py-[0.5rem] dark:border-[#252338] dark:bg-[#141320]">
        <div className="flex items-center gap-[0.4375rem] text-[0.6875rem] text-[#5E5978] dark:text-[#A8A3C4]">
          <Monitor className="h-[0.8125rem] w-[0.8125rem] text-[#7A68F0]" />
          <span>
            Mode:{' '}
            <strong className="font-bold text-[#1D1B2B] dark:text-white capitalize">
              {resolvedTheme}
            </strong>
            {theme === 'system' ? ' (OS)' : ''}
          </span>
        </div>
        <motion.button
          type="button"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => setTheme('system')}
          className={cn(
            'rounded-lg px-[0.5rem] py-[0.2rem] text-[0.65rem] font-semibold transition-colors cursor-pointer',
            theme === 'system'
              ? 'bg-[#6D5CE7] text-white dark:bg-[#D9F99D] dark:text-[#151421]'
              : 'bg-[#EDEAF9] text-[#4E467A] hover:bg-[#E1DCF7] dark:bg-[#232036] dark:text-[#C5BAFF]'
          )}
        >
          {theme === 'system' ? 'OS Synced' : 'Use OS Theme'}
        </motion.button>
      </div>
    </div>
  );
}

