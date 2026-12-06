'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Forward,
  Search,
  X,
  Check,
  Loader2,
  Users,
  Lock,
  Send,
  Paperclip,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { fetchDiscoverableUsers } from '@/lib/services/user-service';
import { createOrGetDirectConversation } from '@/lib/services/conversation-service';
import { sendMessage as sendFirestoreMessage } from '@/lib/services/message-service';
import { getSortedParticipants } from '@/lib/firebase/client';
import type { ConversationSummary, ExtendedMessage, NewAttachmentPayload } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

interface ForwardMessageDialogProps {
  open: boolean;
  onClose: () => void;
  message: ExtendedMessage | null;
  currentUserId: string | null;
  conversations: ConversationSummary[];
}

interface ForwardTargetItem {
  key: string;
  type: 'conversation' | 'contact';
  conversationId?: string;
  contactUser?: UserProfile;
  title: string;
  subtitle: string;
  avatarUrl?: string | null;
  isGroup: boolean;
  participants: string[];
}

export function ForwardMessageDialog({
  open,
  onClose,
  message,
  currentUserId,
  conversations,
}: ForwardMessageDialogProps) {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [selectedKeys, setSelectedKeys] = React.useState<string[]>([]);
  const [contacts, setContacts] = React.useState<UserProfile[]>([]);
  const [isLoadingContacts, setIsLoadingContacts] = React.useState(false);
  const [isForwarding, setIsForwarding] = React.useState(false);

  const handleClose = React.useCallback(() => {
    if (isForwarding) return;
    setSearchQuery('');
    setSelectedKeys([]);
    onClose();
  }, [isForwarding, onClose]);

  React.useEffect(() => {
    if (!open || !currentUserId) return;

    let cancelled = false;
    const loadContacts = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setIsLoadingContacts(true);
      setSearchQuery('');
      setSelectedKeys([]);
      try {
        const res = await fetchDiscoverableUsers(currentUserId, 50);
        if (!cancelled) {
          setContacts(res.users || []);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingContacts(false);
        }
      }
    };

    void loadContacts();

    return () => {
      cancelled = true;
    };
  }, [open, currentUserId]);

  const targetList = React.useMemo<ForwardTargetItem[]>(() => {
    if (!currentUserId) return [];
    const items: ForwardTargetItem[] = [];
    const existingDirectPartnerIds = new Set<string>();

    conversations.forEach((conv) => {
      const isGroup = conv.type === 'group';
      const other = conv.other_participant;
      if (!isGroup && other?.id) {
        existingDirectPartnerIds.add(other.id);
      }
      const participants =
        conv.participants && conv.participants.length > 0
          ? conv.participants
          : other?.id
          ? getSortedParticipants(currentUserId, other.id)
          : [];

      items.push({
        key: `conv_${conv.id}`,
        type: 'conversation',
        conversationId: conv.id,
        title: conv.title || other?.display_name || 'Encrypted Chat',
        subtitle: isGroup
          ? `Group · ${participants.length} members`
          : other?.username
          ? `@${other.username}`
          : 'Direct Chat',
        avatarUrl: conv.avatar_url || other?.avatar_url,
        isGroup,
        participants,
      });
    });

    contacts.forEach((contact) => {
      if (contact.id === currentUserId || existingDirectPartnerIds.has(contact.id)) {
        return;
      }
      items.push({
        key: `user_${contact.id}`,
        type: 'contact',
        contactUser: contact,
        title: contact.display_name,
        subtitle: `@${contact.username}`,
        avatarUrl: contact.avatar_url,
        isGroup: false,
        participants: getSortedParticipants(currentUserId, contact.id),
      });
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    );
  }, [conversations, contacts, currentUserId, searchQuery]);

  const toggleSelect = (key: string) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 5) {
        toast.info('You can forward a message to up to 5 chats at once.');
        return prev;
      }
      return [...prev, key];
    });
  };

  const handleForwardSubmit = async () => {
    if (!message || !currentUserId || selectedKeys.length === 0) return;
    setIsForwarding(true);

    try {
      const forwardAttachments: NewAttachmentPayload[] = (message.attachments || []).map(
        (att) => ({
          storagePath: att.storage_path,
          fileName: att.file_name,
          mimeType: att.mime_type,
          fileSize: att.file_size,
          inlineData:
            att.signedUrl && att.signedUrl.startsWith('data:')
              ? att.signedUrl
              : undefined,
        })
      );

      let successCount = 0;

      for (const key of selectedKeys) {
        const target = targetList.find((t) => t.key === key);
        if (!target) continue;

        let targetConvId = target.conversationId || null;
        let targetParticipants = target.participants;

        if (!targetConvId && target.contactUser) {
          const convRes = await createOrGetDirectConversation(
            target.contactUser.id,
            currentUserId
          );
          targetConvId = convRes.conversationId;
          targetParticipants = getSortedParticipants(currentUserId, target.contactUser.id);
        }

        if (!targetConvId || targetParticipants.length === 0) continue;

        const sendRes = await sendFirestoreMessage({
          conversationId: targetConvId,
          senderId: currentUserId,
          participants: targetParticipants,
          content: message.content || '',
          messageType: message.message_type === 'system' ? 'text' : message.message_type,
          attachments: forwardAttachments,
          isForwarded: true,
        });

        if (!sendRes.error) {
          successCount += 1;
        }
      }

      if (successCount > 0) {
        toast.success(
          successCount === 1
            ? 'Message forwarded'
            : `Message forwarded to ${successCount} chats`
        );
        onClose();
      } else {
        toast.error('Could not forward message.');
      }
    } finally {
      setIsForwarding(false);
    }
  };

  const hasAttachments = Boolean(message?.attachments && message.attachments.length > 0);

  return (
    <AnimatePresence>
      {open && message && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#141222]/65 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[86vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[#E5E1F6] bg-white shadow-2xl dark:border-[#2B2840] dark:bg-[#171624]"
          >
            {/* Header */}
            <div className="flex items-center justify-between bg-gradient-to-r from-[#FAF9FF] via-[#F2EAFF] to-[#E8D5FF] px-5 py-4 border-b border-[#ECE6FA] dark:from-[#1D1B2E] dark:via-[#25203E] dark:to-[#32234E] dark:border-white/10">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#242136] text-[#D9F99D] shadow-xs">
                  <Forward className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-[0.9375rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
                    Forward Message
                  </h2>
                  <p className="text-[0.6875rem] text-[#6A638A] dark:text-[#BDB6DC]">
                    Select up to 5 encrypted chats or contacts
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#242235]/10 text-[#3B355C] hover:bg-[#242235]/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/20 transition-colors cursor-pointer"
                aria-label="Close forward dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Message Preview Strip */}
            <div className="border-b border-[#F0EEF8] bg-[#FAF9FF] px-5 py-2.5 dark:border-[#242236] dark:bg-[#1B1A29]">
              <div className="flex items-center gap-2 text-xs text-[#3C3566] dark:text-[#DDD6FF]">
                <Forward className="h-3.5 w-3.5 shrink-0 text-[#6D5CE7] dark:text-[#D9F99D]" />
                <span className="truncate font-medium">
                  {message.content ||
                    (hasAttachments
                      ? `${message.attachments!.length} media attachment(s)`
                      : 'Encrypted message')}
                </span>
                {hasAttachments && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#EFEAFF] px-2 py-0.5 text-[0.625rem] font-semibold text-[#4D3EC8] dark:bg-[#2B2648] dark:text-[#D9F99D] shrink-0">
                    <Paperclip className="h-2.5 w-2.5" />
                    <span>{message.attachments!.length}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Search Input */}
            <div className="px-5 pt-3 pb-2">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[#9893AE]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search chats, groups, or @handles..."
                  className="h-9 w-full rounded-xl bg-[#F4F3FA] pl-9 pr-3 text-xs text-[#1D1B2B] placeholder:text-[#9893AE] border border-transparent focus:border-[#D4CAFF] focus:bg-white focus:outline-none dark:bg-[#201F30] dark:text-white dark:focus:border-[#5D4EC8]"
                />
              </div>
            </div>

            {/* Recipient List */}
            <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-1 min-h-[12.5rem] max-h-[19.375rem]">
              {isLoadingContacts && targetList.length === 0 ? (
                <div className="flex items-center justify-center py-8 text-xs text-[#8D89A6] gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[#7A68F0]" />
                  <span>Loading chats...</span>
                </div>
              ) : targetList.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#8D89A6]">
                  No matching chats or contacts found.
                </div>
              ) : (
                targetList.map((item) => {
                  const isSelected = selectedKeys.includes(item.key);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => toggleSelect(item.key)}
                      className={`flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-[#E9F9EA] dark:bg-[#192F23]'
                          : 'hover:bg-[#F6F5FC] dark:hover:bg-[#201F31]'
                      }`}
                    >
                      {item.isGroup && !item.avatarUrl ? (
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#6D5CE7] to-[#A78BFA] text-white">
                          <Users className="h-4 w-4" />
                        </div>
                      ) : (
                        <Avatar
                          src={item.avatarUrl}
                          fallbackText={item.title}
                          size="sm"
                        />
                      )}

                      <div className="flex-1 min-w-0">
                        <p
                          className={`text-xs font-semibold truncate ${
                            isSelected
                              ? 'text-[#1F4A2B] dark:text-[#B8F3C5]'
                              : 'text-[#1D1B2B] dark:text-white'
                          }`}
                        >
                          {item.title}
                        </p>
                        <p className="text-[0.6875rem] text-[#8D89A6] truncate">
                          {item.subtitle}
                        </p>
                      </div>

                      <div
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-all ${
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
                <span>
                  {selectedKeys.length > 0
                    ? `${selectedKeys.length} chat(s) selected`
                    : 'Re-encrypted per destination'}
                </span>
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClose}
                  disabled={isForwarding}
                  className="h-9 rounded-xl text-xs"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleForwardSubmit()}
                  disabled={isForwarding || selectedKeys.length === 0}
                  className="h-9 rounded-xl px-4 text-xs gap-1.5 bg-[#242136] text-white hover:bg-[#353050] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6]"
                >
                  {isForwarding ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>Forwarding...</span>
                    </>
                  ) : (
                    <>
                      <Send className="h-3.5 w-3.5 text-[#D9F99D]" />
                      <span>Forward</span>
                    </>
                  )}
                </Button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
