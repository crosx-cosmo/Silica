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

/**
 * Reusable Smooth Spring Toggle Switch matching the Silica Lavender-Orchid / Editorial Parchment / Obsidian Dark UX.
 */
export interface PremiumSwitchProps {
  checked: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  size?: 'sm' | 'md';
  accent?: 'violet' | 'sky' | 'emerald';
  ariaLabel?: string;
  className?: string;
}

export function PremiumSwitch({
  checked,
  onCheckedChange,
  disabled = false,
  size = 'sm',
  accent = 'violet',
  ariaLabel,
  className,
}: PremiumSwitchProps) {
  const isSm = size === 'sm';

  const trackActiveClass =
    accent === 'sky'
      ? 'bg-gradient-to-r from-[#2563EB] to-[#38BDF8] border-[#38BDF8]/40 dark:from-[#0284C7] dark:to-[#38BDF8] reading:from-[#8C5E24] reading:to-[#B8803B]'
      : accent === 'emerald'
      ? 'bg-gradient-to-r from-[#7C3AED] to-[#A855F7] border-[#C084FC]/40 dark:from-[#6D5CE7] dark:to-[#D9F99D] reading:from-[#7D521E] reading:to-[#B8803B]'
      : 'bg-gradient-to-r from-[#6D5CE7] to-[#9E7BFF] border-[#B5A8FF]/40 dark:from-[#5B4BD6] dark:to-[#D9F99D] reading:from-[#8C5E24] reading:to-[#B8803B]';

  const handleToggle = (e: React.MouseEvent<HTMLSpanElement>) => {
    if (disabled) return;
    if (onCheckedChange) {
      e.stopPropagation();
      onCheckedChange(!checked);
    }
  };

  return (
    <motion.span
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      tabIndex={onCheckedChange && !disabled ? 0 : undefined}
      whileHover={disabled ? undefined : { scale: 1.05 }}
      whileTap={disabled ? undefined : { scale: 0.92 }}
      onClick={onCheckedChange ? handleToggle : undefined}
      onKeyDown={
        onCheckedChange
          ? (e) => {
              if (disabled) return;
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                e.stopPropagation();
                onCheckedChange(!checked);
              }
            }
          : undefined
      }
      className={cn(
        'relative inline-flex shrink-0 items-center rounded-full border p-[0.125rem] transition-colors duration-300 select-none',
        isSm ? 'h-[1.3125rem] w-[2.375rem]' : 'h-[1.5rem] w-[2.75rem]',
        checked
          ? cn(trackActiveClass, 'justify-end shadow-[0_0_12px_rgba(109,92,231,0.28)]')
          : 'justify-start border-[#DDD9EE] bg-[#E8E5F4] dark:border-[#322F4A] dark:bg-[#232136] reading:border-[#D6C5A9] reading:bg-[#E4D7C1]',
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer',
        className
      )}
    >
      <motion.span
        layout
        transition={{
          type: 'spring',
          stiffness: 560,
          damping: 32,
          mass: 0.6,
        }}
        className={cn(
          'flex items-center justify-center rounded-full shadow-xs',
          isSm ? 'h-[0.9375rem] w-[0.9375rem]' : 'h-[1.125rem] w-[1.125rem]',
          checked
            ? 'bg-white text-[#4E3EC8] dark:bg-[#141320] dark:text-[#D9F99D] reading:bg-[#FFFDF9] reading:text-[#7D521E]'
            : 'bg-white text-[#8D89A3] dark:bg-[#8E89A8] reading:bg-[#FAF3E6]'
        )}
      />
    </motion.span>
  );
}

