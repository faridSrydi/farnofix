import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { ARCH_EDGES, ARCH_NODES, type ArchNodeSpec } from './architectureConfig';

export type CameraPreset = 'iso' | 'top' | 'services' | 'gateway';

export interface NodeLiveState {
  status: 'ok' | 'degraded' | 'down';
  latencyMs?: number | null;
  memoryMb?: number | null;
  requestsTotal?: number;
}

export interface FlowPacketBurst {
  id: string;
  from: string;
  to: string;
  color: string;
  isError?: boolean;
  durationMs?: number;
}

interface Architecture3DSceneProps {
  nodeStates: Record<string, NodeLiveState>;
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
  activeNodeIds: string[];
  errorNodeId: string | null;
  packetQueue: FlowPacketBurst[];
  onPacketsConsumed: (ids: string[]) => void;
  cameraPreset: CameraPreset;
  presetVersion: number;
  autoOrbit: boolean;
  liveMode: boolean;
}

interface NodeMeshBundle {
  spec: ArchNodeSpec;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  frontMat: THREE.MeshBasicMaterial;
  frontCanvas: HTMLCanvasElement;
  frontTexture: THREE.CanvasTexture;
  ledMat: THREE.MeshStandardMaterial;
  borderMat: THREE.MeshBasicMaterial;
  selectionRing: THREE.Mesh;
  baseY: number;
  flashStrength: number;
  flashColor: THREE.Color;
  lastRenderSignature: string;
}

interface EdgeBundle {
  id: string;
  from: string;
  to: string;
  curve: THREE.CubicBezierCurve3;
  tubeMesh: THREE.Mesh;
  tubeMat: THREE.MeshBasicMaterial;
  baseColor: THREE.Color;
  ambientDot: THREE.Mesh;
  ambientOffset: number;
  ambientSpeed: number;
}

interface ActiveComet {
  curve: THREE.CubicBezierCurve3;
  group: THREE.Group;
  spheres: THREE.Mesh[];
  toNodeId: string;
  color: THREE.Color;
  isError: boolean;
  progress: number;
  durationSec: number;
}

interface PulseRing {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  iso: { pos: [-0.8, 15.8, 24.2], target: [1.0, 1.5, 0.2] },
  top: { pos: [1.0, 29.5, 6.2], target: [1.0, 1.0, 0.2] },
  services: { pos: [1.2, 8.8, 15.5], target: [4.2, 2.2, 0.2] },
  gateway: { pos: [-5.5, 7.2, 11.8], target: [-3.4, 2.2, 0.0] },
};

