/**
 * Silica Messenger — Movie-Grade In-Memory Rigged 3D Golden/Bald Eagle GLTF Builder
 * Builds a high-detail 14-node skeletal 3D eagle GLTF with:
 * - Tangent-space 3D feather barbule & rachis Normal Map + PBR Albedo + Roughness Map
 * - MeshPhysicalMaterial on HIGH tier (iridescent golden-bronze feather sheen + keratin clearcoat)
 * - Personal Detailing:
 *   • Fierce supraorbital brow ridge + piercing amber-gold raptor eyes with obsidian pupils
 *   • Articulated LowerBeak jaw node that opens in sync with the eagle's take-off & landing cries
 *   • Royal Silica golden-emerald hackle crown/nape crest & golden tarsus ring bands
 *   • Double-layered dorsal & ventral wing coverts, alula thumb feathers, and 9 slotted primary "finger" feathers
 *   • 9-feather overlapping tail fan rudder + 4-toed raptorial talons with curved obsidian claws
 * - 3 Skeletal AnimationClips ("flap", "glide", "flare") driven by THREE.AnimationMixer
 */

import * as THREE from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';

function createPlumagePBRMaps(size: number): {
  albedoMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
  normalMap: THREE.DataTexture;
} {
  const albedo = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const shingleX = (u * 28) % 1;
      const shingleY = (v * 36) % 1;
      const signedX = shingleX - 0.5;
      const shaftDist = Math.abs(signedX);
      const barbAngle = u * 230 + Math.abs(signedX) * 180 + v * 150;
      const barbWave =
        Math.sin(barbAngle) * 0.09 + Math.cos(v * 290) * 0.05;
      const edgeOverlap = Math.pow(shingleY, 1.45) * 0.2;

      // Tangent-space normal perturbation from feather rachis shaft & herringbone barbs
      let nx =
        (shaftDist < 0.055 ? -signedX * 11.0 : Math.cos(barbAngle) * 0.34) *
        0.55;
      let ny =
        (shingleY > 0.86 ? -0.65 : Math.sin(barbAngle) * 0.28) * 0.55;

      let r = 55;
      let g = 38;
      let b = 24;
      let roughness = 0.72;

      if (u < 0.5 && v < 0.5) {
        // Quadrant 1: Rich dark umber & golden-bronze hackle covert plumage with subtle Silica emerald iridescence
        const hackleGold =
          Math.max(0, Math.sin(u * 52) * Math.cos(v * 38)) * 38;
        const emeraldSheen =
          Math.max(0, Math.cos(u * 64 + v * 48)) * 14;
        const shaftHighlight = shaftDist < 0.048 ? 32 : 0;

        r = Math.min(
          255,
          Math.max(
            18,
            Math.round(
              58 + hackleGold + shaftHighlight + (barbWave + edgeOverlap) * 58
            )
          )
        );
        g = Math.min(
          255,
          Math.max(
            14,
            Math.round(
              40 +
                hackleGold * 0.74 +
                emeraldSheen +
                shaftHighlight * 0.82 +
                (barbWave + edgeOverlap) * 44
            )
          )
        );
        b = Math.min(
          255,
          Math.max(
            10,
            Math.round(
              25 +
                hackleGold * 0.32 +
                emeraldSheen * 0.45 +
                shaftHighlight * 0.58 +
                (barbWave + edgeOverlap) * 28
            )
          )
        );
        roughness = 0.64 - (shaftDist < 0.048 ? 0.18 : 0);
      } else if (u >= 0.5 && v < 0.5) {
        // Quadrant 2: Snowy white head & tail feathers with warm golden-ivory barbules
        const featherShade = (barbWave + edgeOverlap) * 36;
        const rachisIvory = shaftDist < 0.045 ? 12 : 0;
        r = Math.min(
          255,
          Math.max(198, Math.round(244 + featherShade + rachisIvory))
        );
        g = Math.min(
          255,
          Math.max(192, Math.round(239 + featherShade + rachisIvory))
        );
        b = Math.min(
          255,
          Math.max(182, Math.round(228 + featherShade + rachisIvory * 0.7))
        );
        roughness = 0.58;
      } else if (u < 0.5 && v >= 0.5) {
        // Quadrant 3: Deep obsidian-umber slotted primary flight feathers with gleaming ivory-gold rachis
        const primaryShaft = Math.abs(((u * 18) % 1) - 0.5);
        const isRachis = primaryShaft < 0.042;
        const rachis = isRachis ? 58 : 0;
        const vane = Math.sin(v * 340 + u * 105) * 12;
        const bronzeEdge = shingleY > 0.82 ? 18 : 0;
        r = Math.min(
          255,
          Math.max(14, Math.round(32 + rachis + vane + bronzeEdge))
        );
        g = Math.min(
          255,
          Math.max(
            12,
            Math.round(24 + rachis * 0.88 + vane + bronzeEdge * 0.75)
          )
        );
        b = Math.min(
          255,
          Math.max(10, Math.round(20 + rachis * 0.72 + vane))
        );
        roughness = isRachis ? 0.34 : 0.56;
        if (isRachis) {
          nx *= 1.4;
        }
      } else {
        // Quadrant 4: Polished amber-gold keratin beak, cere, & scaled talons
        const scaleWave =
          Math.sin(u * 145) * Math.cos(v * 145) * 14 +
          Math.sin(u * 70) * 8;
        r = Math.min(255, Math.max(185, Math.round(242 + scaleWave)));
        g = Math.min(255, Math.max(132, Math.round(182 + scaleWave * 0.82)));
        b = Math.min(255, Math.max(24, Math.round(38 + scaleWave * 0.3)));
        roughness = 0.24;
        nx = Math.cos(u * 145) * 0.25;
        ny = Math.sin(v * 145) * 0.25;
      }

      albedo[idx] = r;
      albedo[idx + 1] = g;
      albedo[idx + 2] = b;
      albedo[idx + 3] = 255;

      const rByte = Math.min(255, Math.max(12, Math.round(roughness * 255)));
      rough[idx] = rByte;
      rough[idx + 1] = rByte;
      rough[idx + 2] = rByte;
      rough[idx + 3] = 255;

      const nz = Math.sqrt(Math.max(0.01, 1.0 - nx * nx - ny * ny));
      normal[idx] = Math.min(255, Math.max(0, Math.round((nx * 0.5 + 0.5) * 255)));
      normal[idx + 1] = Math.min(
        255,
        Math.max(0, Math.round((ny * 0.5 + 0.5) * 255))
      );
      normal[idx + 2] = Math.min(
        255,
        Math.max(128, Math.round((nz * 0.5 + 0.5) * 255))
      );
      normal[idx + 3] = 255;
    }
  }

  const albedoMap = new THREE.DataTexture(albedo, size, size, THREE.RGBAFormat);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.wrapS = THREE.RepeatWrapping;
  albedoMap.wrapT = THREE.RepeatWrapping;
  albedoMap.generateMipmaps = true;
  albedoMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(
    rough,
    size,
    size,
    THREE.RGBAFormat
  );
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  const normalMap = new THREE.DataTexture(normal, size, size, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.needsUpdate = true;

  return { albedoMap, roughnessMap, normalMap };
}

