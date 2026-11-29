'use client';

import * as React from 'react';
import { MAX_MESSAGE_LENGTH } from '@/lib/services/message-service';
import type { ExtendedMessage, NewAttachmentPayload, StagedMediaFile } from '@/types/chat.types';
import {
  Send,
  Loader2,
  Smile,
  X,
  CornerDownRight,
  Paperclip,
  Image as ImageIcon,
  FileText,
  Mic,
  AlertCircle,
  File as FileIcon,
  Film,
  Plus,
} from 'lucide-react';
import {
  validateAttachmentFile,
  uploadAttachmentToStorage,
  formatFileSize,
  isAudioRecordingSupported,
} from '@/lib/services/attachment-service';
import { VoiceRecorder } from '@/components/chat/media/voice-recorder';
import { FullEmojiCatalog } from '@/components/chat/emoji-reaction-picker';
import { toast } from 'sonner';

export interface MessageComposerHandle {
  stageFiles: (files: File[]) => void;
}

interface MessageComposerProps {
  conversationId: string;
  onSendMessage: (
    content?: string | null,
    replyToMessageId?: string | null,
    attachments?: NewAttachmentPayload[]
  ) => Promise<{ success: boolean; error?: string }>;
  replyingTo?: ExtendedMessage | null;
  onCancelReply?: () => void;
  composerRef?: React.Ref<MessageComposerHandle>;
  onTyping?: () => void;
  onStopTyping?: () => void;
  disabled?: boolean;
  placeholder?: string;
}

const MAX_ATTACHMENTS_PER_MESSAGE = 5;
const MAX_STAGED_FILES = 15;

