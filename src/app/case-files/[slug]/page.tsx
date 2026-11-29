import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  Clock,
  FileSearch,
  Users,
  Lock,
  ShieldCheck,
  MapPin,
  Calendar,
  ChevronRight,
  Cpu,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import MarqueeTrack from '@/components/MarqueeTrack';
import { getPublishedPublicCaseBySlug } from '@/lib/seo/catalog';
import { buildCaseProductJsonLd, getSiteUrl } from '@/lib/seo/schema';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const item = await getPublishedPublicCaseBySlug(slug);
  if (!item) {
    return {
      title: 'Classified Case Not Found',
      robots: { index: false, follow: false },
    };
  }

  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}/case-files/${item.slug}`;
  const priceText = `$${(item.priceCents / 100).toFixed(2)} ${item.currency}`;

  return {
    title: `${item.title} (${item.caseNumber}) — Interactive Murder Mystery Case`,
    description: `${item.summary} Examine ${item.evidenceCount} forensic exhibits and ${item.suspectCount} suspect profiles under a ${Math.round(
      item.defaultDurationSeconds / 3600,
    )}-hour server clock. Instant digital access (${priceText}).`,
    keywords: [
      item.title,
      item.caseNumber,
      'interactive murder mystery game',
      'digital cold case file',
      ...(item.metadata?.tags ?? []),
    ],
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: `${item.title} | PROJECT X FILES — CLASSIFIED`,
      description: item.summary,
      url: canonicalUrl,
      type: 'website',
      images: [
        {
          url: '/brand/og-image.png',
          width: 1200,
          height: 630,
          alt: `${item.title} — PROJECT X FILES CLASSIFIED`,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${item.title} (${item.caseNumber})`,
      description: item.summary,
      images: ['/brand/og-image.png'],
    },
  };
}