export function ThemeToggle({
  variant = 'orb',
  showLabels = false,
  align = 'right',
  className,
}: ThemeToggleProps) {
  const { resolvedTheme, isTransitioningTheme, setTheme } = useTheme();
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const instanceId = React.useId();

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

  // 1. Segmented Luxury Pill Switcher with Shared layoutId Spring Gliding Capsule
  if (variant === 'pill' || variant === 'compact-pill') {
    const isCompact = variant === 'compact-pill';
    const pillLayoutId = `theme-pill-capsule-${instanceId}`;

    return (
      <div
        role="radiogroup"
        aria-label="Luxury Theme Mode Switcher"
        className={cn(
          'relative inline-flex items-center rounded-full border p-[0.1875rem] shadow-xs backdrop-blur-md transition-colors duration-300',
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
                'relative z-10 inline-flex items-center justify-center gap-[0.375rem] rounded-full font-semibold transition-colors duration-200 focus-visible:outline-none cursor-pointer',
                isCompact
                  ? 'h-[1.75rem] px-[0.55rem] text-[0.6875rem]'
                  : 'h-[2rem] px-[0.75rem] text-[0.75rem]',
                isActive
                  ? item.id === 'dark'
                    ? 'text-[#D9F99D]'
                    : item.id === 'reading'
                    ? 'text-[#47321B]'
                    : 'text-[#1D1B2B]'
                  : 'text-[#7A7594] hover:text-[#1D1B2B] dark:text-[#9691B0] dark:hover:text-white reading:text-[#7A6852] reading:hover:text-[#2B231A]'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId={pillLayoutId}
                  transition={{
                    type: 'spring',
                    stiffness: 520,
                    damping: 34,
                    mass: 0.65,
                  }}
                  className={cn(
                    'absolute inset-0 -z-10 rounded-full shadow-xs',
                    item.id === 'dark'
                      ? 'bg-gradient-to-r from-[#232038] via-[#2D2847] to-[#232038] ring-1 ring-[#D9F99D]/35'
                      : item.id === 'reading'
                      ? 'bg-gradient-to-r from-[#FFFDF8] via-[#FBF3E4] to-[#F5E6CC] ring-1 ring-[#D4B88C]'
                      : 'bg-white ring-1 ring-[#E2DDF8]'
                  )}
                />
              )}

              <motion.span
                animate={
                  isActive
                    ? { rotate: [0, -10, 0], scale: [0.92, 1.08, 1] }
                    : { rotate: 0, scale: 1 }
                }
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="inline-flex items-center justify-center"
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
              </motion.span>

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
        whileHover={{ scale: 1.08, rotate: 6 }}
        whileTap={{ scale: 0.91 }}
        transition={{ type: 'spring', stiffness: 520, damping: 24 }}
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Current theme: ${activeMeta.label}. Click to switch theme mode`}
        title={`Theme: ${activeMeta.label} (${activeMeta.tagline})`}
        className={cn(
          'group relative flex h-[2rem] w-[2rem] items-center justify-center overflow-hidden rounded-full transition-all duration-300 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A89BFF] cursor-pointer',
          resolvedTheme === 'dark'
            ? 'bg-gradient-to-br from-[#232038] to-[#171526] text-[#D9F99D] ring-1 ring-[#383356] hover:ring-[#D9F99D]/60 shadow-[0_0_12px_rgba(217,249,157,0.16)]'
            : resolvedTheme === 'reading'
            ? 'bg-gradient-to-br from-[#F7EBD6] to-[#EAD7B7] text-[#7D521E] ring-1 ring-[#D4BC94] hover:ring-[#A87638] shadow-[0_0_12px_rgba(184,128,59,0.18)]'
            : 'bg-gradient-to-br from-[#252336] to-[#34304B] text-white ring-1 ring-[#3D3859] hover:bg-[#35324D] shadow-[0_0_12px_rgba(109,92,231,0.18)]'
        )}
      >
        {isTransitioningTheme && (
          <motion.span
            initial={{ scale: 0.6, opacity: 0.7 }}
            animate={{ scale: 1.55, opacity: 0 }}
            transition={{ duration: 0.36, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0 rounded-full bg-white/30 dark:bg-[#D9F99D]/30"
          />
        )}
        <AnimatePresence mode="wait" initial={false}>
          {resolvedTheme === 'light' && (
            <motion.span
              key="sun"
              initial={{ y: 10, opacity: 0, rotate: -75, scale: 0.55 }}
              animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              exit={{ y: -10, opacity: 0, rotate: 75, scale: 0.55 }}
              transition={{ type: 'spring', stiffness: 500, damping: 24 }}
              className="flex items-center justify-center"
            >
              <Sun className="h-[0.9375rem] w-[0.9375rem] text-[#FDE68A]" strokeWidth={2.2} />
            </motion.span>
          )}
          {resolvedTheme === 'reading' && (
            <motion.span
              key="book"
              initial={{ y: 10, opacity: 0, rotate: -40, scale: 0.55 }}
              animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              exit={{ y: -10, opacity: 0, rotate: 40, scale: 0.55 }}
              transition={{ type: 'spring', stiffness: 500, damping: 24 }}
              className="flex items-center justify-center"
            >
              <BookOpen className="h-[0.9375rem] w-[0.9375rem] text-[#7D521E]" strokeWidth={2.2} />
            </motion.span>
          )}
          {resolvedTheme === 'dark' && (
            <motion.span
              key="moon"
              initial={{ y: 10, opacity: 0, rotate: 75, scale: 0.55 }}
              animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
              exit={{ y: -10, opacity: 0, rotate: -75, scale: 0.55 }}
              transition={{ type: 'spring', stiffness: 500, damping: 24 }}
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
            initial={{ opacity: 0, y: 6, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 520, damping: 30 }}
            className={cn(
              'absolute top-[2.5rem] z-50 w-[16.25rem] rounded-2xl border p-[0.55rem] shadow-2xl backdrop-blur-xl',
              align === 'left' ? 'left-0' : 'right-0',
              'border-[#E5E1F6] bg-white/95 dark:border-[#2E2A45] dark:bg-[#181726]/95 reading:border-[#DCCBB0] reading:bg-[#FBF6EC]/95'
            )}
          >
            <div className="mb-[0.45rem] flex items-center justify-between px-[0.5rem] pt-[0.2rem]">
              <span className="inline-flex items-center gap-[0.3125rem] text-[0.65rem] font-bold uppercase tracking-[0.12em] text-[#8A85A3] dark:text-[#8E89AB] reading:text-[#856B4D]">
                <Sparkles className="h-[0.75rem] w-[0.75rem] text-[#7A68F0] dark:text-[#D9F99D] reading:text-[#A66E29]" />
                <span>Luxury Atmosphere</span>
              </span>
              <span className="rounded-full bg-[#F3F0FF] px-[0.45rem] py-[0.1rem] text-[0.625rem] font-semibold text-[#5E4FD4] dark:bg-[#27233D] dark:text-[#C5BAFF] reading:bg-[#EFE3CE] reading:text-[#855821]">
                {activeMeta.shortLabel}
              </span>
            </div>

            {/* Instant Gliding Pill Bar inside Popover */}
            <div className="mb-[0.45rem] flex justify-center">
              <ThemeToggle variant="compact-pill" showLabels className="w-full justify-between" />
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
                      'group relative flex w-full items-center justify-between rounded-xl px-[0.625rem] py-[0.5rem] text-left transition-colors cursor-pointer',
                      isSelected
                        ? 'text-[#1D1B2B] dark:text-white reading:text-[#2B231A]'
                        : 'text-[#5A5573] hover:bg-[#F8F7FC] dark:text-[#B4B0CC] dark:hover:bg-[#201E33] reading:text-[#685743] reading:hover:bg-[#F4EBDC]'
                    )}
                  >
                    {isSelected && (
                      <motion.span
                        layoutId={`orb-popover-active-${instanceId}`}
                        transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                        className="absolute inset-0 -z-10 rounded-xl bg-[#F3F0FF] dark:bg-[#25223B] reading:bg-[#EFE3CE]"
                      />
                    )}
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

                    <PremiumSwitch
                      checked={isSelected}
                      size="sm"
                      ariaLabel={`Activate ${item.label}`}
                    />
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
  const studioId = React.useId();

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
      {/* Quick Segmented Gliding Pill Bar */}
      <div className="flex justify-center">
        <ThemeToggle variant="compact-pill" showLabels className="w-full justify-between" />
      </div>

      <div className="grid grid-cols-1 gap-[0.5rem]">
        {cards.map((card) => {
          const Icon = card.icon;
          const isActive = resolvedTheme === card.id;

          return (
            <motion.button
              key={card.id}
              type="button"
              whileHover={{ y: -1, scale: 1.005 }}
              whileTap={{ scale: 0.985 }}
              onClick={() => setTheme(card.id)}
              className={cn(
                'group relative flex items-center gap-[0.75rem] overflow-hidden rounded-2xl border p-[0.625rem] text-left transition-colors focus-visible:outline-none cursor-pointer',
                isActive
                  ? 'border-[#7A68F0] bg-[#F7F5FF]/90 dark:border-[#D9F99D] dark:bg-[#1E1C30] reading:border-[#9C6B30] reading:bg-[#F3E9D7]'
                  : 'border-[#EAE8F6] bg-white hover:border-[#CFC8F4] dark:border-[#262438] dark:bg-[#171624] dark:hover:border-[#393554] reading:border-[#E2D6C1] reading:bg-[#FBF7EE]'
              )}
            >
              {isActive && (
                <motion.span
                  layoutId={`theme-studio-card-ring-${studioId}`}
                  transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                  className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-[#7A68F0]/30 dark:ring-[#D9F99D]/25 reading:ring-[#9C6B30]/30"
                />
              )}

              {/* Miniature Live Chat UI Preview */}
              <div
                className={cn(
                  'flex h-[3.25rem] w-[4.25rem] shrink-0 flex-col justify-between overflow-hidden rounded-xl border p-[0.375rem] shadow-2xs transition-transform duration-300 group-hover:scale-[1.03]',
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

                <PremiumSwitch
                  checked={isActive}
                  size="sm"
                  ariaLabel={`Switch to ${card.title}`}
                />
              </div>
            </motion.button>
          );
        })}
      </div>

      {/* System Sync Option with Smooth Sliding Switch */}
      <div
        onClick={() => setTheme(theme === 'system' ? resolvedTheme : 'system')}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setTheme(theme === 'system' ? resolvedTheme : 'system');
          }
        }}
        className="flex items-center justify-between rounded-xl border border-[#ECEAF7] bg-[#FAF9FF] px-[0.75rem] py-[0.5rem] transition-colors hover:border-[#CFC8F4] dark:border-[#252338] dark:bg-[#141320] cursor-pointer"
      >
        <div className="flex items-center gap-[0.4375rem] text-[0.6875rem] text-[#5E5978] dark:text-[#A8A3C4]">
          <Monitor className="h-[0.8125rem] w-[0.8125rem] text-[#7A68F0]" />
          <span>
            Auto OS Theme Sync ({' '}
            <strong className="font-bold text-[#1D1B2B] dark:text-white capitalize">
              {resolvedTheme}
            </strong>
            )
          </span>
        </div>
        <PremiumSwitch
          checked={theme === 'system'}
          size="sm"
          ariaLabel="Sync theme with operating system"
        />
      </div>
    </div>
  );
}


