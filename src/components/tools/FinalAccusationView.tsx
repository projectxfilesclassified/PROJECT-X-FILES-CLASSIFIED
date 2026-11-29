'use client';

import React, { useMemo, useState } from 'react';
import {
  Gavel,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Award,
  Clock,
  Lock,
  FileCheck2,
} from 'lucide-react';
import {
  formatDurationHms,
  type ClientEvidence,
  type ClientSubmission,
  type ClientSuspect,
  type ClientTimelineEvent,
  type RenewalLockoutInfo,
} from '@/lib/client-types';
import type { ServerTimerSnapshot } from '@/lib/engine/timer';
import type { AccusationDraft, ScoringConfig } from '@/lib/types';

export default function FinalAccusationView({
  caseId,
  suspects,
  allEvidence,
  timelineEvents,
  orderedTimelineIds,
  bookmarkedIds,
  scoringWeights,
  maxAttempts,
  timer,
  draft,
  submissions,
  onUpdateDraft,
  onStartInvestigation,
  onSubmissionComplete,
  onExitForRenewal,
  onNavigateTimeline,
  lockoutExempt = false,
}: {
  caseId: string;
  suspects: ClientSuspect[];
  allEvidence: ClientEvidence[];
  timelineEvents: ClientTimelineEvent[];
  orderedTimelineIds: string[];
  bookmarkedIds: string[];
  scoringWeights: ScoringConfig['weights'];
  maxAttempts: number;
  timer: ServerTimerSnapshot;
  draft: AccusationDraft;
  submissions: ClientSubmission[];
  onUpdateDraft: (next: AccusationDraft) => void;
  onStartInvestigation: () => Promise<void>;
  onSubmissionComplete: (submission: ClientSubmission, updatedTimer: ServerTimerSnapshot) => void;
  onExitForRenewal?: (info: RenewalLockoutInfo) => void;
  onNavigateTimeline?: () => void;
  lockoutExempt?: boolean;
}) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [onlyBookmarkedEv, setOnlyBookmarkedEv] = useState(false);

  const primarySuspects = useMemo(
    () => suspects.filter((s) => s.roleType === 'suspect'),
    [suspects],
  );

  const effectiveTimeline = useMemo(() => {
    const base = orderedTimelineIds.length > 0 ? orderedTimelineIds : timelineEvents.map((t) => t.id);
    return base
      .map((id) => timelineEvents.find((t) => t.id === id))
      .filter((t): t is ClientTimelineEvent => Boolean(t));
  }, [orderedTimelineIds, timelineEvents]);

  const latestSubmission = submissions[0] ?? null;
  const attemptsExhausted = submissions.length >= maxAttempts;

  const readyChecks = {
    killer: Boolean(draft.accusedSuspectId),
    motive: draft.motiveExplanation.trim().length >= 15,
    method: draft.methodExplanation.trim().length >= 15,
    timeline: effectiveTimeline.length >= 1,
    evidence: draft.supportingEvidenceIds.length >= 1,
  };
  const allReady = Object.values(readyChecks).every(Boolean);

  function toggleEvidence(id: string) {
    const exists = draft.supportingEvidenceIds.includes(id);
    onUpdateDraft({
      ...draft,
      supportingEvidenceIds: exists
        ? draft.supportingEvidenceIds.filter((x) => x !== id)
        : [...draft.supportingEvidenceIds, id],
    });
  }

  async function submitAccusation() {
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/cases/${caseId}/accusation`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          accusedSuspectId: draft.accusedSuspectId,
          motiveExplanation: draft.motiveExplanation,
          methodExplanation: draft.methodExplanation,
          reconstructedTimeline: effectiveTimeline.map((t) => t.id),
          supportingEvidenceIds: draft.supportingEvidenceIds,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 403 && data.requiresRenewal && data.renewalInfo && onExitForRenewal) {
          setConfirmOpen(false);
          onExitForRenewal(data.renewalInfo as RenewalLockoutInfo);
          return;
        }
        setError(data.error || 'Submission rejected by server.');
        setConfirmOpen(false);
        return;
      }
      setConfirmOpen(false);
      if (data.exitedForRenewal && data.renewalInfo && onExitForRenewal) {
        onExitForRenewal(data.renewalInfo as RenewalLockoutInfo);
        return;
      }
      onSubmissionComplete(data.submission, data.timer);
    } catch {
      setError('Network error submitting accusation.');
    } finally {
      setSubmitting(false);
    }
  }

  // POST-SUBMISSION SERVER-SCORED EVALUATION REPORT
  if (latestSubmission && attemptsExhausted) {
    const accused = suspects.find((s) => s.id === latestSubmission.accusedSuspectId);
    const bd = latestSubmission.scoreBreakdown;
    return (
      <div className="space-y-5">
        <div
          className={`rounded-2xl p-6 relative overflow-hidden ${
            latestSubmission.passed ? 'cyber-dock-glass border-emerald-400/60' : 'cyber-dock-glass-crimson'
          }`}
        >
          <div
            className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${
              latestSubmission.passed
                ? 'from-emerald-400 via-cyan-400 to-teal-300'
                : 'from-rose-400 via-amber-300 to-cyan-300'
            }`}
          />
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-[0.22em] text-cyan-200">
                SERVER-AUTHORITATIVE CASE EVALUATION REPORT
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold text-white mt-1 flex items-center gap-2.5">
                {latestSubmission.passed ? (
                  <Award className="w-7 h-7 text-emerald-300" />
                ) : (
                  <XCircle className="w-7 h-7 text-rose-300" />
                )}
                {latestSubmission.rank}
              </h1>
              <p className="text-xs font-mono text-slate-300 mt-1">
                ACCUSED: {accused?.fullName ?? 'Unknown'} · ELAPSED:{' '}
                {formatDurationHms(latestSubmission.elapsedSeconds)}
                {latestSubmission.isLate && (
                  <span className="text-rose-300 ml-2">
                    (LATE SUBMISSION PENALTY: -{bd.latePenaltyApplied} PTS)
                  </span>
                )}
              </p>
            </div>

            <div className="text-right">
              <div className="font-mono text-4xl font-bold text-white">
                {latestSubmission.totalScore}
                <span className="text-lg text-slate-300">/100</span>
              </div>
              <div
                className={`font-mono text-xs uppercase font-semibold ${
                  latestSubmission.passed ? 'text-emerald-300' : 'text-rose-200'
                }`}
              >
                {latestSubmission.passed ? 'WARRANT APPROVED' : 'WARRANT REJECTED'}
              </div>
            </div>
          </div>
        </div>

        {/* Category Breakdown */}
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {bd.items.map((item) => {
            const pct = item.maxScore > 0 ? Math.round((item.score / item.maxScore) * 100) : 0;
            return (
              <div key={item.category} className="cyber-kpi rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between font-mono text-xs">
                  <span className="text-white font-semibold">{item.label}</span>
                  <span className="text-cyan-200 font-bold">
                    {item.score}/{item.maxScore}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-900/80 overflow-hidden">
                  <div
                    className={`h-full ${
                      pct >= 75
                        ? 'bg-emerald-400'
                        : pct >= 40
                          ? 'bg-amber-400'
                          : 'bg-rose-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <p className="text-xs text-slate-300 leading-snug">{item.feedback}</p>
                {item.matchedDetails.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {item.matchedDetails.map((d, i) => (
                      <span
                        key={i}
                        className="font-mono text-[9px] px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-300/40 text-emerald-100"
                      >
                        ✓ {d}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Official Confidential Debrief (Revealed ONLY post-submission!) */}
        <div className="cyber-dock-glass rounded-2xl border-amber-300/45 p-6 space-y-4">
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-amber-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300" />
            DECLASSIFIED OFFICIAL CASE SOLUTION DEBRIEF
          </div>
          <p className="text-sm text-slate-200 leading-relaxed">{bd.solutionNarrative}</p>
          <div className="grid md:grid-cols-3 gap-3 pt-2 border-t border-sky-400/20 text-xs">
            <div className="cyber-kpi rounded-xl p-3">
              <div className="font-mono text-[10px] text-rose-300 uppercase">PERPETRATOR</div>
              <div className="font-semibold text-white mt-1">{bd.canonicalKillerName}</div>
            </div>
            <div className="cyber-kpi rounded-xl p-3">
              <div className="font-mono text-[10px] text-amber-200 uppercase">
                ESTABLISHED MOTIVE
              </div>
              <div className="text-slate-200 mt-1 leading-snug">{bd.canonicalMotive}</div>
            </div>
            <div className="cyber-kpi rounded-xl p-3">
              <div className="font-mono text-[10px] text-cyan-200 uppercase">
                ESTABLISHED METHOD
              </div>
              <div className="text-slate-200 mt-1 leading-snug">{bd.canonicalMethod}</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="cyber-dock-glass-crimson rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-rose-400 via-amber-300 to-cyan-300" />
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-rose-200 flex items-center gap-1.5">
            <Gavel className="w-3.5 h-3.5 text-rose-300" />
            FORMAL ARREST WARRANT &amp; PROSECUTION BRIEF
          </div>
          <h1 className="text-xl font-semibold text-white mt-1">Final Accusation Terminal</h1>
          <p className="text-xs text-slate-200 mt-1">
            All five components are evaluated server-side against the sealed forensic solution.{' '}
            {lockoutExempt ? (
              <span className="text-emerald-200 font-semibold">
                Test / Admin account exempt from wrong-guess renewal lockout.
              </span>
            ) : (
              <span className="text-amber-200 font-semibold">
                One-time opportunity — a wrong guess exits the game window and requires renewal to
                replay.
              </span>
            )}
          </p>
        </div>

        <div className="cyber-kpi font-mono text-[11px] rounded-xl px-4 py-2.5 space-y-0.5 text-right">
          <div className="text-sky-200/80">SCORING RUBRIC (100 PTS)</div>
          <div className="text-cyan-200">
            Killer {scoringWeights.killer} · Motive {scoringWeights.motive} · Method{' '}
            {scoringWeights.method} · Timeline {scoringWeights.timeline} · Evidence{' '}
            {scoringWeights.evidence}
          </div>
        </div>
      </div>

      {/* Explicit Timer Start Guard */}
      {timer.status === 'not_started' && (
        <div className="cyber-dock-glass rounded-2xl border-amber-300/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-100">
            <Clock className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              Your server-authoritative investigation clock has not started yet. Start the
              investigation before filing a formal accusation.
            </span>
          </div>
          <button
            type="button"
            onClick={onStartInvestigation}
            className="cyber-dock-pill rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 hover:brightness-110 text-slate-950 font-mono text-xs font-bold uppercase px-4 py-2 cursor-pointer"
          >
            START INVESTIGATION CLOCK
          </button>
        </div>
      )}

      {timer.isExpired && !timer.canSubmit && (
        <div className="cyber-dock-glass-crimson rounded-2xl p-4 flex items-center gap-2.5 text-xs text-rose-100">
          <Lock className="w-4 h-4 shrink-0 text-rose-300" />
          Investigation deadline has expired under hard-lock policy. Contact an Administrator to
          request a logged timer extension.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-400/70 bg-rose-500/20 px-4 py-3 text-xs font-mono text-rose-100">
          {error}
        </div>
      )}

      {/* 1. Killer Identification */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-cyan-200 font-semibold">
            1. IDENTIFY PRIMARY PERPETRATOR ({scoringWeights.killer} PTS)
          </h2>
          {readyChecks.killer && <CheckCircle2 className="w-4 h-4 text-emerald-300" />}
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {primarySuspects.map((s) => {
            const selected = draft.accusedSuspectId === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onUpdateDraft({ ...draft, accusedSuspectId: s.id })}
                className={`text-left rounded-xl border p-3 transition cursor-pointer ${
                  selected
                    ? 'border-rose-400 bg-rose-500/20 ring-1 ring-rose-400 shadow-[0_0_18px_-6px_rgba(244,63,94,0.65)]'
                    : 'border-sky-400/25 bg-slate-900/55 hover:border-cyan-300/50'
                }`}
              >
                <div className="flex items-center gap-3">
                  {s.photoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={s.photoUrl}
                      alt={s.fullName}
                      className="w-12 h-14 object-cover rounded-lg border border-sky-400/30"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] text-cyan-300">{s.suspectCode}</div>
                    <div className="text-sm font-semibold text-white truncate">{s.fullName}</div>
                    <div className="text-[11px] text-slate-300 truncate">{s.occupation}</div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2 & 3. Motive and Method Explanations */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="cyber-dock-glass rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-cyan-200 font-semibold">
              2. MOTIVE EXPLANATION ({scoringWeights.motive} PTS)
            </h2>
            {readyChecks.motive && <CheckCircle2 className="w-4 h-4 text-emerald-300" />}
          </div>
          <p className="text-[11px] text-slate-300">
            Explain why the perpetrator targeted the victim, citing underlying financial, legal, or
            personal pressures uncovered in the archive.
          </p>
          <textarea
            rows={5}
            value={draft.motiveExplanation}
            onChange={(e) => onUpdateDraft({ ...draft, motiveExplanation: e.target.value })}
            placeholder="Detail the perpetrator's decisive motive..."
            className="cyber-input w-full rounded-xl p-3 text-xs"
          />
          <div className="flex justify-end font-mono text-[10px]">
            <span className={readyChecks.motive ? 'text-emerald-300' : 'text-amber-200'}>
              {draft.motiveExplanation.trim().length} / 15 MIN CHARS
            </span>
          </div>
        </div>

        <div className="cyber-dock-glass rounded-2xl p-5 space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-cyan-200 font-semibold">
              3. METHOD &amp; EXECUTION ({scoringWeights.method} PTS)
            </h2>
            {readyChecks.method && <CheckCircle2 className="w-4 h-4 text-emerald-300" />}
          </div>
          <p className="text-[11px] text-slate-300">
            Detail how the crime was committed, including access mechanism, weapon or agent, and
            how the perpetrator attempted to conceal their tracks.
          </p>
          <textarea
            rows={5}
            value={draft.methodExplanation}
            onChange={(e) => onUpdateDraft({ ...draft, methodExplanation: e.target.value })}
            placeholder="Detail exact execution method, entry/exit, and staging..."
            className="cyber-input w-full rounded-xl p-3 text-xs"
          />
          <div className="flex justify-end font-mono text-[10px]">
            <span className={readyChecks.method ? 'text-emerald-300' : 'text-amber-200'}>
              {draft.methodExplanation.trim().length} / 15 MIN CHARS
            </span>
          </div>
        </div>
      </div>

      {/* 4. Reconstructed Timeline Confirmation */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-cyan-200 font-semibold">
            4. CONFIRMED TIMELINE SEQUENCE ({scoringWeights.timeline} PTS)
          </h2>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] text-slate-300 hidden sm:inline">
              SYNCED FROM TIMELINE TOOL
            </span>
            {onNavigateTimeline && (
              <button
                type="button"
                onClick={onNavigateTimeline}
                className="font-mono text-[10px] px-2.5 py-1 rounded-full border border-cyan-300/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100 cursor-pointer"
              >
                EDIT SEQUENCE →
              </button>
            )}
          </div>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {effectiveTimeline.map((ev, idx) => (
            <div key={ev.id} className="cyber-kpi rounded-xl px-3.5 py-2.5 text-xs">
              <div className="font-mono text-[10px] text-cyan-300">
                STEP #{idx + 1} · {ev.eventCode} ({ev.displayTime})
              </div>
              <div className="font-medium text-white mt-0.5 truncate">{ev.title}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Supporting Evidence Selection */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-cyan-200 font-semibold">
            5. SELECT DECISIVE SUPPORTING EVIDENCE ({scoringWeights.evidence} PTS)
          </h2>
          <div className="flex items-center gap-2">
            {bookmarkedIds.length > 0 && (
              <button
                type="button"
                onClick={() => setOnlyBookmarkedEv((v) => !v)}
                className={`font-mono text-[10px] px-2.5 py-1 rounded-full border cursor-pointer ${
                  onlyBookmarkedEv
                    ? 'border-amber-300/75 bg-amber-500/20 text-amber-100 font-semibold'
                    : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                }`}
              >
                ★ BOOKMARKED ({bookmarkedIds.length})
              </button>
            )}
            <span className="font-mono text-xs text-cyan-200 font-semibold">
              {draft.supportingEvidenceIds.length} SELECTED
            </span>
          </div>
        </div>
        <p className="text-[11px] text-slate-300">
          Cite the core forensic exhibits that prove guilt beyond reasonable doubt. Precision
          matters—avoid selecting unrelated exhibits.
        </p>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {allEvidence
            .filter((ev) => !onlyBookmarkedEv || bookmarkedIds.includes(ev.id))
            .map((ev) => {
              const selected = draft.supportingEvidenceIds.includes(ev.id);
              const isBookmarked = bookmarkedIds.includes(ev.id);
              return (
                <button
                  key={ev.id}
                  type="button"
                  disabled={ev.accessRules?.locked}
                  onClick={() => toggleEvidence(ev.id)}
                  className={`text-left rounded-xl border p-3 text-xs transition cursor-pointer disabled:opacity-40 ${
                    selected
                      ? 'border-cyan-300/75 bg-cyan-500/20 shadow-[0_0_16px_-6px_rgba(34,211,238,0.55)]'
                      : 'border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/45'
                  }`}
                >
                  <div className="flex items-center justify-between font-mono text-[10px]">
                    <span className="font-bold text-cyan-300">{ev.evidenceCode}</span>
                    <span className="flex items-center gap-1">
                      {ev.accessRules?.locked && <Lock className="w-3 h-3 text-rose-300" />}
                      {isBookmarked && <span className="text-amber-300">★</span>}
                      {selected && <FileCheck2 className="w-3.5 h-3.5 text-emerald-300" />}
                    </span>
                  </div>
                  <div className="text-white font-medium truncate mt-0.5">{ev.title}</div>
                </button>
              );
            })}
        </div>
      </div>

      {/* Submit Bar */}
      <div className="cyber-dock-bar rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
          {(
            [
              ['Killer', readyChecks.killer],
              ['Motive', readyChecks.motive],
              ['Method', readyChecks.method],
              ['Timeline', readyChecks.timeline],
              ['Evidence', readyChecks.evidence],
            ] as const
          ).map(([lbl, ok]) => (
            <span key={lbl} className={ok ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
              {ok ? '✓' : '○'} {lbl}
            </span>
          ))}
        </div>

        <button
          type="button"
          disabled={!allReady || !timer.canSubmit || submitting}
          onClick={() => setConfirmOpen(true)}
          className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-500 to-red-500 hover:brightness-110 disabled:opacity-40 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-[0.15em] text-white shadow-[0_0_20px_-4px_rgba(244,63,94,0.7)] transition cursor-pointer"
        >
          <Gavel className="w-4 h-4" />
          SUBMIT FINAL ACCUSATION
        </button>
      </div>

      {/* Final Confirmation Modal */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="max-w-md w-full cyber-dock-glass-crimson rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 font-mono text-xs uppercase text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-300" />
              CONFIRM FINAL ARREST WARRANT
            </div>
            <p className="text-sm text-slate-200 leading-relaxed">
              {lockoutExempt
                ? 'Submitting your Final Accusation transmits your brief to the server-side forensic scoring engine for immediate evaluation.'
                : 'Final Accusation is a ONE-TIME opportunity. If your accusation is wrong, you will be immediately exited from the game window and will not be able to play this case again without paying the renewal fee.'}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border border-sky-400/35 bg-slate-800/75 px-4 py-2 font-mono text-xs text-sky-100 cursor-pointer"
              >
                REVIEW BRIEF
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={submitAccusation}
                className="cyber-dock-pill rounded-xl bg-gradient-to-r from-rose-500 to-red-500 hover:brightness-110 px-4 py-2 font-mono text-xs font-bold text-white cursor-pointer"
              >
                {submitting ? 'EVALUATING...' : 'CONFIRM & FILE WARRANT'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
