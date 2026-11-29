import crypto from 'node:crypto';
import { and, asc, desc, eq } from 'drizzle-orm';
import { getDb, getDbDriver, schema } from '@/lib/db';
import { ensureEnvLoaded } from '@/lib/env';
import {
  deletePrivateObject,
  getPrivateObject,
  getStorageDriverName,
  listPrivateObjects,
  putPrivateObject,
  type ListedStorageObject,
} from '@/lib/storage';
import type { MasterHostProtocolRecord } from '@/lib/security/master-host';

const CASE_REGISTRY_PREFIX = '_cases_registry';
const HOST_PROTOCOL_KEY = '_host_registry/master-protocol.json';
const PLAYER_SESSION_PREFIX = '_player_sessions';
const PLAYER_USER_PREFIX = '_player_users';
const PLAYER_EMAIL_PREFIX = '_player_users_by_email';

function safeStorageToken(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_');
}

function hashEmailKey(email: string): string {
  return crypto.createHash('sha256').update(email.trim().toLowerCase()).digest('hex');
}

export interface SupabasePlayerSessionManifest {
  schemaVersion: 1;
  syncedAt: string;
  resetEpoch: number;
  disclaimerAccepted?: boolean;
  user: typeof schema.users.$inferSelect | null;
  entitlement: typeof schema.caseEntitlements.$inferSelect | null;
  session: typeof schema.investigationSessions.$inferSelect | null;
  workspace: typeof schema.workspaceStates.$inferSelect | null;
  submissions: (typeof schema.accusationSubmissions.$inferSelect)[];
}

export interface SupabaseCaseManifest {
  schemaVersion: 1;
  syncedAt: string;
  case: typeof schema.cases.$inferSelect;
  suspects: (typeof schema.suspects.$inferSelect)[];
  suspectRelationships: (typeof schema.suspectRelationships.$inferSelect)[];
  evidenceItems: (typeof schema.evidenceItems.$inferSelect)[];
  evidenceAssets: (typeof schema.evidenceAssets.$inferSelect)[];
  evidenceRelations: (typeof schema.evidenceRelations.$inferSelect)[];
  timelineEvents: (typeof schema.caseTimelineEvents.$inferSelect)[];
  solution: typeof schema.caseSolutions.$inferSelect | null;
}

export interface SupabaseConnectivityReport {
  checkedAt: string;
  supabaseUrl: string | null;
  projectRef: string | null;
  bucketName: string;
  storageDriver: 'local' | 's3' | 'supabase';
  dbDriver: 'postgres' | 'pglite';
  storage: {
    connected: boolean;
    latencyMs: number;
    isPrivateBucket: boolean;
    totalObjects: number;
    totalBytes: number;
    caseManifestCount: number;
    error?: string;
  };
  database: {
    mode: 'direct_postgres' | 'supabase_rest_and_cloud_sync' | 'cloud_storage_sync_only';
    directPostgresConnected: boolean;
    restTablesStatus: 'ready' | 'grants_needed' | 'migration_needed' | 'unconfigured' | 'error';
    restLatencyMs: number;
    restDetail: string;
  };
  caseFolders: Array<{
    caseId: string;
    objectCount: number;
    totalBytes: number;
    hasCloudManifest: boolean;
    manifestUpdatedAt: string | null;
    objects: ListedStorageObject[];
  }>;
  sqlGrantsSnippet: string;
}

export const SUPABASE_SQL_GRANTS_SNIPPET = `-- Run once in Supabase SQL Editor (https://supabase.com/dashboard) to enable direct service_role REST table sync & Master Hosting tables:
CREATE TABLE IF NOT EXISTS master_host_protocols (
  id TEXT PRIMARY KEY,
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL DEFAULT 'Scheduled forensic infrastructure maintenance in progress. Master Host access remains online.',
  lockdown_level TEXT NOT NULL DEFAULT 'normal',
  allow_self_registration BOOLEAN NOT NULL DEFAULT TRUE,
  allow_demo_quick_login BOOLEAN NOT NULL DEFAULT TRUE,
  enforce_admin_mfa_passkey BOOLEAN NOT NULL DEFAULT FALSE,
  master_key_hash TEXT NOT NULL,
  max_failed_login_attempts INTEGER NOT NULL DEFAULT 5,
  lockout_window_minutes INTEGER NOT NULL DEFAULT 15,
  session_ttl_hours INTEGER NOT NULL DEFAULT 168,
  admin_session_ttl_hours INTEGER NOT NULL DEFAULT 12,
  ip_allowlist JSONB NOT NULL DEFAULT '[]'::jsonb,
  blocked_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  security_headers_enforced BOOLEAN NOT NULL DEFAULT TRUE,
  audit_retention_days INTEGER NOT NULL DEFAULT 90,
  protocol_version INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE auth_sessions ADD COLUMN IF NOT EXISTS elevated_until TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS login_security_events (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  attempted_role TEXT NOT NULL DEFAULT 'unknown',
  outcome TEXT NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  protocol_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE master_host_protocols ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_security_events ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;`;

