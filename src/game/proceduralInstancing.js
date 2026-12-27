import * as THREE from 'three';
import { getPBRKit } from './pbrKit.js';

/**
 * Deterministic fast PRNG (Mulberry32) so procedural scatter is repeatable,
 * cohesive, and free of flickering across reloads.
 */
export function createRng(seed = 4242) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Quality tier configuration for distance-based culling, LOD switching, and instance density.
 */
export const INSTANCING_QUALITY = {
  potato: {
    density: 0.48,
    grassEnabled: false,
    lodMult: 0.48,
    distMult: 0.65,
    rockDensity: 0.50,
    propDensity: 0.65,
    buildingDensity: 0.60
  },
  low: {
    density: 0.72,
    grassEnabled: true,
    lodMult: 0.74,
    distMult: 0.82,
    rockDensity: 0.75,
    propDensity: 0.88,
    buildingDensity: 0.78
  },
  medium: {
    density: 0.90,
    grassEnabled: true,
    lodMult: 1.0,
    distMult: 1.0,
    rockDensity: 0.92,
    propDensity: 1.0,
    buildingDensity: 0.94
  },
  high: {
    density: 1.0,
    grassEnabled: true,
    lodMult: 1.40,
    distMult: 1.25,
    rockDensity: 1.0,
    propDensity: 1.0,
    buildingDensity: 1.0
  }
};

/**
 * Assigns baked vertical/radial ambient-occlusion vertex colors to a geometry
 * so foliage, bushes, rocks, and buildings have rich natural self-shading for zero GPU cost!
 */
export function bakeVerticalAO(geo, yMin, yMax, aoMin = 0.42, aoMax = 1.06, radialBoost = 0.0) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const span = Math.max(0.001, yMax - yMin);
  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, (y - yMin) / span));
    const r = radialBoost > 0 ? Math.min(1, Math.hypot(x, z) * 0.42) * radialBoost : 0;
    const shade = Math.min(1.12, aoMin + (aoMax - aoMin) * Math.pow(t, 0.78) + r);
    // Subtle cool shadow base -> slightly warmer sunlit crown
    colors[i * 3]     = Math.min(1.14, shade * (0.95 + t * 0.09));
    colors[i * 3 + 1] = Math.min(1.14, shade * (0.97 + t * 0.05));
    colors[i * 3 + 2] = Math.min(1.14, shade * (1.03 - t * 0.07));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Lightweight self-contained geometry merger preserving position, normal, uv, and optional color.
 * Safely normalizes indexed/non-indexed inputs and disposes source geometries.
 */
