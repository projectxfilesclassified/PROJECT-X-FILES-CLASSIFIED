'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  KeyRound,
  Lock,
  LogOut,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import type { ClientUser } from '@/lib/client-types';
import type { PublicHostProtocolStatus } from '@/lib/types';

export default function AdminLoginGate({
  currentUser,
  hostStatus,
  redirectTo = '/admin',
}: {
  currentUser: ClientUser | null;
  hostStatus: PublicHostProtocolStatus;
  redirectTo?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState('admin@casefiles.local');
  const [password, setPassword] = useState('AdminPassword123!');
  const [masterPasscode, setMasterPasscode] = useState('');
  const [mfaPrompted, setMfaPrompted] = useState(hostStatus.enforceAdminMfaPasskey);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submitAdminLogin(
    targetEmail: string,
    targetPassword: string,
    targetMasterCode?: string,
  ) {
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: targetEmail,
          password: targetPassword,
          ...(targetMasterCode?.trim() ? { masterPasscode: targetMasterCode.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.mfaRequired) {
          setMfaPrompted(true);
        }
        setError(data.error || 'Administrator authentication failed.');
        return;
      }

      if (data.user?.role !== 'admin') {
        setError(
          `Signed in as ${data.user?.displayName || targetEmail} (${data.user?.role}). Administrator clearance is required for /admin.`,
        );
        router.refresh();
        return;
      }

      // Reload target portal cleanly with the fresh signed admin cookie
      window.location.href = redirectTo;
    } catch {
      setError('Network error while contacting the Master Host authentication gateway.');
    } finally {
      setBusy(false);
    }
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    await submitAdminLogin(email, password, masterPasscode);
  }

  async function handleSignOutToSwitch() {
    setBusy(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
      window.location.href = redirectTo;
    } finally {
      setBusy(false);
    }
  }

  // Case 1: Logged in as non-admin (Investigator / Reviewer) — strict RBAC denial + switch option
  if (currentUser && currentUser.role !== 'admin') {
    return (
      <div className="min-h-screen cyber-dock-shell text-[#f1f5f9] flex items-center justify-center p-6">
        <div className="max-w-md w-full cyber-dock-glass-crimson rounded-2xl p-7 text-center space-y-5 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-400 via-amber-300 to-cyan-300" />

          <div className="flex justify-center">
            <BrandLogo variant="wordmark" size="md" className="cyborg-logo-glow" />
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/60 bg-rose-500/20 px-3.5 py-1.5 font-mono text-[11px] uppercase tracking-[0.16em] text-rose-100">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-300" />
            RBAC ACCESS DENIED — ADMIN ROLE REQUIRED
          </div>

          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            Currently signed in as <strong className="text-white">{currentUser.displayName}</strong>{' '}
            (<span className="font-mono text-cyan-200">{currentUser.role}</span> ·{' '}
            <span className="font-mono text-sky-200">{currentUser.badgeNumber}</span>). Only Master
            Host Administrator accounts may enter the Cyber Dock Admin Portal &amp; Confidential
            Solution Vault.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSignOutToSwitch}
              className="cyber-dock-pill flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-50 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.75)] cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              SWITCH TO ADMIN LOGIN
            </button>
            <Link
              href="/"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-sky-400/35 bg-slate-800/70 hover:border-cyan-300 px-4 py-2.5 font-mono text-xs text-sky-100 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" /> CASE DIRECTORY
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Unauthenticated direct visit to /admin — Luminous Neon Cyber Dock Login Gate
  return (
    <div className="min-h-screen cyber-dock-shell text-[#f1f5f9] flex flex-col">
      <header className="cyber-dock-header px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <Link href="/" className="hover:opacity-95 transition">
          <BrandLogo
            variant="wordmark"
            size="sm"
            subtitle="NEON CYBER DOCK // ADMIN PORTAL GATE"
            className="cyborg-logo-glow"
          />
        </Link>

        <div className="flex items-center gap-2.5 font-mono text-[10px]">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/45 bg-cyan-500/15 px-3 py-1.5 text-cyan-100 uppercase">
            <Radio className="w-3 h-3 animate-pulse text-cyan-300" />
            HOST PROTOCOL v{hostStatus.protocolVersion} · {hostStatus.lockdownLevel}
          </span>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 px-3 py-1.5 text-xs text-sky-100 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" /> PUBLIC SITE
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-10">
        <div className="max-w-md w-full cyber-dock-glass rounded-2xl p-7 sm:p-8 relative overflow-hidden space-y-6">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-indigo-400 to-teal-300" />

          <div className="text-center space-y-3">
            <div className="mx-auto max-w-[260px] rounded-xl bg-slate-950/75 p-2.5 border border-cyan-300/35 shadow-[0_0_24px_-10px_rgba(34,211,238,0.55)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-wordmark.png"
                alt="PROJECT X FILES — CLASSIFIED"
                className="w-full h-auto block mx-auto object-contain select-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/40 bg-cyan-500/15 px-3 py-1 font-mono text-[10px] tracking-[0.2em] text-cyan-100 uppercase">
              <Lock className="w-3 h-3 text-cyan-300" />
              SINGLE UNIFIED ADMIN PORTAL ACCESS
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              One unified live Administrator login for Case Studio, Master Hosting Protocols,
              Security Login Preview, Supabase Cloud Vault, and Sessions &amp; Governance Audit.
            </p>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-sky-200 mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="cyber-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-sky-200 mb-1.5">
                Administrator Passphrase
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="cyber-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-cyan-200 mb-1.5">
                Master Host Clearance Passcode{' '}
                <span className="text-slate-400">
                  {mfaPrompted ? '(REQUIRED)' : '(OPTIONAL · 30M ELEVATION)'}
                </span>
              </label>
              <input
                type="password"
                required={mfaPrompted}
                value={masterPasscode}
                onChange={(e) => setMasterPasscode(e.target.value)}
                placeholder="Seed default: MASTER-X-2026"
                className="cyber-input w-full rounded-xl px-3.5 py-2.5 text-sm font-mono border-cyan-400/45"
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-400/70 bg-rose-500/20 px-3.5 py-2.5 text-xs text-rose-100">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="cyber-dock-pill w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-50 px-4 py-3 font-mono text-xs font-bold uppercase tracking-[0.16em] text-slate-950 shadow-[0_0_26px_-4px_rgba(56,189,248,0.75)] cursor-pointer transition"
            >
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'VERIFYING CLEARANCE...' : 'OPEN ADMIN CYBER DOCK'}
            </button>
          </form>

          {hostStatus.allowDemoQuickLogin && (
            <div className="pt-4 border-t border-sky-400/20 space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
                ONE-CLICK ELEVATED ADMIN DEMO ACCESS
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void submitAdminLogin(
                    'admin@casefiles.local',
                    'AdminPassword123!',
                    'MASTER-X-2026',
                  )
                }
                className="cyber-kpi w-full text-left rounded-xl px-4 py-3 cursor-pointer"
              >
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-semibold text-white flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-cyan-300" />
                    Dir. Claire Mercer (Elevated Master Admin)
                  </span>
                  <span className="rounded bg-cyan-500/20 border border-cyan-300/40 px-1.5 py-0.5 text-[10px] text-cyan-100">
                    ADM-0001
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 mt-1">
                  Enters directly with 30-minute Master Host Clearance elevated automatically.
                </div>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
