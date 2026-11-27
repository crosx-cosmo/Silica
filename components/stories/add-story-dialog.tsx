'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Type,
  Image as ImageIcon,
  UploadCloud,
  Sparkles,
  Loader2,
  Clock,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  STORY_BACKGROUNDS,
  getStoryBackground,
  createTextStory,
  createImageStory,
} from '@/lib/services/story-service';
import type { StoryBackgroundStyle } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

interface AddStoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserProfile: UserProfile | null;
}

export function AddStoryDialog({
  open,
  onOpenChange,
  currentUserProfile,
}: AddStoryDialogProps) {
  const [mode, setMode] = React.useState<'text' | 'image'>('text');
  const [textContent, setTextContent] = React.useState('');
  const [backgroundStyle, setBackgroundStyle] =
    React.useState<StoryBackgroundStyle>('lavender-dream');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [caption, setCaption] = React.useState('');
  const [uploadProgress, setUploadProgress] = React.useState(0);
  const [isPublishing, setIsPublishing] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const previewUrlRef = React.useRef<string | null>(null);

  const revokePreview = React.useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  }, []);

  React.useEffect(() => {
    return () => {
      revokePreview();
    };
  }, [revokePreview]);

  const resetForm = React.useCallback(() => {
    revokePreview();
    setMode('text');
    setTextContent('');
    setBackgroundStyle('lavender-dream');
    setSelectedFile(null);
    setPreviewUrl(null);
    setCaption('');
    setUploadProgress(0);
  }, [revokePreview]);

  const handleClose = React.useCallback(() => {
    if (isPublishing) return;
    resetForm();
    onOpenChange(false);
  }, [isPublishing, resetForm, onOpenChange]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleClose]);

  const handlePickFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please pick an image file (JPG, PNG, WebP, or GIF).');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      toast.error('Story photo must be under 15 MB.');
      return;
    }
    revokePreview();
    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;
    setSelectedFile(file);
    setPreviewUrl(nextUrl);
  };

  const handlePublish = async () => {
    if (!currentUserProfile) {
      toast.error('Please sign in to post a story.');
      return;
    }

    if (mode === 'text') {
      if (!textContent.trim()) {
        toast.error('Write a short message for your text story.');
        return;
      }
      setIsPublishing(true);
      const res = await createTextStory({
        author: currentUserProfile,
        textContent,
        backgroundStyle,
      });
      setIsPublishing(false);

      if (res.error) {
        toast.error(res.error);
        return;
      }

      toast.success('Your 24-hour story is live!');
      resetForm();
      onOpenChange(false);
      return;
    }

    if (!selectedFile) {
      toast.error('Select a photo to share on your story.');
      return;
    }

    setIsPublishing(true);
    setUploadProgress(10);
    const res = await createImageStory({
      author: currentUserProfile,
      file: selectedFile,
      caption,
      backgroundStyle: 'obsidian-plum',
      onProgress: (pct) => setUploadProgress(pct),
    });
    setIsPublishing(false);

    if (res.error) {
      setUploadProgress(0);
      toast.error(res.error);
      return;
    }

    toast.success('Your photo story is live for 24 hours!');
    resetForm();
    onOpenChange(false);
  };

  const activeBg = getStoryBackground(backgroundStyle);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12101F]/70 p-4 backdrop-blur-sm"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-[#E5E1F6] bg-white shadow-2xl dark:border-[#2B2840] dark:bg-[#171624]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#F0EEF8] dark:border-[#242236]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#6D5CE7] via-[#B47BFF] to-[#D9F99D] text-white shadow-xs">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[15px] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
                    Add to Your Story
                  </h2>
                  <p className="inline-flex items-center gap-1 text-[11px] text-[#847FA0] dark:text-[#A09BB8]">
                    <Clock className="h-3 w-3" />
                    <span>Disappears automatically after 24 hours</span>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F2FC] text-[#5C567A] hover:bg-[#EAE5FA] dark:bg-[#242236] dark:text-[#D5D0EC] dark:hover:bg-[#312D4A] transition-colors"
                aria-label="Close add story dialog"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 px-5 pt-3.5">
              <button
                type="button"
                onClick={() => setMode('text')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-all ${
                  mode === 'text'
                    ? 'bg-[#242136] text-white shadow-xs dark:bg-[#7A68F0]'
                    : 'bg-[#F5F4FA] text-[#6B6685] hover:bg-[#ECEAF7] dark:bg-[#201F30] dark:text-[#A4A0BC]'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                <span>Text Story</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('image')}
                className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition-all ${
                  mode === 'image'
                    ? 'bg-[#242136] text-white shadow-xs dark:bg-[#7A68F0]'
                    : 'bg-[#F5F4FA] text-[#6B6685] hover:bg-[#ECEAF7] dark:bg-[#201F30] dark:text-[#A4A0BC]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Photo Story</span>
              </button>
            </div>

            {/* Preview & Editor */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {mode === 'text' ? (
                <>
                  {/* Live 9:16-proportioned Gradient Canvas */}
                  <div
                    className={`relative mx-auto flex aspect-[4/5] max-h-[300px] w-full flex-col items-center justify-center rounded-3xl p-6 shadow-inner transition-all ${activeBg.gradientClass}`}
                  >
                    <textarea
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value.slice(0, 400))}
                      placeholder="Share a thought, update, or vibe..."
                      rows={5}
                      className="w-full resize-none bg-transparent text-center text-lg font-bold leading-snug text-white placeholder:text-white/60 focus:outline-none"
                    />
                    <span className="absolute bottom-3 right-4 text-[10px] font-mono text-white/70">
                      {textContent.length}/400
                    </span>
                  </div>

                  {/* Curated Gradient Swatches */}
                  <div>
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#847FA0]">
                      Backdrop Theme
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      {STORY_BACKGROUNDS.map((bg) => {
                        const selected = bg.id === backgroundStyle;
                        return (
                          <button
                            key={bg.id}
                            type="button"
                            onClick={() => setBackgroundStyle(bg.id)}
                            title={bg.label}
                            className={`relative flex h-10 flex-1 items-center justify-center rounded-xl transition-transform hover:scale-105 ${bg.swatchClass} ${
                              selected
                                ? 'ring-2 ring-[#242136] ring-offset-2 dark:ring-white dark:ring-offset-[#171624]'
                                : 'opacity-85 hover:opacity-100'
                            }`}
                            aria-label={bg.label}
                          >
                            {selected && <Check className="h-4 w-4 text-white drop-shadow" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handlePickFile(e.target.files?.[0] || null)}
                  />

                  {previewUrl ? (
                    <div className="relative mx-auto aspect-[4/5] max-h-[300px] w-full overflow-hidden rounded-3xl bg-[#161524] shadow-md">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Story preview"
                        className="h-full w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFile(null);
                          setPreviewUrl(null);
                        }}
                        className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full bg-black/55 text-white hover:bg-black/75 transition-colors"
                        title="Choose another photo"
                      >
                        <X className="h-4 w-4" />
                      </button>
                      {caption.trim() && (
                        <div className="absolute inset-x-3 bottom-3 rounded-2xl bg-black/55 px-3.5 py-2 text-center text-xs font-medium text-white backdrop-blur-xs">
                          {caption}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => fileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          fileInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        handlePickFile(e.dataTransfer.files?.[0] || null);
                      }}
                      className="mx-auto flex aspect-[4/5] max-h-[280px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-[#D6D0F0] bg-[#F8F7FD] p-6 text-center transition-colors hover:border-[#8C71F5] hover:bg-[#F2EEFF] dark:border-[#322E4F] dark:bg-[#1D1C2C] dark:hover:border-[#8C71F5]"
                    >
                      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EFEAFF] text-[#6D5CE7] dark:bg-[#2B264A] dark:text-[#D5CEFF]">
                        <UploadCloud className="h-6 w-6" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-[#1D1B2B] dark:text-white">
                          Choose or drop a photo
                        </p>
                        <p className="mt-1 text-[11px] text-[#847FA0] dark:text-[#9D98B5]">
                          Stored privately in Cloudflare R2 · JPG, PNG, WebP up to 15 MB
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Optional Caption */}
                  <input
                    type="text"
                    maxLength={400}
                    value={caption}
                    onChange={(e) => setCaption(e.target.value)}
                    placeholder="Add an optional caption..."
                    className="h-10 w-full rounded-xl border border-[#E4E0F5] bg-[#F8F7FD] px-3.5 text-xs text-[#1D1B2B] placeholder:text-[#9C97B2] focus:border-[#7B68EE] focus:bg-white focus:outline-none dark:border-[#2E2A45] dark:bg-[#1E1D2D] dark:text-white"
                  />

                  {isPublishing && uploadProgress > 0 && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[10.5px] font-medium text-[#7A7594]">
                        <span>Uploading to Cloudflare R2...</span>
                        <span className="font-mono tabular-nums">{uploadProgress}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#EAE7F8] dark:bg-[#28253E]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#6D5CE7] to-[#A3E635] transition-all duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-end gap-2 border-t border-[#F0EEF8] bg-[#FAF9FF] px-5 py-3.5 dark:border-[#242236] dark:bg-[#141320]">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleClose}
                disabled={isPublishing}
                className="h-9 rounded-xl text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePublish}
                disabled={
                  isPublishing ||
                  (mode === 'text' ? !textContent.trim() : !selectedFile)
                }
                className="h-9 rounded-xl px-5 text-xs gap-1.5 bg-[#242136] text-white hover:bg-[#353050] dark:bg-[#7A68F0] dark:hover:bg-[#6A57E6]"
              >
                {isPublishing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Sharing...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5 text-[#D9F99D]" />
                    <span>Share 24h Story</span>
                  </>
                )}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