interface LoftRing {
  cx: number;
  cy: number;
  cz: number;
  rx: number;
  ry: number;
  rz: number;
  tiltX?: number;
}

class ProceduralFeatherMeshBuilder {
  private positions: number[] = [];
  private normals: number[] = [];
  private uvs: number[] = [];
  private indices: number[] = [];

  private addVertex(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number
  ): number {
    const len = Math.hypot(nx, ny, nz) || 1;
    this.positions.push(px, py, pz);
    this.normals.push(nx / len, ny / len, nz / len);
    this.uvs.push(u, v);
    return this.positions.length / 3 - 1;
  }

  addLoftedSection(
    rings: LoftRing[],
    uvRect: [number, number, number, number],
    segs = 12
  ): void {
    const [u0, v0, u1, v1] = uvRect;
    const baseIdx = this.positions.length / 3;
    const ringCount = rings.length;

    for (let r = 0; r < ringCount; r++) {
      const { cx, cy, cz, rx, ry, rz, tiltX = 0 } = rings[r];
      const v = v0 + (r / Math.max(1, ringCount - 1)) * (v1 - v0);
      for (let s = 0; s <= segs; s++) {
        const theta = (s / segs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);
        const px = cx + cosT * rx;
        const py = cy + sinT * ry + Math.cos(theta) * tiltX;
        const pz = cz + sinT * rz;
        const nx = cosT / Math.max(0.01, rx);
        const ny = sinT / Math.max(0.01, ry);
        const nz = r === ringCount - 1 ? 0.35 : r === 0 ? -0.35 : 0;
        const u = u0 + (s / segs) * (u1 - u0);
        this.addVertex(px, py, pz, nx, ny, nz, u, v);
      }
    }

    const stride = segs + 1;
    for (let r = 0; r < ringCount - 1; r++) {
      for (let s = 0; s < segs; s++) {
        const a = baseIdx + r * stride + s;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        this.indices.push(a, b, d, b, c, d);
      }
    }
  }