export function mergeGeometries(geos, disposeInputs = true) {
  const nonIndexed = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  let hasColor = false;
  for (const g of nonIndexed) {
    if (!g.attributes.normal) g.computeVertexNormals();
    if (g.attributes.color) hasColor = true;
    totalVerts += g.attributes.position.count;
  }

  const pos = new Float32Array(totalVerts * 3);
  const norm = new Float32Array(totalVerts * 3);
  const uv = new Float32Array(totalVerts * 2);
  const col = hasColor ? new Float32Array(totalVerts * 3) : null;

  let offset = 0;
  for (let gi = 0; gi < nonIndexed.length; gi++) {
    const g = nonIndexed[gi];
    const pAttr = g.attributes.position;
    const nAttr = g.attributes.normal;
    const uAttr = g.attributes.uv;
    const cAttr = g.attributes.color;
    const count = pAttr.count;

    pos.set(pAttr.array, offset * 3);
    norm.set(nAttr.array, offset * 3);
    if (uAttr) uv.set(uAttr.array, offset * 2);
    if (col) {
      if (cAttr) {
        col.set(cAttr.array, offset * 3);
      } else {
        col.fill(1.0, offset * 3, (offset + count) * 3);
      }
    }
    offset += count;

    if (g !== geos[gi]) g.dispose();
    if (disposeInputs) geos[gi].dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/**
 * Generates a soft Gaussian radial ambient-occlusion contact shadow texture (128x128).
 * Grounds trees, shrubs, rocks, poles, benches, storefronts & buildings cheaply on mobile!
 */
export function createSoftContactShadowTexture() {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  const cx = s * 0.5;
  const g = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx);
  g.addColorStop(0.0, 'rgba(8, 12, 18, 0.72)');
  g.addColorStop(0.32, 'rgba(10, 14, 22, 0.46)');
  g.addColorStop(0.68, 'rgba(12, 16, 24, 0.14)');
  g.addColorStop(1.0, 'rgba(12, 16, 24, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a single curved, tapered palm frond BufferGeometry radiating along +Z with vertex AO.
 */
function buildSinglePalmFrond(len = 3.25, segs = 5, yaw = 0, pitch = 0, scale = 1) {
  const pos = [];
  const uv = [];
  const col = [];
  const idx = [];
  const widths = segs === 4
    ? [0.16, 0.40, 0.36, 0.16, 0.0]
    : [0.15, 0.36, 0.44, 0.32, 0.16, 0.0];

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const z = t * len;
    const y = Math.sin(t * Math.PI * 0.85) * 0.70 - t * t * 1.32;
    const hw = widths[s];
    const vDip = hw * 0.32;
    pos.push(-hw, y - vDip, z);
    pos.push(0, y + 0.06, z);
    pos.push(hw, y - vDip, z);
    uv.push(0, t, 0.5, t, 1, t);

    const shade = 0.56 + t * 0.48;
    col.push(shade * 0.94, shade, shade * 0.86);
    col.push(Math.min(1.12, shade * 1.08), Math.min(1.12, shade * 1.08), shade * 0.92);
    col.push(shade * 0.94, shade, shade * 0.86);
  }
  for (let s = 0; s < segs; s++) {
    const b = s * 3;
    idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4);
    idx.push(b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  if (scale !== 1) g.scale(scale, scale, scale);
  if (pitch !== 0) g.rotateX(pitch);
  if (yaw !== 0) g.rotateY(yaw);
  g.computeVertexNormals();
  return g;
}

/**
 * Builds a fluted, slightly drooping conifer tier (replaces flat geometric cones!).
 */
function buildFlutedPineTier(radius, height, yBase, radialSegs = 12, droop = 0.24, twist = 0) {
  const g = new THREE.ConeGeometry(radius, height, radialSegs, 2, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.05) {
      const ang = Math.atan2(z, x);
      const lobe = 0.80 + 0.24 * Math.sin(ang * 5.0 + twist);
      const isBottom = y < -height * 0.35;
      x *= lobe;
      z *= lobe;
      if (isBottom) {
        y -= (lobe - 0.78) * droop * radius;
      }
    }
    p.setXYZ(i, x, y + yBase + height * 0.5, z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Builds an organic multi-lobe rounded foliage cluster (replaces boxy dodecahedron balls!).
 */
function buildOrganicLobe(radius, sx, sy, sz, ox, oy, oz, seed = 1) {
  const g = new THREE.IcosahedronGeometry(radius, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i);
    let y = p.getY(i);
    let z = p.getZ(i);
    const n = 0.88 + 0.16 * Math.sin(x * 3.1 + seed) * Math.cos(y * 2.7 - z * 2.9 + seed * 1.7);
    x = x * sx * n + ox;
    y = y * sy * n + oy;
    z = z * sz * n + oz;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Generates lush crossed, gently arching grass blade tufts with dark root AO -> bright tips.
 */
function buildGrassTuftGeo(blades = 4, height = 0.82, radius = 0.50) {
  const parts = [];
  for (let i = 0; i < blades; i++) {
    const yaw = (i / blades) * Math.PI + (i % 2) * 0.22;
    const g = new THREE.PlaneGeometry(radius * 2, height, 2, 3);
    const p = g.attributes.position;
    const cols = new Float32Array(p.count * 3);
    for (let v = 0; v < p.count; v++) {
      const py = p.getY(v) + height * 0.5;
      const frac = Math.max(0, Math.min(1, py / height));
      const arch = frac * frac * 0.22 * (i % 2 === 0 ? 1 : -1);
      const px = p.getX(v) * (1.0 - frac * 0.62);
      p.setXYZ(v, px, py, arch);

      const shade = 0.44 + frac * 0.68;
      cols[v * 3]     = shade * (0.92 + frac * 0.12);
      cols[v * 3 + 1] = shade;
      cols[v * 3 + 2] = shade * (0.86 - frac * 0.08);
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g.rotateY(yaw);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts);
}

/**
 * Builds a sculpted stratified boulder cluster (main crag + secondary accent rocks)
 * with embedded base AO darkening so rocks sit naturally in the ground.
 */
function buildRockGeo(isCluster = true) {
  const makeStone = (rad, sx, sy, sz, ox, oy, oz, seed) => {
    const g = new THREE.IcosahedronGeometry(rad, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const hash = Math.sin(vx * 4.3 + seed) * 0.14 + Math.cos(vz * 3.7 - vy * 2.9 + seed) * 0.12;
      const s = 1.0 + hash;
      const y = vy < -0.2 ? vy * 0.52 : vy * 0.88;
      p.setXYZ(i, vx * sx * s + ox, y * sy * s + oy, vz * sz * s + oz);
    }
    g.computeVertexNormals();
    return g;
  };
  const parts = [makeStone(1.0, 1.15, 0.72, 0.96, 0, 0.36, 0, 1.2)];
  if (isCluster) {
    parts.push(makeStone(0.58, 1.08, 0.65, 0.92, 0.85, 0.18, 0.42, 4.7));
    parts.push(makeStone(0.46, 1.12, 0.58, 0.95, -0.78, 0.16, -0.34, 8.3));
  }
  const merged = mergeGeometries(parts);
  return bakeVerticalAO(merged, -0.1, 1.1, 0.38, 1.08, 0.08);
}

/**
 * Builds a skyscraper unit box with flat roof UVs (so window textures never paint onto roofs)
 * and baked base-to-crown vertical AO gradient!
 */
function buildUnitFacadeBoxGeo(tileX = 2.0, tileY = 2.5, withSetback = false) {
  const mkBox = (w, h, d, y0, tx, ty) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(0, y0 + h * 0.5, 0);
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(norm.getY(i)) > 0.5) {
        uv.setXY(i, 0.02, 0.02);
      } else {
        uv.setXY(i, uv.getX(i) * tx, uv.getY(i) * ty);
      }
    }
    uv.needsUpdate = true;
    return g;
  };
  const parts = [mkBox(1, withSetback ? 0.78 : 1.0, 1, 0, tileX, tileY * (withSetback ? 0.78 : 1.0))];
  if (withSetback) {
    parts.push(mkBox(0.72, 0.22, 0.72, 0.78, tileX * 0.75, tileY * 0.24));
  }
  const merged = mergeGeometries(parts);
  return bakeVerticalAO(merged, 0, 1.0, 0.56, 1.06, 0.0);
}

/**
 * Biome color palettes used by shared instanced prop materials so Sunset, Day, Desert & Snow
 * seamlessly tint trees, grass, shrubs, and rocks with zero material rebuilds!
 */
export const PROP_BIOMES = {
  sunset: {
    palmLeaf: 0x3b7646,
    pineLeaf: 0x265c3b,
    parkLeaf: 0x397843,
    shrub: 0x316c3e,
    grass: 0x52823a,
    rock: 0x736978,
    trunk: 0x5c4028
  },
  day: {
    palmLeaf: 0x347d42,
    pineLeaf: 0x215c36,
    parkLeaf: 0x367d42,
    shrub: 0x2f703c,
    grass: 0x528e3a,
    rock: 0x7d8690,
    trunk: 0x5e422a
  },
  desert: {
    palmLeaf: 0x57783e,
    pineLeaf: 0x516e3f,
    parkLeaf: 0x6b8242,
    shrub: 0x7a783e,
    grass: 0xa48848,
    rock: 0xaa6f4a,
    trunk: 0x6e5034
  },
  snow: {
    palmLeaf: 0x456b66,
    pineLeaf: 0x2e5754,
    parkLeaf: 0x537873,
    shrub: 0x60827c,
    grass: 0xb6ccd8,
    rock: 0x8698aa,
    trunk: 0x544439
  }
};

let sharedKit = null;

/**
 * Creates (or returns cached) upgraded GPU instancing geometry & PBR material kit.
 * Uses vertex-baked AO + shared 128x128 PBR normal/roughness maps + soft contact shadows!
 */
export function getInstancedPropKit() {
  if (sharedKit) return sharedKit;
  const pbr = getPBRKit();

  // --- Shared High-Detail & Low-LOD Geometries ---
  const palmTrunkGeo = new THREE.CylinderGeometry(0.11, 0.28, 1, 8, 3);
  palmTrunkGeo.translate(0, 0.5, 0);
  // Subtle organic curve along palm trunk height
  {
    const pp = palmTrunkGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i);
      pp.setX(i, pp.getX(i) + Math.sin(y * Math.PI * 0.65) * 0.14);
    }
    palmTrunkGeo.computeVertexNormals();
  }
  const palmTrunkLowGeo = new THREE.CylinderGeometry(0.12, 0.25, 1, 5);
  palmTrunkLowGeo.translate(0, 0.5, 0);

  const palmCrownHiGeo = mergeGeometries([
    ...Array.from({ length: 6 }, (_, i) =>
      buildSinglePalmFrond(3.25, 5, (i / 6) * Math.PI * 2, 0.10, 1.0)
    ),
    ...Array.from({ length: 4 }, (_, i) =>
      buildSinglePalmFrond(2.55, 4, (i / 4) * Math.PI * 2 + 0.42, -0.32, 0.92)
    )
  ]);
  const palmCrownLoGeo = mergeGeometries(
    Array.from({ length: 5 }, (_, i) =>
      buildSinglePalmFrond(2.9, 2, (i / 5) * Math.PI * 2, -0.04, 0.95)
    )
  );

  // Sculpted flared conifer trunk + 4 fluted drooping pine branch tiers (High LOD)
  const pineTrunkGeo = mergeGeometries([
    (() => { const g = new THREE.CylinderGeometry(0.14, 0.34, 2.8, 7); g.translate(0, 1.4, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.32, 0.48, 0.6, 6); g.translate(0, 0.28, 0); return g; })()
  ]);
  const pineCanopyHiGeo = bakeVerticalAO(mergeGeometries([
    buildFlutedPineTier(2.55, 2.6, 1.4, 12, 0.24, 0.0),
    buildFlutedPineTier(2.10, 2.5, 2.85, 12, 0.22, 1.1),
    buildFlutedPineTier(1.62, 2.3, 4.25, 10, 0.18, 2.3),
    buildFlutedPineTier(1.05, 2.1, 5.55, 8,  0.14, 3.6)
  ]), 1.2, 7.6, 0.40, 1.10, 0.14);
  const pineCanopyLoGeo = bakeVerticalAO(mergeGeometries([
    buildFlutedPineTier(2.25, 3.4, 1.7, 7, 0.14, 0.0),
    buildFlutedPineTier(1.45, 3.2, 3.8, 6, 0.12, 1.5)
  ]), 1.5, 7.0, 0.45, 1.06, 0.08);

  // Sculpted flared broadleaf trunk with branching upper forks + 7-lobe organic canopy!
  const parkTrunkGeo = mergeGeometries([
    (() => { const g = new THREE.CylinderGeometry(0.19, 0.42, 3.4, 7); g.translate(0, 1.7, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.11, 0.18, 1.5, 5); g.rotateZ(0.55); g.translate(-0.42, 3.2, 0.1); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.10, 0.17, 1.4, 5); g.rotateZ(-0.50); g.rotateX(0.25); g.translate(0.38, 3.25, -0.15); return g; })()
  ]);
  const parkCanopyHiGeo = bakeVerticalAO(mergeGeometries([
    buildOrganicLobe(1.75, 1.15, 0.92, 1.08,  0.00, 4.65,  0.00, 1.1),
    buildOrganicLobe(1.30, 1.08, 0.88, 1.04,  1.15, 4.10,  0.65, 2.3),
    buildOrganicLobe(1.22, 1.04, 0.86, 1.06, -1.08, 4.18, -0.58, 3.7),
    buildOrganicLobe(1.14, 1.06, 0.84, 1.00, -0.55, 4.25,  1.05, 5.2),
    buildOrganicLobe(1.08, 1.00, 0.86, 1.05,  0.68, 4.32, -0.95, 6.4),
    buildOrganicLobe(1.18, 1.05, 0.85, 1.02,  0.15, 5.60,  0.12, 7.8),
    buildOrganicLobe(0.95, 1.02, 0.82, 0.98, -0.58, 5.15, -0.35, 9.1)
  ]), 3.0, 6.6, 0.38, 1.12, 0.12);
  const parkCanopyLoGeo = bakeVerticalAO(mergeGeometries([
    buildOrganicLobe(1.95, 1.15, 0.92, 1.10, 0, 4.45, 0, 1.1),
    buildOrganicLobe(1.20, 1.05, 0.85, 1.02, 0.8, 4.1, 0.5, 2.7)
  ]), 2.8, 6.3, 0.44, 1.08, 0.08);

  const grassTuftHiGeo = buildGrassTuftGeo(4, 0.84, 0.52);
  const grassTuftLoGeo = buildGrassTuftGeo(2, 0.74, 0.46);

  // Layered multi-cluster botanical shrubs with baked ground contact AO!
  const shrubHiGeo = bakeVerticalAO(mergeGeometries([
    buildOrganicLobe(0.76, 1.28, 0.68, 1.12,  0.00, 0.38,  0.00, 1.5),
    buildOrganicLobe(0.56, 1.15, 0.66, 1.05,  0.62, 0.28,  0.30, 3.2),
    buildOrganicLobe(0.50, 1.08, 0.62, 1.02, -0.58, 0.26, -0.22, 5.4),
    buildOrganicLobe(0.44, 1.02, 0.64, 0.98,  0.12, 0.58, -0.14, 7.1)
  ]), -0.05, 1.05, 0.34, 1.10, 0.10);
  const shrubLoGeo = bakeVerticalAO(buildOrganicLobe(0.88, 1.26, 0.68, 1.15, 0, 0.38, 0, 2.1), -0.05, 1.05, 0.38, 1.06, 0.06);

  const rockHiGeo = buildRockGeo(true);
  const rockLoGeo = buildRockGeo(false);

  // Merged streetlight pole + overhanging curved arm + luminaire bracket
  const lampPoleGeo = mergeGeometries([
    (() => { const g = new THREE.CylinderGeometry(0.10, 0.16, 7.6, 8); g.translate(0, 3.8, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.22, 0.26, 0.38, 8); g.translate(0, 0.19, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(2.6, 0.12, 0.14); g.translate(1.25, 7.55, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.88, 0.16, 0.38); g.translate(2.25, 7.48, 0); return g; })()
  ]);
  const lampBulbGeo = new THREE.BoxGeometry(0.72, 0.09, 0.26);

  const delineatorPostGeo = new THREE.BoxGeometry(0.10, 0.85, 0.06);
  const delineatorTipGeo = new THREE.BoxGeometry(0.12, 0.18, 0.08);
  const reflectorGeo = new THREE.BoxGeometry(0.12, 0.04, 0.24);
  const coneBodyGeo = new THREE.ConeGeometry(0.22, 0.62, 8);
  coneBodyGeo.translate(0, 0.31, 0);
  const coneBandGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.12, 8);
  coneBandGeo.translate(0, 0.34, 0);

  const bollardPostGeo = new THREE.CylinderGeometry(0.12, 0.14, 1.08, 8);
  bollardPostGeo.translate(0, 0.54, 0);
  const bollardCapGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.16, 8);
  bollardCapGeo.translate(0, 1.13, 0);

  // Stepped setback architectural background towers + parapet cap
  const buildingHiGeo = buildUnitFacadeBoxGeo(2.0, 2.8, true);
  const buildingLoGeo = buildUnitFacadeBoxGeo(1.0, 1.0, false);
  const roofCapGeo = mergeGeometries([
    (() => { const g = new THREE.BoxGeometry(0.76, 0.032, 0.76); g.translate(0, 1.002, 0); return g; })(),
    (() => { const g = new THREE.BoxGeometry(0.22, 0.06, 0.22); g.translate(-0.12, 1.03, 0); return g; })()
  ]);
  const roofCapLoGeo = new THREE.BoxGeometry(1.04, 0.028, 1.04);
  roofCapLoGeo.translate(0, 1.002, 0);

  // Shared flat soft Gaussian contact shadow quad (1x1 centered at origin, lies on XZ)
  const contactShadowGeo = new THREE.PlaneGeometry(1, 1);
  contactShadowGeo.rotateX(-Math.PI / 2);

  // --- Shared Instanced PBR Materials ---
  const trunkMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.trunk,
    normalMap: pbr.barkNormalMap,
    normalScale: new THREE.Vector2(0.68, 0.68),
    roughness: 0.94
  });
  const palmLeafMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.palmLeaf,
    vertexColors: true,
    roughness: 0.76,
    side: THREE.DoubleSide
  });
  const pineLeafMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.pineLeaf,
    vertexColors: true,
    roughness: 0.84
  });
  const parkLeafMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.parkLeaf,
    vertexColors: true,
    roughness: 0.82
  });
  const shrubMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.shrub,
    vertexColors: true,
    roughness: 0.85
  });
  const grassMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.grass,
    vertexColors: true,
    roughness: 0.86,
    side: THREE.DoubleSide
  });
  const rockMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.rock,
    vertexColors: true,
    normalMap: pbr.rockNormalMap,
    normalScale: new THREE.Vector2(0.88, 0.88),
    roughness: 0.92,
    flatShading: true
  });
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x3b4454,
    normalMap: pbr.brushedNormalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: pbr.brushedRoughMap,
    metalness: 0.86,
    roughness: 0.34,
    envMapIntensity: 1.45
  });
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe8ba });
  const delineatorTipMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
  const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xffd066 });
  const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a18, roughness: 0.65 });
  const coneBandMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const bollardCapMat = new THREE.MeshBasicMaterial({ color: 0xffd584 });
  const roofCapMat = new THREE.MeshStandardMaterial({
    color: 0x262c36,
    roughness: 0.88,
    metalness: 0.16
  });
  const contactShadowTex = createSoftContactShadowTexture();
  const contactShadowMat = new THREE.MeshBasicMaterial({
    map: contactShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });

  sharedKit = {
    contactShadowTex,
    geo: {
      palmTrunkGeo,
      palmTrunkLowGeo,
      palmCrownHiGeo,
      palmCrownLoGeo,
      pineTrunkGeo,
      pineCanopyHiGeo,
      pineCanopyLoGeo,
      parkTrunkGeo,
      parkCanopyHiGeo,
      parkCanopyLoGeo,
      grassTuftHiGeo,
      grassTuftLoGeo,
      shrubHiGeo,
      shrubLoGeo,
      rockHiGeo,
      rockLoGeo,
      lampPoleGeo,
      lampBulbGeo,
      delineatorPostGeo,
      delineatorTipGeo,
      reflectorGeo,
      coneBodyGeo,
      coneBandGeo,
      bollardPostGeo,
      bollardCapGeo,
      buildingHiGeo,
      buildingLoGeo,
      roofCapGeo,
      roofCapLoGeo,
      contactShadowGeo
    },
    mat: {
      trunkMat,
      palmLeafMat,
      pineLeafMat,
      parkLeafMat,
      shrubMat,
      grassMat,
      rockMat,
      poleMat,
      bulbMat,
      delineatorTipMat,
      reflectorMat,
      coneMat,
      coneBandMat,
      bollardCapMat,
      roofCapMat,
      contactShadowMat
    },
    setEnvironment(envId = 'sunset') {
      const p = PROP_BIOMES[envId] || PROP_BIOMES.sunset;
      trunkMat.color.setHex(p.trunk);
      palmLeafMat.color.setHex(p.palmLeaf);
      pineLeafMat.color.setHex(p.pineLeaf);
      parkLeafMat.color.setHex(p.parkLeaf);
      shrubMat.color.setHex(p.shrub);
      grassMat.color.setHex(p.grass);
      rockMat.color.setHex(p.rock);
      contactShadowMat.opacity = envId === 'sunset' ? 0.62 : 0.74;
    },
    setQuality(quality = 'medium') {
      const isPotato = quality === 'potato';
      trunkMat.normalScale.set(isPotato ? 0 : 0.68, isPotato ? 0 : 0.68);
      rockMat.normalScale.set(isPotato ? 0 : 0.88, isPotato ? 0 : 0.88);
      poleMat.normalScale.set(isPotato ? 0 : 0.28, isPotato ? 0 : 0.28);
    }
  };
  return sharedKit;
}

