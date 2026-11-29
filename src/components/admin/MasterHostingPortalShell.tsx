'use client';

import React, { useCallback, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FolderKanban, LogOut, Shield } from 'lucide-react';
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
    <div className="min-h-screen bg-[#060910]/76 backdrop-blur-[2px] text-[#e8ecf2] flex flex-col">
      {/* Standalone Master Hosting Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#223047] bg-[#080c14]/92 backdrop-blur-md px-5 sm:px-8 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded border border-[#2a3345] bg-[#131722] hover:border-[#22d3ee] px-2.5 py-1.5 font-mono text-[11px] text-[#cbd5e1] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> HOME
          </Link>
          <BrandLogo
            variant="wordmark"
            size="sm"
            subtitle="MASTER HOSTING & SECURITY CONTROL CENTER"
            className="cyborg-logo-glow"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px]">
          <span
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[10px] uppercase ${
              hostProtocol?.lockdownLevel === 'lockdown'
                ? 'border-[#dc2626] bg-[#9e1b24]/30 text-[#fca5a5]'
                : hostProtocol?.lockdownLevel === 'elevated'
                  ? 'border-[#e3a74c] bg-[#c88a2e]/20 text-[#fcd34d]'
                  : 'border-[#22d3ee]/45 bg-[#0b1622] text-[#67e8f9]'
            }`}
          >
            <Shield className="w-3 h-3" />
            PROTOCOL v{hostProtocol?.protocolVersion ?? 1} ·{' '}
            {hostProtocol?.lockdownLevel ?? 'normal'}
            {masterElevated ? ' · ELEVATED' : ''}
          </span>

          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 rounded border border-[#c88a2e]/60 bg-[#c88a2e]/15 hover:bg-[#c88a2e]/25 px-3 py-1.5 font-mono text-xs text-[#e3a74c] font-semibold transition"
          >
            <FolderKanban className="w-3.5 h-3.5" /> CASE STUDIO &amp; SUPABASE CMS
          </Link>

          <span className="hidden md:inline text-[#7f8ca1]">
            {adminUser.displayName} ({adminUser.badgeNumber})
          </span>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-1.5 rounded border border-[#2a384f] hover:border-[#dc2626] bg-[#0e1420] px-2.5 py-1.5 font-mono text-xs text-[#9aa5b8] hover:text-white cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-5 sm:px-8 py-7">
        <AdminMasterHostTab onProtocolChanged={handleProtocolChanged} />
      </main>
    </div>
  );
}
