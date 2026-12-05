'use client';

import {
  collection,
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
 * Global low-latency STUN + multi-port TURN (UDP 80/443, TCP 443, TLS 443) servers
 * so WebRTC media punches through 4G LTE Carrier-Grade Symmetric NAT (CGNAT) and strict firewalls.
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
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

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
let keepAliveOscillator: OscillatorNode | null = null;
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
 * Processes an outgoing local microphone MediaStream through a dedicated 5-stage
 * Noise Suppression & Vocal Clarity DSP chain so the transmitted voice is studio-clear
 * with minimal ambient rumble, room mud, or high-frequency hiss.
 */
export function createNoiseSuppressedVocalStream(rawStream: MediaStream): {
  processedStream: MediaStream;
  cleanup: () => void;
} {
  if (typeof window === 'undefined' || rawStream.getAudioTracks().length === 0) {
    return { processedStream: rawStream, cleanup: () => {} };
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return { processedStream: rawStream, cleanup: () => {} };
    }
    const ctx = new AudioCtx({ latencyHint: 'interactive' });
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const source = ctx.createMediaStreamSource(rawStream);

    // Stage 1: Steep High-Pass (100 Hz) removes AC hum, traffic rumble, and mic handling noise
    const hpFilter = ctx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.frequency.value = 100;
    hpFilter.Q.value = 0.8;

    // Stage 2: Low-Mid Mud Attenuation (260 Hz, -3.5 dB) clears muffled voice resonance
    const mudCut = ctx.createBiquadFilter();
    mudCut.type = 'peaking';
    mudCut.frequency.value = 260;
    mudCut.Q.value = 1.15;
    mudCut.gain.value = -3.5;

    // Stage 3: Vocal Presence & Articulation Boost (2900 Hz, +4.5 dB) sharpens speech clarity
    const vocalBoost = ctx.createBiquadFilter();
    vocalBoost.type = 'peaking';
    vocalBoost.frequency.value = 2900;
    vocalBoost.Q.value = 1.0;
    vocalBoost.gain.value = 4.5;

    // Stage 4: High-Frequency Hiss Filter (7600 Hz Low-Pass) eliminates white noise & fan hiss
    const lpFilter = ctx.createBiquadFilter();
    lpFilter.type = 'lowpass';
    lpFilter.frequency.value = 7600;
    lpFilter.Q.value = 0.7;

    // Stage 5: Studio Vocal Compressor & Gain Leveler
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -26;
    compressor.knee.value = 15;
    compressor.ratio.value = 4.0;
    compressor.attack.value = 0.002;
    compressor.release.value = 0.15;

    const outGain = ctx.createGain();
    outGain.gain.value = 1.24;

    const destination = ctx.createMediaStreamDestination();

    source.connect(hpFilter);
    hpFilter.connect(mudCut);
    mudCut.connect(vocalBoost);
    vocalBoost.connect(lpFilter);
    lpFilter.connect(compressor);
    compressor.connect(outGain);
    outGain.connect(destination);

    const processedAudioTrack = destination.stream.getAudioTracks()[0];
    if (!processedAudioTrack) {
      void ctx.close().catch(() => {});
      return { processedStream: rawStream, cleanup: () => {} };
    }

    // Preserve any video tracks from the original stream alongside the DSP-cleaned vocal track
    const combinedTracks: MediaStreamTrack[] = [
      processedAudioTrack,
      ...rawStream.getVideoTracks(),
    ];
    const processedStream = new MediaStream(combinedTracks);

    return {
      processedStream,
      cleanup: () => {
        try {
          source.disconnect();
          hpFilter.disconnect();
          mudCut.disconnect();
          vocalBoost.disconnect();
          lpFilter.disconnect();
          compressor.disconnect();
          outGain.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        if (ctx.state !== 'closed') {
          void ctx.close().catch(() => {});
        }
      },
    };
  } catch {
    return { processedStream: rawStream, cleanup: () => {} };
  }
}

/**
 * Enhances WebRTC Offer/Answer SDP to enable 48kHz studio Opus vocal clarity,
 * In-Band Forward Error Correction (FEC), discontinuous transmission (DTX),
 * and high-clarity 96kbps speech bitrate.
 */
export function enhanceSdpForSmoothMedia(sdp: string): string {
  if (!sdp) return sdp;
  try {
    return sdp
      .split('\r\n')
      .map((line) => {
        if (line.startsWith('a=fmtp:111 ')) {
          let nextLine = line;
          if (!nextLine.includes('useinbandfec=')) {
            nextLine += ';useinbandfec=1';
          }
          if (!nextLine.includes('usedtx=')) {
            nextLine += ';usedtx=1';
          }
          if (!nextLine.includes('minptime=')) {
            nextLine += ';minptime=10';
          }
          if (!nextLine.includes('maxaveragebitrate=')) {
            nextLine += ';maxaveragebitrate=96000';
          }
          if (!nextLine.includes('maxplaybackrate=')) {
            nextLine += ';maxplaybackrate=48000';
          }
          if (!nextLine.includes('sprop-maxcapturerate=')) {
            nextLine += ';sprop-maxcapturerate=48000';
          }
          if (!nextLine.includes('stereo=')) {
            nextLine += ';stereo=0';
          }
          return nextLine;
        }
        return line;
      })
      .join('\r\n');
  } catch {
    return sdp;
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

    if (!keepAliveOscillator) {
      const osc = sharedCallAudioCtx.createOscillator();
      const gain = sharedCallAudioCtx.createGain();
      gain.gain.value = 0.00001;
      osc.frequency.value = 1;
      osc.connect(gain);
      gain.connect(sharedCallAudioCtx.destination);
      osc.start();
      keepAliveOscillator = osc;
    }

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

export function mapCallSessionDoc(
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

  const rawAvatar = (params.callerAvatar || '').trim();
  const safeAvatar =
    rawAvatar.startsWith('data:') && rawAvatar.length > 1800
      ? ''
      : rawAvatar.slice(0, 1800);

  // Reset in-memory relay channel on new outgoing call
  if (typeof window !== 'undefined') {
    void getCallRelayAuthHeaders(true).then((headers) =>
      fetch('/api/call-relay', {
        method: 'POST',
        headers,
        body: JSON.stringify({ callId, clear: true }),
      }).catch(() => {})
    );
  }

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
    const rawAvatar = (params.callerAvatar || '').trim();
    const safeAvatar =
      rawAvatar.startsWith('data:') && rawAvatar.length > 1800
        ? ''
        : rawAvatar.slice(0, 1800);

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

async function writeIsolatedMediaShardDoc(params: {
  shardDocId: string;
  senderId: string;
  participants: string[];
  mode: OnlineCallMode;
  fields: Record<string, unknown>;
}): Promise<void> {
  const shardRef = doc(db, 'calls', params.shardDocId);
  if (initializedShardDocs.has(params.shardDocId)) {
    try {
      await updateDoc(shardRef, {
        ...params.fields,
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

/**
 * Dual-Engine Low-Latency Voice Audio Chunk Relay Push:
 * 1. Non-blockingly dispatches to `/api/call-relay` (in-memory ~25ms fast path when co-located).
 * 2. Writes to a dedicated single-writer Firestore shard (`/calls/${callId}_a_${role}`) over the persistent
 *    Firestore WebSocket so it NEVER collides with video frames or WebRTC SDP signaling on `/calls/{callId}`!
 */
export async function pushCallAudioRelayChunk(params: {
  callId: string;
  role: 'caller' | 'receiver';
  audioChunk: string;
  audioSeq: number;
  senderId?: string | null;
  participants?: string[];
  mode?: OnlineCallMode;
}): Promise<void> {
  if (!params.callId || !params.audioChunk) return;

  if (typeof window !== 'undefined') {
    void getCallRelayAuthHeaders(true).then((headers) =>
      fetch('/api/call-relay', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          callId: params.callId,
          role: params.role,
          audioChunk: params.audioChunk,
          audioSeq: params.audioSeq,
        }),
      }).catch(() => {})
    );
  }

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
          senderId: params.senderId,
          participants: params.participants,
          mode: params.mode || 'audio',
          fields: shardFields,
        })
      : Promise.resolve();

  await Promise.race([
    firestoreShardPromise,
    new Promise<void>((resolve) => setTimeout(resolve, 650)),
  ]);
}

/**
 * Dual-Engine Backpressure-Controlled Video Frame Relay Push:
 * 1. Non-blockingly dispatches to `/api/call-relay` (in-memory ~25ms fast path when co-located).
 * 2. Writes to a dedicated single-writer Firestore shard (`/calls/${callId}_v_${role}`) over the persistent
 *    Firestore WebSocket so video frames NEVER contend with audio chunks or WebRTC signaling on 4G!
 */
export async function pushCallVideoRelayFrame(params: {
  callId: string;
  role: 'caller' | 'receiver';
  videoFrame: string;
  videoSeq: number;
  senderId?: string | null;
  participants?: string[];
  mode?: OnlineCallMode;
}): Promise<void> {
  if (!params.callId || !params.videoFrame) return;

  if (typeof window !== 'undefined') {
    void getCallRelayAuthHeaders(true).then((headers) =>
      fetch('/api/call-relay', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          callId: params.callId,
          role: params.role,
          videoFrame: params.videoFrame,
          videoSeq: params.videoSeq,
        }),
      }).catch(() => {})
    );
  }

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
          senderId: params.senderId,
          participants: params.participants,
          mode: params.mode || 'video',
          fields: shardFields,
        })
      : Promise.resolve();

  await Promise.race([
    firestoreShardPromise,
    new Promise<void>((resolve) => setTimeout(resolve, 650)),
  ]);
}

