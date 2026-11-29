'use client';

import React from 'react';
import {
  Play,
  Clock,
  FileSearch,
  Bookmark,
  Lock,
  Network,
  CalendarClock,
  Gavel,
  ShieldAlert,
  MapPin,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import { formatDurationHms, type DashboardPayload } from '@/lib/client-types';
import type { NavSectionId } from '@/lib/types';

export default function CaseOverviewView({
  data,
  remainingSeconds,
  starting,
  onStartInvestigation,
  onNavigate,
}: {
  data: DashboardPayload;
  remainingSeconds: number;
  starting: boolean;
  onStartInvestigation: () => Promise<void>;
  onNavigate: (section: NavSectionId) => void;
}) {
  const c = data.case;
  const totalEvidence = data.evidence.length;
  const reviewedCount = data.session.viewedEvidenceIds.length;
  const bookmarkedCount = data.session.bookmarkedEvidenceIds.length;
  const lockedCount = data.evidence.filter((e) => e.accessRules?.locked).length;
  const progressPct = totalEvidence > 0 ? Math.round((reviewedCount / totalEvidence) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Mission Header & Explicit Timer Start Gate */}
      <div className="cyber-dock-glass rounded-2xl p-5 sm:p-6 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-indigo-400 to-teal-300" />

        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100 font-semibold">
                {c.caseNumber}
              </span>
              <span className="text-sky-200 tracking-wider uppercase">{c.classification}</span>
              {data.isPreview && (
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/55 text-amber-200">
                  ADMIN PREVIEW MODE
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-semibold text-white tracking-tight">
              {c.title}
            </h1>
            {c.subtitle && <p className="text-sm text-cyan-200">{c.subtitle}</p>}

            <div className="flex flex-wrap items-center gap-4 pt-1 font-mono text-[11px] text-slate-200">
              {c.incidentLocation && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-cyan-300" /> {c.incidentLocation}
                </span>
              )}
              {c.incidentDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-300" /> {c.incidentDate}
                </span>
              )}
            </div>
          </div>

          {/* Authoritative Clock Status Panel */}
          <div className="cyber-kpi rounded-xl p-4 min-w-[260px] shrink-0 space-y-3">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider">
              <span className="text-sky-200/80 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-cyan-300" />
                OPERATIONAL CLOCK
              </span>
              <span
                className={
                  data.timer.status === 'active'
                    ? 'text-emerald-300 font-semibold'
                    : data.timer.status === 'expired'
                      ? 'text-rose-300 font-semibold'
                      : data.timer.status === 'submitted'
                        ? 'text-cyan-200 font-semibold'
                        : 'text-amber-200 font-semibold'
                }
              >
                {data.timer.status.replace('_', ' ').toUpperCase()}
              </span>
            </div>

            <div className="font-mono text-3xl font-bold tracking-wider text-white">
              {formatDurationHms(remainingSeconds)}
            </div>

            {data.timer.status === 'not_started' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={starting}
                  onClick={onStartInvestigation}
                  className="cyber-dock-pill w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-50 px-4 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_20px_-4px_rgba(56,189,248,0.75)] transition cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {starting ? 'INITIALIZING CLOCK...' : 'BEGIN INVESTIGATION'}
                </button>
                <p className="text-[10px] text-slate-300 leading-snug">
                  Server clock begins ONLY when you click Start and continues across refresh or
                  logout.
                </p>
              </div>
            ) : (
              <div className="space-y-1 font-mono text-[10px] text-slate-300">
                {data.timer.deadlineAt && (
                  <div>DEADLINE: {new Date(data.timer.deadlineAt).toLocaleTimeString()}</div>
                )}
                {data.timer.totalExtensionSeconds > 0 && (
                  <div className="text-emerald-300">
                    ADMIN EXTENSION: +{Math.round(data.timer.totalExtensionSeconds / 60)} MIN
                  </div>
                )}
                <div>
                  POLICY:{' '}
                  {c.expiryPolicy === 'allow_late_penalty'
                    ? `Late penalty (-${c.latePenaltyPercent}%)`
                    : c.expiryPolicy === 'hard_lock'
                      ? 'Hard lock on expiry'
                      : 'Lock on expiry'}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* KPI Telemetry Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="cyber-kpi rounded-xl p-4">
          <div className="font-mono text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>ARCHIVE REVIEWED</span>
            <FileSearch className="w-3.5 h-3.5 text-cyan-300" />
          </div>
          <div className="font-mono text-xl font-bold text-white mt-1">
            {reviewedCount} / {totalEvidence}
          </div>
          <div className="mt-2 h-1.5 rounded-full bg-slate-900/80 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        <div className="cyber-kpi rounded-xl p-4">
          <div className="font-mono text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>BOOKMARKED CLUES</span>
            <Bookmark className="w-3.5 h-3.5 text-amber-300" />
          </div>
          <div className="font-mono text-xl font-bold text-white mt-1">{bookmarkedCount}</div>
          <div className="font-mono text-[10px] text-slate-300 mt-1">Pinned for comparison</div>
        </div>

        <div className="cyber-kpi rounded-xl p-4">
          <div className="font-mono text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>SEALED VAULTS</span>
            <Lock className="w-3.5 h-3.5 text-rose-300" />
          </div>
          <div className="font-mono text-xl font-bold text-white mt-1">{lockedCount}</div>
          <div className="font-mono text-[10px] text-slate-300 mt-1">
            {lockedCount > 0 ? 'Encrypted clues remaining' : 'All vaults decrypted'}
          </div>
        </div>

        <div className="cyber-kpi rounded-xl p-4">
          <div className="font-mono text-[10px] text-sky-200/80 flex items-center justify-between">
            <span>BOARD &amp; NOTES</span>
            <Network className="w-3.5 h-3.5 text-indigo-300" />
          </div>
          <div className="font-mono text-xl font-bold text-white mt-1">
            {data.workspace.boardState.nodes.length} / {data.workspace.notebookEntries.length}
          </div>
          <div className="font-mono text-[10px] text-slate-300 mt-1">Board pins / Field notes</div>
        </div>
      </div>

      {/* Victim Dossier + Executive Case Briefing */}
      <div className="grid lg:grid-cols-12 gap-4">
        {/* Victim File Card */}
        <div className="lg:col-span-4 cyber-dock-glass-crimson rounded-2xl p-5 space-y-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-rose-200 flex items-center gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 text-rose-300" />
            VICTIM INTELLIGENCE FILE
          </div>

          {c.victimPhotoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={c.victimPhotoUrl}
              alt={c.victimName}
              className="w-full max-w-[220px] mx-auto rounded-xl border border-rose-300/35 bg-slate-950/70"
            />
          )}

          <div>
            <div className="text-lg font-semibold text-white">{c.victimName}</div>
            <p className="text-xs text-slate-200 mt-1.5 leading-relaxed">{c.victimSummary}</p>
          </div>

          {c.metadata?.tags?.length ? (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t border-rose-300/20">
              {c.metadata.tags.map((t) => (
                <span
                  key={t}
                  className="font-mono text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-300/35 text-rose-100"
                >
                  {t}
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {/* Operational Briefing */}
        <div className="lg:col-span-8 cyber-dock-glass rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-sky-400/20 pb-3">
            <span className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold">
              OPERATIONAL BRIEFING &amp; MANDATE
            </span>
            {c.metadata?.agencyName && (
              <span className="font-mono text-[10px] text-slate-300">{c.metadata.agencyName}</span>
            )}
          </div>

          <div className="space-y-3 text-sm text-slate-200 leading-relaxed whitespace-pre-line">
            {c.briefingMarkdown || c.summary}
          </div>

          {/* Quick Action Command Strip */}
          <div className="pt-4 border-t border-sky-400/20 grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { id: 'original_case_files' as const, label: 'Read Case Files', icon: FileSearch },
              { id: 'crime_scene' as const, label: 'Inspect Crime Scene', icon: AlertCircle },
              { id: 'detective_board' as const, label: 'Detective Board', icon: Network },
              {
                id: 'timeline_reconstruction' as const,
                label: 'Build Timeline',
                icon: CalendarClock,
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className="cyber-kpi rounded-xl px-3.5 py-3 text-left transition cursor-pointer"
                >
                  <Icon className="w-4 h-4 text-cyan-300 mb-1.5" />
                  <div className="font-mono text-[11px] font-semibold text-white">
                    {item.label}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="pt-1 flex justify-end">
            <button
              type="button"
              onClick={() => onNavigate('final_accusation')}
              className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl border border-rose-400/65 bg-rose-500/20 hover:bg-rose-500/35 px-4 py-2 font-mono text-xs font-semibold text-rose-100 hover:text-white transition cursor-pointer"
            >
              <Gavel className="w-3.5 h-3.5" />
              PROCEED TO FINAL ACCUSATION TERMINAL
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
