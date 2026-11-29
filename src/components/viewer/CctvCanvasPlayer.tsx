'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  AlertTriangle,
  Video,
  Eye,
} from 'lucide-react';
import type { CctvReelPayload } from '@/lib/db/asset-generators';
import type { CctvReelEvent } from '@/lib/types';

type VisualMode = 'standard' | 'ir' | 'thermal';

function addSecondsToClock(startClock: string, offsetSec: number): string {
  const parts = startClock.split(':').map(Number);
  const total =
    (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0) + Math.floor(offsetSec);
  const h = Math.floor(total / 3600) % 24;
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function CctvCanvasPlayer({
  assetUrl,
  mimeType,
  fallbackMarkers,
}: {
  assetUrl: string;
  mimeType: string;
  fallbackMarkers?: CctvReelEvent[];
}) {
  const isNativeVideo = mimeType.startsWith('video/');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [reel, setReel] = useState<CctvReelPayload | null>(null);
  const [loadError, setLoadError] = useState('');
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [visualMode, setVisualMode] = useState<VisualMode>('standard');

  // Load signed telemetry reel JSON for procedural forensic CCTV feeds
  useEffect(() => {
    if (isNativeVideo) return;
    let cancelled = false;
    setLoadError('');
    fetch(assetUrl, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to stream signed CCTV telemetry.');
        return res.json();
      })
      .then((data: CctvReelPayload) => {
        if (!cancelled) {
          setReel(data);
          setCurrentSec(0);
          setPlaying(false);
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Stream failed.');
      });
    return () => {
      cancelled = true;
    };
  }, [assetUrl, isNativeVideo]);

  // Animation loop for forensic CCTV telemetry canvas
  useEffect(() => {
    if (isNativeVideo || !reel || !playing) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = ((now - lastTs) / 1000) * speed;
      lastTs = now;
      setCurrentSec((prev) => {
        const next = prev + dt;
        if (next >= reel.durationSeconds) {
          setPlaying(false);
          return reel.durationSeconds;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isNativeVideo, reel, playing, speed]);

  // Draw current CCTV frame
  useEffect(() => {
    if (isNativeVideo || !reel || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;

    // Background IR / thermal / sapphire cyber camera feed
    ctx.fillStyle =
      visualMode === 'ir'
        ? '#041a14'
        : visualMode === 'thermal'
          ? '#120829'
          : reel.lightingMode === 'ir_night'
            ? '#071224'
            : '#0a162c';
    ctx.fillRect(0, 0, w, h);

    // Subtle forensic calibration grid
    ctx.strokeStyle =
      visualMode === 'ir'
        ? 'rgba(52, 211, 153, 0.08)'
        : visualMode === 'thermal'
          ? 'rgba(167, 139, 250, 0.09)'
          : 'rgba(56, 189, 248, 0.07)';
    ctx.lineWidth = 1;
    for (let x = 40; x < w; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 40; y < h; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Architectural perspective corridor lines
    ctx.strokeStyle =
      visualMode === 'ir'
        ? 'rgba(74, 222, 128, 0.34)'
        : visualMode === 'thermal'
          ? 'rgba(192, 132, 252, 0.32)'
          : 'rgba(56, 189, 248, 0.3)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(110, 80, w - 220, h - 160);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(110, 80);
    ctx.moveTo(w, 0);
    ctx.lineTo(w - 110, 80);
    ctx.moveTo(0, h);
    ctx.lineTo(110, h - 80);
    ctx.moveTo(w, h);
    ctx.lineTo(w - 110, h - 80);
    ctx.stroke();

    // Door / Gate reference outline
    ctx.strokeStyle =
      visualMode === 'thermal' ? 'rgba(251, 191, 36, 0.6)' : 'rgba(56, 189, 248, 0.55)';
    ctx.strokeRect(w * 0.74, h * 0.34, 88, 145);
    ctx.fillStyle =
      visualMode === 'thermal' ? 'rgba(253, 224, 71, 0.85)' : 'rgba(125, 211, 252, 0.85)';
    ctx.font = '10px monospace';
    ctx.fillText(reel.corridorLabel, w * 0.64, h * 0.31);

    // Subtle procedural sensor grain & scanlines
    ctx.fillStyle = 'rgba(255,255,255,0.025)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // Active motion tracks at currentSec
    let motionDetected = false;
    for (const track of reel.tracks) {
      if (currentSec < track.startSec || currentSec > track.endSec) continue;
      motionDetected = true;
      const progress = Math.max(
        0,
        Math.min(1, (currentSec - track.startSec) / Math.max(0.1, track.endSec - track.startSec)),
      );
      const cx = (track.fromX + (track.toX - track.fromX) * progress) * w;
      const cy = (track.fromY + (track.toY - track.fromY) * progress) * h;

      if (track.kind === 'person') {
        if (visualMode === 'thermal') {
          // Thermal heat bloom aura
          const grad = ctx.createRadialGradient(cx, cy - 8, 6, cx, cy - 8, 46);
          grad.addColorStop(0, 'rgba(251, 191, 36, 0.92)');
          grad.addColorStop(0.55, 'rgba(244, 63, 94, 0.55)');
          grad.addColorStop(1, 'rgba(139, 92, 246, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx, cy - 8, 46, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle =
          visualMode === 'ir'
            ? 'rgba(134, 239, 172, 0.9)'
            : visualMode === 'thermal'
              ? 'rgba(254, 240, 138, 0.95)'
              : 'rgba(224, 242, 254, 0.88)';
        ctx.beginPath();
        ctx.arc(cx, cy - 36, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(cx - 14, cy - 24, 28, 44);
        ctx.fillRect(cx - 12, cy + 20, 9, 26);
        ctx.fillRect(cx + 3, cy + 20, 9, 26);
        // Satchel outline
        ctx.fillStyle = visualMode === 'thermal' ? '#fb7185' : '#38bdf8';
        ctx.fillRect(cx + 12, cy - 6, 14, 16);
      } else if (track.kind === 'vehicle') {
        ctx.fillStyle =
          visualMode === 'thermal'
            ? 'rgba(251, 146, 60, 0.85)'
            : visualMode === 'ir'
              ? 'rgba(134, 239, 172, 0.78)'
              : 'rgba(186, 230, 253, 0.78)';
        ctx.fillRect(cx - 46, cy - 16, 92, 30);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(cx - 28, cy - 12, 46, 12);
        ctx.fillStyle = currentSec >= 20 && currentSec <= 33 ? '#475569' : '#f43f5e';
        ctx.fillRect(cx - 46, cy - 10, 5, 16);
      } else if (track.kind === 'door_flash') {
        ctx.fillStyle = 'rgba(52, 211, 153, 0.9)';
        ctx.beginPath();
        ctx.arc(cx, cy, 10 + Math.sin(currentSec * 14) * 4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (track.alertBox) {
        ctx.strokeStyle = '#fb7185';
        ctx.lineWidth = 1.75;
        ctx.strokeRect(cx - 34, cy - 54, 72, 106);
        ctx.fillStyle = 'rgba(225, 29, 72, 0.92)';
        ctx.fillRect(cx - 34, cy - 70, 185, 16);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(track.label, cx - 30, cy - 58);
      }
    }

    // Camera OSD HUD (Cyber Dock frosted boxes)
    ctx.fillStyle = 'rgba(8, 17, 36, 0.8)';
    ctx.fillRect(14, 14, 344, 46);
    ctx.fillRect(w - 236, 14, 222, 46);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1;
    ctx.strokeRect(14, 14, 344, 46);
    ctx.strokeRect(w - 236, 14, 222, 46);

    ctx.fillStyle = '#f0f9ff';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(reel.cameraId, 24, 33);
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '10px monospace';
    ctx.fillText(reel.location, 24, 50);

    const liveClock = addSecondsToClock(reel.startClock, currentSec);
    ctx.fillStyle = motionDetected ? '#fda4af' : '#6ee7b7';
    ctx.font = 'bold 12px monospace';
    ctx.fillText(`${reel.recordedDate} ${liveClock}`, w - 224, 33);
    ctx.fillStyle = motionDetected ? '#fb7185' : '#94a3b8';
    ctx.font = '10px monospace';
    ctx.fillText(
      motionDetected
        ? '● MOTION ALERT DETECTED'
        : `● REC ${reel.fps}FPS  ${speed.toFixed(2)}X  ${visualMode.toUpperCase()}`,
      w - 224,
      50,
    );
  }, [isNativeVideo, reel, currentSec, speed, visualMode]);

  if (isNativeVideo) {
    const nativeMarkers = fallbackMarkers ?? [];
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-sky-400/30 bg-slate-950/90 overflow-hidden relative shadow-lg">
          <video
            ref={videoRef}
            src={assetUrl}
            controls
            className="w-full max-h-[440px] bg-slate-950"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-400/25 bg-slate-900/65 px-3.5 py-2.5 font-mono text-xs">
          <span className="text-sky-200/80 uppercase tracking-wider text-[11px]">
            PLAYBACK SPEED:
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[0.25, 0.5, 1, 1.5, 2].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setSpeed(r);
                  if (videoRef.current) videoRef.current.playbackRate = r;
                }}
                className={`cyber-dock-pill px-2.5 py-1 rounded-lg border text-[11px] cursor-pointer ${
                  speed === r
                    ? 'cyber-dock-pill-active font-bold'
                    : 'border-sky-400/25 bg-slate-800/70 text-slate-300 hover:text-white'
                }`}
              >
                {r}x
              </button>
            ))}
          </div>
        </div>
        {nativeMarkers.length > 0 && (
          <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-3.5">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 mb-2 flex items-center gap-1.5">
              <Video className="w-3.5 h-3.5 text-cyan-300" />
              FORENSIC EVENT MARKERS (CLICK TO SEEK)
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {nativeMarkers.map((m, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = m.second;
                      void videoRef.current.play();
                    }
                  }}
                  className="text-left rounded-xl border border-sky-400/25 bg-slate-900/70 hover:border-cyan-300/60 px-3 py-2 transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-white">{m.label}</span>
                    <span className="text-cyan-300">+{m.second}s</span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1">{m.description}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="rounded-xl border border-rose-400/55 bg-rose-500/15 p-6 font-mono text-xs text-rose-100">
        {loadError}
      </div>
    );
  }

  if (!reel) {
    return (
      <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-12 text-center font-mono text-xs text-sky-200 animate-pulse">
        BUFFERING SIGNED CCTV ARCHIVE STREAM...
      </div>
    );
  }

  const markers = reel.markers?.length ? reel.markers : fallbackMarkers ?? [];

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-sky-400/35 bg-slate-950/90 overflow-hidden shadow-[0_0_24px_rgba(56,189,248,0.14)]">
        <canvas ref={canvasRef} width={760} height={400} className="w-full h-auto block" />
      </div>

      {/* Forensic Scrubber & Transport Controls */}
      <div className="rounded-xl border border-sky-400/25 bg-slate-900/65 p-3.5 space-y-3">
        <div className="relative pt-1">
          {/* Overlaid Forensic Marker Pins on Timeline Bar */}
          {markers.length > 0 && reel.durationSeconds > 0 && (
            <div className="relative h-2.5 mb-1">
              {markers.map((m, idx) => {
                const pct = Math.max(0, Math.min(100, (m.second / reel.durationSeconds) * 100));
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setCurrentSec(m.second);
                      setPlaying(true);
                    }}
                    style={{ left: `${pct}%` }}
                    title={`${m.label} (+${m.second}s)`}
                    className={`absolute top-0 -translate-x-1/2 w-2.5 h-2.5 rounded-full border border-slate-950 cursor-pointer transition hover:scale-125 ${
                      m.severity === 'critical'
                        ? 'bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]'
                        : m.severity === 'alert'
                          ? 'bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.8)]'
                          : 'bg-cyan-300'
                    }`}
                  />
                );
              })}
            </div>
          )}

          <input
            type="range"
            min={0}
            max={reel.durationSeconds}
            step={0.1}
            value={currentSec}
            onChange={(e) => setCurrentSec(parseFloat(e.target.value))}
            className="w-full accent-cyan-400 cursor-pointer"
          />
          <div className="flex justify-between font-mono text-[10px] text-slate-300 mt-0.5">
            <span>{reel.startClock} UTC</span>
            <span className="text-cyan-200 font-semibold">
              +{currentSec.toFixed(1)}s / {reel.durationSeconds}s
            </span>
            <span>{addSecondsToClock(reel.startClock, reel.durationSeconds)} UTC</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:brightness-110 px-3.5 py-1.5 font-mono text-xs font-bold text-slate-950 cursor-pointer"
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {playing ? 'PAUSE' : 'PLAY'}
            </button>
            <button
              type="button"
              onClick={() => setCurrentSec((s) => Math.max(0, s - 1))}
              className="cyber-dock-pill rounded-xl border border-sky-400/25 bg-slate-800/75 px-2.5 py-1.5 font-mono text-xs text-sky-100 hover:border-cyan-300 cursor-pointer"
              title="Step Back 1s"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setCurrentSec((s) => Math.min(reel.durationSeconds, s + 1))}
              className="cyber-dock-pill rounded-xl border border-sky-400/25 bg-slate-800/75 px-2.5 py-1.5 font-mono text-xs text-sky-100 hover:border-cyan-300 cursor-pointer"
              title="Step Forward 1s"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPlaying(false);
                setCurrentSec(0);
              }}
              className="cyber-dock-pill rounded-xl border border-sky-400/25 bg-slate-800/75 px-2.5 py-1.5 font-mono text-xs text-sky-100 hover:border-cyan-300 cursor-pointer"
              title="Reset Feed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
            {[0.25, 0.5, 1, 2].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setSpeed(r)}
                className={`cyber-dock-pill px-2.5 py-1 rounded-lg border cursor-pointer ${
                  speed === r
                    ? 'cyber-dock-pill-active font-bold'
                    : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                }`}
              >
                {r}x
              </button>
            ))}

            <span className="text-sky-400/35 px-0.5">|</span>

            {(
              [
                ['standard', 'STD'],
                ['ir', 'IR NIGHT'],
                ['thermal', 'THERMAL'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setVisualMode(mode)}
                className={`cyber-dock-pill inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border cursor-pointer ${
                  visualMode === mode
                    ? mode === 'ir'
                      ? 'border-emerald-400/75 bg-emerald-500/25 text-emerald-100 font-semibold'
                      : mode === 'thermal'
                        ? 'border-amber-300/75 bg-amber-500/25 text-amber-100 font-semibold'
                        : 'cyber-dock-pill-active font-semibold'
                    : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:text-white'
                }`}
              >
                <Eye className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Forensic Incident Markers */}
      {markers.length > 0 && (
        <div className="rounded-xl border border-sky-400/25 bg-slate-900/60 p-3.5">
          <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-cyan-200 mb-2.5 flex items-center gap-1.5">
            <Video className="w-3.5 h-3.5 text-cyan-300" />
            FORENSIC EVENT MARKERS (CLICK TO JUMP &amp; PLAY)
          </div>
          <div className="grid sm:grid-cols-2 gap-2">
            {markers.map((m, i) => {
              const isNear = Math.abs(currentSec - m.second) <= 2.5;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setCurrentSec(m.second);
                    setPlaying(true);
                  }}
                  className={`text-left rounded-xl border px-3 py-2.5 transition cursor-pointer ${
                    isNear
                      ? 'border-cyan-300/80 bg-cyan-500/20 shadow-[0_0_16px_rgba(34,211,238,0.2)]'
                      : m.severity === 'critical'
                        ? 'border-rose-400/50 bg-rose-500/12 hover:bg-rose-500/20'
                        : m.severity === 'alert'
                          ? 'border-amber-300/45 bg-amber-500/10 hover:bg-amber-500/20'
                          : 'border-sky-400/25 bg-slate-900/70 hover:border-cyan-300/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-white flex items-center gap-1.5">
                      {m.severity === 'critical' && (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
                      )}
                      {m.label}
                    </span>
                    <span className="text-cyan-200 font-semibold">+{m.second}s</span>
                  </div>
                  <p className="text-[11px] text-slate-300 mt-1 leading-snug">{m.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
