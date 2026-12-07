import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  LogOut,
  Undo2,
  Redo2,
  Trash2,
  Grid3X3,
  Compass,
  RotateCcw,
  Sparkles,
  Pickaxe,
  Hammer,
  Anchor,
  X,
} from 'lucide-react';
import { soundFX } from '../utils/sound';

type BlockType =
  | 'grass'
  | 'stone'
  | 'wood'
  | 'brick'
  | 'gold'
  | 'diamond'
  | 'glass'
  | 'glow';

interface SavedBlock {
  x: number;
  y: number;
  z: number;
  type: BlockType;
}

interface HistoryEntry {
  kind: 'add' | 'remove';
  block: SavedBlock;
}

const BLOCK_PALETTE: {
  id: BlockType;
  label: string;
  top: string;
  left: string;
  right: string;
  accent: string;
  transparent?: boolean;
}[] = [
  { id: 'grass', label: 'Grass', top: '#4ade80', left: '#92400e', right: '#78350f', accent: '#16a34a' },
  { id: 'stone', label: 'Stone', top: '#cbd5e1', left: '#94a3b8', right: '#64748b', accent: '#475569' },
  { id: 'wood', label: 'Oak', top: '#f59e0b', left: '#d97706', right: '#92400e', accent: '#78350f' },
  { id: 'brick', label: 'Brick', top: '#f87171', left: '#ef4444', right: '#b91c1c', accent: '#7f1d1d' },
  { id: 'gold', label: 'Gold', top: '#fef08a', left: '#facc15', right: '#ca8a04', accent: '#a16207' },
  { id: 'diamond', label: 'Diamond', top: '#67e8f9', left: '#22d3ee', right: '#0891b2', accent: '#155e75' },
  { id: 'glass', label: 'Glass', top: '#e0f2fe', left: '#bae6fd', right: '#7dd3fc', accent: '#38bdf8', transparent: true },
  { id: 'glow', label: 'Glow', top: '#fef9c3', left: '#fde047', right: '#f59e0b', accent: '#ea580c' },
];

const STORAGE_KEY = 'craft_ar_world_v1';

function haptic(ms = 12) {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(ms);
    } catch {
      // ignore
    }
  }
}

function createPixelTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 16, 16);

  ctx.fillStyle = accentHex;
  for (let i = 0; i < 28; i++) {
    ctx.fillRect(
      Math.floor(Math.random() * 14) + 1,
      Math.floor(Math.random() * 14) + 1,
      1,
      1
    );
  }
  ctx.globalAlpha = 0.22;
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, 15, 15);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

function createGrassSideTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#92400e';
  ctx.fillRect(0, 0, 16, 16);
  ctx.fillStyle = '#78350f';
  for (let i = 0; i < 24; i++) {
    ctx.fillRect(Math.floor(Math.random() * 16), 4 + Math.floor(Math.random() * 12), 1, 1);
  }
  ctx.fillStyle = '#4ade80';
  ctx.fillRect(0, 0, 16, 4);
  ctx.fillStyle = '#16a34a';
  for (let x = 0; x < 16; x += 2) {
    ctx.fillRect(x, 4, 1, Math.random() > 0.4 ? 2 : 1);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

/** Crisp 3D isometric preview cube for the visionOS material dock */
const MiniVoxelPreview: React.FC<{
  top: string;
  left: string;
  right: string;
  transparent?: boolean;
}> = ({ top, left, right, transparent }) => (
  <svg viewBox="0 0 36 36" className={`w-8 h-8 drop-shadow-md ${transparent ? 'opacity-80' : ''}`}>
    <polygon points="18,3 32,10 18,17 4,10" fill={top} stroke="rgba(0,0,0,0.22)" strokeWidth="0.8" />
    <polygon points="4,10 18,17 18,33 4,26" fill={left} stroke="rgba(0,0,0,0.22)" strokeWidth="0.8" />
    <polygon points="32,10 18,17 18,33 32,26" fill={right} stroke="rgba(0,0,0,0.22)" strokeWidth="0.8" />
  </svg>
);

export const VoxelCameraView: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [selectedType, setSelectedType] = useState<BlockType>('grass');
  const [toolMode, setToolMode] = useState<'build' | 'break'>('build');
  const [blockCount, setBlockCount] = useState(0);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [cameraActive, setCameraActive] = useState(true);
  const [motionEnabled, setMotionEnabled] = useState(false);
  const [needsMotionPermission, setNeedsMotionPermission] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const selectedTypeRef = useRef<BlockType>(selectedType);
  const toolModeRef = useRef<'build' | 'break'>(toolMode);
  const motionEnabledRef = useRef<boolean>(motionEnabled);

  selectedTypeRef.current = selectedType;
  toolModeRef.current = toolMode;
  motionEnabledRef.current = motionEnabled;

  const undoActionRef = useRef<() => void>(() => {});
  const redoActionRef = useRef<() => void>(() => {});
  const clearActionRef = useRef<() => void>(() => {});
  const spawnHouseRef = useRef<() => void>(() => {});
  const anchorHereRef = useRef<() => void>(() => {});
  const resetViewRef = useRef<() => void>(() => {});

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 1800);
  };

  useEffect(() => {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient && typeof DevOrient.requestPermission === 'function') {
      setNeedsMotionPermission(true);
    } else if ('DeviceOrientationEvent' in window) {
      setMotionEnabled(true);
    }

    let stream: MediaStream | null = null;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      .then((s) => {
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }
      })
      .catch(() => {
        setCameraActive(false);
      });

    return () => {
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      66,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    // Spatial Anchor Group (supports pinch-to-scale & two-finger rotation!)
    const worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Studio AR Lighting + Soft Shadows
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x334155, 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.05);
    sunLight.position.set(6, 14, 8);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 40;
    const d = 12;
    sunLight.shadow.camera.left = -d;
    sunLight.shadow.camera.right = d;
    sunLight.shadow.camera.top = d;
    sunLight.shadow.camera.bottom = -d;
    scene.add(sunLight);

    // Materials
    const grassTop = new THREE.MeshStandardMaterial({
      map: createPixelTexture('#4ade80', '#16a34a'),
      roughness: 0.85,
    });
    const grassSide = new THREE.MeshStandardMaterial({
      map: createGrassSideTexture(),
      roughness: 0.85,
    });
    const grassBottom = new THREE.MeshStandardMaterial({
      map: createPixelTexture('#92400e', '#78350f'),
      roughness: 0.9,
    });

    const materials: Record<BlockType, THREE.Material | THREE.Material[]> = {
      grass: [grassSide, grassSide, grassTop, grassBottom, grassSide, grassSide],
      stone: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#cbd5e1', '#64748b'),
        roughness: 0.85,
      }),
      wood: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#d97706', '#78350f'),
        roughness: 0.78,
      }),
      brick: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#ef4444', '#7f1d1d'),
        roughness: 0.82,
      }),
      gold: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#facc15', '#a16207'),
        roughness: 0.35,
        metalness: 0.4,
      }),
      diamond: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#22d3ee', '#155e75'),
        roughness: 0.25,
        metalness: 0.3,
      }),
      glass: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#bae6fd', '#38bdf8'),
        transparent: true,
        opacity: 0.58,
        roughness: 0.1,
      }),
      glow: new THREE.MeshStandardMaterial({
        map: createPixelTexture('#fde047', '#ea580c'),
        emissive: new THREE.Color('#f59e0b'),
        emissiveIntensity: 0.45,
      }),
    };

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    // Transparent shadow-catching physical surface plane
    const groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.ShadowMaterial({ opacity: 0.32 })
    );
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.y = -2;
    groundPlane.receiveShadow = true;
    worldGroup.add(groundPlane);

    // Subtle spatial surface reticle ring
    const surfaceRing = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.46, 32),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    surfaceRing.rotation.x = -Math.PI / 2;
    surfaceRing.position.set(0, -1.99, -4);
    worldGroup.add(surfaceRing);

    // Ghost placement preview
    const ghostMesh = new THREE.Mesh(
      boxGeo,
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    const ghostWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(boxGeo),
      new THREE.LineBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.85 })
    );
    ghostMesh.add(ghostWire);
    worldGroup.add(ghostMesh);

    const blockMeshes = new Map<string, THREE.Mesh>();
    const savedBlocks = new Map<string, SavedBlock>();
    const animatingIn = new Set<THREE.Mesh>();
    const animatingOut = new Set<THREE.Mesh>();
    const undoStack: HistoryEntry[] = [];
    const redoStack: HistoryEntry[] = [];

    const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

    const syncCounts = () => {
      setBlockCount(savedBlocks.size);
      setCanUndo(undoStack.length > 0);
      setCanRedo(redoStack.length > 0);
    };

    const persistWorld = () => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(Array.from(savedBlocks.values()))
        );
      } catch {
        // ignore
      }
      syncCounts();
    };

    const addBlockMesh = (b: SavedBlock, animate = true, recordHistory = false) => {
      const k = keyOf(b.x, b.y, b.z);
      if (blockMeshes.has(k)) return false;
      const mesh = new THREE.Mesh(boxGeo, materials[b.type] || materials.grass);
      mesh.position.set(b.x, b.y, b.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData = { blockKey: k, coords: b };
      if (animate) {
        mesh.scale.set(0.15, 0.15, 0.15);
        animatingIn.add(mesh);
      }
      worldGroup.add(mesh);
      blockMeshes.set(k, mesh);
      savedBlocks.set(k, b);
      if (recordHistory) {
        undoStack.push({ kind: 'add', block: b });
        redoStack.length = 0;
      }
      return true;
    };

    const removeBlockByKey = (k: string, recordHistory = false) => {
      const mesh = blockMeshes.get(k);
      const data = savedBlocks.get(k);
      if (!mesh || !data) return false;
      blockMeshes.delete(k);
      savedBlocks.delete(k);
      animatingIn.delete(mesh);
      animatingOut.add(mesh);
      if (recordHistory) {
        undoStack.push({ kind: 'remove', block: data });
        redoStack.length = 0;
      }
      return true;
    };

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        (JSON.parse(raw) as SavedBlock[]).forEach((b) => addBlockMesh(b, false, false));
      } else {
        addBlockMesh({ x: 0, y: -1.5, z: -4, type: 'grass' }, false, false);
      }
    } catch {
      addBlockMesh({ x: 0, y: -1.5, z: -4, type: 'grass' }, false, false);
    }
    syncCounts();

    const raycaster = new THREE.Raycaster();

    const getTargetAtNDC = (ndc: THREE.Vector2) => {
      raycaster.setFromCamera(ndc, camera);
      const targets: THREE.Object3D[] = [
        ...Array.from(blockMeshes.values()),
        groundPlane,
      ];
      const hits = raycaster.intersectObjects(targets, false);
      if (hits.length === 0) return null;
      const hit = hits[0];
      if (hit.distance > 28) return null;
      return hit;
    };

    const placeAtNDC = (ndc: THREE.Vector2) => {
      const hit = getTargetAtNDC(ndc);
      if (!hit || !hit.face) return;

      if (hit.object === groundPlane) {
        const localPt = worldGroup.worldToLocal(hit.point.clone());
        const added = addBlockMesh(
          {
            x: Math.round(localPt.x),
            y: -1.5,
            z: Math.round(localPt.z),
            type: selectedTypeRef.current,
          },
          true,
          true
        );
        if (added) {
          haptic(10);
          soundFX.playCard();
          persistWorld();
        }
      } else {
        const normalLocal = hit.face.normal.clone();
        const pos = hit.object.position.clone().add(normalLocal);
        const added = addBlockMesh(
          {
            x: Math.round(pos.x),
            y: Math.round(pos.y * 2) / 2,
            z: Math.round(pos.z),
            type: selectedTypeRef.current,
          },
          true,
          true
        );
        if (added) {
          haptic(10);
          soundFX.playCard();
          persistWorld();
        }
      }
    };

    const breakAtNDC = (ndc: THREE.Vector2) => {
      const hit = getTargetAtNDC(ndc);
      if (!hit || hit.object === groundPlane) return;
      const k = hit.object.userData.blockKey as string;
      if (removeBlockByKey(k, true)) {
        haptic(18);
        soundFX.playPenalty();
        persistWorld();
      }
    };

    const pickBlockAtNDC = (ndc: THREE.Vector2) => {
      const hit = getTargetAtNDC(ndc);
      if (!hit || hit.object === groundPlane) return false;
      const coords = hit.object.userData.coords as SavedBlock | undefined;
      if (coords) {
        setSelectedType(coords.type);
        setToolMode('build');
        haptic(25);
        soundFX.playTap();
        showToast(`Picked ${coords.type}`);
        return true;
      }
      return false;
    };

    undoActionRef.current = () => {
      const entry = undoStack.pop();
      if (!entry) return;
      if (entry.kind === 'add') {
        removeBlockByKey(keyOf(entry.block.x, entry.block.y, entry.block.z), false);
      } else {
        addBlockMesh(entry.block, true, false);
      }
      redoStack.push(entry);
      haptic(10);
      soundFX.playTap();
      persistWorld();
    };

    redoActionRef.current = () => {
      const entry = redoStack.pop();
      if (!entry) return;
      if (entry.kind === 'add') {
        addBlockMesh(entry.block, true, false);
      } else {
        removeBlockByKey(keyOf(entry.block.x, entry.block.y, entry.block.z), false);
      }
      undoStack.push(entry);
      haptic(10);
      soundFX.playTap();
      persistWorld();
    };

    spawnHouseRef.current = () => {
      const baseZ = -5;
      for (let x = -1; x <= 1; x++) {
        for (let z = baseZ - 1; z <= baseZ + 1; z++) {
          addBlockMesh({ x, y: -1.5, z, type: 'stone' }, true, true);
          if (x === -1 || x === 1 || z === baseZ - 1 || (z === baseZ + 1 && x !== 0)) {
            addBlockMesh({ x, y: -0.5, z, type: 'wood' }, true, true);
            addBlockMesh({ x, y: 0.5, z, type: x === 0 ? 'glass' : 'wood' }, true, true);
          }
          addBlockMesh({ x, y: 1.5, z, type: 'brick' }, true, true);
        }
      }
      addBlockMesh({ x: 0, y: 2.5, z: baseZ, type: 'glow' }, true, true);
      haptic(20);
      soundFX.playUno();
      persistWorld();
      showToast('Cabin built!');
    };

    clearActionRef.current = () => {
      blockMeshes.forEach((m) => worldGroup.remove(m));
      blockMeshes.clear();
      savedBlocks.clear();
      undoStack.length = 0;
      redoStack.length = 0;
      haptic(18);
      soundFX.playTap();
      persistWorld();
      showToast('World cleared');
    };

    // Anchor world directly in front of current camera direction
    anchorHereRef.current = () => {
      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const angleY = Math.atan2(-forward.x, -forward.z);
      worldGroup.rotation.y = angleY;
      haptic(15);
      soundFX.playTap();
      showToast('Anchored to surface');
    };

    // DeviceOrientation Gyroscope
    let yaw = 0;
    let pitch = 0;
    let baseAlpha: number | null = null;
    const zee = new THREE.Vector3(0, 0, 1);
    const euler = new THREE.Euler();
    const q0 = new THREE.Quaternion();
    const q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5));

    const onDeviceOrientation = (ev: DeviceOrientationEvent) => {
      if (!motionEnabledRef.current || ev.alpha === null || ev.beta === null || ev.gamma === null) {
        return;
      }
      if (baseAlpha === null) baseAlpha = ev.alpha;
      const alpha = THREE.MathUtils.degToRad(ev.alpha - baseAlpha);
      const beta = THREE.MathUtils.degToRad(ev.beta);
      const gamma = THREE.MathUtils.degToRad(ev.gamma);
      const orient = THREE.MathUtils.degToRad(
        (window.screen?.orientation?.angle as number) || 0
      );

      euler.set(beta, alpha, -gamma, 'YXZ');
      camera.quaternion.setFromEuler(euler);
      camera.quaternion.multiply(q1);
      camera.quaternion.multiply(q0.setFromAxisAngle(zee, -orient));
    };

    resetViewRef.current = () => {
      baseAlpha = null;
      yaw = 0;
      pitch = 0;
      camera.quaternion.set(0, 0, 0, 1);
      worldGroup.scale.set(1, 1, 1);
      worldGroup.rotation.set(0, 0, 0);
      soundFX.playTap();
      showToast('View recentered');
    };

    window.addEventListener('deviceorientation', onDeviceOrientation);

    // Touch / Pointer Interactions: Tap, Long-Press Pick, Drag Paint, Pinch-to-Scale & Rotate
    const dom = renderer.domElement;
    const activePointers = new Map<number, { x: number; y: number }>();
    let longPressTimer: number | null = null;
    let longPressTriggered = false;
    let movedDistance = 0;
    let lastPaintTime = 0;
    let initialPinchDist = 0;
    let initialScale = 1;
    let initialPinchAngle = 0;
    let initialRotY = 0;

    const getNDCFromClient = (clientX: number, clientY: number) => {
      const rect = dom.getBoundingClientRect();
      return new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      movedDistance = 0;
      longPressTriggered = false;

      if (activePointers.size === 2) {
        if (longPressTimer) clearTimeout(longPressTimer);
        const pts = Array.from(activePointers.values());
        initialPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        initialPinchAngle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        initialScale = worldGroup.scale.x;
        initialRotY = worldGroup.rotation.y;
        return;
      }

      if (activePointers.size === 1) {
        const startNDC = getNDCFromClient(e.clientX, e.clientY);
        longPressTimer = window.setTimeout(() => {
          if (movedDistance < 12) {
            longPressTriggered = pickBlockAtNDC(startNDC);
          }
        }, 420);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = activePointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      movedDistance += Math.abs(dx) + Math.abs(dy);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (movedDistance > 12 && longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }

      // Two-finger Pinch-to-Scale & Twist-to-Rotate
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const angle = Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x);
        if (initialPinchDist > 10) {
          const nextScale = Math.max(0.35, Math.min(2.5, initialScale * (dist / initialPinchDist)));
          worldGroup.scale.setScalar(nextScale);
          worldGroup.rotation.y = initialRotY + (angle - initialPinchAngle);
        }
        return;
      }

      if (activePointers.size === 1) {
        if (!motionEnabledRef.current) {
          // Camera pan fallback when gyroscope isn't active
          yaw += dx * 0.005;
          pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.005));
          euler.set(pitch, yaw, 0, 'YXZ');
          camera.quaternion.setFromEuler(euler);
        } else if (movedDistance > 18) {
          // Drag placement when AR motion tracking is active
          const now = performance.now();
          if (now - lastPaintTime > 120) {
            lastPaintTime = now;
            const ndc = getNDCFromClient(e.clientX, e.clientY);
            if (toolModeRef.current === 'break') breakAtNDC(ndc);
            else placeAtNDC(ndc);
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (longPressTimer) {
        clearTimeout(longPressTimer);
        longPressTimer = null;
      }
      if (activePointers.size === 1 && movedDistance < 12 && !longPressTriggered) {
        const ndc = getNDCFromClient(e.clientX, e.clientY);
        if (toolModeRef.current === 'break') breakAtNDC(ndc);
        else placeAtNDC(ndc);
      }
      activePointers.delete(e.pointerId);
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    const centerNDC = new THREE.Vector2(0, 0);
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);

      // Smooth spring-in animations
      animatingIn.forEach((mesh) => {
        mesh.scale.lerp(new THREE.Vector3(1, 1, 1), 0.28);
        if (mesh.scale.x > 0.98) {
          mesh.scale.set(1, 1, 1);
          animatingIn.delete(mesh);
        }
      });

      // Smooth break/shrink-out animations
      animatingOut.forEach((mesh) => {
        mesh.scale.multiplyScalar(0.75);
        if (mesh.scale.x < 0.08) {
          worldGroup.remove(mesh);
          animatingOut.delete(mesh);
        }
      });

      const hit = getTargetAtNDC(centerNDC);
      if (hit && hit.face) {
        ghostMesh.visible = true;
        if (toolModeRef.current === 'break' && hit.object !== groundPlane) {
          ghostMesh.position.copy(hit.object.position);
          (ghostMesh.material as THREE.MeshBasicMaterial).color.setHex(0xf43f5e);
          (ghostWire.material as THREE.LineBasicMaterial).color.setHex(0xfda4af);
        } else if (hit.object === groundPlane) {
          const localPt = worldGroup.worldToLocal(hit.point.clone());
          ghostMesh.position.set(Math.round(localPt.x), -1.5, Math.round(localPt.z));
          surfaceRing.position.set(Math.round(localPt.x), -1.99, Math.round(localPt.z));
          (ghostMesh.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
          (ghostWire.material as THREE.LineBasicMaterial).color.setHex(0xfef08a);
        } else {
          const next = hit.object.position.clone().add(hit.face.normal);
          ghostMesh.position.set(
            Math.round(next.x),
            Math.round(next.y * 2) / 2,
            Math.round(next.z)
          );
          (ghostMesh.material as THREE.MeshBasicMaterial).color.setHex(0xffffff);
          (ghostWire.material as THREE.LineBasicMaterial).color.setHex(0xfef08a);
        }
      } else {
        ghostMesh.visible = false;
      }

      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('deviceorientation', onDeviceOrientation);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      if (dom.parentNode === container) {
        container.removeChild(dom);
      }
    };
  }, []);

  const requestMotionPermission = async () => {
    const DevOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (DevOrient?.requestPermission) {
      try {
        const res = await DevOrient.requestPermission();
        if (res === 'granted') {
          setMotionEnabled(true);
          setNeedsMotionPermission(false);
          soundFX.playUno();
          showToast('AR Motion enabled');
        }
      } catch {
        // ignore
      }
    }
  };

  const activeBlock = BLOCK_PALETTE.find((b) => b.id === selectedType)!;

  return (
    <div
      className={`h-dvh w-screen overflow-hidden relative select-none ${
        cameraActive ? 'bg-black' : 'bg-gradient-to-b from-sky-400 via-sky-200 to-emerald-800'
      }`}
    >
      {/* Live Rear Camera Feed */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover"
      />

      {/* Transparent 3D Spatial Canvas */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full z-10 touch-none" />

      {/* Subtle Minimal Spatial Reticle */}
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <div className="w-4 h-4 rounded-full border border-white/60 shadow-[0_0_8px_rgba(255,255,255,0.45)]" />
      </div>

      {/* Subtle Floating Toast */}
      {toast && (
        <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full bg-black/55 backdrop-blur-2xl border border-white/20 text-white text-xs font-semibold shadow-xl">
          {toast}
        </div>
      )}

      {/* visionOS Floating Top Glass Toolbar */}
      <header className="absolute top-3 inset-x-0 z-30 flex flex-col items-center gap-2 px-3 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-full bg-black/45 backdrop-blur-2xl border border-white/20 shadow-[0_8px_32px_rgba(0,0,0,0.45)] text-white">
          <button
            type="button"
            onClick={onExit}
            title="Menu"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-full hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Menu</span>
          </button>

          <div className="w-px h-4 bg-white/15" />

          <button
            type="button"
            onClick={() => setInventoryOpen(true)}
            title="Inventory & Tools"
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-white/15 text-xs font-semibold transition-colors cursor-pointer"
          >
            <Grid3X3 className="w-3.5 h-3.5 text-amber-300" />
            <span>{blockCount}</span>
          </button>

          <button
            type="button"
            disabled={!canUndo}
            onClick={() => undoActionRef.current()}
            title="Undo"
            className="p-1.5 rounded-full hover:bg-white/15 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            disabled={!canRedo}
            onClick={() => redoActionRef.current()}
            title="Redo"
            className="p-1.5 rounded-full hover:bg-white/15 disabled:opacity-30 transition-colors cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => clearActionRef.current()}
            title="Delete All"
            className="p-1.5 rounded-full hover:bg-rose-500/30 text-rose-300 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {needsMotionPermission && !motionEnabled && (
          <button
            type="button"
            onClick={requestMotionPermission}
            className="pointer-events-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/20 backdrop-blur-2xl border border-white/30 text-white text-xs font-semibold shadow-lg animate-pulse cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5 text-amber-300" />
            <span>Enable Spatial Motion</span>
          </button>
        )}
      </header>

      {/* visionOS Floating Bottom Material Dock */}
      <footer className="absolute bottom-3 inset-x-0 z-30 flex flex-col items-center px-3 pointer-events-none">
        <div className="pointer-events-auto max-w-full flex items-center gap-2 px-2.5 py-2 rounded-[26px] bg-black/45 backdrop-blur-2xl border border-white/20 shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
          {/* Compact Build / Break Pill */}
          <button
            type="button"
            onClick={() => {
              soundFX.playTap();
              setToolMode((m) => (m === 'build' ? 'break' : 'build'));
            }}
            title={toolMode === 'build' ? 'Switch to Break' : 'Switch to Build'}
            className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-bold transition-all cursor-pointer ${
              toolMode === 'break'
                ? 'bg-rose-500/80 text-white ring-1 ring-rose-300'
                : 'bg-white/15 text-white hover:bg-white/20'
            }`}
          >
            {toolMode === 'break' ? (
              <>
                <Pickaxe className="w-4 h-4" />
                <span className="hidden sm:inline">Break</span>
              </>
            ) : (
              <>
                <Hammer className="w-4 h-4 text-emerald-300" />
                <span className="hidden sm:inline">Build</span>
              </>
            )}
          </button>

          <div className="w-px h-7 bg-white/15 shrink-0" />

          {/* Horizontally Scrollable 3D Material Selector */}
          <div className="hand-scroll flex items-center gap-1.5 overflow-x-auto max-w-[68vw] sm:max-w-md px-0.5 py-0.5">
            {BLOCK_PALETTE.map((b) => {
              const active = selectedType === b.id && toolMode === 'build';
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    soundFX.playTap();
                    setSelectedType(b.id);
                    setToolMode('build');
                  }}
                  title={b.label}
                  className={`shrink-0 p-1.5 rounded-2xl transition-all cursor-pointer ${
                    active
                      ? 'bg-white/25 ring-2 ring-white/80 shadow-[0_0_16px_rgba(255,255,255,0.35)] scale-105'
                      : 'hover:bg-white/10 opacity-80 hover:opacity-100'
                  }`}
                >
                  <MiniVoxelPreview
                    top={b.top}
                    left={b.left}
                    right={b.right}
                    transparent={b.transparent}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </footer>

      {/* visionOS Glass Inventory & Spatial Controls Sheet */}
      {inventoryOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInventoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[32px] bg-slate-900/80 backdrop-blur-2xl border border-white/20 p-5 text-white shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <MiniVoxelPreview
                  top={activeBlock.top}
                  left={activeBlock.left}
                  right={activeBlock.right}
                  transparent={activeBlock.transparent}
                />
                <div>
                  <h3 className="font-bold text-base leading-tight">Spatial Inventory</h3>
                  <p className="text-[11px] text-white/60">
                    Tap to place • Long-press block to pick • Pinch to scale
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInventoryOpen(false)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {BLOCK_PALETTE.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    soundFX.playTap();
                    setSelectedType(b.id);
                    setToolMode('build');
                    setInventoryOpen(false);
                  }}
                  className={`flex flex-col items-center p-2.5 rounded-2xl border transition-all cursor-pointer ${
                    selectedType === b.id
                      ? 'bg-white/20 border-white/60'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <MiniVoxelPreview
                    top={b.top}
                    left={b.left}
                    right={b.right}
                    transparent={b.transparent}
                  />
                  <span className="text-[10px] font-semibold mt-1">{b.label}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  anchorHereRef.current();
                  setInventoryOpen(false);
                }}
                className="flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
              >
                <Anchor className="w-4 h-4 text-sky-300" />
                <span>Anchor</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  spawnHouseRef.current();
                  setInventoryOpen(false);
                }}
                className="flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>Cabin</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  resetViewRef.current();
                  setInventoryOpen(false);
                }}
                className="flex flex-col items-center gap-1 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-emerald-300" />
                <span>Recenter</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
