import { NextResponse } from 'next/server';
import { HeadBucketCommand } from '@aws-sdk/client-s3';
import { getR2Client, getR2Config } from '@/lib/r2/client';

export const dynamic = 'force-dynamic';

export async function GET() {
  const config = getR2Config();
  const missingKeys = [
    !config.accountId ? 'R2_ACCOUNT_ID' : null,
    !config.accessKeyId ? 'R2_ACCESS_KEY_ID' : null,
    !config.secretAccessKey ? 'R2_SECRET_ACCESS_KEY' : null,
    !config.bucketName ? 'R2_BUCKET_NAME' : null,
  ].filter(Boolean) as string[];

  if (!config.isConfigured) {
    return NextResponse.json({
      storageProvider: 'cloudflare-r2',
      r2Configured: false,
      bucketReachable: false,
      missingKeys,
    });
  }

  const r2 = getR2Client();
  if (!r2) {
    return NextResponse.json({
      storageProvider: 'cloudflare-r2',
      r2Configured: false,
      bucketReachable: false,
      missingKeys,
    });
  }

  try {
    await r2.client.send(new HeadBucketCommand({ Bucket: r2.bucketName }));
    return NextResponse.json({
      storageProvider: 'cloudflare-r2',
      r2Configured: true,
      bucketReachable: true,
      missingKeys: [],
    });
  } catch (err: unknown) {
    const errName = (err as { name?: string })?.name || '';
    const statusCode = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    let detail = 'Could not reach the configured Cloudflare R2 bucket.';
    if (statusCode === 403 || errName === 'Forbidden' || errName === 'AccessDenied') {
      detail = 'R2 API token was rejected (403 Forbidden). Verify Object Read & Write permissions and bucket scope.';
    } else if (statusCode === 404 || errName === 'NotFound') {
      detail = 'R2 bucket not found (404). Verify R2_BUCKET_NAME matches your bucket name exactly.';
    } else if (err instanceof Error && err.message) {
      detail = err.message;
    }

    return NextResponse.json({
      storageProvider: 'cloudflare-r2',
      r2Configured: true,
      bucketReachable: false,
      missingKeys: [],
      errorMessage: detail,
    });
  }
}
