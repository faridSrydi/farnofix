import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Cpu,
  CreditCard,
  Database,
  Globe,
  Mail,
  Maximize2,
  Radio,
  Server,
  Shield,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ARCH_EDGES, ARCH_NODES, type ArchNodeSpec } from './architectureConfig';
import type { FlowPacketBurst, NodeLiveState } from './Architecture3DScene';

interface Architecture2DCanvasProps {
  nodeStates: Record<string, NodeLiveState>;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  activeNodeIds: string[];
  errorNodeId: string | null;
  packetQueue: FlowPacketBurst[];
  onPacketsConsumed: (ids: string[]) => void;
}

interface NodeLayout2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

const WORLD_W = 1640;
const WORLD_H = 920;

const LAYOUT_2D: Record<string, NodeLayout2D> = {
  client: { x: 64, y: 405, w: 224, h: 108 },
  edge: { x: 356, y: 405, w: 224, h: 108 },
  'api-gateway': { x: 648, y: 396, w: 242, h: 126 },

  'user-service': { x: 980, y: 60, w: 236, h: 106 },
  'event-service': { x: 980, y: 196, w: 236, h: 106 },
  'booking-service': { x: 980, y: 332, w: 236, h: 106 },
  'payment-service': { x: 980, y: 468, w: 236, h: 106 },
  'ticket-service': { x: 980, y: 604, w: 236, h: 106 },
  'notification-service': { x: 980, y: 740, w: 236, h: 106 },

  'google-cf': { x: 1334, y: 60, w: 236, h: 106 },
  postgres: { x: 1334, y: 196, w: 236, h: 106 },
  redis: { x: 1334, y: 332, w: 236, h: 106 },
  midtrans: { x: 1334, y: 468, w: 236, h: 106 },
  rabbitmq: { x: 1334, y: 604, w: 236, h: 106 },
  resend: { x: 1334, y: 740, w: 236, h: 106 },
};

interface BezierPoints {
  x0: number;
  y0: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x1: number;
  y1: number;
  d: string;
}

function computeBezier(fromId: string, toId: string): BezierPoints | null {
  const a = LAYOUT_2D[fromId];
  const b = LAYOUT_2D[toId];
  if (!a || !b) return null;

  const goingRight = b.x >= a.x;
  const x0 = goingRight ? a.x + a.w : a.x;
  const y0 = a.y + a.h / 2;
  const x1 = goingRight ? b.x : b.x + b.w;
  const y1 = b.y + b.h / 2;

  const dx = Math.abs(x1 - x0);
  const handle = Math.max(68, dx * 0.48);

  const cx1 = goingRight ? x0 + handle : x0 - handle;
  const cy1 = goingRight ? y0 : y0 - 28;
  const cx2 = goingRight ? x1 - handle : x1 + handle;
  const cy2 = goingRight ? y1 : y1 - 28;

  return {
    x0,
    y0,
    cx1,
    cy1,
    cx2,
    cy2,
    x1,
    y1,
    d: `M ${x0} ${y0} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x1} ${y1}`,
  };
}

function evalCubicBezier(p: BezierPoints, t: number): { x: number; y: number } {
  const u = 1 - t;
  const tt = t * t;
  const uu = u * u;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p.x0 + 3 * uu * t * p.cx1 + 3 * u * tt * p.cx2 + ttt * p.x1,
    y: uuu * p.y0 + 3 * uu * t * p.cy1 + 3 * u * tt * p.cy2 + ttt * p.y1,
  };
}

function NodeIcon({ spec }: { spec: ArchNodeSpec }) {
  switch (spec.id) {
    case 'client':
      return <Globe className="h-4 w-4" />;
    case 'edge':
      return <Shield className="h-4 w-4" />;
    case 'api-gateway':
      return <Cpu className="h-4 w-4" />;
    case 'postgres':
      return <Database className="h-4 w-4" />;
    case 'redis':
      return <Zap className="h-4 w-4" />;
    case 'rabbitmq':
      return <Radio className="h-4 w-4" />;
    case 'midtrans':
      return <CreditCard className="h-4 w-4" />;
    case 'resend':
      return <Mail className="h-4 w-4" />;
    case 'google-cf':
      return <Cloud className="h-4 w-4" />;
    default:
      return <Server className="h-4 w-4" />;
  }
}

