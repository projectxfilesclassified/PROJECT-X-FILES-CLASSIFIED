'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Clock,
  Gavel,
  ShieldAlert,
  RotateCcw,
  ArrowLeft,
  CheckCircle2,
  Lock,
  CreditCard,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import type { RenewalLockoutInfo } from '@/lib/client-types';

function formatPrice(priceCents: number, currency: string): string {
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format((priceCents || 0) / 100);
  } catch {
    return `$${((priceCents || 0) / 100).toFixed(2)}`;
  }
}

export default function CaseRenewalPortal({
  info,
  onRenewed,
}: {
  info: RenewalLockoutInfo;
  onRenewed: () => Promise<void>;
}) {
  const [renewing, setRenewing] = useState(false);
  const [error, setError] = useState('');

  const isTimeout = info.reason === 'timeout';
  const formattedPrice = formatPrice(info.priceCents, info.currency);

  async function handlePayRenewal() {
    setError('');
    setRenewing(true);
    try {
      const res = await fetch(`/api/cases/${info.caseId}/renew`, {
        method: 'POST',
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error || 'Renewal payment could not be verified.');
        return;
      }
      await onRenewed();
    } catch {
      setError('Network error processing case renewal. Please try again.');
    } finally {
      setRenewing(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col text-[#f1f5f9]">
      {/* Minimal Unified Top Bar */}
      <header className="cyber-dock-header h-14 shrink-0 px-4 sm:px-6 flex items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2 hover:opacity-90 transition">
          <BrandLogo variant="wordmark" size="sm" className="cyborg-logo-glow" />
        </Link>

        <Link
          href="/"
          className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-slate-800/75 hover:border-cyan-300 px-3 py-1.5 font-mono text-[11px] text-sky-100 hover:text-white transition"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          CASE DIRECTORY
        </Link>
      </header>

      {/* Center Renewal Portal Stage */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-2xl cyber-dock-glass-crimson rounded-2xl overflow-hidden shadow-[0_0_55px_-12px_rgba(244,63,94,0.5)] relative">
          <div
            className={`h-1.5 bg-gradient-to-r ${
              isTimeout
                ? 'from-amber-300 via-rose-400 to-cyan-400'
                : 'from-rose-500 via-red-400 to-amber-300'
            }`}
          />

          <div className="p-6 sm:p-8 space-y-6">
            {/* Lockout Status Banner */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div
                  className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${
                    isTimeout
                      ? 'bg-amber-500/20 border-amber-300/60 text-amber-200'
                      : 'bg-rose-500/20 border-rose-400/65 text-rose-200'
                  }`}
                >
                  {isTimeout ? <Clock className="w-6 h-6" /> : <Gavel className="w-6 h-6" />}
                </div>
                <div>
                  <div className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-rose-200 font-semibold">
                    <Lock className="w-3.5 h-3.5 text-rose-300" />
                    {isTimeout
                      ? 'OPERATIONAL TIMER EXPIRED — CASE SEALED'
                      : 'WRONG FINAL ACCUSATION — EXITED FROM GAME WINDOW'}
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight mt-1">
                    Case Access Renewal Portal
                  </h1>
                </div>
              </div>

              <span className="font-mono text-[11px] font-bold px-3 py-1 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100">
                {info.caseNumber}
              </span>
            </div>

            {/* Reason Summary Card */}
            <div className="rounded-xl border border-rose-400/35 bg-slate-950/65 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">{info.caseTitle}</span>
                {info.lastScore !== null && (
                  <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full border border-rose-400/55 bg-rose-500/20 text-rose-100">
                    LAST VERDICT: {info.lastRank || 'WARRANT REJECTED'} ({info.lastScore}/100)
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-200 leading-relaxed">{info.message}</p>
              <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-[10px] text-slate-400">
                {info.expiredAt && (
                  <span>EXPIRED AT: {new Date(info.expiredAt).toLocaleString()}</span>
                )}
                {info.failedAt && (
                  <span>SESSION TERMINATED: {new Date(info.failedAt).toLocaleString()}</span>
                )}
                <span>CONFIDENTIAL CASE SOLUTION REMAINS SEALED</span>
              </div>
            </div>

            {/* Renewal Package Details */}
            <div className="cyber-kpi rounded-2xl p-5 space-y-4 border border-cyan-300/35">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-400/20 pb-3.5">
                <div>
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
                    CASE RENEWAL ACCESS PASS
                  </div>
                  <div className="text-sm text-slate-200 mt-0.5">
                    Unlock a fresh paid investigation attempt for {info.caseTitle}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-mono text-2xl font-bold text-white">{formattedPrice}</div>
                  <div className="font-mono text-[10px] text-sky-200/80 uppercase">
                    ONE-TIME RENEWAL FEE ({info.currency})
                  </div>
                </div>
              </div>

              <ul className="grid sm:grid-cols-3 gap-2.5 text-xs text-slate-200">
                <li className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-3 space-y-1">
                  <div className="font-mono text-[10px] text-cyan-200 flex items-center gap-1 font-semibold">
                    <Clock className="w-3.5 h-3.5 text-cyan-300" /> FRESH TIMER
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Full investigation clock restarts only after you accept the case-entry
                    disclaimer.
                  </p>
                </li>
                <li className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-3 space-y-1">
                  <div className="font-mono text-[10px] text-emerald-200 flex items-center gap-1 font-semibold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" /> CLEAN WORKSPACE
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Resets sealed vaults, detective board, timeline, and dossier notes cleanly.
                  </p>
                </li>
                <li className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-3 space-y-1">
                  <div className="font-mono text-[10px] text-amber-200 flex items-center gap-1 font-semibold">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-300" /> NEW WARRANT
                  </div>
                  <p className="text-[11px] text-slate-300 leading-snug">
                    Grants one new Final Accusation opportunity under the same case rules.
                  </p>
                </li>
              </ul>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-400/70 bg-rose-500/20 px-4 py-2.5 font-mono text-xs text-rose-100">
                {error}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <Link
                href="/"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 px-4 py-2.5 font-mono text-xs text-sky-100 hover:text-white transition"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                RETURN TO DIRECTORY
              </Link>

              <button
                type="button"
                disabled={renewing}
                onClick={handlePayRenewal}
                className="cyber-dock-pill inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-60 px-6 py-3 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_24px_-4px_rgba(56,189,248,0.85)] transition cursor-pointer"
              >
                {renewing ? (
                  <>
                    <RotateCcw className="w-4 h-4 animate-spin" />
                    PROCESSING RENEWAL...
                  </>
                ) : (
                  <>
                    <CreditCard className="w-4 h-4" />
                    PAY RENEWAL ({formattedPrice}) &amp; RE-ENTER CASE
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
