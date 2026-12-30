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
    : [0.30, 0.66, 0.78, 0.68, 0.44, 0.16];

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const z = t * len;
    const y = Math.sin(t * Math.PI * 0.85) * 0.72 - t * t * 1.42;
    const hw = widths[s];
    const vDip = hw * 0.28;
    pos.push(-hw, y - vDip, z);
    pos.push(0, y + 0.08, z);
    pos.push(hw, y - vDip, z);
    uv.push(0, t, 0.5, t, 1, t);

    const shade = 0.60 + t * 0.46;
    col.push(shade * 0.94, shade, shade * 0.88);
    col.push(Math.min(1.12, shade * 1.08), Math.min(1.12, shade * 1.08), shade * 0.94);
    col.push(shade * 0.94, shade, shade * 0.88);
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
 * Generates a 256x256 alpha-cutout pinnate palm frond CanvasTexture (feathered leaflets, stem at bottom v=0).
 */
function createPalmFrondTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);

  const cx = s * 0.5;
  // Central woody rachis stem rising from bottom (v=0) to tip (v=1)
  ctx.strokeStyle = '#9aa878';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx, s);
  ctx.lineTo(cx, 10);
  ctx.stroke();

  // 26 pairs of slender feathered pinnate leaflets radiating outward & sweeping toward tip
  const pairs = 26;
  for (let i = 0; i < pairs; i++) {
    const t = 0.05 + (i / pairs) * 0.91;
    const py = s * (1 - t);
    const span = Math.sin(t * Math.PI) * (s * 0.44) + 8;
    const tone = Math.round(145 + t * 75 + (i % 2) * 14);
    for (const side of [-1, 1]) {
      ctx.fillStyle = `rgb(${Math.round(tone * 0.80)}, ${Math.min(248, tone)}, ${Math.round(tone * 0.68)})`;
      ctx.beginPath();
      ctx.moveTo(cx, py + 3);
      ctx.quadraticCurveTo(cx + side * span * 0.55, py - 12 - t * 6, cx + side * span, py - 4 - t * 14);
      ctx.quadraticCurveTo(cx + side * span * 0.50, py - 2 - t * 4, cx, py - 2);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a 256x256 alpha-cutout broadleaf twig & serrated leaf-cluster CanvasTexture.
 * Kept bright neutral-green so biome tints + baked vertex AO shade inner/outer canopy naturally!
 */
function createBroadleafClusterTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const rng = createRng(9123);

  // Subtle branching twig skeleton inside cluster
  ctx.strokeStyle = '#6c5a44';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  const branches = [
    [128, 242, 128, 72],
    [128, 200, 58, 128],
    [128, 195, 198, 124],
    [128, 148, 72, 68],
    [128, 146, 184, 70]
  ];
  for (const [x1, y1, x2, y2] of branches) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo((x1 + x2) * 0.5 + (rng() - 0.5) * 18, (y1 + y2) * 0.5, x2, y2);
    ctx.stroke();
  }

  // Draw 64 overlapping sculpted leaves (darker inner core -> sunlit outer rim)
  const leaves = [];
  for (let i = 0; i < 64; i++) {
    const ang = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.68) * 96;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 124 + Math.sin(ang) * rad * 0.94;
    if (lx < 16 || lx > s - 16 || ly < 16 || ly > s - 16) continue;
    leaves.push({
      x: lx,
      y: ly,
      rot: Math.atan2(ly - 180, lx - 128) + (rng() - 0.5) * 0.9,
      len: 28 + rng() * 24,
      wid: 14 + rng() * 11,
      dist: rad / 96,
      r: rng()
    });
  }
  leaves.sort((a, b) => a.dist - b.dist);

  for (const lf of leaves) {
    const shade = 112 + lf.dist * 108 + (lf.r - 0.5) * 28;
    const cr = Math.min(244, Math.max(76, Math.round(shade * 0.84)));
    const cg = Math.min(252, Math.max(92, Math.round(shade * 1.04)));
    const cb = Math.min(220, Math.max(66, Math.round(shade * 0.72)));

    ctx.save();
    ctx.translate(lf.x, lf.y);
    ctx.rotate(lf.rot);
    ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
    ctx.beginPath();
    ctx.moveTo(-lf.len * 0.35, 0);
    ctx.quadraticCurveTo(0, -lf.wid, lf.len * 0.65, 0);
    ctx.quadraticCurveTo(0, lf.wid, -lf.len * 0.35, 0);
    ctx.closePath();
    ctx.fill();
    // Crisp central leaf vein highlight
    ctx.strokeStyle = `rgba(${Math.min(255, cr + 38)},${Math.min(255, cg + 38)},${Math.min(255, cb + 24)},0.48)`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-lf.len * 0.28, 0);
    ctx.lineTo(lf.len * 0.52, 0);
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a 256x256 alpha-cutout feathery conifer pine-needle bough CanvasTexture
 * (stem at bottom v=0, feathery side twigs flaring & tapering toward tip v=1).
 */
function createPineBoughTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, s, s);
  const rng = createRng(4821);

  const cx = s * 0.5;
  ctx.strokeStyle = '#684e38';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, s - 4);
  ctx.lineTo(cx, 16);
  ctx.stroke();

  // 11 pairs of dense angled side branchlets populated with lush overlapping pine needles
  const rows = 11;
  for (let i = 0; i < rows; i++) {
    const t = 0.06 + (i / rows) * 0.86;
    const by = s * (1 - t);
    const span = (1 - t * 0.62) * (s * 0.48) + 16;
    for (const side of [-1, 1]) {
      const tx = cx + side * span;
      const ty = by - 28 - (1 - t) * 16;
      ctx.strokeStyle = '#624832';
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(cx, by);
      ctx.lineTo(tx, ty);
      ctx.stroke();

      // Fan dense feathery needles along each branchlet
      const needles = 18;
      for (let n = 0; n <= needles; n++) {
        const u = n / needles;
        const nx = cx + (tx - cx) * u;
        const ny = by + (ty - by) * u;
        const nLen = (18 + rng() * 18) * (1 - u * 0.24);
        const shade = 118 + u * 62 + t * 56 + (rng() - 0.5) * 26;
        const cr = Math.min(242, Math.max(76, Math.round(shade * 0.82)));
        const cg = Math.min(252, Math.max(100, Math.round(shade * 1.06)));
        const cb = Math.min(224, Math.max(74, Math.round(shade * 0.78)));
        ctx.strokeStyle = `rgb(${cr},${cg},${cb})`;
        ctx.lineWidth = 5.4;
        for (const spread of [-1, 1]) {
          const ang = Math.atan2(ty - by, tx - cx) + spread * (0.46 + rng() * 0.30);
          ctx.beginPath();
          ctx.moveTo(nx, ny);
          ctx.lineTo(nx + Math.cos(ang) * nLen, ny + Math.sin(ang) * nLen);
          ctx.stroke();
        }
      }
    }
  }
  // Tip needle burst
  for (let k = 0; k < 11; k++) {
    const ang = -Math.PI * 0.5 + (k - 5) * 0.20;
    ctx.strokeStyle = '#c8e4a6';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(cx, 22);
    ctx.lineTo(cx + Math.cos(ang) * 28, 22 + Math.sin(ang) * 24);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Builds a single gently curved, cupped foliage cluster card (low-poly 8 tris)
 * positioned and oriented around a branch tip for airy, natural 3D volume from ALL angles.
 */
function buildFoliageCardGeo(w, h, ox, oy, oz, yaw, pitch, roll = 0, arch = 0.22, aoBase = 0.65, aoTip = 1.08) {
  const g = new THREE.PlaneGeometry(w, h, 2, 2);
  g.translate(0, h * 0.5, 0); // pivot at stem bottom (v=0)
  const p = g.attributes.position;
  const cols = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const t = Math.max(0, Math.min(1, y / h));
    const xN = x / (w * 0.5);
    // Gentle V-cup + natural arch droop so cards never look like flat paper sheets!
    const z = (t * t * arch - xN * xN * 0.14) * w;
    p.setXYZ(i, x, y, z);

    const s = aoBase + (aoTip - aoBase) * t;
    cols[i * 3]     = Math.min(1.14, s * (0.95 + t * 0.08));
    cols[i * 3 + 1] = Math.min(1.14, s * (0.98 + t * 0.05));
    cols[i * 3 + 2] = Math.min(1.14, s * (1.02 - t * 0.06));
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  if (roll !== 0) g.rotateZ(roll);
  if (pitch !== 0) g.rotateX(pitch);
  if (yaw !== 0) g.rotateY(yaw);
  g.translate(ox, oy, oz);
  g.computeVertexNormals();
  return g;
}

/**
 * Helper building a tapered curved wooden trunk/branch segment from point A to point B.
 */
function buildBranchSegment(p0, p1, rBot, rTop, segs = 6, bow = 0.0) {
  const dir = new THREE.Vector3().subVectors(p1, p0);
  const len = dir.length();
  const g = new THREE.CylinderGeometry(rTop, rBot, len, segs, bow !== 0 ? 3 : 1);
  if (bow !== 0) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const t = pos.getY(i) / len + 0.5;
      pos.setX(i, pos.getX(i) + Math.sin(t * Math.PI) * bow);
    }
  }
  g.translate(0, len * 0.5, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.applyQuaternion(q);
  g.translate(p0.x, p0.y, p0.z);
  g.computeVertexNormals();
  return g;
}

