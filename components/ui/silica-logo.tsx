'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import {
  detectEagleDeviceTierInIdle,
  getCachedEagleDeviceTier,
  prefersReducedMotion,
  type EagleDeviceTier,
} from '@/lib/services/eagle-device-tier';
import {
  playEagleTakeoffCry,
  playEagleWingWhoosh,
  registerEagleAudioFirstInteractionDecoder,
} from '@/lib/services/eagle-audio';

// Lazy-load the Three.js 3D module with next/dynamic (ssr: false) so it adds zero weight to initial page load
const LazyEagleFlight3DCanvas = dynamic(
  () => import('@/components/ui/eagle-flight-3d-canvas'),
  { ssr: false }
);

export const SILICA_LOGO_URL = '/assets/silica-logo.png?v=r2-bird-clean';

interface SilicaLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  className?: string;
  interactiveFlight?: boolean;
  interactive?: boolean;
  showNeonRgbRing?: boolean;
}

const sizeMap = {
  xs: 'h-7 w-7',
  sm: 'h-8 w-8',
  md: 'h-10 w-10',
  lg: 'h-13 w-13',
  xl: 'h-16 w-16',
  hero: 'h-20 w-20',
};

const ringPaddingMap = {
  xs: 'p-[0.109375rem]',
  sm: 'p-[0.125rem]',
  md: 'p-[0.140625rem]',
  lg: 'p-[0.15625rem]',
  xl: 'p-[0.1875rem]',
  hero: 'p-[0.21875rem]',
};

type FlightPhase = 'idle' | 'fading-out' | 'flying' | 'wing-shake';

let idlePreloadInitialized = false;

