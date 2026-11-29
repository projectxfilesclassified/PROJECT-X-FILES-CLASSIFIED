import crypto from 'node:crypto';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { getDb, getDbDriver, schema } from '@/lib/db';
import { hashSecret, verifySecret } from '@/lib/security/crypto';
import type {
  HostLockdownLevel,
  LoginPreviewResult,
  LoginSecurityOutcome,
  MasterHostProtocolView,
  PublicHostProtocolStatus,
  SecurityGateEvaluation,
  SecurityLoginMatrixReport,
  SecurityLoginMatrixScenario,
  UserRole,
} from '@/lib/types';

export const MASTER_PROTOCOL_ID = 'master-host-default';

export function getDefaultMasterPasscode(): string {
  return process.env.MASTER_HOST_PASSCODE?.trim() || 'MASTER-X-2026';
}

export type MasterHostProtocolRecord = typeof schema.masterHostProtocols.$inferSelect;

export async function getMasterHostProtocol(): Promise<MasterHostProtocolRecord> {
  const db = await getDb();
  const existing = await db
    .select()
    .from(schema.masterHostProtocols)
    .where(eq(schema.masterHostProtocols.id, MASTER_PROTOCOL_ID))
    .limit(1);

  if (existing[0]) {
    return existing[0];
  }

  const defaultRow = {
    id: MASTER_PROTOCOL_ID,
    maintenanceMode: false,
    maintenanceMessage:
      'Scheduled forensic infrastructure maintenance in progress. Master Host access remains online.',
    lockdownLevel: 'normal' as HostLockdownLevel,
    allowSelfRegistration: true,
    allowDemoQuickLogin: true,
    enforceAdminMfaPasskey: false,
    masterKeyHash: hashSecret(getDefaultMasterPasscode()),
    maxFailedLoginAttempts: 5,
    lockoutWindowMinutes: 15,
    sessionTtlHours: 168,
    adminSessionTtlHours: 12,
    ipAllowlist: [] as string[],
    blockedEmails: [] as string[],
    securityHeadersEnforced: true,
    auditRetentionDays: 90,
    protocolVersion: 1,
  };

  await db.insert(schema.masterHostProtocols).values(defaultRow).onConflictDoNothing();

  const reloaded = await db
    .select()
    .from(schema.masterHostProtocols)
    .where(eq(schema.masterHostProtocols.id, MASTER_PROTOCOL_ID))
    .limit(1);

  return reloaded[0]!;
}

export function toPublicHostProtocolStatus(
  protocol: MasterHostProtocolRecord,
): PublicHostProtocolStatus {
  return {
    maintenanceMode: protocol.maintenanceMode,
    maintenanceMessage: protocol.maintenanceMessage,
    lockdownLevel: protocol.lockdownLevel,
    allowSelfRegistration:
      protocol.allowSelfRegistration &&
      protocol.lockdownLevel === 'normal' &&
      !protocol.maintenanceMode,
    allowDemoQuickLogin:
      protocol.allowDemoQuickLogin && protocol.lockdownLevel !== 'lockdown',
    enforceAdminMfaPasskey: protocol.enforceAdminMfaPasskey,
    protocolVersion: protocol.protocolVersion,
  };
}

export function toMasterHostProtocolView(
  protocol: MasterHostProtocolRecord,
): MasterHostProtocolView {
  return {
    id: protocol.id,
    maintenanceMode: protocol.maintenanceMode,
    maintenanceMessage: protocol.maintenanceMessage,
    lockdownLevel: protocol.lockdownLevel,
    allowSelfRegistration: protocol.allowSelfRegistration,
    allowDemoQuickLogin: protocol.allowDemoQuickLogin,
    enforceAdminMfaPasskey: protocol.enforceAdminMfaPasskey,
    maxFailedLoginAttempts: protocol.maxFailedLoginAttempts,
    lockoutWindowMinutes: protocol.lockoutWindowMinutes,
    sessionTtlHours: protocol.sessionTtlHours,
    adminSessionTtlHours: protocol.adminSessionTtlHours,
    ipAllowlist: protocol.ipAllowlist ?? [],
    blockedEmails: protocol.blockedEmails ?? [],
    securityHeadersEnforced: protocol.securityHeadersEnforced,
    auditRetentionDays: protocol.auditRetentionDays,
    protocolVersion: protocol.protocolVersion,
    updatedBy: protocol.updatedBy,
    updatedAt: protocol.updatedAt.toISOString(),
  };
}

