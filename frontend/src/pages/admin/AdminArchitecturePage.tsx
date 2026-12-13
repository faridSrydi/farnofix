import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Box,
  Cpu,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  Layers,
  Loader2,
  MemoryStick,
  Orbit,
  Pause,
  Play,
  Power,
  Radio,
  RotateCw,
  Server,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import Architecture3DScene, {
  type CameraPreset,
  type FlowPacketBurst,
  type NodeLiveState,
} from '../../components/architecture/Architecture3DScene';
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
  const [polling, setPolling] = useState(true);
  const [hudVisible, setHudVisible] = useState(true);
  const [rightTab, setRightTab] = useState<'services' | 'inspector' | 'traffic'>('services');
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

  // Fire a live real-traffic trace through the 3D network
  const replayLiveTrace = useCallback(
    (trace: ArchitectureLiveTrace) => {
      if (trace.nodes.length < 2) return;
      clearTimers();
      setErrorNodeId(null);

      const isErr = trace.status >= 500;
      const color = isErr ? '#EF4444' : '#38BDF8';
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
      setActiveNodeIds([trace.nodes[0]]);

      const hopMs = 540;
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
              id: `${trace.id}-${idx}-${Date.now()}`,
              from: step.from,
              to: step.to,
              color: step.color,
              isError: isLastErr,
              durationMs: hopMs - 60,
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
      }, steps.length * hopMs + 2200);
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

      const hopMs = 820;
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
              durationMs: hopMs - 100,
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
      }, stepsToExecute.length * hopMs + 2600);
      timersRef.current.push(doneTimer);
    },
    [clearTimers, isEn, notify, tr],
  );

  // Live telemetry polling (every 2.5s) + automatic live traffic animation
  const fetchTelemetry = useCallback(async () => {
    try {
      const data = await api.architecture.telemetry();
      setTelemetry(data);
      setCpuHistory((prev) => [...prev.slice(-24), data.system.cpuUsagePercent]);
      setMemHistory((prev) => [...prev.slice(-24), data.system.memoryUsagePercent]);

      if (!firstFetchDoneRef.current) {
        data.recentTraces.forEach((t) => seenTraceIdsRef.current.add(t.id));
        firstFetchDoneRef.current = true;
      } else {
        const fresh = data.recentTraces.filter((t) => !seenTraceIdsRef.current.has(t.id));
        if (fresh.length > 0) {
          fresh.forEach((t) => seenTraceIdsRef.current.add(t.id));
          // Animate the newest live request automatically in 3D!
          replayLiveTrace(fresh[0]);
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
      {/* FULLSCREEN 3D THREE.JS ARCHITECTURE CANVAS */}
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
      />

      {/* FLOATING MINIMALIST TOP BAR: Back button (left) · Centered Logo · Camera & Presentation Controls (right) */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-30 flex items-center justify-between px-4 py-3.5 sm:px-6">
        {/* Left: Back to Dashboard */}
        <div className="pointer-events-auto flex items-center gap-2">
          <Link
            to="/admin/dashboard"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-slate-950/75 px-3.5 py-2 text-xs font-semibold text-slate-100 shadow-lg backdrop-blur-xl transition hover:border-brand-400/60 hover:bg-slate-900/90 sm:px-4 sm:text-sm"
          >
            <ArrowLeft className="h-4 w-4 text-sky-400" />
            <span className="hidden sm:inline">{tr('Back to Dashboard', 'Kembali ke Dashboard')}</span>
            <span className="sm:hidden">{tr('Dashboard', 'Dashboard')}</span>
          </Link>
        </div>

        {/* Center: Farnovix Logo + Live Architecture Subtitle */}
        <div className="pointer-events-auto absolute left-1/2 top-3.5 flex -translate-x-1/2 flex-col items-center">
          <div className="rounded-2xl border border-white/10 bg-slate-950/70 px-4 py-1.5 shadow-lg backdrop-blur-xl">
            <Logo light />
          </div>
          <span className="mt-1 hidden items-center gap-1.5 rounded-full border border-sky-400/20 bg-slate-950/70 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-sky-300 backdrop-blur-md md:inline-flex">
            <Radio className="h-2.5 w-2.5 animate-pulse text-emerald-400" />
            3D Live System Architecture
          </span>
        </div>

        {/* Right: Cluster Badge, Camera Presets, Auto-Orbit, HUD Toggle */}
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <div
            className={`hidden items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold backdrop-blur-xl lg:inline-flex ${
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
            {onlineServicesCount}/{totalServicesCount} Services
          </div>

          <div className="hidden items-center rounded-full border border-white/10 bg-slate-950/75 p-1 backdrop-blur-xl xl:flex">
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
            className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold backdrop-blur-xl transition ${
              autoOrbit
                ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                : 'border-white/15 bg-slate-950/75 text-slate-200 hover:bg-slate-900'
            }`}
          >
            <Orbit className={`h-3.5 w-3.5 ${autoOrbit ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Orbit</span>
          </button>

          <button
            type="button"
            onClick={() => setPolling((v) => !v)}
            title={polling ? tr('Pause live polling', 'Jeda polling live') : tr('Resume live polling', 'Lanjutkan polling live')}
            className={`inline-flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-xl transition ${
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

      {/* LEFT FLOATING HUD: REAL-TIME HOST CPU, RAM, DISK, UPTIME & INFRASTRUCTURE */}
      <AnimatePresence>
        {hudVisible && (
          <motion.aside
            initial={{ opacity: 0, x: -20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -20 }}
            transition={{ duration: 0.22 }}
            className="fixed left-4 top-20 z-20 hidden w-[276px] space-y-2.5 md:block"
          >
            <div className="rounded-2xl border border-white/10 bg-slate-950/78 p-3.5 shadow-2xl backdrop-blur-xl">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-400/25">
                    <Activity className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-xs font-bold text-white">System Telemetry</p>
                    <p className="text-[10px] text-slate-400">
                      {telemetry ? `${telemetry.system.hostname} · ${telemetry.system.os}` : 'Connecting...'}
                    </p>
                  </div>
                </div>
                <span className="rounded-md bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                  {telemetry ? `${telemetry.system.cpuCores}c` : '—'}
                </span>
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
            <div className="rounded-2xl border border-white/10 bg-slate-950/78 p-3.5 shadow-2xl backdrop-blur-xl">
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
      </AnimatePresence>

      {/* RIGHT FLOATING HUD: SERVICE POWER CONTROL + NODE INSPECTOR + LIVE TRAFFIC */}
      <AnimatePresence>
        {hudVisible && (
          <motion.aside
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 20 }}
            transition={{ duration: 0.22 }}
            className="fixed right-4 top-20 z-20 flex max-h-[calc(100vh-12.5rem)] w-[310px] flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950/80 shadow-2xl backdrop-blur-xl sm:w-[330px]"
          >
            {/* Tabs */}
            <div className="grid grid-cols-3 border-b border-white/10 p-1.5 text-[11px] font-semibold">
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
                    className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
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

            {/* Tab Body */}
            <div className="flex-1 overflow-y-auto p-3">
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
                <div className="space-y-2">
                  <p className="px-1 text-[11px] text-slate-400">
                    {tr(
                      'Real requests passing through API Gateway animate automatically in 3D. Click any row to replay.',
                      'Request nyata yang masuk lewat API Gateway otomatis teranimasi di 3D. Klik baris untuk memutar ulang.',
                    )}
                  </p>
                  {telemetry && telemetry.recentTraces.length > 0 ? (
                    telemetry.recentTraces.map((trace) => (
                      <button
                        key={trace.id}
                        type="button"
                        onClick={() => replayLiveTrace(trace)}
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
      </AnimatePresence>

      {/* BOTTOM FLOATING n8n INTERACTIVE WORKFLOW BAR + STEP TIMELINE */}
      <AnimatePresence>
        {hudVisible && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.22 }}
            className="pointer-events-none fixed inset-x-0 bottom-4 z-20 flex flex-col items-center gap-2.5 px-4"
          >
            {/* Active n8n Step-by-Step Execution Strip */}
            <AnimatePresence>
              {activeRun && (
                <motion.div
                  key={activeRun.id}
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 10 }}
                  className="pointer-events-auto w-full max-w-3xl rounded-2xl border border-white/15 bg-slate-950/88 px-4 py-3 shadow-2xl backdrop-blur-xl"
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

            {/* Interactive Presentation Scenario Dock */}
            <div className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/12 bg-slate-950/82 p-2 shadow-2xl backdrop-blur-xl no-scrollbar">
              <span className="hidden items-center gap-1.5 px-2.5 text-[11px] font-bold uppercase tracking-wider text-sky-300 sm:inline-flex">
                <Sparkles className="h-3.5 w-3.5" />
                {tr('Simulate Flow', 'Simulasi Alur')}
              </span>
              {ARCH_WORKFLOWS.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => runWorkflowScenario(wf)}
                  className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-xs font-semibold text-slate-100 transition hover:border-sky-400/50 hover:bg-white/12 active:scale-[0.98]"
                >
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: wf.color }} />
                  <span>{isEn ? wf.title : wf.titleId}</span>
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
