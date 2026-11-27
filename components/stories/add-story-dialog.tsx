'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Type,
  Image as ImageIcon,
  Film,
  UploadCloud,
  Sparkles,
  Loader2,
  Clock,
  Check,
  Volume2,
  VolumeX,
  Maximize2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  STORY_BACKGROUNDS,
  MAX_VIDEO_STORY_DURATION_SECONDS,
  getStoryBackground,
  createTextStory,
  createMediaStory,
  formatStoryDurationBadge,
} from '@/lib/services/story-service';
import { formatFileSize } from '@/lib/services/attachment-service';
import type { StoryBackgroundStyle } from '@/types/chat.types';
import type { UserProfile } from '@/types/database.types';
import { toast } from 'sonner';

interface AddStoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserProfile: UserProfile | null;
}

/**
 * Probes an uploaded video file's duration in seconds using an offscreen HTML5 <video> element.
 */
function probeVideoDurationSeconds(objectUrl: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve(30);
    }, 6000);

    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 15;
      cleanup();
      resolve(dur);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new Error('Could not read video file metadata.'));
    };
    video.src = objectUrl;
  });
}

export function AddStoryDialog({
  open,
  onOpenChange,
  currentUserProfile,
}: AddStoryDialogProps) {
  const [mode, setMode] = React.useState<'text' | 'image' | 'video'>('text');
  const [textContent, setTextContent] = React.useState('');
  const [backgroundStyle, setBackgroundStyle] =
    React.useState<StoryBackgroundStyle>('lavender-dream');
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = React.useState<string | null>(null);
  const [videoDurationSec, setVideoDurationSec] = React.useState<number>(0);
  const [isVideoMuted, setIsVideoMuted] = React.useState(false);
  const [fitContain, setFitContain] = React.useState(true);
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
    setVideoDurationSec(0);
    setIsVideoMuted(false);
    setFitContain(true);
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

  const handleSwitchMode = (nextMode: 'text' | 'image' | 'video') => {
    if (nextMode === mode) return;
    revokePreview();
    setSelectedFile(null);
    setPreviewUrl(null);
    setVideoDurationSec(0);
    setMode(nextMode);
  };

  const handlePickFile = async (file: File | null) => {
    if (!file) return;
    const mime = (file.type || '').toLowerCase();

    if (mode === 'image' || (mode !== 'video' && mime.startsWith('image/'))) {
      if (!mime.startsWith('image/')) {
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
      setMode('image');
      setSelectedFile(file);
      setPreviewUrl(nextUrl);
      setVideoDurationSec(0);
      return;
    }

    if (!mime.startsWith('video/')) {
      toast.error('Please pick a video file (MP4, WebM, MOV).');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      toast.error('Story video must be under 100 MB.');
      return;
    }

    revokePreview();
    const nextUrl = URL.createObjectURL(file);
    try {
      const durationSec = await probeVideoDurationSeconds(nextUrl);
      if (durationSec > MAX_VIDEO_STORY_DURATION_SECONDS + 0.5) {
        URL.revokeObjectURL(nextUrl);
        toast.error(
          `Video is ${formatStoryDurationBadge(durationSec)} long. Maximum story video length is 05:00 (5 minutes).`
        );
        return;
      }
      previewUrlRef.current = nextUrl;
      setMode('video');
      setSelectedFile(file);
      setPreviewUrl(nextUrl);
      setVideoDurationSec(Math.max(1, Math.round(durationSec)));
    } catch {
      URL.revokeObjectURL(nextUrl);
      toast.error('Could not load video preview. Please try an MP4 or WebM video.');
    }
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
      toast.error(
        mode === 'video'
          ? 'Select a video (up to 5 minutes) to share on your story.'
          : 'Select a photo to share on your story.'
      );
      return;
    }

    setIsPublishing(true);
    setUploadProgress(10);
    const res = await createMediaStory({
      author: currentUserProfile,
      file: selectedFile,
      mediaType: mode === 'video' ? 'video' : 'image',
      durationSeconds: mode === 'video' ? videoDurationSec || 30 : 6,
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

    toast.success(
      mode === 'video'
        ? `Your ${formatStoryDurationBadge(videoDurationSec)} video story is live for 24 hours!`
        : 'Your photo story is live for 24 hours!'
    );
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#12101F]/75 p-2.5 sm:p-4 backdrop-blur-sm"
          onClick={handleClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[95dvh] w-full max-w-[34rem] flex-col overflow-hidden rounded-3xl border border-[#E5E1F6] bg-white shadow-2xl dark:border-[#2B2840] dark:bg-[#171624]"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#F0EEF8] dark:border-[#242236]">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-to-tr from-[#6D5CE7] via-[#B47BFF] to-[#D9F99D] text-white shadow-xs">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-[0.95rem] font-bold tracking-tight text-[#1D1B2B] dark:text-white">
                    Add to Your Story
                  </h2>
                  <p className="inline-flex items-center gap-1 text-[0.6875rem] text-[#847FA0] dark:text-[#A09BB8]">
                    <Clock className="h-3 w-3" />
                    <span>24h expiry · Full-stage preview · Up to 5:00 min video</span>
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

            {/* 3-Mode Switcher: Text / Photo / Video (5:00 Max) */}
            <div className="grid grid-cols-3 gap-1.5 px-5 pt-3">
              <button
                type="button"
                onClick={() => handleSwitchMode('text')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                  mode === 'text'
                    ? 'bg-[#242136] text-white shadow-xs dark:bg-[#7A68F0]'
                    : 'bg-[#F5F4FA] text-[#6B6685] hover:bg-[#ECEAF7] dark:bg-[#201F30] dark:text-[#A4A0BC]'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                <span>Text</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('image')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                  mode === 'image'
                    ? 'bg-[#242136] text-white shadow-xs dark:bg-[#7A68F0]'
                    : 'bg-[#F5F4FA] text-[#6B6685] hover:bg-[#ECEAF7] dark:bg-[#201F30] dark:text-[#A4A0BC]'
                }`}
              >
                <ImageIcon className="h-3.5 w-3.5" />
                <span>Photo</span>
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode('video')}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-all ${
                  mode === 'video'
                    ? 'bg-[#242136] text-white shadow-xs dark:bg-[#7A68F0]'
                    : 'bg-[#F5F4FA] text-[#6B6685] hover:bg-[#ECEAF7] dark:bg-[#201F30] dark:text-[#A4A0BC]'
                }`}
              >
                <Film className="h-3.5 w-3.5" />
                <span>Video · 5m</span>
              </button>
            </div>

            {/* Maximized Preview & Editor */}
            <div className="flex-1 overflow-y-auto px-5 py-3.5 space-y-3.5">
              {mode === 'text' ? (
                <>
                  {/* Maximized Live Story Gradient Canvas */}
                  <div
                    className={`relative mx-auto flex h-[54dvh] min-h-[22rem] max-h-[32rem] w-full flex-col items-center justify-center rounded-3xl p-6 shadow-inner transition-all ${activeBg.gradientClass}`}
                  >
                    <textarea
                      value={textContent}
                      onChange={(e) => setTextContent(e.target.value.slice(0, 400))}
                      placeholder="Share a thought, update, or vibe..."
                      rows={6}
                      className="w-full resize-none bg-transparent text-center text-xl font-bold leading-snug text-white placeholder:text-white/60 focus:outline-none"
                    />
                    <span className="absolute bottom-3 right-4 text-[0.6875rem] font-mono text-white/75">
                      {textContent.length}/400
                    </span>
                  </div>

                  {/* Curated Gradient Swatches */}
                  <div>
                    <p className="mb-2 text-[0.6875rem] font-semibold uppercase tracking-wider text-[#847FA0]">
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
                    accept={mode === 'video' ? 'video/*' : 'image/*'}
                    className="hidden"
                    onChange={(e) => {
                      void handlePickFile(e.target.files?.[0] || null);
                      e.target.value = '';
                    }}
                  />

                  {previewUrl ? (
                    <div className="relative mx-auto flex h-[56dvh] min-h-[23rem] max-h-[33rem] w-full items-center justify-center overflow-hidden rounded-3xl bg-[#100F1B] shadow-md ring-1 ring-black/10">
                      {mode === 'video' ? (
                        <video
                          src={previewUrl}
                          controls
                          autoPlay
                          loop
                          playsInline
                          muted={isVideoMuted}
                          className={`h-full w-full ${
                            fitContain ? 'object-contain' : 'object-cover'
                          }`}
                        />
                      ) : (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={previewUrl}
                          alt="Story preview"
                          className={`h-full w-full ${
                            fitContain ? 'object-contain' : 'object-cover'
                          }`}
                        />
                      )}

                      {/* Top Metadata Pill (Duration / File Size) */}
                      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 text-[0.6875rem] font-semibold text-white backdrop-blur-xs">
                        {mode === 'video' ? (
                          <>
                            <Film className="h-3 w-3 text-[#D9F99D]" />
                            <span className="font-mono">
                              {formatStoryDurationBadge(videoDurationSec)} / 05:00 MAX
                            </span>
                          </>
                        ) : (
                          <>
                            <ImageIcon className="h-3 w-3 text-[#D9F99D]" />
                            <span>Photo Story</span>
                          </>
                        )}
                        {selectedFile && (
                          <span className="text-white/70 font-mono">
                            · {formatFileSize(selectedFile.size)}
                          </span>
                        )}
                      </div>

                      {/* Top-Right Controls: Fit/Fill Toggle, Mute Toggle (Video), Remove */}
                      <div className="absolute right-3 top-3 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setFitContain((prev) => !prev)}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                          title={fitContain ? 'Switch to Full Bleed Crop' : 'Switch to Max Fit View'}
                        >
                          <Maximize2 className="h-3.5 w-3.5" />
                        </button>

                        {mode === 'video' && (
                          <button
                            type="button"
                            onClick={() => setIsVideoMuted((m) => !m)}
                            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                            title={isVideoMuted ? 'Unmute preview' : 'Mute preview'}
                          >
                            {isVideoMuted ? (
                              <VolumeX className="h-3.5 w-3.5 text-amber-300" />
                            ) : (
                              <Volume2 className="h-3.5 w-3.5 text-[#D9F99D]" />
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            revokePreview();
                            setSelectedFile(null);
                            setPreviewUrl(null);
                            setVideoDurationSec(0);
                          }}
                          className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80 transition-colors"
                          title={`Choose another ${mode}`}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>

                      {caption.trim() && (
                        <div className="pointer-events-none absolute inset-x-3 bottom-11 rounded-2xl bg-black/60 px-3.5 py-2 text-center text-xs font-medium text-white backdrop-blur-xs">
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
                        void handlePickFile(e.dataTransfer.files?.[0] || null);
                      }}
                      className="mx-auto flex h-[54dvh] min-h-[21rem] max-h-[31rem] w-full cursor-pointer flex-col items-center justify-center gap-3.5 rounded-3xl border-2 border-dashed border-[#D6D0F0] bg-[#F8F7FD] p-6 text-center transition-colors hover:border-[#8C71F5] hover:bg-[#F2EEFF] dark:border-[#322E4F] dark:bg-[#1D1C2C] dark:hover:border-[#8C71F5]"
                    >
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EFEAFF] text-[#6D5CE7] dark:bg-[#2B264A] dark:text-[#D5CEFF]">
                        {mode === 'video' ? (
                          <Film className="h-7 w-7" />
                        ) : (
                          <UploadCloud className="h-7 w-7" />
                        )}
                      </div>
                      <div className="max-w-xs">
                        <p className="text-sm font-bold text-[#1D1B2B] dark:text-white">
                          {mode === 'video'
                            ? 'Choose or drop a video (up to 5:00 minutes)'
                            : 'Choose or drop a photo'}
                        </p>
                        <p className="mt-1.5 text-[0.7rem] leading-relaxed text-[#847FA0] dark:text-[#9D98B5]">
                          {mode === 'video'
                            ? 'Full-length 5:00 minute (300s) story preview & playback · MP4, WebM, MOV up to 100 MB'
                            : 'Maximized full-canvas story preview · JPG, PNG, WebP, GIF up to 15 MB'}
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
                      <div className="flex justify-between text-[0.6875rem] font-medium text-[#7A7594]">
                        <span>
                          Uploading {mode === 'video' ? 'video' : 'photo'} story...
                        </span>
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
                    <span>
                      {mode === 'video' && videoDurationSec > 0
                        ? `Share Video (${formatStoryDurationBadge(videoDurationSec)})`
                        : 'Share 24h Story'}
                    </span>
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
