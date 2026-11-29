'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  ShieldCheck,
  KeyRound,
  ScrollText,
  PlusCircle,
  Ban,
  Search,
  Activity,
  X,
} from 'lucide-react';
import { formatDurationHms } from '@/lib/client-types';
import type { ServerTimerSnapshot } from '@/lib/engine/timer';

interface AdminSessionRow {
  id: string;
  userId: string;
  userEmail: string;
  userName: string;
  badgeNumber: string;
  caseId: string;
  caseNumber: string;
  caseTitle: string;
  timer: ServerTimerSnapshot | null;
  viewedCount: number;
  unlockedCount: number;
  updatedAt: string;
}

interface AdminAuditRow {
  id: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  caseId: string | null;
  details: Record<string, unknown>;
  createdAt: string;
}

export default function AdminSessionsAuditTab() {
  const [sessions, setSessions] = useState<AdminSessionRow[]>([]);
  const [users, setUsers] = useState<
    { id: string; email: string; displayName: string; role: string }[]
  >([]);
  const [cases, setCases] = useState<
    { id: string; caseNumber: string; title: string; status: string }[]
  >([]);
  const [entitlements, setEntitlements] = useState<
    {
      id: string;
      userEmail: string;
      userName: string;
      caseNumber: string;
      caseTitle: string;
      status: string;
      purchaseRef: string;
    }[]
  >([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusMsg, setStatusMsg] = useState('');

  // Timer Extension state
  const [extSessionId, setExtSessionId] = useState('');
  const [extMinutes, setExtMinutes] = useState(30);
  const [extReason, setExtReason] = useState('');

  // Entitlement grant state
  const [grantUserId, setGrantUserId] = useState('');
  const [grantCaseId, setGrantCaseId] = useState('');

  // Audit Log quick filter
  const [auditSearch, setAuditSearch] = useState('');
  const [auditRoleFilter, setAuditRoleFilter] = useState<'all' | 'admin' | 'investigator' | 'system'>(
    'all',
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/sessions', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        setSessions(data.sessions ?? []);
        setUsers(data.users ?? []);
        setCases(data.cases ?? []);
        setEntitlements(data.entitlements ?? []);
        setAuditLogs(data.auditLogs ?? []);
        if (data.users?.length) setGrantUserId((prev) => prev || data.users[0].id);
        if (data.cases?.length) setGrantCaseId((prev) => prev || data.cases[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleExtendTimer(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    const res = await fetch('/api/admin/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'extend_timer',
        sessionId: extSessionId,
        extensionMinutes: Number(extMinutes),
        reason: extReason,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setStatusMsg(`ERROR: ${data.error}`);
      return;
    }
    setStatusMsg(`Extended timer by +${extMinutes} minutes and recorded immutable audit entry.`);
    setExtReason('');
    setExtSessionId('');
    await loadAll();
  }

  async function handleGrantEntitlement(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg('');
    const res = await fetch('/api/admin/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'grant_entitlement',
        userId: grantUserId,
        caseId: grantCaseId,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatusMsg(`Granted active entitlement (${data.purchaseRef}).`);
      await loadAll();
    } else {
      setStatusMsg(`ERROR: ${data.error}`);
    }
  }

  async function handleRevokeEntitlement(entitlementId: string) {
    await fetch('/api/admin/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'revoke_entitlement', entitlementId }),
    });
    await loadAll();
  }

  if (loading) {
    return (
      <div className="cyber-dock-glass rounded-2xl py-16 text-center font-mono text-xs text-cyan-200 tracking-widest">
        LOADING SESSIONS, ENTITLEMENTS &amp; AUDIT LOGS...
      </div>
    );
  }

  const activeEntitlements = entitlements.filter((e) => e.status === 'active').length;
  const filteredAuditLogs = auditLogs.filter((log) => {
    if (auditRoleFilter !== 'all' && log.actorRole !== auditRoleFilter) return false;
    const q = auditSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.targetType.toLowerCase().includes(q) ||
      log.targetId.toLowerCase().includes(q) ||
      JSON.stringify(log.details ?? {})
        .toLowerCase()
        .includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 font-mono text-xs flex items-center justify-between gap-3 backdrop-blur-md ${
            statusMsg.startsWith('ERROR')
              ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
              : 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
          }`}
        >
          <span>{statusMsg}</span>
          <button
            type="button"
            onClick={() => setStatusMsg('')}
            className="opacity-80 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Concise KPI Summary Bar */}
      <div className="grid sm:grid-cols-3 gap-3 font-mono">
        <div className="cyber-kpi rounded-xl p-3.5">
          <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>INVESTIGATION SESSIONS</span>
            <Clock className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div className="text-xl font-bold text-white mt-1">{sessions.length}</div>
          <div className="text-[10px] text-slate-300">Server-authoritative timers</div>
        </div>
        <div className="cyber-kpi rounded-xl p-3.5">
          <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>ACTIVE ENTITLEMENTS</span>
            <KeyRound className="w-3.5 h-3.5 text-emerald-300" />
          </div>
          <div className="text-xl font-bold text-white mt-1">
            {activeEntitlements}{' '}
            <span className="text-xs font-normal text-slate-400">/ {entitlements.length}</span>
          </div>
          <div className="text-[10px] text-emerald-200">Verified case unlocks</div>
        </div>
        <div className="cyber-kpi rounded-xl p-3.5">
          <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>GOVERNANCE AUDIT EVENTS</span>
            <Activity className="w-3.5 h-3.5 text-indigo-300" />
          </div>
          <div className="text-xl font-bold text-white mt-1">{auditLogs.length}</div>
          <div className="text-[10px] text-cyan-200">Append-only immutable trail</div>
        </div>
      </div>

      {/* Active Sessions & Administrative Timer Extension */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 flex items-center gap-2 font-semibold">
            <Clock className="w-4 h-4 text-cyan-300" />
            ACTIVE INVESTIGATION SESSIONS &amp; TIMER EXTENSIONS ({sessions.length})
          </h2>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-sky-400/25 bg-slate-900/40 text-xs font-mono text-slate-300 py-6 text-center">
            No player investigation sessions initiated yet.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-sky-400/25">
            <table className="w-full text-left font-mono text-xs border-collapse">
              <thead>
                <tr className="bg-slate-800/75 text-sky-200 text-[10px] uppercase border-b border-sky-400/25">
                  <th className="px-3.5 py-2.5">Investigator</th>
                  <th className="px-3.5 py-2.5">Case</th>
                  <th className="px-3.5 py-2.5">Status</th>
                  <th className="px-3.5 py-2.5">Remaining</th>
                  <th className="px-3.5 py-2.5">Extensions</th>
                  <th className="px-3.5 py-2.5">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-sky-400/15">
                {sessions.map((s) => (
                  <tr key={s.id} className="bg-slate-900/50 hover:bg-slate-800/60 transition">
                    <td className="px-3.5 py-2.5">
                      <div className="text-white font-sans font-medium">{s.userName}</div>
                      <div className="text-[10px] text-slate-400">{s.userEmail}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="text-cyan-300 font-semibold">{s.caseNumber}</span> ·{' '}
                      <span className="text-slate-200">{s.caseTitle}</span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] uppercase text-sky-100">
                        {s.timer?.status ?? 'N/A'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-white font-semibold">
                      {s.timer ? formatDurationHms(s.timer.remainingSeconds) : '--'}
                    </td>
                    <td className="px-3.5 py-2.5 text-emerald-300">
                      +{Math.round((s.timer?.totalExtensionSeconds ?? 0) / 60)}m
                    </td>
                    <td className="px-3.5 py-2.5">
                      {s.timer?.status !== 'submitted' && (
                        <button
                          type="button"
                          onClick={() => setExtSessionId(s.id)}
                          className="rounded-lg border border-amber-300/55 bg-amber-500/15 hover:bg-amber-500/25 px-2.5 py-1 text-[10px] font-semibold text-amber-100 cursor-pointer transition"
                        >
                          EXTEND TIMER
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {extSessionId && (
          <form
            onSubmit={handleExtendTimer}
            className="rounded-xl border border-amber-300/50 bg-amber-500/10 p-4 grid md:grid-cols-12 gap-3 items-end"
          >
            <div className="md:col-span-3">
              <label className="block font-mono text-[10px] text-amber-200 mb-1">
                EXTENSION (MINUTES)
              </label>
              <input
                type="number"
                min={1}
                max={480}
                required
                value={extMinutes}
                onChange={(e) => setExtMinutes(Number(e.target.value))}
                className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-xs"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block font-mono text-[10px] text-amber-200 mb-1">
                MANDATORY AUDIT REASON
              </label>
              <input
                type="text"
                required
                value={extReason}
                onChange={(e) => setExtReason(e.target.value)}
                placeholder="e.g. Accessibility accommodation / support ticket #492"
                className="cyber-input w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>
            <div className="md:col-span-3 flex gap-2">
              <button
                type="submit"
                className="cyber-dock-pill flex-1 rounded-lg bg-gradient-to-r from-amber-300 to-orange-400 hover:brightness-110 text-slate-950 font-mono text-xs font-bold py-2 cursor-pointer"
              >
                APPLY +{extMinutes}M
              </button>
              <button
                type="button"
                onClick={() => setExtSessionId('')}
                className="rounded-lg border border-slate-500/40 bg-slate-800/70 px-3 py-2 font-mono text-xs text-slate-200 cursor-pointer"
              >
                CANCEL
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Entitlement Management */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-4">
        <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 flex items-center gap-2 font-semibold">
          <KeyRound className="w-4 h-4 text-emerald-300" />
          PURCHASE ENTITLEMENTS &amp; ACCESS CONTROL ({entitlements.length})
        </h2>

        <form onSubmit={handleGrantEntitlement} className="grid sm:grid-cols-12 gap-2.5">
          <select
            value={grantUserId}
            onChange={(e) => setGrantUserId(e.target.value)}
            className="cyber-input sm:col-span-5 rounded-xl px-3 py-2 font-mono text-xs"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} ({u.email}) — {u.role}
              </option>
            ))}
          </select>
          <select
            value={grantCaseId}
            onChange={(e) => setGrantCaseId(e.target.value)}
            className="cyber-input sm:col-span-5 rounded-xl px-3 py-2 font-mono text-xs"
          >
            {cases.map((c) => (
              <option key={c.id} value={c.id}>
                {c.caseNumber} — {c.title} ({c.status})
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="cyber-dock-pill sm:col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 px-3 py-2 font-mono text-xs font-bold text-slate-950 shadow-[0_0_18px_-6px_rgba(52,211,153,0.7)] cursor-pointer"
          >
            <PlusCircle className="w-3.5 h-3.5" /> GRANT
          </button>
        </form>

        <div className="grid md:grid-cols-2 gap-2.5">
          {entitlements.map((ent) => (
            <div
              key={ent.id}
              className="rounded-xl border border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition"
            >
              <div className="min-w-0">
                <div className="font-semibold text-white truncate">
                  {ent.userName}{' '}
                  <span className="font-mono text-[10px] text-slate-400">({ent.userEmail})</span>
                </div>
                <div className="font-mono text-[10px] text-cyan-200 truncate">
                  {ent.caseNumber} · {ent.caseTitle} · {ent.purchaseRef}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span
                  className={`font-mono text-[10px] uppercase px-2 py-0.5 rounded-full ${
                    ent.status === 'active'
                      ? 'bg-emerald-500/20 border border-emerald-300/40 text-emerald-200'
                      : 'bg-rose-500/20 border border-rose-300/40 text-rose-200'
                  }`}
                >
                  {ent.status}
                </span>
                {ent.status === 'active' && (
                  <button
                    type="button"
                    onClick={() => handleRevokeEntitlement(ent.id)}
                    className="text-slate-400 hover:text-rose-300 cursor-pointer transition"
                    title="Revoke Entitlement"
                  >
                    <Ban className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Immutable Audit Log Viewer with Concise Filter */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 flex items-center gap-2 font-semibold">
              <ScrollText className="w-4 h-4 text-indigo-300" />
              SECURITY &amp; GOVERNANCE AUDIT LOG ({filteredAuditLogs.length}/{auditLogs.length})
            </h2>
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] text-emerald-200">
              <ShieldCheck className="w-3 h-3" /> APPEND-ONLY
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter actions..."
                className="cyber-input rounded-lg pl-8 pr-2.5 py-1 font-mono text-[11px] w-40 sm:w-48"
              />
            </div>
            <div className="flex items-center gap-1 font-mono text-[10px]">
              {(['all', 'admin', 'investigator', 'system'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setAuditRoleFilter(r)}
                  className={`rounded-lg px-2 py-1 uppercase cursor-pointer transition ${
                    auditRoleFilter === r
                      ? 'bg-cyan-400/25 border border-cyan-300/60 text-cyan-100 font-semibold'
                      : 'border border-sky-400/20 bg-slate-800/60 text-slate-300 hover:text-white'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto rounded-xl border border-sky-400/20 divide-y divide-sky-400/15 font-mono text-[11px]">
          {filteredAuditLogs.length === 0 ? (
            <div className="px-4 py-6 text-center text-slate-400 bg-slate-950/45">
              No matching audit log events.
            </div>
          ) : (
            filteredAuditLogs.map((log) => (
              <div
                key={log.id}
                className="px-3.5 py-2.5 bg-slate-950/45 hover:bg-slate-900/60 flex flex-wrap items-center justify-between gap-2 transition"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-400">
                    {new Date(log.createdAt).toLocaleString()}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 border border-cyan-300/35 text-cyan-100 font-semibold">
                    {log.action}
                  </span>
                  <span className="text-slate-300">
                    [{log.actorRole}] → {log.targetType}:{log.targetId.slice(0, 14)}
                  </span>
                </div>
                {Object.keys(log.details ?? {}).length > 0 && (
                  <div className="text-[10px] text-slate-400 truncate max-w-md">
                    {JSON.stringify(log.details)}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
