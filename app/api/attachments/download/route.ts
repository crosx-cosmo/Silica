import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import {
  getR2Client,
  verifyBearerToken,
  parseAndAuthorizeStoragePathAsync,
  sanitizeHeaderFileName,
  checkAttachmentRateLimit,
  readLocalFallbackAttachment,
} from '@/lib/r2/client';

export async function GET(req: NextRequest) {
  try {
    const authUser = await verifyBearerToken(req.headers.get('authorization'));
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (!checkAttachmentRateLimit(authUser.uid, 120)) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for attachment downloads.' },
        { status: 429 }
      );
    }

    const storagePath = req.nextUrl.searchParams.get('path') || '';
    const fileName = req.nextUrl.searchParams.get('name') || 'download';

    const authCheck = await parseAndAuthorizeStoragePathAsync(
      authUser.uid,
      authUser.token,
      storagePath,
      'read'
    );
    if (!authCheck.valid) {
      return NextResponse.json(
        { error: 'Access denied to requested attachment.' },
        { status: 403 }
      );
    }

    const safeName = sanitizeHeaderFileName(fileName);
    const r2 = getR2Client();

    if (r2) {
      try {
        const response = await r2.client.send(
          new GetObjectCommand({
            Bucket: r2.bucketName,
            Key: storagePath,
          })
        );

        if (response.Body) {
          const bytes = await response.Body.transformToByteArray();
          const contentType = response.ContentType || 'application/octet-stream';

          return new NextResponse(Buffer.from(bytes), {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Content-Disposition': `attachment; filename="${safeName}"`,
              'Content-Security-Policy': "default-src 'none'; sandbox",
              'X-Content-Type-Options': 'nosniff',
              'Cache-Control': 'private, no-store',
            },
          });
        }
      } catch {
        // Fall through to local fallback storage check
      }
    }

    const localFile = await readLocalFallbackAttachment(storagePath);
    if (localFile) {
      return new NextResponse(new Uint8Array(localFile.buffer), {
        status: 200,
        headers: {
          'Content-Type': localFile.contentType || 'application/octet-stream',
          'Content-Disposition': `attachment; filename="${safeName}"`,
          'Content-Security-Policy': "default-src 'none'; sandbox",
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      });
    }

    return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 });
  } catch {
    return NextResponse.json({ error: 'Failed to download attachment.' }, { status: 500 });
  }
}

