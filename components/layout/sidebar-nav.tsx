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
import { cn } from '@/lib/utils';
import { NavigationTab, ConversationSummary } from '@/types/chat.types';
import type { UserStatus } from '@/types/database.types';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { SilicaLogo } from '@/components/ui/silica-logo';
import { Avatar } from '@/components/ui/avatar';
import { SidebarSearch } from './sidebar-search';
import { useAuth } from '@/hooks/use-auth';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';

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
  const { user, profile } = useAuth();
  const isCurrentUserAdmin = isAdminUserProfile(profile, user?.email);

  const mainNavItems = React.useMemo(
    () => [
      {
        id: 'chats' as NavigationTab,
        label: 'Chats',
        icon: MessageSquare,
        badge:
          unreadCount > 0
            ? unreadCount
            : conversationsCount > 0
            ? conversationsCount
            : undefined,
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
    ],
    [unreadCount, conversationsCount, archivedCount]
  );

  return (
    <aside
      className={cn(
        'flex h-full w-[14rem] shrink-0 flex-col justify-between overflow-x-hidden border-r border-[#EEECF7] bg-white px-3.5 py-4 dark:border-[#242236] dark:bg-[#151520]',
        className
      )}
    >
      <div className="no-scrollbar flex flex-col gap-4 overflow-y-auto overflow-x-hidden">
        {/* Top Brand Row + Aligned User Profile & Theme Toggle Dock */}
        <div className="flex h-10 items-center justify-between gap-2 px-1">
          <div
            onClick={() => onTabChange('chats')}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onTabChange('chats');
              }
            }}
            className="flex min-w-0 items-center gap-2 group focus-visible:outline-none cursor-pointer"
            title="Silica Private Messenger"
          >
            <SilicaLogo size="sm" />
            <span className="truncate text-[0.95rem] font-extrabold tracking-tight text-[#1D1B2B] dark:text-white">
              Silica
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 rounded-full border border-[#EAE6F8] bg-[#F8F7FC] p-1 shadow-2xs dark:border-[#2A273F] dark:bg-[#1D1B2B]">
            <button
              type="button"
              onClick={() =>
                onOpenProfileSettings
                  ? onOpenProfileSettings()
                  : onTabChange('settings')
              }
              className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A89BFF] cursor-pointer"
              title={`${profile?.display_name || 'Profile'} (@${
                profile?.username || 'user'
              }) • ${ownStatus === 'online' ? 'Active now' : 'Offline'}`}
              aria-label="Open profile settings"
            >
              <Avatar
                size="xs"
                src={profile?.avatar_url}
                fallbackText={profile?.display_name || 'Me'}
                status={ownStatus}
                showStatus
                className="h-7 w-7"
              />
            </button>
            <div className="h-3.5 w-[1px] bg-[#E2DDF5] dark:bg-[#2F2B46]" aria-hidden="true" />
            <ThemeToggle align="left" className="h-7 w-7 border-0 bg-transparent shadow-none" />
          </div>
        </div>

        {/* Luxury Admin Identity Card when signed in as amalpradhan170@gmail.com */}
        {isCurrentUserAdmin && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F59E0B]/40 bg-gradient-to-r from-[#1A1008] via-[#2B190C] to-[#1A1008] px-2.5 py-2 text-white shadow-sm">
            <div className="min-w-0">
              <p className="truncate text-[0.6875rem] font-bold text-[#FEF3C7]">
                {profile?.display_name || 'Amal Pradhan'}
              </p>
              <p className="truncate font-mono text-[0.59375rem] text-[#FBBF24]/85">
                @{profile?.username || 'amalpradhan170'}
              </p>
            </div>
            <AdminBadge size="xs" />
          </div>
        )}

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
          <div className="mb-1.5 px-2.5 text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-[#9A96AE] dark:text-[#767291]">
            Main
          </div>
          <nav className="flex flex-col gap-1" aria-label="Main Navigation">
            {mainNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onTabChange(item.id)}
                  className={cn(
                    'relative flex h-10 w-full items-center justify-between rounded-xl px-3 text-[0.8125rem] transition-colors duration-150 cursor-pointer',
                    isActive
                      ? 'bg-[#F3F0FF] text-[#1D1B2B] font-semibold dark:bg-[#242138] dark:text-white'
                      : 'text-[#6A6680] font-medium hover:bg-[#F7F6FC] hover:text-[#1D1B2B] dark:text-[#9C98B4] dark:hover:bg-[#1E1C2D] dark:hover:text-white'
                  )}
                >
                  <span className="flex items-center gap-3">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive
                          ? 'text-[#2C2847] dark:text-[#CFC5FF]'
                          : 'text-[#8D89A3] dark:text-[#7C7896]'
                      )}
                      strokeWidth={isActive ? 2.2 : 1.8}
                    />
                    <span>{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E8E3FF] px-1.5 text-[0.6875rem] font-semibold text-[#3C3566] font-mono tabular-nums dark:bg-[#332E54] dark:text-[#DDD6FF]">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* WORKSPACE & SUPPORT Shortcuts Group */}
        <div className="border-t border-[#F0EEF8] pt-3.5 dark:border-[#232134]">
          <div className="mb-2 flex items-center justify-between px-2.5">
            <span className="text-[0.6875rem] font-semibold text-[#9A96AE] dark:text-[#767291]">
              Workspace &amp; Help
            </span>
            {onStartNewChat && (
              <button
                type="button"
                onClick={onStartNewChat}
                className="inline-flex items-center gap-0.5 rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[0.625rem] font-semibold text-[#5E4FD4] hover:bg-[#E3DCFF] active:scale-95 transition-all dark:bg-[#2A2644] dark:text-[#C5BAFF] dark:hover:bg-[#353057] cursor-pointer"
              >
                <Plus className="h-2.5 w-2.5" />
                <span>New</span>
              </button>
            )}
          </div>

          <div className="flex flex-col gap-1">
            {onCreateGroup && (
              <button
                type="button"
                onClick={onCreateGroup}
                className="flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[0.75rem] font-medium text-[#2F2C44] hover:bg-[#F7F6FC] active:scale-[0.98] transition-all dark:text-[#D9D6EC] dark:hover:bg-[#1E1C2D] cursor-pointer"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#6D5CE7] text-white dark:bg-[#7A68F0]">
                  <Users className="h-3.5 w-3.5" />
                </span>
                <span className="truncate">New Group</span>
              </button>
            )}

            {onOpenProfileSettings && (
              <button
                type="button"
                onClick={onOpenProfileSettings}
                className="flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[0.75rem] font-medium text-[#2F2C44] hover:bg-[#F7F6FC] active:scale-[0.98] transition-all dark:text-[#D9D6EC] dark:hover:bg-[#1E1C2D] cursor-pointer"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#232133] text-white dark:bg-[#2A283F]">
                  <KeyRound className="h-3.5 w-3.5" />
                </span>
                <span className="truncate">Profile &amp; Keys</span>
              </button>
            )}

            {onOpenSupport && (
              <button
                type="button"
                onClick={onOpenSupport}
                className="flex h-9 w-full items-center justify-between gap-2 rounded-xl px-2.5 text-left text-[0.75rem] font-medium text-[#2F2C44] hover:bg-[#F7F6FC] active:scale-[0.98] transition-all dark:text-[#D9D6EC] dark:hover:bg-[#1E1C2D] cursor-pointer"
                title="Contact Support (Email Only)"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#6D5CE7] to-[#A855F7] text-white shadow-2xs">
                    <LifeBuoy className="h-3.5 w-3.5" />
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

      {/* Bottom Encrypted Chat CTA + CrosX Dev Studio Watermark */}
      <div className="mt-3 space-y-2.5 pt-2">
        <button
          type="button"
          onClick={() =>
            onStartNewChat ? onStartNewChat() : onTabChange('contacts')
          }
          className="group relative w-full overflow-hidden rounded-2xl bg-gradient-to-br from-[#F7F4FF] via-[#ECE5FF] to-[#DFD3FF] p-3 text-center transition-all hover:shadow-md active:scale-[0.98] dark:from-[#26223C] dark:via-[#201C34] dark:to-[#191629] reading:from-[#F6EBDA] reading:via-[#EFE0C7] reading:to-[#E5D1B0] border border-[#E4DBFF] dark:border-[#322D4F] reading:border-[#DEC9A8] cursor-pointer"
        >
          <div className="mx-auto mb-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-[#685D9C] text-white shadow-sm transition-transform group-hover:scale-105 dark:bg-[#7A6BC2] reading:bg-[#8C5E24]">
            <Lock className="h-3.5 w-3.5" strokeWidth={2.2} />
          </div>
          <p className="text-xs font-bold text-[#231F3A] dark:text-white reading:text-[#2B231A]">
            Start Encrypted Chat
          </p>
          <p className="mt-0.5 text-[0.65rem] leading-snug text-[#6F6891] dark:text-[#A8A2C5] reading:text-[#6B5A45]">
            Connect 1:1 with any verified Silica handle
          </p>
        </button>

        {/* Agency Footer Watermark */}
        <div className="flex items-center justify-center gap-1.5 rounded-xl border border-[#EAE6F8] bg-[#FAF9FF]/90 px-2.5 py-1.5 text-center dark:border-white/8 dark:bg-[#1A1829]/90">
          <Sparkles className="h-2.5 w-2.5 shrink-0 text-[#A855F7] dark:text-[#D9F99D]" />
          <span className="text-[0.625rem] font-semibold tracking-wide text-[#5B547A] dark:text-[#C5BEE0]">
            Powerd By <strong className="font-bold text-[#1D1B2B] dark:text-white">CrosX Dev Studio</strong>
          </span>
        </div>
      </div>
    </aside>
  );
});
