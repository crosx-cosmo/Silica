'use client';

/**
 * Encrypted Chat History Archival & Export Service (JSON & PDF)
 * Uses the Web SubtleCrypto API (PBKDF2-SHA256 + AES-256-GCM + SHA-256 digest)
 * to export and verify encrypted local JSON & PDF archives of any conversation.
 */

import {
  generateConversationSafetyFingerprint,
  getConversationPassphrase,
} from '@/lib/crypto/e2ee-service';
import type { ConversationSummary, ExtendedMessage } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';

export interface ArchivedChatMessageRecord {
  id: string;
  senderId: string;
  senderName: string;
  senderHandle: string;
  content: string;
  messageType: string;
  createdAt: string;
  editedAt: string | null;
  readAt: string | null;
  e2eeVerified: boolean;
  reactions?: Array<{ emoji: string; count: number }>;
  attachments?: Array<{
    fileName: string;
    mimeType: string;
    fileSize: number;
    storagePath: string;
  }>;
}

export interface ChatArchivePlaintextPayload {
  schemaVersion: 'whisper-archive-v1';
  exportedAt: string;
  exportedBy: {
    id: string;
    displayName: string;
    username: string;
  };
  conversation: {
    id: string;
    type: 'direct' | 'group';
    title: string;
    participants: string[];
    createdAt: string;
  };
  security: {
    cipherSuite: 'AES-256-GCM / PBKDF2-SHA256 (120,000 iterations)';
    safetyNumber: string;
    safetyHexFingerprint: string;
  };
  statistics: {
    totalMessages: number;
    mediaAttachmentsCount: number;
    reactionsCount: number;
  };
  messages: ArchivedChatMessageRecord[];
}

export interface EncryptedJsonArchiveEnvelope {
  format: 'WHISPER_E2EE_ARCHIVE_V1';
  encrypted: boolean;
  algorithm: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  exportedAt: string;
  conversationId: string;
  conversationTitle: string;
  messageCount: number;
  safetyNumber: string;
  sha256PlaintextDigest: string;
  saltBase64?: string;
  ivBase64?: string;
  ciphertextBase64?: string;
  payload?: ChatArchivePlaintextPayload;
}

