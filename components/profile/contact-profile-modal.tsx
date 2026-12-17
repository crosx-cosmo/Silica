'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Phone,
  Video,
  MessageSquare,
  ShieldCheck,
  ShieldAlert,
  Ban,
  Unlock,
  Mail,
  AtSign,
  Info,
  ZoomIn,
  ZoomOut,
  Download,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { cn, sanitizeSafeMediaUrl } from '@/lib/utils';
import type { UserProfile } from '@/types/database.types';
import type { ContactBlockStatus } from '@/types/chat.types';
import { AdminBadge, isAdminUserProfile } from '@/components/ui/admin-badge';

interface ContactProfileModalProps {
  open: boolean;
  userProfile?: UserProfile | null;
  profile?: UserProfile | null;
  presenceStatus?: 'online' | 'offline';
  presenceLabel?: string;
  initialFullScreenDp?: boolean;
  blockStatus?: ContactBlockStatus;
  onBlockUser?: () => void;
  onUnblockUser?: () => void;
  onClose: () => void;
  onMessageClick?: () => void;
  onStartChat?: (targetUser: UserProfile) => void;
  onVoiceCallClick?: () => void;
  onVideoCallClick?: () => void;
  onStartVoiceCall?: () => void;
  onStartVideoCall?: () => void;
}

function clampPan(pan: { x: number; y: number }, zoom: number): { x: number; y: number } {
  if (zoom <= 1) return { x: 0, y: 0 };
  const maxOffset = Math.max(40, (zoom - 1) * 240);
  return {
    x: Math.max(-maxOffset, Math.min(maxOffset, pan.x)),
    y: Math.max(-maxOffset, Math.min(maxOffset, pan.y)),
  };
}

