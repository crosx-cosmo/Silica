import { NextResponse } from 'next/server';
import { GetObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import { getR2Client, isR2Configured } from '@/lib/r2/client';
import fs from 'fs';
import path from 'path';

let cachedLogoBuffer: Buffer | null = null;
let cachedContentType = 'image/png';
let cachedAt = 0;
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

export async function GET() {
  try {
    const now = Date.now();
    if (cachedLogoBuffer && now - cachedAt < CACHE_TTL_MS) {
      return new NextResponse(new Uint8Array(cachedLogoBuffer), {
        headers: {
          'Content-Type': cachedContentType,
          'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        },
      });
    }

    // Prefer our pre-pulled & trimmed R2 logo asset for fast rendering, or pull directly from R2 `logo/` folder
    const localLogoPath = path.join(process.cwd(), 'public', 'assets', 'silica-logo.png');
    if (fs.existsSync(localLogoPath)) {
      const buf = fs.readFileSync(localLogoPath);
      cachedLogoBuffer = buf;
      cachedContentType = 'image/png';
      cachedAt = now;
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          'Content-Type': 'image/png',
          'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        },
      });
    }

    if (isR2Configured()) {
      const r2 = getR2Client();
      if (r2) {
        const { client, bucketName } = r2;
        const listed = await client.send(
          new ListObjectsV2Command({
            Bucket: bucketName,
            Prefix: 'logo/',
            MaxKeys: 10,
          })
        );
        const logoObject = (listed.Contents ?? []).find(
          (item) =>
            item.Key && item.Key !== 'logo/' && /\.(png|webp|svg|jpg|jpeg)$/i.test(item.Key)
        );

        if (logoObject?.Key) {
          const obj = await client.send(
            new GetObjectCommand({
              Bucket: bucketName,
              Key: logoObject.Key,
            })
          );
          const bytes = await obj.Body?.transformToByteArray();
          if (bytes && bytes.length > 0) {
            cachedLogoBuffer = Buffer.from(bytes);
            cachedContentType = obj.ContentType || 'image/png';
            cachedAt = now;
            return new NextResponse(new Uint8Array(cachedLogoBuffer), {
              headers: {
                'Content-Type': cachedContentType,
                'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
              },
            });
          }
        }
      }
    }

    return NextResponse.json({ error: 'Logo not found' }, { status: 404 });
  } catch (error) {
    console.error('[API /api/logo] Error fetching logo from Cloudflare R2:', error);
    return NextResponse.json({ error: 'Failed to load logo' }, { status: 500 });
  }
}
