'use client';

import * as React from 'react';
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  downgradeEagleDeviceTier,
  type EagleDeviceTier,
} from '@/lib/services/eagle-device-tier';
import {
  playEagleLandingCry,
  playEagleTakeoffCry,
  playEagleWingWhoosh,
} from '@/lib/services/eagle-audio';
import { buildInMemoryRiggedEagleGLTF } from '@/lib/services/eagle-procedural-gltf';

export const HIGH_TIER_EAGLE_MODEL_URL = '/models/eagle.glb';
export const MID_TIER_EAGLE_MODEL_URL = '/models/eagle-lite.glb';
const FLIGHT_DURATION_SECONDS = 4.0;

THREE.Cache.enabled = true;

// Shared in-memory parsed GLTF cache for zero-latency flight launch
const gltfCache = new Map<string, GLTF>();
const externalProbeAttempted = new Set<string>();
let sharedDracoLoader: DRACOLoader | null = null;

function getConfiguredGLTFLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  if (!sharedDracoLoader) {
    sharedDracoLoader = new DRACOLoader();
    sharedDracoLoader.setDecoderPath(
      'https://www.gstatic.com/draco/versioned/decoders/1.5.6/'
    );
  }
  loader.setDRACOLoader(sharedDracoLoader);
  return loader;
}

/**
 * Returns the cached GLTF immediately (building the in-memory movie-grade rigged 3D eagle
 * synchronously if not yet cached) so tap-to-flight latency is 0ms.
 * Also probes once in the background for an optional custom /public/models/eagle.glb file.
 */
export function getOrBuildInstantEagleGLTF(tier: 'high' | 'mid'): GLTF {
  const url =
    tier === 'high' ? HIGH_TIER_EAGLE_MODEL_URL : MID_TIER_EAGLE_MODEL_URL;
  const isHighTier = tier === 'high';

  let cached = gltfCache.get(url);
  if (!cached) {
    cached = buildInMemoryRiggedEagleGLTF(isHighTier);
    gltfCache.set(url, cached);
  }

  // Background check once per session in case a custom GLB was placed in /public/models/
  if (typeof window !== 'undefined' && !externalProbeAttempted.has(url)) {
    externalProbeAttempted.add(url);
    fetch(url, { method: 'HEAD' })
      .then((res) => {
        if (
          res.ok &&
          res.headers.get('content-type')?.includes('model')
        ) {
          const loader = getConfiguredGLTFLoader();
          loader.load(
            url,
            (loadedGltf) => {
              gltfCache.set(url, loadedGltf);
            },
            undefined,
            () => {}
          );
        }
      })
      .catch(() => {});
  }

  return cached;
}

export function loadOrGetCachedEagleGLTF(url: string): Promise<GLTF> {
  const tier = url === HIGH_TIER_EAGLE_MODEL_URL ? 'high' : 'mid';
  return Promise.resolve(getOrBuildInstantEagleGLTF(tier));
}

/**
 * Pre-warms the 3D Eagle GLTF in browser idle time on HIGH/MID tiers.
 * Never runs on LOW tier.
 */
export function preloadEagle3DModel(tier: EagleDeviceTier): void {
  if (tier === 'low' || typeof window === 'undefined') return;
  const trigger = () => {
    getOrBuildInstantEagleGLTF(tier === 'high' ? 'high' : 'mid');
  };

  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(trigger, { timeout: 2500 });
  } else {
    globalThis.setTimeout(trigger, 800);
  }
}

// Pre-allocated module-scope math helpers (Zero GC inside render loop)
const _pos = new THREE.Vector3();
const _tangent = new THREE.Vector3();
const _lookAheadTangent = new THREE.Vector3();
const _crossVec = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);
const _lookTarget = new THREE.Vector3();
const _rotMatrix = new THREE.Matrix4();
const _targetQuat = new THREE.Quaternion();
const _bankQuat = new THREE.Quaternion();
const _pitchQuat = new THREE.Quaternion();
const _zAxis = new THREE.Vector3(0, 0, 1);
const _xAxis = new THREE.Vector3(1, 0, 0);

