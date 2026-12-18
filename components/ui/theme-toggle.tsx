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
      ? 'bg-gradient-to-r from-[#059669] to-[#10B981] border-[#34D399]/40 dark:from-[#10B981] dark:to-[#D9F99D] reading:from-[#7D521E] reading:to-[#B8803B]'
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
  className,
}: ThemeToggleProps) {
  const { resolvedTheme, isTransitioningTheme, setTheme } = useTheme();

  const activeMeta =
    LUXURY_THEMES.find((t) => t.id === resolvedTheme) || LUXURY_THEMES[0];

  const handleCycleTheme = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextOrder: Record<ResolvedTheme, ResolvedTheme> = {
      light: 'reading',
      reading: 'dark',
      dark: 'light',
    };
    setTheme(nextOrder[resolvedTheme] || 'light');
  };

  const nextMeta =
    resolvedTheme === 'light'
      ? LUXURY_THEMES[1]
      : resolvedTheme === 'reading'
      ? LUXURY_THEMES[2]
      : LUXURY_THEMES[0];

  const isPillLike = variant === 'pill' || variant === 'compact-pill' || showLabels;

  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.92 }}
      transition={{ type: 'spring', stiffness: 520, damping: 26 }}
      onClick={handleCycleTheme}
      aria-label={`Current theme: ${activeMeta.label}. Tap to switch to ${nextMeta.label}`}
      title={`${activeMeta.label} — Tap to switch to ${nextMeta.label}`}
      className={cn(
        'group relative inline-flex items-center justify-center overflow-hidden rounded-full transition-all duration-300 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 cursor-pointer select-none',
        isPillLike
          ? 'h-8 gap-1.5 px-3 text-xs font-semibold'
          : 'h-8 w-8',
        resolvedTheme === 'dark'
          ? 'bg-slate-800/95 text-[#D9F99D] ring-1 ring-slate-700 hover:ring-[#D9F99D]/60 shadow-[0_0_12px_rgba(217,249,157,0.14)]'
          : resolvedTheme === 'reading'
          ? 'bg-[#F4EEDD] text-[#7D521E] ring-1 ring-[#D4BC94] hover:ring-[#A87638] shadow-[0_0_12px_rgba(184,128,59,0.16)]'
          : 'bg-white text-violet-700 ring-1 ring-slate-200 hover:bg-violet-50/70 shadow-2xs',
        className
      )}
    >
      {isTransitioningTheme && (
        <motion.span
          initial={{ scale: 0.6, opacity: 0.7 }}
          animate={{ scale: 1.55, opacity: 0 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 rounded-full bg-violet-400/25 dark:bg-[#D9F99D]/25"
        />
      )}

      <AnimatePresence mode="wait" initial={false}>
        {resolvedTheme === 'light' && (
          <motion.span
            key="sun"
            initial={{ y: 9, opacity: 0, rotate: -65, scale: 0.6 }}
            animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
            exit={{ y: -9, opacity: 0, rotate: 65, scale: 0.6 }}
            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
            className="flex items-center justify-center"
          >
            <Sun className="h-4 w-4 text-amber-500" strokeWidth={2.2} />
          </motion.span>
        )}
        {resolvedTheme === 'reading' && (
          <motion.span
            key="book"
            initial={{ y: 9, opacity: 0, rotate: -40, scale: 0.6 }}
            animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
            exit={{ y: -9, opacity: 0, rotate: 40, scale: 0.6 }}
            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
            className="flex items-center justify-center"
          >
            <BookOpen className="h-4 w-4 text-[#8C5E24]" strokeWidth={2.2} />
          </motion.span>
        )}
        {resolvedTheme === 'dark' && (
          <motion.span
            key="moon"
            initial={{ y: 9, opacity: 0, rotate: 65, scale: 0.6 }}
            animate={{ y: 0, opacity: 1, rotate: 0, scale: 1 }}
            exit={{ y: -9, opacity: 0, rotate: -65, scale: 0.6 }}
            transition={{ type: 'spring', stiffness: 500, damping: 24 }}
            className="flex items-center justify-center"
          >
            <Moon className="h-4 w-4 text-[#D9F99D]" strokeWidth={2.2} />
          </motion.span>
        )}
      </AnimatePresence>

      {isPillLike && (
        <span className="tracking-tight">{activeMeta.shortLabel}</span>
      )}
    </motion.button>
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
      {/* Quick 3-Mode Segmented Gliding Pill Bar */}
      <div
        role="radiogroup"
        aria-label="Quick theme mode switcher"
        className="grid grid-cols-3 gap-1 rounded-xl border border-[#EAE8F6] bg-white p-1 dark:border-[#262438] dark:bg-[#141320] reading:border-[#E2D6C1] reading:bg-[#FBF7EE]"
      >
        {LUXURY_THEMES.map((mode) => {
          const ModeIcon = mode.icon;
          const isSelected = resolvedTheme === mode.id;
          return (
            <button
              key={mode.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => setTheme(mode.id)}
              className={cn(
                'relative flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[0.71875rem] font-semibold transition-colors cursor-pointer select-none',
                isSelected
                  ? 'text-[#3F31AD] dark:text-[#141320] reading:text-[#5E3B12]'
                  : 'text-[#6A6584] hover:text-[#1D1B2B] dark:text-[#9D98B5] dark:hover:text-white reading:text-[#7D6A52] reading:hover:text-[#2B231A]'
              )}
            >
              {isSelected && (
                <motion.span
                  layoutId={`theme-studio-pill-${studioId}`}
                  transition={{ type: 'spring', stiffness: 500, damping: 34 }}
                  className="absolute inset-0 rounded-lg bg-[#EFEAFF] ring-1 ring-[#D4C9FF] dark:bg-[#D9F99D] dark:ring-[#BEF264] reading:bg-[#EADBC2] reading:ring-[#D4BC94]"
                />
              )}
              <ModeIcon className="relative z-10 h-3.5 w-3.5 shrink-0" strokeWidth={2.2} />
              <span className="relative z-10">{mode.shortLabel}</span>
            </button>
          );
        })}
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
                  <p className="mt-[0.125rem] text-[0.6875rem] leading-snug text-[#746F8E] dark:text-[#9C97B8]">
                    {card.subtitle}
                  </p>
                </div>

                <span
                  aria-hidden="true"
                  className={cn(
                    'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                    isActive
                      ? 'border-[#6D5CE7] bg-[#6D5CE7] text-white dark:border-[#D9F99D] dark:bg-[#D9F99D] dark:text-[#141320] reading:border-[#8C5E24] reading:bg-[#8C5E24] reading:text-[#FFFDF9]'
                      : 'border-[#D9D5EC] bg-transparent text-transparent dark:border-[#34314D] reading:border-[#D6C5A9]'
                  )}
                >
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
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


