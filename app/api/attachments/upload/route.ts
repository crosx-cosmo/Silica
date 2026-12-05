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
  saveLocalFallbackAttachment,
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

    if (!checkAttachmentRateLimit(authUser.uid, 60)) {
      return NextResponse.json(
        { error: 'Too many upload requests. Please wait a moment and try again.' },
        { status: 429 }
      );
    }

    const r2 = getR2Client();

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

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const headerBytes = new Uint8Array(arrayBuffer.slice(0, 16));
    const normalizedMime = inferServerMimeType(file.name, file.type);

    const fileCheck = validateServerUploadFile(
      normalizedMime,
      buffer.byteLength,
      headerBytes,
      file.name
    );
    if (!fileCheck.valid) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    if (r2) {
      try {
        await r2.client.send(
          new PutObjectCommand({
            Bucket: r2.bucketName,
            Key: storagePath,
            Body: buffer,
            ContentType: normalizedMime,
            ContentDisposition: `inline; filename="${safeFileName}"`,
            Metadata: {
              uploadedBy: authUser.uid,
              originalName: safeFileName,
            },
          })
        );

        const getCommand = new GetObjectCommand({
          Bucket: r2.bucketName,
          Key: storagePath,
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
        // Fall through to local fallback storage if R2 bucket is unreachable
      }
    }

    await saveLocalFallbackAttachment(storagePath, buffer, normalizedMime);

    return NextResponse.json(
      {
        storagePath,
        fileName: file.name || safeFileName,
        mimeType: normalizedMime,
        fileSize: buffer.byteLength,
        signedUrl: null,
        expiresIn: SIGNED_URL_TTL_SECONDS,
        r2Configured: false,
        storedLocally: true,
      },
      {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to upload file.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

