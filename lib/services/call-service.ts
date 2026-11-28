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
    callerRelaySeq: typeof data.callerRelaySeq === 'number' ? data.callerRelaySeq : 0,
    calleeRelaySeq: typeof data.calleeRelaySeq === 'number' ? data.calleeRelaySeq : 0,
    createdAtMs: parseTimestampMs(data.createdAt),
    updatedAtMs: parseTimestampMs(data.updatedAt),
  };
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
 * Pushes a live compressed video frame and/or voice audio chunk over Firestore
 * as an automatic hybrid media relay when 4G/5G carrier symmetric CGNAT blocks direct P2P/TURN UDP.
 */
export async function pushCallMediaRelayPacket(params: {
  callId: string;
  role: 'caller' | 'receiver';
  videoFrame?: string;
  audioChunk?: string;
  seq: number;
}): Promise<void> {
  if (!params.callId) return;
  const callRef = doc(db, 'calls', params.callId);
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (params.role === 'caller') {
    payload.callerRelaySeq = params.seq;
    if (params.videoFrame !== undefined) {
      payload.callerVideoFrame = params.videoFrame;
    }
    if (params.audioChunk !== undefined) {
      payload.callerAudioChunk = params.audioChunk;
    }
  } else {
    payload.calleeRelaySeq = params.seq;
    if (params.videoFrame !== undefined) {
      payload.calleeVideoFrame = params.videoFrame;
    }
    if (params.audioChunk !== undefined) {
      payload.calleeAudioChunk = params.audioChunk;
    }
  }

  try {
    await updateDoc(callRef, payload);
  } catch {
    // Non-fatal relay packet write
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
