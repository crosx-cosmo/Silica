'use client';

import * as React from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCheck,
  Clock,
  Fingerprint,
  Globe,
  HardDrive,
  Layers,
  Lock,
  MessageSquare,
  Mic,
  MonitorUp,
  Paperclip,
  Phone,
  Play,
  Send,
  Shield,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Video,
  Volume2,
} from 'lucide-react';
import { SilicaLogo } from '@/components/ui/silica-logo';
import { ThemeToggle } from '@/components/ui/theme-toggle';

export interface SilicaLandingPageProps {
  onNavigateAuth: (initialMode: 'login' | 'signup') => void;
  isAuthenticated?: boolean;
  userDisplayName?: string;
  onEnterWorkspace?: () => void;
}

type GalleryCategoryId = 'all' | 'chat' | 'call' | 'stories';

const WAVEFORM_BARS = [
  32, 58, 76, 45, 90, 65, 84, 50, 95, 72, 44, 68, 88, 60, 78, 92, 54, 40, 74, 86, 62, 48, 70, 52,
];

const TESTIMONIALS = [
  {
    name: 'Oyshe Sen',
    role: 'Product Designer & Creative Lead',
    handle: '@oyshe_sen',
    quote:
      'Opening any conversation lands directly at the newest message with effortless Framer Motion fluidity. The visual balance across Light, Dark, and Reading mode feels genuinely handcrafted.',
    initials: 'OS',
    gradient: 'from-[#FF6B35] to-[#F7931E]',
  },
  {
    name: 'Ankan Karmakar',
    role: 'Security & Distributed Systems Engineer',
    handle: '@ankan_karmakar',
    quote:
      'Built-in High Security message protection paired with Biometric Device Lock makes Silica my primary messenger for sensitive team discussions.',
    initials: 'AK',
    gradient: 'from-[#7C5CFC] to-[#5B3DF5]',
  },
  {
    name: 'Akbarul Islam',
    role: 'Creative Director',
    handle: '@akbarul_islam',
    quote:
      'The vocal presence boost on audio calls and high-bitrate 60fps screen sharing during video sessions completely replaced our heavy desktop meeting tools.',
    initials: 'AI',
    gradient: 'from-emerald-500 to-teal-600',
  },
  {
    name: 'Santanu Patra',
    role: 'Full-Stack Architect',
    handle: '@santanu_patra',
    quote:
      'Read receipts only mark as Seen when the recipient actually opens the chat, and bi-directional blocking immediately shields stories, profile photos, and online status.',
    initials: 'SP',
    gradient: 'from-pink-500 to-rose-600',
  },
  {
    name: 'Kamalendu Jana',
    role: 'Media & Audio Producer',
    handle: '@kamalendu_jana',
    quote:
      'Creator-owned call recording and instant photo, video, and document attachments work flawlessly even when switching between Wi-Fi and mobile data.',
    initials: 'KJ',
    gradient: 'from-amber-500 to-orange-600',
  },
  {
    name: 'Sankhajyoti Roy Samanta',
    role: 'Principal Systems Consultant',
    handle: '@sankhajyoti_roy',
    quote:
      'From 24-hour ephemeral stories with live emoji reactions to encrypted JSON and PDF chat archival exports, every workflow in Silica feels cohesive and fast.',
    initials: 'SR',
    gradient: 'from-indigo-500 to-purple-600',
  },
] as const;

