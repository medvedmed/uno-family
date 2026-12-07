import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  LogOut,
  Hammer,
  Pickaxe,
  Trash2,
  Compass,
  RotateCcw,
  Undo2,
  Sparkles,
} from 'lucide-react';
import { soundFX } from '../utils/sound';

type BlockType = 'grass' | 'stone' | 'wood' | 'brick' | 'gold' | 'diamond' | 'glass' | 'glow';

interface SavedBlock {
  x: number;
  y: number;
  z: number;
  type: BlockType;
}

const BLOCK_PALETTE: {
  id: BlockType;
  label: string;
  color: string;
  accent: string;
  transparent?: boolean;
}[] = [
  { id: 'grass', label: 'Grass', color: '#4ade80', accent: '#15803d' },
  { id: 'stone', label: 'Stone', color: '#94a3b8', accent: '#475569' },
  { id: 'wood', label: 'Wood', color: '#d97706', accent: '#78350f' },
  { id: 'brick', label: 'Brick', color: '#ef4444', accent: '#991b1b' },
  { id: 'gold', label: 'Gold', color: '#facc15', accent: '#ca8a04' },
  { id: 'diamond', label: 'Diamond', color: '#22d3ee', accent: '#0891b2' },
  { id: 'glass', label: 'Glass', color: '#bae6fd', accent: '#38bdf8', transparent: true },
  { id: 'glow', label: 'Glow', color: '#fde047', accent: '#f97316' },
];

const STORAGE_KEY = 'craft_ar_world_v1';

function createPixelTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 16, 16);

  ctx.fillStyle = accentHex;
  for (let i = 0; i < 28; i++) {
    const px = Math.floor(Math.random() * 14) + 1;
    const py = Math.floor(Math.random() * 14) + 1;
    ctx.fillRect(px, py, 1, 1);
  }
  ctx.globalAlpha = 0.28;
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

