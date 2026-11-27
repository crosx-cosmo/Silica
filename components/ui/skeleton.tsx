import { cn } from '@/lib/utils';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'lavender' | 'dark' | 'mint';
}

export function Skeleton({
  className,
  variant = 'default',
  ...props
}: SkeletonProps) {
  const variantClasses =
    variant === 'dark'
      ? 'bg-white/10'
      : variant === 'lavender'
      ? 'bg-[#E5DCFA]/80 dark:bg-[#2B2547]'
      : variant === 'mint'
      ? 'bg-[#D7F2DA]/85 dark:bg-[#223F2F]'
      : 'bg-[#EEEBF7] dark:bg-[#232136]';

  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-pulse rounded-lg',
        variantClasses,
        className
      )}
      {...props}
    />
  );
}
