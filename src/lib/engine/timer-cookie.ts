import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import type { InvestigationSessionStatus } from '@/lib/types';

export const TIMER_PROOF_COOKIE_NAME = 'casefiles_timer_sync';

export interface TimerProofEntry {
  uid: string;
  cid: string;
  sid: string;
  st: InvestigationSessionStatus;
  sa: string | null; // startedAt ISO
  da: string | null; // deadlineAt ISO
  bd: number; // baseDurationSeconds
  ext: number; // totalExtensionSeconds
  sub: string | null; // submittedAt ISO
  failed: boolean;
  acc?: boolean; // disclaimer accepted at least once for this case
  ren: number; // renewal epoch ms (0 if never renewed)
  ts: number; // last updated epoch ms
}

interface TimerProofBag {
  v: 1;
  entries: Record<string, TimerProofEntry>;
}

function getTimerProofSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    'dev-case-files-session-secret-change-in-production-9f8a7b6c'
  );
}

export function signTimerProofBag(bag: TimerProofBag): string {
  const payloadB64 = Buffer.from(JSON.stringify(bag), 'utf8').toString('base64url');
  const data = `pxt1.${payloadB64}`;
  const sig = crypto.createHmac('sha256', getTimerProofSecret()).update(data).digest('hex');
  return `${data}.${sig}`;
}

export function verifyTimerProofBag(raw: string): TimerProofBag | null {
  const parts = raw.split('.');
  if (parts.length !== 3 || parts[0] !== 'pxt1') return null;
  const [, payloadB64, sigHex] = parts;
  if (!payloadB64 || !sigHex) return null;

  const expectedHex = crypto
    .createHmac('sha256', getTimerProofSecret())
    .update(`pxt1.${payloadB64}`)
    .digest('hex');

  const sigBuf = Buffer.from(sigHex, 'hex');
  const expBuf = Buffer.from(expectedHex, 'hex');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as TimerProofBag;
    if (parsed?.v !== 1 || !parsed.entries || typeof parsed.entries !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function readTimerProofCookie(
  userId: string,
  caseId: string,
): Promise<TimerProofEntry | null> {
  if (process.env.NODE_ENV === 'test') return null;
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(TIMER_PROOF_COOKIE_NAME)?.value;
    if (!raw) return null;
    const bag = verifyTimerProofBag(raw);
    if (!bag) return null;
    const entry = bag.entries[`${userId}:${caseId}`];
    if (!entry || entry.uid !== userId || entry.cid !== caseId) return null;
    return entry;
  } catch {
    return null;
  }
}

export async function writeTimerProofCookie(entry: TimerProofEntry): Promise<void> {
  if (process.env.NODE_ENV === 'test') return;
  try {
    const cookieStore = await cookies();
    const existingRaw = cookieStore.get(TIMER_PROOF_COOKIE_NAME)?.value;
    const existingBag = existingRaw ? verifyTimerProofBag(existingRaw) : null;
    const entries: Record<string, TimerProofEntry> = { ...(existingBag?.entries ?? {}) };
    entries[`${entry.uid}:${entry.cid}`] = entry;

    // Keep cookie compact (max 8 most recent user-case entries)
    const keys = Object.keys(entries);
    if (keys.length > 8) {
      keys
        .sort((a, b) => (entries[a]?.ts ?? 0) - (entries[b]?.ts ?? 0))
        .slice(0, keys.length - 8)
        .forEach((k) => delete entries[k]);
    }

    const token = signTimerProofBag({ v: 1, entries });
    cookieStore.set(TIMER_PROOF_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
  } catch {
    // Ignore outside Next.js request context (e.g. CLI scripts/tests)
  }
}
