'use client';

import * as React from 'react';
import { Shield } from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';

interface AuthCardProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  description?: string;
}

export function AuthCard({
  title = 'Silica Messenger',
  description = 'Sign in securely to access your encrypted conversations.',
  className,
  children,
}: AuthCardProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: 'spring', stiffness: 320, damping: 28 }}
      className={cn(
        'w-full max-w-[26.25rem] overflow-hidden rounded-[1.5rem] border border-[#E6E3F5] bg-white shadow-[0_24px_60px_-20px_rgba(44,39,88,0.18)] dark:border-[#26253A] dark:bg-[#151520]',
        className
      )}
    >
      {/* Signature Pastel Lavender-Orchid Top Accent Header */}
      <div className="bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E5C5FA] px-[1.5rem] pt-[1.75rem] pb-[1.5rem] text-center dark:from-[#1C1B2B] dark:via-[#25203C] dark:to-[#322249]">
        <motion.div
          whileHover={{ scale: 1.06, rotate: -3 }}
          whileTap={{ scale: 0.95 }}
          className="mx-auto mb-[0.75rem] flex h-[3rem] w-[3rem] items-center justify-center rounded-[1rem] bg-gradient-to-br from-[#DFD5FF] via-[#BA9EFF] to-[#8C71F5] text-white shadow-sm ring-4 ring-white/70 dark:ring-white/10"
        >
          <Shield className="h-[1.5rem] w-[1.5rem]" strokeWidth={2.2} />
        </motion.div>
        <h1 className="text-[1.25rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
          {title}
        </h1>
        {description && (
          <p className="mt-[0.25rem] text-[0.75rem] text-[#645E82] dark:text-[#B9B3D6]">
            {description}
          </p>
        )}
      </div>

      <div className="p-[1.5rem]">{children}</div>
    </motion.div>
  );
}