export function ContactProfileModal({
  open,
  userProfile: propUserProfile,
  profile: propProfile,
  presenceStatus,
  presenceLabel,
  initialFullScreenDp = false,
  blockStatus = 'none',
  onBlockUser,
  onUnblockUser,
  onClose,
  onMessageClick,
  onStartChat,
  onVoiceCallClick,
  onVideoCallClick,
  onStartVoiceCall,
  onStartVideoCall,
}: ContactProfileModalProps) {
  const userProfile = propUserProfile ?? propProfile ?? null;
  const isBlockedByThem = blockStatus === 'blocked_by_them';
  const isBlockedByMe = blockStatus === 'blocked_by_me';
  const isAnyBlocked = isBlockedByThem || isBlockedByMe;

  const resolvedMessageClick =
    !isAnyBlocked
      ? onMessageClick ?? (onStartChat && userProfile ? () => onStartChat(userProfile) : undefined)
      : undefined;
  const resolvedVoiceCallClick = !isAnyBlocked
    ? onVoiceCallClick ?? onStartVoiceCall
    : undefined;
  const resolvedVideoCallClick = !isAnyBlocked
    ? onVideoCallClick ?? onStartVideoCall
    : undefined;

  // When 1st person blocks 2nd person, 2nd person cannot see or zoom 1st person's DP
  const effectiveAvatarUrl = isBlockedByThem
    ? null
    : sanitizeSafeMediaUrl(userProfile?.avatar_url);
  const allowFullScreenDp = !isBlockedByThem;

  const sessionKey = `${open ? '1' : '0'}_${userProfile?.id || ''}_${
    initialFullScreenDp && allowFullScreenDp ? '1' : '0'
  }`;

  const [lightboxState, setLightboxState] = React.useState<{
    key: string;
    fullScreenDp: boolean;
    zoom: number;
    pan: { x: number; y: number };
    swipeDismissY: number;
    isDragging: boolean;
  }>({
    key: sessionKey,
    fullScreenDp: initialFullScreenDp && allowFullScreenDp,
    zoom: 1,
    pan: { x: 0, y: 0 },
    swipeDismissY: 0,
    isDragging: false,
  });

  const currentView = React.useMemo(
    () =>
      lightboxState.key === sessionKey
        ? lightboxState
        : {
            key: sessionKey,
            fullScreenDp: initialFullScreenDp && allowFullScreenDp,
            zoom: 1,
            pan: { x: 0, y: 0 },
            swipeDismissY: 0,
            isDragging: false,
          },
    [lightboxState, sessionKey, initialFullScreenDp, allowFullScreenDp]
  );

  const fullScreenDp = allowFullScreenDp && currentView.fullScreenDp;
  const zoom = currentView.zoom;
  const pan = currentView.pan;
  const swipeDismissY = currentView.swipeDismissY;
  const isDragging = currentView.isDragging;

  const updateView = React.useCallback(
    (
      updater: (prev: {
        key: string;
        fullScreenDp: boolean;
        zoom: number;
        pan: { x: number; y: number };
        swipeDismissY: number;
        isDragging: boolean;
      }) => {
        key: string;
        fullScreenDp: boolean;
        zoom: number;
        pan: { x: number; y: number };
        swipeDismissY: number;
        isDragging: boolean;
      }
    ) => {
      setLightboxState((prev) => {
        const base =
          prev.key === sessionKey
            ? prev
            : {
                key: sessionKey,
                fullScreenDp: initialFullScreenDp && allowFullScreenDp,
                zoom: 1,
                pan: { x: 0, y: 0 },
                swipeDismissY: 0,
                isDragging: false,
              };
        return updater(base);
      });
    },
    [sessionKey, initialFullScreenDp, allowFullScreenDp]
  );

  const setFullScreenDp = React.useCallback(
    (next: boolean) => {
      if (!allowFullScreenDp && next) return;
      updateView((base) => ({
        ...base,
        key: sessionKey,
        fullScreenDp: next,
        zoom: 1,
        pan: { x: 0, y: 0 },
        swipeDismissY: 0,
        isDragging: false,
      }));
    },
    [allowFullScreenDp, sessionKey, updateView]
  );

  const setZoom = React.useCallback(
    (next: number | ((prevZoom: number) => number)) => {
      updateView((base) => {
        const rawZoom = typeof next === 'function' ? next(base.zoom) : next;
        const resolvedZoom = Math.min(4, Math.max(1, Number(rawZoom.toFixed(2))));
        return {
          ...base,
          key: sessionKey,
          zoom: resolvedZoom,
          pan: clampPan(base.pan, resolvedZoom),
        };
      });
    },
    [sessionKey, updateView]
  );

  const setPan = React.useCallback(
    (next: { x: number; y: number }) => {
      updateView((base) => ({
        ...base,
        key: sessionKey,
        pan: clampPan(next, base.zoom),
      }));
    },
    [sessionKey, updateView]
  );

  const setSwipeDismissY = React.useCallback(
    (next: number) => {
      updateView((base) => ({ ...base, key: sessionKey, swipeDismissY: next }));
    },
    [sessionKey, updateView]
  );

  // Touch & Pointer gesture tracking for pinch-to-zoom, 1-finger/mouse pan, double-tap zoom, and swipe-down-to-dismiss
  const touchStateRef = React.useRef<{
    initialPinchDistance: number | null;
    initialZoom: number;
    panStartX: number;
    panStartY: number;
    initialPanX: number;
    initialPanY: number;
    swipeStartY: number | null;
    lastTapMs: number;
    pointerDragging: boolean;
  }>({
    initialPinchDistance: null,
    initialZoom: 1,
    panStartX: 0,
    panStartY: 0,
    initialPanX: 0,
    initialPanY: 0,
    swipeStartY: null,
    lastTapMs: 0,
    pointerDragging: false,
  });

  React.useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (fullScreenDp && !initialFullScreenDp) {
          setFullScreenDp(false);
        } else {
          onClose();
        }
      } else if (fullScreenDp && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        setZoom((z) => z + 0.5);
      } else if (fullScreenDp && e.key === '-') {
        e.preventDefault();
        setZoom((z) => z - 0.5);
      } else if (fullScreenDp && e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, fullScreenDp, initialFullScreenDp, onClose, setFullScreenDp, setZoom]);

  if (!open || !userProfile || typeof document === 'undefined') return null;

  const isOnline = !isAnyBlocked && (presenceStatus || userProfile.status) === 'online';
  const statusText = isBlockedByThem
    ? 'Presence & status hidden'
    : isBlockedByMe
    ? 'Blocked by you • Status paused'
    : presenceLabel || (isOnline ? 'Active now' : 'Offline');

  const closeFullScreenOrModal = () => {
    if (initialFullScreenDp) {
      onClose();
    } else {
      setFullScreenDp(false);
    }
  };

  const getTouchDistance = (touches: React.TouchList): number => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      touchStateRef.current.initialPinchDistance = getTouchDistance(e.touches);
      touchStateRef.current.initialZoom = zoom;
      touchStateRef.current.swipeStartY = null;
      return;
    }

    if (e.touches.length === 1) {
      const now = Date.now();
      const dt = now - touchStateRef.current.lastTapMs;
      touchStateRef.current.lastTapMs = now;

      // Double-tap to toggle 1x <-> 2.25x zoom
      if (dt > 0 && dt < 280) {
        e.preventDefault();
        setZoom((z) => (z > 1 ? 1 : 2.25));
        return;
      }

      const t = e.touches[0];
      if (zoom > 1) {
        touchStateRef.current.panStartX = t.clientX;
        touchStateRef.current.panStartY = t.clientY;
        touchStateRef.current.initialPanX = pan.x;
        touchStateRef.current.initialPanY = pan.y;
        touchStateRef.current.swipeStartY = null;
      } else {
        touchStateRef.current.swipeStartY = t.clientY;
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && touchStateRef.current.initialPinchDistance) {
      const currentDist = getTouchDistance(e.touches);
      const scaleFactor = currentDist / touchStateRef.current.initialPinchDistance;
      setZoom(touchStateRef.current.initialZoom * scaleFactor);
      return;
    }

    if (e.touches.length === 1) {
      const t = e.touches[0];
      if (zoom > 1) {
        const dx = t.clientX - touchStateRef.current.panStartX;
        const dy = t.clientY - touchStateRef.current.panStartY;
        setPan({
          x: touchStateRef.current.initialPanX + dx,
          y: touchStateRef.current.initialPanY + dy,
        });
      } else if (touchStateRef.current.swipeStartY !== null) {
        const dy = t.clientY - touchStateRef.current.swipeStartY;
        if (dy > 0) {
          setSwipeDismissY(Math.min(220, dy));
        }
      }
    }
  };

  const handleTouchEnd = () => {
    touchStateRef.current.initialPinchDistance = null;
    if (zoom <= 1 && swipeDismissY > 95) {
      closeFullScreenOrModal();
    } else {
      setSwipeDismissY(0);
    }
    touchStateRef.current.swipeStartY = null;
  };

  const handleWheelZoom = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => z + delta);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom <= 1) return;
    e.preventDefault();
    e.stopPropagation();
    touchStateRef.current.pointerDragging = true;
    touchStateRef.current.panStartX = e.clientX;
    touchStateRef.current.panStartY = e.clientY;
    touchStateRef.current.initialPanX = pan.x;
    touchStateRef.current.initialPanY = pan.y;
    updateView((base) => ({ ...base, isDragging: true }));
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!touchStateRef.current.pointerDragging || zoom <= 1) return;
    e.preventDefault();
    const dx = e.clientX - touchStateRef.current.panStartX;
    const dy = e.clientY - touchStateRef.current.panStartY;
    setPan({
      x: touchStateRef.current.initialPanX + dx,
      y: touchStateRef.current.initialPanY + dy,
    });
  };

  const handleMouseUp = () => {
    if (!touchStateRef.current.pointerDragging) return;
    touchStateRef.current.pointerDragging = false;
    updateView((base) => ({ ...base, isDragging: false }));
  };

  return createPortal(
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.16 }}
        className="fixed inset-0 z-[120] flex items-center justify-center overflow-hidden bg-black/80 p-4 backdrop-blur-md"
        onClick={onClose}
      >
        {/* Fullscreen DP Lightbox — Pure Isolated Fixed Viewport Stage (Zero Layout Projection Side-Effects) */}
        {fullScreenDp ? (
          <div
            className="fixed inset-0 z-[125] flex h-dvh w-screen flex-col overflow-hidden bg-black/95 backdrop-blur-md select-none touch-none"
            onClick={(e) => {
              e.stopPropagation();
              if (!isDragging && zoom <= 1) {
                closeFullScreenOrModal();
              }
            }}
            onWheel={handleWheelZoom}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            {/* Fixed Top Control Bar */}
            <div
              className="relative z-20 flex h-14 shrink-0 items-center justify-between border-b border-white/10 bg-black/75 px-4 text-white backdrop-blur-md"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  src={effectiveAvatarUrl}
                  fallbackText={userProfile.display_name}
                  size="sm"
                  status={isOnline ? 'online' : null}
                  showStatus={isOnline}
                />
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">
                    {userProfile.display_name}
                  </p>
                  <p className="flex items-center gap-1.5 text-[0.6875rem] text-white/70 truncate">
                    {isOnline && (
                      <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
                    )}
                    <span className="truncate">{statusText}</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={zoom <= 1}
                  onClick={() => setZoom((z) => z - 0.5)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                  title="Zoom out (-)"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[3.25rem] text-center font-mono text-xs font-semibold tabular-nums text-white/90">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  disabled={zoom >= 4}
                  onClick={() => setZoom((z) => z + 0.5)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-35 cursor-pointer"
                  title="Zoom in (+)"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                {zoom > 1 && (
                  <button
                    type="button"
                    onClick={() => setZoom(1)}
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                    title="Reset zoom (100%)"
                    aria-label="Reset zoom"
                  >
                    <RotateCcw className="h-4 w-4" />
                  </button>
                )}
                {effectiveAvatarUrl && (
                  <a
                    href={effectiveAvatarUrl}
                    download={`${userProfile.username || 'profile'}-dp.jpg`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                    title="Save profile photo"
                    aria-label="Save profile photo"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                )}
                <button
                  type="button"
                  onClick={closeFullScreenOrModal}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
                  title="Close fullscreen photo (Esc)"
                  aria-label="Close fullscreen photo"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Center Clipped Interactive Zoom & Pan Canvas */}
            <div
              className="relative flex flex-1 min-h-0 w-full items-center justify-center overflow-hidden p-4"
              onTouchStart={handleTouchStart}
              onTouchMove={handleTouchMove}
              onTouchEnd={handleTouchEnd}
            >
              <div
                onClick={(e) => e.stopPropagation()}
                onMouseDown={handleMouseDown}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  setZoom((z) => (z > 1 ? 1 : 2.25));
                }}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y + swipeDismissY}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                  opacity: Math.max(0.35, 1 - swipeDismissY / 260),
                }}
                className={cn(
                  'will-change-transform flex items-center justify-center',
                  !isDragging && 'transition-transform duration-150 ease-out',
                  zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
                )}
              >
                {effectiveAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={effectiveAvatarUrl}
                    alt={userProfile.display_name}
                    draggable={false}
                    referrerPolicy="no-referrer"
                    className="max-h-[76dvh] max-w-[88vw] rounded-2xl object-contain shadow-2xl select-none"
                  />
                ) : (
                  <div className="flex h-60 w-60 items-center justify-center rounded-full ring-4 ring-violet-500/30 bg-gradient-to-br from-violet-600 to-indigo-600 text-6xl font-extrabold text-white shadow-2xl select-none">
                    {userProfile.display_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>

              {/* Bottom Gesture Hint Pill */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-none absolute bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/15 bg-black/65 px-3.5 py-1 text-[0.6875rem] font-medium text-white/80 backdrop-blur-md whitespace-nowrap"
              >
                Scroll, pinch, or double-click to zoom ({Math.round(zoom * 100)}%)
                {zoom > 1 ? ' • Drag to pan' : ' • Swipe down or Esc to close'}
              </div>
            </div>
          </div>
        ) : (
          /* Main Profile Card */
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: 10 }}
            animate={{ scale: 1, opacity: 1, y: 0 }}
            exit={{ scale: 0.95, opacity: 0, y: 10 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
          >
            {/* Top Hero / Clickable DP Preview */}
            <div className="relative flex flex-col items-center bg-gradient-to-b from-violet-600/15 via-indigo-500/5 to-transparent px-6 pt-7 pb-5">
              <button
                type="button"
                onClick={onClose}
                className="absolute right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full bg-black/10 text-[#1D1B2B] transition-colors hover:bg-black/20 dark:bg-white/10 dark:text-white dark:hover:bg-white/20 cursor-pointer"
                aria-label="Close contact profile"
              >
                <X className="h-4 w-4" />
              </button>

              {/* Circular Clickable DP Container (Disabled if blocked by them) */}
              {allowFullScreenDp ? (
                <button
                  type="button"
                  onClick={() => setFullScreenDp(true)}
                  className="group relative h-28 w-28 overflow-hidden rounded-full ring-4 ring-violet-500/25 bg-[#EAE6FA] shadow-xl transition-transform duration-150 hover:scale-[1.03] active:scale-95 dark:bg-[#272538] cursor-pointer"
                  title="Tap to view full-screen profile photo"
                >
                  {effectiveAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={effectiveAvatarUrl}
                      alt={userProfile.display_name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="h-full w-full rounded-full object-cover"
                    />
                  ) : (
                    <Avatar
                      src={null}
                      fallbackText={userProfile.display_name}
                      size="xl"
                      showStatus={false}
                      className="h-full w-full text-2xl"
                    />
                  )}
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/35 opacity-0 transition-opacity group-hover:opacity-100">
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-[0.625rem] font-semibold text-white">
                      <Maximize2 className="h-3 w-3" />
                      View DP
                    </span>
                  </div>
                </button>
              ) : (
                <div
                  className="relative flex h-28 w-28 items-center justify-center overflow-hidden rounded-full ring-4 ring-rose-500/25 bg-slate-200 shadow-inner dark:bg-slate-800"
                  title="Profile photo hidden"
                >
                  <Avatar
                    src={null}
                    fallbackText={userProfile.display_name}
                    size="xl"
                    showStatus={false}
                    className="h-full w-full text-2xl opacity-65"
                  />
                </div>
              )}

              {/* Name & Luxury Admin Tag Badge */}
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <h3 className="text-center text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {userProfile.display_name}
                </h3>
                {isAdminUserProfile(userProfile) && <AdminBadge size="md" />}
              </div>

              <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white/90 px-3 py-0.5 text-[0.6875rem] font-medium text-slate-600 shadow-2xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    isBlockedByThem || isBlockedByMe
                      ? 'bg-rose-500'
                      : isOnline
                      ? 'bg-[#10B981] shadow-[0_0_8px_1px_rgba(16,185,129,0.65)]'
                      : 'bg-slate-400 dark:bg-slate-500'
                  )}
                />
                <span>{statusText}</span>
              </div>

              {/* Quick Action Buttons (hidden when blocked in either direction) */}
              {!isAnyBlocked &&
                (resolvedMessageClick || resolvedVoiceCallClick || resolvedVideoCallClick) && (
                  <div className="mt-4 flex items-center justify-center gap-3">
                    {resolvedMessageClick && (
                      <button
                        type="button"
                        onClick={() => {
                          resolvedMessageClick();
                          onClose();
                        }}
                        className="flex flex-col items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-violet-600 transition-colors hover:bg-violet-50 dark:border-slate-800 dark:bg-slate-800/80 dark:text-violet-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <MessageSquare className="h-4 w-4" />
                        <span>Message</span>
                      </button>
                    )}
                    {resolvedVoiceCallClick && (
                      <button
                        type="button"
                        onClick={() => {
                          resolvedVoiceCallClick();
                          onClose();
                        }}
                        className="flex flex-col items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-violet-600 transition-colors hover:bg-violet-50 dark:border-slate-800 dark:bg-slate-800/80 dark:text-violet-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Phone className="h-4 w-4" />
                        <span>Audio</span>
                      </button>
                    )}
                    {resolvedVideoCallClick && (
                      <button
                        type="button"
                        onClick={() => {
                          resolvedVideoCallClick();
                          onClose();
                        }}
                        className="flex flex-col items-center gap-1 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold text-violet-600 transition-colors hover:bg-violet-50 dark:border-slate-800 dark:bg-slate-800/80 dark:text-violet-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Video className="h-4 w-4" />
                        <span>Video</span>
                      </button>
                    )}
                  </div>
                )}
            </div>

            {/* Profile Details Section */}
            <div className="space-y-2.5 px-5 pb-5 pt-2">
              {isBlockedByThem && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-800 dark:text-rose-200">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    <span>Access Restricted by {userProfile.display_name}</span>
                  </div>
                  <p className="mt-1 text-[0.6875rem] leading-relaxed text-rose-700/90 dark:text-rose-300/90">
                    This contact has blocked you. Profile photo, stories, live online status, last
                    seen activity, calls, and messaging are unavailable.
                  </p>
                </div>
              )}

              {isBlockedByMe && (
                <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200">
                  <div className="flex items-center gap-2 font-bold">
                    <Ban className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>You Blocked {userProfile.display_name}</span>
                  </div>
                  <p className="mt-1 text-[0.6875rem] leading-relaxed text-amber-800/90 dark:text-amber-300/90">
                    Please unblock this contact to send messages or start a voice or video call.
                  </p>
                </div>
              )}

              {!isBlockedByThem && userProfile.bio && (
                <div className="rounded-2xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                  <div className="flex items-center gap-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-slate-400">
                    <Info className="h-3 w-3 text-violet-500" />
                    <span>About / Status</span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-slate-800 dark:text-slate-100">
                    {userProfile.bio}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2 rounded-2xl border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/60">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
                    <AtSign className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">
                      Username
                    </p>
                    <p className="truncate text-xs font-bold text-slate-900 dark:text-white">
                      @{userProfile.username}
                    </p>
                  </div>
                </div>

                {!isBlockedByThem && userProfile.email && (
                  <div className="flex items-center gap-2.5 border-t border-slate-200/70 pt-2 dark:border-slate-700/60">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-600 dark:bg-violet-500/20 dark:text-violet-300">
                      <Mail className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">
                        Verified Account
                      </p>
                      <p className="truncate text-xs font-medium text-slate-900 dark:text-white">
                        {userProfile.email}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-[0.6875rem] font-semibold text-emerald-900 dark:text-emerald-300">
                    High Security Protected Chat
                  </span>
                </div>
                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[0.59375rem] font-bold text-emerald-700 dark:text-emerald-300">
                  Verified
                </span>
              </div>

              {/* Block / Unblock Action Button */}
              {isBlockedByMe && onUnblockUser && (
                <button
                  type="button"
                  onClick={() => {
                    onUnblockUser();
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-violet-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-colors hover:bg-violet-500 cursor-pointer"
                >
                  <Unlock className="h-3.5 w-3.5" />
                  <span>Unblock {userProfile.display_name}</span>
                </button>
              )}

              {!isAnyBlocked && onBlockUser && (
                <button
                  type="button"
                  onClick={() => {
                    onBlockUser();
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-500/25 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-600 transition-colors hover:bg-rose-500/15 dark:text-rose-400 cursor-pointer"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>Block {userProfile.display_name}</span>
                </button>
              )}
            </div>
          </motion.div>
        )}
      </motion.div>
    </AnimatePresence>,
    document.body
  );
}
