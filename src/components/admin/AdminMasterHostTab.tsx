'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  Server,
  KeyRound,
  Lock,
  Unlock,
  Play,
  RefreshCw,
  UserPlus,
  Ban,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Radio,
  Cpu,
  Terminal,
  LogOut,
  RotateCcw,
} from 'lucide-react';
import type {
  HostLockdownLevel,
  LoginPreviewResult,
  MasterHostProtocolView,
  SecurityLoginMatrixReport,
  UserRole,
} from '@/lib/types';

interface RuntimeHealth {
  dbDriver: 'postgres' | 'pglite';
  storageDriver: 'supabase' | 'local';
  storageBucket: string;
  nodeVersion: string;
  vercelEnv: string;
  vercelRegion: string;
  siteUrl: string;
  uptimeSeconds: number;
  envReadiness: {
    sessionSecretConfigured: boolean;
    assetSigningConfigured: boolean;
    supabaseUrlConfigured: boolean;
    supabaseSecretConfigured: boolean;
    hostedDatabaseConfigured: boolean;
    canonicalSiteUrlConfigured: boolean;
    customMasterPasscodeConfigured: boolean;
  };
}

interface ActiveAuthSessionRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: UserRole;
  badgeNumber: string;
  ipAddress: string;
  userAgent: string;
  createdAt: string;
  expiresAt: string;
  isElevated: boolean;
  elevatedUntil: string | null;
  isCurrentSession: boolean;
}

interface ManagedUserRow {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  badgeNumber: string;
  createdAt: string;
  suspended: boolean;
  activeSessionCount: number;
  recentFailedLogins: number;
  isLockedOut: boolean;
}

interface LoginEventRow {
  id: string;
  email: string;
  attemptedRole: string;
  outcome: string;
  ipAddress: string | null;
  createdAt: string;
  protocolSnapshot: Record<string, unknown>;
}

interface HostControlPayload {
  protocol: MasterHostProtocolView;
  runtimeHealth: RuntimeHealth;
  authSessions: ActiveAuthSessionRow[];
  users: ManagedUserRow[];
  loginEvents: LoginEventRow[];
  caller: {
    userId: string;
    email: string;
    sessionId: string | null;
    ipAddress: string;
    isElevated: boolean;
    elevatedUntil: string | null;
  };
}

