import { NextRequest, NextResponse } from 'next/server';
import { isR2Configured, verifyBearerToken } from '@/lib/r2/client';

/**
 * Authenticated media status endpoint.
 * Never exposes environment variable key names, bucket identifiers, or internal errors.
 */
export async function GET(req: NextRequest) {
  const authUser = await verifyBearerToken(req.headers.get('authorization'));
  if (!authUser) {
    return NextResponse.json(
      { error: 'Authentication required.' },
      { status: 401 }
    );
  }

  return NextResponse.json({
    configured: isR2Configured(),
  });
}
