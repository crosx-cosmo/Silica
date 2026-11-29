import { NextRequest, NextResponse } from 'next/server';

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

function getRelayStore(): Map<string, RelayChannelState> {
  if (!globalThis.__silicaCallRelayMap) {
    globalThis.__silicaCallRelayMap = new Map<string, RelayChannelState>();
  }
  const store = globalThis.__silicaCallRelayMap;
  // Evict stale call channels older than 5 minutes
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
 * Ultra-low-latency in-memory media relay POST endpoint.
 * Accepts audio chunks or video frames from caller/receiver and stores only the latest packet in RAM.
 */
export async function POST(req: NextRequest) {
  try {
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
    if (!callId || callId.length > 128) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    if (body.clear) {
      getRelayStore().delete(callId);
      return NextResponse.json({ ok: true });
    }

    const chan = getOrCreateChannel(callId);
    chan.updatedAtMs = Date.now();

    if (body.role === 'caller') {
      if (
        typeof body.videoFrame === 'string' &&
        typeof body.videoSeq === 'number' &&
        body.videoSeq > chan.callerVideoSeq
      ) {
        chan.callerVideoFrame = body.videoFrame;
        chan.callerVideoSeq = body.videoSeq;
      }
      if (
        typeof body.audioChunk === 'string' &&
        typeof body.audioSeq === 'number' &&
        body.audioSeq > chan.callerAudioSeq
      ) {
        chan.callerAudioChunk = body.audioChunk;
        chan.callerAudioSeq = body.audioSeq;
      }
    } else if (body.role === 'receiver') {
      if (
        typeof body.videoFrame === 'string' &&
        typeof body.videoSeq === 'number' &&
        body.videoSeq > chan.calleeVideoSeq
      ) {
        chan.calleeVideoFrame = body.videoFrame;
        chan.calleeVideoSeq = body.videoSeq;
      }
      if (
        typeof body.audioChunk === 'string' &&
        typeof body.audioSeq === 'number' &&
        body.audioSeq > chan.calleeAudioSeq
      ) {
        chan.calleeAudioChunk = body.audioChunk;
        chan.calleeAudioSeq = body.audioSeq;
      }
    }

    return NextResponse.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
    );
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}

/**
 * Ultra-low-latency in-memory media relay GET endpoint.
 * Returns ONLY the remote peer's newer audio/video packets since the caller's last seen sequence numbers.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const callId = (searchParams.get('callId') || '').trim();
  const role = searchParams.get('role') === 'receiver' ? 'receiver' : 'caller';
  const sinceVideoSeq = Number(searchParams.get('vSeq') || '0') || 0;
  const sinceAudioSeq = Number(searchParams.get('aSeq') || '0') || 0;

  if (!callId) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const chan = getRelayStore().get(callId);
  if (!chan) {
    return NextResponse.json(
      { ok: true, videoSeq: 0, audioSeq: 0 },
      {
        headers: {
          'Cache-Control': 'no-store, no-cache, must-revalidate',
        },
      }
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
    {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    }
  );
}
