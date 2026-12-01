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
import { EagleFlightLowTierVideo } from '@/components/ui/eagle-flight-low-tier-video';

// Lazy-load the entire Three.js 3D module with next/dynamic (ssr: false) so it adds ZERO weight to initial page load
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
}

const sizeMap = {
  xs: 'h-6 w-6',
  sm: 'h-7 w-7',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
  hero: 'h-20 w-20',
};

type FlightPhase = 'idle' | 'fading-out' | 'flying' | 'wing-shake';

let idlePreloadInitialized = false;

export function SilicaLogo({
  size = 'md',
  className,
  interactiveFlight: propInteractiveFlight,
  interactive,
}: SilicaLogoProps) {
  const interactiveFlight = propInteractiveFlight ?? interactive ?? true;
  const logoContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [phase, setPhase] = React.useState<FlightPhase>('idle');
  const [logoVisible, setLogoVisible] = React.useState(true);
  const [activeTier, setActiveTier] = React.useState<EagleDeviceTier>(() =>
    getCachedEagleDeviceTier()
  );

  // Run device tier check & idle-time 3D model preload once (never blocking first paint)
  React.useEffect(() => {
    if (!interactiveFlight || typeof window === 'undefined') return;

    registerEagleAudioFirstInteractionDecoder();

    if (idlePreloadInitialized) {
      return;
    }
    idlePreloadInitialized = true;

    void detectEagleDeviceTierInIdle((diag) => {
      setActiveTier(diag.tier);
      if (diag.tier === 'high' || diag.tier === 'mid') {
        // Preload the 3D eagle GLB in idle time only on HIGH/MID tiers
        import('@/components/ui/eagle-flight-3d-canvas')
          .then((mod) => {
            mod.preloadEagle3DModel(diag.tier);
          })
          .catch(() => {});
      }
    });
  }, [interactiveFlight]);

  const getLogoRect = React.useCallback((): DOMRect | null => {
    if (!logoContainerRef.current) return null;
    return logoContainerRef.current.getBoundingClientRect();
  }, []);

  /**
   * Silent fallback or reduced-motion response:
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

      // Step 1: Logo scales down slightly (0.9) and fades out in 150ms, while mounting the eagle overlay
      setPhase('fading-out');
      setLogoVisible(false);
      window.setTimeout(() => {
        setPhase((prev) => (prev === 'fading-out' ? 'flying' : prev));
      }, 140);
    },
    [interactiveFlight, phase, triggerSilentWingShakeFallback]
  );

  const handleLandingFadeInLogo = React.useCallback(() => {
    // Step 5: Original logo fades back in at the exact same pixel position while eagle settles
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

  return (
    <>
      <motion.div
        ref={logoContainerRef}
        onClick={handleTriggerFlight}
        onPointerEnter={() => {
          if (!interactiveFlight || isBusy) return;
          if (activeTier === 'high' || activeTier === 'mid') {
            import('@/components/ui/eagle-flight-3d-canvas')
              .then((mod) => mod.preloadEagle3DModel(activeTier))
              .catch(() => {});
          }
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
          'relative z-30 inline-flex shrink-0 select-none items-center justify-center !border-0 !bg-transparent !ring-0 !shadow-none !outline-none',
          interactiveFlight &&
            !isBusy &&
            'cursor-pointer hover:scale-105 active:scale-95 transition-transform',
          isBusy && 'pointer-events-none',
          sizeMap[size],
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={SILICA_LOGO_URL}
          alt="Silica Messenger Logo"
          draggable={false}
          className="relative z-10 h-full w-full object-contain !border-0 !bg-transparent !ring-0 !shadow-none"
        />
      </motion.div>

      {showOverlay &&
        createPortal(
          activeTier === 'low' ? (
            <EagleFlightLowTierVideo
              getLogoRect={getLogoRect}
              onLandingFadeInLogo={handleLandingFadeInLogo}
              onFlightComplete={handleFlightComplete}
              onFallback={triggerSilentWingShakeFallback}
            />
          ) : (
            <LazyEagleFlight3DCanvas
              tier={activeTier}
              getLogoRect={getLogoRect}
              onLandingFadeInLogo={handleLandingFadeInLogo}
              onFlightComplete={handleFlightComplete}
              onFallback={triggerSilentWingShakeFallback}
            />
          ),
          document.body
        )}
    </>
  );
}
