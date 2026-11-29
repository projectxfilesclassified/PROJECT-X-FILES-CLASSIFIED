import { NextResponse } from 'next/server';
import { ensureSeeded } from '@/lib/db/seed';
import { checkCaseEntitlement, extractRequestIp, getCurrentUser } from '@/lib/auth';
import { startInvestigationSession } from '@/lib/engine/timer';
import { checkActiveSessionLockout } from '@/lib/engine/lockout';

export const dynamic = 'force-dynamic';

/**
 * Starts the server-authoritative 4-hour timer ONLY when the player accepts
 * the case-entry disclaimer. Ignores any client-sent timestamps and enforces
 * paid-game renewal lockout for expired or failed non-exempt sessions.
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
  const access = await checkCaseEntitlement(user, caseId);
  if (!access.allowed || !access.caseRecord) {
    return NextResponse.json({ error: access.reason || 'Access denied.' }, { status: 403 });
  }

  const { lockout } = await checkActiveSessionLockout(user, access.caseRecord);
  if (lockout.locked && lockout.renewalInfo) {
    return NextResponse.json(
      {
        error: lockout.message || 'Case access locked. Renewal required.',
        requiresRenewal: true,
        renewalReason: lockout.reason,
        renewalInfo: lockout.renewalInfo,
      },
      { status: 403 },
    );
  }

  const timer = await startInvestigationSession(user, caseId, extractRequestIp(request));
  return NextResponse.json(
    { timer },
    { headers: { 'Cache-Control': 'private, no-store, max-age=0' } },
  );
}
