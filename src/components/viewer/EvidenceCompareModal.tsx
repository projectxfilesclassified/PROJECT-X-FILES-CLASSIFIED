'use client';

import React, { useMemo } from 'react';
import { Columns2, X, ArrowLeftRight, Link2 } from 'lucide-react';
import type {
  ClientEvidence,
  ClientEvidenceRelation,
  ClientSuspect,
} from '@/lib/client-types';
import type { EvidenceAnnotation } from '@/lib/types';
import UniversalEvidenceViewer from './UniversalEvidenceViewer';

export default function EvidenceCompareModal({
  open,
  onClose,
  allEvidence,
  evidenceRelations,
  suspects,
  leftId,
  rightId,
  onChangeLeftId,
  onChangeRightId,
  bookmarkedIds,
  annotations,
  onToggleBookmark,
  onUpdateAnnotation,
  onPinToBoard,
  onSelectSuspectById,
  onUnlockEvidence,
}: {
  open: boolean;
  onClose: () => void;
  allEvidence: ClientEvidence[];
  evidenceRelations: ClientEvidenceRelation[];
  suspects: ClientSuspect[];
  leftId: string;
  rightId: string;
  onChangeLeftId: (id: string) => void;
  onChangeRightId: (id: string) => void;
  bookmarkedIds: string[];
  annotations: Record<string, EvidenceAnnotation>;
  onToggleBookmark: (id: string) => void;
  onUpdateAnnotation: (id: string, ann: EvidenceAnnotation) => void;
  onPinToBoard: (ev: ClientEvidence) => void;
  onSelectSuspectById: (suspectId: string) => void;
  onUnlockEvidence: (id: string, passcode?: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const leftEv = allEvidence.find((e) => e.id === leftId) ?? allEvidence[0];
  const rightEv = allEvidence.find((e) => e.id === rightId) ?? allEvidence[1] ?? allEvidence[0];

  const directRelation = useMemo(() => {
    if (!leftEv || !rightEv || leftEv.id === rightEv.id) return null;
    return (
      evidenceRelations.find(
        (rel) =>
          (rel.sourceEvidenceId === leftEv.id && rel.targetEvidenceId === rightEv.id) ||
          (rel.sourceEvidenceId === rightEv.id && rel.targetEvidenceId === leftEv.id),
      ) ?? null
    );
  }, [evidenceRelations, leftEv, rightEv]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-[1440px] max-h-[92vh] cyber-dock-glass rounded-2xl flex flex-col overflow-hidden shadow-2xl border-cyan-300/45">
        <div className="border-b border-sky-400/20 bg-slate-900/65 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <Columns2 className="w-4 h-4 text-cyan-300" />
            <span className="font-mono text-xs uppercase tracking-[0.18em] font-semibold text-white">
              FORENSIC SIDE-BY-SIDE EVIDENCE COMPARISON
            </span>
            {directRelation && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[10px] uppercase font-semibold ${
                  directRelation.relationType === 'contradicts'
                    ? 'border-rose-400/70 bg-rose-500/20 text-rose-100'
                    : 'border-cyan-300/60 bg-cyan-500/20 text-cyan-100'
                }`}
              >
                <Link2 className="w-3 h-3" />
                {directRelation.relationType}: {directRelation.label}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {leftEv && rightEv && leftEv.id !== rightEv.id && (
              <button
                type="button"
                onClick={() => {
                  const prevLeft = leftEv.id;
                  onChangeLeftId(rightEv.id);
                  onChangeRightId(prevLeft);
                }}
                className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 px-3 py-1.5 font-mono text-[11px] text-sky-100 cursor-pointer"
              >
                <ArrowLeftRight className="w-3.5 h-3.5 text-cyan-300" /> SWAP A ↔ B
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-sky-400/30 bg-slate-800/75 hover:border-rose-400 p-1.5 text-slate-200 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="grid lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-sky-400/20 flex-1 overflow-y-auto">
          {[
            { label: 'EXHIBIT A', current: leftEv, setId: onChangeLeftId },
            { label: 'EXHIBIT B', current: rightEv, setId: onChangeRightId },
          ].map((slot) => (
            <div key={slot.label} className="p-4 flex flex-col gap-3 min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-200 font-semibold shrink-0">
                  {slot.label}:
                </span>
                <select
                  value={slot.current?.id ?? ''}
                  onChange={(e) => slot.setId(e.target.value)}
                  className="cyber-input flex-1 rounded-xl px-3 py-1.5 font-mono text-xs"
                >
                  {allEvidence.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.evidenceCode} — {ev.title} ({ev.viewerType.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              {slot.current && (
                <UniversalEvidenceViewer
                  evidence={slot.current}
                  allEvidence={allEvidence}
                  evidenceRelations={evidenceRelations}
                  suspects={suspects}
                  isBookmarked={bookmarkedIds.includes(slot.current.id)}
                  annotation={annotations[slot.current.id]}
                  compact
                  onToggleBookmark={onToggleBookmark}
                  onUpdateAnnotation={onUpdateAnnotation}
                  onPinToBoard={onPinToBoard}
                  onAddToCompare={() => {}}
                  onSelectEvidenceById={(id) => slot.setId(id)}
                  onSelectSuspectById={(suspectId) => {
                    onSelectSuspectById(suspectId);
                    onClose();
                  }}
                  onUnlockEvidence={onUnlockEvidence}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
