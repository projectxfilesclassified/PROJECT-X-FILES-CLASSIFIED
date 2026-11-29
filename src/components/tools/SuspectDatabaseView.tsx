'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Users,
  Network,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  FileSearch,
  Pin,
  Plus,
  Trash2,
  MessageSquareWarning,
  ShieldAlert,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import type {
  ClientEvidence,
  ClientSuspect,
  ClientSuspectRelationship,
} from '@/lib/client-types';
import type { SuspectPlayerNote } from '@/lib/types';

const REL_COLORS: Record<string, string> = {
  conflict: '#fb7185',
  secret: '#fbbf24',
  financial: '#38bdf8',
  romantic: '#f472b6',
  family: '#34d399',
  professional: '#94a3b8',
};

interface EnquiryResult {
  id: string;
  evidenceCode: string;
  evidenceTitle: string;
  outcome: 'contradiction' | 'statement' | 'link' | 'denial';
  headline: string;
  detail: string;
  loggableNote?: string;
}

export default function SuspectDatabaseView({
  suspects,
  relationships,
  allEvidence,
  selectedSuspectId,
  suspectNotes,
  onSelectSuspect,
  onUpdateSuspectNote,
  onOpenEvidenceByCode,
  onPinSuspectToBoard,
}: {
  suspects: ClientSuspect[];
  relationships: ClientSuspectRelationship[];
  allEvidence: ClientEvidence[];
  selectedSuspectId: string | null;
  suspectNotes: Record<string, SuspectPlayerNote>;
  onSelectSuspect: (id: string) => void;
  onUpdateSuspectNote: (suspectId: string, note: SuspectPlayerNote) => void;
  onOpenEvidenceByCode: (code: string) => void;
  onPinSuspectToBoard: (suspect: ClientSuspect) => void;
}) {
  const [viewMode, setViewMode] = useState<'dossiers' | 'relationship_map'>('dossiers');
  const [roleFilter, setRoleFilter] = useState<'all' | 'suspect' | 'witness'>('all');
  const [newContradiction, setNewContradiction] = useState('');

  // Interactive Suspect Enquiry / Cross-Examination state
  const [confrontEvidenceId, setConfrontEvidenceId] = useState('');
  const [enquiryLogBySuspect, setEnquiryLogBySuspect] = useState<Record<string, EnquiryResult[]>>(
    {},
  );

  const filteredSuspects = useMemo(
    () =>
      suspects.filter((s) => {
        if (roleFilter === 'all') return true;
        return s.roleType === roleFilter;
      }),
    [suspects, roleFilter],
  );

  const activeSuspect =
    filteredSuspects.find((s) => s.id === selectedSuspectId) ??
    suspects.find((s) => s.id === selectedSuspectId) ??
    filteredSuspects[0] ??
    null;

  const unlockedEvidence = useMemo(
    () => allEvidence.filter((e) => !e.accessRules?.locked),
    [allEvidence],
  );

  useEffect(() => {
    if (!unlockedEvidence.length) {
      setConfrontEvidenceId('');
      return;
    }
    setConfrontEvidenceId((prev) =>
      unlockedEvidence.some((e) => e.id === prev) ? prev : unlockedEvidence[0].id,
    );
  }, [activeSuspect?.id, unlockedEvidence]);

  const activeNote: SuspectPlayerNote = (activeSuspect && suspectNotes[activeSuspect.id]) || {
    notes: '',
    suspicionLevel: 25,
    customContradictions: [],
    updatedAt: '',
  };

  const linkedEvidence = useMemo(() => {
    if (!activeSuspect) return [];
    return allEvidence.filter((e) => e.relatedSuspectIds?.includes(activeSuspect.id));
  }, [activeSuspect, allEvidence]);

  function saveNote(patch: Partial<SuspectPlayerNote>) {
    if (!activeSuspect) return;
    onUpdateSuspectNote(activeSuspect.id, {
      ...activeNote,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleConfrontSuspect(targetEvidenceId?: string) {
    if (!activeSuspect) return;
    const evId = targetEvidenceId || confrontEvidenceId;
    const exhibit = unlockedEvidence.find((e) => e.id === evId);
    if (!exhibit) return;

    const codeUpper = exhibit.evidenceCode.toUpperCase();
    const matchedContradictions = activeSuspect.contradictions.filter((c) =>
      c.linkedEvidenceCodes.some((cd) => cd.toUpperCase() === codeUpper),
    );
    const matchedInterviews = activeSuspect.interviewRecords.filter(
      (rec) => rec.linkedEvidenceCode?.toUpperCase() === codeUpper,
    );
    const isLinked = exhibit.relatedSuspectIds?.includes(activeSuspect.id);

    let entry: EnquiryResult;
    if (matchedContradictions.length > 0) {
      const c = matchedContradictions[0];
      entry = {
        id: `enq-${Date.now().toString(36)}`,
        evidenceCode: exhibit.evidenceCode,
        evidenceTitle: exhibit.title,
        outcome: 'contradiction',
        headline: `ALIBI / STATEMENT CONTRADICTION EXPOSED (${c.severity.toUpperCase()})`,
        detail: `Claim: "${c.statement}" — Forensic Conflict: ${c.conflictingDetail}`,
        loggableNote: `[${exhibit.evidenceCode}] ${c.conflictingDetail}`,
      };
    } else if (matchedInterviews.length > 0) {
      const rec = matchedInterviews[0];
      entry = {
        id: `enq-${Date.now().toString(36)}`,
        evidenceCode: exhibit.evidenceCode,
        evidenceTitle: exhibit.title,
        outcome: 'statement',
        headline: `RECORDED INTERVIEW RESPONSE (${rec.title})`,
        detail: `"${rec.excerpt}" (${rec.recordedAt})`,
      };
    } else if (isLinked) {
      entry = {
        id: `enq-${Date.now().toString(36)}`,
        evidenceCode: exhibit.evidenceCode,
        evidenceTitle: exhibit.title,
        outcome: 'link',
        headline: 'FORENSIC ASSOCIATION CONFIRMED — SUBJECT QUESTIONED',
        detail: `${activeSuspect.fullName} is referenced in ${exhibit.evidenceCode} (${exhibit.title}). ${
          exhibit.summary || 'Compare timestamps against their stated alibi window.'
        }`,
        loggableNote: `[${exhibit.evidenceCode}] Linked to ${activeSuspect.fullName} — verify against alibi (${
          activeSuspect.alibiTimeWindow || 'window unspecified'
        }).`,
      };
    } else {
      entry = {
        id: `enq-${Date.now().toString(36)}`,
        evidenceCode: exhibit.evidenceCode,
        evidenceTitle: exhibit.title,
        outcome: 'denial',
        headline: 'NO DIRECT CONFLICT — SUBJECT DENIES INVOLVEMENT',
        detail: `${activeSuspect.fullName} denies any connection to ${exhibit.evidenceCode} (${exhibit.title}) and stands by their stated alibi (${
          activeSuspect.alibiTimeWindow || 'unspecified window'
        }).`,
      };
    }

    setEnquiryLogBySuspect((prev) => ({
      ...prev,
      [activeSuspect.id]: [entry, ...(prev[activeSuspect.id] ?? [])].slice(0, 6),
    }));
  }

  function handleAddCustomContradiction(text?: string) {
    const val = (text ?? newContradiction).trim();
    if (!val) return;
    if (activeNote.customContradictions.includes(val)) return;
    saveNote({
      customContradictions: [...activeNote.customContradictions, val],
    });
    if (!text) setNewContradiction('');
  }

  // Circular layout coordinates for Relationship Map SVG
  const graphNodes = useMemo(() => {
    const cx = 420;
    const cy = 230;
    const rx = 270;
    const ry = 155;
    return suspects.map((s, idx) => {
      const angle = (idx / Math.max(1, suspects.length)) * Math.PI * 2 - Math.PI / 2;
      return {
        suspect: s,
        x: cx + Math.cos(angle) * rx,
        y: cy + Math.sin(angle) * ry,
      };
    });
  }, [suspects]);

  const activeEnquiryLog = activeSuspect ? enquiryLogBySuspect[activeSuspect.id] ?? [] : [];

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="cyber-dock-glass rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200">
            INTELLIGENCE PROFILES &amp; ENQUIRY CONSOLE
          </div>
          <h1 className="text-lg font-semibold text-white">
            Suspect Database &amp; Relationship Network
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="cyber-dock-bar inline-flex rounded-xl p-1 font-mono text-[11px]">
            {(
              [
                ['all', 'ALL'],
                ['suspect', 'SUSPECTS'],
                ['witness', 'WITNESSES'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setRoleFilter(k)}
                className={`px-2.5 py-1 rounded-lg cursor-pointer transition ${
                  roleFilter === k
                    ? 'cyber-dock-pill-active font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="cyber-dock-bar inline-flex rounded-xl p-1 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('dossiers')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg cursor-pointer transition ${
                viewMode === 'dossiers'
                  ? 'cyber-dock-pill-active font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> DOSSIERS
            </button>
            <button
              type="button"
              onClick={() => setViewMode('relationship_map')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg cursor-pointer transition ${
                viewMode === 'relationship_map'
                  ? 'cyber-dock-pill-active font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Network className="w-3.5 h-3.5" /> RELATIONSHIP MAP
            </button>
          </div>
        </div>
      </div>

      {/* SUSPECT RELATIONSHIP MAP VIEW */}
      {viewMode === 'relationship_map' ? (
        <div className="cyber-dock-glass rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/20 pb-3">
            <span className="font-mono text-xs text-sky-200">
              CLICK ANY SUBJECT NODE TO INSPECT &amp; INTERROGATE THEIR FULL DOSSIER
            </span>
            <div className="flex flex-wrap items-center gap-3 font-mono text-[10px]">
              {Object.entries(REL_COLORS).map(([type, hex]) => (
                <span
                  key={type}
                  className="inline-flex items-center gap-1.5 text-slate-200 uppercase"
                >
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: hex }} />
                  {type}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-sky-400/25 bg-slate-950/65 forensic-grid overflow-x-auto">
            <svg viewBox="0 0 840 460" className="w-full min-w-[680px] h-[440px]">
              {/* Edges */}
              {relationships.map((rel) => {
                const src = graphNodes.find((n) => n.suspect.id === rel.sourceSuspectId);
                const dst = graphNodes.find((n) => n.suspect.id === rel.targetSuspectId);
                if (!src || !dst) return null;
                const mx = (src.x + dst.x) / 2;
                const my = (src.y + dst.y) / 2;
                const color = REL_COLORS[rel.relationshipType] ?? '#94a3b8';
                return (
                  <g key={rel.id}>
                    <line
                      x1={src.x}
                      y1={src.y}
                      x2={dst.x}
                      y2={dst.y}
                      stroke={color}
                      strokeWidth={Math.max(1.8, rel.strength * 0.65)}
                      strokeDasharray={rel.relationshipType === 'secret' ? '6 4' : undefined}
                      opacity={0.82}
                    />
                    <rect
                      x={mx - 76}
                      y={my - 11}
                      width="152"
                      height="21"
                      rx="6"
                      fill="#09152b"
                      stroke={color}
                      strokeWidth="1"
                    />
                    <text
                      x={mx}
                      y={my + 3}
                      textAnchor="middle"
                      fill="#f0f9ff"
                      fontSize="9.5"
                      fontFamily="monospace"
                    >
                      {rel.relationshipLabel.slice(0, 24)}
                    </text>
                  </g>
                );
              })}

              {/* Suspect Nodes */}
              {graphNodes.map(({ suspect, x, y }) => {
                const isSelected = activeSuspect?.id === suspect.id;
                const note = suspectNotes[suspect.id];
                const borderHex = isSelected
                  ? '#22d3ee'
                  : suspect.contradictions.length > 0
                    ? '#fb7185'
                    : '#38bdf8';
                return (
                  <g
                    key={suspect.id}
                    transform={`translate(${x - 80}, ${y - 36})`}
                    onClick={() => {
                      onSelectSuspect(suspect.id);
                      setViewMode('dossiers');
                    }}
                    className="cursor-pointer"
                  >
                    <rect
                      width="160"
                      height="72"
                      rx="10"
                      fill="#0b1a36"
                      stroke={borderHex}
                      strokeWidth={isSelected ? 2.5 : 1.5}
                    />
                    <text
                      x="12"
                      y="21"
                      fill="#7dd3fc"
                      fontSize="10"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      {suspect.suspectCode} · {suspect.roleType.toUpperCase()}
                    </text>
                    <text x="12" y="40" fill="#ffffff" fontSize="12" fontWeight="bold">
                      {suspect.fullName.slice(0, 19)}
                    </text>
                    <text x="12" y="58" fill="#cbd5e1" fontSize="9.5" fontFamily="monospace">
                      {suspect.contradictions.length} conflict(s) · Susp {note?.suspicionLevel ?? 25}%
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="grid md:grid-cols-2 gap-3">
            {relationships.map((rel) => {
              const s1 = suspects.find((s) => s.id === rel.sourceSuspectId);
              const s2 = suspects.find((s) => s.id === rel.targetSuspectId);
              return (
                <div
                  key={rel.id}
                  className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-white">
                      {s1?.fullName} ↔ {s2?.fullName}
                    </span>
                    <span
                      className="uppercase text-[10px] px-2 py-0.5 rounded-full bg-slate-800/80 border border-sky-400/20"
                      style={{ color: REL_COLORS[rel.relationshipType] ?? '#cbd5e1' }}
                    >
                      {rel.relationshipType}
                    </span>
                  </div>
                  <div className="text-cyan-200 font-mono text-[11px] mt-1">
                    {rel.relationshipLabel}
                  </div>
                  {rel.notes && <p className="text-slate-300 mt-1 leading-snug">{rel.notes}</p>}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* DOSSIER MASTER-DETAIL WORKSPACE */
        <div className="grid xl:grid-cols-12 gap-4 items-start">
          {/* Suspect Roster */}
          <div className="xl:col-span-4 space-y-2.5">
            {filteredSuspects.map((s) => {
              const active = activeSuspect?.id === s.id;
              const userSuspicion = suspectNotes[s.id]?.suspicionLevel ?? 25;
              const totalConflicts =
                s.contradictions.length + (suspectNotes[s.id]?.customContradictions?.length ?? 0);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onSelectSuspect(s.id)}
                  className={`w-full text-left rounded-xl border p-3.5 flex items-center gap-3 transition cursor-pointer ${
                    active
                      ? 'border-cyan-300/75 bg-gradient-to-br from-cyan-500/20 via-slate-800/85 to-indigo-500/20 shadow-[0_0_20px_-6px_rgba(34,211,238,0.5)]'
                      : 'border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/45'
                  }`}
                >
                  {s.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={s.photoUrl}
                      alt={s.fullName}
                      className="w-14 h-16 object-cover rounded-lg border border-sky-400/35 shrink-0 bg-slate-950"
                    />
                  ) : (
                    <div className="w-14 h-16 rounded-lg border border-sky-400/30 bg-slate-900/80 flex items-center justify-center font-mono text-xs text-cyan-200 shrink-0">
                      {s.suspectCode}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-cyan-200 font-semibold">{s.suspectCode}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full uppercase border text-[9px] ${
                          s.alibiVerified
                            ? 'border-emerald-400/45 bg-emerald-500/20 text-emerald-100'
                            : 'border-rose-400/50 bg-rose-500/20 text-rose-100'
                        }`}
                      >
                        {s.alibiVerified ? 'ALIBI VERIFIED' : 'UNVERIFIED'}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-white truncate mt-0.5">
                      {s.fullName}
                    </div>
                    <div className="text-[11px] text-slate-300 truncate">{s.occupation}</div>
                    <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-300">
                      <span>
                        {totalConflicts > 0 ? (
                          <span className="text-rose-300 font-semibold">
                            {totalConflicts} CONTRADICTION(S)
                          </span>
                        ) : (
                          <span className="text-slate-400">0 CONFLICTS</span>
                        )}
                      </span>
                      <span className="text-cyan-200">SUSP: {userSuspicion}%</span>
                    </div>
                    {/* Mini Suspicion Meter Bar */}
                    <div className="mt-1.5 h-1 rounded-full bg-slate-950/75 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          userSuspicion >= 70
                            ? 'bg-gradient-to-r from-rose-500 to-pink-400'
                            : userSuspicion >= 40
                              ? 'bg-gradient-to-r from-amber-400 to-orange-400'
                              : 'bg-gradient-to-r from-cyan-400 to-emerald-400'
                        }`}
                        style={{ width: `${Math.max(4, userSuspicion)}%` }}
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Suspect Full Intelligence Profile */}
          {activeSuspect && (
            <div className="xl:col-span-8 cyber-dock-glass rounded-2xl overflow-hidden">
              <div className="border-b border-sky-400/20 bg-slate-900/60 p-5 flex flex-col sm:flex-row gap-5">
                {activeSuspect.photoUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeSuspect.photoUrl}
                    alt={activeSuspect.fullName}
                    className="w-32 h-38 object-cover rounded-xl border border-sky-400/35 shrink-0 bg-slate-950 shadow-lg"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                      <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100 font-semibold">
                        {activeSuspect.suspectCode}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-800/80 border border-sky-400/25 text-sky-100 uppercase text-[10px]">
                        {activeSuspect.roleType}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full border border-sky-400/25 bg-slate-900/70 text-slate-200 uppercase text-[10px]">
                        {activeSuspect.statusTag.replace(/_/g, ' ')}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onPinSuspectToBoard(activeSuspect)}
                      className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 px-3 py-1.5 font-mono text-[11px] text-cyan-200 cursor-pointer"
                    >
                      <Pin className="w-3.5 h-3.5" /> PIN TO BOARD
                    </button>
                  </div>

                  <h2 className="text-2xl font-semibold text-white mt-2">
                    {activeSuspect.fullName}
                  </h2>
                  <p className="text-xs text-cyan-200 mt-0.5">
                    {activeSuspect.occupation} · {activeSuspect.relationshipToVictim}
                  </p>
                  <p className="text-xs text-slate-200 mt-2.5 leading-relaxed">
                    {activeSuspect.bioSummary}
                  </p>

                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 font-mono text-[11px] text-slate-300">
                    {activeSuspect.age && <span>AGE: {activeSuspect.age}</span>}
                    {activeSuspect.dateOfBirth && <span>DOB: {activeSuspect.dateOfBirth}</span>}
                    {activeSuspect.residence && <span>RESIDENCE: {activeSuspect.residence}</span>}
                  </div>
                </div>
              </div>

              <div className="p-5 space-y-5">
                {/* Motive & Alibi Comparison Row */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-4">
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-amber-200 mb-1.5">
                      POTENTIAL MOTIVE INTELLIGENCE
                    </div>
                    <p className="text-xs text-slate-100 leading-relaxed">
                      {activeSuspect.motiveSummary ||
                        'No verified financial or personal motive logged.'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-4">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
                        STATED ALIBI ({activeSuspect.alibiTimeWindow || 'WINDOW UNSPECIFIED'})
                      </span>
                      {activeSuspect.alibiVerified ? (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-300">
                          <CheckCircle2 className="w-3.5 h-3.5" /> CORROBORATED
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] text-rose-300">
                          <XCircle className="w-3.5 h-3.5" /> UNVERIFIED
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-100 leading-relaxed">
                      {activeSuspect.alibiSummary}
                    </p>
                  </div>
                </div>

                {/* INTERACTIVE SUSPECT ENQUIRY / CROSS-EXAMINATION CONSOLE */}
                <div className="rounded-2xl border border-cyan-300/45 bg-gradient-to-br from-cyan-500/12 via-slate-900/80 to-indigo-500/14 p-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.16em] text-cyan-200 font-semibold">
                      <MessageSquareWarning className="w-4 h-4 text-cyan-300" />
                      LIVE SUSPECT ENQUIRY &amp; CROSS-EXAMINATION
                    </div>
                    <span className="font-mono text-[10px] text-slate-300">
                      CONFRONT WITH ANY UNLOCKED EXHIBIT
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={confrontEvidenceId}
                      onChange={(e) => setConfrontEvidenceId(e.target.value)}
                      className="cyber-input flex-1 rounded-xl px-3 py-2 font-mono text-xs"
                    >
                      {unlockedEvidence.map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {ev.evidenceCode} — {ev.title} ({ev.viewerType.toUpperCase()})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!confrontEvidenceId}
                      onClick={() => handleConfrontSuspect()}
                      className="cyber-dock-pill shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:brightness-110 px-4 py-2 font-mono text-xs font-bold text-slate-950 uppercase tracking-wider cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      CONFRONT SUBJECT
                    </button>
                  </div>

                  {activeEnquiryLog.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {activeEnquiryLog.map((res) => (
                        <div
                          key={res.id}
                          className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                            res.outcome === 'contradiction'
                              ? 'border-rose-400/65 bg-rose-500/18'
                              : res.outcome === 'statement'
                                ? 'border-amber-300/55 bg-amber-500/14'
                                : res.outcome === 'link'
                                  ? 'border-cyan-300/55 bg-cyan-500/15'
                                  : 'border-sky-400/25 bg-slate-900/75'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="font-bold text-white flex items-center gap-1.5">
                              {res.outcome === 'contradiction' && (
                                <ShieldAlert className="w-3.5 h-3.5 text-rose-300" />
                              )}
                              {res.headline}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-slate-950/60 border border-sky-400/25 text-cyan-200">
                              {res.evidenceCode}
                            </span>
                          </div>
                          <p className="text-slate-100 leading-relaxed">{res.detail}</p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => onOpenEvidenceByCode(res.evidenceCode)}
                              className="inline-flex items-center gap-1 font-mono text-[10px] text-cyan-200 hover:text-white cursor-pointer"
                            >
                              OPEN {res.evidenceCode} <ArrowRight className="w-3 h-3" />
                            </button>
                            {res.loggableNote &&
                              !activeNote.customContradictions.includes(res.loggableNote) && (
                                <button
                                  type="button"
                                  onClick={() => handleAddCustomContradiction(res.loggableNote)}
                                  className="inline-flex items-center gap-1 rounded-full border border-amber-300/55 bg-amber-500/20 hover:bg-amber-500/30 px-2.5 py-0.5 font-mono text-[10px] text-amber-100 cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" /> SAVE TO CONTRADICTIONS
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Personal Details Record */}
                {Object.keys(activeSuspect.personalDetails ?? {}).length > 0 && (
                  <div className="rounded-xl border border-sky-400/20 bg-slate-900/55 p-4">
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 mb-2.5">
                      PERSONAL &amp; CREDENTIAL RECORD
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2.5 text-xs">
                      {Object.entries(activeSuspect.personalDetails).map(([k, v]) => (
                        <div
                          key={k}
                          className="rounded-xl border border-sky-400/15 bg-slate-950/60 px-3 py-2"
                        >
                          <div className="font-mono text-[10px] text-sky-200/75 uppercase">{k}</div>
                          <div className="text-slate-100 mt-0.5">{v}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Contradictions Panel */}
                <div className="cyber-dock-glass-crimson rounded-2xl p-4 space-y-2.5">
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-rose-200 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-300" />
                    LOGGED EVIDENTIARY CONTRADICTIONS (
                    {activeSuspect.contradictions.length + activeNote.customContradictions.length})
                  </div>

                  {activeSuspect.contradictions.length === 0 &&
                  activeNote.customContradictions.length === 0 ? (
                    <div className="text-xs text-slate-300">
                      No evidentiary contradictions flagged yet. Confront this subject above or log
                      your own discrepancy below.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {activeSuspect.contradictions.map((c) => (
                        <div
                          key={c.id}
                          className="rounded-xl border border-rose-400/45 bg-slate-950/65 p-3 text-xs space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-100 font-semibold">
                              {c.severity} DISCREPANCY
                            </span>
                            <div className="flex flex-wrap gap-1">
                              {c.linkedEvidenceCodes.map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => onOpenEvidenceByCode(code)}
                                  className="font-mono text-[10px] px-2 py-0.5 rounded-full border border-cyan-300/55 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/30 cursor-pointer transition"
                                >
                                  {code}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="text-slate-300">
                            <strong className="text-white">Claim:</strong> {c.statement}
                          </div>
                          <div className="text-rose-200">
                            <strong>Conflict:</strong> {c.conflictingDetail}
                          </div>
                        </div>
                      ))}

                      {activeNote.customContradictions.map((txt, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-amber-300/45 bg-amber-500/12 p-2.5 text-xs flex items-center justify-between gap-2"
                        >
                          <span className="text-amber-50">
                            <strong className="font-mono text-[10px] text-amber-200 mr-2">
                              INVESTIGATOR FLAG:
                            </strong>
                            {txt}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              saveNote({
                                customContradictions: activeNote.customContradictions.filter(
                                  (_, i) => i !== idx,
                                ),
                              })
                            }
                            className="text-slate-300 hover:text-rose-300 cursor-pointer shrink-0"
                            title="Delete note"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddCustomContradiction();
                    }}
                    className="flex gap-2 pt-1"
                  >
                    <input
                      type="text"
                      value={newContradiction}
                      onChange={(e) => setNewContradiction(e.target.value)}
                      placeholder="Log custom contradiction you uncovered..."
                      className="cyber-input flex-1 rounded-xl px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      className="cyber-dock-pill inline-flex items-center gap-1 rounded-xl border border-amber-300/60 bg-amber-500/20 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-100 hover:bg-amber-500/30 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> LOG
                    </button>
                  </form>
                </div>

                {/* Interviews & Linked Evidence */}
                <div className="grid md:grid-cols-2 gap-4">
                  <div className="rounded-xl border border-sky-400/20 bg-slate-900/55 p-4 space-y-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
                      INTERVIEW RECORDS ({activeSuspect.interviewRecords.length})
                    </div>
                    {activeSuspect.interviewRecords.length === 0 ? (
                      <div className="text-xs text-slate-400">No interview excerpts on file.</div>
                    ) : (
                      activeSuspect.interviewRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className="rounded-xl border border-sky-400/15 bg-slate-950/60 p-3 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="text-cyan-200 font-semibold">{rec.title}</span>
                            <span className="text-slate-400">{rec.recordedAt}</span>
                          </div>
                          <p className="text-slate-200 italic leading-relaxed">“{rec.excerpt}”</p>
                          {rec.linkedEvidenceCode && (
                            <button
                              type="button"
                              onClick={() => onOpenEvidenceByCode(rec.linkedEvidenceCode!)}
                              className="font-mono text-[10px] text-cyan-300 hover:text-white cursor-pointer"
                            >
                              OPEN FULL TRANSCRIPT ({rec.linkedEvidenceCode}) →
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="rounded-xl border border-sky-400/20 bg-slate-900/55 p-4 space-y-2.5">
                    <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 flex items-center gap-1.5">
                      <FileSearch className="w-3.5 h-3.5 text-cyan-300" />
                      LINKED EVIDENCE ({linkedEvidence.length})
                    </div>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {linkedEvidence.length === 0 ? (
                        <div className="text-xs text-slate-400">
                          No directly tagged exhibits yet. Use the Enquiry Console above to test any
                          exhibit.
                        </div>
                      ) : (
                        linkedEvidence.map((ev) => (
                          <div
                            key={ev.id}
                            className="rounded-xl border border-sky-400/15 bg-slate-950/60 hover:border-cyan-300/55 px-3 py-2 transition flex items-center justify-between gap-2"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenEvidenceByCode(ev.evidenceCode)}
                              className="text-left min-w-0 flex-1 cursor-pointer"
                            >
                              <div className="font-mono text-[10px] text-cyan-200 font-semibold">
                                {ev.evidenceCode} · {ev.viewerType.toUpperCase()}
                              </div>
                              <div className="text-xs text-slate-100 truncate">{ev.title}</div>
                            </button>
                            {!ev.accessRules?.locked && (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfrontEvidenceId(ev.id);
                                  handleConfrontSuspect(ev.id);
                                }}
                                className="shrink-0 rounded-lg border border-cyan-300/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-2 py-1 font-mono text-[10px] text-cyan-100 cursor-pointer"
                                title="Confront subject with this exhibit"
                              >
                                PRESS
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Player-Generated Suspect Notes & Suspicion Assessment */}
                <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 font-semibold">
                      PRIVATE INVESTIGATOR DOSSIER NOTES (AUTO-SAVED)
                    </span>
                    <div className="flex items-center gap-2 font-mono text-xs">
                      <span className="text-slate-300">SUSPICION INDEX:</span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={activeNote.suspicionLevel}
                        onChange={(e) => saveNote({ suspicionLevel: Number(e.target.value) })}
                        className="w-28 accent-cyan-400 cursor-pointer"
                      />
                      <span
                        className={`font-bold w-10 text-right ${
                          activeNote.suspicionLevel >= 70
                            ? 'text-rose-300'
                            : activeNote.suspicionLevel >= 40
                              ? 'text-amber-200'
                              : 'text-emerald-300'
                        }`}
                      >
                        {activeNote.suspicionLevel}%
                      </span>
                    </div>
                  </div>

                  <textarea
                    rows={3}
                    value={activeNote.notes}
                    onChange={(e) => saveNote({ notes: e.target.value })}
                    placeholder={`Record behavioral observations, opportunity windows, and theories about ${activeSuspect.fullName}...`}
                    className="cyber-input w-full rounded-xl p-3 text-xs"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
