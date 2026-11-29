import { ensureSeeded } from '@/lib/db/seed';
import { getCurrentUser, isAdmin } from '@/lib/auth';
import {
  getMasterHostProtocol,
  toPublicHostProtocolStatus,
} from '@/lib/security/master-host';
import AdminLoginGate from '@/components/admin/AdminLoginGate';
import MasterHostingPortalShell from '@/components/admin/MasterHostingPortalShell';

export const dynamic = 'force-dynamic';

export default async function MasterHostingPage() {
  await ensureSeeded();
  const [user, protocol] = await Promise.all([
    getCurrentUser(),
    getMasterHostProtocol(),
  ]);

  if (!user || !isAdmin(user)) {
    return (
      <AdminLoginGate
        currentUser={user}
        hostStatus={toPublicHostProtocolStatus(protocol)}
        redirectTo="/admin/master-hosting"
      />
    );
  }

  return <MasterHostingPortalShell adminUser={user} />;
}