export function isIpAllowlisted(ipAddress: string | null, allowlist: string[]): boolean {
  if (!allowlist || allowlist.length === 0) return true;
  if (!ipAddress) return false;
  const normalizedIp = ipAddress.trim().toLowerCase();
  return allowlist.some((rawEntry) => {
    const entry = rawEntry.trim().toLowerCase();
    if (!entry) return false;
    if (entry === '*') return true;
    if (entry.endsWith('*')) {
      return normalizedIp.startsWith(entry.slice(0, -1));
    }
    if (entry.endsWith('.')) {
      return normalizedIp.startsWith(entry);
    }
    return normalizedIp === entry;
  });
}

export async function recordLoginSecurityEvent(params: {
  email: string;
  userId?: string | null;
  attemptedRole?: string;
  outcome: LoginSecurityOutcome;
  ipAddress?: string | null;
  userAgent?: string | null;
  protocolSnapshot?: Record<string, unknown>;
}): Promise<void> {
  const db = await getDb();
  await db.insert(schema.loginSecurityEvents).values({
    id: crypto.randomUUID(),
    email: params.email.trim().toLowerCase(),
    userId: params.userId ?? null,
    attemptedRole: params.attemptedRole ?? 'unknown',
    outcome: params.outcome,
    ipAddress: params.ipAddress ?? null,
    userAgent: params.userAgent ?? null,
    protocolSnapshot: params.protocolSnapshot ?? {},
  });
}

export async function countRecentFailedLogins(
  email: string,
  windowMinutes: number,
): Promise<number> {
  const db = await getDb();
  const cutoff = new Date(Date.now() - Math.max(1, windowMinutes) * 60 * 1000);
  const rows = await db
    .select({ id: schema.loginSecurityEvents.id })
    .from(schema.loginSecurityEvents)
    .where(
      and(
        eq(schema.loginSecurityEvents.email, email.trim().toLowerCase()),
        gte(schema.loginSecurityEvents.createdAt, cutoff),
        inArray(schema.loginSecurityEvents.outcome, ['failed_credentials', 'blocked_mfa_required']),
      ),
    );
  return rows.length;
}

export async function clearFailedLoginsForEmail(email: string): Promise<number> {
  const db = await getDb();
  const normalized = email.trim().toLowerCase();
  const deleted = await db
    .delete(schema.loginSecurityEvents)
    .where(
      and(
        eq(schema.loginSecurityEvents.email, normalized),
        inArray(schema.loginSecurityEvents.outcome, [
          'failed_credentials',
          'blocked_mfa_required',
          'blocked_rate_limit',
        ]),
      ),
    )
    .returning();
  return deleted.length;
}

export interface EvaluateLoginInput {
  email: string;
  password: string;
  masterPasscode?: string;
  ipAddress?: string | null;
  protocol?: MasterHostProtocolRecord;
  /** Optional dry-run override for live Security Login Preview simulations */
  protocolOverrides?: Partial<{
    maintenanceMode: boolean;
    lockdownLevel: HostLockdownLevel;
    enforceAdminMfaPasskey: boolean;
    maxFailedLoginAttempts: number;
    ipAllowlist: string[];
    blockedEmails: string[];
  }>;
  simulatedRecentFailures?: number;
}

/**
 * Unified 6-Gate Master Hosting Security Login Policy Evaluator.
 * Used identically by POST /api/auth/login and POST /api/admin/host-control/preview-login
 * so every security login preview mirrors exact production enforcement.
 */