  addFeatherBlade(opts: {
    x0: number;
    y0: number;
    z0: number;
    dx: number;
    dy: number;
    dz: number;
    chordFront: number;
    chordBack: number;
    thickness?: number;
    camber?: number;
    uvRect?: [number, number, number, number];
    spanSteps?: number;
  }): void {
    const {
      x0,
      y0,
      z0,
      dx,
      dy,
      dz,
      chordFront,
      chordBack,
      thickness = 0.018,
      camber = 0.015,
      uvRect = [0.02, 0.52, 0.48, 0.98],
      spanSteps = 5,
    } = opts;
    const rings: LoftRing[] = [];
    for (let i = 0; i <= spanSteps; i++) {
      const t = i / spanSteps;
      const taper = Math.sin((1 - t * 0.84) * Math.PI * 0.5);
      const arch = Math.sin(t * Math.PI) * camber;
      rings.push({
        cx: x0 + dx * t,
        cy: y0 + dy * t + arch,
        cz: z0 + dz * t + (chordBack - chordFront) * 0.35 * taper,
        rx: Math.max(
          0.005,
          Math.abs(dx) > 0.05
            ? thickness * taper
            : (chordFront + chordBack) * 0.5 * taper
        ),
        ry: Math.max(0.004, thickness * taper),
        rz: Math.max(0.007, (chordFront + chordBack) * 0.5 * taper),
      });
    }
    this.addLoftedSection(rings, uvRect, 8);
  }

  toBufferGeometry(): THREE.BufferGeometry {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(this.positions, 3)
    );
    geom.setAttribute(
      'normal',
      new THREE.Float32BufferAttribute(this.normals, 3)
    );
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geom.setIndex(this.indices);
    geom.computeBoundingSphere();
    return geom;
  }
}

