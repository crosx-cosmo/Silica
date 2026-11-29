'use client';

import React from 'react';
import { motion } from 'motion/react';

interface SilicaLogoProps {
  className?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  interactive?: boolean;
  animated?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<SilicaLogoProps['size']>, string> = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-9 w-9',
  lg: 'h-12 w-12',
  xl: 'h-16 w-16',
  hero: 'h-20 w-20',
};

export const SilicaLogo = React.memo(function SilicaLogo({
  className = '',
  size = 'md',
  interactive = true,
  animated = true,
}: SilicaLogoProps) {
  const dimensionClass = SIZE_CLASSES[size];
  const canAnimate = interactive && animated;

  return (
    <motion.div
      whileHover={canAnimate ? { scale: 1.05 } : undefined}
      whileTap={canAnimate ? { scale: 0.95 } : undefined}
      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
      className={`relative inline-flex shrink-0 select-none items-center justify-center overflow-visible ${dimensionClass} ${className}`}
    >
      {/* Single GPU-Accelerated Side-to-Side Neon RGB Edge Glow masked strictly to the transparent logo shape */}
      <span
        aria-hidden="true"
        className="silica-rgb-edge-mask pointer-events-none absolute -inset-[1.5px] opacity-95 blur-[2px]"
      />

      {/* Transparent Cloudflare R2 Logo without any border or background pedestal */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/assets/silica-logo.png?v=r2-logo-transparent"
        alt="Silica Messenger"
        draggable={false}
        decoding="async"
        className="silica-rgb-edge-img relative z-10 h-full w-full object-contain"
      />
    </motion.div>
  );
});
