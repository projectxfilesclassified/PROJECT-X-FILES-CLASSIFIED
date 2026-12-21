import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ensureEnvLoaded } from '@/lib/env';

export interface StoredObjectMeta {
  storageKey: string;
  byteSize: number;
  sha256: string;
  mimeType: string;
}

export interface SignedAssetPayload {
  assetId: string;
  caseId: string;
  userId: string;
  exp: number; // Unix epoch seconds
}

function getSigningSecret(): string {
  ensureEnvLoaded();
  return (
    process.env.ASSET_SIGNING_SECRET?.trim() ||
    'dev-case-files-asset-signing-secret-change-in-production-4d3e2f1a'
  );
}

function getStorageDriver(): 'local' | 's3' | 'supabase' {
  ensureEnvLoaded();
  if (process.env.STORAGE_DRIVER === 's3') return 's3';
  if (process.env.STORAGE_DRIVER === 'supabase') return 'supabase';
  return 'local';
}

function getLocalStorageRoot(): string {
  ensureEnvLoaded();
  const defaultDir =
    process.env.VERCEL === '1' ? '/tmp/casefiles-storage' : './storage/private';
  const configured = process.env.LOCAL_STORAGE_DIR?.trim() || defaultDir;
  return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
}

let supabaseUnreachableUntil = 0;

function isSupabaseTemporarilyUnreachable(): boolean {
  return Date.now() < supabaseUnreachableUntil;
}

function markSupabaseUnreachable(): void {
  // Back off for 30s after a DNS/network failure so cold-start seeding fails over instantly
  supabaseUnreachableUntil = Date.now() + 30_000;
}

async function writeLocalObject(safeKey: string, buffer: Buffer): Promise<void> {
  const fullPath = path.join(getLocalStorageRoot(), safeKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
}

async function readLocalObject(safeKey: string): Promise<Buffer> {
  const fullPath = path.join(getLocalStorageRoot(), safeKey);
  return fs.readFile(fullPath);
}

function getSupabaseStorageConfig() {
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
  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) must be configured when STORAGE_DRIVER=supabase',
    );
  }
  return { url, serviceKey, bucket };
}

let supabaseBucketEnsured = false;

async function ensureSupabasePrivateBucket(): Promise<void> {
  if (supabaseBucketEnsured) return;
  const { url, serviceKey, bucket } = getSupabaseStorageConfig();
  const headers = {
    Authorization: `Bearer ${serviceKey}`,
    apikey: serviceKey,
    'Content-Type': 'application/json',
  };

  const check = await fetch(`${url}/storage/v1/bucket/${encodeURIComponent(bucket)}`, { headers });
  if (check.ok) {
    supabaseBucketEnsured = true;
    return;
  }

  const created = await fetch(`${url}/storage/v1/bucket`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: bucket,
      name: bucket,
      public: false,
    }),
  });
  if (!created.ok && created.status !== 409) {
    const errText = await created.text();
    throw new Error(`Failed to provision private Supabase bucket "${bucket}": ${errText}`);
  }
  supabaseBucketEnsured = true;
}

