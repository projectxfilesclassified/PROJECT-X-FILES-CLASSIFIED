import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

/**
 * Single Admin Portal enforcement:
 * Legacy /admin/master-hosting bookmarks redirect straight into the unified /admin portal
 * with the live Master Hosting & Security Control Center tab active.
 */
export default function MasterHostingRedirectPage() {
  redirect('/admin?tab=host');
}
