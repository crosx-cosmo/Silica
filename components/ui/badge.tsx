import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center text-xs font-medium transition-colors select-none',
  {
    variants: {
      variant: {
        default:
          'bg-[#F1EEFF] text-[#4C457A] dark:bg-[#26233D] dark:text-[#CEC5FF] px-2 py-0.5 rounded-lg',
        primary:
          'bg-[#232133] text-white dark:bg-[#EAE7FF] dark:text-[#181625] px-2 py-0.5 rounded-lg',
        count:
          'min-w-5 h-5 px-1.5 flex items-center justify-center rounded-full bg-[#ECE8FF] text-[0.6875rem] font-semibold text-[#3C3566] dark:bg-[#322C54] dark:text-[#DCD5FF] tabular-nums',
        outline:
          'border border-[#E5E3F2] text-[#4D4A64] dark:border-[#2C2A3F] dark:text-[#B9B5D0] px-2 py-0.5 rounded-lg',
        muted:
          'text-[#8A86A0] dark:text-[#7D7996] text-xs',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
