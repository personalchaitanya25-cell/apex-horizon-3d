import * as THREE from 'three';

// Fast deterministic 2D Simplex Noise (Gustavson equilateral lattice)
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD2 = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1]
];

function createPerm(seed = 1337) {
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  let s = seed >>> 0;
  for (let i = 255; i > 0; i--) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = p[i];
    p[i] = p[j];
    p[j] = tmp;
  }
  const perm = new Uint8Array(512);
  const permMod8 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) {
    perm[i] = p[i & 255];
    permMod8[i] = perm[i] & 7;
  }
  return { perm, permMod8 };
}

const DEFAULT_PERM = createPerm(2026);

/**
 * Returns smooth deterministic 2D Simplex Noise in [-1, 1].
 */
export function simplex2D(xin, yin, table = DEFAULT_PERM) {
  const s = (xin + yin) * F2;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const t = (i + j) * G2;
  const x0 = xin - (i - t);
  const y0 = yin - (j - t);

  const i1 = x0 > y0 ? 1 : 0;
  const j1 = x0 > y0 ? 0 : 1;

  const x1 = x0 - i1 + G2;
  const y1 = y0 - j1 + G2;
  const x2 = x0 - 1.0 + 2.0 * G2;
  const y2 = y0 - 1.0 + 2.0 * G2;

  const ii = i & 255;
  const jj = j & 255;
  const { perm, permMod8 } = table;

  let n0 = 0, n1 = 0, n2 = 0;

  let t0 = 0.5 - x0 * x0 - y0 * y0;
  if (t0 >= 0) {
    const g = GRAD2[permMod8[ii + perm[jj]]];
    t0 *= t0;
    n0 = t0 * t0 * (g[0] * x0 + g[1] * y0);
  }

  let t1 = 0.5 - x1 * x1 - y1 * y1;
  if (t1 >= 0) {
    const g = GRAD2[permMod8[ii + i1 + perm[jj + j1]]];
    t1 *= t1;
    n1 = t1 * t1 * (g[0] * x1 + g[1] * y1);
  }

  let t2 = 0.5 - x2 * x2 - y2 * y2;
  if (t2 >= 0) {
    const g = GRAD2[permMod8[ii + 1 + perm[jj + 1]]];
    t2 *= t2;
    n2 = t2 * t2 * (g[0] * x2 + g[1] * y2);
  }

  return 70.0 * (n0 + n1 + n2);
}

/**
 * Multi-octave Fractal Brownian Motion in roughly [-1, 1].
 */
export function fbm2D(x, y, octaves = 3, lacunarity = 2.02, gain = 0.5) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += simplex2D(x * freq, y * freq) * amp;
    norm += amp;
    freq *= lacunarity;
    amp *= gain;
  }
  return sum / norm;
}

/**
 * Ridged multifractal noise in [0, 1] for crisp natural mountain ridges & cliffs.
 */
export function ridged2D(x, y, octaves = 3) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1.0 - Math.abs(simplex2D(x * freq, y * freq));
    sum += n * n * amp;
    norm += amp;
    freq *= 2.1;
    amp *= 0.48;
  }
  return sum / norm;
}

/**
 * Generates a rich tileable-looking procedural ground albedo texture & subtle normal map
 * using multi-octave Simplex Noise (natural grass variation, soil patches, micro grit).
 */
export function createNoiseTerrainTextures() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const nc = document.createElement('canvas');
  nc.width = size;
  nc.height = size;
  const nctx = nc.getContext('2d');
  const nimg = nctx.createImageData(size, size);
  const nd = nimg.data;

  // Periodic trigonometric sampling maps 2D grid seamlessly onto torus noise coordinates!
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const ay = (y / size) * Math.PI * 2;
    const ny = Math.sin(ay) * 2.2;
    const wy = Math.cos(ay) * 2.2;
    for (let x = 0; x < size; x++) {
      const ax = (x / size) * Math.PI * 2;
      const nx = Math.sin(ax) * 2.2;
      const wx = Math.cos(ax) * 2.2;

      const macro = fbm2D(nx + wx * 0.4, ny + wy * 0.4, 3);
      const fine = simplex2D(nx * 5.2 + 12.7, ny * 5.2 + wy * 3.1);
      const grain = simplex2D(x * 0.35, y * 0.35);

      const h = 0.5 + macro * 0.34 + fine * 0.14 + grain * 0.08;
      heights[y * size + x] = h;

      // Subtle neutral organic ground shading (multiplied by vertex colors + biome tint!)
      const luma = Math.max(158, Math.min(242, Math.round(192 + (h - 0.5) * 86 + grain * 14)));
      const idx = (y * size + x) * 4;
      d[idx] = luma;
      d[idx + 1] = Math.min(255, luma + 6);
      d[idx + 2] = Math.max(140, luma - 8);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Derive crisp tangent-space normal map from Simplex heightfield + stratified grain
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (heights[y * size + xp] - heights[y * size + xm]) * 5.6;
      const dy = (heights[yp * size + x] - heights[ym * size + x]) * 5.6;
      const strata = Math.sin(y * 0.42 + heights[y * size + x] * 6.0) * 0.14;
      const len = Math.hypot(dx, dy + strata, 1);
      const idx = (y * size + x) * 4;
      nd[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      nd[idx + 1] = Math.round(((-(dy + strata) / len) * 0.5 + 0.5) * 255);
      nd[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
      nd[idx + 3] = 255;
    }
  }
  nctx.putImageData(nimg, 0, 0);

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(3, 3);
  colorMap.anisotropy = 4;

  const normalMap = new THREE.CanvasTexture(nc);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(3, 3);
  normalMap.anisotropy = 4;

  // Matching organic roughness map (darker damp hollows slightly glossier, sandy/rocky crests matte!)
  const rc = document.createElement('canvas');
  rc.width = size;
  rc.height = size;
  const rctx = rc.getContext('2d');
  const rimg = rctx.createImageData(size, size);
  const rd = rimg.data;
  for (let i = 0; i < size * size; i++) {
    const rv = Math.max(150, Math.min(248, Math.round(202 + (heights[i] - 0.5) * 92)));
    const idx = i * 4;
    rd[idx] = rv; rd[idx + 1] = rv; rd[idx + 2] = rv; rd[idx + 3] = 255;
  }
  rctx.putImageData(rimg, 0, 0);
  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.wrapS = THREE.RepeatWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.repeat.set(3, 3);

  return { colorMap, normalMap, roughMap };
}