function encodeObjectPath(storageKey: string): string {
  return storageKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

let s3ClientSingleton: S3Client | null = null;
function getS3Client(): S3Client {
  if (!s3ClientSingleton) {
    s3ClientSingleton = new S3Client({
      region: process.env.S3_REGION || 'us-east-1',
      endpoint: process.env.S3_ENDPOINT || undefined,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      credentials:
        process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
          ? {
              accessKeyId: process.env.S3_ACCESS_KEY_ID,
              secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }
  return s3ClientSingleton;
}

function sanitizeStorageKey(storageKey: string): string {
  const normalized = storageKey.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.includes('..') || normalized.length === 0) {
    throw new Error('Invalid storage key');
  }
  return normalized;
}

export function computeSha256(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function putPrivateObject(
  storageKey: string,
  buffer: Buffer,
  mimeType: string,
): Promise<StoredObjectMeta> {
  const safeKey = sanitizeStorageKey(storageKey);
  const sha256 = computeSha256(buffer);
  const driver = getStorageDriver();

  if (driver === 'supabase') {
    if (isSupabaseTemporarilyUnreachable()) {
      await writeLocalObject(safeKey, buffer);
    } else {
      try {
        await ensureSupabasePrivateBucket();
        const { url, serviceKey, bucket } = getSupabaseStorageConfig();
        const res = await fetch(
          `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(safeKey)}`,
          {
            method: 'POST',
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${serviceKey}`,
              apikey: serviceKey,
              'Content-Type': mimeType,
              'cache-control': '0',
              'x-upsert': 'true',
            },
            body: new Uint8Array(buffer),
          },
        );
        if (!res.ok) {
          throw new Error(`Supabase Storage upload failed (${res.status}): ${await res.text()}`);
        }
      } catch (err) {
        markSupabaseUnreachable();
        console.warn('Supabase Storage upload unavailable; using local storage fallback:', err);
        await writeLocalObject(safeKey, buffer);
      }
    }
  } else if (driver === 's3') {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error('S3_BUCKET must be configured when STORAGE_DRIVER=s3');
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: safeKey,
        Body: buffer,
        ContentType: mimeType,
        Metadata: { sha256 },
      }),
    );
  } else {
    await writeLocalObject(safeKey, buffer);
  }

  return {
    storageKey: safeKey,
    byteSize: buffer.byteLength,
    sha256,
    mimeType,
  };
}

export async function getPrivateObject(storageKey: string): Promise<Buffer> {
  const safeKey = sanitizeStorageKey(storageKey);
  const driver = getStorageDriver();

  if (driver === 'supabase') {
    if (!isSupabaseTemporarilyUnreachable()) {
      try {
        const { url, serviceKey, bucket } = getSupabaseStorageConfig();
        const res = await fetch(
          `${url}/storage/v1/object/authenticated/${encodeURIComponent(bucket)}/${encodeObjectPath(safeKey)}?cb=${Date.now()}`,
          {
            cache: 'no-store',
            headers: {
              Authorization: `Bearer ${serviceKey}`,
              apikey: serviceKey,
              'Cache-Control': 'no-cache, no-store',
            },
          },
        );
        if (res.ok) {
          return Buffer.from(await res.arrayBuffer());
        }
      } catch {
        markSupabaseUnreachable();
      }
    }
    return readLocalObject(safeKey);
  }

  if (driver === 's3') {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) throw new Error('S3_BUCKET must be configured when STORAGE_DRIVER=s3');
    const response = await getS3Client().send(
      new GetObjectCommand({ Bucket: bucket, Key: safeKey }),
    );
    const bytes = await response.Body?.transformToByteArray();
    if (!bytes) throw new Error('Asset body unavailable');
    return Buffer.from(bytes);
  }

  return readLocalObject(safeKey);
}

export async function privateObjectExists(storageKey: string): Promise<boolean> {
  const safeKey = sanitizeStorageKey(storageKey);
  const driver = getStorageDriver();

  if (driver === 'supabase') {
    if (!isSupabaseTemporarilyUnreachable()) {
      try {
        const { url, serviceKey, bucket } = getSupabaseStorageConfig();
        const res = await fetch(
          `${url}/storage/v1/object/info/authenticated/${encodeURIComponent(bucket)}/${encodeObjectPath(safeKey)}`,
          {
            headers: {
              Authorization: `Bearer ${serviceKey}`,
              apikey: serviceKey,
            },
          },
        );
        if (res.ok) return true;
      } catch {
        markSupabaseUnreachable();
      }
    }
    const localPath = path.join(getLocalStorageRoot(), safeKey);
    try {
      await fs.access(localPath);
      return true;
    } catch {
      return false;
    }
  }

  if (driver === 's3') {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) return false;
    try {
      await getS3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: safeKey }));
      return true;
    } catch {
      return false;
    }
  }

  const fullPath = path.join(getLocalStorageRoot(), safeKey);
  try {
    await fs.access(fullPath);
    return true;
  } catch {
    return false;
  }
}

export function getStorageDriverName(): 'local' | 's3' | 'supabase' {
  return getStorageDriver();
}

export interface ListedStorageObject {
  key: string;
  name: string;
  byteSize: number;
  mimeType: string;
  updatedAt: string | null;
}

async function listLocalRecursive(root: string, currentDir: string, out: ListedStorageObject[]) {
  let entries;
  try {
    entries = await fs.readdir(currentDir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      await listLocalRecursive(root, full, out);
    } else if (entry.isFile()) {
      const stat = await fs.stat(full);
      const rel = path.relative(root, full).replace(/\\/g, '/');
      out.push({
        key: rel,
        name: entry.name,
        byteSize: stat.size,
        mimeType: 'application/octet-stream',
        updatedAt: stat.mtime.toISOString(),
      });
    }
  }
}

async function listSupabaseRecursive(
  url: string,
  serviceKey: string,
  bucket: string,
  prefix: string,
  out: ListedStorageObject[],
  depth = 0,
): Promise<void> {
  if (depth > 4) return;
  const res = await fetch(`${url}/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      prefix,
      limit: 200,
      offset: 0,
      sortBy: { column: 'name', order: 'asc' },
    }),
  });
  if (!res.ok) return;
  const rows = (await res.json()) as Array<{
    name: string;
    id: string | null;
    updated_at: string | null;
    metadata?: { size?: number; mimetype?: string } | null;
  }>;

  for (const item of rows) {
    if (!item.name || item.name === '.emptyFolderPlaceholder') continue;
    const childPath = prefix ? `${prefix.replace(/\/+$/, '')}/${item.name}` : item.name;
    if (item.id === null) {
      await listSupabaseRecursive(url, serviceKey, bucket, childPath, out, depth + 1);
    } else {
      out.push({
        key: childPath,
        name: item.name,
        byteSize: Number(item.metadata?.size ?? 0),
        mimeType: String(item.metadata?.mimetype ?? 'application/octet-stream'),
        updatedAt: item.updated_at ?? null,
      });
    }
  }
}

export async function listPrivateObjects(prefix = ''): Promise<ListedStorageObject[]> {
  const driver = getStorageDriver();
  const cleanPrefix = prefix.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');

  if (driver === 'supabase') {
    if (!isSupabaseTemporarilyUnreachable()) {
      try {
        await ensureSupabasePrivateBucket();
        const { url, serviceKey, bucket } = getSupabaseStorageConfig();
        const out: ListedStorageObject[] = [];
        await listSupabaseRecursive(url, serviceKey, bucket, cleanPrefix, out);
        return out;
      } catch {
        markSupabaseUnreachable();
      }
    }
  }

  if (driver === 'local' || driver === 'supabase') {
    const root = getLocalStorageRoot();
    const targetDir = cleanPrefix ? path.join(root, cleanPrefix) : root;
    const out: ListedStorageObject[] = [];
    await listLocalRecursive(root, targetDir, out);
    return out;
  }

  return [];
}

export async function deletePrivateObject(storageKey: string): Promise<void> {
  const safeKey = sanitizeStorageKey(storageKey);
  const driver = getStorageDriver();

  if (driver === 'supabase') {
    if (!isSupabaseTemporarilyUnreachable()) {
      try {
        const { url, serviceKey, bucket } = getSupabaseStorageConfig();
        await fetch(
          `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(safeKey)}`,
          {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${serviceKey}`,
              apikey: serviceKey,
            },
          },
        );
      } catch {
        markSupabaseUnreachable();
      }
    }
  }

  if (driver === 's3') {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) return;
    await getS3Client().send(new DeleteObjectCommand({ Bucket: bucket, Key: safeKey }));
    return;
  }

  const fullPath = path.join(getLocalStorageRoot(), safeKey);
  try {
    await fs.unlink(fullPath);
  } catch {
    // Ignore missing files on cleanup
  }
}

export function createSignedAssetToken(payload: Omit<SignedAssetPayload, 'exp'>, ttlSeconds?: number): string {
  const ttl = ttlSeconds ?? Number(process.env.SIGNED_URL_TTL_SECONDS || 900);
  const fullPayload: SignedAssetPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + ttl,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySignedAssetToken(
  token: string,
  nowEpochSeconds = Math.floor(Date.now() / 1000),
): SignedAssetPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SignedAssetPayload;
    if (!parsed.assetId || !parsed.caseId || !parsed.userId || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp < nowEpochSeconds) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function generateSignedAssetUrl(params: {
  assetId: string;
  caseId: string;
  userId: string;
  storageKey: string;
  mimeType: string;
  ttlSeconds?: number;
}): Promise<{ url: string; expiresAt: string }> {
  const ttl = params.ttlSeconds ?? Number(process.env.SIGNED_URL_TTL_SECONDS || 900);
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();

  if (getStorageDriver() === 's3' && process.env.S3_DIRECT_PRESIGN === 'true') {
    const bucket = process.env.S3_BUCKET;
    if (bucket) {
      const cmd = new GetObjectCommand({
        Bucket: bucket,
        Key: sanitizeStorageKey(params.storageKey),
        ResponseContentType: params.mimeType,
      });
      const url = await getSignedUrl(getS3Client(), cmd, { expiresIn: ttl });
      return { url, expiresAt };
    }
  }

  const token = createSignedAssetToken(
    {
      assetId: params.assetId,
      caseId: params.caseId,
      userId: params.userId,
    },
    ttl,
  );
  return {
    url: `/api/assets/stream?token=${encodeURIComponent(token)}`,
    expiresAt,
  };
}