export function MessageComposer({
  conversationId,
  onSendMessage,
  replyingTo = null,
  onCancelReply,
  composerRef,
  onTyping,
  onStopTyping,
  disabled = false,
  placeholder = 'Type a Message',
}: MessageComposerProps) {
  const [content, setContent] = React.useState('');
  const [stagedFiles, setStagedFiles] = React.useState<StagedMediaFile[]>([]);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [uploadProgress, setUploadProgress] = React.useState<number | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = React.useState(false);
  const [showAttachmentMenu, setShowAttachmentMenu] = React.useState(false);
  const [isRecordingVoice, setIsRecordingVoice] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const photoOnlyInputRef = React.useRef<HTMLInputElement>(null);
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const docInputRef = React.useRef<HTMLInputElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const stagedFilesRef = React.useRef<StagedMediaFile[]>([]);
  const stagedSeqRef = React.useRef<number>(0);

  React.useEffect(() => {
    if (!showAttachmentMenu) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowAttachmentMenu(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showAttachmentMenu]);

  React.useEffect(() => {
    if (replyingTo && textareaRef.current) {
      textareaRef.current.focus();
    }
  }, [replyingTo]);

  React.useEffect(() => {
    stagedFilesRef.current = stagedFiles;
  }, [stagedFiles]);

  // Revoke remaining preview Object URLs only when the composer actually unmounts
  React.useEffect(() => {
    return () => {
      stagedFilesRef.current.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
    };
  }, []);

  const adjustHeight = React.useCallback(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    const newHeight = Math.min(textarea.scrollHeight, 120);
    textarea.style.height = `${Math.max(newHeight, 36)}px`;
  }, []);

  React.useEffect(() => {
    adjustHeight();
  }, [content, adjustHeight]);

  const stageIncomingFiles = React.useCallback((incomingFiles: File[]) => {
    if (!incomingFiles || incomingFiles.length === 0) return;

    setUploadError(null);

    const remainingSlots = Math.max(
      0,
      MAX_STAGED_FILES - stagedFilesRef.current.length
    );
    if (remainingSlots === 0) {
      toast.error(`You can stage up to ${MAX_STAGED_FILES} photos, videos, or files at once.`);
      return;
    }

    const filesToProcess = incomingFiles.slice(0, remainingSlots);
    if (incomingFiles.length > remainingSlots) {
      toast.info(`Attached first ${remainingSlots} file(s) (max ${MAX_STAGED_FILES} at once).`);
    }

    const newStaged: StagedMediaFile[] = [];

    filesToProcess.forEach((file) => {
      const validation = validateAttachmentFile(file);
      if (!validation.valid) {
        toast.error(validation.error || 'Invalid file');
        return;
      }

      let previewUrl: string | undefined;
      if (validation.category === 'image' || validation.category === 'video') {
        previewUrl = URL.createObjectURL(file);
      }

      stagedSeqRef.current += 1;
      newStaged.push({
        id: `staged_${Date.now()}_${stagedSeqRef.current}`,
        file,
        previewUrl,
        type: validation.category,
        name: file.name || `media_${Date.now()}`,
        size: file.size,
      });
    });

    if (newStaged.length > 0) {
      setStagedFiles((prev) => [...prev, ...newStaged]);
      onTyping?.();
      textareaRef.current?.focus();
    }
    setShowAttachmentMenu(false);
  }, [onTyping]);

  // Expose imperative handle so drag-and-drop on the chat stage stages files directly
  React.useImperativeHandle(
    composerRef,
    () => ({
      stageFiles: stageIncomingFiles,
    }),
    [stageIncomingFiles]
  );

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    stageIncomingFiles(Array.from(files));
    e.target.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboardFiles = Array.from(e.clipboardData?.files || []).filter(
      (file) => file.type.startsWith('image/') || file.type.startsWith('video/')
    );
    if (clipboardFiles.length > 0) {
      e.preventDefault();
      stageIncomingFiles(clipboardFiles);
    }
  };

  const handleRemoveStagedFile = (id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) {
        URL.revokeObjectURL(target.previewUrl);
      }
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleClearAllStagedFiles = () => {
    setStagedFiles((prev) => {
      prev.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      return [];
    });
  };

  const handleSendVoice = async (audioFile: File) => {
    if (!conversationId) return;

    setIsSubmitting(true);
    setUploadError(null);
    try {
      const uploadRes = await uploadAttachmentToStorage(conversationId, audioFile);
      if (uploadRes.error || !uploadRes.payload) {
        toast.error(uploadRes.error || 'Failed to upload voice message.');
        setUploadError(uploadRes.error || 'Failed to upload voice message.');
        return;
      }

      const sendRes = await onSendMessage(null, replyingTo?.id || null, [uploadRes.payload]);
      if (sendRes.success) {
        setIsRecordingVoice(false);
        if (onCancelReply) onCancelReply();
      } else {
        toast.error(sendRes.error || 'Failed to deliver voice message.');
        setUploadError(sendRes.error || 'Failed to deliver voice message.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting || disabled) return;

    const trimmed = content.trim();
    const hasAttachments = stagedFiles.length > 0;

    if (!trimmed && !hasAttachments) return;
    if (trimmed.length > MAX_MESSAGE_LENGTH) return;

    // Fast path for text-only messages: clear composer in 0ms so rapid consecutive messaging has zero lag
    if (!hasAttachments) {
      const replyTargetId = replyingTo?.id || null;
      setContent('');
      setUploadError(null);
      onStopTyping?.();
      if (textareaRef.current) {
        textareaRef.current.style.height = '36px';
        textareaRef.current.focus();
      }
      void onSendMessage(trimmed, replyTargetId).then((res) => {
        if (!res.success) {
          toast.error(res.error || 'Failed to send message.');
        }
      });
      return;
    }

    setIsSubmitting(true);
    setUploadError(null);

    try {
      const totalFiles = stagedFiles.length;
      const fileProgresses = new Array<number>(totalFiles).fill(5);
      setUploadProgress(8);

      // Upload all staged files in parallel for maximum P2P-like throughput
      const uploadResults = await Promise.all(
        stagedFiles.map((staged, idx) =>
          uploadAttachmentToStorage(conversationId, staged.file, (filePct) => {
            fileProgresses[idx] = filePct;
            const avg = Math.round(
              fileProgresses.reduce((acc, p) => acc + p, 0) / totalFiles
            );
            setUploadProgress(Math.min(99, Math.max(8, avg)));
          })
        )
      );

      const uploadedPayloads: NewAttachmentPayload[] = [];
      for (let i = 0; i < uploadResults.length; i++) {
        const res = uploadResults[i];
        if (res.error || !res.payload) {
          const err = res.error || `Failed to upload ${stagedFiles[i].name}`;
          toast.error(err);
          setUploadError(err);
          setIsSubmitting(false);
          setUploadProgress(null);
          return;
        }
        uploadedPayloads.push(res.payload);
      }

      // Clear composer UI immediately once uploads finish while Firestore write completes
      const replyTargetId = replyingTo?.id || null;
      onStopTyping?.();
      setContent('');
      stagedFiles.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
      });
      setStagedFiles([]);
      setUploadProgress(null);
      if (textareaRef.current) {
        textareaRef.current.style.height = '36px';
        textareaRef.current.focus();
      }

      // Deliver in batches of up to MAX_ATTACHMENTS_PER_MESSAGE (5) and safe Firestore inline payload bounds
      const MAX_BATCH_INLINE_CHARS = 680_000;
      const batches: NewAttachmentPayload[][] = [];
      if (uploadedPayloads.length > 0) {
        let currentBatch: NewAttachmentPayload[] = [];
        let currentBatchInlineChars = 0;

        for (const item of uploadedPayloads) {
          const itemInlineLen = item.inlineData?.length || 0;
          const exceedsCount = currentBatch.length >= MAX_ATTACHMENTS_PER_MESSAGE;
          const exceedsInlineBytes =
            currentBatch.length > 0 &&
            currentBatchInlineChars + itemInlineLen > MAX_BATCH_INLINE_CHARS;

          if (exceedsCount || exceedsInlineBytes) {
            batches.push(currentBatch);
            currentBatch = [];
            currentBatchInlineChars = 0;
          }
          currentBatch.push(item);
          currentBatchInlineChars += itemInlineLen;
        }
        if (currentBatch.length > 0) {
          batches.push(currentBatch);
        }
      }

      let finalResult: { success: boolean; error?: string } = { success: true };
      if (batches.length <= 1) {
        finalResult = await onSendMessage(
          trimmed || null,
          replyTargetId,
          batches[0]
        );
      } else {
        for (let bIdx = 0; bIdx < batches.length; bIdx++) {
          const isFirstBatch = bIdx === 0;
          const res = await onSendMessage(
            isFirstBatch ? trimmed || null : null,
            isFirstBatch ? replyTargetId : null,
            batches[bIdx]
          );
          if (!res.success) {
            finalResult = res;
            break;
          }
        }
      }

      if (!finalResult.success) {
        setUploadError(finalResult.error || 'Failed to send message.');
        toast.error(finalResult.error || 'Failed to send message.');
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Error sending message.';
      toast.error(message);
      setUploadError(message);
    } finally {
      setIsSubmitting(false);
      setUploadProgress(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Escape') {
      if (replyingTo && onCancelReply) {
        e.preventDefault();
        onCancelReply();
      } else if (showAttachmentMenu) {
        setShowAttachmentMenu(false);
      }
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      onTyping?.();
    }
  };

  const handleInsertEmoji = (emoji: string) => {
    setContent((prev) => prev + emoji);
    onTyping?.();
    setShowEmojiPicker(false);
    textareaRef.current?.focus();
  };

  const remainingChars = MAX_MESSAGE_LENGTH - content.length;
  const isNearLimit = remainingChars <= 200;
  const isOverLimit = remainingChars < 0;
  const hasDraft = Boolean(content.trim() || stagedFiles.length > 0);

  if (isRecordingVoice) {
    return (
      <div className="bg-[#16151E] px-3.5 py-3 border-t border-white/6">
        <VoiceRecorder
          onCancel={() => {
            setIsRecordingVoice(false);
            if (!content.trim()) onStopTyping?.();
          }}
          onSend={(audioFile) => handleSendVoice(audioFile)}
          isUploading={isSubmitting}
        />
      </div>
    );
  }

  return (
    <div className="relative bg-[#16151E] px-3.5 py-3 border-t border-white/6">
      {/* Hidden File Inputs (Multi-Select Images & Videos Enabled) */}
      <input
        ref={photoOnlyInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={handleFileSelection}
      />
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={handleFileSelection}
      />
      <input
        ref={docInputRef}
        type="file"
        accept="application/pdf,.doc,.docx,.xls,.xlsx,.zip,.txt,.csv,.json"
        multiple
        className="hidden"
        onChange={handleFileSelection}
      />

      {/* Upload Error Banner */}
      {uploadError && (
        <div className="mb-2.5 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs text-red-200 animate-in fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span className="truncate">{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="ml-2 rounded-md p-1 text-red-300 hover:bg-red-500/20"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Reply Preview Banner */}
      {replyingTo && (
        <div className="mb-2.5 flex items-center justify-between rounded-xl border border-white/10 bg-[#252334] px-3 py-2 animate-in fade-in duration-150">
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#D9F99D]">
              <CornerDownRight className="h-3 w-3" />
              <span>
                Replying to{' '}
                {replyingTo.sender_profile?.display_name || 'Encrypted User'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#C7C2DC] truncate">
              {replyingTo.deleted_at
                ? 'This message was deleted'
                : replyingTo.content || '[Encrypted attachment]'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="ml-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#ABA6C4] hover:bg-white/10 hover:text-white"
            title="Cancel reply (Esc)"
            aria-label="Cancel reply"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Staged Attachments Preview Bar (Multiple Images, Videos & Files) */}
      {stagedFiles.length > 0 && (
        <div className="mb-2.5 rounded-2xl border border-white/10 bg-[#201E2E] px-2.5 py-2">
          <div className="mb-1.5 flex items-center justify-between text-[0.6875rem] text-[#C5C0DC]">
            <span className="font-semibold">
              {stagedFiles.length} {stagedFiles.length === 1 ? 'item' : 'items'} ready to send
            </span>
            {stagedFiles.length > 1 && !isSubmitting && (
              <button
                type="button"
                onClick={handleClearAllStagedFiles}
                className="text-[0.6875rem] font-medium text-red-300 hover:text-red-200 cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto py-0.5">
            {stagedFiles.map((staged) =>
              staged.previewUrl && staged.type === 'video' ? (
                <div
                  key={staged.id}
                  className="relative group shrink-0 overflow-hidden rounded-xl border border-[#A855F7]/40 bg-[#141220] shadow-sm"
                >
                  <video
                    src={staged.previewUrl}
                    muted
                    playsInline
                    preload="metadata"
                    className="h-16 w-16 object-cover"
                  />
                  <div className="pointer-events-none absolute top-1 left-1 flex items-center gap-0.5 rounded bg-black/75 px-1 py-0.5 text-[0.5625rem] font-bold text-[#D9F99D]">
                    <Film className="h-2.5 w-2.5" />
                    <span>VID</span>
                  </div>
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-1.5 py-0.5">
                    <span className="block truncate text-[0.5625rem] font-mono text-white/90 tabular-nums">
                      {formatFileSize(staged.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveStagedFile(staged.id)}
                    disabled={isSubmitting}
                    className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/75 text-white hover:bg-red-500 transition-colors cursor-pointer"
                    title="Remove video"
                    aria-label={`Remove ${staged.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : staged.previewUrl ? (
                <div
                  key={staged.id}
                  className="relative group shrink-0 overflow-hidden rounded-xl border border-white/15 bg-[#252334] shadow-sm"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={staged.previewUrl}
                    alt={staged.name}
                    className="h-16 w-16 object-cover"
                  />
                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-1.5 py-0.5">
                    <span className="block truncate text-[0.5625rem] font-mono text-white/90 tabular-nums">
                      {formatFileSize(staged.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveStagedFile(staged.id)}
                    disabled={isSubmitting}
                    className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-white hover:bg-red-500 transition-colors cursor-pointer"
                    title="Remove image"
                    aria-label={`Remove ${staged.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ) : (
                <div
                  key={staged.id}
                  className="relative group shrink-0 flex items-center gap-2 p-1.5 rounded-xl border border-white/12 bg-[#252334] text-xs text-white max-w-[210px]"
                >
                  <div className="h-10 w-10 rounded-lg bg-white/8 flex items-center justify-center shrink-0">
                    <FileIcon className="h-4 w-4 text-[#C5BAFF]" />
                  </div>

                  <div className="flex flex-col min-w-0 pr-5">
                    <span className="font-medium text-[11px] truncate text-white" title={staged.name}>
                      {staged.name}
                    </span>
                    <span className="text-[10px] text-[#A29DBB] font-mono tabular-nums">
                      {formatFileSize(staged.size)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveStagedFile(staged.id)}
                    disabled={isSubmitting}
                    className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/50 text-white/80 hover:bg-red-500 hover:text-white transition-colors cursor-pointer"
                    title="Remove attachment"
                    aria-label={`Remove ${staged.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )
            )}

            {/* Quick "+ Add More" tile when under MAX_STAGED_FILES */}
            {stagedFiles.length < MAX_STAGED_FILES && !isSubmitting && (
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 bg-white/5 text-[#C5C0DC] hover:border-[#D9F99D]/60 hover:bg-white/10 hover:text-[#D9F99D] transition-colors cursor-pointer"
                title="Add more photos or videos"
                aria-label="Add more photos or videos"
              >
                <Plus className="h-4 w-4" />
                <span className="text-[0.5625rem] font-semibold">Add</span>
              </button>
            )}

            {uploadProgress !== null && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#D9F99D]/15 text-[#D9F99D] text-xs font-medium shrink-0">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span className="font-mono tabular-nums">Uploading {uploadProgress}%</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Searchable All-Emoji Picker Popover */}
      {showEmojiPicker && (
        <div className="absolute bottom-[68px] right-4 z-40">
          <FullEmojiCatalog
            theme="dark"
            onSelect={handleInsertEmoji}
            onClose={() => setShowEmojiPicker(false)}
          />
        </div>
      )}

      {/* Signature Dark Obsidian Pill Form */}
      <form onSubmit={handleSubmit} className="flex items-center gap-2.5">
        <div className="relative flex flex-1 items-center gap-1.5 rounded-full bg-[#272535] border border-white/8 px-2.5 py-1 transition-colors focus-within:border-white/20">
          {/* Attachment Menu Popup */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setShowAttachmentMenu((prev) => !prev)}
              disabled={disabled || isSubmitting}
              className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${
                showAttachmentMenu || stagedFiles.length > 0
                  ? 'bg-[#D9F99D]/20 text-[#D9F99D]'
                  : 'text-[#ABA6C4] hover:bg-white/10 hover:text-white'
              }`}
              title="Attach media or files"
              aria-label="Attach media or files"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            {showAttachmentMenu && (
              <div className="absolute bottom-12 left-0 z-40 w-48 rounded-2xl border border-white/12 bg-[#232132] p-1.5 shadow-2xl animate-in slide-in-from-bottom-2 duration-150">
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/10 transition-colors text-left cursor-pointer"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#D9F99D]/15 text-[#D9F99D]">
                    <ImageIcon className="h-3.5 w-3.5" />
                  </div>
                  <span>Photos & Videos</span>
                </button>

                <button
                  type="button"
                  onClick={() => docInputRef.current?.click()}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/10 transition-colors text-left cursor-pointer"
                >
                  <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#93C5FD]/15 text-[#93C5FD]">
                    <FileText className="h-3.5 w-3.5" />
                  </div>
                  <span>Document / File</span>
                </button>

                {isAudioRecordingSupported() && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachmentMenu(false);
                      setIsRecordingVoice(true);
                      onTyping?.();
                    }}
                    className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/10 transition-colors text-left cursor-pointer"
                  >
                    <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#F9A8D4]/15 text-[#F9A8D4]">
                      <Mic className="h-3.5 w-3.5" />
                    </div>
                    <span>Voice Message</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Direct One-Click Multi-Image & Multi-Video Sharing Trigger */}
          <button
            type="button"
            onClick={() => photoOnlyInputRef.current?.click()}
            disabled={disabled || isSubmitting}
            className="flex h-8 w-8 items-center justify-center rounded-full shrink-0 text-[#ABA6C4] hover:bg-white/10 hover:text-[#D9F99D] transition-colors disabled:opacity-50 cursor-pointer"
            title="Select multiple photos & videos (or drag & paste)"
            aria-label="Select multiple photos & videos"
          >
            <ImageIcon className="h-4 w-4" />
          </button>

          {/* Transparent Textarea inside dark pill */}
          <div className="relative flex-1 min-w-0 flex items-center">
            <textarea
              ref={textareaRef}
              rows={1}
              value={content}
              onChange={(e) => {
                const nextVal = e.target.value;
                setContent(nextVal);
                if (nextVal.trim().length > 0) {
                  onTyping?.();
                } else if (stagedFiles.length === 0) {
                  onStopTyping?.();
                }
              }}
              onBlur={() => {
                if (!content.trim() && stagedFiles.length === 0) {
                  onStopTyping?.();
                }
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
              disabled={disabled || isSubmitting}
              placeholder={stagedFiles.length > 0 ? 'Add a caption...' : placeholder}
              className="w-full resize-none bg-transparent py-2 px-1 text-[13px] leading-snug text-white placeholder:text-[#9893AE] focus:outline-none disabled:opacity-50"
            />
            {isNearLimit && (
              <span
                className={`ml-2 shrink-0 text-[10px] font-mono tabular-nums ${
                  isOverLimit ? 'text-red-400 font-bold' : 'text-[#9893AE]'
                }`}
              >
                {remainingChars}
              </span>
            )}
          </div>

          {/* Emoji Trigger inside pill right side (matching screenshot) */}
          <button
            type="button"
            onClick={() => setShowEmojiPicker((prev) => !prev)}
            disabled={disabled || isSubmitting}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[#ABA6C4] hover:bg-white/10 hover:text-white transition-colors shrink-0"
            title="Quick emoji"
            aria-label="Insert emoji"
          >
            <Smile className="h-4 w-4" />
          </button>
        </div>

        {/* Right Primary Action Button: Voice Mic when empty, White Paper-Plane Send when typing */}
        {!hasDraft && isAudioRecordingSupported() ? (
          <button
            type="button"
            onClick={() => {
              setIsRecordingVoice(true);
              onTyping?.();
            }}
            disabled={disabled || isSubmitting}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#272535] text-white hover:bg-[#35324B] transition-all active:scale-95 disabled:opacity-50"
            title="Record voice message"
            aria-label="Record voice message"
          >
            <Mic className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={disabled || isSubmitting || !hasDraft || isOverLimit}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-[#16151E] hover:bg-[#EAE6FF] transition-all active:scale-95 disabled:opacity-40"
            title="Send (Enter)"
            aria-label="Send message"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        )}
      </form>
    </div>
  );
}
