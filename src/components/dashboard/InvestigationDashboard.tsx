'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Search,
  Columns2,
  Clock,
  Settings,
  Menu,
  X,
  PanelRightOpen,
  ArrowLeft,
  Save,
  CheckCircle2,
  FileText,
  Map,
  Users,
  MessageSquareQuote,
  Mic,
  FolderOpen,
  Video,
  Headphones,
  Package,
  FlaskConical,
  Cpu,
  Network,
  CalendarClock,
  BookOpen,
  Gavel,
  LayoutDashboard,
  Play,
  Lock,
  Bookmark,
  Sparkles,
  ShieldAlert,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import {
  formatDurationHms,
  type ClientEvidence,
  type ClientSubmission,
  type ClientSuspect,
  type ClientUser,
  type DashboardPayload,
  type RenewalLockoutInfo,
} from '@/lib/client-types';
import {
  NAV_SECTIONS,
  type AccusationDraft,
  type BoardState,
  type EvidenceAnnotation,
  type NavSectionId,
  type NotebookEntry,
  type SuspectPlayerNote,
  type TimelineState,
} from '@/lib/types';
import type { ServerTimerSnapshot } from '@/lib/engine/timer';
import CaseOverviewView from './CaseOverviewView';
import CaseRenewalPortal from './CaseRenewalPortal';
import RightSuspectPanel from './RightSuspectPanel';
import EvidenceArchiveView from '@/components/viewer/EvidenceArchiveView';
import EvidenceCompareModal from '@/components/viewer/EvidenceCompareModal';
import SuspectDatabaseView from '@/components/tools/SuspectDatabaseView';
import DetectiveBoardView from '@/components/tools/DetectiveBoardView';
import TimelineReconstructionView from '@/components/tools/TimelineReconstructionView';
import InvestigatorNotebookView from '@/components/tools/InvestigatorNotebookView';
import FinalAccusationView from '@/components/tools/FinalAccusationView';

const NAV_ICONS: Record<NavSectionId, React.ComponentType<{ className?: string }>> = {
  case_overview: LayoutDashboard,
  original_case_files: FileText,
  crime_scene: Map,
  suspect_database: Users,
  witness_statements: MessageSquareQuote,
  interrogation_records: Mic,
  documents: FolderOpen,
  cctv_archive: Video,
  audio_archive: Headphones,
  physical_evidence: Package,
  forensic_reports: FlaskConical,
  digital_forensics: Cpu,
  detective_board: Network,
  timeline_reconstruction: CalendarClock,
  investigator_notebook: BookOpen,
  final_accusation: Gavel,
};

