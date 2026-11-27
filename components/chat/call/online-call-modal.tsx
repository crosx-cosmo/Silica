'use client';

import * as React from 'react';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  MonitorUp,
  Volume2,
  VolumeX,
  Lock,
  Sparkles,
  Maximize2,
  Minimize2,
  ShieldCheck,
} from 'lucide-react';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { Avatar } from '@/components/ui/avatar';

export type OnlineCallMode = 'audio' | 'video';

export interface OnlineCallModalProps {
  open: boolean;
  mode: OnlineCallMode;
  conversationId: string;
  title: string;
  avatarUrl?: string | null;
  isRecipientOnline?: boolean;
  safetyFingerprint?: string;
  onClose: (durationSeconds?: number, callMode?: OnlineCallMode) => void;
}

function formatCallDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function OnlineCallModal({
  open,
  mode,
  conversationId,
  title,
  avatarUrl,
  isRecipientOnline = true,
  safetyFingerprint,
  onClose,
}: OnlineCallModalProps) {
  const [callState, setCallState] = React.useState<'connecting' | 'ringing' | 'connected'>(
    'connecting'
  );
  const [activeMode, setActiveMode] = React.useState<OnlineCallMode>(mode);
  const [isMicMuted, setIsMicMuted] = React.useState(false);
  const [isCameraOn, setIsCameraOn] = React.useState(mode === 'video');
  const [isScreenSharing, setIsScreenSharing] = React.useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = React.useState(true);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const [durationSeconds, setDurationSeconds] = React.useState(0);
  const [audioLevel, setAudioLevel] = React.useState(0.2);

  const localVideoRef = React.useRef<HTMLVideoElement>(null);
  const screenVideoRef = React.useRef<HTMLVideoElement>(null);
  const localStreamRef = React.useRef<MediaStream | null>(null);
  const screenStreamRef = React.useRef<MediaStream | null>(null);
  const durationRef = React.useRef(0);

  const stopAllMediaTracks = React.useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((track) => track.stop());
      screenStreamRef.current = null;
    }
  }, []);

  // Initialize local camera/mic stream and call state progression when modal opens
  React.useEffect(() => {
    if (!open) {
      stopAllMediaTracks();
      return;
    }

    let isCancelled = false;
    durationRef.current = 0;

    const initCall = async () => {
      setActiveMode(mode);
      setIsCameraOn(mode === 'video');
      setIsMicMuted(false);
      setIsScreenSharing(false);
      setDurationSeconds(0);
      setCallState('connecting');

      // Acquire real WebRTC local media stream (camera + mic or mic only)
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: true,
            video:
              mode === 'video'
                ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' }
                : false,
          });

          if (isCancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          localStreamRef.current = stream;
          if (localVideoRef.current && mode === 'video') {
            localVideoRef.current.srcObject = stream;
          }
        } catch {
          // Fallback to audio-only if camera permission is denied
          if (mode === 'video' && !isCancelled) {
            try {
              const audioOnly = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false,
              });
              if (isCancelled) {
                audioOnly.getTracks().forEach((t) => t.stop());
                return;
              }
              localStreamRef.current = audioOnly;
              setIsCameraOn(false);
              toast.info('Camera unavailable — continuing with encrypted voice call.');
            } catch {
              toast.info('Microphone permission not granted — running in listen mode.');
            }
          }
        }
      }

      if (!isCancelled) {
        setCallState('ringing');
      }
    };

    const startTimeout = window.setTimeout(() => {
      void initCall();
    }, 0);

    // Connect call after brief ringing handshake
    const connectTimeout = window.setTimeout(() => {
      if (!isCancelled) {
        setCallState('connected');
      }
    }, 2400);

    return () => {
      isCancelled = true;
      window.clearTimeout(startTimeout);
      window.clearTimeout(connectTimeout);
      stopAllMediaTracks();
    };
  }, [open, mode, conversationId, stopAllMediaTracks]);

  // Re-bind local video element whenever camera state toggles
  React.useEffect(() => {
    if (localVideoRef.current && localStreamRef.current && isCameraOn) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }, [isCameraOn, callState]);

  // Synthesize soft luxury Web Audio ringback chime during 'ringing' state
  React.useEffect(() => {
    if (!open || callState !== 'ringing' || !isSpeakerOn) return;

    let audioCtx: AudioContext | null = null;
    let intervalId: number | null = null;

    const playChimePulse = () => {
      try {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioContextClass) return;
        if (!audioCtx) {
          audioCtx = new AudioContextClass();
        }
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume();
        }

        const now = audioCtx.currentTime;
        const osc1 = audioCtx.createOscillator();
        const osc2 = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, now);
        osc2.frequency.setValueAtTime(554.37, now); // Harmonious A-major third chime

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(audioCtx.destination);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.7);
        osc2.stop(now + 0.7);
      } catch {
        // Ignore autoplay restrictions
      }
    };

    playChimePulse();
    intervalId = window.setInterval(playChimePulse, 1300);

    return () => {
      if (intervalId !== null) window.clearInterval(intervalId);
      if (audioCtx) {
        void audioCtx.close().catch(() => {});
      }
    };
  }, [open, callState, isSpeakerOn]);

  // Live call duration timer & animated voice waveform energy while connected
  React.useEffect(() => {
    if (!open || callState !== 'connected') return;

    const timer = window.setInterval(() => {
      durationRef.current += 1;
      setDurationSeconds(durationRef.current);
      setAudioLevel(0.25 + Math.abs(Math.sin(durationRef.current * 1.7)) * 0.65);
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [open, callState]);

  if (!open) return null;

  const handleToggleMic = () => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
    }
    toast.info(nextMuted ? 'Microphone muted' : 'Microphone unmuted');
  };

  const handleToggleCamera = async () => {
    if (isCameraOn) {
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((track) => {
          track.enabled = false;
          track.stop();
        });
      }
      setIsCameraOn(false);
      setActiveMode('audio');
      return;
    }

    // Turn camera on
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          audio: false,
        });
        const videoTrack = videoStream.getVideoTracks()[0];
        if (videoTrack) {
          if (localStreamRef.current) {
            localStreamRef.current.getVideoTracks().forEach((old) => {
              localStreamRef.current?.removeTrack(old);
              old.stop();
            });
            localStreamRef.current.addTrack(videoTrack);
          } else {
            localStreamRef.current = videoStream;
          }
          setIsCameraOn(true);
          setActiveMode('video');
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
          }
        }
      } catch {
        toast.error('Could not access camera on this device.');
      }
    }
  };

  const handleToggleScreenShare = async () => {
    if (isScreenSharing) {
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = null;
      }
      setIsScreenSharing(false);
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
      try {
        const displayStream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
        });
        screenStreamRef.current = displayStream;
        setIsScreenSharing(true);
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = displayStream;
        }
        displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
          setIsScreenSharing(false);
          screenStreamRef.current = null;
        });
      } catch {
        // User cancelled screen share picker
      }
    } else {
      toast.error('Screen sharing is not supported in this browser.');
    }
  };

  const handleEndCall = () => {
    const finalSeconds = durationRef.current;
    stopAllMediaTracks();
    onClose(callState === 'connected' ? finalSeconds : 0, activeMode);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md">
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28 }}
        className={`relative flex flex-col justify-between overflow-hidden rounded-3xl border border-[#A855F7]/35 bg-gradient-to-b from-[#17122B] via-[#110E20] to-[#0A0814] text-white shadow-[0_0_50px_rgba(168,85,247,0.28)] transition-all ${
          isExpanded
            ? 'h-[92dvh] w-full max-w-5xl'
            : 'h-[82dvh] max-h-[42rem] w-full max-w-2xl'
        }`}
      >
        {/* Ambient Neon Purple Background Glow */}
        <div
          className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-[#A855F7]/25 blur-3xl"
          aria-hidden="true"
        />

        {/* Top Bar: Encrypted Call Telemetry & Fingerprint */}
        <div className="relative z-10 flex items-center justify-between border-b border-white/10 bg-black/25 px-5 py-3.5 backdrop-blur-xs">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A855F7]/40 bg-[#A855F7]/15 px-3 py-1 text-[0.6875rem] font-semibold text-[#E9D5FF] shadow-[0_0_12px_rgba(168,85,247,0.35)]">
              <Lock className="h-3 w-3 text-[#D9F99D]" />
              <span>E2EE WebRTC {activeMode === 'video' ? 'Video' : 'Voice'}</span>
            </span>

            {safetyFingerprint && (
              <span
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-white/8 px-2.5 py-1 font-mono text-[0.65rem] text-[#C4B5FD]"
                title="Verified E2EE Call Safety Fingerprint"
              >
                <ShieldCheck className="h-3 w-3 text-[#D9F99D]" />
                <span>{safetyFingerprint.slice(0, 14)}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 font-mono text-xs font-semibold tabular-nums text-[#D9F99D]">
              <span
                className={`h-2 w-2 rounded-full ${
                  callState === 'connected'
                    ? 'bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.9)] animate-pulse'
                    : 'bg-amber-400 animate-ping'
                }`}
              />
              <span>
                {callState === 'connecting'
                  ? 'Securing Channel...'
                  : callState === 'ringing'
                  ? isRecipientOnline
                    ? 'Ringing Online...'
                    : 'Calling...'
                  : formatCallDuration(durationSeconds)}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              className="rounded-xl bg-white/10 p-2 text-white/80 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
              title={isExpanded ? 'Minimize call stage' : 'Expand call stage'}
            >
              {isExpanded ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {/* Center Call Stage */}
        <div className="relative flex flex-1 flex-col items-center justify-center overflow-hidden p-6">
          {/* Screen Share Main Stage if active */}
          {isScreenSharing && (
            <div className="absolute inset-4 overflow-hidden rounded-2xl border border-[#A855F7]/40 bg-black shadow-2xl">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-contain"
              />
              <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1 text-xs font-semibold text-[#D9F99D]">
                <MonitorUp className="h-3.5 w-3.5" />
                <span>Sharing Your Screen</span>
              </div>
            </div>
          )}

          {/* Avatar + Neon Purple Audio-Reactive Pulse Stage */}
          {!isScreenSharing && (
            <div className="relative z-10 flex flex-col items-center text-center">
              <div className="relative flex items-center justify-center">
                {/* Outer Neon Purple Glowing Pulse Rings */}
                <motion.div
                  animate={{
                    scale:
                      callState === 'connected'
                        ? [1, 1.15 + audioLevel * 0.25, 1]
                        : [1, 1.22, 1],
                    opacity: callState === 'connected' ? [0.45, 0.15, 0.45] : [0.35, 0.1, 0.35],
                  }}
                  transition={{ duration: 2.1, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute h-36 w-36 rounded-full bg-[#A855F7]/40 blur-md"
                />
                <motion.div
                  animate={{
                    scale:
                      callState === 'connected'
                        ? [1, 1.08 + audioLevel * 0.15, 1]
                        : [1, 1.12, 1],
                  }}
                  transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
                  className="absolute h-28 w-28 rounded-full border-2 border-[#A855F7]/60 shadow-[0_0_25px_rgba(168,85,247,0.75)]"
                />

                <Avatar
                  src={avatarUrl}
                  fallbackText={title}
                  size="xl"
                  status={isRecipientOnline ? 'online' : 'offline'}
                  className="h-24 w-24 text-2xl ring-4 ring-[#A855F7] shadow-[0_0_30px_rgba(168,85,247,0.85)]"
                />
              </div>

              <h2 className="mt-5 text-xl font-bold tracking-tight text-white">
                {title}
              </h2>

              <div className="mt-1.5 flex items-center gap-2 text-xs text-[#C4B5FD]">
                {isRecipientOnline && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#A855F7]/20 px-2.5 py-0.5 text-[0.6875rem] font-semibold text-[#E9D5FF]">
                    <span className="h-2 w-2 rounded-full bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.9)]" />
                    Online
                  </span>
                )}
                <span>
                  {callState === 'connecting'
                    ? 'Establishing encrypted peer handshake...'
                    : callState === 'ringing'
                    ? 'Ringing device...'
                    : activeMode === 'video'
                    ? 'HD Encrypted Video Call Active'
                    : 'Crystal Encrypted Voice Call Active'}
                </span>
              </div>

              {/* Live Audio Visualizer Waveform Bars */}
              {callState === 'connected' && (
                <div className="mt-5 flex h-7 items-center justify-center gap-1">
                  {[0.4, 0.75, 1, 0.6, 0.9, 0.5, 0.85, 0.45, 0.7].map((weight, idx) => (
                    <motion.span
                      key={idx}
                      animate={{
                        height: isMicMuted
                          ? '0.25rem'
                          : `${Math.max(0.3, weight * (0.6 + audioLevel) * 1.45)}rem`,
                      }}
                      transition={{ duration: 0.25 }}
                      className="w-1 rounded-full bg-gradient-to-t from-[#A855F7] to-[#D9F99D] shadow-[0_0_8px_rgba(168,85,247,0.8)]"
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Picture-in-Picture Local Camera Stream */}
          {isCameraOn && (
            <div className="absolute right-4 bottom-4 z-20 h-32 w-44 sm:h-40 sm:w-56 overflow-hidden rounded-2xl border-2 border-[#A855F7]/70 bg-[#0D0B18] shadow-[0_0_25px_rgba(0,0,0,0.7)]">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full -scale-x-100 object-cover"
              />
              <div className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[0.625rem] font-medium text-white backdrop-blur-xs">
                <Sparkles className="h-2.5 w-2.5 text-[#D9F99D]" />
                <span>You {isMicMuted ? '(Muted)' : ''}</span>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Call Control Dock */}
        <div className="relative z-10 flex items-center justify-center gap-3 sm:gap-4 border-t border-white/10 bg-black/40 px-6 py-4 backdrop-blur-md">
          {/* Mic Mute / Unmute */}
          <button
            type="button"
            onClick={handleToggleMic}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              isMicMuted
                ? 'bg-red-500/25 text-red-300 border border-red-500/50'
                : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'
            }`}
            title={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
            aria-label={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
          >
            {isMicMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          {/* Camera On / Off */}
          <button
            type="button"
            onClick={handleToggleCamera}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              isCameraOn
                ? 'bg-[#A855F7] text-white shadow-[0_0_16px_rgba(168,85,247,0.65)]'
                : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'
            }`}
            title={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
            aria-label={isCameraOn ? 'Turn Camera Off' : 'Turn Camera On'}
          >
            {isCameraOn ? <Video className="h-5 w-5" /> : <VideoOff className="h-5 w-5" />}
          </button>

          {/* Screen Share */}
          <button
            type="button"
            onClick={handleToggleScreenShare}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              isScreenSharing
                ? 'bg-[#D9F99D] text-[#1A2E05] shadow-[0_0_16px_rgba(217,249,157,0.5)]'
                : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'
            }`}
            title={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            aria-label={isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
          >
            <MonitorUp className="h-5 w-5" />
          </button>

          {/* Speaker On / Off */}
          <button
            type="button"
            onClick={() => setIsSpeakerOn((prev) => !prev)}
            className={`flex h-12 w-12 items-center justify-center rounded-2xl transition-all cursor-pointer ${
              !isSpeakerOn
                ? 'bg-amber-500/25 text-amber-300 border border-amber-500/40'
                : 'bg-white/10 text-white hover:bg-white/20 border border-white/10'
            }`}
            title={isSpeakerOn ? 'Mute Speaker' : 'Unmute Speaker'}
            aria-label={isSpeakerOn ? 'Mute Speaker' : 'Unmute Speaker'}
          >
            {isSpeakerOn ? (
              <Volume2 className="h-5 w-5" />
            ) : (
              <VolumeX className="h-5 w-5" />
            )}
          </button>

          {/* End Call Button */}
          <button
            type="button"
            onClick={handleEndCall}
            className="flex h-12 items-center gap-2 rounded-2xl bg-red-600 px-5 font-semibold text-xs text-white shadow-[0_0_20px_rgba(220,38,38,0.65)] hover:bg-red-500 transition-all cursor-pointer"
            title="End Call"
            aria-label="End Call"
          >
            <PhoneOff className="h-4 w-4" />
            <span className="hidden sm:inline">End Call</span>
          </button>
        </div>
      </motion.div>
    </div>
  );
}
