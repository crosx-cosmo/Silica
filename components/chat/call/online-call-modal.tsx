'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import {
  PhoneOff,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Monitor,
  MonitorOff,
  Volume2,
  VolumeX,
  Lock,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Radio,
  Activity,
  Wifi,
  WifiOff,
   AlertTriangle,
  Expand,
  Shrink,
  Sparkles,
  CircleDot,
  X,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Avatar } from '@/components/ui/avatar';

const WebRtcDiagnosticsOverlay = dynamic(
  () =>
    import('@/components/chat/call/webrtc-diagnostics-overlay').then(
      (m) => m.WebRtcDiagnosticsOverlay
    ),
  { ssr: false }
);
import {
  base64ToBytes,
  generateConversationSafetyFingerprint,
} from '@/lib/crypto/e2ee-service';
import {
  VIDEO_FACE_FILTERS,
  SmoothFaceTracker,
  renderFaceFilterOverlay,
  type VideoFaceFilterId,
} from '@/lib/services/video-face-filter-engine';
import {
  RTC_ICE_SERVERS,
  fetchAuthenticatedTurnIceServers,
  acknowledgeIncomingCallAccepted,
  addCallIceCandidate,
  answerIncomingCallSession,
  applyAdaptiveReceiverJitterBuffer,
  applyAdaptiveSenderParameters,
  applySmoothVideoCodecPreferences,
  buildCallDocId,
  enhanceSdpForSmoothMedia,
  fetchCallSession,
  getCallAudioMasterOutputNode,
  getSharedCallAudioContext,
  initiateOutgoingCallSession,
  preRingOutgoingCallSession,
  publishIceRestartOffer,
  pushCallAudioRelayChunk,
  pushCallVideoRelayFrame,
  releaseCallAudioOutput,
  subscribeToCallSession,
  subscribeToRemoteRelayMedia,
  unlockCallAudioOutput,
  updateCallRecordingStatus,
  updateCallSessionStatus,
  type CallNetworkQualityTier,
  type CallSessionDoc,
  type OnlineCallMode,
} from '@/lib/services/call-service';
import {
  announceCallRecordingState,
  playCallDisconnectSfx,
  playOutgoingRingSfx,
} from '@/lib/services/sound-fx';
import { getUserProfileById } from '@/lib/services/user-service';
import { toast } from 'sonner';

export type { OnlineCallMode };

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const bytes = base64ToBytes(dataUrl.slice(commaIdx + 1));
    return bytes.buffer as ArrayBuffer;
  } catch {
    return null;
  }
}

function formatCallDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Isolated 1Hz call duration clock so the heavy WebRTC video modal
 * NEVER re-renders every second during an active call.
 */
const CallDurationTimer = React.memo(function CallDurationTimer({
  active,
  connectedAtMs,
  elapsedRef,
  className,
}: {
  active: boolean;
  connectedAtMs: number;
  elapsedRef: React.MutableRefObject<number>;
  className?: string;
}) {
  const [seconds, setSeconds] = React.useState<number>(() =>
    active && connectedAtMs > 0
      ? Math.max(0, Math.floor((Date.now() - connectedAtMs) / 1000))
      : 0
  );

  React.useEffect(() => {
    if (!active || connectedAtMs <= 0) {
      return;
    }
    const sync = () => {
      const next = Math.max(0, Math.floor((Date.now() - connectedAtMs) / 1000));
      elapsedRef.current = next;
      setSeconds(next);
    };
    const initialTick = window.setTimeout(sync, 0);
    const id = window.setInterval(sync, 1000);
    return () => {
      window.clearTimeout(initialTick);
      window.clearInterval(id);
    };
  }, [active, connectedAtMs, elapsedRef]);

  return <span className={className}>{formatCallDuration(active ? seconds : 0)}</span>;
});

interface OnlineCallModalProps {
  open: boolean;
  mode: OnlineCallMode;
  conversationId: string;
  title: string;
  avatarUrl?: string | null;
  isRecipientOnline?: boolean;
  role?: 'caller' | 'receiver';
  currentUserId?: string | null;
  currentUserName?: string | null;
  currentUserAvatar?: string | null;
  participants?: string[];
  incomingSession?: CallSessionDoc | null;
  onClose: (durationSeconds?: number, callMode?: OnlineCallMode) => void;
}