/**
 * Creates a soft golden-ivory radial feather-mote sprite DataTexture for the HIGH-tier
 * wingtip vortex particle trail.
 */
function createFeatherMoteTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const dy = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x++) {
      const dx = (x / (size - 1)) * 2 - 1;
      // Slightly elongated feather-barb silhouette
      const dist = Math.hypot(dx * 0.75, dy * 1.25);
      const alpha = Math.max(0, Math.pow(Math.max(0, 1 - dist), 1.8));
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 236;
      data[idx + 2] = 185;
      data[idx + 3] = Math.round(alpha * 220);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Non-linear flight progress curve u(t):
 * - Explosive yet smooth take-off climb (0..0.22)
 * - Majestic high-speed sweeping thermal soar (0.22..0.76)
 * - Aerodynamic parachute braking flare into exact perch touchdown (0.76..1.0)
 */
function mapFlightTimeToCurveProgress(normTime: number): number {
  const t = Math.max(0, Math.min(1, normTime));
  if (t < 0.22) {
    const local = t / 0.22;
    return 0.22 * (local * local * (3 - 2 * local));
  }
  if (t < 0.76) {
    const local = (t - 0.22) / 0.54;
    return 0.22 + local * 0.58;
  }
  const local = (t - 0.76) / 0.24;
  const easedOut = 1 - Math.pow(1 - local, 2.75);
  return 0.8 + easedOut * 0.2;
}

/**
 * Converts a 2D viewport pixel position (x, y) into 3D world space on the z = 0 plane.
 */
function screenPixelToWorldAtZeroZ(
  pixelX: number,
  pixelY: number,
  viewportW: number,
  viewportH: number,
  camera: THREE.PerspectiveCamera
): THREE.Vector3 {
  const ndcX = (pixelX / Math.max(1, viewportW)) * 2 - 1;
  const ndcY = -(pixelY / Math.max(1, viewportH)) * 2 + 1;
  const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
  const halfHeightAtZero = camera.position.z * Math.tan(halfFovRad);
  const halfWidthAtZero = halfHeightAtZero * camera.aspect;
  return new THREE.Vector3(
    ndcX * halfWidthAtZero,
    ndcY * halfHeightAtZero,
    0
  );
}

/**
 * Builds the 3D CatmullRomCurve3 cinematic flight spline anchored at the logo's exact 3D world coordinates.
 */
function buildEagleFlightSpline(
  perchWorld: THREE.Vector3,
  camera: THREE.PerspectiveCamera
): THREE.CatmullRomCurve3 {
  const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
  const visibleHalfH = camera.position.z * Math.tan(halfFovRad);
  const visibleHalfW = visibleHalfH * camera.aspect;

  const dirX = perchWorld.x <= 0 ? 1 : -1;
  const dirY = perchWorld.y >= 0 ? -1 : 1;

  const p0 = perchWorld.clone();

  // 1. Powerful take-off climb up and out from the logo perch
  const p1 = new THREE.Vector3(
    perchWorld.x + dirX * visibleHalfW * 0.36,
    Math.min(visibleHalfH * 0.8, perchWorld.y + visibleHalfH * 0.26),
    1.25
  );

  // 2. Dramatic sweeping close fly-by (z = +2.75 brings the eagle close to the camera for true cinematic depth)
  const p2 = new THREE.Vector3(
    dirX * visibleHalfW * 0.62,
    dirY * visibleHalfH * 0.06,
    2.75
  );

  // 3. High-G banking turn across the opposite flank of the screen
  const p3 = new THREE.Vector3(
    dirX * visibleHalfW * 0.18,
    dirY * visibleHalfH * 0.54,
    1.45
  );

  // 4. Deep thermal glide return arc (z = -1.25 creates natural perspective distance)
  const p4 = new THREE.Vector3(
    perchWorld.x + dirX * visibleHalfW * 0.24,
    perchWorld.y + dirY * visibleHalfH * 0.36,
    -1.25
  );

  // 5. Final braking flare approach below and in front of the perch
  const p5 = new THREE.Vector3(
    perchWorld.x + dirX * visibleHalfW * 0.065,
    perchWorld.y - visibleHalfH * 0.065,
    0.38
  );

  // 6. Precision perch touchdown
  const p6 = perchWorld.clone();

  return new THREE.CatmullRomCurve3(
    [p0, p1, p2, p3, p4, p5, p6],
    false,
    'catmullrom',
    0.5
  );
}

export interface EagleFlight3DCanvasProps {
  tier: 'high' | 'mid';
  getLogoRect: () => DOMRect | null;
  onFlightStarted?: () => void;
  onLandingFadeInLogo?: () => void;
  onFlightComplete: () => void;
  onFallback: () => void;
}

export default function EagleFlight3DCanvas({
  tier,
  getLogoRect,
  onFlightStarted,
  onLandingFadeInLogo,
  onFlightComplete,
  onFallback,
}: EagleFlight3DCanvasProps) {
  const mountRef = React.useRef<HTMLDivElement | null>(null);
  const callbacksRef = React.useRef({
    getLogoRect,
    onFlightStarted,
    onLandingFadeInLogo,
    onFlightComplete,
    onFallback,
  });

  React.useEffect(() => {
    callbacksRef.current = {
      getLogoRect,
      onFlightStarted,
      onLandingFadeInLogo,
      onFlightComplete,
      onFallback,
    };
  });

  React.useEffect(() => {
    const container = mountRef.current;
    if (!container || typeof window === 'undefined') return;

    let isDisposed = false;
    let frameId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let pmremGenerator: THREE.PMREMGenerator | null = null;
    let envRenderTarget: THREE.WebGLRenderTarget | null = null;
    let mixer: THREE.AnimationMixer | null = null;
    let moteTexture: THREE.DataTexture | null = null;
    const scene = new THREE.Scene();

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    try {
      renderer = new THREE.WebGLRenderer({
        alpha: true,
        antialias: tier === 'high' && !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      downgradeEagleDeviceTier('WebGLRenderer initialization failed');
      callbacksRef.current.onFallback();
      return;
    }

    const maxDpr = isSoftwareGl ? 1 : tier === 'high' ? 2 : 1.25;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = tier === 'high' ? 1.24 : 1.12;
    renderer.shadowMap.enabled = tier === 'high' && !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.pointerEvents = 'none';
    container.appendChild(renderer.domElement);

    const camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      100
    );
    camera.position.set(0, 0, 10);

    // Cinematic 3-point + HDRI environment lighting
    if (tier === 'high') {
      try {
        pmremGenerator = new THREE.PMREMGenerator(renderer);
        envRenderTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRenderTarget.texture;
      } catch {
        // Fallback to hemisphere + directional lighting
      }

      const sunsetHemi = new THREE.HemisphereLight(0xffe0b2, 0x3b2d54, 1.35);
      scene.add(sunsetHemi);

      const sunLight = new THREE.DirectionalLight(0xfff2d6, 3.1);
      sunLight.position.set(5.5, 8.5, 7.5);
      if (!isSoftwareGl) {
        sunLight.castShadow = true;
        sunLight.shadow.mapSize.width = 1024;
        sunLight.shadow.mapSize.height = 1024;
        sunLight.shadow.camera.near = 0.5;
        sunLight.shadow.camera.far = 25;
        const d = 6;
        sunLight.shadow.camera.left = -d;
        sunLight.shadow.camera.right = d;
        sunLight.shadow.camera.top = d;
        sunLight.shadow.camera.bottom = -d;
        sunLight.shadow.bias = -0.0005;
        sunLight.shadow.normalBias = 0.02;
      }
      scene.add(sunLight);

      // Warm golden under-fill + cool violet-indigo rim light for feather contour separation
      const rimLight = new THREE.DirectionalLight(0xc4b5fd, 1.35);
      rimLight.position.set(-6, -3, -4.5);
      scene.add(rimLight);

      const goldenFill = new THREE.DirectionalLight(0xfbbf24, 0.75);
      goldenFill.position.set(-3, -5, 4);
      scene.add(goldenFill);
    } else {
      // MID TIER: Fast hemisphere + directional + rim light, no HDRI, no shadows
      const hemiLight = new THREE.HemisphereLight(0xffe4c4, 0x2e2540, 1.5);
      scene.add(hemiLight);

      const dirLight = new THREE.DirectionalLight(0xfff4dc, 2.35);
      dirLight.position.set(4, 7, 6);
      scene.add(dirLight);
    }

    // Zero-latency synchronous GLTF retrieval (no waiting for network 404s!)
    const gltf = getOrBuildInstantEagleGLTF(tier);
    const eagleRoot = gltf.scene.clone(true);
    const maxAnisotropy =
      tier === 'high' ? renderer.capabilities.getMaxAnisotropy() : 1;

    const materialsToFade: THREE.Material[] = [];
    let headNode: THREE.Object3D | null = null;
    let lowerBeakNode: THREE.Object3D | null = null;
    let tailFanNode: THREE.Object3D | null = null;

    eagleRoot.traverse((child) => {
      if (child.name === 'Head' || /^head$/i.test(child.name)) {
        headNode = child;
      } else if (child.name === 'LowerBeak') {
        lowerBeakNode = child;
      } else if (child.name === 'TailFan') {
        tailFanNode = child;
      }
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = tier === 'high' && !isSoftwareGl;
        mesh.receiveShadow = tier === 'high' && !isSoftwareGl;
        mesh.frustumCulled = false;

        const cloneMat = (mat: THREE.Material): THREE.Material => {
          const m = mat.clone() as THREE.MeshStandardMaterial;
          m.transparent = true;
          m.opacity = 1;
          if (m.map) {
            m.map.colorSpace = THREE.SRGBColorSpace;
            m.map.anisotropy = maxAnisotropy;
          }
          materialsToFade.push(m);
          return m;
        };

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map(cloneMat);
        } else if (mesh.material) {
          mesh.material = cloneMat(mesh.material);
        }
      }
    });

    scene.add(eagleRoot);

    // Optional HIGH-tier wingtip golden-ivory down-feather vortex motes (Zero per-frame GC)
    const MOTE_COUNT = tier === 'high' && !isSoftwareGl ? 24 : 0;
    const motePositions = new Float32Array(MOTE_COUNT * 3);
    const moteVelocities = new Float32Array(MOTE_COUNT * 3);
    const moteAges = new Float32Array(MOTE_COUNT);
    let moteGeom: THREE.BufferGeometry | null = null;
    let moteMat: THREE.PointsMaterial | null = null;
    let nextMoteIdx = 0;
    let moteSpawnAccumulator = 0;

    if (MOTE_COUNT > 0) {
      for (let i = 0; i < MOTE_COUNT; i++) {
        moteAges[i] = 99; // Inactive initially
        motePositions[i * 3 + 1] = -999;
      }
      moteGeom = new THREE.BufferGeometry();
      moteGeom.setAttribute(
        'position',
        new THREE.BufferAttribute(motePositions, 3)
      );
      moteTexture = createFeatherMoteTexture();
      moteMat = new THREE.PointsMaterial({
        map: moteTexture,
        size: 0.14,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const motePoints = new THREE.Points(moteGeom, moteMat);
      motePoints.frustumCulled = false;
      scene.add(motePoints);
    }

    const spawnWingtipMote = (worldPos: THREE.Vector3, spread: number) => {
      if (MOTE_COUNT === 0 || !moteGeom) return;
      const idx = nextMoteIdx;
      nextMoteIdx = (nextMoteIdx + 1) % MOTE_COUNT;
      const i3 = idx * 3;
      const side = idx % 2 === 0 ? 1 : -1;
      motePositions[i3] =
        worldPos.x + side * spread * (0.65 + (idx % 3) * 0.15);
      motePositions[i3 + 1] = worldPos.y + ((idx % 5) - 2) * 0.04;
      motePositions[i3 + 2] = worldPos.z - 0.08;

      moteVelocities[i3] = -_tangent.x * 0.45 + side * 0.22;
      moteVelocities[i3 + 1] = -0.28 + (idx % 3) * 0.08;
      moteVelocities[i3 + 2] = -_tangent.z * 0.35;
      moteAges[idx] = 0;
    };

    // Set up AnimationMixer & locate "flap", "glide", and "flare" clips
    mixer = new THREE.AnimationMixer(eagleRoot);
    const clips = gltf.animations || [];

    const findClip = (pattern: RegExp, fallbackIdx = 0) =>
      clips.find((c) => pattern.test(c.name)) || clips[fallbackIdx] || null;

    const flapClip = findClip(/flap|fly|beat|takeoff|wing/i, 0);
    const glideClip = findClip(/glide|soar|hover|idle/i, 1);
    const flareClip = findClip(/flare|land|brake|perch/i, 2);

    const flapAction = flapClip ? mixer.clipAction(flapClip) : null;
    const glideAction = glideClip ? mixer.clipAction(glideClip) : null;
    const flareAction = flareClip ? mixer.clipAction(flareClip) : null;

    let activeAction: THREE.AnimationAction | null = null;
    let currentPhase: 'takeoff' | 'soar-glide' | 'soar-flap' | 'landing' =
      'takeoff';

    if (flapAction) {
      flapAction.reset();
      flapAction.timeScale = 1.46; // Explosive, powerful wing beats on take-off
      flapAction.play();
      activeAction = flapAction;
    }

    const crossFadeToAction = (
      nextAction: THREE.AnimationAction | null,
      durationSec = 0.3,
      timeScale = 1.0
    ) => {
      if (!nextAction || nextAction === activeAction) {
        if (activeAction) activeAction.timeScale = timeScale;
        return;
      }
      nextAction.reset();
      nextAction.timeScale = timeScale;
      nextAction.play();
      if (activeAction) {
        activeAction.crossFadeTo(nextAction, durationSec, false);
      }
      activeAction = nextAction;
    };

    let perchWorld = new THREE.Vector3(-2.6, 2.1, 0);
    let basePerchScale = 0.42;
    let visibleHalfWidth = 4.5;

    const computeLogoWorldAndSpline = () => {
      const rect = callbacksRef.current.getLogoRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const halfFovRad = THREE.MathUtils.degToRad(camera.fov * 0.5);
      const visibleHalfH = camera.position.z * Math.tan(halfFovRad);
      visibleHalfWidth = Math.max(1, visibleHalfH * camera.aspect);

      if (rect && rect.width > 0) {
        const cx = rect.left + rect.width * 0.5;
        const cy = rect.top + rect.height * 0.5;
        perchWorld = screenPixelToWorldAtZeroZ(cx, cy, vw, vh, camera);

        const worldUnitsPerPixel = (2 * visibleHalfH) / Math.max(1, vh);
        basePerchScale = Math.max(
          0.26,
          Math.min(0.88, rect.width * worldUnitsPerPixel * 0.74)
        );
      } else {
        perchWorld = screenPixelToWorldAtZeroZ(72, 48, vw, vh, camera);
        basePerchScale = 0.38;
      }
      return buildEagleFlightSpline(perchWorld, camera);
    };

    let flightSpline = computeLogoWorldAndSpline();

    const handleResize = () => {
      if (isDisposed || !renderer) return;
      camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      flightSpline = computeLogoWorldAndSpline();
    };

    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);

    if (!isSoftwareGl) {
      try {
        renderer.compile(scene, camera);
      } catch {
        // Non-fatal
      }
    }

    // Compute initial stereo pan from perch X position (-1 left .. +1 right)
    const getStereoPan = (worldX: number) =>
      THREE.MathUtils.clamp(worldX / visibleHalfWidth, -0.88, 0.88);

    // Zero-latency start: notify parent & fire spatial eagle cry + first wing whoosh immediately!
    callbacksRef.current.onFlightStarted?.();
    const initialPan = getStereoPan(perchWorld.x);
    playEagleTakeoffCry(initialPan);

    const soundTimers: number[] = [
      window.setTimeout(
        () => playEagleWingWhoosh(1.0, 1.06, getStereoPan(_pos.x)),
        45
      ),
      window.setTimeout(
        () => playEagleWingWhoosh(0.96, 1.08, getStereoPan(_pos.x)),
        310
      ),
      window.setTimeout(
        () => playEagleWingWhoosh(0.88, 1.03, getStereoPan(_pos.x)),
        585
      ),
      window.setTimeout(
        () => playEagleWingWhoosh(0.78, 0.98, getStereoPan(_pos.x)),
        875
      ),
    ];

    let landingSoundPlayed = false;
    let soarSingleFlapSoundPlayed = false;
    let logoFadeInTriggered = false;

    let elapsedFlightSec = 0;
    let lastFrameTime = performance.now();
    let currentBankRad = 0;
    let currentPitchOffsetRad = 0;

    let sampledFrames = 0;
    let sampledElapsedSec = 0;

    eagleRoot.position.copy(perchWorld);
    eagleRoot.scale.setScalar(basePerchScale);

    const afterDrawSoftware = (cb: () => void) => {
      if (!renderer) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 45);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (isDisposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 40);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (isDisposed || !renderer) return;

      const now = performance.now();
      const rawDelta = (now - lastFrameTime) / 1000;
      lastFrameTime = now;
      const delta = Math.min(0.1, Math.max(0.001, rawDelta));
      elapsedFlightSec += delta;

      if (elapsedFlightSec > 0.45 && elapsedFlightSec < 3.6) {
        sampledFrames++;
        sampledElapsedSec += rawDelta;
      }

      const normTime = Math.min(
        1,
        elapsedFlightSec / FLIGHT_DURATION_SECONDS
      );
      const u = mapFlightTimeToCurveProgress(normTime);

      // 1. Animation phase transitions with 0.3s crossFadeTo
      if (elapsedFlightSec >= 1.05 && currentPhase === 'takeoff') {
        currentPhase = 'soar-glide';
        crossFadeToAction(glideAction || flapAction, 0.3, 1.0);
      } else if (
        elapsedFlightSec >= 1.9 &&
        elapsedFlightSec < 2.48 &&
        currentPhase === 'soar-glide'
      ) {
        currentPhase = 'soar-flap';
        crossFadeToAction(flapAction || glideAction, 0.3, 0.84);
        if (!soarSingleFlapSoundPlayed) {
          soarSingleFlapSoundPlayed = true;
          playEagleWingWhoosh(0.62, 0.9, getStereoPan(_pos.x));
        }
      } else if (
        elapsedFlightSec >= 2.48 &&
        elapsedFlightSec < 3.02 &&
        currentPhase === 'soar-flap'
      ) {
        currentPhase = 'soar-glide';
        crossFadeToAction(glideAction || flapAction, 0.3, 0.95);
      } else if (elapsedFlightSec >= 3.02 && currentPhase !== 'landing') {
        currentPhase = 'landing';
        crossFadeToAction(flareAction || flapAction, 0.3, 1.18);
        if (!landingSoundPlayed) {
          landingSoundPlayed = true;
          const pan = getStereoPan(_pos.x);
          playEagleLandingCry(pan);
          playEagleWingWhoosh(0.82, 1.05, pan);
        }
      }

      if (normTime >= 0.935 && !logoFadeInTriggered) {
        logoFadeInTriggered = true;
        callbacksRef.current.onLandingFadeInLogo?.();
      }

      // 2. Evaluate spline position & forward tangent
      flightSpline.getPointAt(u, _pos);
      flightSpline.getTangentAt(u, _tangent).normalize();

      const lookAheadU = Math.min(1, u + 0.048);
      flightSpline.getTangentAt(lookAheadU, _lookAheadTangent).normalize();

      // 3. Compute banking (roll angle) from path curvature
      _crossVec.crossVectors(_tangent, _lookAheadTangent);
      const curvatureFade = Math.sin(normTime * Math.PI);
      const targetBankRad = THREE.MathUtils.clamp(
        -_crossVec.y * 3.25 * curvatureFade,
        -0.74,
        0.74
      );
      currentBankRad = THREE.MathUtils.damp(
        currentBankRad,
        targetBankRad,
        8.5,
        delta
      );

      // 4. Landing flare pitch-up angle
      const targetPitchRad =
        normTime > 0.76
          ? Math.sin(((normTime - 0.76) / 0.24) * Math.PI) * 0.45
          : normTime < 0.22
          ? 0.18
          : 0;
      currentPitchOffsetRad = THREE.MathUtils.damp(
        currentPitchOffsetRad,
        targetPitchRad,
        9.5,
        delta
      );

      // 5. Advance skeletal AnimationMixer first so we can apply secondary physical detailing on top
      if (mixer) {
        mixer.update(delta);
      }

      // 6. Physical Downstroke Body Lift Impulse (gives muscular weight to every wingbeat)
      let flapLiftImpulse = 0;
      if (currentPhase === 'takeoff') {
        flapLiftImpulse =
          Math.sin(elapsedFlightSec * 14.5) *
          0.075 *
          Math.min(1, elapsedFlightSec / 0.15);
      } else if (currentPhase === 'soar-flap') {
        flapLiftImpulse = Math.sin((elapsedFlightSec - 1.9) * 9.5) * 0.045;
      } else if (currentPhase === 'landing') {
        const landRemain = Math.max(0, 1 - (normTime - 0.76) / 0.24);
        flapLiftImpulse =
          Math.sin(elapsedFlightSec * 12.0) * 0.05 * landRemain;
      }

      eagleRoot.position.set(
        _pos.x,
        _pos.y + flapLiftImpulse,
        _pos.z
      );

      _lookTarget.copy(_pos).add(_tangent);
      _rotMatrix.lookAt(_lookTarget, _pos, _upVec);
      _targetQuat.setFromRotationMatrix(_rotMatrix);

      _bankQuat.setFromAxisAngle(_zAxis, currentBankRad);
      _pitchQuat.setFromAxisAngle(_xAxis, -currentPitchOffsetRad);
      _targetQuat.multiply(_bankQuat).multiply(_pitchQuat);

      if (elapsedFlightSec <= delta * 1.5) {
        eagleRoot.quaternion.copy(_targetQuat);
      } else {
        const slerpFactor = 1 - Math.exp(-13.5 * delta);
        eagleRoot.quaternion.slerp(_targetQuat, slerpFactor);
      }

      // 7. Personal Detailing: Head look-ahead into turns + LowerBeak vocalization sync + TailFan rudder/brake
      if (headNode) {
        const headYaw = THREE.MathUtils.clamp(
          _crossVec.y * 1.55 * curvatureFade,
          -0.42,
          0.42
        );
        (headNode as THREE.Object3D).rotation.y = THREE.MathUtils.damp(
          (headNode as THREE.Object3D).rotation.y,
          headYaw,
          11,
          delta
        );
      }

      if (lowerBeakNode) {
        // Open lower beak in sync with the 2-syllable take-off cry (0.04s..0.95s) and landing call (3.02s..3.56s)
        let jawOpenRad = 0.02;
        if (elapsedFlightSec >= 0.03 && elapsedFlightSec < 0.23) {
          jawOpenRad = 0.34;
        } else if (elapsedFlightSec >= 0.28 && elapsedFlightSec < 0.98) {
          const callFade = 1 - (elapsedFlightSec - 0.28) / 0.7;
          jawOpenRad =
            0.42 * callFade + Math.sin(elapsedFlightSec * 45) * 0.04;
        } else if (elapsedFlightSec >= 3.02 && elapsedFlightSec < 3.55) {
          const landCallFade = 1 - (elapsedFlightSec - 3.02) / 0.53;
          jawOpenRad = 0.32 * landCallFade;
        }
        (lowerBeakNode as THREE.Object3D).rotation.x = jawOpenRad;
      }

      if (tailFanNode) {
        const tailObj = tailFanNode as THREE.Object3D;
        // Tail twists into banks as an aerodynamic rudder and fans wide open on landing flare
        tailObj.rotation.z = -currentBankRad * 0.38;
        const flareSpread =
          normTime > 0.74
            ? 1 + Math.sin(((normTime - 0.74) / 0.26) * Math.PI) * 0.38
            : 1.05;
        tailObj.scale.set(flareSpread, 1, 1);
      }

      // 8. Scale modulation for natural depth & exact perch fit at start/end
      const soarScaleBoost = Math.sin(normTime * Math.PI) * 0.38;
      const currentScale = basePerchScale * (1 + soarScaleBoost);
      eagleRoot.scale.setScalar(currentScale);

      // 9. Update HIGH-tier golden-ivory feather vortex motes
      if (MOTE_COUNT > 0 && moteGeom && moteMat) {
        const spawnRate =
          currentPhase === 'takeoff' || currentPhase === 'landing'
            ? 0.065
            : Math.abs(currentBankRad) > 0.22
            ? 0.11
            : 0.22;
        moteSpawnAccumulator += delta;
        if (moteSpawnAccumulator >= spawnRate && normTime < 0.9) {
          moteSpawnAccumulator = 0;
          spawnWingtipMote(eagleRoot.position, currentScale * 1.15);
        }

        for (let i = 0; i < MOTE_COUNT; i++) {
          if (moteAges[i] < 1.2) {
            moteAges[i] += delta;
            const i3 = i * 3;
            motePositions[i3] +=
              (moteVelocities[i3] + Math.sin(elapsedFlightSec * 5 + i) * 0.12) *
              delta;
            motePositions[i3 + 1] += moteVelocities[i3 + 1] * delta;
            motePositions[i3 + 2] += moteVelocities[i3 + 2] * delta;
          } else {
            motePositions[i * 3 + 1] = -999;
          }
        }
        (
          moteGeom.attributes.position as THREE.BufferAttribute
        ).needsUpdate = true;
        moteMat.opacity =
          normTime > 0.88
            ? Math.max(0, 0.72 * (1 - (normTime - 0.88) / 0.12))
            : 0.72;
      }

      // 10. Smooth cross-fade opacity at take-off (first 80ms) and landing settle (last 180ms)
      let opacity = 1;
      if (elapsedFlightSec < 0.08) {
        opacity = Math.min(1, elapsedFlightSec / 0.08);
      } else if (normTime > 0.935) {
        opacity = Math.max(0, 1 - (normTime - 0.935) / 0.065);
      }
      for (let i = 0; i < materialsToFade.length; i++) {
        materialsToFade[i].opacity = opacity;
      }

      renderer.render(scene, camera);

      // 11. Complete flight at 4.0s
      if (normTime >= 1) {
        window.removeEventListener('resize', handleResize);
        window.removeEventListener('orientationchange', handleResize);
        soundTimers.forEach((id) => window.clearTimeout(id));

        if (!isSoftwareGl && sampledElapsedSec > 1.0) {
          const avgFps = sampledFrames / sampledElapsedSec;
          if (avgFps < 30) {
            downgradeEagleDeviceTier(
              `Measured ${Math.round(avgFps)} FPS during 3D eagle flight`
            );
          }
        }

        if (!isDisposed) {
          isDisposed = true;
          callbacksRef.current.onFlightComplete();
        }
        return;
      }

      if (isSoftwareGl) {
        afterDrawSoftware(tick);
      } else {
        frameId = window.requestAnimationFrame(tick);
      }
    };

    frameId = window.requestAnimationFrame(tick);

    return () => {
      isDisposed = true;
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      soundTimers.forEach((id) => window.clearTimeout(id));

      if (mixer) {
        mixer.stopAllAction();
        mixer = null;
      }

      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.geometry?.dispose();
          const disposeMat = (m: THREE.Material) => {
            m.dispose();
          };
          if (Array.isArray(mesh.material)) {
            mesh.material.forEach(disposeMat);
          } else if (mesh.material) {
            disposeMat(mesh.material);
          }
        }
      });
      scene.clear();

      if (moteGeom) moteGeom.dispose();
      if (moteMat) moteMat.dispose();
      if (moteTexture) moteTexture.dispose();

      if (envRenderTarget) {
        envRenderTarget.dispose();
        envRenderTarget = null;
      }
      if (pmremGenerator) {
        pmremGenerator.dispose();
        pmremGenerator = null;
      }
      if (renderer) {
        renderer.dispose();
        if (
          renderer.domElement &&
          renderer.domElement.parentNode === container
        ) {
          container.removeChild(renderer.domElement);
        }
        renderer = null;
      }
    };
  }, [tier]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    />
  );
}
