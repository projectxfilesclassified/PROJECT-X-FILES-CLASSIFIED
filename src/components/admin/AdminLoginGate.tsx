'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, KeyRound, Lock, LogOut, Radio, ShieldAlert, ShieldCheck } from 'lucide-react';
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
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full cyborg-panel rounded-xl border border-[#dc2626]/70 p-7 text-center space-y-5 relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#dc2626] via-[#e3a74c] to-[#22d3ee]" />

          <div className="flex justify-center">
            <BrandLogo variant="wordmark" size="md" className="cyborg-logo-glow" />
          </div>

          <div className="inline-flex items-center gap-2 rounded border border-[#dc2626]/60 bg-[#9e1b24]/25 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.18em] text-[#fca5a5]">
            <ShieldAlert className="w-3.5 h-3.5" />
            RBAC ACCESS DENIED — ADMINISTRATOR ROLE REQUIRED
          </div>

          <p className="text-xs sm:text-sm text-[#a6b2c6] leading-relaxed">
            Currently signed in as <strong className="text-white">{currentUser.displayName}</strong>{' '}
            (<span className="font-mono text-[#67e8f9]">{currentUser.role}</span> ·{' '}
            <span className="font-mono">{currentUser.badgeNumber}</span>). Only Master Host
            Administrator accounts may enter the Admin Portal &amp; Confidential Solution Vault.
          </p>

          <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={handleSignOutToSwitch}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded bg-[#9e1b24] hover:bg-[#b8202b] disabled:opacity-50 px-4 py-2.5 font-mono text-xs font-semibold uppercase tracking-wider text-white cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              SWITCH TO ADMIN LOGIN
            </button>
            <Link
              href="/"
              className="flex-1 inline-flex items-center justify-center gap-2 rounded border border-[#2a384f] bg-[#0e1420] hover:border-[#22d3ee] px-4 py-2.5 font-mono text-xs text-[#cbd5e1] transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> CASE DIRECTORY
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Case 2: Unauthenticated direct visit to /admin — dedicated Master Host Admin Portal Login Gate
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-[#223047]/80 bg-[#060910]/88 backdrop-blur-md px-5 sm:px-8 py-3 flex items-center justify-between gap-4">
        <Link href="/" className="hover:opacity-95 transition">
          <BrandLogo
            variant="wordmark"
            size="sm"
            subtitle="MASTER HOST & ADMINISTRATOR PORTAL"
            className="cyborg-logo-glow"
          />
        </Link>

        <div className="flex items-center gap-2.5 font-mono text-[10px]">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded border border-[#22d3ee]/40 bg-[#0b1520] px-2.5 py-1 text-[#67e8f9] uppercase">
            <Radio className="w-3 h-3 animate-pulse text-[#22d3ee]" />
            HOST PROTOCOL v{hostStatus.protocolVersion} · {hostStatus.lockdownLevel}
          </span>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded border border-[#2a384f] bg-[#0e1420] hover:border-[#22d3ee] px-3 py-1.5 text-xs text-[#cbd5e1] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> PUBLIC SITE
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-12">
        <div className="max-w-md w-full cyborg-panel cyborg-panel-glow rounded-xl p-7 sm:p-8 relative overflow-hidden space-y-6">
          <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#22d3ee] via-[#dc2626] to-[#e3a74c]" />

          <div className="text-center space-y-3">
            <div className="mx-auto max-w-[260px] rounded bg-[#05070b] p-2 border border-[#223047]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-wordmark.png"
                alt="PROJECT X FILES — CLASSIFIED"
                className="w-full h-auto block mx-auto object-contain select-none"
              />
            </div>

            <div className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.22em] text-[#67e8f9] uppercase">
              <Lock className="w-3 h-3 text-[#22d3ee]" />
              MASTER HOST ADMINISTRATOR AUTHENTICATION
            </div>
            <p className="text-xs text-[#9aa5b8]">
              Authenticate with Administrator credentials to open the Master Hosting Control Plane,
              Security Login Preview Console, and Case CMS.
            </p>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[#9aa5b8] mb-1.5">
                Administrator Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded border border-[#2a384f] bg-[#070a10]/90 px-3 py-2 text-sm text-[#e8ecf2] font-mono focus:border-[#22d3ee] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[#9aa5b8] mb-1.5">
                Administrator Passphrase
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded border border-[#2a384f] bg-[#070a10]/90 px-3 py-2 text-sm text-[#e8ecf2] font-mono focus:border-[#22d3ee] focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-mono text-[10px] uppercase tracking-wider text-[#67e8f9] mb-1.5">
                Master Host Clearance Passcode{' '}
                <span className="text-[#72829b]">
                  {mfaPrompted ? '(REQUIRED)' : '(OPTIONAL — ELEVATES SESSION 30M)'}
                </span>
              </label>
              <input
                type="password"
                required={mfaPrompted}
                value={masterPasscode}
                onChange={(e) => setMasterPasscode(e.target.value)}
                placeholder="Seed default: MASTER-X-2026"
                className="w-full rounded border border-[#22d3ee]/45 bg-[#070a10]/90 px-3 py-2 text-sm text-[#e8ecf2] font-mono focus:border-[#22d3ee] focus:outline-none"
              />
            </div>

            {error && (
              <div className="rounded border border-[#dc2626] bg-[#9e1b24]/20 px-3 py-2 text-xs text-[#fca5a5]">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2 rounded bg-[#9e1b24] hover:bg-[#b8202b] disabled:opacity-50 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.16em] text-white shadow-lg shadow-[#9e1b24]/30 cursor-pointer transition"
            >
              <ShieldCheck className="w-4 h-4" />
              {busy ? 'VERIFYING CLEARANCE...' : 'OPEN ADMIN PORTAL'}
            </button>
          </form>

          {hostStatus.allowDemoQuickLogin && (
            <div className="pt-4 border-t border-[#222f43] space-y-2">
              <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#7f8ca1] flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-[#22d3ee]" />
                INSTANT MASTER ADMIN DEMO ACCESS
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
                className="w-full text-left rounded-lg border border-[#22d3ee]/45 bg-[#0a1522]/90 hover:border-[#22d3ee] px-3.5 py-2.5 transition cursor-pointer"
              >
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="font-semibold text-white">
                    Dir. Claire Mercer (Elevated Master Admin)
                  </span>
                  <span className="text-[10px] text-[#67e8f9]">ADM-0001</span>
                </div>
                <div className="text-[11px] text-[#8fa1bd] mt-0.5">
                  Signs in directly to /admin with 30-minute Master Host elevation active.
                </div>
              </button>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
