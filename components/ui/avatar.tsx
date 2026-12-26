'use client';

import * as React from 'react';
import Image from 'next/image';
import { motion } from 'motion/react';

export interface AvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  src?: string | null;
  alt?: string;
  fallbackText?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: 'online' | 'offline' | 'away' | null;
  showStatus?: boolean;
  layoutId?: string;
  className?: string;
}

const sizeClasses = {
  xs: 'h-6 w-6 min-h-6 min-w-6 aspect-square text-xs',
  sm: 'h-8 w-8 min-h-8 min-w-8 aspect-square text-xs',
  md: 'h-10 w-10 min-h-10 min-w-10 aspect-square text-sm',
  lg: 'h-12 w-12 min-h-12 min-w-12 aspect-square text-base',
  xl: 'h-16 w-16 min-h-16 min-w-16 aspect-square text-lg',
};

const sizePixels = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
  xl: 64,
};

const statusSizeClasses = {
  xs: 'h-2 w-2 aspect-square ring-1',
  sm: 'h-2.5 w-2.5 aspect-square ring-2',
  md: 'h-3 w-3 aspect-square ring-2',
  lg: 'h-3.5 w-3.5 aspect-square ring-2',
  xl: 'h-4 w-4 aspect-square ring-2',
};

const statusColors = {
  online:
    'bg-[#10B981] dark:bg-[#10B981] shadow-[0_0_8px_1px_rgba(16,185,129,0.55)]',
  offline: 'bg-zinc-400 dark:bg-zinc-600',
  away: 'bg-amber-500 shadow-[0_0_6px_1px_rgba(245,158,11,0.5)]',
};

// Warm luxury palette for deterministic initials avatars
const avatarGradients = [
  'from-violet-600 to-indigo-600',
  'from-blue-600 to-cyan-600',
  'from-emerald-600 to-teal-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-fuchsia-600 to-purple-600',
];

function getInitials(text?: string): string {
  if (!text) return '?';
  const cleaned = text.trim();
  if (!cleaned) return '?';
  const parts = cleaned.split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getGradientIndex(text?: string): number {
  if (!text) return 0;
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = text.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash) % avatarGradients.length;
}

const NEXT_IMAGE_ALLOWED_HOSTS = new Set([
  'picsum.photos',
  'lh3.googleusercontent.com',
]);

function shouldUsePlainImg(src: string): boolean {
  if (src.startsWith('data:image/') || src.startsWith('blob:')) return true;
  if (src.startsWith('/')) return false;
  try {
    const parsed = new URL(src);
    return !NEXT_IMAGE_ALLOWED_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return true;
  }
}

export const Avatar = React.memo(function Avatar({
  src,
  alt = 'Avatar',
  fallbackText,
  size = 'md',
  status,
  showStatus = true,
  layoutId,
  className = '',
  ...props
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const imageError = Boolean(src && failedSrc === src);

  const initials = getInitials(fallbackText || alt);
  const gradient = avatarGradients[getGradientIndex(fallbackText || alt)];
  const px = sizePixels[size];
  const usePlainImg = Boolean(src && shouldUsePlainImg(src));

  const innerClassName = `relative flex h-full w-full aspect-square shrink-0 items-center justify-center overflow-hidden rounded-full ring-2 ring-violet-500/20 font-medium text-white shadow-xs ${
    !src || imageError ? `bg-gradient-to-br ${gradient}` : 'bg-zinc-200 dark:bg-zinc-800'
  }`;

  const innerContent =
    src && !imageError ? (
      usePlainImg ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={alt}
          decoding="async"
          loading="lazy"
          className="h-full w-full aspect-square rounded-full object-cover object-center"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
        />
      ) : (
        <Image
          src={src}
          alt={alt}
          width={px}
          height={px}
          className="h-full w-full aspect-square rounded-full object-cover object-center"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
        />
      )
    ) : (
      <span className="tracking-tight font-semibold">{initials}</span>
    );

  return (
    <div
      className={`relative inline-flex aspect-square shrink-0 items-center justify-center select-none rounded-full ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {layoutId ? (
        <motion.div layoutId={layoutId} className={innerClassName}>
          {innerContent}
        </motion.div>
      ) : (
        <div className={innerClassName}>{innerContent}</div>
      )}

      {status && showStatus && (
        <span
          className={`pointer-events-none absolute right-0 bottom-0 block rounded-full ring-white dark:ring-[#151520] ${statusSizeClasses[size]} ${statusColors[status]}`}
          title={`Status: ${status === 'online' ? 'Active now' : status}`}
        />
      )}
    </div>
  );
});
