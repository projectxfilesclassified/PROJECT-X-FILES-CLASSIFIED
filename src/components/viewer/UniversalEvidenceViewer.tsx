'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Columns2,
  Pin,
  Lock,
  Unlock,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  FileText,
  Image as ImageIcon,
  Headphones,
  Video,
  MessageSquareText,
  Table2,
  Mail,
  Binary,
  Shield,
  Link2,
  Users,
  Search,
  Play,
  Pause,
  AlertTriangle,
  ExternalLink,
  ArrowUpDown,
  Eye,
  EyeOff,
  Copy,
  Check,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import type {
  ClientEvidence,
  ClientEvidenceRelation,
  ClientSuspect,
} from '@/lib/client-types';
import type { EvidenceAnnotation } from '@/lib/types';
import CctvCanvasPlayer from './CctvCanvasPlayer';

export interface UniversalEvidenceViewerProps {
  evidence: ClientEvidence;
  allEvidence: ClientEvidence[];
  evidenceRelations: ClientEvidenceRelation[];
  suspects: ClientSuspect[];
  isBookmarked: boolean;
  annotation?: EvidenceAnnotation;
  compact?: boolean;
  onToggleBookmark: (evidenceId: string) => void;
  onUpdateAnnotation: (evidenceId: string, annotation: EvidenceAnnotation) => void;
  onPinToBoard: (evidence: ClientEvidence) => void;
  onAddToCompare: (evidenceId: string) => void;
  onSelectEvidenceById: (evidenceId: string) => void;
  onSelectSuspectById: (suspectId: string) => void;
  onUnlockEvidence: (evidenceId: string, passcode?: string) => Promise<{ ok: boolean; error?: string }>;
}

const VIEWER_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  pdf: { label: 'PDF Document', icon: FileText },
  image: { label: 'Forensic Image', icon: ImageIcon },
  audio: { label: 'Audio Recording', icon: Headphones },
  video: { label: 'CCTV / Video', icon: Video },
  transcript: { label: 'Transcript', icon: MessageSquareText },
  spreadsheet: { label: 'Spreadsheet', icon: Table2 },
  digital_comm: { label: 'Digital Comms', icon: Mail },
  metadata: { label: 'Metadata Record', icon: Binary },
};