/**
 * Helper to create a properly configured InstancedMesh with optional per-instance colors.
 * Always computes bounding sphere for accurate GPU frustum culling!
 */
export function buildInstancedMesh(geo, mat, items, options = {}) {
  const count = items.length;
  if (count === 0) return null;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.castShadow = Boolean(options.castShadow);
  mesh.receiveShadow = Boolean(options.receiveShadow);
  mesh.frustumCulled = options.frustumCulled !== false;

  const hasColor = Boolean(items[0].color);
  for (let i = 0; i < count; i++) {
    mesh.setMatrixAt(i, items[i].matrix);
    if (hasColor && items[i].color) {
      mesh.setColorAt(i, items[i].color);
    }
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/**
 * Returns a deterministic white/grey tint Color for subtle per-instance brightness/hue variety
 * while keeping biome tinting cleanly controlled by the shared material.color.
 */
export function makeTint(rng, lumMin = 0.80, lumMax = 1.14, warmJitter = 0.06) {
  const base = lumMin + rng() * (lumMax - lumMin);
  const r = Math.min(1.22, Math.max(0.55, base + (rng() - 0.5) * warmJitter));
  const g = Math.min(1.22, Math.max(0.55, base + (rng() - 0.5) * (warmJitter * 0.8)));
  const b = Math.min(1.22, Math.max(0.55, base + (rng() - 0.5) * warmJitter));
  return new THREE.Color(r, g, b);
}

/**
 * Spatial chunked GPU instancing manager with zero-GC per-frame distance culling,
 * High/Low LOD mesh swapping, synchronized shuffle groups, and quality-tier density scaling.
 */
export class ChunkedInstancedManager {
  constructor(parentGroup, chunkSize = 110) {
    this.root = new THREE.Group();
    parentGroup.add(this.root);
    this.chunkSize = chunkSize;
    this.layers = new Map();
    this.chunks = [];
    this._chunkIndex = new Map();
    this.lastQuality = 'medium';
  }

  registerLayer(name, cfg) {
    this.layers.set(name, {
      name,
      geoHi: cfg.geoHi,
      geoLo: cfg.geoLo || null,
      mat: cfg.mat,
      category: cfg.category || 'prop',
      shuffleGroup: cfg.shuffleGroup || name,
      lodDist: cfg.lodDist ?? 130,
      maxDist: cfg.maxDist ?? 300,
      castShadow: Boolean(cfg.castShadow),
      receiveShadow: Boolean(cfg.receiveShadow)
    });
  }

  _getOrCreateChunk(wx, wz) {
    const gx = Math.floor(wx / this.chunkSize);
    const gz = Math.floor(wz / this.chunkSize);
    const key = `${gx},${gz}`;
    let ch = this._chunkIndex.get(key);
    if (!ch) {
      ch = {
        key,
        cx: (gx + 0.5) * this.chunkSize,
        cz: (gz + 0.5) * this.chunkSize,
        buckets: new Map(),
        builtLayers: []
      };
      this._chunkIndex.set(key, ch);
      this.chunks.push(ch);
    }
    return ch;
  }

  addInstance(layerName, wx, wz, matrix, color = null) {
    const ch = this._getOrCreateChunk(wx, wz);
    let arr = ch.buckets.get(layerName);
    if (!arr) {
      arr = [];
      ch.buckets.set(layerName, arr);
    }
    arr.push({ matrix, color });
  }

  build(seed = 9001) {
    const hashStr = (str) => {
      let h = seed >>> 0;
      for (let i = 0; i < str.length; i++) {
        h = Math.imul(h ^ str.charCodeAt(i), 16777619) >>> 0;
      }
      return h;
    };

    for (const ch of this.chunks) {
      const groupPerms = new Map();
      for (const [layerName, items] of ch.buckets.entries()) {
        const cfg = this.layers.get(layerName);
        if (!cfg || items.length === 0) continue;

        const permKey = `${ch.key}|${cfg.shuffleGroup}|${items.length}`;
        let perm = groupPerms.get(permKey);
        if (!perm) {
          perm = new Array(items.length);
          for (let i = 0; i < items.length; i++) perm[i] = i;
          const rng = createRng(hashStr(permKey));
          for (let i = perm.length - 1; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1));
            const tmp = perm[i];
            perm[i] = perm[j];
            perm[j] = tmp;
          }
          groupPerms.set(permKey, perm);
        }

        const shuffled = new Array(items.length);
        for (let i = 0; i < items.length; i++) {
          shuffled[i] = items[perm[i]];
        }

        const hiMesh = buildInstancedMesh(cfg.geoHi, cfg.mat, shuffled, {
          castShadow: cfg.castShadow,
          receiveShadow: cfg.receiveShadow
        });
        if (hiMesh) this.root.add(hiMesh);

        let loMesh = null;
        if (cfg.geoLo) {
          loMesh = buildInstancedMesh(cfg.geoLo, cfg.mat, shuffled, {
            castShadow: false,
            receiveShadow: cfg.receiveShadow
          });
          if (loMesh) {
            loMesh.visible = false;
            this.root.add(loMesh);
          }
        }

        ch.builtLayers.push({
          cfg,
          baseCount: shuffled.length,
          hiMesh,
          loMesh
        });
      }
      ch.buckets.clear();
    }
  }

  update(px, pz, quality = 'medium') {
    const q = INSTANCING_QUALITY[quality] || INSTANCING_QUALITY.medium;
    this.lastQuality = quality;
    const halfChunk = this.chunkSize * 0.65;

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const dist = Math.hypot(dx, dz);

      const bl = ch.builtLayers;
      for (let j = 0; j < bl.length; j++) {
        const entry = bl[j];
        const cfg = entry.cfg;

        if (cfg.category === 'grass' && !q.grassEnabled) {
          if (entry.hiMesh) entry.hiMesh.visible = false;
          if (entry.loMesh) entry.loMesh.visible = false;
          continue;
        }

        const maxD = cfg.maxDist * q.distMult + halfChunk;
        if (dist > maxD) {
          if (entry.hiMesh) entry.hiMesh.visible = false;
          if (entry.loMesh) entry.loMesh.visible = false;
          continue;
        }

        let dens = q.density;
        if (cfg.category === 'rock') dens = q.rockDensity;
        else if (cfg.category === 'prop') dens = q.propDensity;
        else if (cfg.category === 'building') dens = q.buildingDensity;

        const targetCount = Math.max(dens > 0 ? 1 : 0, Math.floor(entry.baseCount * dens));
        const lodD = cfg.lodDist * q.lodMult + halfChunk * 0.5;
        const useHigh = !entry.loMesh || dist <= lodD;

        if (entry.hiMesh) {
          entry.hiMesh.visible = useHigh && targetCount > 0;
          if (entry.hiMesh.count !== targetCount) entry.hiMesh.count = targetCount;
        }
        if (entry.loMesh) {
          entry.loMesh.visible = !useHigh && targetCount > 0;
          if (entry.loMesh.count !== targetCount) entry.loMesh.count = targetCount;
        }
      }
    }
  }
}
