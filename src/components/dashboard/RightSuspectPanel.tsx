'use client';

import React, { useState } from 'react';
import {
  Users,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  PanelRightClose,
} from 'lucide-react';
import type { ClientEvidence, ClientSuspect } from '@/lib/client-types';
import type { SuspectPlayerNote } from '@/lib/types';

export default function RightSuspectPanel({
  suspects,
  allEvidence,
  suspectNotes,
  onUpdateSuspectNote,
  onOpenFullProfile,
  onOpenEvidence,
  onCloseMobile,
}: {
  suspects: ClientSuspect[];
  allEvidence: ClientEvidence[];
  suspectNotes: Record<string, SuspectPlayerNote>;
  onUpdateSuspectNote: (suspectId: string, note: SuspectPlayerNote) => void;
  onOpenFullProfile: (suspectId: string) => void;
  onOpenEvidence: (evidenceId: string) => void;
  onCloseMobile?: () => void;
}) {
  const [expandedId, setExpandedId] = useState<string | null>(suspects[0]?.id ?? null);

  return (
    <aside className="h-full flex flex-col cyber-dock-rail border-l">
      <div className="px-4 py-3 border-b border-sky-400/20 flex items-center justify-between gap-2 bg-slate-900/50">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-cyan-300" />
          <div>
            <div className="font-mono text-[11px] font-semibold tracking-[0.14em] uppercase text-white">
              SUSPECT INTELLIGENCE
            </div>
            <div className="font-mono text-[9px] text-sky-200/80">
              {suspects.filter((s) => s.roleType === 'suspect').length} SUSPECTS ·{' '}
              {suspects.filter((s) => s.roleType !== 'suspect').length} WITNESSES
            </div>
          </div>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1 rounded-lg border border-sky-400/30 bg-slate-800/70 text-sky-100 hover:border-cyan-300 cursor-pointer"
            title="Collapse Suspect Panel"
          >
            <PanelRightClose className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {suspects.map((s) => {
          const isOpen = expandedId === s.id;
          const note = suspectNotes[s.id] ?? {
            notes: '',
            suspicionLevel: 25,
            customContradictions: [],
            updatedAt: '',
          };
          const linkedEv = allEvidence.filter((e) => e.relatedSuspectIds?.includes(s.id));

          return (
            <div
              key={s.id}
              className={`rounded-xl border transition overflow-hidden ${
                isOpen
                  ? 'border-cyan-300/65 bg-gradient-to-br from-cyan-500/15 via-slate-800/85 to-indigo-500/15 shadow-[0_0_18px_-6px_rgba(34,211,238,0.45)]'
                  : 'border-sky-400/20 bg-slate-900/50 hover:border-cyan-300/40'
              }`}
            >
              <button
                type="button"
                onClick={() => setExpandedId(isOpen ? null : s.id)}
                className="w-full p-2.5 flex items-center gap-2.5 text-left cursor-pointer"
              >
                {s.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={s.photoUrl}
                    alt={s.fullName}
                    className="w-10 h-11 object-cover rounded-lg border border-sky-400/30 shrink-0 bg-slate-950"
                  />
                ) : (
                  <div className="w-10 h-11 rounded-lg border border-sky-400/30 bg-slate-800/80 flex items-center justify-center font-mono text-[10px] text-cyan-200 shrink-0">
                    {s.suspectCode}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1 font-mono text-[9px]">
                    <span className="text-cyan-300 font-bold">{s.suspectCode}</span>
                    <span className="flex items-center gap-1">
                      {s.contradictions.length > 0 && (
                        <span className="text-rose-300 inline-flex items-center gap-0.5">
                          <AlertTriangle className="w-2.5 h-2.5" />
                          {s.contradictions.length}
                        </span>
                      )}
                      {s.alibiVerified ? (
                        <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                      ) : (
                        <XCircle className="w-3 h-3 text-rose-300" />
                      )}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-white truncate">{s.fullName}</div>
                  <div className="text-[10px] text-slate-300 truncate">
                    {s.relationshipToVictim}
                  </div>
                </div>

                {isOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                )}
              </button>

              {isOpen && (
                <div className="px-3 pb-3 pt-2 border-t border-sky-400/20 space-y-2.5 text-[11px]">
                  <div>
                    <div className="font-mono text-[9px] uppercase text-sky-200/80">
                      ALIBI WINDOW
                    </div>
                    <div className="text-slate-200 mt-0.5 leading-snug">
                      <span className="font-mono text-amber-200 mr-1">
                        [{s.alibiTimeWindow || 'N/A'}]
                      </span>
                      {s.alibiSummary}
                    </div>
                  </div>

                  {s.motiveSummary && (
                    <div>
                      <div className="font-mono text-[9px] uppercase text-sky-200/80">
                        MOTIVE ANGLE
                      </div>
                      <div className="text-slate-300 mt-0.5 leading-snug line-clamp-3">
                        {s.motiveSummary}
                      </div>
                    </div>
                  )}

                  {linkedEv.length > 0 && (
                    <div>
                      <div className="font-mono text-[9px] uppercase text-sky-200/80 mb-1">
                        LINKED EXHIBITS ({linkedEv.length})
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {linkedEv.slice(0, 6).map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => onOpenEvidence(ev.id)}
                            className="font-mono text-[9px] px-2 py-0.5 rounded-full border border-cyan-300/35 bg-cyan-500/15 hover:border-cyan-200 text-cyan-100 cursor-pointer"
                          >
                            {ev.evidenceCode}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between font-mono text-[9px] text-sky-200/80 mb-1">
                      <span>SUSPICION</span>
                      <span className="text-white font-semibold">{note.suspicionLevel}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={note.suspicionLevel}
                      onChange={(e) =>
                        onUpdateSuspectNote(s.id, {
                          ...note,
                          suspicionLevel: Number(e.target.value),
                          updatedAt: new Date().toISOString(),
                        })
                      }
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </div>

                  <textarea
                    rows={2}
                    value={note.notes}
                    onChange={(e) =>
                      onUpdateSuspectNote(s.id, {
                        ...note,
                        notes: e.target.value,
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    placeholder="Quick field note..."
                    className="cyber-input w-full rounded-lg p-2 text-[11px] resize-none"
                  />

                  <button
                    type="button"
                    onClick={() => onOpenFullProfile(s.id)}
                    className="cyber-dock-pill w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-300/45 bg-cyan-500/15 hover:bg-cyan-500/25 py-1.5 font-mono text-[10px] font-semibold text-cyan-100 cursor-pointer"
                  >
                    OPEN FULL DOSSIER <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
