'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Plus,
  Copy,
  Eye,
  Upload,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Archive,
  Rocket,
  Lock,
  Trash2,
  Save,
  ArrowLeft,
  FlaskConical,
  Users,
  FileSearch,
  CalendarClock,
  Sliders,
  KeyRound,
  Activity,
  Shield,
  LogOut,
  Database,
  Search,
  Sparkles,
  Cloud,
  X,
  RefreshCw,
  Radio,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import type { ClientUser } from '@/lib/client-types';
import {
  DEFAULT_SCORING_CONFIG,
  EVIDENCE_SECTIONS,
  VIEWER_TYPES,
  type CaseValidationReport,
  type MasterHostProtocolView,
  type ScoringConfig,
} from '@/lib/types';
import AdminMasterHostTab from './AdminMasterHostTab';
import AdminSessionsAuditTab from './AdminSessionsAuditTab';
import AdminSupabaseTab from './AdminSupabaseTab';

interface AdminCaseSummary {
  id: string;
  caseNumber: string;
  title: string;
  status: 'draft' | 'published' | 'archived';
  difficulty: 'standard' | 'advanced' | 'expert';
  suspectCount: number;
  evidenceCount: number;
  sessionCount: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
interface AdminCaseDetail {
  case: any;
  suspects: any[];
  suspectRelationships: any[];
  evidence: any[];
  assets: any[];
  evidenceRelations: any[];
  timelineEvents: any[];
  solution: any;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export type AdminTab =
  | 'config'
  | 'suspects'
  | 'evidence'
  | 'timeline'
  | 'solution'
  | 'validate'
  | 'host'
  | 'supabase'
  | 'sessions';

export default function AdminCmsWorkspace({
  adminUser,
  initialTab = 'config',
}: {
  adminUser: ClientUser;
  initialTab?: AdminTab;
}) {
  const [cases, setCases] = useState<AdminCaseSummary[]>([]);
  const [selectedCaseId, setSelectedCaseId] = useState<string>('');
  const [detail, setDetail] = useState<AdminCaseDetail | null>(null);
  const [tab, setTab] = useState<AdminTab>(initialTab);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Live unified administrative telemetry across Master Hosting & Supabase
  const [liveHost, setLiveHost] = useState<{
    protocol: MasterHostProtocolView | null;
    isElevated: boolean;
    activeAuthSessions: number;
    userCount: number;
  }>({ protocol: null, isElevated: false, activeAuthSessions: 0, userCount: 0 });
  const [liveSupabase, setLiveSupabase] = useState<{
    connected: boolean | null;
    totalObjects: number;
    caseManifestCount: number;
    latencyMs: number;
  }>({ connected: null, totalObjects: 0, caseManifestCount: 0, latencyMs: 0 });
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [syncingLive, setSyncingLive] = useState(false);

  // Interactive Cyber Dock filters & drag state
  const [caseSearch, setCaseSearch] = useState('');
  const [caseStatusFilter, setCaseStatusFilter] = useState<'all' | 'published' | 'draft' | 'archived'>('all');
  const [suspectSearch, setSuspectSearch] = useState('');
  const [evidenceSearch, setEvidenceSearch] = useState('');
  const [evidenceSectionFilter, setEvidenceSectionFilter] = useState('all');
  const [dragActive, setDragActive] = useState(false);

  async function handleAdminSignOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/admin';
  }

  // Create Case Modal (Full Supabase-Backed Case Creation Studio)
  const [creatingOpen, setCreatingOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newCaseNum, setNewCaseNum] = useState('');
  const [newSubtitle, setNewSubtitle] = useState('');
  const [newClassification, setNewClassification] = useState('RESTRICTED — HOMICIDE DIVISION');
  const [newDifficulty, setNewDifficulty] = useState<'standard' | 'advanced' | 'expert'>('standard');
  const [newPriceUsd, setNewPriceUsd] = useState('24.99');
  const [newDurationHours, setNewDurationHours] = useState(4);
  const [newVictim, setNewVictim] = useState('');
  const [newLocation, setNewLocation] = useState('');
  const [newIncidentDate, setNewIncidentDate] = useState('');
  const [newSummary, setNewSummary] = useState('');
  const [newInitialFiles, setNewInitialFiles] = useState<File[]>([]);

  // Editable Case Config
  const [cfg, setCfg] = useState({
    title: '',
    caseNumber: '',
    subtitle: '',
    classification: '',
    difficulty: 'standard' as 'standard' | 'advanced' | 'expert',
    priceCents: 1999,
    summary: '',
    briefingMarkdown: '',
    incidentLocation: '',
    incidentDate: '',
    victimName: '',
    victimSummary: '',
    defaultDurationSeconds: 14400,
    expiryPolicy: 'allow_late_penalty' as 'lock_and_auto_submit' | 'allow_late_penalty' | 'hard_lock',
    latePenaltyPercent: 15,
    maxAccusationAttempts: 1,
    scoringConfig: DEFAULT_SCORING_CONFIG as ScoringConfig,
  });

  // New Suspect quick form
  const [susForm, setSusForm] = useState({
    suspectCode: 'SUS-05',
    fullName: '',
    roleType: 'suspect',
    occupation: '',
    relationshipToVictim: '',
    motiveSummary: '',
    alibiSummary: '',
    alibiTimeWindow: '',
    alibiVerified: false,
  });

  // New Suspect Relationship form
  const [srelForm, setSrelForm] = useState({
    sourceSuspectId: '',
    targetSuspectId: '',
    relationshipLabel: '',
    relationshipType: 'conflict',
    notes: '',
  });

  // New Evidence form
  const [evForm, setEvForm] = useState({
    evidenceCode: '',
    title: '',
    summary: '',
    section: 'documents',
    viewerType: 'transcript',
    classification: 'CONFIDENTIAL',
    locked: false,
    passcode: '',
    hint: '',
    bodyText: '',
  });

  // Bulk Upload state
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkSection, setBulkSection] = useState('documents');
  const [bulkClassification, setBulkClassification] = useState('CONFIDENTIAL');
  const [bulkTags, setBulkTags] = useState('bulk-ingest');

  // Evidence relation form
  const [erelForm, setErelForm] = useState({
    sourceEvidenceId: '',
    targetEvidenceId: '',
    relationType: 'corroborates',
    label: '',
  });

  // Timeline event form
  const [tlForm, setTlForm] = useState({
    eventCode: 'TL-07',
    title: '',
    displayTime: '',
    location: '',
    description: '',
    isAnchor: false,
    sortOrder: 10,
  });

  // Confidential Solution form
  const [solForm, setSolForm] = useState({
    killerSuspectId: '',
    motiveKeywordsCsv: '',
    motiveCanonical: '',
    methodKeywordsCsv: '',
    methodCanonical: '',
    requiredEvidenceIds: [] as string[],
    bonusEvidenceIds: [] as string[],
    solutionNarrative: '',
  });

  // Validation report
  const [validationReport, setValidationReport] = useState<CaseValidationReport | null>(null);

  const loadCasesList = useCallback(async () => {
    const res = await fetch('/api/admin/cases', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      const list = data.cases ?? [];
      setCases(list);
      setSelectedCaseId((prev) => prev || list[0]?.id || '');
    }
  }, []);

  const loadCaseDetail = useCallback(async (caseId: string) => {
    if (!caseId) return;
    const res = await fetch(`/api/admin/cases/${caseId}`, { cache: 'no-store' });
    if (!res.ok) return;
    const data: AdminCaseDetail = await res.json();
    setDetail(data);
    setValidationReport(null);

    const c = data.case;
    setCfg({
      title: c.title || '',
      caseNumber: c.caseNumber || '',
      subtitle: c.subtitle || '',
      classification: c.classification || '',
      difficulty: c.difficulty || 'standard',
      priceCents: c.priceCents ?? 1999,
      summary: c.summary || '',
      briefingMarkdown: c.briefingMarkdown || '',
      incidentLocation: c.incidentLocation || '',
      incidentDate: c.incidentDate || '',
      victimName: c.victimName || '',
      victimSummary: c.victimSummary || '',
      defaultDurationSeconds: c.defaultDurationSeconds ?? 14400,
      expiryPolicy: c.expiryPolicy || 'allow_late_penalty',
      latePenaltyPercent: c.latePenaltyPercent ?? 15,
      maxAccusationAttempts: c.maxAccusationAttempts ?? 1,
      scoringConfig: c.scoringConfig ?? DEFAULT_SCORING_CONFIG,
    });

    const sol = data.solution;
    setSolForm({
      killerSuspectId: sol?.killerSuspectId || '',
      motiveKeywordsCsv: (sol?.motiveKeywords ?? []).join(', '),
      motiveCanonical: sol?.motiveCanonical || '',
      methodKeywordsCsv: (sol?.methodKeywords ?? []).join(', '),
      methodCanonical: sol?.methodCanonical || '',
      requiredEvidenceIds: sol?.requiredEvidenceIds ?? [],
      bonusEvidenceIds: sol?.bonusEvidenceIds ?? [],
      solutionNarrative: sol?.solutionNarrative || '',
    });

    setSusForm((f) => ({ ...f, suspectCode: `SUS-0${data.suspects.length + 1}` }));
    setEvForm((f) => ({
      ...f,
      evidenceCode: `EV-${String(data.evidence.length + 1).padStart(3, '0')}`,
    }));
    setTlForm((f) => ({
      ...f,
      eventCode: `TL-0${data.timelineEvents.length + 1}`,
      sortOrder: data.timelineEvents.length + 1,
    }));
  }, []);

  const loadLiveTelemetry = useCallback(async () => {
    const [hostRes, supaRes] = await Promise.allSettled([
      fetch('/api/admin/host-control', { cache: 'no-store' }),
      fetch('/api/admin/supabase', { cache: 'no-store' }),
    ]);

    if (hostRes.status === 'fulfilled' && hostRes.value.ok) {
      const h = await hostRes.value.json();
      setLiveHost({
        protocol: h.protocol ?? null,
        isElevated: Boolean(h.caller?.isElevated),
        activeAuthSessions: Array.isArray(h.authSessions) ? h.authSessions.length : 0,
        userCount: Array.isArray(h.users) ? h.users.length : 0,
      });
    }

    if (supaRes.status === 'fulfilled' && supaRes.value.ok) {
      const s = await supaRes.value.json();
      setLiveSupabase({
        connected: Boolean(s.report?.storage?.connected),
        totalObjects: Number(s.report?.storage?.totalObjects ?? 0),
        caseManifestCount: Number(s.report?.storage?.caseManifestCount ?? 0),
        latencyMs: Number(s.report?.storage?.latencyMs ?? 0),
      });
    }

    setLastSyncedAt(new Date().toLocaleTimeString());
  }, []);

