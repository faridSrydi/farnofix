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
  RotateCcw,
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
  liveMode: boolean;
}

interface NodeLayout2D {
  x: number;
  y: number;
  w: number;
  h: number;
}

const WORLD_W = 1690;
const WORLD_H = 920;

const LAYOUT_2D: Record<string, NodeLayout2D> = {
  client: { x: 48, y: 404, w: 244, h: 112 },
  edge: { x: 356, y: 404, w: 244, h: 112 },
  'api-gateway': { x: 664, y: 396, w: 256, h: 128 },

  'user-service': { x: 1004, y: 58, w: 248, h: 110 },
  'event-service': { x: 1004, y: 194, w: 248, h: 110 },
  'booking-service': { x: 1004, y: 330, w: 248, h: 110 },
  'payment-service': { x: 1004, y: 466, w: 248, h: 110 },
  'ticket-service': { x: 1004, y: 602, w: 248, h: 110 },
  'notification-service': { x: 1004, y: 738, w: 248, h: 110 },

  'google-cf': { x: 1380, y: 58, w: 248, h: 110 },
  postgres: { x: 1380, y: 194, w: 248, h: 110 },
  redis: { x: 1380, y: 330, w: 248, h: 110 },
  midtrans: { x: 1380, y: 466, w: 248, h: 110 },
  rabbitmq: { x: 1380, y: 602, w: 248, h: 110 },
  resend: { x: 1380, y: 738, w: 248, h: 110 },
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

function computeBezier(
  positions: Record<string, NodeLayout2D>,
  fromId: string,
  toId: string,
): BezierPoints | null {
  const a = positions[fromId];
  const b = positions[toId];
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
  fromNodeId: string;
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
  angleDeg: number;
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
  liveMode,
}: Architecture2DCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const [transform, setTransform] = useState({ x: 0, y: 0, scale: 0.72 });
  const [positions, setPositions] = useState<Record<string, NodeLayout2D>>(() => ({ ...LAYOUT_2D }));
  const positionsRef = useRef(positions);
  positionsRef.current = positions;

  const [dragging, setDragging] = useState(false);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const dragOriginRef = useRef({ mx: 0, my: 0, x: 0, y: 0, moved: false });
  const dragNodeRef = useRef<{ id: string; mx: number; my: number; ox: number; oy: number; moved: boolean } | null>(
    null,
  );
  // Multi-touch pinch-to-zoom (cubit 2 jari) state
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    startX: number;
    startY: number;
    startMidX: number;
    startMidY: number;
  } | null>(null);
  const transformRef = useRef(transform);
  transformRef.current = transform;

  // Auto-hide Zoom / Fit / Reset controls when browser is idle (2.5s)
  const [controlsVisible, setControlsVisible] = useState(true);
  const idleTimerRef = useRef<number | null>(null);
  const hoveringControlsRef = useRef(false);

  const pingControls = useCallback(() => {
    setControlsVisible(true);
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current);
    }
    idleTimerRef.current = window.setTimeout(() => {
      if (!hoveringControlsRef.current) {
        setControlsVisible(false);
      }
    }, 2500);
  }, []);

  useEffect(() => {
    pingControls();
    const onActivity = () => pingControls();
    window.addEventListener('pointermove', onActivity, { passive: true });
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('wheel', onActivity, { passive: true });
    window.addEventListener('touchstart', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity);
    return () => {
      window.removeEventListener('pointermove', onActivity);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('wheel', onActivity);
      window.removeEventListener('touchstart', onActivity);
      window.removeEventListener('keydown', onActivity);
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current);
      }
    };
  }, [pingControls]);

  // Active flying packets & landing flash timestamps
  const packetsRef = useRef<AnimatedPacket2D[]>([]);
  const [renderedDots, setRenderedDots] = useState<RenderedPacketDot[]>([]);
  const [flashNodes, setFlashNodes] = useState<Record<string, { color: string; isError: boolean }>>({});

  const activeSet = useMemo(() => new Set(activeNodeIds), [activeNodeIds]);

  const edgeCurves = useMemo(() => {
    return ARCH_EDGES.map((edge) => ({
      edge,
      bezier: computeBezier(positions, edge.from, edge.to),
    })).filter((x): x is { edge: (typeof ARCH_EDGES)[number]; bezier: BezierPoints } => Boolean(x.bezier));
  }, [positions]);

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
      if (positionsRef.current[burst.from] && positionsRef.current[burst.to]) {
        packetsRef.current.push({
          id: burst.id,
          fromNodeId: burst.from,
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

  // 60fps packet animation loop along exact LIVE SVG Bezier curves (follows dragged nodes!)
  useEffect(() => {
    let raf = 0;
    const tick = (now: number) => {
      const list = packetsRef.current;
      if (list.length > 0) {
        const nextDots: RenderedPacketDot[] = [];
        const arrived: { nodeId: string; color: string; isError: boolean }[] = [];
        const curPositions = positionsRef.current;

        for (let i = list.length - 1; i >= 0; i -= 1) {
          const p = list[i];
          const progress = (now - p.startAt) / p.durationMs;
          if (progress >= 1) {
            arrived.push({ nodeId: p.toNodeId, color: p.color, isError: p.isError });
            list.splice(i, 1);
            continue;
          }
          const bezier = computeBezier(curPositions, p.fromNodeId, p.toNodeId);
          if (!bezier) continue;
          const head = evalCubicBezier(bezier, Math.max(0, progress));
          const tail = evalCubicBezier(bezier, Math.max(0, progress - 0.11));
          const angleDeg = (Math.atan2(head.y - tail.y, head.x - tail.x) * 180) / Math.PI;
          nextDots.push({
            id: p.id,
            x: head.x,
            y: head.y,
            tailX: tail.x,
            tailY: tail.y,
            angleDeg,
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

  // Native non-passive wheel listener so BOTH mouse wheel & laptop touchpad pinch-to-zoom work cleanly
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      // Trackpad pinch sets ctrlKey=true with smaller deltaY; mouse wheel has larger steps
      const intensity = e.ctrlKey ? 0.012 : 0.0016;
      const factor = Math.exp(-e.deltaY * intensity);

      setTransform((prev) => {
        const nextScale = Math.min(2.0, Math.max(0.24, prev.scale * factor));
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: cx - (cx - prev.x) * ratio,
          y: cy - (cy - prev.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => el.removeEventListener('wheel', onNativeWheel);
  }, []);

  const startPinchIfReady = () => {
    if (activePointersRef.current.size !== 2) return;
    const pts = Array.from(activePointersRef.current.values());
    const el = viewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
    const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
    const midY = (pts[0].y + pts[1].y) / 2 - rect.top;
    // Cancel single-finger drag when second finger touches down
    setDragging(false);
    dragNodeRef.current = null;
    setDraggingNodeId(null);
    pinchRef.current = {
      startDist: dist,
      startScale: transformRef.current.scale,
      startX: transformRef.current.x,
      startY: transformRef.current.y,
      startMidX: midX,
      startMidY: midY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2) {
      startPinchIfReady();
      return;
    }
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

  const handleNodePointerDown = (e: React.PointerEvent<HTMLButtonElement>, nodeId: string) => {
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (activePointersRef.current.size === 2) {
      e.stopPropagation();
      startPinchIfReady();
      return;
    }
    e.stopPropagation();
    const cur = positionsRef.current[nodeId];
    if (!cur) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDraggingNodeId(nodeId);
    dragNodeRef.current = {
      id: nodeId,
      mx: e.clientX,
      my: e.clientY,
      ox: cur.x,
      oy: cur.y,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // 2-finger pinch-to-zoom + pan around midpoint
    if (pinchRef.current && activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const el = viewportRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const dist = Math.max(10, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
      const midX = (pts[0].x + pts[1].x) / 2 - rect.left;
      const midY = (pts[0].y + pts[1].y) / 2 - rect.top;

      const p = pinchRef.current;
      const nextScale = Math.min(2.0, Math.max(0.24, p.startScale * (dist / p.startDist)));
      const ratio = nextScale / p.startScale;
      const nextX = midX - (p.startMidX - p.startX) * ratio;
      const nextY = midY - (p.startMidY - p.startY) * ratio;
      setTransform({ scale: nextScale, x: nextX, y: nextY });
      return;
    }

    if (dragNodeRef.current) {
      const dn = dragNodeRef.current;
      const rawDx = e.clientX - dn.mx;
      const rawDy = e.clientY - dn.my;
      if (Math.hypot(rawDx, rawDy) > 4) {
        dn.moved = true;
      }
      const nextX = dn.ox + rawDx / transform.scale;
      const nextY = dn.oy + rawDy / transform.scale;
      setPositions((prev) => ({
        ...prev,
        [dn.id]: { ...prev[dn.id], x: nextX, y: nextY },
      }));
      return;
    }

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

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchRef.current = null;
    }
    if (dragNodeRef.current) {
      const dn = dragNodeRef.current;
      dragNodeRef.current = null;
      setDraggingNodeId(null);
      if (!dn.moved) {
        onSelectNode(dn.id);
      }
      return;
    }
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
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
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
          { x: 48, w: 244, label: '01 · CLIENT' },
          { x: 356, w: 244, label: '02 · EDGE PROXY' },
          { x: 664, w: 256, label: '03 · API GATEWAY' },
          { x: 1004, w: 248, label: '04 · RUST MICROSERVICES' },
          { x: 1380, w: 248, label: '05 · DATA & INTEGRATIONS' },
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
                {/* Ambient animated flow pulse on healthy edges (hidden in Live Mode to keep cables crisp) */}
                {!broken && !liveMode && (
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

          {/* Real-Time / Simulated Luminous Directional Data Packets */}
          {renderedDots.map((dot) => (
            <g key={dot.id} filter="url(#fnx-glow-2d)">
              <line
                x1={dot.tailX}
                y1={dot.tailY}
                x2={dot.x}
                y2={dot.y}
                stroke={dot.color}
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeOpacity="0.85"
              />
              <circle cx={dot.x} cy={dot.y} r="11" fill={dot.color} opacity="0.32" />
              <g transform={`translate(${dot.x}, ${dot.y}) rotate(${dot.angleDeg})`}>
                <polygon points="10,0 -6,-6 -3,0 -6,6" fill="#FFFFFF" stroke={dot.color} strokeWidth="2" />
              </g>
            </g>
          ))}
        </svg>

        {/* Interactive Draggable 2D n8n Node Cards */}
        {ARCH_NODES.map((spec) => {
          const box = positions[spec.id];
          if (!box) return null;

          const live = nodeStates[spec.id] ?? { status: 'ok' };
          const isDown = live.status === 'down';
          const isDegraded = live.status === 'degraded';
          const isSelected = selectedNodeId === spec.id;
          const isActive = activeSet.has(spec.id);
          const isErr = errorNodeId === spec.id;
          const isDraggingThis = draggingNodeId === spec.id;
          const flash = flashNodes[spec.id];
          const accent = isDown || isErr ? '#EF4444' : isDegraded ? '#F59E0B' : spec.accentHex;
          const isHub = spec.id === 'api-gateway';

          return (
            <button
              key={spec.id}
              type="button"
              data-arch-node={spec.id}
              onPointerDown={(e) => handleNodePointerDown(e, spec.id)}
              style={{
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
              }}
              className={`group absolute rounded-2xl text-left outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                isDraggingThis
                  ? 'z-30 scale-[1.03] cursor-grabbing transition-none'
                  : 'z-10 cursor-grab transition-transform duration-200 hover:-translate-y-0.5'
              }`}
            >
              {/* Execution ripple ring when a live packet hits this node */}
              {flash && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -inset-1.5 animate-ping rounded-2xl border-2 opacity-60"
                  style={{ borderColor: flash.color }}
                />
              )}

              {/* Clipped inner glass card surface (clean rounded corners, zero overflow) */}
              <div
                style={{
                  borderColor:
                    flash || isActive
                      ? flash?.color ?? accent
                      : isSelected
                        ? '#38BDF8'
                        : isDown
                          ? 'rgba(239, 68, 68, 0.55)'
                          : 'rgba(148, 163, 184, 0.18)',
                  boxShadow:
                    flash || isActive
                      ? `0 0 0 1px ${flash?.color ?? accent}, 0 14px 36px ${flash?.color ?? accent}44, inset 0 1px 0 rgba(255,255,255,0.08)`
                      : isSelected
                        ? '0 0 0 1px rgba(56,189,248,0.85), 0 14px 36px rgba(56,189,248,0.22), inset 0 1px 0 rgba(255,255,255,0.1)'
                        : isDown
                          ? '0 12px 28px rgba(239,68,68,0.16), inset 0 1px 0 rgba(255,255,255,0.05)'
                          : '0 16px 34px rgba(2,6,23,0.62), inset 0 1px 0 rgba(255,255,255,0.06)',
                }}
                className={`relative flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl border backdrop-blur-md transition-colors duration-200 ${
                  isDown
                    ? 'bg-gradient-to-b from-[#1F1018]/95 to-[#13090F]/95'
                    : isSelected || isActive
                      ? 'bg-gradient-to-b from-[#132344]/95 to-[#0B1429]/95'
                      : 'bg-gradient-to-b from-[#111B30]/95 to-[#0A1120]/95 group-hover:from-[#16233D]/95'
                }`}
              >
                {/* Cleanly clipped top hairline gradient accent */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                  style={{
                    background: `linear-gradient(90deg, ${accent} 0%, ${accent}44 70%, transparent 100%)`,
                  }}
                />

                {/* Soft tinted corner aura behind icon */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-8 -top-8 h-24 w-24 rounded-full blur-2xl"
                  style={{ backgroundColor: accent, opacity: isDown ? 0.16 : 0.14 }}
                />

                {/* Header Row */}
                <div className="relative flex items-center justify-between gap-2.5 px-3.5 pt-3.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`grid shrink-0 place-items-center rounded-xl border border-white/10 ${
                        isHub ? 'h-10 w-10' : 'h-9 w-9'
                      }`}
                      style={{
                        backgroundColor: `${accent}1F`,
                        color: accent,
                        boxShadow: `inset 0 1px 0 ${accent}33`,
                      }}
                    >
                      <NodeIcon spec={spec} />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-bold tracking-tight text-slate-50">
                        {spec.shortLabel}
                      </p>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-slate-400">
                        {spec.tech}
                      </p>
                    </div>
                  </div>

                  {/* Clean compact live status indicator */}
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide ${
                      isDown
                        ? 'bg-rose-500/15 text-rose-300 ring-1 ring-rose-500/35'
                        : isDegraded
                          ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/35'
                          : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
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

                {/* Sleek Dark Footer Telemetry Bar */}
                <div className="relative flex items-center justify-between border-t border-white/[0.06] bg-black/25 px-3.5 py-2 font-mono text-[10.5px]">
                  <span className={isDown ? 'font-bold text-rose-400' : 'font-semibold text-sky-300'}>
                    {isDown
                      ? 'OFFLINE'
                      : typeof live.latencyMs === 'number'
                        ? `${live.latencyMs} ms`
                        : 'READY'}
                  </span>
                  <span className="truncate text-slate-400">
                    {spec.port ? `:${spec.port}` : ''}
                    {typeof live.memoryMb === 'number'
                      ? ` · ${live.memoryMb.toFixed(1)} MB`
                      : spec.database
                        ? ` · ${spec.database.replace('farnovix_', '')}`
                        : ''}
                  </span>
                </div>
              </div>

              {/* n8n Input Connector Socket (Left — outside clipped surface) */}
              {spec.id !== 'client' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[6px] top-1/2 z-10 h-3 w-3 -translate-y-1/2 rounded-full bg-[#070D1C] transition-transform duration-200 group-hover:scale-125"
                  style={{
                    border: `2px solid ${accent}`,
                    boxShadow: `0 0 8px ${accent}88`,
                  }}
                />
              )}

              {/* n8n Output Connector Socket (Right — outside clipped surface) */}
              {spec.category !== 'external' && spec.id !== 'postgres' && spec.id !== 'redis' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -right-[6px] top-1/2 z-10 h-3 w-3 -translate-y-1/2 rounded-full bg-[#070D1C] transition-transform duration-200 group-hover:scale-125"
                  style={{
                    border: `2px solid ${accent}`,
                    boxShadow: `0 0 8px ${accent}88`,
                  }}
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Bottom-Left 2D Canvas Zoom / Fit / Reset Controls (auto-hides smoothly after 2.5s idle) */}
      <div
        onPointerEnter={() => {
          hoveringControlsRef.current = true;
          setControlsVisible(true);
          if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
        }}
        onPointerLeave={() => {
          hoveringControlsRef.current = false;
          pingControls();
        }}
        className={`fixed left-3 top-[104px] z-30 flex items-center gap-0.5 rounded-xl border border-white/10 bg-slate-950/85 p-1 shadow-xl backdrop-blur-xl transition-all duration-300 lg:bottom-[82px] lg:left-4 lg:top-auto lg:gap-1 ${
          controlsVisible
            ? 'pointer-events-auto scale-100 opacity-100'
            : 'pointer-events-none scale-95 opacity-0'
        }`}
      >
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
        <button
          type="button"
          onClick={() => {
            setPositions({ ...LAYOUT_2D });
            fitToViewport();
          }}
          title="Reset Node Positions"
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
