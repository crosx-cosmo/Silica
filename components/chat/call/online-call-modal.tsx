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
  Activity,
} from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { WebRtcDiagnosticsOverlay } from '@/components/chat/call/webrtc-diagnostics-overlay';
import { generateConversationSafetyFingerprint } from '@/lib/crypto/e2ee-service';
import {
  RTC_ICE_SERVERS,
  addCallIceCandidate,
  answerIncomingCallSession,
  buildCallDocId,
  fetchCallSession,
  getSharedCallAudioContext,
  initiateOutgoingCallSession,
  pushCallAudioRelayChunk,
  pushCallVideoRelayFrame,
  subscribeToCallSession,
  unlockCallAudioOutput,
  updateCallSessionStatus,
  type CallSessionDoc,
  type OnlineCallMode,
} from '@/lib/services/call-service';
import { toast } from 'sonner';

export type { OnlineCallMode };

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const base64 = dataUrl.slice(commaIdx + 1);
    const binary = window.atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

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
  const [relayRemoteVideoFrame, setRelayRemoteVideoFrame] = React.useState<string>('');
  const [isRelayActive, setIsRelayActive] = React.useState(false);
  const [hasLocalVideo, setHasLocalVideo] = React.useState(false);
  const [elapsedSeconds, setElapsedSeconds] = React.useState(0);
  const [safetyEmojis, setSafetyEmojis] = React.useState<string[]>(['🔒', '⚡', '🛡️', '✨']);
  const [micLevel, setMicLevel] = React.useState(18);
  const [streamRevision, setStreamRevision] = React.useState(0);
  const [showDiagnostics, setShowDiagnostics] = React.useState(false);

  const localVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = React.useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const relayFallbackAudioRef = React.useRef<HTMLAudioElement | null>(null);

  const localStreamRef = React.useRef<MediaStream | null>(null);
  const visualizerStreamRef = React.useRef<MediaStream | null>(null);
  const relayAudioStreamRef = React.useRef<MediaStream | null>(null);
  const relayMediaRecorderRef = React.useRef<MediaRecorder | null>(null);
  const remoteAudioStreamRef = React.useRef<MediaStream | null>(null);
  const remoteVideoStreamRef = React.useRef<MediaStream | null>(null);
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
  const webrtcInboundAudioActiveRef = React.useRef<boolean>(false);
  const lastInboundAudioBytesRef = React.useRef<number>(0);

  const audioCtxRef = React.useRef<AudioContext | null>(null);
  const playbackAudioCtxRef = React.useRef<AudioContext | null>(null);
  const remoteWebAudioSourceRef = React.useRef<MediaStreamAudioSourceNode | null>(null);
  const remoteWebAudioGainRef = React.useRef<GainNode | null>(null);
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

  const bindAndPlayMedia = React.useCallback(
    (el: HTMLMediaElement | null, stream: MediaStream | null, muted: boolean) => {
      if (!el || !stream || stream.getTracks().length === 0) return;
      try {
        if (el.srcObject !== stream) {
          el.srcObject = stream;
        }
        el.muted = muted;
        if (!muted) {
          el.volume = 1.0;
        }
        if (el.paused) {
          const playPromise = el.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {});
          }
        }
      } catch {
        // Ignore transient DOM media binding error
      }
    },
    []
  );

  const ensurePlaybackAudioContext = React.useCallback((): AudioContext | null => {
    const shared = getSharedCallAudioContext();
    if (shared) {
      playbackAudioCtxRef.current = shared;
      return shared;
    }
    return playbackAudioCtxRef.current;
  }, []);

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
          el.play().catch(() => {});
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

      ctx
        .decodeAudioData(rawBuffer.slice(0))
        .then((audioBuffer) => {
          if (!callMetaRef.current.isSpeakerOn || ctx.state === 'closed') return;
          if (ctx.state === 'suspended') {
            ctx.resume().catch(() => {});
          }
          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          const gainNode = ctx.createGain();
          gainNode.gain.value = 1.25;
          source.connect(gainNode);
          gainNode.connect(ctx.destination);

          const now = ctx.currentTime;
          // Maintain a smooth 45ms jitter buffer window; reset if clock drifted
          if (
            nextAudioPlayTimeRef.current < now ||
            nextAudioPlayTimeRef.current > now + 2.4
          ) {
            nextAudioPlayTimeRef.current = now + 0.045;
          }
          source.start(nextAudioPlayTimeRef.current);
          nextAudioPlayTimeRef.current += audioBuffer.duration;
        })
        .catch(() => {
          fallbackDomPlay();
        });
    },
    [ensurePlaybackAudioContext]
  );

  const stopAllStreams = React.useCallback(() => {
    if (analyserFrameRef.current !== null) {
      window.cancelAnimationFrame(analyserFrameRef.current);
      analyserFrameRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (remoteWebAudioSourceRef.current) {
      try {
        remoteWebAudioSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      remoteWebAudioSourceRef.current = null;
    }
    if (remoteWebAudioGainRef.current) {
      try {
        remoteWebAudioGainRef.current.disconnect();
      } catch {
        // Ignore
      }
      remoteWebAudioGainRef.current = null;
    }
    nextAudioPlayTimeRef.current = 0;
    webrtcInboundAudioActiveRef.current = false;
    lastInboundAudioBytesRef.current = 0;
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
      try {
        peerConnectionRef.current.ontrack = null;
        peerConnectionRef.current.onicecandidate = null;
        peerConnectionRef.current.oniceconnectionstatechange = null;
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
    remoteAudioStreamRef.current = null;
    remoteVideoStreamRef.current = null;
    remoteDescSetRef.current = false;
    settingRemoteDescRef.current = false;
    addedIceCandidatesRef.current.clear();
    pendingIceCandidatesRef.current = [];
    isAudioPushInFlightRef.current = false;
    isVideoPushInFlightRef.current = false;
  }, []);

  const attachVoiceActivityMeter = React.useCallback((stream: MediaStream) => {
    try {
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack) return;
      // Clone track for WebAudio visualizer so Android Chrome AudioContext never hijacks the WebRTC mic track
      const clonedStream = new MediaStream([audioTrack.clone()]);
      visualizerStreamRef.current = clonedStream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(clonedStream);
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
    localAudioSeqRef.current = 0;
    localVideoSeqRef.current = 0;
    lastPlayedRemoteAudioSeqRef.current = 0;
    lastRenderedRemoteVideoSeqRef.current = 0;
    isAudioPushInFlightRef.current = false;
    isVideoPushInFlightRef.current = false;

    // Pre-warm playback AudioContext on call modal mount
    ensurePlaybackAudioContext();

    const meta = callMetaRef.current;
    const callId = meta.incomingSession?.callId || buildCallDocId(conversationId);
    activeCallIdRef.current = callId;
    let unsubscribeSignaling: (() => void) | null = null;

    const setupCall = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setCallState(role === 'receiver' ? 'connected' : 'ringing');
      setIsMicMuted(false);
      setIsVideoEnabled(mode === 'video');
      setIsScreenSharing(false);
      setHasRemoteVideo(false);
      setRelayRemoteVideoFrame('');
      setIsRelayActive(false);
      setHasLocalVideo(false);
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
            localStream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: true,
            });
          } catch {
            try {
              localStream = await navigator.mediaDevices.getUserMedia({
                audio: true,
                video: false,
              });
              setIsVideoEnabled(false);
            } catch {
              localStream = null;
            }
          }
        } else {
          try {
            localStream = await navigator.mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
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
        const hasVid = localStream.getVideoTracks().length > 0;
        setHasLocalVideo(hasVid);
        if (hasVid) {
          bindAndPlayMedia(localVideoRef.current, localStream, true);
        }
        attachVoiceActivityMeter(localStream);
        setStreamRevision((n) => n + 1);
      }

      // 2. Initialize RTCPeerConnection with STUN + TURN servers
      const pc = new RTCPeerConnection({
        iceServers: RTC_ICE_SERVERS,
        iceCandidatePoolSize: 8,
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
            // Also bridge remote WebRTC audio stream into the unlocked Web Audio API context
            // so mobile Chrome/Safari play remote voice even after a 15-second ringing delay
            try {
              const ctx = ensurePlaybackAudioContext();
              if (ctx && remoteAudioStreamRef.current) {
                if (remoteWebAudioSourceRef.current) {
                  remoteWebAudioSourceRef.current.disconnect();
                }
                if (remoteWebAudioGainRef.current) {
                  remoteWebAudioGainRef.current.disconnect();
                }
                const srcNode = ctx.createMediaStreamSource(remoteAudioStreamRef.current);
                const gainNode = ctx.createGain();
                gainNode.gain.value = callMetaRef.current.isSpeakerOn ? 1.15 : 0;
                srcNode.connect(gainNode);
                gainNode.connect(ctx.destination);
                remoteWebAudioSourceRef.current = srcNode;
                remoteWebAudioGainRef.current = gainNode;
              }
            } catch {
              // WebAudio MediaStream bridge is an enhancement fallback
            }
          }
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
          // Remote video element stays muted=true so mobile autoplay never blocks video decoding;
          // voice audio is played cleanly through remoteAudioRef
          bindAndPlayMedia(remoteVideoRef.current, remoteVideoStreamRef.current, true);

          if (videoTracks.some((t) => t.readyState === 'live' && !t.muted)) {
            setHasRemoteVideo(true);
          }
        }

        setStreamRevision((n) => n + 1);
      };

      pc.ontrack = (event) => {
        const incomingTracks =
          event.streams && event.streams[0]
            ? event.streams[0].getTracks()
            : [event.track];

        incomingTracks.forEach((track) => {
          remoteTracksMap.set(track.id, track);
          track.onunmute = () => {
            if (track.kind === 'video') {
              setHasRemoteVideo(true);
            }
            syncRemoteTracksToDom();
          };
          track.onended = () => {
            remoteTracksMap.delete(track.id);
            const stillHasVideo = Array.from(remoteTracksMap.values()).some(
              (t) => t.kind === 'video' && t.readyState === 'live'
            );
            setHasRemoteVideo(stillHasVideo);
            syncRemoteTracksToDom();
          };
        });

        syncRemoteTracksToDom();
      };

      pc.oniceconnectionstatechange = () => {
        if (cancelled) return;
        const state = pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          setCallState('connected');
          setIsRelayActive(false);
          syncRemoteTracksToDom();
        } else if (state === 'failed' || state === 'disconnected') {
          setIsRelayActive(true);
          try {
            if (typeof pc.restartIce === 'function') {
              pc.restartIce();
            }
          } catch {
            // Ignore ICE restart error
          }
        }
      };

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

      // Add local media tracks (or fallback recvonly transceivers so 1-way camera/mic still receives remote media)
      const addedAudio =
        localStream &&
        localStream.getAudioTracks().length > 0 &&
        localStream.getAudioTracks().map((track) => pc.addTrack(track, localStream!));
      if (!addedAudio || addedAudio.length === 0) {
        try {
          pc.addTransceiver('audio', { direction: 'recvonly' });
        } catch {
          // Ignore if unsupported
        }
      }

      const addedVideo =
        localStream &&
        localStream.getVideoTracks().length > 0 &&
        localStream.getVideoTracks().map((track) => pc.addTrack(track, localStream!));
      if (mode === 'video' && (!addedVideo || addedVideo.length === 0)) {
        try {
          pc.addTransceiver('video', { direction: 'recvonly' });
        } catch {
          // Ignore if unsupported
        }
      }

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

      // 3. Branch by Role: Caller creates Offer & rings Receiver; Receiver answers Offer
      const latestMeta = callMetaRef.current;
      const participantsList = latestMeta.participantsKey
        ? latestMeta.participantsKey.split(',').filter(Boolean)
        : [];

      if (role === 'caller') {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);

          if (cancelled) return;
          const finalOffer = pc.localDescription || offer;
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
              offerSdp: JSON.stringify(finalOffer),
              initialCandidates,
            });
          }
          await flushBufferedLocalCandidates();
        } catch (err) {
          console.warn('Call offer initialization warning:', err);
        }
      } else {
        // Receiver role: fetch fresh call session from Firestore to ensure all callerCandidates are loaded
        const fetchedSession = await fetchCallSession(callId);
        const sessionDoc = fetchedSession || latestMeta.incomingSession;
        if (sessionDoc?.offerSdp) {
          try {
            settingRemoteDescRef.current = true;
            const offerDesc = JSON.parse(sessionDoc.offerSdp) as RTCSessionDescriptionInit;
            await pc.setRemoteDescription(new RTCSessionDescription(offerDesc));
            remoteDescSetRef.current = true;
            settingRemoteDescRef.current = false;

            await applyRemoteCandidates(sessionDoc.callerCandidates || []);
            await flushPendingIceCandidates();

            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);

            if (cancelled) return;
            const finalAnswer = pc.localDescription || answer;
            const initialCandidates = [...localCandidatesBuffer];
            localCandidatesBuffer.length = 0;

            await answerIncomingCallSession({
              callId,
              receiverId: currentUserId || 'receiver',
              answerSdp: JSON.stringify(finalAnswer),
              initialCandidates,
            });
            await flushBufferedLocalCandidates();
            setCallState('connected');
            syncRemoteTracksToDom();
          } catch (err) {
            remoteDescSetRef.current = Boolean(pc.remoteDescription);
            settingRemoteDescRef.current = false;
            console.warn('Failed to answer WebRTC offer:', err);
          }
        }
      }

      // 4. Subscribe to real-time call session updates in Firestore (including Hybrid Media Relay packets)
      unsubscribeSignaling = subscribeToCallSession(callId, async (session) => {
        if (!session || cancelled) return;

        if (session.status === 'declined' || session.status === 'ended') {
          if (!closedByRemoteRef.current) {
            closedByRemoteRef.current = true;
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
            setCallState('connected');
          }
          if (
            session.answerSdp &&
            !remoteDescSetRef.current &&
            !settingRemoteDescRef.current &&
            pc.signalingState !== 'closed'
          ) {
            settingRemoteDescRef.current = true;
            try {
              const answerDesc = JSON.parse(session.answerSdp) as RTCSessionDescriptionInit;
              await pc.setRemoteDescription(new RTCSessionDescription(answerDesc));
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
          if (session.callerCandidates?.length > 0) {
            await applyRemoteCandidates(session.callerCandidates);
            await flushPendingIceCandidates();
          }
        }

        // 5. Consume incoming Hybrid Real-Time Media Relay packets (Guaranteed 2-way voice & video)
        const incomingVideoFrame =
          role === 'caller' ? session.calleeVideoFrame : session.callerVideoFrame;
        const incomingVideoSeq =
          role === 'caller' ? session.calleeVideoSeq : session.callerVideoSeq;
        const incomingAudioChunk =
          role === 'caller' ? session.calleeAudioChunk : session.callerAudioChunk;
        const incomingAudioSeq =
          role === 'caller' ? session.calleeAudioSeq : session.callerAudioSeq;

        if (
          incomingVideoFrame &&
          incomingVideoFrame.startsWith('data:image/') &&
          incomingVideoSeq > lastRenderedRemoteVideoSeqRef.current
        ) {
          lastRenderedRemoteVideoSeqRef.current = incomingVideoSeq;
          // Double-buffer decode before swapping frame state to eliminate visual jitter/flicker
          const img = new window.Image();
          img.onload = () => {
            if (!cancelled) {
              setRelayRemoteVideoFrame(incomingVideoFrame);
            }
          };
          img.src = incomingVideoFrame;
        }

        if (
          incomingAudioSeq > lastPlayedRemoteAudioSeqRef.current &&
          incomingAudioChunk &&
          incomingAudioChunk.startsWith('data:audio/') &&
          callMetaRef.current.isSpeakerOn
        ) {
          lastPlayedRemoteAudioSeqRef.current = incomingAudioSeq;
          // Play via Web Audio API Jitter Buffer whenever native WebRTC inbound RTP audio is not verified active
          if (!webrtcInboundAudioActiveRef.current) {
            setIsRelayActive(true);
            playRelayAudioChunk(incomingAudioChunk);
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
    stopAllStreams,
    attachVoiceActivityMeter,
    bindAndPlayMedia,
    ensurePlaybackAudioContext,
    playRelayAudioChunk,
  ]);

  // 6. Outgoing Hybrid Real-Time Media Relay Engine (Streams compressed camera frames & full-duplex voice audio chunks when connected)
  React.useEffect(() => {
    if (!open || callState !== 'connected') return;

    let active = true;
    const callId = activeCallIdRef.current || buildCallDocId(conversationId);
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 290;
    const ctx = canvas.getContext('2d');

    // Start low-bitrate gapless voice chunk recorder on a cloned audio track so WebRTC mic track is untouched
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

        const startNextVoiceSlice = () => {
          if (!active || !relayAudioStreamRef.current) return;

          // Always transmit outgoing voice relay chunks when mic is unmuted so the remote peer
          // receives our voice even if one-way NAT or mobile autoplay blocks their WebRTC RTP stream
          if (callMetaRef.current.isMicMuted) {
            retryMuteTimeoutId = window.setTimeout(startNextVoiceSlice, 350);
            return;
          }

          try {
            const rec = supportedMime
              ? new MediaRecorder(relayAudioStreamRef.current, {
                  mimeType: supportedMime,
                  audioBitsPerSecond: 16000,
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
              // Immediately launch the next recording slice for zero-gap voice capture
              if (active) {
                startNextVoiceSlice();
              }
              if (!active || chunks.length === 0 || callMetaRef.current.isMicMuted) return;
              if (isAudioPushInFlightRef.current) return;

              const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
              if (blob.size < 80 || blob.size > 42000) return;

              const reader = new FileReader();
              reader.onloadend = () => {
                if (
                  !active ||
                  typeof reader.result !== 'string' ||
                  !reader.result.startsWith('data:audio/') ||
                  isAudioPushInFlightRef.current
                ) {
                  return;
                }
                isAudioPushInFlightRef.current = true;
                localAudioSeqRef.current += 1;
                void pushCallAudioRelayChunk({
                  callId,
                  role,
                  audioChunk: reader.result,
                  audioSeq: localAudioSeqRef.current,
                }).finally(() => {
                  isAudioPushInFlightRef.current = false;
                });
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
            }, 760);
          } catch {
            retryMuteTimeoutId = window.setTimeout(startNextVoiceSlice, 600);
          }
        };

        startNextVoiceSlice();
      } catch {
        // Fallback when MediaRecorder is unavailable
      }
    }

    // Verify real WebRTC inbound audio RTP bytes every 900ms via getStats()
    const statsCheckInterval = window.setInterval(async () => {
      if (!active) return;
      const pc = peerConnectionRef.current;
      if (!pc || (pc.iceConnectionState !== 'connected' && pc.iceConnectionState !== 'completed')) {
        webrtcInboundAudioActiveRef.current = false;
        return;
      }
      try {
        const stats = await pc.getStats();
        let currentAudioBytes = 0;
        stats.forEach((report) => {
          if (
            report.type === 'inbound-rtp' &&
            (report.kind === 'audio' || report.mediaType === 'audio') &&
            typeof report.bytesReceived === 'number'
          ) {
            currentAudioBytes += report.bytesReceived;
          }
        });
        const delta = currentAudioBytes - lastInboundAudioBytesRef.current;
        lastInboundAudioBytesRef.current = currentAudioBytes;
        const domAudioPlaying = Boolean(
          remoteAudioRef.current &&
            !remoteAudioRef.current.paused &&
            remoteAudioRef.current.currentTime > 0
        );
        webrtcInboundAudioActiveRef.current = delta > 450 && domAudioPlaying;
      } catch {
        webrtcInboundAudioActiveRef.current = false;
      }
    }, 900);

    // Backpressure-controlled video frame loop (never queues overlapping writes on slow 4G connections)
    const videoRelayInterval = window.setInterval(() => {
      if (!active || isVideoPushInFlightRef.current) return;

      const pc = peerConnectionRef.current;
      const iceState = pc?.iceConnectionState || 'new';
      const isDirectWebRtcHealthy =
        (iceState === 'connected' || iceState === 'completed') && hasRemoteVideo;

      if (isDirectWebRtcHealthy) {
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
        try {
          ctx.drawImage(vidEl, 0, 0, canvas.width, canvas.height);
          const frameDataUrl = canvas.toDataURL('image/jpeg', 0.38);
          if (frameDataUrl && frameDataUrl.startsWith('data:image/')) {
            isVideoPushInFlightRef.current = true;
            localVideoSeqRef.current += 1;
            void pushCallVideoRelayFrame({
              callId,
              role,
              videoFrame: frameDataUrl,
              videoSeq: localVideoSeqRef.current,
            }).finally(() => {
              isVideoPushInFlightRef.current = false;
            });
          }
        } catch {
          isVideoPushInFlightRef.current = false;
        }
      }
    }, 340);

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
  }, [open, callState, conversationId, role, hasRemoteVideo, streamRevision]);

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
    if (remoteWebAudioGainRef.current) {
      remoteWebAudioGainRef.current.gain.value = isSpeakerOn ? 1.15 : 0;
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
        setHasLocalVideo(true);
        setStreamRevision((n) => n + 1);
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
                const sender = peerConnectionRef.current
                  .getSenders()
                  .find((s) => s.track?.kind === 'video');
                if (sender) {
                  await sender.replaceTrack(videoTrack);
                } else {
                  peerConnectionRef.current.addTrack(videoTrack, localStreamRef.current);
                }
              }
            } else {
              localStreamRef.current = camStream;
            }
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
      }
      setIsScreenSharing(false);
      if (localVideoRef.current && localStreamRef.current) {
        bindAndPlayMedia(localVideoRef.current, localStreamRef.current, true);
      }
      setStreamRevision((n) => n + 1);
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

      bindAndPlayMedia(localVideoRef.current, displayStream, true);
      setStreamRevision((n) => n + 1);

      if (screenTrack) {
        screenTrack.onended = () => {
          setIsScreenSharing(false);
          screenStreamRef.current = null;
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

  const showLocalVideoFeed = (isVideoEnabled && hasLocalVideo) || isScreenSharing;
  const hasAnyRemoteVideo = hasRemoteVideo || Boolean(relayRemoteVideoFrame);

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
    <div
      onPointerDown={() => {
        unlockCallAudioOutput();
        ensurePlaybackAudioContext();
      }}
      onClick={() => {
        // Ensure browser audio autoplay policy is unlocked on any tap inside the call stage
        unlockCallAudioOutput();
        ensurePlaybackAudioContext();
        if (remoteAudioRef.current && remoteAudioRef.current.paused) {
          remoteAudioRef.current.play().catch(() => {});
        }
        if (remoteVideoRef.current && remoteVideoRef.current.paused) {
          remoteVideoRef.current.play().catch(() => {});
        }
      }}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-2.5 sm:p-5 backdrop-blur-md animate-in fade-in duration-200"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />
      <div className="relative flex h-[min(640px,92dvh)] w-full max-w-3xl flex-col justify-between overflow-hidden rounded-[2rem] border border-[#A855F7]/30 bg-gradient-to-b from-[#161328] via-[#100E1D] to-[#0A0913] p-4 sm:p-6 text-white shadow-[0_28px_90px_rgba(0,0,0,0.75)]">
        {/* Ambient Neon Purple Glow Orbs */}
        <div className="pointer-events-none absolute -top-24 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full bg-[#A855F7]/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-10 h-56 w-56 rounded-full bg-[#6D5CE7]/15 blur-3xl" />

        {/* Always-Mounted Remote Video Stage (Native WebRTC Video + Hybrid Media Relay Frame Stage) */}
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
            onLoadedMetadata={(e) => {
              e.currentTarget.play().catch(() => {});
            }}
            onLoadedData={(e) => {
              if (e.currentTarget.videoWidth > 0) {
                setHasRemoteVideo(true);
              }
            }}
            onPlaying={(e) => {
              if (e.currentTarget.videoWidth > 0) {
                setHasRemoteVideo(true);
              }
            }}
            className={`h-full w-full object-cover ${
              hasRemoteVideo ? 'opacity-100' : 'opacity-0 absolute inset-0'
            }`}
          />
          {!hasRemoteVideo && relayRemoteVideoFrame && (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={relayRemoteVideoFrame}
              alt={`${title} live video`}
              className="h-full w-full object-cover transition-opacity duration-150"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/80" />
        </div>

        {/* Always-Mounted Single Local Camera Stage (Full-Screen when waiting for remote video, Corner PiP once remote video is active) */}
        <div
          className={
            !showLocalVideoFeed
              ? 'opacity-0 pointer-events-none absolute h-1 w-1 overflow-hidden'
              : hasAnyRemoteVideo
              ? 'absolute bottom-24 right-4 sm:right-5 z-20 h-32 w-24 sm:h-40 sm:w-28 overflow-hidden rounded-2xl border-2 border-[#A855F7]/70 bg-[#141222] shadow-2xl transition-all duration-300'
              : 'absolute inset-0 z-0 bg-[#0B0A14] transition-all duration-300'
          }
        >
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={(e) => {
              e.currentTarget.play().catch(() => {});
            }}
            className={`h-full w-full object-cover ${isScreenSharing ? '' : 'scale-x-[-1]'}`}
          />
          {!hasAnyRemoteVideo && (
            <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-transparent to-black/80" />
          )}
        </div>

        {/* Top Bar: E2EE Verification Badge + Safety Emoji Strip + Minimize */}
        <div className="relative z-10 flex items-center justify-between gap-1.5 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 rounded-full border border-white/12 bg-black/40 px-2.5 sm:px-3 py-1.5 backdrop-blur-md shrink-0">
            <Lock className="h-3.5 w-3.5 shrink-0 text-[#D9F99D]" />
            <span className="text-[0.6875rem] font-semibold tracking-wide text-[#E5E0FF] whitespace-nowrap">
              <span className="hidden sm:inline">SubtleCrypto </span>E2EE Call
            </span>
            <span className="hidden md:inline text-white/30">|</span>
            <span
              className="hidden md:inline-flex items-center gap-1 text-xs"
              title="End-to-End Verification Key Emojis"
            >
              {safetyEmojis.map((em, i) => (
                <span key={i}>{em}</span>
              ))}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#A855F7]/40 bg-[#A855F7]/15 px-2.5 sm:px-3 py-1 text-[0.6875rem] font-semibold text-[#E9D5FF] backdrop-blur-md whitespace-nowrap truncate">
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  callState === 'connected'
                    ? 'bg-[#D9F99D] shadow-[0_0_8px_2px_rgba(217,249,157,0.85)]'
                    : 'bg-[#A855F7] shadow-[0_0_8px_2px_rgba(168,85,247,0.95)]'
                } animate-pulse`}
              />
              <span className="truncate">
                {callState === 'connected'
                  ? isRelayActive || Boolean(relayRemoteVideoFrame)
                    ? 'Connected · Relay'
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
              title="Toggle WebRTC Connection & Track Diagnostics"
              aria-label="Toggle WebRTC Diagnostics"
            >
              <Activity className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-black/40 text-white/80 hover:bg-white/15 hover:text-white transition-colors backdrop-blur-md cursor-pointer"
              title="Minimize to Picture-in-Picture"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
          </div>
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
