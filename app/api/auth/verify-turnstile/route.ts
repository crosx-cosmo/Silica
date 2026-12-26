import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimitRedis } from '@/lib/redis/upstash';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const DEFAULT_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';
const MAX_VERIFICATION_TOKEN_LENGTH = 2048;

export async function POST(req: NextRequest) {
  try {
    const ip =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'unknown';

    const rateAllowed = await checkRateLimitRedis(`turnstile:${ip}`, 20, 60_000);
    if (!rateAllowed) {
      return NextResponse.json(
        {
          success: false,
          error: 'Too many verification attempts. Please wait a moment and try again.',
        },
        { status: 429 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { token?: unknown };
    const token = typeof body.token === 'string' ? body.token.trim() : '';

    if (!token || token.length > MAX_VERIFICATION_TOKEN_LENGTH) {
      return NextResponse.json(
        { success: false, error: 'Missing or invalid Smart Security Verification token.' },
        { status: 400 }
      );
    }

    const configuredSecret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
    const configuredSiteKey = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || '').trim();
    const isUsingRealSiteKey =
      Boolean(configuredSiteKey) && configuredSiteKey !== '1x00000000000000000000AA';

    if (!configuredSecret && (isUsingRealSiteKey || process.env.NODE_ENV === 'production')) {
      return NextResponse.json(
        {
          success: false,
          error: 'Security verification server key is not configured.',
        },
        { status: 503 }
      );
    }

    const secretKey = configuredSecret || DEFAULT_TEST_SECRET_KEY;

    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token);
    if (ip && ip !== 'unknown') {
      formData.append('remoteip', ip);
    }

    const verifyRes = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: formData.toString(),
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!verifyRes.ok) {
      return NextResponse.json(
        {
          success: false,
          error: 'Smart Security Verification service is temporarily unavailable. Please retry.',
        },
        { status: 502 }
      );
    }

    const data = (await verifyRes.json()) as {
      success?: boolean;
    };

    if (!data.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Smart Security Verification failed. Please refresh the challenge and try again.',
        },
        { status: 403 }
      );
    }

    return NextResponse.json(
      { success: true },
      {
        headers: {
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch {
    return NextResponse.json(
      {
        success: false,
        error: 'Unable to complete Smart Security Verification. Please try again.',
      },
      { status: 500 }
    );
  }
}
