'use client';

import * as React from 'react';
import { Menu, Mail, Plus } from 'lucide-react';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SilicaLogo } from '@/components/ui/silica-logo';

interface HeaderProps {
  onMobileMenuToggle?: () => void;
  onOpenSupport?: () => void;
  onStartNewChat?: () => void;
  activeSectionTitle?: string;
}

/**
 * Compact mobile-only top bar (desktop uses the integrated 4-column floating shell).
 * Hidden automatically when a mobile conversation thread is open so the chat header owns the top bar.
 */
export const Header = React.memo(function Header({
  onMobileMenuToggle,
  onOpenSupport,
  onStartNewChat,
  activeSectionTitle = 'My chats',
}: HeaderProps) {
  return (
    <header className="flex h-[3.25rem] w-full shrink-0 items-center justify-between gap-3 border-b border-[#EEECF7] bg-white px-3.5 md:hidden dark:border-[#242236] dark:bg-[#151520]">
      <div className="flex items-center gap-2.5 min-w-0">
        {onMobileMenuToggle && (
          <button
            type="button"
            onClick={onMobileMenuToggle}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#4D4966] transition-colors hover:bg-[#F3F1FC] active:scale-95 dark:text-[#B8B4CC] dark:hover:bg-[#232136] cursor-pointer"
            aria-label="Toggle navigation drawer"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <SilicaLogo size="sm" />
        <span className="truncate text-[0.9375rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
          {activeSectionTitle}
        </span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {onStartNewChat && (
          <button
            type="button"
            onClick={onStartNewChat}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-[#232133] text-white transition-colors hover:bg-[#35324D] active:scale-95 dark:bg-[#29273D] dark:hover:bg-[#3B3857] cursor-pointer"
            title="New Encrypted Chat"
            aria-label="New Encrypted Chat"
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
        {onOpenSupport && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E4E0F5] bg-[#F7F5FF] text-[#5B4BD6] transition-colors hover:bg-[#EFEAFF] active:scale-95 dark:border-[#322E4B] dark:bg-[#221F36] dark:text-[#D9F99D] cursor-pointer"
            title="Contact Email Support"
            aria-label="Contact Email Support"
          >
            <Mail className="h-3.5 w-3.5" />
          </button>
        )}
        <ThemeToggle />
      </div>
    </header>
  );
});
