'use client';

import React, { useMemo, useState } from 'react';
import { Plus, Pin, Trash2, Search, BookOpen, Tag } from 'lucide-react';
import type { ClientEvidence, ClientSuspect } from '@/lib/client-types';
import type { NotebookEntry } from '@/lib/types';

export default function InvestigatorNotebookView({
  entries,
  allEvidence,
  suspects,
  onChangeEntries,
  onOpenEvidenceByCode,
  onOpenSuspectByCode,
}: {
  entries: NotebookEntry[];
  allEvidence: ClientEvidence[];
  suspects: ClientSuspect[];
  onChangeEntries: (next: NotebookEntry[]) => void;
  onOpenEvidenceByCode: (code: string) => void;
  onOpenSuspectByCode: (code: string) => void;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(entries[0]?.id ?? null);
  const [search, setSearch] = useState('');
  const [tagInput, setTagInput] = useState('');

  const filtered = useMemo(() => {
    const list = [...entries].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (e) =>
        e.title.toLowerCase().includes(q) ||
        e.content.toLowerCase().includes(q) ||
        e.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [entries, search]);

  const activeEntry = entries.find((e) => e.id === selectedId) ?? filtered[0] ?? null;

  function createEntry() {
    const created: NotebookEntry = {
      id: `nb-${Date.now().toString(36)}`,
      title: `Field Note #${entries.length + 1}`,
      content: '',
      tags: ['lead'],
      linkedEvidenceCodes: [],
      linkedSuspectCodes: [],
      pinned: false,
      updatedAt: new Date().toISOString(),
    };
    onChangeEntries([created, ...entries]);
    setSelectedId(created.id);
  }

  function updateActive(patch: Partial<NotebookEntry>) {
    if (!activeEntry) return;
    onChangeEntries(
      entries.map((e) =>
        e.id === activeEntry.id
          ? { ...e, ...patch, updatedAt: new Date().toISOString() }
          : e,
      ),
    );
  }

  function deleteEntry(id: string) {
    const next = entries.filter((e) => e.id !== id);
    onChangeEntries(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? null);
  }

  function insertCodeChip(kind: 'evidence' | 'suspect', code: string) {
    if (!activeEntry) return;
    const nextContent = `${activeEntry.content}${activeEntry.content ? ' ' : ''}[${code}]`;
    if (kind === 'evidence') {
      updateActive({
        content: nextContent,
        linkedEvidenceCodes: Array.from(new Set([...activeEntry.linkedEvidenceCodes, code])),
      });
    } else {
      updateActive({
        content: nextContent,
        linkedSuspectCodes: Array.from(new Set([...activeEntry.linkedSuspectCodes, code])),
      });
    }
  }

  return (
    <div className="space-y-4">
      <div className="cyber-dock-glass rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200">
            ENCRYPTED PERSONAL FIELD LOG
          </div>
          <h1 className="text-lg font-semibold text-white">Investigator Notebook</h1>
        </div>
        <button
          type="button"
          onClick={createEntry}
          className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 px-3.5 py-2 font-mono text-xs font-bold text-slate-950 shadow-[0_0_18px_-4px_rgba(56,189,248,0.75)] cursor-pointer"
        >
          <Plus className="w-4 h-4" /> NEW CASE NOTE
        </button>
      </div>

      <div className="grid xl:grid-cols-12 gap-4 items-start">
        {/* Note List */}
        <div className="xl:col-span-4 cyber-dock-glass rounded-2xl p-3.5 space-y-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes or tags..."
              className="cyber-input w-full rounded-xl pl-8 pr-3 py-1.5 font-mono text-xs"
            />
          </div>

          {filtered.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <BookOpen className="w-6 h-6 text-cyan-300/75 mx-auto" />
              <div className="font-mono text-xs text-slate-300">
                No investigator notes yet. Click “New Case Note” to begin.
              </div>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[500px] overflow-y-auto">
              {filtered.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setSelectedId(entry.id)}
                  className={`w-full text-left rounded-xl border p-3 transition cursor-pointer ${
                    activeEntry?.id === entry.id
                      ? 'border-cyan-300/75 bg-gradient-to-br from-cyan-500/20 via-slate-800/85 to-indigo-500/20 shadow-[0_0_18px_-6px_rgba(34,211,238,0.5)]'
                      : 'border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white truncate">
                      {entry.title || 'Untitled Note'}
                    </span>
                    {entry.pinned && <Pin className="w-3 h-3 text-amber-300 shrink-0" />}
                  </div>
                  <p className="text-[11px] text-slate-300 line-clamp-2 mt-1">
                    {entry.content || 'Empty note...'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {entry.tags.map((t) => (
                      <span
                        key={t}
                        className="font-mono text-[9px] px-2 py-0.5 rounded-full bg-slate-950/60 border border-sky-400/20 text-sky-200"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Active Note Editor */}
        <div className="xl:col-span-8 cyber-dock-glass rounded-2xl p-5 space-y-4">
          {!activeEntry ? (
            <div className="py-20 text-center font-mono text-xs text-slate-300">
              Select a note or create a new entry to record case hypotheses.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/20 pb-3">
                <input
                  type="text"
                  value={activeEntry.title}
                  onChange={(e) => updateActive({ title: e.target.value })}
                  className="flex-1 min-w-[200px] bg-transparent text-lg font-semibold text-white focus:outline-none"
                  placeholder="Note Title..."
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateActive({ pinned: !activeEntry.pinned })}
                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 font-mono text-[11px] cursor-pointer ${
                      activeEntry.pinned
                        ? 'border-amber-300/65 bg-amber-500/20 text-amber-100'
                        : 'border-sky-400/30 bg-slate-800/70 text-sky-100'
                    }`}
                  >
                    <Pin className="w-3 h-3" /> {activeEntry.pinned ? 'PINNED' : 'PIN'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteEntry(activeEntry.id)}
                    className="rounded-xl border border-sky-400/30 hover:border-rose-400 bg-slate-800/70 p-1.5 text-slate-300 hover:text-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <textarea
                rows={11}
                value={activeEntry.content}
                onChange={(e) => updateActive({ content: e.target.value })}
                placeholder="Write deductions, timeline contradictions, motive chains, and codes discovered across the archive..."
                className="cyber-input w-full rounded-xl p-4 text-sm leading-relaxed font-sans"
              />

              {/* Quick Cross-Reference Inserter */}
              <div className="rounded-xl border border-sky-400/20 bg-slate-900/55 p-3.5 space-y-2.5">
                <div className="font-mono text-[10px] uppercase tracking-wider text-sky-200/80">
                  QUICK-LINK EXHIBITS &amp; SUBJECTS INTO THIS NOTE
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
                  {allEvidence.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => insertCodeChip('evidence', ev.evidenceCode)}
                      className="font-mono text-[10px] px-2.5 py-0.5 rounded-full border border-cyan-300/35 bg-cyan-500/15 hover:border-cyan-200 text-cyan-100 cursor-pointer"
                    >
                      + {ev.evidenceCode}
                    </button>
                  ))}
                  {suspects.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => insertCodeChip('suspect', s.suspectCode)}
                      className="font-mono text-[10px] px-2.5 py-0.5 rounded-full border border-rose-400/45 bg-rose-500/15 hover:border-rose-300 text-rose-100 cursor-pointer"
                    >
                      + {s.suspectCode}
                    </button>
                  ))}
                </div>

                {(activeEntry.linkedEvidenceCodes.length > 0 ||
                  activeEntry.linkedSuspectCodes.length > 0) && (
                  <div className="pt-2 border-t border-sky-400/20 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] text-cyan-200">JUMP TO LINKED:</span>
                    {activeEntry.linkedEvidenceCodes.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onOpenEvidenceByCode(code)}
                        className="font-mono text-[10px] px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100 cursor-pointer"
                      >
                        {code} →
                      </button>
                    ))}
                    {activeEntry.linkedSuspectCodes.map((code) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => onOpenSuspectByCode(code)}
                        className="font-mono text-[10px] px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-100 cursor-pointer"
                      >
                        {code} →
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Tags */}
              <div className="flex flex-wrap items-center gap-2">
                <Tag className="w-3.5 h-3.5 text-cyan-300" />
                {activeEntry.tags.map((t) => (
                  <span
                    key={t}
                    className="inline-flex items-center gap-1 font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-slate-900/65 border border-sky-400/25 text-sky-100"
                  >
                    #{t}
                    <button
                      type="button"
                      onClick={() =>
                        updateActive({ tags: activeEntry.tags.filter((x) => x !== t) })
                      }
                      className="text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  type="text"
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && tagInput.trim()) {
                      e.preventDefault();
                      updateActive({
                        tags: Array.from(
                          new Set([...activeEntry.tags, tagInput.trim().toLowerCase()]),
                        ),
                      });
                      setTagInput('');
                    }
                  }}
                  placeholder="+ Add tag (Enter)"
                  className="bg-transparent border-b border-sky-400/35 font-mono text-xs text-white px-1 py-0.5 focus:border-cyan-300 focus:outline-none w-32"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
