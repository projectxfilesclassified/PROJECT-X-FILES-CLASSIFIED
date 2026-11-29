import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ensureSeeded } from '@/lib/db/seed';
import { extractRequestIp, getCurrentUser, isAdmin, recordAuditLog } from '@/lib/auth';
import {
  evaluateLoginSecurityPolicy,
  getMasterHostProtocol,
  recordLoginSecurityEvent,
  runSecurityLoginPreviewMatrix,
} from '@/lib/security/master-host';

export const dynamic = 'force-dynamic';

const singlePreviewSchema = z.object({
  mode: z.literal('single'),
  email: z.string().email(),
  password: z.string(),
  masterPasscode: z.string().optional(),
  simulatedIp: z.string().max(64).optional(),
  simulatedRecentFailures: z.number().int().min(0).max(100).optional(),
  protocolOverrides: z
    .object({
      maintenanceMode: z.boolean().optional(),
      lockdownLevel: z.enum(['normal', 'elevated', 'lockdown']).optional(),
      enforceAdminMfaPasskey: z.boolean().optional(),
      maxFailedLoginAttempts: z.number().int().min(1).max(25).optional(),
      ipAllowlist: z.array(z.string()).optional(),
    })
    .optional(),
});

const matrixPreviewSchema = z.object({
  mode: z.literal('matrix'),
});

const payloadSchema = z.union([singlePreviewSchema, matrixPreviewSchema]);

/**
 * Live Security Login Preview & Diagnostic Simulator.
 * Lets the Master Host test real login credentials, MFA gates, IP allowlists,
 * brute-force thresholds, and emergency lockdown isolation safely without
 * altering live sessions or locking out real users.
 */
export async function POST(request: Request) {
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json(
      { error: 'Master Host Administrator clearance required.' },
      { status: 403 },
    );
  }

  const body = await request.json();
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid security preview request.' },
      { status: 400 },
    );
  }

  const callerIp = extractRequestIp(request) || '127.0.0.1';
  const protocol = await getMasterHostProtocol();

  if (parsed.data.mode === 'matrix') {
    const report = await runSecurityLoginPreviewMatrix({ callerIp, protocol });

    await recordLoginSecurityEvent({
      email: user.email,
      userId: user.id,
      attemptedRole: user.role,
      outcome: 'preview_simulation',
      ipAddress: callerIp,
      userAgent: request.headers.get('user-agent'),
      protocolSnapshot: {
        mode: 'matrix',
        passedScenarios: report.passedScenarios,
        totalScenarios: report.totalScenarios,
        protocolVersion: protocol.protocolVersion,
      },
    });

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SECURITY_LOGIN_MATRIX_PREVIEWED',
      targetType: 'master_host_protocol',
      targetId: protocol.id,
      details: {
        passedScenarios: report.passedScenarios,
        totalScenarios: report.totalScenarios,
        allPassed: report.allPassed,
      },
      ipAddress: callerIp,
    });

    return NextResponse.json({ mode: 'matrix', report });
  }

  const single = parsed.data;
  const { result } = await evaluateLoginSecurityPolicy({
    email: single.email,
    password: single.password,
    masterPasscode: single.masterPasscode,
    ipAddress: single.simulatedIp?.trim() || callerIp,
    protocol,
    protocolOverrides: single.protocolOverrides,
    simulatedRecentFailures: single.simulatedRecentFailures,
  });

  await recordAuditLog({
    actorUserId: user.id,
    actorRole: user.role,
    action: 'SECURITY_LOGIN_SINGLE_PREVIEWED',
    targetType: 'user',
    targetId: single.email.toLowerCase(),
    details: {
      allowed: result.allowed,
      httpStatus: result.httpStatus,
      outcome: result.outcome,
      simulatedIp: single.simulatedIp || callerIp,
    },
    ipAddress: callerIp,
  });

  return NextResponse.json({ mode: 'single', preview: result });
}