/**
 * Subscribes exclusively to the remote peer's isolated audio & video streams via BOTH:
 * 1. Dedicated remote Firestore shards (`/calls/${callId}_v_${remoteRole}` and `/calls/${callId}_a_${remoteRole}`)
 *    pushed in real time over the single persistent WebSocket.
 * 2. Adaptive `/api/call-relay` memory stream fallback (automatically yields when WebSocket shard pushes are active
 *    so 148 KB/s 4G links never suffer HTTP connection pool congestion).
 */
export function subscribeToRemoteRelayMedia(params: {
  callId: string;
  role: 'caller' | 'receiver';
  onVideoFrame: (frameDataUrl: string, seq: number) => void;
  onAudioChunk: (audioDataUrl: string, seq: number) => void;
}): () => void {
  if (!params.callId) return () => {};

  const remoteRole = params.role === 'caller' ? 'receiver' : 'caller';
  const remoteVideoShardId = `${params.callId}_v_${remoteRole}`;
  const remoteAudioShardId = `${params.callId}_a_${remoteRole}`;

  let latestVideoSeq = 0;
  let latestAudioSeq = 0;
  let lastFirestorePushAtMs = 0;
  let active = true;

  const deliverVideo = (frame: unknown, seq: unknown, fromFirestore = false) => {
    if (
      !active ||
      typeof frame !== 'string' ||
      !frame.startsWith('data:image/') ||
      typeof seq !== 'number' ||
      seq <= latestVideoSeq
    ) {
      return;
    }
    latestVideoSeq = seq;
    if (fromFirestore) {
      lastFirestorePushAtMs = Date.now();
    }
    params.onVideoFrame(frame, seq);
  };

  const deliverAudio = (chunk: unknown, seq: unknown, fromFirestore = false) => {
    if (
      !active ||
      typeof chunk !== 'string' ||
      !chunk.startsWith('data:audio/') ||
      typeof seq !== 'number' ||
      seq <= latestAudioSeq
    ) {
      return;
    }
    latestAudioSeq = seq;
    if (fromFirestore) {
      lastFirestorePushAtMs = Date.now();
    }
    params.onAudioChunk(chunk, seq);
  };

  const unsubVideoShard = onSnapshot(
    doc(db, 'calls', remoteVideoShardId),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (remoteRole === 'caller') {
        deliverVideo(data.callerVideoFrame, data.callerVideoSeq, true);
      } else {
        deliverVideo(data.calleeVideoFrame, data.calleeVideoSeq, true);
      }
    },
    () => {}
  );

  const unsubAudioShard = onSnapshot(
    doc(db, 'calls', remoteAudioShardId),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data() as Record<string, unknown>;
      if (remoteRole === 'caller') {
        deliverAudio(data.callerAudioChunk, data.callerAudioSeq, true);
      } else {
        deliverAudio(data.calleeAudioChunk, data.calleeAudioSeq, true);
      }
    },
    () => {}
  );

  // Adaptive memory relay poll loop: skips HTTP polling when Firestore WebSocket shards pushed within last 550ms
  let pollInFlight = false;
  const pollInterval =
    typeof window !== 'undefined'
      ? window.setInterval(async () => {
          if (!active || pollInFlight) return;
          if (Date.now() - lastFirestorePushAtMs < 550) return;
          pollInFlight = true;
          try {
            const url = `/api/call-relay?callId=${encodeURIComponent(
              params.callId
            )}&role=${encodeURIComponent(
              params.role
            )}&vSeq=${latestVideoSeq}&aSeq=${latestAudioSeq}`;
            const headers = await getCallRelayAuthHeaders(false);
            const res = await fetch(url, { cache: 'no-store', headers });
            if (res.ok) {
              const json = (await res.json()) as {
                ok?: boolean;
                videoSeq?: number;
                videoFrame?: string;
                audioSeq?: number;
                audioChunk?: string;
              };
              if (json.ok) {
                if (json.videoFrame && typeof json.videoSeq === 'number') {
                  deliverVideo(json.videoFrame, json.videoSeq, false);
                }
                if (json.audioChunk && typeof json.audioSeq === 'number') {
                  deliverAudio(json.audioChunk, json.audioSeq, false);
                }
              }
            }
          } catch {
            // Non-fatal memory relay poll error
          } finally {
            pollInFlight = false;
          }
        }, 280)
      : null;

  return () => {
    active = false;
    unsubVideoShard();
    unsubAudioShard();
    if (pollInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(pollInterval);
    }
  };
}

/**
 * Updates call status to 'declined' or 'ended' and clears in-memory relay buffers.
 */
export async function updateCallSessionStatus(
  callId: string,
  status: 'declined' | 'ended'
): Promise<void> {
  if (!callId) return;
  if (typeof window !== 'undefined') {
    void getCallRelayAuthHeaders(true).then((headers) =>
      fetch('/api/call-relay', {
        method: 'POST',
        headers,
        body: JSON.stringify({ callId, clear: true }),
      }).catch(() => {})
    );
  }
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
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Ignore if call doc doesn't exist
  }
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
