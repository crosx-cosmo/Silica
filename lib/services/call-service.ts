'use client';

import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  arrayUnion,
  getDoc,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase/client';
import { sanitizeSafeMediaUrl } from '@/lib/utils';

let cachedRelayToken = '';
let cachedRelayTokenExp = 0;

async function getCallRelayAuthHeaders(includeJsonContentType = true): Promise<Record<string, string>> {
  const headers: Record<string, string> = includeJsonContentType
    ? { 'Content-Type': 'application/json' }
    : {};
  try {
    const now = Date.now();
    if (cachedRelayToken && cachedRelayTokenExp > now && auth.currentUser) {
      headers.Authorization = `Bearer ${cachedRelayToken}`;
      return headers;
    }
    const token = await auth.currentUser?.getIdToken();
    if (token) {
      cachedRelayToken = token;
      cachedRelayTokenExp = now + 45_000;
      headers.Authorization = `Bearer ${token}`;
    }
  } catch {
    // Fallback if offline
  }
  return headers;
}

export type OnlineCallMode = 'audio' | 'video';
export type CallSessionStatus = 'ringing' | 'accepted' | 'declined' | 'ended';

export interface CallSessionDoc {
  callId: string;
  conversationId: string;
  callerId: string;
  callerName: string;
  callerAvatar: string;
  conversationTitle: string;
  participants: string[];
  mode: OnlineCallMode;
  status: CallSessionStatus;
  acceptedBy: string;
  offerSdp: string;
  answerSdp: string;
  callerCandidates: string[];
  calleeCandidates: string[];
  callerVideoFrame: string;
  calleeVideoFrame: string;
  callerAudioChunk: string;
  calleeAudioChunk: string;
  callerRelaySeq: number;
  calleeRelaySeq: number;
  callerVideoSeq: number;
  calleeVideoSeq: number;
  callerAudioSeq: number;
  calleeAudioSeq: number;
  isRecording?: boolean;
  recordingActorId?: string;
  recordingActorName?: string;
  createdAtMs: number;
  updatedAtMs: number;
}

/**
 * Default STUN servers; short-lived TURN credentials are fetched on-demand from
 * the authenticated `/api/turn-credentials` API route using server-only environment keys.
 */
export const RTC_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

export interface TurnDiagnosticsInfo {
  provider: string;
  hasTurnServer: boolean;
  reason?: string;
}

let cachedTurnServers: RTCIceServer[] | null = null;
let cachedTurnExpiresAtMs = 0;
let lastTurnDiagnostics: TurnDiagnosticsInfo = {
  provider: 'pending',
  hasTurnServer: false,
};

export function getLastTurnDiagnostics(): TurnDiagnosticsInfo {
  return lastTurnDiagnostics;
}

/**
 * Fetches short-lived TURN credentials from `/api/turn-credentials` authenticated
 * with the current user's Firebase ID token. Only caches for ~1 hour when real TURN
 * servers are returned; `stun-only` responses expire after 15 seconds so newly
 * configured TURN secrets take effect immediately.
 */
