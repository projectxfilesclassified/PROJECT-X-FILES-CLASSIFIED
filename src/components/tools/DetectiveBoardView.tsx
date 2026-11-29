'use client';

import React, { useRef, useState } from 'react';
import {
  Plus,
  Link2,
  Trash2,
  ZoomIn,
  ZoomOut,
  LayoutGrid,
  StickyNote,
  FileSearch,
  Users,
  X,
  Search,
  Palette,
} from 'lucide-react';
import type { ClientEvidence, ClientSuspect } from '@/lib/client-types';
import type { BoardEdge, BoardNode, BoardState } from '@/lib/types';

const EDGE_COLORS: Record<BoardEdge['color'], { stroke: string; label: string }> = {
  red: { stroke: '#fb7185', label: 'Contradiction' },
  amber: { stroke: '#fbbf24', label: 'Motive / Link' },
  cyan: { stroke: '#38bdf8', label: 'Timeline' },
  slate: { stroke: '#94a3b8', label: 'Association' },
};

const NODE_COLOR_ORDER: BoardNode['color'][] = ['cyan', 'amber', 'red', 'emerald', 'slate'];

const NODE_BORDERS: Record<BoardNode['color'], string> = {
  red: 'border-rose-400/75 bg-rose-950/65 backdrop-blur-md shadow-[0_0_20px_-6px_rgba(251,113,133,0.45)]',
  amber:
    'border-amber-300/75 bg-amber-950/60 backdrop-blur-md shadow-[0_0_20px_-6px_rgba(251,191,36,0.4)]',
  cyan: 'border-cyan-300/75 bg-cyan-950/65 backdrop-blur-md shadow-[0_0_20px_-6px_rgba(34,211,238,0.45)]',
  emerald:
    'border-emerald-300/75 bg-emerald-950/65 backdrop-blur-md shadow-[0_0_20px_-6px_rgba(52,211,153,0.4)]',
  slate:
    'border-sky-300/50 bg-slate-900/80 backdrop-blur-md shadow-[0_0_18px_-6px_rgba(56,189,248,0.3)]',
};