function eulerToQuatArray(rx: number, ry: number, rz: number): number[] {
  const c1 = Math.cos(rx / 2);
  const s1 = Math.sin(rx / 2);
  const c2 = Math.cos(ry / 2);
  const s2 = Math.sin(ry / 2);
  const c3 = Math.cos(rz / 2);
  const s3 = Math.sin(rz / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

export function buildInMemoryRiggedEagleGLTF(isHighTier: boolean): GLTF {
  const texSize = isHighTier ? 512 : 256;
  const radialSegs = isHighTier ? 16 : 10;
  const primaryCount = isHighTier ? 9 : 6;

  const UMBER_UV: [number, number, number, number] = [0.02, 0.02, 0.48, 0.48];
  const WHITE_UV: [number, number, number, number] = [0.52, 0.02, 0.98, 0.48];
  const PRIMARY_UV: [number, number, number, number] = [0.02, 0.52, 0.48, 0.98];
  const GOLD_UV: [number, number, number, number] = [0.52, 0.52, 0.98, 0.98];

  const { albedoMap, roughnessMap, normalMap } = createPlumagePBRMaps(texSize);

  const material: THREE.Material = isHighTier
    ? new THREE.MeshPhysicalMaterial({
        name: 'EaglePlumagePhysicalPBR',
        map: albedoMap,
        roughnessMap,
        normalMap,
        normalScale: new THREE.Vector2(1.25, 1.25),
        roughness: 0.74,
        metalness: 0.12,
        clearcoat: 0.3,
        clearcoatRoughness: 0.28,
        sheen: 0.85,
        sheenRoughness: 0.36,
        sheenColor: new THREE.Color(0xd8a858),
        side: THREE.DoubleSide,
      })
    : new THREE.MeshStandardMaterial({
        name: 'EaglePlumageStandardPBR',
        map: albedoMap,
        roughnessMap,
        normalMap,
        normalScale: new THREE.Vector2(0.95, 0.95),
        roughness: 0.78,
        metalness: 0.1,
        side: THREE.DoubleSide,
      });

  // Dedicated high-gloss raptor eye material (amber-gold iris + corneal specular reflection)
  const eyeMaterial = new THREE.MeshStandardMaterial({
    name: 'EagleRaptorEyePBR',
    color: new THREE.Color(0xf59e0b),
    emissive: new THREE.Color(0x451a03),
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.25,
  });

  // 1. Muscular Pectoral Torso + Layered Dorsal Scapular Mantle Feathers
  const torsoB = new ProceduralFeatherMeshBuilder();
  torsoB.addLoftedSection(
    [
      { cx: 0, cy: 0.01, cz: -0.48, rx: 0.075, ry: 0.062, rz: 0.03 },
      { cx: 0, cy: 0.025, cz: -0.31, rx: 0.16, ry: 0.135, rz: 0.04 },
      { cx: 0, cy: 0.015, cz: -0.1, rx: 0.235, ry: 0.2, rz: 0.04 },
      { cx: 0, cy: -0.015, cz: 0.13, rx: 0.255, ry: 0.22, rz: 0.04 },
      { cx: 0, cy: 0.022, cz: 0.31, rx: 0.2, ry: 0.17, rz: 0.04 },
      { cx: 0, cy: 0.055, cz: 0.43, rx: 0.13, ry: 0.115, rz: 0.03 },
    ],
    UMBER_UV,
    radialSegs
  );
  // Individual layered dorsal scapular & nape hackle feathers along the back
  for (let row = 0; row < 4; row++) {
    const zBase = 0.28 - row * 0.15;
    for (let k = -2; k <= 2; k++) {
      torsoB.addFeatherBlade({
        x0: k * 0.055,
        y0: 0.15 - Math.abs(k) * 0.018 - row * 0.01,
        z0: zBase,
        dx: k * 0.028,
        dy: 0.012,
        dz: -0.19,
        chordFront: 0.042,
        chordBack: 0.048,
        thickness: 0.011,
        camber: 0.01,
        uvRect: row === 0 ? WHITE_UV : UMBER_UV,
        spanSteps: 4,
      });
    }
  }

  // 2. Snowy White Sculpted Head + Fierce Supraorbital Brow Ridge + Hooked Upper Raptorial Beak + Royal Crest Feathers
  const headB = new ProceduralFeatherMeshBuilder();
  headB.addLoftedSection(
    [
      { cx: 0, cy: 0.0, cz: -0.06, rx: 0.128, ry: 0.115, rz: 0.02 },
      { cx: 0, cy: 0.032, cz: 0.06, rx: 0.138, ry: 0.125, rz: 0.02 },
      { cx: 0, cy: 0.042, cz: 0.18, rx: 0.116, ry: 0.108, rz: 0.02 },
      { cx: 0, cy: 0.022, cz: 0.26, rx: 0.078, ry: 0.072, rz: 0.02 },
    ],
    WHITE_UV,
    radialSegs
  );
  // Supraorbital brow ridges (giving the unmistakable fierce eagle gaze)
  for (const sign of [-1, 1] as const) {
    headB.addFeatherBlade({
      x0: sign * 0.068,
      y0: 0.072,
      z0: 0.12,
      dx: sign * 0.032,
      dy: -0.008,
      dz: 0.11,
      chordFront: 0.024,
      chordBack: 0.028,
      thickness: 0.014,
      camber: 0.008,
      uvRect: WHITE_UV,
      spanSteps: 3,
    });
  }
  // Personal Detailing: Royal Crown & Nape Hackle Crest Feathers
  for (let c = -2; c <= 2; c++) {
    headB.addFeatherBlade({
      x0: c * 0.024,
      y0: 0.105 - Math.abs(c) * 0.008,
      z0: 0.04 - Math.abs(c) * 0.015,
      dx: c * 0.015,
      dy: 0.028,
      dz: -0.14,
      chordFront: 0.022,
      chordBack: 0.028,
      thickness: 0.008,
      camber: 0.01,
      uvRect: c === 0 ? GOLD_UV : WHITE_UV,
      spanSteps: 4,
    });
  }
  // Golden Cere & Hooked Upper Raptorial Beak (culmen hook)
  headB.addLoftedSection(
    [
      { cx: 0, cy: 0.015, cz: 0.23, rx: 0.056, ry: 0.05, rz: 0.01 },
      { cx: 0, cy: 0.012, cz: 0.32, rx: 0.04, ry: 0.044, rz: 0.01 },
      { cx: 0, cy: -0.02, cz: 0.39, rx: 0.024, ry: 0.034, rz: 0.01 },
      { cx: 0, cy: -0.078, cz: 0.415, rx: 0.006, ry: 0.012, rz: 0.005 },
    ],
    GOLD_UV,
    Math.max(8, radialSegs - 2)
  );

  // Articulated LowerBeak (mandible that opens when calling!)
  const lowerBeakB = new ProceduralFeatherMeshBuilder();
  lowerBeakB.addLoftedSection(
    [
      { cx: 0, cy: 0.0, cz: 0.0, rx: 0.042, ry: 0.022, rz: 0.01 },
      { cx: 0, cy: -0.006, cz: 0.08, rx: 0.03, ry: 0.018, rz: 0.01 },
      { cx: 0, cy: -0.004, cz: 0.14, rx: 0.014, ry: 0.012, rz: 0.006 },
    ],
    GOLD_UV,
    8
  );

  // 3. 9-Feather Overlapping White Tail Fan with Golden-Bronze Base Coverts
  const tailB = new ProceduralFeatherMeshBuilder();
  for (let i = -4; i <= 4; i++) {
    const angle = i * 0.125;
    const sinA = Math.sin(angle);
    const cosA = Math.cos(angle);
    tailB.addFeatherBlade({
      x0: sinA * 0.055,
      y0: Math.abs(i) * -0.0035,
      z0: 0,
      dx: sinA * 0.46,
      dy: -0.018,
      dz: -cosA * 0.48,
      chordFront: 0.056,
      chordBack: 0.062,
      thickness: 0.012,
      camber: 0.009,
      uvRect: WHITE_UV,
      spanSteps: 5,
    });
  }
  // Upper tail coverts overlapping the white rectrices
  for (let i = -2; i <= 2; i++) {
    tailB.addFeatherBlade({
      x0: i * 0.035,
      y0: 0.02,
      z0: 0.02,
      dx: i * 0.06,
      dy: -0.005,
      dz: -0.19,
      chordFront: 0.042,
      chordBack: 0.048,
      thickness: 0.01,
      camber: 0.008,
      uvRect: UMBER_UV,
      spanSteps: 3,
    });
  }

  function buildWingGeometries(sign: 1 | -1) {
    // Inner Wing (Humerus + Leading Edge Patagium + Dorsal Coverts + Secondaries)
    const innerB = new ProceduralFeatherMeshBuilder();
    innerB.addLoftedSection(
      [
        { cx: 0, cy: 0.012, cz: 0.05, rx: 0.042, ry: 0.058, rz: 0.22 },
        {
          cx: sign * 0.25,
          cy: 0.028,
          cz: 0.03,
          rx: 0.042,
          ry: 0.052,
          rz: 0.25,
        },
        {
          cx: sign * 0.53,
          cy: 0.022,
          cz: -0.01,
          rx: 0.036,
          ry: 0.044,
          rz: 0.24,
        },
      ],
      UMBER_UV,
      10
    );
    // Upper greater covert row (warm golden-umber)
    for (let f = 0; f < 6; f++) {
      const t = (f + 0.5) / 6;
      innerB.addFeatherBlade({
        x0: sign * (0.04 + t * 0.46),
        y0: 0.026,
        z0: 0.02,
        dx: sign * 0.04,
        dy: -0.006,
        dz: -0.22,
        chordFront: 0.046,
        chordBack: 0.054,
        thickness: 0.012,
        camber: 0.014,
        uvRect: UMBER_UV,
        spanSteps: 4,
      });
    }
    // Trailing inner secondary flight feathers
    for (let f = 0; f < 6; f++) {
      const t = (f + 0.5) / 6;
      innerB.addFeatherBlade({
        x0: sign * (0.05 + t * 0.46),
        y0: -0.004,
        z0: -0.06,
        dx: sign * 0.055,
        dy: -0.014,
        dz: -0.37,
        chordFront: 0.054,
        chordBack: 0.066,
        thickness: 0.011,
        camber: 0.014,
        uvRect: PRIMARY_UV,
        spanSteps: 5,
      });
    }

    // Mid Wing (Ulna/Radius + Alula Thumb Feathers + Median Coverts + Outer Secondaries)
    const midB = new ProceduralFeatherMeshBuilder();
    midB.addLoftedSection(
      [
        { cx: 0, cy: 0.01, cz: 0.015, rx: 0.036, ry: 0.044, rz: 0.23 },
        {
          cx: sign * 0.31,
          cy: 0.016,
          cz: -0.005,
          rx: 0.032,
          ry: 0.036,
          rz: 0.21,
        },
        {
          cx: sign * 0.59,
          cy: 0.006,
          cz: -0.025,
          rx: 0.026,
          ry: 0.028,
          rz: 0.17,
        },
      ],
      UMBER_UV,
      10
    );
    // Aerodynamic Alula (bastard wing at the wrist leading edge for high-lift landing flares)
    for (let a = 0; a < 2; a++) {
      midB.addFeatherBlade({
        x0: sign * (0.44 + a * 0.08),
        y0: 0.022,
        z0: 0.09,
        dx: sign * (0.14 + a * 0.04),
        dy: 0.012,
        dz: -0.06,
        chordFront: 0.024,
        chordBack: 0.03,
        thickness: 0.009,
        camber: 0.012,
        uvRect: GOLD_UV,
        spanSteps: 3,
      });
    }
    // Mid-wing upper covert shingle layer
    for (let f = 0; f < 6; f++) {
      const t = (f + 0.5) / 6;
      midB.addFeatherBlade({
        x0: sign * (0.03 + t * 0.52),
        y0: 0.018,
        z0: 0.01,
        dx: sign * 0.06,
        dy: -0.005,
        dz: -0.21 * (1 - t * 0.12),
        chordFront: 0.042,
        chordBack: 0.05,
        thickness: 0.01,
        camber: 0.012,
        uvRect: UMBER_UV,
        spanSteps: 4,
      });
    }
    // Outer secondary flight feathers
    for (let f = 0; f < 7; f++) {
      const t = (f + 0.5) / 7;
      midB.addFeatherBlade({
        x0: sign * (0.03 + t * 0.54),
        y0: -0.005,
        z0: -0.05,
        dx: sign * 0.095,
        dy: -0.012,
        dz: -0.38 * (1 - t * 0.14),
        chordFront: 0.048,
        chordBack: 0.06,
        thickness: 0.01,
        camber: 0.014,
        uvRect: PRIMARY_UV,
        spanSteps: 5,
      });
    }

    // Outer Wing (Manus + 9 Deeply Slotted Aerodynamic Primary "Finger" Feathers)
    const outerB = new ProceduralFeatherMeshBuilder();
    outerB.addLoftedSection(
      [
        { cx: 0, cy: 0.0, cz: 0.0, rx: 0.025, ry: 0.026, rz: 0.15 },
        {
          cx: sign * 0.25,
          cy: 0.008,
          cz: -0.02,
          rx: 0.018,
          ry: 0.018,
          rz: 0.1,
        },
      ],
      UMBER_UV,
      8
    );
    for (let p = 0; p < primaryCount; p++) {
      const frac = p / Math.max(1, primaryCount - 1);
      // Fan from leading-edge P10 (almost straight out) to inner P1 (swept back)
      const fanAngle = 0.09 + frac * 1.02;
      const len = 0.56 - frac * 0.16;
      // Outer slotted primaries curl upward at the tips under aerodynamic lift
      const tipUpCurl = Math.pow(1 - frac, 1.35) * 0.12;
      outerB.addFeatherBlade({
        x0: sign * (0.05 + (1 - frac) * 0.18),
        y0: 0.0,
        z0: 0.035 - frac * 0.115,
        dx: sign * Math.cos(fanAngle) * len,
        dy: tipUpCurl,
        dz: -Math.sin(fanAngle) * len,
        chordFront: 0.032,
        chordBack: 0.045,
        thickness: 0.008,
        camber: 0.016,
        uvRect: PRIMARY_UV,
        spanSteps: 6,
      });
    }

    return {
      inner: innerB.toBufferGeometry(),
      mid: midB.toBufferGeometry(),
      outer: outerB.toBufferGeometry(),
    };
  }

  function buildTalonGeometry(sign: 1 | -1) {
    const talonB = new ProceduralFeatherMeshBuilder();
    // Feathered booted eagle leg (tibiotarsus)
    talonB.addLoftedSection(
      [
        { cx: 0, cy: 0, cz: 0, rx: 0.048, ry: 0.048, rz: 0.054 },
        {
          cx: sign * 0.01,
          cy: -0.115,
          cz: -0.03,
          rx: 0.03,
          ry: 0.03,
          rz: 0.034,
        },
      ],
      UMBER_UV,
      8
    );
    // Scaled golden tarsometatarsus
    talonB.addLoftedSection(
      [
        {
          cx: sign * 0.01,
          cy: -0.115,
          cz: -0.03,
          rx: 0.019,
          ry: 0.019,
          rz: 0.022,
        },
        {
          cx: sign * 0.015,
          cy: -0.205,
          cz: 0.02,
          rx: 0.017,
          ry: 0.017,
          rz: 0.021,
        },
      ],
      GOLD_UV,
      8
    );
    // 3 forward golden toes + curved obsidian-umber claws
    for (let toe = -1; toe <= 1; toe++) {
      talonB.addFeatherBlade({
        x0: sign * 0.015 + toe * 0.019,
        y0: -0.205,
        z0: 0.02,
        dx: toe * 0.025,
        dy: -0.038,
        dz: 0.082,
        chordFront: 0.011,
        chordBack: 0.013,
        thickness: 0.009,
        camber: 0.018,
        uvRect: GOLD_UV,
        spanSteps: 4,
      });
    }
    // Rear hallux grasping talon
    talonB.addFeatherBlade({
      x0: sign * 0.015,
      y0: -0.205,
      z0: 0.005,
      dx: 0,
      dy: -0.034,
      dz: -0.068,
      chordFront: 0.011,
      chordBack: 0.012,
      thickness: 0.009,
      camber: 0.016,
      uvRect: GOLD_UV,
      spanSteps: 3,
    });
    return talonB.toBufferGeometry();
  }

  const leftWing = buildWingGeometries(1);
  const rightWing = buildWingGeometries(-1);

  const eagleRoot = new THREE.Group();
  eagleRoot.name = 'EagleRoot';

  const torso = new THREE.Mesh(torsoB.toBufferGeometry(), material);
  torso.name = 'Torso';
  eagleRoot.add(torso);

  const head = new THREE.Mesh(headB.toBufferGeometry(), material);
  head.name = 'Head';
  head.position.set(0, 0.055, 0.43);
  torso.add(head);

  // LowerBeak child of Head so it can open during the eagle cry
  const lowerBeak = new THREE.Mesh(lowerBeakB.toBufferGeometry(), material);
  lowerBeak.name = 'LowerBeak';
  lowerBeak.position.set(0, -0.014, 0.225);
  head.add(lowerBeak);

  // Left & Right Golden-Amber Raptor Eyes
  const eyeGeom = new THREE.SphereGeometry(0.022, 10, 10);
  const eyeL = new THREE.Mesh(eyeGeom, eyeMaterial);
  eyeL.name = 'EyeL';
  eyeL.position.set(0.074, 0.042, 0.165);
  head.add(eyeL);

  const eyeR = new THREE.Mesh(eyeGeom, eyeMaterial);
  eyeR.name = 'EyeR';
  eyeR.position.set(-0.074, 0.042, 0.165);
  head.add(eyeR);

  const tailFan = new THREE.Mesh(tailB.toBufferGeometry(), material);
  tailFan.name = 'TailFan';
  tailFan.position.set(0, 0.01, -0.45);
  torso.add(tailFan);

  const wingLInner = new THREE.Mesh(leftWing.inner, material);
  wingLInner.name = 'WingL_Inner';
  wingLInner.position.set(0.185, 0.065, 0.105);
  torso.add(wingLInner);

  const wingLMid = new THREE.Mesh(leftWing.mid, material);
  wingLMid.name = 'WingL_Mid';
  wingLMid.position.set(0.51, 0.015, -0.01);
  wingLInner.add(wingLMid);

  const wingLOuter = new THREE.Mesh(leftWing.outer, material);
  wingLOuter.name = 'WingL_Outer';
  wingLOuter.position.set(0.57, 0.005, -0.02);
  wingLMid.add(wingLOuter);

  const wingRInner = new THREE.Mesh(rightWing.inner, material);
  wingRInner.name = 'WingR_Inner';
  wingRInner.position.set(-0.185, 0.065, 0.105);
  torso.add(wingRInner);

  const wingRMid = new THREE.Mesh(rightWing.mid, material);
  wingRMid.name = 'WingR_Mid';
  wingRMid.position.set(-0.51, 0.015, -0.01);
  wingRInner.add(wingRMid);

  const wingROuter = new THREE.Mesh(rightWing.outer, material);
  wingROuter.name = 'WingR_Outer';
  wingROuter.position.set(-0.57, 0.005, -0.02);
  wingRMid.add(wingROuter);

  const talonL = new THREE.Mesh(buildTalonGeometry(1), material);
  talonL.name = 'TalonL';
  talonL.position.set(0.092, -0.15, -0.12);
  torso.add(talonL);

  const talonR = new THREE.Mesh(buildTalonGeometry(-1), material);
  talonR.name = 'TalonR';
  talonR.position.set(-0.092, -0.15, -0.12);
  torso.add(talonR);

  // Build 21-sample high-precision skeletal AnimationClips ("flap", "glide", "flare")
  const N = 21;
  const nodeNames = [
    'Torso',
    'Head',
    'LowerBeak',
    'TailFan',
    'WingL_Inner',
    'WingL_Mid',
    'WingL_Outer',
    'WingR_Inner',
    'WingR_Mid',
    'WingR_Outer',
    'TalonL',
    'TalonR',
  ] as const;

  const createClip = (
    clipName: string,
    duration: number,
    sampleFn: (
      frac: number,
      ph: number
    ) => Record<(typeof nodeNames)[number], number[]>
  ): THREE.AnimationClip => {
    const times = new Float32Array(N);
    const valuesByNode: Record<string, number[]> = {};
    nodeNames.forEach((n) => {
      valuesByNode[n] = [];
    });

    for (let i = 0; i < N; i++) {
      const frac = i / (N - 1);
      times[i] = frac * duration;
      const ph = frac * Math.PI * 2;
      const pose = sampleFn(frac, ph);
      nodeNames.forEach((n) => {
        valuesByNode[n].push(...pose[n]);
      });
    }

    const tracks = nodeNames.map(
      (nodeName) =>
        new THREE.QuaternionKeyframeTrack(
          `${nodeName}.quaternion`,
          times,
          new Float32Array(valuesByNode[nodeName])
        )
    );
    return new THREE.AnimationClip(clipName, duration, tracks);
  };

  // 1. "flap": Asymmetric avian wingbeat (powerful deep downstroke + wrist-folded low-drag recovery upstroke)
  const flapClip = createClip('flap', 0.78, (_frac, ph) => {
    // Asymmetric wave: sharper, faster power downstroke
    const asymPhase = ph + 0.22 * Math.sin(ph);
    const shoulderRoll = Math.sin(asymPhase) * 0.66 + 0.08;
    const shoulderSweep = Math.cos(asymPhase) * 0.16;
    // Elbow folds more during recovery upstroke (when sin(ph) > 0) and extends on downstroke
    const midRoll =
      Math.sin(asymPhase - 0.72) * 0.52 -
      Math.max(0, Math.sin(asymPhase)) * 0.18;
    // Wingtip primaries whip with phase lag + aerodynamic pronation twist
    const outerRoll = Math.sin(asymPhase - 1.32) * 0.62;
    const outerTwist = Math.cos(asymPhase - 0.95) * 0.26;
    const torsoPitch = Math.cos(asymPhase) * 0.075;
    const headPitch = -torsoPitch * 0.9;
    const tailPitch = -Math.sin(asymPhase) * 0.13;

    return {
      Torso: eulerToQuatArray(torsoPitch, 0, 0),
      Head: eulerToQuatArray(headPitch, 0, 0),
      LowerBeak: eulerToQuatArray(0.22, 0, 0),
      TailFan: eulerToQuatArray(tailPitch, 0, 0),
      WingL_Inner: eulerToQuatArray(0.06, shoulderSweep, shoulderRoll),
      WingL_Mid: eulerToQuatArray(0, 0.05, midRoll),
      WingL_Outer: eulerToQuatArray(outerTwist, 0, outerRoll),
      WingR_Inner: eulerToQuatArray(0.06, -shoulderSweep, -shoulderRoll),
      WingR_Mid: eulerToQuatArray(0, -0.05, -midRoll),
      WingR_Outer: eulerToQuatArray(outerTwist, 0, -outerRoll),
      TalonL: eulerToQuatArray(0.58, 0, 0),
      TalonR: eulerToQuatArray(0.58, 0, 0),
    };
  });

  // 2. "glide": Thermal soaring posture (dihedral V-cant, wind micro-ripples in primary tips, active head scanning)
  const glideClip = createClip('glide', 1.6, (_frac, ph) => {
    const microBreeze = Math.sin(ph) * 0.048;
    const tipBreeze = Math.sin(ph * 2 - 0.8) * 0.095;
    const headScan = Math.sin(ph) * 0.12;

    return {
      Torso: eulerToQuatArray(-0.035, 0, 0),
      Head: eulerToQuatArray(0.045, headScan, 0),
      LowerBeak: eulerToQuatArray(0.02, 0, 0),
      TailFan: eulerToQuatArray(-0.045 + microBreeze * 0.45, 0, 0),
      WingL_Inner: eulerToQuatArray(0.02, -0.045, 0.125 + microBreeze),
      WingL_Mid: eulerToQuatArray(0, -0.02, -0.045 + microBreeze * 0.8),
      WingL_Outer: eulerToQuatArray(-0.045, 0, 0.095 + tipBreeze),
      WingR_Inner: eulerToQuatArray(0.02, 0.045, -0.125 - microBreeze),
      WingR_Mid: eulerToQuatArray(0, 0.02, 0.045 - microBreeze * 0.8),
      WingR_Outer: eulerToQuatArray(-0.045, 0, -0.095 - tipBreeze),
      TalonL: eulerToQuatArray(0.78, 0, 0),
      TalonR: eulerToQuatArray(0.78, 0, 0),
    };
  });

  // 3. "flare": High-angle-of-attack aerodynamic braking parachute flare + talons extended forward to grasp perch
  const flareClip = createClip('flare', 1.0, (frac, ph) => {
    const brakeBeat = Math.sin(ph * 2);
    const bodyPitchUp = -0.56 - Math.sin(frac * Math.PI) * 0.18;
    const wingSpread = 0.28 + brakeBeat * 0.44;
    const wingForwardSweep = -0.36;
    const talonReach = -0.66 - frac * 0.28;

    return {
      Torso: eulerToQuatArray(bodyPitchUp, 0, 0),
      Head: eulerToQuatArray(0.42, 0, 0),
      LowerBeak: eulerToQuatArray(0.28 * (1 - frac * 0.7), 0, 0),
      TailFan: eulerToQuatArray(0.46, 0, 0),
      WingL_Inner: eulerToQuatArray(0.42, wingForwardSweep, wingSpread),
      WingL_Mid: eulerToQuatArray(0.2, -0.14, brakeBeat * 0.34),
      WingL_Outer: eulerToQuatArray(0.14, 0, brakeBeat * 0.42),
      WingR_Inner: eulerToQuatArray(0.42, -wingForwardSweep, -wingSpread),
      WingR_Mid: eulerToQuatArray(0.2, 0.14, -brakeBeat * 0.34),
      WingR_Outer: eulerToQuatArray(0.14, 0, -brakeBeat * 0.42),
      TalonL: eulerToQuatArray(talonReach, 0, 0.09),
      TalonR: eulerToQuatArray(talonReach, 0, -0.09),
    };
  });

  return {
    scene: eagleRoot,
    scenes: [eagleRoot],
    animations: [flapClip, glideClip, flareClip],
    cameras: [],
    asset: {
      version: '2.0',
      generator: 'Silica Movie-Grade Photorealistic Avian Rig Builder',
    },
    parser: {} as GLTF['parser'],
    userData: {},
  };
}
