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
  getSafeSignedGetDisposition,
  MAX_SERVER_FILE_SIZE,
} from '@/lib/r2/client';

const PRESIGN_PUT_TTL_SECONDS = 600; // 10 minutes to complete direct upload
const SIGNED_GET_TTL_SECONDS = 900; // 15 minutes read URL

let bucketCorsEnsured = false;

function isTrustedCorsOrigin(origin: string): boolean {
  const clean = origin.trim().replace(/\/+$/, '');
  if (!clean) return false;
  try {
    const parsed = new URL(clean);
    const normalized = `${parsed.protocol}//${parsed.host}`;
    const configuredOrigins = [
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      'https://silica.crosx.in',
      'https://www.silica.crosx.in',
    ]
      .filter((o): o is string => Boolean(o && o.trim()))
      .map((o) => {
        try {
          const u = new URL(o.trim());
          return `${u.protocol}//${u.host}`;
        } catch {
          return '';
        }
      })
      .filter(Boolean);

    if (configuredOrigins.includes(normalized)) {
      return true;
    }

    // Allow Google Cloud Run / AI Studio preview HTTPS origins
    if (parsed.protocol === 'https:' && /^[a-z0-9-]+\.run\.app$/i.test(parsed.hostname)) {
      return true;
    }

    // Allow localhost origins only in non-production environments
    if (
      process.env.NODE_ENV !== 'production' &&
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

async function ensureR2BucketCors(
  r2: NonNullable<ReturnType<typeof getR2Client>>,
  originHeader: string | null
) {
  if (bucketCorsEnsured) return;
  try {
    const candidateOrigins = [
      originHeader,
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      'https://silica.crosx.in',
    ]
      .filter((o): o is string => Boolean(o && o.trim()))
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter((o) => isTrustedCorsOrigin(o));

    const allowedOrigins = Array.from(new Set(candidateOrigins));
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

    if (!(await checkAttachmentRateLimit(authUser.uid, 60))) {
      return NextResponse.json(
        { error: 'Too many upload requests. Please wait a moment and try again.' },
        { status: 429 }
      );
    }

    const r2 = getR2Client();
    if (!r2) {
      return NextResponse.json(
        {
          error: 'Cloud media storage (R2) is not configured.',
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

    if (
      !body ||
      typeof body.fileSize !== 'number' ||
      !Number.isInteger(body.fileSize) ||
      body.fileSize <= 0 ||
      body.fileSize > MAX_SERVER_FILE_SIZE
    ) {
      return NextResponse.json(
        { error: 'Invalid upload metadata payload.' },
        { status: 400 }
      );
    }

    if (typeof body.headerHex !== 'string' || body.headerHex.replace(/[^0-9a-fA-F]/g, '').length < 8) {
      return NextResponse.json(
        { error: 'Missing required headerHex file signature (minimum 4 bytes).' },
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
    const headerBytes = hexToUint8Array(body.headerHex);

    const fileCheck = validateServerUploadFile(
      normalizedMime,
      body.fileSize,
      headerBytes,
      rawFileName
    );
    if (!fileCheck.valid) {
      return NextResponse.json({ error: fileCheck.error }, { status: 400 });
    }

    await ensureR2BucketCors(r2, req.headers.get('origin'));

    // Sign ContentLength into PutObjectCommand so R2 enforces exact upload size
    const putCommand = new PutObjectCommand({
      Bucket: r2.bucketName,
      Key: storagePath,
      ContentType: normalizedMime,
      ContentLength: body.fileSize,
    });
    const uploadUrl = await getSignedUrl(r2.client, putCommand, {
      expiresIn: PRESIGN_PUT_TTL_SECONDS,
    });

    const getCommand = new GetObjectCommand({
      Bucket: r2.bucketName,
      Key: storagePath,
      ResponseContentDisposition: getSafeSignedGetDisposition(storagePath),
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
  } catch {
    return NextResponse.json(
      { error: 'Failed to create presigned upload URL.' },
      { status: 500 }
    );
  }
}
