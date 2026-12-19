'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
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
  Music,
  Plus,
  Eye,
  Clock,
  BellOff,
} from 'lucide-react';
import {
  validateAttachmentFile,
  uploadAttachmentToStorage,
  formatFileSize,
  isAudioRecordingSupported,
} from '@/lib/services/attachment-service';
import { playMessageSentSfx } from '@/lib/services/sound-fx';
import { toast } from 'sonner';

const VoiceRecorder = dynamic(
  () => import('@/components/chat/media/voice-recorder').then((m) => m.VoiceRecorder),
  { ssr: false }
);
const FullEmojiCatalog = dynamic(
  () => import('@/components/chat/emoji-reaction-picker').then((m) => m.FullEmojiCatalog),
  { ssr: false }
);

export interface MessageComposerHandle {
  stageFiles: (files: File[]) => void;
}

interface MessageComposerProps {
  conversationId: string;
  onSendMessage: (
    content?: string | null,
    replyToMessageId?: string | null,
    attachments?: NewAttachmentPayload[],
    options?: { viewOnce?: boolean; isSilent?: boolean }
  ) => Promise<{ success: boolean; error?: string }>;
  onScheduleMessage?: (params: {
    content: string;
    replyToMessageId?: string | null;
    sendAt: number;
    isSilent: boolean;
  }) => void;
  scheduledCount?: number;
  onCancelScheduled?: (id: string) => void;
  scheduledItems?: Array<{ id: string; content: string; sendAt: number; isSilent: boolean }>;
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
  onScheduleMessage,
  scheduledCount = 0,
  onCancelScheduled,
  scheduledItems = [],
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
  const [showSchedulePopover, setShowSchedulePopover] = React.useState(false);
  const [viewOnceEnabled, setViewOnceEnabled] = React.useState(false);
  const [silentModeEnabled, setSilentModeEnabled] = React.useState(false);
  const [customScheduleTime, setCustomScheduleTime] = React.useState('');
  const [isRecordingVoice, setIsRecordingVoice] = React.useState(false);
  const [uploadError, setUploadError] = React.useState<string | null>(null);

