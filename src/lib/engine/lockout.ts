import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import { getDb, schema } from '@/lib/db';
import { recordAuditLog, type AuthenticatedUser } from '@/lib/auth';
import {
  computeTimerSnapshot,
  getOrCreateInvestigationSession,
  type ServerTimerSnapshot,
} from '@/lib/engine/timer';
import { syncPlayerSessionToSupabase } from '@/lib/supabase/cloud-store';
import { writeTimerProofCookie } from '@/lib/engine/timer-cookie';

export type RenewalLockoutReason = 'timeout' | 'wrong_accusation';

export interface RenewalLockoutInfo {
  caseId: string;
  caseNumber: string;
  caseTitle: string;
  priceCents: number;
  currency: string;
  reason: RenewalLockoutReason;
  message: string;
  expiredAt: string | null;
  failedAt: string | null;
  lastScore: number | null;
  lastRank: string | null;
}

export interface CaseLockoutEvaluation {
  locked: boolean;
  exempt: boolean;
  reason: RenewalLockoutReason | null;
  message: string | null;
  renewalInfo: RenewalLockoutInfo | null;
}

const EXEMPT_TEST_USER_IDS = new Set(['usr-inv-001', 'usr-admin-001']);
const EXEMPT_TEST_EMAILS = new Set(['detective@casefiles.local', 'admin@casefiles.local']);

/**
 * Determines whether an account is exempt from paid-game timeout lockout and
 * one-time wrong-accusation renewal lockouts.
 * - Administrators & Reviewers are exempt.
 * - The seeded demo/test investigator account (`detective@casefiles.local`) is exempt.
 * - All standard registered / paid player accounts are strictly enforced.
 */
export function isLockoutExemptUser(
  user: Pick<AuthenticatedUser, 'id' | 'email' | 'role'>,
): boolean {
  if (user.role === 'admin' || user.role === 'reviewer') return true;
  if (EXEMPT_TEST_USER_IDS.has(user.id)) return true;
  if (EXEMPT_TEST_EMAILS.has(user.email.trim().toLowerCase())) return true;
  return false;
}

export function evaluateCaseLockout(params: {
  user: Pick<AuthenticatedUser, 'id' | 'email' | 'role'>;
  caseRecord: Pick<
    typeof schema.cases.$inferSelect,
    'id' | 'caseNumber' | 'title' | 'priceCents' | 'currency'
  >;
  timer: ServerTimerSnapshot;
  latestSubmission?: {
    passed: boolean;
    totalScore: number;
    rank: string;
    submittedAt: Date | string;
  } | null;
}): CaseLockoutEvaluation {
  const exempt = isLockoutExemptUser(params.user);
  if (exempt) {
    return {
      locked: false,
      exempt: true,
      reason: null,
      message: null,
      renewalInfo: null,
    };
  }

  // 1. Wrong Final Accusation Lockout (one-time opportunity failed)
  if (params.latestSubmission && !params.latestSubmission.passed) {
    const failedAt =
      params.latestSubmission.submittedAt instanceof Date
        ? params.latestSubmission.submittedAt.toISOString()
        : String(params.latestSubmission.submittedAt);
    const message =
      'Your one-time Final Accusation was incorrect. You have been exited from the investigation window and must pay the case renewal fee to attempt this case again.';
    return {
      locked: true,
      exempt: false,
      reason: 'wrong_accusation',
      message,
      renewalInfo: {
        caseId: params.caseRecord.id,
        caseNumber: params.caseRecord.caseNumber,
        caseTitle: params.caseRecord.title,
        priceCents: params.caseRecord.priceCents,
        currency: params.caseRecord.currency,
        reason: 'wrong_accusation',
        message,
        expiredAt: null,
        failedAt,
        lastScore: params.latestSubmission.totalScore,
        lastRank: params.latestSubmission.rank,
      },
    };
  }

  // 2. Timer Expiry Lockout (continuous clock reached 00:00:00 without solving)
  if (params.timer.isExpired) {
    const message =
      'Your investigation window has expired. Once the server timer runs out, this case cannot be reopened without paying the renewal fee.';
    return {
      locked: true,
      exempt: false,
      reason: 'timeout',
      message,
      renewalInfo: {
        caseId: params.caseRecord.id,
        caseNumber: params.caseRecord.caseNumber,
        caseTitle: params.caseRecord.title,
        priceCents: params.caseRecord.priceCents,
        currency: params.caseRecord.currency,
        reason: 'timeout',
        message,
        expiredAt: params.timer.deadlineAt,
        failedAt: null,
        lastScore: null,
        lastRank: null,
      },
    };
  }

  return {
    locked: false,
    exempt: false,
    reason: null,
    message: null,
    renewalInfo: null,
  };
}