export default function DetectiveBoardView({
  boardState,
  allEvidence,
  suspects,
  onChangeBoard,
  onOpenEvidence,
  onOpenSuspect,
}: {
  boardState: BoardState;
  allEvidence: ClientEvidence[];
  suspects: ClientSuspect[];
  onChangeBoard: (next: BoardState) => void;
  onOpenEvidence: (id: string) => void;
  onOpenSuspect: (id: string) => void;
}) {
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<{
    nodeId: string;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const [connectFromId, setConnectFromId] = useState<string | null>(null);
  const [edgeColor, setEdgeColor] = useState<BoardEdge['color']>('red');
  const [edgeLabel, setEdgeLabel] = useState('LINKS TO');
  const [dockTab, setDockTab] = useState<'evidence' | 'suspects'>('evidence');
  const [dockQuery, setDockQuery] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const zoom = boardState.zoom || 1;

  function addNode(node: Omit<BoardNode, 'id' | 'x' | 'y'>) {
    if (node.refId && boardState.nodes.some((n) => n.refId === node.refId)) {
      return;
    }
    const count = boardState.nodes.length;
    const col = count % 4;
    const row = Math.floor(count / 4);
    const created: BoardNode = {
      ...node,
      id: `bn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      x: 48 + col * 240,
      y: 44 + row * 155,
    };
    onChangeBoard({ ...boardState, nodes: [...boardState.nodes, created] });
  }

  function addStickyNote() {
    addNode({
      type: 'note',
      title: 'INVESTIGATOR HYPOTHESIS',
      content: 'Click to type deduction, alibi overlap, or open question...',
      color: 'amber',
    });
  }

  function cycleNodeColor(nodeId: string) {
    onChangeBoard({
      ...boardState,
      nodes: boardState.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const idx = NODE_COLOR_ORDER.indexOf(n.color);
        const nextColor = NODE_COLOR_ORDER[(idx + 1) % NODE_COLOR_ORDER.length];
        return { ...n, color: nextColor };
      }),
    });
  }

  function removeNode(nodeId: string) {
    onChangeBoard({
      ...boardState,
      nodes: boardState.nodes.filter((n) => n.id !== nodeId),
      edges: boardState.edges.filter((e) => e.fromNodeId !== nodeId && e.toNodeId !== nodeId),
    });
    if (connectFromId === nodeId) setConnectFromId(null);
  }

  function removeEdge(edgeId: string) {
    onChangeBoard({
      ...boardState,
      edges: boardState.edges.filter((e) => e.id !== edgeId),
    });
  }

  function handleNodeClickForConnect(targetId: string) {
    if (!connectFromId) return;
    if (connectFromId === targetId) {
      setConnectFromId(null);
      return;
    }
    const edge: BoardEdge = {
      id: `be-${Date.now().toString(36)}`,
      fromNodeId: connectFromId,
      toNodeId: targetId,
      label: edgeLabel.trim() || EDGE_COLORS[edgeColor].label,
      color: edgeColor,
    };
    onChangeBoard({ ...boardState, edges: [...boardState.edges, edge] });
    setConnectFromId(null);
  }

  function handlePointerDownNode(e: React.PointerEvent, node: BoardNode) {
    if (connectFromId) {
      e.stopPropagation();
      handleNodeClickForConnect(node.id);
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('button, textarea, input')) return;

    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = (e.clientX - rect.left + (canvasRef.current?.scrollLeft ?? 0)) / zoom;
    const pointerY = (e.clientY - rect.top + (canvasRef.current?.scrollTop ?? 0)) / zoom;
    setDragging({
      nodeId: node.id,
      offsetX: pointerX - node.x,
      offsetY: pointerY - node.y,
    });
  }

  function handlePointerMoveCanvas(e: React.PointerEvent) {
    if (!dragging || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const pointerX = (e.clientX - rect.left + canvasRef.current.scrollLeft) / zoom;
    const pointerY = (e.clientY - rect.top + canvasRef.current.scrollTop) / zoom;

    const nx = Math.max(12, Math.round(pointerX - dragging.offsetX));
    const ny = Math.max(12, Math.round(pointerY - dragging.offsetY));

    onChangeBoard({
      ...boardState,
      nodes: boardState.nodes.map((n) => (n.id === dragging.nodeId ? { ...n, x: nx, y: ny } : n)),
    });
  }

  function handleDropFromDock(e: React.DragEvent) {
    e.preventDefault();
    const payload = e.dataTransfer.getData('application/x-casefiles-card');
    if (!payload || !canvasRef.current) return;
    try {
      const parsed = JSON.parse(payload) as { kind: 'evidence' | 'suspect'; id: string };
      const rect = canvasRef.current.getBoundingClientRect();
      const x = Math.max(
        16,
        Math.round((e.clientX - rect.left + canvasRef.current.scrollLeft) / zoom - 95),
      );
      const y = Math.max(
        16,
        Math.round((e.clientY - rect.top + canvasRef.current.scrollTop) / zoom - 45),
      );

      if (parsed.kind === 'evidence') {
        const ev = allEvidence.find((item) => item.id === parsed.id);
        if (!ev) return;
        const created: BoardNode = {
          id: `bn-${Date.now().toString(36)}`,
          type: 'evidence',
          refId: ev.id,
          code: ev.evidenceCode,
          title: ev.title,
          subtitle: ev.viewerType.toUpperCase(),
          x,
          y,
          color: ev.isHiddenClue ? 'emerald' : 'cyan',
        };
        onChangeBoard({
          ...boardState,
          nodes: boardState.nodes.some((n) => n.refId === ev.id)
            ? boardState.nodes
            : [...boardState.nodes, created],
        });
      } else {
        const sus = suspects.find((item) => item.id === parsed.id);
        if (!sus) return;
        const created: BoardNode = {
          id: `bn-${Date.now().toString(36)}`,
          type: 'suspect',
          refId: sus.id,
          code: sus.suspectCode,
          title: sus.fullName,
          subtitle: sus.occupation,
          x,
          y,
          color: 'red',
        };
        onChangeBoard({
          ...boardState,
          nodes: boardState.nodes.some((n) => n.refId === sus.id)
            ? boardState.nodes
            : [...boardState.nodes, created],
        });
      }
    } catch {
      // ignore invalid drag payload
    }
  }

  function autoArrange() {
    const arranged = boardState.nodes.map((n, idx) => ({
      ...n,
      x: 42 + (idx % 4) * 245,
      y: 42 + Math.floor(idx / 4) * 165,
    }));
    onChangeBoard({ ...boardState, nodes: arranged });
  }

  function clearBoard() {
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    onChangeBoard({ ...boardState, nodes: [], edges: [] });
    setConnectFromId(null);
    setConfirmClear(false);
  }

  const dockQ = dockQuery.trim().toLowerCase();
  const visibleDockEvidence = allEvidence.filter(
    (ev) =>
      !dockQ ||
      ev.evidenceCode.toLowerCase().includes(dockQ) ||
      ev.title.toLowerCase().includes(dockQ),
  );
  const visibleDockSuspects = suspects.filter(
    (sus) =>
      !dockQ ||
      sus.suspectCode.toLowerCase().includes(dockQ) ||
      sus.fullName.toLowerCase().includes(dockQ) ||
      sus.occupation.toLowerCase().includes(dockQ),
  );

  return (
    <div className="space-y-3">
      {/* Board Toolbar */}
      <div className="cyber-dock-glass rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-cyan-200">
              INTERACTIVE EVIDENCE CONNECTION BOARD
            </span>
            <span className="px-2 py-0.5 rounded-full border border-sky-400/25 bg-slate-900/70 font-mono text-[10px] text-sky-200">
              {boardState.nodes.length} NODES · {boardState.edges.length} STRINGS
            </span>
          </div>
          <div className="text-xs text-slate-300 mt-0.5">
            Drag exhibits or suspects onto the canvas, color-code cards, and wire forensic strings.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addStickyNote}
            className="cyber-dock-pill inline-flex items-center gap-1.5 rounded-xl border border-amber-300/55 bg-amber-500/20 hover:bg-amber-500/30 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-100 cursor-pointer"
          >
            <StickyNote className="w-3.5 h-3.5" /> + HYPOTHESIS NOTE
          </button>

          <div className="flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-slate-900/70 px-2.5 py-1.5">
            <span className="font-mono text-[10px] text-sky-200/80">STRING:</span>
            {(['red', 'amber', 'cyan', 'slate'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setEdgeColor(c)}
                className={`w-4 h-4 rounded-full border-2 cursor-pointer transition ${
                  edgeColor === c ? 'border-white scale-110' : 'border-transparent opacity-60'
                }`}
                style={{ backgroundColor: EDGE_COLORS[c].stroke }}
                title={EDGE_COLORS[c].label}
              />
            ))}
            <input
              type="text"
              value={edgeLabel}
              onChange={(e) => setEdgeLabel(e.target.value)}
              className="ml-1 w-24 bg-transparent font-mono text-[10px] text-white border-b border-sky-400/40 focus:border-cyan-300 focus:outline-none"
              placeholder="Edge label"
            />
          </div>

          <button
            type="button"
            onClick={autoArrange}
            className="rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 p-1.5 text-sky-100 cursor-pointer"
            title="Auto-Arrange Grid"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeBoard({ ...boardState, zoom: Math.max(0.6, +(zoom - 0.1).toFixed(2)) })
            }
            className="rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 p-1.5 text-sky-100 cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono text-[11px] text-cyan-200 w-10 text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() =>
              onChangeBoard({ ...boardState, zoom: Math.min(1.4, +(zoom + 0.1).toFixed(2)) })
            }
            className="rounded-xl border border-sky-400/30 bg-slate-800/75 hover:border-cyan-300 p-1.5 text-sky-100 cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          {boardState.nodes.length > 0 && (
            <button
              type="button"
              onClick={clearBoard}
              onBlur={() => setConfirmClear(false)}
              className={`rounded-xl border px-2.5 py-1.5 font-mono text-[10px] cursor-pointer transition ${
                confirmClear
                  ? 'border-rose-400 bg-rose-500/30 text-white font-bold'
                  : 'border-sky-400/25 bg-slate-800/75 text-slate-300 hover:border-rose-400/60 hover:text-rose-200'
              }`}
            >
              {confirmClear ? 'CONFIRM CLEAR?' : 'CLEAR'}
            </button>
          )}
        </div>
      </div>

      {connectFromId && (
        <div className="rounded-xl border border-rose-400/70 bg-rose-500/20 px-4 py-2.5 font-mono text-xs text-rose-100 flex items-center justify-between gap-2">
          <span>
            LINK MODE ACTIVE — Click any destination card on the board to attach a “{edgeLabel}”
            string.
          </span>
          <button
            type="button"
            onClick={() => setConnectFromId(null)}
            className="underline text-white cursor-pointer shrink-0"
          >
            CANCEL
          </button>
        </div>
      )}

      <div className="grid xl:grid-cols-12 gap-3">
        {/* Left Drag-and-Drop Asset Dock */}
        <div className="xl:col-span-3 cyber-dock-glass rounded-2xl flex flex-col max-h-[600px] overflow-hidden">
          <div className="grid grid-cols-2 border-b border-sky-400/20 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setDockTab('evidence')}
              className={`py-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition ${
                dockTab === 'evidence'
                  ? 'bg-cyan-500/20 text-cyan-100 border-b-2 border-cyan-300 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <FileSearch className="w-3.5 h-3.5" /> EXHIBITS ({allEvidence.length})
            </button>
            <button
              type="button"
              onClick={() => setDockTab('suspects')}
              className={`py-2.5 flex items-center justify-center gap-1.5 cursor-pointer transition ${
                dockTab === 'suspects'
                  ? 'bg-cyan-500/20 text-cyan-100 border-b-2 border-cyan-300 font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" /> SUBJECTS ({suspects.length})
            </button>
          </div>

          <div className="p-2.5 border-b border-sky-400/15">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-sky-300/70 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={dockQuery}
                onChange={(e) => setDockQuery(e.target.value)}
                placeholder={`Filter ${dockTab}...`}
                className="cyber-input w-full rounded-xl pl-8 pr-2.5 py-1.5 font-mono text-[11px]"
              />
            </div>
          </div>

          <div className="p-2.5 space-y-1.5 overflow-y-auto flex-1">
            {dockTab === 'evidence'
              ? visibleDockEvidence.map((ev) => {
                  const onBoard = boardState.nodes.some((n) => n.refId === ev.id);
                  return (
                    <div
                      key={ev.id}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData(
                          'application/x-casefiles-card',
                          JSON.stringify({ kind: 'evidence', id: ev.id }),
                        )
                      }
                      className="rounded-xl border border-sky-400/20 bg-slate-900/65 hover:border-cyan-300/60 p-2.5 text-xs flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] text-cyan-200 font-semibold">
                          {ev.evidenceCode}
                        </div>
                        <div className="text-[11px] text-slate-100 truncate">{ev.title}</div>
                      </div>
                      <button
                        type="button"
                        disabled={onBoard}
                        onClick={() =>
                          addNode({
                            type: 'evidence',
                            refId: ev.id,
                            code: ev.evidenceCode,
                            title: ev.title,
                            subtitle: ev.viewerType.toUpperCase(),
                            color: ev.isHiddenClue ? 'emerald' : 'cyan',
                          })
                        }
                        className="shrink-0 rounded-lg border border-sky-400/30 bg-slate-800/80 px-2 py-1 font-mono text-[10px] text-sky-100 disabled:opacity-45 hover:border-cyan-300 cursor-pointer"
                      >
                        {onBoard ? 'PINNED' : <Plus className="w-3 h-3" />}
                      </button>
                    </div>
                  );
                })
              : visibleDockSuspects.map((sus) => {
                  const onBoard = boardState.nodes.some((n) => n.refId === sus.id);
                  return (
                    <div
                      key={sus.id}
                      draggable
                      onDragStart={(e) =>
                        e.dataTransfer.setData(
                          'application/x-casefiles-card',
                          JSON.stringify({ kind: 'suspect', id: sus.id }),
                        )
                      }
                      className="rounded-xl border border-sky-400/20 bg-slate-900/65 hover:border-rose-400/60 p-2.5 text-xs flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing transition"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[10px] text-rose-300 font-semibold">
                          {sus.suspectCode}
                        </div>
                        <div className="text-[11px] text-slate-100 truncate">{sus.fullName}</div>
                      </div>
                      <button
                        type="button"
                        disabled={onBoard}
                        onClick={() =>
                          addNode({
                            type: 'suspect',
                            refId: sus.id,
                            code: sus.suspectCode,
                            title: sus.fullName,
                            subtitle: sus.occupation,
                            color: 'red',
                          })
                        }
                        className="shrink-0 rounded-lg border border-sky-400/30 bg-slate-800/80 px-2 py-1 font-mono text-[10px] text-sky-100 disabled:opacity-45 hover:border-rose-300 cursor-pointer"
                      >
                        {onBoard ? 'PINNED' : <Plus className="w-3 h-3" />}
                      </button>
                    </div>
                  );
                })}
          </div>
        </div>

        {/* Interactive Forensic Canvas */}
        <div
          ref={canvasRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropFromDock}
          onPointerMove={handlePointerMoveCanvas}
          onPointerUp={() => setDragging(null)}
          onPointerLeave={() => setDragging(null)}
          className="xl:col-span-9 cyber-dock-glass rounded-2xl forensic-grid relative h-[600px] overflow-auto select-none"
        >
          <div
            className="relative"
            style={{
              width: 1400,
              height: 920,
              transform: `scale(${zoom})`,
              transformOrigin: '0 0',
            }}
          >
            {/* SVG Forensic Strings Layer */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              {boardState.edges.map((edge) => {
                const a = boardState.nodes.find((n) => n.id === edge.fromNodeId);
                const b = boardState.nodes.find((n) => n.id === edge.toNodeId);
                if (!a || !b) return null;
                const ax = a.x + 110;
                const ay = a.y + 46;
                const bx = b.x + 110;
                const by = b.y + 46;
                const mx = (ax + bx) / 2;
                const my = (ay + by) / 2;
                const stroke = EDGE_COLORS[edge.color]?.stroke ?? '#fb7185';
                return (
                  <g key={edge.id}>
                    <line
                      x1={ax}
                      y1={ay}
                      x2={bx}
                      y2={by}
                      stroke={stroke}
                      strokeWidth="2.4"
                      strokeDasharray={edge.color === 'cyan' ? '6 4' : undefined}
                      opacity={0.9}
                    />
                    <circle cx={ax} cy={ay} r="4.5" fill={stroke} />
                    <circle cx={bx} cy={by} r="4.5" fill={stroke} />
                    <rect
                      x={mx - 50}
                      y={my - 10}
                      width="100"
                      height="19"
                      rx="6"
                      fill="#09152b"
                      stroke={stroke}
                      strokeWidth="1"
                    />
                    <text
                      x={mx}
                      y={my + 3}
                      textAnchor="middle"
                      fill="#f0f9ff"
                      fontSize="9"
                      fontFamily="monospace"
                    >
                      {edge.label.slice(0, 15)}
                    </text>
                  </g>
                );
              })}
            </svg>

            {/* Clickable Edge Delete Pills */}
            {boardState.edges.map((edge) => {
              const a = boardState.nodes.find((n) => n.id === edge.fromNodeId);
              const b = boardState.nodes.find((n) => n.id === edge.toNodeId);
              if (!a || !b) return null;
              const mx = (a.x + b.x) / 2 + 110;
              const my = (a.y + b.y) / 2 + 46;
              return (
                <button
                  key={`del-${edge.id}`}
                  type="button"
                  onClick={() => removeEdge(edge.id)}
                  style={{ left: mx + 46, top: my - 10 }}
                  className="absolute w-4 h-4 rounded-full bg-slate-900 border border-sky-400/50 hover:bg-rose-500 text-sky-100 hover:text-white flex items-center justify-center cursor-pointer z-10 transition"
                  title="Remove connection"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              );
            })}

            {boardState.nodes.length === 0 && (
              <div className="absolute top-28 left-1/2 -translate-x-1/2 max-w-md text-center rounded-2xl border border-dashed border-sky-400/45 bg-slate-900/80 backdrop-blur-md p-6 shadow-xl">
                <div className="font-mono text-xs text-cyan-200 uppercase tracking-wider font-semibold">
                  DETECTIVE BOARD READY
                </div>
                <p className="text-xs text-slate-300 mt-2 leading-relaxed">
                  Drag exhibits or suspect cards from the left dock onto this tactical grid, or
                  click <strong className="text-white">+</strong> to pin items and draw forensic
                  connections.
                </p>
              </div>
            )}

            {/* Draggable Board Cards */}
            {boardState.nodes.map((node) => {
              const isConnectingSource = connectFromId === node.id;
              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handlePointerDownNode(e, node)}
                  style={{ left: node.x, top: node.y, width: 220 }}
                  className={`absolute rounded-xl border p-3 transition-shadow cursor-move touch-none ${
                    NODE_BORDERS[node.color]
                  } ${
                    isConnectingSource
                      ? 'ring-2 ring-rose-400 shadow-[0_0_24px_rgba(251,113,133,0.55)]'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 mb-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase text-cyan-200">
                      {node.code || node.type}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => cycleNodeColor(node.id)}
                        className="p-1 rounded-lg border border-sky-400/25 bg-slate-950/65 text-slate-300 hover:text-cyan-200 cursor-pointer"
                        title="Cycle Card Color"
                      >
                        <Palette className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConnectFromId(connectFromId === node.id ? null : node.id)
                        }
                        className={`p-1 rounded-lg border cursor-pointer ${
                          isConnectingSource
                            ? 'border-rose-400 bg-rose-500 text-white'
                            : 'border-sky-400/25 bg-slate-950/65 text-slate-300 hover:text-cyan-200'
                        }`}
                        title="Connect String"
                      >
                        <Link2 className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeNode(node.id)}
                        className="p-1 rounded-lg border border-sky-400/25 bg-slate-950/65 text-slate-300 hover:text-rose-300 cursor-pointer"
                        title="Remove from Board"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>

                  {node.type === 'note' ? (
                    <textarea
                      rows={3}
                      value={node.content ?? ''}
                      onChange={(e) =>
                        onChangeBoard({
                          ...boardState,
                          nodes: boardState.nodes.map((n) =>
                            n.id === node.id ? { ...n, content: e.target.value } : n,
                          ),
                        })
                      }
                      className="cyber-input w-full rounded-lg p-2 text-[11px] text-amber-50 resize-none"
                    />
                  ) : (
                    <>
                      <div className="text-xs font-semibold text-white leading-snug line-clamp-2">
                        {node.title}
                      </div>
                      {node.subtitle && (
                        <div className="font-mono text-[10px] text-sky-200/75 truncate mt-1">
                          {node.subtitle}
                        </div>
                      )}
                      {node.refId && (
                        <button
                          type="button"
                          onClick={() =>
                            node.type === 'evidence'
                              ? onOpenEvidence(node.refId!)
                              : onOpenSuspect(node.refId!)
                          }
                          className="mt-2 font-mono text-[10px] text-cyan-300 hover:text-white cursor-pointer"
                        >
                          INSPECT FILE →
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