export default function UniversalEvidenceViewer({
  evidence,
  allEvidence,
  evidenceRelations,
  suspects,
  isBookmarked,
  annotation,
  compact = false,
  onToggleBookmark,
  onUpdateAnnotation,
  onPinToBoard,
  onAddToCompare,
  onSelectEvidenceById,
  onSelectSuspectById,
  onUnlockEvidence,
}: UniversalEvidenceViewerProps) {
  const [passcodeInput, setPasscodeInput] = useState('');
  const [unlockError, setUnlockError] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // PDF view toggle & copy feedback
  const [pdfMode, setPdfMode] = useState<'embed' | 'reader'>('reader');
  const [copiedPage, setCopiedPage] = useState<number | null>(null);

  // Image forensic controls
  const [imgZoom, setImgZoom] = useState(1);
  const [imgFilter, setImgFilter] = useState<'normal' | 'contrast' | 'invert' | 'mono'>('normal');
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null);
  const [showHotspots, setShowHotspots] = useState(true);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioTime, setAudioTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioSpeed, setAudioSpeed] = useState(1);
  const [audioError, setAudioError] = useState('');
  const [audioSpeakerFilter, setAudioSpeakerFilter] = useState<string>('all');

  // Shared viewer search, filters & sort
  const [localSearch, setLocalSearch] = useState('');
  const [keyOnlyFilter, setKeyOnlyFilter] = useState(false);
  const [anomaliesOnly, setAnomaliesOnly] = useState(false);
  const [deletedOnly, setDeletedOnly] = useState(false);
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Local note draft
  const [noteText, setNoteText] = useState(annotation?.note ?? '');
  const [noteFlag, setNoteFlag] = useState<EvidenceAnnotation['flag']>(annotation?.flag ?? 'none');
  const [showChain, setShowChain] = useState(false);

  useEffect(() => {
    setNoteText(annotation?.note ?? '');
    setNoteFlag(annotation?.flag ?? 'none');
  }, [evidence.id, annotation?.note, annotation?.flag]);

  useEffect(() => {
    setImgZoom(1);
    setImgFilter('normal');
    setActiveHotspotId(null);
    setShowHotspots(true);
    setLocalSearch('');
    setKeyOnlyFilter(false);
    setAnomaliesOnly(false);
    setDeletedOnly(false);
    setSortCol(null);
    setPasscodeInput('');
    setUnlockError('');
    setAudioPlaying(false);
    setAudioTime(0);
    setAudioError('');
    setAudioSpeakerFilter('all');
    setCopiedPage(null);
    setPdfMode(evidence.structuredContent?.documentPages?.length ? 'reader' : 'embed');
  }, [evidence.id, evidence.structuredContent?.documentPages?.length]);

  const primaryAsset = evidence.assets?.[0] ?? null;
  const viewerMeta = VIEWER_META[evidence.viewerType] ?? VIEWER_META.pdf;
  const ViewerIcon = viewerMeta.icon;

  // Related exhibits from evidenceRelations
  const relatedExhibits = useMemo(() => {
    const links: { item: ClientEvidence; relationLabel: string; relationType: string }[] = [];
    for (const rel of evidenceRelations) {
      if (rel.sourceEvidenceId === evidence.id) {
        const target = allEvidence.find((e) => e.id === rel.targetEvidenceId);
        if (target) links.push({ item: target, relationLabel: rel.label, relationType: rel.relationType });
      } else if (rel.targetEvidenceId === evidence.id) {
        const source = allEvidence.find((e) => e.id === rel.sourceEvidenceId);
        if (source) links.push({ item: source, relationLabel: rel.label, relationType: rel.relationType });
      }
    }
    return links;
  }, [evidence.id, evidenceRelations, allEvidence]);

  const linkedSuspects = useMemo(
    () => suspects.filter((s) => evidence.relatedSuspectIds?.includes(s.id)),
    [suspects, evidence.relatedSuspectIds],
  );

  const audioSpeakers = useMemo(() => {
    const lines = evidence.structuredContent?.transcriptLines ?? [];
    return Array.from(new Set(lines.map((l) => l.speaker).filter(Boolean)));
  }, [evidence.structuredContent?.transcriptLines]);

  const activeHotspot = useMemo(() => {
    const hsList = evidence.structuredContent?.hotspots ?? [];
    if (!activeHotspotId) return null;
    const idx = hsList.findIndex((h) => h.id === activeHotspotId);
    if (idx === -1) return null;
    return { hs: hsList[idx], idx };
  }, [evidence.structuredContent?.hotspots, activeHotspotId]);

  async function handleUnlockSubmit(e: React.FormEvent) {
    e.preventDefault();
    setUnlockError('');
    setUnlocking(true);
    try {
      const res = await onUnlockEvidence(evidence.id, passcodeInput);
      if (!res.ok) {
        setUnlockError(res.error || 'Unlock condition failed.');
      }
    } finally {
      setUnlocking(false);
    }
  }

  function persistAnnotation(nextText: string, nextFlag: EvidenceAnnotation['flag']) {
    setNoteText(nextText);
    setNoteFlag(nextFlag);
    onUpdateAnnotation(evidence.id, {
      note: nextText,
      flag: nextFlag,
      updatedAt: new Date().toISOString(),
    });
  }

  function handleCopyExcerpt(pageNumber: number, heading: string | undefined, body: string) {
    const formatted = `[${evidence.evidenceCode}] ${heading || `Page ${pageNumber}`}\n${body}`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(formatted);
      setCopiedPage(pageNumber);
      setTimeout(() => setCopiedPage((curr) => (curr === pageNumber ? null : curr)), 1800);
    }
  }

  const imgFilterCss =
    imgFilter === 'contrast'
      ? 'contrast(1.45) brightness(1.08)'
      : imgFilter === 'invert'
        ? 'invert(1) hue-rotate(180deg)'
        : imgFilter === 'mono'
          ? 'grayscale(1) contrast(1.25)'
          : 'none';

  // Render Lock Gate for server-locked Hidden Clues
  if (evidence.accessRules?.locked) {
    const unlockType = evidence.accessRules.unlockType ?? 'passcode';
    return (
      <div className="cyber-dock-glass rounded-2xl border-amber-300/45 overflow-hidden">
        <div className="border-b border-sky-400/20 bg-slate-900/65 px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-300/50 text-amber-200 font-semibold">
                {evidence.evidenceCode}
              </span>
              <span className="text-rose-300 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> ENCRYPTED / RESTRICTED ACCESS
              </span>
              <span className="px-2 py-0.5 rounded-full border border-sky-400/30 bg-slate-800/75 text-sky-200 text-[10px] uppercase">
                PROTOCOL: {unlockType.replace(/_/g, ' ')}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-white mt-1.5">{evidence.title}</h2>
          </div>
        </div>

        <div className="p-8 max-w-xl mx-auto text-center">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/15 border border-amber-300/55 flex items-center justify-center mb-4 shadow-[0_0_24px_rgba(251,191,36,0.2)]">
            <Lock className="w-7 h-7 text-amber-300" />
          </div>
          <div className="font-mono text-xs tracking-[0.2em] text-amber-200 uppercase">
            {evidence.accessRules.lockReason || 'RESTRICTED FORENSIC VAULT'}
          </div>
          <p className="text-sm text-slate-200 mt-3 leading-relaxed">
            {evidence.accessRules.hint ||
              'Cross-reference other case exhibits to discover the authorization credential.'}
          </p>

          <form onSubmit={handleUnlockSubmit} className="mt-6 space-y-3">
            {unlockType === 'passcode' && (
              <input
                type="text"
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="ENTER DECRYPTION CODE..."
                className="cyber-input w-full max-w-xs mx-auto block text-center rounded-xl px-4 py-2.5 font-mono text-sm tracking-[0.22em] uppercase"
              />
            )}

            {unlockError && (
              <div className="text-xs font-mono text-rose-100 bg-rose-500/20 border border-rose-400/60 rounded-xl px-3.5 py-2">
                {unlockError}
              </div>
            )}

            <button
              type="submit"
              disabled={unlocking}
              className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 hover:brightness-110 text-slate-950 font-mono text-xs font-bold uppercase tracking-wider px-5 py-2.5 transition cursor-pointer disabled:opacity-60"
            >
              <Unlock className="w-4 h-4" />
              {unlocking ? 'VERIFYING ON SERVER...' : 'DECRYPT & UNLOCK EXHIBIT'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="cyber-dock-glass rounded-2xl flex flex-col overflow-hidden">
      {/* Header Strip */}
      <div className="border-b border-sky-400/20 bg-slate-900/60 px-4 sm:px-5 py-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100 font-semibold">
                {evidence.evidenceCode}
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-800/80 border border-sky-400/30 text-sky-100 inline-flex items-center gap-1">
                <ViewerIcon className="w-3 h-3 text-cyan-300" />
                {viewerMeta.label}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full border text-[10px] ${
                  evidence.classification === 'FORENSIC_SEALED' ||
                  evidence.classification === 'RESTRICTED'
                    ? 'border-rose-400/60 bg-rose-500/20 text-rose-100'
                    : 'border-sky-400/25 bg-slate-900/65 text-slate-200'
                }`}
              >
                {evidence.classification.replace(/_/g, ' ')}
              </span>
              {evidence.isHiddenClue && (
                <span className="px-2.5 py-0.5 rounded-full border border-emerald-400/55 bg-emerald-500/20 text-emerald-100 text-[10px]">
                  DECRYPTED VAULT
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-semibold text-white mt-1.5 leading-snug">
              {evidence.title}
            </h2>
            {evidence.summary && (
              <p className="text-xs text-slate-300 mt-1 leading-relaxed">{evidence.summary}</p>
            )}
          </div>

          {!compact && (
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onToggleBookmark(evidence.id)}
                className={`cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-mono text-[11px] transition cursor-pointer ${
                  isBookmarked
                    ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                    : 'border-sky-400/30 bg-slate-800/70 text-sky-100 hover:border-cyan-300'
                }`}
              >
                {isBookmarked ? (
                  <BookmarkCheck className="w-3.5 h-3.5" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5" />
                )}
                {isBookmarked ? 'BOOKMARKED' : 'BOOKMARK'}
              </button>

              <button
                type="button"
                onClick={() => onPinToBoard(evidence)}
                className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 px-3 py-1.5 font-mono text-[11px] text-sky-100 transition cursor-pointer"
              >
                <Pin className="w-3.5 h-3.5 text-cyan-300" />
                PIN TO BOARD
              </button>

              <button
                type="button"
                onClick={() => onAddToCompare(evidence.id)}
                className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 px-3 py-1.5 font-mono text-[11px] text-sky-100 transition cursor-pointer"
              >
                <Columns2 className="w-3.5 h-3.5 text-cyan-300" />
                COMPARE
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content Stage — Adapts Dynamically to ALL 8 Viewer Types */}
      <div className="p-4 sm:p-5 space-y-5">
        {/* 1. PDF VIEWER */}
        {evidence.viewerType === 'pdf' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/20 bg-slate-900/55 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                {evidence.structuredContent?.documentPages?.length ? (
                  <button
                    type="button"
                    onClick={() => setPdfMode('reader')}
                    className={`cyber-dock-pill px-3 py-1 rounded-lg border cursor-pointer ${
                      pdfMode === 'reader'
                        ? 'cyber-dock-pill-active font-semibold'
                        : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                    }`}
                  >
                    FORENSIC TEXT READER
                  </button>
                ) : null}
                {primaryAsset && (
                  <button
                    type="button"
                    onClick={() => setPdfMode('embed')}
                    className={`cyber-dock-pill px-3 py-1 rounded-lg border cursor-pointer ${
                      pdfMode === 'embed'
                        ? 'cyber-dock-pill-active font-semibold'
                        : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                    }`}
                  >
                    ORIGINAL PDF ({Math.max(1, Math.round(primaryAsset.byteSize / 1024))} KB)
                  </button>
                )}
              </div>

              {primaryAsset && (
                <a
                  href={primaryAsset.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-mono text-[11px] text-cyan-300 hover:text-white transition"
                >
                  OPEN SIGNED PDF <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {pdfMode === 'embed' && primaryAsset ? (
              <div className="rounded-xl border border-sky-400/30 bg-slate-950 overflow-hidden shadow-lg">
                <iframe
                  src={primaryAsset.url}
                  title={evidence.title}
                  className="w-full h-[520px] bg-white"
                />
              </div>
            ) : (
              <div className="space-y-3">
                {(evidence.structuredContent?.documentPages?.length ?? 0) > 1 && (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-sky-300/70 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={localSearch}
                      onChange={(e) => setLocalSearch(e.target.value)}
                      placeholder="Filter document pages by keyword, time, or substance..."
                      className="cyber-input w-full rounded-xl pl-9 pr-3 py-2 text-xs font-mono"
                    />
                  </div>
                )}

                {(() => {
                  const pages = (evidence.structuredContent?.documentPages ?? []).filter((page) => {
                    if (!localSearch.trim()) return true;
                    const q = localSearch.toLowerCase();
                    return (
                      (page.heading ?? '').toLowerCase().includes(q) ||
                      page.body.toLowerCase().includes(q)
                    );
                  });

                  if (!evidence.structuredContent?.documentPages?.length) {
                    return (
                      <div className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-5 text-sm text-slate-300">
                        {evidence.description || 'Open the signed PDF above to inspect this exhibit.'}
                      </div>
                    );
                  }

                  if (pages.length === 0) {
                    return (
                      <div className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-5 text-center font-mono text-xs text-slate-400">
                        No pages matched &quot;{localSearch}&quot;.
                      </div>
                    );
                  }

                  return pages.map((page) => (
                    <div
                      key={page.pageNumber}
                      className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-5 relative"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-400/15 pb-2.5 mb-3">
                        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-cyan-200">
                          {page.heading || `Document Page ${page.pageNumber}`}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[10px] text-slate-400">
                            PAGE {page.pageNumber} // {evidence.evidenceCode}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyExcerpt(page.pageNumber, page.heading, page.body)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/25 bg-slate-800/75 hover:border-cyan-300 px-2 py-0.5 font-mono text-[10px] text-sky-200 cursor-pointer transition"
                          >
                            {copiedPage === page.pageNumber ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-300" /> COPIED
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" /> COPY
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-line font-sans">
                        {page.body}
                      </p>
                    </div>
                  ));
                })()}
              </div>
            )}
          </div>
        )}

        {/* 2. IMAGE & INTERACTIVE CRIME SCENE VIEWER */}
        {evidence.viewerType === 'image' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/25 bg-slate-900/65 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setImgZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))}
                  className="cyber-dock-pill rounded-lg border border-sky-400/25 bg-slate-800/75 p-1.5 text-sky-100 hover:border-cyan-300 cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono text-[11px] text-cyan-200 font-semibold w-12 text-center">
                  {Math.round(imgZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setImgZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
                  className="cyber-dock-pill rounded-lg border border-sky-400/25 bg-slate-800/75 p-1.5 text-sky-100 hover:border-cyan-300 cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImgZoom(1);
                    setImgFilter('normal');
                  }}
                  className="cyber-dock-pill rounded-lg border border-sky-400/25 bg-slate-800/75 p-1.5 text-sky-100 hover:border-cyan-300 cursor-pointer"
                  title="Reset View"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                {(evidence.structuredContent?.hotspots?.length ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowHotspots((v) => !v)}
                    className={`cyber-dock-pill ml-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border font-mono text-[10px] cursor-pointer ${
                      showHotspots
                        ? 'cyber-dock-pill-active font-semibold'
                        : 'border-sky-400/25 bg-slate-800/75 text-slate-300'
                    }`}
                  >
                    {showHotspots ? <Eye className="w-3 h-3" /> : <EyeOff className="w-3 h-3" />}
                    PINS {showHotspots ? 'ON' : 'OFF'}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                {(
                  [
                    ['normal', 'RAW'],
                    ['contrast', 'ENHANCE'],
                    ['invert', 'UV/INVERT'],
                    ['mono', 'MONO'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setImgFilter(key)}
                    className={`cyber-dock-pill px-2.5 py-1 rounded-lg border cursor-pointer ${
                      imgFilter === key
                        ? 'cyber-dock-pill-active font-semibold'
                        : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-sky-400/30 bg-slate-950/90 overflow-auto max-h-[520px] p-3">
              {primaryAsset ? (
                <div
                  className="relative inline-block origin-top-left transition-transform"
                  style={{ transform: `scale(${imgZoom})`, width: '100%' }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={primaryAsset.url}
                    alt={evidence.title}
                    style={{ filter: imgFilterCss }}
                    className="w-full h-auto rounded-lg block select-none"
                  />

                  {/* Interactive Crime Scene / Photo Hotspots */}
                  {showHotspots &&
                    (evidence.structuredContent?.hotspots ?? []).map((hs, idx) => (
                      <button
                        key={hs.id}
                        type="button"
                        onClick={() =>
                          setActiveHotspotId(activeHotspotId === hs.id ? null : hs.id)
                        }
                        style={{ left: `${hs.xPercent}%`, top: `${hs.yPercent}%` }}
                        className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 rounded-full font-mono text-[11px] font-bold flex items-center justify-center border-2 transition cursor-pointer shadow-lg ${
                          activeHotspotId === hs.id
                            ? 'bg-rose-500 border-white text-white scale-125 ring-4 ring-rose-400/40'
                            : 'bg-cyan-400 border-slate-950 text-slate-950 hover:scale-110 shadow-[0_0_12px_rgba(34,211,238,0.7)]'
                        }`}
                        title={hs.label}
                      >
                        {idx + 1}
                      </button>
                    ))}
                </div>
              ) : (
                <div className="py-12 text-center font-mono text-xs text-slate-400">
                  No image asset attached to this exhibit.
                </div>
              )}
            </div>

            {/* Active Hotspot Live Callout Banner */}
            {activeHotspot && (
              <div className="rounded-xl border border-cyan-300/60 bg-cyan-500/15 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="font-mono text-[11px] font-bold text-cyan-100">
                    PIN #{activeHotspot.idx + 1} · {activeHotspot.hs.label}
                  </div>
                  <p className="text-xs text-slate-100 mt-1 leading-relaxed">
                    {activeHotspot.hs.detail}
                  </p>
                </div>
                {activeHotspot.hs.linkedEvidenceCode &&
                  (() => {
                    const linked = allEvidence.find(
                      (e) => e.evidenceCode === activeHotspot.hs.linkedEvidenceCode,
                    );
                    return linked ? (
                      <button
                        type="button"
                        onClick={() => onSelectEvidenceById(linked.id)}
                        className="cyber-dock-pill shrink-0 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 px-3 py-1.5 font-mono text-[11px] font-bold text-slate-950 cursor-pointer"
                      >
                        OPEN {linked.evidenceCode} →
                      </button>
                    ) : null;
                  })()}
              </div>
            )}

            {/* Interactive Hotspot Index */}
            {evidence.structuredContent?.hotspots?.length ? (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {evidence.structuredContent.hotspots.map((hs, idx) => {
                  const linked = hs.linkedEvidenceCode
                    ? allEvidence.find((e) => e.evidenceCode === hs.linkedEvidenceCode)
                    : null;
                  const active = activeHotspotId === hs.id;
                  return (
                    <div
                      key={hs.id}
                      onClick={() => setActiveHotspotId(hs.id)}
                      className={`rounded-xl border p-3 text-xs transition cursor-pointer ${
                        active
                          ? 'border-cyan-300/80 bg-cyan-500/18 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                          : 'border-sky-400/20 bg-slate-900/60 hover:border-cyan-300/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-cyan-200">
                          [{idx + 1}] {hs.label}
                        </span>
                        {linked && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectEvidenceById(linked.id);
                            }}
                            className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-400/50 text-rose-100 hover:bg-rose-500 hover:text-white cursor-pointer transition"
                          >
                            OPEN {linked.evidenceCode}
                          </button>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-300 mt-1 leading-snug">{hs.detail}</p>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        )}

        {/* 3. AUDIO ARCHIVE PLAYER + SYNCHRONIZED TRANSCRIPT */}
        {evidence.viewerType === 'audio' && (
          <div className="space-y-4">
            <div className="rounded-xl border border-sky-400/25 bg-slate-900/65 p-4 space-y-3">
              {primaryAsset && (
                <audio
                  ref={audioRef}
                  src={primaryAsset.url}
                  onTimeUpdate={(e) => setAudioTime(e.currentTarget.currentTime)}
                  onLoadedMetadata={(e) => {
                    setAudioDuration(e.currentTarget.duration);
                    setAudioError('');
                  }}
                  onEnded={() => setAudioPlaying(false)}
                  onError={() => {
                    setAudioPlaying(false);
                    setAudioError('Audio stream could not be decoded in this browser. Read the synchronized transcript below.');
                  }}
                  className="hidden"
                />
              )}

              {audioError && (
                <div className="rounded-xl border border-amber-300/50 bg-amber-500/15 px-3 py-2 font-mono text-[11px] text-amber-100">
                  {audioError}
                </div>
              )}

              {/* Stylized Cyber Neon Forensic Waveform Bars */}
              <div className="h-16 rounded-xl bg-slate-950/90 border border-sky-400/20 px-3 flex items-center gap-1 overflow-hidden">
                {Array.from({ length: 56 }, (_, idx) => {
                  const effectiveDur =
                    audioDuration || evidence.structuredContent?.mediaDurationSeconds || 0;
                  const pct = effectiveDur > 0 ? audioTime / effectiveDur : 0;
                  const played = idx / 56 <= pct;
                  const barHeight = 20 + Math.abs(Math.sin(idx * 0.72 + 1.3) * 65);
                  return (
                    <div
                      key={idx}
                      onClick={() => {
                        if (audioRef.current && effectiveDur > 0) {
                          audioRef.current.currentTime = (idx / 56) * effectiveDur;
                        }
                      }}
                      className={`flex-1 rounded-sm transition-all cursor-pointer ${
                        played
                          ? 'bg-gradient-to-t from-cyan-400 to-sky-300 shadow-[0_0_8px_rgba(34,211,238,0.6)]'
                          : 'bg-slate-700/80 hover:bg-cyan-400/60'
                      }`}
                      style={{ height: `${barHeight}%` }}
                    />
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!audioRef.current) return;
                      if (audioPlaying) {
                        audioRef.current.pause();
                        setAudioPlaying(false);
                      } else {
                        void audioRef.current.play().catch(() => {
                          setAudioError('Playback blocked or audio file unavailable.');
                        });
                        setAudioPlaying(true);
                      }
                    }}
                    className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:brightness-110 px-3.5 py-1.5 font-mono text-xs font-bold text-slate-950 cursor-pointer"
                  >
                    {audioPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {audioPlaying ? 'PAUSE' : 'PLAY AUDIO'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (audioRef.current) {
                        audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 5);
                      }
                    }}
                    className="cyber-dock-pill rounded-xl border border-sky-400/25 bg-slate-800/75 px-2.5 py-1.5 font-mono text-[11px] text-sky-100 hover:border-cyan-300 cursor-pointer"
                    title="Rewind 5 seconds"
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (audioRef.current) {
                        const maxDur = audioDuration || evidence.structuredContent?.mediaDurationSeconds || 60;
                        audioRef.current.currentTime = Math.min(maxDur, audioRef.current.currentTime + 5);
                      }
                    }}
                    className="cyber-dock-pill rounded-xl border border-sky-400/25 bg-slate-800/75 px-2.5 py-1.5 font-mono text-[11px] text-sky-100 hover:border-cyan-300 cursor-pointer"
                    title="Forward 5 seconds"
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-xs text-cyan-200 font-semibold ml-1">
                    {audioTime.toFixed(1)}s /{' '}
                    {(audioDuration || evidence.structuredContent?.mediaDurationSeconds || 0).toFixed(1)}s
                  </span>
                </div>

                <div className="flex items-center gap-1 font-mono text-[11px]">
                  {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setAudioSpeed(r);
                        if (audioRef.current) audioRef.current.playbackRate = r;
                      }}
                      className={`cyber-dock-pill px-2.5 py-1 rounded-lg border cursor-pointer ${
                        audioSpeed === r
                          ? 'cyber-dock-pill-active font-bold'
                          : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Synchronized Audio Transcript */}
            {evidence.structuredContent?.transcriptLines?.length ? (
              <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
                    SYNCHRONIZED AUDIO TRANSCRIPT (CLICK LINE TO SEEK)
                  </div>
                  {audioSpeakers.length > 1 && (
                    <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
                      <button
                        type="button"
                        onClick={() => setAudioSpeakerFilter('all')}
                        className={`px-2 py-0.5 rounded-full border cursor-pointer ${
                          audioSpeakerFilter === 'all'
                            ? 'cyber-dock-pill-active'
                            : 'border-sky-400/25 bg-slate-800/70 text-slate-300'
                        }`}
                      >
                        ALL
                      </button>
                      {audioSpeakers.map((sp) => (
                        <button
                          key={sp}
                          type="button"
                          onClick={() => setAudioSpeakerFilter(sp)}
                          className={`px-2 py-0.5 rounded-full border cursor-pointer ${
                            audioSpeakerFilter === sp
                              ? 'cyber-dock-pill-active'
                              : 'border-sky-400/25 bg-slate-800/70 text-slate-300'
                          }`}
                        >
                          {sp}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  {evidence.structuredContent.transcriptLines
                    .filter((l) => audioSpeakerFilter === 'all' || l.speaker === audioSpeakerFilter)
                    .map((line) => {
                      const isActive =
                        typeof line.seconds === 'number' &&
                        audioTime >= line.seconds &&
                        audioTime < line.seconds + 5;
                      return (
                        <div
                          key={line.id}
                          onClick={() => {
                            if (audioRef.current && typeof line.seconds === 'number') {
                              audioRef.current.currentTime = line.seconds;
                              void audioRef.current.play().catch(() => {});
                              setAudioPlaying(true);
                            }
                          }}
                          className={`rounded-xl border px-3.5 py-2.5 text-xs transition cursor-pointer ${
                            isActive
                              ? 'border-cyan-300/80 bg-cyan-500/20 shadow-[0_0_16px_rgba(34,211,238,0.18)]'
                              : line.highlight
                                ? 'border-rose-400/50 bg-rose-500/12'
                                : 'border-sky-400/20 bg-slate-900/70 hover:border-cyan-300/50'
                          }`}
                        >
                          <div className="flex items-center gap-2 font-mono text-[10px]">
                            <span className="text-cyan-300 font-semibold">[{line.timestamp}]</span>
                            <span className="font-bold text-white">{line.speaker}</span>
                            {line.role && <span className="text-slate-400">({line.role})</span>}
                            {line.highlight && (
                              <span className="ml-auto px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-100 text-[9px]">
                                KEY CUE
                              </span>
                            )}
                          </div>
                          <p className="text-slate-100 mt-1 leading-relaxed">{line.text}</p>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* 4. VIDEO / CCTV VIEWER */}
        {evidence.viewerType === 'video' &&
          (primaryAsset ? (
            <CctvCanvasPlayer
              assetUrl={primaryAsset.url}
              mimeType={primaryAsset.mimeType}
              fallbackMarkers={evidence.structuredContent?.mediaMarkers}
            />
          ) : (
            <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-8 text-center font-mono text-xs text-slate-400">
              No CCTV video or telemetry stream attached to this exhibit.
            </div>
          ))}

        {/* 5. TRANSCRIPT VIEWER (Witness Statements & Interrogations) */}
        {evidence.viewerType === 'transcript' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-sky-300/70 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Filter transcript keywords or speaker..."
                  className="cyber-input w-full rounded-xl pl-9 pr-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => setKeyOnlyFilter((v) => !v)}
                className={`cyber-dock-pill rounded-xl border px-3 py-2 font-mono text-[11px] cursor-pointer ${
                  keyOnlyFilter
                    ? 'border-rose-400/75 bg-rose-500/25 text-rose-100 font-semibold'
                    : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                }`}
              >
                {keyOnlyFilter ? 'KEY STATEMENTS ONLY ✓' : 'KEY STATEMENTS'}
              </button>
            </div>

            <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
              {(evidence.structuredContent?.transcriptLines ?? [])
                .filter((ln) => {
                  if (keyOnlyFilter && !ln.highlight) return false;
                  if (!localSearch.trim()) return true;
                  const q = localSearch.toLowerCase();
                  return (
                    ln.text.toLowerCase().includes(q) || ln.speaker.toLowerCase().includes(q)
                  );
                })
                .map((ln) => (
                  <div
                    key={ln.id}
                    className={`rounded-xl border p-3.5 ${
                      ln.highlight
                        ? 'border-rose-400/55 bg-rose-500/14'
                        : 'border-sky-400/20 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="text-cyan-300">{ln.timestamp}</span>
                        <span className="font-semibold text-white">{ln.speaker}</span>
                        {ln.role && <span className="text-slate-400">· {ln.role}</span>}
                      </div>
                      {ln.highlight && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/50 text-rose-100">
                          KEY STATEMENT
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-100 mt-1.5 leading-relaxed">{ln.text}</p>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 6. SPREADSHEET / ACCESS LEDGER VIEWER */}
        {evidence.viewerType === 'spreadsheet' && evidence.structuredContent?.spreadsheet && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-mono text-xs text-cyan-200 font-semibold">
                SHEET: {evidence.structuredContent.spreadsheet.sheetName}
              </div>
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setAnomaliesOnly((v) => !v)}
                  className={`cyber-dock-pill rounded-xl border px-3 py-1.5 font-mono text-[10px] cursor-pointer ${
                    anomaliesOnly
                      ? 'border-rose-400/75 bg-rose-500/25 text-rose-100 font-semibold'
                      : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                  }`}
                >
                  {anomaliesOnly ? 'FLAGGED ONLY ✓' : 'FLAGGED ONLY'}
                </button>
                <div className="relative flex-1 sm:w-60">
                  <Search className="w-3.5 h-3.5 text-sky-300/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={localSearch}
                    onChange={(e) => setLocalSearch(e.target.value)}
                    placeholder="Filter rows..."
                    className="cyber-input w-full rounded-xl pl-8 pr-3 py-1.5 text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 overflow-x-auto">
              <table className="w-full text-left border-collapse font-mono text-xs">
                <thead>
                  <tr className="bg-slate-900/90 border-b border-sky-400/25 text-sky-200">
                    {evidence.structuredContent.spreadsheet.columns.map((col) => (
                      <th
                        key={col.key}
                        onClick={() => {
                          if (sortCol === col.key) {
                            setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
                          } else {
                            setSortCol(col.key);
                            setSortDir('asc');
                          }
                        }}
                        className="px-3 py-2.5 uppercase text-[10px] tracking-wider cursor-pointer hover:text-white select-none"
                      >
                        <span className="inline-flex items-center gap-1">
                          {col.label}{' '}
                          <ArrowUpDown
                            className={`w-3 h-3 ${sortCol === col.key ? 'text-cyan-300' : 'opacity-50'}`}
                          />
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sky-400/15">
                  {(() => {
                    const sheet = evidence.structuredContent.spreadsheet!;
                    let rows = [...sheet.rows];
                    if (anomaliesOnly) {
                      rows = rows.filter((r) => {
                        const fv = String(r.flag ?? '').toUpperCase();
                        return (
                          fv.includes('CRITICAL') ||
                          fv.includes('ANOMALY') ||
                          fv.includes('CHECK') ||
                          fv.includes('VERIFY')
                        );
                      });
                    }
                    if (localSearch.trim()) {
                      const q = localSearch.toLowerCase();
                      rows = rows.filter((r) =>
                        Object.values(r).some((v) => String(v ?? '').toLowerCase().includes(q)),
                      );
                    }
                    if (sortCol) {
                      rows.sort((a, b) => {
                        const va = String(a[sortCol] ?? '');
                        const vb = String(b[sortCol] ?? '');
                        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
                      });
                    }
                    return rows.map((row, idx) => {
                      const flagVal = String(row.flag ?? '').toUpperCase();
                      const isCrit = flagVal.includes('CRITICAL');
                      const isWarn =
                        flagVal.includes('ANOMALY') ||
                        flagVal.includes('CHECK') ||
                        flagVal.includes('VERIFY');
                      return (
                        <tr
                          key={idx}
                          className={
                            isCrit
                              ? 'bg-rose-500/18 text-rose-50'
                              : isWarn
                                ? 'bg-amber-500/14 text-amber-50'
                                : 'bg-slate-900/45 hover:bg-sky-500/10 text-slate-200'
                          }
                        >
                          {sheet.columns.map((col) => (
                            <td key={col.key} className="px-3 py-2.5 whitespace-nowrap">
                              {col.type === 'flag' ? (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    isCrit
                                      ? 'bg-rose-500/80 text-white'
                                      : isWarn
                                        ? 'bg-amber-400/25 border border-amber-300/50 text-amber-100'
                                        : 'bg-slate-800/80 border border-sky-400/20 text-slate-300'
                                  }`}
                                >
                                  {String(row[col.key] ?? '')}
                                </span>
                              ) : (
                                String(row[col.key] ?? '')
                              )}
                            </td>
                          ))}
                        </tr>
                      );
                    });
                  })()}
                </tbody>
              </table>
            </div>
            {evidence.structuredContent.spreadsheet.summaryNote && (
              <div className="rounded-xl border border-sky-400/20 bg-slate-900/55 px-3 py-2 text-[11px] font-mono text-sky-200/85">
                NOTE: {evidence.structuredContent.spreadsheet.summaryNote}
              </div>
            )}
          </div>
        )}

        {/* 7. DIGITAL COMMUNICATIONS VIEWER */}
        {evidence.viewerType === 'digital_comm' && (
          <div className="space-y-3">
            {evidence.structuredContent?.commHeader && (
              <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-3.5 grid sm:grid-cols-2 gap-2.5 font-mono text-[11px]">
                <div>
                  <span className="text-slate-400">SOURCE: </span>
                  <span className="text-white font-semibold">
                    {evidence.structuredContent.commHeader.deviceOwner}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">EXTRACTION: </span>
                  <span className="text-cyan-200">
                    {evidence.structuredContent.commHeader.extractionTool}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">CHANNELS: </span>
                  <span className="text-slate-200">
                    {evidence.structuredContent.commHeader.account}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">WINDOW: </span>
                  <span className="text-slate-200">
                    {evidence.structuredContent.commHeader.dateRange}
                  </span>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-sky-300/70 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={localSearch}
                  onChange={(e) => setLocalSearch(e.target.value)}
                  placeholder="Search sender, subject, or message text..."
                  className="cyber-input w-full rounded-xl pl-9 pr-3 py-2 text-xs font-mono"
                />
              </div>
              <button
                type="button"
                onClick={() => setDeletedOnly((v) => !v)}
                className={`cyber-dock-pill rounded-xl border px-3 py-2 font-mono text-[11px] cursor-pointer ${
                  deletedOnly
                    ? 'border-rose-400/75 bg-rose-500/25 text-rose-100 font-semibold'
                    : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                }`}
              >
                {deletedOnly ? 'RECOVERED DELETED ONLY ✓' : 'RECOVERED DELETED'}
              </button>
            </div>

            <div className="space-y-2.5">
              {(evidence.structuredContent?.messages ?? [])
                .filter((msg) => {
                  if (deletedOnly && !msg.deletedRecovered) return false;
                  if (!localSearch.trim()) return true;
                  const q = localSearch.toLowerCase();
                  return (
                    msg.sender.toLowerCase().includes(q) ||
                    (msg.recipient ?? '').toLowerCase().includes(q) ||
                    (msg.subject ?? '').toLowerCase().includes(q) ||
                    msg.body.toLowerCase().includes(q)
                  );
                })
                .map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl border p-3.5 ${
                      msg.deletedRecovered
                        ? 'border-rose-400/55 bg-rose-500/14'
                        : msg.direction === 'internal'
                          ? 'border-cyan-400/40 bg-cyan-500/10'
                          : 'border-sky-400/20 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">{msg.sender}</span>
                        {msg.recipient && (
                          <span className="text-slate-400">→ {msg.recipient}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {msg.deletedRecovered && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500/25 border border-rose-400/55 text-rose-100 text-[10px]">
                            RECOVERED DELETED
                          </span>
                        )}
                        <span className="text-cyan-200">{msg.timestamp}</span>
                      </div>
                    </div>
                    {msg.subject && (
                      <div className="font-mono text-xs text-sky-300 mt-1">
                        SUBJ: {msg.subject}
                      </div>
                    )}
                    <p className="text-sm text-slate-100 mt-2 leading-relaxed">{msg.body}</p>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* 8. STRUCTURED METADATA / FORENSIC LOG VIEWER */}
        {evidence.viewerType === 'metadata' && (
          <div className="space-y-4">
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => setAnomaliesOnly((v) => !v)}
                className={`cyber-dock-pill rounded-xl border px-3 py-1.5 font-mono text-[10px] cursor-pointer ${
                  anomaliesOnly
                    ? 'border-rose-400/75 bg-rose-500/25 text-rose-100 font-semibold'
                    : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                }`}
              >
                {anomaliesOnly ? 'ANOMALIES ONLY ✓' : 'FILTER ANOMALIES'}
              </button>
            </div>

            {(evidence.structuredContent?.metadataSections ?? []).map((sec, idx) => {
              const entries = anomaliesOnly
                ? sec.entries.filter((e) => e.anomaly)
                : sec.entries;
              if (anomaliesOnly && entries.length === 0) return null;
              return (
                <div
                  key={idx}
                  className="rounded-xl border border-sky-400/25 bg-slate-900/60 overflow-hidden"
                >
                  <div className="bg-slate-900/85 border-b border-sky-400/20 px-4 py-2.5 font-mono text-xs font-semibold text-cyan-200">
                    {sec.section}
                  </div>
                  <div className="divide-y divide-sky-400/15">
                    {entries.map((entry, eIdx) => (
                      <div
                        key={eIdx}
                        className={`px-4 py-2.5 grid sm:grid-cols-12 gap-2 text-xs ${
                          entry.anomaly ? 'bg-rose-500/16' : ''
                        }`}
                      >
                        <div className="sm:col-span-4 font-mono text-sky-200/80 flex items-center gap-1.5">
                          {entry.anomaly && (
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                          )}
                          {entry.key}
                        </div>
                        <div className="sm:col-span-8 font-mono text-white break-all">
                          <div>{entry.value}</div>
                          {entry.note && (
                            <div className="text-[11px] font-sans text-rose-200 mt-1">
                              {entry.note}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Technical Metadata & Chain of Custody Grid */}
        {!compact && (
          <div className="grid lg:grid-cols-2 gap-4 pt-4 border-t border-sky-400/20">
            {/* Exhibit Technical Metadata */}
            <div className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-4">
              <div className="flex items-center justify-between mb-2.5">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-cyan-300" /> EXHIBIT METADATA
                </span>
                {evidence.chainOfCustody?.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowChain((v) => !v)}
                    className="font-mono text-[10px] text-cyan-300 hover:text-white cursor-pointer transition"
                  >
                    {showChain
                      ? 'HIDE CUSTODY'
                      : `CHAIN OF CUSTODY (${evidence.chainOfCustody.length})`}
                  </button>
                )}
              </div>

              <dl className="space-y-1.5 text-xs">
                {evidence.sourceOrigin && (
                  <div className="flex justify-between gap-3">
                    <dt className="font-mono text-[11px] text-slate-400">Origin</dt>
                    <dd className="text-right text-slate-100">{evidence.sourceOrigin}</dd>
                  </div>
                )}
                {evidence.collectedAt && (
                  <div className="flex justify-between gap-3">
                    <dt className="font-mono text-[11px] text-slate-400">Collected</dt>
                    <dd className="text-right font-mono text-[11px] text-slate-200">
                      {evidence.collectedAt}
                    </dd>
                  </div>
                )}
                {evidence.locationFound && (
                  <div className="flex justify-between gap-3">
                    <dt className="font-mono text-[11px] text-slate-400">Location</dt>
                    <dd className="text-right text-slate-200">{evidence.locationFound}</dd>
                  </div>
                )}
                {Object.entries(evidence.metadata ?? {}).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <dt className="font-mono text-[11px] text-slate-400">{k}</dt>
                    <dd className="text-right font-mono text-[11px] text-slate-200 break-words max-w-[65%]">
                      {v}
                    </dd>
                  </div>
                ))}
              </dl>

              {showChain && evidence.chainOfCustody?.length > 0 && (
                <div className="mt-3 pt-2.5 border-t border-sky-400/20 space-y-1.5">
                  {evidence.chainOfCustody.map((c, idx) => (
                    <div
                      key={idx}
                      className="font-mono text-[10px] text-slate-300 flex justify-between gap-2"
                    >
                      <span>
                        {c.timestamp} · <strong className="text-white">{c.handler}</strong> —{' '}
                        {c.action}
                      </span>
                      {c.sealId && <span className="text-cyan-300 shrink-0">{c.sealId}</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Investigator Personal Annotation & Cross-References */}
            <div className="rounded-xl border border-sky-400/20 bg-slate-900/60 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200">
                  INVESTIGATOR ANNOTATION (AUTO-SAVED)
                </span>
                <div className="flex items-center gap-1 font-mono text-[10px]">
                  {(
                    [
                      ['none', 'NONE'],
                      ['key', 'KEY'],
                      ['contradiction', 'CONFLICT'],
                      ['verify', 'VERIFY'],
                    ] as const
                  ).map(([flag, lbl]) => (
                    <button
                      key={flag}
                      type="button"
                      onClick={() => persistAnnotation(noteText, flag)}
                      className={`px-2 py-0.5 rounded-full border cursor-pointer transition ${
                        noteFlag === flag
                          ? flag === 'contradiction'
                            ? 'border-rose-400/75 bg-rose-500/25 text-rose-100 font-semibold'
                            : flag === 'key'
                              ? 'border-amber-300/75 bg-amber-500/25 text-amber-100 font-semibold'
                              : flag === 'verify'
                                ? 'border-cyan-300/75 bg-cyan-500/25 text-cyan-100 font-semibold'
                                : 'border-sky-400/45 bg-slate-800/80 text-white'
                          : 'border-sky-400/20 text-slate-400 hover:text-white'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={2}
                value={noteText}
                onChange={(e) => persistAnnotation(e.target.value, noteFlag)}
                placeholder="Record forensic deductions, alibi discrepancies, or lead codes for this exhibit..."
                className="cyber-input w-full rounded-xl p-2.5 text-xs resize-none"
              />

              {/* Related Evidence & Suspect Chips */}
              {(relatedExhibits.length > 0 || linkedSuspects.length > 0) && (
                <div className="space-y-2 pt-1">
                  {relatedExhibits.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] text-slate-400 inline-flex items-center gap-1">
                        <Link2 className="w-3 h-3 text-cyan-300" /> RELATED:
                      </span>
                      {relatedExhibits.map(({ item, relationType }) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onSelectEvidenceById(item.id)}
                          className={`px-2.5 py-0.5 rounded-full border font-mono text-[10px] transition cursor-pointer ${
                            relationType === 'contradicts'
                              ? 'border-rose-400/60 bg-rose-500/18 text-rose-100 hover:bg-rose-500/30'
                              : 'border-sky-400/30 bg-slate-800/75 text-sky-100 hover:border-cyan-300'
                          }`}
                        >
                          {item.evidenceCode} · {relationType}
                        </button>
                      ))}
                    </div>
                  )}

                  {linkedSuspects.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] text-slate-400 inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-cyan-300" /> SUBJECTS:
                      </span>
                      {linkedSuspects.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectSuspectById(s.id)}
                          className="px-2.5 py-0.5 rounded-full border border-cyan-400/35 bg-cyan-500/12 hover:border-cyan-300 hover:bg-cyan-500/22 font-mono text-[10px] text-cyan-100 transition cursor-pointer"
                        >
                          {s.suspectCode} {s.fullName}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
