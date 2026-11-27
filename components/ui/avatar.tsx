import * as React from 'react';
import Image from 'next/image';

interface AvatarProps {
  src?: string | null;
  alt?: string;
  fallbackText?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  status?: 'online' | 'offline' | 'away' | null;
  showStatus?: boolean;
  className?: string;
}

const sizeClasses = {
  xs: 'h-6 w-6 text-xs',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
};

const sizePixels = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 48,
  xl: 64,
};

const statusSizeClasses = {
  xs: 'h-2 w-2 ring-1',
  sm: 'h-2.5 w-2.5 ring-2',
  md: 'h-3 w-3 ring-2',
  lg: 'h-3.5 w-3.5 ring-2',
  xl: 'h-4 w-4 ring-2',
};

const statusColors = {
  online:
    'bg-[#A855F7] dark:bg-[#C084FC] shadow-[0_0_10px_2px_rgba(168,85,247,0.9)]',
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

export function Avatar({
  src,
  alt = 'Avatar',
  fallbackText,
  size = 'md',
  status,
  showStatus = true,
  className = '',
}: AvatarProps) {
  const [failedSrc, setFailedSrc] = React.useState<string | null>(null);
  const imageError = Boolean(src && failedSrc === src);

  const initials = getInitials(fallbackText || alt);
  const gradient = avatarGradients[getGradientIndex(fallbackText || alt)];
  const px = sizePixels[size];
  const isDataOrBlobUrl = Boolean(
    src && (src.startsWith('data:image/') || src.startsWith('blob:'))
  );

  return (
    <div className={`relative inline-flex shrink-0 select-none ${className}`}>
      <div
        className={`relative flex items-center justify-center overflow-hidden rounded-full font-medium text-white shadow-xs ${sizeClasses[size]} ${
          !src || imageError ? `bg-gradient-to-br ${gradient}` : 'bg-zinc-200 dark:bg-zinc-800'
        }`}
      >
        {src && !imageError ? (
          isDataOrBlobUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={alt}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
              onError={() => setFailedSrc(src)}
            />
          ) : (
            <Image
              src={src}
              alt={alt}
              width={px}
              height={px}
              className="h-full w-full object-cover"
              referrerPolicy="no-referrer"
              onError={() => setFailedSrc(src)}
            />
          )
        ) : (
          <span className="tracking-tight font-semibold">{initials}</span>
        )}
      </div>

      {status && showStatus && (
        <span
          className={`absolute right-0 bottom-0 block rounded-full ring-white dark:ring-[#151520] ${statusSizeClasses[size]} ${statusColors[status]}`}
          title={`Status: ${status === 'online' ? 'Online (Active Now)' : status}`}
        >
          {status === 'online' && (
            <span className="absolute -inset-0.5 animate-ping rounded-full bg-[#A855F7]/70" />
          )}
        </span>
      )}
    </div>
  );
}
