import { ensureSeeded } from '@/lib/db/seed';
import { getCurrentUser, isAdmin } from '@/lib/auth';
import {
  getMasterHostProtocol,
  toPublicHostProtocolStatus,
} from '@/lib/security/master-host';
import AdminCmsWorkspace from '@/components/admin/AdminCmsWorkspace';
import AdminLoginGate from '@/components/admin/AdminLoginGate';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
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
      />
    );
  }

  return <AdminCmsWorkspace adminUser={user} />;
}
