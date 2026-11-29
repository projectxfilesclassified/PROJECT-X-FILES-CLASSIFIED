import { NextResponse } from 'next/server';
import { ensureSeeded } from '@/lib/db/seed';
import {
  getMasterHostProtocol,
  toPublicHostProtocolStatus,
} from '@/lib/security/master-host';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureSeeded();
  const protocol = await getMasterHostProtocol();
  return NextResponse.json(
    { status: toPublicHostProtocolStatus(protocol) },
    {
      headers: {
        'Cache-Control': 'no-store',
        'X-Host-Protocol-Version': String(protocol.protocolVersion),
      },
    },
  );
}
