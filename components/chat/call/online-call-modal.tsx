'use client';

import * as React from 'react';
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
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { generateConversationSafetyFingerprint } from '@/lib/crypto/e2ee-service';
import {
  RTC_ICE_SERVERS,
  addCallIceCandidate,
  answerIncomingCallSession,
  buildCallDocId,
  fetchCallSession,
  initiateOutgoingCallSession,
  subscribeToCallSession,
  updateCallSessionStatus,
  type CallSessionDoc,
  type OnlineCallMode,
} from '@/lib/services/call-service';
import { toast } from 'sonner';

export type { OnlineCallMode };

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
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [safetyEmojis, setSafetyEmojis] = React.useState<string[]>(['🔒', '⚡', '🛡️', '✨']);
  const [micLevel, setMicLevel] = React.useState(18);

  const localVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = React.useRef<HTMLAudioElement | null>(null);

  const localStreamRef = React.useRef<MediaStream | null>(null);
  const remoteStreamRef = React.useRef<MediaStream | null>(null);
  const screenStreamRef = React.useRef<MediaStream | null>(null);
  const peerConnectionRef = React.useRef<RTCPeerConnection | null>(null);
  const addedIceCandidatesRef = React.useRef<Set<string>>(new Set());
  const pendingIceCandidatesRef = React.useRef<RTCIceCandidateInit[]>([]);
  const remoteDescSetRef = React.useRef<boolean>(false);

  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const analyserFrameRef = React.useRef<number | null>(null);
  const elapsedRef = React.useRef<number>(0);
  const closedByRemoteRef = React.useRef<boolean>(false);
  const activeCallIdRef = React.useRef<string>('');
  const participantsKey = participants.join(',');
  const onCloseRef = React.useRef(onClose);

  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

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

  const stopAllStreams = React.useCallback(() => {
    if (analyserFrameRef.current !== null) {
      window.cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.ontrack = null;
        peerConnectionRef.current.onicecandidate = null;
        peerConnectionRef.current.close();
      } catch {
        // Ignore close errors
      }
      peerConnectionRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      screenStreamRef.current.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
    }
    remoteStreamRef.current = null;
    remoteDescSetRef.current = false;
    addedIceCandidatesRef.current.clear();
    pendingIceCandidatesRef.current = [];
  }, []);

  const attachVoiceActivityMeter = React.useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!audioCtxRef.current) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        setMicLevel(Math.max(12, Math.min(100, Math.round((avg / 140) * 100))));
        analyserFrameRef.current = window.requestAnimationFrame(tick);
      };
      analyserFrameRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Optional audio visualizer
    }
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

    const callId = incomingSession?.callId || buildCallDocId(conversationId);
    activeCallIdRef.current = callId;
    let unsubscribeSignaling: (() => void) | null = null;
    const participantsList = participantsKey ? participantsKey.split(',').filter(Boolean) : [];

    const setupCall = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setCallState(role === 'receiver' ? 'connected' : 'ringing');
      setIsMicMuted(false);
      setIsVideoEnabled(mode === 'video');
      setIsScreenSharing(false);
      setHasRemoteVideo(false);
      setElapsedSeconds(0);

      // 1. Acquire local camera/microphone with graceful fallback
      let localStream: MediaStream | null = null;
      try {
        localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video:
            mode === 'video'
              ? {
                  width: { ideal: 1280 },
                  height: { ideal: 720 },
                  facingMode: 'user',
                }
              : false,
        });
      } catch {
        if (mode === 'video') {
          try {
            localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
            setIsVideoEnabled(false);
          } catch {
            localStream = null;
          }
        }
      }

      if (cancelled) {
        localStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      if (localStream) {
        localStreamRef.current = localStream;
        if (localVideoRef.current && mode === 'video') {
          localVideoRef.current.srcObject = localStream;
        }
        attachVoiceActivityMeter(localStream);
      }

      // 2. Initialize RTCPeerConnection
      const pc = new RTCPeerConnection({ iceServers: RTC_ICE_SERVERS });
      peerConnectionRef.current = pc;

      const remoteMediaStream = new MediaStream();
      remoteStreamRef.current = remoteMediaStream;

      pc.ontrack = (event) => {
        const incomingTracks = event.streams?.[0]?.getTracks() || [event.track];
        incomingTracks.forEach((track) => {
          if (!remoteMediaStream.getTracks().some((t) => t.id === track.id)) {
            remoteMediaStream.addTrack(track);
          }
          if (track.kind === 'video') {
            setHasRemoteVideo(true);
            track.onended = () => setHasRemoteVideo(false);
          }
        });

        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteMediaStream;
        }
        if (remoteAudioRef.current) {
          remoteAudioRef.current.srcObject = remoteMediaStream;
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          void addCallIceCandidate({
            callId,
            role,
            candidateJson: JSON.stringify(event.candidate.toJSON()),
          });
        }
      };

      if (localStream) {
        localStream.getTracks().forEach((track) => {
          pc.addTrack(track, localStream!);
        });
      }

      const flushPendingIceCandidates = async () => {
        if (!remoteDescSetRef.current) return;
        const queued = [...pendingIceCandidatesRef.current];
        pendingIceCandidatesRef.current = [];
        for (const cand of queued) {
          try {
            await pc.addIceCandidate(new RTCIceCandidate(cand));
          } catch {
            // Ignore duplicate/stale ICE candidate
          }
        }
      };

      const applyRemoteCandidates = async (candidateJsonList: string[]) => {
        for (const rawJson of candidateJsonList) {
          if (!rawJson || addedIceCandidatesRef.current.has(rawJson)) continue;
          addedIceCandidatesRef.current.add(rawJson);
          try {
            const parsed = JSON.parse(rawJson) as RTCIceCandidateInit;
            if (remoteDescSetRef.current) {
              await pc.addIceCandidate(new RTCIceCandidate(parsed));
            } else {
              pendingIceCandidatesRef.current.push(parsed);
            }
          } catch {
            // Ignore malformed candidate
          }
        }
      };

      // 3. Branch by Role: Caller creates Offer & rings Receiver; Receiver answers Offer
      if (role === 'caller') {
        try {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: mode === 'video',
          });
          await pc.setLocalDescription(offer);

          if (currentUserId && participantsList.length >= 2) {
            await initiateOutgoingCallSession({
              conversationId,
              callerId: currentUserId,
              callerName: currentUserName || 'Silica User',
              callerAvatar: currentUserAvatar,
              conversationTitle: title,
              participants: participantsList,
              mode,
              offerSdp: JSON.stringify(offer),
            });
          }
        } catch (err) {
          console.warn('Call offer initialization warning:', err);
        }
      } else {
        // Receiver role: read offerSdp from incomingSession or Firestore
        const sessionDoc = incomingSession || (await fetchCallSession(callId));
        if (sessionDoc?.offerSdp) {
          try {
            const offerDesc = JSON.parse(sessionDoc.offerSdp) as RTCSessionDescriptionInit;
            await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
            remoteDescSetRef.current = true;
            await applyRemoteCandidates(sessionDoc.callerCandidates || []);
            await flushPendingIceCandidates();

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            await answerIncomingCallSession({
              callId,
              receiverId: currentUserId || 'receiver',
              answerSdp: JSON.stringify(answer),
            });
            setCallState('connected');
          } catch (err) {
            console.warn('Failed to answer WebRTC offer:', err);
          }
        }
      }

      // 4. Subscribe to real-time call session updates in Firestore
      unsubscribeSignaling = subscribeToCallSession(callId, async (session) => {
        if (!session || cancelled) return;

        if (session.status === 'declined' || session.status === 'ended') {
          if (!closedByRemoteRef.current) {
            closedByRemoteRef.current = true;
            if (session.status === 'declined' && role === 'caller') {
              toast.info(`${title} declined the call.`);
            }
            setCallState('ending');
            stopAllStreams();
            onCloseRef.current(elapsedRef.current, mode);
          }
          return;
        }

        if (role === 'caller') {
          if (session.status === 'accepted') {
            setCallState('connected');
          }
          if (session.answerSdp && !remoteDescSetRef.current && pc.signalingState !== 'closed') {
            try {
              const answerDesc = JSON.parse(session.answerSdp) as RTCSessionDescriptionInit;
              await pc.setRemoteDescription(new RTCSessionDescription(answerDesc));
              remoteDescSetRef.current = true;
              await flushPendingIceCandidates();
            } catch {
              // Ignore if already applied
            }
          }
          if (session.calleeCandidates?.length > 0) {
            await applyRemoteCandidates(session.calleeCandidates);
          }
        } else {
          if (session.callerCandidates?.length > 0) {
            await applyRemoteCandidates(session.callerCandidates);
          }
        }
      });
    };

    void setupCall();

    return () => {
      cancelled = true;
      if (unsubscribeSignaling) {
        unsubscribeSignaling();
      }
      stopAllStreams();
    };
  }, [
    open,
    mode,
    role,
    conversationId,
    currentUserId,
    currentUserName,
    currentUserAvatar,
    participantsKey,
    incomingSession,
    title,
    stopAllStreams,
    attachVoiceActivityMeter,
  ]);

  // Attach streams when toggling minimize/video view
  React.useEffect(() => {
    if (localVideoRef.current && (screenStreamRef.current || localStreamRef.current)) {
      localVideoRef.current.srcObject = screenStreamRef.current || localStreamRef.current;
    }
    if (remoteVideoRef.current && remoteStreamRef.current) {
      remoteVideoRef.current.srcObject = remoteStreamRef.current;
    }
    if (remoteAudioRef.current && remoteStreamRef.current) {
      remoteAudioRef.current.srcObject = remoteStreamRef.current;
      remoteAudioRef.current.muted = !isSpeakerOn;
    }
  }, [isVideoEnabled, isMinimized, isScreenSharing, hasRemoteVideo, isSpeakerOn]);

  // Call duration timer once connected
  React.useEffect(() => {
    if (!open || callState !== 'connected') return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        elapsedRef.current = next;
        return next;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [open, callState]);

  const toggleMic = () => {
    const nextMuted = !isMicMuted;
    setIsMicMuted(nextMuted);
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !nextMuted;
      });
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
        setIsVideoEnabled(true);
      } else {
        try {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
          });
          const videoTrack = camStream.getVideoTracks()[0];
          if (videoTrack) {
            if (localStreamRef.current) {
              localStreamRef.current.addTrack(videoTrack);
              if (peerConnectionRef.current) {
                peerConnectionRef.current.addTrack(videoTrack, localStreamRef.current);
              }
            } else {
              localStreamRef.current = camStream;
            }
            if (localVideoRef.current) {
              localVideoRef.current.srcObject = localStreamRef.current;
            }
            setIsVideoEnabled(true);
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
      }
      setIsScreenSharing(false);
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
      });
      screenStreamRef.current = displayStream;
      setIsScreenSharing(true);
      setIsVideoEnabled(true);

      const screenTrack = displayStream.getVideoTracks()[0];
      if (screenTrack && peerConnectionRef.current) {
        const sender = peerConnectionRef.current
          .getSenders()
          .find((s) => s.track?.kind === 'video');
        if (sender) {
          void sender.replaceTrack(screenTrack);
        }
      }

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = displayStream;
      }

      if (screenTrack) {
        screenTrack.onended = () => {
          setIsScreenSharing(false);
          screenStreamRef.current = null;
          if (localVideoRef.current && localStreamRef.current) {
            localVideoRef.current.srcObject = localStreamRef.current;
          }
        };
      }
    } catch {
      // User cancelled screen picker
    }
  };

  const handleEndCall = () => {
    setCallState('ending');
    if (activeCallIdRef.current) {
      void updateCallSessionStatus(activeCallIdRef.current, 'ended');
    }
    stopAllStreams();
    onClose(
      callState === 'connected' ? elapsedRef.current : 0,
      isVideoEnabled ? 'video' : 'audio'
    );
  };

  const formatDuration = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const secs = sec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  if (!open) return null;

  // Compact Picture-in-Picture Floating Bar when minimized
  if (isMinimized) {
    return (
      <div className="fixed bottom-5 right-5 z-[95] flex items-center gap-3 rounded-2xl border border-[#A855F7]/40 bg-[#131120]/95 px-4 py-2.5 text-white shadow-[0_12px_40px_rgba(168,85,247,0.35)] backdrop-blur-xl">
        <audio ref={remoteAudioRef} autoPlay playsInline />
        <div className="relative">
          <Avatar src={avatarUrl} fallbackText={title} size="sm" status="online" />
          <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.95)] animate-pulse" />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-bold truncate max-w-[130px]">{title}</p>
          <p className="font-mono text-[10.5px] text-[#D9F99D]">
            {callState === 'connected' ? formatDuration(elapsedSeconds) : 'Ringing...'}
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
            title="Expand Call"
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
    );
  }

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-3 sm:p-5 backdrop-blur-md animate-in fade-in duration-200">
      <audio ref={remoteAudioRef} autoPlay playsInline />
      <div className="relative flex h-[min(640px,92dvh)] w-full max-w-3xl flex-col justify-between overflow-hidden rounded-[2rem] border border-[#A855F7]/30 bg-gradient-to-b from-[#161328] via-[#100E1D] to-[#0A0913] p-5 sm:p-6 text-white shadow-[0_28px_90px_rgba(0,0,0,0.75)]">
        {/* Ambient Neon Purple Glow Orbs */}
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#A855F7]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-10 h-56 w-56 rounded-full bg-[#6D5CE7]/15 blur-3xl" />

        {/* Remote / Local Video Stage when Video or Screen Sharing is active */}
        {(hasRemoteVideo || isVideoEnabled || isScreenSharing) && (
          <div className="absolute inset-0 z-0 bg-[#0B0A14]">
            {hasRemoteVideo ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="h-full w-full object-cover"
              />
            ) : (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${isScreenSharing ? '' : 'scale-x-[-1]'}`}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-transparent to-black/85" />
          </div>
        )}

        {/* Picture-in-Picture Local Camera Tile when Remote Video is active */}
        {hasRemoteVideo && (isVideoEnabled || isScreenSharing) && (
          <div className="absolute bottom-24 right-5 z-20 h-32 w-24 sm:h-40 sm:w-28 overflow-hidden rounded-2xl border-2 border-[#A855F7]/60 bg-[#141222] shadow-2xl">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${isScreenSharing ? '' : 'scale-x-[-1]'}`}
            />
          </div>
        )}

        {/* Top Bar: E2EE Verification Badge + Safety Emoji Strip + Minimize */}
        <div className="relative z-10 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 rounded-full border border-white/12 bg-black/40 px-3 py-1.5 backdrop-blur-md">
            <Lock className="h-3.5 w-3.5 text-[#D9F99D]" />
            <span className="text-[11px] font-semibold tracking-wide text-[#E5E0FF]">
              SubtleCrypto E2EE Call
            </span>
            <span className="hidden sm:inline text-white/30">|</span>
            <span
              className="hidden sm:inline-flex items-center gap-1 text-xs"
              title="End-to-End Verification Key Emojis"
            >
              {safetyEmojis.map((em, i) => (
                <span key={i}>{em}</span>
              ))}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#A855F7]/40 bg-[#A855F7]/15 px-3 py-1 text-[11px] font-semibold text-[#E9D5FF] backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.95)] animate-pulse" />
              <span>{isRecipientOnline ? 'Peer Online' : 'Ringing Device'}</span>
            </div>

            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 hover:bg-white/15 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
              title="Minimize to Picture-in-Picture"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Center Stage: Avatar + Acoustic Ring Pulse + Status */}
        <div className="relative z-10 my-auto flex flex-col items-center text-center">
          {!hasRemoteVideo && (
            <div className="relative mb-5 flex items-center justify-center">
              {/* Animated Acoustic / Ringing Ripples */}
              <div
                style={{
                  transform: `scale(${
                    callState === 'connected' && !isMicMuted ? 1 + micLevel / 160 : 1.12
                  })`,
                }}
                className="absolute -inset-4 rounded-full bg-[#A855F7]/20 blur-md transition-transform duration-150"
              />
              <div className="absolute -inset-2 rounded-full border border-[#A855F7]/40 animate-ping [animation-duration:2.5s]" />

              <div className="relative rounded-full p-1.5 bg-gradient-to-tr from-[#6D5CE7] via-[#A855F7] to-[#D9F99D] shadow-[0_0_32px_rgba(168,85,247,0.55)]">
                <div className="h-24 w-24 sm:h-28 sm:w-28 overflow-hidden rounded-full bg-[#1C1930] flex items-center justify-center">
                  <Avatar
                    src={avatarUrl}
                    fallbackText={title}
                    size="xl"
                    status="online"
                    className="h-full w-full"
                  />
                </div>
              </div>
            </div>
          )}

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
                <span>{formatDuration(elapsedSeconds)}</span>
                <span className="text-white/30">•</span>
                <span className="font-sans font-medium text-white/85">
                  {isScreenSharing
                    ? 'Screen Sharing'
                    : isVideoEnabled
                    ? 'HD Video'
                    : 'HD Voice'}
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Bottom Control Dock */}
        <div className="relative z-10 mx-auto flex w-full max-w-md items-center justify-center gap-3 sm:gap-4 rounded-3xl border border-white/12 bg-black/55 px-5 py-3.5 shadow-2xl backdrop-blur-xl">
          {/* Mute / Unmute Mic */}
          <button
            type="button"
            onClick={toggleMic}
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
            onClick={() => void toggleVideo()}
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

          {/* Toggle Screen Share */}
          <button
            type="button"
            onClick={() => void toggleScreenShare()}
            className={`hidden sm:flex h-12 w-12 items-center justify-center rounded-full transition-all cursor-pointer ${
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

          {/* Toggle Speaker */}
          <button
            type="button"
            onClick={() => setIsSpeakerOn((prev) => !prev)}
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
            onClick={handleEndCall}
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
  );
}
