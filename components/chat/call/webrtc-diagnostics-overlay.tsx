'use client';

import * as React from 'react';
import {
  Activity,
  CheckCircle2,
  Copy,
  Play,
  Radio,
  RefreshCw,
  Terminal,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { formatFileSize } from '@/lib/services/attachment-service';
import { getLastTurnDiagnostics } from '@/lib/services/call-service';

export interface WebRtcDiagnosticLogEntry {
  id: string;
  timestamp: string;
  category: 'conn' | 'ice' | 'gather' | 'signal' | 'track' | 'media';
  message: string;
}

export interface TrackDiagnosticInfo {
  id: string;
  kind: string;
  label: string;
  enabled: boolean;
  muted: boolean;
  readyState: string;
}

export interface WebRtcLiveSnapshot {
  connectionState: string;
  iceConnectionState: string;
  iceGatheringState: string;
  signalingState: string;
  candidatePairInfo: string;
  rttMs: number | null;
  audioBytesReceived: number;
  audioBytesSent: number;
  videoBytesReceived: number;
  videoBytesSent: number;
  videoFramesDecoded: number;
  videoFpsRx: number;
  videoFpsTx: number;
  turnProvider: string;
  turnReason: string;
  relayAudioRxPackets: number;
  relayAudioTxPackets: number;
  relayVideoRxFrames: number;
  relayVideoTxFrames: number;
  isHybridRelayStreaming: boolean;
  localTracks: TrackDiagnosticInfo[];
  remoteAudioTracks: TrackDiagnosticInfo[];
  remoteVideoTracks: TrackDiagnosticInfo[];
  domMedia: {
    localVideoResolution: string;
    localVideoPaused: boolean;
    remoteVideoResolution: string;
    remoteVideoPaused: boolean;
    remoteAudioPaused: boolean;
    remoteAudioMuted: boolean;
  };
}

interface WebRtcDiagnosticsOverlayProps {
  open: boolean;
  onClose: () => void;
  role: 'caller' | 'receiver';
  callId: string;
  peerConnectionRef: React.RefObject<RTCPeerConnection | null>;
  localStreamRef: React.RefObject<MediaStream | null>;
  remoteAudioStreamRef: React.RefObject<MediaStream | null>;
  remoteVideoStreamRef: React.RefObject<MediaStream | null>;
  localVideoRef: React.RefObject<HTMLVideoElement | null>;
  remoteVideoRef: React.RefObject<HTMLVideoElement | null>;
  remoteAudioRef: React.RefObject<HTMLAudioElement | null>;
  remoteRelayCanvasRef?: React.RefObject<HTMLCanvasElement | null>;
  relayAudioRxSeqRef?: React.RefObject<number>;
  relayAudioTxSeqRef?: React.RefObject<number>;
  relayVideoRxSeqRef?: React.RefObject<number>;
  relayVideoTxSeqRef?: React.RefObject<number>;
  onForcePlayMedia: () => void;
}

function serializeTracks(stream: MediaStream | null): TrackDiagnosticInfo[] {
  if (!stream) return [];
  return stream.getTracks().map((t) => ({
    id: t.id.slice(0, 8),
    kind: t.kind,
    label: t.label || `${t.kind}-track`,
    enabled: t.enabled,
    muted: t.muted,
    readyState: t.readyState,
  }));
}

export function WebRtcDiagnosticsOverlay({
  open,
  onClose,
  role,
  callId,
  peerConnectionRef,
  localStreamRef,
  remoteAudioStreamRef,
  remoteVideoStreamRef,
  localVideoRef,
  remoteVideoRef,
  remoteAudioRef,
  remoteRelayCanvasRef,
  relayAudioRxSeqRef,
  relayAudioTxSeqRef,
  relayVideoRxSeqRef,
  relayVideoTxSeqRef,
  onForcePlayMedia,
}: WebRtcDiagnosticsOverlayProps) {
  const [logs, setLogs] = React.useState<WebRtcDiagnosticLogEntry[]>([]);
  const [snapshot, setSnapshot] = React.useState<WebRtcLiveSnapshot>({
    connectionState: 'new',
    iceConnectionState: 'new',
    iceGatheringState: 'new',
    signalingState: 'stable',
    candidatePairInfo: 'Negotiating...',
    rttMs: null,
    audioBytesReceived: 0,
    audioBytesSent: 0,
    videoBytesReceived: 0,
    videoBytesSent: 0,
    videoFramesDecoded: 0,
    videoFpsRx: 0,
    videoFpsTx: 0,
    turnProvider: 'pending',
    turnReason: '',
    relayAudioRxPackets: 0,
    relayAudioTxPackets: 0,
    relayVideoRxFrames: 0,
    relayVideoTxFrames: 0,
    isHybridRelayStreaming: false,
    localTracks: [],
    remoteAudioTracks: [],
    remoteVideoTracks: [],
    domMedia: {
      localVideoResolution: '0x0',
      localVideoPaused: true,
      remoteVideoResolution: '0x0',
      remoteVideoPaused: true,
      remoteAudioPaused: true,
      remoteAudioMuted: false,
    },
  });

  const appendLog = React.useCallback(
    (category: WebRtcDiagnosticLogEntry['category'], message: string) => {
      const now = new Date();
      const timestamp = now.toTimeString().split(' ')[0];
      setLogs((prev) => [
        {
          id: `${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
          timestamp,
          category,
          message,
        },
        ...prev.slice(0, 79),
      ]);
    },
    []
  );

  // Attach listeners to RTCPeerConnection state transitions & poll getStats() every 1s
  React.useEffect(() => {
    const pc = peerConnectionRef.current;
    if (!pc) return;

    const onConnChange = () => {
      appendLog('conn', `connectionState -> ${pc.connectionState}`);
    };
    const onIceConnChange = () => {
      appendLog('ice', `iceConnectionState -> ${pc.iceConnectionState}`);
    };
    const onIceGatherChange = () => {
      appendLog('gather', `iceGatheringState -> ${pc.iceGatheringState}`);
    };
    const onSignalingChange = () => {
      appendLog('signal', `signalingState -> ${pc.signalingState}`);
    };
    const onIceCandidate = (e: RTCPeerConnectionIceEvent) => {
      if (e.candidate) {
        appendLog(
          'ice',
          `Local ICE candidate: ${e.candidate.type || 'unknown'} (${e.candidate.protocol || 'udp'})`
        );
      } else {
        appendLog('gather', 'Local ICE candidate gathering completed');
      }
    };
    const onTrackEvent = (e: RTCTrackEvent) => {
      appendLog(
        'track',
        `Remote track received: kind=${e.track.kind} readyState=${e.track.readyState} muted=${e.track.muted}`
      );
    };

    pc.addEventListener('connectionstatechange', onConnChange);
    pc.addEventListener('iceconnectionstatechange', onIceConnChange);
    pc.addEventListener('icegatheringstatechange', onIceGatherChange);
    pc.addEventListener('signalingstatechange', onSignalingChange);
    pc.addEventListener('icecandidate', onIceCandidate);
    pc.addEventListener('track', onTrackEvent);

    appendLog(
      'conn',
      `Initialized monitor (${role}) conn=${pc.connectionState} ice=${pc.iceConnectionState} gather=${pc.iceGatheringState}`
    );

    return () => {
      pc.removeEventListener('connectionstatechange', onConnChange);
      pc.removeEventListener('iceconnectionstatechange', onIceConnChange);
      pc.removeEventListener('icegatheringstatechange', onIceGatherChange);
      pc.removeEventListener('signalingstatechange', onSignalingChange);
      pc.removeEventListener('icecandidate', onIceCandidate);
      pc.removeEventListener('track', onTrackEvent);
    };
  }, [peerConnectionRef, role, callId, appendLog]);

  const pollPeerDiagnostics = React.useCallback(async () => {
    const pc = peerConnectionRef.current;
    const localVid = localVideoRef.current;
    const remoteVid = remoteVideoRef.current;
    const remoteAud = remoteAudioRef.current;

    let candidatePairInfo = 'Waiting for active pair...';
    let rttMs: number | null = null;
    let audioBytesReceived = 0;
    let audioBytesSent = 0;
    let videoBytesReceived = 0;
    let videoBytesSent = 0;
    let videoFramesDecoded = 0;
    let videoFpsRx = 0;
    let videoFpsTx = 0;

    if (pc && pc.signalingState !== 'closed') {
      try {
        const stats = await pc.getStats();
        const candidatesMap = new Map<
          string,
          { candidateType?: string; protocol?: string; address?: string }
        >();

        stats.forEach((report) => {
          if (report.type === 'local-candidate' || report.type === 'remote-candidate') {
            candidatesMap.set(report.id, {
              candidateType: report.candidateType,
              protocol: report.protocol,
              address: report.address || report.ip,
            });
          }
        });

        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && (report.nominated || report.state === 'succeeded')) {
            const localCand = candidatesMap.get(report.localCandidateId);
            const remoteCand = candidatesMap.get(report.remoteCandidateId);
            candidatePairInfo = `${localCand?.candidateType || 'local'}(${
              localCand?.protocol || 'udp'
            }) ⇄ ${remoteCand?.candidateType || 'remote'}(${remoteCand?.protocol || 'udp'})`;
            if (typeof report.currentRoundTripTime === 'number') {
              rttMs = Math.round(report.currentRoundTripTime * 1000);
            }
          }
          if (report.type === 'inbound-rtp') {
            if (report.kind === 'audio') {
              audioBytesReceived += report.bytesReceived || 0;
            } else if (report.kind === 'video') {
              videoBytesReceived += report.bytesReceived || 0;
              videoFramesDecoded += report.framesDecoded || 0;
              const fps = (report as { framesPerSecond?: number }).framesPerSecond;
              if (typeof fps === 'number' && fps > 0) {
                videoFpsRx = Math.round(fps);
              }
            }
          }
          if (report.type === 'outbound-rtp') {
            if (report.kind === 'audio') {
              audioBytesSent += report.bytesSent || 0;
            } else if (report.kind === 'video') {
              videoBytesSent += report.bytesSent || 0;
              const fps = (report as { framesPerSecond?: number }).framesPerSecond;
              if (typeof fps === 'number' && fps > 0) {
                videoFpsTx = Math.round(fps);
              }
            }
          }
        });
      } catch {
        // Ignore transient stats read error
      }
    }

    const relayAudioRx = relayAudioRxSeqRef?.current || 0;
    const relayAudioTx = relayAudioTxSeqRef?.current || 0;
    const relayVideoRx = relayVideoRxSeqRef?.current || 0;
    const relayVideoTx = relayVideoTxSeqRef?.current || 0;
    const relayCanvas = remoteRelayCanvasRef?.current;
    const isHybridActive =
      relayAudioRx > 0 || relayAudioTx > 0 || relayVideoRx > 0 || relayVideoTx > 0;

    if (
      candidatePairInfo === 'Waiting for active pair...' &&
      isHybridActive
    ) {
      candidatePairInfo = 'Hybrid Edge + Isolated Shard Relay (Active)';
    }

    const remoteVidRes =
      remoteVid && remoteVid.videoWidth > 0
        ? `${remoteVid.videoWidth}x${remoteVid.videoHeight}`
        : relayCanvas && relayCanvas.width > 0 && relayVideoRx > 0
        ? `${relayCanvas.width}x${relayCanvas.height} (Relay)`
        : '0x0';

    setSnapshot({
      connectionState:
        pc?.connectionState === 'failed' && isHybridActive
          ? 'hybrid-relay'
          : pc?.connectionState || 'closed',
      iceConnectionState:
        (pc?.iceConnectionState === 'disconnected' || pc?.iceConnectionState === 'failed') &&
        isHybridActive
          ? 'hybrid-relay'
          : pc?.iceConnectionState || 'closed',
      iceGatheringState: pc?.iceGatheringState || 'new',
      signalingState: pc?.signalingState || 'closed',
      candidatePairInfo,
      rttMs,
      audioBytesReceived,
      audioBytesSent,
      videoBytesReceived,
      videoBytesSent,
      videoFramesDecoded,
      videoFpsRx,
      videoFpsTx,
      turnProvider: getLastTurnDiagnostics().hasTurnServer
        ? getLastTurnDiagnostics().provider
        : `stun-only`,
      turnReason: getLastTurnDiagnostics().reason || '',
      relayAudioRxPackets: relayAudioRx,
      relayAudioTxPackets: relayAudioTx,
      relayVideoRxFrames: relayVideoRx,
      relayVideoTxFrames: relayVideoTx,
      isHybridRelayStreaming: isHybridActive,
      localTracks: serializeTracks(localStreamRef.current),
      remoteAudioTracks: serializeTracks(remoteAudioStreamRef.current),
      remoteVideoTracks: serializeTracks(remoteVideoStreamRef.current),
      domMedia: {
        localVideoResolution: localVid
          ? `${localVid.videoWidth || 0}x${localVid.videoHeight || 0}`
          : '0x0',
        localVideoPaused: localVid ? localVid.paused : true,
        remoteVideoResolution: remoteVidRes,
        remoteVideoPaused: remoteVid ? remoteVid.paused : true,
        remoteAudioPaused: remoteAud ? remoteAud.paused : true,
        remoteAudioMuted: remoteAud ? remoteAud.muted : false,
      },
    });
  }, [
    peerConnectionRef,
    localStreamRef,
    remoteAudioStreamRef,
    remoteVideoStreamRef,
    localVideoRef,
    remoteVideoRef,
    remoteAudioRef,
    remoteRelayCanvasRef,
    relayAudioRxSeqRef,
    relayAudioTxSeqRef,
    relayVideoRxSeqRef,
    relayVideoTxSeqRef,
  ]);

  React.useEffect(() => {
    if (!open) return;
    void pollPeerDiagnostics();
    const timer = window.setInterval(() => {
      void pollPeerDiagnostics();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, pollPeerDiagnostics]);

  const handleCopyReport = async () => {
    const report = {
      callId,
      role,
      timestamp: new Date().toISOString(),
      snapshot,
      recentEvents: logs.slice(0, 30),
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      toast.success('Call diagnostic report copied to clipboard');
    } catch {
      toast.error('Could not copy diagnostic report');
    }
  };

  if (!open) return null;

  const badgeColor = (state: string) => {
    if (
      state === 'connected' ||
      state === 'completed' ||
      state === 'complete' ||
      state === 'stable' ||
      state === 'hybrid-relay'
    ) {
      return 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35';
    }
    if (state === 'checking' || state === 'connecting' || state === 'gathering') {
      return 'bg-amber-500/20 text-amber-300 border-amber-400/35';
    }
    if (state === 'failed' || state === 'disconnected') {
      return 'bg-red-500/20 text-red-300 border-red-400/35';
    }
    return 'bg-white/10 text-white/80 border-white/15';
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute inset-x-3 top-14 bottom-20 z-30 flex flex-col overflow-hidden rounded-2xl border border-[#A855F7]/45 bg-[#0D0B18]/95 text-white shadow-[0_20px_60px_rgba(0,0,0,0.85)] backdrop-blur-xl animate-in fade-in duration-150"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Activity className="h-4 w-4 text-[#D9F99D] shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-bold tracking-wide text-white truncate">
              Live Call Connection &amp; Media Quality Inspector
            </h3>
            <p className="font-mono text-[0.625rem] text-white/55 truncate">
              Role: {role.toUpperCase()} • ID: {callId}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onForcePlayMedia();
              appendLog('media', 'Manual Force Play triggered for audio & video elements');
              void pollPeerDiagnostics();
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[#D9F99D]/40 bg-[#D9F99D]/15 px-2.5 py-1 text-[0.65625rem] font-semibold text-[#D9F99D] hover:bg-[#D9F99D]/25 transition-colors cursor-pointer"
            title="Force resume audio and video playback"
          >
            <Play className="h-3 w-3" />
            <span>Resume Media</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-[0.65625rem] font-medium text-white/85 hover:bg-white/15 transition-colors cursor-pointer"
            title="Copy JSON diagnostic report"
          >
            <Copy className="h-3 w-3" />
            <span className="hidden sm:inline">Copy</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-white/75 hover:bg-white/20 hover:text-white transition-colors cursor-pointer"
            aria-label="Close Call Diagnostics"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Diagnostic Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[0.6875rem]">
        {/* 1. PeerConnection & ICE State Matrix */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <div className="rounded-xl border border-white/10 bg-white/5 p-2">
            <span className="text-[0.59375rem] uppercase tracking-wider text-white/50 block">
              Connection
            </span>
            <span
              className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 font-mono text-[0.65625rem] font-semibold ${badgeColor(
                snapshot.connectionState
              )}`}
            >
              {snapshot.connectionState}
            </span>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-2">
            <span className="text-[0.59375rem] uppercase tracking-wider text-white/50 block">
              ICE Connection
            </span>
            <span
              className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 font-mono text-[0.65625rem] font-semibold ${badgeColor(
                snapshot.iceConnectionState
              )}`}
            >
              {snapshot.iceConnectionState}
            </span>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-2">
            <span className="text-[0.59375rem] uppercase tracking-wider text-white/50 block">
              ICE Gathering
            </span>
            <span
              className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 font-mono text-[0.65625rem] font-semibold ${badgeColor(
                snapshot.iceGatheringState
              )}`}
            >
              {snapshot.iceGatheringState}
            </span>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-2">
            <span className="text-[0.59375rem] uppercase tracking-wider text-white/50 block">
              Signaling
            </span>
            <span
              className={`mt-1 inline-block rounded-md border px-1.5 py-0.5 font-mono text-[0.65625rem] font-semibold ${badgeColor(
                snapshot.signalingState
              )}`}
            >
              {snapshot.signalingState}
            </span>
          </div>
        </div>

        {/* 2. Active Transport Pair & RTP Bitrate / Frame Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
            <div className="flex items-center justify-between text-[0.625rem] text-white/55">
              <span>Selected ICE Pair</span>
              <Radio className="h-3 w-3 text-[#A855F7]" />
            </div>
            <p className="mt-1 font-mono text-[0.65625rem] font-semibold text-[#E9D5FF] truncate">
              {snapshot.candidatePairInfo}
            </p>
            <p className="mt-0.5 font-mono text-[0.625rem] text-white/60">
              RTT: {snapshot.rttMs !== null ? `${snapshot.rttMs} ms` : 'Measuring...'} • TURN:{' '}
              <strong
                className={
                  snapshot.turnProvider === 'stun-only' ? 'text-amber-300' : 'text-emerald-300'
                }
              >
                {snapshot.turnProvider}
              </strong>
              {snapshot.turnReason ? ` (${snapshot.turnReason})` : ''}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
            <div className="flex items-center justify-between text-[0.625rem] text-white/55">
              <span>Voice Audio RTP &amp; Hybrid Relay</span>
              <Volume2 className="h-3 w-3 text-[#D9F99D]" />
            </div>
            <p className="mt-1 font-mono text-[0.65625rem] text-white">
              RTP RX: <strong className="text-[#D9F99D]">{formatFileSize(snapshot.audioBytesReceived)}</strong>{' '}
              • TX: <strong>{formatFileSize(snapshot.audioBytesSent)}</strong>
            </p>
            <p className="mt-0.5 font-mono text-[0.625rem] text-white/60">
              Relay Pkts RX: <strong className="text-[#D9F99D]">{snapshot.relayAudioRxPackets}</strong> • TX:{' '}
              <strong>{snapshot.relayAudioTxPackets}</strong> •{' '}
              {snapshot.domMedia.remoteAudioMuted ? 'MUTED' : 'UNMUTED'}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-white/5 p-2.5">
            <div className="flex items-center justify-between text-[0.625rem] text-white/55">
              <span>Video RTP &amp; Hybrid Frames</span>
              <Video className="h-3 w-3 text-[#A855F7]" />
            </div>
            <p className="mt-1 font-mono text-[0.65625rem] text-white">
              RTP RX: <strong className="text-[#E9D5FF]">{formatFileSize(snapshot.videoBytesReceived)}</strong>{' '}
              • TX: <strong>{formatFileSize(snapshot.videoBytesSent)}</strong> •{' '}
              <strong className="text-[#D9F99D]">
                {snapshot.videoFpsRx || 0}/{snapshot.videoFpsTx || 0} FPS
              </strong>
            </p>
            <p className="mt-0.5 font-mono text-[0.625rem] text-white/60">
              Frames: {snapshot.videoFramesDecoded + snapshot.relayVideoRxFrames} (Relay TX:{' '}
              {snapshot.relayVideoTxFrames}) • Remote: {snapshot.domMedia.remoteVideoResolution} • Local:{' '}
              {snapshot.domMedia.localVideoResolution}
            </p>
          </div>
        </div>

        {/* 3. Local & Remote MediaStream Track Availability Table */}
        <div className="rounded-xl border border-white/10 bg-white/5 p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[0.625rem] font-bold uppercase tracking-wider text-white/70">
              MediaStream Tracks Availability
            </span>
            <button
              type="button"
              onClick={() => void pollPeerDiagnostics()}
              className="inline-flex items-center gap-1 text-[0.625rem] text-[#D9F99D] hover:underline cursor-pointer"
            >
              <RefreshCw className="h-2.5 w-2.5" />
              <span>Refresh</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono text-[0.625rem]">
            {/* Local Tracks */}
            <div className="rounded-lg border border-white/8 bg-black/35 p-2">
              <div className="text-white/60 font-semibold mb-1">
                Local Stream ({snapshot.localTracks.length})
              </div>
              {snapshot.localTracks.length === 0 ? (
                <p className="text-amber-300/80">No local tracks acquired</p>
              ) : (
                snapshot.localTracks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between py-0.5">
                    <span className="text-white">
                      {t.kind.toUpperCase()} ({t.id})
                    </span>
                    <span
                      className={
                        t.readyState === 'live' && t.enabled && !t.muted
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {t.readyState} / {t.enabled ? 'on' : 'off'}
                    </span>
                  </div>
                ))
              )}
            </div>

            {/* Remote Audio Tracks */}
            <div className="rounded-lg border border-white/8 bg-black/35 p-2">
              <div className="text-white/60 font-semibold mb-1">
                Remote Audio ({snapshot.remoteAudioTracks.length})
              </div>
              {snapshot.remoteAudioTracks.length === 0 ? (
                <p className="text-amber-300/80">Waiting for remote audio track</p>
              ) : (
                snapshot.remoteAudioTracks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between py-0.5">
                    <span className="text-white">
                      {t.kind.toUpperCase()} ({t.id})
                    </span>
                    <span
                      className={
                        t.readyState === 'live' && !t.muted
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {t.readyState} / {t.muted ? 'muted' : 'active'}
                    </span>
                  </div>
                ))
              )}
            </div>

            {/* Remote Video Tracks */}
            <div className="rounded-lg border border-white/8 bg-black/35 p-2">
              <div className="text-white/60 font-semibold mb-1">
                Remote Video ({snapshot.remoteVideoTracks.length})
              </div>
              {snapshot.remoteVideoTracks.length === 0 ? (
                <p className="text-white/45">No remote video track</p>
              ) : (
                snapshot.remoteVideoTracks.map((t) => (
                  <div key={t.id} className="flex items-center justify-between py-0.5">
                    <span className="text-white">
                      {t.kind.toUpperCase()} ({t.id})
                    </span>
                    <span
                      className={
                        t.readyState === 'live' && !t.muted
                          ? 'text-emerald-300'
                          : 'text-amber-300'
                      }
                    >
                      {t.readyState} / {t.muted ? 'muted' : 'active'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* 4. Real-Time Event Timeline Log */}
        <div className="rounded-xl border border-white/10 bg-black/50 p-2.5">
          <div className="flex items-center justify-between mb-1.5">
            <span className="inline-flex items-center gap-1.5 text-[0.625rem] font-bold uppercase tracking-wider text-white/70">
              <Terminal className="h-3 w-3 text-[#A855F7]" />
              <span>Real-Time Call Connection &amp; Network Event Log</span>
            </span>
            <span className="inline-flex items-center gap-1 text-[0.625rem] text-emerald-300">
              <CheckCircle2 className="h-3 w-3" />
              <span>Live</span>
            </span>
          </div>

          <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[0.625rem] pr-1">
            {logs.length === 0 ? (
              <p className="text-white/40">Listening for RTCPeerConnection state transitions...</p>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start gap-2 rounded bg-white/[0.03] px-2 py-1 text-white/85"
                >
                  <span className="text-white/45 shrink-0">{entry.timestamp}</span>
                  <span className="uppercase text-[0.5625rem] font-bold px-1 rounded bg-[#A855F7]/25 text-[#E9D5FF] shrink-0">
                    {entry.category}
                  </span>
                  <span className="break-all">{entry.message}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
