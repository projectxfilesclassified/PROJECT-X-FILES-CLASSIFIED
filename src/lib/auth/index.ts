import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { and, eq, gt } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { hashSecret, verifySecret } from '@/lib/security/crypto';
import { getMasterHostProtocol } from '@/lib/security/master-host';
import type { UserRole } from '@/lib/types';

export const SESSION_COOKIE_NAME = 'casefiles_session';
const DEFAULT_SESSION_TTL_HOURS = 168;

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  badgeNumber: string;
  sessionId?: string;
  isElevated?: boolean;
  elevatedUntil?: string | null;
}

export function hashPassword(password: string): string {
  return hashSecret(password);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  return verifySecret(password, storedHash);
}

export function hashSessionToken(rawToken: string): string {
  const secret =
    process.env.SESSION_SECRET?.trim() ||
    'dev-case-files-session-secret-change-in-production-9f8a7b6c';
  return crypto.createHmac('sha256', secret).update(rawToken).digest('hex');
}

export async function createAuthSession(
  userId: string,
  meta?: {
    ipAddress?: string | null;
    userAgent?: string | null;
    ttlHours?: number;
    elevatedMinutes?: number;
  },
): Promise<{ sessionId: string; rawToken: string; expiresAt: Date; elevatedUntil: Date | null }> {
  const db = await getDb();
  const sessionId = crypto.randomUUID();
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashSessionToken(rawToken);
  const ttlHours = Math.max(1, Math.min(720, meta?.ttlHours ?? DEFAULT_SESSION_TTL_HOURS));
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  const elevatedUntil =
    meta?.elevatedMinutes && meta.elevatedMinutes > 0
      ? new Date(Date.now() + meta.elevatedMinutes * 60 * 1000)
      : null;

  await db.insert(schema.authSessions).values({
    id: sessionId,
    userId,
    tokenHash,
    expiresAt,
    elevatedUntil,
    ipAddress: meta?.ipAddress ?? null,
    userAgent: meta?.userAgent ?? null,
  });

  return { sessionId, rawToken, expiresAt, elevatedUntil };
}

export async function setSessionCookie(rawToken: string, expiresAt: Date): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  const existing = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (existing) {
    const db = await getDb();
    await db
      .delete(schema.authSessions)
      .where(eq(schema.authSessions.tokenHash, hashSessionToken(existing)));
  }
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getCurrentUser(explicitToken?: string): Promise<AuthenticatedUser | null> {
  const rawToken = explicitToken ?? (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const db = await getDb();
  const tokenHash = hashSessionToken(rawToken);
  const now = new Date();

  const rows = await db
    .select({
      user: schema.users,
      session: schema.authSessions,
    })
    .from(schema.authSessions)
    .innerJoin(schema.users, eq(schema.authSessions.userId, schema.users.id))
    .where(and(eq(schema.authSessions.tokenHash, tokenHash), gt(schema.authSessions.expiresAt, now)))
    .limit(1);

  const row = rows[0];
  if (!row) return null;

  // Enforce active Master Hosting Protocols immediately on every authenticated request
  const protocol = await getMasterHostProtocol();
  const blockedSet = new Set((protocol.blockedEmails ?? []).map((e) => e.trim().toLowerCase()));
  if (blockedSet.has(row.user.email.trim().toLowerCase())) {
    return null;
  }
  if (
    row.user.role !== 'admin' &&
    (protocol.lockdownLevel === 'lockdown' || protocol.maintenanceMode)
  ) {
    return null;
  }

  const isElevated = Boolean(
    row.session.elevatedUntil && row.session.elevatedUntil.getTime() > now.getTime(),
  );

  return {
    id: row.user.id,
    email: row.user.email,
    displayName: row.user.displayName,
    role: row.user.role,
    badgeNumber: row.user.badgeNumber,
    sessionId: row.session.id,
    isElevated,
    elevatedUntil: row.session.elevatedUntil ? row.session.elevatedUntil.toISOString() : null,
  };
}

export function isAdmin(user: AuthenticatedUser | null): boolean {
  return user?.role === 'admin';
}

export function canReviewCases(user: AuthenticatedUser | null): boolean {
  return user?.role === 'admin' || user?.role === 'reviewer';
}

export async function checkCaseEntitlement(
  user: AuthenticatedUser,
  caseId: string,
): Promise<{
  allowed: boolean;
  isPreview: boolean;
  reason?: string;
  caseRecord?: typeof schema.cases.$inferSelect;
}> {
  const db = await getDb();
  const caseRows = await db
    .select()
    .from(schema.cases)
    .where(eq(schema.cases.id, caseId))
    .limit(1);

  const caseRecord = caseRows[0];
  if (!caseRecord) {
    return { allowed: false, isPreview: false, reason: 'Case not found.' };
  }

  // Administrators and reviewers can preview any case (draft, published, archived)
  if (user.role === 'admin' || user.role === 'reviewer') {
    return {
      allowed: true,
      isPreview: caseRecord.status !== 'published',
      caseRecord,
    };
  }

  if (caseRecord.status !== 'published') {
    return {
      allowed: false,
      isPreview: false,
      reason: 'Case is not currently published.',
      caseRecord,
    };
  }

  const entitlements = await db
    .select()
    .from(schema.caseEntitlements)
    .where(
      and(
        eq(schema.caseEntitlements.userId, user.id),
        eq(schema.caseEntitlements.caseId, caseId),
        eq(schema.caseEntitlements.status, 'active'),
      ),
    )
    .limit(1);

  const ent = entitlements[0];
  if (!ent) {
    return {
      allowed: false,
      isPreview: false,
      reason: 'Active purchase entitlement required for this case.',
      caseRecord,
    };
  }

  if (ent.expiresAt && ent.expiresAt.getTime() < Date.now()) {
    return {
      allowed: false,
      isPreview: false,
      reason: 'Case entitlement has expired.',
      caseRecord,
    };
  }

  return { allowed: true, isPreview: false, caseRecord };
}

export async function recordAuditLog(params: {
  actorUserId?: string | null;
  actorRole?: string;
  action: string;
  targetType: string;
  targetId: string;
  caseId?: string | null;
  details?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  const db = await getDb();
  await db.insert(schema.auditLogs).values({
    id: crypto.randomUUID(),
    actorUserId: params.actorUserId ?? null,
    actorRole: params.actorRole ?? 'system',
    action: params.action,
    targetType: params.targetType,
    targetId: params.targetId,
    caseId: params.caseId ?? null,
    details: params.details ?? {},
    ipAddress: params.ipAddress ?? null,
  });
}

export function extractRequestIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]?.trim() || null;
  return request.headers.get('x-real-ip') || null;
}
