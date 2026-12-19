import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  getR2Client,
  verifyBearerToken,
  parseAndAuthorizeStoragePathAsync,
  checkAttachmentRateLimit,
  getSafeSignedGetDisposition,
} from '@/lib/r2/client';

const SIGNED_URL_TTL_SECONDS = 900; // 15 minutes

export async function POST(req: NextRequest) {
  try {
    const authUser = await verifyBearerToken(req.headers.get('authorization'));
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (!(await checkAttachmentRateLimit(authUser.uid, 180))) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for signing attachment URLs.' },
        { status: 429 }
      );
    }

    const r2 = getR2Client();
    if (!r2) {
      return NextResponse.json({ urls: {}, r2Configured: false });
    }

    const body = (await req.json()) as { paths?: unknown };
    if (!Array.isArray(body.paths) || body.paths.length === 0) {
      return NextResponse.json({ urls: {} });
    }

    // Deduplicate and cap batch size to 50 paths
    const requestedPaths = Array.from(
      new Set(body.paths.filter((p): p is string => typeof p === 'string'))
    ).slice(0, 50);

    const urls: Record<string, string> = {};

    await Promise.all(
      requestedPaths.map(async (storagePath) => {
        const authCheck = await parseAndAuthorizeStoragePathAsync(
          authUser.uid,
          authUser.token,
          storagePath,
          'read'
        );
        if (!authCheck.valid) {
          return;
        }
        try {
          const command = new GetObjectCommand({
            Bucket: r2.bucketName,
            Key: storagePath,
            ResponseContentDisposition: getSafeSignedGetDisposition(storagePath),
          });
          const signed = await getSignedUrl(r2.client, command, {
            expiresIn: SIGNED_URL_TTL_SECONDS,
          });
          urls[storagePath] = signed;
        } catch {
          // Skip failed individual objects without crashing batch
        }
      })
    );

    return NextResponse.json(
      {
        urls,
        expiresIn: SIGNED_URL_TTL_SECONDS,
        r2Configured: true,
      },
      {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch {
    return NextResponse.json({ error: 'Failed to generate signed URLs.' }, { status: 500 });
  }
}
