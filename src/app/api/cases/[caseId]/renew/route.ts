import { NextResponse } from 'next/server';
import { ensureSeeded } from '@/lib/db/seed';
import { extractRequestIp, getCurrentUser } from '@/lib/auth';
import { renewCaseSessionAccess } from '@/lib/engine/lockout';

export const dynamic = 'force-dynamic';

/**
 * Unified Case Access Renewal Portal API.
 * Applies identically to BOTH:
 * - Investigation timer expiry (`timeout`)
 * - Failed one-time final accusation (`wrong_accusation`)
 *
 * Refreshes active entitlement with a renewal receipt, resets the session clock
 * and workspace for a fresh attempt (starting at the disclaimer popup), and
 * records an immutable `CASE_ACCESS_RENEWED` entry in `audit_logs`.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ caseId: string }> },
) {
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  }

  const { caseId } = await context.params;
  try {
    const result = await renewCaseSessionAccess({
      user,
      caseId,
      ipAddress: extractRequestIp(request),
    });
    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to process case renewal.';
    const status = message.toLowerCase().includes('not found') ? 404 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
