'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  Database,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HardDrive,
  Trash2,
  Copy,
  Check,
  FolderOpen,
  Upload,
  DownloadCloud,
  Search,
  ChevronDown,
  ChevronRight,
  X,
} from 'lucide-react';
import type { SupabaseConnectivityReport } from '@/lib/supabase/cloud-store';
import { EVIDENCE_SECTIONS } from '@/lib/types';

interface SimpleCase {
  id: string;
  caseNumber: string;
  title: string;
  status: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function AdminSupabaseTab({
  selectedCaseId,
  onCasesMutated,
}: {
  selectedCaseId?: string;
  onCasesMutated?: () => void;
}) {
  const [report, setReport] = useState<SupabaseConnectivityReport | null>(null);
  const [cases, setCases] = useState<SimpleCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [uploadCaseId, setUploadCaseId] = useState(selectedCaseId || '');
  const [uploadSection, setUploadSection] = useState('documents');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [expandedCase, setExpandedCase] = useState<string>(selectedCaseId || '');
  const [folderSearch, setFolderSearch] = useState('');

  useEffect(() => {
    if (selectedCaseId) {
      setUploadCaseId(selectedCaseId);
      setExpandedCase(selectedCaseId);
    }
  }, [selectedCaseId]);

  const loadStatus = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch('/api/admin/supabase', { cache: 'no-store' });
      if (!res.ok) {
        setStatusMsg({ kind: 'err', text: `Supabase status check failed (HTTP ${res.status}).` });
        return;
      }
      const data = await res.json();
      setReport(data.report);
      setCases(data.cases ?? []);
      setUploadCaseId((prev) => prev || data.cases?.[0]?.id || '');
    } catch {
      setStatusMsg({ kind: 'err', text: 'Network error contacting Supabase diagnostic endpoint.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function runSyncAction(payload: Record<string, unknown>, okMessage: string) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/admin/supabase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ kind: 'err', text: json.error || 'Supabase operation failed.' });
        return;
      }
      setStatusMsg({ kind: 'ok', text: okMessage });
      await loadStatus(true);
      onCasesMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleDirectUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!uploadCaseId || uploadFiles.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append('section', uploadSection);
      fd.append('classification', 'CONFIDENTIAL');
      fd.append('tags', 'supabase-direct');
      for (const f of uploadFiles) fd.append('files', f);

      const res = await fetch(`/api/admin/cases/${uploadCaseId}/evidence/bulk`, {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ kind: 'err', text: json.error || 'Upload to Supabase failed.' });
        return;
      }
      setUploadFiles([]);
      setStatusMsg({
        kind: 'ok',
        text: `Uploaded ${json.created?.length ?? 0} file(s) to private Supabase Storage (${report?.bucketName || 'casefiles-private'}) and synced case manifest.`,
      });
      await loadStatus(true);
      onCasesMutated?.();
    } finally {
      setBusy(false);
    }
  }

  async function handleCopySql() {
    if (!report?.sqlGrantsSnippet) return;
    await navigator.clipboard.writeText(report.sqlGrantsSnippet);
    setCopiedSql(true);
    setTimeout(() => setCopiedSql(false), 2500);
  }

  if (loading && !report) {
    return (
      <div className="cyber-dock-glass rounded-2xl py-16 text-center font-mono text-xs text-cyan-200 tracking-widest">
        PROBING SUPABASE STORAGE &amp; DATABASE CONNECTIVITY...
      </div>
    );
  }

  if (!report) return null;

  const caseById = new Map(cases.map((c) => [c.id, c]));
  const filteredFolders = report.caseFolders.filter((folder) => {
    const q = folderSearch.trim().toLowerCase();
    if (!q) return true;
    const matchedCase = caseById.get(folder.caseId);
    return (
      folder.caseId.toLowerCase().includes(q) ||
      (matchedCase?.caseNumber?.toLowerCase().includes(q) ?? false) ||
      (matchedCase?.title?.toLowerCase().includes(q) ?? false) ||
      folder.objects.some((o) => o.key.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-5">
      {statusMsg && (
        <div
          className={`rounded-xl border px-4 py-3 font-mono text-xs flex items-center justify-between gap-3 backdrop-blur-md ${
            statusMsg.kind === 'ok'
              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
              : 'border-rose-400/60 bg-rose-500/20 text-rose-100'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            className="text-current opacity-80 hover:opacity-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Connectivity Overview Banner */}
      <div className="cyber-dock-glass rounded-2xl p-5 relative overflow-hidden space-y-4">
        <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-teal-400 to-indigo-400" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-cyan-200 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-cyan-300" />
              SUPABASE CLOUD VAULT &amp; REAL-TIME SYNC
            </div>
            <h2 className="text-xl font-semibold text-white mt-1">
              Case Persistence Vault &amp; Supabase Connectivity
            </h2>
            <p className="text-xs text-slate-300 mt-1">
              Every newly created case, suspect, exhibit, private file, and confidential answer key
              syncs automatically into your private bucket (
              <span className="font-mono text-cyan-200">{report.bucketName}</span>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadStatus(true)}
              className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-slate-800/70 hover:border-cyan-300 px-3 py-2 text-sky-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-300" /> TEST PING
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runSyncAction(
                  { action: 'sync_all' },
                  'Synchronized all cases and Master Hosting Protocol to Supabase Cloud.',
                )
              }
              className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 px-3.5 py-2 font-bold text-slate-950 shadow-[0_0_20px_-6px_rgba(52,211,153,0.7)] cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" /> SYNC ALL
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runSyncAction(
                  { action: 'hydrate_from_supabase' },
                  'Hydrated latest cases and protocol state from Supabase Cloud.',
                )
              }
              className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-cyan-300/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-2 text-cyan-100 cursor-pointer"
            >
              <DownloadCloud className="w-3.5 h-3.5" /> PULL CLOUD
            </button>
          </div>
        </div>

        {/* 4 Luminous KPI Connectivity Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
          <div className="cyber-kpi rounded-xl p-3.5">
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>SUPABASE STORAGE</span>
              {report.storage.connected ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-rose-300" />
              )}
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {report.storage.connected ? 'CONNECTED' : 'DISCONNECTED'}
            </div>
            <div className="text-[10px] text-cyan-200 mt-0.5 truncate">
              {report.projectRef ? `${report.projectRef}.supabase.co` : report.storageDriver} ·{' '}
              {report.storage.latencyMs}ms
            </div>
          </div>

          <div className="cyber-kpi rounded-xl p-3.5">
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>PRIVATE VAULT FOOTPRINT</span>
              <HardDrive className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {report.storage.totalObjects} OBJECTS ({formatBytes(report.storage.totalBytes)})
            </div>
            <div className="text-[10px] text-emerald-200 mt-0.5">
              Bucket: {report.bucketName} ({report.storage.isPrivateBucket ? 'PRIVATE' : 'PUBLIC'})
            </div>
          </div>

          <div className="cyber-kpi rounded-xl p-3.5">
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>CLOUD CASE MANIFESTS</span>
              <Cloud className="w-3.5 h-3.5 text-cyan-300" />
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {report.storage.caseManifestCount} / {cases.length} CASES SYNCED
            </div>
            <div className="text-[10px] text-slate-300 mt-0.5">
              Auto-hydrates on serverless cold starts
            </div>
          </div>

          <div className="cyber-kpi rounded-xl p-3.5">
            <div className="text-[10px] text-sky-200/80 flex items-center justify-between">
              <span>SUPABASE POSTGRESQL</span>
              {report.database.directPostgresConnected ||
              report.database.restTablesStatus === 'ready' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
              )}
            </div>
            <div className="text-sm font-bold text-white mt-1 uppercase">
              {report.database.directPostgresConnected
                ? 'DIRECT POSTGRES'
                : report.database.restTablesStatus === 'ready'
                  ? 'REST + CLOUD SYNC'
                  : 'CLOUD SYNC ACTIVE'}
            </div>
            <div className="text-[10px] text-amber-200 mt-0.5 truncate">
              REST API: {report.database.restTablesStatus} ({report.database.restLatencyMs}ms)
            </div>
          </div>
        </div>
      </div>

      {/* Direct Drag & Drop Upload Into Supabase Storage */}
      <form onSubmit={handleDirectUpload} className="cyber-dock-glass rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold flex items-center gap-2">
            <Upload className="w-4 h-4 text-cyan-300" />
            DIRECT DROP TO SUPABASE PRIVATE STORAGE ({report.bucketName})
          </h3>
          {selectedCaseId && (
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runSyncAction(
                  { action: 'sync_case', caseId: selectedCaseId },
                  `Synced case ${caseById.get(selectedCaseId)?.caseNumber || selectedCaseId} bundle to Supabase Cloud.`,
                )
              }
              className="rounded-lg border border-cyan-300/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-1 font-mono text-[11px] text-cyan-100 cursor-pointer transition"
            >
              Sync Selected Case Manifest Now →
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-12 gap-3 font-mono text-xs items-end">
          <div className="md:col-span-5">
            <label className="block text-[10px] text-sky-200/80 mb-1">TARGET CASE</label>
            <select
              value={uploadCaseId}
              onChange={(e) => setUploadCaseId(e.target.value)}
              className="cyber-input w-full rounded-xl px-3 py-2"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber} — {c.title} ({c.status})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-4">
            <label className="block text-[10px] text-sky-200/80 mb-1">EVIDENCE SECTION</label>
            <select
              value={uploadSection}
              onChange={(e) => setUploadSection(e.target.value)}
              className="cyber-input w-full rounded-xl px-3 py-2"
            >
              {EVIDENCE_SECTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={busy || uploadFiles.length === 0 || !uploadCaseId}
              className="cyber-dock-pill w-full rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-45 py-2.5 font-bold text-slate-950 shadow-[0_0_20px_-6px_rgba(56,189,248,0.7)] cursor-pointer"
            >
              UPLOAD TO VAULT ({uploadFiles.length})
            </button>
          </div>
        </div>

        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const dropped = Array.from(e.dataTransfer.files ?? []);
            if (dropped.length) setUploadFiles((prev) => [...prev, ...dropped]);
          }}
          className={`cyber-dropzone ${dragActive ? 'cyber-dropzone-active' : ''} flex flex-col items-center justify-center rounded-xl px-4 py-5 text-center cursor-pointer`}
        >
          <Upload className="w-5 h-5 text-cyan-300 mb-1.5" />
          <div className="font-mono text-xs text-sky-100 font-semibold">
            Drag &amp; drop private evidence files here, or click to browse
          </div>
          <div className="font-mono text-[10px] text-slate-300 mt-0.5">
            Supports PDF, PNG/JPG, WAV/MP3, CSV, TXT, JSON — encrypted in private bucket
          </div>
          <input
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const picked = Array.from(e.target.files ?? []);
              if (picked.length) setUploadFiles((prev) => [...prev, ...picked]);
            }}
          />
        </label>

        {uploadFiles.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {uploadFiles.map((f, idx) => (
              <span
                key={`${f.name}-${idx}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-300/40 bg-cyan-500/15 px-2.5 py-1 font-mono text-[11px] text-cyan-100"
              >
                {f.name} ({formatBytes(f.size)})
                <button
                  type="button"
                  onClick={() => setUploadFiles((prev) => prev.filter((_, i) => i !== idx))}
                  className="text-cyan-200 hover:text-rose-300 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </form>

      {/* Per-Case Supabase Storage Browser */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold flex items-center gap-2">
            <FolderOpen className="w-4 h-4 text-cyan-300" />
            PRIVATE STORAGE EXPLORER ({filteredFolders.length}/{report.caseFolders.length} FOLDERS)
          </h3>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-cyan-300/80 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={folderSearch}
                onChange={(e) => setFolderSearch(e.target.value)}
                placeholder="Filter cases or files..."
                className="cyber-input rounded-lg pl-8 pr-3 py-1.5 font-mono text-[11px] w-48 sm:w-56"
              />
            </div>
            <span className="hidden sm:inline font-mono text-[10px] text-slate-300">
              VERIFIED {new Date(report.checkedAt).toLocaleTimeString()}
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {filteredFolders.map((folder) => {
            const matchedCase = caseById.get(folder.caseId);
            const isOpen = expandedCase === folder.caseId;
            return (
              <div
                key={folder.caseId}
                className="rounded-xl border border-sky-400/25 bg-slate-900/55 overflow-hidden transition hover:border-cyan-300/45"
              >
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedCase(isOpen ? '' : folder.caseId)}
                    className="text-left flex-1 min-w-0 cursor-pointer flex items-start gap-2.5"
                  >
                    {isOpen ? (
                      <ChevronDown className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                    ) : (
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                        <span className="text-cyan-300 font-bold">
                          {matchedCase?.caseNumber || folder.caseId}
                        </span>
                        <span className="text-white font-sans font-semibold">
                          {matchedCase?.title || 'Cloud Storage Folder'}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] uppercase ${
                            folder.hasCloudManifest
                              ? 'bg-emerald-500/20 border border-emerald-300/40 text-emerald-200'
                              : 'bg-amber-500/20 border border-amber-300/40 text-amber-200'
                          }`}
                        >
                          {folder.hasCloudManifest ? 'CLOUD MANIFEST SYNCED' : 'FILES ONLY'}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-slate-300 mt-0.5">
                        Folder: {report.bucketName}/{folder.caseId}/ · {folder.objectCount} file(s)
                        · {formatBytes(folder.totalBytes)}
                        {folder.manifestUpdatedAt
                          ? ` · Synced ${new Date(folder.manifestUpdatedAt).toLocaleString()}`
                          : ''}
                      </div>
                    </div>
                  </button>

                  {matchedCase && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runSyncAction(
                          { action: 'sync_case', caseId: matchedCase.id },
                          `Synced ${matchedCase.caseNumber} (${matchedCase.title}) to Supabase Cloud.`,
                        )
                      }
                      className="rounded-lg border border-cyan-300/45 bg-cyan-500/15 hover:bg-cyan-500/25 px-2.5 py-1 font-mono text-[10px] font-semibold text-cyan-100 cursor-pointer transition"
                    >
                      SYNC MANIFEST
                    </button>
                  )}
                </div>

                {isOpen && (
                  <div className="border-t border-sky-400/20 divide-y divide-sky-400/15 font-mono text-[11px]">
                    {folder.objects.length === 0 ? (
                      <div className="px-4 py-3 text-slate-300 bg-slate-950/40">
                        No binary evidence files uploaded under {folder.caseId}/ yet (manifest JSON
                        is stored in _cases_registry/{folder.caseId}.json).
                      </div>
                    ) : (
                      folder.objects.map((obj) => (
                        <div
                          key={obj.key}
                          className="px-4 py-2.5 bg-slate-950/45 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-sky-100 truncate">{obj.key}</div>
                            <div className="text-[10px] text-slate-400">
                              {obj.mimeType} · {formatBytes(obj.byteSize)}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runSyncAction(
                                { action: 'delete_storage_object', storageKey: obj.key },
                                `Deleted ${obj.key} from Supabase private storage.`,
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-400/50 bg-rose-500/15 hover:bg-rose-500/30 px-2.5 py-1 text-[10px] text-rose-200 cursor-pointer transition"
                            title="Delete object from Supabase Storage"
                          >
                            <Trash2 className="w-3 h-3" /> PURGE
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Supabase PostgreSQL Table Grants & Schema Helper */}
      <div className="cyber-dock-glass rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-amber-200 font-semibold flex items-center gap-2">
              <Database className="w-4 h-4 text-amber-300" />
              SUPABASE POSTGRESQL CONNECTIVITY &amp; SERVICE_ROLE GRANTS
            </h3>
            <p className="text-xs text-slate-300 mt-1">{report.database.restDetail}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySql()}
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-cyan-300/50 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-2 font-mono text-xs font-semibold text-cyan-100 cursor-pointer"
          >
            {copiedSql ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSql ? 'COPIED SQL' : 'COPY SUPABASE SQL GRANTS'}
          </button>
        </div>

        {report.database.restTablesStatus !== 'ready' && !report.database.directPostgresConnected && (
          <pre className="max-h-52 overflow-auto rounded-xl border border-sky-400/25 bg-slate-950/65 p-3.5 font-mono text-[11px] text-sky-100/90">
            {report.sqlGrantsSnippet}
          </pre>
        )}
      </div>
    </div>
  );
}
