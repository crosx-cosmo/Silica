export type ConversationType = 'direct' | 'group';
export type ParticipantRole = 'owner' | 'admin' | 'member';
export type MessageContentType = 'text' | 'image' | 'file' | 'audio' | 'video' | 'system';
export type UserStatus = 'online' | 'offline' | 'away';

export interface UserProfile {
  id: string;
  email?: string;
  username: string;
  display_name: string;
  full_name?: string | null;
  avatar_url?: string | null;
  bio?: string | null;
  status?: UserStatus;
  is_admin?: boolean;
  read_receipts_enabled?: boolean;
  last_seen_at?: string | null;
  created_at: string;
  updated_at: string;
}

export type DisappearingTimerSeconds = 0 | 300 | 3600 | 86400 | 604800 | 2592000;

export interface Conversation {
  id: string;
  type: ConversationType;
  title?: string | null;
  avatar_url?: string | null;
  created_by?: string | null;
  direct_user_a?: string | null;
  direct_user_b?: string | null;
  disappearing_timer_seconds?: DisappearingTimerSeconds;
  created_at: string;
  updated_at: string;
  last_message_at?: string | null;
}

export interface ConversationParticipant {
  id: string;
  conversation_id: string;
  user_id: string;
  role: ParticipantRole;
  joined_at: string;
  last_read_at?: string | null;
  muted_at?: string | null;
  archived_at?: string | null;
  is_pinned?: boolean;
  is_muted?: boolean;
  is_archived?: boolean;
  profile?: UserProfile;
}

export interface MessageAttachment {
  id: string;
  message_id: string;
  storage_path: string;
  file_name: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string | null;
  message_type: MessageContentType;
  reply_to_message_id?: string | null;
  edited_at?: string | null;
  deleted_at?: string | null;
  expires_at?: string | null;
  ttl_seconds?: DisappearingTimerSeconds | number | null;
  created_at: string;
  updated_at: string;
  attachments?: MessageAttachment[];
  reactions?: MessageReaction[];
  sender_profile?: UserProfile;
}
