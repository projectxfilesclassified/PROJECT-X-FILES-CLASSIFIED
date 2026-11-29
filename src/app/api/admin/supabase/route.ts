import { NextResponse } from 'next/server';
import { getDb, schema } from '@/lib/db';
import { ensureSeeded } from '@/lib/db/seed';
import { extractRequestIp, getCurrentUser, isAdmin, recordAuditLog } from '@/lib/auth';
import { deletePrivateObject } from '@/lib/storage';
import { getMasterHostProtocol } from '@/lib/security/master-host';
import {
  hydrateFromSupabaseCloud,
  inspectSupabaseConnectivity,
  syncCaseBundleToSupabase,
  syncMasterProtocolToSupabase,
} from '@/lib/supabase/cloud-store';

export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  const [report, dbCases] = await Promise.all([
    inspectSupabaseConnectivity(),
    (await getDb())
      .select({
        id: schema.cases.id,
        caseNumber: schema.cases.caseNumber,
        title: schema.cases.title,
        status: schema.cases.status,
      })
      .from(schema.cases),
  ]);

  return NextResponse.json(
    { report, cases: dbCases },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function POST(request: Request) {
  await ensureSeeded();
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 });
  }

  const body = await request.json();
  const action = String(body.action || '');
  const ipAddress = extractRequestIp(request);

  if (action === 'sync_case') {
    const caseId = String(body.caseId || '');
    if (!caseId) {
      return NextResponse.json({ error: 'caseId is required.' }, { status: 400 });
    }
    const result = await syncCaseBundleToSupabase(caseId);
    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SUPABASE_CASE_SYNCED',
      targetType: 'case',
      targetId: caseId,
      caseId,
      details: result,
      ipAddress,
    });
    return NextResponse.json({ ok: result.synced, result });
  }

  if (action === 'sync_all') {
    const db = await getDb();
    const allCases = await db.select({ id: schema.cases.id }).from(schema.cases);
    const results = [];
    for (const c of allCases) {
      results.push({ caseId: c.id, ...(await syncCaseBundleToSupabase(c.id)) });
    }
    const protocol = await getMasterHostProtocol();
    const protocolSynced = await syncMasterProtocolToSupabase(protocol);

    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SUPABASE_FULL_SYNC',
      targetType: 'supabase',
      targetId: 'casefiles-private',
      details: {
        totalCases: allCases.length,
        syncedCases: results.filter((r) => r.synced).length,
        protocolSynced,
      },
      ipAddress,
    });

    return NextResponse.json({
      ok: true,
      totalCases: allCases.length,
      syncedCases: results.filter((r) => r.synced).length,
      protocolSynced,
      results,
    });
  }

  if (action === 'hydrate_from_supabase') {
    const hydrated = await hydrateFromSupabaseCloud();
    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SUPABASE_CLOUD_HYDRATED',
      targetType: 'supabase',
      targetId: 'casefiles-private',
      details: hydrated,
      ipAddress,
    });
    return NextResponse.json({ ok: true, hydrated });
  }

  if (action === 'delete_storage_object') {
    const storageKey = String(body.storageKey || '').trim();
    if (!storageKey || storageKey.startsWith('_host_registry/')) {
      return NextResponse.json({ error: 'Valid storageKey is required.' }, { status: 400 });
    }
    await deletePrivateObject(storageKey);
    await recordAuditLog({
      actorUserId: user.id,
      actorRole: user.role,
      action: 'SUPABASE_OBJECT_DELETED',
      targetType: 'storage_object',
      targetId: storageKey,
      ipAddress,
    });
    return NextResponse.json({ ok: true, deletedKey: storageKey });
  }

  return NextResponse.json({ error: `Unsupported Supabase action: ${action}` }, { status: 400 });
}
