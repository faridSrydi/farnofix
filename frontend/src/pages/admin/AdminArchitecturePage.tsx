import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Database,
  ExternalLink,
  Eye,
  EyeOff,
  Gauge,
  HardDrive,
  Layers,
  Loader2,
  MemoryStick,
  Network,
  Orbit,
  Pause,
  Play,
  Power,
  Radio,
  RotateCw,
  Server,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import Architecture3DScene, {
  type CameraPreset,
  type FlowPacketBurst,
  type NodeLiveState,
} from '../../components/architecture/Architecture3DScene';
import Architecture2DCanvas from '../../components/architecture/Architecture2DCanvas';
import {
  ARCH_NODES,
  ARCH_WORKFLOWS,
  type ArchWorkflowScenario,
} from '../../components/architecture/architectureConfig';
import { Logo } from '../../components/common/Logo';
import {
  api,
  ApiError,
  type ArchitectureLiveTrace,
  type ArchitectureTelemetryResponse,
} from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import { useAppStore } from '../../store/useAppStore';

function formatUptime(totalSec: number): string {
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m ${totalSec % 60}s`;
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) {
    return <div className="h-6 w-20 rounded bg-white/5" />;
  }
  const w = 84;
  const h = 24;
  const max = Math.max(100, ...values);
  const pts = values
    .map((v, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - (Math.min(max, Math.max(0, v)) / max) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-6 w-[84px] overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

interface ActiveRunState {
  id: string;
  title: string;
  color: string;
  stepIndex: number;
  totalSteps: number;
  steps: { from: string; to: string; label: string; detail: string; color: string }[];
  failedNodeId?: string;
  failedMessage?: string;
  source: 'scenario' | 'live';
}

export default function AdminArchitecturePage() {
  const { isEn, tr } = useI18n();
  const notify = useAppStore((s) => s.notify);

  const [telemetry, setTelemetry] = useState<ArchitectureTelemetryResponse | null>(null);
  const [cpuHistory, setCpuHistory] = useState<number[]>([]);
  const [memHistory, setMemHistory] = useState<number[]>([]);
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [flowSpeed, setFlowSpeed] = useState<0.25 | 0.5 | 1 | 2>(0.5);
  const [liveMode, setLiveMode] = useState(true);
  const [liveActionsOnly, setLiveActionsOnly] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [liveCount, setLiveCount] = useState(0);
  const [polling, setPolling] = useState(true);
  const [hudVisible, setHudVisible] = useState(true);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [bottomOpen, setBottomOpen] = useState(true);
  const [rightTab, setRightTab] = useState<'services' | 'inspector' | 'traffic'>('services');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<'telemetry' | 'services' | 'inspector' | 'traffic'>('services');
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>('api-gateway');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [presetVersion, setPresetVersion] = useState(0);
  const [autoOrbit, setAutoOrbit] = useState(false);

  // Per-service loading indicator for real Start / Stop / Restart calls
  const [busyService, setBusyService] = useState<Record<string, boolean>>({});

  // 3D Packet Queue & Active n8n Workflow Run State
  const [packetQueue, setPacketQueue] = useState<FlowPacketBurst[]>([]);
  const [activeRun, setActiveRun] = useState<ActiveRunState | null>(null);
  const [activeNodeIds, setActiveNodeIds] = useState<string[]>([]);
  const [errorNodeId, setErrorNodeId] = useState<string | null>(null);

  const timersRef = useRef<number[]>([]);
  const seenTraceIdsRef = useRef<Set<string>>(new Set());
  const firstFetchDoneRef = useRef(false);
  const liveModeRef = useRef(liveMode);
  liveModeRef.current = liveMode;
  const liveActionsOnlyRef = useRef(liveActionsOnly);
  liveActionsOnlyRef.current = liveActionsOnly;
  const flowSpeedRef = useRef(flowSpeed);
  flowSpeedRef.current = flowSpeed;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  const handlePacketsConsumed = useCallback((ids: string[]) => {
    const idSet = new Set(ids);
    setPacketQueue((prev) => prev.filter((p) => !idSet.has(p.id)));
  }, []);

  // Build live status map for all 15 3D nodes
  const nodeStates = useMemo<Record<string, NodeLiveState>>(() => {
    const map: Record<string, NodeLiveState> = {
      client: { status: 'ok', latencyMs: 1 },
      edge: { status: 'ok', latencyMs: 2 },
      'google-cf': { status: 'ok' },
      midtrans: { status: 'ok' },
      resend: { status: 'ok' },
    };

    if (telemetry) {
      for (const svc of telemetry.services) {
        map[svc.name] = {
          status: svc.status,
          latencyMs: svc.latencyMs,
          memoryMb: svc.memoryMb,
          requestsTotal: svc.requestsTotal,
        };
      }
      for (const infra of telemetry.infrastructure) {
        map[infra.name] = {
          status: infra.status,
          latencyMs: infra.latencyMs,
        };
      }
    } else {
      for (const n of ARCH_NODES) {
        if (!map[n.id]) map[n.id] = { status: 'ok' };
      }
    }
    return map;
  }, [telemetry]);

  const nodeStatesRef = useRef(nodeStates);
  nodeStatesRef.current = nodeStates;

  // Fire a live real-traffic trace through the 2D/3D network (supports concurrent multi-tab bursts!)
  const replayLiveTrace = useCallback(
    (trace: ArchitectureLiveTrace, clearPrevious = false) => {
      if (trace.nodes.length < 2) return;
      if (clearPrevious) {
        clearTimers();
      }
      setErrorNodeId(null);

      const isErr = trace.status >= 500;
      const color = isErr
        ? '#EF4444'
        : trace.flowKey === 'register_otp' || trace.flowKey === 'verify_otp'
          ? '#818CF8'
          : trace.flowKey === 'booking_checkout'
            ? '#10B981'
            : trace.flowKey === 'payment_charge' || trace.flowKey === 'midtrans_webhook'
              ? '#06B6D4'
              : trace.flowKey === 'ticket_scan'
                ? '#A855F7'
                : '#38BDF8';

      const steps = [];
      for (let i = 0; i < trace.nodes.length - 1; i += 1) {
        steps.push({
          from: trace.nodes[i],
          to: trace.nodes[i + 1],
          label: `${trace.nodes[i]} → ${trace.nodes[i + 1]}`,
          detail: `${trace.method} ${trace.path} (${trace.status} · ${trace.latencyMs}ms)`,
          color,
        });
      }

      setActiveRun({
        id: trace.id,
        title: `LIVE: ${trace.label}`,
        color,
        stepIndex: 0,
        totalSteps: steps.length,
        steps,
        source: 'live',
      });
      setActiveNodeIds((prev) => Array.from(new Set([...prev, trace.nodes[0]])));

      const hopMs = Math.round(780 / flowSpeedRef.current);
      const flightMs = Math.round(hopMs * 0.86);
      steps.forEach((step, idx) => {
        const isLastErr = isErr && idx === steps.length - 1;
        const t = window.setTimeout(() => {
          setActiveRun((prev) =>
            prev && prev.id === trace.id
              ? {
                  ...prev,
                  stepIndex: idx,
                  failedNodeId: isLastErr ? step.to : undefined,
                  failedMessage: isLastErr ? `HTTP ${trace.status} · Fault isolated at API Gateway` : undefined,
                }
              : prev,
          );
          setActiveNodeIds((prev) => Array.from(new Set([...prev, step.from, step.to])));
          setPacketQueue((prev) => [
            ...prev,
            {
              id: `${trace.id}-${idx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              from: step.from,
              to: step.to,
              color: step.color,
              isError: isLastErr,
              durationMs: flightMs,
            },
          ]);
          if (isLastErr) {
            setErrorNodeId(step.to);
          }
        }, idx * hopMs);
        timersRef.current.push(t);
      });

      const endTimer = window.setTimeout(() => {
        setActiveNodeIds([]);
        setErrorNodeId(null);
      }, steps.length * hopMs + Math.round(1800 / flowSpeedRef.current));
      timersRef.current.push(endTimer);
    },
    [clearTimers],
  );

  // Interactive n8n Workflow Scenario Runner (respects REAL online/offline service state!)
  const runWorkflowScenario = useCallback(
    (scenario: ArchWorkflowScenario) => {
      clearTimers();
      setErrorNodeId(null);

      const states = nodeStatesRef.current;
      const runId = `${scenario.id}-${Date.now()}`;
      const formattedSteps = scenario.steps.map((s) => ({
        from: s.from,
        to: s.to,
        label: isEn ? s.action : s.actionId,
        detail: s.detail,
        color: s.color ?? scenario.color,
      }));

      // Determine if any downstream target in this flow is currently OFFLINE (real chaos demo!)
      let failIdx = -1;
      for (let i = 0; i < formattedSteps.length; i += 1) {
        const target = formattedSteps[i].to;
        if (states[target]?.status === 'down') {
          failIdx = i;
          break;
        }
      }

      const stepsToExecute = failIdx >= 0 ? formattedSteps.slice(0, failIdx + 1) : formattedSteps;

      setActiveRun({
        id: runId,
        title: isEn ? scenario.title : scenario.titleId,
        color: scenario.color,
        stepIndex: 0,
        totalSteps: formattedSteps.length,
        steps: formattedSteps,
        source: 'scenario',
      });
      setActiveNodeIds([stepsToExecute[0].from]);

      const hopMs = Math.round(920 / flowSpeedRef.current);
      const flightMs = Math.round(hopMs * 0.86);
      stepsToExecute.forEach((step, idx) => {
        const isFailHop = failIdx >= 0 && idx === failIdx;
        const t = window.setTimeout(() => {
          setActiveRun((prev) =>
            prev && prev.id === runId
              ? {
                  ...prev,
                  stepIndex: idx,
                  failedNodeId: isFailHop ? step.to : undefined,
                  failedMessage: isFailHop
                    ? tr(
                        `503 SERVICE_UNAVAILABLE: ${step.to} is OFFLINE. Fault isolated — other services remain healthy!`,
                        `503 SERVICE_UNAVAILABLE: ${step.to} sedang MATI. Gangguan terisolasi — service lain tetap hidup!`,
                      )
                    : undefined,
                }
              : prev,
          );
          setActiveNodeIds((prev) => Array.from(new Set([...prev, step.from, step.to])));
          setPacketQueue((prev) => [
            ...prev,
            {
              id: `${runId}-${idx}`,
              from: step.from,
              to: step.to,
              color: isFailHop ? '#EF4444' : step.color,
              isError: isFailHop,
              durationMs: flightMs,
            },
          ]);
          if (isFailHop) {
            setErrorNodeId(step.to);
            notify(
              'error',
              tr(
                `Fault Isolation Demo: ${step.to} is stopped (503). Other microservices unaffected.`,
                `Demo Isolasi Gangguan: ${step.to} sedang mati (503). Microservice lain tetap normal.`,
              ),
            );
          }
        }, idx * hopMs);
        timersRef.current.push(t);
      });

      const doneTimer = window.setTimeout(() => {
        setActiveNodeIds([]);
        if (failIdx < 0) {
          setErrorNodeId(null);
        }
      }, stepsToExecute.length * hopMs + Math.round(2000 / flowSpeedRef.current));
      timersRef.current.push(doneTimer);
    },
    [clearTimers, isEn, notify, tr],
  );

  // Real-time SSE stream: receives requests from ANY other browser tab in <5ms!
  useEffect(() => {
    if (!liveMode) {
      setSseConnected(false);
      return;
    }

    const url = api.architecture.streamUrl();
    const es = new EventSource(url);

    es.onopen = () => {
      setSseConnected(true);
    };

    es.onerror = () => {
      setSseConnected(false);
    };

    const handleTrace = (ev: MessageEvent) => {
      try {
        const trace = JSON.parse(ev.data) as ArchitectureLiveTrace;
        if (!trace?.id || seenTraceIdsRef.current.has(trace.id)) return;
        seenTraceIdsRef.current.add(trace.id);
        setLiveCount((c) => c + 1);

        // Immediately prepend to Live Feed panel & increment counters
        setTelemetry((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            traffic: {
              ...prev.traffic,
              totalRequests: prev.traffic.totalRequests + 1,
              totalErrors: prev.traffic.totalErrors + (trace.status >= 500 ? 1 : 0),
              requestsPerMinute: prev.traffic.requestsPerMinute + 1,
            },
            recentTraces: [trace, ...prev.recentTraces].slice(0, 60),
          };
        });

        if (!liveModeRef.current) return;
        if (liveActionsOnlyRef.current && trace.isAction === false) return;

        replayLiveTrace(trace, false);
      } catch {
        // ignore malformed keepalive payload
      }
    };

    es.addEventListener('trace', handleTrace as EventListener);

    return () => {
      es.removeEventListener('trace', handleTrace as EventListener);
      es.close();
      setSseConnected(false);
    };
  }, [liveMode, replayLiveTrace]);

  // Live telemetry polling (every 2.5s) for host CPU/RAM/Disk + fallback trace sync
  const fetchTelemetry = useCallback(async () => {
    try {
      const data = await api.architecture.telemetry();
      setTelemetry(data);
      setCpuHistory((prev) => [...prev.slice(-24), data.system.cpuUsagePercent]);
      setMemHistory((prev) => [...prev.slice(-24), data.system.memoryUsagePercent]);

      if (!firstFetchDoneRef.current) {
        data.recentTraces.forEach((t) => seenTraceIdsRef.current.add(t.id));
        firstFetchDoneRef.current = true;
      } else if (liveModeRef.current) {
        const fresh = data.recentTraces.filter((t) => !seenTraceIdsRef.current.has(t.id));
        if (fresh.length > 0) {
          fresh.forEach((t) => seenTraceIdsRef.current.add(t.id));
          const candidate = liveActionsOnlyRef.current
            ? fresh.find((t) => t.isAction !== false)
            : fresh[0];
          if (candidate) {
            replayLiveTrace(candidate, false);
          }
        }
      }
    } catch {
      // Keep last telemetry snapshot if gateway temporarily busy
    }
  }, [replayLiveTrace]);

  useEffect(() => {
    void fetchTelemetry();
    if (!polling) return;
    const id = window.setInterval(() => {
      void fetchTelemetry();
    }, 2500);
    return () => window.clearInterval(id);
  }, [polling, fetchTelemetry]);

  // Real Start / Stop / Restart service controller
  const handleServiceAction = async (serviceName: string, action: 'start' | 'stop' | 'restart') => {
    setBusyService((prev) => ({ ...prev, [serviceName]: true }));
    try {
      const res = await api.architecture.controlService(serviceName, action);
      const verb =
        action === 'stop'
          ? tr('stopped', 'dimatikan')
          : action === 'start'
            ? tr('started', 'dihidupkan')
            : tr('restarted', 'di-restart');
      notify(
        action === 'stop' ? 'info' : 'success',
        `${serviceName} ${verb} (${res.status.toUpperCase()})`,
      );
      await fetchTelemetry();
    } catch (err) {
      notify(
        'error',
        err instanceof ApiError
          ? err.message
          : tr(`Failed to ${action} ${serviceName}`, `Gagal menjalankan ${action} pada ${serviceName}`),
      );
    } finally {
      setBusyService((prev) => ({ ...prev, [serviceName]: false }));
    }
  };

  const handleSelectNode = useCallback((id: string | null) => {
    setSelectedNodeId(id);
    if (id) {
      setRightTab('inspector');
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        setMobileTab('inspector');
        setMobileSheetOpen(true);
      } else {
        setRightOpen(true);
      }
    }
  }, []);

  const selectedSpec = useMemo(
    () => ARCH_NODES.find((n) => n.id === selectedNodeId) ?? null,
    [selectedNodeId],
  );
  const selectedSvcTelemetry = useMemo(
    () => telemetry?.services.find((s) => s.name === selectedNodeId) ?? null,
    [telemetry, selectedNodeId],
  );
  const selectedInfraTelemetry = useMemo(
    () => telemetry?.infrastructure.find((i) => i.name === selectedNodeId) ?? null,
    [telemetry, selectedNodeId],
  );

  const onlineServicesCount = telemetry
    ? telemetry.services.filter((s) => s.status === 'ok').length
    : 7;
  const totalServicesCount = telemetry ? telemetry.services.length : 7;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#040814] text-slate-100">
      {/* FULLSCREEN ARCHITECTURE CANVAS (3D Three.js OR 2D Interactive n8n) */}
      {viewMode === '3d' ? (
        <Architecture3DScene
          nodeStates={nodeStates}
          selectedNodeId={selectedNodeId}
          onSelectNode={handleSelectNode}
          activeNodeIds={activeNodeIds}
          errorNodeId={errorNodeId}
          packetQueue={packetQueue}
          onPacketsConsumed={handlePacketsConsumed}
          cameraPreset={cameraPreset}
          presetVersion={presetVersion}
          autoOrbit={autoOrbit}
          liveMode={liveMode}
        />
      ) : (
        <Architecture2DCanvas
          nodeStates={nodeStates}
          selectedNodeId={selectedNodeId}
          onSelectNode={handleSelectNode}
          activeNodeIds={activeNodeIds}
          errorNodeId={errorNodeId}
          packetQueue={packetQueue}
          onPacketsConsumed={handlePacketsConsumed}
          liveMode={liveMode}
        />
      )}

      {/* FLOATING MINIMALIST TOP BAR: Back button (left) · Centered Logo · 2D/3D + Live Mode Controls (right) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 px-3 py-2.5 sm:px-6 sm:py-3.5">
        <div className="relative flex items-center justify-between gap-2">
          {/* Left: Back to Dashboard + Desktop 3D/2D Switcher */}
          <div className="pointer-events-auto flex items-center gap-2">
            <Link
              to="/admin/dashboard"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/80 px-3 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-xl transition hover:border-brand-400/60 hover:bg-slate-900/90 sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4 text-sky-400" />
              <span className="hidden md:inline">{tr('Back to Dashboard', 'Kembali ke Dashboard')}</span>
              <span className="hidden sm:inline md:hidden">Dashboard</span>
            </Link>

            {/* 3D / 2D Mode Toggle (Desktop inline) */}
            <div className="hidden items-center rounded-full border border-white/15 bg-slate-950/80 p-1 shadow-lg backdrop-blur-xl md:inline-flex">
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition ${
                  viewMode === '3d'
                    ? 'bg-brand-600 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                3D
              </button>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-bold transition ${
                  viewMode === '2d'
                    ? 'bg-brand-600 text-white shadow'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Network className="h-3.5 w-3.5" />
                2D
              </button>
            </div>
          </div>

          {/* Center: Compact Farnovix Logo + Live Architecture Subtitle */}
          <div className="pointer-events-auto absolute left-1/2 top-0 flex -translate-x-1/2 flex-col items-center">
            <div className="rounded-xl border border-white/10 bg-slate-950/75 px-2.5 py-0.5 shadow-lg backdrop-blur-xl sm:px-3">
              <div className="origin-center scale-[0.82] sm:scale-[0.86]">
                <Logo light />
              </div>
            </div>
            <span className="mt-2 hidden items-center gap-1 rounded-full border border-sky-400/20 bg-slate-950/75 px-2.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-sky-300 backdrop-blur-md md:inline-flex">
              <Radio
                className={`h-2 w-2 ${
                  liveMode && sseConnected ? 'animate-pulse text-emerald-400' : 'text-slate-500'
                }`}
              />
              {viewMode === '3d' ? '3D' : '2D'} Live System Architecture
            </span>
          </div>

          {/* Right: LIVE Mode Toggle, Cluster Badge, Camera Presets, Auto-Orbit, HUD Toggle */}
          <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
            {/* LIVE Real-Time Browser-Tab Watcher Toggle (matched compact height with 7/7 badge) */}
            <button
              type="button"
              onClick={() => setLiveMode((v) => !v)}
              title={tr(
                'Live Mode: Streams real requests from other browser tabs instantly in real-time',
                'Mode Live: Menampilkan aliran data nyata dari tab browser lain secara real-time',
              )}
              className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold shadow-lg backdrop-blur-xl transition ${
                liveMode
                  ? 'border-emerald-400/50 bg-emerald-950/80 text-emerald-200'
                  : 'border-white/15 bg-slate-950/75 text-slate-400 hover:text-white'
              }`}
            >
              <span className="relative flex h-2 w-2">
                {liveMode && (
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    liveMode ? (sseConnected ? 'bg-emerald-400' : 'bg-amber-400') : 'bg-slate-500'
                  }`}
                />
              </span>
              <span>LIVE</span>
              {liveMode && liveCount > 0 && (
                <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.5 font-mono text-[10px] leading-none text-emerald-200">
                  {liveCount}
                </span>
              )}
            </button>

            <div
              className={`hidden h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-bold backdrop-blur-xl xl:inline-flex ${
                onlineServicesCount === totalServicesCount
                  ? 'border-emerald-500/35 bg-emerald-950/70 text-emerald-300'
                  : 'border-amber-500/40 bg-amber-950/75 text-amber-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  onlineServicesCount === totalServicesCount
                    ? 'animate-pulse bg-emerald-400'
                    : 'animate-ping bg-amber-400'
                }`}
              />
              {onlineServicesCount}/{totalServicesCount}
            </div>

            {viewMode === '3d' && (
              <>
                <div className="hidden items-center rounded-full border border-white/10 bg-slate-950/75 p-1 backdrop-blur-xl 2xl:flex">
                  {(
                    [
                      { id: 'iso', label: '3D Iso' },
                      { id: 'top', label: 'n8n Top' },
                      { id: 'services', label: 'Services' },
                      { id: 'gateway', label: 'Gateway' },
                    ] as { id: CameraPreset; label: string }[]
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setCameraPreset(preset.id);
                        setPresetVersion((v) => v + 1);
                      }}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                        cameraPreset === preset.id
                          ? 'bg-brand-600 text-white shadow'
                          : 'text-slate-300 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setAutoOrbit((v) => !v)}
                  title={tr('Toggle 3D Auto-Orbit Presentation Mode', 'Mode Presentasi Auto-Orbit 3D')}
                  className={`hidden h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold backdrop-blur-xl transition md:inline-flex ${
                    autoOrbit
                      ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                      : 'border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-900'
                  }`}
                >
                  <Orbit className={`h-3.5 w-3.5 ${autoOrbit ? 'animate-spin' : ''}`} />
                  <span className="hidden lg:inline">Orbit</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setPolling((v) => !v)}
              title={polling ? tr('Pause telemetry polling', 'Jeda polling telemetri') : tr('Resume telemetry polling', 'Lanjutkan polling telemetri')}
              className={`hidden h-9 w-9 items-center justify-center rounded-full border backdrop-blur-xl transition md:inline-flex ${
                polling
                  ? 'border-emerald-500/35 bg-slate-950/75 text-emerald-400 hover:bg-slate-900'
                  : 'border-amber-500/40 bg-amber-950/70 text-amber-300'
              }`}
            >
              {polling ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setHudVisible((v) => !v)}
              title={hudVisible ? tr('Hide HUD overlays', 'Sembunyikan panel HUD') : tr('Show HUD overlays', 'Tampilkan panel HUD')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-slate-950/75 text-slate-200 backdrop-blur-xl transition hover:bg-slate-900"
            >
              {hudVisible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Compact Row 2: 3D/2D Toggle + Orbit + Panel Drawer Button */}
        <div className="pointer-events-auto mt-3 flex items-center justify-center gap-1.5 lg:hidden">
          <div className="inline-flex items-center rounded-full border border-white/15 bg-slate-950/85 p-0.5 shadow-lg backdrop-blur-xl md:hidden">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                viewMode === '3d' ? 'bg-brand-600 text-white' : 'text-slate-300'
              }`}
            >
              <Box className="h-3 w-3" />
              3D
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                viewMode === '2d' ? 'bg-brand-600 text-white' : 'text-slate-300'
              }`}
            >
              <Network className="h-3 w-3" />
              2D
            </button>
          </div>

          {viewMode === '3d' && (
            <button
              type="button"
              onClick={() => setAutoOrbit((v) => !v)}
              className={`inline-flex h-8 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold backdrop-blur-xl md:hidden ${
                autoOrbit
                  ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                  : 'border-white/15 bg-slate-950/80 text-slate-200'
              }`}
            >
              <Orbit className={`h-3 w-3 ${autoOrbit ? 'animate-spin' : ''}`} />
              Orbit
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setMobileTab('telemetry');
              setMobileSheetOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/85 px-3 text-[11px] font-semibold text-sky-200 shadow-lg backdrop-blur-xl"
          >
            <Cpu className="h-3 w-3 text-sky-400" />
            <span>{telemetry ? `${telemetry.system.cpuUsagePercent.toFixed(0)}%` : 'CPU'}</span>
            <span className="text-white/25">·</span>
            <span>
              {telemetry ? `${telemetry.system.memoryUsagePercent.toFixed(0)}% RAM` : 'RAM'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileTab('services');
              setMobileSheetOpen(true);
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-brand-400/35 bg-brand-950/80 px-3 text-[11px] font-bold text-white shadow-lg backdrop-blur-xl"
          >
            <SlidersHorizontal className="h-3 w-3 text-sky-300" />
            <span>
              {onlineServicesCount}/{totalServicesCount}
            </span>
          </button>
        </div>
      </div>

      {/* LEFT FLOATING HUD (Desktop >= lg): REAL-TIME HOST CPU, RAM, DISK, UPTIME & INFRASTRUCTURE */}
      <AnimatePresence mode="wait">
        {hudVisible && leftOpen && (
          <motion.aside
            key="left-telemetry-open"
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.22 }}
            className="fixed left-4 top-20 z-20 hidden w-[276px] space-y-2.5 lg:block"
          >
            <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-3.5 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-400/25">
                    <Activity className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-white">System Telemetry</p>
                    <p className="truncate text-[10px] text-slate-400">
                      {telemetry ? `${telemetry.system.hostname} · ${telemetry.system.os}` : 'Connecting...'}
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                    {telemetry ? `${telemetry.system.cpuCores}c` : '—'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLeftOpen(false)}
                    title={tr('Collapse System Telemetry', 'Tutup System Telemetry')}
                    aria-label="Collapse System Telemetry"
                    className="grid h-6 w-6 place-items-center rounded-lg text-slate-400 transition hover:bg-white/10 hover:text-white"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* CPU Metric */}
              <div className="mt-3.5 space-y-3">
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-medium text-slate-300">
                      <Cpu className="h-3.5 w-3.5 text-sky-400" />
                      CPU Usage
                    </span>
                    <span className="font-mono font-bold text-sky-300">
                      {telemetry ? `${telemetry.system.cpuUsagePercent.toFixed(1)}%` : '—'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, telemetry?.system.cpuUsagePercent ?? 0)}%` }}
                      />
                    </div>
                    <MiniSparkline values={cpuHistory} color="#38BDF8" />
                  </div>
                </div>

                {/* RAM Metric */}
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-medium text-slate-300">
                      <MemoryStick className="h-3.5 w-3.5 text-emerald-400" />
                      Memory (RAM)
                    </span>
                    <span className="font-mono font-bold text-emerald-300">
                      {telemetry
                        ? `${(telemetry.system.memoryUsedMb / 1024).toFixed(1)} / ${(telemetry.system.memoryTotalMb / 1024).toFixed(1)} GB`
                        : '—'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all duration-500"
                        style={{ width: `${Math.min(100, telemetry?.system.memoryUsagePercent ?? 0)}%` }}
                      />
                    </div>
                    <MiniSparkline values={memHistory} color="#34D399" />
                  </div>
                </div>

                {/* Disk Metric */}
                <div>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1.5 font-medium text-slate-300">
                      <HardDrive className="h-3.5 w-3.5 text-violet-400" />
                      Storage Disk
                    </span>
                    <span className="font-mono font-bold text-violet-300">
                      {telemetry
                        ? `${telemetry.system.diskUsedGb} / ${telemetry.system.diskTotalGb} GB`
                        : '—'}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-violet-400 to-indigo-500 transition-all duration-500"
                      style={{ width: `${Math.min(100, telemetry?.system.diskUsagePercent ?? 0)}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Traffic & Uptime mini stats */}
              <div className="mt-3.5 grid grid-cols-3 gap-1.5 border-t border-white/10 pt-3 text-center">
                <div className="rounded-lg bg-white/[0.04] px-1.5 py-1.5">
                  <p className="text-[9px] uppercase tracking-wider text-slate-400">Req/Min</p>
                  <p className="font-mono text-xs font-bold text-white">
                    {telemetry?.traffic.requestsPerMinute ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-white/[0.04] px-1.5 py-1.5">
                  <p className="text-[9px] uppercase tracking-wider text-slate-400">Total Req</p>
                  <p className="font-mono text-xs font-bold text-sky-300">
                    {telemetry?.traffic.totalRequests ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-white/[0.04] px-1.5 py-1.5">
                  <p className="text-[9px] uppercase tracking-wider text-slate-400">Uptime</p>
                  <p className="font-mono text-[11px] font-bold text-emerald-300">
                    {telemetry ? formatUptime(telemetry.system.uptimeSeconds) : '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Infrastructure Health Card */}
            <div className="rounded-2xl border border-white/10 bg-slate-950/80 p-3.5 shadow-2xl backdrop-blur-xl">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Database className="h-3.5 w-3.5 text-brand-400" />
                Data & Broker Layer
              </p>
              <div className="space-y-1.5">
                {(telemetry?.infrastructure ?? []).map((inf) => (
                  <button
                    key={inf.name}
                    type="button"
                    onClick={() => handleSelectNode(inf.name)}
                    className={`flex w-full items-center justify-between rounded-xl border px-2.5 py-2 text-left transition ${
                      selectedNodeId === inf.name
                        ? 'border-sky-400/50 bg-sky-500/10'
                        : 'border-white/5 bg-white/[0.03] hover:border-white/15 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          inf.status === 'ok' ? 'bg-emerald-400' : 'bg-rose-500'
                        }`}
                      />
                      <div>
                        <p className="text-xs font-semibold text-white">{inf.label}</p>
                        <p className="font-mono text-[10px] text-slate-400">:{inf.port}</p>
                      </div>
                    </div>
                    <span
                      className={`font-mono text-[10px] font-bold ${
                        inf.status === 'ok' ? 'text-emerald-300' : 'text-rose-400'
                      }`}
                    >
                      {inf.status === 'ok' ? `${inf.latencyMs ?? 1}ms` : 'DOWN'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </motion.aside>
        )}

        {hudVisible && !leftOpen && (
          <motion.button
            key="left-telemetry-closed"
            type="button"
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -12 }}
            transition={{ duration: 0.18 }}
            onClick={() => setLeftOpen(true)}
            title={tr('Open System Telemetry', 'Buka System Telemetry')}
            className="fixed left-4 top-20 z-20 hidden items-center gap-2 rounded-full border border-white/15 bg-slate-950/85 px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur-xl transition hover:border-sky-400/50 hover:bg-slate-900 lg:inline-flex"
          >
            <Activity className="h-3.5 w-3.5 text-sky-400" />
            <span>Telemetry</span>
            {telemetry && (
              <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                {telemetry.system.cpuUsagePercent.toFixed(0)}%
              </span>
            )}
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* RIGHT FLOATING HUD (Desktop >= lg): SERVICE POWER CONTROL + NODE INSPECTOR + LIVE TRAFFIC */}
      <AnimatePresence mode="wait">
        {hudVisible && rightOpen && (
          <motion.aside
            key="right-panel-open"
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.22 }}
            className="fixed right-4 top-20 z-20 hidden max-h-[calc(100vh-12.5rem)] w-[320px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950/80 shadow-2xl backdrop-blur-xl lg:flex xl:w-[330px]"
          >
            {/* Tabs + Close button */}
            <div className="flex items-center gap-1 border-b border-white/10 p-1.5 text-[11px] font-semibold">
              <div className="grid flex-1 grid-cols-3 gap-1">
                {(
                  [
                    { id: 'services', label: 'Services', icon: Server },
                    { id: 'inspector', label: 'Inspector', icon: Box },
                    { id: 'traffic', label: 'Live Feed', icon: Terminal },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = rightTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRightTab(tab.id)}
                      className={`flex items-center justify-center gap-1 rounded-xl py-2 transition ${
                        active
                          ? 'bg-brand-600 text-white shadow'
                          : 'text-slate-400 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => setRightOpen(false)}
                title={tr('Collapse Control Panel', 'Tutup Panel Kontrol')}
                aria-label="Collapse Control Panel"
                className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-slate-400 transition hover:bg-white/10 hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            {/* Tab Body */}
            <div className="no-scrollbar flex-1 overflow-y-auto p-3">
              {rightTab === 'services' && (
                <div className="space-y-2">
                  <p className="px-1 text-[11px] text-slate-400">
                    {tr(
                      'Toggle any microservice ON/OFF live to demonstrate fault isolation.',
                      'Matikan atau hidupkan microservice secara live untuk demo isolasi gangguan.',
                    )}
                  </p>
                  {(telemetry?.services ?? []).map((svc) => {
                    const isOnline = svc.status === 'ok';
                    const isBusy = Boolean(busyService[svc.name]);
                    return (
                      <div
                        key={svc.name}
                        onClick={() => setSelectedNodeId(svc.name)}
                        className={`cursor-pointer rounded-xl border p-2.5 transition ${
                          selectedNodeId === svc.name
                            ? 'border-sky-400/50 bg-sky-500/10'
                            : isOnline
                              ? 'border-white/10 bg-white/[0.03] hover:border-white/20'
                              : 'border-rose-500/40 bg-rose-950/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${
                                  isOnline ? 'bg-emerald-400' : 'animate-pulse bg-rose-500'
                                }`}
                              />
                              <span className="truncate font-mono text-xs font-bold text-white">
                                {svc.name}
                              </span>
                              <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                                :{svc.port}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                              <span className={isOnline ? 'text-sky-300' : 'text-rose-400'}>
                                {isOnline ? `${svc.latencyMs ?? 1}ms` : 'OFFLINE'}
                              </span>
                              {typeof svc.memoryMb === 'number' && <span>{svc.memoryMb.toFixed(1)} MB</span>}
                              {svc.pid && <span>PID {svc.pid}</span>}
                              <span>{svc.requestsTotal} req</span>
                            </div>
                          </div>

                          {svc.controllable ? (
                            <div className="flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleServiceAction(svc.name, isOnline ? 'stop' : 'start')}
                                title={isOnline ? tr('Stop service', 'Matikan service') : tr('Start service', 'Hidupkan service')}
                                className={`inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[10px] font-bold transition disabled:opacity-50 ${
                                  isOnline
                                    ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500 hover:text-white'
                                    : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500 hover:text-white'
                                }`}
                              >
                                {isBusy ? (
                                  <Loader2 className="h-3 w-3 animate-spin" />
                                ) : (
                                  <Power className="h-3 w-3" />
                                )}
                                {isOnline ? 'OFF' : 'ON'}
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleServiceAction(svc.name, 'restart')}
                                title={tr('Restart service', 'Restart service')}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/15 hover:text-white disabled:opacity-50"
                              >
                                <RotateCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} />
                              </button>
                            </div>
                          ) : (
                            <span className="rounded-md bg-brand-500/20 px-2 py-0.5 text-[10px] font-bold text-brand-300 ring-1 ring-brand-400/30">
                              HUB
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {rightTab === 'inspector' && (
                <div>
                  {selectedSpec ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
                            style={{ backgroundColor: `${selectedSpec.accentHex}33`, color: selectedSpec.accentHex }}
                          >
                            {selectedSpec.category}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              nodeStates[selectedSpec.id]?.status === 'down'
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                nodeStates[selectedSpec.id]?.status === 'down'
                                  ? 'bg-rose-400'
                                  : 'bg-emerald-400'
                              }`}
                            />
                            {(nodeStates[selectedSpec.id]?.status ?? 'ok').toUpperCase()}
                          </span>
                        </div>

                        <h3 className="mt-2 text-base font-extrabold text-white">{selectedSpec.label}</h3>
                        <p className="mt-0.5 font-mono text-[11px] text-sky-300">
                          {selectedSpec.tech}
                          {selectedSpec.port ? ` · :${selectedSpec.port}` : ''}
                        </p>
                        <p className="mt-2 text-xs leading-relaxed text-slate-300">
                          {isEn ? selectedSpec.description : selectedSpec.descriptionId}
                        </p>
                      </div>

                      {/* Live Telemetry for selected node */}
                      {(selectedSvcTelemetry || selectedInfraTelemetry) && (
                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <p className="text-[10px] uppercase text-slate-400">Latency</p>
                            <p className="mt-0.5 font-mono text-sm font-bold text-sky-300">
                              {selectedSvcTelemetry?.latencyMs ?? selectedInfraTelemetry?.latencyMs ?? '—'}
                              {(selectedSvcTelemetry?.latencyMs ?? selectedInfraTelemetry?.latencyMs) != null ? ' ms' : ''}
                            </p>
                          </div>
                          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5">
                            <p className="text-[10px] uppercase text-slate-400">Memory</p>
                            <p className="mt-0.5 font-mono text-sm font-bold text-emerald-300">
                              {typeof selectedSvcTelemetry?.memoryMb === 'number'
                                ? `${selectedSvcTelemetry.memoryMb.toFixed(1)} MB`
                                : selectedSpec.database
                                  ? 'Isolated DB'
                                  : 'Managed'}
                            </p>
                          </div>
                        </div>
                      )}

                      {selectedSpec.database && (
                        <div className="flex items-center justify-between rounded-xl border border-brand-500/25 bg-brand-950/40 px-3 py-2 text-xs">
                          <span className="text-slate-400">Database</span>
                          <span className="font-mono font-bold text-brand-300">{selectedSpec.database}</span>
                        </div>
                      )}

                      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {tr('Responsibilities', 'Tanggung Jawab Utama')}
                        </p>
                        <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                          {selectedSpec.responsibilities.map((r) => (
                            <li key={r} className="flex items-start gap-2">
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-400" />
                              <span>{r}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {selectedSpec.controllable && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={Boolean(busyService[selectedSpec.id])}
                            onClick={() =>
                              void handleServiceAction(
                                selectedSpec.id,
                                nodeStates[selectedSpec.id]?.status === 'down' ? 'start' : 'stop',
                              )
                            }
                            className={`flex h-9 items-center justify-center gap-1.5 rounded-xl text-xs font-bold transition disabled:opacity-50 ${
                              nodeStates[selectedSpec.id]?.status === 'down'
                                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                : 'bg-rose-600 text-white hover:bg-rose-500'
                            }`}
                          >
                            {busyService[selectedSpec.id] ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Power className="h-3.5 w-3.5" />
                            )}
                            {nodeStates[selectedSpec.id]?.status === 'down'
                              ? tr('Start Service', 'Hidupkan')
                              : tr('Stop Service', 'Matikan')}
                          </button>

                          <button
                            type="button"
                            disabled={Boolean(busyService[selectedSpec.id])}
                            onClick={() => void handleServiceAction(selectedSpec.id, 'restart')}
                            className="flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-50"
                          >
                            <RotateCw className="h-3.5 w-3.5" />
                            Restart
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="py-10 text-center text-xs text-slate-400">
                      <Layers className="mx-auto mb-2 h-7 w-7 text-slate-600" />
                      {tr('Click any 3D node on the canvas to inspect it.', 'Klik node 3D mana saja di kanvas untuk melihat detailnya.')}
                    </div>
                  )}
                </div>
              )}

              {rightTab === 'traffic' && (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-950/35 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            liveMode && sseConnected ? 'animate-pulse bg-emerald-400' : 'bg-slate-500'
                          }`}
                        />
                        {liveMode
                          ? sseConnected
                            ? tr('Live SSE Connected (<5ms)', 'Live SSE Terhubung (<5ms)')
                            : tr('Connecting Live Stream...', 'Menghubungkan Live Stream...')
                          : tr('Live Mode Paused', 'Mode Live Dijeda')}
                      </span>
                      <a
                        href="/register"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-brand-600"
                      >
                        {tr('Test Tab', 'Buka Tab')}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                      {tr(
                        'Open another tab to register, login, or buy a ticket — packets stream across services here instantly.',
                        'Buka tab baru lalu daftar akun, login, atau beli tiket — paket data langsung mengalir antar service di sini.',
                      )}
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setLiveActionsOnly(false)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                          !liveActionsOnly ? 'bg-brand-600 text-white' : 'bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        {tr('All Traffic', 'Semua Request')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setLiveActionsOnly(true)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition ${
                          liveActionsOnly ? 'bg-brand-600 text-white' : 'bg-white/5 text-slate-400 hover:text-white'
                        }`}
                      >
                        {tr('User Actions Only', 'Aksi User Saja')}
                      </button>
                    </div>
                  </div>

                  {telemetry && telemetry.recentTraces.length > 0 ? (
                    telemetry.recentTraces.map((trace) => (
                      <button
                        key={trace.id}
                        type="button"
                        onClick={() => replayLiveTrace(trace, true)}
                        className="w-full rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-left transition hover:border-sky-400/40 hover:bg-sky-500/10"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                trace.method === 'POST'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : trace.method === 'DELETE'
                                    ? 'bg-rose-500/20 text-rose-300'
                                    : 'bg-sky-500/20 text-sky-300'
                              }`}
                            >
                              {trace.method}
                            </span>
                            <span
                              className={`font-mono text-[10px] font-bold ${
                                trace.status >= 500
                                  ? 'text-rose-400'
                                  : trace.status >= 400
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              }`}
                            >
                              {trace.status}
                            </span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-400">{trace.latencyMs}ms</span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-white">{trace.label}</p>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-slate-400">{trace.path}</p>
                      </button>
                    ))
                  ) : (
                    <div className="rounded-xl border border-dashed border-white/10 py-8 text-center text-xs text-slate-400">
                      <Zap className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                      {tr(
                        'Waiting for live API traffic... Open another tab and register/browse events!',
                        'Menunggu trafik live... Buka tab lain lalu daftar/jelajahi event untuk melihat animasi nyata!',
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.aside>
        )}

        {hudVisible && !rightOpen && (
          <motion.button
            key="right-panel-closed"
            type="button"
            initial={{ opacity: 0, x: 12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 12 }}
            transition={{ duration: 0.18 }}
            onClick={() => setRightOpen(true)}
            title={tr('Open Services & Inspector Panel', 'Buka Panel Services & Inspector')}
            className="fixed right-4 top-20 z-20 hidden items-center gap-2 rounded-full border border-white/15 bg-slate-950/85 px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur-xl transition hover:border-sky-400/50 hover:bg-slate-900 lg:inline-flex"
          >
            <ChevronLeft className="h-3.5 w-3.5 text-slate-400" />
            <Server className="h-3.5 w-3.5 text-sky-400" />
            <span>Services</span>
            <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
              {onlineServicesCount}/{totalServicesCount}
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* MOBILE / TABLET BOTTOM SHEET DRAWER (< lg): Full Telemetry, Services ON/OFF, Node Inspector & Live Feed */}
      <AnimatePresence>
        {mobileSheetOpen && (
          <>
            <motion.div
              key="arch-mobile-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileSheetOpen(false)}
              className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm lg:hidden"
            />
            <motion.div
              key="arch-mobile-sheet"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 360, damping: 32 }}
              className="fixed inset-x-0 bottom-0 z-50 flex max-h-[76vh] flex-col overflow-hidden rounded-t-3xl border-t border-white/15 bg-slate-950/95 shadow-2xl backdrop-blur-2xl lg:hidden"
            >
              {/* Drag handle + Header */}
              <div className="flex flex-col items-center border-b border-white/10 px-4 pb-2.5 pt-2.5">
                <span className="mb-2 h-1 w-10 rounded-full bg-white/25" />
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-white/[0.04] p-1 text-[11px] font-semibold">
                    {(
                      [
                        { id: 'telemetry', label: 'CPU/RAM' },
                        { id: 'services', label: 'Services' },
                        { id: 'inspector', label: 'Node' },
                        { id: 'traffic', label: 'Live' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setMobileTab(t.id)}
                        className={`rounded-lg py-1.5 transition ${
                          mobileTab === t.id
                            ? 'bg-brand-600 text-white shadow'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileSheetOpen(false)}
                    aria-label="Close panel"
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-white/10 bg-white/5 text-slate-300 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Mobile Sheet Scrollable Body */}
              <div className="flex-1 overflow-y-auto p-4 pb-6">
                {mobileTab === 'telemetry' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                        <p className="text-[10px] text-slate-400">CPU ({telemetry?.system.cpuCores ?? '—'}c)</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-sky-300">
                          {telemetry ? `${telemetry.system.cpuUsagePercent.toFixed(1)}%` : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                        <p className="text-[10px] text-slate-400">RAM</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-emerald-300">
                          {telemetry ? `${telemetry.system.memoryUsagePercent.toFixed(0)}%` : '—'}
                        </p>
                        <p className="font-mono text-[9px] text-slate-400">
                          {telemetry
                            ? `${(telemetry.system.memoryUsedMb / 1024).toFixed(1)}/${(telemetry.system.memoryTotalMb / 1024).toFixed(1)}G`
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                        <p className="text-[10px] text-slate-400">Disk</p>
                        <p className="mt-1 font-mono text-base font-extrabold text-violet-300">
                          {telemetry ? `${telemetry.system.diskUsagePercent.toFixed(0)}%` : '—'}
                        </p>
                        <p className="font-mono text-[9px] text-slate-400">
                          {telemetry ? `${telemetry.system.diskUsedGb}/${telemetry.system.diskTotalGb}G` : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl bg-white/[0.04] p-2">
                        <p className="text-[9px] uppercase text-slate-400">Req/Min</p>
                        <p className="font-mono text-xs font-bold text-white">
                          {telemetry?.traffic.requestsPerMinute ?? 0}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2">
                        <p className="text-[9px] uppercase text-slate-400">Total Req</p>
                        <p className="font-mono text-xs font-bold text-sky-300">
                          {telemetry?.traffic.totalRequests ?? 0}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white/[0.04] p-2">
                        <p className="text-[9px] uppercase text-slate-400">Uptime</p>
                        <p className="font-mono text-[11px] font-bold text-emerald-300">
                          {telemetry ? formatUptime(telemetry.system.uptimeSeconds) : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Data & Broker Layer
                      </p>
                      {(telemetry?.infrastructure ?? []).map((inf) => (
                        <div
                          key={inf.name}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-2 w-2 rounded-full ${
                                inf.status === 'ok' ? 'bg-emerald-400' : 'bg-rose-500'
                              }`}
                            />
                            <span className="text-xs font-semibold text-white">{inf.label}</span>
                          </div>
                          <span
                            className={`font-mono text-[11px] font-bold ${
                              inf.status === 'ok' ? 'text-emerald-300' : 'text-rose-400'
                            }`}
                          >
                            {inf.status === 'ok' ? `${inf.latencyMs ?? 1}ms` : 'DOWN'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {mobileTab === 'services' && (
                  <div className="space-y-2">
                    {(telemetry?.services ?? []).map((svc) => {
                      const isOnline = svc.status === 'ok';
                      const isBusy = Boolean(busyService[svc.name]);
                      return (
                        <div
                          key={svc.name}
                          className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                            isOnline
                              ? 'border-white/10 bg-white/[0.03]'
                              : 'border-rose-500/40 bg-rose-950/35'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  isOnline ? 'bg-emerald-400' : 'animate-pulse bg-rose-500'
                                }`}
                              />
                              <span className="truncate font-mono text-xs font-bold text-white">
                                {svc.name}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400">:{svc.port}</span>
                            </div>
                            <p className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {isOnline ? `${svc.latencyMs ?? 1}ms` : 'OFFLINE'}
                              {typeof svc.memoryMb === 'number' ? ` · ${svc.memoryMb.toFixed(1)} MB` : ''}
                            </p>
                          </div>

                          {svc.controllable ? (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleServiceAction(svc.name, isOnline ? 'stop' : 'start')}
                                className={`inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition disabled:opacity-50 ${
                                  isOnline
                                    ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                                    : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                                }`}
                              >
                                {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Power className="h-3 w-3" />}
                                {isOnline ? 'OFF' : 'ON'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleServiceAction(svc.name, 'restart')}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300"
                              >
                                <RotateCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                              </button>
                            </div>
                          ) : (
                            <span className="rounded-md bg-brand-500/20 px-2 py-0.5 text-[10px] font-bold text-brand-300">
                              HUB
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {mobileTab === 'inspector' && (
                  <div>
                    {selectedSpec ? (
                      <div className="space-y-3">
                        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="rounded-md px-2 py-0.5 text-[10px] font-bold uppercase"
                              style={{ backgroundColor: `${selectedSpec.accentHex}33`, color: selectedSpec.accentHex }}
                            >
                              {selectedSpec.category}
                            </span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                nodeStates[selectedSpec.id]?.status === 'down'
                                  ? 'bg-rose-500/20 text-rose-300'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {(nodeStates[selectedSpec.id]?.status ?? 'ok').toUpperCase()}
                            </span>
                          </div>
                          <h3 className="mt-2 text-base font-extrabold text-white">{selectedSpec.label}</h3>
                          <p className="font-mono text-[11px] text-sky-300">
                            {selectedSpec.tech}
                            {selectedSpec.port ? ` · :${selectedSpec.port}` : ''}
                          </p>
                          <p className="mt-2 text-xs leading-relaxed text-slate-300">
                            {isEn ? selectedSpec.description : selectedSpec.descriptionId}
                          </p>
                        </div>

                        {selectedSpec.controllable && (
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={Boolean(busyService[selectedSpec.id])}
                              onClick={() =>
                                void handleServiceAction(
                                  selectedSpec.id,
                                  nodeStates[selectedSpec.id]?.status === 'down' ? 'start' : 'stop',
                                )
                              }
                              className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold ${
                                nodeStates[selectedSpec.id]?.status === 'down'
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-rose-600 text-white'
                              }`}
                            >
                              <Power className="h-3.5 w-3.5" />
                              {nodeStates[selectedSpec.id]?.status === 'down'
                                ? tr('Start Service', 'Hidupkan')
                                : tr('Stop Service', 'Matikan')}
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(busyService[selectedSpec.id])}
                              onClick={() => void handleServiceAction(selectedSpec.id, 'restart')}
                              className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 text-xs font-bold text-white"
                            >
                              <RotateCw className="h-3.5 w-3.5" />
                              Restart
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="py-6 text-center text-xs text-slate-400">
                        {tr('Tap any node on the canvas to inspect it.', 'Ketuk node mana saja di kanvas untuk melihat detailnya.')}
                      </p>
                    )}
                  </div>
                )}

                {mobileTab === 'traffic' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/25 bg-emerald-950/35 px-3 py-2">
                      <span className="text-[11px] font-bold text-emerald-300">
                        {liveMode && sseConnected ? 'Live SSE (<5ms)' : 'Live Stream'}
                      </span>
                      <a
                        href="/register"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-[10px] font-bold text-white"
                      >
                        {tr('Open Test Tab', 'Buka Tab Test')}
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    </div>
                    {(telemetry?.recentTraces ?? []).slice(0, 15).map((trace) => (
                      <button
                        key={trace.id}
                        type="button"
                        onClick={() => {
                          setMobileSheetOpen(false);
                          replayLiveTrace(trace, true);
                        }}
                        className="w-full rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-left"
                      >
                        <div className="flex items-center justify-between font-mono text-[10px]">
                          <span className="font-bold text-sky-300">
                            {trace.method} · {trace.status}
                          </span>
                          <span className="text-slate-400">{trace.latencyMs}ms</span>
                        </div>
                        <p className="mt-1 truncate text-xs font-semibold text-white">{trace.label}</p>
                        <p className="truncate font-mono text-[10px] text-slate-400">{trace.path}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* BOTTOM FLOATING n8n INTERACTIVE WORKFLOW BAR + STEP TIMELINE */}
      <AnimatePresence>
        {hudVisible && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.22 }}
            className="pointer-events-none fixed inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-2.5 sm:bottom-4 sm:gap-2.5 sm:px-4"
          >
            {/* Active n8n Step-by-Step Execution Strip */}
            <AnimatePresence>
              {activeRun && (
                <motion.div
                  key={activeRun.id}
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="pointer-events-auto max-h-36 w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/15 bg-slate-950/90 px-3.5 py-2.5 shadow-2xl backdrop-blur-xl sm:max-h-none sm:px-4 sm:py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: activeRun.failedNodeId ? '#EF4444' : activeRun.color }}
                      />
                      <span className="text-xs font-bold text-white">{activeRun.title}</span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-300">
                        Step {Math.min(activeRun.stepIndex + 1, activeRun.totalSteps)}/{activeRun.totalSteps}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        clearTimers();
                        setActiveRun(null);
                        setActiveNodeIds([]);
                        setErrorNodeId(null);
                      }}
                      className="text-[11px] font-medium text-slate-400 hover:text-white"
                    >
                      {tr('Close', 'Tutup')}
                    </button>
                  </div>

                  {/* Current Step Detail or Fault Isolation Alert */}
                  {activeRun.failedMessage ? (
                    <div className="mt-2 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/60 px-3 py-2 text-xs font-medium text-rose-200">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" />
                      <span>{activeRun.failedMessage}</span>
                    </div>
                  ) : (
                    activeRun.steps[activeRun.stepIndex] && (
                      <p className="mt-1.5 text-xs text-sky-200">
                        <strong className="text-white">{activeRun.steps[activeRun.stepIndex].label}</strong>
                        {' — '}
                        <span className="text-slate-300">{activeRun.steps[activeRun.stepIndex].detail}</span>
                      </p>
                    )
                  )}

                  {/* n8n Node Pill Breadcrumb */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {activeRun.steps.map((st, idx) => {
                      const reached = idx <= activeRun.stepIndex;
                      const current = idx === activeRun.stepIndex;
                      const failed = activeRun.failedNodeId === st.to && current;
                      return (
                        <span
                          key={`${st.from}-${st.to}-${idx}`}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 font-mono text-[10px] transition ${
                            failed
                              ? 'border-rose-500 bg-rose-500/25 font-bold text-rose-200'
                              : current
                                ? 'border-sky-400 bg-sky-500/25 font-bold text-white'
                                : reached
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                                  : 'border-white/10 bg-white/5 text-slate-500'
                          }`}
                        >
                          {idx + 1}. {st.to}
                        </span>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Interactive Presentation Scenario Dock + Flow Speed Controls (Collapsible) */}
            {bottomOpen ? (
              <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/85 p-1.5 shadow-2xl backdrop-blur-xl no-scrollbar sm:p-2">
                {/* Animation Speed Selector (0.25x Slowest -> 2x Fast) */}
                <div
                  className="flex shrink-0 items-center gap-0.5 rounded-xl border border-white/10 bg-white/[0.04] p-0.5"
                  title={tr('Packet flow animation speed', 'Kecepatan animasi aliran paket')}
                >
                  <span className="hidden items-center px-1.5 text-sky-400 sm:inline-flex">
                    <Gauge className="h-3.5 w-3.5" />
                  </span>
                  {([0.25, 0.5, 1, 2] as const).map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => setFlowSpeed(spd)}
                      className={`rounded-lg px-2 py-1 font-mono text-[10px] font-bold transition sm:text-[11px] ${
                        flowSpeed === spd
                          ? 'bg-sky-500 text-slate-950 shadow'
                          : 'text-slate-400 hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <span className="mx-0.5 h-5 w-px shrink-0 bg-white/10" />

                <span className="hidden items-center gap-1.5 px-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-300 md:inline-flex">
                  <Sparkles className="h-3.5 w-3.5" />
                  {tr('Simulate Flow', 'Simulasi Alur')}
                </span>
                {ARCH_WORKFLOWS.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => runWorkflowScenario(wf)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.05] px-2.5 py-1.5 text-[11px] font-semibold text-slate-100 transition hover:border-sky-400/50 hover:bg-white/10 active:scale-[0.98] sm:gap-2 sm:px-3 sm:py-2 sm:text-xs"
                  >
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: wf.color }} />
                    <span>{isEn ? wf.title : wf.titleId}</span>
                  </button>
                ))}

                <span className="mx-0.5 h-5 w-px shrink-0 bg-white/10" />

                <button
                  type="button"
                  onClick={() => setBottomOpen(false)}
                  title={tr('Collapse Simulate Flow bar', 'Tutup bar Simulasi Alur')}
                  aria-label="Collapse Simulate Flow bar"
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setBottomOpen(true)}
                title={tr('Open Simulate Flow & Speed controls', 'Buka Simulasi Alur & Kecepatan')}
                className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/85 px-4 py-2 text-xs font-semibold text-slate-100 shadow-xl backdrop-blur-xl transition hover:border-sky-400/50 hover:bg-slate-900"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                <span>{tr('Simulate Flow', 'Simulasi Alur')}</span>
                <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">
                  {flowSpeed}x
                </span>
                <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
