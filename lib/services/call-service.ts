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
import { db } from '@/lib/firebase/client';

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
  createdAtMs: number;
  updatedAtMs: number;
}

export const RTC_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:stun3.l.google.com:19302',
      'stun:stun4.l.google.com:19302',
      'stun:global.stun.twilio.com:3478',
      'stun:stun.cloudflare.com:3478',
    ],
  },
  {
    urls: [
      'turn:openrelay.metered.ca:80',
      'turn:openrelay.metered.ca:443',
      'turn:openrelay.metered.ca:80?transport=tcp',
      'turn:openrelay.metered.ca:443?transport=tcp',
      'turns:openrelay.metered.ca:443?transport=tcp',
    ],
    username: 'openrelayproject',
    credential: 'openrelayproject',
  },
];

export function buildCallDocId(conversationId: string): string {
  return `call_${conversationId.replace(/[^a-zA-Z0-9_-]/g, '_')}`.slice(0, 128);
}

let sharedCallAudioCtx: AudioContext | null = null;
let keepAliveOscillator: OscillatorNode | null = null;
let sharedVoiceMasterInputNode: AudioNode | null = null;

/**
 * Builds or returns a broadcast-grade Web Audio API voice mastering chain:
 * High-Pass Filter (85 Hz rumble cut) -> Presence Boost EQ (2.8 kHz speech clarity) -> DynamicsCompressor (auto-leveling)
 */
export function getCallAudioMasterOutputNode(ctx: AudioContext): AudioNode {
  if (sharedVoiceMasterInputNode && sharedCallAudioCtx === ctx) {
    return sharedVoiceMasterInputNode;
  }
  try {
    const highPass = ctx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 85;
    highPass.Q.value = 0.7;

    const presenceEq = ctx.createBiquadFilter();
    presenceEq.type = 'peaking';
    presenceEq.frequency.value = 2750;
    presenceEq.Q.value = 1.0;
    presenceEq.gain.value = 3.2;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -24;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.18;

    const makeupGain = ctx.createGain();
    makeupGain.gain.value = 1.28;

    highPass.connect(presenceEq);
    presenceEq.connect(compressor);
    compressor.connect(makeupGain);
    makeupGain.connect(ctx.destination);

    sharedVoiceMasterInputNode = highPass;
    return highPass;
  } catch {
    return ctx.destination;
  }
}

/**
 * Enhances WebRTC Offer/Answer SDP to enable Opus In-Band Forward Error Correction (FEC),
 * stereo/mono packet-loss resilience, and low-jitter 10ms ptime framing.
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
          if (!nextLine.includes('minptime=')) {
            nextLine += ';minptime=10';
          }
          if (!nextLine.includes('maxaveragebitrate=')) {
            nextLine += ';maxaveragebitrate=42000';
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

    // Pre-initialize the voice mastering chain
    getCallAudioMasterOutputNode(sharedCallAudioCtx);

    // Play a 1-frame silent buffer synchronously during the user gesture
    const silentBuffer = sharedCallAudioCtx.createBuffer(1, 1, 22050);
    const source = sharedCallAudioCtx.createBufferSource();
    source.buffer = silentBuffer;
    source.connect(sharedCallAudioCtx.destination);
    source.start(0);

    // Attach an ultra-low-gain keepalive node so mobile OS never suspends the AudioContext during ringing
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
 * Starts a new outgoing call session in /calls/{callId} with the caller's WebRTC SDP Offer.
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
      callerCandidates: Array.from(new Set(params.initialCandidates || [])),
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

/**
 * Dedicated low-latency voice audio chunk relay push.
 * Uses an independent audio sequence counter so video frame updates never re-trigger or clobber audio chunks.
 */
export async function pushCallAudioRelayChunk(params: {
  callId: string;
  role: 'caller' | 'receiver';
  audioChunk: string;
  audioSeq: number;
}): Promise<void> {
  if (!params.callId || !params.audioChunk) return;
  const callRef = doc(db, 'calls', params.callId);
  const payload: Record<string, unknown> =
    params.role === 'caller'
      ? {
          callerAudioChunk: params.audioChunk,
          callerAudioSeq: params.audioSeq,
          callerRelaySeq: params.audioSeq,
          updatedAt: serverTimestamp(),
        }
      : {
          calleeAudioChunk: params.audioChunk,
          calleeAudioSeq: params.audioSeq,
          calleeRelaySeq: params.audioSeq,
          updatedAt: serverTimestamp(),
        };

  try {
    await updateDoc(callRef, payload);
  } catch {
    // Non-fatal audio relay packet write
  }
}

/**
 * Dedicated backpressure-controlled video frame relay push.
 * Uses an independent video sequence counter so video updates never re-trigger audio playback.
 */
export async function pushCallVideoRelayFrame(params: {
  callId: string;
  role: 'caller' | 'receiver';
  videoFrame: string;
  videoSeq: number;
}): Promise<void> {
  if (!params.callId || !params.videoFrame) return;
  const callRef = doc(db, 'calls', params.callId);
  const payload: Record<string, unknown> =
    params.role === 'caller'
      ? {
          callerVideoFrame: params.videoFrame,
          callerVideoSeq: params.videoSeq,
          updatedAt: serverTimestamp(),
        }
      : {
          calleeVideoFrame: params.videoFrame,
          calleeVideoSeq: params.videoSeq,
          updatedAt: serverTimestamp(),
        };

  try {
    await updateDoc(callRef, payload);
  } catch {
    // Non-fatal video relay packet write
  }
}

/**
 * Updates call status to 'declined' or 'ended'.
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