export function SilicaLogo({
  size = 'md',
  className,
  interactiveFlight: propInteractiveFlight,
  interactive,
  showNeonRgbRing = true,
}: SilicaLogoProps) {
  const interactiveFlight = propInteractiveFlight ?? interactive ?? true;
  const logoContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = React.useState<FlightPhase>('idle');
  const [logoVisible, setLogoVisible] = React.useState(true);
  const [activeTier, setActiveTier] = React.useState<EagleDeviceTier>(() =>
    getCachedEagleDeviceTier()
  );

  // Run lightweight device tier check once on mount (3D chunk loads on-demand on hover/tap)
  React.useEffect(() => {
    if (!interactiveFlight || typeof window === 'undefined') return;

    registerEagleAudioFirstInteractionDecoder();

    if (idlePreloadInitialized) {
      return;
    }
    idlePreloadInitialized = true;

    void detectEagleDeviceTierInIdle((diag) => {
      setActiveTier(diag.tier);
    });
  }, [interactiveFlight]);

  const getLogoRect = React.useCallback((): DOMRect | null => {
    if (!logoContainerRef.current) return null;
    return logoContainerRef.current.getBoundingClientRect();
  }, []);

  /**
   * Reduced-motion or fallback response:
   * Plays a short realistic wing-shake on the logo accompanied by the real eagle cry.
   */
  const triggerSilentWingShakeFallback = React.useCallback(() => {
    setLogoVisible(true);
    setPhase('wing-shake');
    void playEagleTakeoffCry();
    void playEagleWingWhoosh(0.7, 1.05);
    window.setTimeout(() => {
      setPhase('idle');
    }, 680);
  }, []);

  const handleTriggerFlight = React.useCallback(
    (e?: React.MouseEvent | React.KeyboardEvent) => {
      if (!interactiveFlight || phase !== 'idle') return;
      e?.stopPropagation();

      if (prefersReducedMotion()) {
        triggerSilentWingShakeFallback();
        return;
      }

      const currentTier = getCachedEagleDeviceTier();
      setActiveTier(currentTier);

      setPhase('fading-out');
      setLogoVisible(false);
      window.setTimeout(() => {
        setPhase((prev) => (prev === 'fading-out' ? 'flying' : prev));
      }, 140);
    },
    [interactiveFlight, phase, triggerSilentWingShakeFallback]
  );

  const handleLandingFadeInLogo = React.useCallback(() => {
    setLogoVisible(true);
  }, []);

  const handleFlightComplete = React.useCallback(() => {
    setLogoVisible(true);
    setPhase('idle');
  }, []);

  const isBusy = phase !== 'idle';
  const showOverlay =
    typeof document !== 'undefined' &&
    (phase === 'fading-out' || phase === 'flying');

  const resolvedTier: 'high' | 'mid' = activeTier === 'high' ? 'high' : 'mid';

  return (
    <>
      <motion.div
        ref={logoContainerRef}
        onClick={handleTriggerFlight}
        onPointerEnter={() => {
          if (!interactiveFlight || isBusy) return;
          import('@/components/ui/eagle-flight-3d-canvas')
            .then((mod) => mod.preloadEagle3DModel(resolvedTier))
            .catch(() => {});
        }}
        role={interactiveFlight ? 'button' : undefined}
        tabIndex={interactiveFlight ? 0 : undefined}
        aria-label="Silica Messenger emblem"
        title={interactiveFlight ? 'Tap to launch Silica Eagle flight' : undefined}
        onKeyDown={(e) => {
          if (
            interactiveFlight &&
            !isBusy &&
            (e.key === 'Enter' || e.key === ' ')
          ) {
            e.preventDefault();
            handleTriggerFlight(e);
          }
        }}
        animate={
          phase === 'wing-shake'
            ? {
                scale: [1, 1.08, 0.96, 1.05, 0.99, 1],
                rotate: [0, -9, 10, -7, 4, 0],
                opacity: 1,
              }
            : !logoVisible
            ? {
                scale: 0.9,
                opacity: 0,
              }
            : {
                scale: 1,
                rotate: 0,
                opacity: 1,
              }
        }
        transition={
          phase === 'wing-shake'
            ? {
                duration: 0.62,
                ease: 'easeInOut',
              }
            : {
                duration: 0.15,
                ease: 'easeOut',
              }
        }
        className={cn(
          'relative z-30 inline-flex shrink-0 select-none items-center justify-center rounded-full !outline-none',
          showNeonRgbRing && ringPaddingMap[size],
          interactiveFlight &&
            !isBusy &&
            'cursor-pointer hover:scale-105 active:scale-95 transition-transform',
          isBusy && 'pointer-events-none',
          sizeMap[size],
          className
        )}
      >
        {/* Google AI Pro Member Style Rotating Circle Neon Time RGB Ring */}
        {showNeonRgbRing && (
          <>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -inset-[1px] rounded-full opacity-75 blur-[4px] animate-[spin_3.6s_linear_infinite]"
              style={{
                background:
                  'conic-gradient(from 0deg, #4285F4 0deg, #9B72CB 65deg, #EC4899 125deg, #FF6B35 185deg, #FACC15 245deg, #10B981 300deg, #00E5FF 335deg, #4285F4 360deg)',
              }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full animate-[spin_3.6s_linear_infinite]"
              style={{
                background:
                  'conic-gradient(from 0deg, #4285F4 0deg, #9B72CB 65deg, #EC4899 125deg, #FF6B35 185deg, #FACC15 245deg, #10B981 300deg, #00E5FF 335deg, #4285F4 360deg)',
              }}
            />
          </>
        )}

        {/* Inner circular emblem pad with official Silica Bird Logo */}
        <span
          className={cn(
            'relative z-10 flex h-full w-full items-center justify-center overflow-hidden rounded-full',
            showNeonRgbRing
              ? 'bg-white/95 p-[0.15625rem] shadow-inner dark:bg-[#0E0D18]/95'
              : 'bg-transparent'
          )}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={SILICA_LOGO_URL}
            alt="Silica Messenger Official Bird Logo"
            draggable={false}
            className="relative z-10 h-full w-full rounded-full object-contain !border-0 !bg-transparent !ring-0 !shadow-none"
          />
        </span>
      </motion.div>

      {showOverlay &&
        createPortal(
          <LazyEagleFlight3DCanvas
            tier={resolvedTier}
            getLogoRect={getLogoRect}
            onLandingFadeInLogo={handleLandingFadeInLogo}
            onFlightComplete={handleFlightComplete}
            onFallback={triggerSilentWingShakeFallback}
          />,
          document.body
        )}
    </>
  );
}
