'use client';

import * as React from 'react';
import {
  MessageSquare,
  Users,
  Archive,
  Settings,
  Plus,
  KeyRound,
  Lock,
  Sparkles,
  Mail,
  LifeBuoy,
} from 'lucide-react';
import { motion } from 'motion/react';
import { cn } from '@/lib/utils';
import { NavigationTab, ConversationSummary } from '@/types/chat.types';
import type { UserStatus } from '@/types/database.types';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SilicaLogo } from '@/components/ui/silica-logo';
import { Avatar } from '@/components/ui/avatar';
import { SidebarSearch } from './sidebar-search';
import { useAuth } from '@/hooks/use-auth';

interface SidebarNavProps {
  activeTab: NavigationTab;
  onTabChange: (tab: NavigationTab) => void;
  conversations?: ConversationSummary[];
  selectedConversationId?: string | null;
  searchQuery?: string;
  onSearchQueryChange?: (value: string) => void;
  onSelectConversation?: (conversationId: string) => void;
  conversationsCount?: number;
  archivedCount?: number;
  unreadCount?: number;
  ownStatus?: UserStatus;
  onOpenProfileSettings?: () => void;
  onStartNewChat?: () => void;
  onCreateGroup?: () => void;
  onOpenSupport?: () => void;
  className?: string;
}

