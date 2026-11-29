import { ensureSeeded } from '@/lib/db/seed';
import { getCurrentUser, isAdmin } from '@/lib/auth';
import {
  getMasterHostProtocol,
  toPublicHostProtocolStatus,
} from '@/lib/security/master-host';
import AdminCmsWorkspace, { type AdminTab } from '@/components/admin/AdminCmsWorkspace';
import AdminLoginGate from '@/components/admin/AdminLoginGate';

export const dynamic = 'force-dynamic';

const VALID_TABS: readonly AdminTab[] = [
  'config',
  'suspects',
  'evidence',
  'timeline',
  'solution',
  'validate',
  'host',
  'supabase',
  'sessions',
];

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  await ensureSeeded();
  const [user, protocol, resolvedSearchParams] = await Promise.all([
    getCurrentUser(),
    getMasterHostProtocol(),
    searchParams,
  ]);

  const requestedTab = resolvedSearchParams?.tab;
  const initialTab: AdminTab = VALID_TABS.includes(requestedTab as AdminTab)
    ? (requestedTab as AdminTab)
    : 'config';

  if (!user || !isAdmin(user)) {
    const redirectTo = initialTab !== 'config' ? `/admin?tab=${initialTab}` : '/admin';
    return (
      <AdminLoginGate
        currentUser={user}
        hostStatus={toPublicHostProtocolStatus(protocol)}
        redirectTo={redirectTo}
      />
    );
  }

  return <AdminCmsWorkspace adminUser={user} initialTab={initialTab} />;
}
