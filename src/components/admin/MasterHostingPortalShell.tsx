'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FolderKanban, LogOut, Shield, Sparkles } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import AdminMasterHostTab from '@/components/admin/AdminMasterHostTab';
import type { ClientUser } from '@/lib/client-types';
import type { MasterHostProtocolView } from '@/lib/types';

export default function MasterHostingPortalShell({ adminUser }: { adminUser: ClientUser }) {
  const [hostProtocol, setHostProtocol] = useState<MasterHostProtocolView | null>(null);
  const [masterElevated, setMasterElevated] = useState(false);

  const handleProtocolChanged = useCallback(
    (p: MasterHostProtocolView, elevated: boolean) => {
      setHostProtocol(p);
      setMasterElevated(elevated);
    },
    [],
  );

  async function handleSignOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/admin/master-hosting';
  }

  return (
    <div className="min-h-screen cyber-dock-shell text-[#f1f5f9] flex flex-col">
      {/* Luminous Neon Cyber Dock Top Bar */}
      <header className="cyber-dock-header sticky top-0 z-30 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 hover:bg-slate-700/80 px-3 py-1.5 font-mono text-[11px] text-sky-100 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" /> HOME
          </Link>
          <BrandLogo
            variant="wordmark"
            size="sm"
            subtitle="NEON CYBER DOCK // MASTER HOSTING & SECURITY"
            className="cyborg-logo-glow"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] uppercase font-semibold ${
              hostProtocol?.lockdownLevel === 'lockdown'
                ? 'border-rose-400/70 bg-rose-500/20 text-rose-100 shadow-[0_0_16px_-4px_rgba(244,63,94,0.65)]'
                : hostProtocol?.lockdownLevel === 'elevated'
                  ? 'border-amber-300/70 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_-4px_rgba(251,191,36,0.5)]'
                  : 'border-cyan-300/55 bg-cyan-500/15 text-cyan-100 shadow-[0_0_16px_-4px_rgba(34,211,238,0.5)]'
            }`}
          >
            <Shield className="w-3.5 h-3.5" />
            PROTOCOL v{hostProtocol?.protocolVersion ?? 1} ·{' '}
            {hostProtocol?.lockdownLevel ?? 'normal'}
            {masterElevated && (
              <span className="inline-flex items-center gap-1 ml-1 rounded bg-emerald-400/25 border border-emerald-300/50 px-1.5 py-0.5 text-[9px] text-emerald-100">
                <Sparkles className="w-2.5 h-2.5" /> ELEVATED
              </span>
            )}
          </span>

          <Link
            href="/admin"
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-indigo-300/55 bg-gradient-to-r from-cyan-500/20 via-sky-500/20 to-indigo-500/25 hover:from-cyan-400/30 hover:to-indigo-400/35 px-3.5 py-1.5 font-mono text-[11px] text-sky-100 font-semibold shadow-[0_0_20px_-6px_rgba(56,189,248,0.6)] transition"
          >
            <FolderKanban className="w-3.5 h-3.5 text-cyan-300" /> CASE STUDIO &amp; SUPABASE CMS
          </Link>

          <span className="hidden xl:inline-flex items-center gap-2 rounded-lg border border-sky-400/25 bg-slate-800/60 px-3 py-1.5 text-sky-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            {adminUser.displayName} · {adminUser.badgeNumber}
          </span>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-500/40 hover:border-rose-400 bg-slate-800/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 hover:text-rose-200 cursor-pointer transition"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <AdminMasterHostTab onProtocolChanged={handleProtocolChanged} />
      </main>
    </div>
  );
}