export const VoxelCameraView: React.FC<{ onExit: () => void }> = ({ onExit }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);

  const [selectedType, setSelectedType] = useState<BlockType>('grass');
  const [toolMode, setToolMode] = useState<'build' | 'break'>('build');
  const [blockCount, setBlockCount] = useState(0);
  const [cameraActive, setCameraActive] = useState(true);
  const [motionEnabled, setMotionEnabled] = useState(false);
  const [needsMotionPermission, setNeedsMotionPermission] = useState(false);

  const selectedTypeRef = useRef<BlockType>(selectedType);
  const toolModeRef = useRef<'build' | 'break'>(toolMode);
  const motionEnabledRef = useRef<boolean>(motionEnabled);

  selectedTypeRef.current = selectedType;
  toolModeRef.current = toolMode;
  motionEnabledRef.current = motionEnabled;

  const placeActionRef = useRef<() => void>(() => {});
  const breakActionRef = useRef<() => void>(() => {});
  const undoActionRef = useRef<() => void>(() => {});
  const spawnHouseRef = useRef<() => void>(() => {});
  const clearActionRef = useRef<() => void>(() => {});
  const resetViewRef = useRef<() => void>(() => {});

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
      68,
      container.clientWidth / container.clientHeight,
      0.1,
      100
    );
    camera.position.set(0, 0, 0);

    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.88);
    scene.add(ambient);
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.78);
    dirLight.position.set(5, 12, 7);
    scene.add(dirLight);

    // Build materials (Grass has multi-face top/side/bottom!)
    const grassTop = new THREE.MeshLambertMaterial({
      map: createPixelTexture('#4ade80', '#16a34a'),
    });
    const grassSide = new THREE.MeshLambertMaterial({
      map: createGrassSideTexture(),
    });
    const grassBottom = new THREE.MeshLambertMaterial({
      map: createPixelTexture('#92400e', '#78350f'),
    });

    const materials: Record<BlockType, THREE.Material | THREE.Material[]> = {
      grass: [grassSide, grassSide, grassTop, grassBottom, grassSide, grassSide],
      stone: new THREE.MeshLambertMaterial({ map: createPixelTexture('#94a3b8', '#475569') }),
      wood: new THREE.MeshLambertMaterial({ map: createPixelTexture('#d97706', '#78350f') }),
      brick: new THREE.MeshLambertMaterial({ map: createPixelTexture('#ef4444', '#991b1b') }),
      gold: new THREE.MeshLambertMaterial({ map: createPixelTexture('#facc15', '#ca8a04') }),
      diamond: new THREE.MeshLambertMaterial({ map: createPixelTexture('#22d3ee', '#0891b2') }),
      glass: new THREE.MeshLambertMaterial({
        map: createPixelTexture('#bae6fd', '#38bdf8'),
        transparent: true,
        opacity: 0.62,
      }),
      glow: new THREE.MeshLambertMaterial({
        map: createPixelTexture('#fde047', '#f97316'),
        emissive: new THREE.Color('#f59e0b'),
        emissiveIntensity: 0.35,
      }),
    };

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    const groundPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(80, 80),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    groundPlane.rotation.x = -Math.PI / 2;
    groundPlane.position.y = -2;
    scene.add(groundPlane);

    const gridHelper = new THREE.GridHelper(24, 24, 0xfbbf24, 0xffffff);
    gridHelper.position.y = -2;
    (gridHelper.material as THREE.Material).transparent = true;
    (gridHelper.material as THREE.Material).opacity = 0.2;
    scene.add(gridHelper);

    const ghostMesh = new THREE.Mesh(
      boxGeo,
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        wireframe: true,
        transparent: true,
        opacity: 0.75,
      })
    );
    scene.add(ghostMesh);

    const blockMeshes = new Map<string, THREE.Mesh>();
    const savedBlocks = new Map<string, SavedBlock>();
    const undoStack: string[] = [];

    const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;

    const persistWorld = () => {
      try {
        localStorage.setItem(
          STORAGE_KEY,
          JSON.stringify(Array.from(savedBlocks.values()))
        );
      } catch {
        // ignore
      }
      setBlockCount(savedBlocks.size);
    };

    const addBlockMesh = (b: SavedBlock, recordUndo = false) => {
      const k = keyOf(b.x, b.y, b.z);
      if (blockMeshes.has(k)) return;
      const mesh = new THREE.Mesh(boxGeo, materials[b.type] || materials.grass);
      mesh.position.set(b.x, b.y, b.z);
      mesh.userData = { blockKey: k, coords: b };
      scene.add(mesh);
      blockMeshes.set(k, mesh);
      savedBlocks.set(k, b);
      if (recordUndo) undoStack.push(k);
    };

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        (JSON.parse(raw) as SavedBlock[]).forEach((b) => addBlockMesh(b, false));
      } else {
        addBlockMesh({ x: 0, y: -1.5, z: -4, type: 'grass' }, false);
      }
    } catch {
      addBlockMesh({ x: 0, y: -1.5, z: -4, type: 'grass' }, false);
    }
    setBlockCount(savedBlocks.size);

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
      if (hit.distance > 25) return null;
      return hit;
    };

    const placeAtNDC = (ndc: THREE.Vector2) => {
      const hit = getTargetAtNDC(ndc);
      if (!hit || !hit.face) {
        const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const pos = dir.multiplyScalar(4);
        addBlockMesh(
          {
            x: Math.round(pos.x),
            y: Math.round(pos.y * 2) / 2,
            z: Math.round(pos.z),
            type: selectedTypeRef.current,
          },
          true
        );
        persistWorld();
        soundFX.playCard();
        return;
      }

      if (hit.object === groundPlane) {
        addBlockMesh(
          {
            x: Math.round(hit.point.x),
            y: -1.5,
            z: Math.round(hit.point.z),
            type: selectedTypeRef.current,
          },
          true
        );
      } else {
        const normal = hit.face.normal.clone();
        const base = hit.object.position.clone().add(normal);
        addBlockMesh(
          {
            x: Math.round(base.x),
            y: Math.round(base.y * 2) / 2,
            z: Math.round(base.z),
            type: selectedTypeRef.current,
          },
          true
        );
      }
      persistWorld();
      soundFX.playCard();
    };

    const breakAtNDC = (ndc: THREE.Vector2) => {
      const hit = getTargetAtNDC(ndc);
      if (!hit || hit.object === groundPlane) return;
      const k = hit.object.userData.blockKey as string;
      const mesh = blockMeshes.get(k);
      if (mesh) {
        scene.remove(mesh);
        blockMeshes.delete(k);
        savedBlocks.delete(k);
        persistWorld();
        soundFX.playPenalty();
      }
    };

    const centerNDC = new THREE.Vector2(0, 0);
    placeActionRef.current = () => placeAtNDC(centerNDC);
    breakActionRef.current = () => breakAtNDC(centerNDC);

    undoActionRef.current = () => {
      const lastKey = undoStack.pop();
      if (!lastKey) return;
      const mesh = blockMeshes.get(lastKey);
      if (mesh) {
        scene.remove(mesh);
        blockMeshes.delete(lastKey);
        savedBlocks.delete(lastKey);
        persistWorld();
        soundFX.playTap();
      }
    };

    spawnHouseRef.current = () => {
      // Build a cute 3x3 Minecraft cabin right in front of the player
      const baseZ = -5;
      for (let x = -1; x <= 1; x++) {
        for (let z = baseZ - 1; z <= baseZ + 1; z++) {
          addBlockMesh({ x, y: -1.5, z, type: 'stone' }, true);
          if (x === -1 || x === 1 || z === baseZ - 1 || (z === baseZ + 1 && x !== 0)) {
            addBlockMesh({ x, y: -0.5, z, type: 'wood' }, true);
            addBlockMesh({ x, y: 0.5, z, type: x === 0 ? 'glass' : 'wood' }, true);
          }
          addBlockMesh({ x, y: 1.5, z, type: 'brick' }, true);
        }
      }
      addBlockMesh({ x: 0, y: 2.5, z: baseZ, type: 'glow' }, true);
      persistWorld();
      soundFX.playUno();
    };

    clearActionRef.current = () => {
      blockMeshes.forEach((m) => scene.remove(m));
      blockMeshes.clear();
      savedBlocks.clear();
      undoStack.length = 0;
      persistWorld();
      soundFX.playTap();
    };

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
      soundFX.playTap();
    };

    window.addEventListener('deviceorientation', onDeviceOrientation);

    let dragging = false;
    let movedDistance = 0;
    let lastX = 0;
    let lastY = 0;
    const dom = renderer.domElement;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      movedDistance = 0;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      movedDistance += Math.abs(dx) + Math.abs(dy);
      lastX = e.clientX;
      lastY = e.clientY;
      if (motionEnabledRef.current) return;
      yaw += dx * 0.005;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.005));
      euler.set(pitch, yaw, 0, 'YXZ');
      camera.quaternion.setFromEuler(euler);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (dragging && movedDistance < 10) {
        // Direct tap on screen places or breaks block right under finger!
        const rect = dom.getBoundingClientRect();
        const ndc = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        if (toolModeRef.current === 'break') {
          breakAtNDC(ndc);
        } else {
          placeAtNDC(ndc);
        }
      }
      dragging = false;
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const hit = getTargetAtNDC(centerNDC);
      if (hit && hit.face) {
        ghostMesh.visible = true;
        if (toolModeRef.current === 'break' && hit.object !== groundPlane) {
          ghostMesh.position.copy(hit.object.position);
          (ghostMesh.material as THREE.MeshBasicMaterial).color.setHex(0xf43f5e);
        } else if (hit.object === groundPlane) {
          ghostMesh.position.set(
            Math.round(hit.point.x),
            -1.5,
            Math.round(hit.point.z)
          );
          (ghostMesh.material as THREE.MeshBasicMaterial).color.setHex(0xfef08a);
        } else {
          const next = hit.object.position.clone().add(hit.face.normal);
          ghostMesh.position.set(
            Math.round(next.x),
            Math.round(next.y * 2) / 2,
            Math.round(next.z)
          );
          (ghostMesh.material as THREE.MeshBasicMaterial).color.setHex(0xfef08a);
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
        }
      } catch {
        // ignore
      }
    }
  };

  return (
    <div
      className={`h-dvh w-screen overflow-hidden relative select-none ${
        cameraActive ? 'bg-black' : 'bg-gradient-to-b from-sky-400 via-sky-200 to-emerald-700'
      }`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className="absolute inset-0 w-full h-full object-cover"
      />

      <div ref={mountRef} className="absolute inset-0 w-full h-full z-10" />

      {/* Center Crosshair */}
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <div className="relative w-7 h-7 flex items-center justify-center">
          <span className="w-5 h-0.5 bg-white/90 shadow rounded-full" />
          <span className="absolute h-5 w-0.5 bg-white/90 shadow rounded-full" />
        </div>
      </div>

      {/* Top HUD */}
      <header className="absolute top-0 inset-x-0 z-30 flex items-center justify-between gap-2 p-3">
        <button
          type="button"
          onClick={onExit}
          className="btn-3d flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md text-white text-xs font-bold border border-white/15 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Menu</span>
        </button>

        <div className="flex items-center gap-1.5">
          {needsMotionPermission && !motionEnabled && (
            <button
              type="button"
              onClick={requestMotionPermission}
              className="btn-3d flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-lg animate-pulse cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Enable AR Motion</span>
            </button>
          )}

          <div className="px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md text-white text-xs font-black border border-white/15">
            🧱 {blockCount}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => spawnHouseRef.current()}
            title="Build Mini Cabin"
            className="btn-3d p-2 rounded-full bg-amber-400/90 text-slate-950 border border-white/20 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => undoActionRef.current()}
            title="Undo"
            className="btn-3d p-2 rounded-full bg-black/55 backdrop-blur-md text-white border border-white/15 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => resetViewRef.current()}
            title="Recenter View"
            className="btn-3d p-2 rounded-full bg-black/55 backdrop-blur-md text-white border border-white/15 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => clearActionRef.current()}
            title="Clear World"
            className="btn-3d p-2 rounded-full bg-rose-600/85 backdrop-blur-md text-white border border-white/15 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Bottom Controls + Hotbar */}
      <footer className="absolute bottom-0 inset-x-0 z-30 px-3 pb-4 pt-6 bg-gradient-to-t from-black/80 via-black/45 to-transparent">
        <div className="max-w-lg mx-auto space-y-2.5">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setToolMode('build');
                placeActionRef.current();
              }}
              className={`btn-3d flex-1 max-w-[170px] flex items-center justify-center gap-2 py-3 rounded-2xl font-black text-sm shadow-xl border-b-4 cursor-pointer ${
                toolMode === 'build'
                  ? 'bg-emerald-500 border-emerald-700 text-white'
                  : 'bg-white/15 border-white/10 text-white'
              }`}
            >
              <Hammer className="w-4 h-4" />
              <span>Place Block</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setToolMode('break');
                breakActionRef.current();
              }}
              className={`btn-3d flex-1 max-w-[150px] flex items-center justify-center gap-2 py-3 rounded-2xl font-black text-sm shadow-xl border-b-4 cursor-pointer ${
                toolMode === 'break'
                  ? 'bg-rose-500 border-rose-700 text-white'
                  : 'bg-white/15 border-white/10 text-white'
              }`}
            >
              <Pickaxe className="w-4 h-4" />
              <span>Break</span>
            </button>
          </div>

          <div className="flex items-center justify-center gap-1.5 overflow-x-auto py-1">
            {BLOCK_PALETTE.map((b) => {
              const active = selectedType === b.id;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    soundFX.playTap();
                    setSelectedType(b.id);
                    setToolMode('build');
                  }}
                  className={`flex flex-col items-center p-1.5 rounded-xl transition-all cursor-pointer shrink-0 ${
                    active
                      ? 'bg-white/25 ring-2 ring-amber-300 scale-110'
                      : 'bg-black/45 opacity-80 hover:opacity-100'
                  }`}
                >
                  <div
                    className="w-7 h-7 rounded-md border-2 border-black/30 shadow-inner"
                    style={{ backgroundColor: b.color }}
                  />
                  <span className="text-[9px] font-bold text-white mt-0.5">
                    {b.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </footer>
    </div>
  );
};
