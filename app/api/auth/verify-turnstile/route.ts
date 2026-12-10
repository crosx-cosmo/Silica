import { NextRequest, NextResponse } from 'next/server';

const DEFAULT_TEST_SECRET_KEY = '1x0000000000000000000000000000000AA';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as { token?: string };
    const token = (body.token || '').trim();

    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Missing Cloudflare Turnstile verification token.' },
        { status: 400 }
      );
    }

    const secretKey =
      (process.env.TURNSTILE_SECRET_KEY || '').trim() || DEFAULT_TEST_SECRET_KEY;

    const ip =
      req.headers.get('cf-connecting-ip') ||
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      undefined;

    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token);
    if (ip) {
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
      }
    );

    if (!verifyRes.ok) {
      return NextResponse.json(
        {
          success: false,
          error: `Cloudflare Turnstile verification HTTP ${verifyRes.status}.`,
        },
        { status: 502 }
      );
    }

    const data = (await verifyRes.json()) as {
      success?: boolean;
      'error-codes'?: string[];
    };

    if (!data.success) {
      return NextResponse.json(
        {
          success: false,
          error: 'Cloudflare Turnstile verification failed. Please refresh the challenge.',
          codes: data['error-codes'] || [],
        },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        error:
          err instanceof Error
            ? err.message
            : 'Unexpected error verifying Cloudflare Turnstile token.',
      },
      { status: 500 }
    );
  }
}
