import { NextRequest, NextResponse } from 'next/server';
import { PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  getR2Client,
  verifyBearerToken,
  parseAndAuthorizeStoragePathAsync,
  validateServerUploadFile,
  sanitizeHeaderFileName,
  checkAttachmentRateLimit,
  inferServerMimeType,
  getSafeSignedGetDisposition,
  MAX_SERVER_FILE_SIZE,
} from '@/lib/r2/client';

const SIGNED_URL_TTL_SECONDS = 900; // 15 minutes

export async function POST(req: NextRequest) {
  try {
    const authUser = await verifyBearerToken(req.headers.get('authorization'));
    if (!authUser) {
      return NextResponse.json(
        { error: 'Unauthorized: Valid Firebase session required.' },
        { status: 401 }
      );
    }

    if (!(await checkAttachmentRateLimit(authUser.uid, 60))) {
      return NextResponse.json(
        { error: 'Too many upload requests. Please wait a moment and try again.' },
        { status: 429 }
      );
    }

    const r2 = getR2Client();
    if (!r2) {
      return NextResponse.json(
        { error: 'Cloud media storage (R2) is not configured.', r2Configured: false },
        { status: 503 }
      );
    }

    const contentLengthHeader = Number(req.headers.get('content-length') || '0');
    if (
      Number.isFinite(contentLengthHeader) &&
      contentLengthHeader > MAX_SERVER_FILE_SIZE + 512 * 1024
    ) {
      return NextResponse.json(
        { error: 'File exceeds the 100MB maximum size limit.' },
        { status: 413 }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file');
    const explicitStoragePath = formData.get('storagePath');
    const conversationId = formData.get('conversationId');

    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: 'Missing file in upload form data.' },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_SERVER_FILE_SIZE) {
      return NextResponse.json(
        {
          error:
            file.size <= 0
              ? 'Uploaded file is empty.'
              : 'File exceeds the 100MB maximum size limit.',
        },
        { status: file.size <= 0 ? 400 : 413 }
      );
    }

    const safeFileName = sanitizeHeaderFileName(file.name);
    const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let storagePath = '';
    if (typeof explicitStoragePath === 'string' && explicitStoragePath.trim()) {
      storagePath = explicitStoragePath.trim();
    } else if (typeof conversationId === 'string' && conversationId.trim()) {
      const cleanConvId = conversationId.trim();
      if (cleanConvId.startsWith('story_')) {
        const ownerId = cleanConvId.slice('story_'.length);
        storagePath = `story_${ownerId}/${uniqueSuffix}_${safeFileName}`;
      } else {
        storagePath = `${cleanConvId}/${authUser.uid}_${uniqueSuffix}_${safeFileName}`;
      }
    } else {
      return NextResponse.json(
        { error: 'Missing conversationId or storagePath in upload form data.' },
        { status: 400 }
      );
    }

    const pathAuth = await parseAndAuthorizeStoragePathAsync(
      authUser.uid,
      authUser.token,
      storagePath,
      'write'
    );
    if (!pathAuth.valid) {
      return NextResponse.json(
        { error: pathAuth.reason || 'Access denied for target storage path.' },
        { status: 403 }
      );
    }

    const headerSlice = await file.slice(0, 16).arrayBuffer();
    const headerBytes = new Uint8Array(headerSlice);
    const normalizedMime = inferServerMimeType(file.name, file.type);

    const fileCheck = validateServerUploadFile(
      normalizedMime,
      file.size,
      headerBytes,
      file.name
    );
    if (!fileCheck.valid) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const isInlineSafeMedia =
      (normalizedMime.startsWith('image/') && normalizedMime !== 'image/svg+xml') ||
      normalizedMime.startsWith('video/') ||
      normalizedMime.startsWith('audio/');
    const contentDisposition = isInlineSafeMedia
      ? `inline; filename="${safeFileName}"`
      : `attachment; filename="${safeFileName}"`;

    await r2.client.send(
      new PutObjectCommand({
        Bucket: r2.bucketName,
        Key: storagePath,
        Body: buffer,
        ContentType: normalizedMime,
        ContentLength: buffer.byteLength,
        ContentDisposition: contentDisposition,
        Metadata: {
          uploadedBy: authUser.uid,
          originalName: safeFileName,
        },
      })
    );

    const getCommand = new GetObjectCommand({
      Bucket: r2.bucketName,
      Key: storagePath,
      ResponseContentDisposition: getSafeSignedGetDisposition(storagePath),
    });
    const signedUrl = await getSignedUrl(r2.client, getCommand, {
      expiresIn: SIGNED_URL_TTL_SECONDS,
    });

    return NextResponse.json(
      {
        storagePath,
        fileName: file.name || safeFileName,
        mimeType: normalizedMime,
        fileSize: buffer.byteLength,
        signedUrl,
        expiresIn: SIGNED_URL_TTL_SECONDS,
      },
      {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch {
    return NextResponse.json({ error: 'Failed to upload file.' }, { status: 500 });
  }
}