export default function AdminMasterHostTab({
  onProtocolChanged,
}: {
  onProtocolChanged?: (protocol: MasterHostProtocolView, isElevated: boolean) => void;
}) {
  const [data, setData] = useState<HostControlPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const onProtocolChangedRef = useRef(onProtocolChanged);
  useEffect(() => {
    onProtocolChangedRef.current = onProtocolChanged;
  }, [onProtocolChanged]);

  // Editable Protocol State
  const [form, setForm] = useState({
    maintenanceMode: false,
    maintenanceMessage: '',
    lockdownLevel: 'normal' as HostLockdownLevel,
    allowSelfRegistration: true,
    allowDemoQuickLogin: true,
    enforceAdminMfaPasskey: false,
    maxFailedLoginAttempts: 5,
    lockoutWindowMinutes: 15,
    sessionTtlHours: 168,
    adminSessionTtlHours: 12,
    ipAllowlistText: '',
    securityHeadersEnforced: true,
    auditRetentionDays: 90,
  });

  // Master Clearance Elevation + Rotation
  const [elevateCode, setElevateCode] = useState('');
  const [rotateCurrent, setRotateCurrent] = useState('');
  const [rotateNext, setRotateNext] = useState('');

  // Security Login Preview Console State
  const [previewEmail, setPreviewEmail] = useState('admin@casefiles.local');
  const [previewPassword, setPreviewPassword] = useState('AdminPassword123!');
  const [previewMasterCode, setPreviewMasterCode] = useState('MASTER-X-2026');
  const [previewIp, setPreviewIp] = useState('127.0.0.1');
  const [previewFailures, setPreviewFailures] = useState(0);
  const [previewModeOverride, setPreviewModeOverride] = useState<
    'active' | 'lockdown' | 'maintenance' | 'mfa' | 'ip_block'
  >('active');
  const [singlePreview, setSinglePreview] = useState<LoginPreviewResult | null>(null);
  const [matrixReport, setMatrixReport] = useState<SecurityLoginMatrixReport | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  // Provision User Form
  const [newUser, setNewUser] = useState({
    displayName: '',
    email: '',
    password: '',
    role: 'investigator' as UserRole,
    badgeNumber: '',
  });

  const loadHostControl = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setLoadError('');
    try {
      const res = await fetch('/api/admin/host-control', { cache: 'no-store' });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        setLoadError(
          errJson.error || `Master Host control plane responded with HTTP ${res.status}.`,
        );
        return;
      }
      const payload: HostControlPayload = await res.json();
      setData(payload);
      setPreviewIp((prev) => (prev === '127.0.0.1' ? payload.caller.ipAddress : prev));
      setForm({
        maintenanceMode: payload.protocol.maintenanceMode,
        maintenanceMessage: payload.protocol.maintenanceMessage,
        lockdownLevel: payload.protocol.lockdownLevel,
        allowSelfRegistration: payload.protocol.allowSelfRegistration,
        allowDemoQuickLogin: payload.protocol.allowDemoQuickLogin,
        enforceAdminMfaPasskey: payload.protocol.enforceAdminMfaPasskey,
        maxFailedLoginAttempts: payload.protocol.maxFailedLoginAttempts,
        lockoutWindowMinutes: payload.protocol.lockoutWindowMinutes,
        sessionTtlHours: payload.protocol.sessionTtlHours,
        adminSessionTtlHours: payload.protocol.adminSessionTtlHours,
        ipAllowlistText: (payload.protocol.ipAllowlist ?? []).join(', '),
        securityHeadersEnforced: payload.protocol.securityHeadersEnforced,
        auditRetentionDays: payload.protocol.auditRetentionDays,
      });
      onProtocolChangedRef.current?.(payload.protocol, payload.caller.isElevated);
    } catch {
      setLoadError('Network error while loading Master Hosting Control Plane.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHostControl();
  }, [loadHostControl]);

  async function postControlAction(payload: Record<string, unknown>, okMessage: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/host-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ kind: 'err', text: json.error || 'Master Host operation rejected.' });
        return false;
      }
      setFeedback({ kind: 'ok', text: okMessage });
      await loadHostControl({ silent: true });
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveProtocol(e: React.FormEvent) {
    e.preventDefault();
    const ipAllowlist = form.ipAllowlistText
      .split(/[,\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    await postControlAction(
      {
        action: 'update_protocol',
        protocol: {
          maintenanceMode: form.maintenanceMode,
          maintenanceMessage: form.maintenanceMessage,
          lockdownLevel: form.lockdownLevel,
          allowSelfRegistration: form.allowSelfRegistration,
          allowDemoQuickLogin: form.allowDemoQuickLogin,
          enforceAdminMfaPasskey: form.enforceAdminMfaPasskey,
          maxFailedLoginAttempts: Number(form.maxFailedLoginAttempts),
          lockoutWindowMinutes: Number(form.lockoutWindowMinutes),
          sessionTtlHours: Number(form.sessionTtlHours),
          adminSessionTtlHours: Number(form.adminSessionTtlHours),
          ipAllowlist,
          securityHeadersEnforced: form.securityHeadersEnforced,
          auditRetentionDays: Number(form.auditRetentionDays),
        },
      },
      'Master Hosting Protocol updated, version incremented, and audit-logged.',
    );
  }

  async function handleElevate(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postControlAction(
      { action: 'elevate_master_session', masterPasscode: elevateCode },
      'Master Host Clearance elevated for 30 minutes on this active session.',
    );
    if (ok) setElevateCode('');
  }

  async function handleRotatePasscode(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postControlAction(
      {
        action: 'rotate_master_passcode',
        currentPasscode: rotateCurrent,
        newPasscode: rotateNext,
      },
      'Master Host Clearance Passcode rotated cleanly via timing-safe scrypt.',
    );
    if (ok) {
      setRotateCurrent('');
      setRotateNext('');
    }
  }

  async function handleProvisionUser(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postControlAction(
      { action: 'provision_user', user: newUser },
      `Provisioned ${newUser.role.toUpperCase()} account for ${newUser.email}.`,
    );
    if (ok) {
      setNewUser({
        displayName: '',
        email: '',
        password: '',
        role: 'investigator',
        badgeNumber: '',
      });
    }
  }

  async function handleRunSinglePreview(e: React.FormEvent) {
    e.preventDefault();
    setPreviewBusy(true);
    setFeedback(null);
    try {
      const protocolOverrides =
        previewModeOverride === 'lockdown'
          ? { lockdownLevel: 'lockdown' as const }
          : previewModeOverride === 'maintenance'
            ? { maintenanceMode: true }
            : previewModeOverride === 'mfa'
              ? { enforceAdminMfaPasskey: true }
              : previewModeOverride === 'ip_block'
                ? { ipAllowlist: ['10.240.0.*'] }
                : undefined;

      const res = await fetch('/api/admin/host-control/preview-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'single',
          email: previewEmail,
          password: previewPassword,
          masterPasscode: previewMasterCode,
          simulatedIp: previewIp,
          simulatedRecentFailures: Number(previewFailures),
          protocolOverrides,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ kind: 'err', text: json.error || 'Preview simulation failed.' });
        return;
      }
      setSinglePreview(json.preview);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function handleRunMatrixPreview() {
    setPreviewBusy(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/host-control/preview-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'matrix' }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ kind: 'err', text: json.error || 'Security matrix check failed.' });
        return;
      }
      setMatrixReport(json.report);
      await loadHostControl({ silent: true });
    } finally {
      setPreviewBusy(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="py-16 text-center font-mono text-xs text-[#67e8f9] tracking-widest">
        INITIALIZING MASTER HOSTING CONTROL PLANE...
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="rounded-xl border border-[#dc2626]/60 bg-[#170b0e]/90 p-6 text-center space-y-3">
        <div className="font-mono text-xs uppercase tracking-wider text-[#fca5a5]">
          {loadError}
        </div>
        <button
          type="button"
          onClick={() => void loadHostControl()}
          className="inline-flex items-center gap-1.5 rounded bg-[#9e1b24] hover:bg-[#b8202b] px-4 py-2 font-mono text-xs font-semibold text-white cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> RETRY CONNECTION
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { protocol, runtimeHealth, authSessions, users, loginEvents, caller } = data;

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 font-mono text-xs flex items-center justify-between gap-3 ${
            feedback.kind === 'ok'
              ? 'border-[#2e7d5b] bg-[#2e7d5b]/15 text-[#86efac]'
              : 'border-[#dc2626] bg-[#9e1b24]/20 text-[#fca5a5]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-75 hover:opacity-100 cursor-pointer"
          >
            ×
          </button>
        </div>
      )}

      {/* 1. MASTER HOST COMMAND HEADER & EMERGENCY KILL-SWITCH */}
      <div className="cyborg-panel rounded-xl p-5 border-[#22d3ee]/35 relative overflow-hidden space-y-5">
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#22d3ee] via-[#dc2626] to-[#e3a74c]" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] text-[#22d3ee] uppercase">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              MASTER HOSTING CONTROL MECHANISM // PROTOCOL v{protocol.protocolVersion}
            </div>
            <h2 className="text-xl font-semibold text-white mt-1">
              Master Hosting Protocols &amp; Security Login Command Plane
            </h2>
            <p className="text-xs text-[#9aa5b8] mt-1">
              Real-time server-enforced perimeter controls, emergency kill-switches, session
              revocation, RBAC governance, and live security login preview diagnostics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span
              className={`px-2.5 py-1 rounded border uppercase font-semibold ${
                protocol.lockdownLevel === 'lockdown'
                  ? 'border-[#dc2626] bg-[#9e1b24]/30 text-[#fca5a5]'
                  : protocol.lockdownLevel === 'elevated'
                    ? 'border-[#e3a74c] bg-[#c88a2e]/20 text-[#fcd34d]'
                    : 'border-[#2e7d5b] bg-[#2e7d5b]/20 text-[#86efac]'
              }`}
            >
              DEFENSE: {protocol.lockdownLevel}
            </span>
            <span
              className={`px-2.5 py-1 rounded border uppercase ${
                caller.isElevated
                  ? 'border-[#22d3ee] bg-[#22d3ee]/15 text-[#67e8f9]'
                  : 'border-[#31405c] bg-[#101624] text-[#9aa5b8]'
              }`}
            >
              {caller.isElevated ? 'CLEARANCE: ELEVATED' : 'CLEARANCE: STANDARD ADMIN'}
            </span>
            <button
              type="button"
              onClick={() => void loadHostControl()}
              className="inline-flex items-center gap-1.5 rounded border border-[#2a384f] bg-[#0e1420] hover:border-[#22d3ee] px-2.5 py-1 text-[#cbd5e1] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> REFRESH
            </button>
          </div>
        </div>

        {/* Step-up Master Elevation + Emergency Kill-Switch Row */}
        <div className="grid lg:grid-cols-12 gap-4 pt-4 border-t border-[#1e2a3d]">
          <form
            onSubmit={handleElevate}
            className="lg:col-span-6 rounded-lg border border-[#22324a] bg-[#090e17]/90 p-4 flex flex-col sm:flex-row sm:items-end gap-3"
          >
            <div className="flex-1">
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[#67e8f9] mb-1">
                Master Host Step-Up Elevation Passcode
              </label>
              <input
                type="password"
                required
                value={elevateCode}
                onChange={(e) => setElevateCode(e.target.value)}
                placeholder="Default seed: MASTER-X-2026"
                className="w-full rounded border border-[#2c3b54] bg-[#050810] px-3 py-1.5 font-mono text-xs text-white focus:border-[#22d3ee] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center justify-center gap-1.5 rounded bg-[#0e7490] hover:bg-[#0891b2] px-3.5 py-2 font-mono text-xs font-semibold text-white cursor-pointer shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {caller.isElevated ? 'RE-ELEVATE 30M' : 'ELEVATE SESSION'}
            </button>
          </form>

          <div className="lg:col-span-6 rounded-lg border border-[#9e1b24]/60 bg-[#170b0e]/85 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-wider text-[#fca5a5] font-semibold flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[#dc2626]" />
                EMERGENCY MASTER KILL-SWITCH
              </div>
              <p className="text-[11px] text-[#b49ea2] mt-0.5">
                Immediately revoke all non-admin login sessions across the entire host.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void postControlAction(
                    { action: 'panic_revoke_non_admin_sessions', activateLockdown: false },
                    'Terminated all active non-admin sessions.',
                  )
                }
                className="rounded border border-[#dc2626]/70 bg-[#9e1b24]/25 hover:bg-[#9e1b24]/45 px-3 py-1.5 font-mono text-[11px] font-semibold text-[#fca5a5] cursor-pointer"
              >
                REVOKE NON-ADMIN
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void postControlAction(
                    { action: 'panic_revoke_non_admin_sessions', activateLockdown: true },
                    'EMERGENCY LOCKDOWN ENGAGED and all non-admin sessions terminated.',
                  )
                }
                className="rounded bg-[#dc2626] hover:bg-[#ef4444] px-3 py-1.5 font-mono text-[11px] font-bold text-white cursor-pointer"
              >
                ENGAGE LOCKDOWN
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. HOSTING INFRASTRUCTURE & RUNTIME TELEMETRY */}
      <div className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#22d3ee] font-semibold flex items-center gap-2">
            <Server className="w-4 h-4" />
            HOSTING RUNTIME TELEMETRY &amp; SECRET READINESS
          </h3>
          <span className="font-mono text-[10px] text-[#7f8ca1]">
            CALLER IP: <strong className="text-[#e8ecf2]">{caller.ipAddress}</strong>
          </span>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3">
            <div className="text-[10px] text-[#72829b]">DATABASE ENGINE</div>
            <div className="text-sm font-semibold text-white mt-1 uppercase">
              {runtimeHealth.dbDriver}
            </div>
            <div className="text-[10px] text-[#67e8f9] mt-0.5">
              {runtimeHealth.envReadiness.hostedDatabaseConfigured
                ? 'Hosted PostgreSQL URI active'
                : 'Embedded PGlite fallback'}
            </div>
          </div>

          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3">
            <div className="text-[10px] text-[#72829b]">PRIVATE ASSET VAULT</div>
            <div className="text-sm font-semibold text-white mt-1 uppercase">
              {runtimeHealth.storageDriver}
            </div>
            <div className="text-[10px] text-[#e3a74c] mt-0.5 truncate">
              Bucket: {runtimeHealth.storageBucket}
            </div>
          </div>

          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3">
            <div className="text-[10px] text-[#72829b]">HOSTING NODE / REGION</div>
            <div className="text-sm font-semibold text-white mt-1 uppercase">
              {runtimeHealth.vercelEnv} · {runtimeHealth.vercelRegion}
            </div>
            <div className="text-[10px] text-[#9aa5b8] mt-0.5">
              Node {runtimeHealth.nodeVersion} · Up {runtimeHealth.uptimeSeconds}s
            </div>
          </div>

          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3">
            <div className="text-[10px] text-[#72829b]">CANONICAL ORIGIN</div>
            <div className="text-xs font-semibold text-[#6ee7b7] mt-1 truncate">
              {runtimeHealth.siteUrl}
            </div>
            <div className="text-[10px] text-[#9aa5b8] mt-0.5">
              HTTP Security Headers: {protocol.securityHeadersEnforced ? 'ENFORCED' : 'STANDARD'}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-2">
          {(
            [
              ['SESSION_SECRET', runtimeHealth.envReadiness.sessionSecretConfigured],
              ['ASSET_SIGNING_SECRET', runtimeHealth.envReadiness.assetSigningConfigured],
              ['SUPABASE_URL', runtimeHealth.envReadiness.supabaseUrlConfigured],
              ['SUPABASE_SECRET_KEY', runtimeHealth.envReadiness.supabaseSecretConfigured],
              ['NEXT_PUBLIC_SITE_URL', runtimeHealth.envReadiness.canonicalSiteUrlConfigured],
              ['HOSTED DATABASE_URL', runtimeHealth.envReadiness.hostedDatabaseConfigured],
              ['CUSTOM MASTER PASSCODE', runtimeHealth.envReadiness.customMasterPasscodeConfigured],
            ] as const
          ).map(([label, ok]) => (
            <span
              key={label}
              className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[10px] ${
                ok
                  ? 'border-[#2e7d5b]/60 bg-[#2e7d5b]/15 text-[#86efac]'
                  : 'border-[#c88a2e]/50 bg-[#c88a2e]/10 text-[#e3a74c]'
              }`}
            >
              {ok ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
              {label}: {ok ? 'CONFIGURED' : 'DEFAULT/FALLBACK'}
            </span>
          ))}
        </div>
      </div>

      {/* 3. LIVE SECURITY LOGIN PREVIEW & 7-SCENARIO VERIFICATION CONSOLE */}
      <div className="rounded-xl border border-[#22d3ee]/45 bg-[#0a101a]/95 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#67e8f9] flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5" />
              LIVE SECURITY LOGIN PREVIEW &amp; POLICY VERIFIER
            </div>
            <h3 className="text-lg font-semibold text-white mt-0.5">
              Test &amp; Preview Security Logins Against Active Master Protocols
            </h3>
          </div>

          <button
            type="button"
            disabled={previewBusy}
            onClick={() => void handleRunMatrixPreview()}
            className="inline-flex items-center gap-2 rounded bg-[#22d3ee] hover:bg-[#38bdf8] text-[#050810] px-4 py-2 font-mono text-xs font-bold uppercase tracking-wider cursor-pointer transition"
          >
            <Play className="w-3.5 h-3.5" />
            {previewBusy ? 'RUNNING DIAGNOSTICS...' : 'RUN 7-SCENARIO LOGIN MATRIX'}
          </button>
        </div>

        <div className="grid xl:grid-cols-12 gap-5">
          {/* Custom Interactive Single Login Preview */}
          <div className="xl:col-span-6 rounded-lg border border-[#22324c] bg-[#070b12] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs font-semibold text-[#e3a74c]">
                CUSTOM LOGIN SIMULATION (ZERO-IMPACT DRY RUN)
              </span>
              <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewEmail('admin@casefiles.local');
                    setPreviewPassword('AdminPassword123!');
                    setPreviewMasterCode('MASTER-X-2026');
                    setPreviewFailures(0);
                    setPreviewModeOverride('active');
                  }}
                  className="rounded border border-[#2a384f] px-2 py-0.5 text-[#67e8f9] hover:border-[#22d3ee] cursor-pointer"
                >
                  Admin OK
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewEmail('detective@casefiles.local');
                    setPreviewPassword('DetectivePassword123!');
                    setPreviewMasterCode('');
                    setPreviewFailures(0);
                    setPreviewModeOverride('lockdown');
                  }}
                  className="rounded border border-[#2a384f] px-2 py-0.5 text-[#fca5a5] hover:border-[#dc2626] cursor-pointer"
                >
                  Lockdown Test
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewEmail('admin@casefiles.local');
                    setPreviewPassword('AdminPassword123!');
                    setPreviewMasterCode('');
                    setPreviewFailures(0);
                    setPreviewModeOverride('mfa');
                  }}
                  className="rounded border border-[#2a384f] px-2 py-0.5 text-[#e3a74c] hover:border-[#e3a74c] cursor-pointer"
                >
                  MFA Gate Test
                </button>
              </div>
            </div>

            <form onSubmit={handleRunSinglePreview} className="grid sm:grid-cols-2 gap-3 font-mono text-xs">
              <div>
                <label className="block text-[10px] text-[#8b98ae] mb-1">TEST EMAIL</label>
                <input
                  type="email"
                  required
                  value={previewEmail}
                  onChange={(e) => setPreviewEmail(e.target.value)}
                  className="w-full rounded border border-[#2a384f] bg-[#0b1019] px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#8b98ae] mb-1">TEST PASSWORD</label>
                <input
                  type="text"
                  value={previewPassword}
                  onChange={(e) => setPreviewPassword(e.target.value)}
                  className="w-full rounded border border-[#2a384f] bg-[#0b1019] px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#8b98ae] mb-1">MASTER CLEARANCE CODE</label>
                <input
                  type="text"
                  value={previewMasterCode}
                  onChange={(e) => setPreviewMasterCode(e.target.value)}
                  placeholder="(optional)"
                  className="w-full rounded border border-[#2a384f] bg-[#0b1019] px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#8b98ae] mb-1">SIMULATED SOURCE IP</label>
                <input
                  type="text"
                  value={previewIp}
                  onChange={(e) => setPreviewIp(e.target.value)}
                  className="w-full rounded border border-[#2a384f] bg-[#0b1019] px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#8b98ae] mb-1">SIMULATED PRIOR FAILURES</label>
                <input
                  type="number"
                  min={0}
                  max={25}
                  value={previewFailures}
                  onChange={(e) => setPreviewFailures(Number(e.target.value))}
                  className="w-full rounded border border-[#2a384f] bg-[#0b1019] px-2.5 py-1.5 text-white"
                />
              </div>
              <div>
                <label className="block text-[10px] text-[#8b98ae] mb-1">PROTOCOL OVERRIDE</label>
                <select
                  value={previewModeOverride}
                  onChange={(e) =>
                    setPreviewModeOverride(
                      e.target.value as 'active' | 'lockdown' | 'maintenance' | 'mfa' | 'ip_block',
                    )
                  }
                  className="w-full rounded border border-[#2a384f] bg-[#0b1019] px-2.5 py-1.5 text-white"
                >
                  <option value="active">Use Active Master Protocol</option>
                  <option value="lockdown">Simulate Emergency Lockdown</option>
                  <option value="maintenance">Simulate Maintenance Mode</option>
                  <option value="mfa">Simulate Admin MFA Required</option>
                  <option value="ip_block">Simulate IP Allowlist Restriction</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={previewBusy}
                  className="w-full rounded bg-[#9e1b24] hover:bg-[#b8202b] py-2 font-mono text-xs font-bold uppercase tracking-wider text-white cursor-pointer"
                >
                  PREVIEW SECURITY LOGIN PIPELINE
                </button>
              </div>
            </form>

            {singlePreview && (
              <div className="rounded-lg border border-[#243248] bg-[#0c121d] p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 font-bold ${
                      singlePreview.allowed ? 'text-[#86efac]' : 'text-[#fca5a5]'
                    }`}
                  >
                    {singlePreview.allowed ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <XCircle className="w-4 h-4" />
                    )}
                    {singlePreview.allowed ? 'LOGIN AUTHORIZED' : 'LOGIN BLOCKED'} (HTTP{' '}
                    {singlePreview.httpStatus})
                  </span>
                  <span className="text-[10px] text-[#67e8f9]">
                    ROLE: {singlePreview.resolvedRole.toUpperCase()} → {singlePreview.destination}
                    {singlePreview.issuedSessionTtlHours
                      ? ` (${singlePreview.issuedSessionTtlHours}h TTL)`
                      : ''}
                  </span>
                </div>

                {singlePreview.error && (
                  <div className="text-xs text-[#fca5a5] bg-[#9e1b24]/15 border border-[#dc2626]/40 rounded px-2.5 py-1.5">
                    {singlePreview.error}
                  </div>
                )}

                <div className="space-y-1.5 font-mono text-[11px]">
                  {singlePreview.gates.map((g) => (
                    <div
                      key={g.gate}
                      className="flex items-start justify-between gap-2 rounded bg-[#070b12] px-2.5 py-1.5 border border-[#1a2436]"
                    >
                      <div>
                        <div className="text-[#e8ecf2] font-semibold">{g.gate}</div>
                        <div className="text-[10px] text-[#8c9bb3]">{g.detail}</div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] uppercase shrink-0 ${
                          g.status === 'pass'
                            ? 'bg-[#2e7d5b]/25 text-[#86efac]'
                            : g.status === 'block'
                              ? 'bg-[#9e1b24]/30 text-[#fca5a5]'
                              : 'bg-[#223047] text-[#94a3b8]'
                        }`}
                      >
                        {g.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 7-Scenario Security Login Preview Matrix Results */}
          <div className="xl:col-span-6 rounded-lg border border-[#22324c] bg-[#070b12] p-4 space-y-3">
            <div className="flex items-center justify-between font-mono text-xs">
              <span className="font-semibold text-[#67e8f9]">
                7-SCENARIO SECURITY LOGIN COMPLIANCE MATRIX
              </span>
              {matrixReport && (
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    matrixReport.allPassed
                      ? 'bg-[#2e7d5b]/25 text-[#86efac]'
                      : 'bg-[#9e1b24]/30 text-[#fca5a5]'
                  }`}
                >
                  {matrixReport.passedScenarios}/{matrixReport.totalScenarios} PASSED
                </span>
              )}
            </div>

            {!matrixReport ? (
              <div className="py-12 text-center space-y-2 border border-dashed border-[#22324c] rounded-lg px-4">
                <ShieldCheck className="w-8 h-8 text-[#22d3ee] mx-auto opacity-80" />
                <div className="font-mono text-xs text-[#cbd5e1]">
                  Click &ldquo;RUN 7-SCENARIO LOGIN MATRIX&rdquo; to verify RBAC, Scrypt Auth,
                  Brute-Force Lockout, Admin MFA, Emergency Lockdown, and IP Allowlist controls live.
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
                {matrixReport.scenarios.map((s) => (
                  <div
                    key={s.id}
                    className={`rounded-lg border p-3 space-y-1 ${
                      s.passed
                        ? 'border-[#2e7d5b]/50 bg-[#0b1713]/70'
                        : 'border-[#dc2626]/60 bg-[#1a0c0f]/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-xs">
                      <span className="font-semibold text-white flex items-center gap-1.5">
                        {s.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac] shrink-0" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5 text-[#fca5a5] shrink-0" />
                        )}
                        {s.name}
                      </span>
                      <span className="text-[10px] text-[#9aa5b8] shrink-0">
                        HTTP {s.actualHttpStatus}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#a7b6cc]">{s.summary}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 4. MASTER HOSTING PROTOCOL CONFIGURATION FORM + PASSCODE ROTATION */}
      <div className="grid xl:grid-cols-12 gap-5">
        <form
          onSubmit={handleSaveProtocol}
          className="xl:col-span-8 rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#e3a74c] font-semibold flex items-center gap-2">
              <Cpu className="w-4 h-4" />
              MASTER HOSTING PROTOCOL RULESET (v{protocol.protocolVersion})
            </h3>
            <span className="font-mono text-[10px] text-[#7f8ca1]">
              UPDATED {new Date(protocol.updatedAt).toLocaleString()}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 font-mono text-xs">
            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">DEFENSE LOCKDOWN LEVEL</label>
              <select
                value={form.lockdownLevel}
                onChange={(e) =>
                  setForm((f) => ({ ...f, lockdownLevel: e.target.value as HostLockdownLevel }))
                }
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white"
              >
                <option value="normal">NORMAL — Full Commercial Operation</option>
                <option value="elevated">ELEVATED — Freeze Self-Registration</option>
                <option value="lockdown">LOCKDOWN — Master Host Admin Only</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">
                MAINTENANCE MODE BANNER MESSAGE
              </label>
              <input
                type="text"
                value={form.maintenanceMessage}
                onChange={(e) => setForm((f) => ({ ...f, maintenanceMessage: e.target.value }))}
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white font-sans text-xs"
              />
            </div>
          </div>

          {/* Protocol Switches */}
          <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
            {(
              [
                ['maintenanceMode', 'Enable Maintenance Mode (Blocks Non-Admin Access)'],
                ['allowSelfRegistration', 'Allow Public Investigator Badge Registration'],
                ['allowDemoQuickLogin', 'Show Public Instant Demo Quick-Login Buttons'],
                ['enforceAdminMfaPasskey', 'Require Master Passcode (MFA) on Admin Login'],
                ['securityHeadersEnforced', 'Enforce Strict HTTP Security Headers'],
              ] as const
            ).map(([key, label]) => (
              <label
                key={key}
                className="flex items-center gap-2.5 rounded-lg border border-[#202c40] bg-[#080c14] px-3 py-2.5 cursor-pointer hover:border-[#22d3ee]/50"
              >
                <input
                  type="checkbox"
                  checked={form[key]}
                  onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))}
                  className="accent-[#22d3ee] w-4 h-4"
                />
                <span className="text-[#dce4f0]">{label}</span>
              </label>
            ))}
          </div>

          {/* Numeric Security Bounds */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-xs">
            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">MAX FAILURES</label>
              <input
                type="number"
                min={2}
                max={25}
                value={form.maxFailedLoginAttempts}
                onChange={(e) =>
                  setForm((f) => ({ ...f, maxFailedLoginAttempts: Number(e.target.value) }))
                }
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">LOCKOUT (MIN)</label>
              <input
                type="number"
                min={1}
                max={1440}
                value={form.lockoutWindowMinutes}
                onChange={(e) =>
                  setForm((f) => ({ ...f, lockoutWindowMinutes: Number(e.target.value) }))
                }
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">USER TTL (HR)</label>
              <input
                type="number"
                min={1}
                max={720}
                value={form.sessionTtlHours}
                onChange={(e) => setForm((f) => ({ ...f, sessionTtlHours: Number(e.target.value) }))}
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">ADMIN TTL (HR)</label>
              <input
                type="number"
                min={1}
                max={72}
                value={form.adminSessionTtlHours}
                onChange={(e) =>
                  setForm((f) => ({ ...f, adminSessionTtlHours: Number(e.target.value) }))
                }
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#8b98ae] mb-1">AUDIT DAYS</label>
              <input
                type="number"
                min={7}
                max={3650}
                value={form.auditRetentionDays}
                onChange={(e) =>
                  setForm((f) => ({ ...f, auditRetentionDays: Number(e.target.value) }))
                }
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              />
            </div>
          </div>

          {/* Admin IP Allowlist */}
          <div className="space-y-1.5 font-mono text-xs">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[10px] text-[#8b98ae] uppercase">
                ADMIN IP ALLOWLIST (COMMA-SEPARATED; BLANK = ANY IP; SUPPORTS PREFIXES LIKE 10.0.*)
              </label>
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    ipAllowlistText: f.ipAllowlistText
                      ? `${f.ipAllowlistText}, ${caller.ipAddress}`
                      : caller.ipAddress,
                  }))
                }
                className="text-[10px] text-[#22d3ee] hover:underline cursor-pointer"
              >
                + INSERT MY IP ({caller.ipAddress})
              </button>
            </div>
            <input
              type="text"
              value={form.ipAllowlistText}
              onChange={(e) => setForm((f) => ({ ...f, ipAllowlistText: e.target.value }))}
              placeholder="Leave empty for global admin access, or e.g. 127.0.0.1, 10.240.*"
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-2 rounded bg-[#2e7d5b] hover:bg-[#38946c] px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-white cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            SAVE MASTER HOSTING PROTOCOL
          </button>
        </form>

        {/* Rotate Master Passcode + Quick Provision Account */}
        <div className="xl:col-span-4 space-y-5">
          <form
            onSubmit={handleRotatePasscode}
            className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-3 font-mono text-xs"
          >
            <div className="text-[#e3a74c] font-semibold uppercase tracking-wider flex items-center gap-2">
              <Lock className="w-4 h-4" /> ROTATE MASTER PASSCODE
            </div>
            <input
              type="password"
              required
              value={rotateCurrent}
              onChange={(e) => setRotateCurrent(e.target.value)}
              placeholder="Current Master Passcode"
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white"
            />
            <input
              type="password"
              required
              minLength={10}
              value={rotateNext}
              onChange={(e) => setRotateNext(e.target.value)}
              placeholder="New Passcode (min 10 chars)"
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded border border-[#c88a2e]/70 bg-[#c88a2e]/20 hover:bg-[#c88a2e]/35 py-2 font-bold text-[#e3a74c] cursor-pointer"
            >
              ROTATE CRYPTOGRAPHIC KEY
            </button>
          </form>

          <form
            onSubmit={handleProvisionUser}
            className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-3 font-mono text-xs"
          >
            <div className="text-[#67e8f9] font-semibold uppercase tracking-wider flex items-center gap-2">
              <UserPlus className="w-4 h-4" /> PROVISION IDENTITY
            </div>
            <input
              type="text"
              required
              value={newUser.displayName}
              onChange={(e) => setNewUser((u) => ({ ...u, displayName: e.target.value }))}
              placeholder="Full Name (e.g. Insp. Maya Chen)"
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-1.5 text-white font-sans"
            />
            <input
              type="email"
              required
              value={newUser.email}
              onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))}
              placeholder="Email Identifier"
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-1.5 text-white"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="password"
                required
                minLength={8}
                value={newUser.password}
                onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
                placeholder="Password (8+)"
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser((u) => ({ ...u, role: e.target.value as UserRole }))}
                className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-white"
              >
                <option value="investigator">Investigator</option>
                <option value="reviewer">Reviewer</option>
                <option value="admin">Master Admin</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded bg-[#0e7490] hover:bg-[#0891b2] py-2 font-bold text-white cursor-pointer"
            >
              ISSUE IDENTITY BADGE
            </button>
          </form>
        </div>
      </div>

      {/* 5. ACTIVE AUTH SESSIONS & IDENTITY RBAC GOVERNANCE */}
      <div className="grid xl:grid-cols-12 gap-5">
        <div className="xl:col-span-6 rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-3">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#67e8f9] font-semibold">
            LIVE AUTHENTICATED SESSIONS ({authSessions.length})
          </h3>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {authSessions.map((s) => (
              <div
                key={s.id}
                className="rounded-lg border border-[#1f2b3f] bg-[#080c14] p-3 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium text-white">
                    <span className="truncate">{s.userName}</span>
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#182234] text-[#67e8f9] uppercase">
                      {s.userRole}
                    </span>
                    {s.isElevated && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#c88a2e]/20 text-[#e3a74c]">
                        ELEVATED
                      </span>
                    )}
                    {s.isCurrentSession && (
                      <span className="font-mono text-[10px] text-[#86efac]">(THIS)</span>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-[#7f8ca1] mt-0.5 truncate">
                    {s.userEmail} · IP {s.ipAddress} · Exp {new Date(s.expiresAt).toLocaleString()}
                  </div>
                </div>

                {!s.isCurrentSession && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void postControlAction(
                        { action: 'revoke_auth_session', sessionId: s.id },
                        `Revoked session for ${s.userEmail}.`,
                      )
                    }
                    className="inline-flex items-center gap-1 rounded border border-[#dc2626]/60 bg-[#9e1b24]/20 hover:bg-[#9e1b24]/40 px-2.5 py-1 font-mono text-[10px] text-[#fca5a5] cursor-pointer shrink-0"
                  >
                    <LogOut className="w-3 h-3" /> REVOKE
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="xl:col-span-6 rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-3">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#e3a74c] font-semibold">
            IDENTITY RBAC &amp; LOCKOUT GOVERNANCE ({users.length})
          </h3>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {users.map((u) => (
              <div
                key={u.id}
                className="rounded-lg border border-[#1f2b3f] bg-[#080c14] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 font-medium text-white">
                    <span>{u.displayName}</span>
                    <span className="font-mono text-[10px] text-[#7f8ca1]">{u.badgeNumber}</span>
                    {u.suspended && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#9e1b24]/30 text-[#fca5a5]">
                        SUSPENDED
                      </span>
                    )}
                    {u.isLockedOut && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#c88a2e]/25 text-[#fcd34d]">
                        LOCKED OUT ({u.recentFailedLogins})
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[10px] text-[#7f8ca1]">
                    {u.email} · {u.activeSessionCount} active session(s)
                  </div>
                </div>

                <div className="flex items-center gap-1.5 font-mono text-[10px]">
                  <select
                    value={u.role}
                    disabled={busy || u.id === caller.userId}
                    onChange={(e) =>
                      void postControlAction(
                        { action: 'update_user_role', userId: u.id, role: e.target.value },
                        `Updated RBAC role for ${u.email} to ${e.target.value.toUpperCase()}.`,
                      )
                    }
                    className="rounded border border-[#2a384f] bg-[#0d131f] px-2 py-1 text-[#dce4f0] disabled:opacity-50"
                  >
                    <option value="investigator">investigator</option>
                    <option value="reviewer">reviewer</option>
                    <option value="admin">admin</option>
                  </select>

                  {u.recentFailedLogins > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void postControlAction(
                          { action: 'clear_lockout', email: u.email },
                          `Cleared failed login lockout counters for ${u.email}.`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#22d3ee]/50 bg-[#0b1826] px-2 py-1 text-[#67e8f9] cursor-pointer"
                      title="Clear Brute-Force Lockout"
                    >
                      <RotateCcw className="w-3 h-3" /> UNLOCK
                    </button>
                  )}

                  {u.id !== caller.userId && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void postControlAction(
                          { action: 'toggle_user_suspension', email: u.email },
                          u.suspended
                            ? `Reinstated account ${u.email}.`
                            : `Suspended account ${u.email} and revoked all sessions.`,
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded border px-2 py-1 cursor-pointer ${
                        u.suspended
                          ? 'border-[#2e7d5b]/60 bg-[#2e7d5b]/20 text-[#86efac]'
                          : 'border-[#dc2626]/60 bg-[#9e1b24]/20 text-[#fca5a5]'
                      }`}
                    >
                      {u.suspended ? <Unlock className="w-3 h-3" /> : <Ban className="w-3 h-3" />}
                      {u.suspended ? 'REINSTATE' : 'SUSPEND'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 6. LIVE LOGIN SECURITY TELEMETRY STREAM */}
      <div className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#22d3ee] font-semibold">
            LOGIN SECURITY EVENT TELEMETRY (LAST {loginEvents.length} EVENTS)
          </h3>
          <span className="font-mono text-[10px] text-[#7f8ca1]">REAL-TIME AUTH STREAM</span>
        </div>

        <div className="max-h-64 overflow-y-auto rounded-lg border border-[#1f2b3f] divide-y divide-[#172030] font-mono text-[11px]">
          {loginEvents.length === 0 ? (
            <div className="p-4 text-center text-[#7f8ca1]">No login telemetry recorded yet.</div>
          ) : (
            loginEvents.map((ev) => (
              <div
                key={ev.id}
                className="px-3.5 py-2 bg-[#080c14] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[#697891]">
                    {new Date(ev.createdAt).toLocaleTimeString()}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded uppercase text-[10px] font-semibold ${
                      ev.outcome === 'success'
                        ? 'bg-[#2e7d5b]/25 text-[#86efac]'
                        : ev.outcome === 'preview_simulation'
                          ? 'bg-[#22d3ee]/20 text-[#67e8f9]'
                          : 'bg-[#9e1b24]/30 text-[#fca5a5]'
                    }`}
                  >
                    {ev.outcome}
                  </span>
                  <span className="text-white">{ev.email}</span>
                  <span className="text-[#7f8ca1]">[{ev.attemptedRole}]</span>
                </div>
                <span className="text-[10px] text-[#72829b]">IP {ev.ipAddress || 'local'}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