export function OnlineCallModal({
  open,
  mode,
  conversationId,
  title,
  avatarUrl,
  isRecipientOnline = true,
  role = 'caller',
  currentUserId,
  currentUserName,
  currentUserAvatar,
  participants = [],
  incomingSession = null,
  onClose,
}: OnlineCallModalProps) {
  const [callState, setCallState] = React.useState<'ringing' | 'connected' | 'ending'>('ringing');
  const [isMicMuted, setIsMicMuted] = React.useState(false);
  const [isVideoEnabled, setIsVideoEnabled] = React.useState(mode === 'video');
  const [isScreenSharing, setIsScreenSharing] = React.useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = React.useState(true);
  const [isMinimized, setIsMinimized] = React.useState(false);
  const [hasRemoteVideo, setHasRemoteVideo] = React.useState(false);
  const [hasRelayVideo, setHasRelayVideo] = React.useState(false);
  const [isRelayActive, setIsRelayActive] = React.useState(false);
  const [hasLocalVideo, setHasLocalVideo] = React.useState(false);
  const [connectedAtMs, setConnectedAtMs] = React.useState(0);
  const [safetyEmojis, setSafetyEmojis] = React.useState<string[]>(['🔒', '⚡', '🛡️', '✨']);
  const [streamRevision, setStreamRevision] = React.useState(0);
  const [showDiagnostics, setShowDiagnostics] = React.useState(false);
  const [networkQuality, setNetworkQuality] = React.useState<CallNetworkQualityTier>('excellent');
  const [networkRttMs, setNetworkRttMs] = React.useState<number | null>(null);
  const [packetLossPct, setPacketLossPct] = React.useState<number>(0);
  const [isBrowserFullscreen, setIsBrowserFullscreen] = React.useState(false);
  const [activeFaceFilter, setActiveFaceFilter] = React.useState<VideoFaceFilterId>('none');
  const [showFilterTray, setShowFilterTray] = React.useState(false);
  const [isCallRecording, setIsCallRecording] = React.useState(false);
  const [recordingActorId, setRecordingActorId] = React.useState<string>('');
  const [recordingActorLabel, setRecordingActorLabel] = React.useState<string>('');
  const [connectionFailed, setConnectionFailed] = React.useState(false);
  const [audioPlaybackBlocked, setAudioPlaybackBlocked] = React.useState(false);
  const [fetchedPeerAvatar, setFetchedPeerAvatar] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const resolvedAvatarUrl = avatarUrl || fetchedPeerAvatar || null;
  const fallbackPeerId =
    role === 'receiver'
      ? incomingSession?.callerId || ''
      : participants.find((id) => Boolean(id && id !== currentUserId)) || '';
  const prevRecordingStateRef = React.useRef<boolean>(false);

  const callStageContainerRef = React.useRef<HTMLDivElement | null>(null);
  const acousticPulseRingRef = React.useRef<HTMLDivElement | null>(null);
  const remoteRelayCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const localFilterOverlayCanvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const faceTrackerRef = React.useRef<SmoothFaceTracker | null>(null);
  const activeFaceFilterRef = React.useRef<VideoFaceFilterId>('none');
  const hasRelayVideoRef = React.useRef<boolean>(false);
  const networkQualityRef = React.useRef<CallNetworkQualityTier>('excellent');
  const smoothedRttMsRef = React.useRef<number | null>(null);
  const lastTierChangeAtMsRef = React.useRef<number>(0);
  const lastStatsUiPushAtMsRef = React.useRef<number>(0);
  const lastReportedRttRef = React.useRef<number | null>(null);
  const lastReportedLossRef = React.useRef<number>(0);
  const lastAudioRxPacketAtMsRef = React.useRef<number>(0);
  const lastPacketsReceivedRef = React.useRef<number>(0);
  const lastPacketsLostRef = React.useRef<number>(0);

  const localVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const relayFallbackAudioRef = React.useRef<HTMLAudioElement | null>(null);

  const localStreamRef = React.useRef<MediaStream | null>(null);
  const rawHardwareStreamRef = React.useRef<MediaStream | null>(null);
  const vocalDspCleanupRef = React.useRef<(() => void) | null>(null);
  const visualizerStreamRef = React.useRef<MediaStream | null>(null);
  const relayAudioStreamRef = React.useRef<MediaStream | null>(null);
  const relayMediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const remoteAudioStreamRef = React.useRef<MediaStream | null>(null);
  const remoteVideoStreamRef = React.useRef<MediaStream | null>(null);
  const remoteAudioFallbackSourceRef = React.useRef<MediaStreamAudioSourceNode | null>(null);
  const remoteAudioFallbackGainRef = React.useRef<GainNode | null>(null);
  const remoteAudioFallbackStreamIdRef = React.useRef<string>('');
  const callConnectedAtLocalRef = React.useRef<number>(0);
  const screenStreamRef = React.useRef<MediaStream | null>(null);
  const peerConnectionRef = React.useRef<RTCPeerConnection | null>(null);
  const addedIceCandidatesRef = React.useRef<Set<string>>(new Set());
  const pendingIceCandidatesRef = React.useRef<Array<{ raw: string; init: RTCIceCandidateInit }>>([]);
  const remoteDescSetRef = React.useRef<boolean>(false);
  const settingRemoteDescRef = React.useRef<boolean>(false);

  const localAudioSeqRef = React.useRef<number>(0);
  const localVideoSeqRef = React.useRef<number>(0);
  const lastPlayedRemoteAudioSeqRef = React.useRef<number>(0);
  const lastRenderedRemoteVideoSeqRef = React.useRef<number>(0);
  const isAudioPushInFlightRef = React.useRef<boolean>(false);
  const isVideoPushInFlightRef = React.useRef<boolean>(false);
  const audioPushStartedAtRef = React.useRef<number>(0);
  const videoPushStartedAtRef = React.useRef<number>(0);
  const pendingAudioChunkDataRef = React.useRef<string | null>(null);
  const webrtcInboundAudioActiveRef = React.useRef<boolean>(false);
  const webrtcInboundVideoActiveRef = React.useRef<boolean>(false);
  const webrtcBidirectionalAudioHealthyRef = React.useRef<boolean>(false);
  const webrtcBidirectionalVideoHealthyRef = React.useRef<boolean>(false);
  const lastInboundAudioBytesRef = React.useRef<number>(0);
  const lastOutboundAudioBytesRef = React.useRef<number>(0);
  const lastDecodedVideoFramesRef = React.useRef<number>(0);
  const lastSentVideoFramesRef = React.useRef<number>(0);
  const lastFreezeCountRef = React.useRef<number>(0);
  const lastRelayedVideoTimeRef = React.useRef<number>(-1);
  const lastRelayPushAtMsRef = React.useRef<number>(0);
  const bidirectionalAudioStreakRef = React.useRef<number>(0);
  const bidirectionalVideoStreakRef = React.useRef<number>(0);
  const lastVideoAdvanceAtMsRef = React.useRef<number>(0);
  const lastIceRestartAtMsRef = React.useRef<number>(0);
  const lastAppliedOfferSdpRef = React.useRef<string>('');
  const lastAppliedAnswerSdpRef = React.useRef<string>('');
  const iceRestartTimerRef = React.useRef<number | null>(null);

  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const playbackAudioCtxRef = React.useRef<AudioContext | null>(null);
  const nextAudioPlayTimeRef = React.useRef<number>(0);
  const analyserFrameRef = React.useRef<number | null>(null);
  const elapsedRef = React.useRef<number>(0);
  const closedByRemoteRef = React.useRef<boolean>(false);
  const activeCallIdRef = React.useRef<string>('');
  const participantsKey = participants.join(',');
  const onCloseRef = React.useRef(onClose);

  // Store latest non-structural metadata in a ref so parent re-renders never tear down the active RTCPeerConnection
  const callMetaRef = React.useRef({
    currentUserName,
    currentUserAvatar,
    participantsKey,
    incomingSession,
    title,
    isSpeakerOn,
    isMicMuted,
    isVideoEnabled,
    isScreenSharing,
  });

  React.useEffect(() => {
    onCloseRef.current = onClose;
    activeFaceFilterRef.current = activeFaceFilter;
    callMetaRef.current = {
      currentUserName,
      currentUserAvatar,
      participantsKey,
      incomingSession,
      title,
      isSpeakerOn,
      isMicMuted,
      isVideoEnabled,
      isScreenSharing,
    };
  }, [
    onClose,
    activeFaceFilter,
    currentUserName,
    currentUserAvatar,
    participantsKey,
    incomingSession,
    title,
    isSpeakerOn,
    isMicMuted,
    isVideoEnabled,
    isScreenSharing,
  ]);

  const triggerDockButtonPulse = React.useCallback((el: HTMLElement | null) => {
    if (!el) return;
    el.animate(
      [{ transform: 'scale(0.91)' }, { transform: 'scale(1)' }],
      { duration: 150, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }, []);

  // 60fps Hardware-Accelerated Local AR Face Filter Overlay & WebRTC Track Compositor
  React.useEffect(() => {
    if (!open) return;
    if (!faceTrackerRef.current) {
      faceTrackerRef.current = new SmoothFaceTracker();
    }
    const tracker = faceTrackerRef.current;
    let rafId: number | null = null;
    let active = true;

    const renderLoop = (nowMs: number) => {
      if (!active) return;
      const overlayCanvas = localFilterOverlayCanvasRef.current;
      const videoEl = localVideoRef.current;
      const currentFilter = activeFaceFilterRef.current;

      if (
        overlayCanvas &&
        videoEl &&
        currentFilter !== 'none' &&
        !isScreenSharing &&
        isVideoEnabled &&
        videoEl.readyState >= 2 &&
        videoEl.videoWidth > 0 &&
        videoEl.videoHeight > 0
      ) {
        const rect = overlayCanvas.getBoundingClientRect();
        const targetW = Math.max(240, Math.min(640, Math.round(rect.width * 1.25) || 360));
        const targetH = Math.max(240, Math.min(640, Math.round(rect.height * 1.25) || 480));
        if (overlayCanvas.width !== targetW || overlayCanvas.height !== targetH) {
          overlayCanvas.width = targetW;
          overlayCanvas.height = targetH;
        }
        const ctx = overlayCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
          const anchor = tracker.update(videoEl, nowMs);
          // Mirror X coordinate because local preview video uses scale-x-[-1]
          const mirroredAnchor = {
            ...anchor,
            cx: 1 - anchor.cx,
            tilt: -anchor.tilt,
          };
          renderFaceFilterOverlay(
            ctx,
            overlayCanvas.width,
            overlayCanvas.height,
            currentFilter,
            mirroredAnchor,
            nowMs
          );
        }
      } else if (overlayCanvas) {
        const ctx = overlayCanvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        }
      }

      if (currentFilter !== 'none' && isVideoEnabled && !isScreenSharing) {
        rafId = window.requestAnimationFrame(renderLoop);
      }
    };

    if (activeFaceFilter !== 'none' && isVideoEnabled && !isScreenSharing) {
      rafId = window.requestAnimationFrame(renderLoop);
    } else if (localFilterOverlayCanvasRef.current) {
      const ctx = localFilterOverlayCanvasRef.current.getContext('2d');
      ctx?.clearRect(
        0,
        0,
        localFilterOverlayCanvasRef.current.width,
        localFilterOverlayCanvasRef.current.height
      );
    }

    return () => {
      active = false;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [open, activeFaceFilter, isVideoEnabled, isScreenSharing]);

  // Load E2EE verification emojis for call verification header
  React.useEffect(() => {
    if (!open || !conversationId) return;
    let active = true;
    const palette = ['🔒', '⚡', '🛡️', '✨', '🔑', '💎', '🛰️', '🌌', '🔮', '🧬', '🪐', '💠'];
    generateConversationSafetyFingerprint(conversationId)
      .then((fp) => {
        if (active && fp.blocks?.length) {
          const emojis = fp.blocks.slice(0, 4).map((b) => {
            const idx = (parseInt(b, 10) || 0) % palette.length;
            return palette[idx];
          });
          setSafetyEmojis(emojis);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, conversationId]);

  // Fallback peer DP fetch when signaling doc or conversation cache lacks an avatar URL
  React.useEffect(() => {
    if (!open || avatarUrl || !fallbackPeerId) return;
    let active = true;
    getUserProfileById(fallbackPeerId)
      .then((res) => {
        if (active && res.profile?.avatar_url) {
          setFetchedPeerAvatar(res.profile.avatar_url);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, avatarUrl, fallbackPeerId]);

  const ensurePlaybackAudioContext = React.useCallback((): AudioContext | null => {
    const shared = getSharedCallAudioContext();
    if (shared) {
      playbackAudioCtxRef.current = shared;
      return shared;
    }
    return playbackAudioCtxRef.current;
  }, []);

  const disconnectRemoteAudioFallback = React.useCallback(() => {
    if (remoteAudioFallbackSourceRef.current) {
      try {
        remoteAudioFallbackSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      remoteAudioFallbackSourceRef.current = null;
    }
    if (remoteAudioFallbackGainRef.current) {
      try {
        remoteAudioFallbackGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      remoteAudioFallbackGainRef.current = null;
    }
    remoteAudioFallbackStreamIdRef.current = '';
  }, []);

  const attachRemoteAudioFallback = React.useCallback(
    (stream: MediaStream, muted: boolean): boolean => {
      try {
        const ctx = ensurePlaybackAudioContext();
        if (!ctx || ctx.state === 'closed') return false;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => {});
        }
        const streamKey = stream
          .getAudioTracks()
          .map((t) => t.id)
          .sort()
          .join(',');
        if (
          remoteAudioFallbackSourceRef.current &&
          remoteAudioFallbackGainRef.current &&
          remoteAudioFallbackStreamIdRef.current === streamKey
        ) {
          remoteAudioFallbackGainRef.current.gain.value = muted ? 0 : 1.0;
          return ctx.state === 'running';
        }
        disconnectRemoteAudioFallback();
        const source = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = muted ? 0 : 1.0;
        source.connect(gain);
        gain.connect(ctx.destination);
        remoteAudioFallbackSourceRef.current = source;
        remoteAudioFallbackGainRef.current = gain;
        remoteAudioFallbackStreamIdRef.current = streamKey;
        return ctx.state === 'running';
      } catch {
        return false;
      }
    },
    [ensurePlaybackAudioContext, disconnectRemoteAudioFallback]
  );

  const bindAndPlayMedia = React.useCallback(
    (el: HTMLMediaElement | null, stream: MediaStream | null, muted: boolean) => {
      if (!el || !stream || stream.getTracks().length === 0) return;
      const isRemoteAudioEl = el === remoteAudioRef.current;
      try {
        if (el.srcObject !== stream) {
          el.srcObject = stream;
        }
        el.muted = muted;
        if (!muted) {
          el.volume = 1.0;
        }
        if (isRemoteAudioEl && muted) {
          if (remoteAudioFallbackGainRef.current) {
            remoteAudioFallbackGainRef.current.gain.value = 0;
          }
          setAudioPlaybackBlocked(false);
          return;
        }
        if (el.paused) {
          const playPromise = el.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise
              .then(() => {
                if (isRemoteAudioEl) {
                  // Native <audio> succeeded -> tear down Web Audio fallback to prevent double audio
                  disconnectRemoteAudioFallback();
                  setAudioPlaybackBlocked(false);
                }
              })
              .catch(() => {
                if (isRemoteAudioEl) {
                  const fallbackRunning = attachRemoteAudioFallback(stream, muted);
                  setAudioPlaybackBlocked(!fallbackRunning);
                }
              });
          }
        } else if (isRemoteAudioEl) {
          disconnectRemoteAudioFallback();
          setAudioPlaybackBlocked(false);
        }
      } catch {
        if (isRemoteAudioEl) {
          const fallbackRunning = attachRemoteAudioFallback(stream, muted);
          setAudioPlaybackBlocked(!fallbackRunning);
        }
      }
    },
    [attachRemoteAudioFallback, disconnectRemoteAudioFallback]
  );

  const playRelayAudioChunk = React.useCallback(
    (audioDataUrl: string) => {
      if (!audioDataUrl || !callMetaRef.current.isSpeakerOn) return;

      const fallbackDomPlay = () => {
        try {
          if (!relayFallbackAudioRef.current) {
            relayFallbackAudioRef.current = new Audio();
          }
          const el = relayFallbackAudioRef.current;
          el.src = audioDataUrl;
          el.volume = 1.0;
          el.muted = false;
          el.play().catch(() => {
            setAudioPlaybackBlocked(true);
          });
        } catch {
          // Ignore fallback audio element error
        }
      };

      const ctx = ensurePlaybackAudioContext();
      const rawBuffer = dataUrlToArrayBuffer(audioDataUrl);
      if (!ctx || !rawBuffer) {
        fallbackDomPlay();
        return;
      }

      const scheduleOnContext = () => {
        if (ctx.state !== 'running') {
          fallbackDomPlay();
          return;
        }
        ctx
          .decodeAudioData(rawBuffer)
          .then((audioBuffer) => {
            if (!callMetaRef.current.isSpeakerOn || ctx.state !== 'running') {
              fallbackDomPlay();
              return;
            }
            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            const gainNode = ctx.createGain();

            const adaptiveLookahead =
              networkQualityRef.current === 'low'
                ? 0.075
                : networkQualityRef.current === 'good'
                ? 0.052
                : 0.038;

            const now = ctx.currentTime;
            if (
              nextAudioPlayTimeRef.current < now ||
              nextAudioPlayTimeRef.current > now + 0.85
            ) {
              nextAudioPlayTimeRef.current = now + adaptiveLookahead;
            }

            const queuedAheadSec = nextAudioPlayTimeRef.current - now;
            const playbackRate =
              queuedAheadSec > 0.38 ? 1.07 : queuedAheadSec > 0.24 ? 1.035 : 1.0;
            source.playbackRate.value = playbackRate;

            const startAt = nextAudioPlayTimeRef.current;
            const effectiveDur = audioBuffer.duration / playbackRate;
            const fadeSec = Math.min(0.007, effectiveDur * 0.12);
            gainNode.gain.setValueAtTime(0.01, startAt);
            gainNode.gain.linearRampToValueAtTime(1.18, startAt + fadeSec);
            if (effectiveDur > fadeSec * 2) {
              gainNode.gain.setValueAtTime(1.18, startAt + effectiveDur - fadeSec);
              gainNode.gain.linearRampToValueAtTime(0.01, startAt + effectiveDur);
            }

            const masterTarget = getCallAudioMasterOutputNode(ctx);
            source.connect(gainNode);
            gainNode.connect(masterTarget);
            source.start(startAt);
            nextAudioPlayTimeRef.current = startAt + Math.max(0.02, effectiveDur - 0.007);
          })
          .catch(() => {
            fallbackDomPlay();
          });
      };

      if (ctx.state === 'suspended') {
        ctx
          .resume()
          .then(scheduleOnContext)
          .catch(() => {
            fallbackDomPlay();
          });
      } else {
        scheduleOnContext();
      }
    },
    [ensurePlaybackAudioContext]
  );

  const drawIncomingRelayFrameToCanvas = React.useCallback((frameDataUrl: string) => {
    const img = new window.Image();
    img.decoding = 'async';
    const paintToCanvas = () => {
      const canvasEl = remoteRelayCanvasRef.current;
      if (!canvasEl || img.naturalWidth === 0 || img.naturalHeight === 0) return;
      if (canvasEl.width !== img.naturalWidth || canvasEl.height !== img.naturalHeight) {
        canvasEl.width = img.naturalWidth;
        canvasEl.height = img.naturalHeight;
      }
      const ctx = canvasEl.getContext('2d', { alpha: false });
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.globalAlpha = 1.0;
      ctx.drawImage(img, 0, 0, canvasEl.width, canvasEl.height);

      if (!hasRelayVideoRef.current) {
        hasRelayVideoRef.current = true;
        setHasRelayVideo(true);
      }
      if (!webrtcInboundVideoActiveRef.current) {
        setIsRelayActive(true);
      }
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(paintToCanvas).catch(paintToCanvas);
      } else {
        paintToCanvas();
      }
    };
    img.src = frameDataUrl;
  }, []);

  const stopAllStreams = React.useCallback(() => {
    if (analyserFrameRef.current !== null) {
      window.cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    nextAudioPlayTimeRef.current = 0;
    webrtcInboundAudioActiveRef.current = false;
    webrtcBidirectionalAudioHealthyRef.current = false;
    webrtcBidirectionalVideoHealthyRef.current = false;
    lastInboundAudioBytesRef.current = 0;
    lastOutboundAudioBytesRef.current = 0;
    lastSentVideoFramesRef.current = 0;
    bidirectionalAudioStreakRef.current = 0;
    bidirectionalVideoStreakRef.current = 0;
    lastAudioRxPacketAtMsRef.current = 0;
    smoothedRttMsRef.current = null;
    lastTierChangeAtMsRef.current = 0;
    lastStatsUiPushAtMsRef.current = 0;
    lastReportedRttRef.current = null;
    lastReportedLossRef.current = 0;
    callConnectedAtLocalRef.current = 0;
    disconnectRemoteAudioFallback();
    if (relayFallbackAudioRef.current) {
      try {
        relayFallbackAudioRef.current.pause();
        relayFallbackAudioRef.current.src = '';
      } catch {
        // Ignore
      }
    }
    if (relayMediaRecorderRef.current) {
      try {
        if (relayMediaRecorderRef.current.state !== 'inactive') {
          relayMediaRecorderRef.current.stop();
        }
      } catch {
        // Ignore recorder stop error
      }
      relayMediaRecorderRef.current = null;
    }
    if (relayAudioStreamRef.current) {
      relayAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      relayAudioStreamRef.current = null;
    }
    if (visualizerStreamRef.current) {
      visualizerStreamRef.current.getTracks().forEach((t) => t.stop());
      visualizerStreamRef.current = null;
    }
    if (peerConnectionRef.current) {
      const pcToClose = peerConnectionRef.current as RTCPeerConnection & {
        __cleanupNet?: () => void;
        __iceRestart?: () => Promise<void>;
      };
      try {
        pcToClose.__cleanupNet?.();
        pcToClose.__cleanupNet = undefined;
        pcToClose.__iceRestart = undefined;
        pcToClose.ontrack = null;
        pcToClose.onicecandidate = null;
        pcToClose.oniceconnectionstatechange = null;
        pcToClose.onconnectionstatechange = null;
        pcToClose.close();
      } catch {
        // Ignore close errors
      }
      peerConnectionRef.current = null;
    }
    if (vocalDspCleanupRef.current) {
      try {
        vocalDspCleanupRef.current();
      } catch {
        // Ignore
      }
      vocalDspCleanupRef.current = null;
    }
    if (rawHardwareStreamRef.current) {
      rawHardwareStreamRef.current.getTracks().forEach((t) => t.stop());
      rawHardwareStreamRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    if (iceRestartTimerRef.current !== null) {
      window.clearTimeout(iceRestartTimerRef.current);
      iceRestartTimerRef.current = null;
    }
    const relayCanvas = remoteRelayCanvasRef.current;
    if (relayCanvas) {
      const ctx = relayCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, relayCanvas.width, relayCanvas.height);
      }
      relayCanvas.width = 0;
      relayCanvas.height = 0;
    }
    if (remoteVideoRef.current) {
      try {
        remoteVideoRef.current.pause();
        remoteVideoRef.current.srcObject = null;
        remoteVideoRef.current.load();
      } catch {
        // Ignore video reset error
      }
    }
    if (localVideoRef.current) {
      try {
        localVideoRef.current.pause();
        localVideoRef.current.srcObject = null;
        localVideoRef.current.load();
      } catch {
        // Ignore video reset error
      }
    }
    hasRelayVideoRef.current = false;
    lastPlayedRemoteAudioSeqRef.current = 0;
    lastRenderedRemoteVideoSeqRef.current = 0;
    remoteAudioStreamRef.current = null;
    remoteVideoStreamRef.current = null;
    remoteDescSetRef.current = false;
    settingRemoteDescRef.current = false;
    webrtcInboundVideoActiveRef.current = false;
    lastDecodedVideoFramesRef.current = 0;
    lastFreezeCountRef.current = 0;
    lastRelayedVideoTimeRef.current = -1;
    lastRelayPushAtMsRef.current = 0;
    lastVideoAdvanceAtMsRef.current = 0;
    lastIceRestartAtMsRef.current = 0;
    lastAppliedOfferSdpRef.current = '';
    lastAppliedAnswerSdpRef.current = '';
    addedIceCandidatesRef.current.clear();
    pendingIceCandidatesRef.current = [];
    isAudioPushInFlightRef.current = false;
    isVideoPushInFlightRef.current = false;
    audioPushStartedAtRef.current = 0;
    videoPushStartedAtRef.current = 0;
    pendingAudioChunkDataRef.current = null;
    releaseCallAudioOutput();
  }, [disconnectRemoteAudioFallback]);

  // Acoustic pulse ring is driven from WebRTC stats audioLevel inside statsCheckInterval
  // so we never clone the hardware mic track or spawn a second AudioContext on mobile browsers.
  const attachVoiceActivityMeter = React.useCallback((_stream: MediaStream) => {
    void _stream;
  }, []);

  // Acquire local MediaStream + initialize WebRTC PeerConnection + Firestore signaling
  React.useEffect(() => {
    if (!open || !conversationId) {
      stopAllStreams();
      return;
    }

    let cancelled = false;
    closedByRemoteRef.current = false;
    elapsedRef.current = 0;
    localAudioSeqRef.current = 0;
    localVideoSeqRef.current = 0;
    lastPlayedRemoteAudioSeqRef.current = 0;
    lastRenderedRemoteVideoSeqRef.current = 0;
    isAudioPushInFlightRef.current = false;
    isVideoPushInFlightRef.current = false;
    audioPushStartedAtRef.current = 0;
    videoPushStartedAtRef.current = 0;
    pendingAudioChunkDataRef.current = null;
    webrtcInboundVideoActiveRef.current = false;
    lastDecodedVideoFramesRef.current = 0;
    lastVideoAdvanceAtMsRef.current = 0;
    lastAppliedOfferSdpRef.current = '';
    lastAppliedAnswerSdpRef.current = '';
    const sessionStartedAtMs = Date.now();
    const initialCanvas = remoteRelayCanvasRef.current;
    if (initialCanvas) {
      const ctx = initialCanvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, initialCanvas.width, initialCanvas.height);
      }
      initialCanvas.width = 0;
      initialCanvas.height = 0;
    }

    // Pre-warm playback AudioContext on call modal mount
    ensurePlaybackAudioContext();

    const meta = callMetaRef.current;
    const callId = meta.incomingSession?.callId || buildCallDocId(conversationId);
    activeCallIdRef.current = callId;
    let unsubscribeSignaling: (() => void) | null = null;
    let unsubscribeRemoteRelay: (() => void) | null = null;

    const setupCall = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setCallState(role === 'receiver' ? 'connected' : 'ringing');
      setIsMicMuted(false);
      setIsVideoEnabled(mode === 'video');
      setIsScreenSharing(false);
      setHasRemoteVideo(false);
      hasRelayVideoRef.current = false;
      setHasRelayVideo(false);
      setIsRelayActive(false);
      setHasLocalVideo(false);
      setConnectedAtMs(role === 'receiver' ? Date.now() : 0);
      setIsCallRecording(false);
      setRecordingActorId('');
      setRecordingActorLabel('');
      setConnectionFailed(false);
      setAudioPlaybackBlocked(false);
      setFetchedPeerAvatar(null);
      prevRecordingStateRef.current = false;

      // 0. ZERO-DELAY PRE-RING OR INSTANT RECEIVER ACK:
      // Track preRingPromise so initiateOutgoingCallSession awaits it before writing offerSdp!
      const initialMeta = callMetaRef.current;
      const initialParticipants = initialMeta.participantsKey
        ? initialMeta.participantsKey.split(',').filter(Boolean)
        : [];
      let preRingPromise: Promise<unknown> = Promise.resolve();

      if (role === 'caller' && currentUserId && initialParticipants.length >= 2) {
        preRingPromise = preRingOutgoingCallSession({
          conversationId,
          callerId: currentUserId,
          callerName: initialMeta.currentUserName || 'Silica User',
          callerAvatar: initialMeta.currentUserAvatar,
          conversationTitle: initialMeta.title,
          participants: initialParticipants,
          mode,
        });
      } else if (role === 'receiver') {
        // Immediately notify caller that receiver answered (0ms state transition while camera warms up)
        void acknowledgeIncomingCallAccepted({
          callId,
          receiverId: currentUserId || 'receiver',
        });
      }

      // Subscribe immediately to isolated remote media relay shards (fresh frames only for this session)
      unsubscribeRemoteRelay = subscribeToRemoteRelayMedia({
        callId,
        role,
        sessionStartedAtMs,
        onVideoFrame: (frameDataUrl, seq) => {
          if (cancelled || seq <= lastRenderedRemoteVideoSeqRef.current) return;
          lastRenderedRemoteVideoSeqRef.current = seq;
          drawIncomingRelayFrameToCanvas(frameDataUrl);
        },
        onAudioChunk: (audioDataUrl, seq) => {
          if (cancelled || seq <= lastPlayedRemoteAudioSeqRef.current) return;
          lastPlayedRemoteAudioSeqRef.current = seq;
          if (!webrtcInboundAudioActiveRef.current && callMetaRef.current.isSpeakerOn) {
            setIsRelayActive(true);
            playRelayAudioChunk(audioDataUrl);
          }
        },
      });

      // 1. Acquire local camera/microphone with 720p max (avoids 1080p 20-30fps webcam lock) targeting 60fps & 48kHz vocal audio
      let rawStream: MediaStream | null = null;
      try {
        rawStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: { ideal: true },
            noiseSuppression: { ideal: true },
            autoGainControl: { ideal: true },
            channelCount: { ideal: 1 },
            sampleRate: { ideal: 48000 },
            sampleSize: { ideal: 16 },
            ...({ latency: { ideal: 0.01 } } as MediaTrackConstraints),
          },
          video:
            mode === 'video'
              ? {
                  width: { ideal: 1280, max: 1280 },
                  height: { ideal: 720, max: 720 },
                  frameRate: { ideal: 60, min: 30, max: 60 },
                  facingMode: 'user',
                }
              : false,
        });
      } catch {
        if (mode === 'video') {
          try {
            rawStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
              video: {
                width: { ideal: 960, max: 1280 },
                height: { ideal: 540, max: 720 },
                frameRate: { ideal: 50, min: 24, max: 60 },
                facingMode: 'user',
              },
            });
          } catch {
            try {
              rawStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                  echoCancellation: true,
                  noiseSuppression: true,
                  autoGainControl: true,
                },
                video: {
                  width: { ideal: 640 },
                  height: { ideal: 480 },
                  frameRate: { ideal: 30 },
                },
              });
            } catch {
              try {
                rawStream = await navigator.mediaDevices.getUserMedia({
                  audio: true,
                  video: false,
                });
                setIsVideoEnabled(false);
              } catch {
                rawStream = null;
              }
            }
          }
        } else {
          try {
            rawStream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
          } catch {
            rawStream = null;
          }
        }
      }

      if (cancelled) {
        rawStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      const localStream: MediaStream | null = rawStream;
      if (rawStream) {
        rawHardwareStreamRef.current = rawStream;
        localStream!.getAudioTracks().forEach((track) => {
          try {
            if ('contentHint' in track) {
              track.contentHint = 'speech';
            }
          } catch {
            // Ignore
          }
        });
        localStream!.getVideoTracks().forEach((track) => {
          try {
            if ('contentHint' in track) {
              track.contentHint = 'motion';
            }
            if (typeof track.applyConstraints === 'function') {
              void track
                .applyConstraints({
                  width: { ideal: 1280, max: 1280 },
                  height: { ideal: 720, max: 720 },
                  frameRate: { ideal: 60, min: 30, max: 60 },
                })
                .catch(() => {});
            }
          } catch {
            // Ignore
          }
        });

        localStreamRef.current = localStream;
        const hasVid = localStream!.getVideoTracks().length > 0;
        setHasLocalVideo(hasVid);
        if (hasVid) {
          bindAndPlayMedia(localVideoRef.current, localStream, true);
        }
        attachVoiceActivityMeter(localStream!);
        setStreamRevision((n) => n + 1);
      }

      // 2. Fetch short-lived TURN credentials from /api/turn-credentials and initialize RTCPeerConnection
      const iceServers = await fetchAuthenticatedTurnIceServers().catch(() => RTC_ICE_SERVERS);
      if (cancelled) return;
      const pc = new RTCPeerConnection({
        iceServers,
        iceCandidatePoolSize: 6,
        bundlePolicy: 'max-bundle',
        rtcpMuxPolicy: 'require',
      });
      peerConnectionRef.current = pc;

      const remoteTracksMap = new Map<string, MediaStreamTrack>();
      let isSignalingDocReady = false;
      const localCandidatesBuffer: string[] = [];

      const syncRemoteTracksToDom = () => {
        if (cancelled) return;
        const activeTracks = Array.from(remoteTracksMap.values()).filter(
          (t) => t.readyState !== 'ended'
        );
        if (activeTracks.length === 0) return;

        const audioTracks = activeTracks.filter((t) => t.kind === 'audio');
        const videoTracks = activeTracks.filter((t) => t.kind === 'video');

        if (audioTracks.length > 0) {
          const currentAudioIds = (remoteAudioStreamRef.current?.getTracks() || [])
            .map((t) => t.id)
            .sort()
            .join(',');
          const nextAudioIds = audioTracks
            .map((t) => t.id)
            .sort()
            .join(',');
          if (!remoteAudioStreamRef.current || currentAudioIds !== nextAudioIds) {
            remoteAudioStreamRef.current = new MediaStream(audioTracks);
          }
          // Single-path native <audio> playback keeps hardware AEC aligned with zero double-audio echo/stutter.
          bindAndPlayMedia(
            remoteAudioRef.current,
            remoteAudioStreamRef.current,
            !callMetaRef.current.isSpeakerOn
          );
        }

        if (videoTracks.length > 0) {
          const currentVideoIds = (remoteVideoStreamRef.current?.getTracks() || [])
            .map((t) => t.id)
            .sort()
            .join(',');
          const nextVideoIds = videoTracks
            .map((t) => t.id)
            .sort()
            .join(',');
          if (!remoteVideoStreamRef.current || currentVideoIds !== nextVideoIds) {
            remoteVideoStreamRef.current = new MediaStream(videoTracks);
          }
          bindAndPlayMedia(remoteVideoRef.current, remoteVideoStreamRef.current, true);
        }

        applyAdaptiveReceiverJitterBuffer(pc, networkQualityRef.current);
        setStreamRevision((n) => n + 1);
      };

      pc.ontrack = (event) => {
        applyAdaptiveReceiverJitterBuffer(pc, networkQualityRef.current);

        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : [event.track];

        incomingTracks.forEach((track) => {
          remoteTracksMap.set(track.id, track);
          track.onunmute = () => {
            syncRemoteTracksToDom();
          };
          track.onmute = () => {
            if (track.kind === 'video') {
              webrtcInboundVideoActiveRef.current = false;
              setHasRemoteVideo(false);
            }
          };
          track.onended = () => {
            remoteTracksMap.delete(track.id);
            const stillHasVideo = Array.from(remoteTracksMap.values()).some(
              (t) => t.kind === 'video' && t.readyState === 'live' && !t.muted
            );
            if (!stillHasVideo) {
              webrtcInboundVideoActiveRef.current = false;
              setHasRemoteVideo(false);
            }
            syncRemoteTracksToDom();
          };
        });

        syncRemoteTracksToDom();
      };

      const triggerProperCallerIceRestart = async () => {
        if (cancelled || role !== 'caller' || pc.signalingState === 'closed') return;
        try {
          const restartOffer = await pc.createOffer({ iceRestart: true });
          const enhancedOffer: RTCSessionDescriptionInit = {
            type: restartOffer.type,
            sdp: enhanceSdpForSmoothMedia(restartOffer.sdp || ''),
          };
          await pc.setLocalDescription(enhancedOffer);
          const finalOffer = pc.localDescription || enhancedOffer;
          const offerJson = JSON.stringify(finalOffer);
          lastAppliedOfferSdpRef.current = offerJson;
          lastAppliedAnswerSdpRef.current = '';
          remoteDescSetRef.current = false;
          await publishIceRestartOffer({
            callId,
            offerSdp: offerJson,
          });
        } catch {
          // Ignore transient ICE restart error
        }
      };

      pc.oniceconnectionstatechange = () => {
        if (cancelled) return;
        const state = pc.iceConnectionState;
        if (iceRestartTimerRef.current !== null) {
          window.clearTimeout(iceRestartTimerRef.current);
          iceRestartTimerRef.current = null;
        }

        if (state === 'connected' || state === 'completed') {
          setConnectionFailed(false);
          setConnectedAtMs((prev) => (prev > 0 ? prev : Date.now()));
          setCallState('connected');
          applyAdaptiveSenderParameters({
            pc,
            tier: networkQualityRef.current,
            isScreenSharing: callMetaRef.current.isScreenSharing,
          });
          applyAdaptiveReceiverJitterBuffer(pc, networkQualityRef.current);
          syncRemoteTracksToDom();
        } else if (state === 'failed') {
          webrtcInboundVideoActiveRef.current = false;
          setHasRemoteVideo(false);
          setConnectionFailed(true);
          if (role === 'caller' && Date.now() - lastIceRestartAtMsRef.current > 3500) {
            lastIceRestartAtMsRef.current = Date.now();
            void triggerProperCallerIceRestart();
          }
        } else if (state === 'disconnected') {
          // Tolerate brief mobile Wi-Fi/4G handoffs without blanking live video immediately
          iceRestartTimerRef.current = window.setTimeout(() => {
            if (
              !cancelled &&
              (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed')
            ) {
              webrtcInboundVideoActiveRef.current = false;
              setHasRemoteVideo(false);
              setConnectionFailed(true);
              if (role === 'caller' && Date.now() - lastIceRestartAtMsRef.current > 3500) {
                lastIceRestartAtMsRef.current = Date.now();
                void triggerProperCallerIceRestart();
              }
            }
          }, 4500);
        }
      };

      // WebKit / Safari parity: catch connectionState failures even when iceConnectionState lingers
      pc.onconnectionstatechange = () => {
        if (cancelled) return;
        if (pc.connectionState === 'connected') {
          setConnectionFailed(false);
          applyAdaptiveSenderParameters({
            pc,
            tier: networkQualityRef.current,
            isScreenSharing: callMetaRef.current.isScreenSharing,
          });
          applyAdaptiveReceiverJitterBuffer(pc, networkQualityRef.current);
        } else if (pc.connectionState === 'failed') {
          webrtcInboundVideoActiveRef.current = false;
          setHasRemoteVideo(false);
          setConnectionFailed(true);
          if (role === 'caller' && Date.now() - lastIceRestartAtMsRef.current > 3000) {
            lastIceRestartAtMsRef.current = Date.now();
            void triggerProperCallerIceRestart();
          }
        }
      };

      // Proactive Wi-Fi <-> 4G/5G handoff listener: recover immediately instead of waiting for ICE timeout
      const handleNetworkHandoff = () => {
        if (cancelled || pc.signalingState === 'closed') return;
        if (
          role === 'caller' &&
          pc.signalingState === 'stable' &&
          Date.now() - lastIceRestartAtMsRef.current > 2500
        ) {
          lastIceRestartAtMsRef.current = Date.now();
          void triggerProperCallerIceRestart();
        }
      };
      const navConn =
        typeof navigator !== 'undefined' && 'connection' in navigator
          ? (navigator.connection as EventTarget | undefined)
          : undefined;
      window.addEventListener('online', handleNetworkHandoff);
      navConn?.addEventListener('change', handleNetworkHandoff);
      const cleanupNetworkListeners = () => {
        window.removeEventListener('online', handleNetworkHandoff);
        navConn?.removeEventListener('change', handleNetworkHandoff);
      };
      (
        pc as unknown as {
          __cleanupNet?: () => void;
          __iceRestart?: () => Promise<void>;
        }
      ).__cleanupNet = cleanupNetworkListeners;
      (
        pc as unknown as {
          __iceRestart?: () => Promise<void>;
        }
      ).__iceRestart = triggerProperCallerIceRestart;

      pc.onicecandidate = (event) => {
        if (!event.candidate || cancelled) return;
        const candidateJson = JSON.stringify(event.candidate.toJSON());
        if (!isSignalingDocReady) {
          localCandidatesBuffer.push(candidateJson);
          return;
        }
        void addCallIceCandidate({
          callId,
          role,
          candidateJson,
        });
      };

      // Add local media tracks (or fallback recvonly transceivers)
      const addedAudio =
        localStream &&
        localStream.getAudioTracks().length > 0 &&
        localStream.getAudioTracks().map((track) => pc.addTrack(track, localStream!));
      if (!addedAudio || addedAudio.length === 0) {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // Ignore
        }
      }

      const addedVideo =
        localStream &&
        localStream.getVideoTracks().length > 0 &&
        localStream.getVideoTracks().map((track) => pc.addTrack(track, localStream!));
      if (!addedVideo || addedVideo.length === 0) {
        try {
          // Always register a video transceiver even on audio calls so upgrading to screen share or camera works smoothly
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch {
          // Ignore
        }
      }

      // Prefer hardware-friendly H.264 / VP8 over heavy software VP9 / AV1 and apply smooth encoding defaults
      applySmoothVideoCodecPreferences(pc);
      applyAdaptiveSenderParameters({
        pc,
        tier: networkQualityRef.current,
        isScreenSharing: callMetaRef.current.isScreenSharing,
      });

      const flushPendingIceCandidates = async () => {
        if (!remoteDescSetRef.current || !pc.remoteDescription) return;
        const queued = [...pendingIceCandidatesRef.current];
        pendingIceCandidatesRef.current = [];
        for (const item of queued) {
          if (addedIceCandidatesRef.current.has(item.raw)) continue;
          try {
            await pc.addIceCandidate(new RTCIceCandidate(item.init));
            addedIceCandidatesRef.current.add(item.raw);
          } catch {
            // Ignore duplicate/stale ICE candidate
          }
        }
      };

      const applyRemoteCandidates = async (candidateJsonList: string[]) => {
        for (const rawJson of candidateJsonList) {
          if (!rawJson || addedIceCandidatesRef.current.has(rawJson)) continue;
          try {
            const parsed = JSON.parse(rawJson) as RTCIceCandidateInit;
            if (remoteDescSetRef.current && pc.remoteDescription && !settingRemoteDescRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(parsed));
              addedIceCandidatesRef.current.add(rawJson);
            } else {
              if (!pendingIceCandidatesRef.current.some((p) => p.raw === rawJson)) {
                pendingIceCandidatesRef.current.push({ raw: rawJson, init: parsed });
              }
            }
          } catch {
            // Re-queue candidate if remoteDescription is still transitioning
          }
        }
      };

      const flushBufferedLocalCandidates = async () => {
        isSignalingDocReady = true;
        const buffered = [...localCandidatesBuffer];
        localCandidatesBuffer.length = 0;
        for (const candidateJson of buffered) {
          await addCallIceCandidate({
            callId,
            role,
            candidateJson,
          });
        }
      };

      const answerRemoteOfferSdp = async (
        rawOfferSdp: string,
        callerCandidates: string[]
      ) => {
        if (
          !rawOfferSdp ||
          rawOfferSdp === lastAppliedOfferSdpRef.current ||
          settingRemoteDescRef.current ||
          pc.signalingState === 'closed'
        ) {
          return;
        }
        settingRemoteDescRef.current = true;
        try {
          const offerDesc = JSON.parse(rawOfferSdp) as RTCSessionDescriptionInit;
          await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
          lastAppliedOfferSdpRef.current = rawOfferSdp;
          remoteDescSetRef.current = true;
          settingRemoteDescRef.current = false;

          await applyRemoteCandidates(callerCandidates || []);
          await flushPendingIceCandidates();

          const answer = await pc.createAnswer();
          const enhancedAnswer: RTCSessionDescriptionInit = {
            type: answer.type,
            sdp: enhanceSdpForSmoothMedia(answer.sdp || ''),
          };
          await pc.setLocalDescription(enhancedAnswer);

          if (cancelled) return;
          const finalAnswer = pc.localDescription || enhancedAnswer;
          const initialCandidates = [...localCandidatesBuffer];
          localCandidatesBuffer.length = 0;

          await answerIncomingCallSession({
            callId,
            receiverId: currentUserId || 'receiver',
            answerSdp: JSON.stringify(finalAnswer),
            initialCandidates,
          });
          await flushBufferedLocalCandidates();
          setConnectedAtMs((prev) => (prev > 0 ? prev : Date.now()));
          setCallState('connected');
          syncRemoteTracksToDom();
        } catch {
          remoteDescSetRef.current = Boolean(pc.remoteDescription);
          settingRemoteDescRef.current = false;
        }
      };

      // 3. Branch by Role: Caller creates Offer & updates pre-ring doc; Receiver answers Offer
      const latestMeta = callMetaRef.current;
      const participantsList = latestMeta.participantsKey
        ? latestMeta.participantsKey.split(',').filter(Boolean)
        : [];

      if (role === 'caller') {
        try {
          // Ensure pre-ring write completed first so initiateOutgoingCallSession never races with it
          await preRingPromise;
          if (cancelled) return;

          const offer = await pc.createOffer();
          const enhancedOffer: RTCSessionDescriptionInit = {
            type: offer.type,
            sdp: enhanceSdpForSmoothMedia(offer.sdp || ''),
          };
          await pc.setLocalDescription(enhancedOffer);

          if (cancelled) return;
          const finalOffer = pc.localDescription || enhancedOffer;
          const offerJson = JSON.stringify(finalOffer);
          lastAppliedOfferSdpRef.current = offerJson;
          const initialCandidates = [...localCandidatesBuffer];
          localCandidatesBuffer.length = 0;

          if (currentUserId && participantsList.length >= 2) {
            await initiateOutgoingCallSession({
              conversationId,
              callerId: currentUserId,
              callerName: latestMeta.currentUserName || 'Silica User',
              callerAvatar: latestMeta.currentUserAvatar,
              conversationTitle: latestMeta.title,
              participants: participantsList,
              mode,
              offerSdp: offerJson,
              initialCandidates,
            });
          }
          await flushBufferedLocalCandidates();
        } catch (err) {
          console.warn('Call offer initialization warning:', err);
        }
      } else {
        const fetchedSession = await fetchCallSession(callId);
        const sessionDoc = fetchedSession || latestMeta.incomingSession;
        if (sessionDoc?.offerSdp) {
          await answerRemoteOfferSdp(sessionDoc.offerSdp, sessionDoc.callerCandidates || []);
        }
      }

      // 4. Subscribe to real-time call signaling updates in Firestore (/calls/{callId})
      unsubscribeSignaling = subscribeToCallSession(callId, async (session) => {
        if (!session || cancelled) return;

        // Mandatory Call Recording Disclosure Sync (Notifies BOTH participants immediately)
        const nextRecording = Boolean(session.isRecording);
        const incomingActorId = session.recordingActorId || '';
        const incomingActor = session.recordingActorName || '';
        if (nextRecording !== prevRecordingStateRef.current) {
          prevRecordingStateRef.current = nextRecording;
          setIsCallRecording(nextRecording);
          setRecordingActorId(nextRecording ? incomingActorId : '');
          setRecordingActorLabel(nextRecording ? incomingActor : '');
          announceCallRecordingState(nextRecording);
        } else if (nextRecording) {
          setRecordingActorId((prev) => (prev === incomingActorId ? prev : incomingActorId));
          setRecordingActorLabel((prev) => (prev === incomingActor ? prev : incomingActor));
        }

        if (session.status === 'declined' || session.status === 'ended') {
          if (!closedByRemoteRef.current) {
            closedByRemoteRef.current = true;
            playCallDisconnectSfx(true);
            if (session.status === 'declined' && role === 'caller') {
              toast.info(`${callMetaRef.current.title} declined the call.`);
            }
            setCallState('ending');
            stopAllStreams();
            onCloseRef.current(elapsedRef.current, mode);
          }
          return;
        }

        if (role === 'caller') {
          if (session.status === 'accepted') {
            setConnectedAtMs((prev) => (prev > 0 ? prev : Date.now()));
            setCallState('connected');
          }
          if (
            session.answerSdp &&
            session.answerSdp !== lastAppliedAnswerSdpRef.current &&
            !settingRemoteDescRef.current &&
            pc.signalingState !== 'closed'
          ) {
            settingRemoteDescRef.current = true;
            try {
              const answerDesc = JSON.parse(session.answerSdp) as RTCSessionDescriptionInit;
              await pc.setRemoteDescription(new RTCSessionDescription(answerDesc));
              lastAppliedAnswerSdpRef.current = session.answerSdp;
              remoteDescSetRef.current = true;
              settingRemoteDescRef.current = false;
              await flushPendingIceCandidates();
              syncRemoteTracksToDom();
            } catch {
              remoteDescSetRef.current = Boolean(pc.remoteDescription);
              settingRemoteDescRef.current = false;
            }
          }
          if (session.calleeCandidates?.length > 0) {
            await applyRemoteCandidates(session.calleeCandidates);
            await flushPendingIceCandidates();
          }
        } else {
          if (session.offerSdp && session.offerSdp !== lastAppliedOfferSdpRef.current) {
            await answerRemoteOfferSdp(session.offerSdp, session.callerCandidates || []);
          }
          if (session.callerCandidates?.length > 0) {
            await applyRemoteCandidates(session.callerCandidates);
            await flushPendingIceCandidates();
          }
        }
      });
    };

    void setupCall();

    return () => {
      cancelled = true;
      const pcExt = peerConnectionRef.current as
        | (RTCPeerConnection & { __cleanupNet?: () => void })
        | null;
      pcExt?.__cleanupNet?.();
      if (unsubscribeSignaling) {
        unsubscribeSignaling();
      }
      if (unsubscribeRemoteRelay) {
        unsubscribeRemoteRelay();
      }
      stopAllStreams();
    };
  }, [
    open,
    mode,
    role,
    conversationId,
    currentUserId,
    retryNonce,
    stopAllStreams,
    attachVoiceActivityMeter,
    bindAndPlayMedia,
    ensurePlaybackAudioContext,
    playRelayAudioChunk,
    drawIncomingRelayFrameToCanvas,
  ]);

  // 6. Outgoing Hybrid Real-Time Media Relay Engine + Real-Time WebRTC Video Liveness Watchdog
  React.useEffect(() => {
    if (!open || callState !== 'connected') return;

    let active = true;
    const callId = activeCallIdRef.current || buildCallDocId(conversationId);
    const canvas = document.createElement('canvas');
    canvas.width = 160;
    canvas.height = 212;
    const ctx = canvas.getContext('2d', { alpha: false });

    const getActiveParticipants = (): string[] => {
      const key = callMetaRef.current.participantsKey;
      return key ? key.split(',').filter(Boolean) : currentUserId ? [currentUserId] : [];
    };

    const flushAudioChunkPacket = (audioDataUrl: string) => {
      if (!active || !audioDataUrl.startsWith('data:audio/')) return;
      const now = Date.now();
      // 950ms in-flight watchdog prevents a slow 4G packet from ever blocking the audio queue
      if (isAudioPushInFlightRef.current && now - audioPushStartedAtRef.current < 950) {
        pendingAudioChunkDataRef.current = audioDataUrl;
        return;
      }

      isAudioPushInFlightRef.current = true;
      audioPushStartedAtRef.current = now;
      localAudioSeqRef.current += 1;

      void pushCallAudioRelayChunk({
        callId,
        role,
        audioChunk: audioDataUrl,
        audioSeq: localAudioSeqRef.current,
        senderId: currentUserId,
        participants: getActiveParticipants(),
        mode,
      }).finally(() => {
        isAudioPushInFlightRef.current = false;
        const bufferedNext = pendingAudioChunkDataRef.current;
        if (bufferedNext && active) {
          pendingAudioChunkDataRef.current = null;
          flushAudioChunkPacket(bufferedNext);
        }
      });
    };

    const rawAudioTrack = localStreamRef.current?.getAudioTracks()[0];
    let sliceTimeoutId: number | null = null;
    let retryMuteTimeoutId: number | null = null;

    if (rawAudioTrack && typeof MediaRecorder !== 'undefined') {
      try {
        const clonedAudioStream = new MediaStream([rawAudioTrack.clone()]);
        relayAudioStreamRef.current = clonedAudioStream;

        const mimeCandidates = [
          'audio/webm;codecs=opus',
          'audio/webm',
          'audio/mp4',
          'audio/ogg;codecs=opus',
        ];
        const supportedMime =
          mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

        callConnectedAtLocalRef.current = Date.now();
        const startNextVoiceSlice = () => {
          if (!active || !relayAudioStreamRef.current) return;

          // Give native WebRTC ICE 3.5s to establish cleanly before cloning mic audio into MediaRecorder
          // so startup never contends with Android/iOS hardware audio or encoder CPU.
          const pc = peerConnectionRef.current;
          const isWebRtcConnected =
            pc && (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed');
          const insideGraceWindow = Date.now() - callConnectedAtLocalRef.current < 3500;
          if (
            callMetaRef.current.isMicMuted ||
            (insideGraceWindow && pc && pc.iceConnectionState !== 'failed') ||
            (isWebRtcConnected && webrtcBidirectionalAudioHealthyRef.current)
          ) {
            retryMuteTimeoutId = window.setTimeout(startNextVoiceSlice, 450);
            return;
          }

          try {
            const rec = supportedMime
              ? new MediaRecorder(relayAudioStreamRef.current, {
                  mimeType: supportedMime,
                  audioBitsPerSecond: 14000,
                })
              : new MediaRecorder(relayAudioStreamRef.current);
            relayMediaRecorderRef.current = rec;
            const chunks: BlobPart[] = [];
            rec.ondataavailable = (ev) => {
              if (ev.data && ev.data.size > 0) {
                chunks.push(ev.data);
              }
            };
            rec.onstop = () => {
              if (active) {
                startNextVoiceSlice();
              }
              if (!active || chunks.length === 0 || callMetaRef.current.isMicMuted) return;

              const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
              if (blob.size < 60 || blob.size > 38000) return;

              const reader = new FileReader();
              reader.onloadend = () => {
                if (!active || typeof reader.result !== 'string') return;
                flushAudioChunkPacket(reader.result);
              };
              reader.readAsDataURL(blob);
            };
            rec.start();
            sliceTimeoutId = window.setTimeout(() => {
              try {
                if (rec.state !== 'inactive') {
                  rec.stop();
                }
              } catch {
                if (active) startNextVoiceSlice();
              }
            }, 520);
          } catch {
            retryMuteTimeoutId = window.setTimeout(startNextVoiceSlice, 520);
          }
        };

        startNextVoiceSlice();
      } catch {
        // Fallback when MediaRecorder is unavailable
      }
    }

    // Verify real WebRTC bidirectional audio & video RTP liveness every 800ms
    // Eliminates the "1 Frame Held For 10 Seconds" bug by keeping the live relay active until BOTH inbound and outbound RTP are confirmed flowing!
    const statsCheckInterval = window.setInterval(async () => {
      if (!active) return;
      const pc = peerConnectionRef.current;

      const navConn =
        typeof navigator !== 'undefined'
          ? (
              navigator as Navigator & {
                connection?: { effectiveType?: string; rtt?: number; downlink?: number };
              }
            ).connection
          : undefined;
      const effectiveType = navConn?.effectiveType || '';
      const navRtt = typeof navConn?.rtt === 'number' && navConn.rtt > 0 ? navConn.rtt : null;
      const isSlowRadio =
        effectiveType === 'slow-2g' ||
        effectiveType === '2g' ||
        effectiveType === '3g' ||
        (typeof navConn?.downlink === 'number' && navConn.downlink > 0 && navConn.downlink < 1.2);

      if (!pc || (pc.iceConnectionState !== 'connected' && pc.iceConnectionState !== 'completed')) {
        webrtcInboundAudioActiveRef.current = false;
        webrtcBidirectionalAudioHealthyRef.current = false;
        webrtcBidirectionalVideoHealthyRef.current = false;
        bidirectionalAudioStreakRef.current = 0;
        bidirectionalVideoStreakRef.current = 0;
        if (webrtcInboundVideoActiveRef.current) {
          webrtcInboundVideoActiveRef.current = false;
          setHasRemoteVideo(false);
        }
        setIsRelayActive(true);

        // Periodic 4G ICE Auto-Recovery when PeerConnection is stuck in failed/disconnected on caller
        const nowMs = Date.now();
        if (
          pc &&
          role === 'caller' &&
          (pc.iceConnectionState === 'failed' ||
            pc.iceConnectionState === 'disconnected' ||
            pc.connectionState === 'failed') &&
          pc.signalingState === 'stable' &&
          nowMs - lastIceRestartAtMsRef.current > 4800
        ) {
          lastIceRestartAtMsRef.current = nowMs;
          const pcWithHelper = pc as RTCPeerConnection & {
            __iceRestart?: () => Promise<void>;
          };
          if (pcWithHelper.__iceRestart) {
            void pcWithHelper.__iceRestart();
          }
        }

        const fallbackQuality: 'excellent' | 'good' | 'low' =
          isSlowRadio || (navRtt !== null && navRtt > 240) ? 'low' : 'good';
        networkQualityRef.current = fallbackQuality;
        setNetworkQuality(fallbackQuality);
        if (navRtt !== null) setNetworkRttMs(navRtt);
        return;
      }

      try {
        const stats = await pc.getStats();
        let currentAudioBytes = 0;
        let currentOutboundAudioBytes = 0;
        let currentVideoFramesDecoded = 0;
        let currentVideoFramesSent = 0;
        let hasSucceededCandidatePair = false;
        let measuredRttMs: number | null = navRtt;
        let totalPacketsReceived = 0;
        let totalPacketsLost = 0;
        let maxJitterMs = 0;
        let currentFreezeCount = 0;
        let qualityLimitationReason: string = 'none';
        let localAudioLevel = 0;

        stats.forEach((report) => {
          if (
            report.type === 'media-source' &&
            report.kind === 'audio' &&
            typeof (report as { audioLevel?: number }).audioLevel === 'number'
          ) {
            localAudioLevel = Math.max(
              localAudioLevel,
              (report as { audioLevel?: number }).audioLevel || 0
            );
          }
          if (
            report.type === 'inbound-rtp' &&
            (report.kind === 'audio' || report.mediaType === 'audio') &&
            typeof report.bytesReceived === 'number'
          ) {
            currentAudioBytes += report.bytesReceived;
          }
          if (
            report.type === 'outbound-rtp' &&
            (report.kind === 'audio' || report.mediaType === 'audio') &&
            typeof report.bytesSent === 'number'
          ) {
            currentOutboundAudioBytes += report.bytesSent;
          }
          if (
            report.type === 'inbound-rtp' &&
            (report.kind === 'video' || report.mediaType === 'video')
          ) {
            if (typeof report.framesDecoded === 'number') {
              currentVideoFramesDecoded += report.framesDecoded;
            }
            const fc = (report as { freezeCount?: number }).freezeCount;
            if (typeof fc === 'number') {
              currentFreezeCount += fc;
            }
          }
          if (
            report.type === 'outbound-rtp' &&
            (report.kind === 'video' || report.mediaType === 'video')
          ) {
            if (typeof report.framesSent === 'number') {
              currentVideoFramesSent += report.framesSent;
            } else if (typeof report.packetsSent === 'number') {
              currentVideoFramesSent += report.packetsSent;
            }
            const lim = (report as { qualityLimitationReason?: string }).qualityLimitationReason;
            if (lim === 'cpu' || lim === 'bandwidth') {
              qualityLimitationReason = lim;
            }
          }
          if (report.type === 'inbound-rtp') {
            if (typeof report.packetsReceived === 'number') {
              totalPacketsReceived += report.packetsReceived;
            }
            if (typeof report.packetsLost === 'number' && report.packetsLost > 0) {
              totalPacketsLost += report.packetsLost;
            }
            if (typeof report.jitter === 'number' && report.jitter > 0) {
              maxJitterMs = Math.max(maxJitterMs, Math.round(report.jitter * 1000));
            }
          }
          if (
            report.type === 'candidate-pair' &&
            (report.state === 'succeeded' || report.nominated)
          ) {
            hasSucceededCandidatePair = true;
            if (typeof report.currentRoundTripTime === 'number') {
              measuredRttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          }
        });

        const nowMs = Date.now();
        const audioDelta = currentAudioBytes - lastInboundAudioBytesRef.current;
        const outboundAudioDelta = currentOutboundAudioBytes - lastOutboundAudioBytesRef.current;
        lastInboundAudioBytesRef.current = currentAudioBytes;
        lastOutboundAudioBytesRef.current = currentOutboundAudioBytes;

        if (audioDelta > 0) {
          lastAudioRxPacketAtMsRef.current = nowMs;
        }

        if (acousticPulseRingRef.current) {
          const scale = !callMetaRef.current.isMicMuted
            ? 1 + Math.min(0.42, localAudioLevel * 0.9)
            : 1.06;
          acousticPulseRingRef.current.style.transform = `scale3d(${scale.toFixed(3)}, ${scale.toFixed(3)}, 1)`;
        }

        const domAudioPlaying = Boolean(
          (remoteAudioRef.current &&
            !remoteAudioRef.current.paused &&
            (remoteAudioRef.current.currentTime > 0 || currentAudioBytes > 0)) ||
            remoteAudioFallbackSourceRef.current
        );
        // DTX-safe liveness: quiet speech pauses won't falsely trigger MediaRecorder/Firestore relay writes!
        const recentAudioRx =
          currentAudioBytes > 0 && nowMs - lastAudioRxPacketAtMsRef.current < 4500;
        const inboundAudioFlowing = (audioDelta > 0 || recentAudioRx) && domAudioPlaying;
        webrtcInboundAudioActiveRef.current = inboundAudioFlowing;

        if (
          inboundAudioFlowing &&
          (outboundAudioDelta > 0 || currentOutboundAudioBytes > 0) &&
          hasSucceededCandidatePair
        ) {
          bidirectionalAudioStreakRef.current = Math.min(10, bidirectionalAudioStreakRef.current + 1);
        } else {
          bidirectionalAudioStreakRef.current = 0;
        }
        webrtcBidirectionalAudioHealthyRef.current = bidirectionalAudioStreakRef.current >= 2;

        // Check if native WebRTC video frames are actively decoding AND sending
        const videoFramesDelta = currentVideoFramesDecoded - lastDecodedVideoFramesRef.current;
        const videoSentDelta = currentVideoFramesSent - lastSentVideoFramesRef.current;
        const freezeDelta = Math.max(0, currentFreezeCount - lastFreezeCountRef.current);
        lastDecodedVideoFramesRef.current = currentVideoFramesDecoded;
        lastSentVideoFramesRef.current = currentVideoFramesSent;
        lastFreezeCountRef.current = currentFreezeCount;

        if (videoFramesDelta > 0) {
          lastVideoAdvanceAtMsRef.current = nowMs;
          if (!webrtcInboundVideoActiveRef.current) {
            webrtcInboundVideoActiveRef.current = true;
            setHasRemoteVideo(true);
            setIsRelayActive(false);
          }
        } else if (
          webrtcInboundVideoActiveRef.current &&
          nowMs - lastVideoAdvanceAtMsRef.current > 3800
        ) {
          // Only fall back to relay canvas after a real 3.8s video stall (prevents jarring flashing)
          webrtcInboundVideoActiveRef.current = false;
          setHasRemoteVideo(false);
          setIsRelayActive(true);
        }

        if (
          videoFramesDelta > 0 &&
          (videoSentDelta > 0 || !callMetaRef.current.isVideoEnabled) &&
          hasSucceededCandidatePair
        ) {
          bidirectionalVideoStreakRef.current = Math.min(10, bidirectionalVideoStreakRef.current + 1);
        } else if (nowMs - lastVideoAdvanceAtMsRef.current > 3800) {
          bidirectionalVideoStreakRef.current = 0;
        }
        webrtcBidirectionalVideoHealthyRef.current = bidirectionalVideoStreakRef.current >= 2;

        const rxDelta = Math.max(0, totalPacketsReceived - lastPacketsReceivedRef.current);
        const lostDelta = Math.max(0, totalPacketsLost - lastPacketsLostRef.current);
        lastPacketsReceivedRef.current = totalPacketsReceived;
        lastPacketsLostRef.current = totalPacketsLost;
        const totalWindowPackets = rxDelta + lostDelta;
        const lossPct =
          totalWindowPackets > 5 ? Math.round((lostDelta / totalWindowPackets) * 100) : 0;

        // Smooth RTT with EMA so transient single-packet spikes never cause bitrate ping-pong stutter
        if (measuredRttMs !== null) {
          smoothedRttMsRef.current =
            smoothedRttMsRef.current === null
              ? measuredRttMs
              : Math.round(smoothedRttMsRef.current * 0.65 + measuredRttMs * 0.35);
        }
        const effectiveRtt = smoothedRttMsRef.current ?? measuredRttMs;

        // Dual-threshold hysteresis tuned to preserve 50-60fps video unless congestion is genuinely severe
        const currentTier = networkQualityRef.current;
        const isCpuOrBwConstrained =
          qualityLimitationReason === 'cpu' || qualityLimitationReason === 'bandwidth';
        const isHighJitter = maxJitterMs >= 110;
        const isModerateJitter = maxJitterMs >= 55;
        let targetTier: CallNetworkQualityTier = currentTier;

        if (currentTier === 'excellent') {
          if (
            isSlowRadio ||
            lossPct >= 8 ||
            isHighJitter ||
            freezeDelta >= 3 ||
            (effectiveRtt !== null && effectiveRtt > 340)
          ) {
            targetTier = 'low';
          } else if (
            lossPct >= 3 ||
            isModerateJitter ||
            freezeDelta >= 2 ||
            isCpuOrBwConstrained ||
            (effectiveRtt !== null && effectiveRtt > 180)
          ) {
            targetTier = 'good';
          }
        } else if (currentTier === 'good') {
          if (
            isSlowRadio ||
            lossPct >= 8 ||
            isHighJitter ||
            freezeDelta >= 3 ||
            (effectiveRtt !== null && effectiveRtt > 350) ||
            qualityLimitationReason === 'cpu'
          ) {
            targetTier = 'low';
          } else if (
            !isSlowRadio &&
            lossPct < 2 &&
            !isModerateJitter &&
            freezeDelta === 0 &&
            !isCpuOrBwConstrained &&
            (effectiveRtt === null || effectiveRtt < 130)
          ) {
            targetTier = 'excellent';
          }
        } else {
          if (
            !isSlowRadio &&
            lossPct < 3 &&
            !isHighJitter &&
            freezeDelta === 0 &&
            qualityLimitationReason !== 'cpu' &&
            (effectiveRtt === null || effectiveRtt < 240)
          ) {
            targetTier = 'good';
          }
        }

        const tierRank: Record<CallNetworkQualityTier, number> = {
          low: 0,
          good: 1,
          excellent: 2,
        };
        const isDowngrade = tierRank[targetTier] < tierRank[currentTier];
        const minDwellMs = isDowngrade ? 1600 : 5000;
        const tierChanged =
          targetTier !== currentTier &&
          nowMs - lastTierChangeAtMsRef.current >= minDwellMs;

        if (tierChanged) {
          lastTierChangeAtMsRef.current = nowMs;
          networkQualityRef.current = targetTier;
          setNetworkQuality(targetTier);
          applyAdaptiveSenderParameters({
            pc,
            tier: targetTier,
            isScreenSharing: callMetaRef.current.isScreenSharing,
          });
          applyAdaptiveReceiverJitterBuffer(pc, targetTier);
        }

        // Throttle stats React state updates so the heavy video call modal stays silky smooth (zero 800ms thrash)
        const rttDelta =
          effectiveRtt === null || lastReportedRttRef.current === null
            ? 999
            : Math.abs(effectiveRtt - lastReportedRttRef.current);
        const lossDelta = Math.abs(lossPct - lastReportedLossRef.current);
        if (
          tierChanged ||
          (nowMs - lastStatsUiPushAtMsRef.current >= 2400 && (rttDelta >= 18 || lossDelta >= 1))
        ) {
          lastStatsUiPushAtMsRef.current = nowMs;
          lastReportedRttRef.current = effectiveRtt;
          lastReportedLossRef.current = lossPct;
          setPacketLossPct(lossPct);
          setNetworkRttMs(effectiveRtt);
        }
      } catch {
        webrtcInboundAudioActiveRef.current = false;
        webrtcBidirectionalAudioHealthyRef.current = false;
        webrtcBidirectionalVideoHealthyRef.current = false;
      }
    }, 800);

    // Watchdog-protected non-blocking WebP/JPEG video frame relay loop (paused when native WebRTC is healthy)
    const pushEncodedFrameDataUrl = (frameDataUrl: string, startedAtMs: number) => {
      if (!active || !frameDataUrl || !frameDataUrl.startsWith('data:image/')) {
        isVideoPushInFlightRef.current = false;
        return;
      }
      localVideoSeqRef.current += 1;
      void pushCallVideoRelayFrame({
        callId,
        role,
        videoFrame: frameDataUrl,
        videoSeq: localVideoSeqRef.current,
        senderId: currentUserId,
        participants: getActiveParticipants(),
        mode,
      }).finally(() => {
        isVideoPushInFlightRef.current = false;
      });
      lastRelayPushAtMsRef.current = startedAtMs;
    };

    const videoRelayInterval = window.setInterval(() => {
      if (!active) return;

      const now = Date.now();
      const isLowNet = networkQualityRef.current === 'low';
      // Adaptive cadence keeps fallback smooth on good networks and congestion-free on weak radios
      const minCadenceMs = isLowNet ? 380 : 180;
      if (now - lastRelayPushAtMsRef.current < minCadenceMs) {
        return;
      }

      // 760ms in-flight watchdog: if a previous frame push is still waiting on a slow 4G packet, release lock
      if (isVideoPushInFlightRef.current && now - videoPushStartedAtRef.current < 760) {
        return;
      }

      const pc = peerConnectionRef.current;
      const iceState = pc?.iceConnectionState || 'new';
      // Give native WebRTC ICE 3.5s to ramp up to 50-60fps before triggering CPU-heavy canvas relay snapshots
      if (
        callConnectedAtLocalRef.current > 0 &&
        now - callConnectedAtLocalRef.current < 3500 &&
        iceState !== 'failed'
      ) {
        return;
      }
      // Only pause outgoing relay frames when BOTH inbound & outbound WebRTC video RTP have been verified healthy
      const isDirectWebRtcVideoHealthy =
        (iceState === 'connected' || iceState === 'completed') &&
        webrtcBidirectionalVideoHealthyRef.current;

      if (isDirectWebRtcVideoHealthy) {
        return;
      }

      const vidEl = localVideoRef.current;
      const meta = callMetaRef.current;
      if (
        ctx &&
        vidEl &&
        (meta.isVideoEnabled || meta.isScreenSharing) &&
        vidEl.readyState >= 2 &&
        vidEl.videoWidth > 0 &&
        vidEl.videoHeight > 0
      ) {
        // Skip encoding unchanged duplicate video frames to save CPU and bandwidth
        if (
          vidEl.currentTime > 0 &&
          vidEl.currentTime === lastRelayedVideoTimeRef.current
        ) {
          return;
        }
        lastRelayedVideoTimeRef.current = vidEl.currentTime;

        try {
          const isLandscape = vidEl.videoWidth >= vidEl.videoHeight || meta.isScreenSharing;
          const targetW = meta.isScreenSharing
            ? isLowNet
              ? 480
              : 640
            : isLandscape
            ? isLowNet
              ? 320
              : 480
            : isLowNet
            ? 240
            : 360;
          const targetH = meta.isScreenSharing
            ? isLowNet
              ? 270
              : 360
            : isLandscape
            ? isLowNet
              ? 240
              : 360
            : isLowNet
            ? 320
            : 480;
          const compressQuality = meta.isScreenSharing
            ? isLowNet
              ? 0.56
              : 0.72
            : isLowNet
            ? 0.5
            : 0.68;

          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = isLowNet ? 'low' : 'medium';
          ctx.drawImage(vidEl, 0, 0, canvas.width, canvas.height);
          const currentFilter = activeFaceFilterRef.current;
          if (currentFilter !== 'none' && !meta.isScreenSharing && faceTrackerRef.current) {
            const nowMs = performance.now();
            const anchor = faceTrackerRef.current.update(vidEl, nowMs);
            renderFaceFilterOverlay(
              ctx,
              canvas.width,
              canvas.height,
              currentFilter,
              anchor,
              nowMs
            );
          }

          isVideoPushInFlightRef.current = true;
          videoPushStartedAtRef.current = now;

          // Offload WebP/JPEG compression off the main UI thread via async toBlob()
          if (typeof canvas.toBlob === 'function') {
            canvas.toBlob(
              (blob) => {
                if (!blob || !active) {
                  isVideoPushInFlightRef.current = false;
                  return;
                }
                const reader = new FileReader();
                reader.onloadend = () => {
                  if (typeof reader.result === 'string') {
                    pushEncodedFrameDataUrl(reader.result, now);
                  } else {
                    isVideoPushInFlightRef.current = false;
                  }
                };
                reader.onerror = () => {
                  isVideoPushInFlightRef.current = false;
                };
                reader.readAsDataURL(blob);
              },
              'image/webp',
              compressQuality
            );
          } else {
            let frameDataUrl = canvas.toDataURL('image/webp', compressQuality);
            if (!frameDataUrl.startsWith('data:image/webp')) {
              frameDataUrl = canvas.toDataURL('image/jpeg', compressQuality);
            }
            pushEncodedFrameDataUrl(frameDataUrl, now);
          }
        } catch {
          isVideoPushInFlightRef.current = false;
        }
      }
    }, 180);

    return () => {
      active = false;
      window.clearInterval(statsCheckInterval);
      window.clearInterval(videoRelayInterval);
      if (sliceTimeoutId !== null) {
        window.clearTimeout(sliceTimeoutId);
      }
      if (retryMuteTimeoutId !== null) {
        window.clearTimeout(retryMuteTimeoutId);
      }
      if (relayMediaRecorderRef.current) {
        try {
          if (relayMediaRecorderRef.current.state !== 'inactive') {
            relayMediaRecorderRef.current.stop();
          }
        } catch {
          // Ignore
        }
        relayMediaRecorderRef.current = null;
      }
      if (relayAudioStreamRef.current) {
        relayAudioStreamRef.current.getTracks().forEach((t) => t.stop());
        relayAudioStreamRef.current = null;
      }
    };
  }, [open, callState, conversationId, currentUserId, mode, role]);

  // Keep media elements bound and playing whenever stream/layout state changes
  React.useEffect(() => {
    const activeLocalStream = screenStreamRef.current || localStreamRef.current;
    if (localVideoRef.current && activeLocalStream) {
      bindAndPlayMedia(localVideoRef.current, activeLocalStream, true);
    }
    if (remoteVideoRef.current && remoteVideoStreamRef.current) {
      bindAndPlayMedia(remoteVideoRef.current, remoteVideoStreamRef.current, true);
    }
    if (remoteAudioRef.current && remoteAudioStreamRef.current) {
      bindAndPlayMedia(remoteAudioRef.current, remoteAudioStreamRef.current, !isSpeakerOn);
    }
  }, [
    isVideoEnabled,
    isMinimized,
    isScreenSharing,
    hasRemoteVideo,
    hasLocalVideo,
    isSpeakerOn,
    streamRevision,
    bindAndPlayMedia,
  ]);

  // Subtle outgoing dual-tone ringing pulse while waiting for recipient to answer
  React.useEffect(() => {
    if (!open || callState !== 'ringing' || role !== 'caller') return;
    playOutgoingRingSfx();
    const ringTimer = window.setInterval(() => {
      playOutgoingRingSfx();
    }, 2800);
    return () => window.clearInterval(ringTimer);
  }, [open, callState, role]);

  const toggleCallRecording = () => {
    const callId = activeCallIdRef.current || buildCallDocId(conversationId);
    const currentActorId = currentUserId || '';
    const currentActorName = currentUserName || 'Participant';

    // Strict Call Recording Ownership: Only the participant who started the call recording can stop it!
    if (isCallRecording) {
      const isStartedByOtherUser =
        (recordingActorId && currentActorId && recordingActorId !== currentActorId) ||
        (!recordingActorId &&
          recordingActorLabel &&
          recordingActorLabel !== currentActorName);

      if (isStartedByOtherUser) {
        toast.error(
          `Only ${recordingActorLabel || 'the participant who started recording'} can stop this call recording.`
        );
        return;
      }
    }

    const nextRec = !isCallRecording;
    prevRecordingStateRef.current = nextRec;
    setIsCallRecording(nextRec);
    setRecordingActorId(nextRec ? currentActorId : '');
    setRecordingActorLabel(nextRec ? currentActorName : '');
    announceCallRecordingState(nextRec);
    void updateCallRecordingStatus({
      callId,
      isRecording: nextRec,
      actorId: currentActorId,
      actorName: currentActorName,
    });
    if (nextRec) {
      toast.warning('🔴 Call Recording Active — Only you can stop your call recording.');
    } else {
      toast.info('Call recording stopped.');
    }
  };

  const toggleMic = () => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    if (rawHardwareStreamRef.current) {
      rawHardwareStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.getSenders().forEach((sender) => {
        if (sender.track && sender.track.kind === 'audio') {
          sender.track.enabled = !nextMuted;
        }
      });
    }
  };

  const renegotiateLiveVideoTrackOnPeerConnection = async (track: MediaStreamTrack) => {
    const pc = peerConnectionRef.current;
    if (!pc || pc.signalingState === 'closed') return;
    const callId = activeCallIdRef.current || buildCallDocId(conversationId);

    const existingVideoSender = pc
      .getSenders()
      .find((s) => s.track?.kind === 'video');
    if (existingVideoSender) {
      await existingVideoSender.replaceTrack(track);
      applyAdaptiveSenderParameters({
        pc,
        tier: networkQualityRef.current,
        isScreenSharing: callMetaRef.current.isScreenSharing,
      });
      return;
    }

    // Check if there is a recvonly video transceiver we can upgrade to sendrecv
    const videoTransceiver = pc
      .getTransceivers()
      .find(
        (t) =>
          t.receiver?.track?.kind === 'video' ||
          t.sender?.track?.kind === 'video'
      );
    if (videoTransceiver) {
      try {
        await videoTransceiver.sender.replaceTrack(track);
        videoTransceiver.direction = 'sendrecv';
      } catch {
        if (localStreamRef.current) {
          pc.addTrack(track, localStreamRef.current);
        }
      }
    } else if (localStreamRef.current) {
      pc.addTrack(track, localStreamRef.current);
    }

    // Renegotiate SDP offer if we are the caller or in stable state
    if (pc.signalingState === 'stable') {
      try {
        const newOffer = await pc.createOffer();
        const enhancedOffer: RTCSessionDescriptionInit = {
          type: newOffer.type,
          sdp: enhanceSdpForSmoothMedia(newOffer.sdp || ''),
        };
        await pc.setLocalDescription(enhancedOffer);
        const finalOffer = pc.localDescription || enhancedOffer;
        const offerJson = JSON.stringify(finalOffer);
        lastAppliedOfferSdpRef.current = offerJson;
        lastAppliedAnswerSdpRef.current = '';
        remoteDescSetRef.current = false;
        await publishIceRestartOffer({
          callId,
          offerSdp: offerJson,
        });
      } catch {
        // Hybrid relay canvas automatically streams screen-share/video frames in parallel
      }
    }
  };

  const toggleVideo = async () => {
    const nextVideo = !isVideoEnabled;
    if (nextVideo) {
      const existingVideoTracks = localStreamRef.current?.getVideoTracks() || [];
      if (existingVideoTracks.length > 0) {
        existingVideoTracks.forEach((t) => {
          t.enabled = true;
        });
        if (peerConnectionRef.current) {
          applyAdaptiveSenderParameters({
            pc: peerConnectionRef.current,
            tier: networkQualityRef.current,
            isScreenSharing: callMetaRef.current.isScreenSharing,
          });
        }
        setIsVideoEnabled(true);
        setHasLocalVideo(true);
        setStreamRevision((n) => n + 1);
      } else {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: {
              width: { ideal: 1280, max: 1280 },
              height: { ideal: 720, max: 720 },
              frameRate: { ideal: 60, min: 30, max: 60 },
              facingMode: 'user',
            },
          });
          const videoTrack = camStream.getVideoTracks()[0];
          if (videoTrack) {
            try {
              if ('contentHint' in videoTrack) {
                videoTrack.contentHint = 'motion';
              }
            } catch {
              // Ignore
            }
            if (localStreamRef.current) {
              localStreamRef.current.addTrack(videoTrack);
            } else {
              localStreamRef.current = camStream;
            }
            await renegotiateLiveVideoTrackOnPeerConnection(videoTrack);
            bindAndPlayMedia(localVideoRef.current, localStreamRef.current, true);
            setIsVideoEnabled(true);
            setHasLocalVideo(true);
            setStreamRevision((n) => n + 1);
          }
        } catch {
          toast.error('Camera permission denied or camera unavailable.');
        }
      }
    } else {
      localStreamRef.current?.getVideoTracks().forEach((t) => {
        t.enabled = false;
      });
      setIsVideoEnabled(false);
    }
  };

  const toggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      const camTrack = localStreamRef.current?.getVideoTracks()[0];
      if (camTrack && peerConnectionRef.current) {
        const sender = peerConnectionRef.current
          .getSenders()
          .find((s) => s.track?.kind === 'video');
        if (sender) {
          void sender.replaceTrack(camTrack);
        }
        applyAdaptiveSenderParameters({
          pc: peerConnectionRef.current,
          tier: networkQualityRef.current,
          isScreenSharing: false,
        });
      }
      setIsScreenSharing(false);
      if (!camTrack) {
        setIsVideoEnabled(false);
      }
      if (localVideoRef.current && localStreamRef.current) {
        bindAndPlayMedia(localVideoRef.current, localStreamRef.current, true);
      }
      setStreamRevision((n) => n + 1);
      toast.info('Screen sharing stopped.');
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function'
    ) {
      toast.error('Screen sharing is not supported on this browser.');
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { ideal: 1920, max: 1920 },
          height: { ideal: 1080, max: 1080 },
          frameRate: { ideal: 60, max: 60 },
        },
        audio: false,
      });
      screenStreamRef.current = displayStream;
      setIsScreenSharing(true);
      setIsVideoEnabled(true);
      setHasLocalVideo(true);

      const screenTrack = displayStream.getVideoTracks()[0];
      if (screenTrack) {
        try {
          if ('contentHint' in screenTrack) {
            screenTrack.contentHint = 'detail';
          }
        } catch {
          // Ignore
        }
        await renegotiateLiveVideoTrackOnPeerConnection(screenTrack);
        if (peerConnectionRef.current) {
          applyAdaptiveSenderParameters({
            pc: peerConnectionRef.current,
            tier: networkQualityRef.current,
            isScreenSharing: true,
          });
        }
      }

      bindAndPlayMedia(localVideoRef.current, displayStream, true);
      setStreamRevision((n) => n + 1);
      toast.success('Screen sharing is now live.');

      if (screenTrack) {
        screenTrack.onended = () => {
          setIsScreenSharing(false);
          screenStreamRef.current = null;
          const camTrack = localStreamRef.current?.getVideoTracks()[0];
          if (camTrack && peerConnectionRef.current) {
            const sender = peerConnectionRef.current
              .getSenders()
              .find((s) => s.track?.kind === 'video');
            if (sender) {
              void sender.replaceTrack(camTrack);
            }
            applyAdaptiveSenderParameters({
              pc: peerConnectionRef.current,
              tier: networkQualityRef.current,
              isScreenSharing: false,
            });
          } else {
            setIsVideoEnabled(false);
          }
          if (localVideoRef.current && localStreamRef.current) {
            bindAndPlayMedia(localVideoRef.current, localStreamRef.current, true);
          }
          setStreamRevision((n) => n + 1);
        };
      }
    } catch {
      // User cancelled screen picker
    }
  };

  React.useEffect(() => {
    const onFullscreenChange = () => {
      setIsBrowserFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);

  const toggleBrowserFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        const el = callStageContainerRef.current || document.documentElement;
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        }
      }
    } catch {
      // Ignore fullscreen permission errors inside restricted iframes
    }
  };

  const handleEndCall = () => {
    playCallDisconnectSfx(true);
    setCallState('ending');
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    if (activeCallIdRef.current) {
      void updateCallSessionStatus(activeCallIdRef.current, 'ended');
    }
    stopAllStreams();
    onClose(
      callState === 'connected' ? elapsedRef.current : 0,
      isVideoEnabled ? 'video' : 'audio'
    );
  };

  if (!open) return null;

  const showLocalVideoFeed = (isVideoEnabled && hasLocalVideo) || isScreenSharing;
  const hasAnyRemoteVideo = hasRemoteVideo || hasRelayVideo;
  const isVideoStageLayout = mode === 'video' || showLocalVideoFeed || hasAnyRemoteVideo;

  const handleForceUnlockAudio = () => {
    unlockCallAudioOutput();
    ensurePlaybackAudioContext();
    if (remoteAudioRef.current && remoteAudioStreamRef.current) {
      bindAndPlayMedia(remoteAudioRef.current, remoteAudioStreamRef.current, !isSpeakerOn);
    } else if (remoteAudioRef.current && remoteAudioRef.current.paused) {
      remoteAudioRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current && remoteVideoRef.current.paused) {
      remoteVideoRef.current.play().catch(() => {});
    }
  };

  // Single persistent <audio> mounted outside isMinimized so toggling PiP NEVER interrupts voice playback
  return (
    <>
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      {isMinimized ? (
        <div className="fixed bottom-5 right-5 z-[95] flex items-center gap-3 rounded-2xl border border-[#A855F7]/40 bg-[#131120]/95 px-4 py-2.5 text-white shadow-[0_12px_40px_rgba(168,85,247,0.35)] backdrop-blur-xl">
          <div className="relative">
            <Avatar src={resolvedAvatarUrl} fallbackText={title} size="sm" status="online" />
            <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.95)] animate-pulse" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate max-w-[8.125rem]">{title}</p>
            <p className="font-mono text-[0.65625rem] text-[#D9F99D]">
              {callState === 'connected' ? (
                <CallDurationTimer
                  active={callState === 'connected'}
                  connectedAtMs={connectedAtMs}
                  elapsedRef={elapsedRef}
                />
              ) : (
                'Ringing...'
              )}
            </p>
          </div>
          <div className="flex items-center gap-1.5 ml-2">
            <button
              type="button"
              onClick={toggleMic}
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors cursor-pointer ${
                isMicMuted ? 'bg-red-500/20 text-red-400' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
              title={isMicMuted ? 'Unmute' : 'Mute'}
            >
              {isMicMuted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setIsMinimized(false)}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors cursor-pointer"
              title="Return to Full Screen Call"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleEndCall}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-red-500 text-white hover:bg-red-600 transition-colors cursor-pointer"
              title="End Call"
            >
              <PhoneOff className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : (
        <div
          ref={callStageContainerRef}
          onPointerDown={() => {
            unlockCallAudioOutput();
            ensurePlaybackAudioContext();
          }}
          onClick={handleForceUnlockAudio}
          className="fixed inset-0 z-[95] flex h-[100dvh] w-[100dvw] items-center justify-center bg-[#090812] animate-in fade-in duration-200"
        >
          <div className="relative flex h-full w-full flex-col justify-between overflow-hidden bg-gradient-to-b from-[#161328] via-[#100E1D] to-[#0A0913] px-4 py-4 sm:px-7 sm:py-6 text-white">
        {/* Ambient Neon Purple Glow Orbs */}
        <div className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#A855F7]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-10 h-64 w-64 rounded-full bg-[#6D5CE7]/15 blur-3xl" />

        {/* Always-Mounted Remote Video Stage (Hardware-Accelerated Native WebRTC Video + Zero-Re-Render Temporal Canvas Relay Stage) */}
        <div
          className={`absolute inset-0 z-0 bg-[#0B0A14] transition-opacity duration-300 ${
            hasAnyRemoteVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted
            disableRemotePlayback
            onLoadedMetadata={(e) => {
              e.currentTarget.play().catch(() => {});
            }}
            onTimeUpdate={(e) => {
              if (e.currentTarget.videoWidth > 0 && e.currentTarget.currentTime > 0) {
                lastVideoAdvanceAtMsRef.current = Date.now();
                if (!webrtcInboundVideoActiveRef.current) {
                  webrtcInboundVideoActiveRef.current = true;
                  setHasRemoteVideo(true);
                }
              }
            }}
            className={`h-full w-full object-cover transform-gpu will-change-transform ${
              hasRemoteVideo ? 'opacity-100' : 'opacity-0 absolute inset-0'
            }`}
          />
          <canvas
            ref={remoteRelayCanvasRef}
            aria-label={`${title} live video`}
            className={`h-full w-full object-cover transform-gpu will-change-transform transition-opacity duration-150 ${
              !hasRemoteVideo && hasRelayVideo
                ? 'opacity-100'
                : 'opacity-0 pointer-events-none absolute inset-0'
            }`}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/80" />
        </div>

        {/* Always-Mounted Single Local Camera Stage (Full-Screen when waiting for remote video, Corner PiP once remote video is active) */}
        <div
          className={
            !showLocalVideoFeed
              ? 'opacity-0 pointer-events-none absolute h-1 w-1 overflow-hidden'
              : hasAnyRemoteVideo
              ? 'absolute bottom-24 right-4 sm:right-6 z-20 h-36 w-28 sm:h-44 sm:w-32 overflow-hidden rounded-2xl border-2 border-[#A855F7]/70 bg-[#141222] shadow-2xl transition-all duration-300 transform-gpu'
              : 'absolute inset-0 z-0 bg-[#0B0A14] transition-all duration-300'
          }
        >
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            disableRemotePlayback
            onLoadedMetadata={(e) => {
              e.currentTarget.play().catch(() => {});
            }}
            className={`h-full w-full object-cover transform-gpu will-change-transform ${
              isScreenSharing ? '' : 'scale-x-[-1]'
            }`}
          />
          {/* 60fps Hardware-Accelerated AR Face Filter Canvas Overlay */}
          <canvas
            ref={localFilterOverlayCanvasRef}
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 h-full w-full object-cover transform-gpu transition-opacity duration-200 ${
              activeFaceFilter !== 'none' && !isScreenSharing ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {activeFaceFilter !== 'none' && !isScreenSharing && hasAnyRemoteVideo && (
            <span className="pointer-events-none absolute top-1.5 left-1.5 z-10 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[0.59375rem] font-bold text-[#D9F99D] backdrop-blur-xs">
              <Sparkles className="h-2.5 w-2.5" />
              <span>
                {VIDEO_FACE_FILTERS.find((f) => f.id === activeFaceFilter)?.shortLabel || 'AR'}
              </span>
            </span>
          )}
          {!hasAnyRemoteVideo && (
            <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/80" />
          )}
        </div>

        {/* Top Bar: Protected Call Badge + Participant Name & Live Timer (Video Calls) + Network Quality & Controls */}
        <div className="relative z-10 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 rounded-full border border-white/12 bg-black/45 px-2.5 sm:px-3.5 py-1.5 backdrop-blur-md shrink-0">
                <Lock className="h-3.5 w-3.5 shrink-0 text-[#D9F99D]" />
                <span className="text-[0.6875rem] font-semibold tracking-wide text-[#E5E0FF] whitespace-nowrap">
                  <span className="hidden sm:inline">High Security </span>Protected Call
                </span>
                <span className="hidden lg:inline text-white/30">|</span>
                <span
                  className="hidden lg:inline-flex items-center gap-1 text-xs"
                  title="End-to-End Verification Key Emojis"
                >
                  {safetyEmojis.map((em, i) => (
                    <span key={i}>{em}</span>
                  ))}
                </span>
              </div>

              {isVideoStageLayout && (
                <div className="flex min-w-0 items-center gap-2 rounded-full border border-white/15 bg-black/50 pl-1.5 pr-3 py-1 backdrop-blur-md shadow-lg">
                  <Avatar
                    src={resolvedAvatarUrl}
                    fallbackText={title}
                    size="xs"
                    showStatus={false}
                    className="h-6 w-6 shrink-0 ring-1 ring-white/30"
                  />
                  <span className="max-w-[9.5rem] sm:max-w-[14rem] truncate text-xs sm:text-sm font-bold tracking-tight text-white">
                    {title}
                  </span>
                  <span className="text-white/30">•</span>
                  {callState === 'ringing' ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-[0.6875rem] font-medium text-[#D5CEFF] whitespace-nowrap">
                      <Radio className="h-3 w-3 text-[#A855F7] animate-pulse" />
                      <span>Ringing...</span>
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[0.71875rem] font-bold text-[#D9F99D] whitespace-nowrap">
                      <ShieldCheck className="h-3 w-3 shrink-0 text-[#D9F99D]" />
                      <CallDurationTimer
                        active={callState === 'connected'}
                        connectedAtMs={connectedAtMs}
                        elapsedRef={elapsedRef}
                      />
                    </span>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {/* Real-Time Network Quality & Low Network Indicator Badge */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.6875rem] font-semibold backdrop-blur-md whitespace-nowrap ${
                  networkQuality === 'low'
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-200 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                    : networkQuality === 'good'
                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                    : 'border-emerald-400/40 bg-emerald-500/15 text-[#D9F99D]'
                }`}
                title={
                  networkQuality === 'low'
                    ? `Low Network (${networkRttMs ?? '--'}ms RTT • ${packetLossPct}% loss) • Adaptive Anti-Jitter Engine Active`
                    : `Network Stable (${networkRttMs ?? '--'}ms RTT)`
                }
              >
                {networkQuality === 'low' ? (
                  <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-300 animate-pulse" />
                ) : (
                  <Wifi className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>
                  {networkQuality === 'low'
                    ? 'Low Network'
                    : networkQuality === 'good'
                    ? 'Good Signal'
                    : 'HD Signal'}
                </span>
                {networkRttMs !== null && (
                  <span className="hidden sm:inline font-mono text-[0.625rem] opacity-80">
                    {networkRttMs}ms
                  </span>
                )}
              </div>

              <div className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#A855F7]/40 bg-[#A855F7]/15 px-2.5 sm:px-3 py-1 text-[0.6875rem] font-semibold text-[#E9D5FF] backdrop-blur-md whitespace-nowrap truncate">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    callState === 'connected'
                      ? 'bg-[#D9F99D] shadow-[0_0_8px_2px_rgba(217,249,157,0.85)]'
                      : 'bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.95)]'
                  } animate-pulse`}
                />
                <span className="truncate">
                  {callState === 'connected'
                    ? isRelayActive || hasRelayVideo
                      ? 'Connected · Hybrid'
                      : 'Connected'
                    : isRecipientOnline
                    ? 'Peer Online'
                    : 'Ringing'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setShowDiagnostics((prev) => !prev)}
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors backdrop-blur-md cursor-pointer ${
                  showDiagnostics
                    ? 'border-[#D9F99D]/60 bg-[#D9F99D]/20 text-[#D9F99D]'
                    : 'border-white/15 bg-black/40 text-white/80 hover:bg-white/15 hover:text-white'
                }`}
                title="Toggle Call Connection & Audio/Video Diagnostics"
                aria-label="Toggle Call Diagnostics"
              >
                <Activity className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => void toggleBrowserFullscreen()}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 hover:bg-white/15 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
                title={isBrowserFullscreen ? 'Exit Browser Full Screen' : 'Enter Full Screen'}
                aria-label="Toggle Full Screen"
              >
                {isBrowserFullscreen ? (
                  <Shrink className="h-3.5 w-3.5" />
                ) : (
                  <Expand className="h-3.5 w-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setIsMinimized(true)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 hover:bg-white/15 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
                title="Minimize to Picture-in-Picture"
                aria-label="Minimize to Picture-in-Picture"
              >
                <Minimize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Mandatory Transparent Call Recording Disclosure Banner (Shown on BOTH participants' screens) */}
          <AnimatePresence>
            {isCallRecording && (
              <motion.div
                key="call-recording-disclosure-banner"
                initial={{ opacity: 0, y: -10, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                role="status"
                aria-live="assertive"
                className="mx-auto flex items-center gap-2.5 rounded-full border border-red-400/70 bg-red-600/90 px-4 py-1.5 text-xs font-bold text-white shadow-[0_0_24px_rgba(239,68,68,0.75)] backdrop-blur-md animate-pulse"
              >
                <span className="h-2.5 w-2.5 rounded-full bg-white shadow-[0_0_8px_#fff]" />
                <span>
                  🔴 Call Recording Active
                  {recordingActorLabel ? ` • Started by ${recordingActorLabel}` : ''}
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* WebRTC Connection Failed State with Retry Action */}
          {connectionFailed && (
            <div className="mx-auto flex flex-wrap items-center justify-center gap-3 rounded-2xl border border-rose-400/60 bg-rose-950/90 px-4 py-2 text-xs font-semibold text-rose-100 shadow-xl backdrop-blur-md">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-rose-300" />
                <span>Connection failed, retry</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setConnectionFailed(false);
                  setRetryNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[0.6875rem] font-bold text-rose-950 shadow-xs transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <span>Retry Connection</span>
              </button>
            </div>
          )}

          {/* Autoplay-Blocked Audio Unlock Prompt */}
          {audioPlaybackBlocked && isSpeakerOn && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleForceUnlockAudio();
              }}
              className="mx-auto inline-flex items-center gap-2 rounded-full border border-emerald-300/60 bg-emerald-600/90 px-4 py-1.5 text-xs font-bold text-white shadow-[0_0_24px_rgba(16,185,129,0.65)] backdrop-blur-md cursor-pointer animate-pulse"
            >
              <Volume2 className="h-4 w-4 shrink-0" />
              <span>Tap to Enable Call Audio</span>
            </button>
          )}

          {/* Low Network Adaptive Optimization Alert Banner */}
          {networkQuality === 'low' && callState === 'connected' && (
            <div className="mx-auto flex items-center gap-2 rounded-full border border-amber-400/40 bg-amber-950/75 px-3.5 py-1 text-[0.6875rem] font-medium text-amber-200 shadow-lg backdrop-blur-md">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                Weak network connection detected ({networkRttMs ? `${networkRttMs}ms` : 'High latency'}) • Adaptive Anti-Jitter Voice & Low-Bandwidth Video active
              </span>
            </div>
          )}
        </div>

        {/* Real-Time WebRTC PeerConnection, ICE Gathering & Media Track Diagnostics Inspector */}
        <WebRtcDiagnosticsOverlay
          open={showDiagnostics}
          onClose={() => setShowDiagnostics(false)}
          role={role}
          callId={incomingSession?.callId || buildCallDocId(conversationId)}
          peerConnectionRef={peerConnectionRef}
          localStreamRef={localStreamRef}
          remoteAudioStreamRef={remoteAudioStreamRef}
          remoteVideoStreamRef={remoteVideoStreamRef}
          localVideoRef={localVideoRef}
          remoteVideoRef={remoteVideoRef}
          remoteAudioRef={remoteAudioRef}
          remoteRelayCanvasRef={remoteRelayCanvasRef}
          relayAudioRxSeqRef={lastPlayedRemoteAudioSeqRef}
          relayAudioTxSeqRef={localAudioSeqRef}
          relayVideoRxSeqRef={lastRenderedRemoteVideoSeqRef}
          relayVideoTxSeqRef={localVideoSeqRef}
          onForcePlayMedia={() => {
            ensurePlaybackAudioContext();
            const activeLocalStream = screenStreamRef.current || localStreamRef.current;
            if (localVideoRef.current && activeLocalStream) {
              bindAndPlayMedia(localVideoRef.current, activeLocalStream, true);
            }
            if (remoteVideoRef.current && remoteVideoStreamRef.current) {
              bindAndPlayMedia(remoteVideoRef.current, remoteVideoStreamRef.current, true);
            }
            if (remoteAudioRef.current && remoteAudioStreamRef.current) {
              bindAndPlayMedia(remoteAudioRef.current, remoteAudioStreamRef.current, !isSpeakerOn);
            }
            setStreamRevision((n) => n + 1);
          }}
        />

        {/* Center Stage: Avatar + Acoustic Ring Pulse + Status */}
        <div className="relative z-10 my-auto flex flex-col items-center text-center">
          {!hasAnyRemoteVideo && !showLocalVideoFeed && (
            <div className="relative mb-5 flex items-center justify-center">
              {/* Zero-Re-Render GPU Composited Acoustic / Ringing Ripple */}
              <div
                ref={acousticPulseRingRef}
                style={{
                  transform: 'scale3d(1.12, 1.12, 1)',
                }}
                className="absolute -inset-4 rounded-full bg-[#A855F7]/20 blur-md transition-transform duration-100 transform-gpu will-change-transform"
              />
              <div className="absolute -inset-2 rounded-full border border-[#A855F7]/40 animate-ping [animation-duration:2.5s]" />

              <div className="relative rounded-full p-1.5 bg-gradient-to-tr from-[#6D5CE7] via-[#A855F7] to-[#D9F99D] shadow-[0_0_32px_rgba(168,85,247,0.55)]">
                <div className="h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-full bg-[#1C1930] flex items-center justify-center">
                  <Avatar
                    src={resolvedAvatarUrl}
                    fallbackText={title}
                    size="xl"
                    status="online"
                    className="!h-full !w-full !min-h-0 !min-w-0 text-2xl"
                  />
                </div>
              </div>
            </div>
          )}

          {!isVideoStageLayout && (
            <>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white drop-shadow-sm">
                {title}
              </h2>

              <div className="mt-1.5 flex items-center gap-2">
                {callState === 'ringing' ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3.5 py-1 text-xs font-medium text-[#D5CEFF] backdrop-blur-md">
                    <Radio className="h-3.5 w-3.5 text-[#A855F7] animate-pulse" />
                    <span>Ringing recipient device...</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full bg-black/50 border border-white/15 px-3.5 py-1 font-mono text-xs font-bold text-[#D9F99D] backdrop-blur-md">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#D9F99D]" />
                    <CallDurationTimer
                      active={callState === 'connected'}
                      connectedAtMs={connectedAtMs}
                      elapsedRef={elapsedRef}
                    />
                    <span className="text-white/30">•</span>
                    <span className="font-sans font-medium text-white/85">HD Voice</span>
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        {/* Bottom Section: AR Face Filters Carousel Tray + Call Control Dock */}
        <div className="relative z-20 mx-auto flex w-full max-w-xl flex-col items-center gap-2.5">
          {/* Interactive Real-Time AR Face Filter Carousel Dock */}
          <AnimatePresence>
            {showFilterTray && (
              <motion.div
                key="ar-face-filter-tray"
                initial={{ opacity: 0, y: 14, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 12, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                className="w-full overflow-hidden rounded-3xl border border-[#A855F7]/40 bg-[#120F22]/90 p-2.5 shadow-[0_16px_45px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
              >
                <div className="mb-2 flex items-center justify-between px-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#D9F99D]" />
                    <span className="text-[0.6875rem] font-extrabold uppercase tracking-wider text-white">
                      Live AR Face Filters
                    </span>
                    <span className="rounded-full bg-[#A855F7]/25 px-2 py-0.5 text-[0.59375rem] font-bold text-[#E9D5FF]">
                      60 FPS Zero-Lag
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFilterTray(false)}
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white/75 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
                    title="Close Face Filters"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
                  {VIDEO_FACE_FILTERS.map((filter) => {
                    const isSelected = activeFaceFilter === filter.id;
                    return (
                      <motion.button
                        key={filter.id}
                        type="button"
                        whileHover={{ y: -2, scale: 1.03 }}
                        whileTap={{ scale: 0.94 }}
                        onClick={(e) => {
                          triggerDockButtonPulse(e.currentTarget);
                          if (!isVideoEnabled && filter.id !== 'none') {
                            void toggleVideo();
                          }
                          setActiveFaceFilter(filter.id);
                          if (filter.id !== 'none') {
                            toast.success(`${filter.emoji} ${filter.label} filter applied!`);
                          }
                        }}
                        className={`relative flex shrink-0 flex-col items-center gap-1 rounded-2xl border px-3 py-2 text-center transition-all cursor-pointer min-w-[4.875rem] ${
                          isSelected
                            ? 'border-[#D9F99D] bg-gradient-to-b from-[#6D5CE7]/45 to-[#A855F7]/35 text-white shadow-[0_0_18px_rgba(217,249,157,0.3)]'
                            : 'border-white/10 bg-white/5 text-white/75 hover:border-white/25 hover:bg-white/10 hover:text-white'
                        }`}
                        title={`${filter.label} (${filter.badge})`}
                      >
                        <span className="text-lg leading-none">{filter.emoji}</span>
                        <span className="text-[0.65625rem] font-bold tracking-tight whitespace-nowrap">
                          {filter.shortLabel}
                        </span>
                        {isSelected && (
                          <motion.span
                            layoutId="active-face-filter-dot"
                            className="h-1 w-4 rounded-full bg-[#D9F99D]"
                          />
                        )}
                      </motion.button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Bottom Control Dock */}
          <div className="mx-auto flex w-full max-w-lg items-center justify-center gap-2.5 sm:gap-3.5 rounded-3xl border border-white/12 bg-black/55 px-4 sm:px-5 py-3.5 shadow-2xl backdrop-blur-xl">
            {/* Mute / Unmute Mic */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                toggleMic();
              }}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
                isMicMuted
                  ? 'bg-red-500/25 text-red-300 ring-1 ring-red-400/40'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
              title={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              aria-label={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
            >
              {isMicMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
            </button>

            {/* Toggle Camera Video */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                void toggleVideo();
              }}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
                isVideoEnabled
                  ? 'bg-[#A855F7] text-white shadow-[0_0_18px_rgba(168,85,247,0.65)]'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
              title={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
              aria-label={isVideoEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
            >
              {isVideoEnabled ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
            </button>

            {/* Toggle Live AR Face Filters Studio (Sunglasses, Pookie, Beard & Mustache, etc.) */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                setShowFilterTray((prev) => !prev);
              }}
              className={`relative flex h-12 w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
                activeFaceFilter !== 'none' || showFilterTray
                  ? 'bg-gradient-to-tr from-[#6D5CE7] via-[#A855F7] to-[#EC4899] text-white shadow-[0_0_20px_rgba(236,72,153,0.6)] ring-2 ring-[#D9F99D]/70'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
              title="Live Video Call Face Filters (Sunglasses, Pookie, Beard & Mustache, Phoenix Crown)"
              aria-label="Toggle Face Filters"
            >
              <Sparkles className="h-5 w-5" />
              {activeFaceFilter !== 'none' && (
                <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#D9F99D] text-[0.625rem] shadow-sm">
                  {VIDEO_FACE_FILTERS.find((f) => f.id === activeFaceFilter)?.emoji || '✨'}
                </span>
              )}
            </button>

            {/* Toggle Screen Share (Enabled across all viewports) */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                void toggleScreenShare();
              }}
              className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
                isScreenSharing
                  ? 'bg-[#D9F99D] text-[#1A2E05] shadow-[0_0_16px_rgba(217,249,157,0.5)]'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
              title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
              aria-label={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            >
              {isScreenSharing ? (
                <MonitorOff className="h-5 w-5" />
              ) : (
                <Monitor className="h-5 w-5" />
              )}
            </button>

            {/* Toggle Transparent Call Recording (Only the starter can stop their own recording) */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                toggleCallRecording();
              }}
              className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
                isCallRecording
                  ? recordingActorId && currentUserId && recordingActorId !== currentUserId
                    ? 'bg-red-900/75 text-red-200 ring-2 ring-red-400/60 opacity-85'
                    : 'bg-red-600 text-white ring-2 ring-red-300 shadow-[0_0_20px_rgba(239,68,68,0.85)] animate-pulse'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
              title={
                isCallRecording
                  ? recordingActorId && currentUserId && recordingActorId !== currentUserId
                    ? `Recording started by ${recordingActorLabel || 'other participant'} (Only they can stop it)`
                    : 'Stop Your Call Recording'
                  : 'Record Call (Notifies both participants)'
              }
              aria-label={isCallRecording ? 'Stop Call Recording' : 'Record Call'}
            >
              <CircleDot className="h-5 w-5" />
            </button>

            {/* Toggle Speaker */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                const nextSpeaker = !isSpeakerOn;
                setIsSpeakerOn(nextSpeaker);
                if (!nextSpeaker && relayFallbackAudioRef.current) {
                  try {
                    relayFallbackAudioRef.current.pause();
                  } catch {
                    // Ignore pause errors
                  }
                }
              }}
              className={`flex h-12 w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
                !isSpeakerOn
                  ? 'bg-amber-500/25 text-amber-300'
                  : 'bg-white/12 text-white hover:bg-white/20'
              }`}
              title={isSpeakerOn ? 'Mute Speaker Output' : 'Enable Speaker Output'}
              aria-label="Toggle Speaker"
            >
              {isSpeakerOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </button>

            {/* End Call */}
            <button
              type="button"
              onClick={(e) => {
                triggerDockButtonPulse(e.currentTarget);
                handleEndCall();
              }}
              className="flex h-12 px-5 items-center justify-center gap-2 rounded-full bg-red-500 font-semibold text-xs text-white shadow-[0_6px_20px_rgba(239,68,68,0.55)] hover:bg-red-600 transition-all active:scale-95 cursor-pointer"
              title="End Call"
              aria-label="End Call"
            >
              <PhoneOff className="h-4 w-4" />
              <span className="hidden sm:inline">End</span>
            </button>
          </div>
        </div>
      </div>
    </div>
      )}
    </>
  );
}