export const SidebarNav = React.memo(function SidebarNav({
  activeTab,
  onTabChange,
  conversations = [],
  selectedConversationId,
  searchQuery = '',
  onSearchQueryChange,
  onSelectConversation,
  conversationsCount = 0,
  archivedCount = 0,
  unreadCount = 0,
  ownStatus = 'online',
  onOpenProfileSettings,
  onStartNewChat,
  onCreateGroup,
  onOpenSupport,
  className,
}: SidebarNavProps) {
  const { profile } = useAuth();

  const mainNavItems = [
    {
      id: 'chats' as NavigationTab,
      label: 'Chats',
      icon: MessageSquare,
      badge: unreadCount > 0 ? unreadCount : conversationsCount > 0 ? conversationsCount : undefined,
    },
    {
      id: 'contacts' as NavigationTab,
      label: 'Contacts',
      icon: Users,
    },
    {
      id: 'archive' as NavigationTab,
      label: 'Archive',
      icon: Archive,
      badge: archivedCount > 0 ? archivedCount : undefined,
    },
    {
      id: 'settings' as NavigationTab,
      label: 'Settings',
      icon: Settings,
    },
  ];

  return (
    <aside
      className={cn(
        'flex h-full w-[13.75rem] shrink-0 flex-col justify-between border-r border-[#EEECF7] bg-white px-[0.875rem] py-[1rem] dark:border-[#242236] dark:bg-[#151520]',
        className
      )}
    >
      <div className="flex flex-col gap-[1rem] overflow-y-auto">
        {/* Top Brand Row + Theme Toggle + Avatar */}
        <div className="flex items-center justify-between gap-[0.5rem] px-[0.25rem]">
          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            onClick={() => onTabChange('chats')}
            className="flex items-center gap-[0.625rem] group focus-visible:outline-none cursor-pointer"
            title="Silica Private Messenger"
          >
            <SilicaLogo size="sm" interactive={false} />
            <span className="text-[0.95rem] font-extrabold tracking-tight text-[#1D1B2B] dark:text-white">
              Silica
            </span>
          </motion.button>

          <div className="flex items-center gap-[0.375rem]">
            <ThemeToggle align="left" />
            <motion.button
              type="button"
              whileHover={{ scale: 1.08 }}
              whileTap={{ scale: 0.94 }}
              onClick={() =>
                onOpenProfileSettings
                  ? onOpenProfileSettings()
                  : onTabChange('settings')
              }
              className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A89BFF] cursor-pointer"
              title={`${profile?.display_name || 'Profile'} (@${
                profile?.username || 'user'
              }) • ${ownStatus === 'online' ? 'Online' : 'Offline'}`}
              aria-label="Open profile settings"
            >
              <Avatar
                size="sm"
                src={profile?.avatar_url}
                fallbackText={profile?.display_name || 'Me'}
                status={ownStatus}
                showStatus
              />
            </motion.button>
          </div>
        </div>

        {/* Global Sidebar Search for Active Conversations */}
        {onSearchQueryChange && (
          <SidebarSearch
            query={searchQuery}
            onQueryChange={onSearchQueryChange}
            conversations={conversations}
            selectedConversationId={selectedConversationId}
            onSelectConversation={(id) => {
              onSelectConversation?.(id);
            }}
          />
        )}

        {/* MAIN Navigation Group */}
        <div>
          <div className="mb-[0.5rem] px-[0.625rem] text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-[#9A96AE] dark:text-[#767291]">
            Main
          </div>
          <nav className="flex flex-col gap-[0.25rem]" aria-label="Main Navigation">
            {mainNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <motion.button
                  key={item.id}
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  transition={{ duration: 0.12, ease: [0.22, 1, 0.36, 1] }}
                  onClick={() => onTabChange(item.id)}
                  className={cn(
                    'relative flex w-full items-center justify-between rounded-[0.75rem] px-[0.75rem] py-[0.625rem] text-[0.8125rem] transition-colors cursor-pointer',
                    isActive
                      ? 'text-[#1D1B2B] font-semibold dark:text-white'
                      : 'text-[#6A6680] font-medium hover:bg-[#F7F6FC] hover:text-[#1D1B2B] dark:text-[#9C98B4] dark:hover:bg-[#1E1C2D] dark:hover:text-white'
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="silica-active-nav-pill"
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-[0.75rem] bg-[#F3F0FF] dark:bg-[#242138]"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-[0.75rem]">
                    <Icon
                      className={cn(
                        'h-[1rem] w-[1rem]',
                        isActive
                          ? 'text-[#2C2847] dark:text-[#CFC5FF]'
                          : 'text-[#8D89A3] dark:text-[#7C7896]'
                      )}
                      strokeWidth={isActive ? 2.2 : 1.8}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="relative z-10 inline-flex h-[1.25rem] min-w-[1.25rem] items-center justify-center rounded-full bg-[#E8E3FF] px-[0.375rem] text-[0.6875rem] font-semibold text-[#3C3566] font-mono tabular-nums dark:bg-[#332E54] dark:text-[#DDD6FF]">
                      {item.badge}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </nav>
        </div>

        {/* WORKSPACE & SUPPORT Shortcuts Group */}
        <div className="border-t border-[#F0EEF8] pt-[1rem] dark:border-[#232134]">
          <div className="mb-[0.625rem] flex items-center justify-between px-[0.625rem]">
            <span className="text-[0.6875rem] font-semibold text-[#9A96AE] dark:text-[#767291]">
              Workspace &amp; Help
            </span>
            {onStartNewChat && (
              <button
                type="button"
                onClick={onStartNewChat}
                className="inline-flex items-center gap-[0.125rem] rounded-full bg-[#EFEAFF] px-[0.5rem] py-[0.125rem] text-[0.625rem] font-semibold text-[#5E4FD4] hover:bg-[#E3DCFF] active:scale-95 transition-all dark:bg-[#2A2644] dark:text-[#C5BAFF] dark:hover:bg-[#353057] cursor-pointer"
              >
                <Plus className="h-[0.625rem] w-[0.625rem]" />
                <span>New</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-[0.25rem]">
            {onCreateGroup && (
              <button
                type="button"
                onClick={onCreateGroup}
                className="flex w-full items-center gap-[0.625rem] rounded-[0.75rem] px-[0.625rem] py-[0.5rem] text-left text-[0.75rem] font-medium text-[#2F2C44] hover:bg-[#F7F6FC] active:scale-[0.98] transition-all dark:text-[#D9D6EC] dark:hover:bg-[#1E1C2D] cursor-pointer"
              >
                <span className="flex h-[1.75rem] w-[1.75rem] items-center justify-center rounded-[0.5rem] bg-[#6D5CE7] text-white dark:bg-[#7A68F0]">
                  <Users className="h-[0.875rem] w-[0.875rem]" />
                </span>
                <span className="truncate">New Group</span>
              </button>
            )}

            {onOpenProfileSettings && (
              <button
                type="button"
                onClick={onOpenProfileSettings}
                className="flex w-full items-center gap-[0.625rem] rounded-[0.75rem] px-[0.625rem] py-[0.5rem] text-left text-[0.75rem] font-medium text-[#2F2C44] hover:bg-[#F7F6FC] active:scale-[0.98] transition-all dark:text-[#D9D6EC] dark:hover:bg-[#1E1C2D] cursor-pointer"
              >
                <span className="flex h-[1.75rem] w-[1.75rem] items-center justify-center rounded-[0.5rem] bg-[#232133] text-white dark:bg-[#2A283F]">
                  <KeyRound className="h-[0.875rem] w-[0.875rem]" />
                </span>
                <span className="truncate">Profile &amp; Keys</span>
              </button>
            )}

            {onOpenSupport && (
              <button
                type="button"
                onClick={onOpenSupport}
                className="flex w-full items-center justify-between gap-[0.5rem] rounded-[0.75rem] px-[0.625rem] py-[0.5rem] text-left text-[0.75rem] font-medium text-[#2F2C44] hover:bg-[#F7F6FC] active:scale-[0.98] transition-all dark:text-[#D9D6EC] dark:hover:bg-[#1E1C2D] cursor-pointer"
                title="Contact Support (Email Only)"
              >
                <span className="flex items-center gap-[0.625rem] min-w-0">
                  <span className="flex h-[1.75rem] w-[1.75rem] shrink-0 items-center justify-center rounded-[0.5rem] bg-gradient-to-br from-[#6D5CE7] to-[#A855F7] text-white shadow-2xs">
                    <LifeBuoy className="h-[0.875rem] w-[0.875rem]" />
                  </span>
                  <span className="truncate">Contact Support</span>
                </span>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-[#EFEAFF] px-1.5 py-0.5 text-[0.5625rem] font-bold uppercase tracking-wider text-[#5E4FD4] dark:bg-[#2A2644] dark:text-[#D9F99D]">
                  <Mail className="h-2.5 w-2.5" />
                  <span>Email</span>
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Luxury Segmented Theme Switcher + Encrypted Chat CTA + CrosX Dev Studio Watermark */}
      <div className="mt-[0.75rem] space-y-[0.625rem] pt-[0.5rem]">
        <div className="flex flex-col gap-[0.25rem]">
          <span className="px-[0.375rem] text-[0.625rem] font-semibold uppercase tracking-[0.11em] text-[#9A96AE] dark:text-[#767291]">
            Atmosphere
          </span>
          <ThemeToggle
            variant="compact-pill"
            showLabels
            className="w-full justify-between"
          />
        </div>

        <motion.button
          type="button"
          whileHover={{ y: -2, scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          onClick={() =>
            onStartNewChat ? onStartNewChat() : onTabChange('contacts')
          }
          className="group relative w-full overflow-hidden rounded-[1rem] bg-gradient-to-br from-[#F7F4FF] via-[#ECE5FF] to-[#DFD3FF] p-[0.8125rem] text-center transition-shadow hover:shadow-md dark:from-[#26223C] dark:via-[#201C34] dark:to-[#191629] reading:from-[#F6EBDA] reading:via-[#EFE0C7] reading:to-[#E5D1B0] border border-[#E4DBFF] dark:border-[#322D4F] reading:border-[#DEC9A8] cursor-pointer"
        >
          <div className="mx-auto mb-[0.375rem] flex h-[2.125rem] w-[2.125rem] items-center justify-center rounded-full bg-[#685D9C] text-white shadow-sm transition-transform group-hover:scale-105 dark:bg-[#7A6BC2] reading:bg-[#8C5E24]">
            <Lock className="h-[0.9375rem] w-[0.9375rem]" strokeWidth={2.2} />
          </div>
          <p className="text-[0.75rem] font-bold text-[#231F3A] dark:text-white reading:text-[#2B231A]">
            Start Encrypted Chat
          </p>
          <p className="mt-[0.125rem] text-[0.65rem] leading-snug text-[#6F6891] dark:text-[#A8A2C5] reading:text-[#6B5A45]">
            Connect 1:1 with any verified Silica handle
          </p>
        </motion.button>

        {/* Agency Footer Watermark */}
        <div className="flex items-center justify-center gap-[0.375rem] rounded-[0.75rem] border border-[#EAE6F8] bg-[#FAF9FF]/90 px-[0.625rem] py-[0.375rem] text-center dark:border-white/8 dark:bg-[#1A1829]/90">
          <Sparkles className="h-[0.6875rem] w-[0.6875rem] shrink-0 text-[#A855F7] dark:text-[#D9F99D]" />
          <span className="text-[0.625rem] font-semibold tracking-wide text-[#5B547A] dark:text-[#C5BEE0]">
            Powerd By <strong className="font-bold text-[#1D1B2B] dark:text-white">CrosX Dev Studio</strong>
          </span>
        </div>
      </div>
    </aside>
  );
});
