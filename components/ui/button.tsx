'use client';

import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A89BFF] dark:focus-visible:ring-[#8E7CFF] disabled:pointer-events-none disabled:opacity-50 select-none active:scale-[0.98]',
  {
    variants: {
      variant: {
        default:
          'bg-[#232133] text-white hover:bg-[#322F47] dark:bg-[#EAE7FF] dark:text-[#181625] dark:hover:bg-white shadow-xs',
        primary:
          'bg-[#6D5CE7] text-white hover:bg-[#5E4CD9] shadow-xs',
        destructive:
          'bg-red-600 text-white hover:bg-red-500 shadow-xs',
        outline:
          'border border-[#E5E3F2] bg-white text-[#232133] hover:bg-[#F5F4FC] dark:border-[#2C2A3F] dark:bg-[#1B1A28] dark:text-[#EAE8F6] dark:hover:bg-[#252336]',
        secondary:
          'bg-[#F2F0FF] text-[#2F2B47] hover:bg-[#E7E3FF] dark:bg-[#242238] dark:text-[#E5E2F8] dark:hover:bg-[#2F2C47]',
        ghost:
          'hover:bg-[#F3F1FC] hover:text-[#1F1D2E] dark:hover:bg-[#232134] dark:hover:text-white',
        link:
          'text-[#4F44A8] underline-offset-4 hover:underline dark:text-[#B5A8FF]',
      },
      size: {
        default: 'h-9 px-4 py-2',
        sm: 'h-8 rounded-xl px-3 text-xs',
        lg: 'h-11 rounded-xl px-6 text-sm',
        icon: 'h-9 w-9 p-0',
        'icon-sm': 'h-8 w-8 p-0',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      onPointerEnter,
      onPointerLeave,
      onPointerDown,
      disabled,
      ...props
    },
    ref
  ) => {
    const internalRef = React.useRef<HTMLButtonElement | null>(null);

    const setRefs = React.useCallback(
      (node: HTMLButtonElement | null) => {
        internalRef.current = node;
        if (typeof ref === 'function') {
          ref(node);
        } else if (ref) {
          ref.current = node;
        }
      },
      [ref]
    );

    const handlePointerEnter = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerEnter?.(e);
      if (disabled || !internalRef.current) return;
      import('gsap')
        .then(({ default: gsap }) => {
          if (!internalRef.current) return;
          gsap.to(internalRef.current, {
            y: -1,
            scale: 1.018,
            duration: 0.22,
            ease: 'power2.out',
            overwrite: 'auto',
          });
        })
        .catch(() => {});
    };

    const handlePointerLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerLeave?.(e);
      if (!internalRef.current) return;
      import('gsap')
        .then(({ default: gsap }) => {
          if (!internalRef.current) return;
          gsap.to(internalRef.current, {
            y: 0,
            scale: 1,
            duration: 0.28,
            ease: 'elastic.out(1, 0.55)',
            overwrite: 'auto',
          });
        })
        .catch(() => {});
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
      onPointerDown?.(e);
      if (disabled || !internalRef.current) return;
      import('gsap')
        .then(({ default: gsap }) => {
          if (!internalRef.current) return;
          gsap.fromTo(
            internalRef.current,
            { scale: 0.95 },
            {
              scale: 1,
              duration: 0.34,
              ease: 'elastic.out(1.15, 0.45)',
              overwrite: 'auto',
            }
          );
        })
        .catch(() => {});
    };

    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={setRefs}
        disabled={disabled}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button, buttonVariants };

