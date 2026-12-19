import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { verifyBearerToken } from '@/lib/r2/client';
import { checkRateLimitRedis } from '@/lib/redis/upstash';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun.cloudflare.com:3478',
    ],
  },
];

const SHORT_LIVED_TTL_SECONDS = 3600; // 1 hour

export async function GET(req: NextRequest) {
  const verifiedAuth = await verifyBearerToken(req.headers.get('authorization'));
  if (!verifiedAuth) {
    return NextResponse.json(
      { error: 'Unauthorized: valid Firebase ID token required for TURN credentials.' },
      { status: 401 }
    );
  }

  const rateOk = await checkRateLimitRedis(`turn:${verifiedAuth.uid}`, 30, 60_000);
  if (!rateOk) {
    return NextResponse.json(
      { error: 'Too many TURN credential requests. Please wait a moment.' },
      { status: 429 }
    );
  }

  try {
    // 1. Cloudflare Calls Short-Lived TURN Credentials
    const turnKeyId = (process.env.TURN_KEY_ID || '').trim();
    const turnApiToken = (process.env.TURN_API_TOKEN || '').trim();
    if (turnKeyId && turnApiToken) {
      const cfRes = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
          turnKeyId
        )}/credentials/generate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${turnApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ ttl: SHORT_LIVED_TTL_SECONDS }),
          signal: AbortSignal.timeout(6000),
        }
      );
      if (cfRes.ok) {
        const cfJson = (await cfRes.json()) as {
          iceServers?: RTCIceServer | RTCIceServer[];
        };
        const servers = Array.isArray(cfJson.iceServers)
          ? cfJson.iceServers
          : cfJson.iceServers
          ? [cfJson.iceServers]
          : [];
        if (servers.length > 0) {
          return NextResponse.json({
            iceServers: [...DEFAULT_STUN_SERVERS, ...servers],
            ttl: SHORT_LIVED_TTL_SECONDS,
            provider: 'cloudflare',
          });
        }
      }
    }

    // 2. Twilio Network Traversal Service Short-Lived TURN Credentials
    const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
    const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
    if (twilioSid && twilioToken) {
      const basicAuth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
      const twRes = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
          twilioSid
        )}/Tokens.json`,
        {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ Ttl: String(SHORT_LIVED_TTL_SECONDS) }).toString(),
          signal: AbortSignal.timeout(6000),
        }
      );
      if (twRes.ok) {
        const twJson = (await twRes.json()) as {
          ice_servers?: RTCIceServer[];
        };
        if (Array.isArray(twJson.ice_servers) && twJson.ice_servers.length > 0) {
          return NextResponse.json({
            iceServers: twJson.ice_servers,
            ttl: SHORT_LIVED_TTL_SECONDS,
            provider: 'twilio',
          });
        }
      }
    }

    // 3. Metered / COTURN Short-Lived HMAC-SHA1 TURN REST API Credentials (RFC 5389 / coturn use-auth-secret)
    const meteredDomain = (process.env.METERED_TURN_DOMAIN || '').trim();
    const meteredSecret = (process.env.METERED_SECRET_KEY || '').trim();
    if (meteredDomain && meteredSecret) {
      const unixExpiry = Math.floor(Date.now() / 1000) + SHORT_LIVED_TTL_SECONDS;
      const turnUsername = `${unixExpiry}:${verifiedAuth.uid}`;
      const turnCredential = createHmac('sha1', meteredSecret)
        .update(turnUsername)
        .digest('base64');

      return NextResponse.json({
        iceServers: [
          ...DEFAULT_STUN_SERVERS,
          {
            urls: [
              `turn:${meteredDomain}:80`,
              `turn:${meteredDomain}:443`,
              `turn:${meteredDomain}:443?transport=tcp`,
              `turns:${meteredDomain}:443?transport=tcp`,
            ],
            username: turnUsername,
            credential: turnCredential,
          },
        ],
        ttl: SHORT_LIVED_TTL_SECONDS,
        provider: 'metered',
      });
    }

    // 4. Authenticated STUN-only fallback when server TURN env vars are not yet provisioned
    return NextResponse.json({
      iceServers: DEFAULT_STUN_SERVERS,
      ttl: SHORT_LIVED_TTL_SECONDS,
      provider: 'stun-only',
    });
  } catch {
    return NextResponse.json(
      {
        iceServers: DEFAULT_STUN_SERVERS,
        ttl: SHORT_LIVED_TTL_SECONDS,
        provider: 'stun-only',
        warning: 'Fallback STUN configuration active',
      },
      { status: 200 }
    );
  }
}