  const handleProtocolChanged = useCallback(
    (protocol: MasterHostProtocolView, isElevated: boolean) => {
      setLiveHost((prev) => ({ ...prev, protocol, isElevated }));
      setLastSyncedAt(new Date().toLocaleTimeString());
    },
    [],
  );

  function selectTab(next: AdminTab) {
    setTab(next);
    if (typeof window !== 'undefined') {
      const url = next === 'config' ? '/admin' : `/admin?tab=${next}`;
      window.history.replaceState(null, '', url);
    }
  }

  async function handleRefreshAllLive() {
    setSyncingLive(true);
    try {
      await Promise.all([
        loadCasesList(),
        selectedCaseId ? loadCaseDetail(selectedCaseId) : Promise.resolve(),
        loadLiveTelemetry(),
      ]);
    } finally {
      setSyncingLive(false);
    }
  }

  useEffect(() => {
    void loadCasesList();
    void loadLiveTelemetry();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadLiveTelemetry();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [loadCasesList, loadLiveTelemetry]);

  useEffect(() => {
    if (selectedCaseId) {
      void loadCaseDetail(selectedCaseId);
    }
  }, [selectedCaseId, loadCaseDetail]);

  async function handleCreateCase(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const parsedPriceCents = Math.max(0, Math.round(Number(newPriceUsd || '19.99') * 100));
      const res = await fetch('/api/admin/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newTitle,
          caseNumber: newCaseNum || undefined,
          subtitle: newSubtitle || undefined,
          classification: newClassification || undefined,
          difficulty: newDifficulty,
          priceCents: parsedPriceCents,
          defaultDurationSeconds: Math.max(600, Math.round(Number(newDurationHours || 4) * 3600)),
          victimName: newVictim || 'Unidentified Victim',
          incidentLocation: newLocation || 'Undisclosed Location',
          incidentDate: newIncidentDate || undefined,
          summary: newSummary || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ kind: 'err', text: data.error || 'Failed to create case.' });
        return;
      }

      const createdCaseId: string = data.case.id;
      let uploadedCount = 0;

      if (newInitialFiles.length > 0) {
        const fd = new FormData();
        fd.append('section', 'original_case_files');
        fd.append('classification', 'CONFIDENTIAL');
        fd.append('tags', 'initial-dossier');
        for (const f of newInitialFiles) fd.append('files', f);
        const upRes = await fetch(`/api/admin/cases/${createdCaseId}/evidence/bulk`, {
          method: 'POST',
          body: fd,
        });
        if (upRes.ok) {
          const upJson = await upRes.json();
          uploadedCount = upJson.created?.length ?? 0;
        }
      }

      setCreatingOpen(false);
      setNewTitle('');
      setNewCaseNum('');
      setNewSubtitle('');
      setNewClassification('RESTRICTED — HOMICIDE DIVISION');
      setNewDifficulty('standard');
      setNewPriceUsd('24.99');
      setNewDurationHours(4);
      setNewVictim('');
      setNewLocation('');
      setNewIncidentDate('');
      setNewSummary('');
      setNewInitialFiles([]);

