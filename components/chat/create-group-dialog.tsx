'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Users, Search, X, Check, Loader2, Sparkles, Lock, Camera, Trash2 } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { fetchUserProfilesByIds, searchUsers } from '@/lib/services/user-service';
import { createGroupConversation } from '@/lib/services/conversation-service';
import { compressAvatarImageFile } from '@/lib/utils/image-compressor';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

interface CreateGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string;
  currentUserName: string;
  friendIds?: string[];
  onGroupCreated: (conversationId: string) => void;
}

export function CreateGroupDialog({
  open,
  onOpenChange,
  currentUserId,
  currentUserName,
  friendIds = [],
  onGroupCreated,
}: CreateGroupDialogProps) {
  const [groupTitle, setGroupTitle] = React.useState('');
  const [groupDescription, setGroupDescription] = React.useState('');
  const [groupAvatarUrl, setGroupAvatarUrl] = React.useState<string>('');
  const [isCompressingDp, setIsCompressingDp] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [contacts, setContacts] = React.useState<UserProfile[]>([]);
  const [exactSearchResults, setExactSearchResults] = React.useState<UserProfile[] | null>(null);
  const [selectedUsers, setSelectedUsers] = React.useState<UserProfile[]>([]);
  const [isLoadingContacts, setIsLoadingContacts] = React.useState(false);
  const [isSearchingExact, setIsSearchingExact] = React.useState(false);
  const [isCreating, setIsCreating] = React.useState(false);
  const dpInputRef = React.useRef<HTMLInputElement>(null);
  const friendIdsKey = friendIds.join(',');

  const resetForm = React.useCallback(() => {
    setGroupTitle('');
    setGroupDescription('');
    setGroupAvatarUrl('');
    setSearchQuery('');
    setExactSearchResults(null);
    setSelectedUsers([]);
  }, []);

  const handleGroupDpSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsCompressingDp(true);
    try {
      const compressedDataUrl = await compressAvatarImageFile(file);
      setGroupAvatarUrl(compressedDataUrl);
      toast.success('Group display picture ready');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not process group image');
    } finally {
      setIsCompressingDp(false);
    }
  };

  const handleClose = React.useCallback(() => {
    if (isCreating) return;
    resetForm();
    onOpenChange(false);
  }, [isCreating, resetForm, onOpenChange]);

  // Load strictly confirmed friends when dialog opens (never list unregistered/stranger profiles)
  React.useEffect(() => {
    if (!open || !currentUserId) return;
    let cancelled = false;
    const ids = friendIdsKey ? friendIdsKey.split(',').filter(Boolean) : [];

    const load = async () => {
      await Promise.resolve();
      if (cancelled) return;
      if (ids.length === 0) {
        setContacts([]);
        setIsLoadingContacts(false);
        return;
      }
      setIsLoadingContacts(true);
      const map = await fetchUserProfilesByIds(ids);
      if (!cancelled) {
        const list = Object.values(map).filter((u) => u.id !== currentUserId);
        list.sort((a, b) => a.display_name.localeCompare(b.display_name));
        setContacts(list);
        setIsLoadingContacts(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [open, currentUserId, friendIdsKey]);

  const handleExactSearch = async () => {
    const trimmed = searchQuery.trim().replace(/^@/, '');
    if (!trimmed) {
      setExactSearchResults(null);
      return;
    }
    setIsSearchingExact(true);
    const res = await searchUsers(trimmed, currentUserId, 10);
    setExactSearchResults(res.users || []);
    setIsSearchingExact(false);
  };

  // Close on Escape
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleClose]);

  const selectedIds = React.useMemo(
    () => new Set(selectedUsers.map((u) => u.id)),
    [selectedUsers]
  );

  const toggleUser = (user: UserProfile) => {
    setSelectedUsers((prev) => {
      if (prev.some((u) => u.id === user.id)) {
        return prev.filter((u) => u.id !== user.id);
      }
      if (prev.length >= 19) {
        toast.info('Groups support up to 20 members including you.');
        return prev;
      }
      return [...prev, user];
    });
  };

  const filteredContacts = React.useMemo(() => {
    if (exactSearchResults !== null) {
      return exactSearchResults;
    }
    const q = searchQuery.trim().replace(/^@/, '').toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (u) =>
        u.display_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.id.toLowerCase() === q
    );
  }, [contacts, exactSearchResults, searchQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupTitle.trim()) {
      toast.error('Please enter a name for your group.');
      return;
    }
    if (selectedUsers.length === 0) {
      toast.error('Select at least one contact to start a group.');
      return;
    }

    setIsCreating(true);
    const res = await createGroupConversation({
      title: groupTitle,
      description: groupDescription,
      avatarUrl: groupAvatarUrl || undefined,
      memberIds: selectedUsers.map((u) => u.id),
      currentUserId,
      creatorName: currentUserName,
    });
    setIsCreating(false);

    if (res.error || !res.conversationId) {
      toast.error(res.error || 'Could not create group.');
      return;
    }

    toast.success(`Group "${groupTitle.trim()}" created`);
    resetForm();
    onOpenChange(false);
    onGroupCreated(res.conversationId);
  };

  const totalMembersCount = selectedUsers.length + 1;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141222]/65 p-4 backdrop-blur-sm"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[#E5E1F6] bg-white shadow-2xl dark:border-[#2B2840] dark:bg-[#171624]"
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E8D5FF] px-5 py-4 border-b border-[#ECE6FA] dark:from-[#1D1B2E] dark:via-[#25203E] dark:to-[#32234E] dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#242136] text-[#D9F99D] shadow-xs">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-[0.9375rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
                    Create Encrypted Group
                  </h2>
                  <p className="text-[0.6875rem] text-[#6A638A] dark:text-[#BDB6DC]">
                    Up to 20 verified Whisper participants
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#242235]/10 text-[#3B355C] hover:bg-[#242235]/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/20 transition-colors"
                aria-label="Close create group modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-1 min-h-0 flex-col">
              {/* Group DP Upload + Group Name & Description */}
              <div className="space-y-3 px-5 pt-4 pb-3 border-b border-[#F0EEF8] dark:border-[#242236]">
                <input
                  ref={dpInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleGroupDpSelect(e)}
                  className="hidden"
                />

                <div className="flex items-center gap-3.5">
                  <div className="relative shrink-0">
                    <button
                      type="button"
                      disabled={isCompressingDp}
                      onClick={() => dpInputRef.current?.click()}
                      className="group relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-[#C7BEFA] bg-[#F5F2FF] text-[#6D5CE7] transition-all hover:border-[#6D5CE7] dark:border-[#3D3760] dark:bg-[#232038] dark:text-[#D5CEFF] cursor-pointer"
                      title="Upload Group Display Picture (DP)"
                    >
                      {groupAvatarUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={groupAvatarUrl}
                          alt="Group DP Preview"
                          className="h-full w-full object-cover"
                        />
                      ) : isCompressingDp ? (
                        <Loader2 className="h-5 w-5 animate-spin" />
                      ) : (
                        <Camera className="h-5 w-5 transition-transform group-hover:scale-110" />
                      )}
                    </button>
                    {groupAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setGroupAvatarUrl('')}
                        className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-red-500 text-white shadow-xs hover:bg-red-600 cursor-pointer"
                        title="Remove Group DP"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-[0.6875rem] font-semibold uppercase tracking-wider text-[#7A7594] dark:text-[#9E99B8]">
                        Group Name & DP
                      </label>
                      <button
                        type="button"
                        onClick={() => dpInputRef.current?.click()}
                        className="text-[0.65625rem] font-semibold text-[#6D5CE7] hover:underline dark:text-[#D9F99D] cursor-pointer"
                      >
                        {groupAvatarUrl ? 'Change Group DP' : 'Upload Group DP'}
                      </button>
                    </div>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={groupTitle}
                      onChange={(e) => setGroupTitle(e.target.value)}
                      placeholder="e.g. Design Squad, Weekend Trip"
                      className="h-10 w-full rounded-xl border border-[#E4E0F5] bg-[#F8F7FD] px-3.5 text-sm text-[#1D1B2B] placeholder:text-[#9C97B2] focus:border-[#7B68EE] focus:bg-white focus:outline-none transition-all dark:border-[#2E2A45] dark:bg-[#1E1D2D] dark:text-white dark:focus:border-[#8C71F5]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[0.6875rem] font-semibold uppercase tracking-wider text-[#7A7594] dark:text-[#9E99B8]">
                    Description <span className="font-normal normal-case opacity-70">(optional)</span>
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={groupDescription}
                    onChange={(e) => setGroupDescription(e.target.value)}
                    placeholder="What is this group about?"
                    className="h-9 w-full rounded-xl border border-[#E4E0F5] bg-[#F8F7FD] px-3.5 text-xs text-[#1D1B2B] placeholder:text-[#9C97B2] focus:border-[#7B68EE] focus:bg-white focus:outline-none transition-all dark:border-[#2E2A45] dark:bg-[#1E1D2D] dark:text-white dark:focus:border-[#8C71F5]"
                  />
                </div>
              </div>

              {/* Selected Member Chips */}
              {selectedUsers.length > 0 && (
                <div className="flex flex-wrap gap-1.5 px-5 py-2.5 bg-[#FAF9FF] border-b border-[#F0EEF8] dark:bg-[#1B1A29] dark:border-[#242236]">
                  {selectedUsers.map((member) => (
                    <span
                      key={member.id}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[#EFEAFF] pl-1.5 pr-2 py-0.5 text-[0.6875rem] font-semibold text-[#3C317A] dark:bg-[#2C274A] dark:text-[#DCD5FF]"
                    >
                      <Avatar
                        src={member.avatar_url}
                        fallbackText={member.display_name}
                        size="xs"
                      />
                      <span className="max-w-[6.875rem] truncate">{member.display_name}</span>
                      <button
                        type="button"
                        onClick={() => toggleUser(member)}
                        className="ml-0.5 rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                        aria-label={`Remove ${member.display_name}`}
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Contact Search */}
              <div className="px-5 pt-3 pb-2">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#2E2B42] dark:text-[#DCD8F0]">
                    Add Participants
                  </span>
                  <span className="rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[0.65625rem] font-bold font-mono tabular-nums text-[#4D3EC8] dark:bg-[#2B2648] dark:text-[#D5CEFF]">
                    {totalMembersCount} / 20 members
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative flex-1 flex items-center">
                    <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#9893AE]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        if (exactSearchResults !== null) {
                          setExactSearchResults(null);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleExactSearch();
                        }
                      }}
                      placeholder="Filter friends or enter exact UID / @username..."
                      className="h-9 w-full rounded-xl bg-[#F4F3FA] pl-9 pr-3 text-xs text-[#1D1B2B] placeholder:text-[#9893AE] border border-transparent focus:border-[#D4CAFF] focus:bg-white focus:outline-none dark:bg-[#201F30] dark:text-white dark:focus:border-[#5D4EC8]"
                    />
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSearchingExact || !searchQuery.trim().replace(/^@/, '')}
                    onClick={() => void handleExactSearch()}
                    className="h-9 shrink-0 rounded-xl bg-[#6D5CE7] px-3 text-xs font-bold text-white hover:bg-[#5B4AD1] disabled:opacity-50"
                  >
                    {isSearchingExact ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      'Find'
                    )}
                  </Button>
                </div>
              </div>

              {/* Contacts List (Confirmed Friends Only unless exact UID/@username found) */}
              <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1 min-h-[10rem] max-h-[15rem]">
                {isLoadingContacts || isSearchingExact ? (
                  <div className="flex items-center justify-center py-8 text-xs text-[#8D89A6] gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-[#7A68F0]" />
                    <span>
                      {isSearchingExact ? 'Searching exact ID...' : 'Loading friends...'}
                    </span>
                  </div>
                ) : filteredContacts.length === 0 ? (
                  <div className="py-8 px-4 text-center text-xs text-[#8D89A6]">
                    {exactSearchResults !== null
                      ? 'No exact user found. Enter the full User ID or @username.'
                      : 'No confirmed friends yet. Enter an exact full User ID or @username and press Find.'}
                  </div>
                ) : (
                  filteredContacts.map((contact) => {
                    const isSelected = selectedIds.has(contact.id);
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        onClick={() => toggleUser(contact)}
                        className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-all ${
                          isSelected
                            ? 'bg-[#E9F9EA] dark:bg-[#192F23]'
                            : 'hover:bg-[#F6F5FC] dark:hover:bg-[#201F31]'
                        }`}
                      >
                        <Avatar
                          src={contact.avatar_url}
                          fallbackText={contact.display_name}
                          size="sm"
                        />
                        <div className="flex-1 min-w-0">
                          <p
                            className={`text-xs font-semibold truncate ${
                              isSelected
                                ? 'text-[#1F4A2B] dark:text-[#B8F3C5]'
                                : 'text-[#1D1B2B] dark:text-white'
                            }`}
                          >
                            {contact.display_name}
                          </p>
                          <p className="text-[0.6875rem] text-[#8D89A6] truncate">
                            @{contact.username}
                          </p>
                        </div>
                        <div
                          className={`flex h-5 w-5 items-center justify-center rounded-full border transition-all ${
                            isSelected
                              ? 'border-[#1F6F3D] bg-[#22C55E] text-white'
                              : 'border-[#CFCBE0] dark:border-[#3C3859]'
                          }`}
                        >
                          {isSelected && <Check className="h-3 w-3" strokeWidth={3} />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-[#F0EEF8] bg-[#FAF9FF] px-5 py-3.5 dark:border-[#242236] dark:bg-[#141320]">
                <span className="inline-flex items-center gap-1.5 text-[0.6875rem] text-[#7D7896] dark:text-[#9D98B5]">
                  <Lock className="h-3 w-3 text-[#6D5CE7] dark:text-[#C5BAFF]" />
                  <span>High Security Protected</span>
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleClose}
                    disabled={isCreating}
                    className="h-9 rounded-xl text-xs"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={isCreating || !groupTitle.trim() || selectedUsers.length === 0}
                    className="h-9 rounded-xl px-4 text-xs gap-1.5 bg-[#242136] text-white hover:bg-[#353050] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6]"
                  >
                    {isCreating ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Creating...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="h-3.5 w-3.5 text-[#D9F99D]" />
                        <span>Create Group</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