/**
 * Builds an organic multi-lobe rounded foliage cluster (used for shrubs).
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
    palmLeaf: 0x74a86e,
    pineLeaf: 0x6ca46e,
    parkLeaf: 0x78ad6e,
    shrub: 0x316c3e,
    grass: 0x52823a,
    rock: 0x736978,
    trunk: 0x6a4b32
  },
  day: {
    palmLeaf: 0x6fb06a,
    pineLeaf: 0x68a86c,
    parkLeaf: 0x74b56c,
    shrub: 0x2f703c,
    grass: 0x528e3a,
    rock: 0x7d8690,
    trunk: 0x6e4e34
  },
  desert: {
    palmLeaf: 0x90aa68,
    pineLeaf: 0x829c64,
    parkLeaf: 0x9cb06c,
    shrub: 0x7a783e,
    grass: 0xa48848,
    rock: 0xaa6f4a,
    trunk: 0x7a5a3c
  },
  snow: {
    palmLeaf: 0x80a6a0,
    pineLeaf: 0x68928e,
    parkLeaf: 0x8eb2ac,
    shrub: 0x60827c,
    grass: 0xb6ccd8,
    rock: 0x8698aa,
    trunk: 0x5e4d40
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
    ...Array.from({ length: 7 }, (_, i) =>
      buildSinglePalmFrond(3.45, 5, (i / 7) * Math.PI * 2, 0.14, 1.0)
    ),
    ...Array.from({ length: 5 }, (_, i) =>
      buildSinglePalmFrond(2.75, 4, (i / 5) * Math.PI * 2 + 0.36, -0.34, 0.94)
    )
  ]);
  const palmCrownLoGeo = mergeGeometries(
    Array.from({ length: 6 }, (_, i) =>
      buildSinglePalmFrond(3.15, 2, (i / 6) * Math.PI * 2, -0.02, 0.96)
    )
  );

  // --- Conifer / Pine Tree: tall flared curved trunk + lower branch stubs + 7 staggered drooping bough whorls ---
  const pineRng = createRng(7331);
  const pineTrunkParts = [
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.08, 3.6, -0.04), 0.34, 0.19, 7, 0.08),
    buildBranchSegment(new THREE.Vector3(0.08, 3.5, -0.04), new THREE.Vector3(0.02, 7.1, 0.02), 0.19, 0.05, 6, -0.06),
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.65, 0), 0.50, 0.32, 6, 0.0)
  ];
  // Lower exposed dead/supporting branch stubs beneath the foliage whorls
  for (let s = 0; s < 5; s++) {
    const ang = (s / 5) * Math.PI * 2 + 0.4;
    const y0 = 1.45 + s * 0.42;
    const p0 = new THREE.Vector3(0.04, y0, 0);
    const p1 = new THREE.Vector3(Math.cos(ang) * (0.95 - s * 0.08), y0 - 0.18, Math.sin(ang) * (0.95 - s * 0.08));
    pineTrunkParts.push(buildBranchSegment(p0, p1, 0.075, 0.024, 5));
  }
  const pineTrunkGeo = mergeGeometries(pineTrunkParts);

  const pineCardsHi = [];
  const pineWhorls = [
    { y: 1.85, count: 7, w: 2.35, h: 2.65, pitch: 1.38, rOff: 0.14 },
    { y: 2.75, count: 6, w: 2.15, h: 2.40, pitch: 1.32, rOff: 0.12 },
    { y: 3.65, count: 6, w: 1.88, h: 2.15, pitch: 1.24, rOff: 0.10 },
    { y: 4.50, count: 5, w: 1.62, h: 1.92, pitch: 1.15, rOff: 0.08 },
    { y: 5.30, count: 5, w: 1.32, h: 1.65, pitch: 1.02, rOff: 0.06 },
    { y: 6.05, count: 4, w: 1.02, h: 1.38, pitch: 0.85, rOff: 0.04 },
    { y: 6.65, count: 3, w: 0.78, h: 1.18, pitch: 0.46, rOff: 0.02 }
  ];
  for (let wi = 0; wi < pineWhorls.length; wi++) {
    const wh = pineWhorls[wi];
    const aoT = 0.56 + (wi / pineWhorls.length) * 0.36;
    for (let k = 0; k < wh.count; k++) {
      const yaw = (k / wh.count) * Math.PI * 2 + wi * 0.58 + (pineRng() - 0.5) * 0.24;
      const ox = Math.sin(yaw) * wh.rOff;
      const oz = Math.cos(yaw) * wh.rOff;
      pineCardsHi.push(
        buildFoliageCardGeo(
          wh.w * (0.90 + pineRng() * 0.22),
          wh.h * (0.90 + pineRng() * 0.22),
          ox, wh.y + (pineRng() - 0.5) * 0.18, oz,
          yaw, wh.pitch + (pineRng() - 0.5) * 0.14, (pineRng() - 0.5) * 0.14,
          0.32, aoT, Math.min(1.12, aoT + 0.32)
        )
      );
    }
  }
  // Vertical crossed apex leader tuft so top never looks bald
  for (let k = 0; k < 2; k++) {
    pineCardsHi.push(buildFoliageCardGeo(0.76, 1.35, 0, 6.75, 0, k * Math.PI * 0.5, 0.04, 0, 0.08, 0.88, 1.12));
  }
  const pineCanopyHiGeo = mergeGeometries(pineCardsHi);

  const pineCardsLo = [];
  for (const wh of [
    { y: 2.0, count: 4, w: 2.55, h: 2.9, pitch: 1.32 },
    { y: 3.9, count: 4, w: 1.95, h: 2.35, pitch: 1.18 },
    { y: 5.5, count: 3, w: 1.35, h: 1.85, pitch: 0.90 }
  ]) {
    for (let k = 0; k < wh.count; k++) {
      pineCardsLo.push(buildFoliageCardGeo(wh.w, wh.h, 0, wh.y, 0, (k / wh.count) * Math.PI * 2 + wh.y, wh.pitch, 0, 0.25, 0.62, 1.04));
    }
  }
  pineCardsLo.push(buildFoliageCardGeo(1.0, 1.6, 0, 6.1, 0, 0.3, 0.08, 0, 0.08, 0.85, 1.08));
  const pineCanopyLoGeo = mergeGeometries(pineCardsLo);

  // --- Broadleaf Park / Oak Tree: curved branching hardwood trunk + 5 main boughs + sub-twigs + 40 leafy cluster cards ---
  const parkRng = createRng(6247);
  const parkBranches = [
    { tip: new THREE.Vector3( 1.55, 4.55,  0.65), r: 0.14 },
    { tip: new THREE.Vector3(-1.42, 4.70, -0.58), r: 0.14 },
    { tip: new THREE.Vector3(-0.68, 4.60,  1.42), r: 0.13 },
    { tip: new THREE.Vector3( 0.82, 4.95, -1.28), r: 0.13 },
    { tip: new THREE.Vector3( 0.10, 5.85,  0.14), r: 0.12 }
  ];
  const parkTrunkParts = [
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.62, 0), 0.56, 0.36, 7),
    buildBranchSegment(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(-0.08, 2.25, 0.06), 0.36, 0.24, 7, 0.12),
    buildBranchSegment(new THREE.Vector3(-0.08, 2.15, 0.06), new THREE.Vector3(0.02, 3.65, -0.02), 0.24, 0.17, 6, -0.08)
  ];
  for (const br of parkBranches) {
    const start = new THREE.Vector3(0, 2.65 + parkRng() * 0.55, 0);
    const mid = start.clone().lerp(br.tip, 0.52);
    parkTrunkParts.push(buildBranchSegment(start, br.tip, br.r, br.r * 0.42, 5, (parkRng() - 0.5) * 0.16));
    // Secondary fork branchlet shooting sideways/upward into canopy
    const forkTip = mid.clone().add(new THREE.Vector3((parkRng() - 0.5) * 1.15, 0.75 + parkRng() * 0.55, (parkRng() - 0.5) * 1.15));
    parkTrunkParts.push(buildBranchSegment(mid, forkTip, br.r * 0.58, 0.032, 4));
  }
  const parkTrunkGeo = mergeGeometries(parkTrunkParts);

  const parkCardsHi = [];
  const crownCenters = [
    ...parkBranches.map((b) => ({ c: b.tip, s: 1.0 })),
    { c: new THREE.Vector3( 0.75, 5.55,  0.85), s: 0.90 },
    { c: new THREE.Vector3(-0.85, 5.45, -0.78), s: 0.88 },
    { c: new THREE.Vector3( 0.00, 4.95,  0.00), s: 1.05 }
  ];
  for (let ci = 0; ci < crownCenters.length; ci++) {
    const cc = crownCenters[ci];
    const cardsHere = 5;
    for (let k = 0; k < cardsHere; k++) {
      const yaw = (k / cardsHere) * Math.PI * 2 + ci * 0.9 + (parkRng() - 0.5) * 0.45;
      const pitch = 0.25 + parkRng() * 0.88;
      const roll = (parkRng() - 0.5) * 0.65;
      const w = (1.85 + parkRng() * 0.82) * cc.s;
      const h = (1.75 + parkRng() * 0.78) * cc.s;
      const ox = cc.c.x + (parkRng() - 0.5) * 0.72;
      const oy = cc.c.y - 0.65 + (parkRng() - 0.5) * 0.55;
      const oz = cc.c.z + (parkRng() - 0.5) * 0.72;
      const aoB = Math.max(0.46, Math.min(0.86, 0.46 + (oy - 3.0) * 0.14));
      parkCardsHi.push(buildFoliageCardGeo(w, h, ox, oy, oz, yaw, pitch, roll, 0.24, aoB, Math.min(1.14, aoB + 0.34)));
    }
  }
  const parkCanopyHiGeo = mergeGeometries(parkCardsHi);

  const parkCardsLo = [];
  for (let k = 0; k < 12; k++) {
    const yaw = (k / 12) * Math.PI * 2 + parkRng() * 0.4;
    const pitch = 0.32 + (k % 3) * 0.34;
    const ox = Math.sin(yaw) * (k % 2 === 0 ? 0.55 : 0.15);
    const oz = Math.cos(yaw) * (k % 2 === 0 ? 0.55 : 0.15);
    const oy = 3.45 + (k % 3) * 0.65;
    parkCardsLo.push(buildFoliageCardGeo(2.8, 2.5, ox, oy, oz, yaw, pitch, (k % 2 ? 0.25 : -0.25), 0.22, 0.60, 1.06));
  }
  const parkCanopyLoGeo = mergeGeometries(parkCardsLo);

  // --- Variant B: Strong S-sweep coastal palm + fuller compact drooping crown ---
  const palmTrunkBGeo = new THREE.CylinderGeometry(0.10, 0.27, 1, 8, 5);
  palmTrunkBGeo.translate(0, 0.5, 0);
  {
    const pp = palmTrunkBGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const y = pp.getY(i);
      pp.setX(i, pp.getX(i) + Math.sin(y * Math.PI * 0.95) * 0.24 - y * 0.08);
      pp.setZ(i, pp.getZ(i) + Math.cos(y * Math.PI * 0.8) * 0.06 - 0.06);
    }
    palmTrunkBGeo.computeVertexNormals();
  }
  const palmCrownBHiGeo = mergeGeometries([
    ...Array.from({ length: 8 }, (_, i) =>
      buildSinglePalmFrond(2.85, 5, (i / 8) * Math.PI * 2 + 0.18, 0.28, 0.96)
    ),
    ...Array.from({ length: 6 }, (_, i) =>
      buildSinglePalmFrond(2.35, 4, (i / 6) * Math.PI * 2 + 0.52, -0.46, 0.88)
    )
  ]);

  // --- Variant B: Broad asymmetric coastal cedar pine ---
  const pineBRng = createRng(9127);
  const pineTrunkBParts = [
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(-0.14, 2.8, 0.08), 0.38, 0.21, 7, 0.12),
    buildBranchSegment(new THREE.Vector3(-0.14, 2.7, 0.08), new THREE.Vector3(0.08, 5.9, -0.06), 0.21, 0.06, 6, -0.10),
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.58, 0), 0.56, 0.36, 6, 0.0)
  ];
  for (let s = 0; s < 4; s++) {
    const ang = (s / 4) * Math.PI * 2 + 0.7;
    const y0 = 1.6 + s * 0.52;
    pineTrunkBParts.push(buildBranchSegment(
      new THREE.Vector3(-0.04, y0, 0.02),
      new THREE.Vector3(Math.cos(ang) * 1.15, y0 - 0.12, Math.sin(ang) * 1.15),
      0.085, 0.028, 5
    ));
  }
  const pineTrunkBGeo = mergeGeometries(pineTrunkBParts);
  const pineCardsBHi = [];
  const pineBWhorls = [
    { y: 1.75, count: 7, w: 2.95, h: 2.75, pitch: 1.44, rOff: 0.22 },
    { y: 2.85, count: 6, w: 2.65, h: 2.45, pitch: 1.36, rOff: 0.18 },
    { y: 3.95, count: 6, w: 2.15, h: 2.05, pitch: 1.24, rOff: 0.14 },
    { y: 4.95, count: 5, w: 1.65, h: 1.65, pitch: 1.06, rOff: 0.08 },
    { y: 5.75, count: 4, w: 1.15, h: 1.30, pitch: 0.72, rOff: 0.04 }
  ];
  for (let wi = 0; wi < pineBWhorls.length; wi++) {
    const wh = pineBWhorls[wi];
    const aoT = 0.54 + (wi / pineBWhorls.length) * 0.38;
    for (let k = 0; k < wh.count; k++) {
      const yaw = (k / wh.count) * Math.PI * 2 + wi * 0.66 + (pineBRng() - 0.5) * 0.32;
      pineCardsBHi.push(buildFoliageCardGeo(
        wh.w * (0.86 + pineBRng() * 0.28), wh.h * (0.86 + pineBRng() * 0.26),
        Math.sin(yaw) * wh.rOff, wh.y + (pineBRng() - 0.5) * 0.24, Math.cos(yaw) * wh.rOff,
        yaw, wh.pitch + (pineBRng() - 0.5) * 0.18, (pineBRng() - 0.5) * 0.20,
        0.34, aoT, Math.min(1.12, aoT + 0.32)
      ));
    }
  }
  const pineCanopyBHiGeo = mergeGeometries(pineCardsBHi);

  // --- Broadleaf Variant B: Tall upright maple/elm ---
  const parkBRng = createRng(4111);
  const parkBBranches = [
    { tip: new THREE.Vector3( 0.95, 5.45,  0.55), r: 0.12 },
    { tip: new THREE.Vector3(-0.92, 5.75, -0.42), r: 0.12 },
    { tip: new THREE.Vector3(-0.35, 6.35,  0.88), r: 0.11 },
    { tip: new THREE.Vector3( 0.45, 6.55, -0.78), r: 0.11 },
    { tip: new THREE.Vector3( 0.05, 7.15,  0.08), r: 0.10 }
  ];
  const parkTrunkBParts = [
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.55, 0), 0.44, 0.28, 7),
    buildBranchSegment(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.06, 2.85, -0.04), 0.28, 0.20, 7, 0.10),
    buildBranchSegment(new THREE.Vector3(0.06, 2.75, -0.04), new THREE.Vector3(-0.04, 4.45, 0.04), 0.20, 0.14, 6, -0.08)
  ];
  for (const br of parkBBranches) {
    parkTrunkBParts.push(buildBranchSegment(new THREE.Vector3(0, 3.6 + parkBRng() * 0.6, 0), br.tip, br.r, br.r * 0.4, 5, (parkBRng() - 0.5) * 0.14));
  }
  const parkTrunkBGeo = mergeGeometries(parkTrunkBParts);
  const parkCardsBHi = [];
  for (let ci = 0; ci < parkBBranches.length; ci++) {
    const cc = parkBBranches[ci].tip;
    for (let k = 0; k < 6; k++) {
      const yaw = (k / 6) * Math.PI * 2 + ci * 1.1 + (parkBRng() - 0.5) * 0.5;
      parkCardsBHi.push(buildFoliageCardGeo(
        1.55 + parkBRng() * 0.75, 1.85 + parkBRng() * 0.85,
        cc.x + (parkBRng() - 0.5) * 0.65, cc.y - 0.55 + (parkBRng() - 0.5) * 0.65, cc.z + (parkBRng() - 0.5) * 0.65,
        yaw, 0.22 + parkBRng() * 0.72, (parkBRng() - 0.5) * 0.55,
        0.22, 0.52, 1.10
      ));
    }
  }
  const parkCanopyBHiGeo = mergeGeometries(parkCardsBHi);

  // --- Broadleaf Variant C: Asymmetric wide-leaning boulevard tree ---
  const parkCRng = createRng(8209);
  const parkCBranches = [
    { tip: new THREE.Vector3( 1.95, 4.15,  0.45), r: 0.15 },
    { tip: new THREE.Vector3( 1.25, 4.65, -1.15), r: 0.13 },
    { tip: new THREE.Vector3(-0.95, 4.55,  1.25), r: 0.13 },
    { tip: new THREE.Vector3(-1.35, 3.95, -0.55), r: 0.12 },
    { tip: new THREE.Vector3( 0.62, 5.25,  0.35), r: 0.12 }
  ];
  const parkTrunkCParts = [
    buildBranchSegment(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0.55, 0), 0.50, 0.32, 7),
    buildBranchSegment(new THREE.Vector3(0, 0.1, 0), new THREE.Vector3(0.32, 2.35, 0.12), 0.32, 0.22, 7, 0.14),
    buildBranchSegment(new THREE.Vector3(0.32, 2.25, 0.12), new THREE.Vector3(0.45, 3.45, 0.08), 0.22, 0.15, 6, -0.06)
  ];
  for (const br of parkCBranches) {
    parkTrunkCParts.push(buildBranchSegment(new THREE.Vector3(0.28, 2.65 + parkCRng() * 0.5, 0.08), br.tip, br.r, br.r * 0.42, 5, (parkCRng() - 0.5) * 0.18));
  }
  const parkTrunkCGeo = mergeGeometries(parkTrunkCParts);
  const parkCardsCHi = [];
  for (let ci = 0; ci < parkCBranches.length; ci++) {
    const cc = parkCBranches[ci].tip;
    for (let k = 0; k < 6; k++) {
      const yaw = (k / 6) * Math.PI * 2 + ci * 0.85 + (parkCRng() - 0.5) * 0.5;
      parkCardsCHi.push(buildFoliageCardGeo(
        1.90 + parkCRng() * 0.85, 1.55 + parkCRng() * 0.68,
        cc.x + (parkCRng() - 0.5) * 0.85, cc.y - 0.55 + (parkCRng() - 0.5) * 0.48, cc.z + (parkCRng() - 0.5) * 0.85,
        yaw, 0.35 + parkCRng() * 0.85, (parkCRng() - 0.5) * 0.62,
        0.24, 0.48, 1.12
      ));
    }
  }
  const parkCanopyCHiGeo = mergeGeometries(parkCardsCHi);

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

  // Sculpted urban streetlight: stepped ornamental plinth, tapered pole, curved swan-neck arm & aerodynamic cobra-head housing
  const lampParts = [
    (() => { const g = new THREE.CylinderGeometry(0.20, 0.27, 0.26, 10); g.translate(0, 0.13, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.15, 0.21, 0.42, 10); g.translate(0, 0.47, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.11, 0.16, 0.10, 10); g.translate(0, 0.72, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.068, 0.12, 6.2, 10); g.translate(0, 3.85, 0); return g; })()
  ];
  // 5-segment graceful swept curved mast arm rising from top of pole out over the lane
  const armCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0.0, 6.80, 0),
    new THREE.Vector3(0.30, 7.72, 0),
    new THREE.Vector3(2.15, 7.56, 0)
  );
  const armGeo = new THREE.TubeGeometry(armCurve, 8, 0.052, 8, false);
  lampParts.push(armGeo);
  // Aerodynamic sculpted cobra-head luminaire hood (aligned directly over bulb!)
  lampParts.push((() => {
    const g = new THREE.CylinderGeometry(0.22, 0.30, 0.96, 8);
    g.rotateZ(Math.PI / 2);
    g.scale(1.0, 0.34, 0.78);
    g.translate(2.25, 7.56, 0);
    return g;
  })());
  // Sleek mounting knuckle collar
  lampParts.push((() => {
    const g = new THREE.CylinderGeometry(0.09, 0.10, 0.20, 8);
    g.rotateZ(Math.PI / 2);
    g.translate(1.82, 7.57, 0);
    return g;
  })());
  const lampPoleGeo = mergeGeometries(lampParts);
  const lampBulbGeo = (() => {
    const g = new THREE.CylinderGeometry(0.18, 0.21, 0.72, 8);
    g.rotateZ(Math.PI / 2);
    g.scale(1.0, 0.16, 0.68);
    return g;
  })();

  const delineatorPostGeo = new THREE.BoxGeometry(0.10, 0.85, 0.06);
  const delineatorTipGeo = new THREE.BoxGeometry(0.12, 0.18, 0.08);
  const reflectorGeo = new THREE.BoxGeometry(0.12, 0.04, 0.24);
  const coneBodyGeo = new THREE.ConeGeometry(0.22, 0.62, 8);
  coneBodyGeo.translate(0, 0.31, 0);
  const coneBandGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.12, 8);
  coneBandGeo.translate(0, 0.34, 0);

  // Collared cast-iron harbor bollards
  const bollardPostGeo = mergeGeometries([
    (() => { const g = new THREE.CylinderGeometry(0.17, 0.19, 0.14, 10); g.translate(0, 0.07, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.105, 0.135, 0.94, 10); g.translate(0, 0.56, 0); return g; })(),
    (() => { const g = new THREE.CylinderGeometry(0.135, 0.135, 0.07, 10); g.translate(0, 0.96, 0); return g; })()
  ]);
  const bollardCapGeo = new THREE.SphereGeometry(0.105, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55);
  bollardCapGeo.translate(0, 1.03, 0);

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

  // --- Shared Botanical Alpha-Cutout Textures & Instanced PBR Materials ---
  const palmFrondTex = createPalmFrondTexture();
  const pineBoughTex = createPineBoughTexture();
  const broadleafTex = createBroadleafClusterTexture();

  const trunkMat = new THREE.MeshStandardMaterial({
    color: PROP_BIOMES.sunset.trunk,
    normalMap: pbr.barkNormalMap,
    normalScale: new THREE.Vector2(0.72, 0.72),
    roughness: 0.94
  });
  const palmLeafMat = new THREE.MeshStandardMaterial({
    map: palmFrondTex,
    color: PROP_BIOMES.sunset.palmLeaf,
    vertexColors: true,
    alphaTest: 0.36,
    roughness: 0.78,
    side: THREE.DoubleSide
  });
  const pineLeafMat = new THREE.MeshStandardMaterial({
    map: pineBoughTex,
    color: PROP_BIOMES.sunset.pineLeaf,
    vertexColors: true,
    alphaTest: 0.36,
    roughness: 0.86,
    side: THREE.DoubleSide
  });
  const parkLeafMat = new THREE.MeshStandardMaterial({
    map: broadleafTex,
    color: PROP_BIOMES.sunset.parkLeaf,
    vertexColors: true,
    alphaTest: 0.38,
    roughness: 0.84,
    side: THREE.DoubleSide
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
      palmTrunkBGeo,
      palmTrunkLowGeo,
      palmCrownHiGeo,
      palmCrownBHiGeo,
      palmCrownLoGeo,
      pineTrunkGeo,
      pineTrunkBGeo,
      pineCanopyHiGeo,
      pineCanopyBHiGeo,
      pineCanopyLoGeo,
      parkTrunkGeo,
      parkTrunkBGeo,
      parkTrunkCGeo,
      parkCanopyHiGeo,
      parkCanopyBHiGeo,
      parkCanopyCHiGeo,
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
