'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowUp,
  ArrowDown,
  Lock,
  Plus,
  Trash2,
  Clock,
  GripVertical,
  FileSearch,
  Users,
} from 'lucide-react';
import type {
  ClientEvidence,
  ClientSuspect,
  ClientTimelineEvent,
} from '@/lib/client-types';
import type { CustomTimelineEvent, TimelineState } from '@/lib/types';

export default function TimelineReconstructionView({
  events,
  timelineState,
  allEvidence,
  suspects,
  onChangeTimeline,
  onOpenEvidence,
}: {
  events: ClientTimelineEvent[];
  timelineState: TimelineState;
  allEvidence: ClientEvidence[];
  suspects: ClientSuspect[];
  onChangeTimeline: (next: TimelineState) => void;
  onOpenEvidence: (id: string) => void;
}) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [customTitle, setCustomTitle] = useState('');
  const [customTime, setCustomTime] = useState('');
  const [customDesc, setCustomDesc] = useState('');

  // Ensure every case event appears in orderedEventIds
  const orderedIds = useMemo(() => {
    const existing = timelineState.orderedEventIds.filter((id) =>
      events.some((e) => e.id === id),
    );
    const missing = events.filter((e) => !existing.includes(e.id)).map((e) => e.id);
    return [...existing, ...missing];
  }, [timelineState.orderedEventIds, events]);

  const orderedEvents = useMemo(
    () =>
      orderedIds
        .map((id) => events.find((e) => e.id === id))
        .filter((e): e is ClientTimelineEvent => Boolean(e)),
    [orderedIds, events],
  );

  function moveEvent(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= orderedIds.length) return;
    const copy = [...orderedIds];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed!);
    onChangeTimeline({ ...timelineState, orderedEventIds: copy });
  }

  function handleDropOnIndex(targetIndex: number) {
    if (!draggedId) return;
    const fromIndex = orderedIds.indexOf(draggedId);
    if (fromIndex === -1 || fromIndex === targetIndex) {
      setDraggedId(null);
      return;
    }
    const copy = [...orderedIds];
    const [removed] = copy.splice(fromIndex, 1);
    copy.splice(targetIndex, 0, removed!);
    onChangeTimeline({ ...timelineState, orderedEventIds: copy });
    setDraggedId(null);
  }

  function addCustomEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!customTitle.trim()) return;
    const item: CustomTimelineEvent = {
      id: `ctl-${Date.now().toString(36)}`,
      title: customTitle.trim(),
      displayTime: customTime.trim() || 'Investigator Est.',
      description: customDesc.trim(),
      linkedEvidenceIds: [],
    };
    onChangeTimeline({
      ...timelineState,
      customEvents: [...timelineState.customEvents, item],
    });
    setCustomTitle('');
    setCustomTime('');
    setCustomDesc('');
  }

  return (
    <div className="space-y-5">
      <div className="cyber-dock-glass rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200">
            CHRONOLOGICAL RECONSTRUCTION WORKBENCH
          </div>
          <h1 className="text-lg font-semibold text-white">Timeline Reconstruction</h1>
          <p className="text-xs text-slate-300 mt-0.5">
            Drag and drop events into verified chronological order. This sequence feeds directly
            into your Final Accusation evaluation.
          </p>
        </div>
        <div className="font-mono text-[11px] px-3.5 py-1.5 rounded-full border border-cyan-300/45 bg-cyan-500/15 text-cyan-100">
          {orderedEvents.length} CASE EVENTS · {timelineState.customEvents.length} CUSTOM MARKERS
        </div>
      </div>

      {/* Suspect Alibi Cross-Check Strip */}
      <div className="cyber-dock-glass rounded-2xl p-4 sm:p-5">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 mb-3 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5 text-cyan-300" />
          SUSPECT STATED ALIBI WINDOWS (CROSS-REFERENCE)
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {suspects.map((s) => (
            <div key={s.id} className="cyber-kpi rounded-xl px-3.5 py-2.5 text-xs">
              <div className="flex items-center justify-between gap-1 font-mono text-[10px]">
                <span className="text-cyan-300 font-semibold">{s.suspectCode}</span>
                <span className={s.alibiVerified ? 'text-emerald-300' : 'text-rose-300'}>
                  {s.alibiTimeWindow || 'UNSPECIFIED'}
                </span>
              </div>
              <div className="font-semibold text-white mt-0.5 truncate">{s.fullName}</div>
              <div className="text-[11px] text-slate-300 line-clamp-2 mt-0.5">{s.alibiSummary}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Reorderable Chronology */}
      <div className="relative pl-6 space-y-3 before:content-[''] before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-gradient-to-b before:from-cyan-400/70 before:via-indigo-400/60 before:to-teal-400/60">
        {orderedEvents.map((ev, index) => {
          const note = timelineState.notesByEvent[ev.id] ?? '';
          return (
            <div
              key={ev.id}
              draggable={!ev.isAnchor}
              onDragStart={() => setDraggedId(ev.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => handleDropOnIndex(index)}
              className={`relative rounded-2xl border p-4 transition ${
                ev.isAnchor
                  ? 'cyber-dock-glass border-amber-300/55'
                  : draggedId === ev.id
                    ? 'cyber-dock-glass-crimson opacity-80'
                    : 'cyber-dock-glass hover:border-cyan-300/55'
              }`}
            >
              {/* Timeline Axis Dot */}
              <div
                className={`absolute -left-[22px] top-5 w-4 h-4 rounded-full border-2 flex items-center justify-center font-mono text-[9px] font-bold ${
                  ev.isAnchor
                    ? 'bg-amber-300 border-slate-950 text-slate-950'
                    : 'bg-cyan-400 border-slate-950 text-slate-950'
                }`}
              >
                {index + 1}
              </div>

              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  {!ev.isAnchor ? (
                    <GripVertical className="w-4 h-4 text-sky-300/70 mt-0.5 shrink-0 cursor-grab" />
                  ) : (
                    <Lock className="w-4 h-4 text-amber-300 mt-0.5 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                      <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/40 text-cyan-100 font-semibold">
                        #{index + 1} · {ev.eventCode}
                      </span>
                      <span className="inline-flex items-center gap-1 text-sky-100">
                        <Clock className="w-3 h-3 text-cyan-300" /> {ev.displayTime}
                      </span>
                      {ev.location && <span className="text-slate-300">· {ev.location}</span>}
                      {ev.isAnchor && (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/45 text-amber-200">
                          VERIFIED ANCHOR
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-semibold text-white mt-1">{ev.title}</h3>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">{ev.description}</p>
                  </div>
                </div>

                {/* Order Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveEvent(index, -1)}
                    className="rounded-lg border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 disabled:opacity-30 p-1.5 text-sky-100 cursor-pointer"
                    title="Move Earlier"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={index === orderedEvents.length - 1}
                    onClick={() => moveEvent(index, 1)}
                    className="rounded-lg border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 disabled:opacity-30 p-1.5 text-sky-100 cursor-pointer"
                    title="Move Later"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Linked Exhibits + Per-Event Note */}
              <div className="mt-3 pt-2.5 border-t border-sky-400/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-mono text-[10px] text-sky-200/80 inline-flex items-center gap-1">
                    <FileSearch className="w-3 h-3 text-cyan-300" /> PROOFS:
                  </span>
                  {ev.linkedEvidenceIds.map((evId) => {
                    const found = allEvidence.find((e) => e.id === evId);
                    if (!found) return null;
                    return (
                      <button
                        key={evId}
                        type="button"
                        onClick={() => onOpenEvidence(evId)}
                        className="font-mono text-[10px] px-2.5 py-0.5 rounded-full border border-cyan-300/40 bg-cyan-500/15 hover:border-cyan-200 text-cyan-100 cursor-pointer"
                      >
                        {found.evidenceCode}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  value={note}
                  onChange={(e) =>
                    onChangeTimeline({
                      ...timelineState,
                      notesByEvent: {
                        ...timelineState.notesByEvent,
                        [ev.id]: e.target.value,
                      },
                    })
                  }
                  placeholder="Add chronological note for this event..."
                  className="cyber-input sm:w-72 rounded-xl px-3 py-1.5 text-xs"
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Investigator Custom Hypothesis Events */}
      <div className="cyber-dock-glass rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
          ADD CUSTOM TIMELINE HYPOTHESIS MARKER
        </div>

        <form onSubmit={addCustomEvent} className="grid sm:grid-cols-12 gap-2.5">
          <input
            type="text"
            value={customTime}
            onChange={(e) => setCustomTime(e.target.value)}
            placeholder="Time (e.g. 22:14 UTC)"
            className="cyber-input sm:col-span-3 rounded-xl px-3 py-2 font-mono text-xs"
          />
          <input
            type="text"
            value={customTitle}
            onChange={(e) => setCustomTitle(e.target.value)}
            placeholder="Hypothesis title..."
            className="cyber-input sm:col-span-4 rounded-xl px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={customDesc}
            onChange={(e) => setCustomDesc(e.target.value)}
            placeholder="Supporting reasoning..."
            className="cyber-input sm:col-span-3 rounded-xl px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="cyber-dock-pill sm:col-span-2 inline-flex items-center justify-center gap-1 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 px-3 py-2 font-mono text-xs font-bold text-slate-950 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> ADD
          </button>
        </form>

        {timelineState.customEvents.length > 0 && (
          <div className="space-y-2 pt-2">
            {timelineState.customEvents.map((ce) => (
              <div
                key={ce.id}
                className="rounded-xl border border-sky-400/25 bg-slate-900/55 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <span className="font-mono text-cyan-300 mr-2">[{ce.displayTime}]</span>
                  <strong className="text-white">{ce.title}</strong>
                  {ce.description && <span className="text-slate-300 ml-2">— {ce.description}</span>}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onChangeTimeline({
                      ...timelineState,
                      customEvents: timelineState.customEvents.filter((x) => x.id !== ce.id),
                    })
                  }
                  className="text-slate-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
