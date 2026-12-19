/**
 * Message Service — Firebase Firestore + Cloudflare R2 Attachments
 * Handles all message CRUD, replies, edits, soft-delete, emoji reactions, and read receipts
 * strictly adhering to /firestore.rules schemas and serverTimestamp() guarantees.
 */

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import {
  getCachedUserProfile,
  setCachedUserProfile,
  toIsoString as firestoreTimestampToIso,
} from '@/lib/services/user-service';
import type {
  ExtendedMessage,
  MessageAttachment,
  MessageReactionGroup,
  NewAttachmentPayload,
  QuotedMessageSummary,
} from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import {
  cleanupOrphanedStorageFile,
  getCachedSignedAttachmentUrl,
  resolveAttachmentsSignedUrls,
} from '@/lib/services/attachment-service';
import {
  decryptTextForConversation,
  encryptPreviewBounded,
  encryptTextForConversation,
  ensureConversationKeysSynced,
  getCachedDecryptedText,
  isE2eePayload,
  isE2eeV2Payload,
} from '@/lib/crypto/e2ee-service';
import { parseEphemeralStoryReactionContent } from '@/lib/services/story-service';
import { sanitizeSafeMediaUrl } from '@/lib/utils';

const SAFE_INLINE_MEDIA_DATA_RE =
  /^data:(?:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp)|audio\/(?:webm|mp4|ogg|mpeg|wav|aac|flac)|video\/(?:mp4|webm|ogg|quicktime));(?:codecs=[^;]+;)?base64,[a-zA-Z0-9+/=\s]+$/i;

function sanitizeInlineDataUri(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const safeImage = sanitizeSafeMediaUrl(trimmed);
  if (safeImage && safeImage.startsWith('data:image/')) {
    return safeImage;
  }
  return SAFE_INLINE_MEDIA_DATA_RE.test(trimmed) ? trimmed : null;
}

export { firestoreTimestampToIso };
export const MAX_MESSAGE_LENGTH = 2800;
export const EDIT_MESSAGE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const DELETE_EVERYONE_AFTER_SEEN_WINDOW_MS = 5 * 60 * 1000;
export const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
export const MEDIA_STORAGE_SHORTAGE_NOTICE =
  'The Media Has Been Deleted Due To Database Storage Shortage Issue';

export function cacheUserProfile(profile: UserProfile): void {
  setCachedUserProfile(profile);
}

export interface SendFirestoreMessageParams {
  conversationId: string;
  senderId: string;
  participants: string[];
  content?: string | null;
  messageType?: 'text' | 'image' | 'file' | 'audio' | 'video' | 'system';
  replyToMessageId?: string | null;
  replySenderName?: string;
  replyExcerpt?: string;
  attachments?: NewAttachmentPayload[];
  isForwarded?: boolean;
  ttlSeconds?: number;
  viewOnce?: boolean;
  isSilent?: boolean;
}

function encodeEmojiHex(emoji: string): string {
  return Array.from(emoji)
    .map((ch) => (ch.codePointAt(0) || 0).toString(16))
    .join('-');
}

