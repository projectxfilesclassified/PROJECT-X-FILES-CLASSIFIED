import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { desc, eq, gt, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { getDb, schema } from '@/lib/db';
import { ensureSeeded, SEED_CASE_IDS } from '@/lib/db/seed';
import {
  elevateCurrentAuthSession,
  extractRequestIp,
  getCurrentUser,
  hashPassword,
  isAdmin,
  markSessionsRevoked,
  recordAuditLog,
} from '@/lib/auth';
import { hashSecret, verifySecret } from '@/lib/security/crypto';
import {
  clearFailedLoginsForEmail,
  countRecentFailedLogins,
  getHostingRuntimeHealth,
  getMasterHostProtocol,
  getRecentLoginSecurityEvents,
  isIpAllowlisted,
  MASTER_PROTOCOL_ID,
  toMasterHostProtocolView,
} from '@/lib/security/master-host';
import { syncMasterProtocolToSupabase } from '@/lib/supabase/cloud-store';
import type { HostLockdownLevel, UserRole } from '@/lib/types';

export const dynamic = 'force-dynamic';

const updateProtocolSchema = z.object({
  maintenanceMode: z.boolean().optional(),
  maintenanceMessage: z.string().max(400).optional(),
  lockdownLevel: z.enum(['normal', 'elevated', 'lockdown']).optional(),
  allowSelfRegistration: z.boolean().optional(),
  allowDemoQuickLogin: z.boolean().optional(),
  enforceAdminMfaPasskey: z.boolean().optional(),
  maxFailedLoginAttempts: z.number().int().min(2).max(25).optional(),
  lockoutWindowMinutes: z.number().int().min(1).max(1440).optional(),
  sessionTtlHours: z.number().int().min(1).max(720).optional(),
  adminSessionTtlHours: z.number().int().min(1).max(72).optional(),
  ipAllowlist: z.array(z.string().max(64)).max(50).optional(),
  securityHeadersEnforced: z.boolean().optional(),
  auditRetentionDays: z.number().int().min(7).max(3650).optional(),
  forceUnsafeIpAllowlist: z.boolean().optional(),
});

const provisionUserSchema = z.object({
  email: z.string().email(),
  displayName: z.string().min(2).max(80),
  password: z.string().min(8).max(128),
  role: z.enum(['investigator', 'reviewer', 'admin']),
  badgeNumber: z.string().min(2).max(24).optional(),
});

export async function GET(request: Request) {
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json(
      { error: 'Master Host Administrator clearance required.' },
      { status: 403 },
    );
  }

  const db = await getDb();
  const now = new Date();
  const [protocol, allUsers, activeSessions, loginEvents] = await Promise.all([
    getMasterHostProtocol(),
    db
      .select({
        id: schema.users.id,
        email: schema.users.email,
        displayName: schema.users.displayName,
        role: schema.users.role,
        badgeNumber: schema.users.badgeNumber,
        createdAt: schema.users.createdAt,
      })
      .from(schema.users)
      .orderBy(desc(schema.users.createdAt)),
    db
      .select()
      .from(schema.authSessions)
      .where(gt(schema.authSessions.expiresAt, now))
      .orderBy(desc(schema.authSessions.createdAt)),
    getRecentLoginSecurityEvents(50),
  ]);

  const userById = new Map(allUsers.map((u) => [u.id, u]));
  const blockedSet = new Set((protocol.blockedEmails ?? []).map((e) => e.trim().toLowerCase()));
  const sessionCounts = new Map<string, number>();
  for (const s of activeSessions) {
    sessionCounts.set(s.userId, (sessionCounts.get(s.userId) ?? 0) + 1);
  }

  const enrichedUsers = await Promise.all(
    allUsers.map(async (u) => {
      const recentFailures = await countRecentFailedLogins(
        u.email,
        protocol.lockoutWindowMinutes,
      );
      return {
        ...u,
        createdAt: u.createdAt.toISOString(),
        suspended: blockedSet.has(u.email.trim().toLowerCase()),
        activeSessionCount: sessionCounts.get(u.id) ?? 0,
        recentFailedLogins: recentFailures,
        isLockedOut: recentFailures >= protocol.maxFailedLoginAttempts,
      };
    }),
  );

  const enrichedAuthSessions = activeSessions.map((s) => {
    const owner = userById.get(s.userId);
    const isElevated = Boolean(s.elevatedUntil && s.elevatedUntil.getTime() > now.getTime());
    return {
      id: s.id,
      userId: s.userId,
      userEmail: owner?.email ?? 'unknown',
      userName: owner?.displayName ?? 'Unknown User',
      userRole: owner?.role ?? 'investigator',
      badgeNumber: owner?.badgeNumber ?? '',
      ipAddress: s.ipAddress ?? 'unknown',
      userAgent: s.userAgent ?? 'unknown',
      createdAt: s.createdAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      isElevated,
      elevatedUntil: s.elevatedUntil ? s.elevatedUntil.toISOString() : null,
      isCurrentSession: s.id === user.sessionId,
    };
  });

  const ipAddress = extractRequestIp(request) || '127.0.0.1';

  return NextResponse.json(
    {
      protocol: toMasterHostProtocolView(protocol),
      runtimeHealth: getHostingRuntimeHealth(),
      authSessions: enrichedAuthSessions,
      users: enrichedUsers,
      loginEvents: loginEvents.map((ev) => ({
        ...ev,
        createdAt: ev.createdAt.toISOString(),
      })),
      caller: {
        userId: user.id,
        email: user.email,
        sessionId: user.sessionId ?? null,
        ipAddress,
        isElevated: Boolean(user.isElevated),
        elevatedUntil: user.elevatedUntil ?? null,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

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
  const action = String(body.action || '');
  const ipAddress = extractRequestIp(request);
  const db = await getDb();
  const protocol = await getMasterHostProtocol();

  // 1. MASTER HOST STEP-UP ELEVATION
  if (action === 'elevate_master_session') {
    const passcode = String(body.masterPasscode || '').trim();
    if (!passcode || !verifySecret(passcode, protocol.masterKeyHash)) {
      await recordAuditLog({
        actorUserId: user.id,
        actorRole: user.role,
        action: 'MASTER_ELEVATION_FAILED',
        targetType: 'auth_session',
        targetId: user.sessionId ?? user.id,
        details: { reason: 'invalid_master_passcode' },
        ipAddress,
      });
      return NextResponse.json(
        { error: 'Invalid Master Host Clearance Passcode.' },
        { status: 403 },
      );
    }

    const { elevatedUntil } = await elevateCurrentAuthSession(user, 30);

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'MASTER_SESSION_ELEVATED',
      targetType: 'auth_session',
      targetId: user.sessionId ?? user.id,
      details: { elevatedUntil: elevatedUntil.toISOString() },
      ipAddress,
    });

    return NextResponse.json({
      ok: true,
      isElevated: true,
      elevatedUntil: elevatedUntil.toISOString(),
    });
  }

  // 2. UPDATE MASTER HOSTING PROTOCOL SETTINGS
  if (action === 'update_protocol') {
    const parsed = updateProtocolSchema.safeParse(body.protocol ?? {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid Master Hosting Protocol fields.' },
        { status: 400 },
      );
    }

    const data = parsed.data;
    const cleanedAllowlist =
      data.ipAllowlist !== undefined
        ? Array.from(
            new Set(data.ipAllowlist.map((s) => s.trim()).filter(Boolean)),
          )
        : undefined;

    if (
      cleanedAllowlist &&
      cleanedAllowlist.length > 0 &&
      !data.forceUnsafeIpAllowlist &&
      ipAddress &&
      !isIpAllowlisted(ipAddress, cleanedAllowlist)
    ) {
      return NextResponse.json(
        {
          error: `Safety guardrail: your current IP (${ipAddress}) is not included in the proposed IP allowlist. Add your current IP first to avoid lockout.`,
        },
        { status: 400 },
      );
    }

    const nextVersion = protocol.protocolVersion + 1;
    await db
      .update(schema.masterHostProtocols)
      .set({
        maintenanceMode: data.maintenanceMode ?? protocol.maintenanceMode,
        maintenanceMessage:
          data.maintenanceMessage !== undefined
            ? data.maintenanceMessage.trim()
            : protocol.maintenanceMessage,
        lockdownLevel: (data.lockdownLevel ?? protocol.lockdownLevel) as HostLockdownLevel,
        allowSelfRegistration: data.allowSelfRegistration ?? protocol.allowSelfRegistration,
        allowDemoQuickLogin: data.allowDemoQuickLogin ?? protocol.allowDemoQuickLogin,
        enforceAdminMfaPasskey: data.enforceAdminMfaPasskey ?? protocol.enforceAdminMfaPasskey,
        maxFailedLoginAttempts: data.maxFailedLoginAttempts ?? protocol.maxFailedLoginAttempts,
        lockoutWindowMinutes: data.lockoutWindowMinutes ?? protocol.lockoutWindowMinutes,
        sessionTtlHours: data.sessionTtlHours ?? protocol.sessionTtlHours,
        adminSessionTtlHours: data.adminSessionTtlHours ?? protocol.adminSessionTtlHours,
        ipAllowlist: cleanedAllowlist ?? protocol.ipAllowlist,
        securityHeadersEnforced: data.securityHeadersEnforced ?? protocol.securityHeadersEnforced,
        auditRetentionDays: data.auditRetentionDays ?? protocol.auditRetentionDays,
        protocolVersion: nextVersion,
        updatedBy: user.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.masterHostProtocols.id, MASTER_PROTOCOL_ID));

    const updated = await getMasterHostProtocol();
    await syncMasterProtocolToSupabase(updated);

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'MASTER_PROTOCOL_UPDATED',
      targetType: 'master_host_protocol',
      targetId: MASTER_PROTOCOL_ID,
      details: {
        protocolVersion: updated.protocolVersion,
        lockdownLevel: updated.lockdownLevel,
        maintenanceMode: updated.maintenanceMode,
        enforceAdminMfaPasskey: updated.enforceAdminMfaPasskey,
        allowSelfRegistration: updated.allowSelfRegistration,
        allowDemoQuickLogin: updated.allowDemoQuickLogin,
        maxFailedLoginAttempts: updated.maxFailedLoginAttempts,
        ipAllowlistCount: (updated.ipAllowlist ?? []).length,
      },
      ipAddress,
    });

    return NextResponse.json({
      ok: true,
      protocol: toMasterHostProtocolView(updated),
    });
  }

  // 3. ROTATE MASTER HOST PASSCODE
  if (action === 'rotate_master_passcode') {
    const currentPasscode = String(body.currentPasscode || '').trim();
    const newPasscode = String(body.newPasscode || '').trim();
    if (!verifySecret(currentPasscode, protocol.masterKeyHash)) {
      return NextResponse.json(
        { error: 'Current Master Host Passcode does not match.' },
        { status: 403 },
      );
    }
    if (newPasscode.length < 10) {
      return NextResponse.json(
        { error: 'New Master Host Passcode must be at least 10 characters.' },
        { status: 400 },
      );
    }

    await db
      .update(schema.masterHostProtocols)
      .set({
        masterKeyHash: hashSecret(newPasscode),
        protocolVersion: protocol.protocolVersion + 1,
        updatedBy: user.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.masterHostProtocols.id, MASTER_PROTOCOL_ID));
    await syncMasterProtocolToSupabase(await getMasterHostProtocol());

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'MASTER_PASSCODE_ROTATED',
      targetType: 'master_host_protocol',
      targetId: MASTER_PROTOCOL_ID,
      details: { protocolVersion: protocol.protocolVersion + 1 },
      ipAddress,
    });

    return NextResponse.json({ ok: true });
  }

  // 4. REVOKE SINGLE AUTH SESSION
  if (action === 'revoke_auth_session') {
    const targetSessionId = String(body.sessionId || '');
    if (!targetSessionId) {
      return NextResponse.json({ error: 'sessionId is required.' }, { status: 400 });
    }
    if (targetSessionId === user.sessionId) {
      return NextResponse.json(
        { error: 'Cannot revoke your own active Master Host session. Use Sign Out instead.' },
        { status: 400 },
      );
    }

    markSessionsRevoked([targetSessionId]);
    await db.delete(schema.authSessions).where(eq(schema.authSessions.id, targetSessionId));
    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'AUTH_SESSION_REVOKED',
      targetType: 'auth_session',
      targetId: targetSessionId,
      ipAddress,
    });

    return NextResponse.json({ ok: true });
  }

  // 5. EMERGENCY KILL-SWITCH: TERMINATE ALL NON-ADMIN SESSIONS (+ OPTIONAL LOCKDOWN)
  if (action === 'panic_revoke_non_admin_sessions') {
    const activateLockdown = Boolean(body.activateLockdown);
    const nonAdminUsers = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(ne(schema.users.role, 'admin'));

    let revokedCount = 0;
    const nonAdminIds = nonAdminUsers.map((u) => u.id);
    if (nonAdminIds.length > 0) {
      const deleted = await db
        .delete(schema.authSessions)
        .where(inArray(schema.authSessions.userId, nonAdminIds))
        .returning();
      markSessionsRevoked(deleted.map((r) => r.id));
      revokedCount = deleted.length;
    }

    if (activateLockdown) {
      await db
        .update(schema.masterHostProtocols)
        .set({
          lockdownLevel: 'lockdown',
          protocolVersion: protocol.protocolVersion + 1,
          updatedBy: user.id,
          updatedAt: new Date(),
        })
        .where(eq(schema.masterHostProtocols.id, MASTER_PROTOCOL_ID));
      await syncMasterProtocolToSupabase(await getMasterHostProtocol());
    }

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'MASTER_PANIC_REVOKE_NON_ADMIN',
      targetType: 'master_host_protocol',
      targetId: MASTER_PROTOCOL_ID,
      details: { revokedCount, activateLockdown },
      ipAddress,
    });

    return NextResponse.json({ ok: true, revokedCount, activateLockdown });
  }

  // 6. SUSPEND / REINSTATE USER ACCOUNT
  if (action === 'toggle_user_suspension') {
    const targetEmail = String(body.email || '').trim().toLowerCase();
    if (!targetEmail) {
      return NextResponse.json({ error: 'email is required.' }, { status: 400 });
    }
    if (targetEmail === user.email.trim().toLowerCase()) {
      return NextResponse.json(
        { error: 'Master Host cannot suspend their own administrator account.' },
        { status: 400 },
      );
    }

    const currentBlocked = new Set(
      (protocol.blockedEmails ?? []).map((e) => e.trim().toLowerCase()),
    );
    let suspended = false;
    if (currentBlocked.has(targetEmail)) {
      currentBlocked.delete(targetEmail);
      suspended = false;
    } else {
      currentBlocked.add(targetEmail);
      suspended = true;
      // Immediately terminate active sessions of the suspended user
      const targetUser = await db
        .select({ id: schema.users.id })
        .from(schema.users)
        .where(eq(schema.users.email, targetEmail))
        .limit(1);
      if (targetUser[0]) {
        await db
          .delete(schema.authSessions)
          .where(eq(schema.authSessions.userId, targetUser[0].id));
      }
    }

    await db
      .update(schema.masterHostProtocols)
      .set({
        blockedEmails: Array.from(currentBlocked),
        protocolVersion: protocol.protocolVersion + 1,
        updatedBy: user.id,
        updatedAt: new Date(),
      })
      .where(eq(schema.masterHostProtocols.id, MASTER_PROTOCOL_ID));
    await syncMasterProtocolToSupabase(await getMasterHostProtocol());

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: suspended ? 'USER_SUSPENDED' : 'USER_REINSTATED',
      targetType: 'user',
      targetId: targetEmail,
      details: { email: targetEmail, suspended },
      ipAddress,
    });

    return NextResponse.json({ ok: true, email: targetEmail, suspended });
  }

  // 7. UPDATE USER RBAC ROLE
  if (action === 'update_user_role') {
    const targetUserId = String(body.userId || '');
    const nextRole = String(body.role || '') as UserRole;
    if (!targetUserId || !['investigator', 'reviewer', 'admin'].includes(nextRole)) {
      return NextResponse.json({ error: 'Valid userId and role are required.' }, { status: 400 });
    }
    if (targetUserId === user.id && nextRole !== 'admin') {
      return NextResponse.json(
        { error: 'Cannot demote your own active Master Administrator role.' },
        { status: 400 },
      );
    }

    await db
      .update(schema.users)
      .set({ role: nextRole, updatedAt: new Date() })
      .where(eq(schema.users.id, targetUserId));

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_ROLE_UPDATED',
      targetType: 'user',
      targetId: targetUserId,
      details: { role: nextRole },
      ipAddress,
    });

    return NextResponse.json({ ok: true });
  }

  // 8. CLEAR BRUTE-FORCE LOCKOUT FOR EMAIL
  if (action === 'clear_lockout') {
    const targetEmail = String(body.email || '').trim().toLowerCase();
    if (!targetEmail) {
      return NextResponse.json({ error: 'email is required.' }, { status: 400 });
    }
    const cleared = await clearFailedLoginsForEmail(targetEmail);
    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'LOGIN_LOCKOUT_CLEARED',
      targetType: 'user',
      targetId: targetEmail,
      details: { clearedEvents: cleared },
      ipAddress,
    });
    return NextResponse.json({ ok: true, clearedEvents: cleared });
  }

  // 9. PROVISION NEW ACCOUNT DIRECTLY FROM MASTER HOST PANEL
  if (action === 'provision_user') {
    const parsed = provisionUserSchema.safeParse(body.user ?? {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid account payload.' },
        { status: 400 },
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);
    if (existing.length > 0) {
      return NextResponse.json(
        { error: 'An account with this email already exists.' },
        { status: 409 },
      );
    }

    const prefix =
      parsed.data.role === 'admin' ? 'ADM' : parsed.data.role === 'reviewer' ? 'REV' : 'INV';
    const badgeNumber =
      parsed.data.badgeNumber?.trim().toUpperCase() ||
      `${prefix}-${Math.floor(1000 + Math.random() * 9000)}`;
    const userId = crypto.randomUUID();

    await db.insert(schema.users).values({
      id: userId,
      email,
      passwordHash: hashPassword(parsed.data.password),
      displayName: parsed.data.displayName.trim(),
      role: parsed.data.role,
      badgeNumber,
    });

    if (parsed.data.role === 'investigator') {
      await db
        .insert(schema.caseEntitlements)
        .values({
          id: crypto.randomUUID(),
          userId,
          caseId: SEED_CASE_IDS.ashford,
          status: 'active',
          purchaseRef: `HOST-PROV-${badgeNumber}`,
          grantedBy: user.id,
        })
        .onConflictDoNothing();
    }

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'USER_PROVISIONED_BY_HOST',
      targetType: 'user',
      targetId: userId,
      details: { email, role: parsed.data.role, badgeNumber },
      ipAddress,
    });

    return NextResponse.json({
      ok: true,
      user: {
        id: userId,
        email,
        displayName: parsed.data.displayName.trim(),
        role: parsed.data.role,
        badgeNumber,
      },
    });
  }

  return NextResponse.json({ error: `Unsupported Master Host action: ${action}` }, { status: 400 });
}
