'use client';

import * as React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  MessageSquare,
  Phone,
  Video,
  Copy,
  Check,
  ShieldCheck,
  Lock,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Download,
  Maximize2,
  User as UserIcon,
  Calendar,
  AtSign,
  Info,
  Fingerprint,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { formatLastSeen } from '@/lib/services/presence-service';
import type { UserProfile, UserStatus } from '@/types/database.types';
import { toast } from 'sonner';

export interface ContactProfileModalProps {
  open: boolean;
  onClose?: () => void;
  onOpenChange?: (open: boolean) => void;
  profile?: UserProfile | null;
  userProfile?: UserProfile | null;
  liveStatus?: UserStatus;
  lastSeenAt?: string | null;
  isCurrentUser?: boolean;
  initialOpenFullDp?: boolean;
  onStartChat?: (user: UserProfile) => void;
  onMessageClick?: (user: UserProfile) => void;
  onStartVoiceCall?: (user: UserProfile) => void;
  onAudioCallClick?: (user: UserProfile) => void;
  onStartVideoCall?: (user: UserProfile) => void;
  onVideoCallClick?: (user: UserProfile) => void;
}

export function ContactProfileModal({
  open,
  onClose,
  onOpenChange,
  profile,
  userProfile: userProfileProp,
  liveStatus,
  lastSeenAt,
  isCurrentUser = false,
  initialOpenFullDp = false,
  onStartChat,
  onMessageClick,
  onStartVoiceCall,
  onAudioCallClick,
  onStartVideoCall,
  onVideoCallClick,
}: ContactProfileModalProps) {
  const userProfile = profile ?? userProfileProp ?? null;
  const activeProfileId = open && userProfile ? userProfile.id : null;

  const [dpViewState, setDpViewState] = React.useState<{
    profileId: string | null;
    isOpen: boolean;
    zoom: number;
  }>({ profileId: null, isOpen: false, zoom: 1 });
  const [copiedField, setCopiedField] = React.useState<'username' | 'id' | null>(null);

  const isFullDpOpen =
    Boolean(activeProfileId) &&
    (dpViewState.profileId === activeProfileId
      ? dpViewState.isOpen
      : Boolean(initialOpenFullDp && userProfile?.avatar_url));
  const dpZoom =
    dpViewState.profileId === activeProfileId ? dpViewState.zoom : 1;

  const setIsFullDpOpen = React.useCallback(
    (nextOpen: boolean) => {
      setDpViewState({
        profileId: activeProfileId,
        isOpen: nextOpen,
        zoom: 1,
      });
    },
    [activeProfileId]
  );

  const setDpZoom = React.useCallback(
    (updater: number | ((prev: number) => number)) => {
      setDpViewState((prev) => {
        const currentZoom = prev.profileId === activeProfileId ? prev.zoom : 1;
        const currentOpen =
          prev.profileId === activeProfileId
            ? prev.isOpen
            : Boolean(initialOpenFullDp && userProfile?.avatar_url);
        const nextZoom =
          typeof updater === 'function' ? updater(currentZoom) : updater;
        return {
          profileId: activeProfileId,
          isOpen: currentOpen,
          zoom: nextZoom,
        };
      });
    },
    [activeProfileId, initialOpenFullDp, userProfile?.avatar_url]
  );

  const handleCloseModal = React.useCallback(() => {
    setDpViewState({ profileId: null, isOpen: false, zoom: 1 });
    onClose?.();
    onOpenChange?.(false);
  }, [onClose, onOpenChange]);

  const resolvedMessageHandler = onStartChat || onMessageClick;
  const resolvedAudioCallHandler = onStartVoiceCall || onAudioCallClick;
  const resolvedVideoCallHandler = onStartVideoCall || onVideoCallClick;

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isFullDpOpen) {
          setIsFullDpOpen(false);
        } else {
          handleCloseModal();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isFullDpOpen, setIsFullDpOpen, handleCloseModal]);

  if (!userProfile) return null;

  const effectiveStatus: UserStatus = liveStatus || userProfile.status || 'offline';
  const effectiveLastSeenIso =
    lastSeenAt || userProfile.last_seen_at || userProfile.updated_at || userProfile.created_at;

  const presenceLabel =
    effectiveStatus === 'online'
      ? 'Online now'
      : effectiveStatus === 'away'
      ? 'Away'
      : formatLastSeen(effectiveLastSeenIso);

  const joinedLabel = (() => {
    if (!userProfile.created_at) return 'Verified Member';
    const d = new Date(userProfile.created_at);
    if (Number.isNaN(d.getTime())) return 'Verified Member';
    return d.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  })();

  const handleCopy = async (text: string, field: 'username' | 'id', label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      toast.success(`${label} copied to clipboard`);
      window.setTimeout(() => setCopiedField(null), 1800);
    } catch {
      toast.error(`Could not copy ${label}`);
    }
  };

  const handleDownloadDp = () => {
    if (!userProfile.avatar_url) return;
    try {
      const link = document.createElement('a');
      link.href = userProfile.avatar_url;
      link.download = `${userProfile.username || 'contact'}_dp.webp`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      toast.success('Display picture saved');
    } catch {
      toast.error('Unable to download display picture');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="contact-profile-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => {
            if (isFullDpOpen) {
              setIsFullDpOpen(false);
            } else {
              handleCloseModal();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
        >
          {/* Full-Screen WhatsApp-Style DP Lightbox View */}
          <AnimatePresence>
            {isFullDpOpen && userProfile.avatar_url ? (
              <motion.div
                key="full-dp-viewer"
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.16 }}
                onClick={(e) => e.stopPropagation()}
                className="relative flex h-full max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/15 bg-[#0E0D16] text-white shadow-2xl"
              >
                {/* Top Bar */}
                <div className="flex items-center justify-between border-b border-white/10 bg-black/50 px-4 py-3 backdrop-blur-md">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      src={userProfile.avatar_url}
                      fallbackText={userProfile.display_name}
                      size="sm"
                      status={effectiveStatus}
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-white">
                        {userProfile.display_name}
                      </p>
                      <p className="truncate text-[11px] text-[#B8B3D1]">
                        @{userProfile.username} • Display Picture
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDpZoom((z) => Math.max(1, Number((z - 0.5).toFixed(2))))}
                      disabled={dpZoom <= 1}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                      title="Zoom out"
                    >
                      <ZoomOut className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDpZoom((z) => Math.min(3, Number((z + 0.5).toFixed(2))))}
                      disabled={dpZoom >= 3}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-40 cursor-pointer"
                      title="Zoom in"
                    >
                      <ZoomIn className="h-4 w-4" />
                    </button>
                    {dpZoom !== 1 && (
                      <button
                        type="button"
                        onClick={() => setDpZoom(1)}
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                        title="Reset zoom"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleDownloadDp}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-[#D9F99D] hover:bg-white/20 cursor-pointer"
                      title="Save DP"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsFullDpOpen(false);
                        setDpZoom(1);
                      }}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                      title="Back to profile"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Center High-Res Zoomable DP Stage */}
                <div
                  onDoubleClick={() => setDpZoom((z) => (z > 1 ? 1 : 2))}
                  className="relative flex flex-1 items-center justify-center overflow-auto p-6 select-none"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={userProfile.avatar_url}
                    alt={`${userProfile.display_name} DP`}
                    style={{
                      transform: `scale(${dpZoom})`,
                      transition: 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className="max-h-[70dvh] max-w-full rounded-2xl object-contain shadow-2xl ring-1 ring-white/15 cursor-zoom-in"
                  />
                </div>

                {/* Bottom Caption / Hint */}
                <div className="flex items-center justify-between border-t border-white/10 bg-black/50 px-4 py-2.5 text-xs text-[#ABA6C4]">
                  <span>Double-tap or use controls to zoom DP ({Math.round(dpZoom * 100)}%)</span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsFullDpOpen(false);
                      setDpZoom(1);
                    }}
                    className="font-semibold text-[#D9F99D] hover:underline cursor-pointer"
                  >
                    Back to Profile Info
                  </button>
                </div>
              </motion.div>
            ) : (
              /* Main WhatsApp-Style Contact Profile & DP Card */
              <motion.div
                key="contact-profile-card"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.94, y: 12 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                onClick={(e) => e.stopPropagation()}
                className="relative flex w-full max-w-[25.5rem] flex-col overflow-hidden rounded-3xl border border-[#E5E1F6] bg-white shadow-2xl dark:border-[#2C2944] dark:bg-[#171625]"
              >
                {/* Top Decorative Banner + Close Button */}
                <div className="relative h-28 w-full bg-gradient-to-r from-[#5E4CD9] via-[#8B5CF6] to-[#C084FC]">
                  <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(217,249,157,0.35),transparent_60%)]" />
                  <button
                    type="button"
                    onClick={handleCloseModal}
                    className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55 cursor-pointer"
                    aria-label="Close contact profile"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <div className="absolute left-4 top-3.5 inline-flex items-center gap-1 rounded-full bg-black/30 px-2.5 py-1 text-[10.5px] font-semibold text-white backdrop-blur-md">
                    <Lock className="h-3 w-3 text-[#D9F99D]" />
                    <span>WhatsApp-Style Profile & DP</span>
                  </div>
                </div>

                {/* Large Interactive DP Avatar Overlapping Header */}
                <div className="-mt-14 flex flex-col items-center px-5 text-center">
                  <div className="relative group">
                    <button
                      type="button"
                      onClick={() => {
                        if (userProfile.avatar_url) {
                          setIsFullDpOpen(true);
                        } else {
                          toast.info(`${userProfile.display_name} has not uploaded a custom DP yet.`);
                        }
                      }}
                      className="relative block h-28 w-28 overflow-hidden rounded-full border-4 border-white bg-[#252238] shadow-xl ring-2 ring-[#6D5CE7]/30 transition-transform duration-200 hover:scale-[1.03] active:scale-95 dark:border-[#171625] cursor-pointer"
                      title={
                        userProfile.avatar_url
                          ? 'Click to view full-size Display Picture (DP)'
                          : 'No custom DP uploaded'
                      }
                    >
                      {userProfile.avatar_url ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={userProfile.avatar_url}
                          alt={userProfile.display_name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#6D5CE7] to-[#A855F7] text-3xl font-extrabold text-white">
                          {(userProfile.display_name || userProfile.username || 'U')
                            .slice(0, 2)
                            .toUpperCase()}
                        </div>
                      )}

                      {userProfile.avatar_url && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
                          <span className="inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-[10px] font-bold text-[#D9F99D]">
                            <Maximize2 className="h-3 w-3" />
                            <span>View DP</span>
                          </span>
                        </div>
                      )}
                    </button>

                    {/* Live Presence Dot on DP */}
                    <span
                      className={`absolute bottom-1.5 right-1.5 h-4 w-4 rounded-full border-2 border-white dark:border-[#171625] ${
                        effectiveStatus === 'online'
                          ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.9)]'
                          : effectiveStatus === 'away'
                          ? 'bg-amber-400'
                          : 'bg-[#9893B0]'
                      }`}
                    />
                  </div>

                  {/* Display Name + Verified Badge */}
                  <div className="mt-3 flex items-center justify-center gap-1.5 max-w-full">
                    <h2 className="truncate text-lg font-extrabold tracking-tight text-[#1D1B2B] dark:text-white">
                      {userProfile.display_name}
                      {isCurrentUser ? ' (You)' : ''}
                    </h2>
                    <ShieldCheck
                      className="h-4 w-4 shrink-0 text-[#6D5CE7] dark:text-[#D9F99D]"
                      aria-label="Verified Encrypted Identity"
                    />
                  </div>

                  {/* Live Status / Last Seen Timestamp Pill */}
                  <div className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-[#F4F1FF] px-3 py-1 text-xs font-semibold text-[#5C4AD6] dark:bg-[#24213A] dark:text-[#D9F99D]">
                    <span
                      className={`h-2 w-2 rounded-full ${
                        effectiveStatus === 'online'
                          ? 'bg-emerald-500 animate-pulse'
                          : effectiveStatus === 'away'
                          ? 'bg-amber-400'
                          : 'bg-[#8F8AA8]'
                      }`}
                    />
                    <span>{presenceLabel}</span>
                  </div>

                  {/* Quick WhatsApp Action Buttons (Message / Voice Call / Video Call) */}
                  {!isCurrentUser &&
                    (resolvedMessageHandler ||
                      resolvedAudioCallHandler ||
                      resolvedVideoCallHandler ||
                      userProfile.avatar_url) && (
                      <div className="mt-4 flex w-full items-center justify-center gap-2.5">
                        {resolvedMessageHandler && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              handleCloseModal();
                              resolvedMessageHandler(userProfile);
                            }}
                            className="flex-1 h-9 gap-1.5 rounded-xl bg-[#6D5CE7] text-xs font-bold text-white hover:bg-[#5B4AD1] cursor-pointer"
                          >
                            <MessageSquare className="h-3.5 w-3.5" />
                            <span>Message</span>
                          </Button>
                        )}
                        {resolvedAudioCallHandler && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              handleCloseModal();
                              resolvedAudioCallHandler(userProfile);
                            }}
                            className="h-9 gap-1.5 rounded-xl border-[#E2DDF7] px-3 text-xs font-bold text-[#1D1B2B] hover:bg-[#F3F0FF] dark:border-[#2E2B48] dark:text-white dark:hover:bg-[#242139] cursor-pointer"
                          >
                            <Phone className="h-3.5 w-3.5 text-[#6D5CE7] dark:text-[#D9F99D]" />
                            <span>Audio</span>
                          </Button>
                        )}
                        {resolvedVideoCallHandler && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              handleCloseModal();
                              resolvedVideoCallHandler(userProfile);
                            }}
                            className="h-9 gap-1.5 rounded-xl border-[#E2DDF7] px-3 text-xs font-bold text-[#1D1B2B] hover:bg-[#F3F0FF] dark:border-[#2E2B48] dark:text-white dark:hover:bg-[#242139] cursor-pointer"
                          >
                            <Video className="h-3.5 w-3.5 text-[#A855F7]" />
                            <span>Video</span>
                          </Button>
                        )}
                      </div>
                    )}
                </div>

                {/* Profile Details Sections */}
                <div className="mt-4 space-y-2.5 px-5 pb-5 text-left">
                  {/* About / Bio Card */}
                  <div className="rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] p-3 dark:border-[#26233A] dark:bg-[#1E1C2E]">
                    <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#7E7999] dark:text-[#9D98B5]">
                      <Info className="h-3 w-3 text-[#6D5CE7] dark:text-[#D9F99D]" />
                      <span>About / Status Bio</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#1D1B2B] dark:text-[#EDEBF8]">
                      {userProfile.bio?.trim() ||
                        'Hey there! I am using Silica Messenger with end-to-end encryption.'}
                    </p>
                  </div>

                  {/* Username Row */}
                  <div className="flex items-center justify-between rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] px-3 py-2.5 dark:border-[#26233A] dark:bg-[#1E1C2E]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EFEAFF] text-[#6D5CE7] dark:bg-[#292544] dark:text-[#C5BAFF]">
                        <AtSign className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#7E7999] dark:text-[#9D98B5]">
                          Username Handle
                        </p>
                        <p className="truncate text-xs font-bold text-[#1D1B2B] dark:text-white">
                          @{userProfile.username}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(`@${userProfile.username}`, 'username', 'Username')
                      }
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#7E7999] hover:bg-[#ECE8FA] hover:text-[#1D1B2B] dark:hover:bg-[#2A2644] dark:hover:text-white cursor-pointer"
                      title="Copy username"
                    >
                      {copiedField === 'username' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {/* User ID & Joined Date Row */}
                  <div className="flex items-center justify-between rounded-2xl border border-[#ECEAF7] bg-[#FAF9FF] px-3 py-2.5 dark:border-[#26233A] dark:bg-[#1E1C2E]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#EFEAFF] text-[#6D5CE7] dark:bg-[#292544] dark:text-[#D9F99D]">
                        <Fingerprint className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#7E7999] dark:text-[#9D98B5]">
                          User ID • Joined {joinedLabel}
                        </p>
                        <p className="truncate font-mono text-[11px] font-semibold text-[#1D1B2B] dark:text-[#D5D1E8]">
                          {userProfile.id}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopy(userProfile.id, 'id', 'User ID')}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#7E7999] hover:bg-[#ECE8FA] hover:text-[#1D1B2B] dark:hover:bg-[#2A2644] dark:hover:text-white cursor-pointer"
                      title="Copy User ID"
                    >
                      {copiedField === 'id' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>

                  {/* Full-screen DP action button when avatar_url exists */}
                  {userProfile.avatar_url && (
                    <button
                      type="button"
                      onClick={() => setIsFullDpOpen(true)}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[#E2DCF8] bg-[#F4F1FF] py-2.5 text-xs font-bold text-[#5A47D6] transition-colors hover:bg-[#EAE4FF] dark:border-[#322E50] dark:bg-[#24213A] dark:text-[#D9F99D] dark:hover:bg-[#2D2948] cursor-pointer"
                    >
                      <UserIcon className="h-3.5 w-3.5" />
                      <span>Open Full-Screen Display Picture (DP)</span>
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
