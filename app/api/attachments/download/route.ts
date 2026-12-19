import { NextRequest, NextResponse } from 'next/server';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import {
  getR2Client,
  verifyBearerToken,
  parseAndAuthorizeStoragePathAsync,
  sanitizeHeaderFileName,
  checkAttachmentRateLimit,
} from '@/lib/r2/client';

export async function GET(req: NextRequest) {
  try {
    const authUser = await verifyBearerToken(req.headers.get('authorization'));
    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    if (!(await checkAttachmentRateLimit(authUser.uid, 120))) {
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
    if (!r2) {
      return NextResponse.json(
        { error: 'Cloud media storage (R2) is not configured.' },
        { status: 503 }
      );
    }

    const response = await r2.client.send(
      new GetObjectCommand({
        Bucket: r2.bucketName,
        Key: storagePath,
      })
    );

    if (response.Body) {
      const stream = response.Body.transformToWebStream();
      const rawContentType = (response.ContentType || 'application/octet-stream').toLowerCase();
      const isActiveWebMime =
        rawContentType.includes('svg') ||
        rawContentType.includes('html') ||
        rawContentType.includes('xml') ||
        rawContentType.includes('javascript') ||
        rawContentType.includes('ecmascript');
      const contentType = isActiveWebMime
        ? 'application/octet-stream'
        : response.ContentType || 'application/octet-stream';

      const headers: Record<string, string> = {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${safeName}"`,
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'X-Content-Type-Options': 'nosniff',
        'X-Download-Options': 'noopen',
        'Cache-Control': 'private, no-store',
      };
      if (typeof response.ContentLength === 'number' && response.ContentLength > 0) {
        headers['Content-Length'] = String(response.ContentLength);
      }

      return new NextResponse(stream, {
        status: 200,
        headers,
      });
    }

    return NextResponse.json({ error: 'Attachment not found.' }, { status: 404 });
  } catch {
    return NextResponse.json({ error: 'Failed to download attachment.' }, { status: 500 });
  }
}