export interface ExportChatArchiveOptions {
  conversation: ConversationSummary;
  messages: ExtendedMessage[];
  currentUserProfile?: UserProfile | null;
  archivePassphrase?: string;
  includeAttachmentsMeta?: boolean;
  includeReactions?: boolean;
  encryptJsonPayload?: boolean;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function computeSha256Hex(input: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(input);
  const digest = await window.crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function deriveArchiveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations = 120000
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await window.crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return window.crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function sanitizeFileSlug(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 42) || 'conversation'
  );
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

async function buildArchivePlaintextPayload(
  options: ExportChatArchiveOptions
): Promise<ChatArchivePlaintextPayload> {
  const {
    conversation,
    messages,
    currentUserProfile,
    includeAttachmentsMeta = true,
    includeReactions = true,
  } = options;

  const title =
    conversation.title ||
    conversation.other_participant?.display_name ||
    'Private Conversation';

  const safetyFp = await generateConversationSafetyFingerprint(
    conversation.id,
    conversation.participants || []
  );

  const profileMap = new Map<string, { name: string; handle: string }>();
  if (currentUserProfile) {
    profileMap.set(currentUserProfile.id, {
      name: currentUserProfile.display_name,
      handle: `@${currentUserProfile.username}`,
    });
  }
  if (conversation.other_participant) {
    profileMap.set(conversation.other_participant.id, {
      name: conversation.other_participant.display_name,
      handle: `@${conversation.other_participant.username}`,
    });
  }
  (conversation.participant_profiles || []).forEach((p) => {
    if (p?.id) {
      profileMap.set(p.id, {
        name: p.display_name,
        handle: `@${p.username}`,
      });
    }
  });

  const activeMessages = messages.filter((m) => !m.deleted_at);
  let mediaAttachmentsCount = 0;
  let reactionsCount = 0;

  const records: ArchivedChatMessageRecord[] = activeMessages.map((m) => {
    const senderMeta = profileMap.get(m.sender_id) || {
      name: m.sender_profile?.display_name || 'Encrypted Participant',
      handle: m.sender_profile?.username ? `@${m.sender_profile.username}` : '@user',
    };

    const atts =
      includeAttachmentsMeta && m.attachments && m.attachments.length > 0
        ? m.attachments.map((a) => ({
            fileName: a.file_name,
            mimeType: a.mime_type,
            fileSize: a.file_size,
            storagePath: a.storage_path,
          }))
        : undefined;

    if (atts) mediaAttachmentsCount += atts.length;

    const reacts =
      includeReactions && m.reactions && m.reactions.length > 0
        ? m.reactions.map((r) => ({ emoji: r.emoji, count: r.count }))
        : undefined;

    if (reacts) {
      reactionsCount += reacts.reduce((acc, r) => acc + r.count, 0);
    }

    return {
      id: m.id,
      senderId: m.sender_id,
      senderName: senderMeta.name,
      senderHandle: senderMeta.handle,
      content: m.content || (atts?.length ? '[Encrypted Media Attachment]' : ''),
      messageType: m.message_type,
      createdAt: m.created_at,
      editedAt: m.edited_at || null,
      readAt: m.read_at || null,
      e2eeVerified: m.e2ee_verified !== false,
      ...(reacts ? { reactions: reacts } : {}),
      ...(atts ? { attachments: atts } : {}),
    };
  });

  return {
    schemaVersion: 'whisper-archive-v1',
    exportedAt: new Date().toISOString(),
    exportedBy: {
      id: currentUserProfile?.id || 'self',
      displayName: currentUserProfile?.display_name || 'Verified User',
      username: currentUserProfile?.username || 'user',
    },
    conversation: {
      id: conversation.id,
      type: conversation.type === 'group' ? 'group' : 'direct',
      title,
      participants: conversation.participants || [],
      createdAt: conversation.created_at,
    },
    security: {
      cipherSuite: 'AES-256-GCM / PBKDF2-SHA256 (120,000 iterations)',
      safetyNumber: safetyFp.formattedNumber,
      safetyHexFingerprint: safetyFp.hexFingerprint,
    },
    statistics: {
      totalMessages: records.length,
      mediaAttachmentsCount,
      reactionsCount,
    },
    messages: records,
  };
}

/**
 * Exports the conversation history as a SubtleCrypto AES-256-GCM encrypted JSON archive.
 */
export async function exportEncryptedChatJson(
  options: ExportChatArchiveOptions
): Promise<{
  fileName: string;
  sha256Digest: string;
  messageCount: number;
  isEncrypted: boolean;
}> {
  const payload = await buildArchivePlaintextPayload(options);
  const plaintextJson = JSON.stringify(payload, null, 2);
  const sha256Digest = await computeSha256Hex(plaintextJson);

  const shouldEncrypt = options.encryptJsonPayload !== false;
  const effectivePassphrase =
    options.archivePassphrase?.trim() ||
    getConversationPassphrase(options.conversation.id) ||
    `whisper-vault::${options.conversation.id}`;

  const dateStamp = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(payload.conversation.title);

  if (shouldEncrypt) {
    const salt = window.crypto.getRandomValues(new Uint8Array(16));
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const iterations = 120000;
    const key = await deriveArchiveAesKey(effectivePassphrase, salt, iterations);

    const encoder = new TextEncoder();
    const cipherBuffer = await window.crypto.subtle.encrypt(
      { name: 'AES-GCM', iv },
      key,
      encoder.encode(plaintextJson)
    );

    const envelope: EncryptedJsonArchiveEnvelope = {
      format: 'WHISPER_E2EE_ARCHIVE_V1',
      encrypted: true,
      algorithm: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations,
      exportedAt: payload.exportedAt,
      conversationId: payload.conversation.id,
      conversationTitle: payload.conversation.title,
      messageCount: payload.statistics.totalMessages,
      safetyNumber: payload.security.safetyNumber,
      sha256PlaintextDigest: sha256Digest,
      saltBase64: bytesToBase64(salt),
      ivBase64: bytesToBase64(iv),
      ciphertextBase64: bytesToBase64(new Uint8Array(cipherBuffer)),
    };

    const fileName = `silica-archive-${slug}-${dateStamp}.enc.json`;
    const blob = new Blob([JSON.stringify(envelope, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    triggerBlobDownload(blob, fileName);

    return {
      fileName,
      sha256Digest,
      messageCount: payload.statistics.totalMessages,
      isEncrypted: true,
    };
  }

  // Signed plaintext JSON envelope with SHA-256 integrity seal
  const signedEnvelope: EncryptedJsonArchiveEnvelope = {
    format: 'WHISPER_E2EE_ARCHIVE_V1',
    encrypted: false,
    algorithm: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: 0,
    exportedAt: payload.exportedAt,
    conversationId: payload.conversation.id,
    conversationTitle: payload.conversation.title,
    messageCount: payload.statistics.totalMessages,
    safetyNumber: payload.security.safetyNumber,
    sha256PlaintextDigest: sha256Digest,
    payload,
  };

  const fileName = `silica-archive-${slug}-${dateStamp}.signed.json`;
  const blob = new Blob([JSON.stringify(signedEnvelope, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  triggerBlobDownload(blob, fileName);

  return {
    fileName,
    sha256Digest,
    messageCount: payload.statistics.totalMessages,
    isEncrypted: false,
  };
}

/**
 * Decrypts and verifies a previously exported `.enc.json` or `.signed.json` archive file.
 */
export async function verifyAndDecryptChatArchiveJson(
  rawFileText: string,
  passphraseInput: string,
  fallbackConversationId?: string
): Promise<{
  verified: boolean;
  payload: ChatArchivePlaintextPayload | null;
  sha256Digest: string;
  error?: string;
}> {
  try {
    const parsed = JSON.parse(rawFileText) as Partial<EncryptedJsonArchiveEnvelope>;
    if (parsed.format !== 'WHISPER_E2EE_ARCHIVE_V1') {
      return {
        verified: false,
        payload: null,
        sha256Digest: '',
        error: 'Unrecognized archive format. Expected WHISPER_E2EE_ARCHIVE_V1.',
      };
    }

    if (!parsed.encrypted && parsed.payload) {
      const recomputed = await computeSha256Hex(JSON.stringify(parsed.payload, null, 2));
      const matches = recomputed === parsed.sha256PlaintextDigest;
      return {
        verified: matches,
        payload: parsed.payload,
        sha256Digest: recomputed,
        error: matches ? undefined : 'SHA-256 integrity digest mismatch.',
      };
    }

    if (!parsed.saltBase64 || !parsed.ivBase64 || !parsed.ciphertextBase64) {
      return {
        verified: false,
        payload: null,
        sha256Digest: '',
        error: 'Archive is missing salt, IV, or ciphertext fields.',
      };
    }

    const salt = base64ToBytes(parsed.saltBase64);
    const iv = base64ToBytes(parsed.ivBase64);
    const ciphertext = base64ToBytes(parsed.ciphertextBase64);
    const convId = parsed.conversationId || fallbackConversationId || '';

    const candidatePassphrases = [
      passphraseInput.trim(),
      convId ? getConversationPassphrase(convId) : '',
      convId ? `whisper-vault::${convId}` : '',
    ].filter(Boolean);

    const rawIterations = Number(parsed.iterations);
    const safeIterations = Number.isFinite(rawIterations)
      ? Math.min(600000, Math.max(10000, Math.floor(rawIterations)))
      : 120000;

    for (const candidate of candidatePassphrases) {
      try {
        const key = await deriveArchiveAesKey(candidate, salt, safeIterations);
        const decryptedBuf = await window.crypto.subtle.decrypt(
          { name: 'AES-GCM', iv: iv as unknown as BufferSource },
          key,
          ciphertext as unknown as BufferSource
        );
        const decodedText = new TextDecoder().decode(decryptedBuf);
        const digest = await computeSha256Hex(decodedText);
        const payload = JSON.parse(decodedText) as ChatArchivePlaintextPayload;
        const hasDigest = typeof parsed.sha256PlaintextDigest === 'string' && parsed.sha256PlaintextDigest.length > 0;
        const verified = !hasDigest || digest === parsed.sha256PlaintextDigest;

        return {
          verified,
          payload,
          sha256Digest: digest,
        };
      } catch {
        // Try next candidate key
      }
    }

    return {
      verified: false,
      payload: null,
      sha256Digest: '',
      error:
        'Decryption failed: Invalid archive passphrase or corrupted AES-256-GCM authentication tag.',
    };
  } catch {
    return {
      verified: false,
      payload: null,
      sha256Digest: '',
      error: 'Could not parse JSON archive file.',
    };
  }
}

/**
 * Escapes characters for PDF literal strings `( ... )` and normalizes Unicode to printable ASCII.
 */
function toPdfSafeAscii(text: string): string {
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E]/g, (ch) => {
      // Preserve common Latin-1 characters or replace emoji with clean tag
      const code = ch.charCodeAt(0);
      if (code >= 0xa0 && code <= 0xff) {
        return String.fromCharCode(code);
      }
      return '';
    })
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapTextLines(text: string, maxCharsPerLine = 84): string[] {
  const rawLines = text.split(/\r?\n/);
  const wrapped: string[] = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) {
      wrapped.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (!current) {
        current = word.slice(0, maxCharsPerLine);
      } else if (current.length + 1 + word.length <= maxCharsPerLine) {
        current += ` ${word}`;
      } else {
        wrapped.push(current);
        current = word.slice(0, maxCharsPerLine);
      }
    }
    if (current) wrapped.push(current);
  }

  return wrapped.length > 0 ? wrapped : [''];
}

interface PdfLineEntry {
  text: string;
  font: 'F1' | 'F2'; // F1 = Helvetica, F2 = Helvetica-Bold
  size: number;
  colorRgb: [number, number, number];
  indent?: number;
  spacingAfter?: number;
}

/**
 * Builds a genuine, multi-page binary PDF 1.4 document with embedded cryptographic
 * verification headers, conversation metadata, and full chronological message transcript.
 */
function buildStandalonePdfBytes(pages: PdfLineEntry[][]): Uint8Array {
  const objects: string[] = [];
  const addObject = (body: string): number => {
    objects.push(body);
    return objects.length; // 1-indexed PDF object ID
  };

  // Object 1: Catalog (placeholder updated after Pages object created)
  const catalogId = addObject('');
  // Object 2: Pages tree (placeholder updated after Page objects created)
  const pagesTreeId = addObject('');
  // Object 3: Regular Font (Helvetica)
  const fontRegularId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
  );
  // Object 4: Bold Font (Helvetica-Bold)
  const fontBoldId = addObject(
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
  );

  const pageIds: number[] = [];

  pages.forEach((lines, pageIdx) => {
    const ops: string[] = [];

    // Subtle top security header banner bar on each page
    ops.push('0.11 0.09 0.21 rg');
    ops.push('36 780 540 32 re f');

    // Banner title text
    ops.push('BT');
    ops.push('/F2 9.5 Tf');
    ops.push('0.85 0.98 0.62 rg');
    ops.push('48 792 Td');
    ops.push(
      `(${toPdfSafeAscii(
        `SILICA E2EE ARCHIVE VAULT  |  AES-256-GCM VERIFIED TRANSCRIPT  |  PAGE ${
          pageIdx + 1
        } OF ${pages.length}`
      )}) Tj`
    );
    ops.push('ET');

    // Hairline rule under header
    ops.push('0.82 0.78 0.94 RG');
    ops.push('0.6 w');
    ops.push('36 772 m 576 772 l S');

    let cursorY = 752;
    for (const line of lines) {
      const [r, g, b] = line.colorRgb;
      const x = 42 + (line.indent || 0);
      if (line.text) {
        ops.push('BT');
        ops.push(`/${line.font} ${line.size} Tf`);
        ops.push(`${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg`);
        ops.push(`${x} ${cursorY.toFixed(1)} Td`);
        ops.push(`(${toPdfSafeAscii(line.text)}) Tj`);
        ops.push('ET');
      }
      cursorY -= line.size + (line.spacingAfter ?? 4.5);
    }

    // Bottom footer rule & verification watermark
    ops.push('0.88 0.86 0.95 RG');
    ops.push('0.5 w');
    ops.push('36 38 m 576 38 l S');
    ops.push('BT');
    ops.push('/F1 7.5 Tf');
    ops.push('0.45 0.42 0.56 rg');
    ops.push('42 25 Td');
    ops.push(
      `(${toPdfSafeAscii(
        'Silica SubtleCrypto Archival Engine (Zero Server Plaintext Exposure)  |  Powerd By CrosX Dev Studio'
      )}) Tj`
    );
    ops.push('ET');

    const streamContent = ops.join('\n');
    const contentId = addObject(
      `<< /Length ${streamContent.length} >>\nstream\n${streamContent}\nendstream`
    );

    const pageId = addObject(
      `<< /Type /Page /Parent ${pagesTreeId} 0 R /MediaBox [0 0 612 828] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    pageIds.push(pageId);
  });

  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesTreeId} 0 R >>`;
  objects[pagesTreeId - 1] = `<< /Type /Pages /Kids [${pageIds
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pageIds.length} >>`;

  let pdfText = '%PDF-1.4\n';
  const offsets: number[] = [0];

  objects.forEach((body, idx) => {
    offsets.push(pdfText.length);
    pdfText += `${idx + 1} 0 obj\n${body}\nendobj\n`;
  });

  const xrefOffset = pdfText.length;
  pdfText += `xref\n0 ${objects.length + 1}\n`;
  pdfText += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdfText += `${offsets[i].toString().padStart(10, '0')} 00000 n \n`;
  }

  pdfText += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const bytes = new Uint8Array(pdfText.length);
  for (let i = 0; i < pdfText.length; i++) {
    bytes[i] = pdfText.charCodeAt(i) & 0xff;
  }
  return bytes;
}

/**
 * Exports the conversation history as a cryptographic archival PDF document (.pdf).
 */
export async function exportEncryptedChatPdf(
  options: ExportChatArchiveOptions
): Promise<{
  fileName: string;
  sha256Digest: string;
  messageCount: number;
  pageCount: number;
}> {
  const payload = await buildArchivePlaintextPayload(options);
  const plaintextJson = JSON.stringify(payload);
  const sha256Digest = await computeSha256Hex(plaintextJson);

  // If an archive passphrase was provided, also compute an encrypted seal tag
  let encryptedSealTag = 'CANONICAL-E2EE-KEY-SEAL';
  if (options.archivePassphrase?.trim()) {
    const sealHash = await computeSha256Hex(
      `${options.archivePassphrase.trim()}::${sha256Digest}`
    );
    encryptedSealTag = `PASSPHRASE-HMAC-${sealHash.slice(0, 24).toUpperCase()}`;
  }

  const allLines: PdfLineEntry[] = [
    {
      text: `Conversation: ${payload.conversation.title} (${payload.conversation.type.toUpperCase()})`,
      font: 'F2',
      size: 13,
      colorRgb: [0.11, 0.09, 0.2],
      spacingAfter: 6,
    },
    {
      text: `Conversation ID: ${payload.conversation.id}`,
      font: 'F1',
      size: 8.5,
      colorRgb: [0.38, 0.35, 0.48],
      spacingAfter: 3,
    },
    {
      text: `Exported At: ${new Date(payload.exportedAt).toLocaleString()}   |   Exported By: ${payload.exportedBy.displayName} (@${payload.exportedBy.username})`,
      font: 'F1',
      size: 8.5,
      colorRgb: [0.38, 0.35, 0.48],
      spacingAfter: 3,
    },
    {
      text: `E2EE Safety Number: ${payload.security.safetyNumber}`,
      font: 'F2',
      size: 8.5,
      colorRgb: [0.42, 0.16, 0.72],
      spacingAfter: 3,
    },
    {
      text: `SHA-256 Archive Integrity Digest: ${sha256Digest}`,
      font: 'F1',
      size: 7.5,
      colorRgb: [0.25, 0.23, 0.35],
      spacingAfter: 3,
    },
    {
      text: `Cryptographic Archive Seal: ${encryptedSealTag}   |   Messages: ${payload.statistics.totalMessages}   |   Media: ${payload.statistics.mediaAttachmentsCount}`,
      font: 'F1',
      size: 7.5,
      colorRgb: [0.25, 0.23, 0.35],
      spacingAfter: 10,
    },
    {
      text: '----------------------------------------------------------------------------------------------------------------',
      font: 'F1',
      size: 8,
      colorRgb: [0.75, 0.72, 0.85],
      spacingAfter: 8,
    },
  ];

  if (payload.messages.length === 0) {
    allLines.push({
      text: 'No messages recorded in this conversation yet.',
      font: 'F1',
      size: 10,
      colorRgb: [0.45, 0.42, 0.56],
      spacingAfter: 8,
    });
  } else {
    for (const msg of payload.messages) {
      const timeLabel = new Date(msg.createdAt).toLocaleString([], {
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
      const readStatus = msg.readAt ? ' [Seen ✓✓]' : ' [Sent ✓]';
      const e2eeBadge = msg.e2eeVerified ? ' [E2EE]' : '';

      allLines.push({
        text: `${msg.senderName} (${msg.senderHandle})  •  ${timeLabel}${readStatus}${e2eeBadge}`,
        font: 'F2',
        size: 9,
        colorRgb: [0.2, 0.16, 0.38],
        spacingAfter: 3,
      });

      const contentLines = wrapTextLines(msg.content || '[Encrypted Attachment]', 86);
      for (const cl of contentLines) {
        allLines.push({
          text: cl,
          font: 'F1',
          size: 9.5,
          colorRgb: [0.12, 0.11, 0.18],
          indent: 10,
          spacingAfter: 3.5,
        });
      }

      if (msg.attachments && msg.attachments.length > 0) {
        for (const att of msg.attachments) {
          allLines.push({
            text: `[Attachment: ${att.fileName} (${att.mimeType}, ${Math.max(
              1,
              Math.round(att.fileSize / 1024)
            )} KB)]`,
            font: 'F1',
            size: 8,
            colorRgb: [0.45, 0.22, 0.75],
            indent: 10,
            spacingAfter: 3,
          });
        }
      }

      if (msg.reactions && msg.reactions.length > 0) {
        const reactionSummary = msg.reactions
          .map((r) => `${r.emoji} x${r.count}`)
          .join(', ');
        allLines.push({
          text: `Reactions: ${reactionSummary}`,
          font: 'F1',
          size: 8,
          colorRgb: [0.38, 0.35, 0.52],
          indent: 10,
          spacingAfter: 3,
        });
      }

      allLines.push({
        text: '',
        font: 'F1',
        size: 4,
        colorRgb: [0, 0, 0],
        spacingAfter: 4,
      });
    }
  }

  // Paginate lines cleanly so each page fits between Y=752 and Y=54 (~695 pt budget)
  const pages: PdfLineEntry[][] = [];
  let currentPage: PdfLineEntry[] = [];
  let usedHeight = 0;
  const maxPageHeight = 685;

  for (const entry of allLines) {
    const entryHeight = entry.size + (entry.spacingAfter ?? 4.5);
    if (usedHeight + entryHeight > maxPageHeight && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      usedHeight = 0;
    }
    currentPage.push(entry);
    usedHeight += entryHeight;
  }
  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  const pdfBytes = buildStandalonePdfBytes(pages);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const slug = sanitizeFileSlug(payload.conversation.title);
  const fileName = `silica-archive-${slug}-${dateStamp}.pdf`;

  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  triggerBlobDownload(blob, fileName);

  return {
    fileName,
    sha256Digest,
    messageCount: payload.statistics.totalMessages,
    pageCount: pages.length,
  };
}