export async function evaluateLoginSecurityPolicy(
  input: EvaluateLoginInput,
): Promise<{
  result: LoginPreviewResult;
  matchedUser: typeof schema.users.$inferSelect | null;
}> {
  const baseProtocol = input.protocol ?? (await getMasterHostProtocol());
  const effective: MasterHostProtocolRecord = {
    ...baseProtocol,
    ...(input.protocolOverrides ?? {}),
  };

  const normalizedEmail = input.email.trim().toLowerCase();
  const db = await getDb();
  const userRows = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, normalizedEmail))
    .limit(1);
  const user = userRows[0] ?? null;
  const resolvedRole: UserRole | 'unknown' = user?.role ?? 'unknown';

  const gates: SecurityGateEvaluation[] = [];
  const effectiveSummary = {
    lockdownLevel: effective.lockdownLevel,
    maintenanceMode: effective.maintenanceMode,
    enforceAdminMfaPasskey: effective.enforceAdminMfaPasskey,
    maxFailedLoginAttempts: effective.maxFailedLoginAttempts,
    ipAllowlistCount: (effective.ipAllowlist ?? []).length,
    protocolVersion: effective.protocolVersion,
  };

  const makeDenied = (params: {
    httpStatus: number;
    outcome: LoginSecurityOutcome;
    error: string;
    mfaRequired?: boolean;
    retryAfterSeconds?: number;
  }) => ({
    matchedUser: user,
    result: {
      allowed: false,
      httpStatus: params.httpStatus,
      outcome: params.outcome,
      error: params.error,
      mfaRequired: params.mfaRequired,
      retryAfterSeconds: params.retryAfterSeconds,
      resolvedRole,
      destination: 'denied' as const,
      issuedSessionTtlHours: null,
      gates,
      effectiveProtocol: effectiveSummary,
    },
  });

  // GATE 1: Emergency Lockdown & Maintenance Isolation (Admins retain Master Host recovery access)
  if (effective.lockdownLevel === 'lockdown' && user?.role !== 'admin') {
    gates.push({
      gate: '1. Emergency Lockdown / Maintenance Gate',
      status: 'block',
      detail: 'Platform is in EMERGENCY LOCKDOWN. Non-administrator logins are suspended.',
    });
    return makeDenied({
      httpStatus: 503,
      outcome: 'blocked_lockdown',
      error: 'Emergency Hosting Lockdown is active. Only Master Host Administrators may sign in.',
    });
  }
  if (effective.maintenanceMode && user?.role !== 'admin') {
    gates.push({
      gate: '1. Emergency Lockdown / Maintenance Gate',
      status: 'block',
      detail: `Maintenance mode active: ${effective.maintenanceMessage}`,
    });
    return makeDenied({
      httpStatus: 503,
      outcome: 'blocked_maintenance',
      error: effective.maintenanceMessage || 'Platform is undergoing scheduled maintenance.',
    });
  }
  gates.push({
    gate: '1. Emergency Lockdown / Maintenance Gate',
    status: 'pass',
    detail:
      effective.lockdownLevel === 'lockdown' || effective.maintenanceMode
        ? 'Administrator Master Host bypass authorized during restricted mode.'
        : `Host operating in ${effective.lockdownLevel.toUpperCase()} state.`,
  });

  // GATE 2: Account Suspension / Blocklist
  const blockedSet = new Set((effective.blockedEmails ?? []).map((e) => e.trim().toLowerCase()));
  if (blockedSet.has(normalizedEmail)) {
    gates.push({
      gate: '2. Identity Suspension Blocklist',
      status: 'block',
      detail: `Identity ${normalizedEmail} is suspended by Master Host policy.`,
    });
    return makeDenied({
      httpStatus: 403,
      outcome: 'blocked_suspended',
      error: 'This account has been suspended by the Master Host Administrator.',
    });
  }
  gates.push({
    gate: '2. Identity Suspension Blocklist',
    status: 'pass',
    detail: 'Identity is in good standing.',
  });

  // GATE 3: Admin IP Allowlist Verification
  if (user?.role === 'admin' && (effective.ipAllowlist ?? []).length > 0) {
    const allowedIp = isIpAllowlisted(input.ipAddress ?? null, effective.ipAllowlist ?? []);
    if (!allowedIp) {
      gates.push({
        gate: '3. Admin IP Allowlist Policy',
        status: 'block',
        detail: `Source IP "${input.ipAddress || 'unknown'}" does not match admin allowlist (${effective.ipAllowlist.join(', ')}).`,
      });
      return makeDenied({
        httpStatus: 403,
        outcome: 'blocked_ip_policy',
        error: 'Administrator login denied: source IP address is outside the Master Host allowlist.',
      });
    }
    gates.push({
      gate: '3. Admin IP Allowlist Policy',
      status: 'pass',
      detail: `Source IP "${input.ipAddress || 'local'}" matched admin allowlist.`,
    });
  } else {
    gates.push({
      gate: '3. Admin IP Allowlist Policy',
      status: 'skip',
      detail:
        user?.role === 'admin'
          ? 'No admin IP restriction configured (open CIDR).'
          : 'Not applicable to non-admin identities.',
    });
  }

  // GATE 4: Brute-Force Rate Limiter & Lockout Window
  const recentFailures =
    typeof input.simulatedRecentFailures === 'number'
      ? input.simulatedRecentFailures
      : await countRecentFailedLogins(normalizedEmail, effective.lockoutWindowMinutes);

  if (recentFailures >= effective.maxFailedLoginAttempts) {
    const retryAfterSeconds = effective.lockoutWindowMinutes * 60;
    gates.push({
      gate: '4. Brute-Force Lockout Protection',
      status: 'block',
      detail: `${recentFailures} failed attempts reached threshold (${effective.maxFailedLoginAttempts}) within ${effective.lockoutWindowMinutes}m window.`,
    });
    return makeDenied({
      httpStatus: 429,
      outcome: 'blocked_rate_limit',
      error: `Too many failed sign-in attempts (${recentFailures}/${effective.maxFailedLoginAttempts}). Account locked for ${effective.lockoutWindowMinutes} minutes.`,
      retryAfterSeconds,
    });
  }
  gates.push({
    gate: '4. Brute-Force Lockout Protection',
    status: 'pass',
    detail: `${recentFailures}/${effective.maxFailedLoginAttempts} failed attempts in ${effective.lockoutWindowMinutes}m window.`,
  });

  // GATE 5: Timing-Safe Scrypt Credential Verification
  if (!user || !verifySecret(input.password, user.passwordHash)) {
    gates.push({
      gate: '5. Scrypt Credential Verification',
      status: 'block',
      detail: user ? 'Passphrase mismatch (timing-safe scrypt rejected).' : 'Account identifier not found.',
    });
    return makeDenied({
      httpStatus: 401,
      outcome: 'failed_credentials',
      error: 'Invalid credentials.',
    });
  }
  gates.push({
    gate: '5. Scrypt Credential Verification',
    status: 'pass',
    detail: `Verified ${user.displayName} (${user.badgeNumber}, role=${user.role}).`,
  });

  // GATE 6: Admin Master Clearance Step-Up MFA Gate
  if (user.role === 'admin' && effective.enforceAdminMfaPasskey) {
    const code = input.masterPasscode?.trim() || '';
    if (!code || !verifySecret(code, effective.masterKeyHash)) {
      gates.push({
        gate: '6. Master Host Clearance MFA Gate',
        status: 'block',
        detail: code
          ? 'Master Host Clearance Passcode invalid.'
          : 'Master Host Clearance Passcode required for Administrator login.',
      });
      return makeDenied({
        httpStatus: 403,
        outcome: 'blocked_mfa_required',
        error: 'Master Host Clearance Passcode is required for Administrator login.',
        mfaRequired: true,
      });
    }
    gates.push({
      gate: '6. Master Host Clearance MFA Gate',
      status: 'pass',
      detail: 'Master Host Clearance Passcode verified via timing-safe scrypt.',
    });
  } else {
    gates.push({
      gate: '6. Master Host Clearance MFA Gate',
      status: 'skip',
      detail:
        user.role === 'admin'
          ? 'Optional step-up mode (available inside Master Hosting Control Center).'
          : 'Not applicable to non-admin identities.',
    });
  }

  const issuedSessionTtlHours =
    user.role === 'admin' ? effective.adminSessionTtlHours : effective.sessionTtlHours;

  return {
    matchedUser: user,
    result: {
      allowed: true,
      httpStatus: 200,
      outcome: 'success',
      resolvedRole: user.role,
      destination: user.role === 'admin' ? '/admin' : '/',
      issuedSessionTtlHours,
      gates,
      effectiveProtocol: effectiveSummary,
    },
  };
}