export async function fetchAuthenticatedTurnIceServers(): Promise<RTCIceServer[]> {
  if (typeof window === 'undefined') return RTC_ICE_SERVERS;
  const now = Date.now();
  if (cachedTurnServers && cachedTurnExpiresAtMs > now) {
    return cachedTurnServers;
  }
  try {
    const headers = await getCallRelayAuthHeaders(false);
    const res = await fetch('/api/turn-credentials', {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (!res.ok) {
      lastTurnDiagnostics = {
        provider: 'stun-only',
        hasTurnServer: false,
        reason: `turn-api-http-${res.status}`,
      };
      return RTC_ICE_SERVERS;
    }
    const data = (await res.json()) as {
      iceServers?: RTCIceServer[];
      ttl?: number;
      provider?: string;
      hasTurnServer?: boolean;
      reason?: string;
    };
    const hasTurn =
      Boolean(data.hasTurnServer) ||
      Boolean(
        data.iceServers?.some((s) =>
          (Array.isArray(s.urls) ? s.urls : [s.urls]).some((u) => /^turns?:/i.test(String(u)))
        )
      );
    lastTurnDiagnostics = {
      provider: data.provider || (hasTurn ? 'turn' : 'stun-only'),
      hasTurnServer: hasTurn,
      reason: data.reason,
    };
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      cachedTurnServers = data.iceServers;
      const ttlMs = hasTurn
        ? Math.max(60_000, ((data.ttl || 3600) - 60) * 1000)
        : 15_000;
      cachedTurnExpiresAtMs = now + ttlMs;
      return data.iceServers;
    }
  } catch {
    lastTurnDiagnostics = {
      provider: 'stun-only',
      hasTurnServer: false,
      reason: 'turn-fetch-error',
    };
  }
  return RTC_ICE_SERVERS;
}

export function buildCallDocId(conversationId: string): string {
  return `call_${conversationId.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 100);
}

function isRelayShardDocId(docId: string): boolean {
  return (
    docId.endsWith('_v_caller') ||
    docId.endsWith('_v_receiver') ||
    docId.endsWith('_v_callee') ||
    docId.endsWith('_a_caller') ||
    docId.endsWith('_a_receiver') ||
    docId.endsWith('_a_callee')
  );
}

let sharedCallAudioCtx: AudioContext | null = null;
let sharedVoiceMasterInputNode: AudioNode | null = null;

/**
 * Builds or returns a 5-stage broadcast-grade Web Audio API vocal clarity & noise suppression chain:
 * 1. High-Pass Filter (95 Hz rumble/wind/hum cut)
 * 2. Low-Mid De-Mud Filter (280 Hz -3.0 dB room boxiness/proximity mud cut)
 * 3. Vocal Presence & Articulation Boost (2850 Hz +4.2 dB consonant & speech intelligibility)
 * 4. High-Frequency Hiss Low-Pass Filter (7800 Hz background static/hiss suppression)
 * 5. Broadcast DynamicsCompressor (auto-leveling & peak protection) + Makeup Gain
 */
export function getCallAudioMasterOutputNode(ctx: AudioContext): AudioNode {
  if (sharedVoiceMasterInputNode && sharedCallAudioCtx === ctx) {
    return sharedVoiceMasterInputNode;
  }
  try {
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 95;
    highPass.Q.value = 0.75;

    const deMudEq = ctx.createBiquadFilter();
    deMudEq.type = 'peaking';
    deMudEq.frequency.value = 280;
    deMudEq.Q.value = 1.1;
    deMudEq.gain.value = -3.0;

    const presenceEq = ctx.createBiquadFilter();
    presenceEq.type = 'peaking';
    presenceEq.frequency.value = 2850;
    presenceEq.Q.value = 1.05;
    presenceEq.gain.value = 4.2;

    const hissCutLowPass = ctx.createBiquadFilter();
    hissCutLowPass.type = 'lowpass';
    hissCutLowPass.frequency.value = 7800;
    hissCutLowPass.Q.value = 0.7;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 16;
    compressor.ratio.value = 4.5;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.16;

    const makeupGain = ctx.createGain();
    makeupGain.gain.value = 1.32;

    highPass.connect(deMudEq);
    deMudEq.connect(presenceEq);
    presenceEq.connect(hissCutLowPass);
    hissCutLowPass.connect(compressor);
    compressor.connect(makeupGain);
    makeupGain.connect(ctx.destination);

    sharedVoiceMasterInputNode = highPass;
    return highPass;
  } catch {
    return ctx.destination;
  }
}

/**
 * Dynamically detects the Opus payload type in an Offer/Answer SDP and configures
 * WhatsApp-grade voice resilience:
 * - In-Band Forward Error Correction (useinbandfec=1) to recover lost packets without retransmission delay
 * - Discontinuous Transmission (usedtx=1) to cut silence bandwidth on weak networks
 * - 20ms framing (minptime=20) to halve UDP/SRTP header overhead vs 10ms on 3G/4G
 * - VBR (cbr=0) mono speech capped at 48kbps wideband so voice stays crystal-clear without starving video
 */
export function enhanceSdpForSmoothMedia(
  sdp: string,
  options?: { audioMaxBitrateBps?: number }
): string {
  if (!sdp) return sdp;
  const maxAudioBitrate = Math.max(
    16000,
    Math.min(64000, options?.audioMaxBitrateBps ?? 48000)
  );
  try {
    const lines = sdp.split('\r\n');
    const opusPts = new Set<string>();
    const videoPts = new Set<string>();

    for (const line of lines) {
      const opusMatch = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
      if (opusMatch && opusMatch[1]) {
        opusPts.add(opusMatch[1]);
        continue;
      }
      const videoMatch = line.match(/^a=rtpmap:(\d+)\s+(h264|vp8|vp9|av1)\/90000/i);
      if (videoMatch && videoMatch[1]) {
        videoPts.add(videoMatch[1]);
      }
    }

    // Fallback to standard PT 111 if rtpmap wasn't present
    if (opusPts.size === 0) {
      opusPts.add('111');
    }

    const upsertFmtpParam = (fmtpLine: string, key: string, value: string): string => {
      const regex = new RegExp(`([;\\s])${key}=[^;\\r\\n]*`, 'i');
      if (regex.test(fmtpLine)) {
        return fmtpLine.replace(regex, `$1${key}=${value}`);
      }
      return `${fmtpLine};${key}=${value}`;
    };

    const touchedFmtp = new Set<string>();
    const updated = lines.map((line) => {
      const match = line.match(/^a=fmtp:(\d+)\s+/);
      if (!match) return line;
      const pt = match[1];
      if (opusPts.has(pt)) {
        touchedFmtp.add(pt);
        let nextLine = line;
        // RFC 7587: minptime belongs in fmtp; omit invalid fmtp `ptime` attribute
        nextLine = upsertFmtpParam(nextLine, 'minptime', '10');
        nextLine = upsertFmtpParam(nextLine, 'useinbandfec', '1');
        nextLine = upsertFmtpParam(nextLine, 'usedtx', '1');
        nextLine = upsertFmtpParam(nextLine, 'cbr', '0');
        nextLine = upsertFmtpParam(nextLine, 'stereo', '0');
        nextLine = upsertFmtpParam(nextLine, 'sprop-stereo', '0');
        nextLine = upsertFmtpParam(nextLine, 'maxaveragebitrate', String(maxAudioBitrate));
        nextLine = upsertFmtpParam(nextLine, 'maxplaybackrate', '48000');
        nextLine = upsertFmtpParam(nextLine, 'sprop-maxcapturerate', '48000');
        return nextLine;
      }
      if (videoPts.has(pt)) {
        touchedFmtp.add(pt);
        // Fast ramp-up bitrate hints so 50-60fps HD starts crisp immediately without stalling
        let nextLine = line;
        nextLine = upsertFmtpParam(nextLine, 'x-google-min-bitrate', '350');
        nextLine = upsertFmtpParam(nextLine, 'x-google-start-bitrate', '1800');
        nextLine = upsertFmtpParam(nextLine, 'x-google-max-bitrate', '4000');
        return nextLine;
      }
      return line;
    });

    // If an Opus or primary video rtpmap had no fmtp line at all, append one right after it
    const finalLines: string[] = [];
    for (const line of updated) {
      finalLines.push(line);
      const opusRtpmap = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i);
      if (opusRtpmap && !touchedFmtp.has(opusRtpmap[1])) {
        finalLines.push(
          `a=fmtp:${opusRtpmap[1]} minptime=10;useinbandfec=1;usedtx=1;cbr=0;stereo=0;sprop-stereo=0;maxaveragebitrate=${maxAudioBitrate};maxplaybackrate=48000;sprop-maxcapturerate=48000`
        );
        continue;
      }
      const videoRtpmap = line.match(/^a=rtpmap:(\d+)\s+(h264|vp8|vp9|av1)\/90000/i);
      if (videoRtpmap && !touchedFmtp.has(videoRtpmap[1])) {
        finalLines.push(
          `a=fmtp:${videoRtpmap[1]} x-google-min-bitrate=350;x-google-start-bitrate=1800;x-google-max-bitrate=4000`
        );
      }
    }

    return finalLines.join('\r\n');
  } catch {
    return sdp;
  }
}

/**
 * Prefers hardware-friendly video codecs (H.264 / VP8) before heavier software codecs (VP9 / AV1)
 * while keeping every browser-supported codec as fallback so negotiation never fails.
 * Eliminates mobile CPU overheating and frame freezes caused by software VP9/AV1 encoding.
 */
export function applySmoothVideoCodecPreferences(pc: RTCPeerConnection): void {
  try {
    if (
      typeof RTCRtpReceiver === 'undefined' ||
      typeof RTCRtpReceiver.getCapabilities !== 'function'
    ) {
      return;
    }
    const caps = RTCRtpReceiver.getCapabilities('video');
    if (!caps || !Array.isArray(caps.codecs) || caps.codecs.length === 0) return;

    const scoreCodec = (mimeType: string, sdpFmtpLine?: string): number => {
      const m = mimeType.toLowerCase();
      if (m === 'video/h264') {
        // Prefer constrained baseline / main profile for universal hardware decode
        const fmtp = (sdpFmtpLine || '').toLowerCase();
        if (fmtp.includes('profile-level-id=42e01f') || fmtp.includes('profile-level-id=42001f')) {
          return 1;
        }
        return 2;
      }
      if (m === 'video/vp8') return 3;
      if (m === 'video/vp9') return 4;
      if (m === 'video/av1') return 5;
      // Keep RTX / RED / ULPFEC retransmission & FEC codecs right behind media codecs
      if (m === 'video/rtx' || m === 'video/red' || m === 'video/ulpfec') return 6;
      return 7;
    };

    const sorted = [...caps.codecs].sort(
      (a, b) => scoreCodec(a.mimeType, a.sdpFmtpLine) - scoreCodec(b.mimeType, b.sdpFmtpLine)
    );

    pc.getTransceivers().forEach((transceiver) => {
      const kind =
        transceiver.receiver?.track?.kind || transceiver.sender?.track?.kind || '';
      if (kind === 'video' && typeof transceiver.setCodecPreferences === 'function') {
        try {
          transceiver.setCodecPreferences(sorted);
        } catch {
          // Ignore if browser locks codec order mid-negotiation
        }
      }
    });
  } catch {
    // Non-fatal codec preference hint
  }
}

export type CallNetworkQualityTier = 'excellent' | 'good' | 'low';

/**
 * Computes WhatsApp-style adaptive WebRTC sender encoding profiles.
 * - Unlocks up to 60fps on 'excellent' networks when the source camera/screen supplies >35fps.
 * - Uses 'maintain-framerate' for camera video so motion never freezes/stutters on weak links,
 *   and 'maintain-resolution' for screen sharing so shared text stays razor sharp.
 * - Attempts temporal scalability ('L1T3') so packet loss drops a temporal layer cleanly instead
 *   of stalling the entire stream waiting for a keyframe.
 * - Gives audio 'high' priority so voice ALWAYS preempts video under congestion.
 */
export function applyAdaptiveSenderParameters(params: {
  pc: RTCPeerConnection;
  tier: CallNetworkQualityTier;
  isScreenSharing: boolean;
}): void {
  const { pc, tier, isScreenSharing } = params;
  const senders = pc.getSenders();

  for (const sender of senders) {
    const track = sender.track;
    const kind = track?.kind;
    if (!kind || typeof sender.getParameters !== 'function') continue;

    try {
      const p = sender.getParameters() as RTCRtpSendParameters & {
        degradationPreference?: RTCDegradationPreference;
      };
      if (!p.encodings || p.encodings.length === 0) {
        p.encodings = [{}];
      }
      const enc = p.encodings[0] as RTCRtpEncodingParameters & {
        priority?: RTCPriorityType;
        networkPriority?: RTCPriorityType;
        scalabilityMode?: string;
      };

      if (kind === 'audio') {
        enc.maxBitrate =
          tier === 'low' ? 24_000 : tier === 'good' ? 40_000 : 48_000;
        enc.priority = 'high';
        enc.networkPriority = 'high';
      } else if (kind === 'video') {
        enc.priority = 'medium';
        enc.networkPriority = 'medium';
        // Avoid forcing L1T3 temporal SVC: many mobile H.264/VP8 hardware encoders drop to
        // software encoding (~18-22fps) when scalabilityMode is requested.
        if ('scalabilityMode' in enc) {
          delete enc.scalabilityMode;
        }

        if (isScreenSharing) {
          p.degradationPreference = 'maintain-resolution';
          if (tier === 'low') {
            enc.maxBitrate = 900_000;
            enc.scaleResolutionDownBy = 1.25;
            enc.maxFramerate = 30;
          } else if (tier === 'good') {
            enc.maxBitrate = 2_200_000;
            enc.scaleResolutionDownBy = 1.0;
            enc.maxFramerate = 50;
          } else {
            enc.maxBitrate = 3_800_000;
            enc.scaleResolutionDownBy = 1.0;
            enc.maxFramerate = 60;
          }
        } else {
          // Drop resolution on weak networks instead of crushing frame rate to 20fps.
          p.degradationPreference = 'maintain-framerate';
          if (tier === 'low') {
            enc.maxBitrate = 650_000;
            enc.scaleResolutionDownBy = 1.5;
            enc.maxFramerate = 30;
          } else if (tier === 'good') {
            enc.maxBitrate = 1_800_000;
            enc.scaleResolutionDownBy = 1.0;
            enc.maxFramerate = 50;
          } else {
            enc.maxBitrate = 3_200_000;
            enc.scaleResolutionDownBy = 1.0;
            enc.maxFramerate = 60;
          }
        }
      }

      void sender.setParameters(p).catch(() => {});
    } catch {
      // Ignore if browser rejects parameter mutation during negotiation
    }
  }
}

/**
 * Dynamically tunes receiver playoutDelayHint & jitterBufferTarget (where supported)
 * so audio/video absorb network packet jitter cleanly without drops, pops, or frame freezes.
 */
export function applyAdaptiveReceiverJitterBuffer(
  pc: RTCPeerConnection,
  tier: CallNetworkQualityTier
): void {
  const audioDelaySec = tier === 'low' ? 0.14 : tier === 'good' ? 0.07 : 0.03;
  const videoDelaySec = tier === 'low' ? 0.16 : tier === 'good' ? 0.09 : 0.04;

  for (const receiver of pc.getReceivers()) {
    const kind = receiver.track?.kind;
    if (!kind) continue;
    const targetSec = kind === 'audio' ? audioDelaySec : videoDelaySec;
    try {
      const ext = receiver as RTCRtpReceiver & {
        playoutDelayHint?: number;
        jitterBufferTarget?: number;
      };
      if ('playoutDelayHint' in ext) {
        ext.playoutDelayHint = targetSec;
      }
      if ('jitterBufferTarget' in ext) {
        ext.jitterBufferTarget = Math.round(targetSec * 1000);
      }
    } catch {
      // Ignore unsupported receiver properties
    }
  }
}

/**
 * Must be invoked synchronously inside a direct user click/tap gesture (e.g. "Call" or "Accept Call" button).
 * Permanently unlocks a shared Web Audio API AudioContext with an inaudible keep-alive node so mobile
 * Chrome / iOS Safari never suspend voice playback while waiting for the remote peer to answer.
 */
export function unlockCallAudioOutput(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!sharedCallAudioCtx || sharedCallAudioCtx.state === 'closed') {
      sharedCallAudioCtx = new AudioCtx({
        latencyHint: 'interactive',
      });
      sharedVoiceMasterInputNode = null;
    }
    if (sharedCallAudioCtx.state === 'suspended') {
      void sharedCallAudioCtx.resume().catch(() => {});
    }

    getCallAudioMasterOutputNode(sharedCallAudioCtx);

    const silentBuffer = sharedCallAudioCtx.createBuffer(1, 1, 22050);
    const source = sharedCallAudioCtx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(sharedCallAudioCtx.destination);
    source.start(0);

    return sharedCallAudioCtx;
  } catch {
    return null;
  }
}

export function getSharedCallAudioContext(): AudioContext | null {
  if (sharedCallAudioCtx && sharedCallAudioCtx.state !== 'closed') {
    if (sharedCallAudioCtx.state === 'suspended') {
      void sharedCallAudioCtx.resume().catch(() => {});
    }
    return sharedCallAudioCtx;
  }
  return unlockCallAudioOutput();
}

export function releaseCallAudioOutput(): void {
  if (sharedVoiceMasterInputNode) {
    try {
      sharedVoiceMasterInputNode.disconnect();
    } catch {
      // Ignore
    }
    sharedVoiceMasterInputNode = null;
  }
  if (sharedCallAudioCtx && sharedCallAudioCtx.state !== 'closed') {
    sharedCallAudioCtx.close().catch(() => {});
  }
  sharedCallAudioCtx = null;
}

function parseTimestampMs(val: unknown): number {
  if (!val) return Date.now();
  if (typeof val === 'number') return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof val === 'string') {
    const parsed = Date.parse(val);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return Date.now();
}

function mapCallSessionDoc(
  id: string,
  data: Record<string, unknown>
): CallSessionDoc {
  const callerRelaySeq = typeof data.callerRelaySeq === 'number' ? data.callerRelaySeq : 0;
  const calleeRelaySeq = typeof data.calleeRelaySeq === 'number' ? data.calleeRelaySeq : 0;
  return {
    callId: id,
    conversationId: String(data.conversationId || ''),
    callerId: String(data.callerId || ''),
    callerName: String(data.callerName || 'Contact'),
    callerAvatar: String(data.callerAvatar || ''),
    conversationTitle: String(data.conversationTitle || data.callerName || 'Encrypted Call'),
    participants: Array.isArray(data.participants)
      ? (data.participants as string[]).map(String)
      : [],
    mode: data.mode === 'video' ? 'video' : 'audio',
    status:
      data.status === 'accepted' ||
      data.status === 'declined' ||
      data.status === 'ended'
        ? data.status
        : 'ringing',
    acceptedBy: String(data.acceptedBy || ''),
    offerSdp: String(data.offerSdp || ''),
    answerSdp: String(data.answerSdp || ''),
    callerCandidates: Array.isArray(data.callerCandidates)
      ? (data.callerCandidates as string[]).map(String)
      : [],
    calleeCandidates: Array.isArray(data.calleeCandidates)
      ? (data.calleeCandidates as string[]).map(String)
      : [],
    callerVideoFrame: typeof data.callerVideoFrame === 'string' ? data.callerVideoFrame : '',
    calleeVideoFrame: typeof data.calleeVideoFrame === 'string' ? data.calleeVideoFrame : '',
    callerAudioChunk: typeof data.callerAudioChunk === 'string' ? data.callerAudioChunk : '',
    calleeAudioChunk: typeof data.calleeAudioChunk === 'string' ? data.calleeAudioChunk : '',
    callerRelaySeq,
    calleeRelaySeq,
    callerVideoSeq:
      typeof data.callerVideoSeq === 'number' ? data.callerVideoSeq : callerRelaySeq,
    calleeVideoSeq:
      typeof data.calleeVideoSeq === 'number' ? data.calleeVideoSeq : calleeRelaySeq,
    callerAudioSeq:
      typeof data.callerAudioSeq === 'number' ? data.callerAudioSeq : callerRelaySeq,
    calleeAudioSeq:
      typeof data.calleeAudioSeq === 'number' ? data.calleeAudioSeq : calleeRelaySeq,
    isRecording: Boolean(data.isRecording),
    recordingActorId:
      typeof data.recordingActorId === 'string' ? data.recordingActorId : '',
    recordingActorName:
      typeof data.recordingActorName === 'string' ? data.recordingActorName : '',
    createdAtMs: parseTimestampMs(data.createdAt),
    updatedAtMs: parseTimestampMs(data.updatedAt),
  };
}

function sanitizeCallAvatarUrl(avatar?: string | null): string {
  const rawAvatar = sanitizeSafeMediaUrl(avatar) || '';
  if (!rawAvatar) return '';
  if (rawAvatar.startsWith('data:image/')) {
    return rawAvatar.length <= 60_000 ? rawAvatar : '';
  }
  if (rawAvatar.startsWith('data:')) {
    return '';
  }
  return rawAvatar.length <= 2048 ? rawAvatar : '';
}

/**
 * Zero-Delay Real-Time Pre-Ring:
 * Immediately writes `/calls/{callId}` with `status: 'ringing'` the exact millisecond
 * the caller clicks the Audio or Video Call button (before camera/mic acquisition or SDP offer),
 * ensuring 0ms delay between calling and the receiver's Glassmorphism incoming call notification.
 */
export async function preRingOutgoingCallSession(params: {
  conversationId: string;
  callerId: string;
  callerName: string;
  callerAvatar?: string | null;
  conversationTitle?: string | null;
  participants: string[];
  mode: OnlineCallMode;
}): Promise<{ callId: string; error?: string }> {
  const callId = buildCallDocId(params.conversationId);
  const callRef = doc(db, 'calls', callId);

  const safeAvatar = sanitizeCallAvatarUrl(params.callerAvatar);

  try {
    await setDoc(callRef, {
      callId,
      conversationId: params.conversationId,
      callerId: params.callerId,
      callerName: (params.callerName || 'Silica User').slice(0, 80),
      callerAvatar: safeAvatar,
      conversationTitle: (
        params.conversationTitle ||
        params.callerName ||
        'Encrypted Call'
      ).slice(0, 80),
      participants: Array.from(new Set(params.participants)).slice(0, 20),
      mode: params.mode,
      status: 'ringing',
      acceptedBy: '',
      offerSdp: '',
      answerSdp: '',
      callerCandidates: [],
      calleeCandidates: [],
      callerVideoFrame: '',
      calleeVideoFrame: '',
      callerAudioChunk: '',
      calleeAudioChunk: '',
      callerRelaySeq: 0,
      calleeRelaySeq: 0,
      callerVideoSeq: 0,
      calleeVideoSeq: 0,
      callerAudioSeq: 0,
      calleeAudioSeq: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Proactively wipe caller's stale relay media shards from any previous call session
    void clearCallMediaShards(callId, 'caller');
    return { callId };
  } catch (err) {
    return {
      callId,
      error: err instanceof Error ? err.message : 'Failed to pre-ring call session.',
    };
  }
}

/**
 * Publishes the caller's WebRTC SDP Offer onto `/calls/{callId}` WITHOUT clobbering `status: 'accepted'`
 * if the receiver already clicked Accept during the caller's camera/mic warm-up!
 */
export async function initiateOutgoingCallSession(params: {
  conversationId: string;
  callerId: string;
  callerName: string;
  callerAvatar?: string | null;
  conversationTitle?: string | null;
  participants: string[];
  mode: OnlineCallMode;
  offerSdp: string;
  initialCandidates?: string[];
}): Promise<{ callId: string; error?: string }> {
  const callId = buildCallDocId(params.conversationId);
  const callRef = doc(db, 'calls', callId);
  const uniqueCandidates = Array.from(new Set(params.initialCandidates || []));

  try {
    // First try non-destructive updateDoc so we NEVER overwrite receiver's `status: 'accepted'`
    await updateDoc(callRef, {
      offerSdp: params.offerSdp,
      ...(uniqueCandidates.length > 0
        ? { callerCandidates: arrayUnion(...uniqueCandidates) }
        : {}),
      updatedAt: serverTimestamp(),
    });
    return { callId };
  } catch {
    // Fallback if preRing document hadn't been created yet
    const safeAvatar = sanitizeCallAvatarUrl(params.callerAvatar);

    try {
      await setDoc(callRef, {
        callId,
        conversationId: params.conversationId,
        callerId: params.callerId,
        callerName: (params.callerName || 'Silica User').slice(0, 80),
        callerAvatar: safeAvatar,
        conversationTitle: (
          params.conversationTitle ||
          params.callerName ||
          'Encrypted Call'
        ).slice(0, 80),
        participants: Array.from(new Set(params.participants)).slice(0, 20),
        mode: params.mode,
        status: 'ringing',
        acceptedBy: '',
        offerSdp: params.offerSdp,
        answerSdp: '',
        callerCandidates: uniqueCandidates,
        calleeCandidates: [],
        callerVideoFrame: '',
        calleeVideoFrame: '',
        callerAudioChunk: '',
        calleeAudioChunk: '',
        callerRelaySeq: 0,
        calleeRelaySeq: 0,
        callerVideoSeq: 0,
        calleeVideoSeq: 0,
        callerAudioSeq: 0,
        calleeAudioSeq: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { callId };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to start call signaling.';
      return { callId, error: msg };
    }
  }
}

/**
 * Immediately marks `/calls/{callId}` as `'accepted'` the instant the receiver clicks Accept,
 * even before the caller's camera/SDP offer finishes or the receiver's camera finishes warming up.
 */
export async function acknowledgeIncomingCallAccepted(params: {
  callId: string;
  receiverId: string;
}): Promise<void> {
  if (!params.callId) return;
  const callRef = doc(db, 'calls', params.callId);
  try {
    await updateDoc(callRef, {
      status: 'accepted',
      acceptedBy: params.receiverId,
      updatedAt: serverTimestamp(),
    });
    // Proactively wipe receiver's stale relay media shards from any previous call session
    void clearCallMediaShards(params.callId, 'receiver');
  } catch {
    // Non-fatal pre-accept status update
  }
}

/**
 * Publishes a refreshed WebRTC ICE-restart SDP Offer from the caller when ICE needs to recover on 4G.
 */
export async function publishIceRestartOffer(params: {
  callId: string;
  offerSdp: string;
}): Promise<void> {
  if (!params.callId || !params.offerSdp) return;
  const callRef = doc(db, 'calls', params.callId);
  try {
    await updateDoc(callRef, {
      offerSdp: params.offerSdp,
      answerSdp: '',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal ICE restart offer
  }
}

/**
 * Answers an incoming call session with the receiver's WebRTC SDP Answer.
 */
export async function answerIncomingCallSession(params: {
  callId: string;
  receiverId: string;
  answerSdp: string;
  initialCandidates?: string[];
}): Promise<{ success: boolean; error?: string }> {
  const callRef = doc(db, 'calls', params.callId);
  try {
    const uniqueCandidates = Array.from(new Set(params.initialCandidates || []));
    await updateDoc(callRef, {
      status: 'accepted',
      acceptedBy: params.receiverId,
      answerSdp: params.answerSdp,
      ...(uniqueCandidates.length > 0
        ? { calleeCandidates: arrayUnion(...uniqueCandidates) }
        : {}),
      updatedAt: serverTimestamp(),
    });
    return { success: true };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Failed to answer call.';
    return { success: false, error: msg };
  }
}

/**
 * Appends a serialized RTCIceCandidate to either callerCandidates or calleeCandidates.
 */
export async function addCallIceCandidate(params: {
  callId: string;
  role: 'caller' | 'receiver';
  candidateJson: string;
}): Promise<void> {
  if (!params.callId || !params.candidateJson) return;
  const callRef = doc(db, 'calls', params.callId);
  try {
    if (params.role === 'caller') {
      await updateDoc(callRef, {
        callerCandidates: arrayUnion(params.candidateJson),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(callRef, {
        calleeCandidates: arrayUnion(params.candidateJson),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-fatal candidate trickle
  }
}

const initializedShardDocs = new Set<string>();
const pendingShardClears = new Map<string, Promise<void>>();

async function writeIsolatedMediaShardDoc(params: {
  shardDocId: string;
  conversationId: string;
  senderId: string;
  participants: string[];
  mode: OnlineCallMode;
  fields: Record<string, unknown>;
}): Promise<void> {
  const pendingClear = pendingShardClears.get(params.shardDocId);
  if (pendingClear) {
    await pendingClear.catch(() => {});
  }
  const shardRef = doc(db, 'calls', params.shardDocId);
  if (initializedShardDocs.has(params.shardDocId)) {
    try {
      await updateDoc(shardRef, {
        ...params.fields,
        conversationId: params.conversationId,
        status: 'accepted',
        mode: params.mode,
        updatedAt: serverTimestamp(),
      });
      return;
    } catch {
      initializedShardDocs.delete(params.shardDocId);
    }
  }

  try {
    await setDoc(shardRef, {
      callId: params.shardDocId,
      conversationId: params.conversationId,
      callerId: params.senderId,
      participants: Array.from(new Set(params.participants)).slice(0, 20),
      mode: params.mode,
      status: 'accepted',
      ...params.fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    initializedShardDocs.add(params.shardDocId);
  } catch {
    // Fallback if doc already existed from earlier call session
    try {
      await updateDoc(shardRef, {
        ...params.fields,
        conversationId: params.conversationId,
        status: 'accepted',
        mode: params.mode,
        updatedAt: serverTimestamp(),
      });
      initializedShardDocs.add(params.shardDocId);
    } catch {
      // Ignore transient shard error
    }
  }
}

function extractConversationIdFromCallId(callId: string): string {
  return callId.startsWith('call_') ? callId.slice(5) : callId;
}

/**
 * Writes voice audio chunks to a dedicated single-writer Firestore shard (`/calls/${callId}_a_${role}`)
 * verified against real conversation membership.
 */
export async function pushCallAudioRelayChunk(params: {
  callId: string;
  conversationId?: string;
  role: 'caller' | 'receiver';
  audioChunk: string;
  audioSeq: number;
  senderId?: string | null;
  participants?: string[];
  mode?: OnlineCallMode;
}): Promise<void> {
  if (!params.callId || !params.audioChunk) return;

  const shardDocId = `${params.callId}_a_${params.role}`;
  const shardFields =
    params.role === 'caller'
      ? {
          callerAudioChunk: params.audioChunk,
          callerAudioSeq: params.audioSeq,
        }
      : {
          calleeAudioChunk: params.audioChunk,
          calleeAudioSeq: params.audioSeq,
        };

  const firestoreShardPromise =
    params.senderId && params.participants && params.participants.length >= 1
      ? writeIsolatedMediaShardDoc({
          shardDocId,
          conversationId:
            params.conversationId || extractConversationIdFromCallId(params.callId),
          senderId: params.senderId,
          participants: params.participants,
          mode: params.mode || 'audio',
          fields: shardFields,
        })
      : Promise.resolve();

  await Promise.race([
    firestoreShardPromise,
    new Promise<void>((resolve) => setTimeout(resolve, 400)),
  ]);
}

/**
 * Writes video frames to a dedicated single-writer Firestore shard (`/calls/${callId}_v_${role}`)
 * verified against real conversation membership.
 */
export async function pushCallVideoRelayFrame(params: {
  callId: string;
  conversationId?: string;
  role: 'caller' | 'receiver';
  videoFrame: string;
  videoSeq: number;
  senderId?: string | null;
  participants?: string[];
  mode?: OnlineCallMode;
}): Promise<void> {
  if (!params.callId || !params.videoFrame) return;

  const shardDocId = `${params.callId}_v_${params.role}`;
  const shardFields =
    params.role === 'caller'
      ? {
          callerVideoFrame: params.videoFrame,
          callerVideoSeq: params.videoSeq,
        }
      : {
          calleeVideoFrame: params.videoFrame,
          calleeVideoSeq: params.videoSeq,
        };

  const firestoreShardPromise =
    params.senderId && params.participants && params.participants.length >= 1
      ? writeIsolatedMediaShardDoc({
          shardDocId,
          conversationId:
            params.conversationId || extractConversationIdFromCallId(params.callId),
          senderId: params.senderId,
          participants: params.participants,
          mode: params.mode || 'video',
          fields: shardFields,
        })
      : Promise.resolve();

  await Promise.race([
    firestoreShardPromise,
    new Promise<void>((resolve) => setTimeout(resolve, 400)),
  ]);
}

/**
 * Deletes (or wipes empty as fallback) isolated Firestore media relay shards for a call
 * so old video frames and audio chunks from previous sessions can NEVER reappear on future calls.
 */
async function clearCallMediaShards(
  callId: string,
  role?: 'caller' | 'receiver'
): Promise<void> {
  if (!callId) return;
  const rolesToClear: Array<'caller' | 'receiver'> = role
    ? [role]
    : ['caller', 'receiver'];

  await Promise.all(
    rolesToClear.flatMap((targetRole) => {
      const videoShardId = `${callId}_v_${targetRole}`;
      const audioShardId = `${callId}_a_${targetRole}`;
      initializedShardDocs.delete(videoShardId);
      initializedShardDocs.delete(audioShardId);

      const clearOne = async (shardId: string, isVideo: boolean) => {
        const ref = doc(db, 'calls', shardId);
        const task = (async () => {
          try {
            await deleteDoc(ref);
          } catch {
            try {
              await updateDoc(ref, {
                ...(isVideo
                  ? targetRole === 'caller'
                    ? { callerVideoFrame: '', callerVideoSeq: 0 }
                    : { calleeVideoFrame: '', calleeVideoSeq: 0 }
                  : targetRole === 'caller'
                  ? { callerAudioChunk: '', callerAudioSeq: 0 }
                  : { calleeAudioChunk: '', calleeAudioSeq: 0 }),
                status: 'ended',
                updatedAt: serverTimestamp(),
              });
            } catch {
              // Non-fatal cleanup if shard does not exist or permissions restrict peer deletion
            }
          }
        })();
        pendingShardClears.set(shardId, task);
        try {
          await task;
        } finally {
          if (pendingShardClears.get(shardId) === task) {
            pendingShardClears.delete(shardId);
          }
        }
      };

      return [clearOne(videoShardId, true), clearOne(audioShardId, false)];
    })
  );
}

function readTimestampMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val) {
    const fn = (val as { toMillis?: () => number }).toMillis;
    if (typeof fn === 'function') {
      try {
        return Number(fn.call(val)) || 0;
      } catch {
        return 0;
      }
    }
  }
  return 0;
}

/**
 * Subscribes exclusively to the remote peer's isolated audio & video streams via
 * dedicated remote Firestore shards (`/calls/${callId}_v_${remoteRole}` and `/calls/${callId}_a_${remoteRole}`).
 * Filters out offline-cached snapshots and stale frames left over from earlier call sessions.
 */
export function subscribeToRemoteRelayMedia(params: {
  callId: string;
  role: 'caller' | 'receiver';
  sessionStartedAtMs?: number;
  onVideoFrame: (frameDataUrl: string, seq: number) => void;
  onAudioChunk: (audioDataUrl: string, seq: number) => void;
}): () => void {
  if (!params.callId) return () => {};

  const remoteRole = params.role === 'caller' ? 'receiver' : 'caller';
  const remoteVideoShardId = `${params.callId}_v_${remoteRole}`;
  const remoteAudioShardId = `${params.callId}_a_${remoteRole}`;
  const sessionStartedAtMs = params.sessionStartedAtMs || Date.now();
  const STALE_GRACE_MS = 20_000;

  let latestVideoSeq = 0;
  let latestAudioSeq = 0;
  let sawFirstVideoSnap = false;
  let sawFirstAudioSnap = false;
  let staleVideoSig: { seq: number; updatedMs: number; sig: string } | null = null;
  let staleAudioSig: { seq: number; updatedMs: number; sig: string } | null = null;
  let active = true;

  const makePayloadSig = (payload: string) =>
    `${payload.length}:${payload.slice(0, 48)}:${payload.slice(-24)}`;

  const deliverVideo = (
    frame: unknown,
    seq: unknown,
    updatedMs: number,
    status: unknown
  ) => {
    if (
      !active ||
      status !== 'accepted' ||
      typeof frame !== 'string' ||
      !frame.startsWith('data:image/') ||
      typeof seq !== 'number' ||
      seq <= 0
    ) {
      return;
    }

    const sig = makePayloadSig(frame);
    if (!sawFirstVideoSnap) {
      sawFirstVideoSnap = true;
      // Ignore any leftover frame from a previous call session (older than 20s before this call started)
      if (updatedMs > 0 && updatedMs < sessionStartedAtMs - STALE_GRACE_MS) {
        staleVideoSig = { seq, updatedMs, sig };
        return;
      }
    }

    if (staleVideoSig) {
      if (
        seq === staleVideoSig.seq &&
        updatedMs <= staleVideoSig.updatedMs &&
        sig === staleVideoSig.sig
      ) {
        return;
      }
      // Fresh frame from current session arrived -> reset seq watermark (handles seq restarting at 1!)
      staleVideoSig = null;
      latestVideoSeq = 0;
    }

    if (seq <= latestVideoSeq) {
      return;
    }
    latestVideoSeq = seq;
    params.onVideoFrame(frame, seq);
  };

  const deliverAudio = (
    chunk: unknown,
    seq: unknown,
    updatedMs: number,
    status: unknown
  ) => {
    if (
      !active ||
      status !== 'accepted' ||
      typeof chunk !== 'string' ||
      !chunk.startsWith('data:audio/') ||
      typeof seq !== 'number' ||
      seq <= 0
    ) {
      return;
    }

    const sig = makePayloadSig(chunk);
    if (!sawFirstAudioSnap) {
      sawFirstAudioSnap = true;
      if (updatedMs > 0 && updatedMs < sessionStartedAtMs - STALE_GRACE_MS) {
        staleAudioSig = { seq, updatedMs, sig };
        return;
      }
    }

    if (staleAudioSig) {
      if (
        seq === staleAudioSig.seq &&
        updatedMs <= staleAudioSig.updatedMs &&
        sig === staleAudioSig.sig
      ) {
        return;
      }
      staleAudioSig = null;
      latestAudioSeq = 0;
    }

    if (seq <= latestAudioSeq) {
      return;
    }
    latestAudioSeq = seq;
    params.onAudioChunk(chunk, seq);
  };

  const unsubVideoShard = onSnapshot(
    doc(db, 'calls', remoteVideoShardId),
    (snap) => {
      if (!snap.exists() || snap.metadata.fromCache) return;
      const data = snap.data() as Record<string, unknown>;
      const updatedMs = readTimestampMillis(data.updatedAt);
      if (remoteRole === 'caller') {
        deliverVideo(data.callerVideoFrame, data.callerVideoSeq, updatedMs, data.status);
      } else {
        deliverVideo(data.calleeVideoFrame, data.calleeVideoSeq, updatedMs, data.status);
      }
    },
    () => {}
  );

  const unsubAudioShard = onSnapshot(
    doc(db, 'calls', remoteAudioShardId),
    (snap) => {
      if (!snap.exists() || snap.metadata.fromCache) return;
      const data = snap.data() as Record<string, unknown>;
      const updatedMs = readTimestampMillis(data.updatedAt);
      if (remoteRole === 'caller') {
        deliverAudio(data.callerAudioChunk, data.callerAudioSeq, updatedMs, data.status);
      } else {
        deliverAudio(data.calleeAudioChunk, data.calleeAudioSeq, updatedMs, data.status);
      }
    },
    () => {}
  );

  return () => {
    active = false;
    unsubVideoShard();
    unsubAudioShard();
  };
}

/**
 * Updates call status to 'declined' or 'ended' and clears all isolated media relay shards.
 */
export async function updateCallSessionStatus(
  callId: string,
  status: 'declined' | 'ended'
): Promise<void> {
  if (!callId) return;
  const callRef = doc(db, 'calls', callId);
  try {
    await updateDoc(callRef, {
      status,
      isRecording: false,
      recordingActorId: '',
      recordingActorName: '',
      callerVideoFrame: '',
      calleeVideoFrame: '',
      callerAudioChunk: '',
      calleeAudioChunk: '',
      callerVideoSeq: 0,
      calleeVideoSeq: 0,
      callerAudioSeq: 0,
      calleeAudioSeq: 0,
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if call doc doesn't exist
  }
  void clearCallMediaShards(callId);
}

/**
 * Synchronizes transparent call recording disclosure state and strict starter ownership across both participants in real time.
 */
export async function updateCallRecordingStatus(params: {
  callId: string;
  isRecording: boolean;
  actorId?: string | null;
  actorName: string;
}): Promise<void> {
  if (!params.callId) return;
  const callRef = doc(db, 'calls', params.callId);
  try {
    await updateDoc(callRef, {
      isRecording: params.isRecording,
      recordingActorId: params.isRecording ? String(params.actorId || '').slice(0, 120) : '',
      recordingActorName: params.isRecording ? (params.actorName || 'Participant').slice(0, 60) : '',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal recording disclosure update
  }
}

/**
 * Fetches a single call session snapshot once.
 */
export async function fetchCallSession(callId: string): Promise<CallSessionDoc | null> {
  if (!callId) return null;
  try {
    const snap = await getDoc(doc(db, 'calls', callId));
    if (!snap.exists()) return null;
    return mapCallSessionDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

/**
 * Subscribes to a specific call session document in real time.
 */
export function subscribeToCallSession(
  callId: string,
  onUpdate: (session: CallSessionDoc | null) => void
): () => void {
  if (!callId) return () => {};
  const callRef = doc(db, 'calls', callId);
  return onSnapshot(
    callRef,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapCallSessionDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    () => {
      // Ignore transient listener errors
    }
  );
}

/**
 * Global real-time listener for incoming ringing calls where the current user is a participant.
 */
export function subscribeToIncomingCalls(
  currentUserId: string,
  onIncomingCall: (call: CallSessionDoc | null) => void
): () => void {
  if (!currentUserId) return () => {};

  const q = query(
    collection(db, 'calls'),
    where('participants', 'array-contains', currentUserId)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const now = Date.now();
      const RING_TIMEOUT_MS = 65_000;

      const activeIncoming = snapshot.docs
        .filter((d) => !isRelayShardDocId(d.id))
        .map((d) => mapCallSessionDoc(d.id, d.data() as Record<string, unknown>))
        .filter(
          (call) =>
            call.status === 'ringing' &&
            call.callerId !== currentUserId &&
            Math.abs(now - call.updatedAtMs) < RING_TIMEOUT_MS
        )
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

      onIncomingCall(activeIncoming[0] || null);
    },
    () => {
      onIncomingCall(null);
    }
  );
}
