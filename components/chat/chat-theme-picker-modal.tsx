'use client';

import * as React from 'react';
import {
  Upload,
  Sparkles,
  Check,
  RotateCcw,
  Image as ImageIcon,
  Sliders,
  Loader2,
  X,
  Globe,
  MessageSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  CHAT_THEME_PRESETS,
  useConversationChatTheme,
  saveChatThemeConfig,
  resetChatThemeConfig,
  type ChatThemePresetId,
} from '@/lib/services/chat-theme-service';
import { compressChatThemeWallpaperFile } from '@/lib/utils/image-compressor';

interface ChatThemePickerModalProps {
  open: boolean;
  onClose: () => void;
  conversationId: string;
  conversationTitle?: string;
}

export function ChatThemePickerModal({
  open,
  onClose,
  conversationId,
  conversationTitle,
}: ChatThemePickerModalProps) {
  const activeTheme = useConversationChatTheme(conversationId);

  if (!open) return null;

  return (
    <ChatThemePickerContent
      key={`${conversationId}_${activeTheme.updatedAt}`}
      activeTheme={activeTheme}
      onClose={onClose}
      conversationId={conversationId}
      conversationTitle={conversationTitle}
    />
  );
}

function ChatThemePickerContent({
  activeTheme,
  onClose,
  conversationId,
  conversationTitle,
}: {
  activeTheme: ReturnType<typeof useConversationChatTheme>;
  onClose: () => void;
  conversationId: string;
  conversationTitle?: string;
}) {
  const [presetId, setPresetId] = React.useState<ChatThemePresetId>(activeTheme.presetId);
  const [customImageUrl, setCustomImageUrl] = React.useState<string | null>(
    activeTheme.customImageUrl
  );
  const [overlayOpacity, setOverlayOpacity] = React.useState<number>(
    activeTheme.overlayOpacity
  );
  const [enableBlur, setEnableBlur] = React.useState<boolean>(activeTheme.enableBlur);
  const [applyGlobally, setApplyGlobally] = React.useState<boolean>(true);
  const [isUploading, setIsUploading] = React.useState<boolean>(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const handleDeviceFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const compressedDataUrl = await compressChatThemeWallpaperFile(file);
      setCustomImageUrl(compressedDataUrl);
      setPresetId('custom-upload');
      toast.success('Wallpaper uploaded from device!');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to process image.';
      toast.error(msg);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleApplyTheme = () => {
    const res = saveChatThemeConfig(
      {
        presetId,
        customImageUrl: presetId === 'custom-upload' ? customImageUrl : null,
        overlayOpacity,
        enableBlur,
      },
      {
        conversationId,
        applyGlobally,
      }
    );

    if (res.success) {
      toast.success(
        applyGlobally
          ? 'Chat theme applied to all conversations!'
          : `Chat theme applied to ${conversationTitle || 'this conversation'}!`
      );
      onClose();
    } else {
      toast.error(res.error || 'Could not save chat theme.');
    }
  };

  const handleReset = () => {
    resetChatThemeConfig(conversationId, true);
    setPresetId('default');
    setCustomImageUrl(null);
    setOverlayOpacity(0.42);
    setEnableBlur(false);
    toast.info('Chat theme reset to default.');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg overflow-hidden rounded-3xl border border-[#E5E1F5] bg-white shadow-2xl dark:border-[#2A2740] dark:bg-[#151421]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#ECE9F8] px-5 py-4 dark:border-[#252338]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#A855F7]/15 text-[#A855F7] dark:bg-[#A855F7]/20 dark:text-[#D8B4FE]">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#1D1B2B] dark:text-[#F4F3FA]">
                Custom Chat Theme &amp; Wallpaper
              </h3>
              <p className="text-[0.6875rem] text-[#8E89A8] dark:text-[#8E88AC]">
                Upload a custom background from your device or choose a luxury theme
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[#8E89A8] hover:bg-[#F3F0FF] hover:text-[#232133] dark:hover:bg-[#242136] dark:hover:text-white"
            aria-label="Close theme customizer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[75dvh] space-y-5 overflow-y-auto p-5">
          {/* Upload Wallpaper From Device Card */}
          <div className="rounded-2xl border border-dashed border-[#C4B5FD] bg-[#F8F6FF] p-4 dark:border-[#4C3B8B] dark:bg-[#1D1930]/70">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#A855F7] text-white shadow-[0_0_15px_rgba(168,85,247,0.45)]">
                  {isUploading ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    <ImageIcon className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-[#1D1B2B] dark:text-[#F4F3FA]">
                    Upload Wallpaper from Device
                  </p>
                  <p className="text-[0.6875rem] text-[#6E698A] dark:text-[#A39EC2]">
                    Supports JPG, PNG, WebP • Auto-optimized for instant rendering
                  </p>
                </div>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleDeviceFileSelect}
                className="hidden"
              />

              <Button
                type="button"
                size="sm"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploading}
                className="shrink-0 gap-1.5 bg-[#A855F7] text-white hover:bg-[#9333EA] text-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{customImageUrl ? 'Change Image' : 'Choose Image'}</span>
              </Button>
            </div>

            {/* Live Preview of Uploaded Device Wallpaper */}
            {customImageUrl && (
              <div className="mt-3.5">
                <div
                  onClick={() => setPresetId('custom-upload')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setPresetId('custom-upload');
                    }
                  }}
                  className={`relative h-32 w-full cursor-pointer overflow-hidden rounded-xl border-2 transition-all ${
                    presetId === 'custom-upload'
                      ? 'border-[#A855F7] ring-2 ring-[#A855F7]/30'
                      : 'border-transparent opacity-80 hover:opacity-100'
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={customImageUrl}
                    alt="Uploaded Custom Wallpaper"
                    className={`h-full w-full object-cover transition-all ${
                      enableBlur ? 'blur-[2px] scale-105' : ''
                    }`}
                  />
                  <div
                    className="absolute inset-0 bg-[#0D0C14] transition-opacity"
                    style={{ opacity: overlayOpacity }}
                  />

                  {/* Simulated Chat Bubbles Preview over Wallpaper */}
                  <div className="absolute inset-0 flex flex-col justify-between p-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-0.5 text-[0.65rem] font-semibold text-white backdrop-blur-xs">
                        <Check className="h-3 w-3 text-[#D9F99D]" />
                        Custom Device Wallpaper
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="max-w-[65%] rounded-xl rounded-tl-xs bg-[#2A283D]/90 px-2.5 py-1 text-[0.65rem] text-white shadow-xs">
                        How does the new custom theme look?
                      </div>
                      <div className="ml-auto max-w-[65%] rounded-xl rounded-tr-xs bg-[#463E74]/95 px-2.5 py-1 text-[0.65rem] text-white shadow-xs">
                        Crystal clear with end-to-end encryption! ✨
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Backdrop Dimness & Frosted Blur Controls */}
          {(presetId === 'custom-upload' || presetId !== 'default') && (
            <div className="rounded-2xl border border-[#EAE6F7] bg-[#FBFaff] p-3.5 dark:border-[#252339] dark:bg-[#1A1829] space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D1B2B] dark:text-[#E9E6F7]">
                  <Sliders className="h-3.5 w-3.5 text-[#A855F7]" />
                  <span>Backdrop Contrast &amp; Dimming</span>
                </span>
                <span className="font-mono text-xs text-[#7D7896]">
                  {Math.round(overlayOpacity * 100)}%
                </span>
              </div>

              <input
                type="range"
                min={0.1}
                max={0.85}
                step={0.05}
                value={overlayOpacity}
                onChange={(e) => setOverlayOpacity(parseFloat(e.target.value))}
                className="w-full accent-[#A855F7] cursor-pointer"
              />

              {presetId === 'custom-upload' && (
                <label className="flex items-center justify-between pt-1 cursor-pointer select-none">
                  <span className="text-xs text-[#5E5A78] dark:text-[#B4B0CC]">
                    Soft Ambient Glass Blur on Wallpaper
                  </span>
                  <input
                    type="checkbox"
                    checked={enableBlur}
                    onChange={(e) => setEnableBlur(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#A855F7]"
                  />
                </label>
              )}
            </div>
          )}

          {/* Curated Luxury Presets */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#1D1B2B] dark:text-[#E5E2F5]">
              Curated Luxury Atmospheres
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CHAT_THEME_PRESETS.map((preset) => {
                const isSelected = presetId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setPresetId(preset.id)}
                    className={`flex items-center gap-3 rounded-2xl border p-2.5 text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#A855F7] bg-[#F6F2FF] dark:border-[#A855F7] dark:bg-[#231C3D]'
                        : 'border-[#EAE7F6] bg-white hover:bg-[#FAF9FE] dark:border-[#252338] dark:bg-[#191726] dark:hover:bg-[#211E32]'
                    }`}
                  >
                    <div
                      className="h-10 w-10 shrink-0 rounded-xl border border-white/15 shadow-inner"
                      style={{
                        background:
                          preset.cssBackground ||
                          'linear-gradient(135deg, #27243D 0%, #151421 100%)',
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[#1D1B2B] dark:text-[#F4F3FA]">
                        {preset.name}
                      </p>
                      <p className="truncate text-[0.65rem] text-[#8E89A8] dark:text-[#8E88AC]">
                        {preset.subtitle}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="h-4 w-4 shrink-0 text-[#A855F7] dark:text-[#D8B4FE]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope Selector: Global vs Current Chat */}
          <div className="flex items-center gap-2 rounded-2xl border border-[#EAE6F7] bg-[#F9F8FE] p-1.5 dark:border-[#252338] dark:bg-[#191726]">
            <button
              type="button"
              onClick={() => setApplyGlobally(true)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
                applyGlobally
                  ? 'bg-[#232133] text-white dark:bg-[#A855F7] dark:text-white shadow-xs'
                  : 'text-[#6E698A] hover:text-[#1D1B2B] dark:text-[#9D98B8]'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              <span>All Conversations</span>
            </button>
            <button
              type="button"
              onClick={() => setApplyGlobally(false)}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer ${
                !applyGlobally
                  ? 'bg-[#232133] text-white dark:bg-[#A855F7] dark:text-white shadow-xs'
                  : 'text-[#6E698A] hover:text-[#1D1B2B] dark:text-[#9D98B8]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>This Chat Only</span>
            </button>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between border-t border-[#ECE9F8] bg-[#FAF9FE] px-5 py-3.5 dark:border-[#252338] dark:bg-[#12111C]">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="gap-1.5 text-xs text-[#7D7896] hover:text-red-600"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Default</span>
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleApplyTheme}
              disabled={isUploading}
              className="bg-[#A855F7] text-white hover:bg-[#9333EA] text-xs font-semibold"
            >
              Apply Chat Theme
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
