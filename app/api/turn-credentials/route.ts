import { NextRequest, NextResponse } from 'next/server';
import { createHmac } from 'crypto';
import { verifyBearerToken } from '@/lib/r2/client';
import { checkRateLimitRedis } from '@/lib/redis/upstash';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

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

function normalizeIceServerUrls(urls: string | string[] | undefined): string[] {
  if (!urls) return [];
  return (Array.isArray(urls) ? urls : [urls]).map((u) => String(u).trim()).filter(Boolean);
}

function hasAnyTurnUrl(servers: RTCIceServer[]): boolean {
  return servers.some((s) =>
    normalizeIceServerUrls(s.urls).some((u) => /^turns?:/i.test(u))
  );
}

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

  const reasons: string[] = [];

  try {
    // 1. Cloudflare Calls Short-Lived TURN Credentials
    const turnKeyId = (
      process.env.TURN_KEY_ID ||
      process.env.CLOUDFLARE_TURN_KEY_ID ||
      process.env.CF_TURN_KEY_ID ||
      ''
    ).trim();
    const turnApiToken = (
      process.env.TURN_API_TOKEN ||
      process.env.CLOUDFLARE_TURN_API_TOKEN ||
      process.env.CF_TURN_API_TOKEN ||
      ''
    ).trim();

    if (turnKeyId && turnApiToken) {
      const cfEndpoints = [
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
          turnKeyId
        )}/credentials/generate-ice-servers`,
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
          turnKeyId
        )}/credentials/generate`,
      ];

      for (const endpoint of cfEndpoints) {
        try {
          const cfRes = await fetch(endpoint, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${turnApiToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ttl: SHORT_LIVED_TTL_SECONDS }),
            cache: 'no-store',
            signal: AbortSignal.timeout(6000),
          });
          if (cfRes.ok) {
            const cfJson = (await cfRes.json()) as {
              iceServers?: RTCIceServer | RTCIceServer[];
            };
            const servers = Array.isArray(cfJson.iceServers)
              ? cfJson.iceServers
              : cfJson.iceServers
              ? [cfJson.iceServers]
              : [];
            if (servers.length > 0 && hasAnyTurnUrl(servers)) {
              return NextResponse.json({
                iceServers: [...DEFAULT_STUN_SERVERS, ...servers],
                ttl: SHORT_LIVED_TTL_SECONDS,
                provider: 'cloudflare',
                hasTurnServer: true,
              });
            }
            reasons.push('cloudflare-empty-servers');
          } else {
            reasons.push(`cloudflare-http-${cfRes.status}`);
            if (cfRes.status !== 404) break;
          }
        } catch {
          reasons.push('cloudflare-network-error');
        }
      }
    } else if (turnKeyId || turnApiToken) {
      reasons.push('cloudflare-partial-env');
    }

    // 2. Twilio Network Traversal Service Short-Lived TURN Credentials
    const twilioSid = (process.env.TWILIO_ACCOUNT_SID || '').trim();
    const twilioToken = (process.env.TWILIO_AUTH_TOKEN || '').trim();
    if (twilioSid && twilioToken) {
      try {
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
            cache: 'no-store',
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
              hasTurnServer: hasAnyTurnUrl(twJson.ice_servers),
            });
          }
        } else {
          reasons.push(`twilio-http-${twRes.status}`);
        }
      } catch {
        reasons.push('twilio-network-error');
      }
    }

    // 3. Metered / COTURN Short-Lived HMAC-SHA1 TURN REST API Credentials (RFC 5389 / coturn use-auth-secret)
    const meteredDomain = (
      process.env.METERED_TURN_DOMAIN ||
      process.env.TURN_DOMAIN ||
      ''
    )
      .trim()
      .replace(/^https?:\/\//i, '')
      .replace(/\/.*$/, '');
    const meteredSecret = (
      process.env.METERED_SECRET_KEY ||
      process.env.TURN_STATIC_SECRET ||
      ''
    ).trim();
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
        hasTurnServer: true,
      });
    }

    // 4. Generic static/custom TURN server credentials (e.g. Metered/coturn static URL + user + password)
    const customTurnUrlsRaw = (process.env.TURN_URLS || process.env.TURN_URL || '').trim();
    const customTurnUsername = (process.env.TURN_USERNAME || '').trim();
    const customTurnCredential = (
      process.env.TURN_CREDENTIAL ||
      process.env.TURN_PASSWORD ||
      ''
    ).trim();
    if (customTurnUrlsRaw && customTurnUsername && customTurnCredential) {
      const urls = customTurnUrlsRaw
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      if (urls.length > 0) {
        return NextResponse.json({
          iceServers: [
            ...DEFAULT_STUN_SERVERS,
            {
              urls,
              username: customTurnUsername,
              credential: customTurnCredential,
            },
          ],
          ttl: SHORT_LIVED_TTL_SECONDS,
          provider: 'custom-turn',
          hasTurnServer: true,
        });
      }
    }

    // 5. Authenticated STUN-only fallback when server TURN env vars are not yet provisioned
    return NextResponse.json({
      iceServers: DEFAULT_STUN_SERVERS,
      ttl: 15,
      provider: 'stun-only',
      hasTurnServer: false,
      reason: reasons.length > 0 ? reasons.join(',') : 'missing-turn-env',
    });
  } catch {
    return NextResponse.json(
      {
        iceServers: DEFAULT_STUN_SERVERS,
        ttl: 15,
        provider: 'stun-only',
        hasTurnServer: false,
        reason: 'turn-route-exception',
        warning: 'Fallback STUN configuration active',
      },
      { status: 200 }
    );
  }
}