interface AnimatedPacket2D {
  id: string;
  bezier: BezierPoints;
  toNodeId: string;
  color: string;
  isError: boolean;
  startAt: number;
  durationMs: number;
}

interface RenderedPacketDot {
  id: string;
  x: number;
  y: number;
  tailX: number;
  tailY: number;
  color: string;
  isError: boolean;
}

export default function Architecture2DCanvas({
  nodeStates,
  selectedNodeId,
  onSelectNode,
  activeNodeIds,
  errorNodeId,
  packetQueue,
  onPacketsConsumed,
}: Architecture2DCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 0.72 });
  const [dragging, setDragging] = useState(false);
  const dragOriginRef = useRef({ mx: 0, my: 0, x: 0, y: 0, moved: false });

  // Active flying packets & landing flash timestamps
  const packetsRef = useRef<AnimatedPacket2D[]>([]);
  const [renderedDots, setRenderedDots] = useState<RenderedPacketDot[]>([]);
  const [flashNodes, setFlashNodes] = useState<Record<string, { color: string; isError: boolean }>>({});

  const activeSet = useMemo(() => new Set(activeNodeIds), [activeNodeIds]);

  const edgeCurves = useMemo(() => {
    return ARCH_EDGES.map((edge) => ({
      edge,
      bezier: computeBezier(edge.from, edge.to),
    })).filter((x): x is { edge: (typeof ARCH_EDGES)[number]; bezier: BezierPoints } => Boolean(x.bezier));
  }, []);

  const fitToViewport = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const vw = el.clientWidth || window.innerWidth;
    const vh = el.clientHeight || window.innerHeight;
    // Leave generous breathing room for floating HUDs on desktop, compact padding on mobile
    const padX = vw >= 1024 ? 120 : 20;
    const padY = vw >= 768 ? 128 : 160;
    const scale = Math.min((vw - padX) / WORLD_W, (vh - padY) / WORLD_H, 1.02);
    const clamped = Math.max(0.22, scale);
    const x = (vw - WORLD_W * clamped) / 2;
    const y = (vh - WORLD_H * clamped) / 2;
    setTransform({ x, y, scale: clamped });
  }, []);

  useEffect(() => {
    fitToViewport();
    window.addEventListener('resize', fitToViewport);
    return () => window.removeEventListener('resize', fitToViewport);
  }, [fitToViewport]);

  // Consume incoming live/simulated bursts into the 2D animation queue
  useEffect(() => {
    if (!packetQueue.length) return;
    const consumed: string[] = [];
    const now = performance.now();
    for (const burst of packetQueue) {
      const bezier = computeBezier(burst.from, burst.to);
      if (bezier) {
        packetsRef.current.push({
          id: burst.id,
          bezier,
          toNodeId: burst.to,
          color: burst.isError ? '#EF4444' : burst.color,
          isError: Boolean(burst.isError),
          startAt: now,
          durationMs: burst.durationMs ?? 720,
        });
      }
      consumed.push(burst.id);
    }
    if (consumed.length) {
      onPacketsConsumed(consumed);
    }
  }, [packetQueue, onPacketsConsumed]);

  // 60fps packet animation loop along exact SVG Bezier curves
  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      const list = packetsRef.current;
      if (list.length > 0) {
        const nextDots: RenderedPacketDot[] = [];
        const arrived: { nodeId: string; color: string; isError: boolean }[] = [];

        for (let i = list.length - 1; i >= 0; i -= 1) {
          const p = list[i];
          const progress = (now - p.startAt) / p.durationMs;
          if (progress >= 1) {
            arrived.push({ nodeId: p.toNodeId, color: p.color, isError: p.isError });
            list.splice(i, 1);
            continue;
          }
          const head = evalCubicBezier(p.bezier, Math.max(0, progress));
          const tail = evalCubicBezier(p.bezier, Math.max(0, progress - 0.085));
          nextDots.push({
            id: p.id,
            x: head.x,
            y: head.y,
            tailX: tail.x,
            tailY: tail.y,
            color: p.color,
            isError: p.isError,
          });
        }

        setRenderedDots(nextDots);

        if (arrived.length > 0) {
          setFlashNodes((prev) => {
            const copy = { ...prev };
            arrived.forEach((a) => {
              copy[a.nodeId] = { color: a.color, isError: a.isError };
            });
            return copy;
          });
          arrived.forEach((a) => {
            window.setTimeout(() => {
              setFlashNodes((prev) => {
                const copy = { ...prev };
                delete copy[a.nodeId];
                return copy;
              });
            }, 680);
          });
        }
      } else {
        setRenderedDots((prev) => (prev.length > 0 ? [] : prev));
      }
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, []);

  // Mouse pan & wheel zoom
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    const factor = e.deltaY < 0 ? 1.1 : 0.91;

    setTransform((prev) => {
      const nextScale = Math.min(1.75, Math.max(0.32, prev.scale * factor));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-arch-node]')) return;
    setDragging(true);
    dragOriginRef.current = {
      mx: e.clientX,
      my: e.clientY,
      x: transform.x,
      y: transform.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const dx = e.clientX - dragOriginRef.current.mx;
    const dy = e.clientY - dragOriginRef.current.my;
    if (Math.hypot(dx, dy) > 4) {
      dragOriginRef.current.moved = true;
    }
    setTransform((prev) => ({
      ...prev,
      x: dragOriginRef.current.x + dx,
      y: dragOriginRef.current.y + dy,
    }));
  };

  const handlePointerUp = () => {
    if (dragging && !dragOriginRef.current.moved) {
      onSelectNode(null);
    }
    setDragging(false);
  };

  const adjustZoom = (delta: number) => {
    const el = viewportRef.current;
    const vw = el?.clientWidth ?? window.innerWidth;
    const vh = el?.clientHeight ?? window.innerHeight;
    const cx = vw / 2;
    const cy = vh / 2;
    setTransform((prev) => {
      const nextScale = Math.min(1.75, Math.max(0.32, prev.scale + delta));
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  return (
    <div
      ref={viewportRef}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={handlePointerUp}
      className={`relative h-full w-full touch-none overflow-hidden bg-[#050A17] select-none ${
        dragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
      style={{
        backgroundImage:
          'radial-gradient(rgba(148, 163, 184, 0.2) 1.2px, transparent 1.2px)',
        backgroundSize: `${Math.max(14, 24 * transform.scale)}px ${Math.max(14, 24 * transform.scale)}px`,
        backgroundPosition: `${transform.x}px ${transform.y}px`,
      }}
    >
      {/* Soft ambient radial studio backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 46% 48%, rgba(37,99,235,0.14), transparent 52%), radial-gradient(circle at 75% 28%, rgba(6,182,212,0.09), transparent 44%)',
        }}
      />

      {/* World Container (Pan + Zoom) */}
      <div
        className="absolute left-0 top-0 origin-top-left will-change-transform"
        style={{
          width: WORLD_W,
          height: WORLD_H,
          transform: `translate3d(${transform.x}px, ${transform.y}px, 0) scale(${transform.scale})`,
        }}
      >
        {/* Subtle Architectural Layer Column Labels (n8n Swimlanes) */}
        {[
          { x: 64, w: 224, label: '01 · CLIENT' },
          { x: 356, w: 224, label: '02 · EDGE PROXY' },
          { x: 648, w: 242, label: '03 · API GATEWAY' },
          { x: 980, w: 236, label: '04 · RUST MICROSERVICES' },
          { x: 1334, w: 236, label: '05 · DATA & INTEGRATIONS' },
        ].map((lane) => (
          <div
            key={lane.label}
            style={{ left: lane.x, width: lane.w }}
            className="pointer-events-none absolute top-3 text-center font-mono text-[11px] font-bold tracking-[0.18em] text-slate-500/80"
          >
            {lane.label}
          </div>
        ))}

        {/* SVG Bezier Noodles & Active Flowing Packets */}
        <svg
          width={WORLD_W}
          height={WORLD_H}
          viewBox={`0 0 ${WORLD_W} ${WORLD_H}`}
          className="pointer-events-none absolute inset-0 overflow-visible"
        >
          <defs>
            <filter id="fnx-glow-2d" x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {edgeCurves.map(({ edge, bezier }) => {
            const fromDown = nodeStates[edge.from]?.status === 'down';
            const toDown = nodeStates[edge.to]?.status === 'down';
            const broken = fromDown || toDown;
            const highlighted =
              selectedNodeId === edge.from ||
              selectedNodeId === edge.to ||
              (activeSet.has(edge.from) && activeSet.has(edge.to));

            return (
              <g key={edge.id}>
                {/* Base soft glow stroke */}
                <path
                  d={bezier.d}
                  fill="none"
                  stroke={broken ? '#EF4444' : edge.color}
                  strokeWidth={highlighted ? 6 : 3.5}
                  strokeOpacity={broken ? 0.16 : highlighted ? 0.34 : 0.12}
                  strokeLinecap="round"
                />
                {/* Crisp main Bezier cable */}
                <path
                  d={bezier.d}
                  fill="none"
                  stroke={broken ? '#EF4444' : edge.color}
                  strokeWidth={highlighted ? 2.8 : 1.9}
                  strokeOpacity={broken ? 0.55 : highlighted ? 0.95 : 0.52}
                  strokeDasharray={broken ? '6 6' : edge.dashed ? '7 6' : undefined}
                  strokeLinecap="round"
                />
                {/* Ambient animated flow pulse on healthy edges */}
                {!broken && (
                  <circle r={highlighted ? 3.5 : 2.6} fill="#E0F2FE" opacity={highlighted ? 0.9 : 0.45}>
                    <animateMotion
                      dur={highlighted ? '2.2s' : '4.4s'}
                      repeatCount="indefinite"
                      path={bezier.d}
                    />
                  </circle>
                )}
              </g>
            );
          })}

          {/* Real-Time / Simulated Luminous Data Packets */}
          {renderedDots.map((dot) => (
            <g key={dot.id} filter="url(#fnx-glow-2d)">
              <line
                x1={dot.tailX}
                y1={dot.tailY}
                x2={dot.x}
                y2={dot.y}
                stroke={dot.color}
                strokeWidth="5"
                strokeLinecap="round"
                strokeOpacity="0.8"
              />
              <circle cx={dot.x} cy={dot.y} r="9" fill={dot.color} opacity="0.4" />
              <circle cx={dot.x} cy={dot.y} r="5.5" fill="#FFFFFF" stroke={dot.color} strokeWidth="2.5" />
            </g>
          ))}
        </svg>

        {/* Interactive 2D n8n Node Cards */}
        {ARCH_NODES.map((spec) => {
          const box = LAYOUT_2D[spec.id];
          if (!box) return null;

          const live = nodeStates[spec.id] ?? { status: 'ok' };
          const isDown = live.status === 'down';
          const isDegraded = live.status === 'degraded';
          const isSelected = selectedNodeId === spec.id;
          const isActive = activeSet.has(spec.id);
          const isErr = errorNodeId === spec.id;
          const flash = flashNodes[spec.id];
          const accent = isDown || isErr ? '#EF4444' : isDegraded ? '#F59E0B' : spec.accentHex;

          return (
            <button
              key={spec.id}
              type="button"
              data-arch-node={spec.id}
              onClick={(e) => {
                e.stopPropagation();
                onSelectNode(spec.id);
              }}
              style={{
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
                boxShadow:
                  flash || isActive
                    ? `0 0 0 2px ${flash?.color ?? accent}, 0 0 32px ${flash?.color ?? accent}66`
                    : isSelected
                      ? '0 0 0 2px #38BDF8, 0 12px 34px rgba(56,189,248,0.28)'
                      : isDown
                        ? '0 0 0 1.5px rgba(239,68,68,0.7), 0 12px 26px rgba(239,68,68,0.2)'
                        : '0 14px 32px rgba(2,6,23,0.65)',
              }}
              className={`group absolute flex flex-col justify-between rounded-2xl border text-left transition-all duration-200 ${
                isDown
                  ? 'border-rose-500/60 bg-[#1B0D14]/95'
                  : isSelected || isActive
                    ? 'border-sky-400/70 bg-[#0F1E3B]/95'
                    : 'border-white/12 bg-[#0D1629]/95 hover:border-white/30 hover:bg-[#111D35]'
              }`}
            >
              {/* Top colored accent ribbon */}
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 rounded-t-2xl"
                style={{ backgroundColor: accent }}
              />

              {/* n8n Input Connector Socket (Left) */}
              {spec.id !== 'client' && (
                <span
                  aria-hidden="true"
                  className="absolute -left-[7px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-[#050A17]"
                  style={{ backgroundColor: accent }}
                />
              )}

              {/* n8n Output Connector Socket (Right) */}
              {spec.category !== 'external' && spec.id !== 'postgres' && spec.id !== 'redis' && (
                <span
                  aria-hidden="true"
                  className="absolute -right-[7px] top-1/2 h-3.5 w-3.5 -translate-y-1/2 rounded-full border-2 border-[#050A17]"
                  style={{ backgroundColor: accent }}
                />
              )}

              {/* Execution ripple ring when a live packet hits this node */}
              {flash && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1.5 animate-ping rounded-2xl border-2 opacity-60"
                  style={{ borderColor: flash.color }}
                />
              )}

              {/* Header row */}
              <div className="flex items-start justify-between gap-2 px-3.5 pt-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-xl ring-1 ring-white/10"
                    style={{ backgroundColor: `${accent}24`, color: accent }}
                  >
                    <NodeIcon spec={spec} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-extrabold text-white">{spec.shortLabel}</p>
                    <p className="truncate font-mono text-[10px] text-slate-400">
                      {spec.tech}
                      {spec.port ? ` :${spec.port}` : ''}
                    </p>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
                    isDown
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                      : isDegraded
                        ? 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/40'
                        : 'bg-emerald-500/18 text-emerald-300 ring-1 ring-emerald-500/35'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isDown ? 'animate-pulse bg-rose-400' : isDegraded ? 'bg-amber-400' : 'bg-emerald-400'
                    }`}
                  />
                  {isDown ? 'OFF' : isDegraded ? 'WARN' : 'ON'}
                </span>
              </div>

              {/* Footer metrics strip */}
              <div className="flex items-center justify-between border-t border-white/[0.08] px-3.5 py-2 font-mono text-[10px]">
                <span className={isDown ? 'font-bold text-rose-400' : 'font-semibold text-sky-300'}>
                  {isDown
                    ? 'NO RESPONSE'
                    : typeof live.latencyMs === 'number'
                      ? `${live.latencyMs} ms`
                      : 'ACTIVE'}
                </span>
                <span className="truncate text-slate-400">
                  {typeof live.memoryMb === 'number'
                    ? `${live.memoryMb.toFixed(1)} MB`
                    : spec.database
                      ? spec.database.replace('farnovix_', '')
                      : spec.category.toUpperCase()}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom-Left 2D Canvas Zoom / Fit Controls */}
      <div className="fixed bottom-20 left-3 z-20 flex items-center gap-0.5 rounded-xl border border-white/12 bg-slate-950/82 p-1 shadow-xl backdrop-blur-xl md:bottom-4 md:left-4 md:gap-1">
        <button
          type="button"
          onClick={() => adjustZoom(-0.12)}
          title="Zoom Out"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <span className="min-w-[44px] text-center font-mono text-[11px] font-bold text-slate-300">
          {Math.round(transform.scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => adjustZoom(0.12)}
          title="Zoom In"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <div className="mx-0.5 h-5 w-px bg-white/10" />
        <button
          type="button"
          onClick={fitToViewport}
          title="Fit Canvas"
          className="grid h-8 w-8 place-items-center rounded-lg text-sky-300 transition hover:bg-sky-500/20"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