export default function InvestigationDashboard({
  caseId,
  user,
}: {
  caseId: string;
  user: ClientUser;
}) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [requiresPurchase, setRequiresPurchase] = useState(false);
  const [renewalLockout, setRenewalLockout] = useState<RenewalLockoutInfo | null>(null);

  const [activeNav, setActiveNav] = useState<NavSectionId>('case_overview');
  const [selectedEvidenceId, setSelectedEvidenceId] = useState<string | null>(null);
  const [selectedSuspectId, setSelectedSuspectId] = useState<string | null>(null);

  // Responsive panels & modals
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [rightPanelOpen, setRightPanelOpen] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [globalQuery, setGlobalQuery] = useState('');
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareLeftId, setCompareLeftId] = useState('');
  const [compareRightId, setCompareRightId] = useState('');

  // Server-authoritative timer display state (anchored to serverNow offset!)
  const serverClockOffsetRef = useRef<number>(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(14400);
  const [startingClock, setStartingClock] = useState(false);
  const [startClockError, setStartClockError] = useState('');
  const disclaimerStorageKey = `pxf_disclaimer_accepted:${user.id}:${caseId}`;
  const [disclaimerAcceptedLocal, setDisclaimerAcceptedLocal] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(`pxf_disclaimer_accepted:${user.id}:${caseId}`) === '1';
    } catch {
      return false;
    }
  });
  const autoStartRequestedRef = useRef<boolean>(false);

  const markDisclaimerAccepted = useCallback(() => {
    setDisclaimerAcceptedLocal(true);
    try {
      window.localStorage.setItem(disclaimerStorageKey, '1');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }, [disclaimerStorageKey]);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(disclaimerStorageKey) === '1') {
        setDisclaimerAcceptedLocal(true);
      }
    } catch {
      // ignore
    }
  }, [disclaimerStorageKey]);

  // Auto-save indicator
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved'>('saved');
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPayloadRef = useRef<DashboardPayload | null>(null);
  const expirySyncedRef = useRef<boolean>(false);

  // Live Cyber Dock Action Toast
  const [toast, setToast] = useState<{
    message: string;
    tone: 'cyan' | 'emerald' | 'amber' | 'rose';
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (
      message: string,
      tone: 'cyan' | 'emerald' | 'amber' | 'rose' = 'cyan',
      action?: { label: string; onAction: () => void },
    ) => {
      setToast({
        message,
        tone,
        actionLabel: action?.label,
        onAction: action?.onAction,
      });
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      toastTimeoutRef.current = setTimeout(() => setToast(null), 3800);
    },
    [],
  );

  useEffect(() => {
    return () => {
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    latestPayloadRef.current = data;
  }, [data]);

  const syncServerClock = useCallback((timer: ServerTimerSnapshot) => {
    const serverMs = new Date(timer.serverNow).getTime();
    serverClockOffsetRef.current = serverMs - Date.now();
    setRemainingSeconds(timer.remainingSeconds);
    if (timer.status === 'active' && timer.remainingSeconds > 0) {
      expirySyncedRef.current = false;
    }
  }, []);

  const triggerRenewalLockout = useCallback((info: RenewalLockoutInfo) => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    setSearchOpen(false);
    setCompareOpen(false);
    setData(null);
    setLoadError('');
    setRequiresPurchase(false);
    setRenewalLockout(info);
  }, []);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    setRequiresPurchase(false);
    setRenewalLockout(null);
    try {
      const res = await fetch(`/api/cases/${caseId}/dashboard?_t=${Date.now()}`, {
        cache: 'no-store',
      });
      const body = await res.json();
      if (!res.ok) {
        if (res.status === 403 && body.requiresRenewal && body.renewalInfo) {
          triggerRenewalLockout(body.renewalInfo as RenewalLockoutInfo);
          return;
        }
        setLoadError(body.error || 'Unable to load case file.');
        if (body.requiresEntitlement) setRequiresPurchase(true);
        return;
      }
      syncServerClock(body.timer);
      if (body.disclaimerAccepted || body.timer?.status !== 'not_started') {
        markDisclaimerAccepted();
      }
      setData(body as DashboardPayload);
      if (body.evidence?.length >= 2) {
        setCompareLeftId((prev) => prev || body.evidence[0].id);
        setCompareRightId((prev) => prev || body.evidence[1].id);
      }
    } catch {
      setLoadError('Network error connecting to intelligence server.');
    } finally {
      setLoading(false);
    }
  }, [caseId, syncServerClock, triggerRenewalLockout, markDisclaimerAccepted]);

  useEffect(() => {
    void fetchDashboard();
  }, [fetchDashboard]);

  // Live 1-second tick derived strictly from server deadline & offset (tamper-proof)
  useEffect(() => {
    if (!data?.timer) return;
    if (data.timer.status !== 'active' || !data.timer.deadlineAt) {
      setRemainingSeconds(data.timer.remainingSeconds);
      return;
    }

    const deadlineMs = new Date(data.timer.deadlineAt).getTime();
    if (!Number.isFinite(deadlineMs)) {
      setRemainingSeconds(data.timer.remainingSeconds);
      return;
    }
    const tick = () => {
      const estimatedServerNow = Date.now() + serverClockOffsetRef.current;
      const secs = Math.max(0, Math.floor((deadlineMs - estimatedServerNow) / 1000));
      setRemainingSeconds(secs);
      if (secs === 0 && !expirySyncedRef.current) {
        expirySyncedRef.current = true;
        void fetchDashboard();
      }
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [data?.timer, fetchDashboard]);

  // Ctrl+K Global Search & Escape Modal Close shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (latestPayloadRef.current?.timer.status === 'not_started') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setCompareOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const persistWorkspacePayload = useCallback(async (): Promise<boolean> => {
    const snap = latestPayloadRef.current;
    if (!snap) return false;
    setSaveStatus('saving');
    try {
      const res = await fetch(`/api/cases/${caseId}/workspace`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          boardState: snap.workspace.boardState,
          timelineState: snap.workspace.timelineState,
          notebookEntries: snap.workspace.notebookEntries,
          suspectNotes: snap.workspace.suspectNotes,
          evidenceAnnotations: snap.workspace.evidenceAnnotations,
          accusationDraft: snap.workspace.accusationDraft,
          viewedEvidenceIds: snap.session.viewedEvidenceIds,
          bookmarkedEvidenceIds: snap.session.bookmarkedEvidenceIds,
        }),
      });
      if (res.ok) {
        setSaveStatus('saved');
        return true;
      }
      if (res.status === 403) {
        const body = await res.json().catch(() => ({}));
        if (body.requiresRenewal && body.renewalInfo) {
          triggerRenewalLockout(body.renewalInfo as RenewalLockoutInfo);
          return false;
        }
      }
      setSaveStatus('idle');
      return false;
    } catch {
      setSaveStatus('idle');
      return false;
    }
  }, [caseId, triggerRenewalLockout]);

  // Debounced auto-save to PostgreSQL
  const scheduleWorkspaceSave = useCallback(() => {
    setSaveStatus('saving');
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      void persistWorkspacePayload();
    }, 600);
  }, [persistWorkspacePayload]);

  const handleManualSync = useCallback(async () => {
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    const ok = await persistWorkspacePayload();
    showToast(
      ok ? 'Workspace progress synced to database.' : 'Unable to sync right now — will retry.',
      ok ? 'emerald' : 'rose',
    );
  }, [persistWorkspacePayload, showToast]);

  const handleStartInvestigation = useCallback(async () => {
    setStartingClock(true);
    setStartClockError('');
    try {
      const res = await fetch(`/api/cases/${caseId}/session/start`, { method: 'POST' });
      const body = await res.json();
      if (res.ok && body.timer) {
        markDisclaimerAccepted();
        syncServerClock(body.timer);
        setData((prev) =>
          prev ? { ...prev, timer: body.timer, disclaimerAccepted: true } : prev,
        );
        showToast('Server investigation timer is active.', 'emerald');
      } else if (res.status === 403 && body.requiresRenewal && body.renewalInfo) {
        triggerRenewalLockout(body.renewalInfo as RenewalLockoutInfo);
      } else {
        const errMsg = body.error || 'Could not start investigation clock.';
        setStartClockError(errMsg);
        showToast(errMsg, 'rose');
      }
    } catch {
      const errMsg = 'Network error starting server clock. Please try again.';
      setStartClockError(errMsg);
      showToast(errMsg, 'rose');
    } finally {
      setStartingClock(false);
    }
  }, [caseId, markDisclaimerAccepted, syncServerClock, showToast, triggerRenewalLockout]);

  // Once disclaimer has been accepted for this case, never prompt again — auto-start
  // immediately if a renewed session begins at `not_started`.
  useEffect(() => {
    if (!data) return;
    const alreadyAccepted = Boolean(data.disclaimerAccepted || disclaimerAcceptedLocal);
    if (
      data.timer.status === 'not_started' &&
      alreadyAccepted &&
      !startingClock &&
      !autoStartRequestedRef.current
    ) {
      autoStartRequestedRef.current = true;
      void handleStartInvestigation();
    } else if (data.timer.status !== 'not_started') {
      autoStartRequestedRef.current = false;
    }
  }, [data, disclaimerAcceptedLocal, startingClock, handleStartInvestigation]);

  const markEvidenceViewed = useCallback(
    (evidenceId: string) => {
      setData((prev) => {
        if (!prev) return prev;
        if (prev.session.viewedEvidenceIds.includes(evidenceId)) return prev;
        return {
          ...prev,
          session: {
            ...prev.session,
            viewedEvidenceIds: [...prev.session.viewedEvidenceIds, evidenceId],
          },
        };
      });
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const openEvidenceById = useCallback(
    (evidenceId: string) => {
      const ev = data?.evidence.find((e) => e.id === evidenceId);
      if (!ev) return;
      setSelectedEvidenceId(ev.id);
      setActiveNav(ev.section);
      markEvidenceViewed(ev.id);
      setSearchOpen(false);
    },
    [data?.evidence, markEvidenceViewed],
  );

  const openEvidenceByCode = useCallback(
    (code: string) => {
      const ev = data?.evidence.find(
        (e) => e.evidenceCode.toLowerCase() === code.toLowerCase(),
      );
      if (ev) openEvidenceById(ev.id);
    },
    [data?.evidence, openEvidenceById],
  );

  const openSuspectById = useCallback((suspectId: string) => {
    setSelectedSuspectId(suspectId);
    setActiveNav('suspect_database');
    setSearchOpen(false);
  }, []);

  const openSuspectByCode = useCallback(
    (code: string) => {
      const sus = data?.suspects.find(
        (s) => s.suspectCode.toLowerCase() === code.toLowerCase(),
      );
      if (sus) openSuspectById(sus.id);
    },
    [data?.suspects, openSuspectById],
  );

  const toggleBookmark = useCallback(
    (evidenceId: string) => {
      const current = latestPayloadRef.current;
      const ev = current?.evidence.find((e) => e.id === evidenceId);
      const alreadySaved = current?.session.bookmarkedEvidenceIds.includes(evidenceId) ?? false;
      setData((prev) => {
        if (!prev) return prev;
        const exists = prev.session.bookmarkedEvidenceIds.includes(evidenceId);
        return {
          ...prev,
          session: {
            ...prev.session,
            bookmarkedEvidenceIds: exists
              ? prev.session.bookmarkedEvidenceIds.filter((id) => id !== evidenceId)
              : [...prev.session.bookmarkedEvidenceIds, evidenceId],
          },
        };
      });
      scheduleWorkspaceSave();
      if (ev) {
        showToast(
          alreadySaved
            ? `Removed ${ev.evidenceCode} from bookmarks.`
            : `Bookmarked ${ev.evidenceCode} for quick reference.`,
          alreadySaved ? 'cyan' : 'amber',
        );
      }
    },
    [scheduleWorkspaceSave, showToast],
  );

  const updateAnnotation = useCallback(
    (evidenceId: string, annotation: EvidenceAnnotation) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          workspace: {
            ...prev.workspace,
            evidenceAnnotations: {
              ...prev.workspace.evidenceAnnotations,
              [evidenceId]: annotation,
            },
          },
        };
      });
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const updateSuspectNote = useCallback(
    (suspectId: string, note: SuspectPlayerNote) => {
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          workspace: {
            ...prev.workspace,
            suspectNotes: {
              ...prev.workspace.suspectNotes,
              [suspectId]: note,
            },
          },
        };
      });
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const updateBoard = useCallback(
    (boardState: BoardState) => {
      setData((prev) =>
        prev ? { ...prev, workspace: { ...prev.workspace, boardState } } : prev,
      );
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const updateTimeline = useCallback(
    (timelineState: TimelineState) => {
      setData((prev) =>
        prev ? { ...prev, workspace: { ...prev.workspace, timelineState } } : prev,
      );
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const updateNotebook = useCallback(
    (notebookEntries: NotebookEntry[]) => {
      setData((prev) =>
        prev ? { ...prev, workspace: { ...prev.workspace, notebookEntries } } : prev,
      );
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const updateAccusationDraft = useCallback(
    (accusationDraft: AccusationDraft) => {
      setData((prev) =>
        prev ? { ...prev, workspace: { ...prev.workspace, accusationDraft } } : prev,
      );
      scheduleWorkspaceSave();
    },
    [scheduleWorkspaceSave],
  );

  const pinEvidenceToBoard = useCallback(
    (ev: ClientEvidence) => {
      const alreadyOnBoard =
        latestPayloadRef.current?.workspace.boardState.nodes.some((n) => n.refId === ev.id) ??
        false;
      if (alreadyOnBoard) {
        showToast(`${ev.evidenceCode} is already pinned on your Detective Board.`, 'amber', {
          label: 'VIEW BOARD →',
          onAction: () => setActiveNav('detective_board'),
        });
        return;
      }
      setData((prev) => {
        if (!prev) return prev;
        if (prev.workspace.boardState.nodes.some((n) => n.refId === ev.id)) return prev;
        const count = prev.workspace.boardState.nodes.length;
        const node = {
          id: `bn-${Date.now().toString(36)}`,
          type: 'evidence' as const,
          refId: ev.id,
          code: ev.evidenceCode,
          title: ev.title,
          subtitle: ev.viewerType.toUpperCase(),
          x: 42 + (count % 4) * 240,
          y: 42 + Math.floor(count / 4) * 150,
          color: ev.isHiddenClue ? ('emerald' as const) : ('cyan' as const),
        };
        return {
          ...prev,
          workspace: {
            ...prev.workspace,
            boardState: {
              ...prev.workspace.boardState,
              nodes: [...prev.workspace.boardState.nodes, node],
            },
          },
        };
      });
      scheduleWorkspaceSave();
      showToast(`Pinned ${ev.evidenceCode} to your Detective Board.`, 'cyan', {
        label: 'VIEW BOARD →',
        onAction: () => setActiveNav('detective_board'),
      });
    },
    [scheduleWorkspaceSave, showToast],
  );

  const pinSuspectToBoard = useCallback(
    (sus: ClientSuspect) => {
      const alreadyOnBoard =
        latestPayloadRef.current?.workspace.boardState.nodes.some((n) => n.refId === sus.id) ??
        false;
      if (alreadyOnBoard) {
        showToast(`${sus.suspectCode} ${sus.fullName} is already on your Detective Board.`, 'amber', {
          label: 'VIEW BOARD →',
          onAction: () => setActiveNav('detective_board'),
        });
        return;
      }
      setData((prev) => {
        if (!prev) return prev;
        if (prev.workspace.boardState.nodes.some((n) => n.refId === sus.id)) return prev;
        const count = prev.workspace.boardState.nodes.length;
        const node = {
          id: `bn-${Date.now().toString(36)}`,
          type: 'suspect' as const,
          refId: sus.id,
          code: sus.suspectCode,
          title: sus.fullName,
          subtitle: sus.occupation,
          x: 42 + (count % 4) * 240,
          y: 42 + Math.floor(count / 4) * 150,
          color: 'red' as const,
        };
        return {
          ...prev,
          workspace: {
            ...prev.workspace,
            boardState: {
              ...prev.workspace.boardState,
              nodes: [...prev.workspace.boardState.nodes, node],
            },
          },
        };
      });
      scheduleWorkspaceSave();
      showToast(`Pinned ${sus.suspectCode} ${sus.fullName} to Detective Board.`, 'cyan', {
        label: 'VIEW BOARD →',
        onAction: () => setActiveNav('detective_board'),
      });
    },
    [scheduleWorkspaceSave, showToast],
  );

  const handleUnlockEvidence = useCallback(
    async (evidenceId: string, passcode?: string) => {
      const res = await fetch(`/api/cases/${caseId}/evidence/${evidenceId}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const body = await res.json();
      if (!res.ok) {
        if (res.status === 403 && body.requiresRenewal && body.renewalInfo) {
          triggerRenewalLockout(body.renewalInfo as RenewalLockoutInfo);
          return { ok: false, error: body.error || 'Case locked. Renewal required.' };
        }
        return { ok: false, error: body.error || 'Decryption failed.' };
      }
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          session: {
            ...prev.session,
            unlockedEvidenceIds: Array.from(
              new Set([...prev.session.unlockedEvidenceIds, evidenceId]),
            ),
          },
          evidence: prev.evidence.map((e) => (e.id === evidenceId ? body.evidence : e)),
        };
      });
      showToast(
        `Vault ${body.evidence?.evidenceCode ?? ''} decrypted & unlocked!`,
        'emerald',
      );
      return { ok: true };
    },
    [caseId, showToast, triggerRenewalLockout],
  );

  const handleSubmissionComplete = useCallback(
    (submission: ClientSubmission, updatedTimer: ServerTimerSnapshot) => {
      syncServerClock(updatedTimer);
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          timer: updatedTimer,
          submissions: [submission, ...prev.submissions],
        };
      });
    },
    [syncServerClock],
  );

  // Global search results across evidence, suspects, and notebook
  const searchResults = useMemo(() => {
    if (!data || !globalQuery.trim()) return { evidence: [], suspects: [], notes: [] };
    const q = globalQuery.toLowerCase();
    return {
      evidence: data.evidence.filter((e) => {
        const hay = `${e.evidenceCode} ${e.title} ${e.summary} ${e.tags.join(' ')} ${JSON.stringify(
          e.structuredContent ?? {},
        )}`.toLowerCase();
        return hay.includes(q);
      }),
      suspects: data.suspects.filter((s) =>
        `${s.suspectCode} ${s.fullName} ${s.occupation} ${s.alibiSummary} ${s.motiveSummary}`
          .toLowerCase()
          .includes(q),
      ),
      notes: data.workspace.notebookEntries.filter((n) =>
        `${n.title} ${n.content}`.toLowerCase().includes(q),
      ),
    };
  }, [data, globalQuery]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="cyber-dock-glass rounded-2xl px-8 py-6 font-mono text-xs tracking-[0.22em] text-cyan-200">
          LOADING ENCRYPTED CASE DOSSIER...
        </div>
      </div>
    );
  }

  if (renewalLockout) {
    return (
      <CaseRenewalPortal
        info={renewalLockout}
        onRenewed={async () => {
          setRenewalLockout(null);
          await fetchDashboard();
        }}
      />
    );
  }

  if (loadError || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full cyber-dock-glass-crimson rounded-2xl p-6 text-center space-y-4">
          <Lock className="w-8 h-8 text-rose-300 mx-auto" />
          <div className="font-mono text-xs uppercase tracking-[0.2em] text-rose-100">
            {requiresPurchase ? 'ENTITLEMENT REQUIRED' : 'CASE ACCESS BLOCKED'}
          </div>
          <p className="text-sm text-slate-200">{loadError || 'Unable to access this case.'}</p>
          <Link
            href="/"
            className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 px-4 py-2 font-mono text-xs font-bold text-slate-950"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> RETURN TO CASE DIRECTORY
          </Link>
        </div>
      </div>
    );
  }

  // Group 16 navigation sections for left sidebar
  const navGroups = Array.from(new Set(NAV_SECTIONS.map((n) => n.group)));
  const activeNavMeta = NAV_SECTIONS.find((n) => n.id === activeNav);

  const timerUrgent = data.timer.status === 'active' && remainingSeconds <= 600;
  const timerWarn = data.timer.status === 'active' && remainingSeconds <= 1800 && !timerUrgent;
  const disclaimerAlreadyAccepted = Boolean(data.disclaimerAccepted || disclaimerAcceptedLocal);
  const showTimerDisclaimer = data.timer.status === 'not_started' && !disclaimerAlreadyAccepted;

  return (
    <div className="h-screen flex flex-col text-[#f1f5f9] overflow-hidden">
      {/* 1. UNIFIED NEON LIGHTER CYBER DOCK TOP BAR */}
      <header className="cyber-dock-header h-14 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            className="lg:hidden rounded-lg border border-sky-400/35 bg-slate-800/70 p-1.5 text-sky-100 cursor-pointer"
            aria-label="Toggle Navigation Sidebar"
          >
            {mobileNavOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>

          <Link
            href="/"
            className="flex items-center gap-2 hover:opacity-90 transition shrink-0"
            title="Return to PROJECT X FILES — CLASSIFIED Case Directory"
          >
            <span className="sm:hidden">
              <BrandLogo variant="mark" size="sm" className="cyborg-logo-glow" />
            </span>
            <span className="hidden sm:inline-flex">
              <BrandLogo variant="wordmark" size="sm" className="cyborg-logo-glow" />
            </span>
          </Link>

          <span className="hidden md:inline text-sky-400/40">/</span>

          <div className="min-w-0 hidden md:block">
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100">
                {data.case.caseNumber}
              </span>
              <span className="text-xs font-semibold text-white truncate max-w-[230px] xl:max-w-[340px]">
                {data.case.title}
              </span>
            </div>
          </div>
        </div>

        {/* Center/Right Utilities + Persistent 4-Hour Server Timer */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="cyber-dock-pill inline-flex items-center gap-2 rounded-lg border border-sky-400/35 bg-slate-800/70 hover:border-cyan-300 px-2.5 py-1.5 font-mono text-[11px] text-sky-100 hover:text-white cursor-pointer"
          >
            <Search className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden sm:inline">SEARCH ARCHIVE</span>
            <kbd className="hidden xl:inline text-[9px] px-1.5 py-0.5 rounded bg-slate-950/75 border border-sky-400/30 text-cyan-200">
              Ctrl K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setCompareOpen(true)}
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-slate-800/70 hover:border-cyan-300 px-2.5 py-1.5 font-mono text-[11px] text-sky-100 cursor-pointer"
            title="Compare Two Exhibits Side-by-Side"
          >
            <Columns2 className="w-3.5 h-3.5 text-cyan-300" />
            <span className="hidden xl:inline">COMPARE</span>
          </button>

          {/* Auto-Save Status Pill (Click to Force Sync) */}
          <button
            type="button"
            onClick={handleManualSync}
            title="Click to sync investigation progress immediately"
            className="hidden md:flex items-center gap-1.5 font-mono text-[10px] text-sky-200/85 hover:text-white rounded-lg border border-transparent hover:border-sky-400/35 hover:bg-slate-800/65 px-2.5 py-1 transition cursor-pointer"
          >
            {saveStatus === 'saving' ? (
              <>
                <Save className="w-3 h-3 text-amber-300 animate-pulse" />
                <span>SYNCING</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-3 h-3 text-emerald-300" />
                <span>SAVED</span>
              </>
            )}
          </button>

          {/* 5. PERSISTENT FOUR-HOUR SERVER-AUTHORITATIVE TIMER */}
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-1 font-mono ${
              timerUrgent
                ? 'border-rose-400/80 bg-rose-500/25 text-rose-100 animate-pulse shadow-[0_0_16px_-4px_rgba(244,63,94,0.65)]'
                : timerWarn
                  ? 'border-amber-300/70 bg-amber-500/20 text-amber-100'
                  : data.timer.status === 'active'
                    ? 'border-cyan-300/50 bg-cyan-500/15 text-white'
                    : data.timer.status === 'submitted'
                      ? 'border-emerald-300/60 bg-emerald-500/20 text-emerald-100'
                      : 'border-sky-400/40 bg-slate-800/75 text-cyan-200'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0 text-cyan-300" />
            <div className="leading-none">
              <div className="text-[8px] uppercase tracking-wider opacity-85">
                {data.timer.status === 'not_started'
                  ? 'STANDBY'
                  : data.timer.status === 'submitted'
                    ? 'CLOSED'
                    : data.timer.status === 'expired'
                      ? 'EXPIRED'
                      : 'TIME LEFT'}
              </div>
              <div className="text-xs font-bold tracking-wider">
                {formatDurationHms(remainingSeconds)}
              </div>
            </div>
            {data.timer.status === 'not_started' && (
              <button
                type="button"
                disabled={startingClock}
                onClick={handleStartInvestigation}
                className="ml-1 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 hover:brightness-110 px-2.5 py-1 text-[10px] font-bold text-slate-950 inline-flex items-center gap-1 cursor-pointer"
                title="Explicitly Start Server Investigation Timer"
              >
                <Play className="w-2.5 h-2.5 fill-current" /> START
              </button>
            )}
          </div>

          {user.role === 'admin' && (
            <Link
              href="/admin"
              className="cyber-dock-pill hidden sm:inline-flex items-center gap-1 rounded-lg border border-cyan-300/55 bg-gradient-to-r from-cyan-500/20 to-indigo-500/25 hover:from-cyan-400/30 hover:to-indigo-400/35 px-2.5 py-1.5 font-mono text-[10px] font-semibold text-cyan-100"
              title="Open Unified Admin Portal"
            >
              <Settings className="w-3.5 h-3.5 text-cyan-300" />
              <span className="hidden lg:inline">ADMIN</span>
            </Link>
          )}

          <button
            type="button"
            onClick={() => setRightPanelOpen((v) => !v)}
            className={`rounded-lg border p-1.5 cursor-pointer transition ${
              rightPanelOpen
                ? 'border-cyan-300/65 bg-cyan-500/20 text-cyan-100'
                : 'border-sky-400/30 bg-slate-800/70 text-slate-300 hover:text-white'
            }`}
            title="Toggle Suspect Intelligence Panel"
          >
            <PanelRightOpen className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* MAIN 3-COLUMN CYBER DOCK WORKBENCH BODY */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* 2. LEFT INVESTIGATION NAVIGATION DOCK RAIL */}
        <aside
          className={`${
            mobileNavOpen ? 'fixed inset-y-14 left-0 z-40 block w-64' : 'hidden'
          } lg:static lg:block lg:w-64 shrink-0 cyber-dock-rail border-r overflow-y-auto`}
        >
          {/* Compact Investigator Telemetry & Quick-Jump Strip */}
          {(() => {
            const totalEv = data.evidence.length;
            const reviewedEv = data.session.viewedEvidenceIds.length;
            const reviewedPct = totalEv > 0 ? Math.round((reviewedEv / totalEv) * 100) : 0;
            const lockedList = data.evidence.filter((e) => e.accessRules?.locked);
            const firstBm = data.session.bookmarkedEvidenceIds[0];
            return (
              <div className="p-3 pb-0">
                <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-2.5 space-y-2">
                  <div className="flex items-center justify-between font-mono text-[9px] text-sky-200/85">
                    <span>ARCHIVE PROGRESS</span>
                    <span className="text-cyan-200 font-bold">
                      {reviewedEv}/{totalEv} ({reviewedPct}%)
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-950/80 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 transition-all"
                      style={{ width: `${reviewedPct}%` }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 font-mono text-[9px]">
                    <button
                      type="button"
                      onClick={() => {
                        if (firstBm) openEvidenceById(firstBm);
                        else setActiveNav('original_case_files');
                        setMobileNavOpen(false);
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-300/35 bg-amber-500/12 hover:bg-amber-500/25 px-2 py-1 text-amber-100 cursor-pointer transition"
                    >
                      <Bookmark className="w-2.5 h-2.5 text-amber-300" />
                      {data.session.bookmarkedEvidenceIds.length} SAVED
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (lockedList[0]) openEvidenceById(lockedList[0].id);
                        else setActiveNav('digital_forensics');
                        setMobileNavOpen(false);
                      }}
                      className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 cursor-pointer transition ${
                        lockedList.length > 0
                          ? 'border-rose-400/45 bg-rose-500/15 hover:bg-rose-500/25 text-rose-100'
                          : 'border-emerald-400/35 bg-emerald-500/12 text-emerald-100'
                      }`}
                    >
                      <Lock className="w-2.5 h-2.5" />
                      {lockedList.length > 0 ? `${lockedList.length} SEALED` : 'UNLOCKED'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })()}

          <nav className="p-3 space-y-4">
            {navGroups.map((groupName) => (
              <div key={groupName}>
                <div className="px-2.5 mb-1.5 font-mono text-[9px] uppercase tracking-[0.2em] text-cyan-200/75 font-semibold">
                  {groupName}
                </div>
                <div className="space-y-1">
                  {NAV_SECTIONS.filter((item) => item.group === groupName).map((item) => {
                    const Icon = NAV_ICONS[item.id];
                    const isActive = activeNav === item.id;
                    const sectionEvidence = item.evidenceSection
                      ? data.evidence.filter((e) => e.section === item.evidenceSection)
                      : null;
                    const count =
                      item.id === 'suspect_database'
                        ? data.suspects.length
                        : item.id === 'detective_board'
                          ? data.workspace.boardState.nodes.length
                          : item.id === 'investigator_notebook'
                            ? data.workspace.notebookEntries.length
                            : item.id === 'timeline_reconstruction'
                              ? data.timelineEvents.length
                              : sectionEvidence?.length ?? null;
                    const hasLocked = sectionEvidence?.some((e) => e.accessRules?.locked);

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setActiveNav(item.id);
                          setMobileNavOpen(false);
                          if (sectionEvidence?.length) {
                            const currentInSec = sectionEvidence.find(
                              (e) => e.id === selectedEvidenceId,
                            );
                            const nextEv = currentInSec ?? sectionEvidence[0]!;
                            setSelectedEvidenceId(nextEv.id);
                            markEvidenceViewed(nextEv.id);
                          }
                        }}
                        className={`cyber-dock-pill w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition cursor-pointer ${
                          isActive
                            ? item.id === 'final_accusation'
                              ? 'bg-gradient-to-r from-rose-500/30 to-red-600/30 text-white border border-rose-300/70 font-semibold shadow-[0_0_16px_-4px_rgba(244,63,94,0.65)]'
                              : 'cyber-dock-pill-active font-semibold'
                            : 'text-slate-200 border border-transparent hover:bg-sky-400/12 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              isActive
                                ? item.id === 'final_accusation'
                                  ? 'text-rose-200'
                                  : 'text-cyan-300'
                                : 'text-sky-300/75'
                            }`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>

                        <span className="flex items-center gap-1 shrink-0 font-mono text-[10px]">
                          {hasLocked && <Lock className="w-2.5 h-2.5 text-rose-300" />}
                          {count !== null && (
                            <span
                              className={`px-1.5 py-0.2 rounded-full ${
                                isActive
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-900/65 text-sky-200'
                              }`}
                            >
                              {count}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        {/* 3. CENTRAL EVIDENCE & INVESTIGATION WORKSPACE */}
        <main className="flex-1 min-w-0 overflow-y-auto p-4 sm:p-5 bg-slate-950/20">
          {activeNav === 'case_overview' && (
            <CaseOverviewView
              data={data}
              remainingSeconds={remainingSeconds}
              starting={startingClock}
              onStartInvestigation={handleStartInvestigation}
              onNavigate={(sec) => {
                setActiveNav(sec);
                const navObj = NAV_SECTIONS.find((n) => n.id === sec);
                if (navObj?.evidenceSection) {
                  const first = data.evidence.find((e) => e.section === navObj.evidenceSection);
                  if (first) {
                    setSelectedEvidenceId(first.id);
                    markEvidenceViewed(first.id);
                  }
                }
              }}
              onOpenEvidence={openEvidenceById}
            />
          )}

          {activeNavMeta?.evidenceSection && (
            <EvidenceArchiveView
              sectionTitle={activeNavMeta.label}
              sectionFilter={activeNavMeta.evidenceSection}
              allEvidence={data.evidence}
              evidenceRelations={data.evidenceRelations}
              suspects={data.suspects}
              selectedEvidenceId={selectedEvidenceId}
              viewedIds={data.session.viewedEvidenceIds}
              bookmarkedIds={data.session.bookmarkedEvidenceIds}
              annotations={data.workspace.evidenceAnnotations}
              onSelectEvidence={(id) => {
                setSelectedEvidenceId(id);
                markEvidenceViewed(id);
              }}
              onToggleBookmark={toggleBookmark}
              onUpdateAnnotation={updateAnnotation}
              onPinToBoard={pinEvidenceToBoard}
              onAddToCompare={(id) => {
                setCompareLeftId(id);
                if (compareRightId === id) {
                  const alt = data.evidence.find((e) => e.id !== id);
                  if (alt) setCompareRightId(alt.id);
                }
                setCompareOpen(true);
              }}
              onSelectSuspectById={openSuspectById}
              onUnlockEvidence={handleUnlockEvidence}
            />
          )}

          {activeNav === 'suspect_database' && (
            <SuspectDatabaseView
              suspects={data.suspects}
              relationships={data.suspectRelationships}
              allEvidence={data.evidence}
              selectedSuspectId={selectedSuspectId}
              suspectNotes={data.workspace.suspectNotes}
              onSelectSuspect={setSelectedSuspectId}
              onUpdateSuspectNote={updateSuspectNote}
              onOpenEvidenceByCode={openEvidenceByCode}
              onPinSuspectToBoard={pinSuspectToBoard}
            />
          )}

          {activeNav === 'detective_board' && (
            <DetectiveBoardView
              boardState={data.workspace.boardState}
              allEvidence={data.evidence}
              suspects={data.suspects}
              onChangeBoard={updateBoard}
              onOpenEvidence={openEvidenceById}
              onOpenSuspect={openSuspectById}
            />
          )}

          {activeNav === 'timeline_reconstruction' && (
            <TimelineReconstructionView
              events={data.timelineEvents}
              timelineState={data.workspace.timelineState}
              allEvidence={data.evidence}
              suspects={data.suspects}
              onChangeTimeline={updateTimeline}
              onOpenEvidence={openEvidenceById}
            />
          )}

          {activeNav === 'investigator_notebook' && (
            <InvestigatorNotebookView
              entries={data.workspace.notebookEntries}
              allEvidence={data.evidence}
              suspects={data.suspects}
              onChangeEntries={updateNotebook}
              onOpenEvidenceByCode={openEvidenceByCode}
              onOpenSuspectByCode={openSuspectByCode}
            />
          )}

          {activeNav === 'final_accusation' && (
            <FinalAccusationView
              caseId={caseId}
              suspects={data.suspects}
              allEvidence={data.evidence}
              timelineEvents={data.timelineEvents}
              orderedTimelineIds={data.workspace.timelineState.orderedEventIds}
              bookmarkedIds={data.session.bookmarkedEvidenceIds}
              scoringWeights={data.case.scoringWeights}
              maxAttempts={data.case.maxAccusationAttempts}
              timer={data.timer}
              draft={data.workspace.accusationDraft}
              submissions={data.submissions}
              onUpdateDraft={updateAccusationDraft}
              onStartInvestigation={handleStartInvestigation}
              onSubmissionComplete={handleSubmissionComplete}
              onExitForRenewal={triggerRenewalLockout}
              onNavigateTimeline={() => setActiveNav('timeline_reconstruction')}
              lockoutExempt={Boolean(data.lockoutExempt)}
            />
          )}
        </main>

        {/* 4. RIGHT SUSPECT INTELLIGENCE PANEL */}
        {rightPanelOpen && (
          <div className="fixed inset-y-14 right-0 z-30 w-80 xl:static xl:w-76 shrink-0">
            <RightSuspectPanel
              suspects={data.suspects}
              allEvidence={data.evidence}
              suspectNotes={data.workspace.suspectNotes}
              onUpdateSuspectNote={updateSuspectNote}
              onOpenFullProfile={openSuspectById}
              onOpenEvidence={openEvidenceById}
              onCloseMobile={() => setRightPanelOpen(false)}
            />
          </div>
        )}
      </div>

      {/* GLOBAL ARCHIVE SEARCH MODAL (Ctrl+K) */}
      {searchOpen && (
        <div
          onClick={() => setSearchOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-md flex items-start justify-center pt-20 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl cyber-dock-glass rounded-2xl overflow-hidden shadow-2xl border-cyan-300/45"
          >
            <div className="border-b border-sky-400/20 px-4 py-3.5 flex items-center gap-3">
              <Search className="w-4 h-4 text-cyan-300" />
              <input
                type="text"
                autoFocus
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder="Search across evidence codes, transcripts, RFID logs, suspects, and notes..."
                className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none font-mono"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="text-slate-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[420px] overflow-y-auto p-3.5 space-y-4">
              {!globalQuery.trim() ? (
                <div className="py-8 text-center font-mono text-xs text-slate-300">
                  Type any suspect name, evidence code (e.g. EV-006), compound, timestamp, or tag.
                </div>
              ) : (
                <>
                  {searchResults.evidence.length > 0 && (
                    <div>
                      <div className="font-mono text-[10px] text-cyan-200 uppercase px-2 mb-1.5">
                        EVIDENCE EXHIBITS ({searchResults.evidence.length})
                      </div>
                      <div className="space-y-1.5">
                        {searchResults.evidence.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => openEvidenceById(ev.id)}
                            className="w-full text-left rounded-xl border border-sky-400/20 bg-slate-900/60 hover:border-cyan-300 px-3.5 py-2 cursor-pointer transition"
                          >
                            <div className="font-mono text-[10px] text-cyan-300">
                              {ev.evidenceCode} · {ev.section.replace(/_/g, ' ').toUpperCase()}
                            </div>
                            <div className="text-xs font-semibold text-white">{ev.title}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResults.suspects.length > 0 && (
                    <div>
                      <div className="font-mono text-[10px] text-amber-200 uppercase px-2 mb-1.5">
                        SUSPECTS &amp; WITNESSES ({searchResults.suspects.length})
                      </div>
                      <div className="space-y-1.5">
                        {searchResults.suspects.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => openSuspectById(s.id)}
                            className="w-full text-left rounded-xl border border-sky-400/20 bg-slate-900/60 hover:border-amber-300 px-3.5 py-2 cursor-pointer transition"
                          >
                            <div className="font-mono text-[10px] text-amber-200">
                              {s.suspectCode} · {s.occupation}
                            </div>
                            <div className="text-xs font-semibold text-white">{s.fullName}</div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResults.notes.length > 0 && (
                    <div>
                      <div className="font-mono text-[10px] text-emerald-200 uppercase px-2 mb-1.5">
                        INVESTIGATOR NOTES ({searchResults.notes.length})
                      </div>
                      <div className="space-y-1.5">
                        {searchResults.notes.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setActiveNav('investigator_notebook');
                              setSearchOpen(false);
                            }}
                            className="w-full text-left rounded-xl border border-sky-400/20 bg-slate-900/60 hover:border-emerald-300 px-3.5 py-2 cursor-pointer transition"
                          >
                            <div className="font-mono text-[10px] text-emerald-300">
                              NOTEBOOK ENTRY · {n.tags.map((t) => `#${t}`).join(' ') || 'FIELD LOG'}
                            </div>
                            <div className="text-xs font-semibold text-white">
                              {n.title || 'Untitled Note'}
                            </div>
                            {n.content && (
                              <div className="text-[11px] text-slate-300 truncate mt-0.5">
                                {n.content}
                              </div>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {searchResults.evidence.length === 0 &&
                    searchResults.suspects.length === 0 &&
                    searchResults.notes.length === 0 && (
                      <div className="py-8 text-center font-mono text-xs text-slate-300">
                        No matches found for “{globalQuery}”.
                      </div>
                    )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SIDE-BY-SIDE EVIDENCE COMPARISON MODAL */}
      <EvidenceCompareModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        allEvidence={data.evidence}
        evidenceRelations={data.evidenceRelations}
        suspects={data.suspects}
        leftId={compareLeftId}
        rightId={compareRightId}
        onChangeLeftId={setCompareLeftId}
        onChangeRightId={setCompareRightId}
        bookmarkedIds={data.session.bookmarkedEvidenceIds}
        annotations={data.workspace.evidenceAnnotations}
        onToggleBookmark={toggleBookmark}
        onUpdateAnnotation={updateAnnotation}
        onPinToBoard={pinEvidenceToBoard}
        onSelectSuspectById={openSuspectById}
        onUnlockEvidence={handleUnlockEvidence}
      />

      {/* MANDATORY CASE-ENTRY TIMER START DISCLAIMER POPUP */}
      {showTimerDisclaimer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="timer-disclaimer-heading"
          className="fixed inset-0 z-[60] bg-slate-950/82 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-xl cyber-dock-glass rounded-2xl border-cyan-300/55 overflow-hidden shadow-[0_0_50px_-10px_rgba(34,211,238,0.45)] relative">
            <div className="h-1.5 bg-gradient-to-r from-cyan-400 via-amber-300 to-rose-400" />

            <div className="p-6 sm:p-7 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-amber-200 font-semibold">
                  <ShieldAlert className="w-4 h-4 text-amber-300" />
                  PAID INVESTIGATION &amp; TIMER DISCLAIMER
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {data.lockoutExempt && (
                    <span className="font-mono text-[10px] px-2.5 py-0.5 rounded-full border border-emerald-400/55 bg-emerald-500/20 text-emerald-100">
                      TEST / ADMIN — LOCKOUT EXEMPT
                    </span>
                  )}
                  {data.isPreview && (
                    <span className="font-mono text-[10px] px-2.5 py-0.5 rounded-full border border-amber-300/50 bg-amber-500/20 text-amber-100">
                      ADMIN PREVIEW
                    </span>
                  )}
                </div>
              </div>

              <div>
                <h2
                  id="timer-disclaimer-heading"
                  className="text-xl sm:text-2xl font-semibold text-white tracking-tight"
                >
                  Your Operational Clock Starts Upon Acceptance
                </h2>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  You are about to enter classified dossier{' '}
                  <strong className="text-cyan-200 font-mono">{data.case.caseNumber}</strong> —{' '}
                  <strong className="text-white">{data.case.title}</strong>. Review all paid-game
                  rules carefully before starting your clock.
                </p>
              </div>

              {/* Countdown Duration Banner */}
              <div className="cyber-kpi rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-300/50 flex items-center justify-center">
                    <Clock className="w-5 h-5 text-cyan-300" />
                  </div>
                  <div>
                    <div className="font-mono text-[10px] uppercase tracking-wider text-sky-200/80">
                      ALLOCATED INVESTIGATION WINDOW
                    </div>
                    <div className="font-mono text-2xl font-bold text-white tracking-wider">
                      {formatDurationHms(data.timer.remainingSeconds)}
                    </div>
                  </div>
                </div>
                <span className="font-mono text-[10px] uppercase px-2.5 py-1 rounded-full border border-amber-300/50 bg-amber-500/15 text-amber-100">
                  NON-STOP SERVER CLOCK
                </span>
              </div>

              {/* Explicit Paid-Game Terms */}
              <ul className="space-y-2 text-xs text-slate-200 leading-relaxed">
                <li className="flex items-start gap-2.5 rounded-xl border border-sky-400/20 bg-slate-900/60 p-3">
                  <Clock className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Continuous Countdown (Even If Closed):</strong>{' '}
                    Once you accept, the server timer starts immediately and{' '}
                    <strong className="text-amber-200">
                      continues running even if you close the website, refresh, or sign out
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3">
                  <Lock className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Timeout Lockout &amp; Renewal Portal:</strong>{' '}
                    Once the timer expires (00:00:00), this case closes permanently and{' '}
                    <strong className="text-rose-200">
                      cannot be reopened without paying the case renewal fee
                    </strong>
                    .
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl border border-rose-400/35 bg-rose-500/10 p-3">
                  <Gavel className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">One-Time Final Accusation Opportunity:</strong>{' '}
                    You have <strong className="text-amber-200">one single attempt</strong> to file
                    your Final Accusation. If your guess is wrong, you are{' '}
                    <strong className="text-rose-200">
                      immediately exited from the game window
                    </strong>{' '}
                    and must pay the renewal fee to play again.
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl border border-sky-400/20 bg-slate-900/60 p-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-white">Automatic Progress Sync:</strong> Your detective
                    board, timeline, bookmarks, suspect notes, and decrypted vaults auto-save while
                    your window is active.
                    {data.lockoutExempt && (
                      <span className="block text-emerald-200 font-mono text-[10px] mt-1">
                        NOTE: Your test/admin account is excluded from timeout and wrong-guess
                        renewal lockouts.
                      </span>
                    )}
                  </span>
                </li>
              </ul>

              {startClockError && (
                <div className="rounded-xl border border-rose-400/65 bg-rose-500/20 px-3.5 py-2.5 font-mono text-xs text-rose-100">
                  {startClockError}
                </div>
              )}

              <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-sky-400/20">
                <Link
                  href="/"
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 px-4 py-2.5 font-mono text-xs text-sky-100 hover:text-white transition"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  RETURN TO DIRECTORY
                </Link>

                <button
                  type="button"
                  disabled={startingClock}
                  onClick={handleStartInvestigation}
                  className="cyber-dock-pill inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 disabled:opacity-60 px-5 py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-950 shadow-[0_0_24px_-4px_rgba(56,189,248,0.85)] transition cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  {startingClock
                    ? 'STARTING SERVER TIMER...'
                    : 'I ACCEPT — START TIMER & ENTER CASE'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* LIVE CYBER DOCK ACTION TOAST */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md animate-in fade-in slide-in-from-bottom-2">
          <div
            className={`cyber-dock-glass rounded-2xl px-4 py-3 shadow-2xl flex items-center gap-3 border ${
              toast.tone === 'emerald'
                ? 'border-emerald-400/70'
                : toast.tone === 'amber'
                  ? 'border-amber-300/70'
                  : toast.tone === 'rose'
                    ? 'border-rose-400/70'
                    : 'border-cyan-300/70'
            }`}
          >
            <Sparkles
              className={`w-4 h-4 shrink-0 ${
                toast.tone === 'emerald'
                  ? 'text-emerald-300'
                  : toast.tone === 'amber'
                    ? 'text-amber-300'
                    : toast.tone === 'rose'
                      ? 'text-rose-300'
                      : 'text-cyan-300'
              }`}
            />
            <span className="font-mono text-xs text-white leading-snug">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
                className="shrink-0 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-2.5 py-1 font-mono text-[10px] font-bold text-slate-950 cursor-pointer"
              >
                {toast.actionLabel}
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-white cursor-pointer shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
