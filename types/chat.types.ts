import { Conversation, Message, UserProfile } from './database.types';

export type NavigationTab = 'chats' | 'contacts' | 'archive' | 'settings';

export type ContactBlockStatus = 'none' | 'blocked_by_me' | 'blocked_by_them';

export interface ConversationSummary extends Conversation {
  unread_count: number;
  last_message?: {
    content: string;
    sender_id: string;
    created_at: string;
    is_read: boolean;
  } | null;
  other_participant?: UserProfile | null;
  description?: string | null;
  participants?: string[];
  participant_profiles?: UserProfile[];
  admin_ids?: string[];
  only_admins_can_message?: boolean;
  only_admins_can_edit_info?: boolean;
  invite_code?: string | null;
  invite_code_expires_at?: string | null;
  pinned_message_id?: string | null;
  pinned_message_preview?: string | null;
  pinned_by_name?: string | null;
  is_pinned?: boolean;
  is_muted?: boolean;
  is_archived?: boolean;
  block_status?: ContactBlockStatus;
}

export interface MessageReactionGroup {
  emoji: string;
  count: number;
  userIds: string[];
  hasReacted: boolean;
}

export interface QuotedMessageSummary {
  id: string;
  sender_id: string;
  sender_name?: string;
  content: string | null;
  deleted_at: string | null;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
  signedUrl?: string | null;
  downloadUrl?: string | null;
  encrypted_file_key?: string | null;
  file_iv?: string | null;
  is_encrypted?: boolean;
}

export interface NewAttachmentPayload {
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  inlineData?: string;
  encryptedFileKey?: string;
  fileIv?: string;
  isEncrypted?: boolean;
}

export interface StagedMediaFile {
  id: string;
  file: File;
  previewUrl?: string;
  type: 'image' | 'file' | 'audio' | 'video';
  name: string;
  size: number;
  progress?: number;
  error?: string;
}

export interface ExtendedMessage extends Omit<Message, 'reactions'> {
  client_id?: string;
  status?: 'sending' | 'sent' | 'error';
  error_message?: string;
  read_by?: string | null;
  read_at?: string | null;
  is_forwarded?: boolean;
  hidden_by?: string[];
  starred_by?: string[];
  is_starred?: boolean;
  is_media_purged_for_storage?: boolean;
  view_once?: boolean;
  viewed_by?: string[];
  is_silent?: boolean;
  reactions?: MessageReactionGroup[];
  reply_to?: QuotedMessageSummary | null;
  attachments?: MessageAttachment[];
  is_encrypted?: boolean;
  e2ee_verified?: boolean;
}

export interface SendMessageOptions {
  conversationId: string;
  senderId: string;
  content?: string | null;
  messageType?: Message['message_type'];
  replyToMessageId?: string | null;
  attachments?: NewAttachmentPayload[];
}

export interface FetchMessagesResult {
  messages: ExtendedMessage[];
  hasMore: boolean;
  nextCursor?: {
    createdAt: string;
    id: string;
  } | null;
  error?: string;
  migrationNeeded?: boolean;
}

export interface TypingState {
  userId: string;
  conversationId: string;
  isTyping: boolean;
}

export interface ActiveConversationState {
  conversationId: string | null;
  recipientProfile?: UserProfile | null;
  isLoading: boolean;
  error?: string | null;
}

export type StoryBackgroundStyle =
  | 'lavender-dream'
  | 'obsidian-plum'
  | 'mint-aurora'
  | 'sunset-orchid'
  | 'midnight-indigo'
  | 'emerald-velvet';

export interface StoryItem {
  id: string;
  author_id: string;
  author_name: string;
  author_username: string;
  author_avatar_url: string;
  media_type: 'text' | 'image' | 'video';
  text_content: string;
  background_style: StoryBackgroundStyle;
  storage_path: string;
  signed_url?: string | null;
  inline_data?: string | null;
  encrypted_file_key?: string | null;
  file_iv?: string | null;
  is_encrypted?: boolean;
  duration_seconds?: number;
  view_count?: number;
  created_at: string;
  expires_at: string;
  has_viewed: boolean;
}

export interface StoryGroup {
  author_id: string;
  author_name: string;
  author_username: string;
  author_avatar_url: string;
  stories: StoryItem[];
  has_unseen: boolean;
  latest_at: string;
  total_views?: number;
}

export interface StoryViewerEntry {
  viewer_id: string;
  viewer_name: string;
  viewer_avatar_url: string;
  viewed_at: string;
  reaction_emoji?: string | null;
}

export interface EphemeralStoryReactionPayload {
  emoji: string;
  storyId: string;
  storyAuthorId: string;
  mediaType: 'text' | 'image' | 'video';
  storyExcerpt: string;
  expiresAt: string;
}