function buildLegacyReactionDocId(messageId: string, userId: string, emoji: string): string {
  const safeId = `${messageId}_${userId}_${encodeEmojiHex(emoji)}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
  return safeId.slice(0, 128);
}

function buildMessageReactionDocId(userId: string, emoji: string): string {
  const safeId = `${userId}_${encodeEmojiHex(emoji)}`.replace(/[^a-zA-Z0-9_\-]/g, '_');
  return safeId.slice(0, 128);
}

function buildAttachmentPreviewLabel(
  messageType: 'text' | 'image' | 'file' | 'audio' | 'video' | 'system',
  fileName?: string
): string {
  switch (messageType) {
    case 'image':
      return '📷 Photo';
    case 'audio':
      return '🎤 Voice message';
    case 'video':
      return '🎬 Video';
    case 'file':
      return fileName ? `📎 ${fileName}` : '📎 File attachment';
    default:
      return '';
  }
}

/**
 * Maps a raw Firestore message document to the UI ExtendedMessage model.
 * Uses synchronous in-memory decrypted plaintext cache when available.
 */
export function mapFirestoreMessageDoc(
  id: string,
  data: Record<string, unknown>,
  reactionsMap: Map<string, MessageReactionGroup[]>
): ExtendedMessage {
  const conversationId = String(data.conversationId || '');
  const createdAt = firestoreTimestampToIso(data.createdAt);
  const updatedAt = firestoreTimestampToIso(data.updatedAt || data.createdAt);
  const isDeleted = Boolean(data.isDeleted);
  const isEdited = Boolean(data.isEdited);

  const rawAttachments = Array.isArray(data.attachments)
    ? (data.attachments as Array<Record<string, unknown>>)
    : [];

  const mappedAttachments: MessageAttachment[] = rawAttachments.map((att, idx) => {
    const inlineData = sanitizeInlineDataUri(att.inlineData);
    const storagePath = String(att.storagePath || '');
    const encryptedFileKey =
      typeof att.encryptedFileKey === 'string' && att.encryptedFileKey
        ? att.encryptedFileKey
        : null;
    const fileIv =
      typeof att.fileIv === 'string' && att.fileIv ? att.fileIv : null;
    const attIsEncrypted = Boolean(att.isEncrypted && encryptedFileKey && fileIv);

    return {
      id: String(att.id || `${id}_att_${idx}`),
      message_id: id,
      storage_path: storagePath,
      file_name: String(att.fileName || 'attachment'),
      mime_type: String(att.mimeType || 'application/octet-stream'),
      file_size: Number(att.fileSize || 0),
      created_at: createdAt,
      signedUrl: inlineData || getCachedSignedAttachmentUrl(storagePath) || null,
      encrypted_file_key: encryptedFileKey,
      file_iv: fileIv,
      is_encrypted: attIsEncrypted,
    };
  });

  const rawContent = isDeleted ? null : String(data.content || '') || null;
  const cachedContent = rawContent
    ? getCachedDecryptedText(rawContent, conversationId)
    : null;
  const contentIsEncrypted = Boolean(rawContent && isE2eePayload(rawContent));
  const attachmentsAreEncrypted =
    mappedAttachments.length > 0 &&
    mappedAttachments.every((a) => Boolean(a.is_encrypted && a.encrypted_file_key && a.file_iv));
  const messageActuallyEncrypted =
    contentIsEncrypted || (!rawContent && attachmentsAreEncrypted);

  const replyId = String(data.replyToMessageId || '');
  const rawReplyExcerpt = String(data.replyExcerpt || '') || null;
  const cachedReply = rawReplyExcerpt
    ? getCachedDecryptedText(rawReplyExcerpt, conversationId)
    : null;

  const replySummary: QuotedMessageSummary | null = replyId
    ? {
        id: replyId,
        sender_id: '',
        sender_name: String(data.replySenderName || 'Participant'),
        content: cachedReply ? cachedReply.text : rawReplyExcerpt,
        deleted_at: null,
      }
    : null;

  const senderId = String(data.senderId || '');
  const isForwarded = Boolean(data.isForwarded);
  const hiddenBy = Array.isArray(data.hiddenBy)
    ? (data.hiddenBy as unknown[]).map(String).filter(Boolean)
    : [];
  const starredBy = Array.isArray(data.starredBy)
    ? (data.starredBy as unknown[]).map(String).filter(Boolean)
    : [];
  const resolvedPlainContent = cachedContent ? cachedContent.text : rawContent;
  const isMediaPurgedForStorage =
    Boolean(data.isMediaPurgedForStorage) ||
    resolvedPlainContent === MEDIA_STORAGE_SHORTAGE_NOTICE;

  return {
    id,
    conversation_id: conversationId,
    sender_id: senderId,
    content: resolvedPlainContent,
    message_type: (data.messageType as ExtendedMessage['message_type']) || 'text',
    reply_to_message_id: replyId || null,
    reply_to: replySummary,
    attachments: isMediaPurgedForStorage ? [] : mappedAttachments,
    edited_at: isEdited && data.editedAt ? firestoreTimestampToIso(data.editedAt) : null,
    deleted_at: isDeleted && data.deletedAt ? firestoreTimestampToIso(data.deletedAt) : null,
    expires_at: data.expiresAt ? firestoreTimestampToIso(data.expiresAt) : null,
    ttl_seconds:
      typeof data.ttlSeconds === 'number' && data.ttlSeconds > 0 ? data.ttlSeconds : null,
    read_by: typeof data.readBy === 'string' && data.readBy ? data.readBy : null,
    read_at: data.readAt ? firestoreTimestampToIso(data.readAt) : null,
    is_forwarded: isForwarded,
    hidden_by: hiddenBy,
    starred_by: starredBy,
    is_media_purged_for_storage: isMediaPurgedForStorage,
    view_once: Boolean(data.viewOnce),
    viewed_by: Array.isArray(data.viewedBy)
      ? (data.viewedBy as unknown[]).map(String).filter(Boolean)
      : [],
    is_silent: Boolean(data.isSilent),
    created_at: createdAt,
    updated_at: updatedAt,
    reactions: reactionsMap.get(id) || [],
    sender_profile: getCachedUserProfile(senderId),
    status: 'sent',
    is_encrypted: messageActuallyEncrypted,
    e2ee_verified: cachedContent ? cachedContent.verified : messageActuallyEncrypted,
  };
}

/**
 * Asynchronously decrypts any SubtleCrypto E2EE envelopes on a mapped ExtendedMessage.
 */
export async function decryptExtendedMessage(
  msg: ExtendedMessage
): Promise<ExtendedMessage> {
  if (msg.deleted_at || msg.message_type === 'system') {
    return msg;
  }

  let nextContent = msg.content;
  let isEncrypted = Boolean(msg.is_encrypted);
  let verified = Boolean(msg.e2ee_verified);

  if (msg.content && isE2eePayload(msg.content)) {
    const res = await decryptTextForConversation(msg.content, msg.conversation_id);
    nextContent = res.text;
    isEncrypted = true;
    verified = res.verified;
  }

  let nextReply = msg.reply_to;
  if (msg.reply_to?.content && isE2eePayload(msg.reply_to.content)) {
    const replyRes = await decryptTextForConversation(
      msg.reply_to.content,
      msg.conversation_id
    );
    nextReply = {
      ...msg.reply_to,
      content: replyRes.text,
    };
  }

  if (
    nextContent === msg.content &&
    nextReply === msg.reply_to &&
    isEncrypted === Boolean(msg.is_encrypted) &&
    verified === Boolean(msg.e2ee_verified)
  ) {
    return msg;
  }

  return {
    ...msg,
    content: nextContent,
    reply_to: nextReply,
    is_encrypted: isEncrypted,
    e2ee_verified: verified,
  };
}

/**
 * Persists a new message into /conversations/{conversationId}/messages/{messageId}
 * with SubtleCrypto AES-256-GCM end-to-end encryption and updates the parent conversation preview.
 */
export async function sendMessage(
  params: SendFirestoreMessageParams
): Promise<{ message: ExtendedMessage | null; error?: string; migrationNeeded?: boolean }> {
  const {
    conversationId,
    senderId,
    participants,
    content,
    messageType = 'text',
    replyToMessageId,
    replySenderName = '',
    replyExcerpt = '',
    attachments = [],
    isForwarded = false,
    ttlSeconds = 0,
    viewOnce = false,
    isSilent = false,
  } = params;

  if (!conversationId || !senderId) {
    return { message: null, error: 'Authentication and active conversation required.' };
  }

  const trimmed = (content || '').trim();
  const hasAttachments = attachments.length > 0;

  if (!trimmed && !hasAttachments) {
    return { message: null, error: 'Cannot send an empty message.' };
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return {
      message: null,
      error: `Message exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters.`,
    };
  }

  let resolvedType: 'text' | 'image' | 'file' | 'audio' | 'video' | 'system' = messageType;
  if (hasAttachments && resolvedType === 'text') {
    const firstMime = attachments[0].mimeType.toLowerCase();
    if (firstMime.startsWith('image/')) resolvedType = 'image';
    else if (firstMime.startsWith('audio/')) resolvedType = 'audio';
    else if (firstMime.startsWith('video/')) resolvedType = 'video';
    else resolvedType = 'file';
  }

  let cumulativeInlineChars = 0;
  const MAX_DOC_INLINE_CHARS = 750_000;

  const normalizedAttachments = attachments.slice(0, 5).map((att, index) => {
    const lowerMime = (att.mimeType || '').toLowerCase();
    const attType: 'image' | 'video' | 'voice' | 'file' = lowerMime.startsWith('image/')
      ? 'image'
      : lowerMime.startsWith('audio/')
      ? 'voice'
      : lowerMime.startsWith('video/')
      ? 'video'
      : 'file';

    const baseAtt: {
      id: string;
      storagePath: string;
      fileName: string;
      mimeType: string;
      fileSize: number;
      type: 'image' | 'video' | 'voice' | 'file';
      inlineData?: string;
      encryptedFileKey?: string;
      fileIv?: string;
      isEncrypted?: boolean;
    } = {
      id: `att_${Date.now()}_${index}`,
      storagePath: att.storagePath,
      fileName: (att.fileName || 'attachment').slice(0, 255),
      mimeType: (att.mimeType || 'application/octet-stream').slice(0, 128),
      fileSize: Math.max(1, Math.min(Math.round(att.fileSize), 104857600)),
      type: attType,
    };

    if (att.encryptedFileKey && att.fileIv && att.isEncrypted) {
      baseAtt.encryptedFileKey = att.encryptedFileKey.slice(0, 512);
      baseAtt.fileIv = att.fileIv.slice(0, 128);
      baseAtt.isEncrypted = true;
    }

    const safeInline = sanitizeInlineDataUri(att.inlineData);
    if (
      safeInline &&
      safeInline.length <= 850000 &&
      cumulativeInlineChars + safeInline.length <= MAX_DOC_INLINE_CHARS
    ) {
      baseAtt.inlineData = safeInline;
      cumulativeInlineChars += safeInline.length;
    }

    return baseAtt;
  });

  const msgColRef = collection(db, 'conversations', conversationId, 'messages');
  const newMsgRef = doc(msgColRef);

  try {
    // Ensure parent conversation document exists BEFORE key sync/encryption so /keys writes pass isConversationMember
    const convRef = doc(db, 'conversations', conversationId);
    let effectiveParticipants = Array.from(new Set(participants.map(String).filter(Boolean)));
    let convExists = false;

    try {
      const convSnap = await getDoc(convRef);
      if (convSnap.exists()) {
        convExists = true;
        const convData = convSnap.data() as Record<string, unknown>;
        if (Array.isArray(convData.participants) && convData.participants.length > 0) {
          effectiveParticipants = Array.from(
            new Set(convData.participants.map(String).filter(Boolean))
          );
        }
      }
    } catch {
      convExists = false;
    }

    if (!convExists && conversationId.startsWith('dm_') && effectiveParticipants.length >= 2) {
      const sortedPair = effectiveParticipants.slice().sort().slice(0, 2);
      if (sortedPair.length === 2) {
        try {
          await setDoc(convRef, {
            type: 'direct',
            participantA: sortedPair[0],
            participantB: sortedPair[1],
            participants: sortedPair,
            createdBy: senderId,
            lastMessageText: '',
            lastMessageSenderId: senderId,
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          effectiveParticipants = sortedPair;
          await Promise.allSettled(
            sortedPair.map((uid) =>
              setDoc(
                doc(db, 'conversations', conversationId, 'members', uid),
                {
                  conversationId,
                  userId: uid,
                  participants: sortedPair,
                  role: 'member',
                  joinedAt: serverTimestamp(),
                  lastReadAt: uid === senderId ? serverTimestamp() : null,
                  updatedAt: serverTimestamp(),
                },
                { merge: true }
              )
            )
          );
        } catch {
          // Recovery block below handles concurrent creation
        }
      }
    }

    // Sync device wraps and ensure key bundle is persisted before encrypting content
    if (resolvedType !== 'system') {
      await ensureConversationKeysSynced(conversationId, effectiveParticipants);
    }

    // Encrypt outgoing message content and quoted reply excerpt via SubtleCrypto AES-256-GCM (v2)
    const shouldEncrypt = resolvedType !== 'system';
    const persistedContent =
      shouldEncrypt && trimmed
        ? await encryptTextForConversation(trimmed, conversationId)
        : trimmed;

    const wasContentActuallyEncrypted = Boolean(
      persistedContent && isE2eeV2Payload(persistedContent)
    );
    const wereAttachmentsActuallyEncrypted =
      normalizedAttachments.length > 0 &&
      normalizedAttachments.every((a) => Boolean(a.isEncrypted && a.encryptedFileKey && a.fileIv));

    const isActuallyEncrypted = Boolean(
      shouldEncrypt &&
        (trimmed ? wasContentActuallyEncrypted : wereAttachmentsActuallyEncrypted) &&
        (normalizedAttachments.length > 0 ? wereAttachmentsActuallyEncrypted : true)
    );

    const persistedReplyExcerpt =
      replyToMessageId && replyExcerpt
        ? shouldEncrypt
          ? await encryptPreviewBounded(replyExcerpt, conversationId, 240)
          : replyExcerpt.slice(0, 240)
        : '';

    const validTtlSet = new Set([300, 3600, 86400, 604800, 2592000]);
    const effectiveTtlSeconds =
      resolvedType !== 'system' && validTtlSet.has(Number(ttlSeconds))
        ? Number(ttlSeconds)
        : 0;
    const expiresAtDate =
      effectiveTtlSeconds > 0
        ? new Date(Date.now() + effectiveTtlSeconds * 1000)
        : null;

    const docPayload: Record<string, unknown> = {
      conversationId,
      senderId,
      participants: effectiveParticipants,
      content: persistedContent,
      messageType: resolvedType,
      replyToMessageId: replyToMessageId ? replyToMessageId.slice(0, 128) : '',
      replySenderName: replyToMessageId ? replySenderName.slice(0, 80) : '',
      replyExcerpt: persistedReplyExcerpt,
      attachments: normalizedAttachments,
      isEncrypted: isActuallyEncrypted,
      isEdited: false,
      editedAt: null,
      isDeleted: false,
      deletedAt: null,
      isForwarded: Boolean(isForwarded),
      hiddenBy: [],
      readBy: '',
      readAt: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (expiresAtDate && effectiveTtlSeconds > 0) {
      docPayload.expiresAt = Timestamp.fromDate(expiresAtDate);
      docPayload.ttlSeconds = effectiveTtlSeconds;
    }
    if (viewOnce && normalizedAttachments.length > 0) {
      docPayload.viewOnce = true;
      docPayload.viewedBy = [];
    }
    if (isSilent) {
      docPayload.isSilent = true;
    }

    try {
      await setDoc(newMsgRef, docPayload);
    } catch (firstWriteErr: unknown) {
      // Recover cleanly from participant mismatch, uncreated DM doc, or stale deleted replyToMessageId
      const convSnap = await getDoc(convRef).catch(() => null);
      if (convSnap && convSnap.exists()) {
        const convData = convSnap.data() as Record<string, unknown>;
        if (Array.isArray(convData.participants) && convData.participants.length > 0) {
          docPayload.participants = Array.from(
            new Set(convData.participants.map(String).filter(Boolean))
          );
        }
        try {
          await setDoc(newMsgRef, docPayload);
        } catch (secondErr: unknown) {
          if (docPayload.replyToMessageId) {
            docPayload.replyToMessageId = '';
            docPayload.replySenderName = '';
            docPayload.replyExcerpt = '';
            await setDoc(newMsgRef, docPayload);
          } else {
            throw secondErr;
          }
        }
      } else if (conversationId.startsWith('dm_') && participants.length >= 2) {
        const sortedPair = Array.from(new Set(participants.map(String).filter(Boolean)))
          .sort()
          .slice(0, 2);
        if (sortedPair.length === 2) {
          await setDoc(convRef, {
            type: 'direct',
            participantA: sortedPair[0],
            participantB: sortedPair[1],
            participants: sortedPair,
            createdBy: senderId,
            lastMessageText: '',
            lastMessageSenderId: senderId,
            lastMessageAt: serverTimestamp(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await ensureConversationKeysSynced(conversationId, sortedPair);
          docPayload.participants = sortedPair;
          await setDoc(newMsgRef, docPayload);
        } else {
          throw firstWriteErr;
        }
      } else {
        throw firstWriteErr;
      }
    }

    // Fire-and-forget parent conversation preview update so sendMessage returns immediately
    void (async () => {
      try {
        const parsedStoryReaction = parseEphemeralStoryReactionContent(trimmed);
        const rawPreviewText = parsedStoryReaction
          ? `Reacted ${parsedStoryReaction.payload.emoji} to story`
          : trimmed || buildAttachmentPreviewLabel(resolvedType, normalizedAttachments[0]?.fileName);
        const persistedPreviewText =
          shouldEncrypt && rawPreviewText
            ? await encryptPreviewBounded(rawPreviewText, conversationId, 240)
            : rawPreviewText.slice(0, 240);

        await updateDoc(doc(db, 'conversations', conversationId), {
          lastMessageText: persistedPreviewText,
          lastMessageSenderId: senderId,
          lastMessageAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-fatal preview update
      }
    })();

    const nowIso = new Date().toISOString();
    let hydratedAttachments: MessageAttachment[] = normalizedAttachments.map((a) => ({
      id: a.id,
      message_id: newMsgRef.id,
      storage_path: a.storagePath,
      file_name: a.fileName,
      mime_type: a.mimeType,
      file_size: a.fileSize,
      created_at: nowIso,
      signedUrl: a.inlineData || getCachedSignedAttachmentUrl(a.storagePath) || null,
      encrypted_file_key: a.encryptedFileKey || null,
      file_iv: a.fileIv || null,
      is_encrypted: Boolean(a.isEncrypted),
    }));

    if (hydratedAttachments.some((a) => !a.signedUrl && Boolean(a.storage_path))) {
      hydratedAttachments = await resolveAttachmentsSignedUrls(
        hydratedAttachments,
        conversationId
      );
    }

    return {
      message: {
        id: newMsgRef.id,
        conversation_id: conversationId,
        sender_id: senderId,
        content: trimmed || null,
        message_type: resolvedType,
        reply_to_message_id: replyToMessageId || null,
        reply_to: replyToMessageId
          ? {
              id: replyToMessageId,
              sender_id: '',
              sender_name: replySenderName || 'Participant',
              content: replyExcerpt || null,
              deleted_at: null,
            }
          : null,
        attachments: hydratedAttachments,
        edited_at: null,
        deleted_at: null,
        expires_at: expiresAtDate ? expiresAtDate.toISOString() : null,
        ttl_seconds: effectiveTtlSeconds > 0 ? effectiveTtlSeconds : null,
        read_by: null,
        read_at: null,
        is_forwarded: Boolean(isForwarded),
        hidden_by: [],
        view_once: Boolean(viewOnce && normalizedAttachments.length > 0),
        viewed_by: [],
        is_silent: Boolean(isSilent),
        created_at: nowIso,
        updated_at: nowIso,
        reactions: [],
        sender_profile: getCachedUserProfile(senderId),
        status: 'sent',
        is_encrypted: isActuallyEncrypted,
        e2ee_verified: isActuallyEncrypted,
      },
    };
  } catch (err: unknown) {
    if (attachments.length > 0) {
      await Promise.allSettled(
        attachments.map((att) => cleanupOrphanedStorageFile(att.storagePath))
      );
    }
    const msg = err instanceof Error ? err.message : 'Failed to send message.';
    return { message: null, error: msg };
  }
}

/**
 * Records that a recipient has opened a View-Once media message (one-way lock via Firestore rules Action 7).
 */
export async function markViewOnceMediaOpened(
  conversationId: string,
  messageId: string,
  viewerUid: string
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !messageId || !viewerUid) {
    return { success: false, error: 'Missing required parameters.' };
  }
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
      viewedBy: arrayUnion(viewerUid),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Could not update view-once status.';
    return { success: false, error: msg };
  }
}

/**
 * Edits an existing text message authored by the current user, re-encrypting via SubtleCrypto AES-256-GCM.
 */
export async function editMessage(
  conversationId: string,
  messageId: string,
  userId: string,
  newContent: string
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !messageId || !userId) {
    return { success: false, error: 'Missing required edit parameters.' };
  }

  const trimmed = newContent.trim();
  if (!trimmed) {
    return { success: false, error: 'Message content cannot be empty.' };
  }
  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    return { success: false, error: `Message exceeds ${MAX_MESSAGE_LENGTH} characters.` };
  }

  try {
    const encryptedContent = await encryptTextForConversation(trimmed, conversationId);
    const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(msgRef, {
      content: encryptedContent,
      isEncrypted: isE2eeV2Payload(encryptedContent),
      isEdited: true,
      editedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to save edit.';
    return { success: false, error: msg };
  }
}

/**
 * Soft-deletes an existing message authored by the current user, purging content & attachments.
 */
export async function deleteMessage(
  conversationId: string,
  messageId: string,
  userId: string,
  attachmentPaths: string[] = []
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !messageId || !userId) {
    return { success: false, error: 'Missing required delete parameters.' };
  }

  try {
    const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(msgRef, {
      content: '',
      attachments: [],
      isDeleted: true,
      deletedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (attachmentPaths.length > 0) {
      await Promise.allSettled(
        attachmentPaths.map((path) => cleanupOrphanedStorageFile(path))
      );
    }

    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to delete message.';
    return { success: false, error: msg };
  }
}

/**
 * Permanently deletes an expired auto-delete message document from Firestore and purges its R2 attachments.
 */
export async function purgeExpiredMessage(
  conversationId: string,
  messageId: string,
  attachmentPaths: string[] = []
): Promise<void> {
  if (!conversationId || !messageId) return;
  try {
    await deleteDoc(doc(db, 'conversations', conversationId, 'messages', messageId));
    if (attachmentPaths.length > 0) {
      await Promise.allSettled(
        attachmentPaths.map((path) => cleanupOrphanedStorageFile(path))
      );
    }
  } catch {
    // Non-fatal if already deleted by another participant or clock skew
  }
}

/**
 * Hides a message solely for the current user ("Delete From Me") by appending userId to hiddenBy
 * in Firestore (plus a local storage mirror for instant offline resilience).
 */
const LOCAL_HIDDEN_MESSAGES_KEY = 'silica_hidden_messages_v1';

export function getLocallyHiddenMessageIds(userId: string): Set<string> {
  if (typeof window === 'undefined' || !userId) return new Set();
  try {
    const raw = window.localStorage.getItem(`${LOCAL_HIDDEN_MESSAGES_KEY}_${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function addLocallyHiddenMessageId(userId: string, messageId: string): void {
  if (typeof window === 'undefined' || !userId || !messageId) return;
  try {
    const existing = getLocallyHiddenMessageIds(userId);
    existing.add(messageId);
    window.localStorage.setItem(
      `${LOCAL_HIDDEN_MESSAGES_KEY}_${userId}`,
      JSON.stringify(Array.from(existing).slice(-500))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function deleteMessageForMe(
  conversationId: string,
  messageId: string,
  userId: string
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !messageId || !userId) {
    return { success: false, error: 'Missing required parameters.' };
  }

  addLocallyHiddenMessageId(userId, messageId);

  if (messageId.startsWith('temp_')) {
    return { success: true };
  }

  try {
    const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(msgRef, {
      hiddenBy: arrayUnion(userId),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch {
    // Even if Firestore update fails (e.g. legacy doc schema), local hide succeeds immediately
    return { success: true };
  }
}

/**
 * Automatically purges media attachments older than 30 days from Firestore & Cloudflare R2
 * and sets the message text to "The Media Has Been Deleted Due To Database Storage Shortage Issue".
 */
export async function purgeOldMediaAttachmentForStorage(
  conversationId: string,
  messageId: string,
  attachmentPaths: string[] = []
): Promise<void> {
  if (!conversationId || !messageId) return;
  try {
    if (attachmentPaths.length > 0) {
      await Promise.allSettled(
        attachmentPaths.filter(Boolean).map((path) => cleanupOrphanedStorageFile(path))
      );
    }
    const encryptedNotice = await encryptTextForConversation(
      MEDIA_STORAGE_SHORTAGE_NOTICE,
      conversationId
    );
    const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(msgRef, {
      content: encryptedNotice,
      attachments: [],
      messageType: 'text',
      isMediaPurgedForStorage: true,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if another participant already purged or lacks write permission on legacy doc
  }
}

/**
 * Starred messages helpers (localStorage mirror + Firestore starredBy array).
 */
const LOCAL_STARRED_MESSAGES_KEY = 'silica_starred_messages_v1';

export function getLocallyStarredMessageIds(userId: string): Set<string> {
  if (typeof window === 'undefined' || !userId) return new Set();
  try {
    const raw = window.localStorage.getItem(`${LOCAL_STARRED_MESSAGES_KEY}_${userId}`);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function setLocalStarredMessageId(
  userId: string,
  messageId: string,
  starred: boolean
): void {
  if (typeof window === 'undefined' || !userId || !messageId) return;
  try {
    const existing = getLocallyStarredMessageIds(userId);
    if (starred) {
      existing.add(messageId);
    } else {
      existing.delete(messageId);
    }
    window.localStorage.setItem(
      `${LOCAL_STARRED_MESSAGES_KEY}_${userId}`,
      JSON.stringify(Array.from(existing).slice(-1000))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export async function toggleStarMessage(
  conversationId: string,
  messageId: string,
  userId: string,
  currentlyStarred: boolean
): Promise<{ success: boolean; starred: boolean }> {
  if (!conversationId || !messageId || !userId) {
    return { success: false, starred: currentlyStarred };
  }
  const nextStarred = !currentlyStarred;
  setLocalStarredMessageId(userId, messageId, nextStarred);

  if (messageId.startsWith('temp_')) {
    return { success: true, starred: nextStarred };
  }

  try {
    const msgRef = doc(db, 'conversations', conversationId, 'messages', messageId);
    await updateDoc(msgRef, {
      starredBy: nextStarred ? arrayUnion(userId) : arrayRemove(userId),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Local starred state still persists immediately
  }
  return { success: true, starred: nextStarred };
}

/**
 * Clears all messages in a conversation for the current user (hides them locally & in Firestore hiddenBy).
 */
export async function clearConversationChat(
  conversationId: string,
  userId: string,
  messageIds: string[]
): Promise<{ success: boolean; clearedCount: number }> {
  if (!conversationId || !userId) {
    return { success: false, clearedCount: 0 };
  }

  const validIds = Array.from(new Set(messageIds.filter(Boolean)));
  validIds.forEach((id) => addLocallyHiddenMessageId(userId, id));

  const persistedIds = validIds.filter((id) => !id.startsWith('temp_'));
  await Promise.allSettled(
    persistedIds.map((id) =>
      updateDoc(doc(db, 'conversations', conversationId, 'messages', id), {
        hiddenBy: arrayUnion(userId),
        updatedAt: serverTimestamp(),
      })
    )
  );

  return { success: true, clearedCount: validIds.length };
}

/**
 * Toggles an emoji reaction inside the message's Firestore 'reactions' sub-collection:
 * /conversations/{conversationId}/messages/{messageId}/reactions/{reactionId}
 */
export async function toggleMessageReaction(
  conversationId: string,
  messageId: string,
  userId: string,
  participants: string[],
  emoji: string
): Promise<{ success: boolean; action: 'added' | 'removed'; error?: string }> {
  const normalizedEmoji = (emoji || '').trim().slice(0, 32);
  if (!conversationId || !messageId || !userId || !normalizedEmoji) {
    return { success: false, action: 'removed', error: 'Missing reaction parameters.' };
  }

  const reactionId = buildMessageReactionDocId(userId, normalizedEmoji);
  const reactionRef = doc(
    db,
    'conversations',
    conversationId,
    'messages',
    messageId,
    'reactions',
    reactionId
  );

  const legacyReactionId = buildLegacyReactionDocId(messageId, userId, normalizedEmoji);
  const legacyReactionRef = doc(db, 'conversations', conversationId, 'reactions', legacyReactionId);

  try {
    const [existingNested, existingLegacy] = await Promise.all([
      getDoc(reactionRef),
      getDoc(legacyReactionRef).catch(() => null),
    ]);

    if (existingNested.exists() || existingLegacy?.exists()) {
      const removals: Promise<void>[] = [];
      if (existingNested.exists()) removals.push(deleteDoc(reactionRef));
      if (existingLegacy?.exists()) removals.push(deleteDoc(legacyReactionRef));
      await Promise.all(removals);
      return { success: true, action: 'removed' };
    }

    await setDoc(reactionRef, {
      conversationId,
      messageId,
      userId,
      emoji: normalizedEmoji,
      participants,
      createdAt: serverTimestamp(),
    });
    return { success: true, action: 'added' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to update reaction.';
    return { success: false, action: 'removed', error: msg };
  }
}

/**
 * Updates the current user's read receipt cursor in /conversations/{conversationId}/members/{userId}.
 * Uses single-trip updateDoc first, falling back to setDoc only if the member doc doesn't exist yet.
 */
export async function markConversationAsRead(
  conversationId: string,
  userId: string,
  participants?: string[]
): Promise<{ success: boolean; error?: string }> {
  if (!conversationId || !userId) {
    return { success: false, error: 'Missing parameters.' };
  }

  // Dispatch instant 0ms local read event so the conversation list & sidebar unread "1" badge clears immediately
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('silica:conversation-read-update', {
        detail: {
          conversationId,
          userId,
          readAt: new Date().toISOString(),
        },
      })
    );
  }

  const memberRef = doc(db, 'conversations', conversationId, 'members', userId);
  try {
    await updateDoc(memberRef, {
      lastReadAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (err: unknown) {
    if (participants && participants.length > 0) {
      try {
        await setDoc(memberRef, {
          conversationId,
          userId,
          participants,
          role: 'member',
          joinedAt: serverTimestamp(),
          lastReadAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return { success: true };
      } catch (fallbackErr: unknown) {
        const msg = fallbackErr instanceof Error ? fallbackErr.message : 'Failed to update read receipt.';
        return { success: false, error: msg };
      }
    }
    const msg = err instanceof Error ? err.message : 'Failed to update read receipt.';
    return { success: false, error: msg };
  }
}

/**
 * Marks specific individual incoming messages as viewed/read by the recipient in Firestore.
 * Uses an atomic writeBatch with a per-document fallback if any message was already marked concurrently.
 */
export async function markMessagesAsRead(
  conversationId: string,
  messageIds: string[],
  readerUserId: string
): Promise<{ success: boolean; markedCount: number; error?: string }> {
  if (!conversationId || !readerUserId || messageIds.length === 0) {
    return { success: true, markedCount: 0 };
  }

  const uniqueIds = Array.from(new Set(messageIds.filter(Boolean))).slice(0, 25);
  if (uniqueIds.length === 0) {
    return { success: true, markedCount: 0 };
  }

  const payload = {
    readBy: readerUserId,
    readAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    for (const msgId of uniqueIds) {
      const msgRef = doc(db, 'conversations', conversationId, 'messages', msgId);
      batch.update(msgRef, payload);
    }
    await batch.commit();
    return { success: true, markedCount: uniqueIds.length };
  } catch {
    let markedCount = 0;
    await Promise.allSettled(
      uniqueIds.map(async (msgId) => {
        const msgRef = doc(db, 'conversations', conversationId, 'messages', msgId);
        await updateDoc(msgRef, payload);
        markedCount += 1;
      })
    );
    return { success: markedCount > 0, markedCount };
  }
}

/**
 * Updates the current user's live typing heartbeat in /conversations/{conversationId}/members/{userId}.
 * Uses single-trip updateDoc first without a preceding getDoc read, falling back to setDoc only on not-found.
 */
export async function setTypingIndicator(
  conversationId: string,
  userId: string,
  isTyping: boolean,
  participants?: string[]
): Promise<void> {
  if (!conversationId || !userId) return;

  const memberRef = doc(db, 'conversations', conversationId, 'members', userId);
  try {
    await updateDoc(memberRef, {
      typingAt: isTyping ? serverTimestamp() : null,
      updatedAt: serverTimestamp(),
    });
  } catch {
    if (participants && participants.length > 0) {
      await setDoc(memberRef, {
        conversationId,
        userId,
        participants,
        role: 'member',
        joinedAt: serverTimestamp(),
        lastReadAt: serverTimestamp(),
        typingAt: isTyping ? serverTimestamp() : null,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  }
}
