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
  const [expandedCase, setExpandedCase] = useState<string>(selectedCaseId || '');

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
      <div className="py-16 text-center font-mono text-xs text-[#67e8f9] tracking-widest">
        PROBING SUPABASE STORAGE &amp; DATABASE CONNECTIVITY...
      </div>
    );
  }

  if (!report) return null;

  const caseById = new Map(cases.map((c) => [c.id, c]));

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div
          className={`rounded-lg border px-4 py-3 font-mono text-xs flex items-center justify-between gap-3 ${
            statusMsg.kind === 'ok'
              ? 'border-[#2e7d5b] bg-[#2e7d5b]/15 text-[#86efac]'
              : 'border-[#dc2626] bg-[#9e1b24]/20 text-[#fca5a5]'
          }`}
        >
          <span>{statusMsg.text}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer">
            ×
          </button>
        </div>
      )}

      {/* Connectivity Overview Banner */}
      <div className="cyborg-panel rounded-xl p-5 border-[#22d3ee]/35 relative overflow-hidden space-y-4">
        <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-[#22d3ee] via-[#2e7d5b] to-[#e3a74c]" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#22d3ee] flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5" />
              SUPABASE CLOUD STORAGE &amp; DATABASE CONNECTIVITY
            </div>
            <h2 className="text-xl font-semibold text-white mt-1">
              Case Persistence Vault &amp; Supabase Sync Manager
            </h2>
            <p className="text-xs text-[#9aa5b8] mt-1">
              Every newly created case, suspect, exhibit, private file, and confidential answer key
              syncs automatically into your private Supabase Cloud vault (
              <span className="font-mono text-[#67e8f9]">{report.bucketName}</span>).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
            <button
              type="button"
              disabled={busy}
              onClick={() => void loadStatus(true)}
              className="inline-flex items-center gap-1.5 rounded border border-[#2a384f] bg-[#0e1420] hover:border-[#22d3ee] px-3 py-1.5 text-[#cbd5e1] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> TEST CONNECTIVITY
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
              className="inline-flex items-center gap-1.5 rounded bg-[#2e7d5b] hover:bg-[#38946c] px-3.5 py-1.5 font-semibold text-white cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" /> SYNC ALL TO SUPABASE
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
              className="inline-flex items-center gap-1.5 rounded border border-[#22d3ee]/50 bg-[#0a1826] hover:border-[#22d3ee] px-3 py-1.5 text-[#67e8f9] cursor-pointer"
            >
              <DownloadCloud className="w-3.5 h-3.5" /> PULL FROM CLOUD
            </button>
          </div>
        </div>

        {/* 4 Live Connectivity Cards */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3.5">
            <div className="text-[10px] text-[#72829b] flex items-center justify-between">
              <span>SUPABASE STORAGE</span>
              {report.storage.connected ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-[#fca5a5]" />
              )}
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {report.storage.connected ? 'CONNECTED' : 'DISCONNECTED'}
            </div>
            <div className="text-[10px] text-[#67e8f9] mt-0.5 truncate">
              {report.projectRef ? `${report.projectRef}.supabase.co` : report.storageDriver} ·{' '}
              {report.storage.latencyMs}ms
            </div>
          </div>

          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3.5">
            <div className="text-[10px] text-[#72829b] flex items-center justify-between">
              <span>PRIVATE VAULT FOOTPRINT</span>
              <HardDrive className="w-3.5 h-3.5 text-[#e3a74c]" />
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {report.storage.totalObjects} OBJECTS ({formatBytes(report.storage.totalBytes)})
            </div>
            <div className="text-[10px] text-[#86efac] mt-0.5">
              Bucket: {report.bucketName} ({report.storage.isPrivateBucket ? 'PRIVATE' : 'PUBLIC'})
            </div>
          </div>

          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3.5">
            <div className="text-[10px] text-[#72829b] flex items-center justify-between">
              <span>CLOUD CASE MANIFESTS</span>
              <Cloud className="w-3.5 h-3.5 text-[#22d3ee]" />
            </div>
            <div className="text-sm font-bold text-white mt-1">
              {report.storage.caseManifestCount} / {cases.length} CASES SYNCED
            </div>
            <div className="text-[10px] text-[#9aa5b8] mt-0.5">
              Auto-hydrates on serverless cold starts
            </div>
          </div>

          <div className="rounded-lg border border-[#202c40] bg-[#080c14] p-3.5">
            <div className="text-[10px] text-[#72829b] flex items-center justify-between">
              <span>SUPABASE POSTGRESQL</span>
              {report.database.directPostgresConnected ||
              report.database.restTablesStatus === 'ready' ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-[#86efac]" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 text-[#e3a74c]" />
              )}
            </div>
            <div className="text-sm font-bold text-white mt-1 uppercase">
              {report.database.directPostgresConnected
                ? 'DIRECT POSTGRES'
                : report.database.restTablesStatus === 'ready'
                  ? 'REST + CLOUD SYNC'
                  : 'CLOUD SYNC ACTIVE'}
            </div>
            <div className="text-[10px] text-[#e3a74c] mt-0.5 truncate">
              REST API: {report.database.restTablesStatus} ({report.database.restLatencyMs}ms)
            </div>
          </div>
        </div>
      </div>

      {/* Direct Upload Files Into Supabase Storage For Any Case */}
      <form
        onSubmit={handleDirectUpload}
        className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#e3a74c] font-semibold flex items-center gap-2">
            <Upload className="w-4 h-4" />
            UPLOAD PRIVATE CASE EVIDENCE DIRECTLY TO SUPABASE STORAGE ({report.bucketName})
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
              className="font-mono text-[11px] text-[#67e8f9] hover:underline cursor-pointer"
            >
              Sync Selected Case Manifest Now →
            </button>
          )}
        </div>

        <div className="grid md:grid-cols-12 gap-3 font-mono text-xs items-end">
          <div className="md:col-span-4">
            <label className="block text-[10px] text-[#8b98ae] mb-1">TARGET CASE</label>
            <select
              value={uploadCaseId}
              onChange={(e) => setUploadCaseId(e.target.value)}
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white"
            >
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.caseNumber} — {c.title} ({c.status})
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[10px] text-[#8b98ae] mb-1">EVIDENCE SECTION</label>
            <select
              value={uploadSection}
              onChange={(e) => setUploadSection(e.target.value)}
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-3 py-2 text-white"
            >
              {EVIDENCE_SECTIONS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block text-[10px] text-[#8b98ae] mb-1">FILES (PDF/IMG/WAV/CSV)</label>
            <input
              type="file"
              multiple
              onChange={(e) => setUploadFiles(Array.from(e.target.files ?? []))}
              className="w-full rounded border border-[#2a384f] bg-[#070b12] px-2.5 py-1.5 text-[11px] text-[#cbd5e1]"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={busy || uploadFiles.length === 0 || !uploadCaseId}
              className="w-full rounded bg-[#9e1b24] hover:bg-[#b8202b] disabled:opacity-45 py-2 font-bold text-white cursor-pointer"
            >
              UPLOAD ({uploadFiles.length})
            </button>
          </div>
        </div>
      </form>

      {/* Per-Case Supabase Storage Browser */}
      <div className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#67e8f9] font-semibold flex items-center gap-2">
            <FolderOpen className="w-4 h-4" />
            SUPABASE PRIVATE STORAGE EXPLORER ({report.caseFolders.length} CASE FOLDERS)
          </h3>
          <span className="font-mono text-[10px] text-[#7f8ca1]">
            VERIFIED {new Date(report.checkedAt).toLocaleTimeString()}
          </span>
        </div>

        <div className="space-y-2.5">
          {report.caseFolders.map((folder) => {
            const matchedCase = caseById.get(folder.caseId);
            const isOpen = expandedCase === folder.caseId;
            return (
              <div
                key={folder.caseId}
                className="rounded-lg border border-[#1f2c40] bg-[#080c14] overflow-hidden"
              >
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => setExpandedCase(isOpen ? '' : folder.caseId)}
                    className="text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span className="text-[#e3a74c] font-bold">
                        {matchedCase?.caseNumber || folder.caseId}
                      </span>
                      <span className="text-white font-sans font-semibold">
                        {matchedCase?.title || 'Cloud Storage Folder'}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] uppercase ${
                          folder.hasCloudManifest
                            ? 'bg-[#2e7d5b]/25 text-[#86efac]'
                            : 'bg-[#c88a2e]/20 text-[#fcd34d]'
                        }`}
                      >
                        {folder.hasCloudManifest ? 'CLOUD MANIFEST SYNCED' : 'FILES ONLY'}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-[#7f8ca1] mt-0.5">
                      Folder: {report.bucketName}/{folder.caseId}/ · {folder.objectCount} file(s) ·{' '}
                      {formatBytes(folder.totalBytes)}
                      {folder.manifestUpdatedAt
                        ? ` · Synced ${new Date(folder.manifestUpdatedAt).toLocaleString()}`
                        : ''}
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
                      className="rounded border border-[#22d3ee]/45 bg-[#0a1826] hover:border-[#22d3ee] px-2.5 py-1 font-mono text-[10px] text-[#67e8f9] cursor-pointer"
                    >
                      SYNC MANIFEST
                    </button>
                  )}
                </div>

                {isOpen && (
                  <div className="border-t border-[#1b2638] divide-y divide-[#151e2c] font-mono text-[11px]">
                    {folder.objects.length === 0 ? (
                      <div className="px-4 py-3 text-[#7f8ca1]">
                        No binary evidence files uploaded under {folder.caseId}/ yet (manifest JSON
                        is stored in _cases_registry/{folder.caseId}.json).
                      </div>
                    ) : (
                      folder.objects.map((obj) => (
                        <div
                          key={obj.key}
                          className="px-4 py-2 bg-[#060910] flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[#dce4f0] truncate">{obj.key}</div>
                            <div className="text-[10px] text-[#72829b]">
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
                            className="inline-flex items-center gap-1 rounded border border-[#dc2626]/50 bg-[#9e1b24]/15 hover:bg-[#9e1b24]/35 px-2 py-1 text-[10px] text-[#fca5a5] cursor-pointer"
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
      <div className="rounded-xl border border-[#232f44] bg-[#0c111a]/90 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-mono text-xs uppercase tracking-[0.18em] text-[#e3a74c] font-semibold flex items-center gap-2">
              <Database className="w-4 h-4" />
              SUPABASE POSTGRESQL CONNECTIVITY &amp; SERVICE_ROLE GRANTS
            </h3>
            <p className="text-xs text-[#9aa5b8] mt-1">{report.database.restDetail}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopySql()}
            className="inline-flex items-center gap-1.5 rounded border border-[#22d3ee]/50 bg-[#0b1826] hover:border-[#22d3ee] px-3 py-1.5 font-mono text-xs text-[#67e8f9] cursor-pointer"
          >
            {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedSql ? 'COPIED SQL' : 'COPY SUPABASE SQL GRANTS'}
          </button>
        </div>

        {report.database.restTablesStatus !== 'ready' && !report.database.directPostgresConnected && (
          <pre className="max-h-52 overflow-auto rounded-lg border border-[#1d293d] bg-[#060910] p-3 font-mono text-[11px] text-[#a9bbd4]">
            {report.sqlGrantsSnippet}
          </pre>
        )}
      </div>
    </div>
  );
}