      await loadCasesList();
      setSelectedCaseId(createdCaseId);
      setTab('config');
      setBanner({
        kind: 'ok',
        text: `Created case "${data.case.title}" (${data.case.caseNumber})${
          uploadedCount > 0 ? ` + uploaded ${uploadedCount} file(s)` : ''
        } · ${
          data.supabaseSync?.synced
            ? 'Synced to Supabase Cloud Storage.'
            : 'Saved to database.'
        }`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteSelectedCase() {
    if (!selectedCaseId || !detail) return;
    if (!window.confirm(`Delete case "${detail.case.title}" (${detail.case.caseNumber}) and purge its Supabase storage folder?`)) {
      return;
    }
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/cases/${selectedCaseId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ kind: 'err', text: data.error || 'Failed to delete case.' });
        return;
      }
      setDetail(null);
      setSelectedCaseId('');
      await loadCasesList();
      setBanner({
        kind: 'ok',
        text: `Case deleted and purged ${data.deletedSupabaseObjects ?? 0} Supabase Cloud storage object(s).`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDuplicateCase() {
    if (!selectedCaseId) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/cases/${selectedCaseId}/duplicate`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ kind: 'err', text: data.error || 'Duplication failed.' });
        return;
      }
      await loadCasesList();
      setSelectedCaseId(data.case.id);
      setBanner({
        kind: 'ok',
        text: `Deep-cloned case, suspects, evidence, private assets, and solution into "${data.case.title}".`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveConfig(nextStatus?: 'draft' | 'published' | 'archived') {
    if (!selectedCaseId) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch(`/api/admin/cases/${selectedCaseId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...cfg,
          status: nextStatus ?? detail?.case.status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.validation) {
          setValidationReport(data.validation);
          setTab('validate');
        }
        setBanner({ kind: 'err', text: data.error || 'Failed to save configuration.' });
        return;
      }
      await loadCasesList();
      await loadCaseDetail(selectedCaseId);
      setBanner({
        kind: 'ok',
        text: nextStatus
          ? `Case lifecycle transitioned to ${nextStatus.toUpperCase()}.`
          : 'Case configuration & scoring weights saved.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSuspect(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/cases/${selectedCaseId}/suspects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(susForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ kind: 'err', text: data.error });
        return;
      }
      setSusForm((f) => ({ ...f, fullName: '', occupation: '', relationshipToVictim: '', motiveSummary: '', alibiSummary: '' }));
      await loadCaseDetail(selectedCaseId);
      await loadCasesList();
      setBanner({ kind: 'ok', text: `Added profile ${data.suspect.suspectCode} (${data.suspect.fullName}).` });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSuspectRel(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId || !srelForm.sourceSuspectId || !srelForm.targetSuspectId) return;
    await fetch(`/api/admin/cases/${selectedCaseId}/suspects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upsert_relationship', ...srelForm }),
    });
    setSrelForm((f) => ({ ...f, relationshipLabel: '', notes: '' }));
    await loadCaseDetail(selectedCaseId);
    setBanner({ kind: 'ok', text: 'Saved suspect relationship.' });
  }

  async function handleAddEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId) return;
    setBusy(true);
    try {
      const structuredContent =
        evForm.viewerType === 'transcript'
          ? {
              transcriptLines: evForm.bodyText
                .split('\n')
                .filter(Boolean)
                .map((line, i) => ({
                  id: `l-${i}`,
                  timestamp: `00:0${i}:00`,
                  speaker: 'RECORD',
                  text: line,
                })),
            }
          : evForm.viewerType === 'pdf'
            ? {
                documentPages: [
                  { pageNumber: 1, heading: evForm.title, body: evForm.bodyText || evForm.summary },
                ],
              }
            : evForm.viewerType === 'metadata'
              ? {
                  metadataSections: [
                    {
                      section: 'Forensic Metadata Record',
                      entries: [{ key: 'Summary', value: evForm.bodyText || evForm.summary, anomaly: true }],
                    },
                  ],
                }
              : {};

      const res = await fetch(`/api/admin/cases/${selectedCaseId}/evidence`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evidenceCode: evForm.evidenceCode,
          title: evForm.title,
          summary: evForm.summary,
          description: evForm.bodyText || evForm.summary,
          section: evForm.section,
          viewerType: evForm.viewerType,
          classification: evForm.classification,
          structuredContent,
          isHiddenClue: evForm.locked,
          hiddenClueHint: evForm.hint,
          accessRules: evForm.locked
            ? {
                locked: true,
                unlockType: 'passcode',
                passcode: evForm.passcode,
                hint: evForm.hint,
                lockReason: 'ENCRYPTED EXHIBIT — ENTER PASSCODE',
              }
            : { locked: false },
          tags: [evForm.section, evForm.viewerType],
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ kind: 'err', text: data.error });
        return;
      }
      setEvForm((f) => ({ ...f, title: '', summary: '', bodyText: '', passcode: '', hint: '', locked: false }));
      await loadCaseDetail(selectedCaseId);
      await loadCasesList();
      setBanner({ kind: 'ok', text: `Created evidence exhibit ${data.evidence.evidenceCode}.` });
    } finally {
      setBusy(false);
    }
  }

  async function handleBulkUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId || bulkFiles.length === 0) return;
    setBusy(true);
    setBanner(null);
    try {
      const fd = new FormData();
      bulkFiles.forEach((file) => fd.append('files', file));
      fd.append('section', bulkSection);
      fd.append('classification', bulkClassification);
      fd.append('tags', bulkTags);

      const res = await fetch(`/api/admin/cases/${selectedCaseId}/evidence/bulk`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ kind: 'err', text: data.error || 'Bulk upload failed.' });
        return;
      }
      setBulkFiles([]);
      await loadCaseDetail(selectedCaseId);
      await loadCasesList();
      setBanner({
        kind: 'ok',
        text: `Bulk-ingested ${data.created.length} file(s) into private object storage with SHA-256 verification.`,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddEvidenceRel(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId || !erelForm.sourceEvidenceId || !erelForm.targetEvidenceId) return;
    await fetch(`/api/admin/cases/${selectedCaseId}/evidence`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'upsert_relation', ...erelForm }),
    });
    setErelForm((f) => ({ ...f, label: '' }));
    await loadCaseDetail(selectedCaseId);
    setBanner({ kind: 'ok', text: 'Evidence relationship linked.' });
  }

  async function handleAddTimeline(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId) return;
    const res = await fetch(`/api/admin/cases/${selectedCaseId}/timeline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tlForm),
    });
    if (res.ok) {
      setTlForm((f) => ({ ...f, title: '', displayTime: '', location: '', description: '' }));
      await loadCaseDetail(selectedCaseId);
      setBanner({ kind: 'ok', text: 'Added timeline event.' });
    }
  }

  async function handleSaveSolution(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCaseId || !detail) return;
    setBusy(true);
    try {
      const canonicalTimelineOrder = detail.timelineEvents.map((t, idx) => ({
        eventId: t.id,
        expectedOrder: idx + 1,
        weight: t.isAnchor ? 1 : 2,
      }));
      const res = await fetch(`/api/admin/cases/${selectedCaseId}/solution`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          killerSuspectId: solForm.killerSuspectId || null,
          motiveKeywords: solForm.motiveKeywordsCsv
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          motiveCanonical: solForm.motiveCanonical,
          methodKeywords: solForm.methodKeywordsCsv
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          methodCanonical: solForm.methodCanonical,
          requiredEvidenceIds: solForm.requiredEvidenceIds,
          bonusEvidenceIds: solForm.bonusEvidenceIds,
          canonicalTimelineOrder,
          solutionNarrative: solForm.solutionNarrative,
        }),
      });
      if (res.ok) {
        await loadCaseDetail(selectedCaseId);
        setBanner({ kind: 'ok', text: 'Confidential answer key updated and audit-logged.' });
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleRunValidation() {
    if (!selectedCaseId) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/cases/${selectedCaseId}/validate`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setValidationReport(data.report);
        setTab('validate');
      }
    } finally {
      setBusy(false);
    }
  }

  const weightSum =
    cfg.scoringConfig.weights.killer +
    cfg.scoringConfig.weights.motive +
    cfg.scoringConfig.weights.method +
    cfg.scoringConfig.weights.timeline +
    cfg.scoringConfig.weights.evidence;

  const publishedCount = cases.filter((c) => c.status === 'published').length;
  const totalSuspects = cases.reduce((acc, c) => acc + c.suspectCount, 0);
  const totalExhibits = cases.reduce((acc, c) => acc + c.evidenceCount, 0);
  const totalSessions = cases.reduce((acc, c) => acc + c.sessionCount, 0);

  const filteredCases = cases.filter((c) => {
    if (caseStatusFilter !== 'all' && c.status !== caseStatusFilter) return false;
    const q = caseSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      c.title.toLowerCase().includes(q) ||
      c.caseNumber.toLowerCase().includes(q) ||
      c.difficulty.toLowerCase().includes(q)
    );
  });

  const readinessSteps: Array<{ label: string; ok: boolean; target: AdminTab }> = detail
    ? [
        {
          label: 'Briefing & Meta',
          ok: Boolean(detail.case.title && detail.case.summary && detail.case.briefingMarkdown),
          target: 'config',
        },
        { label: `Suspects (${detail.suspects.length})`, ok: detail.suspects.length >= 2, target: 'suspects' },
        { label: `Exhibits (${detail.evidence.length})`, ok: detail.evidence.length >= 3, target: 'evidence' },
        {
          label: `Timeline (${detail.timelineEvents.length})`,
          ok: detail.timelineEvents.length >= 2,
          target: 'timeline',
        },
        {
          label: 'Answer Key',
          ok: Boolean(detail.solution?.killerSuspectId && (detail.solution?.requiredEvidenceIds?.length ?? 0) > 0),
          target: 'solution',
        },
      ]
    : [];
  const readinessPct = readinessSteps.length
    ? Math.round((readinessSteps.filter((s) => s.ok).length / readinessSteps.length) * 100)
    : 0;

  const filteredSuspects = (detail?.suspects ?? []).filter((s) => {
    const q = suspectSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      s.fullName?.toLowerCase().includes(q) ||
      s.suspectCode?.toLowerCase().includes(q) ||
      s.occupation?.toLowerCase().includes(q)
    );
  });

  const filteredEvidence = (detail?.evidence ?? []).filter((ev) => {
    if (evidenceSectionFilter !== 'all' && ev.section !== evidenceSectionFilter) return false;
    const q = evidenceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      ev.title?.toLowerCase().includes(q) ||
      ev.evidenceCode?.toLowerCase().includes(q) ||
      ev.viewerType?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="min-h-screen cyber-dock-shell text-[#f1f5f9] flex flex-col">
      {/* Luminous Single Unified Admin Portal Top Bar */}
      <header className="cyber-dock-header px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 hover:bg-slate-700/80 px-3 py-1.5 font-mono text-[11px] text-sky-100 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" /> DIRECTORY
          </Link>
          <BrandLogo
            variant="wordmark"
            size="sm"
            subtitle="SINGLE ADMIN PORTAL // ALL ACCESS LIVE"
            className="cyborg-logo-glow"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          {/* Live Master Hosting Protocol Status Pill (switches in-portal to Master Hosting tab) */}
          <button
            type="button"
            onClick={() => selectTab('host')}
            className={`cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[10px] font-semibold uppercase cursor-pointer transition ${
              liveHost.protocol?.lockdownLevel === 'lockdown'
                ? 'border-rose-400/70 bg-rose-500/20 text-rose-100 shadow-[0_0_16px_-4px_rgba(244,63,94,0.65)]'
                : liveHost.protocol?.lockdownLevel === 'elevated'
                  ? 'border-amber-300/70 bg-amber-500/20 text-amber-100 shadow-[0_0_16px_-4px_rgba(251,191,36,0.5)]'
                  : tab === 'host'
                    ? 'border-cyan-300/80 bg-gradient-to-r from-cyan-500/30 to-indigo-500/35 text-white shadow-[0_0_20px_-4px_rgba(34,211,238,0.75)]'
                    : 'border-cyan-300/55 bg-gradient-to-r from-cyan-500/15 to-indigo-500/20 hover:from-cyan-400/25 hover:to-indigo-400/30 text-cyan-100'
            }`}
            title="Open Live Master Hosting & Security Control Center inside this Admin Portal"
          >
            <Radio className="w-3 h-3 animate-pulse text-cyan-300" />
            <span>
              HOST v{liveHost.protocol?.protocolVersion ?? 1} ·{' '}
              {liveHost.protocol?.lockdownLevel ?? 'normal'}
            </span>
            {liveHost.isElevated && (
              <span className="rounded bg-emerald-400/25 border border-emerald-300/50 px-1.5 py-0.5 text-[9px] text-emerald-100">
                ELEVATED
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={syncingLive}
            onClick={() => void handleRefreshAllLive()}
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-sky-400/30 bg-slate-800/70 hover:border-cyan-300 px-2.5 py-1.5 text-[10px] text-sky-100 cursor-pointer transition"
            title={lastSyncedAt ? `Last live sync at ${lastSyncedAt}` : 'Refresh all live admin data'}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-cyan-300 ${syncingLive ? 'animate-spin' : ''}`}
            />
            <span className="hidden md:inline">
              {lastSyncedAt ? `LIVE ${lastSyncedAt}` : 'SYNC LIVE'}
            </span>
          </button>

          <span className="hidden xl:inline-flex items-center gap-2 rounded-lg border border-sky-400/25 bg-slate-800/60 px-3 py-1.5 text-sky-200">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            {adminUser.displayName} · {adminUser.badgeNumber}
          </span>

          <button
            type="button"
            onClick={() => setCreatingOpen(true)}
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 px-3.5 py-1.5 font-mono text-xs font-bold text-slate-950 shadow-[0_0_22px_-4px_rgba(56,189,248,0.75)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> ADD NEW CASE
          </button>

          <button
            type="button"
            onClick={handleAdminSignOut}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-500/40 hover:border-rose-400 bg-slate-800/70 px-2.5 py-1.5 font-mono text-xs text-slate-200 hover:text-rose-200 cursor-pointer transition"
            title="Sign Out"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Left Luminous Case Selector Dock Rail */}
        <aside className="lg:w-80 border-b lg:border-b-0 lg:border-r border-sky-400/20 bg-slate-900/45 backdrop-blur-md p-4 space-y-3 shrink-0">
          <div className="flex items-center justify-between">
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200 flex items-center gap-1.5 font-semibold">
              <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
              CASE VAULT ({filteredCases.length}/{cases.length})
            </div>
            <button
              type="button"
              onClick={() => setCreatingOpen(true)}
              className="rounded-md border border-cyan-400/45 bg-cyan-500/15 hover:bg-cyan-500/25 px-2 py-0.5 font-mono text-[10px] font-semibold text-cyan-200 cursor-pointer transition"
            >
              + NEW
            </button>
          </div>

          {/* Search & Status Filter Pills */}
          <div className="space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-sky-300/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={caseSearch}
                onChange={(e) => setCaseSearch(e.target.value)}
                placeholder="Filter cases by code or title..."
                className="cyber-input w-full rounded-lg pl-8 pr-7 py-1.5 text-xs"
              />
              {caseSearch && (
                <button
                  type="button"
                  onClick={() => setCaseSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
              {(['all', 'published', 'draft', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setCaseStatusFilter(st)}
                  className={`rounded-md py-1 uppercase transition cursor-pointer ${
                    caseStatusFilter === st
                      ? 'bg-cyan-400/25 text-cyan-100 border border-cyan-300/60 font-semibold'
                      : 'bg-slate-800/55 text-slate-300 border border-slate-700/60 hover:text-white'
                  }`}
                >
                  {st === 'published' ? 'LIVE' : st}
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Case Cards */}
          <div className="space-y-2 max-h-[58vh] lg:max-h-[calc(100vh-220px)] overflow-y-auto pr-0.5">
            {filteredCases.length === 0 ? (
              <div className="rounded-xl border border-dashed border-sky-400/30 bg-slate-900/40 p-4 text-center font-mono text-[11px] text-sky-200/70">
                No cases match this filter.
              </div>
            ) : (
              filteredCases.map((c) => {
                const active = c.id === selectedCaseId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setSelectedCaseId(c.id);
                      if (tab === 'host' || tab === 'sessions') {
                        selectTab('config');
                      }
                    }}
                    className={`w-full text-left rounded-xl border p-3.5 transition cursor-pointer ${
                      active
                        ? 'border-cyan-300/75 bg-gradient-to-br from-cyan-500/20 via-slate-800/90 to-indigo-500/20 shadow-[0_0_20px_-6px_rgba(34,211,238,0.55)]'
                        : 'border-sky-300/20 bg-slate-800/50 hover:border-cyan-300/45 hover:bg-slate-800/75'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-cyan-300 font-bold tracking-wider">{c.caseNumber}</span>
                      <span
                        className={`px-2 py-0.5 rounded-full uppercase font-semibold ${
                          c.status === 'published'
                            ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/40'
                            : c.status === 'archived'
                              ? 'bg-slate-600/40 text-slate-200 border border-slate-500/40'
                              : 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-white mt-1.5 leading-snug line-clamp-1">
                      {c.title}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-sky-200/80">
                      <span className="rounded bg-slate-900/65 px-1.5 py-0.5">
                        {c.suspectCount} suspects
                      </span>
                      <span className="rounded bg-slate-900/65 px-1.5 py-0.5">
                        {c.evidenceCount} exhibits
                      </span>
                      <span className="rounded bg-slate-900/65 px-1.5 py-0.5 text-cyan-200 uppercase">
                        {c.difficulty}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Neon Cyber Dock Workspace */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 space-y-5 overflow-y-auto">
          {/* Live Toast Banner */}
          {banner && (
            <div
              className={`rounded-xl border px-4 py-3 font-mono text-xs flex items-center justify-between gap-3 shadow-lg ${
                banner.kind === 'ok'
                  ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-100'
                  : 'border-rose-400/70 bg-rose-500/20 text-rose-100'
              }`}
            >
              <span className="flex items-center gap-2">
                {banner.kind === 'ok' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0" />
                )}
                {banner.text}
              </span>
              <button
                type="button"
                onClick={() => setBanner(null)}
                className="text-current opacity-80 hover:opacity-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Concise Live 6-Domain Administrative KPI Ribbon */}
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3 font-mono">
            <button
              type="button"
              onClick={() => selectTab('config')}
              className="cyber-kpi rounded-xl p-3.5 text-left cursor-pointer"
            >
              <div className="text-[10px] text-sky-200/80 uppercase">TOTAL CASES</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold text-white">{cases.length}</span>
                <span className="text-[10px] text-emerald-300">{publishedCount} LIVE</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectTab('suspects')}
              className="cyber-kpi rounded-xl p-3.5 text-left cursor-pointer"
            >
              <div className="text-[10px] text-sky-200/80 uppercase">SUSPECT PROFILES</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold text-white">{totalSuspects}</span>
                <span className="text-[10px] text-amber-300">
                  {detail?.suspects.length ?? 0} active
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectTab('evidence')}
              className="cyber-kpi rounded-xl p-3.5 text-left cursor-pointer"
            >
              <div className="text-[10px] text-sky-200/80 uppercase">FORENSIC EXHIBITS</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold text-white">{totalExhibits}</span>
                <span className="text-[10px] text-cyan-300">
                  {detail?.evidence.length ?? 0} active
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectTab('sessions')}
              className="cyber-kpi rounded-xl p-3.5 text-left cursor-pointer"
            >
              <div className="text-[10px] text-sky-200/80 uppercase">SESSIONS &amp; AUDIT</div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold text-white">{totalSessions}</span>
                <span className="text-[10px] text-violet-300">LIVE →</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectTab('supabase')}
              className="cyber-kpi rounded-xl p-3.5 text-left cursor-pointer"
            >
              <div className="text-[10px] text-sky-200/80 uppercase flex items-center gap-1">
                <Cloud className="w-3 h-3 text-emerald-300" /> SUPABASE VAULT
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1">
                <span className="text-sm font-bold text-emerald-300 truncate">
                  {liveSupabase.connected === null
                    ? 'PROBING...'
                    : liveSupabase.connected
                      ? 'CONNECTED'
                      : 'CHECK SYNC'}
                </span>
                <span className="text-[10px] text-cyan-200 shrink-0">
                  {liveSupabase.totalObjects} OBJ
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => selectTab('host')}
              className={`cyber-kpi rounded-xl p-3.5 text-left cursor-pointer ${
                tab === 'host' ? 'border-cyan-300/70' : ''
              }`}
            >
              <div className="text-[10px] text-sky-200/80 uppercase flex items-center gap-1">
                <Shield className="w-3 h-3 text-cyan-300" /> MASTER HOSTING
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-1">
                <span
                  className={`text-sm font-bold uppercase truncate ${
                    liveHost.protocol?.lockdownLevel === 'lockdown'
                      ? 'text-rose-300'
                      : liveHost.protocol?.lockdownLevel === 'elevated'
                        ? 'text-amber-300'
                        : 'text-cyan-200'
                  }`}
                >
                  {liveHost.protocol?.lockdownLevel ?? 'NORMAL'}
                </span>
                <span className="text-[10px] text-sky-200 shrink-0">
                  v{liveHost.protocol?.protocolVersion ?? 1} · {liveHost.activeAuthSessions} LIVE
                </span>
              </div>
            </button>
          </div>

          {/* Unified Floating Neon Cyber Dock Navigation Bar (All Live Administrative Controls) */}
          <nav
            aria-label="Unified Admin Cyber Dock Navigation"
            className="cyber-dock-bar rounded-2xl p-2 flex flex-wrap items-center gap-1.5 font-mono text-xs"
          >
            {(
              [
                ['config', 'Config & Scoring', null, Sliders],
                ['suspects', 'Suspects', detail?.suspects.length ?? 0, Users],
                ['evidence', 'Evidence & Vault', detail?.evidence.length ?? 0, FileSearch],
                ['timeline', 'Timeline', detail?.timelineEvents.length ?? 0, CalendarClock],
                ['solution', 'Solution Key', null, KeyRound],
                ['validate', 'Validator', null, FlaskConical],
              ] as const
            ).map(([id, label, count, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectTab(id)}
                  className={`cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 cursor-pointer ${
                    active
                      ? id === 'solution'
                        ? 'bg-gradient-to-r from-rose-500/35 to-red-600/35 border border-rose-300/70 text-white font-semibold shadow-[0_0_18px_-4px_rgba(244,63,94,0.65)]'
                        : 'cyber-dock-pill-active font-semibold'
                      : 'text-sky-100/80 border border-transparent hover:bg-sky-400/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                  {count !== null && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-900/65 text-sky-200'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            <span
              aria-hidden="true"
              className="hidden sm:inline-block h-6 w-px bg-cyan-300/25 mx-1"
            />

            {(
              [
                [
                  'host',
                  'Master Hosting & Security',
                  liveHost.activeAuthSessions > 0 ? liveHost.activeAuthSessions : null,
                  Shield,
                ],
                [
                  'supabase',
                  'Supabase Cloud',
                  liveSupabase.totalObjects > 0 ? liveSupabase.totalObjects : null,
                  Database,
                ],
                ['sessions', 'Sessions & Audit', totalSessions > 0 ? totalSessions : null, Activity],
              ] as const
            ).map(([id, label, count, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectTab(id)}
                  className={`cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 cursor-pointer ${
                    active
                      ? id === 'supabase'
                        ? 'bg-gradient-to-r from-emerald-500/30 to-teal-500/30 border border-emerald-300/70 text-emerald-50 font-semibold shadow-[0_0_18px_-4px_rgba(52,211,153,0.6)]'
                        : id === 'host'
                          ? 'bg-gradient-to-r from-cyan-500/30 via-sky-500/30 to-indigo-500/35 border border-cyan-300/80 text-white font-semibold shadow-[0_0_20px_-4px_rgba(34,211,238,0.75)]'
                          : 'cyber-dock-pill-active font-semibold'
                      : 'text-cyan-100/85 border border-cyan-300/20 bg-slate-800/45 hover:border-cyan-300/45 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{label}</span>
                  {count !== null && (
                    <span
                      className={`ml-0.5 rounded-full px-1.5 py-0.2 text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-900/70 text-cyan-200'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* TAB: MASTER HOSTING PROTOCOLS, LOGIN PREVIEW, RBAC & LIVE TELEMETRY */}
          {tab === 'host' && <AdminMasterHostTab onProtocolChanged={handleProtocolChanged} />}

          {/* TAB: SUPABASE STORAGE & DATABASE CONNECTIVITY */}
          {tab === 'supabase' && (
            <AdminSupabaseTab
              selectedCaseId={selectedCaseId}
              onCasesMutated={() => {
                void loadCasesList();
                if (selectedCaseId) void loadCaseDetail(selectedCaseId);
                void loadLiveTelemetry();
              }}
            />
          )}

          {/* TAB: SESSIONS, TIMER EXTENSIONS & AUDIT LOGS */}
          {tab === 'sessions' && <AdminSessionsAuditTab />}

          {tab !== 'host' && tab !== 'supabase' && tab !== 'sessions' && !detail && (
            <div className="cyber-dock-glass rounded-2xl py-16 text-center font-mono text-xs text-cyan-200 tracking-widest">
              SYNCHRONIZING CASE STUDIO DOSSIER...
            </div>
          )}

          {tab !== 'host' && tab !== 'supabase' && tab !== 'sessions' && detail && (
            <>
              {/* Concise Interactive Case Command Header + 5-Pillar Readiness Tracker */}
              <div className="cyber-dock-glass rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase">
                      <span className="rounded-full border border-cyan-300/50 bg-cyan-400/15 px-2.5 py-0.5 text-cyan-200 font-bold">
                        {detail.case.caseNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          detail.case.status === 'published'
                            ? 'bg-emerald-400/20 text-emerald-200 border border-emerald-400/40'
                            : 'bg-amber-400/20 text-amber-200 border border-amber-400/40'
                        }`}
                      >
                        {detail.case.status}
                      </span>
                      <span className="text-sky-200/75">{detail.case.classification}</span>
                    </div>
                    <h1 className="text-xl sm:text-2xl font-semibold text-white mt-1.5">
                      {detail.case.title}
                    </h1>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/cases/${detail.case.id}`}
                      className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-sky-300/50 bg-sky-400/15 hover:bg-sky-400/25 px-3 py-1.5 font-mono text-xs text-sky-100"
                    >
                      <Eye className="w-3.5 h-3.5 text-cyan-300" /> PREVIEW
                    </Link>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDuplicateCase}
                      className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-slate-500/45 bg-slate-800/70 hover:border-cyan-300 px-3 py-1.5 font-mono text-xs text-slate-100 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" /> CLONE
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunValidation}
                      className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-amber-300/55 bg-amber-400/15 hover:bg-amber-400/25 px-3 py-1.5 font-mono text-xs text-amber-200 cursor-pointer"
                    >
                      <FlaskConical className="w-3.5 h-3.5" /> VALIDATE
                    </button>

                    {detail.case.status !== 'published' ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveConfig('published')}
                        className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-teal-400 hover:brightness-110 px-4 py-1.5 font-mono text-xs font-bold text-slate-950 shadow-[0_0_20px_-5px_rgba(52,211,153,0.75)] cursor-pointer"
                      >
                        <Rocket className="w-3.5 h-3.5" /> PUBLISH LIVE
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveConfig('archived')}
                        className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-slate-400/50 bg-slate-700/60 hover:bg-slate-600/70 px-3 py-1.5 font-mono text-xs text-slate-100 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" /> ARCHIVE
                      </button>
                    )}

                    {detail.case.status !== 'published' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDeleteSelectedCase()}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-400/55 bg-rose-500/20 hover:bg-rose-500/35 px-2.5 py-1.5 font-mono text-xs text-rose-200 cursor-pointer"
                        title="Delete Draft Case & Purge Supabase Storage"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Friendly Interactive 5-Pillar Readiness Bar */}
                <div className="pt-3 border-t border-sky-300/15 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                    {readinessSteps.map((st) => (
                      <button
                        key={st.label}
                        type="button"
                        onClick={() => selectTab(st.target)}
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 border transition cursor-pointer ${
                          st.ok
                            ? 'border-emerald-400/45 bg-emerald-400/15 text-emerald-200 hover:bg-emerald-400/25'
                            : 'border-amber-300/45 bg-amber-400/12 text-amber-200 hover:bg-amber-400/25'
                        }`}
                      >
                        {st.ok ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                        ) : (
                          <AlertTriangle className="w-3 h-3 text-amber-300" />
                        )}
                        {st.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-2.5 font-mono text-[11px] min-w-[160px]">
                    <div className="flex-1 h-2 rounded-full bg-slate-900/80 overflow-hidden border border-sky-300/20">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all duration-300"
                        style={{ width: `${readinessPct}%` }}
                      />
                    </div>
                    <span className="text-cyan-200 font-bold">{readinessPct}%</span>
                  </div>
                </div>
              </div>

              {/* TAB 1: CASE CONFIG & SCORING */}
              {tab === 'config' && (
                <div className="space-y-5">
                  <div className="cyber-dock-glass rounded-2xl p-5 space-y-4 text-xs">
                    <div className="flex items-center justify-between border-b border-sky-300/15 pb-2.5">
                      <span className="font-mono text-xs uppercase tracking-[0.16em] text-cyan-200 font-semibold">
                        CASE METADATA &amp; OPERATIONAL BRIEFING
                      </span>
                      <span className="font-mono text-[10px] text-sky-200/70">
                        AUTO-SYNCS TO SUPABASE CLOUD ON SAVE
                      </span>
                    </div>

                    <div className="grid md:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">CASE TITLE</label>
                        <input
                          value={cfg.title}
                          onChange={(e) => setCfg({ ...cfg, title: e.target.value })}
                          className="cyber-input w-full rounded-lg px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">CASE NUMBER</label>
                        <input
                          value={cfg.caseNumber}
                          onChange={(e) => setCfg({ ...cfg, caseNumber: e.target.value })}
                          className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">SUBTITLE</label>
                        <input
                          value={cfg.subtitle}
                          onChange={(e) => setCfg({ ...cfg, subtitle: e.target.value })}
                          className="cyber-input w-full rounded-lg px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">CLASSIFICATION STAMP</label>
                        <input
                          value={cfg.classification}
                          onChange={(e) => setCfg({ ...cfg, classification: e.target.value })}
                          className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">VICTIM NAME</label>
                        <input
                          value={cfg.victimName}
                          onChange={(e) => setCfg({ ...cfg, victimName: e.target.value })}
                          className="cyber-input w-full rounded-lg px-3 py-2 text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">INCIDENT LOCATION</label>
                        <input
                          value={cfg.incidentLocation}
                          onChange={(e) => setCfg({ ...cfg, incidentLocation: e.target.value })}
                          className="cyber-input w-full rounded-lg px-3 py-2 text-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">EXECUTIVE SUMMARY (PUBLIC COMMERCIAL PREVIEW)</label>
                        <textarea
                          rows={2}
                          value={cfg.summary}
                          onChange={(e) => setCfg({ ...cfg, summary: e.target.value })}
                          className="cyber-input w-full rounded-lg p-3 text-white"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">OPERATIONAL BRIEFING (MARKDOWN)</label>
                        <textarea
                          rows={5}
                          value={cfg.briefingMarkdown}
                          onChange={(e) => setCfg({ ...cfg, briefingMarkdown: e.target.value })}
                          className="cyber-input w-full rounded-lg p-3 font-mono text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Timer & Scoring Configuration with Live Visual Balance Bar */}
                  <div className="cyber-dock-glass rounded-2xl p-5 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-sky-300/15 pb-2.5">
                      <span className="font-mono text-xs uppercase tracking-[0.16em] text-amber-300 font-semibold">
                        TIMER POLICY &amp; SERVER SCORING WEIGHTS
                      </span>
                      <span
                        className={`font-mono text-[11px] px-2.5 py-0.5 rounded-full font-bold border ${
                          weightSum === 100
                            ? 'border-emerald-400/50 bg-emerald-400/15 text-emerald-200'
                            : 'border-amber-400/60 bg-amber-400/20 text-amber-200'
                        }`}
                      >
                        WEIGHT BALANCE: {weightSum} / 100
                      </span>
                    </div>

                    {/* Interactive Visual 5-Pillar Weight Distribution Bar */}
                    <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-900/80 border border-sky-300/20">
                      {(
                        [
                          ['killer', 'bg-rose-400'],
                          ['motive', 'bg-amber-400'],
                          ['method', 'bg-cyan-400'],
                          ['timeline', 'bg-violet-400'],
                          ['evidence', 'bg-emerald-400'],
                        ] as const
                      ).map(([k, colorCls]) => (
                        <div
                          key={k}
                          className={`${colorCls} transition-all duration-300`}
                          style={{
                            width: `${weightSum > 0 ? (cfg.scoringConfig.weights[k] / weightSum) * 100 : 20}%`,
                          }}
                          title={`${k.toUpperCase()}: ${cfg.scoringConfig.weights[k]} pts`}
                        />
                      ))}
                    </div>

                    <div className="grid sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">DURATION (SECONDS)</label>
                        <input
                          type="number"
                          value={cfg.defaultDurationSeconds}
                          onChange={(e) => setCfg({ ...cfg, defaultDurationSeconds: Number(e.target.value) })}
                          className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">EXPIRY POLICY</label>
                        <select
                          value={cfg.expiryPolicy}
                          onChange={(e) =>
                            setCfg({ ...cfg, expiryPolicy: e.target.value as typeof cfg.expiryPolicy })
                          }
                          className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                        >
                          <option value="allow_late_penalty">Allow Late (Penalty)</option>
                          <option value="hard_lock">Hard Lock on Expiry</option>
                          <option value="lock_and_auto_submit">Lock &amp; Auto-Submit</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">LATE PENALTY %</label>
                        <input
                          type="number"
                          value={cfg.latePenaltyPercent}
                          onChange={(e) => setCfg({ ...cfg, latePenaltyPercent: Number(e.target.value) })}
                          className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                        />
                      </div>
                      <div>
                        <label className="block font-mono text-[10px] text-sky-200/80 mb-1">PRICE (CENTS)</label>
                        <input
                          type="number"
                          value={cfg.priceCents}
                          onChange={(e) => setCfg({ ...cfg, priceCents: Number(e.target.value) })}
                          className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                      {(
                        [
                          ['killer', 'text-rose-300'],
                          ['motive', 'text-amber-300'],
                          ['method', 'text-cyan-300'],
                          ['timeline', 'text-violet-300'],
                          ['evidence', 'text-emerald-300'],
                        ] as const
                      ).map(([k, txtCls]) => (
                        <div key={k}>
                          <label className={`block font-mono text-[10px] uppercase ${txtCls} mb-1`}>
                            {k} WT
                          </label>
                          <input
                            type="number"
                            value={cfg.scoringConfig.weights[k]}
                            onChange={(e) =>
                              setCfg({
                                ...cfg,
                                scoringConfig: {
                                  ...cfg.scoringConfig,
                                  weights: {
                                    ...cfg.scoringConfig.weights,
                                    [k]: Number(e.target.value),
                                  },
                                },
                              })
                            }
                            className="cyber-input w-full rounded-lg px-3 py-2 font-mono text-white"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleSaveConfig()}
                        className="cyber-dock-pill inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 px-5 py-2.5 font-mono text-xs font-bold text-slate-950 shadow-[0_0_20px_-5px_rgba(56,189,248,0.75)] cursor-pointer"
                      >
                        <Save className="w-4 h-4" /> SAVE &amp; SYNC CONFIGURATION
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: SUSPECTS & RELATIONSHIPS */}
              {tab === 'suspects' && (
                <div className="grid lg:grid-cols-12 gap-5">
                  <div className="lg:col-span-6 space-y-4">
                    <form
                      onSubmit={handleAddSuspect}
                      className="cyber-dock-glass rounded-2xl p-5 space-y-3 text-xs"
                    >
                      <div className="font-mono text-xs uppercase tracking-wider text-cyan-200 font-semibold">
                        ADD SUSPECT OR WITNESS PROFILE
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          required
                          placeholder="Code (e.g. SUS-05)"
                          value={susForm.suspectCode}
                          onChange={(e) => setSusForm({ ...susForm, suspectCode: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-2 font-mono"
                        />
                        <select
                          value={susForm.roleType}
                          onChange={(e) => setSusForm({ ...susForm, roleType: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-2 font-mono"
                        >
                          <option value="suspect">Suspect</option>
                          <option value="witness">Witness</option>
                          <option value="victim_associate">Associate</option>
                        </select>
                        <input
                          required
                          placeholder="Full Name"
                          value={susForm.fullName}
                          onChange={(e) => setSusForm({ ...susForm, fullName: e.target.value })}
                          className="cyber-input col-span-2 rounded-lg px-3 py-2"
                        />
                        <input
                          placeholder="Occupation"
                          value={susForm.occupation}
                          onChange={(e) => setSusForm({ ...susForm, occupation: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-2"
                        />
                        <input
                          placeholder="Relationship to Victim"
                          value={susForm.relationshipToVictim}
                          onChange={(e) => setSusForm({ ...susForm, relationshipToVictim: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-2"
                        />
                        <textarea
                          rows={2}
                          placeholder="Potential Motive (Never spoil solution!)"
                          value={susForm.motiveSummary}
                          onChange={(e) => setSusForm({ ...susForm, motiveSummary: e.target.value })}
                          className="cyber-input col-span-2 rounded-lg p-2.5"
                        />
                        <textarea
                          rows={2}
                          placeholder="Stated Alibi"
                          value={susForm.alibiSummary}
                          onChange={(e) => setSusForm({ ...susForm, alibiSummary: e.target.value })}
                          className="cyber-input col-span-2 rounded-lg p-2.5"
                        />
                      </div>
                      <button
                        type="submit"
                        className="cyber-dock-pill w-full rounded-lg bg-gradient-to-r from-cyan-400 to-indigo-400 hover:brightness-110 py-2.5 font-mono text-xs font-bold text-slate-950 cursor-pointer"
                      >
                        + CREATE PROFILE (AUTO-GENERATES BIOMETRIC PORTRAIT)
                      </button>
                    </form>

                    {/* Suspect Relationship Linker */}
                    <form
                      onSubmit={handleAddSuspectRel}
                      className="cyber-dock-glass rounded-2xl p-5 space-y-2.5 text-xs"
                    >
                      <div className="font-mono text-xs uppercase tracking-wider text-amber-300 font-semibold">
                        LINK SUSPECT RELATIONSHIP
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={srelForm.sourceSuspectId}
                          onChange={(e) => setSrelForm({ ...srelForm, sourceSuspectId: e.target.value })}
                          className="cyber-input rounded-lg px-2.5 py-2 font-mono"
                        >
                          <option value="">Source Subject...</option>
                          {detail.suspects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.suspectCode} {s.fullName}
                            </option>
                          ))}
                        </select>
                        <select
                          value={srelForm.targetSuspectId}
                          onChange={(e) => setSrelForm({ ...srelForm, targetSuspectId: e.target.value })}
                          className="cyber-input rounded-lg px-2.5 py-2 font-mono"
                        >
                          <option value="">Target Subject...</option>
                          {detail.suspects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.suspectCode} {s.fullName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          placeholder="Relationship label"
                          value={srelForm.relationshipLabel}
                          onChange={(e) => setSrelForm({ ...srelForm, relationshipLabel: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-2"
                        />
                        <select
                          value={srelForm.relationshipType}
                          onChange={(e) => setSrelForm({ ...srelForm, relationshipType: e.target.value })}
                          className="cyber-input rounded-lg px-2.5 py-2 font-mono"
                        >
                          <option value="conflict">Conflict</option>
                          <option value="secret">Secret</option>
                          <option value="financial">Financial</option>
                          <option value="family">Family</option>
                          <option value="professional">Professional</option>
                        </select>
                      </div>
                      <button
                        type="submit"
                        className="rounded-lg border border-amber-300/60 bg-amber-400/15 hover:bg-amber-400/25 px-3.5 py-1.5 font-mono text-xs text-amber-200 cursor-pointer transition"
                      >
                        + ADD RELATIONSHIP EDGE
                      </button>
                    </form>
                  </div>

                  {/* Searchable Existing Suspects List */}
                  <div className="lg:col-span-6 space-y-3">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-sky-300/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={suspectSearch}
                        onChange={(e) => setSuspectSearch(e.target.value)}
                        placeholder={`Search ${detail.suspects.length} suspect profile(s)...`}
                        className="cyber-input w-full rounded-xl pl-8 pr-3 py-2 text-xs"
                      />
                    </div>

                    <div className="space-y-2.5">
                      {filteredSuspects.map((s) => (
                        <div
                          key={s.id}
                          className="cyber-dock-glass rounded-xl p-4 flex items-start justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                              <span className="rounded bg-cyan-400/20 border border-cyan-300/40 px-1.5 py-0.5 text-cyan-200 font-bold">
                                {s.suspectCode}
                              </span>
                              <span className="text-amber-300 uppercase">{s.roleType}</span>
                              {s.alibiVerified && (
                                <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-emerald-200">
                                  ALIBI VERIFIED
                                </span>
                              )}
                            </div>
                            <div className="text-sm font-semibold text-white mt-1">{s.fullName}</div>
                            <div className="text-xs text-sky-200/80">{s.occupation}</div>
                            {s.alibiSummary && (
                              <div className="text-[11px] text-slate-300/80 mt-1 line-clamp-2">
                                Alibi: {s.alibiSummary}
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await fetch(
                                `/api/admin/cases/${selectedCaseId}/suspects?suspectId=${s.id}`,
                                { method: 'DELETE' },
                              );
                              await loadCaseDetail(selectedCaseId);
                              await loadCasesList();
                            }}
                            className="p-2 rounded-lg border border-slate-600/50 hover:border-rose-400 bg-slate-800/70 text-slate-300 hover:text-rose-200 cursor-pointer transition"
                            title="Delete Profile"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: EVIDENCE, HIDDEN CLUES & INTERACTIVE NEON BULK UPLOADER */}
              {tab === 'evidence' && (
                <div className="space-y-5">
                  <div className="grid lg:grid-cols-2 gap-5">
                    {/* Interactive Drag-and-Drop Neon Bulk Uploader */}
                    <form
                      onSubmit={handleBulkUpload}
                      className="cyber-dock-glass rounded-2xl p-5 space-y-3 text-xs"
                    >
                      <div className="font-mono text-xs uppercase tracking-wider text-cyan-200 font-semibold flex items-center gap-2">
                        <Upload className="w-4 h-4 text-cyan-300" />
                        BULK EVIDENCE UPLOADER (SUPABASE PRIVATE VAULT)
                      </div>
                      <p className="text-[11px] text-sky-100/80">
                        Drag &amp; drop or browse PDF, PNG/JPG/SVG, WAV/MP3, MP4/WebM, CSV, or TXT
                        files. Auto-detects viewer format, verifies SHA-256, and syncs to Supabase.
                      </p>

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
                          if (dropped.length > 0) setBulkFiles((prev) => [...prev, ...dropped]);
                        }}
                        className={`cyber-dropzone rounded-xl p-5 flex flex-col items-center justify-center text-center cursor-pointer ${
                          dragActive ? 'cyber-dropzone-active' : ''
                        }`}
                      >
                        <Upload className="w-6 h-6 text-cyan-300 mb-2" />
                        <span className="font-mono text-xs text-white font-semibold">
                          {dragActive ? 'DROP FILES INTO VAULT' : 'CLICK OR DRAG FILES HERE'}
                        </span>
                        <span className="font-mono text-[10px] text-sky-200/75 mt-1">
                          Multi-file batch ingestion supported
                        </span>
                        <input
                          type="file"
                          multiple
                          onChange={(e) => setBulkFiles(Array.from(e.target.files ?? []))}
                          className="hidden"
                        />
                      </label>

                      {bulkFiles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {bulkFiles.map((f, idx) => (
                            <span
                              key={`${f.name}-${idx}`}
                              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-400/15 px-2.5 py-0.5 font-mono text-[10px] text-emerald-100"
                            >
                              {f.name}
                              <button
                                type="button"
                                onClick={() =>
                                  setBulkFiles((prev) => prev.filter((_, i) => i !== idx))
                                }
                                className="hover:text-white cursor-pointer"
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={bulkSection}
                          onChange={(e) => setBulkSection(e.target.value)}
                          className="cyber-input rounded-lg px-2.5 py-2 font-mono"
                        >
                          {EVIDENCE_SECTIONS.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={bulkClassification}
                          onChange={(e) => setBulkClassification(e.target.value)}
                          className="cyber-input rounded-lg px-2.5 py-2 font-mono"
                        >
                          <option value="CONFIDENTIAL">CONFIDENTIAL</option>
                          <option value="RESTRICTED">RESTRICTED</option>
                          <option value="FORENSIC_SEALED">FORENSIC SEALED</option>
                          <option value="CHAIN_OF_CUSTODY">CHAIN OF CUSTODY</option>
                          <option value="PUBLIC_RECORD">PUBLIC RECORD</option>
                        </select>
                      </div>

                      <input
                        value={bulkTags}
                        onChange={(e) => setBulkTags(e.target.value)}
                        placeholder="Comma-separated tags..."
                        className="cyber-input w-full rounded-lg px-3 py-2 font-mono"
                      />

                      <button
                        type="submit"
                        disabled={busy || bulkFiles.length === 0}
                        className="cyber-dock-pill w-full rounded-lg bg-gradient-to-r from-amber-300 to-yellow-400 hover:brightness-110 disabled:opacity-40 text-slate-950 font-mono text-xs font-bold py-2.5 cursor-pointer"
                      >
                        UPLOAD {bulkFiles.length || ''} FILE(S) TO SUPABASE VAULT
                      </button>
                    </form>

                    {/* Manual Exhibit & Hidden Clue Creator */}
                    <form
                      onSubmit={handleAddEvidence}
                      className="cyber-dock-glass rounded-2xl p-5 space-y-2.5 text-xs"
                    >
                      <div className="font-mono text-xs uppercase tracking-wider text-amber-300 font-semibold">
                        CREATE EXHIBIT / CONFIGURE HIDDEN CLUE
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          required
                          placeholder="Code (EV-016)"
                          value={evForm.evidenceCode}
                          onChange={(e) => setEvForm({ ...evForm, evidenceCode: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-1.5 font-mono"
                        />
                        <select
                          value={evForm.section}
                          onChange={(e) => setEvForm({ ...evForm, section: e.target.value })}
                          className="cyber-input rounded-lg px-2 py-1.5 font-mono"
                        >
                          {EVIDENCE_SECTIONS.map((s) => (
                            <option key={s.value} value={s.value}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                        <select
                          value={evForm.viewerType}
                          onChange={(e) => setEvForm({ ...evForm, viewerType: e.target.value })}
                          className="cyber-input rounded-lg px-2 py-1.5 font-mono"
                        >
                          {VIEWER_TYPES.map((v) => (
                            <option key={v.value} value={v.value}>
                              {v.label}
                            </option>
                          ))}
                        </select>
                        <input
                          required
                          placeholder="Exhibit Title"
                          value={evForm.title}
                          onChange={(e) => setEvForm({ ...evForm, title: e.target.value })}
                          className="cyber-input rounded-lg px-3 py-1.5"
                        />
                      </div>
                      <input
                        placeholder="Short forensic summary"
                        value={evForm.summary}
                        onChange={(e) => setEvForm({ ...evForm, summary: e.target.value })}
                        className="cyber-input w-full rounded-lg px-3 py-1.5"
                      />
                      <textarea
                        rows={2}
                        placeholder="Exhibit transcript / document body / metadata record text..."
                        value={evForm.bodyText}
                        onChange={(e) => setEvForm({ ...evForm, bodyText: e.target.value })}
                        className="cyber-input w-full rounded-lg p-2.5"
                      />
                      <label className="inline-flex items-center gap-2 font-mono text-[11px] text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={evForm.locked}
                          onChange={(e) => setEvForm({ ...evForm, locked: e.target.checked })}
                          className="accent-cyan-400 w-4 h-4"
                        />
                        LOCK AS HIDDEN CLUE (SERVER PASSCODE PROTECTED)
                      </label>
                      {evForm.locked && (
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            required
                            placeholder="Unlock Passcode (e.g. 9042)"
                            value={evForm.passcode}
                            onChange={(e) => setEvForm({ ...evForm, passcode: e.target.value })}
                            className="cyber-input rounded-lg px-3 py-1.5 font-mono border-amber-400/60"
                          />
                          <input
                            placeholder="Clue Hint for Investigator"
                            value={evForm.hint}
                            onChange={(e) => setEvForm({ ...evForm, hint: e.target.value })}
                            className="cyber-input rounded-lg px-3 py-1.5"
                          />
                        </div>
                      )}
                      <button
                        type="submit"
                        className="cyber-dock-pill w-full rounded-lg bg-gradient-to-r from-cyan-400 to-indigo-400 hover:brightness-110 py-2.5 font-mono text-xs font-bold text-slate-950 cursor-pointer"
                      >
                        + CREATE EVIDENCE EXHIBIT
                      </button>
                    </form>
                  </div>

                  {/* Evidence Relationships Creator */}
                  <form
                    onSubmit={handleAddEvidenceRel}
                    className="cyber-dock-glass rounded-2xl p-4 grid sm:grid-cols-12 gap-2.5 items-center text-xs"
                  >
                    <select
                      value={erelForm.sourceEvidenceId}
                      onChange={(e) => setErelForm({ ...erelForm, sourceEvidenceId: e.target.value })}
                      className="cyber-input sm:col-span-3 rounded-lg px-2.5 py-2 font-mono"
                    >
                      <option value="">Source Exhibit...</option>
                      {detail.evidence.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.evidenceCode} — {e.title.slice(0, 26)}
                        </option>
                      ))}
                    </select>
                    <select
                      value={erelForm.relationType}
                      onChange={(e) => setErelForm({ ...erelForm, relationType: e.target.value })}
                      className="cyber-input sm:col-span-2 rounded-lg px-2 py-2 font-mono"
                    >
                      <option value="corroborates">corroborates</option>
                      <option value="contradicts">contradicts</option>
                      <option value="links_to">links_to</option>
                      <option value="derived_from">derived_from</option>
                      <option value="timeline_adjacent">timeline_adjacent</option>
                    </select>
                    <select
                      value={erelForm.targetEvidenceId}
                      onChange={(e) => setErelForm({ ...erelForm, targetEvidenceId: e.target.value })}
                      className="cyber-input sm:col-span-3 rounded-lg px-2.5 py-2 font-mono"
                    >
                      <option value="">Target Exhibit...</option>
                      {detail.evidence.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.evidenceCode} — {e.title.slice(0, 26)}
                        </option>
                      ))}
                    </select>
                    <input
                      placeholder="Relation note..."
                      value={erelForm.label}
                      onChange={(e) => setErelForm({ ...erelForm, label: e.target.value })}
                      className="cyber-input sm:col-span-2 rounded-lg px-2.5 py-2"
                    />
                    <button
                      type="submit"
                      className="sm:col-span-2 rounded-lg border border-cyan-300/60 bg-cyan-400/15 hover:bg-cyan-400/25 py-2 font-mono text-xs text-cyan-100 cursor-pointer transition"
                    >
                      + LINK EXHIBITS
                    </button>
                  </form>

                  {/* Searchable Evidence Inventory */}
                  <div className="cyber-dock-glass rounded-2xl overflow-hidden">
                    <div className="p-3.5 border-b border-sky-300/15 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="w-3.5 h-3.5 text-sky-300/75 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={evidenceSearch}
                          onChange={(e) => setEvidenceSearch(e.target.value)}
                          placeholder={`Filter ${detail.evidence.length} exhibit(s)...`}
                          className="cyber-input w-full rounded-lg pl-8 pr-3 py-1.5 text-xs"
                        />
                      </div>
                      <select
                        value={evidenceSectionFilter}
                        onChange={(e) => setEvidenceSectionFilter(e.target.value)}
                        className="cyber-input rounded-lg px-2.5 py-1.5 font-mono text-xs"
                      >
                        <option value="all">All Sections ({detail.evidence.length})</option>
                        {EVIDENCE_SECTIONS.map((s) => (
                          <option key={s.value} value={s.value}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-800/75 text-sky-200/80 text-[10px] uppercase border-b border-sky-300/15">
                            <th className="px-3.5 py-2.5">Code</th>
                            <th className="px-3.5 py-2.5">Title</th>
                            <th className="px-3.5 py-2.5">Section</th>
                            <th className="px-3.5 py-2.5">Viewer</th>
                            <th className="px-3.5 py-2.5">Access</th>
                            <th className="px-3.5 py-2.5">Delete</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sky-300/10">
                          {filteredEvidence.map((ev) => (
                            <tr key={ev.id} className="hover:bg-sky-400/5 transition">
                              <td className="px-3.5 py-2.5 text-cyan-300 font-bold">{ev.evidenceCode}</td>
                              <td className="px-3.5 py-2.5 font-sans text-white font-medium">{ev.title}</td>
                              <td className="px-3.5 py-2.5 text-sky-200/80">{ev.section}</td>
                              <td className="px-3.5 py-2.5 uppercase text-violet-200">{ev.viewerType}</td>
                              <td className="px-3.5 py-2.5">
                                {ev.accessRules?.locked ? (
                                  <span className="rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-rose-200 inline-flex items-center gap-1 text-[10px]">
                                    <Lock className="w-3 h-3" /> PIN: {ev.accessRules.passcode}
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-emerald-400/15 border border-emerald-400/35 px-2 py-0.5 text-emerald-200 text-[10px]">
                                    OPEN
                                  </span>
                                )}
                              </td>
                              <td className="px-3.5 py-2.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await fetch(
                                      `/api/admin/cases/${selectedCaseId}/evidence?evidenceId=${ev.id}`,
                                      { method: 'DELETE' },
                                    );
                                    await loadCaseDetail(selectedCaseId);
                                    await loadCasesList();
                                  }}
                                  className="text-slate-300 hover:text-rose-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 4: TIMELINE BUILDER */}
              {tab === 'timeline' && (
                <div className="grid lg:grid-cols-12 gap-5">
                  <form
                    onSubmit={handleAddTimeline}
                    className="lg:col-span-5 cyber-dock-glass rounded-2xl p-5 space-y-2.5 text-xs h-fit"
                  >
                    <div className="font-mono text-xs uppercase tracking-wider text-cyan-200 font-semibold">
                      ADD TIMELINE EVENT
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="Code (TL-07)"
                        value={tlForm.eventCode}
                        onChange={(e) => setTlForm({ ...tlForm, eventCode: e.target.value })}
                        className="cyber-input rounded-lg px-3 py-2 font-mono"
                      />
                      <input
                        placeholder="Display Time (22:15 UTC)"
                        value={tlForm.displayTime}
                        onChange={(e) => setTlForm({ ...tlForm, displayTime: e.target.value })}
                        className="cyber-input rounded-lg px-3 py-2 font-mono"
                      />
                    </div>
                    <input
                      required
                      placeholder="Event Title"
                      value={tlForm.title}
                      onChange={(e) => setTlForm({ ...tlForm, title: e.target.value })}
                      className="cyber-input w-full rounded-lg px-3 py-2"
                    />
                    <input
                      placeholder="Location"
                      value={tlForm.location}
                      onChange={(e) => setTlForm({ ...tlForm, location: e.target.value })}
                      className="cyber-input w-full rounded-lg px-3 py-2"
                    />
                    <textarea
                      rows={3}
                      placeholder="Description"
                      value={tlForm.description}
                      onChange={(e) => setTlForm({ ...tlForm, description: e.target.value })}
                      className="cyber-input w-full rounded-lg p-2.5"
                    />
                    <label className="inline-flex items-center gap-2 font-mono text-[11px] text-amber-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tlForm.isAnchor}
                        onChange={(e) => setTlForm({ ...tlForm, isAnchor: e.target.checked })}
                        className="accent-cyan-400 w-4 h-4"
                      />
                      LOCKED CHRONOLOGICAL ANCHOR
                    </label>
                    <button
                      type="submit"
                      className="cyber-dock-pill w-full rounded-lg bg-gradient-to-r from-cyan-400 to-indigo-400 hover:brightness-110 py-2.5 font-mono text-xs font-bold text-slate-950 cursor-pointer"
                    >
                      + ADD TIMELINE EVENT
                    </button>
                  </form>

                  <div className="lg:col-span-7 space-y-2.5">
                    {detail.timelineEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="cyber-dock-glass rounded-xl p-4 flex items-start justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 font-mono text-[10px]">
                            <span className="rounded bg-cyan-400/20 px-1.5 py-0.5 text-cyan-200 font-bold">
                              {ev.eventCode}
                            </span>
                            <span className="text-amber-300">{ev.displayTime}</span>
                            {ev.isAnchor && (
                              <span className="rounded-full border border-violet-300/45 bg-violet-400/15 px-2 py-0.5 text-violet-200">
                                ANCHOR
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-semibold text-white mt-1">{ev.title}</div>
                          <div className="text-xs text-sky-100/75 mt-0.5">{ev.description}</div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await fetch(
                              `/api/admin/cases/${selectedCaseId}/timeline?eventId=${ev.id}`,
                              { method: 'DELETE' },
                            );
                            await loadCaseDetail(selectedCaseId);
                          }}
                          className="p-1.5 rounded-lg border border-slate-600/50 hover:border-rose-400 text-slate-300 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 5: CONFIDENTIAL ANSWER KEY VAULT */}
              {tab === 'solution' && (
                <form
                  onSubmit={handleSaveSolution}
                  className="cyber-dock-glass-crimson rounded-2xl p-5 space-y-4 text-xs"
                >
                  <div className="font-mono text-xs uppercase tracking-[0.18em] text-rose-200 font-semibold flex items-center gap-2">
                    <Lock className="w-4 h-4 text-rose-400" />
                    CONFIDENTIAL SOLUTION VAULT — STRICTLY ISOLATED FROM PLAYER APIS
                  </div>

                  <div className="grid md:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-mono text-[10px] text-rose-200 mb-1">
                        TRUE PERPETRATOR (KILLER SUSPECT)
                      </label>
                      <select
                        value={solForm.killerSuspectId}
                        onChange={(e) => setSolForm({ ...solForm, killerSuspectId: e.target.value })}
                        className="cyber-input w-full rounded-lg px-3 py-2 font-mono border-rose-400/50"
                      >
                        <option value="">Select Killer Suspect...</option>
                        {detail.suspects.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.suspectCode} — {s.fullName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-mono text-[10px] text-rose-200 mb-1">
                        MOTIVE SCORING KEYWORDS (COMMA SEPARATED; USE | FOR SYNONYMS)
                      </label>
                      <input
                        value={solForm.motiveKeywordsCsv}
                        onChange={(e) => setSolForm({ ...solForm, motiveKeywordsCsv: e.target.value })}
                        placeholder="fraud|falsified, clinical trial|fda, audit|expose"
                        className="cyber-input w-full rounded-lg px-3 py-2 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-mono text-[10px] text-rose-200 mb-1">
                        METHOD SCORING KEYWORDS (COMMA SEPARATED; USE | FOR SYNONYMS)
                      </label>
                      <input
                        value={solForm.methodKeywordsCsv}
                        onChange={(e) => setSolForm({ ...solForm, methodKeywordsCsv: e.target.value })}
                        placeholder="aconitine|poison, wine|decanter, cloned|rfid"
                        className="cyber-input w-full rounded-lg px-3 py-2 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block font-mono text-[10px] text-rose-200 mb-1">
                        CANONICAL MOTIVE SUMMARY
                      </label>
                      <input
                        value={solForm.motiveCanonical}
                        onChange={(e) => setSolForm({ ...solForm, motiveCanonical: e.target.value })}
                        className="cyber-input w-full rounded-lg px-3 py-2"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-mono text-[10px] text-rose-200 mb-1">
                        CANONICAL METHOD SUMMARY
                      </label>
                      <input
                        value={solForm.methodCanonical}
                        onChange={(e) => setSolForm({ ...solForm, methodCanonical: e.target.value })}
                        className="cyber-input w-full rounded-lg px-3 py-2"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-mono text-[10px] text-rose-200 mb-1.5">
                        REQUIRED DECISIVE EVIDENCE EXHIBITS ({solForm.requiredEvidenceIds.length} SELECTED)
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {detail.evidence.map((ev) => {
                          const active = solForm.requiredEvidenceIds.includes(ev.id);
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() =>
                                setSolForm({
                                  ...solForm,
                                  requiredEvidenceIds: active
                                    ? solForm.requiredEvidenceIds.filter((x) => x !== ev.id)
                                    : [...solForm.requiredEvidenceIds, ev.id],
                                })
                              }
                              className={`px-3 py-1 rounded-full border font-mono text-[10px] cursor-pointer transition ${
                                active
                                  ? 'border-rose-300 bg-rose-500/35 text-white font-semibold'
                                  : 'border-slate-500/40 bg-slate-900/60 text-sky-100/80 hover:border-cyan-300'
                              }`}
                            >
                              {ev.evidenceCode} · {ev.title.slice(0, 24)}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block font-mono text-[10px] text-rose-200 mb-1">
                        POST-SUBMISSION OFFICIAL SOLUTION NARRATIVE
                      </label>
                      <textarea
                        rows={4}
                        value={solForm.solutionNarrative}
                        onChange={(e) => setSolForm({ ...solForm, solutionNarrative: e.target.value })}
                        className="cyber-input w-full rounded-lg p-3"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={busy}
                      className="cyber-dock-pill inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-rose-500 to-red-500 hover:brightness-110 px-5 py-2.5 font-mono text-xs font-bold text-white cursor-pointer"
                    >
                      <Save className="w-4 h-4" /> SEAL CONFIDENTIAL SOLUTION
                    </button>
                  </div>
                </form>
              )}

              {/* TAB 6: AUTOMATED CASE VALIDATION SUITE */}
              {tab === 'validate' && (
                <div className="cyber-dock-glass rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-mono text-xs uppercase tracking-wider text-amber-300 font-semibold">
                        AUTOMATED PRE-PUBLISH VALIDATION ENGINE
                      </div>
                      <p className="text-xs text-sky-100/80 mt-0.5">
                        Verifies structural integrity, anti-spoiler guardrails, private storage
                        asset existence, hidden clue reachability, and server scoring rubrics.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleRunValidation}
                      className="cyber-dock-pill inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-amber-300 to-yellow-400 hover:brightness-110 text-slate-950 font-mono text-xs font-bold px-4 py-2 cursor-pointer"
                    >
                      <FlaskConical className="w-4 h-4" /> RUN VALIDATION SUITE
                    </button>
                  </div>

                  {validationReport && (
                    <div className="space-y-3">
                      <div
                        className={`rounded-xl border p-4 font-mono text-xs flex flex-wrap items-center justify-between gap-2 ${
                          validationReport.validForPublish
                            ? 'border-emerald-400/55 bg-emerald-500/15 text-emerald-100'
                            : 'border-rose-400/65 bg-rose-500/20 text-rose-100'
                        }`}
                      >
                        <span className="font-bold">
                          {validationReport.validForPublish
                            ? 'READY FOR PUBLICATION — ALL MANDATORY CHECKS PASSED'
                            : `PUBLICATION BLOCKED — ${validationReport.failures} FAILURE(S)`}
                        </span>
                        <span>
                          PASS: {validationReport.passed} · WARN: {validationReport.warnings} · FAIL:{' '}
                          {validationReport.failures}
                        </span>
                      </div>

                      <div className="grid md:grid-cols-2 gap-2.5">
                        {validationReport.checks.map((chk) => (
                          <div
                            key={chk.id}
                            className={`rounded-xl border p-3.5 text-xs ${
                              chk.status === 'pass'
                                ? 'border-emerald-400/35 bg-emerald-950/30'
                                : chk.status === 'warn'
                                  ? 'border-amber-400/45 bg-amber-950/30'
                                  : 'border-rose-400/55 bg-rose-950/35'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                              <span className="font-semibold text-white flex items-center gap-1.5">
                                {chk.status === 'pass' ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300" />
                                ) : chk.status === 'warn' ? (
                                  <AlertTriangle className="w-3.5 h-3.5 text-amber-300" />
                                ) : (
                                  <XCircle className="w-3.5 h-3.5 text-rose-300" />
                                )}
                                {chk.title}
                              </span>
                              <span className="text-[10px] uppercase text-sky-200/70">
                                {chk.category}
                              </span>
                            </div>
                            <p className="text-[11px] text-sky-100/80 mt-1 leading-snug">
                              {chk.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Create New Case Modal (Neon Cyber Dock Case Studio) */}
      {creatingOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateCase}
            className="cyber-dock-glass max-w-2xl w-full rounded-2xl p-6 space-y-4 text-xs shadow-2xl my-auto border-cyan-300/50"
          >
            <div className="flex items-center justify-between gap-2 border-b border-sky-300/20 pb-3">
              <div>
                <div className="font-mono text-xs uppercase tracking-[0.18em] text-cyan-200 font-semibold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-cyan-300" />
                  ADD NEW MURDER MYSTERY CASE (SUPABASE CLOUD SYNCED)
                </div>
                <p className="text-[11px] text-sky-100/80 mt-0.5">
                  Persists case metadata &amp; initial private files directly into Supabase Cloud
                  Storage (<span className="font-mono text-amber-300">casefiles-private</span>).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCreatingOpen(false)}
                className="rounded-lg border border-slate-500/40 p-1 text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">CASE TITLE *</label>
                <input
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. The Glasshouse Observatory Murder"
                  className="cyber-input w-full rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">CASE CODE</label>
                <input
                  value={newCaseNum}
                  onChange={(e) => setNewCaseNum(e.target.value)}
                  placeholder="CF-2026-109"
                  className="cyber-input w-full rounded-lg px-3 py-2 font-mono"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">CLASSIFICATION</label>
                <input
                  value={newClassification}
                  onChange={(e) => setNewClassification(e.target.value)}
                  placeholder="RESTRICTED — HOMICIDE DIVISION"
                  className="cyber-input w-full rounded-lg px-3 py-2 font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">SUBTITLE</label>
                <input
                  value={newSubtitle}
                  onChange={(e) => setNewSubtitle(e.target.value)}
                  placeholder="e.g. Locked-Dome Sabotage During the Winter Solstice Eclipse"
                  className="cyber-input w-full rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">VICTIM NAME</label>
                <input
                  value={newVictim}
                  onChange={(e) => setNewVictim(e.target.value)}
                  placeholder="Prof. Adrian Bell"
                  className="cyber-input w-full rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">INCIDENT LOCATION</label>
                <input
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  placeholder="North Ridge Observatory"
                  className="cyber-input w-full rounded-lg px-3 py-2"
                />
              </div>

              <div className="grid grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label className="block font-mono text-[10px] text-sky-200/80 mb-1">DIFFICULTY</label>
                  <select
                    value={newDifficulty}
                    onChange={(e) =>
                      setNewDifficulty(e.target.value as 'standard' | 'advanced' | 'expert')
                    }
                    className="cyber-input w-full rounded-lg px-2.5 py-2 font-mono"
                  >
                    <option value="standard">STANDARD</option>
                    <option value="advanced">ADVANCED</option>
                    <option value="expert">EXPERT</option>
                  </select>
                </div>
                <div>
                  <label className="block font-mono text-[10px] text-sky-200/80 mb-1">PRICE (USD)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newPriceUsd}
                    onChange={(e) => setNewPriceUsd(e.target.value)}
                    className="cyber-input w-full rounded-lg px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-mono text-[10px] text-sky-200/80 mb-1">WINDOW (HRS)</label>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={newDurationHours}
                    onChange={(e) => setNewDurationHours(Number(e.target.value))}
                    className="cyber-input w-full rounded-lg px-2.5 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">INCIDENT DATE / TIME</label>
                <input
                  value={newIncidentDate}
                  onChange={(e) => setNewIncidentDate(e.target.value)}
                  placeholder="2026-12-21 22:45 UTC"
                  className="cyber-input w-full rounded-lg px-3 py-2 font-mono"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block font-mono text-[10px] text-sky-200/80 mb-1">
                  PUBLIC COMMERCIAL SUMMARY (SPOILER-FREE)
                </label>
                <textarea
                  rows={2}
                  value={newSummary}
                  onChange={(e) => setNewSummary(e.target.value)}
                  placeholder="Concise hook displayed in the Case Catalog and SEO product page..."
                  className="cyber-input w-full rounded-lg px-3 py-2"
                />
              </div>

              <div className="sm:col-span-2 cyber-dropzone rounded-xl p-3.5 space-y-1.5">
                <label className="block font-mono text-[10px] text-cyan-200 uppercase font-semibold">
                  INITIAL EVIDENCE FILES FOR SUPABASE PRIVATE STORAGE (OPTIONAL)
                </label>
                <input
                  type="file"
                  multiple
                  onChange={(e) => setNewInitialFiles(Array.from(e.target.files ?? []))}
                  className="w-full text-[11px] font-mono text-sky-100"
                />
                {newInitialFiles.length > 0 && (
                  <div className="font-mono text-[10px] text-emerald-300">
                    {newInitialFiles.length} file(s) queued for private Supabase Storage upload.
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-sky-300/20">
              <button
                type="button"
                onClick={() => setCreatingOpen(false)}
                className="rounded-lg border border-slate-500/50 bg-slate-800/70 px-4 py-2 font-mono text-xs text-slate-200 hover:text-white cursor-pointer"
              >
                CANCEL
              </button>
              <button
                type="submit"
                disabled={busy}
                className="cyber-dock-pill rounded-lg bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-50 px-5 py-2 font-mono text-xs font-bold text-slate-950 cursor-pointer"
              >
                {busy ? 'CREATING & SYNCING TO SUPABASE...' : 'CREATE CASE & SYNC TO SUPABASE'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