export default async function PublicCaseDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const item = await getPublishedPublicCaseBySlug(slug);
  if (!item) notFound();

  const jsonLd = buildCaseProductJsonLd(item);
  const hours = Math.round(item.defaultDurationSeconds / 3600);

  return (
    <div className="min-h-screen text-[#f1f5f9] flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      {/* Unified Neon Lighter Cyber Dock Top Bar */}
      <header className="cyber-dock-header sticky top-0 z-30 px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
        <Link href="/" className="hover:opacity-95 transition">
          <BrandLogo
            variant="wordmark"
            size="sm"
            subtitle="NEON CYBER DOCK // CLASSIFIED CASE BRIEFING"
            className="cyborg-logo-glow"
          />
        </Link>
        <div className="flex items-center gap-2.5">
          <Link
            href="/#cases"
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-slate-800/70 hover:border-cyan-300 px-3 py-1.5 font-mono text-xs text-sky-100 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-cyan-300" /> ALL CASES
          </Link>
          <Link
            href="/#terminal-access"
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 px-4 py-1.5 font-mono text-xs font-bold text-slate-950 shadow-[0_0_20px_-5px_rgba(56,189,248,0.75)] transition"
          >
            ENTER TERMINAL <ChevronRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <div className="max-w-5xl w-full mx-auto px-5 py-8 sm:py-10 space-y-6">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="font-mono text-[11px] text-slate-300 flex items-center gap-2"
          >
            <Link href="/" className="hover:text-cyan-300 transition">
              HOME
            </Link>
            <span className="text-sky-400/50">/</span>
            <Link href="/#cases" className="hover:text-cyan-300 transition">
              CASE CATALOG
            </Link>
            <span className="text-sky-400/50">/</span>
            <span className="text-cyan-200 font-semibold">{item.caseNumber}</span>
          </nav>

          {/* Commercial Case Hero Card */}
          <article className="cyber-dock-glass rounded-2xl p-6 sm:p-8 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-cyan-400 via-indigo-400 to-teal-300" />

            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-300/50 text-cyan-100 font-semibold">
                  {item.caseNumber}
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-300/45 text-indigo-100 uppercase">
                  {item.difficulty} DIFFICULTY
                </span>
                <span className="text-slate-300 uppercase">{item.classification}</span>
              </div>

              <div className="font-mono text-xl font-bold text-amber-300">
                ${(item.priceCents / 100).toFixed(2)}{' '}
                <span className="text-xs font-normal text-slate-300">{item.currency}</span>
              </div>
            </div>

            <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
              {item.title}
            </h1>
            {item.subtitle && <p className="text-base text-cyan-200 mt-1.5">{item.subtitle}</p>}

            <p className="mt-5 text-sm sm:text-base text-slate-200 leading-relaxed">
              {item.summary}
            </p>

            <div className="mt-5 flex flex-wrap gap-5 font-mono text-xs text-slate-200">
              {item.incidentLocation && (
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-cyan-300" /> {item.incidentLocation}
                </span>
              )}
              {item.incidentDate && (
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-amber-300" /> {item.incidentDate}
                </span>
              )}
              {item.victimName && (
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-rose-300" /> Victim: {item.victimName}
                </span>
              )}
            </div>

            {/* Key Specifications Grid (Cyber Dock KPI Tiles) */}
            <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="cyber-kpi rounded-xl p-3.5">
                <div className="font-mono text-[10px] text-sky-200/80 flex items-center gap-1.5">
                  <FileSearch className="w-3.5 h-3.5 text-cyan-300" /> EXHIBITS
                </div>
                <div className="font-mono text-xl font-bold text-white mt-1">
                  {item.evidenceCount}
                </div>
              </div>
              <div className="cyber-kpi rounded-xl p-3.5">
                <div className="font-mono text-[10px] text-sky-200/80 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-amber-300" /> PROFILES
                </div>
                <div className="font-mono text-xl font-bold text-white mt-1">
                  {item.suspectCount}
                </div>
              </div>
              <div className="cyber-kpi rounded-xl p-3.5">
                <div className="font-mono text-[10px] text-sky-200/80 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-indigo-300" /> SERVER CLOCK
                </div>
                <div className="font-mono text-xl font-bold text-white mt-1">{hours} HOURS</div>
              </div>
              <div className="cyber-kpi rounded-xl p-3.5">
                <div className="font-mono text-[10px] text-sky-200/80 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-emerald-300" /> SEALED VAULTS
                </div>
                <div className="font-mono text-xl font-bold text-white mt-1">
                  {item.hiddenClueCount}
                </div>
              </div>
            </div>

            {/* Archive Formats Included — Dual-Row Kinetic Marquee */}
            <div className="mt-6 pt-5 border-t border-sky-400/20 space-y-4">
              <div>
                <h2 className="font-mono text-xs uppercase tracking-wider text-cyan-200 mb-2 flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-cyan-300" /> INCLUDED EVIDENCE ARCHIVES
                </h2>
                <MarqueeTrack
                  direction="left"
                  speedSeconds={26}
                  gap="0.6rem"
                  pauseOnHover
                  fadeEdges
                  ariaLabel="Included Evidence Archives"
                  className="py-1"
                >
                  {Array.from(
                    { length: Math.max(8, item.sections.length) },
                    (_, idx) => item.sections[idx % Math.max(1, item.sections.length)] ?? 'evidence',
                  ).map((sec, idx) => (
                    <span
                      key={`${sec}-${idx}`}
                      className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase px-3 py-1.5 rounded-full border border-cyan-300/35 bg-slate-900/60 text-sky-100 whitespace-nowrap shrink-0"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />
                      {sec.replace(/_/g, ' ')}
                    </span>
                  ))}
                </MarqueeTrack>
              </div>

              <div>
                <h2 className="font-mono text-xs uppercase tracking-wider text-amber-200 mb-2">
                  FORENSIC MEDIA FORMATS
                </h2>
                <MarqueeTrack
                  direction="right"
                  speedSeconds={24}
                  gap="0.6rem"
                  pauseOnHover
                  fadeEdges
                  ariaLabel="Forensic Media Formats"
                  className="py-1"
                >
                  {Array.from(
                    { length: Math.max(8, item.viewerTypes.length) },
                    (_, idx) => item.viewerTypes[idx % Math.max(1, item.viewerTypes.length)] ?? 'pdf',
                  ).map((vt, idx) => (
                    <span
                      key={`${vt}-${idx}`}
                      className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase px-3 py-1.5 rounded-full border border-amber-300/40 bg-amber-500/15 text-amber-100 whitespace-nowrap shrink-0"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                      {vt.replace(/_/g, ' ')}
                    </span>
                  ))}
                </MarqueeTrack>
              </div>
            </div>

            {/* Commercial Conversion CTA */}
            <div className="mt-8 pt-6 border-t border-sky-400/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <div className="font-mono text-xs text-emerald-300 font-semibold">
                  INSTANT BROWSER ACCESS · AUTO-SAVE ENABLED · ZERO SPOILERS
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  Sign in or issue a free Investigator Badge to unlock and launch this dossier inside
                  the forensic terminal.
                </p>
              </div>
              <Link
                href="/#terminal-access"
                className="cyber-dock-pill inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-indigo-400 hover:brightness-110 px-6 py-3 font-mono text-xs font-bold uppercase tracking-[0.14em] text-slate-950 shadow-[0_0_24px_-4px_rgba(56,189,248,0.75)] transition shrink-0"
              >
                UNLOCK &amp; INVESTIGATE CASE <ChevronRight className="w-4 h-4" />
              </Link>
            </div>
          </article>
        </div>
      </main>
    </div>
  );
}
