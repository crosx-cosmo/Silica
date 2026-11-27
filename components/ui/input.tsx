'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface InputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, startIcon, endIcon, ...props }, ref) => {
    return (
      <div className="relative flex w-full items-center">
        {startIcon && (
          <div className="pointer-events-none absolute left-3.5 flex items-center justify-center text-[#9490A8] dark:text-[#7E7A96]">
            {startIcon}
          </div>
        )}
        <input
          type={type}
          className={cn(
            'flex h-10 w-full rounded-xl border border-[#E7E5F4] bg-[#F7F6FC] px-3.5 py-2 text-sm text-[#1F1D2E] transition-all placeholder:text-[#9894AC] focus-visible:border-[#B9AAFF] focus-visible:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E5DEFF] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#2A283D] dark:bg-[#1B1A29] dark:text-[#F4F3FA] dark:placeholder:text-[#716D8A] dark:focus-visible:border-[#6C5DD3] dark:focus-visible:bg-[#1F1E2F] dark:focus-visible:ring-[#3A3166]',
            startIcon && 'pl-10',
            endIcon && 'pr-10',
            className
          )}
          ref={ref}
          {...props}
        />
        {endIcon && (
          <div className="absolute right-3 flex items-center justify-center text-[#9490A8] dark:text-[#7E7A96]">
            {endIcon}
          </div>
        )}
      </div>
    );
  }
);
Input.displayName = 'Input';

export { Input };
