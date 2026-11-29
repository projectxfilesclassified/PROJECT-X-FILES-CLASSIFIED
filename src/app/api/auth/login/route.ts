import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureSeeded } from '@/lib/db/seed';
import {
  createAuthSession,
  extractRequestIp,
  recordAuditLog,
  setSessionCookie,
} from '@/lib/auth';
import {
  evaluateLoginSecurityPolicy,
  getMasterHostProtocol,
  recordLoginSecurityEvent,
} from '@/lib/security/master-host';
import { getDbDriver } from '@/lib/db';
import { hydrateUserFromSupabase } from '@/lib/supabase/cloud-store';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  masterPasscode: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    await ensureSeeded();
    const body = await request.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid email and password are required.' }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    if (getDbDriver() === 'pglite') {
      await hydrateUserFromSupabase({ email });
    }
    const ipAddress = extractRequestIp(request);
    const userAgent = request.headers.get('user-agent');
    const protocol = await getMasterHostProtocol();

    const { result, matchedUser } = await evaluateLoginSecurityPolicy({
      email,
      password: parsed.data.password,
      masterPasscode: parsed.data.masterPasscode,
      ipAddress,
      protocol,
    });

    await recordLoginSecurityEvent({
      email,
      userId: matchedUser?.id ?? null,
      attemptedRole: result.resolvedRole,
      outcome: result.outcome,
      ipAddress,
      userAgent,
      protocolSnapshot: {
        lockdownLevel: protocol.lockdownLevel,
        maintenanceMode: protocol.maintenanceMode,
        protocolVersion: protocol.protocolVersion,
        httpStatus: result.httpStatus,
      },
    });

    if (!result.allowed || !matchedUser) {
      await recordAuditLog({
        actorUserId: matchedUser?.id ?? null,
        actorRole: result.resolvedRole,
        action:
          result.outcome === 'failed_credentials'
            ? 'AUTH_LOGIN_FAILED'
            : `AUTH_${result.outcome.toUpperCase()}`,
        targetType: 'user',
        targetId: matchedUser?.id ?? email,
        details: {
          email,
          outcome: result.outcome,
          httpStatus: result.httpStatus,
          protocolVersion: protocol.protocolVersion,
        },
        ipAddress,
      });

      const headers = new Headers();
      if (result.retryAfterSeconds) {
        headers.set('Retry-After', String(result.retryAfterSeconds));
      }

      return NextResponse.json(
        {
          error: result.error || 'Authentication denied by Master Hosting Protocol.',
          outcome: result.outcome,
          mfaRequired: Boolean(result.mfaRequired),
          retryAfterSeconds: result.retryAfterSeconds,
        },
        { status: result.httpStatus, headers },
      );
    }

    const elevatedMinutes =
      matchedUser.role === 'admin' && parsed.data.masterPasscode?.trim() ? 30 : 0;

    const { rawToken, expiresAt, elevatedUntil } = await createAuthSession(matchedUser.id, {
      role: matchedUser.role,
      ipAddress,
      userAgent,
      ttlHours: result.issuedSessionTtlHours ?? undefined,
      elevatedMinutes,
    });
    await setSessionCookie(rawToken, expiresAt);

    await recordAuditLog({
      actorUserId: matchedUser.id,
      actorRole: matchedUser.role,
      action: 'AUTH_LOGIN_SUCCESS',
      targetType: 'user',
      targetId: matchedUser.id,
      details: {
        ttlHours: result.issuedSessionTtlHours,
        elevated: Boolean(elevatedUntil),
        protocolVersion: protocol.protocolVersion,
      },
      ipAddress,
    });

    return NextResponse.json({
      user: {
        id: matchedUser.id,
        email: matchedUser.email,
        displayName: matchedUser.displayName,
        role: matchedUser.role,
        badgeNumber: matchedUser.badgeNumber,
        isElevated: Boolean(elevatedUntil),
        elevatedUntil: elevatedUntil ? elevatedUntil.toISOString() : null,
      },
      security: {
        protocolVersion: protocol.protocolVersion,
        lockdownLevel: protocol.lockdownLevel,
        sessionTtlHours: result.issuedSessionTtlHours,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Authentication service error.' }, { status: 500 });
  }
}
