import { NextRequest, NextResponse } from 'next/server';
import {
  PutObjectCommand,
  GetObjectCommand,
  PutBucketCorsCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  getR2Client,
  verifyBearerToken,
  parseAndAuthorizeStoragePathAsync,
  validateServerUploadFile,
  sanitizeHeaderFileName,
  checkAttachmentRateLimit,
  inferServerMimeType,
} from '@/lib/r2/client';

const PRESIGN_PUT_TTL_SECONDS = 600; // 10 minutes to complete direct upload
const SIGNED_GET_TTL_SECONDS = 900; // 15 minutes read URL

let bucketCorsEnsured = false;

/**
 * Automatically ensures the Cloudflare R2 bucket allows direct browser PUT/GET requests
 * so direct-to-R2 presigned uploads bypass Vercel's 4.5 MB serverless body limit seamlessly.
 */
async function ensureR2BucketCors(
  r2: NonNullable<ReturnType<typeof getR2Client>>,
  originHeader: string | null
) {
  if (bucketCorsEnsured) return;
  try {
    const appOrigin = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const allowedOrigins = Array.from(
      new Set(
        [originHeader, appOrigin].filter(
          (o): o is string => Boolean(o && /^https?:\/\//i.test(o))
        )
      )
    );
    if (allowedOrigins.length === 0) return;
    await r2.client.send(
      new PutBucketCorsCommand({
        Bucket: r2.bucketName,
        CORSConfiguration: {
          CORSRules: [
            {
              AllowedOrigins: allowedOrigins,
              AllowedMethods: ['GET', 'PUT', 'HEAD'],
              AllowedHeaders: ['Content-Type', 'Content-Length', 'Authorization', 'x-amz-*'],
              ExposeHeaders: ['ETag', 'Content-Length', 'Content-Type'],
              MaxAgeSeconds: 3600,
            },
          ],
        },
      })
    );
    bucketCorsEnsured = true;
  } catch {
    // Non-fatal if R2 API token lacks PutBucketCors permission and CORS is already set
  }
}

function hexToUint8Array(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '');
  const len = Math.floor(clean.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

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
    if (!r2) {
      return NextResponse.json(
        {
          error: 'Cloud media storage is currently unavailable; using local fallback.',
          r2Configured: false,
        },
        { status: 503 }
      );
    }

    const body = (await req.json().catch(() => null)) as {
      conversationId?: string;
      storagePath?: string;
      fileName?: string;
      mimeType?: string;
      fileSize?: number;
      headerHex?: string;
    } | null;

    if (!body || typeof body.fileSize !== 'number') {
      return NextResponse.json(
        { error: 'Invalid upload metadata payload.' },
        { status: 400 }
      );
    }

    const rawFileName = body.fileName || 'attachment';
    const safeFileName = sanitizeHeaderFileName(rawFileName);
    const uniqueSuffix = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    let storagePath = '';
    if (typeof body.storagePath === 'string' && body.storagePath.trim()) {
      storagePath = body.storagePath.trim();
    } else if (typeof body.conversationId === 'string' && body.conversationId.trim()) {
      const cleanConvId = body.conversationId.trim();
      if (cleanConvId.startsWith('story_')) {
        const ownerId = cleanConvId.slice('story_'.length);
        storagePath = `story_${ownerId}/${uniqueSuffix}_${safeFileName}`;
      } else {
        storagePath = `${cleanConvId}/${authUser.uid}_${uniqueSuffix}_${safeFileName}`;
      }
    } else {
      return NextResponse.json(
        { error: 'Missing conversationId or storagePath in request.' },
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

    const normalizedMime = inferServerMimeType(rawFileName, body.mimeType);

    const headerBytes =
      typeof body.headerHex === 'string' && body.headerHex.length >= 4
        ? hexToUint8Array(body.headerHex)
        : new Uint8Array(0);

    if (headerBytes.length > 0) {
      const fileCheck = validateServerUploadFile(
        normalizedMime,
        body.fileSize,
        headerBytes,
        rawFileName
      );
      if (!fileCheck.valid) {
        return NextResponse.json({ error: fileCheck.error }, { status: 400 });
      }
    } else if (body.fileSize <= 0 || body.fileSize > 100 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'File size must be between 1B and 100MB.' },
        { status: 400 }
      );
    }

    // Best-effort ensure R2 CORS is active for direct browser PUT
    await ensureR2BucketCors(r2, req.headers.get('origin'));

    // 1. Create S3 PutObject Presigned URL so the browser uploads directly to Cloudflare R2
    //    bypassing Vercel's 4.5 MB serverless body limit!
    const putCommand = new PutObjectCommand({
      Bucket: r2.bucketName,
      Key: storagePath,
      ContentType: normalizedMime,
    });
    const uploadUrl = await getSignedUrl(r2.client, putCommand, {
      expiresIn: PRESIGN_PUT_TTL_SECONDS,
    });

    // 2. Create S3 GetObject Presigned URL for immediate rendering after PUT completes
    const getCommand = new GetObjectCommand({
      Bucket: r2.bucketName,
      Key: storagePath,
    });
    const signedUrl = await getSignedUrl(r2.client, getCommand, {
      expiresIn: SIGNED_GET_TTL_SECONDS,
    });

    return NextResponse.json(
      {
        uploadUrl,
        storagePath,
        fileName: rawFileName || safeFileName,
        mimeType: normalizedMime,
        fileSize: body.fileSize,
        signedUrl,
        expiresIn: SIGNED_GET_TTL_SECONDS,
      },
      {
        headers: {
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
        },
      }
    );
  } catch (err: unknown) {
    const message =
      err instanceof Error ? err.message : 'Failed to create presigned upload URL.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
