'use client';

import React, { useState, useEffect } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { ContactSearchSkeleton } from '@/components/ui/chat-skeletons';
import { Search, Loader2, MessageSquarePlus, UserX, AlertCircle, Shield } from 'lucide-react';
import { searchUsers } from '@/lib/services/user-service';
import { useAuth } from '@/hooks/use-auth';
import type { UserProfile } from '@/types/database.types';

interface UserSearchDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectUser: (user: UserProfile) => void;
  isStartingConversation?: boolean;
}

export function UserSearchDialog({
  open,
  onOpenChange,
  onSelectUser,
  isStartingConversation = false,
}: UserSearchDialogProps) {
  const { user: currentUser } = useAuth();
  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<UserProfile[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Debounced search
  useEffect(() => {
    const clean = searchQuery.trim().toLowerCase().replace(/^@/, '');
    if (clean.length < 2) {
      return;
    }

    let isCancelled = false;

    const timeout = setTimeout(async () => {
      setIsSearching(true);
      setError(null);
      const res = await searchUsers(clean, currentUser?.id);
      if (!isCancelled) {
        setIsSearching(false);
        setHasSearched(true);
        if (res.error) {
          setError(res.error);
        } else {
          setResults(res.users);
        }
      }
    }, 350);

    return () => {
      isCancelled = true;
      clearTimeout(timeout);
    };
  }, [searchQuery, currentUser?.id]);

  const handleOpenChange = (newOpen: boolean) => {
    if (!newOpen) {
      setSearchQuery('');
      setResults([]);
      setIsSearching(false);
      setHasSearched(false);
      setError(null);
    }
    onOpenChange(newOpen);
  };

  const handleQueryChange = (val: string) => {
    setSearchQuery(val);
    const clean = val.trim().toLowerCase().replace(/^@/, '');
    if (clean.length < 2) {
      setResults([]);
      setIsSearching(false);
      setHasSearched(false);
      setError(null);
    }
  };

  const handleSelect = (selected: UserProfile) => {
    onSelectUser(selected);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Discover & Message Users"
      description="Search verified users by handle or name to start an encrypted private conversation."
    >
      <div className="space-y-4">
        {/* Search Input */}
        <div className="relative">
          <Input
            placeholder="Search by name or @username..."
            value={searchQuery}
            onChange={(e) => handleQueryChange(e.target.value)}
            startIcon={<Search className="h-4 w-4" />}
            endIcon={
              isSearching ? <Loader2 className="h-4 w-4 animate-spin text-zinc-400" /> : undefined
            }
            autoFocus
            className="text-xs h-9"
          />
        </div>

        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50/80 p-2.5 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Results Viewport */}
        <div className="min-h-[220px] max-h-[320px] overflow-y-auto divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 bg-zinc-50/30 dark:divide-zinc-900 dark:border-zinc-800/80 dark:bg-zinc-950/30">
          {searchQuery.trim().length < 2 && (
            <div className="flex h-[220px] flex-col items-center justify-center p-6 text-center text-zinc-400 dark:text-zinc-500">
              <Search className="h-8 w-8 mb-2 stroke-1 opacity-50" />
              <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                Type at least 2 characters to search
              </p>
              <p className="mt-0.5 text-2xs">Discover users on the Whisper private network</p>
            </div>
          )}

          {searchQuery.trim().length >= 2 && isSearching && results.length === 0 && (
            <ContactSearchSkeleton count={3} />
          )}

          {searchQuery.trim().length >= 2 && !isSearching && hasSearched && results.length === 0 && (
            <div className="flex h-[220px] flex-col items-center justify-center p-6 text-center text-zinc-400 dark:text-zinc-500">
              <UserX className="h-8 w-8 mb-2 stroke-1 opacity-50" />
              <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">No users found</p>
              <p className="mt-0.5 text-2xs">Check the username spelling or search by display name</p>
            </div>
          )}

          {results.map((targetUser) => (
            <div
              key={targetUser.id}
              className="flex items-center justify-between gap-3 p-3 hover:bg-zinc-100/60 transition-colors dark:hover:bg-zinc-900/60"
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  src={targetUser.avatar_url}
                  fallbackText={targetUser.display_name}
                  size="md"
                  status="online"
                  showStatus
                  className="ring-1 ring-zinc-300 dark:ring-zinc-700 shrink-0"
                />
                <div className="min-w-0 text-left">
                  <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                    {targetUser.display_name}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    @{targetUser.username}
                  </p>
                  {targetUser.bio && (
                    <p className="text-2xs text-zinc-400 dark:text-zinc-500 truncate mt-0.5 max-w-xs">
                      {targetUser.bio}
                    </p>
                  )}
                </div>
              </div>

              <Button
                size="sm"
                variant="default"
                disabled={isStartingConversation}
                onClick={() => handleSelect(targetUser)}
                className="gap-1.5 shrink-0 text-xs h-8"
              >
                {isStartingConversation ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                )}
                <span>Message</span>
              </Button>
            </div>
          ))}
        </div>

        {/* Security Notice */}
        <div className="flex items-center gap-2 rounded-lg bg-zinc-100/70 px-3 py-2 text-2xs text-zinc-500 dark:bg-zinc-900/60 dark:text-zinc-400">
          <Shield className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span>
            Only verified public profiles and handles are discoverable. Emails and private credentials remain strictly protected.
          </span>
        </div>
      </div>
    </Dialog>
  );
}