  const baseId = React.useId();
  const photoOnlyInputId = `${baseId}-photo-only-input`;
  const imageInputId = `${baseId}-media-input`;
  const audioInputId = `${baseId}-audio-input`;
  const docInputId = `${baseId}-doc-input`;

  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const photoOnlyInputRef = React.useRef<HTMLInputElement>(null);
  const imageInputRef = React.useRef<HTMLInputElement>(null);
  const audioInputRef = React.useRef<HTMLInputElement>(null);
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
    setShowAttachmentMenu(false);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const clipboardFiles = Array.from(e.clipboardData?.files || []);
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
        playMessageSentSfx();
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
      const sendSilent = silentModeEnabled;
      if (!sendSilent) playMessageSentSfx();
      setContent('');
      setUploadError(null);
      setSilentModeEnabled(false);
      onStopTyping?.();
      if (textareaRef.current) {
        textareaRef.current.style.height = '36px';
        textareaRef.current.focus();
      }
      void onSendMessage(trimmed, replyTargetId, undefined, { isSilent: sendSilent }).then((res) => {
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

      const sendOptions = {
        viewOnce: viewOnceEnabled,
        isSilent: silentModeEnabled,
      };
      setViewOnceEnabled(false);
      setSilentModeEnabled(false);

      let finalResult: { success: boolean; error?: string } = { success: true };
      if (batches.length <= 1) {
        finalResult = await onSendMessage(
          trimmed || null,
          replyTargetId,
          batches[0],
          sendOptions
        );
      } else {
        for (let bIdx = 0; bIdx < batches.length; bIdx++) {
          const isFirstBatch = bIdx === 0;
          const res = await onSendMessage(
            isFirstBatch ? trimmed || null : null,
            isFirstBatch ? replyTargetId : null,
            batches[bIdx],
            sendOptions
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
      <div className="bg-white/75 dark:bg-slate-900/85 reading:bg-[#F4EEDD]/90 backdrop-blur-md px-3.5 py-2.5 border-t border-slate-200/80 dark:border-slate-800">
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
    <div className="relative z-30 w-full max-w-full bg-white/75 dark:bg-slate-900/85 reading:bg-[#F4EEDD]/92 backdrop-blur-md px-2.5 sm:px-3.5 py-2 sm:py-2.5 border-t border-slate-200/80 dark:border-slate-800">
      {/* Accessible sr-only File Inputs linked via native <label htmlFor> triggers */}
      <input
        id={photoOnlyInputId}
        ref={photoOnlyInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        disabled={disabled || isSubmitting}
        className="sr-only"
        onChange={handleFileSelection}
      />
      <input
        id={imageInputId}
        ref={imageInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        disabled={disabled || isSubmitting}
        className="sr-only"
        onChange={handleFileSelection}
      />
      <input
        id={audioInputId}
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus"
        multiple
        disabled={disabled || isSubmitting}
        className="sr-only"
        onChange={handleFileSelection}
      />
      <input
        id={docInputId}
        ref={docInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.rar,.7z,.tar,.gz,.txt,.csv,.json,.md,.xml,application/*,text/*,image/*,video/*,audio/*,*/*"
        multiple
        disabled={disabled || isSubmitting}
        className="sr-only"
        onChange={handleFileSelection}
      />

      {/* Upload Error Banner */}
      {uploadError && (
        <div className="mb-2.5 flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/15 px-3 py-1.5 text-xs text-red-700 dark:text-red-200 animate-in fade-in">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-500 dark:text-red-400" />
            <span className="truncate">{uploadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setUploadError(null)}
            className="ml-2 rounded-md p-1 text-red-600 dark:text-red-300 hover:bg-red-500/20"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Reply Preview Banner */}
      {replyingTo && (
        <div className="mb-2.5 flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white/90 dark:bg-slate-800/90 px-3.5 py-2 shadow-xs animate-in fade-in duration-150">
          <div className="min-w-0 text-left">
            <div className="flex items-center gap-1.5 text-[0.6875rem] font-semibold text-violet-600 dark:text-[#D9F99D]">
              <CornerDownRight className="h-3 w-3" />
              <span>
                Replying to{' '}
                {replyingTo.sender_profile?.display_name || 'Protected User'}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 truncate">
              {replyingTo.deleted_at
                ? 'This message was deleted'
                : replyingTo.content || '[Protected attachment]'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="ml-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-white"
            title="Cancel reply (Esc)"
            aria-label="Cancel reply"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Staged Attachments Preview Bar (Multiple Images, Videos & Files) */}
      {stagedFiles.length > 0 && (
        <div className="mb-2.5 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white/90 dark:bg-slate-800/90 px-2.5 py-2 shadow-xs">
          <div className="mb-1.5 flex items-center justify-between text-[0.6875rem] text-slate-600 dark:text-slate-300">
            <span className="font-semibold">
              {stagedFiles.length} {stagedFiles.length === 1 ? 'item' : 'items'} ready to send
            </span>
            {stagedFiles.length > 1 && !isSubmitting && (
              <button
                type="button"
                onClick={handleClearAllStagedFiles}
                className="text-[0.6875rem] font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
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
                  className="relative group shrink-0 overflow-hidden rounded-xl border border-violet-500/40 bg-slate-900 shadow-sm"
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
                  className="relative group shrink-0 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shadow-sm"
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
                  className="relative group shrink-0 flex items-center gap-2 p-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white max-w-[13.125rem]"
                >
                  <div className="h-10 w-10 rounded-lg bg-violet-100 dark:bg-violet-500/20 flex items-center justify-center shrink-0">
                    {staged.type === 'audio' ? (
                      <Music className="h-4 w-4 text-violet-600 dark:text-violet-300" />
                    ) : (
                      <FileIcon className="h-4 w-4 text-violet-600 dark:text-violet-300" />
                    )}
                  </div>

                  <div className="flex flex-col min-w-0 pr-5">
                    <span className="font-medium text-[0.6875rem] truncate" title={staged.name}>
                      {staged.name}
                    </span>
                    <span className="text-[0.625rem] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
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
              <label
                htmlFor={docInputId}
                className="flex h-16 w-14 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-800/50 text-slate-500 dark:text-slate-300 hover:border-violet-500 hover:text-violet-600 dark:hover:text-[#D9F99D] transition-colors cursor-pointer select-none"
                title="Add more files, photos, or videos"
                aria-label="Add more files, photos, or videos"
              >
                <Plus className="h-4 w-4" />
                <span className="text-[0.5625rem] font-semibold">Add</span>
              </label>
            )}

            {uploadProgress !== null && (
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-violet-100 text-violet-700 dark:bg-[#D9F99D]/15 dark:text-[#D9F99D] text-xs font-medium shrink-0">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span className="font-mono tabular-nums">Uploading {uploadProgress}%</span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Searchable All-Emoji Picker Popover */}
      {showEmojiPicker && (
        <div className="absolute bottom-[4.25rem] right-2 sm:right-4 z-40 max-w-[calc(100vw-1rem)]">
          <FullEmojiCatalog
            theme="auto"
            onSelect={handleInsertEmoji}
            onClose={() => setShowEmojiPicker(false)}
          />
        </div>
      )}

      {/* Frosted Glass Message Composer Bar */}
      <form onSubmit={handleSubmit} className="flex w-full min-w-0 items-center gap-2 sm:gap-2.5">
        <div className="relative flex flex-1 min-w-0 items-center gap-1 sm:gap-1.5 bg-white/85 dark:bg-slate-900/85 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-lg rounded-full px-2.5 sm:px-4 py-1.5 transition-colors focus-within:border-violet-500/60 dark:focus-within:border-violet-400/60">
          {/* Attachment Menu Popup */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setShowAttachmentMenu((prev) => !prev)}
              disabled={disabled || isSubmitting}
              className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 transition-colors cursor-pointer ${
                showAttachmentMenu || stagedFiles.length > 0
                  ? 'bg-violet-100 text-violet-700 dark:bg-[#D9F99D]/20 dark:text-[#D9F99D]'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
              title="Attach media or files"
              aria-label="Attach media or files"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            {showAttachmentMenu && (
              <div className="absolute bottom-12 left-0 z-50 w-52 rounded-2xl border border-[#E4DFF6] bg-white/98 text-[#1D1B2B] dark:border-[#2E294A] dark:bg-[#171625]/98 dark:text-white reading:border-[#DECBB0] reading:bg-[#FBF6EC]/98 reading:text-[#3A2814] backdrop-blur-xl p-1.5 shadow-2xl animate-in slide-in-from-bottom-2 duration-150">
                <div className="px-2.5 py-1 text-[0.625rem] font-bold uppercase tracking-wider text-[#7A7596] dark:text-[#9892B3] reading:text-[#84694D]">
                  Share Attachment
                </div>

                <label
                  htmlFor={imageInputId}
                  onClick={() => {
                    setTimeout(() => setShowAttachmentMenu(false), 80);
                  }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-[#1D1B2B] dark:text-white reading:text-[#3A2814] hover:bg-[#F4F1FF] dark:hover:bg-[#242038] reading:hover:bg-[#F2E5D0] transition-colors text-left cursor-pointer select-none"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-[#D9F99D]">
                    <ImageIcon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-tight">Photos &amp; Videos</div>
                    <div className="text-[0.625rem] text-[#807A9C] dark:text-[#9A94B6] reading:text-[#866A4E] truncate">
                      JPG, PNG, WebP, GIF, MP4
                    </div>
                  </div>
                </label>

                <label
                  htmlFor={docInputId}
                  onClick={() => {
                    setTimeout(() => setShowAttachmentMenu(false), 80);
                  }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-[#1D1B2B] dark:text-white reading:text-[#3A2814] hover:bg-[#F4F1FF] dark:hover:bg-[#242038] reading:hover:bg-[#F2E5D0] transition-colors text-left cursor-pointer select-none"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-blue-600 dark:text-[#93C5FD]">
                    <FileText className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-tight">Document / File</div>
                    <div className="text-[0.625rem] text-[#807A9C] dark:text-[#9A94B6] reading:text-[#866A4E] truncate">
                      PDF, Office, ZIP, TXT, Any File
                    </div>
                  </div>
                </label>

                <label
                  htmlFor={audioInputId}
                  onClick={() => {
                    setTimeout(() => setShowAttachmentMenu(false), 80);
                  }}
                  className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-[#1D1B2B] dark:text-white reading:text-[#3A2814] hover:bg-[#F4F1FF] dark:hover:bg-[#242038] reading:hover:bg-[#F2E5D0] transition-colors text-left cursor-pointer select-none"
                >
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-[#C4B5FD]">
                    <Music className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold leading-tight">Audio &amp; Music</div>
                    <div className="text-[0.625rem] text-[#807A9C] dark:text-[#9A94B6] reading:text-[#866A4E] truncate">
                      MP3, WAV, M4A, OGG, FLAC
                    </div>
                  </div>
                </label>

                {isAudioRecordingSupported() && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAttachmentMenu(false);
                      setIsRecordingVoice(true);
                      onTyping?.();
                    }}
                    className="flex items-center gap-2.5 w-full px-3 py-2 rounded-xl text-xs font-medium text-[#1D1B2B] dark:text-white reading:text-[#3A2814] hover:bg-[#F4F1FF] dark:hover:bg-[#242038] reading:hover:bg-[#F2E5D0] transition-colors text-left cursor-pointer select-none"
                  >
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-pink-500/15 text-pink-600 dark:text-[#F9A8D4]">
                      <Mic className="h-3.5 w-3.5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold leading-tight">Voice Message</div>
                      <div className="text-[0.625rem] text-[#807A9C] dark:text-[#9A94B6] reading:text-[#866A4E] truncate">
                        Record studio audio clip
                      </div>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Direct One-Click Multi-Image & Multi-Video Sharing Trigger */}
          <label
            htmlFor={ disabled || isSubmitting ? undefined : photoOnlyInputId }
            className={`flex h-8 w-8 items-center justify-center rounded-full shrink-0 text-slate-500 hover:bg-slate-100 hover:text-violet-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-[#D9F99D] transition-colors select-none ${
              disabled || isSubmitting ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
            }`}
            title="Select multiple photos & videos (or drag & paste)"
            aria-label="Select multiple photos & videos"
          >
            <ImageIcon className="h-4 w-4" />
          </label>

          {/* Clean Readable Textarea inside Frosted Glass Pill */}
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
              className="w-full resize-none bg-transparent py-1.5 px-1 text-[0.8125rem] leading-snug text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none disabled:opacity-50"
            />
            {isNearLimit && (
              <span
                className={`ml-2 shrink-0 text-[0.625rem] font-mono tabular-nums ${
                  isOverLimit ? 'text-red-500 font-bold' : 'text-slate-400'
                }`}
              >
                {remainingChars}
              </span>
            )}
          </div>

          {/* View Once toggle — visible when media files are staged */}
          {stagedFiles.length > 0 && (
            <button
              type="button"
              onClick={() => setViewOnceEnabled((prev) => !prev)}
              disabled={disabled || isSubmitting}
              className={`flex h-7 items-center gap-1 rounded-full px-2 text-[0.65rem] font-bold shrink-0 transition-colors cursor-pointer ${
                viewOnceEnabled
                  ? 'bg-amber-500/20 text-amber-700 ring-1 ring-amber-500/40 dark:bg-amber-400/20 dark:text-amber-300'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
              title="Toggle One-Time View (View Once media)"
              aria-label="Toggle View Once media"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>1×</span>
            </button>
          )}

          {/* Silent / Schedule Popover Trigger */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowSchedulePopover((prev) => !prev)}
              disabled={disabled || isSubmitting}
              className={`relative flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
                showSchedulePopover || silentModeEnabled || scheduledCount > 0
                  ? 'bg-violet-100 text-violet-700 dark:bg-[#D9F99D]/20 dark:text-[#D9F99D]'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
              }`}
              title="Schedule message or send silently"
              aria-label="Schedule or send silently"
            >
              {silentModeEnabled ? (
                <BellOff className="h-4 w-4" />
              ) : (
                <Clock className="h-4 w-4" />
              )}
              {scheduledCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-violet-600 px-1 text-[0.55rem] font-bold text-white dark:bg-[#D9F99D] dark:text-[#14141F]">
                  {scheduledCount}
                </span>
              )}
            </button>

            {showSchedulePopover && (
              <div className="absolute bottom-12 right-0 z-50 w-64 rounded-2xl border border-[#E4DFF6] bg-white/98 p-2.5 text-[#1D1B2B] shadow-2xl backdrop-blur-xl dark:border-[#2E294A] dark:bg-[#171625]/98 dark:text-white space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[0.65rem] font-bold uppercase tracking-wider text-[#6D5CE7] dark:text-[#D9F99D]">
                    Schedule &amp; Silent Send
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowSchedulePopover(false)}
                    className="rounded-md p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <label className="flex items-center justify-between gap-2 rounded-xl bg-slate-100/80 px-2.5 py-1.5 text-[0.7rem] dark:bg-white/5 cursor-pointer">
                  <span className="flex items-center gap-1.5 font-medium">
                    <BellOff className="h-3.5 w-3.5 text-violet-500 dark:text-[#D9F99D]" />
                    <span>Send Silently (no chime)</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={silentModeEnabled}
                    onChange={(e) => setSilentModeEnabled(e.target.checked)}
                    className="h-3.5 w-3.5 accent-violet-600 dark:accent-[#D9F99D]"
                  />
                </label>

                {onScheduleMessage && (
                  <div className="space-y-1.5 pt-1 border-t border-slate-200/70 dark:border-white/10">
                    <p className="text-[0.625rem] text-slate-500 dark:text-slate-400">
                      Type a message first, then pick when to send:
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      {[
                        { label: 'In 5 min', ms: 5 * 60_000 },
                        { label: 'In 30 min', ms: 30 * 60_000 },
                        { label: 'In 1 hour', ms: 60 * 60_000 },
                        { label: 'In 8 hours', ms: 8 * 60 * 60_000 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          disabled={!content.trim() || stagedFiles.length > 0}
                          onClick={() => {
                            const txt = content.trim();
                            if (!txt) return;
                            onScheduleMessage({
                              content: txt,
                              replyToMessageId: replyingTo?.id || null,
                              sendAt: Date.now() + preset.ms,
                              isSilent: silentModeEnabled,
                            });
                            setContent('');
                            setShowSchedulePopover(false);
                            onStopTyping?.();
                            toast.success(`Scheduled (${preset.label})${silentModeEnabled ? ' · silent' : ''}`);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[0.65rem] font-semibold hover:border-violet-400 hover:bg-violet-50 disabled:opacity-40 dark:border-white/10 dark:bg-white/5 dark:hover:border-[#D9F99D]/50 cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1 pt-0.5">
                      <input
                        type="datetime-local"
                        value={customScheduleTime}
                        onChange={(e) => setCustomScheduleTime(e.target.value)}
                        className="h-7 flex-1 min-w-0 rounded-lg border border-slate-200 bg-white px-1.5 text-[0.625rem] dark:border-white/15 dark:bg-white/5"
                      />
                      <button
                        type="button"
                        disabled={!content.trim() || !customScheduleTime || stagedFiles.length > 0}
                        onClick={() => {
                          const txt = content.trim();
                          const targetMs = new Date(customScheduleTime).getTime();
                          if (!txt || Number.isNaN(targetMs) || targetMs <= Date.now()) {
                            toast.error('Choose a valid future date & time.');
                            return;
                          }
                          onScheduleMessage({
                            content: txt,
                            replyToMessageId: replyingTo?.id || null,
                            sendAt: targetMs,
                            isSilent: silentModeEnabled,
                          });
                          setContent('');
                          setCustomScheduleTime('');
                          setShowSchedulePopover(false);
                          onStopTyping?.();
                          toast.success('Message scheduled!');
                        }}
                        className="h-7 shrink-0 rounded-lg bg-violet-600 px-2 text-[0.65rem] font-bold text-white disabled:opacity-40 dark:bg-[#D9F99D] dark:text-[#14141F] cursor-pointer"
                      >
                        Set
                      </button>
                    </div>
                  </div>
                )}

                {scheduledItems.length > 0 && onCancelScheduled && (
                  <div className="space-y-1 pt-1.5 border-t border-slate-200/70 dark:border-white/10 max-h-28 overflow-y-auto">
                    <p className="text-[0.6rem] font-bold uppercase tracking-wider text-slate-400">
                      Pending ({scheduledItems.length})
                    </p>
                    {scheduledItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-1.5 rounded-lg bg-slate-100/80 px-2 py-1 text-[0.625rem] dark:bg-white/5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{item.content}</p>
                          <p className="text-[0.58rem] text-slate-500">
                            {new Date(item.sendAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            {item.isSilent ? ' · silent' : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onCancelScheduled(item.id)}
                          className="shrink-0 rounded p-0.5 text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                          title="Cancel scheduled message"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Emoji Trigger inside pill right side */}
          <button
            type="button"
            onClick={() => setShowEmojiPicker((prev) => !prev)}
            disabled={disabled || isSubmitting}
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white transition-colors shrink-0 cursor-pointer"
            title="Quick emoji"
            aria-label="Insert emoji"
          >
            <Smile className="h-4 w-4" />
          </button>
        </div>

        {/* Right Primary Action Button: Voice Mic when empty, Gradient Violet Send when typing */}
        {!hasDraft && isAudioRecordingSupported() ? (
          <button
            type="button"
            onClick={() => {
              setIsRecordingVoice(true);
              onTyping?.();
            }}
            disabled={disabled || isSubmitting}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-800 text-slate-700 dark:text-white shadow-md hover:bg-violet-50 dark:hover:bg-slate-700 transition-all active:scale-95 disabled:opacity-50 cursor-pointer"
            title="Record voice message"
            aria-label="Record voice message"
          >
            <Mic className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={disabled || isSubmitting || !hasDraft || isOverLimit}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-violet-600 to-indigo-600 text-white shadow-md hover:opacity-95 transition-all active:scale-95 disabled:opacity-40 cursor-pointer"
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