export function SilicaLandingPage({
  onNavigateAuth,
  isAuthenticated = false,
  onEnterWorkspace,
}: SilicaLandingPageProps) {
  const [activeGalleryCategory, setActiveGalleryCategory] =
    React.useState<GalleryCategoryId>('all');
  const [isPlayingDemoVoice, setIsPlayingDemoVoice] = React.useState(false);
  const prefersReducedMotion = useReducedMotion();

  const handleActionClick = (mode: 'login' | 'signup') => {
    if (isAuthenticated && onEnterWorkspace) {
      onEnterWorkspace();
      return;
    }
    onNavigateAuth(mode);
  };

  const scrollToSection = (sectionId: string) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const showChatGallery =
    activeGalleryCategory === 'all' || activeGalleryCategory === 'chat';
  const showCallGallery =
    activeGalleryCategory === 'all' || activeGalleryCategory === 'call';
  const showStoriesGallery =
    activeGalleryCategory === 'all' || activeGalleryCategory === 'stories';

  return (
    <div className="min-h-viewport-safe relative w-full max-w-[100vw] overflow-x-hidden bg-[#FAF9F6] text-[#181623] selection:bg-[#FF6B35]/20 selection:text-[#FF6B35] dark:bg-[#0B0B13] dark:text-[#F4F3FA]">
      {/* Top Atmospheric Coral-Peach-Lavender Aurora Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[55rem] w-full overflow-hidden"
      >
        <div
          className="absolute -top-40 left-1/2 h-[40rem] w-[80rem] -translate-x-1/2 rounded-full opacity-75 blur-[120px] dark:opacity-35"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, rgba(255, 132, 75, 0.38) 0%, rgba(255, 179, 138, 0.28) 38%, rgba(168, 128, 255, 0.24) 70%, transparent 100%)',
          }}
        />
        <div
          className="absolute top-[22.5rem] right-[-10%] h-[26.25rem] w-[32.5rem] rounded-full opacity-60 blur-[110px] dark:opacity-25"
          style={{
            background:
              'radial-gradient(circle, rgba(255, 107, 53, 0.32) 0%, rgba(124, 92, 252, 0.22) 70%, transparent 100%)',
          }}
        />
      </div>

      {/* Sticky Navigation Header */}
      <header className="sticky top-0 z-50 w-full border-b border-black/[0.06] bg-white/85 backdrop-blur-xl transition-colors dark:border-white/[0.08] dark:bg-[#0D0D17]/85">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:h-18 sm:gap-3 sm:px-6 lg:px-8">
          {/* Left: Silica Brand with Rotating Circle Neon Time RGB Logo */}
          <div className="flex min-w-0 shrink-0 items-center">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="group flex items-center gap-2.5 text-left focus:outline-none sm:gap-3 cursor-pointer"
            >
              <SilicaLogo size="sm" showNeonRgbRing />
              <div className="flex flex-col">
                <span className="text-base leading-tight font-extrabold tracking-tight text-[#181623] sm:text-lg dark:text-white">
                  Silica
                </span>
                <p className="hidden text-[0.65625rem] leading-tight font-medium tracking-wide text-[#6E6A85] min-[400px]:block dark:text-[#9D99B8]">
                  Private Real-Time Messenger
                </p>
              </div>
            </button>
          </div>

          {/* Center: Single-line navigation links */}
          <nav className="hidden items-center gap-7 lg:flex">
            <button
              type="button"
              onClick={() => scrollToSection('features-experience')}
              className="text-sm font-semibold text-[#4B4763] transition-colors hover:text-[#FF6B35] dark:text-[#C5C2DC] dark:hover:text-[#FF8559] cursor-pointer"
            >
              Features
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('messenger-gallery')}
              className="text-sm font-semibold text-[#4B4763] transition-colors hover:text-[#FF6B35] dark:text-[#C5C2DC] dark:hover:text-[#FF8559] cursor-pointer"
            >
              Gallery
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('bento-architecture')}
              className="text-sm font-semibold text-[#4B4763] transition-colors hover:text-[#FF6B35] dark:text-[#C5C2DC] dark:hover:text-[#FF8559] cursor-pointer"
            >
              Security
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('security-tiers')}
              className="text-sm font-semibold text-[#4B4763] transition-colors hover:text-[#FF6B35] dark:text-[#C5C2DC] dark:hover:text-[#FF8559] cursor-pointer"
            >
              Pricing
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('community-love')}
              className="text-sm font-semibold text-[#4B4763] transition-colors hover:text-[#FF6B35] dark:text-[#C5C2DC] dark:hover:text-[#FF8559] cursor-pointer"
            >
              Community
            </button>
          </nav>

          {/* Right: Aligned Theme Toggle + Get Started Free CTA */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <div className="flex items-center">
              <ThemeToggle variant="pill" />
            </div>
            <motion.button
              whileHover={{ y: -1, scale: 1.01 }}
              whileTap={{ scale: 0.98 }}
              type="button"
              onClick={() => handleActionClick('signup')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF6B35] to-[#F7931E] px-3 py-2 text-xs font-bold text-white shadow-[0_10px_24px_-6px_rgba(255,107,53,0.55)] transition-shadow hover:shadow-[0_14px_28px_-6px_rgba(255,107,53,0.7)] sm:px-5 sm:py-2.5 sm:text-sm cursor-pointer"
            >
              <span>Get Started</span>
              <span className="hidden sm:inline">Free</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </motion.button>
          </div>
        </div>
      </header>

      {/* ===================================================================== */}
      {/* SECTION 1: SPLIT HERO SECTION                                         */}
      {/* ===================================================================== */}
      <section className="relative z-10 mx-auto w-full max-w-7xl px-4 pt-7 pb-12 sm:px-6 sm:pt-10 sm:pb-16 lg:px-8 lg:pt-16 lg:pb-24">
        <div className="grid w-full grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-10">
          {/* Left Column: Headline, Value Proposition, CTAs & Rating Proof */}
          <motion.div
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="w-full text-center sm:text-left lg:col-span-6"
          >
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : { y: [0, -2.5, 0] }
              }
              transition={{
                duration: 4.4,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
              whileHover={{ scale: 1.035, y: -3 }}
              whileTap={{ scale: 0.985 }}
              className="mb-4 inline-flex max-w-full cursor-default items-center justify-center gap-2 rounded-lg border border-[#FF6B35]/25 bg-white/90 px-3 py-1.5 text-[0.65rem] font-extrabold tracking-wide text-[#FF6B35] shadow-xs transition-shadow hover:shadow-[0_8px_22px_-8px_rgba(255,107,53,0.45)] sm:justify-start sm:text-xs dark:border-[#FF6B35]/30 dark:bg-[#171625]/90"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">OFFICIAL PERSONAL ENCRYPTION WEB MESSENGER</span>
            </motion.div>

            <h1 className="text-[clamp(2rem,1.5rem+2.5vw,3.55rem)] leading-[1.1] font-black tracking-tight text-[#181623] dark:text-white">
              Let&apos;s Connect{' '}
              <span className="block">with Your Circle</span>
              <span className="bg-gradient-to-r from-[#FF6B35] via-[#F7931E] to-[#7C5CFC] bg-clip-text text-transparent">
                in Real Time.
              </span>
            </h1>

            <p className="mx-auto mt-4 w-full max-w-xl text-[clamp(0.925rem,0.86rem+0.35vw,1.125rem)] leading-relaxed text-[#585472] sm:mx-0 sm:mt-5 dark:text-[#ACA8C8]">
              Experience ultra-fast private messaging, crystal-clear HD video &amp; noise-canceled vocal calls,
              ephemeral 24-hour stories, and automatic{' '}
              <span className="font-semibold text-[#181623] dark:text-white">High Security protection</span>{' '}
              from any browser without interruption.
            </p>

            {/* Primary & Secondary Action Buttons */}
            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:justify-start sm:gap-4">
              <motion.button
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={() => handleActionClick('signup')}
                className="group inline-flex w-full items-center justify-center gap-3 rounded-2xl bg-gradient-to-r from-[#FF6B35] to-[#F7931E] px-6 py-3.5 text-sm font-extrabold text-white shadow-[0_16px_36px_-8px_rgba(255,107,53,0.55)] transition-shadow hover:shadow-[0_20px_42px_-8px_rgba(255,107,53,0.72)] sm:w-auto sm:px-7 sm:py-4 sm:text-base cursor-pointer"
              >
                <span>Start Chatting Now</span>
                <ArrowRight className="h-5 w-5 transition-transform group-hover:translate-x-1" />
              </motion.button>

              <motion.button
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={() => handleActionClick('login')}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl border border-black/10 bg-white/90 px-6 py-3.5 text-sm font-bold text-[#181623] shadow-xs transition-all hover:border-[#FF6B35]/40 hover:bg-white sm:w-auto sm:py-4 sm:text-base dark:border-white/15 dark:bg-[#171626] dark:text-white dark:hover:border-[#FF6B35]/50 cursor-pointer"
              >
                <Lock className="h-4 w-4 text-[#FF6B35]" />
                <span>Login to Account</span>
              </motion.button>
            </div>

            {/* Social Proof Metrics Bar */}
            <div className="mt-8 grid grid-cols-1 gap-4 rounded-2xl border border-black/[0.06] bg-white/70 p-4 backdrop-blur-sm sm:mt-10 sm:flex sm:flex-wrap sm:items-center sm:gap-8 sm:border-0 sm:bg-transparent sm:p-0 sm:pt-2 dark:border-white/[0.08] dark:bg-[#141322]/70 sm:dark:bg-transparent">
              <div className="flex items-center justify-center gap-3.5 sm:justify-start">
                <div className="flex -space-x-3">
                  {[
                    { initials: 'OS', bg: 'from-[#FF6B35] to-[#F7931E]' },
                    { initials: 'AK', bg: 'from-[#7C5CFC] to-[#5B3DF5]' },
                    { initials: 'AI', bg: 'from-[#10B981] to-[#059669]' },
                    { initials: 'SP', bg: 'from-[#EC4899] to-[#DB2777]' },
                  ].map((av, idx) => (
                    <div
                      key={idx}
                      className={`flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#FAF9F6] bg-gradient-to-br ${av.bg} text-xs font-extrabold text-white shadow-sm sm:h-11 sm:w-11 dark:border-[#0B0B13]`}
                    >
                      {av.initials}
                    </div>
                  ))}
                </div>
                <div className="text-left">
                  <p className="text-lg font-black tracking-tight text-[#181623] sm:text-xl dark:text-white">
                    2,490+
                  </p>
                  <p className="text-xs font-semibold text-[#6E6A85] dark:text-[#9D99B8]">
                    Active Communicators
                  </p>
                </div>
              </div>

              <div className="hidden h-9 w-px bg-black/10 sm:block dark:bg-white/10" />

              <div className="flex flex-col items-center border-t border-black/[0.06] pt-3 sm:items-start sm:border-0 sm:pt-0 dark:border-white/[0.08]">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-black tracking-tight text-[#181623] sm:text-xl dark:text-white">
                    4.9/5
                  </span>
                  <div className="flex items-center gap-0.5 text-[#F59E0B]">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <Star key={i} className="h-4 w-4 fill-current" />
                    ))}
                  </div>
                </div>
                <p className="text-xs font-semibold text-[#6E6A85] dark:text-[#9D99B8]">
                  Verified High Security Satisfaction
                </p>
              </div>
            </div>
          </motion.div>

          {/* Right Column: Warm Coral-Orange Studio Circle + Floating Glassmorphic Real-Time Chat Cards */}
          <motion.div
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="relative flex w-full items-center justify-center lg:col-span-6"
          >
            <div className="relative mx-auto flex w-full max-w-[33.75rem] flex-col items-center justify-center gap-3 py-2 sm:py-4">
              <div className="relative flex w-full max-w-[20.5rem] items-center justify-center py-4 sm:h-[26.875rem] sm:w-[26.875rem] sm:max-w-none sm:py-0">
                <div className="pointer-events-none absolute inset-3 rounded-full bg-gradient-to-tr from-[#FF6B35] via-[#FF8C42] to-[#FFB36B] opacity-90 shadow-[0_24px_70px_-15px_rgba(255,107,53,0.5)] sm:inset-4" />
                <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-dashed border-[#181623]/25 dark:border-white/25" />

                {/* Central Interactive Phone / Live Conversation Card */}
                <motion.div
                  whileHover={{ y: -4 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 22 }}
                  className="relative z-10 w-full max-w-[18.5rem] overflow-hidden rounded-[1.75rem] border border-white/60 bg-white/95 p-4 shadow-[0_28px_60px_-15px_rgba(24,22,35,0.35)] backdrop-blur-xl sm:w-[19.5rem] sm:max-w-none dark:border-white/15 dark:bg-[#141322]/95"
                >
                  <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/[0.08]">
                    <div className="flex items-center gap-2.5">
                      <div className="relative">
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#7C5CFC] to-[#EC4899] text-xs font-extrabold text-white">
                          OS
                        </div>
                        <span className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500 dark:border-[#141322]" />
                      </div>
                      <div>
                        <p className="text-xs font-extrabold text-[#181623] dark:text-white">
                          Oyshe Sen
                        </p>
                        <p className="text-[0.625rem] font-semibold text-emerald-600 dark:text-emerald-400">
                          Online · High Security
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleActionClick('login')}
                        title="Start HD Audio Call"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#FF6B35]/12 text-[#FF6B35] transition-transform hover:scale-105 cursor-pointer"
                      >
                        <Phone className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleActionClick('login')}
                        title="Start HD Video Call"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#7C5CFC]/12 text-[#7C5CFC] transition-transform hover:scale-105 cursor-pointer"
                      >
                        <Video className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Conversation Bubbles inside Phone Card */}
                  <div className="mt-3.5 space-y-2.5">
                    <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-[#F3F2F8] px-3.5 py-2.5 text-xs font-medium text-[#181623] dark:bg-[#1E1C30] dark:text-[#F4F3FA]">
                      Hey! Are we ready for the encrypted design review call on{' '}
                      <span className="font-bold text-[#FF6B35]">Silica</span>?
                      <span className="mt-1 block text-[0.5625rem] text-[#7D7897]">10:44 AM</span>
                    </div>

                    <div className="ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-[#FF6B35] to-[#F7931E] px-3.5 py-2.5 text-xs font-semibold text-white shadow-sm">
                      Sharing my screen &amp; encrypted design files right now!
                      <div className="mt-1 flex items-center justify-end gap-1 text-[0.5625rem] text-white/85">
                        <span>10:45 AM</span>
                        <CheckCheck className="h-3 w-3" />
                      </div>
                    </div>

                    {/* Interactive Voice Note Strip */}
                    <div className="flex items-center gap-2.5 rounded-2xl border border-black/[0.06] bg-[#FAF9F6] px-3 py-2 dark:border-white/10 dark:bg-[#1A182B]">
                      <button
                        type="button"
                        onClick={() => setIsPlayingDemoVoice((v) => !v)}
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FF6B35] text-white shadow-xs cursor-pointer"
                      >
                        <Play className="h-3 w-3 fill-current" />
                      </button>
                      <div className="flex flex-1 items-center gap-[0.125rem]">
                        {WAVEFORM_BARS.slice(0, 18).map((height, i) => (
                          <span
                            key={i}
                            className={`w-1 rounded-full transition-all ${
                              isPlayingDemoVoice || i < 10
                                ? 'bg-[#FF6B35]'
                                : 'bg-black/15 dark:bg-white/20'
                            }`}
                            style={{ height: `${Math.max(6, Math.round(height * 0.22))}px` }}
                          />
                        ))}
                      </div>
                      <span className="font-mono text-[0.625rem] font-bold text-[#6E6A85] dark:text-[#ACA8C8]">
                        0:19
                      </span>
                    </div>
                  </div>

                  {/* Bottom Quick Reply Prompt */}
                  <button
                    type="button"
                    onClick={() => handleActionClick('signup')}
                    className="mt-3.5 flex w-full items-center justify-between rounded-xl border border-black/[0.07] bg-[#F7F6FB] px-3 py-2 text-left text-[0.6875rem] font-medium text-[#7D7897] transition-colors hover:border-[#FF6B35]/40 dark:border-white/10 dark:bg-[#1D1B2E] dark:text-[#9D99B8] cursor-pointer"
                  >
                    <span>Reply instantly on Silica...</span>
                    <Send className="h-3.5 w-3.5 text-[#FF6B35]" />
                  </button>
                </motion.div>

                {/* Desktop Floating Glassmorphic Pop-out Bubble 1 (Bottom-Left) */}
                <motion.div
                  initial={{ opacity: 0, x: -20, y: 8 }}
                  animate={{ opacity: 1, x: 0, y: 0 }}
                  transition={{ delay: 0.25, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="hidden xl:block xl:absolute xl:-bottom-3 xl:-left-12 z-20 will-change-transform"
                >
                  <motion.div
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : { y: [0, -7, 0], rotate: [0, -0.6, 0.3, 0] }
                    }
                    transition={{
                      duration: 5.2,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="will-change-transform"
                  >
                    <motion.div
                      whileHover={{ scale: 1.045, y: -5, rotate: 0 }}
                      whileTap={{ scale: 0.985 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 22, mass: 0.75 }}
                      className="flex max-w-[15rem] cursor-default items-start gap-2.5 rounded-2xl border border-white/80 bg-white/92 p-3 shadow-[0_18px_40px_-10px_rgba(24,22,35,0.22)] backdrop-blur-md transition-shadow hover:shadow-[0_24px_50px_-10px_rgba(16,185,129,0.28)] dark:border-white/15 dark:bg-[#171628]/92 dark:hover:shadow-[0_24px_50px_-10px_rgba(16,185,129,0.22)]"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10B981] to-[#047857] text-xs font-extrabold text-white shadow-xs">
                        AK
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-extrabold text-[#181623] dark:text-white">
                            Ankan Karmakar
                          </p>
                          <span className="text-[0.5625rem] font-bold text-emerald-600 dark:text-emerald-400">
                            Verified
                          </span>
                        </div>
                        <p className="mt-0.5 text-[0.6875rem] leading-snug text-[#585472] dark:text-[#C5C2DC]">
                          &ldquo;Private High Security protection with crystal-clear vocal calls!&rdquo;
                        </p>
                      </div>
                    </motion.div>
                  </motion.div>
                </motion.div>

                {/* Desktop Floating Glassmorphic Pop-out Bubble 2 (Top-Right) */}
                <motion.div
                  initial={{ opacity: 0, x: 20, y: -8 }}
                  animate={{ opacity: 1, x: 0, y: 0 }}
                  transition={{ delay: 0.35, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="hidden xl:block xl:absolute xl:-top-2 xl:-right-10 z-20 will-change-transform"
                >
                  <motion.div
                    animate={
                      prefersReducedMotion
                        ? undefined
                        : { y: [0, -8, 0], rotate: [0, 0.65, -0.3, 0] }
                    }
                    transition={{
                      duration: 6.0,
                      delay: 0.6,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }}
                    className="will-change-transform"
                  >
                    <motion.div
                      whileHover={{ scale: 1.045, y: -5, rotate: 0 }}
                      whileTap={{ scale: 0.985 }}
                      transition={{ type: 'spring', stiffness: 360, damping: 22, mass: 0.75 }}
                      className="flex max-w-[14.5rem] cursor-default items-start gap-2.5 rounded-2xl border border-white/80 bg-white/92 p-3 shadow-[0_18px_40px_-10px_rgba(24,22,35,0.22)] backdrop-blur-md transition-shadow hover:shadow-[0_24px_50px_-10px_rgba(255,107,53,0.3)] dark:border-white/15 dark:bg-[#171628]/92 dark:hover:shadow-[0_24px_50px_-10px_rgba(255,107,53,0.25)]"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6B35] to-[#EC4899] text-xs font-extrabold text-white shadow-xs">
                        AI
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-[#181623] dark:text-white">
                          Akbarul Islam
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] leading-snug text-[#585472] dark:text-[#C5C2DC]">
                          &ldquo;Instant 60fps screen share &amp; zero-delay media attachments.&rdquo;
                        </p>
                      </div>
                    </motion.div>
                  </motion.div>
                </motion.div>
              </div>

              {/* Mobile/Tablet-Aligned Glassmorphic Pop-out Cards (Cleanly Stacked Below Phone) */}
              <div className="grid w-full max-w-[19.5rem] grid-cols-1 gap-2.5 xl:hidden">
                <motion.div
                  whileHover={{ y: -3, scale: 1.025 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                  className="flex items-start gap-2.5 rounded-2xl border border-black/[0.07] bg-white/95 p-3 shadow-sm transition-shadow hover:shadow-md dark:border-white/15 dark:bg-[#171628]/95"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#10B981] to-[#047857] text-xs font-extrabold text-white">
                    AK
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-xs font-extrabold text-[#181623] dark:text-white">
                        Ankan Karmakar
                      </p>
                      <span className="text-[0.5625rem] font-bold text-emerald-600 dark:text-emerald-400">
                        Verified
                      </span>
                    </div>
                    <p className="mt-0.5 text-[0.6875rem] leading-snug text-[#585472] dark:text-[#C5C2DC]">
                      &ldquo;Private High Security protection with crystal-clear vocal calls!&rdquo;
                    </p>
                  </div>
                </motion.div>

                <motion.div
                  whileHover={{ y: -3, scale: 1.025 }}
                  whileTap={{ scale: 0.985 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 22 }}
                  className="flex items-start gap-2.5 rounded-2xl border border-black/[0.07] bg-white/95 p-3 shadow-sm transition-shadow hover:shadow-md dark:border-white/15 dark:bg-[#171628]/95"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6B35] to-[#EC4899] text-xs font-extrabold text-white">
                    AI
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-extrabold text-[#181623] dark:text-white">
                      Akbarul Islam
                    </p>
                    <p className="mt-0.5 text-[0.6875rem] leading-snug text-[#585472] dark:text-[#C5C2DC]">
                      &ldquo;Instant 60fps screen share &amp; zero-delay media attachments.&rdquo;
                    </p>
                  </div>
                </motion.div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 2: "FEATURES FOR A BETTER EXPERIENCE" 3-CARD STRIP            */}
      {/* ===================================================================== */}
      <section
        id="features-experience"
        className="relative z-10 border-y border-black/[0.06] bg-[#F3F2F8]/80 py-16 dark:border-white/[0.07] dark:bg-[#100F1C]/80"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-extrabold tracking-widest text-[#FF6B35] uppercase">
              BUILT FOR EVERY SCENARIO
            </p>
            <h2 className="mt-2 text-2xl font-black tracking-tight text-[#181623] sm:text-3xl dark:text-white">
              Features For a Better Experience
            </h2>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                icon: Video,
                iconBg: 'bg-[#FF6B35]/15 text-[#FF6B35]',
                title: 'High Quality Video & Clear Audio',
                description:
                  'Adaptive High Quality Video Calls with real-time screen sharing, vocal presence boost, and creator-owned call recording.',
              },
              {
                icon: Clock,
                iconBg: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
                title: 'Save Your Time & Instant Sync',
                description:
                  'Conversations open directly at the latest message with smooth animations, accurate read receipts, and instant media & document delivery.',
              },
              {
                icon: ShieldCheck,
                iconBg: 'bg-[#7C5CFC]/15 text-[#7C5CFC]',
                title: 'Keep Safe & Private',
                description:
                  'Protected by High Security message locking, Biometric Passkey vault protection, and strict two-way contact blocking.',
              },
            ].map((feat, idx) => {
              const Icon = feat.icon;
              return (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, margin: '-40px' }}
                  transition={{ duration: 0.4, delay: idx * 0.08 }}
                  whileHover={{ y: -4 }}
                  className="group rounded-2xl border border-black/[0.06] bg-white p-6 shadow-xs transition-shadow hover:shadow-md dark:border-white/[0.08] dark:bg-[#161525]"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${feat.iconBg}`}
                    >
                      <Icon className="h-6 w-6" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[#181623] dark:text-white">
                        {feat.title}
                      </h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-[#585472] dark:text-[#ACA8C8]">
                        {feat.description}
                      </p>
                    </div>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 3: MESSENGER INTERFACE GALLERY (Replaced Live Preview)        */}
      {/* ===================================================================== */}
      <section
        id="messenger-gallery"
        className="relative z-10 mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-lg border border-[#7C5CFC]/25 bg-[#7C5CFC]/10 px-3 py-1 text-xs font-bold text-[#7C5CFC]">
            <Layers className="h-3.5 w-3.5" />
            <span>INTERFACE &amp; WORKSPACE GALLERY</span>
          </div>
          <h2 className="mt-3 text-3xl font-black tracking-tight text-[#181623] sm:text-4xl dark:text-white">
            Explore the Silica Messenger Gallery
          </h2>
          <p className="mt-3 text-base text-[#585472] dark:text-[#ACA8C8]">
            A curated visual showcase of our 4-column floating architecture, encrypted media threads,
            HD calling studio, and biometric passkey vault.
          </p>

          {/* Gallery Category Filter Bar */}
          <div className="mt-7 inline-flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-xs dark:border-white/10 dark:bg-[#151423]">
            {[
              { id: 'all' as const, label: 'All Gallery Views', icon: Layers },
              { id: 'chat' as const, label: 'Encrypted Chat & Media', icon: MessageSquare },
              { id: 'call' as const, label: 'HD Video & Screen Share', icon: Video },
              { id: 'stories' as const, label: '24h Stories & Passkey Vault', icon: Sparkles },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeGalleryCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveGalleryCategory(tab.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold transition-all sm:text-sm cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-[#FF6B35] to-[#F7931E] text-white shadow-sm'
                      : 'text-[#585472] hover:bg-black/5 dark:text-[#ACA8C8] dark:hover:bg-white/5'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Layered Aurora Gallery Showcase Stage */}
        <div className="relative mt-10 overflow-hidden rounded-[2rem] border border-black/[0.08] bg-gradient-to-br from-[#FFE5D4] via-[#F7E8FF] to-[#E6E9FF] p-4 shadow-[0_32px_80px_-20px_rgba(24,22,35,0.2)] sm:p-8 dark:border-white/10 dark:from-[#1B1528] dark:via-[#17162B] dark:to-[#121829]">
          <AnimatePresence mode="popLayout">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              {/* Gallery Card 1: 4-Column Conversation & Ephemeral Stories Sidebar */}
              {showChatGallery && (
                <motion.div
                  key="gallery-card-conversations"
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.32 }}
                  whileHover={{ y: -4 }}
                  className={`rounded-2xl border border-white/70 bg-white/95 p-5 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-[#141322]/95 ${
                    activeGalleryCategory === 'chat' ? 'lg:col-span-5' : 'lg:col-span-4'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-black/[0.06] pb-3 dark:border-white/10">
                    <div className="flex items-center gap-2.5">
                      <SilicaLogo size="xs" showNeonRgbRing />
                      <div>
                        <span className="text-xs font-extrabold text-[#181623] dark:text-white">
                          01 · Encrypted Threads
                        </span>
                        <p className="text-[0.625rem] text-[#6E6A85] dark:text-[#ACA8C8]">
                          Instant Latest-Message Focus
                        </p>
                      </div>
                    </div>
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                      High Security
                    </span>
                  </div>

                  {/* Stories Ring Preview inside Gallery */}
                  <div className="mt-3.5 flex items-center gap-3 overflow-x-auto pb-2">
                    {[
                      { name: 'My Story', initials: '+', ring: 'border-dashed border-[#FF6B35]' },
                      { name: 'Oyshe', initials: 'OS', ring: 'border-[#FF6B35]' },
                      { name: 'Ankan', initials: 'AK', ring: 'border-[#7C5CFC]' },
                      { name: 'Santanu', initials: 'SP', ring: 'border-emerald-500' },
                    ].map((st, idx) => (
                      <div key={idx} className="flex flex-col items-center gap-1 text-center">
                        <div
                          className={`flex h-11 w-11 items-center justify-center rounded-full border-2 ${st.ring} bg-[#F5F4FA] text-xs font-extrabold text-[#181623] dark:bg-[#1F1D33] dark:text-white`}
                        >
                          {st.initials}
                        </div>
                        <span className="text-[0.625rem] font-semibold text-[#6E6A85] dark:text-[#ACA8C8]">
                          {st.name}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Active Conversations Showcase */}
                  <div className="mt-3 space-y-2">
                    {[
                      {
                        name: 'Oyshe Sen',
                        preview: 'Silica_Brand_Guidelines_v4.pdf',
                        time: '10:45 AM',
                        active: true,
                        initials: 'OS',
                        color: 'from-[#FF6B35] to-[#F7931E]',
                      },
                      {
                        name: 'CrosX Studio Core',
                        preview: 'Ankan: Passkey vault verified!',
                        time: '10:32 AM',
                        active: false,
                        initials: 'CX',
                        color: 'from-[#7C5CFC] to-[#5B3DF5]',
                      },
                      {
                        name: 'Sankhajyoti Roy Samanta',
                        preview: 'Studio Voice Note · 0:24',
                        time: 'Yesterday',
                        active: false,
                        initials: 'SR',
                        color: 'from-emerald-500 to-teal-600',
                      },
                    ].map((item, idx) => (
                      <div
                        key={idx}
                        className={`flex items-center justify-between rounded-xl p-2.5 transition-colors ${
                          item.active
                            ? 'bg-[#FF6B35]/12 dark:bg-[#FF6B35]/20'
                            : 'bg-[#FAF9F6] dark:bg-[#1A182B]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${item.color} text-xs font-extrabold text-white`}
                          >
                            {item.initials}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-xs font-extrabold text-[#181623] dark:text-white">
                              {item.name}
                            </p>
                            <p className="truncate text-[0.6875rem] font-medium text-[#6E6A85] dark:text-[#ACA8C8]">
                              {item.preview}
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className="text-[0.625rem] font-semibold text-[#7D7897]">
                            {item.time}
                          </span>
                          <CheckCheck className="h-3.5 w-3.5 text-[#7C5CFC]" />
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* Gallery Card 2: Encrypted Media Thread & 36-Bar Voice Waveform */}
              {showChatGallery && (
                <motion.div
                  key="gallery-card-chat-stage"
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35, delay: 0.04 }}
                  whileHover={{ y: -4 }}
                  className={`flex flex-col justify-between rounded-2xl border border-white/70 bg-white/95 p-5 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-[#141322]/95 ${
                    activeGalleryCategory === 'chat' ? 'lg:col-span-7' : 'lg:col-span-8'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3.5 dark:border-white/10">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6B35] to-[#F7931E] text-xs font-extrabold text-white">
                        OS
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-extrabold text-[#181623] dark:text-white">
                            02 · Real-Time Encrypted Thread &amp; Media Vault
                          </h3>
                          <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                            Verified Read Receipts
                          </span>
                        </div>
                        <p className="text-[0.6875rem] text-[#6E6A85] dark:text-[#ACA8C8]">
                          Smooth instant-bottom scroll · Universal file, photo, video &amp; voice attachments
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="my-4 space-y-3">
                    <div className="flex flex-col items-start">
                      <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-[#F3F2F8] px-4 py-2.5 text-xs font-medium text-[#181623] sm:text-sm dark:bg-[#1E1C30] dark:text-[#F4F3FA]">
                        Every message and media attachment is locked on your device with High Security protection before sending.
                        <div className="mt-1 text-[0.625rem] text-[#7D7897]">10:41 AM</div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end">
                      <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-gradient-to-r from-[#FF6B35] to-[#F7931E] px-4 py-2.5 text-xs font-medium text-white shadow-xs sm:text-sm">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/20">
                            <Paperclip className="h-4 w-4" />
                          </div>
                          <div>
                            <p className="text-xs font-bold">Silica_Brand_Guidelines_v4.pdf</p>
                            <p className="text-[0.625rem] opacity-90">
                              2.8 MB · Encrypted Document · Instant Lightbox Preview
                            </p>
                          </div>
                        </div>
                        <div className="mt-1 flex items-center justify-end gap-1 text-[0.625rem] text-white/85">
                          <span>10:43 AM</span>
                          <CheckCheck className="h-3 w-3" />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-start">
                      <div className="flex items-center gap-2.5 rounded-2xl rounded-tl-sm bg-[#F3F2F8] px-4 py-2.5 text-xs font-semibold text-[#181623] dark:bg-[#1E1C30] dark:text-[#F4F3FA]">
                        <Volume2 className="h-4 w-4 text-[#FF6B35]" />
                        <span>36-Bar Acoustic Voice Note · 1x / 1.5x / 2x Playback</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#FAF9F6] px-4 py-2.5 dark:border-white/10 dark:bg-[#1B192D]">
                    <span className="text-xs font-semibold text-[#585472] dark:text-[#ACA8C8]">
                      Zero flicker on chat switch · Opens directly at the most recent message
                    </span>
                    <button
                      type="button"
                      onClick={() => handleActionClick('signup')}
                      className="inline-flex items-center gap-1 text-xs font-extrabold text-[#FF6B35] hover:underline cursor-pointer"
                    >
                      <span>Open Messenger</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              )}

              {/* Gallery Card 3: HD 1080p60 Video Calling, Noise-Canceled Vocal Audio & Screen Share */}
              {showCallGallery && (
                <motion.div
                  key="gallery-card-call-studio"
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35, delay: 0.06 }}
                  whileHover={{ y: -4 }}
                  className={`rounded-2xl border border-white/70 bg-white/95 p-5 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-[#141322]/95 ${
                    activeGalleryCategory === 'call' ? 'lg:col-span-12' : 'lg:col-span-7'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4">
                    <div>
                      <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[0.625rem] font-extrabold text-emerald-600 dark:text-emerald-400">
                        03 · HIGH QUALITY VIDEO CALL &amp; VOCAL CLARITY ENGINE
                      </span>
                      <h3 className="mt-1 text-base font-extrabold text-[#181623] dark:text-white">
                        High-Definition Video, Screen Sharing &amp; Creator-Locked Call Recording
                      </h3>
                    </div>
                    <span className="rounded-lg bg-[#FF6B35]/12 px-2.5 py-1 font-mono text-[0.6875rem] font-bold text-[#FF6B35]">
                      REC · Initiator-Owned
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="relative flex h-44 flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#1F1C35] to-[#121122] p-4 text-white">
                      <div className="flex items-center justify-between">
                        <span className="rounded-lg bg-black/45 px-2.5 py-1 text-[0.6875rem] font-bold backdrop-blur-md">
                          Akbarul Islam (Host)
                        </span>
                        <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 text-[0.625rem] font-bold text-emerald-300">
                          Clear Voice Boost
                        </span>
                      </div>
                      <div className="my-auto flex flex-col items-center">
                        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-[#FF6B35] to-[#F7931E] text-base font-black text-white shadow-lg">
                          AI
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[0.6875rem] text-white/80">
                        <span>Adaptive HD Stream</span>
                        <span>Studio Noise Reduction</span>
                      </div>
                    </div>

                    <div className="relative flex h-44 flex-col justify-between overflow-hidden rounded-2xl bg-gradient-to-br from-[#2B1E3F] to-[#17152B] p-4 text-white">
                      <div className="flex items-center justify-between">
                        <span className="rounded-lg bg-black/45 px-2.5 py-1 text-[0.6875rem] font-bold backdrop-blur-md">
                          60fps Live Screen Share
                        </span>
                        <MonitorUp className="h-4 w-4 text-[#FF8C42]" />
                      </div>
                      <div className="my-auto rounded-xl border border-white/10 bg-white/5 p-3 text-center">
                        <p className="text-xs font-extrabold text-white">
                          Interactive Desktop &amp; Window Stream
                        </p>
                        <p className="mt-1 text-[0.625rem] text-white/75">
                          High-contrast glassmorphic call banner &amp; call disconnect tone
                        </p>
                      </div>
                      <div className="flex items-center justify-between text-[0.6875rem] text-white/80">
                        <span>Private Call Stream</span>
                        <span>Zero-Echo Audio</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* Gallery Card 4: Ephemeral 24h Stories, Bi-Directional Block Shield & Biometric Vault */}
              {showStoriesGallery && (
                <motion.div
                  key="gallery-card-stories-vault"
                  layout
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.35, delay: 0.08 }}
                  whileHover={{ y: -4 }}
                  className={`flex flex-col justify-between rounded-2xl border border-white/70 bg-white/95 p-5 shadow-lg backdrop-blur-md dark:border-white/10 dark:bg-[#141322]/95 ${
                    activeGalleryCategory === 'stories' ? 'lg:col-span-12' : 'lg:col-span-5'
                  }`}
                >
                  <div>
                    <span className="rounded-md bg-[#7C5CFC]/15 px-2 py-0.5 text-[0.625rem] font-extrabold text-[#7C5CFC]">
                      04 · STORIES, PRIVACY SHIELD &amp; PASSKEYS
                    </span>
                    <h3 className="mt-1 text-base font-extrabold text-[#181623] dark:text-white">
                      Complete Identity &amp; Bi-Directional Privacy Control
                    </h3>
                  </div>

                  <div className="my-4 space-y-2.5">
                    <div className="flex items-start gap-3 rounded-xl border border-black/[0.06] bg-[#FAF9F6] p-3 dark:border-white/10 dark:bg-[#1B192C]">
                      <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6B35]" />
                      <div>
                        <p className="text-xs font-extrabold text-[#181623] dark:text-white">
                          24-Hour Photo, Video &amp; Gradient Stories
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] text-[#6E6A85] dark:text-[#ACA8C8]">
                          Share moments exclusively with confirmed friends with instant emoji reactions.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 rounded-xl border border-black/[0.06] bg-[#FAF9F6] p-3 dark:border-white/10 dark:bg-[#1B192C]">
                      <Shield className="mt-0.5 h-4 w-4 shrink-0 text-[#7C5CFC]" />
                      <div>
                        <p className="text-xs font-extrabold text-[#181623] dark:text-white">
                          Strict Bi-Directional Block Protection
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] text-[#6E6A85] dark:text-[#ACA8C8]">
                          Hides DP, stories, online status &amp; last seen while blocking calls and messages both ways.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-start gap-3 rounded-xl border border-black/[0.06] bg-[#FAF9F6] p-3 dark:border-white/10 dark:bg-[#1B192C]">
                      <Fingerprint className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                      <div>
                        <p className="text-xs font-extrabold text-[#181623] dark:text-white">
                          Biometric Passkey Vault Lock
                        </p>
                        <p className="mt-0.5 text-[0.6875rem] text-[#6E6A85] dark:text-[#ACA8C8]">
                          Lock your private messages on your device behind Touch ID, Face ID, or Windows Hello.
                        </p>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </div>
          </AnimatePresence>
        </div>

        {/* Security & Feature Trust Strip */}
        <div className="mt-10 flex flex-wrap items-center justify-center gap-6 text-xs font-bold text-[#6E6A85] sm:gap-10 dark:text-[#9D99B8]">
          <div className="flex items-center gap-2">
            <Lock className="h-4 w-4 text-[#FF6B35]" />
            <span>High Security Protection</span>
          </div>
          <div className="flex items-center gap-2">
            <Fingerprint className="h-4 w-4 text-[#7C5CFC]" />
            <span>Biometric Passkey Lock</span>
          </div>
          <div className="flex items-center gap-2">
            <Video className="h-4 w-4 text-emerald-500" />
            <span>High Quality Video Calls</span>
          </div>
          <div className="flex items-center gap-2">
            <HardDrive className="h-4 w-4 text-[#F59E0B]" />
            <span>Private Cloud Media Storage</span>
          </div>
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[#EC4899]" />
            <span>Live Authentication &amp; Instant Sync</span>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 4: "INTUITIVE AND EASY TO USE" BENTO FEATURE GRID             */}
      {/* ===================================================================== */}
      <section
        id="bento-architecture"
        className="relative z-10 mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-extrabold tracking-widest text-[#FF6B35] uppercase">
            CRAFTED BY CROSX DEV STUDIO
          </p>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-[#181623] sm:text-4xl dark:text-white">
            Intuitive and easy to use
          </h2>
          <p className="mt-3 text-base text-[#585472] dark:text-[#ACA8C8]">
            Engineered from the ground up for effortless daily communication without sacrificing cryptographic security.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-12">
          {/* Bento Card 1 (7 Cols) */}
          <motion.div
            whileHover={{ y: -4 }}
            className="flex flex-col justify-between rounded-3xl border border-black/[0.06] bg-white p-7 shadow-xs transition-shadow hover:shadow-md md:col-span-7 dark:border-white/[0.08] dark:bg-[#141322]"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF6B35]/12 px-2.5 py-1 text-xs font-extrabold text-[#FF6B35]">
                <Lock className="h-3.5 w-3.5" />
                100% Private Protection
              </span>
              <h3 className="mt-4 text-xl font-black text-[#181623] sm:text-2xl dark:text-white">
                Private Device-Level Security &amp; Verified Read Receipts
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#585472] dark:text-[#ACA8C8]">
                Messages are locked before leaving your device so only you and your chat partner can read them. Read receipts only mark as
                &ldquo;Seen&rdquo; when the recipient actively opens and views your message—never prematurely.
              </p>
            </div>

            <div className="mt-6 rounded-2xl border border-black/[0.06] bg-[#FAF9F6] p-4 dark:border-white/10 dark:bg-[#1B1A2D]">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[#181623] dark:text-white">Private Message Security Seal</span>
                <span className="font-mono text-[0.6875rem] text-emerald-600 dark:text-emerald-400">
                  High Security Lock Active
                </span>
              </div>
              <div className="mt-2.5 flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 font-mono text-[0.6875rem] text-[#6E6A85] shadow-2xs dark:bg-[#121120] dark:text-[#ACA8C8]">
                <span className="truncate">Protected Private Message Seal · Device Verified</span>
                <span className="ml-2 shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[0.625rem] font-bold text-emerald-600 dark:text-emerald-400">
                  PROTECTED
                </span>
              </div>
            </div>
          </motion.div>

          {/* Bento Card 2 (5 Cols) */}
          <motion.div
            whileHover={{ y: -4 }}
            className="flex flex-col justify-between rounded-3xl border border-black/[0.06] bg-gradient-to-br from-[#FF6B35] to-[#F7931E] p-7 text-white shadow-md md:col-span-5"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/20 px-2.5 py-1 text-xs font-extrabold text-white">
                <Paperclip className="h-3.5 w-3.5" />
                Universal Attachments
              </span>
              <h3 className="mt-4 text-xl font-black sm:text-2xl">
                Share Photos, Videos, Audio &amp; Documents Effortlessly
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-white/90">
                Smart client-side image optimization, instant media preview lightbox with smooth zoom &amp; pan,
                and resilient multi-tier cloud + fallback delivery.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5 text-xs font-bold">
              <div className="rounded-xl bg-white/15 px-3 py-2.5 backdrop-blur-xs">
                Photos &amp; HD Video
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-2.5 backdrop-blur-xs">
                PDF, ZIP &amp; Docs
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-2.5 backdrop-blur-xs">
                36-Bar Voice Notes
              </div>
              <div className="rounded-xl bg-white/15 px-3 py-2.5 backdrop-blur-xs">
                Shared Media Drawer
              </div>
            </div>
          </motion.div>

          {/* Bento Card 3 (5 Cols) */}
          <motion.div
            whileHover={{ y: -4 }}
            className="flex flex-col justify-between rounded-3xl border border-black/[0.06] bg-white p-7 shadow-xs transition-shadow hover:shadow-md md:col-span-5 dark:border-white/[0.08] dark:bg-[#141322]"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#7C5CFC]/12 px-2.5 py-1 text-xs font-extrabold text-[#7C5CFC]">
                <Users className="h-3.5 w-3.5" />
                Confirmed Friend &amp; Group Circles
              </span>
              <h3 className="mt-4 text-xl font-black text-[#181623] dark:text-white">
                Perfect any conversation with Silica
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#585472] dark:text-[#ACA8C8]">
                No spam from strangers. Connect via unique <span className="font-semibold">@username</span> IDs,
                confirm friend requests, or launch multi-admin group workspaces with disappearing timers.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-center gap-2 py-2">
              <div className="h-9 w-9 rounded-full bg-[#FF6B35]" />
              <div className="flex h-13 w-13 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#181623] to-[#3A3554] text-xs font-extrabold text-white shadow-md dark:border-[#141322]">
                1:1
              </div>
              <div className="flex h-15 w-15 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#FF6B35] to-[#F7931E] text-xs font-extrabold text-white shadow-md dark:border-[#141322]">
                Groups
              </div>
              <div className="flex h-13 w-13 items-center justify-center rounded-full border-2 border-white bg-gradient-to-br from-[#7C5CFC] to-[#5B3DF5] text-xs font-extrabold text-white shadow-md dark:border-[#141322]">
                Calls
              </div>
              <div className="h-9 w-9 rounded-full bg-[#FFB36B]" />
            </div>
          </motion.div>

          {/* Bento Card 4 (7 Cols) */}
          <motion.div
            whileHover={{ y: -4 }}
            className="flex flex-col justify-between rounded-3xl border border-black/[0.06] bg-white p-7 shadow-xs transition-shadow hover:shadow-md md:col-span-7 dark:border-white/[0.08] dark:bg-[#141322]"
          >
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/12 px-2.5 py-1 text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                <Mic className="h-3.5 w-3.5" />
                Studio Audio Engineering
              </span>
              <h3 className="mt-4 text-xl font-black text-[#181623] sm:text-2xl dark:text-white">
                Vocal-Boosted Calls &amp; Interactive Waveform Voice Notes
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#585472] dark:text-[#ACA8C8]">
                Custom Web Audio API high-pass rumble filtering, vocal presence EQ, and dynamic compression eliminate background noise during audio and video calls.
              </p>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/[0.06] bg-[#FAF9F6] p-4 dark:border-white/10 dark:bg-[#1B1A2D]">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF6B35] text-white">
                  <Mic className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs font-extrabold text-[#181623] dark:text-white">
                    85 Hz High-Pass + 2.6 kHz Vocal Presence Boost
                  </p>
                  <p className="text-[0.6875rem] text-[#6E6A85] dark:text-[#ACA8C8]">
                    1x / 1.5x / 2x scrubbable voice note playback
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleActionClick('signup')}
                className="rounded-xl bg-[#181623] px-4 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-[#181623] cursor-pointer"
              >
                Experience Audio →
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 5: "EXPLORE PLANS & SUBSCRIPTIONS" (#security-tiers)          */}
      {/* ===================================================================== */}
      <section
        id="security-tiers"
        className="relative z-10 border-y border-black/[0.06] bg-[#F3F2F8]/70 py-20 dark:border-white/[0.07] dark:bg-[#100F1C]/70"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-extrabold tracking-widest text-[#FF6B35] uppercase">
              FLEXIBLE PLANS FOR INDIVIDUALS, PROS &amp; ENTERPRISES
            </p>
            <h2 className="mt-2 text-3xl font-black tracking-tight text-[#181623] sm:text-4xl dark:text-white">
              Explore Silica Plans
            </h2>
            <p className="mt-3 text-base text-[#585472] dark:text-[#ACA8C8]">
              Start with our introductory Personal Circle access, upgrade to Silica Pro Workspace for $1/month,
              or configure a custom subscription for your studio or enterprise.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Tier 1: Personal Circle ($0 Limited-Time Introductory Access — Not Forever) */}
            <motion.div
              whileHover={{ y: -5 }}
              className="flex flex-col justify-between rounded-3xl border border-black/[0.07] bg-white p-7 shadow-xs transition-shadow hover:shadow-md dark:border-white/10 dark:bg-[#151424]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-extrabold text-[#181623] dark:text-white">
                    Personal Circle
                  </h3>
                  <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[0.625rem] font-extrabold text-amber-700 dark:text-amber-300">
                    Limited Intro
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#6E6A85] dark:text-[#ACA8C8]">
                  Introductory starter access for private 1-on-1 encrypted chats &amp; daily stories
                </p>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-[#181623] dark:text-white">$0</span>
                  <span className="text-xs font-semibold text-[#6E6A85] dark:text-[#ACA8C8]">
                    / introductory period (not forever)
                  </span>
                </div>

                <ul className="mt-6 space-y-3 text-xs font-semibold text-[#4B4763] dark:text-[#C5C2DC]">
                  {[
                    'High Security protected 1:1 personal messaging',
                    'Ephemeral 24-hour Photo, Video & Text Stories',
                    'Verified read receipts & real-time typing status',
                    'Bi-directional block shield & disappearing timers',
                  ].map((feat, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6B35]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleActionClick('signup')}
                className="mt-8 w-full rounded-xl border border-black/15 py-3 text-xs font-extrabold text-[#181623] transition-colors hover:bg-black/5 dark:border-white/15 dark:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                Start Personal Trial
              </button>
            </motion.div>

            {/* Tier 2: Silica Pro Workspace ($1 Per Month) */}
            <motion.div
              whileHover={{ y: -6 }}
              className="relative flex flex-col justify-between rounded-3xl border-2 border-[#FF6B35] bg-white p-7 shadow-[0_24px_50px_-15px_rgba(255,107,53,0.28)] dark:bg-[#171528]"
            >
              <div className="-mt-10 mb-3 inline-flex self-start rounded-full bg-gradient-to-r from-[#FF6B35] to-[#F7931E] px-3.5 py-1 text-[0.625rem] font-black tracking-wider text-white uppercase shadow-sm">
                Most Popular · Full Silica Suite
              </div>
              <div>
                <h3 className="text-lg font-extrabold text-[#181623] dark:text-white">
                  Silica Pro Workspace
                </h3>
                <p className="mt-1 text-xs text-[#6E6A85] dark:text-[#ACA8C8]">
                  Complete real-time voice, HD video, screen share &amp; biometric passkey vault
                </p>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-[#FF6B35]">$1</span>
                  <span className="text-xs font-bold text-[#6E6A85] dark:text-[#ACA8C8]">
                    / per month
                  </span>
                </div>

                <ul className="mt-6 space-y-3 text-xs font-semibold text-[#4B4763] dark:text-[#C5C2DC]">
                  {[
                    'High Quality HD Video & Clear Vocal Audio Calls',
                    'Live 60fps Desktop & Application Window Screen Sharing',
                    'Creator-Locked In-Call Recording & Video Download',
                    'Biometric Passkey & Device Vault Protection',
                    'Priority Cloud Media, Audio, PDF & Archive Exports',
                  ].map((feat, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#FF6B35]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleActionClick('signup')}
                className="mt-8 w-full rounded-xl bg-gradient-to-r from-[#FF6B35] to-[#F7931E] py-3.5 text-xs font-extrabold text-white shadow-md transition-all hover:opacity-95 cursor-pointer"
              >
                Get Silica Pro ($1/mo) →
              </button>
            </motion.div>

            {/* Tier 3: Group, Studios & Enterprise Chatbot (Custom Subscription Amount) */}
            <motion.div
              whileHover={{ y: -5 }}
              className="flex flex-col justify-between rounded-3xl border border-black/[0.07] bg-white p-7 shadow-xs transition-shadow hover:shadow-md dark:border-white/10 dark:bg-[#151424]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-extrabold text-[#181623] dark:text-white">
                    Group, Studios &amp; Enterprises
                  </h3>
                  <span className="rounded-md bg-[#7C5CFC]/15 px-2 py-0.5 text-[0.625rem] font-extrabold text-[#7C5CFC]">
                    Enterprise
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#6E6A85] dark:text-[#ACA8C8]">
                  For creative studios, large group channels &amp; custom enterprise chatbot workflows
                </p>
                <div className="mt-5 flex items-baseline gap-1.5">
                  <span className="text-3xl font-black text-[#181623] dark:text-white">Custom</span>
                  <span className="text-xs font-semibold text-[#6E6A85] dark:text-[#ACA8C8]">
                    / custom subscription amount
                  </span>
                </div>

                <ul className="mt-6 space-y-3 text-xs font-semibold text-[#4B4763] dark:text-[#C5C2DC]">
                  {[
                    'Unlimited multi-admin group & studio workspace channels',
                    'Dedicated Enterprise Chatbot & automated workflow bridge',
                    'Per-member read receipts, compliance archive & audit exports',
                    'Tailored Private Cloud Media quotas & priority support',
                  ].map((feat, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#7C5CFC]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleActionClick('login')}
                className="mt-8 w-full rounded-xl border border-black/15 py-3 text-xs font-extrabold text-[#181623] transition-colors hover:bg-black/5 dark:border-white/15 dark:text-white dark:hover:bg-white/10 cursor-pointer"
              >
                Configure Custom Subscription
              </button>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 6: "LOVED BY A COMMUNITY OF USERS" TESTIMONIAL GRID           */}
      {/* ===================================================================== */}
      <section
        id="community-love"
        className="relative z-10 mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-extrabold tracking-widest text-[#FF6B35] uppercase">
            COMMUNITY FEEDBACK
          </p>
          <h2 className="mt-2 text-3xl font-black tracking-tight text-[#181623] sm:text-4xl dark:text-white">
            Loved by a community of private communicators
          </h2>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {TESTIMONIALS.map((t, idx) => (
            <motion.div
              key={t.name}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-30px' }}
              transition={{ duration: 0.4, delay: idx * 0.06 }}
              whileHover={{ y: -4 }}
              className="flex flex-col justify-between rounded-2xl border border-black/[0.06] bg-white p-6 shadow-xs transition-shadow hover:shadow-md dark:border-white/[0.08] dark:bg-[#141322]"
            >
              <div>
                <div className="flex items-center gap-1 text-[#F59E0B]">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star key={i} className="h-3.5 w-3.5 fill-current" />
                  ))}
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[#4B4763] dark:text-[#C5C2DC]">
                  &ldquo;{t.quote}&rdquo;
                </p>
              </div>
              <div className="mt-5 flex items-center gap-3 border-t border-black/[0.05] pt-4 dark:border-white/[0.06]">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br ${t.gradient} text-xs font-extrabold text-white shadow-xs`}
                >
                  {t.initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-extrabold text-[#181623] dark:text-white">
                    {t.name}
                  </p>
                  <p className="truncate text-[0.6875rem] font-medium text-[#7D7897]">
                    {t.role} · <span className="font-mono">{t.handle}</span>
                  </p>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </section>

      {/* ===================================================================== */}
      {/* SECTION 7: FINAL CONVERSION CTA                                       */}
      {/* ===================================================================== */}
      <section className="relative z-10 mx-auto max-w-7xl px-4 pb-20 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-r from-[#181623] via-[#231E38] to-[#181623] px-6 py-14 text-center text-white shadow-2xl sm:px-12 sm:py-16">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[37.5rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-[#FF6B35]/35 via-[#F7931E]/25 to-[#7C5CFC]/35 blur-3xl"
          />
          <div className="relative z-10 mx-auto max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 px-3 py-1 font-mono text-xs font-bold text-[#FFB36B]">
              End-to-End Encrypted · Ready in Seconds
            </span>
            <h2 className="mt-4 text-3xl font-black tracking-tight sm:text-4xl">
              Start Your First Encrypted Conversation Today
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/80 sm:text-base">
              Create your Silica account or login with Google or Email to connect with your circle in real time.
            </p>
            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-4">
              <motion.button
                whileHover={{ y: -2, scale: 1.01 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={() => handleActionClick('signup')}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#FF6B35] to-[#F7931E] px-7 py-4 text-sm font-extrabold text-white shadow-[0_14px_32px_-6px_rgba(255,107,53,0.65)] sm:w-auto sm:text-base cursor-pointer"
              >
                <span>Create Free Account</span>
                <ArrowRight className="h-4 w-4" />
              </motion.button>
              <motion.button
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.98 }}
                type="button"
                onClick={() => handleActionClick('login')}
                className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-7 py-4 text-sm font-bold text-white backdrop-blur-md transition-colors hover:bg-white/15 sm:w-auto sm:text-base cursor-pointer"
              >
                <span>Login to Account</span>
              </motion.button>
            </div>
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* BESPOKE ARCHITECTURAL MESSENGER FOOTER (Handmade Editorial Craft)     */}
      {/* ===================================================================== */}
      <footer className="relative z-10 border-t border-black/[0.08] bg-[#F4F3EE] text-[#181623] dark:border-white/[0.08] dark:bg-[#090910] dark:text-[#F4F3FA]">
        <div className="mx-auto max-w-7xl px-4 pt-16 pb-12 sm:px-6 lg:px-8">
          {/* Top Editorial Grid */}
          <div className="grid grid-cols-1 gap-10 pb-14 lg:grid-cols-12 lg:gap-8">
            {/* Brand & Cryptographic Specification Column (5 Cols) */}
            <div className="lg:col-span-5">
              <div className="flex items-center gap-3.5">
                <SilicaLogo size="md" showNeonRgbRing />
                <div>
                  <span className="text-xl font-black tracking-tight text-[#181623] dark:text-white">
                    Silica Messenger
                  </span>
                  <p className="text-xs font-semibold text-[#6E6A85] dark:text-[#9D99B8]">
                    Personal &amp; Studio Encrypted Communication
                  </p>
                </div>
              </div>

              <p className="mt-4 max-w-sm text-sm leading-relaxed text-[#585472] dark:text-[#A5A1C2]">
                Designed for private real-time dialogue. Every message, voice waveform, call stream,
                and archival transcript is sealed client-side before transit.
              </p>

              {/* Security Spec Ledger Pill */}
              <div className="mt-6 inline-flex flex-wrap items-center gap-2 rounded-xl border border-black/[0.08] bg-white/80 px-3.5 py-2 text-[0.6875rem] font-semibold text-[#4B4763] dark:border-white/[0.08] dark:bg-[#131220] dark:text-[#C5C2DC]">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                <span>High Security Lock</span>
                <span className="opacity-40">/</span>
                <span>HD Video Calls</span>
                <span className="opacity-40">/</span>
                <span>Biometric Passkey</span>
              </div>
            </div>

            {/* Navigation Columns (7 Cols split into 3 structured lists) */}
            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
              <div>
                <h3 className="font-mono text-[0.6875rem] font-bold tracking-widest text-[#7D7897] uppercase dark:text-[#8E8AA8]">
                  Messenger
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm font-semibold text-[#3F3B57] dark:text-[#C8C5DF]">
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('features-experience')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Real-Time Chat
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('messenger-gallery')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Interface Gallery
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveGalleryCategory('call');
                        scrollToSection('messenger-gallery');
                      }}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      HD Video &amp; Screen Share
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveGalleryCategory('stories');
                        scrollToSection('messenger-gallery');
                      }}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      24h Ephemeral Stories
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <h3 className="font-mono text-[0.6875rem] font-bold tracking-widest text-[#7D7897] uppercase dark:text-[#8E8AA8]">
                  Protection
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm font-semibold text-[#3F3B57] dark:text-[#C8C5DF]">
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('bento-architecture')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      High Security Protection
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('bento-architecture')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Biometric Passkey Lock
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('bento-architecture')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Vocal Clarity Audio Engine
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('security-tiers')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Plans &amp; Editions
                    </button>
                  </li>
                </ul>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <h3 className="font-mono text-[0.6875rem] font-bold tracking-widest text-[#7D7897] uppercase dark:text-[#8E8AA8]">
                  Access &amp; Studio
                </h3>
                <ul className="mt-4 space-y-2.5 text-sm font-semibold text-[#3F3B57] dark:text-[#C8C5DF]">
                  <li>
                    <button
                      type="button"
                      onClick={() => handleActionClick('login')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Login to Account
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => handleActionClick('signup')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Register New Circle
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('community-love')}
                      className="transition-colors hover:text-[#FF6B35] cursor-pointer"
                    >
                      Community Reviews
                    </button>
                  </li>
                  <li className="pt-1 text-xs font-medium text-[#6E6A85] dark:text-[#9D99B8]">
                    Crafted by CrosX Dev Studio
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Bottom Colophon Bar */}
          <div className="flex flex-col items-center justify-between gap-4 border-t border-black/[0.07] pt-8 text-xs text-[#6E6A85] sm:flex-row dark:border-white/[0.07] dark:text-[#8E8AA8]">
            <p className="font-medium" suppressHydrationWarning>
              &copy; {new Date().getFullYear()} Silica Messenger. Handcrafted by{' '}
              <span className="font-bold text-[#181623] dark:text-white">CrosX Dev Studio</span>.
            </p>
            <div className="flex flex-wrap items-center gap-5 font-semibold">
              <span>High Security Protection</span>
              <span className="opacity-30">&bull;</span>
              <span>Live Authentication Verified</span>
              <span className="opacity-30">&bull;</span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="text-[#181623] transition-colors hover:text-[#FF6B35] dark:text-white dark:hover:text-[#FF8559] cursor-pointer"
              >
                Back to top &uarr;
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
