import { ensureSeeded } from '@/lib/db/seed';
import { getCurrentUser } from '@/lib/auth';
import { getPublishedPublicCases } from '@/lib/seo/catalog';
import { buildHomeJsonLd } from '@/lib/seo/schema';
import {
  getMasterHostProtocol,
  toPublicHostProtocolStatus,
} from '@/lib/security/master-host';
import CaseLibraryClient from '@/components/CaseLibraryClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  await ensureSeeded();
  const [user, publicCases, protocol] = await Promise.all([
    getCurrentUser(),
    getPublishedPublicCases(),
    getMasterHostProtocol(),
  ]);

  const jsonLd = buildHomeJsonLd(publicCases);
  const hostStatus = toPublicHostProtocolStatus(protocol);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <CaseLibraryClient
        initialUser={user}
        publicCases={publicCases}
        initialHostStatus={hostStatus}
      />
    </>
  );
}
