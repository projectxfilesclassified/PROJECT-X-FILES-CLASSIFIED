import React from 'react';
import Link from 'next/link';
import MarqueeTrack from '@/components/MarqueeTrack';

interface LogoHeaderMarqueeProps {
  /** Optional contextual telemetry tags interleaved between scrolling wordmark logos */
  telemetryItems?: string[];
  speedSeconds?: number;
}

const DEFAULT_TELEMETRY = [
  'NEURAL FORENSIC INVESTIGATION TERMINAL',
  'CLEARANCE LEVEL 5 // CLASSIFIED ARCHIVE',
  '4-HOUR TAMPER-PROOF SERVER CLOCK',
  'PRIVATE SIGNED EVIDENCE VAULT',
  'ZERO-SPOILER SERVER SCORING ENGINE',
  'MULTI-CASE INTERACTIVE MYSTERY PLATFORM',
];

/**
 * Main Body Top Header Logo Scroll Marquee.
 * Streams the official PROJECT X FILES — CLASSIFIED wordmark continuously across
 * the full header width with neon telemetry dividers and edge fade masks.
 */
export default function LogoHeaderMarquee({
  telemetryItems,
  speedSeconds = 28,
}: LogoHeaderMarqueeProps) {
  const items =
    telemetryItems && telemetryItems.length > 0 ? telemetryItems : DEFAULT_TELEMETRY;

  // Guarantee at least 6 logo+telemetry segments per track group for seamless 4K ultrawide loops
  const segments = Array.from({ length: Math.max(6, items.length) }, (_, idx) => ({
    key: `logo-seg-${idx}`,
    tag: items[idx % items.length]!,
    accent: idx % 3 === 0 ? 'cyan' : idx % 3 === 1 ? 'red' : 'amber',
  }));

  return (
    <div className="relative border-b border-[#223047]/80 bg-[#050810]/85 backdrop-blur-md overflow-hidden">
      {/* Top & bottom neon laser hairlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#22d3ee]/60 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-[#dc2626]/50 to-transparent"
      />

      <MarqueeTrack
        direction="left"
        speedSeconds={speedSeconds}
        gap="2.5rem"
        pauseOnHover
        fadeEdges
        ariaLabel="PROJECT X FILES CLASSIFIED Logo Banner"
        className="py-3.5 sm:py-4"
      >
        {segments.map((seg) => (
          <div key={seg.key} className="inline-flex items-center gap-6 sm:gap-8 shrink-0">
            <Link
              href="/"
              className="group inline-flex items-center focus:outline-none focus-visible:ring-1 focus-visible:ring-[#22d3ee] rounded"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-wordmark.png"
                alt="PROJECT X FILES — CLASSIFIED"
                className="h-9 sm:h-11 md:h-12 w-auto object-contain select-none cyborg-logo-glow group-hover:scale-[1.03] transition-transform duration-300"
              />
            </Link>

            <div className="inline-flex items-center gap-2.5 font-mono text-[10px] sm:text-[11px] tracking-[0.22em] uppercase whitespace-nowrap">
              <span
                className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                  seg.accent === 'cyan'
                    ? 'bg-[#22d3ee] shadow-[0_0_8px_#22d3ee]'
                    : seg.accent === 'red'
                      ? 'bg-[#dc2626] shadow-[0_0_8px_#dc2626]'
                      : 'bg-[#e3a74c] shadow-[0_0_8px_#e3a74c]'
                }`}
              />
              <span
                className={
                  seg.accent === 'cyan'
                    ? 'text-[#67e8f9]'
                    : seg.accent === 'red'
                      ? 'text-[#fca5a5]'
                      : 'text-[#e3a74c]'
                }
              >
                {seg.tag}
              </span>
              <span className="text-[#2c3b55] select-none">{'//'}</span>
            </div>
          </div>
        ))}
      </MarqueeTrack>
    </div>
  );
}