function getSupabaseEnv() {
  ensureEnvLoaded();
  const url = (
    process.env.SUPABASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ||
    ''
  ).replace(/\/+$/, '');
  const serviceKey =
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    '';
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'casefiles-private';
  let projectRef: string | null = null;
  if (url) {
    try {
      projectRef = new URL(url).hostname.split('.')[0] || null;
    } catch {
      projectRef = null;
    }
  }
  return { url, serviceKey, bucket, projectRef };
}

export function isSupabaseCloudSyncEnabled(): boolean {
  if (process.env.NODE_ENV === 'test') return false;
  const { url, serviceKey } = getSupabaseEnv();
  return getStorageDriverName() === 'supabase' && Boolean(url && serviceKey);
}

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function toNullableDate(value: unknown): Date | null {
  if (!value) return null;
  return toDate(value);
}

/**
 * Mirrors a case record to Supabase PostgREST if service_role grants are active.
 * Fails softly without breaking storage-backed cloud sync.
 */
async function tryMirrorCaseToSupabaseRest(manifest: SupabaseCaseManifest): Promise<boolean> {
  const { url, serviceKey } = getSupabaseEnv();
  if (!url || !serviceKey) return false;

  const headers = {
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
    'Content-Type': 'application/json',
    Prefer: 'resolution=merge-duplicates,return=minimal',
  };

  const c = manifest.case;
  try {
    const res = await fetch(`${url}/rest/v1/cases`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        id: c.id,
        slug: c.slug,
        case_number: c.caseNumber,
        title: c.title,
        subtitle: c.subtitle,
        classification: c.classification,
        status: c.status,
        difficulty: c.difficulty,
        price_cents: c.priceCents,
        currency: c.currency,
        summary: c.summary,
        briefing_markdown: c.briefingMarkdown,
        incident_location: c.incidentLocation,
        incident_date: c.incidentDate,
        victim_name: c.victimName,
        victim_summary: c.victimSummary,
        victim_photo_asset_id: c.victimPhotoAssetId,
        default_duration_seconds: c.defaultDurationSeconds,
        expiry_policy: c.expiryPolicy,
        late_penalty_percent: c.latePenaltyPercent,
        max_accusation_attempts: c.maxAccusationAttempts,
        scoring_config: c.scoringConfig,
        metadata: c.metadata,
        published_at: c.publishedAt ? toDate(c.publishedAt).toISOString() : null,
        updated_at: toDate(c.updatedAt).toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Serializes a complete case bundle (case, suspects, evidence, assets, timeline, solution)
 * and persists it into Supabase Private Storage (`_cases_registry/<caseId>.json`)
 * plus mirrors to Supabase PostgREST when available.
 */
export async function syncCaseBundleToSupabase(caseId: string): Promise<{
  synced: boolean;
  storageKey: string | null;
  restMirrored: boolean;
  error?: string;
}> {
  if (!isSupabaseCloudSyncEnabled()) {
    return { synced: false, storageKey: null, restMirrored: false };
  }

  try {
    const db = await getDb();
    const caseRows = await db
      .select()
      .from(schema.cases)
      .where(eq(schema.cases.id, caseId))
      .limit(1);
    const caseRow = caseRows[0];
    if (!caseRow) {
      return { synced: false, storageKey: null, restMirrored: false, error: 'Case not found.' };
    }

    const [
      suspects,
      suspectRelationships,
      evidenceItems,
      evidenceAssets,
      evidenceRelations,
      timelineEvents,
      solutions,
    ] = await Promise.all([
      db
        .select()
        .from(schema.suspects)
        .where(eq(schema.suspects.caseId, caseId))
        .orderBy(asc(schema.suspects.sortOrder)),
      db
        .select()
        .from(schema.suspectRelationships)
        .where(eq(schema.suspectRelationships.caseId, caseId)),
      db
        .select()
        .from(schema.evidenceItems)
        .where(eq(schema.evidenceItems.caseId, caseId))
        .orderBy(asc(schema.evidenceItems.sortOrder)),
      db
        .select()
        .from(schema.evidenceAssets)
        .where(eq(schema.evidenceAssets.caseId, caseId))
        .orderBy(asc(schema.evidenceAssets.sortOrder)),
      db
        .select()
        .from(schema.evidenceRelations)
        .where(eq(schema.evidenceRelations.caseId, caseId)),
      db
        .select()
        .from(schema.caseTimelineEvents)
        .where(eq(schema.caseTimelineEvents.caseId, caseId))
        .orderBy(asc(schema.caseTimelineEvents.sortOrder)),
      db
        .select()
        .from(schema.caseSolutions)
        .where(eq(schema.caseSolutions.caseId, caseId))
        .limit(1),
    ]);

    const manifest: SupabaseCaseManifest = {
      schemaVersion: 1,
      syncedAt: new Date().toISOString(),
      case: caseRow,
      suspects,
      suspectRelationships,
      evidenceItems,
      evidenceAssets,
      evidenceRelations,
      timelineEvents,
      solution: solutions[0] ?? null,
    };

    const storageKey = `${CASE_REGISTRY_PREFIX}/${caseId}.json`;
    const payload = Buffer.from(JSON.stringify(manifest), 'utf8');
    await putPrivateObject(storageKey, payload, 'application/json');

    const restMirrored = await tryMirrorCaseToSupabaseRest(manifest);
    return { synced: true, storageKey, restMirrored };
  } catch (err) {
    return {
      synced: false,
      storageKey: null,
      restMirrored: false,
      error: err instanceof Error ? err.message : 'Supabase sync failed.',
    };
  }
}

/**
 * Deletes a case's cloud manifest, all private storage assets under `<caseId>/`,
 * and mirrors deletion to Supabase PostgREST when available.
 */
export async function deleteCaseFromSupabaseCloud(caseId: string): Promise<{
  deletedObjects: number;
}> {
  if (!isSupabaseCloudSyncEnabled()) {
    return { deletedObjects: 0 };
  }

  let deletedObjects = 0;
  try {
    const caseObjects = await listPrivateObjects(caseId);
    for (const obj of caseObjects) {
      await deletePrivateObject(obj.key);
      deletedObjects++;
    }
    await deletePrivateObject(`${CASE_REGISTRY_PREFIX}/${caseId}.json`);
    deletedObjects++;

    const { url, serviceKey } = getSupabaseEnv();
    if (url && serviceKey) {
      await fetch(`${url}/rest/v1/cases?id=eq.${encodeURIComponent(caseId)}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      }).catch(() => undefined);
    }
  } catch {
    // Non-fatal cleanup
  }
  return { deletedObjects };
}

/**
 * Persists the authoritative Master Hosting Protocol snapshot to Supabase Cloud
 * so security lockdown, MFA, IP allowlists, and suspensions survive cold starts.
 */
export async function syncMasterProtocolToSupabase(
  protocol: MasterHostProtocolRecord,
): Promise<boolean> {
  if (!isSupabaseCloudSyncEnabled()) return false;
  try {
    const payload = Buffer.from(
      JSON.stringify({ schemaVersion: 1, syncedAt: new Date().toISOString(), protocol }),
      'utf8',
    );
    await putPrivateObject(HOST_PROTOCOL_KEY, payload, 'application/json');
    return true;
  } catch {
    return false;
  }
}

/**
 * Hydrates Master Hosting Protocol + all custom/updated cases stored in Supabase Cloud
 * into the active database on cold start (critical for serverless Vercel deployments
 * when direct DATABASE_URL is not yet configured).
 */
export async function hydrateFromSupabaseCloud(): Promise<{
  hydratedCases: number;
  hydratedProtocol: boolean;
}> {
  if (!isSupabaseCloudSyncEnabled() || getDbDriver() === 'postgres') {
    return { hydratedCases: 0, hydratedProtocol: false };
  }

  const db = await getDb();
  let hydratedCases = 0;
  let hydratedProtocol = false;

  // 1. Hydrate Master Hosting Protocol snapshot if stored
  try {
    const raw = await getPrivateObject(HOST_PROTOCOL_KEY);
    const parsed = JSON.parse(raw.toString('utf8')) as { protocol?: MasterHostProtocolRecord };
    if (parsed.protocol?.id) {
      const p = parsed.protocol;
      await db
        .insert(schema.masterHostProtocols)
        .values({
          id: p.id,
          maintenanceMode: Boolean(p.maintenanceMode),
          maintenanceMessage: p.maintenanceMessage || '',
          lockdownLevel: p.lockdownLevel || 'normal',
          allowSelfRegistration: p.allowSelfRegistration !== false,
          allowDemoQuickLogin: p.allowDemoQuickLogin !== false,
          enforceAdminMfaPasskey: Boolean(p.enforceAdminMfaPasskey),
          masterKeyHash: p.masterKeyHash,
          maxFailedLoginAttempts: Number(p.maxFailedLoginAttempts || 5),
          lockoutWindowMinutes: Number(p.lockoutWindowMinutes || 15),
          sessionTtlHours: Number(p.sessionTtlHours || 168),
          adminSessionTtlHours: Number(p.adminSessionTtlHours || 12),
          ipAllowlist: Array.isArray(p.ipAllowlist) ? p.ipAllowlist : [],
          blockedEmails: Array.isArray(p.blockedEmails) ? p.blockedEmails : [],
          securityHeadersEnforced: p.securityHeadersEnforced !== false,
          auditRetentionDays: Number(p.auditRetentionDays || 90),
          protocolVersion: Number(p.protocolVersion || 1),
          updatedBy: null,
          updatedAt: toDate(p.updatedAt),
        })
        .onConflictDoUpdate({
          target: schema.masterHostProtocols.id,
          set: {
            maintenanceMode: Boolean(p.maintenanceMode),
            maintenanceMessage: p.maintenanceMessage || '',
            lockdownLevel: p.lockdownLevel || 'normal',
            allowSelfRegistration: p.allowSelfRegistration !== false,
            allowDemoQuickLogin: p.allowDemoQuickLogin !== false,
            enforceAdminMfaPasskey: Boolean(p.enforceAdminMfaPasskey),
            masterKeyHash: p.masterKeyHash,
            maxFailedLoginAttempts: Number(p.maxFailedLoginAttempts || 5),
            lockoutWindowMinutes: Number(p.lockoutWindowMinutes || 15),
            sessionTtlHours: Number(p.sessionTtlHours || 168),
            adminSessionTtlHours: Number(p.adminSessionTtlHours || 12),
            ipAllowlist: Array.isArray(p.ipAllowlist) ? p.ipAllowlist : [],
            blockedEmails: Array.isArray(p.blockedEmails) ? p.blockedEmails : [],
            securityHeadersEnforced: p.securityHeadersEnforced !== false,
            auditRetentionDays: Number(p.auditRetentionDays || 90),
            protocolVersion: Number(p.protocolVersion || 1),
            updatedAt: toDate(p.updatedAt),
          },
        });
      hydratedProtocol = true;
    }
  } catch {
    // No remote protocol snapshot yet
  }

  // 2. Hydrate all cases registered in `_cases_registry/*.json`
  try {
    const manifestFiles = await listPrivateObjects(CASE_REGISTRY_PREFIX);
    for (const obj of manifestFiles) {
      if (!obj.key.endsWith('.json')) continue;
      try {
        const raw = await getPrivateObject(obj.key);
        const manifest = JSON.parse(raw.toString('utf8')) as SupabaseCaseManifest;
        if (!manifest?.case?.id) continue;

        const c = manifest.case;
        await db
          .insert(schema.cases)
          .values({
            ...c,
            createdBy: null,
            publishedAt: toNullableDate(c.publishedAt),
            createdAt: toDate(c.createdAt),
            updatedAt: toDate(c.updatedAt),
          })
          .onConflictDoUpdate({
            target: schema.cases.id,
            set: {
              slug: c.slug,
              caseNumber: c.caseNumber,
              title: c.title,
              subtitle: c.subtitle,
              classification: c.classification,
              status: c.status,
              difficulty: c.difficulty,
              priceCents: c.priceCents,
              currency: c.currency,
              summary: c.summary,
              briefingMarkdown: c.briefingMarkdown,
              incidentLocation: c.incidentLocation,
              incidentDate: c.incidentDate,
              victimName: c.victimName,
              victimSummary: c.victimSummary,
              victimPhotoAssetId: c.victimPhotoAssetId,
              defaultDurationSeconds: c.defaultDurationSeconds,
              expiryPolicy: c.expiryPolicy,
              latePenaltyPercent: c.latePenaltyPercent,
              maxAccusationAttempts: c.maxAccusationAttempts,
              scoringConfig: c.scoringConfig,
              metadata: c.metadata,
              publishedAt: toNullableDate(c.publishedAt),
              updatedAt: toDate(c.updatedAt),
            },
          });

        for (const s of manifest.suspects ?? []) {
          await db
            .insert(schema.suspects)
            .values({
              ...s,
              createdAt: toDate(s.createdAt),
              updatedAt: toDate(s.updatedAt),
            })
            .onConflictDoNothing();
        }

        for (const rel of manifest.suspectRelationships ?? []) {
          await db
            .insert(schema.suspectRelationships)
            .values({ ...rel, createdAt: toDate(rel.createdAt) })
            .onConflictDoNothing();
        }

        for (const ev of manifest.evidenceItems ?? []) {
          await db
            .insert(schema.evidenceItems)
            .values({
              ...ev,
              createdAt: toDate(ev.createdAt),
              updatedAt: toDate(ev.updatedAt),
            })
            .onConflictDoNothing();
        }

        for (const asset of manifest.evidenceAssets ?? []) {
          await db
            .insert(schema.evidenceAssets)
            .values({ ...asset, createdAt: toDate(asset.createdAt) })
            .onConflictDoNothing();
        }

        for (const erel of manifest.evidenceRelations ?? []) {
          await db
            .insert(schema.evidenceRelations)
            .values({ ...erel, createdAt: toDate(erel.createdAt) })
            .onConflictDoNothing();
        }

        for (const tl of manifest.timelineEvents ?? []) {
          await db
            .insert(schema.caseTimelineEvents)
            .values({ ...tl, createdAt: toDate(tl.createdAt) })
            .onConflictDoNothing();
        }

        if (manifest.solution?.id) {
          const sol = manifest.solution;
          await db
            .insert(schema.caseSolutions)
            .values({
              ...sol,
              updatedBy: null,
              updatedAt: toDate(sol.updatedAt),
            })
            .onConflictDoUpdate({
              target: schema.caseSolutions.caseId,
              set: {
                killerSuspectId: sol.killerSuspectId,
                accompliceSuspectIds: sol.accompliceSuspectIds,
                motiveKeywords: sol.motiveKeywords,
                motiveCanonical: sol.motiveCanonical,
                methodKeywords: sol.methodKeywords,
                methodCanonical: sol.methodCanonical,
                requiredEvidenceIds: sol.requiredEvidenceIds,
                bonusEvidenceIds: sol.bonusEvidenceIds,
                canonicalTimelineOrder: sol.canonicalTimelineOrder,
                solutionNarrative: sol.solutionNarrative,
                updatedAt: toDate(sol.updatedAt),
              },
            });
        }

        hydratedCases++;
      } catch {
        // Skip unreadable manifest without failing boot
      }
    }
  } catch {
    // Non-fatal if bucket prefix doesn't exist yet
  }

  return { hydratedCases, hydratedProtocol };
}

/**
 * Runs a full live connectivity & storage audit against Supabase Storage (`casefiles-private`)
 * and Supabase PostgreSQL / PostgREST tables.
 */
export async function inspectSupabaseConnectivity(): Promise<SupabaseConnectivityReport> {
  const { url, serviceKey, bucket, projectRef } = getSupabaseEnv();
  const storageDriver = getStorageDriverName();
  const dbDriver = getDbDriver();
  const checkedAt = new Date().toISOString();

  let storageConnected = false;
  let storageLatencyMs = 0;
  let isPrivateBucket = true;
  let storageError: string | undefined;
  let allObjects: ListedStorageObject[] = [];

  if (url && serviceKey && storageDriver === 'supabase') {
    const t0 = Date.now();
    try {
      const headers = {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
      };
      const bucketRes = await fetch(
        `${url}/storage/v1/bucket/${encodeURIComponent(bucket)}`,
        { headers },
      );
      storageLatencyMs = Date.now() - t0;
      if (bucketRes.ok) {
        const bJson = (await bucketRes.json()) as { public?: boolean };
        storageConnected = true;
        isPrivateBucket = bJson.public === false;
        allObjects = await listPrivateObjects('');
      } else {
        storageError = `Bucket check returned HTTP ${bucketRes.status}`;
      }
    } catch (err) {
      storageLatencyMs = Date.now() - t0;
      storageError = err instanceof Error ? err.message : 'Unable to reach Supabase Storage.';
    }
  } else if (storageDriver === 'local') {
    allObjects = await listPrivateObjects('');
    storageConnected = true;
    isPrivateBucket = true;
  }

  // Test Supabase PostgREST tables health
  let restTablesStatus: SupabaseConnectivityReport['database']['restTablesStatus'] = 'unconfigured';
  let restLatencyMs = 0;
  let restDetail = 'Supabase REST URL or Secret Key not configured.';

  if (url && serviceKey) {
    const t1 = Date.now();
    try {
      const restRes = await fetch(`${url}/rest/v1/cases?select=id&limit=1`, {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      });
      restLatencyMs = Date.now() - t1;
      if (restRes.ok) {
        restTablesStatus = 'ready';
        restDetail = 'Supabase PostgreSQL tables reachable and writable via service_role REST API.';
      } else if (restRes.status === 403 || restRes.status === 401) {
        restTablesStatus = 'grants_needed';
        restDetail =
          'Tables exist in Supabase Postgres, but service_role needs GRANT ALL PRIVILEGES (SQL snippet ready below). Cloud Case Sync is active via private Supabase Storage in the meantime.';
      } else if (restRes.status === 404) {
        restTablesStatus = 'migration_needed';
        restDetail = 'Supabase tables not migrated yet; run the SQL migration in Supabase SQL Editor.';
      } else {
        restTablesStatus = 'error';
        restDetail = `Supabase PostgREST returned HTTP ${restRes.status}.`;
      }
    } catch (err) {
      restLatencyMs = Date.now() - t1;
      restTablesStatus = 'error';
      restDetail = err instanceof Error ? err.message : 'Unable to reach Supabase PostgREST.';
    }
  }

  // Group storage objects by caseId and locate `_cases_registry/<caseId>.json` manifests
  const manifestMap = new Map<string, string | null>();
  const folderMap = new Map<string, ListedStorageObject[]>();

  for (const obj of allObjects) {
    if (obj.key.startsWith(`${CASE_REGISTRY_PREFIX}/`) && obj.key.endsWith('.json')) {
      const cid = obj.key
        .slice(`${CASE_REGISTRY_PREFIX}/`.length)
        .replace(/\.json$/, '');
      manifestMap.set(cid, obj.updatedAt);
      continue;
    }
    if (
      obj.key.startsWith('_host_registry/') ||
      obj.key.startsWith(`${PLAYER_SESSION_PREFIX}/`) ||
      obj.key.startsWith(`${PLAYER_USER_PREFIX}/`) ||
      obj.key.startsWith(`${PLAYER_EMAIL_PREFIX}/`)
    ) {
      continue;
    }
    const topFolder = obj.key.split('/')[0] || 'unassigned';
    const list = folderMap.get(topFolder) ?? [];
    list.push(obj);
    folderMap.set(topFolder, list);
  }

  const allCaseIds = Array.from(new Set([...folderMap.keys(), ...manifestMap.keys()])).sort();
  const caseFolders = allCaseIds.map((caseId) => {
    const objects = folderMap.get(caseId) ?? [];
    return {
      caseId,
      objectCount: objects.length,
      totalBytes: objects.reduce((acc, o) => acc + o.byteSize, 0),
      hasCloudManifest: manifestMap.has(caseId),
      manifestUpdatedAt: manifestMap.get(caseId) ?? null,
      objects,
    };
  });

  const totalBytes = allObjects.reduce((acc, o) => acc + o.byteSize, 0);
  const directPostgresConnected = dbDriver === 'postgres';
  const mode: SupabaseConnectivityReport['database']['mode'] = directPostgresConnected
    ? 'direct_postgres'
    : restTablesStatus === 'ready'
      ? 'supabase_rest_and_cloud_sync'
      : 'cloud_storage_sync_only';

  return {
    checkedAt,
    supabaseUrl: url || null,
    projectRef,
    bucketName: bucket,
    storageDriver,
    dbDriver,
    storage: {
      connected: storageConnected,
      latencyMs: storageLatencyMs,
      isPrivateBucket,
      totalObjects: allObjects.length,
      totalBytes,
      caseManifestCount: manifestMap.size,
      error: storageError,
    },
    database: {
      mode,
      directPostgresConnected,
      restTablesStatus,
      restLatencyMs,
      restDetail,
    },
    caseFolders,
    sqlGrantsSnippet: SUPABASE_SQL_GRANTS_SNIPPET,
  };
}

/**
 * Persists a user identity record to Supabase Private Storage so registered
 * paid players authenticate seamlessly across all Vercel serverless instances.
 */
export async function syncUserToSupabase(userId: string): Promise<boolean> {
  if (!isSupabaseCloudSyncEnabled() || getDbDriver() === 'postgres') return false;
  try {
    const db = await getDb();
    const rows = await db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);
    const userRow = rows[0];
    if (!userRow) return false;

    const payload = Buffer.from(
      JSON.stringify({ schemaVersion: 1, syncedAt: new Date().toISOString(), user: userRow }),
      'utf8',
    );
    await Promise.all([
      putPrivateObject(
        `${PLAYER_USER_PREFIX}/${safeStorageToken(userRow.id)}.json`,
        payload,
        'application/json',
      ),
      putPrivateObject(
        `${PLAYER_EMAIL_PREFIX}/${hashEmailKey(userRow.email)}.json`,
        payload,
        'application/json',
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hydrates a user identity record from Supabase Private Storage into local PGlite
 * on a cold serverless instance.
 */
export async function hydrateUserFromSupabase(lookup: {
  userId?: string;
  email?: string;
}): Promise<boolean> {
  if (!isSupabaseCloudSyncEnabled() || getDbDriver() === 'postgres') return false;
  const key = lookup.userId
    ? `${PLAYER_USER_PREFIX}/${safeStorageToken(lookup.userId)}.json`
    : lookup.email
      ? `${PLAYER_EMAIL_PREFIX}/${hashEmailKey(lookup.email)}.json`
      : null;
  if (!key) return false;

  try {
    const raw = await getPrivateObject(key);
    const parsed = JSON.parse(raw.toString('utf8')) as {
      user?: typeof schema.users.$inferSelect;
    };
    const u = parsed.user;
    if (!u?.id || !u.email) return false;

    const db = await getDb();
    await db
      .insert(schema.users)
      .values({
        id: u.id,
        email: u.email,
        passwordHash: u.passwordHash,
        displayName: u.displayName,
        role: u.role,
        badgeNumber: u.badgeNumber,
        createdAt: toDate(u.createdAt),
        updatedAt: toDate(u.updatedAt),
      })
      .onConflictDoNothing();
    return true;
  } catch {
    return false;
  }
}

/**
 * Persists a player's complete investigation session (timer start/deadline/extensions,
 * unlocked clues, workspace state, entitlement/renewal receipt, and submissions) to
 * Supabase Private Storage so timer countdowns & lockouts survive refreshes and
 * cross-Lambda serverless routing on Vercel.
 */
export async function syncPlayerSessionToSupabase(
  userId: string,
  caseId: string,
  options?: { resetEpoch?: number; disclaimerAccepted?: boolean },
): Promise<boolean> {
  if (!isSupabaseCloudSyncEnabled() || getDbDriver() === 'postgres') return false;
  try {
    const db = await getDb();
    const [userRows, entRows, sessRows, startAuditRows] = await Promise.all([
      db.select().from(schema.users).where(eq(schema.users.id, userId)).limit(1),
      db
        .select()
        .from(schema.caseEntitlements)
        .where(
          and(
            eq(schema.caseEntitlements.userId, userId),
            eq(schema.caseEntitlements.caseId, caseId),
          ),
        )
        .limit(1),
      db
        .select()
        .from(schema.investigationSessions)
        .where(
          and(
            eq(schema.investigationSessions.userId, userId),
            eq(schema.investigationSessions.caseId, caseId),
          ),
        )
        .limit(1),
      db
        .select({ id: schema.auditLogs.id })
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.actorUserId, userId),
            eq(schema.auditLogs.caseId, caseId),
            eq(schema.auditLogs.action, 'SESSION_STARTED'),
          ),
        )
        .limit(1),
    ]);

    const sessionRow = sessRows[0] ?? null;
    const hasStartedEver =
      Boolean(options?.disclaimerAccepted) ||
      Boolean(sessionRow && (sessionRow.status !== 'not_started' || sessionRow.startedAt)) ||
      startAuditRows.length > 0;
    let workspaceRow: typeof schema.workspaceStates.$inferSelect | null = null;
    let submissionsRows: (typeof schema.accusationSubmissions.$inferSelect)[] = [];

    if (sessionRow) {
      const [wsRows, subRows] = await Promise.all([
        db
          .select()
          .from(schema.workspaceStates)
          .where(eq(schema.workspaceStates.sessionId, sessionRow.id))
          .limit(1),
        db
          .select()
          .from(schema.accusationSubmissions)
          .where(eq(schema.accusationSubmissions.sessionId, sessionRow.id))
          .orderBy(desc(schema.accusationSubmissions.submittedAt)),
      ]);
      workspaceRow = wsRows[0] ?? null;
      submissionsRows = subRows;
    }

    const manifest: SupabasePlayerSessionManifest = {
      schemaVersion: 1,
      syncedAt: new Date().toISOString(),
      resetEpoch: options?.resetEpoch ?? 0,
      disclaimerAccepted: hasStartedEver,
      user: userRows[0] ?? null,
      entitlement: entRows[0] ?? null,
      session: sessionRow,
      workspace: workspaceRow,
      submissions: submissionsRows,
    };

    const key = `${PLAYER_SESSION_PREFIX}/${safeStorageToken(userId)}__${safeStorageToken(caseId)}.json`;
    await putPrivateObject(key, Buffer.from(JSON.stringify(manifest), 'utf8'), 'application/json');
    return true;
  } catch {
    return false;
  }
}

/**
 * Hydrates a player's authoritative investigation session, timer, entitlement,
 * workspace, and accusation submissions from Supabase Private Storage into local
 * PGlite before serving any read/write request on a serverless instance.
 */
export async function hydratePlayerSessionFromSupabase(
  userId: string,
  caseId: string,
): Promise<boolean> {
  if (!isSupabaseCloudSyncEnabled() || getDbDriver() === 'postgres') return false;
  const key = `${PLAYER_SESSION_PREFIX}/${safeStorageToken(userId)}__${safeStorageToken(caseId)}.json`;

  try {
    const raw = await getPrivateObject(key);
    const manifest = JSON.parse(raw.toString('utf8')) as SupabasePlayerSessionManifest;
    if (!manifest || manifest.schemaVersion !== 1) return false;

    const db = await getDb();

    // 1. Ensure user exists locally to satisfy foreign keys
    if (manifest.user?.id) {
      const u = manifest.user;
      await db
        .insert(schema.users)
        .values({
          id: u.id,
          email: u.email,
          passwordHash: u.passwordHash,
          displayName: u.displayName,
          role: u.role,
          badgeNumber: u.badgeNumber,
          createdAt: toDate(u.createdAt),
          updatedAt: toDate(u.updatedAt),
        })
        .onConflictDoNothing();
    }

    // 1b. Preserve disclaimer-accepted marker across cold starts and renewals
    if (manifest.disclaimerAccepted) {
      const existingStartLog = await db
        .select({ id: schema.auditLogs.id })
        .from(schema.auditLogs)
        .where(
          and(
            eq(schema.auditLogs.actorUserId, userId),
            eq(schema.auditLogs.caseId, caseId),
            eq(schema.auditLogs.action, 'SESSION_STARTED'),
          ),
        )
        .limit(1);
      if (existingStartLog.length === 0) {
        await db
          .insert(schema.auditLogs)
          .values({
            id: `hydrated-start-${safeStorageToken(userId)}-${safeStorageToken(caseId)}`,
            actorUserId: userId,
            actorRole: manifest.user?.role ?? 'investigator',
            action: 'SESSION_STARTED',
            targetType: 'investigation_session',
            targetId: manifest.session?.id ?? `${userId}:${caseId}`,
            caseId,
            details: { hydratedFromCloud: true },
          })
          .onConflictDoNothing();
      }
    }

    // 2. Reconcile case entitlement (purchases & renewals)
    if (manifest.entitlement?.id) {
      const ent = manifest.entitlement;
      const existingEnt = await db
        .select()
        .from(schema.caseEntitlements)
        .where(
          and(
            eq(schema.caseEntitlements.userId, userId),
            eq(schema.caseEntitlements.caseId, caseId),
          ),
        )
        .limit(1);

      const cloudGrantedMs = toDate(ent.grantedAt).getTime();
      const localGrantedMs = existingEnt[0]?.grantedAt?.getTime() ?? 0;

      if (!existingEnt[0]) {
        await db
          .insert(schema.caseEntitlements)
          .values({
            id: ent.id,
            userId: ent.userId,
            caseId: ent.caseId,
            status: ent.status,
            purchaseRef: ent.purchaseRef,
            grantedBy: null,
            grantedAt: toDate(ent.grantedAt),
            expiresAt: toNullableDate(ent.expiresAt),
          })
          .onConflictDoNothing();
      } else if (cloudGrantedMs > localGrantedMs) {
        await db
          .update(schema.caseEntitlements)
          .set({
            status: ent.status,
            purchaseRef: ent.purchaseRef,
            grantedAt: toDate(ent.grantedAt),
            expiresAt: toNullableDate(ent.expiresAt),
          })
          .where(eq(schema.caseEntitlements.id, existingEnt[0].id));
      }
    }

    // 3. Reconcile investigation session, workspace, and accusation submissions
    if (!manifest.session?.id) return true;

    const cs = manifest.session;
    const localSessions = await db
      .select()
      .from(schema.investigationSessions)
      .where(
        and(
          eq(schema.investigationSessions.userId, userId),
          eq(schema.investigationSessions.caseId, caseId),
        ),
      )
      .limit(1);
    const localSession = localSessions[0] ?? null;

    const localUpdatedMs = localSession?.updatedAt?.getTime() ?? 0;
    const cloudUpdatedMs = toDate(cs.updatedAt).getTime();
    const cloudResetEpoch = Number(manifest.resetEpoch ?? 0);

    const localIsFreshPlaceholder =
      Boolean(localSession) &&
      localSession!.status === 'not_started' &&
      !localSession!.startedAt &&
      cs.status !== 'not_started' &&
      cloudResetEpoch === 0;

    const shouldApplyCloud =
      !localSession ||
      cloudUpdatedMs > localUpdatedMs ||
      cloudResetEpoch > localUpdatedMs ||
      localIsFreshPlaceholder;

    if (!shouldApplyCloud) return true;

    // Remove conflicting local placeholder row if session ID differs
    if (localSession && localSession.id !== cs.id) {
      await db
        .delete(schema.investigationSessions)
        .where(eq(schema.investigationSessions.id, localSession.id));
    }

    await db
      .insert(schema.investigationSessions)
      .values({
        id: cs.id,
        userId: cs.userId,
        caseId: cs.caseId,
        status: cs.status,
        startedAt: toNullableDate(cs.startedAt),
        deadlineAt: toNullableDate(cs.deadlineAt),
        baseDurationSeconds: cs.baseDurationSeconds,
        totalExtensionSeconds: cs.totalExtensionSeconds,
        submittedAt: toNullableDate(cs.submittedAt),
        unlockedEvidenceIds: cs.unlockedEvidenceIds ?? [],
        viewedEvidenceIds: cs.viewedEvidenceIds ?? [],
        bookmarkedEvidenceIds: cs.bookmarkedEvidenceIds ?? [],
        createdAt: toDate(cs.createdAt),
        updatedAt: toDate(cs.updatedAt),
      })
      .onConflictDoUpdate({
        target: schema.investigationSessions.id,
        set: {
          status: cs.status,
          startedAt: toNullableDate(cs.startedAt),
          deadlineAt: toNullableDate(cs.deadlineAt),
          baseDurationSeconds: cs.baseDurationSeconds,
          totalExtensionSeconds: cs.totalExtensionSeconds,
          submittedAt: toNullableDate(cs.submittedAt),
          unlockedEvidenceIds: cs.unlockedEvidenceIds ?? [],
          viewedEvidenceIds: cs.viewedEvidenceIds ?? [],
          bookmarkedEvidenceIds: cs.bookmarkedEvidenceIds ?? [],
          updatedAt: toDate(cs.updatedAt),
        },
      });

    if (manifest.workspace?.id) {
      const ws = manifest.workspace;
      await db
        .insert(schema.workspaceStates)
        .values({
          id: ws.id,
          sessionId: cs.id,
          boardState: ws.boardState,
          timelineState: ws.timelineState,
          notebookEntries: ws.notebookEntries,
          suspectNotes: ws.suspectNotes,
          evidenceAnnotations: ws.evidenceAnnotations,
          accusationDraft: ws.accusationDraft,
          version: ws.version,
          updatedAt: toDate(ws.updatedAt),
        })
        .onConflictDoUpdate({
          target: schema.workspaceStates.sessionId,
          set: {
            boardState: ws.boardState,
            timelineState: ws.timelineState,
            notebookEntries: ws.notebookEntries,
            suspectNotes: ws.suspectNotes,
            evidenceAnnotations: ws.evidenceAnnotations,
            accusationDraft: ws.accusationDraft,
            version: ws.version,
            updatedAt: toDate(ws.updatedAt),
          },
        });
    }

    // Sync submissions cleanly (handles both failed/passed accusations AND renewal resets)
    await db
      .delete(schema.accusationSubmissions)
      .where(eq(schema.accusationSubmissions.sessionId, cs.id));

    for (const sub of manifest.submissions ?? []) {
      await db
        .insert(schema.accusationSubmissions)
        .values({
          id: sub.id,
          sessionId: cs.id,
          userId: sub.userId,
          caseId: sub.caseId,
          accusedSuspectId: sub.accusedSuspectId,
          motiveExplanation: sub.motiveExplanation,
          methodExplanation: sub.methodExplanation,
          reconstructedTimeline: sub.reconstructedTimeline ?? [],
          supportingEvidenceIds: sub.supportingEvidenceIds ?? [],
          isLate: Boolean(sub.isLate),
          elapsedSeconds: Number(sub.elapsedSeconds ?? 0),
          totalScore: Number(sub.totalScore ?? 0),
          rank: sub.rank,
          scoreBreakdown: sub.scoreBreakdown,
          passed: Boolean(sub.passed),
          submittedAt: toDate(sub.submittedAt),
        })
        .onConflictDoNothing();
    }

    return true;
  } catch {
    return false;
  }
}
