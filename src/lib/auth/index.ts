import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { and, eq, gt } from 'drizzle-orm';
import { getDb, getDbDriver, schema } from '@/lib/db';
import { hashSecret, verifySecret } from '@/lib/security/crypto';
import { getMasterHostProtocol } from '@/lib/security/master-host';
import {
  hydratePlayerSessionFromSupabase,
  hydrateUserFromSupabase,
} from '@/lib/supabase/cloud-store';
import type { UserRole } from '@/lib/types';

export const SESSION_COOKIE_NAME = 'casefiles_session';
const DEFAULT_SESSION_TTL_HOURS = 168;

const globalForRevocations = globalThis as unknown as {
  __caseFilesRevokedSessionIds?: Set<string>;
};

function getRevokedSessionSet(): Set<string> {
  if (!globalForRevocations.__caseFilesRevokedSessionIds) {
    globalForRevocations.__caseFilesRevokedSessionIds = new Set<string>();
  }
  return globalForRevocations.__caseFilesRevokedSessionIds;
}

export function markSessionsRevoked(sessionIds: string[]): void {
  const set = getRevokedSessionSet();
  for (const sid of sessionIds) {
    if (sid) set.add(sid);
  }
}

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

interface SignedSessionPayload {
  sid: string;
  uid: string;
  role: UserRole;
  exp: number;
  elv?: number;
}

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    'dev-case-files-session-secret-change-in-production-9f8a7b6c'
  );
}

export function hashPassword(password: string): string {
  return hashSecret(password);
}

export function verifyPassword(password: string, storedHash: string): boolean {
  return verifySecret(password, storedHash);
}

export function hashSessionToken(rawToken: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(rawToken).digest('hex');
}

export function signSessionCookieToken(payload: SignedSessionPayload): string {
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const data = `pxf2.${payloadB64}`;
  const sig = crypto.createHmac('sha256', getSessionSecret()).update(data).digest('hex');
  return `${data}.${sig}`;
}

export function verifySessionCookieToken(
  rawToken: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): SignedSessionPayload | null {
  const parts = rawToken.split('.');
  if (parts.length !== 3 || parts[0] !== 'pxf2') return null;
  const [, payloadB64, sigHex] = parts;
  if (!payloadB64 || !sigHex) return null;

  const expectedHex = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`pxf2.${payloadB64}`)
    .digest('hex');

  const sigBuf = Buffer.from(sigHex, 'hex');
  const expBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8'),
    ) as SignedSessionPayload;
    if (!parsed.sid || !parsed.uid || !parsed.exp) return null;
    if (parsed.exp <= nowEpochSeconds) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function createAuthSession(
  userId: string,
  meta?: {
    role?: UserRole;
    ipAddress?: string | null;
    userAgent?: string | null;
    ttlHours?: number;
    elevatedMinutes?: number;
  },
): Promise<{ sessionId: string; rawToken: string; expiresAt: Date; elevatedUntil: Date | null }> {
  const db = await getDb();
  const sessionId = crypto.randomUUID();
  const ttlHours = Math.max(1, Math.min(720, meta?.ttlHours ?? DEFAULT_SESSION_TTL_HOURS));
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);
  const elevatedUntil =
    meta?.elevatedMinutes && meta.elevatedMinutes > 0
      ? new Date(Date.now() + meta.elevatedMinutes * 60 * 1000)
      : null;

  let role: UserRole = meta?.role ?? 'investigator';
  if (!meta?.role) {
    const uRows = await db
      .select({ role: schema.users.role })
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    if (uRows[0]) role = uRows[0].role;
  }

  const rawToken = signSessionCookieToken({
    sid: sessionId,
    uid: userId,
    role,
    exp: Math.floor(expiresAt.getTime() / 1000),
    elv: elevatedUntil ? Math.floor(elevatedUntil.getTime() / 1000) : undefined,
  });
  const tokenHash = hashSessionToken(rawToken);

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

