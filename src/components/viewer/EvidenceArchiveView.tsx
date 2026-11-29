'use client';

import React, { useMemo, useState } from 'react';
import {
  Search,
  Bookmark,
  Lock,
  Eye,
  Filter,
  FileText,
  Image as ImageIcon,
  Headphones,
  Video,
  MessageSquareText,
  Table2,
  Mail,
  Binary,
} from 'lucide-react';
import type {
  ClientEvidence,
  ClientEvidenceRelation,
  ClientSuspect,
} from '@/lib/client-types';
import type { EvidenceAnnotation, EvidenceSection } from '@/lib/types';
import UniversalEvidenceViewer from './UniversalEvidenceViewer';

const TYPE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  pdf: FileText,
  image: ImageIcon,
  audio: Headphones,
  video: Video,
  transcript: MessageSquareText,
  spreadsheet: Table2,
  digital_comm: Mail,
  metadata: Binary,
};

export default function EvidenceArchiveView({
  sectionTitle,
  sectionFilter,
  allEvidence,
  evidenceRelations,
  suspects,
  selectedEvidenceId,
  viewedIds,
  bookmarkedIds,
  annotations,
  onSelectEvidence,
  onToggleBookmark,
  onUpdateAnnotation,
  onPinToBoard,
  onAddToCompare,
  onSelectSuspectById,
  onUnlockEvidence,
}: {
  sectionTitle: string;
  sectionFilter?: EvidenceSection;
  allEvidence: ClientEvidence[];
  evidenceRelations: ClientEvidenceRelation[];
  suspects: ClientSuspect[];
  selectedEvidenceId: string | null;
  viewedIds: string[];
  bookmarkedIds: string[];
  annotations: Record<string, EvidenceAnnotation>;
  onSelectEvidence: (id: string) => void;
  onToggleBookmark: (id: string) => void;
  onUpdateAnnotation: (id: string, ann: EvidenceAnnotation) => void;
  onPinToBoard: (ev: ClientEvidence) => void;
  onAddToCompare: (id: string) => void;
  onSelectSuspectById: (id: string) => void;
  onUnlockEvidence: (id: string, passcode?: string) => Promise<{ ok: boolean; error?: string }>;
}) {
  const [query, setQuery] = useState('');
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const [viewerTypeFilter, setViewerTypeFilter] = useState<string>('all');

  const sectionItems = useMemo(() => {
    return allEvidence.filter((e) => {
      if (sectionFilter && e.section !== sectionFilter) return false;
      if (onlyBookmarked && !bookmarkedIds.includes(e.id)) return false;
      if (viewerTypeFilter !== 'all' && e.viewerType !== viewerTypeFilter) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        const hay = `${e.evidenceCode} ${e.title} ${e.summary} ${e.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allEvidence, sectionFilter, onlyBookmarked, bookmarkedIds, viewerTypeFilter, query]);

  const activeEvidence =
    sectionItems.find((e) => e.id === selectedEvidenceId) ??
    allEvidence.find(
      (e) => e.id === selectedEvidenceId && (!sectionFilter || e.section === sectionFilter),
    ) ??
    sectionItems[0] ??
    null;

  return (
    <div className="space-y-4">
      {/* Section Header & Filters */}
      <div className="cyber-dock-glass rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200">
            EVIDENCE ARCHIVE MODULE
          </div>
          <h1 className="text-lg font-semibold text-white">{sectionTitle}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search code, title, tag..."
              className="cyber-input rounded-xl pl-8 pr-3 py-1.5 text-xs font-mono w-48"
            />
          </div>

          <select
            value={viewerTypeFilter}
            onChange={(e) => setViewerTypeFilter(e.target.value)}
            className="cyber-input rounded-xl px-2.5 py-1.5 text-xs font-mono"
          >
            <option value="all">ALL FORMATS</option>
            <option value="pdf">PDF</option>
            <option value="image">IMAGE</option>
            <option value="audio">AUDIO</option>
            <option value="video">VIDEO/CCTV</option>
            <option value="transcript">TRANSCRIPT</option>
            <option value="spreadsheet">SPREADSHEET</option>
            <option value="digital_comm">DIGITAL COMMS</option>
            <option value="metadata">METADATA</option>
          </select>

          <button
            type="button"
            onClick={() => setOnlyBookmarked((v) => !v)}
            className={`cyber-dock-pill inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 font-mono text-[11px] cursor-pointer ${
              onlyBookmarked
                ? 'border-amber-300/70 bg-amber-500/20 text-amber-100 font-semibold'
                : 'border-sky-400/30 bg-slate-800/65 text-sky-100 hover:border-cyan-300'
            }`}
          >
            <Bookmark className="w-3 h-3" /> BOOKMARKS
          </button>
        </div>
      </div>

      {sectionItems.length === 0 ? (
        <div className="cyber-dock-glass rounded-2xl p-10 text-center space-y-3">
          <Filter className="w-6 h-6 text-cyan-300/80 mx-auto" />
          <div className="font-mono text-xs text-slate-300">
            No evidence exhibits match the active filter in {sectionTitle}.
          </div>
          {(query || onlyBookmarked || viewerTypeFilter !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setOnlyBookmarked(false);
                setViewerTypeFilter('all');
              }}
              className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-cyan-300/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-1.5 font-mono text-[11px] text-cyan-100 cursor-pointer"
            >
              RESET FILTERS
            </button>
          )}
        </div>
      ) : (
        <div className="grid xl:grid-cols-12 gap-4 items-start">
          {/* Exhibit List Rail */}
          <div className="xl:col-span-4 space-y-2 max-h-[calc(100vh-220px)] overflow-y-auto pr-1">
            {sectionItems.map((item) => {
              const Icon = TYPE_ICONS[item.viewerType] ?? FileText;
              const isSelected = activeEvidence?.id === item.id;
              const isViewed = viewedIds.includes(item.id);
              const isSaved = bookmarkedIds.includes(item.id);
              const flag = annotations[item.id]?.flag;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectEvidence(item.id)}
                  className={`w-full text-left rounded-xl border p-3.5 transition cursor-pointer ${
                    isSelected
                      ? 'border-cyan-300/75 bg-gradient-to-br from-cyan-500/20 via-slate-800/85 to-indigo-500/20 shadow-[0_0_20px_-6px_rgba(34,211,238,0.5)]'
                      : 'border-sky-400/20 bg-slate-900/55 hover:border-cyan-300/45 hover:bg-slate-800/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-cyan-300">{item.evidenceCode}</span>
                      <span className="text-sky-200/80 inline-flex items-center gap-1">
                        <Icon className="w-3 h-3" /> {item.viewerType.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {item.accessRules?.locked && <Lock className="w-3 h-3 text-rose-300" />}
                      {isSaved && <Bookmark className="w-3 h-3 text-amber-300 fill-amber-300" />}
                      {isViewed && <Eye className="w-3 h-3 text-emerald-300" />}
                    </div>
                  </div>

                  <div className="text-xs font-semibold text-white mt-1.5 line-clamp-2">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-1 line-clamp-2 leading-snug">
                    {item.summary}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    {flag && flag !== 'none' && (
                      <span
                        className={`font-mono text-[9px] uppercase px-2 py-0.5 rounded-full ${
                          flag === 'contradiction'
                            ? 'bg-rose-500/25 border border-rose-400/45 text-rose-100'
                            : 'bg-amber-500/25 border border-amber-300/45 text-amber-100'
                        }`}
                      >
                        {flag}
                      </span>
                    )}
                    {item.tags.slice(0, 3).map((t) => (
                      <span
                        key={t}
                        className="font-mono text-[9px] px-2 py-0.5 rounded-full bg-slate-950/60 border border-sky-400/20 text-sky-200/85"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Universal Evidence Viewer Stage */}
          <div className="xl:col-span-8 min-w-0">
            {activeEvidence && (
              <UniversalEvidenceViewer
                evidence={activeEvidence}
                allEvidence={allEvidence}
                evidenceRelations={evidenceRelations}
                suspects={suspects}
                isBookmarked={bookmarkedIds.includes(activeEvidence.id)}
                annotation={annotations[activeEvidence.id]}
                onToggleBookmark={onToggleBookmark}
                onUpdateAnnotation={onUpdateAnnotation}
                onPinToBoard={onPinToBoard}
                onAddToCompare={onAddToCompare}
                onSelectEvidenceById={onSelectEvidence}
                onSelectSuspectById={onSelectSuspectById}
                onUnlockEvidence={onUnlockEvidence}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
