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
  Users,
  Activity,
  LayoutGrid,
  Search,
  Sparkles,
  X,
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

type MasterDockView = 'all' | 'protocols' | 'preview' | 'identities' | 'telemetry';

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

  // Concise Cyber Sub-Dock View & Interactive Filters
  const [dockView, setDockView] = useState<MasterDockView>('all');
  const [identitySearch, setIdentitySearch] = useState('');
  const [telemetrySearch, setTelemetrySearch] = useState('');
  const [telemetryFilter, setTelemetryFilter] = useState<'all' | 'success' | 'preview' | 'blocked'>(
    'all',
  );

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
      <div className="cyber-dock-glass rounded-2xl py-16 text-center font-mono text-xs text-cyan-200 tracking-widest">
        INITIALIZING MASTER HOSTING CYBER DOCK...
      </div>
    );
  }

  if (loadError && !data) {
    return (
      <div className="cyber-dock-glass-crimson rounded-2xl p-6 text-center space-y-3">
        <div className="font-mono text-xs uppercase tracking-wider text-rose-100">{loadError}</div>
        <button
          type="button"
          onClick={() => void loadHostControl()}
          className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 px-4 py-2 font-mono text-xs font-bold text-slate-950 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> RETRY CONNECTION
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { protocol, runtimeHealth, authSessions, users, loginEvents, caller } = data;
  const showProtocols = dockView === 'all' || dockView === 'protocols';
  const showPreview = dockView === 'all' || dockView === 'preview';
  const showIdentities = dockView === 'all' || dockView === 'identities';
  const showTelemetry = dockView === 'all' || dockView === 'telemetry';

  const filteredUsers = users.filter((u) => {
    const q = identitySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.badgeNumber.toLowerCase().includes(q) ||
      u.role.toLowerCase().includes(q)
    );
  });

  const filteredEvents = loginEvents.filter((ev) => {
    if (telemetryFilter === 'success' && ev.outcome !== 'success') return false;
    if (telemetryFilter === 'preview' && ev.outcome !== 'preview_simulation') return false;
    if (
      telemetryFilter === 'blocked' &&
      (ev.outcome === 'success' || ev.outcome === 'preview_simulation')
    ) {
      return false;
    }
    const q = telemetrySearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ev.email.toLowerCase().includes(q) ||
      ev.outcome.toLowerCase().includes(q) ||
      ev.attemptedRole.toLowerCase().includes(q) ||
      (ev.ipAddress ?? '').toLowerCase().includes(q)
    );
  });

  const readinessConfiguredCount = Object.values(runtimeHealth.envReadiness).filter(Boolean).length;

  return (
    <div className="space-y-5">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 font-mono text-xs flex items-center justify-between gap-3 backdrop-blur-md ${
            feedback.kind === 'ok'
              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
              : 'border-rose-400/60 bg-rose-500/20 text-rose-100'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current opacity-80 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. LUMINOUS MASTER COMMAND HEADER + INTERACTIVE KPI TILES */}
      <div className="cyber-dock-glass rounded-2xl p-5 relative overflow-hidden space-y-5">
        <div
          className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${
            protocol.lockdownLevel === 'lockdown'
              ? 'from-rose-400 via-amber-300 to-cyan-300'
              : 'from-cyan-400 via-indigo-400 to-teal-300'
          }`}
        />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.22em] text-cyan-200 uppercase">
              <Radio className="w-3.5 h-3.5 text-cyan-300 animate-pulse" />
              MASTER HOSTING CONTROL MECHANISM // PROTOCOL v{protocol.protocolVersion}
            </div>
            <h2 className="text-xl font-semibold text-white mt-1">
              Master Hosting Protocols &amp; Security Command Dock
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Server-enforced perimeter controls, emergency kill-switches, live security login
              preview verification, and identity RBAC governance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
            <span
              className={`px-3 py-1 rounded-full border uppercase font-semibold ${
                protocol.lockdownLevel === 'lockdown'
                  ? 'border-rose-400/70 bg-rose-500/20 text-rose-100'
                  : protocol.lockdownLevel === 'elevated'
                    ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                    : 'border-emerald-300/60 bg-emerald-500/15 text-emerald-100'
              }`}
            >
              DEFENSE: {protocol.lockdownLevel}
            </span>
            <span
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border uppercase ${
                caller.isElevated
                  ? 'border-cyan-300/65 bg-cyan-500/20 text-cyan-100'
                  : 'border-sky-400/30 bg-slate-800/70 text-slate-200'
              }`}
            >
              {caller.isElevated && <Sparkles className="w-3 h-3 text-cyan-300" />}
              {caller.isElevated ? 'CLEARANCE: ELEVATED' : 'CLEARANCE: STANDARD'}
            </span>
            <button
              type="button"
              onClick={() => void loadHostControl()}
              className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-slate-800/70 hover:border-cyan-300 px-3 py-1.5 text-sky-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-300" /> REFRESH
            </button>
          </div>
        </div>

        {/* 4 Concise Interactive KPI Tiles */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
          <button
            type="button"
            onClick={() => setDockView('protocols')}
            className="cyber-kpi text-left rounded-xl p-3.5 cursor-pointer"
          >
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>PERIMETER DEFENSE</span>
              <Cpu className="w-3.5 h-3.5 text-cyan-300" />
            </div>
            <div className="text-base font-bold text-white mt-1 uppercase">
              {protocol.lockdownLevel}{' '}
              <span className="text-xs font-normal text-cyan-200">v{protocol.protocolVersion}</span>
            </div>
            <div className="text-[10px] text-slate-300 mt-0.5">
              MFA: {protocol.enforceAdminMfaPasskey ? 'ON' : 'OPTIONAL'} · Maint:{' '}
              {protocol.maintenanceMode ? 'ON' : 'OFF'}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDockView('preview')}
            className="cyber-kpi text-left rounded-xl p-3.5 cursor-pointer"
          >
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>LOGIN SECURITY MATRIX</span>
              <Terminal className="w-3.5 h-3.5 text-indigo-300" />
            </div>
            <div className="text-base font-bold text-white mt-1">
              {matrixReport
                ? `${matrixReport.passedScenarios}/${matrixReport.totalScenarios} PASSED`
                : 'READY TO RUN'}
            </div>
            <div className="text-[10px] text-cyan-200 mt-0.5">
              6-gate zero-impact dry-run console
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDockView('identities')}
            className="cyber-kpi text-left rounded-xl p-3.5 cursor-pointer"
          >
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>SESSIONS &amp; RBAC</span>
              <Users className="w-3.5 h-3.5 text-emerald-300" />
            </div>
            <div className="text-base font-bold text-white mt-1">
              {authSessions.length} LIVE{' '}
              <span className="text-xs font-normal text-slate-300">· {users.length} USERS</span>
            </div>
            <div className="text-[10px] text-emerald-200 mt-0.5">
              Caller IP: {caller.ipAddress}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setDockView('telemetry')}
            className="cyber-kpi text-left rounded-xl p-3.5 cursor-pointer"
          >
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>HOST ENGINE &amp; EVENTS</span>
              <Server className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <div className="text-base font-bold text-white mt-1 uppercase">
              {runtimeHealth.dbDriver} / {runtimeHealth.storageDriver}
            </div>
            <div className="text-[10px] text-amber-200 mt-0.5">
              {readinessConfiguredCount}/7 Secrets · {loginEvents.length} Auth Events
            </div>
          </button>
        </div>
      </div>

      {/* FLOATING CYBER SUB-DOCK NAVIGATION */}
      <nav
        aria-label="Master Hosting Control Dock"
        className="cyber-dock-bar rounded-2xl p-2 flex flex-wrap items-center gap-1.5 font-mono text-[11px]"
      >
        {(
          [
            { id: 'all', label: 'Command All', icon: LayoutGrid, badge: null },
            {
              id: 'protocols',
              label: 'Protocols & Kill-Switch',
              icon: ShieldCheck,
              badge: `v${protocol.protocolVersion}`,
            },
            {
              id: 'preview',
              label: 'Login Preview Console',
              icon: Terminal,
              badge: matrixReport
                ? `${matrixReport.passedScenarios}/${matrixReport.totalScenarios}`
                : '7-TEST',
            },
            {
              id: 'identities',
              label: 'Sessions & RBAC',
              icon: Users,
              badge: `${authSessions.length}/${users.length}`,
            },
            {
              id: 'telemetry',
              label: 'Runtime & Telemetry',
              icon: Activity,
              badge: String(loginEvents.length),
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = dockView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setDockView(item.id)}
              className={`cyber-dock-pill inline-flex items-center gap-2 rounded-xl px-3.5 py-2 cursor-pointer ${
                active
                  ? 'cyber-dock-pill-active font-semibold'
                  : 'border border-transparent text-slate-300 hover:text-white hover:bg-slate-800/60'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-sky-300/70'}`} />
              <span>{item.label}</span>
              {item.badge && (
                <span
                  className={`rounded-md px-1.5 py-0.5 text-[10px] ${
                    active
                      ? 'bg-cyan-400/25 text-cyan-100'
                      : 'bg-slate-800/80 text-slate-300 border border-sky-400/20'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* 2. STEP-UP ELEVATION & EMERGENCY KILL-SWITCH + PROTOCOL RULESET */}
      {showProtocols && (
        <div className="space-y-5">
          {/* Step-Up Master Elevation + Emergency Kill-Switch Row */}
          <div className="grid lg:grid-cols-12 gap-4">
            <form
              onSubmit={handleElevate}
              className="lg:col-span-6 cyber-dock-glass rounded-2xl p-4 flex flex-col sm:flex-row sm:items-end gap-3"
            >
              <div className="flex-1">
                <label className="block font-mono text-[10px] uppercase tracking-wider text-cyan-200 mb-1.5">
                  Master Host Step-Up Elevation Passcode
                </label>
                <input
                  type="password"
                  required
                  value={elevateCode}
                  onChange={(e) => setElevateCode(e.target.value)}
                  placeholder="Default seed: MASTER-X-2026"
                  className="cyber-input w-full rounded-xl px-3.5 py-2 font-mono text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="cyber-dock-pill inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 px-4 py-2 font-mono text-xs font-bold text-slate-950 shadow-[0_0_20px_-6px_rgba(34,211,238,0.7)] cursor-pointer shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {caller.isElevated ? 'RE-ELEVATE 30M' : 'ELEVATE SESSION'}
              </button>
            </form>

            <div className="lg:col-span-6 cyber-dock-glass-crimson rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-mono text-[10px] uppercase tracking-wider text-rose-200 font-semibold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-rose-300" />
                  EMERGENCY MASTER KILL-SWITCH
                </div>
                <p className="text-[11px] text-rose-100/80 mt-0.5">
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
                  className="rounded-xl border border-rose-400/60 bg-rose-500/20 hover:bg-rose-500/35 px-3 py-2 font-mono text-[11px] font-semibold text-rose-100 cursor-pointer transition"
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
                  className="cyber-dock-pill rounded-xl bg-gradient-to-r from-rose-500 to-red-500 hover:brightness-110 px-3.5 py-2 font-mono text-[11px] font-bold text-white shadow-[0_0_18px_-4px_rgba(244,63,94,0.75)] cursor-pointer"
                >
                  ENGAGE LOCKDOWN
                </button>
              </div>
            </div>
          </div>

          {/* Protocol Ruleset Form + Passcode Rotation */}
          <div className="grid xl:grid-cols-12 gap-5">
            <form
              onSubmit={handleSaveProtocol}
              className="xl:col-span-8 cyber-dock-glass rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-cyan-300" />
                  MASTER HOSTING PROTOCOL RULESET (v{protocol.protocolVersion})
                </h3>
                <span className="font-mono text-[10px] text-slate-300">
                  UPDATED {new Date(protocol.updatedAt).toLocaleString()}
                </span>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 font-mono text-xs">
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">
                    DEFENSE LOCKDOWN LEVEL
                  </label>
                  <select
                    value={form.lockdownLevel}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        lockdownLevel: e.target.value as HostLockdownLevel,
                      }))
                    }
                    className="cyber-input w-full rounded-xl px-3 py-2"
                  >
                    <option value="normal">NORMAL — Full Commercial Operation</option>
                    <option value="elevated">ELEVATED — Freeze Self-Registration</option>
                    <option value="lockdown">LOCKDOWN — Master Host Admin Only</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">
                    MAINTENANCE MODE BANNER MESSAGE
                  </label>
                  <input
                    type="text"
                    value={form.maintenanceMessage}
                    onChange={(e) => setForm((f) => ({ ...f, maintenanceMessage: e.target.value }))}
                    className="cyber-input w-full rounded-xl px-3 py-2 font-sans text-xs"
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
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 cursor-pointer transition ${
                      form[key]
                        ? 'border-cyan-300/50 bg-cyan-500/15 text-white'
                        : 'border-sky-400/20 bg-slate-900/50 text-slate-200 hover:border-cyan-300/35'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={form[key]}
                      onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.checked }))}
                      className="accent-cyan-400 w-4 h-4"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              {/* Numeric Security Bounds */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-xs">
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">MAX FAILURES</label>
                  <input
                    type="number"
                    min={2}
                    max={25}
                    value={form.maxFailedLoginAttempts}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, maxFailedLoginAttempts: Number(e.target.value) }))
                    }
                    className="cyber-input w-full rounded-xl px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">LOCKOUT (MIN)</label>
                  <input
                    type="number"
                    min={1}
                    max={1440}
                    value={form.lockoutWindowMinutes}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, lockoutWindowMinutes: Number(e.target.value) }))
                    }
                    className="cyber-input w-full rounded-xl px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">USER TTL (HR)</label>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={form.sessionTtlHours}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, sessionTtlHours: Number(e.target.value) }))
                    }
                    className="cyber-input w-full rounded-xl px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">ADMIN TTL (HR)</label>
                  <input
                    type="number"
                    min={1}
                    max={72}
                    value={form.adminSessionTtlHours}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, adminSessionTtlHours: Number(e.target.value) }))
                    }
                    className="cyber-input w-full rounded-xl px-3 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">AUDIT DAYS</label>
                  <input
                    type="number"
                    min={7}
                    max={3650}
                    value={form.auditRetentionDays}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, auditRetentionDays: Number(e.target.value) }))
                    }
                    className="cyber-input w-full rounded-xl px-3 py-1.5"
                  />
                </div>
              </div>

              {/* Admin IP Allowlist */}
              <div className="space-y-1.5 font-mono text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[10px] text-sky-200/80 uppercase">
                    ADMIN IP ALLOWLIST (BLANK = GLOBAL; SUPPORTS PREFIXES LIKE 10.0.*)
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
                    className="text-[10px] text-cyan-300 hover:underline cursor-pointer"
                  >
                    + INSERT MY IP ({caller.ipAddress})
                  </button>
                </div>
                <input
                  type="text"
                  value={form.ipAllowlistText}
                  onChange={(e) => setForm((f) => ({ ...f, ipAllowlistText: e.target.value }))}
                  placeholder="Leave empty for global admin access, or e.g. 127.0.0.1, 10.240.*"
                  className="cyber-input w-full rounded-xl px-3.5 py-2"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_22px_-6px_rgba(52,211,153,0.75)] cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                SAVE MASTER HOSTING PROTOCOL
              </button>
            </form>

            {/* Rotate Master Passcode Card */}
            <div className="xl:col-span-4 space-y-5">
              <form
                onSubmit={handleRotatePasscode}
                className="cyber-dock-glass rounded-2xl p-5 space-y-3 font-mono text-xs"
              >
                <div className="text-amber-200 font-semibold uppercase tracking-wider flex items-center gap-2">
                  <Lock className="w-4 h-4 text-amber-300" /> ROTATE MASTER PASSCODE
                </div>
                <p className="font-sans text-[11px] text-slate-300">
                  Cryptographically re-hashes the Master Clearance key with timing-safe scrypt.
                </p>
                <input
                  type="password"
                  required
                  value={rotateCurrent}
                  onChange={(e) => setRotateCurrent(e.target.value)}
                  placeholder="Current Master Passcode"
                  className="cyber-input w-full rounded-xl px-3.5 py-2"
                />
                <input
                  type="password"
                  required
                  minLength={10}
                  value={rotateNext}
                  onChange={(e) => setRotateNext(e.target.value)}
                  placeholder="New Passcode (min 10 chars)"
                  className="cyber-input w-full rounded-xl px-3.5 py-2"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="cyber-dock-pill w-full rounded-xl border border-amber-300/60 bg-amber-400/20 hover:bg-amber-400/30 py-2.5 font-bold text-amber-100 cursor-pointer"
                >
                  ROTATE CRYPTOGRAPHIC KEY
                </button>
              </form>

              {dockView === 'protocols' && (
                <div className="cyber-dock-glass rounded-2xl p-5 space-y-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
                    QUICK JUMP
                  </div>
                  <p className="text-xs text-slate-300">
                    Test your updated protocol rules immediately with zero side effects in the
                    Security Login Preview Console.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDockView('preview')}
                    className="cyber-dock-pill w-full inline-flex items-center justify-center gap-2 rounded-xl border border-cyan-300/50 bg-cyan-500/15 hover:bg-cyan-500/25 py-2 font-mono text-xs font-semibold text-cyan-100 cursor-pointer"
                  >
                    <Terminal className="w-3.5 h-3.5" /> OPEN LOGIN PREVIEW CONSOLE →
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. LIVE SECURITY LOGIN PREVIEW & 7-SCENARIO VERIFICATION CONSOLE */}
      {showPreview && (
        <div className="cyber-dock-glass rounded-2xl p-5 space-y-5 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200 flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-cyan-300" />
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
              className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 text-slate-950 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider shadow-[0_0_22px_-4px_rgba(56,189,248,0.75)] cursor-pointer transition"
            >
              <Play className="w-3.5 h-3.5" />
              {previewBusy ? 'RUNNING DIAGNOSTICS...' : 'RUN 7-SCENARIO LOGIN MATRIX'}
            </button>
          </div>

          <div className="grid xl:grid-cols-12 gap-5">
            {/* Custom Interactive Single Login Preview */}
            <div className="xl:col-span-6 rounded-xl border border-sky-400/25 bg-slate-900/55 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-semibold text-amber-200">
                  CUSTOM LOGIN SIMULATION (DRY RUN)
                </span>
                <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewEmail('admin@casefiles.local');
                      setPreviewPassword('AdminPassword123!');
                      setPreviewMasterCode('MASTER-X-2026');
                      setPreviewFailures(0);
                      setPreviewModeOverride('active');
                    }}
                    className="rounded-lg border border-cyan-300/40 bg-cyan-500/15 px-2 py-0.5 text-cyan-100 hover:bg-cyan-500/25 cursor-pointer"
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
                    className="rounded-lg border border-rose-400/45 bg-rose-500/15 px-2 py-0.5 text-rose-100 hover:bg-rose-500/25 cursor-pointer"
                  >
                    Lockdown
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
                    className="rounded-lg border border-amber-300/45 bg-amber-500/15 px-2 py-0.5 text-amber-100 hover:bg-amber-500/25 cursor-pointer"
                  >
                    MFA Gate
                  </button>
                </div>
              </div>

              <form
                onSubmit={handleRunSinglePreview}
                className="grid sm:grid-cols-2 gap-3 font-mono text-xs"
              >
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">TEST EMAIL</label>
                  <input
                    type="email"
                    required
                    value={previewEmail}
                    onChange={(e) => setPreviewEmail(e.target.value)}
                    className="cyber-input w-full rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">TEST PASSWORD</label>
                  <input
                    type="text"
                    value={previewPassword}
                    onChange={(e) => setPreviewPassword(e.target.value)}
                    className="cyber-input w-full rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">
                    MASTER CLEARANCE CODE
                  </label>
                  <input
                    type="text"
                    value={previewMasterCode}
                    onChange={(e) => setPreviewMasterCode(e.target.value)}
                    placeholder="(optional)"
                    className="cyber-input w-full rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">
                    SIMULATED SOURCE IP
                  </label>
                  <input
                    type="text"
                    value={previewIp}
                    onChange={(e) => setPreviewIp(e.target.value)}
                    className="cyber-input w-full rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">
                    SIMULATED PRIOR FAILURES
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={25}
                    value={previewFailures}
                    onChange={(e) => setPreviewFailures(Number(e.target.value))}
                    className="cyber-input w-full rounded-lg px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-sky-200/80 mb-1">
                    PROTOCOL OVERRIDE
                  </label>
                  <select
                    value={previewModeOverride}
                    onChange={(e) =>
                      setPreviewModeOverride(
                        e.target.value as 'active' | 'lockdown' | 'maintenance' | 'mfa' | 'ip_block',
                      )
                    }
                    className="cyber-input w-full rounded-lg px-2.5 py-1.5"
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
                    className="cyber-dock-pill w-full rounded-xl bg-gradient-to-r from-indigo-400 via-sky-400 to-cyan-400 hover:brightness-110 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 cursor-pointer"
                  >
                    PREVIEW SECURITY LOGIN PIPELINE
                  </button>
                </div>
              </form>

              {singlePreview && (
                <div className="rounded-xl border border-sky-400/30 bg-slate-950/60 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <span
                      className={`inline-flex items-center gap-1.5 font-bold ${
                        singlePreview.allowed ? 'text-emerald-300' : 'text-rose-300'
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
                    <span className="text-[10px] text-cyan-200">
                      ROLE: {singlePreview.resolvedRole.toUpperCase()} → {singlePreview.destination}
                      {singlePreview.issuedSessionTtlHours
                        ? ` (${singlePreview.issuedSessionTtlHours}h TTL)`
                        : ''}
                    </span>
                  </div>

                  {singlePreview.error && (
                    <div className="text-xs text-rose-100 bg-rose-500/20 border border-rose-400/50 rounded-lg px-3 py-1.5">
                      {singlePreview.error}
                    </div>
                  )}

                  <div className="space-y-1.5 font-mono text-[11px]">
                    {singlePreview.gates.map((g) => (
                      <div
                        key={g.gate}
                        className="flex items-start justify-between gap-2 rounded-lg bg-slate-900/75 px-3 py-2 border border-sky-400/20"
                      >
                        <div>
                          <div className="text-white font-semibold">{g.gate}</div>
                          <div className="text-[10px] text-slate-300">{g.detail}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] uppercase shrink-0 ${
                            g.status === 'pass'
                              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-300/40'
                              : g.status === 'block'
                                ? 'bg-rose-500/20 text-rose-200 border border-rose-400/40'
                                : 'bg-slate-800 text-slate-300 border border-slate-600/40'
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
            <div className="xl:col-span-6 rounded-xl border border-sky-400/25 bg-slate-900/55 p-4 space-y-3">
              <div className="flex items-center justify-between font-mono text-xs">
                <span className="font-semibold text-cyan-200">
                  7-SCENARIO SECURITY COMPLIANCE MATRIX
                </span>
                {matrixReport && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                      matrixReport.allPassed
                        ? 'bg-emerald-500/20 border border-emerald-300/45 text-emerald-200'
                        : 'bg-rose-500/20 border border-rose-400/45 text-rose-200'
                    }`}
                  >
                    {matrixReport.passedScenarios}/{matrixReport.totalScenarios} PASSED
                  </span>
                )}
              </div>

              {!matrixReport ? (
                <div className="py-12 text-center space-y-2.5 border border-dashed border-sky-400/35 rounded-xl bg-slate-950/35 px-5">
                  <ShieldCheck className="w-9 h-9 text-cyan-300 mx-auto" />
                  <div className="font-mono text-xs text-sky-100 leading-relaxed">
                    Click &ldquo;RUN 7-SCENARIO LOGIN MATRIX&rdquo; to live-verify RBAC, Scrypt
                    Auth, Brute-Force Lockout, Admin MFA, Emergency Lockdown, and IP Allowlist
                    controls.
                  </div>
                </div>
              ) : (
                <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
                  {matrixReport.scenarios.map((s) => (
                    <div
                      key={s.id}
                      className={`rounded-xl border p-3 space-y-1 ${
                        s.passed
                          ? 'border-emerald-400/45 bg-emerald-500/10'
                          : 'border-rose-400/55 bg-rose-500/15'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-xs">
                        <span className="font-semibold text-white flex items-center gap-1.5">
                          {s.passed ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                          )}
                          {s.name}
                        </span>
                        <span className="rounded bg-slate-900/70 px-1.5 py-0.5 text-[10px] text-sky-200 shrink-0">
                          HTTP {s.actualHttpStatus}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-200">{s.summary}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 4. ACTIVE AUTH SESSIONS, PROVISIONING & IDENTITY RBAC GOVERNANCE */}
      {showIdentities && (
        <div className="space-y-5">
          <div className="grid xl:grid-cols-12 gap-5">
            {/* Live Authenticated Sessions */}
            <div className="xl:col-span-5 cyber-dock-glass rounded-2xl p-5 space-y-3">
              <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold">
                LIVE AUTHENTICATED SESSIONS ({authSessions.length})
              </h3>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {authSessions.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-xl border border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/40 p-3 flex items-center justify-between gap-3 text-xs transition"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 font-medium text-white">
                        <span className="truncate">{s.userName}</span>
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/35 text-cyan-100 uppercase">
                          {s.userRole}
                        </span>
                        {s.isElevated && (
                          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/40 text-amber-200">
                            ELEVATED
                          </span>
                        )}
                        {s.isCurrentSession && (
                          <span className="font-mono text-[10px] text-emerald-300">(THIS)</span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-300 mt-0.5 truncate">
                        {s.userEmail} · IP {s.ipAddress} · Exp{' '}
                        {new Date(s.expiresAt).toLocaleString()}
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
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/55 bg-rose-500/20 hover:bg-rose-500/35 px-2.5 py-1 font-mono text-[10px] text-rose-100 cursor-pointer shrink-0 transition"
                      >
                        <LogOut className="w-3 h-3" /> REVOKE
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Identity RBAC & Lockout Governance */}
            <div className="xl:col-span-7 cyber-dock-glass rounded-2xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-amber-200 font-semibold">
                  IDENTITY RBAC &amp; LOCKOUT GOVERNANCE ({filteredUsers.length}/{users.length})
                </h3>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={identitySearch}
                    onChange={(e) => setIdentitySearch(e.target.value)}
                    placeholder="Search user or badge..."
                    className="cyber-input rounded-lg pl-8 pr-2.5 py-1 font-mono text-[11px] w-44"
                  />
                </div>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {filteredUsers.map((u) => (
                  <div
                    key={u.id}
                    className="rounded-xl border border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/40 p-3 flex flex-wrap items-center justify-between gap-2 text-xs transition"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-medium text-white">
                        <span>{u.displayName}</span>
                        <span className="font-mono text-[10px] text-cyan-200/80">
                          {u.badgeNumber}
                        </span>
                        {u.suspended && (
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/45 text-rose-200">
                            SUSPENDED
                          </span>
                        )}
                        {u.isLockedOut && (
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/45 text-amber-200">
                            LOCKED OUT ({u.recentFailedLogins})
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[10px] text-slate-300">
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
                        className="cyber-input rounded-lg px-2 py-1 disabled:opacity-50"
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
                          className="inline-flex items-center gap-1 rounded-lg border border-cyan-300/50 bg-cyan-500/15 px-2 py-1 text-cyan-100 cursor-pointer"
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
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 cursor-pointer transition ${
                            u.suspended
                              ? 'border-emerald-400/55 bg-emerald-500/20 text-emerald-100'
                              : 'border-rose-400/55 bg-rose-500/20 text-rose-100'
                          }`}
                        >
                          {u.suspended ? (
                            <Unlock className="w-3 h-3" />
                          ) : (
                            <Ban className="w-3 h-3" />
                          )}
                          {u.suspended ? 'REINSTATE' : 'SUSPEND'}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Concise Inline Identity Provisioner */}
          <form
            onSubmit={handleProvisionUser}
            className="cyber-dock-glass rounded-2xl p-5 space-y-3 font-mono text-xs"
          >
            <div className="text-cyan-200 font-semibold uppercase tracking-wider flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-cyan-300" /> PROVISION NEW OPERATOR / INVESTIGATOR
              IDENTITY
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <input
                type="text"
                required
                value={newUser.displayName}
                onChange={(e) => setNewUser((u) => ({ ...u, displayName: e.target.value }))}
                placeholder="Full Name (e.g. Insp. Maya Chen)"
                className="cyber-input lg:col-span-3 rounded-xl px-3 py-2 font-sans"
              />
              <input
                type="email"
                required
                value={newUser.email}
                onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))}
                placeholder="Email Identifier"
                className="cyber-input lg:col-span-3 rounded-xl px-3 py-2"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newUser.password}
                onChange={(e) => setNewUser((u) => ({ ...u, password: e.target.value }))}
                placeholder="Password (8+ chars)"
                className="cyber-input lg:col-span-2 rounded-xl px-3 py-2"
              />
              <select
                value={newUser.role}
                onChange={(e) => setNewUser((u) => ({ ...u, role: e.target.value as UserRole }))}
                className="cyber-input lg:col-span-2 rounded-xl px-3 py-2"
              >
                <option value="investigator">Investigator</option>
                <option value="reviewer">Reviewer</option>
                <option value="admin">Master Admin</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="cyber-dock-pill lg:col-span-2 rounded-xl bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 py-2 font-bold text-slate-950 cursor-pointer"
              >
                ISSUE BADGE
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 5. HOSTING INFRASTRUCTURE & LIVE LOGIN TELEMETRY */}
      {showTelemetry && (
        <div className="space-y-5">
          {/* Runtime Health & Secret Readiness */}
          <div className="cyber-dock-glass rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold flex items-center gap-2">
                <Server className="w-4 h-4 text-cyan-300" />
                HOSTING RUNTIME TELEMETRY &amp; SECRET READINESS
              </h3>
              <span className="font-mono text-[10px] text-slate-300">
                CALLER IP: <strong className="text-cyan-200">{caller.ipAddress}</strong>
              </span>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
              <div className="cyber-kpi rounded-xl p-3">
                <div className="text-[10px] text-sky-200/80">DATABASE ENGINE</div>
                <div className="text-sm font-semibold text-white mt-1 uppercase">
                  {runtimeHealth.dbDriver}
                </div>
                <div className="text-[10px] text-cyan-200 mt-0.5">
                  {runtimeHealth.envReadiness.hostedDatabaseConfigured
                    ? 'Hosted PostgreSQL URI active'
                    : 'Embedded PGlite + Cloud Sync'}
                </div>
              </div>

              <div className="cyber-kpi rounded-xl p-3">
                <div className="text-[10px] text-sky-200/80">PRIVATE ASSET VAULT</div>
                <div className="text-sm font-semibold text-white mt-1 uppercase">
                  {runtimeHealth.storageDriver}
                </div>
                <div className="text-[10px] text-amber-200 mt-0.5 truncate">
                  Bucket: {runtimeHealth.storageBucket}
                </div>
              </div>

              <div className="cyber-kpi rounded-xl p-3">
                <div className="text-[10px] text-sky-200/80">HOSTING NODE / REGION</div>
                <div className="text-sm font-semibold text-white mt-1 uppercase">
                  {runtimeHealth.vercelEnv} · {runtimeHealth.vercelRegion}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">
                  Node {runtimeHealth.nodeVersion} · Up {runtimeHealth.uptimeSeconds}s
                </div>
              </div>

              <div className="cyber-kpi rounded-xl p-3">
                <div className="text-[10px] text-sky-200/80">CANONICAL ORIGIN</div>
                <div className="text-xs font-semibold text-emerald-300 mt-1 truncate">
                  {runtimeHealth.siteUrl}
                </div>
                <div className="text-[10px] text-slate-300 mt-0.5">
                  Security Headers: {protocol.securityHeadersEnforced ? 'ENFORCED' : 'STANDARD'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              {(
                [
                  ['SESSION_SECRET', runtimeHealth.envReadiness.sessionSecretConfigured],
                  ['ASSET_SIGNING_SECRET', runtimeHealth.envReadiness.assetSigningConfigured],
                  ['SUPABASE_URL', runtimeHealth.envReadiness.supabaseUrlConfigured],
                  ['SUPABASE_SECRET_KEY', runtimeHealth.envReadiness.supabaseSecretConfigured],
                  ['NEXT_PUBLIC_SITE_URL', runtimeHealth.envReadiness.canonicalSiteUrlConfigured],
                  ['HOSTED DATABASE_URL', runtimeHealth.envReadiness.hostedDatabaseConfigured],
                  [
                    'CUSTOM MASTER PASSCODE',
                    runtimeHealth.envReadiness.customMasterPasscodeConfigured,
                  ],
                ] as const
              ).map(([label, ok]) => (
                <span
                  key={label}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] ${
                    ok
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-100'
                      : 'border-amber-300/45 bg-amber-500/15 text-amber-100'
                  }`}
                >
                  {ok ? (
                    <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                  ) : (
                    <AlertTriangle className="w-3 h-3 text-amber-300" />
                  )}
                  {label}: {ok ? 'CONFIGURED' : 'DEFAULT'}
                </span>
              ))}
            </div>
          </div>

          {/* Live Login Security Event Stream with Interactive Filter */}
          <div className="cyber-dock-glass rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold">
                LOGIN SECURITY EVENT TELEMETRY ({filteredEvents.length}/{loginEvents.length})
              </h3>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={telemetrySearch}
                    onChange={(e) => setTelemetrySearch(e.target.value)}
                    placeholder="Filter email or IP..."
                    className="cyber-input rounded-lg pl-8 pr-2.5 py-1 font-mono text-[11px] w-40 sm:w-48"
                  />
                </div>
                <div className="flex items-center gap-1 font-mono text-[10px]">
                  {(['all', 'success', 'preview', 'blocked'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setTelemetryFilter(f)}
                      className={`rounded-lg px-2 py-1 uppercase cursor-pointer transition ${
                        telemetryFilter === f
                          ? 'bg-cyan-400/25 border border-cyan-300/60 text-cyan-100 font-semibold'
                          : 'border border-sky-400/20 bg-slate-800/60 text-slate-300 hover:text-white'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-xl border border-sky-400/20 divide-y divide-sky-400/15 font-mono text-[11px]">
              {filteredEvents.length === 0 ? (
                <div className="p-5 text-center text-slate-400 bg-slate-950/45">
                  No matching login telemetry events.
                </div>
              ) : (
                filteredEvents.map((ev) => (
                  <div
                    key={ev.id}
                    className="px-3.5 py-2.5 bg-slate-950/45 hover:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 transition"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-400">
                        {new Date(ev.createdAt).toLocaleTimeString()}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full uppercase text-[10px] font-semibold ${
                          ev.outcome === 'success'
                            ? 'bg-emerald-500/20 border border-emerald-300/40 text-emerald-200'
                            : ev.outcome === 'preview_simulation'
                              ? 'bg-cyan-500/20 border border-cyan-300/40 text-cyan-100'
                              : 'bg-rose-500/20 border border-rose-400/45 text-rose-200'
                        }`}
                      >
                        {ev.outcome}
                      </span>
                      <span className="text-white">{ev.email}</span>
                      <span className="text-slate-400">[{ev.attemptedRole}]</span>
                    </div>
                    <span className="text-[10px] text-sky-200/80">
                      IP {ev.ipAddress || 'local'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