/**
 * Executes the comprehensive 7-Scenario Security Login Preview Matrix against
 * the active Master Hosting Protocol without mutating live sessions or lockouts.
 */
export async function runSecurityLoginPreviewMatrix(params?: {
  callerIp?: string | null;
  protocol?: MasterHostProtocolRecord;
}): Promise<SecurityLoginMatrixReport> {
  const protocol = params?.protocol ?? (await getMasterHostProtocol());
  const callerIp = params?.callerIp ?? '127.0.0.1';
  const defaultMasterCode = getDefaultMasterPasscode();

  const definitions: Array<{
    id: string;
    name: string;
    category: SecurityLoginMatrixScenario['category'];
    expectedAllowed: boolean;
    expectedHttpStatus: number;
    run: () => Promise<LoginPreviewResult>;
    describe: (res: LoginPreviewResult) => string;
  }> = [
    {
      id: 'scn-admin-valid',
      name: 'Master Administrator Valid Login & Admin TTL',
      category: 'rbac',
      expectedAllowed: true,
      expectedHttpStatus: 200,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'admin@casefiles.local',
            password: 'AdminPassword123!',
            masterPasscode: defaultMasterCode,
            ipAddress: protocol.ipAllowlist[0] ?? callerIp,
            protocol,
            protocolOverrides: {
              enforceAdminMfaPasskey: false,
              blockedEmails: (protocol.blockedEmails ?? []).filter(
                (e) => e.toLowerCase() !== 'admin@casefiles.local',
              ),
            },
            simulatedRecentFailures: 0,
          })
        ).result,
      describe: (r) =>
        r.allowed
          ? `Admin authorized -> ${r.destination} (${r.issuedSessionTtlHours}h hardened session).`
          : `Blocked (${r.httpStatus}): ${r.error}`,
    },
    {
      id: 'scn-inv-valid',
      name: 'Investigator Standard Login (Non-Admin Role Isolation)',
      category: 'rbac',
      expectedAllowed: true,
      expectedHttpStatus: 200,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'detective@casefiles.local',
            password: 'DetectivePassword123!',
            ipAddress: callerIp,
            protocol,
            protocolOverrides: {
              lockdownLevel: 'normal',
              maintenanceMode: false,
              blockedEmails: (protocol.blockedEmails ?? []).filter(
                (e) => e.toLowerCase() !== 'detective@casefiles.local',
              ),
            },
            simulatedRecentFailures: 0,
          })
        ).result,
      describe: (r) =>
        r.allowed
          ? `Investigator routed strictly to ${r.destination} (${r.issuedSessionTtlHours}h TTL); /admin RBAC blocked.`
          : `Unexpected block (${r.httpStatus}): ${r.error}`,
    },
    {
      id: 'scn-bad-password',
      name: 'Invalid Credentials Rejection (Timing-Safe Scrypt)',
      category: 'auth',
      expectedAllowed: false,
      expectedHttpStatus: 401,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'detective@casefiles.local',
            password: 'WrongPassword!999',
            ipAddress: callerIp,
            protocol,
            protocolOverrides: { lockdownLevel: 'normal', maintenanceMode: false },
            simulatedRecentFailures: 0,
          })
        ).result,
      describe: (r) => `Rejected with HTTP ${r.httpStatus} (${r.outcome}).`,
    },
    {
      id: 'scn-bruteforce',
      name: `Brute-Force Lockout Gate (${protocol.maxFailedLoginAttempts} Failed Attempts)`,
      category: 'rate_limit',
      expectedAllowed: false,
      expectedHttpStatus: 429,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'detective@casefiles.local',
            password: 'DetectivePassword123!',
            ipAddress: callerIp,
            protocol,
            protocolOverrides: { lockdownLevel: 'normal', maintenanceMode: false },
            simulatedRecentFailures: protocol.maxFailedLoginAttempts,
          })
        ).result,
      describe: (r) =>
        `Triggered HTTP ${r.httpStatus} lockout (retryAfter=${r.retryAfterSeconds ?? 0}s).`,
    },
    {
      id: 'scn-admin-mfa-gate',
      name: 'Admin Step-Up Master Clearance MFA Enforcement',
      category: 'mfa',
      expectedAllowed: false,
      expectedHttpStatus: 403,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'admin@casefiles.local',
            password: 'AdminPassword123!',
            masterPasscode: '',
            ipAddress: protocol.ipAllowlist[0] ?? callerIp,
            protocol,
            protocolOverrides: { enforceAdminMfaPasskey: true },
            simulatedRecentFailures: 0,
          })
        ).result,
      describe: (r) =>
        `Missing Master Passcode denied with HTTP ${r.httpStatus} (mfaRequired=${Boolean(r.mfaRequired)}).`,
    },
    {
      id: 'scn-lockdown-isolation',
      name: 'Emergency Lockdown Non-Admin Isolation',
      category: 'lockdown',
      expectedAllowed: false,
      expectedHttpStatus: 503,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'detective@casefiles.local',
            password: 'DetectivePassword123!',
            ipAddress: callerIp,
            protocol,
            protocolOverrides: { lockdownLevel: 'lockdown' },
            simulatedRecentFailures: 0,
          })
        ).result,
      describe: (r) =>
        `Investigator blocked under Emergency Lockdown with HTTP ${r.httpStatus} (${r.outcome}).`,
    },
    {
      id: 'scn-ip-policy',
      name: 'Admin IP Allowlist Perimeter Enforcement',
      category: 'policy',
      expectedAllowed: false,
      expectedHttpStatus: 403,
      run: async () =>
        (
          await evaluateLoginSecurityPolicy({
            email: 'admin@casefiles.local',
            password: 'AdminPassword123!',
            ipAddress: '203.0.113.99',
            protocol,
            protocolOverrides: { ipAllowlist: ['10.240.0.*'] },
            simulatedRecentFailures: 0,
          })
        ).result,
      describe: (r) =>
        `Untrusted IP 203.0.113.99 blocked with HTTP ${r.httpStatus} (${r.outcome}).`,
    },
  ];

  const scenarios: SecurityLoginMatrixScenario[] = [];
  for (const def of definitions) {
    const res = await def.run();
    const passed =
      res.allowed === def.expectedAllowed && res.httpStatus === def.expectedHttpStatus;
    scenarios.push({
      id: def.id,
      name: def.name,
      category: def.category,
      expectedAllowed: def.expectedAllowed,
      expectedHttpStatus: def.expectedHttpStatus,
      actualAllowed: res.allowed,
      actualHttpStatus: res.httpStatus,
      outcome: res.outcome,
      passed,
      summary: def.describe(res),
      gates: res.gates,
    });
  }

  const passedScenarios = scenarios.filter((s) => s.passed).length;
  return {
    executedAt: new Date().toISOString(),
    protocolVersion: protocol.protocolVersion,
    totalScenarios: scenarios.length,
    passedScenarios,
    failedScenarios: scenarios.length - passedScenarios,
    allPassed: passedScenarios === scenarios.length,
    scenarios,
  };
}

