import { NextRequest, NextResponse } from 'next/server';
import { DeleteObjectCommand } from '@aws-sdk/client-s3';
import {
  getR2Client,
  verifyBearerToken,
  parseAndAuthorizeStoragePathAsync,
  checkAttachmentRateLimit,
} from '@/lib/r2/client';

export async function POST(req: NextRequest) {
  try {
    const authUser = await verifyBearerToken(req.headers.get('authorization'));
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (!checkAttachmentRateLimit(authUser.uid, 60)) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for deletion requests.' },
        { status: 429 }
      );
    }

    const r2 = getR2Client();
    if (!r2) {
      return NextResponse.json({ success: false, error: 'R2 not configured.' }, { status: 503 });
    }

    const body = (await req.json()) as { storagePath?: unknown };
    const storagePath = typeof body.storagePath === 'string' ? body.storagePath : '';

    const authCheck = await parseAndAuthorizeStoragePathAsync(
      authUser.uid,
      authUser.token,
      storagePath,
      'write'
    );
    if (!authCheck.valid) {
      return NextResponse.json({ error: 'Access denied.' }, { status: 403 });
    }

    await r2.client.send(
      new DeleteObjectCommand({
        Bucket: r2.bucketName,
        Key: storagePath,
      })
    );

    return NextResponse.json(
      { success: true },
      {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to delete object.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
