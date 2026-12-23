'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Flower2,
  HeartCrack,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { SilicaLogo } from '@/components/ui/silica-logo';

interface StoryAct {
  id: number;
  chapter: string;
  label: string;
  imageSrc: string;
  imageAlt: string;
  subtitle: string;
  captionNote: string;
  durationMs: number;
  cameraTransformActive: string;
  cameraTransformIdle: string;
}

const STORY_ACTS: StoryAct[] = [
  {
    id: 0,
    chapter: '01',
    label: 'The Crossing',
    imageSrc: '/assets/404/scene-1-meet.webp',
    imageAlt:
      'Cute anime boy carrying a red rose walking toward a beautiful anime girl along a golden-hour cherry blossom promenade',
    subtitle:
      'Golden hour on the sakura path. One red rose, two footsteps crossing, and a heart racing too fast.',
    captionNote: 'Act 1 · A Chance Encounter',
    durationMs: 3000,
    cameraTransformActive: 'scale(1.055) translate3d(0.8%, -0.6%, 0)',
    cameraTransformIdle: 'scale(1) translate3d(0, 0, 0)',
  },
  {
    id: 1,
    chapter: '02',
    label: 'The Proposal',
    imageSrc: '/assets/404/scene-2-propose.webp',
    imageAlt:
      'Cute anime boy kneeling down on one knee offering a bright red rose like a movie hero to a shocked anime girl',
    subtitle:
      'He dropped to one knee like a classic romance film and held up the rose: "Will you be mine?"',
    captionNote: 'Act 2 · Filmy Confession',
    durationMs: 3200,
    cameraTransformActive: 'scale(1.07) translate3d(-1%, -0.8%, 0)',
    cameraTransformIdle: 'scale(1.01) translate3d(0, 0, 0)',
  },
  {
    id: 2,
    chapter: '03',
    label: 'The Shoe Slap',
    imageSrc: '/assets/404/scene-3-slap.webp',
    imageAlt:
      'Blushing anime girl pulling off her red shoe and swinging it dramatically across the kneeling boy cheek as petals fly',
    subtitle:
      'She slipped off her red shoe in half a second — full-power rejection right across his cheek!',
    captionNote: 'Act 3 · Instant Rejection',
    durationMs: 2600,
    cameraTransformActive: 'scale(1.06) translate3d(0, 0, 0)',
    cameraTransformIdle: 'scale(1.02) translate3d(0, 0, 0)',
  },
  {
    id: 3,
    chapter: '04',
    label: 'Knocked Out',
    imageSrc: '/assets/404/scene-4-fainted.webp',
    imageAlt:
      'Cute anime boy lying knocked out and dizzy with spiral eyes holding his red rose while the beautiful anime girl walks into the sunset',
    subtitle:
      'Fainted flat on the sakura stones. One-sided love ended right here — and so did this page.',
    captionNote: 'Act 4 · 404 Heartbreak',
    durationMs: 0,
    cameraTransformActive: 'scale(1.035) translate3d(0, 0.5%, 0)',
    cameraTransformIdle: 'scale(1.08) translate3d(0, 0, 0)',
  },
];

// Lightweight static GPU-only petal presets (only 7 DOM nodes for locked 60fps on low-end phones)
const SAKURA_PETALS = [
  { left: '8%', size: 10, duration: '7.2s', delay: '0s', opacity: 0.75 },
  { left: '22%', size: 8, duration: '8.4s', delay: '1.6s', opacity: 0.65 },
  { left: '38%', size: 11, duration: '6.8s', delay: '0.8s', opacity: 0.7 },
  { left: '54%', size: 9, duration: '8.9s', delay: '2.4s', opacity: 0.6 },
  { left: '68%', size: 10, duration: '7.6s', delay: '1.1s', opacity: 0.72 },
  { left: '81%', size: 8, duration: '8.1s', delay: '3.1s', opacity: 0.62 },
  { left: '92%', size: 9, duration: '7.4s', delay: '0.4s', opacity: 0.68 },
];

const SYMPATHY_LINES = [
  'Still seeing spinning stars on the sakura path.',
  'He twitched slightly... still clutching the rose.',
  'One cheek is glowing brighter than the sunset.',
  'Legend says he is still waiting for a reply.',
  'Even after 404 rejections, his heart refuses to give up.',
];