export function getHostingRuntimeHealth() {
  const storageDriver =
    process.env.STORAGE_DRIVER?.trim().toLowerCase() === 'supabase' ? 'supabase' : 'local';
  const siteUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'https://projectxfiles.vercel.app');

  return {
    dbDriver: getDbDriver(),
    storageDriver,
    storageBucket: process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'casefiles-private',
    nodeVersion: process.version,
    vercelEnv: process.env.VERCEL_ENV || (process.env.NODE_ENV === 'production' ? 'production' : 'development'),
    vercelRegion: process.env.VERCEL_REGION || 'local',
    siteUrl,
    uptimeSeconds: Math.round(process.uptime()),
    envReadiness: {
      sessionSecretConfigured: Boolean(process.env.SESSION_SECRET?.trim()),
      assetSigningConfigured: Boolean(process.env.ASSET_SIGNING_SECRET?.trim()),
      supabaseUrlConfigured: Boolean(
        process.env.SUPABASE_URL?.trim() || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim(),
      ),
      supabaseSecretConfigured: Boolean(
        process.env.SUPABASE_SECRET_KEY?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
      ),
      hostedDatabaseConfigured: Boolean(process.env.DATABASE_URL?.trim()),
      canonicalSiteUrlConfigured: Boolean(process.env.NEXT_PUBLIC_SITE_URL?.trim()),
      customMasterPasscodeConfigured: Boolean(process.env.MASTER_HOST_PASSCODE?.trim()),
    },
  };
}

export async function getRecentLoginSecurityEvents(limit = 50) {
  const db = await getDb();
  return db
    .select()
    .from(schema.loginSecurityEvents)
    .orderBy(desc(schema.loginSecurityEvents.createdAt))
    .limit(limit);
}
