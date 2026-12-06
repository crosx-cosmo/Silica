'use client';

import * as React from 'react';
import { Search, X, MessageSquare } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { ConversationSummary } from '@/types/chat.types';

interface SidebarSearchProps {
  query: string;
  onQueryChange: (value: string) => void;
  conversations: ConversationSummary[];
  selectedConversationId?: string | null;
  onSelectConversation: (conversationId: string) => void;
}

export function SidebarSearch({
  query,
  onQueryChange,
  conversations,
  selectedConversationId,
  onSelectConversation,
}: SidebarSearchProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = React.useState(false);
  const [highlightedIndex, setHighlightedIndex] = React.useState(0);

  // Global Cmd/Ctrl+K shortcut to focus sidebar search
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const trimmed = query.trim().toLowerCase();

  const matches = React.useMemo(() => {
    if (!trimmed) return [];
    return conversations
      .filter((c) => {
        const title = (c.title || c.other_participant?.display_name || '').toLowerCase();
        const handle = (c.other_participant?.username || '').toLowerCase();
        const lastMsg = (c.last_message?.content || '').toLowerCase();
        return title.includes(trimmed) || handle.includes(trimmed) || lastMsg.includes(trimmed);
      })
      .slice(0, 5);
  }, [conversations, trimmed]);

  const showQuickResults = isFocused && trimmed.length > 0;
  const safeHighlight =
    matches.length > 0 ? Math.min(highlightedIndex, matches.length - 1) : 0;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (query) {
        onQueryChange('');
      } else {
        inputRef.current?.blur();
      }
      return;
    }

    if (!showQuickResults || matches.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % matches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + matches.length) % matches.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = matches[safeHighlight];
      if (target) {
        onSelectConversation(target.id);
        setIsFocused(false);
      }
    }
  };

  return (
    <div className="relative">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#8E89A6] dark:text-[#7F7A99]" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            onQueryChange(e.target.value);
            setHighlightedIndex(0);
          }}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            // Delay slightly so clicking a result item fires cleanly before closing
            setTimeout(() => setIsFocused(false), 150);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Quick search chats..."
          aria-label="Search active chat conversations"
          className="h-9 w-full rounded-xl bg-[#F5F4FA] pl-8 pr-12 text-xs text-[#1D1B2B] placeholder:text-[#9A95B0] border border-transparent focus:border-[#CFC5FF] focus:bg-white focus:outline-none transition-all dark:bg-[#1E1D2C] dark:text-white dark:placeholder:text-[#7A7694] dark:focus:border-[#5D4FB0] dark:focus:bg-[#232135]"
        />

        {query ? (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onQueryChange('');
              inputRef.current?.focus();
            }}
            className="absolute right-2 flex h-5 w-5 items-center justify-center rounded-md text-[#7B7694] hover:bg-[#E8E4FA] hover:text-[#1D1B2B] dark:hover:bg-[#312D4D] dark:hover:text-white transition-colors"
            aria-label="Clear search"
          >
            <X className="h-3 w-3" />
          </button>
        ) : (
          <kbd className="pointer-events-none absolute right-2 flex h-5 items-center justify-center rounded-md bg-[#EAE6FA] px-1.5 text-[0.59375rem] font-semibold text-[#685E9E] font-mono dark:bg-[#2C2847] dark:text-[#C5BAFF]">
            ⌘K
          </kbd>
        )}
      </div>

      {/* Instant Quick-Jump Match List */}
      {showQuickResults && (
        <div
          className="absolute left-0 right-0 top-10 z-30 rounded-xl border border-[#E5E2F5] bg-white p-1.5 shadow-lg dark:border-[#2C2A40] dark:bg-[#1A1927]"
          role="listbox"
          aria-label="Matching conversations"
        >
          {matches.length === 0 ? (
            <div className="flex items-center gap-2 px-2.5 py-2.5 text-[0.6875rem] text-[#8D89A3]">
              <MessageSquare className="h-3.5 w-3.5 shrink-0 opacity-70" />
              <span className="truncate">No active chats match &ldquo;{query.trim()}&rdquo;</span>
            </div>
          ) : (
            <div className="space-y-0.5">
              <div className="px-2 py-1 text-[0.59375rem] font-semibold uppercase tracking-wider text-[#9A96AE]">
                Active Chats ({matches.length})
              </div>
              {matches.map((chat, idx) => {
                const name = chat.title || chat.other_participant?.display_name || 'Private Chat';
                const isSelected = selectedConversationId === chat.id;
                const isHighlighted = idx === safeHighlight;

                return (
                  <button
                    key={chat.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectConversation(chat.id);
                      setIsFocused(false);
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors',
                      isHighlighted
                        ? 'bg-[#EFEAFF] dark:bg-[#2A2644]'
                        : 'hover:bg-[#F7F6FC] dark:hover:bg-[#232136]'
                    )}
                  >
                    <Avatar
                      size="xs"
                      src={chat.avatar_url || chat.other_participant?.avatar_url}
                      fallbackText={name}
                      status={chat.other_participant?.status || 'offline'}
                      showStatus={chat.type === 'direct'}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[0.71875rem] font-semibold text-[#1D1B2B] dark:text-white">
                        {name}
                      </p>
                      <p className="truncate text-[0.625rem] text-[#7D7896] dark:text-[#9D98B5]">
                        {chat.last_message?.content ||
                          (chat.other_participant?.username
                            ? `@${chat.other_participant.username}`
                            : 'Encrypted thread')}
                      </p>
                    </div>
                    {chat.unread_count > 0 && (
                      <Badge variant="count" className="shrink-0">
                        {chat.unread_count}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