function categoryBadgeText(cat: ArchNodeSpec['category']): string {
  switch (cat) {
    case 'client':
      return 'FRONTEND SPA';
    case 'edge':
      return 'EDGE PROXY';
    case 'gateway':
      return 'API GATEWAY';
    case 'microservice':
      return 'RUST SERVICE';
    case 'infra':
      return 'INFRASTRUCTURE';
    case 'external':
      return 'EXTERNAL API';
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function renderNodeTexture(
  canvas: HTMLCanvasElement,
  spec: ArchNodeSpec,
  live: NodeLiveState,
  isSelected: boolean,
  isActive: boolean,
  isError: boolean,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const isDown = live.status === 'down' || isError;
  const isDegraded = live.status === 'degraded';
  const accent = isDown ? '#EF4444' : isDegraded ? '#F59E0B' : spec.accentHex;

  // Card background gradient
  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (isDown) {
    grad.addColorStop(0, '#1D0D16');
    grad.addColorStop(1, '#120A12');
  } else if (isActive || isSelected) {
    grad.addColorStop(0, '#101F3F');
    grad.addColorStop(1, '#0B1328');
  } else {
    grad.addColorStop(0, '#0E172C');
    grad.addColorStop(1, '#091020');
  }

  drawRoundedRect(ctx, 10, 10, w - 20, h - 20, 32);
  ctx.fillStyle = grad;
  ctx.fill();

  // Outer glowing border
  ctx.lineWidth = isSelected || isActive ? 7 : 4;
  ctx.strokeStyle = isSelected ? '#38BDF8' : isActive ? accent : isDown ? 'rgba(239,68,68,0.75)' : 'rgba(148,163,184,0.28)';
  ctx.stroke();

  // Top accent ribbon inside card
  ctx.save();
  drawRoundedRect(ctx, 14, 14, w - 28, h - 28, 28);
  ctx.clip();
  const topBar = ctx.createLinearGradient(0, 0, w, 0);
  topBar.addColorStop(0, accent);
  topBar.addColorStop(1, 'rgba(56,189,248,0.35)');
  ctx.fillStyle = topBar;
  ctx.fillRect(0, 0, w, 24);
  ctx.restore();

  // Subtle ambient glow blob top-right
  const glow = ctx.createRadialGradient(w - 110, 80, 10, w - 110, 80, 210);
  glow.addColorStop(0, isDown ? 'rgba(239,68,68,0.22)' : 'rgba(56,189,248,0.16)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(14, 14, w - 28, h - 28);

  // Category badge (top-left)
  const badgeLabel = categoryBadgeText(spec.category);
  ctx.font = '700 22px "Inter", "Segoe UI", system-ui, sans-serif';
  const badgeW = ctx.measureText(badgeLabel).width + 36;
  drawRoundedRect(ctx, 42, 54, badgeW, 42, 12);
  ctx.fillStyle = isDown ? 'rgba(239,68,68,0.22)' : 'rgba(30,41,59,0.9)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = isDown ? 'rgba(248,113,113,0.5)' : 'rgba(148,163,184,0.35)';
  ctx.stroke();
  ctx.fillStyle = isDown ? '#FCA5A5' : '#94A3B8';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeLabel, 60, 76);

  // Status Pill (top-right)
  const statusText = isDown ? 'OFFLINE' : isDegraded ? 'DEGRADED' : 'ONLINE';
  const statusColor = isDown ? '#EF4444' : isDegraded ? '#F59E0B' : '#10B981';
  const statusBg = isDown
    ? 'rgba(239,68,68,0.22)'
    : isDegraded
      ? 'rgba(245,158,11,0.22)'
      : 'rgba(16,185,129,0.2)';
  ctx.font = '800 23px "Inter", "Segoe UI", system-ui, sans-serif';
  const stW = ctx.measureText(statusText).width + 58;
  const stX = w - 42 - stW;
  drawRoundedRect(ctx, stX, 54, stW, 42, 21);
  ctx.fillStyle = statusBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = statusColor;
  ctx.stroke();

  // Status dot
  ctx.beginPath();
  ctx.arc(stX + 24, 75, 8, 0, Math.PI * 2);
  ctx.fillStyle = statusColor;
  ctx.fill();
  ctx.fillStyle = isDown ? '#FECACA' : isDegraded ? '#FDE68A' : '#A7F3D0';
  ctx.fillText(statusText, stX + 42, 76);

  // Main Node Title
  ctx.font = '800 48px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#F8FAFC';
  ctx.textBaseline = 'middle';
  ctx.fillText(spec.shortLabel, 42, 162);

  // Tech subtitle + Port
  ctx.font = '600 26px "Inter", "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = '#94A3B8';
  const subtitle = spec.port ? `${spec.tech}  ·  :${spec.port}` : spec.tech;
  ctx.fillText(subtitle, 42, 218);

  // Bottom divider
  ctx.strokeStyle = 'rgba(148,163,184,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(42, 266);
  ctx.lineTo(w - 42, 266);
  ctx.stroke();

  // Bottom live telemetry strip
  const latLabel =
    live.status === 'down'
      ? 'NO RESPONSE'
      : typeof live.latencyMs === 'number'
        ? `${live.latencyMs} ms`
        : 'ACTIVE';
  const memLabel =
    typeof live.memoryMb === 'number'
      ? `${live.memoryMb.toFixed(1)} MB`
      : spec.database
        ? spec.database.replace('farnovix_', '')
        : spec.category === 'infra'
          ? 'CONNECTED'
          : 'EDGE TLS';

  ctx.font = '700 24px ui-monospace, "Cascadia Code", Consolas, monospace';
  ctx.fillStyle = isDown ? '#F87171' : '#38BDF8';
  ctx.fillText(`LAT ${latLabel}`, 42, 316);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#CBD5E1';
  ctx.fillText(memLabel, w - 42, 316);
  ctx.textAlign = 'left';
}

function buildEdgeCurve(fromPos: THREE.Vector3, toPos: THREE.Vector3, fromWidth: number, toWidth: number) {
  const goingRight = toPos.x >= fromPos.x;
  const start = new THREE.Vector3(
    fromPos.x + (goingRight ? fromWidth * 0.5 : -fromWidth * 0.5),
    fromPos.y,
    fromPos.z,
  );
  const end = new THREE.Vector3(
    toPos.x + (goingRight ? -toWidth * 0.5 : toWidth * 0.5),
    toPos.y,
    toPos.z,
  );

  const dx = Math.abs(end.x - start.x);
  const handle = Math.max(2.2, dx * 0.48);
  const liftY = goingRight ? 0.35 : 1.45; // Reverse/async broker edges arch nicely above

  const c1 = new THREE.Vector3(
    start.x + (goingRight ? handle : -handle),
    start.y + liftY,
    start.z,
  );
  const c2 = new THREE.Vector3(
    end.x + (goingRight ? -handle : handle),
    end.y + liftY,
    end.z,
  );

  return new THREE.CubicBezierCurve3(start, c1, c2, end);
}

export default function Architecture3DScene({
  nodeStates,
  selectedNodeId,
  onSelectNode,
  activeNodeIds,
  errorNodeId,
  packetQueue,
  onPacketsConsumed,
  cameraPreset,
  presetVersion,
  autoOrbit,
  liveMode,
}: Architecture3DSceneProps) {
  const mountRef = useRef<HTMLDivElement>(null);

  // Refs for syncing React state cleanly into the 60fps Three.js render loop
  const nodeStatesRef = useRef(nodeStates);
  nodeStatesRef.current = nodeStates;

  const selectedRef = useRef(selectedNodeId);
  selectedRef.current = selectedNodeId;

  const activeSetRef = useRef<Set<string>>(new Set(activeNodeIds));
  activeSetRef.current = new Set(activeNodeIds);

  const errorNodeRef = useRef(errorNodeId);
  errorNodeRef.current = errorNodeId;

  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;

  const liveModeRef = useRef(liveMode);
  liveModeRef.current = liveMode;

  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  const spawnCometRef = useRef<((burst: FlowPacketBurst) => void) | null>(null);
  const moveCameraRef = useRef<((preset: CameraPreset) => void) | null>(null);

  // Consume newly pushed packet bursts into the Three.js scene
  useEffect(() => {
    if (!packetQueue.length || !spawnCometRef.current) return;
    const consumed: string[] = [];
    for (const burst of packetQueue) {
      spawnCometRef.current(burst);
      consumed.push(burst.id);
    }
    if (consumed.length) {
      onPacketsConsumed(consumed);
    }
  }, [packetQueue, onPacketsConsumed]);

  // Smooth camera transition when preset changes
  useEffect(() => {
    moveCameraRef.current?.(cameraPreset);
  }, [cameraPreset, presetVersion]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#040814');
    scene.fog = new THREE.FogExp2('#040814', 0.0155);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 160);
    const initialPreset = CAMERA_PRESETS.iso;
    camera.position.set(...initialPreset.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.target.set(...initialPreset.target);
    controls.minDistance = 8;
    controls.maxDistance = 48;
    controls.maxPolarAngle = Math.PI * 0.475;
    controls.autoRotateSpeed = 0.65;

    // Smooth camera lerp target
    let cameraGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
    moveCameraRef.current = (preset: CameraPreset) => {
      const cfg = CAMERA_PRESETS[preset];
      cameraGoal = {
        pos: new THREE.Vector3(...cfg.pos),
        target: new THREE.Vector3(...cfg.target),
      };
    };
    const cancelGoal = () => {
      cameraGoal = null;
    };
    controls.addEventListener('start', cancelGoal);

    // Studio Lighting
    const hemi = new THREE.HemisphereLight('#93C5FD', '#0F172A', 1.1);
    scene.add(hemi);

    const dirLight = new THREE.DirectionalLight('#FFFFFF', 1.2);
    dirLight.position.set(12, 24, 16);
    scene.add(dirLight);

    const blueRim = new THREE.PointLight('#2563EB', 28, 42, 1.5);
    blueRim.position.set(-6, 9, 8);
    scene.add(blueRim);

    const cyanRim = new THREE.PointLight('#06B6D4', 22, 42, 1.5);
    cyanRim.position.set(10, 8, -8);
    scene.add(cyanRim);

    // Technical Floor Grid (n8n dark spatial canvas)
    const primaryGrid = new THREE.GridHelper(68, 34, '#1E3A8A', '#0F1D3A');
    primaryGrid.position.y = -0.35;
    (primaryGrid.material as THREE.Material).transparent = true;
    (primaryGrid.material as THREE.Material).opacity = 0.52;
    scene.add(primaryGrid);

    const fineGrid = new THREE.GridHelper(68, 136, '#0E1A33', '#0A1328');
    fineGrid.position.y = -0.36;
    (fineGrid.material as THREE.Material).transparent = true;
    (fineGrid.material as THREE.Material).opacity = 0.35;
    scene.add(fineGrid);

    // Subtle reflective ground plane
    const floorGeo = new THREE.PlaneGeometry(90, 90);
    const floorMat = new THREE.MeshStandardMaterial({
      color: '#050B1A',
      roughness: 0.88,
      metalness: 0.25,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.38;
    scene.add(floor);

    // Subtle Radar Rings centered under API Gateway
    const radarGroup = new THREE.Group();
    radarGroup.position.set(-3.8, -0.32, 0);
    [2.8, 4.4, 6.2].forEach((r, idx) => {
      const ringGeo = new THREE.RingGeometry(r - 0.04, r, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: '#2563EB',
        transparent: true,
        opacity: 0.26 - idx * 0.06,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      radarGroup.add(ring);
    });
    scene.add(radarGroup);

    // Floating Ambient Depth Particles
    const particleCount = 320;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i += 1) {
      pPositions[i * 3] = (Math.random() - 0.5) * 58;
      pPositions[i * 3 + 1] = Math.random() * 16 + 0.5;
      pPositions[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = new THREE.PointsMaterial({
      color: '#60A5FA',
      size: 0.11,
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const starField = new THREE.Points(pGeo, pMat);
    scene.add(starField);

    // Build 3D n8n Node Cards
    const nodeBundles = new Map<string, NodeMeshBundle>();
    const clickableMeshes: THREE.Object3D[] = [];

    for (const spec of ARCH_NODES) {
      const isHub = spec.id === 'api-gateway';
      const cardW = isHub ? 4.3 : 3.8;
      const cardH = isHub ? 2.15 : 1.9;
      const cardD = isHub ? 0.42 : 0.3;

      const group = new THREE.Group();
      group.position.set(spec.position[0], spec.position[1], spec.position[2]);

      // Tilted card housing so text is crystal-clear in both 3D iso and top-down views
      const cardPivot = new THREE.Group();
      cardPivot.rotation.x = -0.36;
      group.add(cardPivot);

      // High-DPI CanvasTexture for crisp card face
      const frontCanvas = document.createElement('canvas');
      frontCanvas.width = 768;
      frontCanvas.height = 384;
      const frontTexture = new THREE.CanvasTexture(frontCanvas);
      frontTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      frontTexture.colorSpace = THREE.SRGBColorSpace;

      const frontMat = new THREE.MeshBasicMaterial({ map: frontTexture });
      const sideMat = new THREE.MeshStandardMaterial({
        color: '#0F172A',
        roughness: 0.35,
        metalness: 0.72,
      });

      // Box with front face (+Z) showing the CanvasTexture
      const bodyGeo = new THREE.BoxGeometry(cardW, cardH, cardD);
      const bodyMats = [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
      const bodyMesh = new THREE.Mesh(bodyGeo, bodyMats);
      bodyMesh.userData = { nodeId: spec.id };
      cardPivot.add(bodyMesh);
      clickableMeshes.push(bodyMesh);

      // Glowing LED top edge bar
      const ledGeo = new THREE.BoxGeometry(cardW - 0.16, 0.08, cardD + 0.04);
      const ledMat = new THREE.MeshStandardMaterial({
        color: spec.accentHex,
        emissive: spec.accentHex,
        emissiveIntensity: 1.5,
        roughness: 0.2,
      });
      const ledBar = new THREE.Mesh(ledGeo, ledMat);
      ledBar.position.set(0, cardH / 2 + 0.03, 0);
      cardPivot.add(ledBar);

      // Subtle rim glow outline behind card
      const borderGeo = new THREE.PlaneGeometry(cardW + 0.22, cardH + 0.22);
      const borderMat = new THREE.MeshBasicMaterial({
        color: spec.accentHex,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
      });
      const borderGlow = new THREE.Mesh(borderGeo, borderMat);
      borderGlow.position.z = -cardD / 2 - 0.02;
      cardPivot.add(borderGlow);

      // n8n-style Left (Input) & Right (Output) Connector Ports
      const portGeo = new THREE.SphereGeometry(0.14, 16, 16);
      const portMat = new THREE.MeshStandardMaterial({
        color: '#E2E8F0',
        emissive: spec.accentHex,
        emissiveIntensity: 1.2,
        metalness: 0.6,
        roughness: 0.2,
      });
      if (spec.id !== 'client') {
        const leftPort = new THREE.Mesh(portGeo, portMat);
        leftPort.position.set(-cardW / 2 - 0.04, 0, 0);
        cardPivot.add(leftPort);
      }
      if (spec.category !== 'external' && spec.id !== 'postgres' && spec.id !== 'redis') {
        const rightPort = new THREE.Mesh(portGeo, portMat);
        rightPort.position.set(cardW / 2 + 0.04, 0, 0);
        cardPivot.add(rightPort);
      }

      // Vertical glowing pillar connecting node card down to the studio floor
      const pillarH = Math.max(0.4, spec.position[1] + 0.35 - cardH * 0.45);
      const pillarGeo = new THREE.CylinderGeometry(0.035, 0.055, pillarH, 12);
      const pillarMat = new THREE.MeshBasicMaterial({
        color: spec.accentHex,
        transparent: true,
        opacity: 0.32,
      });
      const pillar = new THREE.Mesh(pillarGeo, pillarMat);
      pillar.position.set(0, -cardH * 0.45 - pillarH / 2, 0);
      group.add(pillar);

      // Floor anchor pad + selection halo ring
      const padGeo = new THREE.RingGeometry(0.32, 0.52, 32);
      const padMat = new THREE.MeshBasicMaterial({
        color: spec.accentHex,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      });
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(0, -spec.position[1] - 0.33, 0);
      group.add(pad);

      const selGeo = new THREE.RingGeometry(2.15, 2.34, 48);
      const selMat = new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
      });
      const selectionRing = new THREE.Mesh(selGeo, selMat);
      selectionRing.rotation.x = -Math.PI / 2;
      selectionRing.position.set(0, -spec.position[1] - 0.31, 0);
      group.add(selectionRing);

      scene.add(group);

      const initState = nodeStatesRef.current[spec.id] ?? { status: 'ok' };
      renderNodeTexture(frontCanvas, spec, initState, false, false, false);
      frontTexture.needsUpdate = true;

      nodeBundles.set(spec.id, {
        spec,
        group,
        hitMesh: bodyMesh,
        frontMat,
        frontCanvas,
        frontTexture,
        ledMat,
        borderMat,
        selectionRing,
        baseY: spec.position[1],
        flashStrength: 0,
        flashColor: new THREE.Color(spec.accentHex),
        lastRenderSignature: '',
      });
    }

    // Build 3D Curved n8n Pipes & Ambient Micro-Packets
    const edgeBundles: EdgeBundle[] = [];
    const edgeLookup = new Map<string, EdgeBundle>();
    const ambientDotGeo = new THREE.SphereGeometry(0.085, 10, 10);

    for (const edge of ARCH_EDGES) {
      const fromBundle = nodeBundles.get(edge.from);
      const toBundle = nodeBundles.get(edge.to);
      if (!fromBundle || !toBundle) continue;

      const fromW = edge.from === 'api-gateway' ? 4.3 : 3.8;
      const toW = edge.to === 'api-gateway' ? 4.3 : 3.8;
      const curve = buildEdgeCurve(
        new THREE.Vector3(...fromBundle.spec.position),
        new THREE.Vector3(...toBundle.spec.position),
        fromW,
        toW,
      );

      const tubeGeo = new THREE.TubeGeometry(curve, 36, 0.052, 8, false);
      const baseColor = new THREE.Color(edge.color);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: baseColor,
        transparent: true,
        opacity: edge.dashed ? 0.28 : 0.44,
      });
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      scene.add(tubeMesh);

      const dotMat = new THREE.MeshBasicMaterial({
        color: '#E0F2FE',
        transparent: true,
        opacity: 0.72,
      });
      const ambientDot = new THREE.Mesh(ambientDotGeo, dotMat);
      scene.add(ambientDot);

      const eb: EdgeBundle = {
        id: edge.id,
        from: edge.from,
        to: edge.to,
        curve,
        tubeMesh,
        tubeMat,
        baseColor,
        ambientDot,
        ambientOffset: Math.random(),
        ambientSpeed: 0.14 + Math.random() * 0.12,
      };
      edgeBundles.push(eb);
      edgeLookup.set(`${edge.from}->${edge.to}`, eb);
    }

    const rebuildEdgesForNode = (movedNodeId: string) => {
      for (const eb of edgeBundles) {
        if (eb.from !== movedNodeId && eb.to !== movedNodeId) continue;
        const fromBundle = nodeBundles.get(eb.from);
        const toBundle = nodeBundles.get(eb.to);
        if (!fromBundle || !toBundle) continue;
        const fromW = eb.from === 'api-gateway' ? 4.3 : 3.8;
        const toW = eb.to === 'api-gateway' ? 4.3 : 3.8;
        const nextCurve = buildEdgeCurve(
          new THREE.Vector3(fromBundle.group.position.x, fromBundle.baseY, fromBundle.group.position.z),
          new THREE.Vector3(toBundle.group.position.x, toBundle.baseY, toBundle.group.position.z),
          fromW,
          toW,
        );
        eb.curve = nextCurve;
        const nextGeo = new THREE.TubeGeometry(nextCurve, 36, 0.052, 8, false);
        eb.tubeMesh.geometry.dispose();
        eb.tubeMesh.geometry = nextGeo;
      }
    };

    // Active Comets & Shockwave Rings
    const activeComets: ActiveComet[] = [];
    const pulseRings: PulseRing[] = [];
    const cometCoreGeo = new THREE.SphereGeometry(0.24, 16, 16);
    const cometTrailGeo = new THREE.SphereGeometry(0.14, 12, 12);

    const spawnPulseRing = (nodeId: string, colorHex: string, isError: boolean) => {
      const target = nodeBundles.get(nodeId);
      if (!target) return;
      target.flashStrength = 1.0;
      target.flashColor.set(isError ? '#EF4444' : colorHex);

      const ringGeo = new THREE.RingGeometry(0.35, 0.62, 40);
      const ringMat = new THREE.MeshBasicMaterial({
        color: isError ? '#EF4444' : colorHex,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, ringMat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(target.group.position.x, target.group.position.y - 0.6, target.group.position.z);
      scene.add(mesh);

      pulseRings.push({
        mesh,
        mat: ringMat,
        age: 0,
        maxAge: isError ? 1.1 : 0.75,
      });
    };

    spawnCometRef.current = (burst: FlowPacketBurst) => {
      const fromBundle = nodeBundles.get(burst.from);
      const toBundle = nodeBundles.get(burst.to);
      if (!fromBundle || !toBundle) return;

      const existingEdge = edgeLookup.get(`${burst.from}->${burst.to}`);
      const curve =
        existingEdge?.curve ??
        buildEdgeCurve(
          new THREE.Vector3(fromBundle.group.position.x, fromBundle.baseY, fromBundle.group.position.z),
          new THREE.Vector3(toBundle.group.position.x, toBundle.baseY, toBundle.group.position.z),
          burst.from === 'api-gateway' ? 4.3 : 3.8,
          burst.to === 'api-gateway' ? 4.3 : 3.8,
        );

      const group = new THREE.Group();
      const spheres: THREE.Mesh[] = [];
      const col = new THREE.Color(burst.isError ? '#EF4444' : burst.color);

      // Luminous head
      const headMat = new THREE.MeshBasicMaterial({ color: '#FFFFFF' });
      const head = new THREE.Mesh(cometCoreGeo, headMat);
      group.add(head);
      spheres.push(head);

      // Outer halo + 4 trail dots
      for (let i = 0; i < 4; i += 1) {
        const tMat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: 0.9 - i * 0.18,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const trail = new THREE.Mesh(cometTrailGeo, tMat);
        const s = 1.45 - i * 0.25;
        trail.scale.setScalar(s);
        group.add(trail);
        spheres.push(trail);
      }

      scene.add(group);
      // Also flash the origin node lightly on launch
      fromBundle.flashStrength = Math.max(fromBundle.flashStrength, 0.55);
      fromBundle.flashColor.copy(col);

      activeComets.push({
        curve,
        group,
        spheres,
        toNodeId: burst.to,
        color: col,
        isError: Boolean(burst.isError),
        progress: 0,
        durationSec: (burst.durationMs ?? 720) / 1000,
      });
    };

    // Raycaster for hover, click selection, and 3D node dragging (pipes follow live!)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const dragHitPoint = new THREE.Vector3();
    const dragOffset = new THREE.Vector3();
    let hoveredNodeId: string | null = null;
    let draggedNodeId: string | null = null;
    let draggedMoved = false;
    let pointerDownPos = { x: 0, y: 0 };

    const updatePointer = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerMove = (e: PointerEvent) => {
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);

      if (draggedNodeId) {
        const bundle = nodeBundles.get(draggedNodeId);
        if (bundle && raycaster.ray.intersectPlane(dragPlane, dragHitPoint)) {
          const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
          if (dist > 5) draggedMoved = true;
          if (draggedMoved) {
            bundle.group.position.x = Math.max(-26, Math.min(26, dragHitPoint.x + dragOffset.x));
            bundle.group.position.z = Math.max(-18, Math.min(18, dragHitPoint.z + dragOffset.z));
            rebuildEdgesForNode(draggedNodeId);
          }
        }
        renderer.domElement.style.cursor = 'grabbing';
        return;
      }

      const hits = raycaster.intersectObjects(clickableMeshes, false);
      const hitId = hits.length > 0 ? (hits[0].object.userData.nodeId as string) : null;
      hoveredNodeId = hitId;
      renderer.domElement.style.cursor = hitId ? 'grab' : 'default';
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.nodeId as string;
        const bundle = nodeBundles.get(hitId);
        if (bundle) {
          draggedNodeId = hitId;
          draggedMoved = false;
          controls.enabled = false;
          dragPlane.set(new THREE.Vector3(0, 1, 0), -bundle.baseY);
          if (raycaster.ray.intersectPlane(dragPlane, dragHitPoint)) {
            dragOffset.set(
              bundle.group.position.x - dragHitPoint.x,
              0,
              bundle.group.position.z - dragHitPoint.z,
            );
          } else {
            dragOffset.set(0, 0, 0);
          }
          renderer.domElement.style.cursor = 'grabbing';
        }
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (draggedNodeId) {
        const finishedId = draggedNodeId;
        const wasDragged = draggedMoved;
        draggedNodeId = null;
        draggedMoved = false;
        controls.enabled = true;
        renderer.domElement.style.cursor = hoveredNodeId ? 'grab' : 'default';
        if (!wasDragged) {
          onSelectRef.current(finishedId);
        }
        return;
      }

      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (dist > 6) return; // user was orbiting/dragging camera, not clicking
      updatePointer(e);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0) {
        const hitId = hits[0].object.userData.nodeId as string;
        onSelectRef.current(hitId);
      } else {
        onSelectRef.current(null);
      }
    };

    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    // 60fps Animation Loop
    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = window.requestAnimationFrame(animate);
      const dt = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.elapsedTime;

      controls.autoRotate = autoOrbitRef.current;

      if (cameraGoal) {
        camera.position.lerp(cameraGoal.pos, Math.min(1, dt * 4.5));
        controls.target.lerp(cameraGoal.target, Math.min(1, dt * 4.5));
        if (
          camera.position.distanceTo(cameraGoal.pos) < 0.08 &&
          controls.target.distanceTo(cameraGoal.target) < 0.08
        ) {
          cameraGoal = null;
        }
      }
      controls.update();

      // Gentle ambient motion
      starField.rotation.y = elapsed * 0.012;
      radarGroup.rotation.y = elapsed * 0.16;

      // Update nodes (hover float, offline sink, texture sync, flash glow)
      const states = nodeStatesRef.current;
      const selectedId = selectedRef.current;
      const activeSet = activeSetRef.current;
      const errId = errorNodeRef.current;

      let idx = 0;
      nodeBundles.forEach((bundle) => {
        idx += 1;
        const live = states[bundle.spec.id] ?? { status: 'ok' as const };
        const isDown = live.status === 'down';
        const isSelected = selectedId === bundle.spec.id;
        const isHovered = hoveredNodeId === bundle.spec.id;
        const isActive = activeSet.has(bundle.spec.id);
        const isErr = errId === bundle.spec.id;

        // Smooth elevation: offline drops down, hovered/selected lifts up
        const floatWave = isDown ? 0 : Math.sin(elapsed * 1.45 + idx * 0.8) * 0.09;
        const targetY =
          bundle.baseY +
          floatWave +
          (isDown ? -0.45 : 0) +
          (isSelected ? 0.25 : isHovered ? 0.16 : 0);
        bundle.group.position.y += (targetY - bundle.group.position.y) * Math.min(1, dt * 7);

        // Subtle red tilt when down
        const targetTilt = isDown ? 0.06 : 0;
        bundle.group.rotation.z += (targetTilt - bundle.group.rotation.z) * Math.min(1, dt * 6);

        // LED & border flash animation
        if (bundle.flashStrength > 0.01) {
          bundle.flashStrength = Math.max(0, bundle.flashStrength - dt * 1.8);
        }
        const ledColor = isDown || isErr ? '#EF4444' : isActive ? '#38BDF8' : bundle.spec.accentHex;
        bundle.ledMat.color.set(ledColor);
        bundle.ledMat.emissive.set(bundle.flashStrength > 0.1 ? bundle.flashColor : new THREE.Color(ledColor));
        bundle.ledMat.emissiveIntensity = isDown
          ? 0.9 + Math.sin(elapsed * 7) * 0.65
          : 1.3 + bundle.flashStrength * 2.6 + (isActive ? 0.9 : 0);

        bundle.borderMat.color.set(isSelected ? '#38BDF8' : ledColor);
        bundle.borderMat.opacity = isSelected
          ? 0.52
          : isHovered
            ? 0.36
            : 0.15 + bundle.flashStrength * 0.45 + (isActive ? 0.22 : 0);

        // Selection ring pulse
        const selMat = bundle.selectionRing.material as THREE.MeshBasicMaterial;
        selMat.opacity = isSelected ? 0.72 + Math.sin(elapsed * 4) * 0.2 : 0;
        if (isSelected) {
          bundle.selectionRing.rotation.z = elapsed * 0.9;
        }

        // Redraw high-DPI CanvasTexture ONLY when state changes (fast!)
        const sig = `${live.status}|${live.latencyMs ?? ''}|${live.memoryMb ?? ''}|${isSelected}|${isActive}|${isErr}`;
        if (sig !== bundle.lastRenderSignature) {
          renderNodeTexture(bundle.frontCanvas, bundle.spec, live, isSelected, isActive, isErr);
          bundle.frontTexture.needsUpdate = true;
          bundle.lastRenderSignature = sig;
        }
      });

      // Update curved cables & ambient traffic pulses
      for (const edge of edgeBundles) {
        const fromDown = states[edge.from]?.status === 'down';
        const toDown = states[edge.to]?.status === 'down';
        const broken = fromDown || toDown;

        if (broken) {
          edge.tubeMat.color.set('#EF4444');
          edge.tubeMat.opacity = 0.18 + Math.sin(elapsed * 5) * 0.08;
          edge.ambientDot.visible = false;
        } else {
          edge.tubeMat.color.copy(edge.baseColor);
          const highlighted =
            selectedId === edge.from ||
            selectedId === edge.to ||
            (activeSet.has(edge.from) && activeSet.has(edge.to));
          edge.tubeMat.opacity = highlighted ? 0.82 : 0.38;
          if (liveModeRef.current) {
            edge.ambientDot.visible = false;
          } else {
            edge.ambientDot.visible = true;
            edge.ambientOffset = (edge.ambientOffset + dt * edge.ambientSpeed) % 1;
            const pos = edge.curve.getPointAt(edge.ambientOffset);
            edge.ambientDot.position.copy(pos);
          }
        }
      }

      // Advance active workflow / live traffic 3D comets
      for (let i = activeComets.length - 1; i >= 0; i -= 1) {
        const comet = activeComets[i];
        comet.progress += dt / comet.durationSec;

        if (comet.progress >= 1) {
          spawnPulseRing(comet.toNodeId, `#${comet.color.getHexString()}`, comet.isError);
          scene.remove(comet.group);
          comet.spheres.forEach((m) => {
            (m.material as THREE.Material).dispose();
          });
          activeComets.splice(i, 1);
          continue;
        }

        comet.spheres.forEach((mesh, sIdx) => {
          const t = Math.max(0, Math.min(1, comet.progress - sIdx * 0.032));
          const pt = comet.curve.getPointAt(t);
          mesh.position.copy(pt);
        });
      }

      // Advance expanding execution shockwave rings
      for (let i = pulseRings.length - 1; i >= 0; i -= 1) {
        const ring = pulseRings[i];
        ring.age += dt;
        const p = ring.age / ring.maxAge;
        if (p >= 1) {
          scene.remove(ring.mesh);
          ring.mesh.geometry.dispose();
          ring.mat.dispose();
          pulseRings.splice(i, 1);
          continue;
        }
        const scale = 1 + p * 5.2;
        ring.mesh.scale.setScalar(scale);
        ring.mat.opacity = (1 - p) * 0.9;
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.removeEventListener('start', cancelGoal);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      controls.dispose();
      nodeBundles.forEach((b) => {
        b.frontTexture.dispose();
        b.frontMat.dispose();
        b.ledMat.dispose();
        b.borderMat.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      spawnCometRef.current = null;
      moveCameraRef.current = null;
    };
  }, []);

  return <div ref={mountRef} className="h-full w-full touch-none select-none outline-none" />;
}
