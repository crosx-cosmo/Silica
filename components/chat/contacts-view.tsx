'use client';

import * as React from 'react';
import { Search, Loader2, MessageSquarePlus, UserX, Users, Shield } from 'lucide-react';
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { ContactSearchSkeleton } from '@/components/ui/chat-skeletons';
import { searchUsers } from '@/lib/services/user-service';
import { useAuth } from '@/hooks/use-auth';
import type { UserProfile } from '@/types/database.types';

interface ContactsViewProps {
  onStartConversation: (user: UserProfile) => void;
  isStartingConversation?: boolean;
}

export function ContactsView({
  onStartConversation,
  isStartingConversation = false,
}: ContactsViewProps) {
  const { user: currentUser } = useAuth();
  const [searchQuery, setSearchQuery] = React.useState('');
  const [results, setResults] = React.useState<UserProfile[]>([]);
  const [isSearching, setIsSearching] = React.useState(false);
  const [hasSearched, setHasSearched] = React.useState(false);

  React.useEffect(() => {
    const clean = searchQuery.trim().toLowerCase().replace(/^@/, '');
    if (clean.length < 2) {
      return;
    }

    let isCancelled = false;

    const timeout = setTimeout(async () => {
      setIsSearching(true);
      const res = await searchUsers(clean, currentUser?.id);
      if (!isCancelled) {
        setIsSearching(false);
        setHasSearched(true);
        setResults(res.users);
      }
    }, 350);

    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    };
  }, [searchQuery, currentUser?.id]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
    const clean = val.trim().toLowerCase().replace(/^@/, '');
    if (clean.length < 2) {
      setResults([]);
      setIsSearching(false);
      setHasSearched(false);
    }
  };

  return (
    <div className="flex h-full w-full flex-col bg-white dark:bg-[#151520]">
      {/* Header and Search */}
      <div className="px-4 pt-4 pb-3 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
            Contacts
          </h2>
          <span className="inline-flex items-center gap-1 rounded-full bg-[#F1EEFF] px-2.5 py-0.5 text-[11px] font-semibold text-[#4E448A] dark:bg-[#272340] dark:text-[#D5CEFF]">
            <Shield className="h-3 w-3" />
            <span>Directory</span>
          </span>
        </div>

        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-3.5 h-4 w-4 text-[#9D99B2]" />
          <input
            type="text"
            placeholder="Search name or @username..."
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="h-10 w-full rounded-xl bg-[#F5F4FA] pl-10 pr-9 text-xs text-[#1D1B2B] placeholder:text-[#9D99B2] border border-transparent focus:border-[#D4CAFF] focus:bg-white focus:outline-none transition-all dark:bg-[#1E1D2C] dark:text-white dark:placeholder:text-[#787492] dark:focus:border-[#53469E] dark:focus:bg-[#222033]"
          />
          {isSearching && (
            <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-[#7A68F0]" />
          )}
        </div>
      </div>

      {/* Directory Viewport */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {searchQuery.trim().length < 2 && (
          <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F0FF] text-[#6B5CE7] dark:bg-[#232038] dark:text-[#C5BAFF]">
              <Users className="h-5 w-5" />
            </div>
            <p className="text-sm font-semibold text-[#1D1B2B] dark:text-white">
              User Discovery
            </p>
            <p className="mt-1 text-xs text-[#8D89A3] max-w-[230px]">
              Type at least 2 characters of a contact&apos;s name or handle to start an encrypted chat.
            </p>
          </div>
        )}

        {searchQuery.trim().length >= 2 && isSearching && results.length === 0 && (
          <ContactSearchSkeleton count={4} />
        )}

        {searchQuery.trim().length >= 2 && !isSearching && hasSearched && results.length === 0 && (
          <div className="flex flex-col items-center justify-center p-8 text-center text-[#8D89A3]">
            <UserX className="h-6 w-6 mb-2 opacity-60" />
            <p className="text-xs font-semibold text-[#3C3952] dark:text-[#D4D1E6]">
              No users found
            </p>
            <p className="mt-0.5 text-[11px]">Check the username spelling</p>
          </div>
        )}

        {results.map((targetUser) => (
          <motion.div
            key={targetUser.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            whileHover={{ x: 2 }}
            className="flex items-center justify-between gap-3 rounded-2xl px-3 py-3 hover:bg-[#F7F6FC] dark:hover:bg-[#1D1C2B] transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Avatar
                src={targetUser.avatar_url}
                fallbackText={targetUser.display_name}
                size="md"
                status="online"
                showStatus
                className="shrink-0"
              />
              <div className="min-w-0 text-left">
                <p className="text-[13.5px] font-semibold text-[#1D1B2B] dark:text-white truncate">
                  {targetUser.display_name}
                </p>
                <p className="text-xs text-[#7F7B94] dark:text-[#9894B0] truncate">
                  @{targetUser.username}
                </p>
                {targetUser.bio && (
                  <p className="text-[11px] text-[#9A96AE] truncate mt-0.5 max-w-[160px]">
                    {targetUser.bio}
                  </p>
                )}
              </div>
            </div>

            <Button
              size="sm"
              variant="default"
              disabled={isStartingConversation}
              onClick={() => onStartConversation(targetUser)}
              className="gap-1.5 shrink-0 text-xs h-8 rounded-full px-3.5"
            >
              {isStartingConversation ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <MessageSquarePlus className="h-3.5 w-3.5" />
              )}
              <span>Chat</span>
            </Button>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
