import { NextRequest, NextResponse } from 'next/server';
import {
  verifyBearerToken,
  checkAttachmentRateLimit,
  isSuperAdminEmail,
} from '@/lib/r2/client';

export const dynamic = 'force-dynamic';

interface RelayChannelState {
  callId: string;
  callerVideoFrame: string;
  callerVideoSeq: number;
  calleeVideoFrame: string;
  calleeVideoSeq: number;
  callerAudioChunk: string;
  callerAudioSeq: number;
  calleeAudioChunk: string;
  calleeAudioSeq: number;
  updatedAtMs: number;
}

declare global {
  var __silicaCallRelayMap: Map<string, RelayChannelState> | undefined;
}

const MAX_VIDEO_FRAME_CHARS = 512_000;
const MAX_AUDIO_CHUNK_CHARS = 256_000;

function getRelayStore(): Map<string, RelayChannelState> {
  if (!globalThis.__silicaCallRelayMap) {
    globalThis.__silicaCallRelayMap = new Map<string, RelayChannelState>();
  }
  const store = globalThis.__silicaCallRelayMap;
  const now = Date.now();
  if (store.size > 40) {
    for (const [key, val] of store.entries()) {
      if (now - val.updatedAtMs > 300_000) {
        store.delete(key);
      }
    }
  }
  return store;
}

function getOrCreateChannel(callId: string): RelayChannelState {
  const store = getRelayStore();
  let chan = store.get(callId);
  if (!chan) {
    chan = {
      callId,
      callerVideoFrame: '',
      callerVideoSeq: 0,
      calleeVideoFrame: '',
      calleeVideoSeq: 0,
      callerAudioChunk: '',
      callerAudioSeq: 0,
      calleeAudioChunk: '',
      calleeAudioSeq: 0,
      updatedAtMs: Date.now(),
    };
    store.set(callId, chan);
  }
  return chan;
}

/**
 * Verifies that the authenticated user is allowed to read/write the call relay channel.
 * Direct call IDs follow `call_dm_<uidA>_<uidB>` or `call_<uidA>__<uidB>`.
 * Group call IDs follow `call_<groupConversationId>` for authenticated users.
 */
function isCallChannelAuthorized(
  callId: string,
  uid: string,
  email?: string | null
): boolean {
  if (!callId || !uid || !callId.startsWith('call_')) return false;
  const convId = callId.slice('call_'.length);
  if (!convId || convId.length > 120 || !/^[a-zA-Z0-9_-]+$/.test(convId)) return false;
  if (isSuperAdminEmail(email)) return true;
  if (convId.includes('__')) {
    const parts = convId.split('__');
    return parts.length === 2 && parts.includes(uid);
  }
  if (convId.startsWith('dm_')) {
    const rest = convId.slice(3);
    return rest.startsWith(`${uid}_`) || rest.endsWith(`_${uid}`);
  }
  return true;
}

/**
 * Authenticated, size-bounded in-memory media relay POST endpoint.
 */
export async function POST(req: NextRequest) {
  try {
    const authUser = await verifyBearerToken(req.headers.get('authorization'));
    if (!authUser) {
      return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
    }

    if (!checkAttachmentRateLimit(`relay_${authUser.uid}`, 1200)) {
      return NextResponse.json({ ok: false, error: 'Rate limit exceeded.' }, { status: 429 });
    }

    const body = (await req.json()) as {
      callId?: string;
      role?: 'caller' | 'receiver';
      videoFrame?: string;
      videoSeq?: number;
      audioChunk?: string;
      audioSeq?: number;
      clear?: boolean;
    };

    const callId = (body.callId || '').trim();
    if (
      !callId ||
      callId.length > 128 ||
      !isCallChannelAuthorized(callId, authUser.uid, authUser.email)
    ) {
      return NextResponse.json({ ok: false }, { status: 403 });
    }

    if (body.clear) {
      getRelayStore().delete(callId);
      return NextResponse.json({ ok: true });
    }

    const chan = getOrCreateChannel(callId);
    chan.updatedAtMs = Date.now();

    const validVideo =
      typeof body.videoFrame === 'string' &&
      body.videoFrame.length <= MAX_VIDEO_FRAME_CHARS &&
      body.videoFrame.startsWith('data:image/');

    const validAudio =
      typeof body.audioChunk === 'string' &&
      body.audioChunk.length <= MAX_AUDIO_CHUNK_CHARS &&
      body.audioChunk.startsWith('data:audio/');

    if (body.role === 'caller') {
      if (validVideo && typeof body.videoSeq === 'number' && body.videoSeq > chan.callerVideoSeq) {
        chan.callerVideoFrame = body.videoFrame!;
        chan.callerVideoSeq = body.videoSeq;
      }
      if (validAudio && typeof body.audioSeq === 'number' && body.audioSeq > chan.callerAudioSeq) {
        chan.callerAudioChunk = body.audioChunk!;
        chan.callerAudioSeq = body.audioSeq;
      }
    } else if (body.role === 'receiver') {
      if (validVideo && typeof body.videoSeq === 'number' && body.videoSeq > chan.calleeVideoSeq) {
        chan.calleeVideoFrame = body.videoFrame!;
        chan.calleeVideoSeq = body.videoSeq;
      }
      if (validAudio && typeof body.audioSeq === 'number' && body.audioSeq > chan.calleeAudioSeq) {
        chan.calleeAudioChunk = body.audioChunk!;
        chan.calleeAudioSeq = body.audioSeq;
      }
    }

    return NextResponse.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}

/**
 * Authenticated in-memory media relay GET endpoint.
 */
export async function GET(req: NextRequest) {
  const authUser = await verifyBearerToken(req.headers.get('authorization'));
  if (!authUser) {
    return NextResponse.json({ ok: false, error: 'Authentication required.' }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const callId = (searchParams.get('callId') || '').trim();
  const role = searchParams.get('role') === 'receiver' ? 'receiver' : 'caller';
  const sinceVideoSeq = Number(searchParams.get('vSeq') || '0') || 0;
  const sinceAudioSeq = Number(searchParams.get('aSeq') || '0') || 0;

  if (!callId || !isCallChannelAuthorized(callId, authUser.uid, authUser.email)) {
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  const chan = getRelayStore().get(callId);
  if (!chan) {
    return NextResponse.json(
      { ok: true, videoSeq: 0, audioSeq: 0 },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
    );
  }

  const remoteVideoSeq = role === 'caller' ? chan.calleeVideoSeq : chan.callerVideoSeq;
  const remoteVideoFrame =
    remoteVideoSeq > sinceVideoSeq
      ? role === 'caller'
        ? chan.calleeVideoFrame
        : chan.callerVideoFrame
      : '';

  const remoteAudioSeq = role === 'caller' ? chan.calleeAudioSeq : chan.callerAudioSeq;
  const remoteAudioChunk =
    remoteAudioSeq > sinceAudioSeq
      ? role === 'caller'
        ? chan.calleeAudioChunk
        : chan.callerAudioChunk
      : '';

  return NextResponse.json(
    {
      ok: true,
      videoSeq: remoteVideoSeq,
      videoFrame: remoteVideoFrame,
      audioSeq: remoteAudioSeq,
      audioChunk: remoteAudioChunk,
    },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } }
  );
}