export function AnimeNotFoundScene() {
  const router = useRouter();
  const [actIndex, setActIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [slapImpactKey, setSlapImpactKey] = useState<number>(0);
  const [sympathyRoses, setSympathyRoses] = useState<number>(0);

  const currentAct = STORY_ACTS[actIndex] || STORY_ACTS[0];

  // Auto-advance through Acts 0 -> 1 -> 2 -> 3 with exact cinematic timing
  useEffect(() => {
    if (!isPlaying) return;
    const duration = STORY_ACTS[actIndex]?.durationMs ?? 0;
    if (duration <= 0) return;

    const timer = window.setTimeout(() => {
      setActIndex((prev) => {
        const next = Math.min(prev + 1, STORY_ACTS.length - 1);
        if (next === 2) {
          setSlapImpactKey((k) => k + 1);
        }
        return next;
      });
    }, duration);

    return () => window.clearTimeout(timer);
  }, [actIndex, isPlaying]);

  const handleSelectAct = useCallback((index: number) => {
    setActIndex(index);
    if (index === 2) {
      setSlapImpactKey((k) => k + 1);
    }
    setIsPlaying(index < STORY_ACTS.length - 1);
  }, []);

  const [replayNonce, setReplayNonce] = React.useState(0);

  const handleReplay = useCallback(() => {
    setActIndex(0);
    setReplayNonce((n) => n + 1);
    setIsPlaying(true);
  }, []);

  const handleTogglePlay = useCallback(() => {
    if (actIndex === STORY_ACTS.length - 1) {
      setActIndex(0);
      setReplayNonce((n) => n + 1);
      setIsPlaying(true);
      return;
    }
    setIsPlaying((prev) => !prev);
  }, [actIndex]);

  const handleSendSympathyRose = useCallback(() => {
    setSympathyRoses((prev) => prev + 1);
  }, []);

  const sympathyLine =
    sympathyRoses === 0
      ? SYMPATHY_LINES[0]
      : SYMPATHY_LINES[Math.min(sympathyRoses, SYMPATHY_LINES.length - 1)];

  return (
    <div className="min-h-screen w-full bg-[#FBF6F3] text-[#1D1418] dark:bg-[#0F0B10] dark:text-[#F6EFEA] flex flex-col justify-between selection:bg-rose-500/20 selection:text-rose-700 dark:selection:text-rose-200">
      {/* Top Bar Contract: 3 clean zones separated by gap-8 */}
      <header className="w-full border-b border-[#EBDDD7] dark:border-[#241B23]">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-8 px-4 py-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-lg"
          >
            <SilicaLogo size="sm" />
            <span className="text-base font-bold tracking-tight text-[#1D1418] dark:text-[#F6EFEA] whitespace-nowrap shrink-0">
              Silica Messenger
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6B565D] dark:text-[#B9A6AE]"
          >
            <Link
              href="/"
              className="hover:text-[#1D1418] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Home
            </Link>
            <Link
              href="/#features-experience"
              className="hover:text-[#1D1418] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </Link>
            <Link
              href="/#security-architecture"
              className="hover:text-[#1D1418] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Privacy
            </Link>
            <Link
              href="/#support-center"
              className="hover:text-[#1D1418] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Support
            </Link>
          </nav>

          <div className="flex items-center shrink-0">
            <Link
              href="/"
              className="inline-flex min-h-[40px] items-center justify-center rounded-xl bg-[#1D1418] px-4 py-2 text-xs font-semibold text-[#FBF6F3] hover:bg-[#35242B] dark:bg-[#F6EFEA] dark:text-[#140E13] dark:hover:bg-white transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
            >
              Open Messenger
            </Link>
          </div>
        </div>
      </header>

      {/* Main Cinematic 404 Showcase */}
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
        <div className="grid w-full grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-10">
          {/* LEFT 7 COLUMNS: 60fps Animated Romantic Anime Cinema Stage */}
          <section
            aria-label="One-sided love anime story animation"
            className="lg:col-span-7 flex flex-col gap-3.5"
          >
            {/* Widescreen 16:9 Anime Film Frame */}
            <div
              className={`relative aspect-video w-full overflow-hidden rounded-2xl border border-[#E6D4CD] bg-[#21151B] shadow-[0_24px_60px_-24px_rgba(128,36,64,0.28)] dark:border-[#32232D] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.65)] [contain:layout_paint] ${
                actIndex === 2 ? 'animate-slap-shake' : ''
              }`}
            >
              {/* All 4 High-Resolution Anime Scenes Pre-Mounted for 0ms Frame-Drop Transitions */}
              {STORY_ACTS.map((act, idx) => {
                const isActive = idx === actIndex;
                return (
                  <div
                    key={act.id}
                    aria-hidden={!isActive}
                    style={{
                      opacity: isActive ? 1 : 0,
                      transitionDuration: idx === 2 ? '160ms' : '480ms',
                    }}
                    className="pointer-events-none absolute inset-0 transition-opacity ease-out will-change-[opacity]"
                  >
                    <div
                      style={{
                        transform: isActive
                          ? act.cameraTransformActive
                          : act.cameraTransformIdle,
                        transitionDuration:
                          idx === 2 ? '260ms' : idx === 3 ? '3600ms' : '3100ms',
                      }}
                      className="relative h-full w-full transition-transform ease-out will-change-transform"
                    >
                      <Image
                        src={act.imageSrc}
                        alt={act.imageAlt}
                        fill
                        priority
                        quality={84}
                        sizes="(max-width: 1024px) 100vw, 720px"
                        referrerPolicy="no-referrer"
                        className="object-cover object-center select-none"
                      />
                    </div>
                  </div>
                );
              })}

              {/* Lightweight GPU-Only Drifting Sakura Petals (7 nodes, transform+opacity only) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 overflow-hidden"
              >
                {SAKURA_PETALS.map((petal, idx) => (
                  <span
                    key={idx}
                    className="animate-sakura-petal absolute -top-4 rounded-tl-[70%] rounded-br-[70%] rounded-tr-[20%] rounded-bl-[20%] bg-gradient-to-br from-[#FFD6E4] to-[#FB8FB2]"
                    style={
                      {
                        left: petal.left,
                        width: `${petal.size}px`,
                        height: `${Math.round(petal.size * 0.65)}px`,
                        '--petal-duration': petal.duration,
                        '--petal-delay': petal.delay,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </div>

              {/* Brief Anime Impact Flash on Act 3 Shoe Slap */}
              {actIndex === 2 && (
                <div
                  key={`flash-${slapImpactKey}`}
                  aria-hidden="true"
                  className="animate-slap-flash pointer-events-none absolute inset-0 bg-white"
                />
              )}

              {/* Subtle Top-Left Film Act Watermark & Top-Right Playback Controls */}
              <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between bg-gradient-to-b from-black/55 via-black/20 to-transparent px-4 pt-3.5 pb-8">
                <div className="flex items-center gap-2 text-xs font-medium text-white/95">
                  <span className="font-mono tabular-nums tracking-tight text-rose-200">
                    {currentAct.chapter} / 04
                  </span>
                  <span aria-hidden="true" className="text-white/50">
                    ·
                  </span>
                  <span className="truncate">{currentAct.captionNote}</span>
                </div>

                <div className="pointer-events-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    aria-label={isPlaying && actIndex < 3 ? 'Pause story' : 'Play story'}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-black/45 text-white hover:bg-black/65 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    {isPlaying && actIndex < 3 ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 translate-x-[1px]" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleReplay}
                    aria-label="Replay story from start"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-black/45 text-white hover:bg-black/65 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Bottom Cinema Scrim with Anime Movie Subtitles */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 via-black/50 to-transparent px-4 pt-12 pb-4 sm:px-6 sm:pb-5">
                <AnimatePresence mode="wait">
                  <motion.p
                    key={currentAct.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                    className="max-w-2xl text-sm font-medium leading-relaxed text-white sm:text-[15px]"
                  >
                    {currentAct.subtitle}
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>

            {/* Interactive 4-Act Story Chapter Strip */}
            <div
              role="tablist"
              aria-label="Story acts"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {STORY_ACTS.map((act, idx) => {
                const isActive = idx === actIndex;
                const isPassed = idx < actIndex;
                return (
                  <button
                    key={act.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectAct(idx)}
                    className={`group relative flex min-h-[44px] flex-col items-start justify-center overflow-hidden rounded-xl border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                      isActive
                        ? 'border-rose-400/80 bg-white text-[#1D1418] dark:border-rose-500/60 dark:bg-[#1B131C] dark:text-white'
                        : 'border-[#E8DBD5] bg-[#F5EDE8]/70 text-[#6B565D] hover:border-[#D9C4BC] hover:bg-white dark:border-[#241B23] dark:bg-[#161017] dark:text-[#9D8A93] dark:hover:bg-[#1D151E]'
                    }`}
                  >
                    <div className="flex w-full items-center gap-1.5 text-xs font-semibold">
                      <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                        {act.chapter}.
                      </span>
                      <span className="truncate whitespace-nowrap">{act.label}</span>
                    </div>

                    {/* GPU ScaleX Progress Track */}
                    <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-[#E6D6D0] dark:bg-[#2B2029]">
                      {isPassed && (
                        <div className="h-full w-full bg-rose-500 dark:bg-rose-400" />
                      )}
                      {isActive && act.durationMs > 0 && isPlaying && (
                        <div
                          key={`bar-${act.id}-${slapImpactKey}-${replayNonce}`}
                          style={
                            {
                              '--act-duration': `${act.durationMs}ms`,
                            } as React.CSSProperties
                          }
                          className="animate-act-progress h-full w-full bg-rose-600 dark:bg-rose-400"
                        />
                      )}
                      {isActive && (act.durationMs === 0 || !isPlaying) && (
                        <div className="h-full w-full bg-rose-600 dark:bg-rose-400" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* RIGHT 5 COLUMNS: Clean Romantic Editorial 404 Copy & Actions */}
          <section className="lg:col-span-5 flex flex-col items-start">
            {/* Unboxed Metadata Line (Zero Pill Discipline) */}
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#7C5A64] dark:text-[#C59CA9]">
              <span className="font-mono font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                Error 404
              </span>
              <span aria-hidden="true">·</span>
              <span>One-Sided Love</span>
              <span aria-hidden="true">·</span>
              <span>Page Not Found</span>
            </div>

            {/* Expressive Headline with Balance */}
            <h1 className="mt-3 text-[clamp(2rem,3.6vw,3.15rem)] font-bold leading-[1.1] tracking-tight text-[#1D1418] dark:text-[#FAF3EE] [text-wrap:balance]">
              She walked away — and took this page with her.
            </h1>

            <p className="mt-4 max-w-[46ch] text-[15px] leading-relaxed text-[#5C4A50] dark:text-[#B8A5AD]">
              He brought a red rose, knelt like a movie hero, and still caught her shoe straight across the cheek. Just like his confession, the link you followed doesn&apos;t exist here.
            </p>

            {/* Hairline Divider + Interactive Sympathy Rose Bar */}
            <div className="mt-6 w-full border-y border-[#EADCD6] py-4 dark:border-[#251C24]">
              <div className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#1D1418] dark:text-[#F6EFEA]">
                    <HeartCrack className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>Boy&apos;s Recovery Status</span>
                    {sympathyRoses > 0 && (
                      <>
                        <span aria-hidden="true" className="text-[#B59EA6]">
                          ·
                        </span>
                        <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                          {sympathyRoses} {sympathyRoses === 1 ? 'rose' : 'roses'}
                        </span>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#6B565D] dark:text-[#A9959E]">
                    {sympathyLine}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleSendSympathyRose}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl border border-rose-300/80 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 active:scale-[0.97] dark:border-rose-500/35 dark:bg-rose-950/50 dark:text-rose-200 dark:hover:bg-rose-900/50 transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
                >
                  <Flower2 className="h-3.5 w-3.5" />
                  <span>Send Rose</span>
                </button>
              </div>
            </div>

            {/* Single Dominant Primary CTA + Quiet Secondary Control */}
            <div className="mt-7 flex w-full flex-wrap items-center gap-3">
              <Link
                href="/"
                className="inline-flex min-h-[46px] flex-1 sm:flex-none items-center justify-center gap-2 rounded-xl bg-rose-600 px-6 py-3 text-sm font-semibold text-white hover:bg-rose-500 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0F0B10]"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Return to Messenger</span>
              </Link>

              <button
                type="button"
                onClick={handleReplay}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-[#DFCFC8] bg-white px-5 py-3 text-sm font-semibold text-[#2A1D22] hover:bg-[#F7EFEA] active:scale-[0.98] dark:border-[#2F232D] dark:bg-[#19121A] dark:text-[#F2E9E4] dark:hover:bg-[#231924] transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Replay Scene</span>
              </button>
            </div>
          </section>
        </div>
      </main>

      {/* Quiet Editorial Footer */}
      <footer className="w-full border-t border-[#EBDDD7] dark:border-[#241B23]">
        <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-4 text-xs text-[#7A636B] dark:text-[#8E7A83] sm:px-6 lg:px-8">
          <span suppressHydrationWarning>© {new Date().getFullYear()} Silica Messenger · CrosX Dev Studio</span>
          <button
            type="button"
            onClick={() => router.back()}
            className="font-medium text-[#5C4A50] hover:text-[#1D1418] dark:text-[#B8A5AD] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
          >
            Go Back
          </button>
        </div>
      </footer>
    </div>
  );
}
