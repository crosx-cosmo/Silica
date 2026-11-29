'use client';

import * as React from 'react';
import { Menu, Mail } from 'lucide-react';
import { motion } from 'motion/react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SilicaLogo } from '@/components/ui/silica-logo';

interface HeaderProps {
  onMobileMenuToggle?: () => void;
  onOpenSupport?: () => void;
  activeSectionTitle?: string;
}

/**
 * Compact mobile-only top bar (desktop uses the integrated 4-column floating shell).
 */
export function Header({
  onMobileMenuToggle,
  onOpenSupport,
  activeSectionTitle = 'My chats',
}: HeaderProps) {
  return (
    <header className="flex h-[3.25rem] w-full items-center justify-between gap-[0.75rem] border-b border-[#EEECF7] bg-white px-[1rem] md:hidden dark:border-[#242236] dark:bg-[#151520]">
      <div className="flex items-center gap-[0.625rem] min-w-0">
        {onMobileMenuToggle && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={onMobileMenuToggle}
            className="flex h-[2rem] w-[2rem] items-center justify-center rounded-[0.75rem] text-[#4D4966] hover:bg-[#F3F1FC] dark:text-[#B8B4CC] dark:hover:bg-[#232136] cursor-pointer"
            aria-label="Toggle navigation drawer"
          >
            <Menu className="h-[1.25rem] w-[1.25rem]" />
          </motion.button>
        )}
        <SilicaLogo size="sm" />
        <span className="text-[0.875rem] font-bold tracking-tight text-[#1D1B2B] truncate dark:text-white">
          {activeSectionTitle}
        </span>
      </div>

      <div className="flex items-center gap-[0.375rem] shrink-0">
        {onOpenSupport && (
          <motion.button
            type="button"
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={onOpenSupport}
            className="flex h-[2rem] w-[2rem] items-center justify-center rounded-full border border-[#E4E0F5] bg-[#F7F5FF] text-[#5B4BD6] hover:bg-[#EFEAFF] dark:border-[#322E4B] dark:bg-[#221F36] dark:text-[#D9F99D] cursor-pointer"
            title="Contact Email Support"
            aria-label="Contact Email Support"
          >
            <Mail className="h-[0.9rem] w-[0.9rem]" />
          </motion.button>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
}