export async function getLatestSessionSubmission(sessionId: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(schema.accusationSubmissions)
    .where(eq(schema.accusationSubmissions.sessionId, sessionId))
    .orderBy(desc(schema.accusationSubmissions.submittedAt))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * Convenience guard used across case gameplay endpoints (`session/start`, `workspace`,
 * `evidence/unlock`, `accusation`, and `assets/stream`) to reject locked-out sessions.
 */
export async function checkActiveSessionLockout(
  user: AuthenticatedUser,
  caseRecord: typeof schema.cases.$inferSelect,
  now: Date = new Date(),
): Promise<{
  lockout: CaseLockoutEvaluation;
  session: typeof schema.investigationSessions.$inferSelect;
  workspace: typeof schema.workspaceStates.$inferSelect;
  timer: ServerTimerSnapshot;
  latestSubmission: typeof schema.accusationSubmissions.$inferSelect | null;
}> {
  const { session, workspace } = await getOrCreateInvestigationSession(user.id, caseRecord.id);
  const timer = computeTimerSnapshot(session, caseRecord, now);
  const latestSubmission = await getLatestSessionSubmission(session.id);
  const lockout = evaluateCaseLockout({
    user,
    caseRecord,
    timer,
    latestSubmission,
  });

  return { lockout, session, workspace, timer, latestSubmission };
}

/**
 * Processes a paid Case Access Renewal after timeout or wrong final accusation.
 * Resets the user's investigation session, timer, unlocked clues, workspace, and
 * prior attempt counter while preserving immutable records in `audit_logs`.
 */
export async function renewCaseSessionAccess(params: {
  user: AuthenticatedUser;
  caseId: string;
  ipAddress?: string | null;
}): Promise<{
  ok: true;
  caseId: string;
  renewalRef: string;
  priceCents: number;
  currency: string;
  previousReason: RenewalLockoutReason | 'manual_reset';
}> {
  const db = await getDb();
  const caseRows = await db
    .select()
    .from(schema.cases)
    .where(eq(schema.cases.id, params.caseId))
    .limit(1);

  const caseRecord = caseRows[0];
  if (!caseRecord || (caseRecord.status !== 'published' && params.user.role !== 'admin')) {
    throw new Error('Published case not found for renewal.');
  }

  const now = new Date();
  const { session, workspace } = await getOrCreateInvestigationSession(params.user.id, params.caseId);
  const timer = computeTimerSnapshot(session, caseRecord, now);
  const latestSub = await getLatestSessionSubmission(session.id);
  const previousReason: RenewalLockoutReason | 'manual_reset' =
    latestSub && !latestSub.passed
      ? 'wrong_accusation'
      : timer.isExpired
        ? 'timeout'
        : 'manual_reset';

  const renewalRef = `REN-CF-${Date.now().toString(36).toUpperCase()}`;

  // Refresh active entitlement with the new renewal receipt
  const existingEnt = await db
    .select()
    .from(schema.caseEntitlements)
    .where(
      and(
        eq(schema.caseEntitlements.userId, params.user.id),
        eq(schema.caseEntitlements.caseId, params.caseId),
      ),
    )
    .limit(1);

  if (existingEnt[0]) {
    await db
      .update(schema.caseEntitlements)
      .set({
        status: 'active',
        purchaseRef: renewalRef,
        grantedAt: now,
      })
      .where(eq(schema.caseEntitlements.id, existingEnt[0].id));
  } else {
    await db.insert(schema.caseEntitlements).values({
      id: crypto.randomUUID(),
      userId: params.user.id,
      caseId: params.caseId,
      status: 'active',
      purchaseRef: renewalRef,
      grantedBy: params.user.id,
      grantedAt: now,
    });
  }

  // Clear previous attempt submissions for this session (history remains immutable in audit_logs)
  await db
    .delete(schema.accusationSubmissions)
    .where(eq(schema.accusationSubmissions.sessionId, session.id));

  // Reset investigation session so player re-enters at the Timer Disclaimer Popup with fresh 4h clock
  await db
    .update(schema.investigationSessions)
    .set({
      status: 'not_started',
      startedAt: null,
      deadlineAt: null,
      submittedAt: null,
      baseDurationSeconds: caseRecord.defaultDurationSeconds || 14400,
      totalExtensionSeconds: 0,
      unlockedEvidenceIds: [],
      viewedEvidenceIds: [],
      bookmarkedEvidenceIds: [],
      updatedAt: now,
    })
    .where(eq(schema.investigationSessions.id, session.id));

  // Reset workspace state cleanly to initial timeline ordering
  const timelineEvents = await db
    .select({ id: schema.caseTimelineEvents.id, sortOrder: schema.caseTimelineEvents.sortOrder })
    .from(schema.caseTimelineEvents)
    .where(eq(schema.caseTimelineEvents.caseId, params.caseId));
  const initialOrder = timelineEvents.sort((a, b) => a.sortOrder - b.sortOrder).map((e) => e.id);

  await db
    .update(schema.workspaceStates)
    .set({
      boardState: { nodes: [], edges: [], zoom: 1, panX: 0, panY: 0 },
      timelineState: { orderedEventIds: initialOrder, customEvents: [], notesByEvent: {} },
      notebookEntries: [],
      suspectNotes: {},
      evidenceAnnotations: {},
      accusationDraft: {
        accusedSuspectId: '',
        motiveExplanation: '',
        methodExplanation: '',
        reconstructedTimeline: initialOrder,
        supportingEvidenceIds: [],
      },
      version: (workspace.version ?? 1) + 1,
      updatedAt: now,
    })
    .where(eq(schema.workspaceStates.id, workspace.id));

  await recordAuditLog({
    actorUserId: params.user.id,
    actorRole: params.user.role,
    action: 'CASE_ACCESS_RENEWED',
    targetType: 'investigation_session',
    targetId: session.id,
    caseId: params.caseId,
    details: {
      renewalRef,
      previousReason,
      previousScore: latestSub?.totalScore ?? null,
      priceCents: caseRecord.priceCents,
      currency: caseRecord.currency,
    },
    ipAddress: params.ipAddress,
  });

  await Promise.all([
    syncPlayerSessionToSupabase(params.user.id, params.caseId, {
      resetEpoch: now.getTime(),
      disclaimerAccepted: true,
    }),
    writeTimerProofCookie({
      uid: params.user.id,
      cid: params.caseId,
      sid: session.id,
      st: 'not_started',
      sa: null,
      da: null,
      bd: caseRecord.defaultDurationSeconds || 14400,
      ext: 0,
      sub: null,
      failed: false,
      acc: true,
      ren: now.getTime(),
      ts: now.getTime(),
    }),
  ]);

  return {
    ok: true,
    caseId: params.caseId,
    renewalRef,
    priceCents: caseRecord.priceCents,
    currency: caseRecord.currency,
    previousReason,
  };
}
