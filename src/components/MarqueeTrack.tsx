import React from 'react';

interface MarqueeTrackProps {
  children: React.ReactNode;
  direction?: 'left' | 'right';
  speedSeconds?: number;
  gap?: string;
  pauseOnHover?: boolean;
  fadeEdges?: boolean;
  className?: string;
  ariaLabel?: string;
}

/**
 * Hardware-accelerated CSS infinite scroll marquee.
 * - Uses identical flex groups with matched trailing padding for pixel-perfect loop continuity.
 * - Keeps primary DOM track semantic/crawlable while marking the loop clone aria-hidden="true".
 * - Automatically pauses on hover/focus and degrades cleanly under prefers-reduced-motion.
 */
export default function MarqueeTrack({
  children,
  direction = 'left',
  speedSeconds = 32,
  gap = '1.25rem',
  pauseOnHover = true,
  fadeEdges = true,
  className = '',
  ariaLabel,
}: MarqueeTrackProps) {
  const style = {
    '--marquee-duration': `${speedSeconds}s`,
    '--marquee-gap': gap,
  } as React.CSSProperties;

  return (
    <div
      role={ariaLabel ? 'region' : undefined}
      aria-label={ariaLabel}
      data-pause-on-hover={pauseOnHover ? 'true' : 'false'}
      style={style}
      className={`cyborg-marquee-viewport ${fadeEdges ? 'cyborg-marquee-fade' : ''} ${className}`}
    >
      <div className="cyborg-marquee-track" data-direction={direction}>
        <div className="cyborg-marquee-group">{children}</div>
        <div className="cyborg-marquee-group cyborg-marquee-clone" aria-hidden="true">
          {children}
        </div>
      </div>
    </div>
  );
}