export async function elevateCurrentAuthSession(
  user: AuthenticatedUser,
  durationMinutes = 30,
): Promise<{ elevatedUntil: Date }> {
  const db = await getDb();
  const elevatedUntil = new Date(Date.now() + durationMinutes * 60 * 1000);
  const existingCookie = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  const parsed = existingCookie ? verifySessionCookieToken(existingCookie) : null;
  const sessionId = user.sessionId ?? parsed?.sid ?? crypto.randomUUID();
  const expiresAt = parsed ? new Date(parsed.exp * 1000) : new Date(Date.now() + 12 * 3600 * 1000);

  const newToken = signSessionCookieToken({
    sid: sessionId,
    uid: user.id,
    role: user.role,
    exp: Math.floor(expiresAt.getTime() / 1000),
    elv: Math.floor(elevatedUntil.getTime() / 1000),
  });
  const newTokenHash = hashSessionToken(newToken);

  const updated = await db
    .update(schema.authSessions)
    .set({ elevatedUntil, tokenHash: newTokenHash })
    .where(eq(schema.authSessions.id, sessionId))
    .returning();

  if (updated.length === 0) {
    await db
      .insert(schema.authSessions)
      .values({
        id: sessionId,
        userId: user.id,
        tokenHash: newTokenHash,
        expiresAt,
        elevatedUntil,
      })
      .onConflictDoNothing();
  }

  await setSessionCookie(newToken, expiresAt);
  return { elevatedUntil };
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
    const parsed = verifySessionCookieToken(existing);
    if (parsed?.sid) {
      markSessionsRevoked([parsed.sid]);
    }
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
  const signedPayload = verifySessionCookieToken(rawToken, Math.floor(now.getTime() / 1000));

  if (signedPayload && getRevokedSessionSet().has(signedPayload.sid)) {
    return null;
  }

  // Primary lookup: authoritative DB session row
  const rows = await db
    .select({
      user: schema.users,
      session: schema.authSessions,
    })
    .from(schema.authSessions)
    .innerJoin(schema.users, eq(schema.authSessions.userId, schema.users.id))
    .where(and(eq(schema.authSessions.tokenHash, tokenHash), gt(schema.authSessions.expiresAt, now)))
    .limit(1);

  let matchedUser = rows[0]?.user ?? null;
  let sessionId = rows[0]?.session.id;
  let elevatedUntilDate: Date | null = rows[0]?.session.elevatedUntil ?? null;

  // Serverless multi-instance fallback for embedded PGlite:
  // When running on ephemeral /tmp PGlite without a shared hosted Postgres DATABASE_URL,
  // verify the HMAC-SHA256 signed pxf2 cookie and hydrate from the authoritative users table.
  if (!matchedUser && signedPayload && getDbDriver() === 'pglite') {
    let userRows = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, signedPayload.uid))
      .limit(1);

    if (!userRows[0]) {
      await hydrateUserFromSupabase({ userId: signedPayload.uid });
      userRows = await db
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, signedPayload.uid))
        .limit(1);
    }

    if (userRows[0]) {
      matchedUser = userRows[0];
      sessionId = signedPayload.sid;
      elevatedUntilDate = signedPayload.elv ? new Date(signedPayload.elv * 1000) : null;

      await db
        .insert(schema.authSessions)
        .values({
          id: signedPayload.sid,
          userId: matchedUser.id,
          tokenHash,
          expiresAt: new Date(signedPayload.exp * 1000),
          elevatedUntil: elevatedUntilDate,
        })
        .onConflictDoNothing();
    }
  }

  if (!matchedUser) return null;

  // Enforce active Master Hosting Protocols immediately on every authenticated request
  const protocol = await getMasterHostProtocol();
  const blockedSet = new Set((protocol.blockedEmails ?? []).map((e) => e.trim().toLowerCase()));
  if (blockedSet.has(matchedUser.email.trim().toLowerCase())) {
    return null;
  }
  if (
    matchedUser.role !== 'admin' &&
    (protocol.lockdownLevel === 'lockdown' || protocol.maintenanceMode)
  ) {
    return null;
  }

  const tokenElevatedDate = signedPayload?.elv ? new Date(signedPayload.elv * 1000) : null;
  const effectiveElevated =
    elevatedUntilDate && tokenElevatedDate
      ? elevatedUntilDate.getTime() >= tokenElevatedDate.getTime()
        ? elevatedUntilDate
        : tokenElevatedDate
      : elevatedUntilDate ?? tokenElevatedDate;

  const isElevated = Boolean(effectiveElevated && effectiveElevated.getTime() > now.getTime());

  return {
    id: matchedUser.id,
    email: matchedUser.email,
    displayName: matchedUser.displayName,
    role: matchedUser.role,
    badgeNumber: matchedUser.badgeNumber,
    sessionId,
    isElevated,
    elevatedUntil: effectiveElevated ? effectiveElevated.toISOString() : null,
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

  let entitlements = await db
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

  if (!entitlements[0] && getDbDriver() === 'pglite') {
    await hydratePlayerSessionFromSupabase(user.id, caseId);
    entitlements = await db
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
  }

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
