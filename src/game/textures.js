import * as THREE from 'three';

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Converts a grayscale height canvas into a lightweight tangent-space normal map
 * using a fast 3x3 Sobel filter so asphalt, concrete, and facades catch raking sunlight!
 */
export function heightCanvasToNormalTexture(heightCanvas, strength = 1.6, wrapS = THREE.RepeatWrapping, wrapT = THREE.RepeatWrapping) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hctx = heightCanvas.getContext('2d');
  const src = hctx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const octx = outCanvas.getContext('2d');
  const dst = octx.createImageData(w, h);
  const d = dst.data;

  const sample = (x, y) => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);
      const dz = 1.0 / strength;
      const len = Math.hypot(dx, dy, dz) || 1;

      const idx = (y * w + x) * 4;
      d[idx]     = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((( dz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  octx.putImageData(dst, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Generates a lightweight tileable wet-road mask (256x256, THREE.NoColorSpace):
 *   R = standing puddle depth (organic shallow basins along wheel ruts & gutters — NOT a flat mirror!)
 *   G = longitudinal water drainage streaks & damp asphalt patches
 *   B = secondary smooth patch modulation to eliminate tiling
 */
export function createWetPuddleMask(size = 256, seed = 612, lanes = 2) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const nMacro = buildTileableNoise(size, 6, 6, seed);
  const nMid = buildTileableNoise(size, 12, 12, seed + 17);
  const nFine = buildTileableNoise(size, 24, 24, seed + 41);
  const nStreak = buildTileableNoise(size, 18, 4, seed + 73);

  const smoothstep = (edge0, edge1, x) => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const u = x / size;
      const macro = nMacro[i];
      const mid = nMid[i];
      const fine = nFine[i];
      const streak = nStreak[i];
      const fbm = macro * 0.56 + mid * 0.30 + fine * 0.14;

      // Natural road crown: water pools along worn wheel ruts and drainage curbs, leaving ridges drier
      let rutBias = 0;
      if (lanes === 2) {
        const dl1 = (u - 0.19) / 0.085;
        const dl2 = (u - 0.35) / 0.085;
        const dr1 = (u - 0.65) / 0.085;
        const dr2 = (u - 0.81) / 0.085;
        rutBias = Math.min(1, Math.exp(-dl1 * dl1) + Math.exp(-dl2 * dl2) + Math.exp(-dr1 * dr1) + Math.exp(-dr2 * dr2));
      } else {
        for (let l = 0; l < 4; l++) {
          const lc = 0.13 + (l + 0.5) * 0.185;
          const d1 = (u - (lc - 0.045)) / 0.045;
          const d2 = (u - (lc + 0.045)) / 0.045;
          rutBias = Math.max(rutBias, Math.exp(-d1 * d1) + Math.exp(-d2 * d2));
        }
      }
      const gutterBias = Math.exp(-Math.pow((u - 0.075) / 0.052, 2)) + Math.exp(-Math.pow((u - 0.925) / 0.052, 2));

      // Softly feathered selective puddles along wheel ruts & gutters (never hard-edged stickers!)
      const rawPuddle = fbm * 0.78 + rutBias * 0.25 + gutterBias * 0.30;
      const puddle = smoothstep(0.40, 0.88, rawPuddle);
      // Longitudinal rain-wash streaks & dampness
      const damp = smoothstep(0.22, 0.82, fbm * 0.52 + streak * 0.36 + rutBias * 0.28 + gutterBias * 0.26);

      const idx = i * 4;
      d[idx]     = Math.round(puddle * 255);
      d[idx + 1] = Math.round(damp * 255);
      d[idx + 2] = Math.round(mid * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Lightweight periodic (seamlessly tileable) 2D value noise generator.
 * Uses fast bilinear smoothstep interpolation across integer cell grids so
 * mobile startup stays instant and repeating road segments show zero seams.
 */
function buildTileableNoise(size, cellsX, cellsY, seed) {
  const rand = seededRand(seed);
  const grid = new Float32Array(cellsX * cellsY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();

  const out = new Float32Array(size * size);
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const fy = (y / size) * cellsY;
    const y0 = Math.floor(fy) % cellsY;
    const y1 = (y0 + 1) % cellsY;
    const ty = smooth(fy - Math.floor(fy));
    for (let x = 0; x < size; x++) {
      const fx = (x / size) * cellsX;
      const x0 = Math.floor(fx) % cellsX;
      const x1 = (x0 + 1) % cellsX;
      const tx = smooth(fx - Math.floor(fx));
      const v00 = grid[y0 * cellsX + x0];
      const v10 = grid[y0 * cellsX + x1];
      const v01 = grid[y1 * cellsX + x0];
      const v11 = grid[y1 * cellsX + x1];
      const a = v00 + (v10 - v00) * tx;
      const b = v01 + (v11 - v01) * tx;
      out[y * size + x] = a + (b - a) * ty;
    }
  }
  return out;
}

/**
 * Generates a tileable 1D longitudinal modulation array (length = size)
 * for subtle organic variation in tire wear tracks and road paint aging.
 */
function buildPeriodicCurve(size, knots, seed) {
  const rand = seededRand(seed);
  const g = new Float32Array(knots);
  for (let i = 0; i < knots; i++) g[i] = rand();
  const out = new Float32Array(size);
  const smooth = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < size; y++) {
    const f = (y / size) * knots;
    const i0 = Math.floor(f) % knots;
    const i1 = (i0 + 1) % knots;
    const t = smooth(f - Math.floor(f));
    out[y] = g[i0] + (g[i1] - g[i0]) * t;
  }
  return out;
}

/**
 * Premium 4-lane dark asphalt highway PBR texture set:
 * - Rich deep charcoal tarmac with multi-octave organic surface variation (zero TV-static noise)
 * - Soft Gaussian wheel-path tire wear & subtle sheen modulated longitudinally
 * - Detailed brushed concrete shoulders, recessed drainage gutters, rumble curbs & baked AO
 * - Crisp retro-reflective thermoplastic lane markings & recessed cat's-eye road studs
 * - Smooth fine-grain roughnessMap & subtle Sobel tangent-space normalMap
 */
export function createRoadTextures(isTwoWay = false) {
  const w = 1024;
  const h = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  // Precompute lightweight tileable noise octaves at 256 -> upsampled cleanly into 1024
  const nSize = 256;
  const nMacro = buildTileableNoise(nSize, 4, 6, 311);
  const nMid = buildTileableNoise(nSize, 10, 14, 577);
  const nFine = buildTileableNoise(nSize, 32, 32, 829);

  // Pixel-level asphalt surface synthesis (fast 1024x1024 ImageData, zero blocky rectangles)
  const shoulderPx = Math.floor(w * (1.8 / 18.0)); // 102px matching 1.8m shoulder
  const roadStart = shoulderPx;
  const roadEnd = w - shoulderPx;
  const roadSpan = roadEnd - roadStart;
  const lanePx = roadSpan / 4;

  // Per-lane subtle organic tire-path modulation so wear breathes naturally down the highway
  const wearMod = [0, 1, 2, 3].map((i) => buildPeriodicCurve(h, 8, 900 + i * 37));
  const tireRand = seededRand(412);

  // Base asphalt pixel pass
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const fineGrainRand = seededRand(2026);
  const curbLineL = roadStart;
  const curbLineR = roadEnd;

  // Precompute lane wheel centers in px (actual sports-car/sedan track width ~0.50 of lane)
  const wheelTracks = [];
  for (let i = 0; i < 4; i++) {
    const cx = roadStart + lanePx * (i + 0.5);
    wheelTracks.push({
      lane: i,
      cx,
      wl: cx - lanePx * 0.24,
      wr: cx + lanePx * 0.24
    });
  }

  // Bilinear sample from 256x256 tileable noise buffer
  const sampleN = (buf, nx, ny) => {
    const x = nx * nSize;
    const y = ny * nSize;
    const x0 = Math.floor(x) & 255;
    const y0 = Math.floor(y) & 255;
    const x1 = (x0 + 1) & 255;
    const y1 = (y0 + 1) & 255;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const a = buf[y0 * nSize + x0];
    const b = buf[y0 * nSize + x1];
    const c = buf[y1 * nSize + x0];
    const d = buf[y1 * nSize + x1];
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
  };

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    // Slight brushed horizontal micro-texture on concrete shoulders
    const shoulderWave = (Math.sin(ny * Math.PI * 2 * 64) * 0.5 + 0.5) * 3.0;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const m = sampleN(nMacro, nx, ny);
      const mid = sampleN(nMid, nx, ny);
      const fine = sampleN(nFine, nx, ny);
      // Controlled fine basalt grain (subtle +-5, never harsh confetti noise!)
      const micro = (fineGrainRand() - 0.5) * 9.5;
      // Subtle quartz mineral glint very sparsely inside tarmac
      const spark = fineGrainRand() > 0.994 ? 14 : 0;

      let r;
      let g;
      let b;

      if (x < curbLineL || x >= curbLineR) {
        // Detailed weathered concrete/aggregate shoulder
        const edgeDist = x < curbLineL ? x : (w - 1 - x);
        const shade = (m - 0.5) * 18 + (mid - 0.5) * 11 + (fine - 0.5) * 8 + micro * 0.65 - shoulderWave * 0.4;
        // Neutral cool-warm concrete tone contrasting clearly with darker tarmac
        r = 58 + shade;
        g = 63 + shade;
        b = 71 + shade;

        // Baked barrier-base AO & recessed rainwater drainage gutter along outer 24px
        if (edgeDist < 22) {
          const gt = edgeDist / 22;
          const gutterDip = 0.50 + 0.50 * (gt * gt);
          r *= gutterDip;
          g *= gutterDip;
          b *= gutterDip;
          // Raised outer concrete lip highlight
          if (edgeDist >= 16 && edgeDist <= 20) {
            r += 11;
            g += 12;
            b += 13;
          }
        } else {
          // Gentle AO fade across shoulder toward lane line
          const aoT = Math.min(1, (edgeDist - 22) / (shoulderPx - 12));
          const ao = 0.78 + 0.22 * (aoT * (2 - aoT));
          r *= ao;
          g *= ao;
          b *= ao;
        }
      } else {
        // Deep realistic dark asphalt base (#222730-ish with subtle slate warmth/coolness)
        const weather = (m - 0.5) * 15 + (mid - 0.5) * 10 + (fine - 0.5) * 6;
        // Slight warm/cool mineral undertone shift across broad patches
        const tint = (m - 0.5) * 4;
        r = 35 + weather + tint + micro + spark;
        g = 39 + weather + micro + spark;
        b = 47 + weather - tint * 0.6 + micro + spark;

        // Smooth Gaussian tire-track wear + faint center oil/crown shading
        const lIdx = Math.min(3, Math.floor((x - roadStart) / lanePx));
        const wt = wheelTracks[lIdx];
        const mod = 0.68 + wearMod[lIdx][y] * 0.52;
        const dl = (x - wt.wl) / (lanePx * 0.145);
        const dr = (x - wt.wr) / (lanePx * 0.145);
        const dc = (x - wt.cx) / (lanePx * 0.20);
        const tireBand = Math.exp(-dl * dl) + Math.exp(-dr * dr);
        const centerBand = Math.exp(-dc * dc);
        // Very subtle darker rubber polish + faintly cooler-grey tire dust edge
        const darken = (tireBand * 7.8 + centerBand * 3.2) * mod;
        r -= darken;
        g -= darken;
        b -= darken * 0.90;

        // Soft asphalt crown sheen: outer edges of road gather very slight fine grit
        const laneDistEdge = Math.min(x - roadStart, roadEnd - x);
        if (laneDistEdge < 28) {
          const et = 1 - laneDistEdge / 28;
          r += et * 4.5;
          g += et * 4.5;
          b += et * 4.0;
        }
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(8, Math.min(245, r));
      data[idx + 1] = Math.max(9, Math.min(245, g));
      data[idx + 2] = Math.max(12, Math.min(250, b));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle concrete shoulder expansion joints (periodic every 5m = 256px)
  for (let y = 0; y < h; y += 256) {
    ctx.fillStyle = 'rgba(14, 17, 22, 0.42)';
    ctx.fillRect(0, y, shoulderPx - 4, 2);
    ctx.fillRect(roadEnd + 4, y, shoulderPx - 4, 2);
    ctx.fillStyle = 'rgba(140, 150, 165, 0.14)';
    ctx.fillRect(0, y + 2, shoulderPx - 4, 1);
    ctx.fillRect(roadEnd + 4, y + 2, shoulderPx - 4, 1);
  }

  // Ultra-subtle longitudinal paving-machine cold joints (never heavy black stripes!)
  for (let s = 1; s < 4; s++) {
    const sx = roadStart + lanePx * s;
    const jg = ctx.createLinearGradient(sx - 5, 0, sx + 5, 0);
    jg.addColorStop(0, 'rgba(0,0,0,0)');
    jg.addColorStop(0.5, 'rgba(10,12,16,0.22)');
    jg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = jg;
    ctx.fillRect(sx - 5, 0, 10, h);
  }

  // Very faint wispy tire scuff / rubber marks (subtle longitudinal streaks, zero repeats)
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const wt = wheelTracks[i];
    for (const wx of [wt.wl, wt.wr]) {
      for (let s = 0; s < 2; s++) {
        const yStart = tireRand() * h;
        const len = 140 + tireRand() * 260;
        const drift = (tireRand() - 0.5) * 14;
        const sg = ctx.createLinearGradient(wx, yStart, wx + drift, yStart + len);
        sg.addColorStop(0, 'rgba(8,10,14,0)');
        sg.addColorStop(0.25, 'rgba(8,10,14,0.16)');
        sg.addColorStop(0.75, 'rgba(8,10,14,0.14)');
        sg.addColorStop(1, 'rgba(8,10,14,0)');
        ctx.strokeStyle = sg;
        ctx.lineWidth = 4 + tireRand() * 6;
        ctx.beginPath();
        ctx.moveTo(wx + (tireRand() - 0.5) * 12, yStart);
        ctx.lineTo(wx + drift, Math.min(h, yStart + len));
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // Detailed road edges: low-profile weathered red/white racing curb blocks just outside solid edge lines
  const curbW = 16;
  const curbH = 64;
  for (let y = 0; y < h; y += curbH) {
    const isWhite = ((y / curbH) % 2) === 0;
    const paint = isWhite ? 'rgba(220, 226, 234, 0.88)' : 'rgba(186, 46, 40, 0.86)';
    // Left curb
    ctx.fillStyle = 'rgba(10, 12, 16, 0.42)';
    ctx.fillRect(roadStart - curbW - 8, y, curbW + 3, curbH);
    ctx.fillStyle = paint;
    ctx.fillRect(roadStart - curbW - 6, y + 1, curbW, curbH - 2);
    // Right curb
    ctx.fillStyle = 'rgba(10, 12, 16, 0.42)';
    ctx.fillRect(roadEnd + 5, y, curbW + 3, curbH);
    ctx.fillStyle = paint;
    ctx.fillRect(roadEnd + 6, y + 1, curbW, curbH - 2);
    // Subtle beveled block highlight & dark joint between curb stones
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(roadStart - curbW - 6, y + 1, 2, curbH - 2);
    ctx.fillRect(roadEnd + 6, y + 1, 2, curbH - 2);
    ctx.fillStyle = 'rgba(14, 16, 20, 0.50)';
    ctx.fillRect(roadStart - curbW - 6, y, curbW, 2);
    ctx.fillRect(roadEnd + 6, y, curbW, 2);
  }

  // Slight milled shoulder rumble-strip grooves between curb and outer edge line
  for (let y = 4; y < h; y += 16) {
    ctx.fillStyle = 'rgba(10, 12, 16, 0.34)';
    ctx.fillRect(roadStart - 34, y, 8, 6);
    ctx.fillRect(roadEnd + 26, y, 8, 6);
    ctx.fillStyle = 'rgba(125, 134, 148, 0.16)';
    ctx.fillRect(roadStart - 34, y + 6, 8, 2);
    ctx.fillRect(roadEnd + 26, y + 6, 8, 2);
  }

  // Clean retro-reflective outer solid boundary lines (with subtle dark halo & micro-edge)
  const drawSolidLine = (xPos, width, color) => {
    ctx.fillStyle = 'rgba(8, 10, 14, 0.36)';
    ctx.fillRect(xPos - 2, 0, width + 4, h);
    ctx.fillStyle = color;
    ctx.fillRect(xPos, 0, width, h);
    // Center thermoplastic sheen ridge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(xPos + width * 0.22, 0, width * 0.56, h);
  };
  drawSolidLine(roadStart - 1, 11, '#e8eef5');
  drawSolidLine(roadEnd - 10, 11, '#e8eef5');

  // Subtle inner edge drainage/paint sheen shadow & crisp lane dividers
  for (let i = 1; i < 4; i++) {
    const x = roadStart + lanePx * i;
    if (isTwoWay && i === 2) {
      drawSolidLine(x - 10, 7, '#f0a61a');
      drawSolidLine(x + 3, 7, '#f0a61a');
      // Subtle recessed amber cat's-eye studs down the double median
      for (let y = 64; y < h; y += 256) {
        ctx.fillStyle = 'rgba(10, 12, 16, 0.65)';
        ctx.fillRect(x - 3, y - 5, 6, 10);
        ctx.fillStyle = '#ffcf5c';
        ctx.fillRect(x - 2, y - 3, 4, 6);
      }
    } else {
      // Exact 4 dashes per 20m tile -> 256px period (100px dash / 156px gap), zero seam!
      const period = 256;
      const dashLen = 100;
      for (let y = 32; y < h; y += period) {
        ctx.fillStyle = 'rgba(8, 10, 14, 0.34)';
        ctx.beginPath();
        ctx.roundRect(x - 6.5, y - 1, 13, dashLen + 2, 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(232, 238, 245, 0.94)';
        ctx.beginPath();
        ctx.roundRect(x - 4.5, y, 9, dashLen, 1.5);
        ctx.fill();

        // Retro-reflective glass-bead road stud centered in every dash gap
        const studY = (y + dashLen + (period - dashLen) * 0.5) % h;
        ctx.fillStyle = 'rgba(10, 12, 16, 0.68)';
        ctx.fillRect(x - 3.5, studY - 5, 7, 10);
        ctx.fillStyle = '#f2f7ff';
        ctx.fillRect(x - 2.2, studY - 3, 4.4, 6);
      }
    }
  }

  // Faint reflective amber edge studs on inner shoulder lines
  for (let y = 128; y < h; y += 256) {
    for (const sx of [roadStart + 4, roadEnd - 4]) {
      ctx.fillStyle = 'rgba(10, 12, 16, 0.65)';
      ctx.fillRect(sx - 3, y - 4, 6, 8);
      ctx.fillStyle = '#ffcb57';
      ctx.fillRect(sx - 1.8, y - 2.5, 3.6, 5);
    }
  }

  // Very subtle paint micro-wear speckles (keeps markings realistic, never digital-flat)
  const paintWear = seededRand(777);
  ctx.fillStyle = 'rgba(35, 39, 47, 0.14)';
  for (let i = 0; i < 650; i++) {
    const pick = Math.floor(paintWear() * 5);
    let px = 0;
    if (pick === 0) px = roadStart + paintWear() * 10;
    else if (pick === 1) px = roadEnd - 10 + paintWear() * 10;
    else px = roadStart + lanePx * (pick - 1) - 5 + paintWear() * 10;
    ctx.fillRect(px, paintWear() * h, 1 + paintWear() * 2, 1 + paintWear() * 2);
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 8;

  // --- Smooth Physically-Believable Roughness Map (512x512) ---
  // Eliminates harsh mirror stripes and sparkly noise while preserving soft sunset roll-off
  const rs = 512;
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = rs;
  roughCanvas.height = rs;
  const rctx = roughCanvas.getContext('2d');
  const rImg = rctx.createImageData(rs, rs);
  const rd = rImg.data;
  const sh512 = (shoulderPx / w) * rs;
  const roadSpan512 = rs - sh512 * 2;
  const lane512 = roadSpan512 / 4;
  const rMicroRand = seededRand(159);

  for (let y = 0; y < rs; y++) {
    const ny = y / rs;
    for (let x = 0; x < rs; x++) {
      const nx = x / rs;
      const m = sampleN(nMacro, nx, ny);
      const mid = sampleN(nMid, nx, ny);
      const micro = (rMicroRand() - 0.5) * 14;
      let val;

      if (x < sh512 || x >= rs - sh512) {
        const edgeDist = x < sh512 ? x : (rs - 1 - x);
        // Concrete shoulder stays matte (224-246); rainwater gutter slightly damp/smoother (128)
        val = edgeDist < 11 ? 128 + edgeDist * 6 + micro * 0.4 : 226 + (m - 0.5) * 20 + micro * 0.6;
      } else {
        // Dark mineral asphalt base ~216 (matte-satin), broad bitumen/aggregate patches vary +-26
        val = 216 + (m - 0.5) * 38 + (mid - 0.5) * 20 + micro;
        // Soft Gaussian tire-path polishing (subtle silky sky/sun sheen down each lane!)
        const li = Math.min(3, Math.floor((x - sh512) / lane512));
        const cx = sh512 + lane512 * (li + 0.5);
        const mod = 0.72 + wearMod[li][y * 2] * 0.48;
        const dl = (x - (cx - lane512 * 0.24)) / (lane512 * 0.16);
        const dr = (x - (cx + lane512 * 0.24)) / (lane512 * 0.16);
        const tireSmooth = Math.min(1, Math.exp(-dl * dl) + Math.exp(-dr * dr));
        val -= tireSmooth * 96 * mod; // drops toward ~108-136 (0.42-0.53) for natural daylight grazing streaks
      }

      const v = Math.max(88, Math.min(248, Math.round(val)));
      const idx = (y * rs + x) * 4;
      rd[idx] = v;
      rd[idx + 1] = v;
      rd[idx + 2] = v;
      rd[idx + 3] = 255;
    }
  }
  rctx.putImageData(rImg, 0, 0);

  // Retro-reflective thermoplastic lane paint is noticeably sleeker than raw tarmac
  rctx.fillStyle = 'rgb(96,96,96)';
  rctx.fillRect(sh512 - 0.5, 0, 5.5, rs);
  rctx.fillRect(rs - sh512 - 5, 0, 5.5, rs);
  for (let i = 1; i < 4; i++) {
    const x = sh512 + lane512 * i;
    if (isTwoWay && i === 2) {
      rctx.fillRect(x - 5, 0, 3.5, rs);
      rctx.fillRect(x + 1.5, 0, 3.5, rs);
    } else {
      for (let y = 16; y < rs; y += 128) {
        rctx.fillRect(x - 2.3, y, 4.6, 50);
      }
    }
  }

  const roughMap = new THREE.CanvasTexture(roughCanvas);
  roughMap.colorSpace = THREE.NoColorSpace;
  roughMap.wrapS = THREE.ClampToEdgeWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 4;

  // --- Silky Fine-Aggregate Height -> Sobel Normal Map (512x512) ---
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = rs;
  bumpCanvas.height = rs;
  const bctx = bumpCanvas.getContext('2d');
  const bImg = bctx.createImageData(rs, rs);
  const bd = bImg.data;
  const bRand = seededRand(202);

  for (let y = 0; y < rs; y++) {
    const ny = y / rs;
    for (let x = 0; x < rs; x++) {
      const nx = x / rs;
      const mid = sampleN(nMid, nx, ny);
      const fine = sampleN(nFine, nx, ny);
      const macro = sampleN(nMacro, nx, ny);
      // Asphalt aggregate grain + subtle paving surface undulation + light wheel-path rutting
      let hv = 128 + (macro - 0.5) * 18 + (mid - 0.5) * 22 + (fine - 0.5) * 22 + (bRand() - 0.5) * 16;
      if (bRand() < 0.025) hv -= 18; // subtle mineral void pits
      if (bRand() < 0.018) hv += 16; // gentle stone chip peaks
      if (x < sh512 || x >= rs - sh512) {
        const edgeDist = x < sh512 ? x : (rs - 1 - x);
        // Slightly raised shoulder slab with crisp recessed gutter groove at outer barrier
        hv += edgeDist < 10 ? -34 + edgeDist * 3.4 : 14;
      } else {
        const li = Math.min(3, Math.floor((x - sh512) / lane512));
        const cx = sh512 + lane512 * (li + 0.5);
        const dl = (x - (cx - lane512 * 0.24)) / (lane512 * 0.16);
        const dr = (x - (cx + lane512 * 0.24)) / (lane512 * 0.16);
        hv -= Math.min(1, Math.exp(-dl * dl) + Math.exp(-dr * dr)) * 12; // subtle wheel rut
      }
      const v = Math.max(0, Math.min(255, Math.round(hv)));
      const idx = (y * rs + x) * 4;
      bd[idx] = v;
      bd[idx + 1] = v;
      bd[idx + 2] = v;
      bd[idx + 3] = 255;
    }
  }
  bctx.putImageData(bImg, 0, 0);

  // Subtle branching asphalt hairline cracks (recessed V-groove + faint raised tar-seal lip)
  const drawCrack = (sx, sy, len, dirAng, depth = 0) => {
    let cx = sx, cy = sy, ang = dirAng;
    bctx.strokeStyle = 'rgba(28,28,28,0.85)';
    bctx.lineWidth = depth === 0 ? 1.8 : 1.0;
    bctx.beginPath();
    bctx.moveTo(cx, cy);
    const steps = Math.max(4, Math.floor(len / 8));
    for (let s = 0; s < steps; s++) {
      ang += (bRand() - 0.5) * 0.72;
      cx += Math.cos(ang) * 8;
      cy += Math.sin(ang) * 8;
      bctx.lineTo(cx, cy);
      if (depth === 0 && s > 2 && bRand() < 0.22) {
        drawCrack(cx, cy, len * 0.42, ang + (bRand() > 0.5 ? 0.65 : -0.65), 1);
      }
    }
    bctx.stroke();
  };
  for (let i = 0; i < 8; i++) {
    const px = sh512 + 24 + bRand() * (rs - sh512 * 2 - 48);
    const py = 24 + bRand() * (rs - 48);
    drawCrack(px, py, 36 + bRand() * 44, bRand() * Math.PI * 2, 0);
  }

  // Subtle paving-machine lane seams
  for (let s = 1; s < 4; s++) {
    const sx = sh512 + lane512 * s;
    bctx.fillStyle = 'rgb(96,96,96)';
    bctx.fillRect(sx - 1.5, 0, 3, rs);
  }
  // Milled shoulder rumble-strip indentations
  bctx.fillStyle = 'rgb(74,74,74)';
  for (let y = 2; y < rs; y += 8) {
    bctx.fillRect(sh512 - 17, y, 4, 3);
    bctx.fillRect(rs - sh512 + 13, y, 4, 3);
  }
  // Raised low-profile curb stones
  for (let y = 0; y < rs; y += 32) {
    bctx.fillStyle = (y / 32) % 2 === 0 ? 'rgb(186,186,186)' : 'rgb(172,172,172)';
    bctx.fillRect(sh512 - 11, y + 1, 8, 30);
    bctx.fillRect(rs - sh512 + 3, y + 1, 8, 30);
  }
  // Slightly raised thermoplastic paint height so low sunset rakes gently across markings
  bctx.fillStyle = 'rgb(166,166,166)';
  bctx.fillRect(sh512 - 0.5, 0, 5.5, rs);
  bctx.fillRect(rs - sh512 - 5, 0, 5.5, rs);
  for (let i = 1; i < 4; i++) {
    const x = sh512 + lane512 * i;
    if (isTwoWay && i === 2) {
      bctx.fillRect(x - 5, 0, 3.5, rs);
      bctx.fillRect(x + 1.5, 0, 3.5, rs);
    } else {
      for (let y = 16; y < rs; y += 128) {
        bctx.fillRect(x - 2.3, y, 4.6, 50);
      }
    }
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 2.0, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping);
  normalMap.anisotropy = 4;

  const wetMap = createWetPuddleMask(256, isTwoWay ? 619 : 612, 4);

  return { colorMap, roughMap, normalMap, bumpMap, wetMap };
}

/**
 * Subtle mottled terrain texture (coastal grass / gravel / concrete patches)
 * so surrounding ground never looks like a flat untextured sheet.
 */
export function createTerrainTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#4e664b';
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(314);
  for (let i = 0; i < 240; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 54;
    const roll = rand();
    ctx.fillStyle = roll > 0.62
      ? 'rgba(104, 128, 86, 0.28)'
      : (roll > 0.3 ? 'rgba(66, 92, 62, 0.30)' : 'rgba(122, 118, 92, 0.22)');
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 8500; i++) {
    const v = 64 + Math.floor(rand() * 68);
    ctx.fillStyle = `rgba(${v},${v + 18},${v - 4},0.28)`;
    ctx.fillRect(rand() * 512, rand() * 512, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
  return tex;
}

/**
 * Soft radial smoke puff texture for drift tire smoke and exhaust haze.
 */
export function createSmokeTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  g.addColorStop(0, 'rgba(235, 240, 248, 0.72)');
  g.addColorStop(0.45, 'rgba(210, 218, 228, 0.36)');
  g.addColorStop(1, 'rgba(180, 190, 200, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Concrete Jersey barrier texture with sunlit weathering, vertical panel seams, & reflective hazard markers.
 */
export function createBarrierTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9aa3b0';
  ctx.fillRect(0, 0, 512, 128);

  const rand = seededRand(123);
  for (let i = 0; i < 4200; i++) {
    const g = 115 + Math.floor(rand() * 76);
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 5},0.32)`;
    ctx.fillRect(rand() * 512, rand() * 128, 3, 2);
  }
  // Vertical panel seams + subtle bevel highlight
  for (let x = 0; x < 512; x += 128) {
    ctx.fillStyle = 'rgba(28,34,42,0.52)';
    ctx.fillRect(x, 0, 4, 128);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(x + 4, 0, 3, 128);
  }
  // Reflective top trim stripe
  ctx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  ctx.fillRect(0, 14, 512, 11);
  // Diagonal amber safety hazard reflectors
  ctx.fillStyle = '#f7ae12';
  for (let x = 32; x < 512; x += 128) {
    ctx.fillRect(x, 10, 28, 19);
  }
  // Subtle grime & road splash near base
  const grad = ctx.createLinearGradient(0, 74, 0, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(18,22,28,0.58)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 74, 512, 54);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * 6 refined modern architectural facade PBR texture sets (seamlessly tiling 512x512).
 * Each tile represents ~12m x 16m (4-5 realistic floor stories) so when mapped with
 * world-proportional UVs every building shows authentic window proportions with
 * crisp mullions, subtle sky reflections, interior blinds/depth, recessed frames,
 * and separated emissiveMap (lit rooms only — never flat glowing walls!).
 *  0: Sapphire Low-E Curtain Wall Glass (financial tower)
 *  1: Warm Limestone & Bronze Ribbon Glazing (corporate mid/high-rise)
 *  2: Obsidian Steel & Tinted Blue-Grey Glass (tech skyscraper)
 *  3: Silver-Teal Anodized Aluminum & Sea Glass (coastal high-rise)
 *  4: Crisp White Precast Concrete & Floor-to-Ceiling Glass (modern residential)
 *  5: Warm Muted Terracotta / Timber-Slate Modern Apartment
 */
export function createBuildingMaterialMaps(variant = 0) {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const ec = document.createElement('canvas');
  ec.width = w;
  ec.height = h;
  const ectx = ec.getContext('2d');
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const rs = 256;
  const rc = document.createElement('canvas');
  rc.width = rs;
  rc.height = rs;
  const rctx = rc.getContext('2d');

  const mc = document.createElement('canvas');
  mc.width = rs;
  mc.height = rs;
  const mctx = mc.getContext('2d');

  const hc = document.createElement('canvas');
  hc.width = rs;
  hc.height = rs;
  const hctx = hc.getContext('2d');

  const styles = [
    // 0: Cool reflective low-E smoked-sapphire curtain-wall glass
    {
      name: 'glassSapphire',
      wall: '#202b38', spandrel: '#1a2430', mullion: '#475769', trimHi: '#6b8199',
      glassDark: '#0e1926', glassMid: '#1e3247', glassSky: '#466882',
      warm: '#ffd48a', cool: '#bfe9ff',
      rows: 5, cols: 8, padX: 4, padTop: 10, padBot: 10,
      wallRough: 112, spandrelRough: 84, glassRough: 14,
      wallMetal: 158, spandrelMetal: 178, mullionMetal: 224, glassMetal: 238,
      metal: true, stoneGrain: 0
    },
    // 1: Warm architectural limestone & bronze glazing (TRUE dielectric stone!)
    {
      name: 'limestone',
      wall: '#c2b9aa', spandrel: '#aba191', mullion: '#6e5e4e', trimHi: '#dfd7c8',
      glassDark: '#16212c', glassMid: '#263847', glassSky: '#526c80',
      warm: '#ffd694', cool: '#d4ecff',
      rows: 4, cols: 6, padX: 8, padTop: 18, padBot: 18,
      wallRough: 226, spandrelRough: 212, glassRough: 18,
      wallMetal: 0, spandrelMetal: 0, mullionMetal: 218, glassMetal: 232,
      metal: false, stoneGrain: 9
    },
    // 2: Sleek dark obsidian steel & reflective smoked glass
    {
      name: 'obsidianTech',
      wall: '#1b2028', spandrel: '#141921', mullion: '#424d5c', trimHi: '#67768a',
      glassDark: '#0d141d', glassMid: '#1d2b3b', glassSky: '#475d73',
      warm: '#ffcf80', cool: '#a8deff',
      rows: 5, cols: 10, padX: 3, padTop: 9, padBot: 9,
      wallRough: 98, spandrelRough: 76, glassRough: 13,
      wallMetal: 184, spandrelMetal: 196, mullionMetal: 228, glassMetal: 240,
      metal: true, stoneGrain: 0
    },
    // 3: Silver-teal anodized aluminum & coastal sea glass
    {
      name: 'silverTeal',
      wall: '#9aa8b4', spandrel: '#6c7e8c', mullion: '#b4c0ca', trimHi: '#d6e0e8',
      glassDark: '#142733', glassMid: '#244150', glassSky: '#4e778a',
      warm: '#ffdfa4', cool: '#b4f0ff',
      rows: 5, cols: 8, padX: 5, padTop: 12, padBot: 11,
      wallRough: 88, spandrelRough: 74, glassRough: 16,
      wallMetal: 204, spandrelMetal: 188, mullionMetal: 232, glassMetal: 236,
      metal: true, stoneGrain: 4
    },
    // 4: Crisp off-white precast concrete residential + deep reflective glazing
    {
      name: 'whiteModern',
      wall: '#d5d9de', spandrel: '#b6bcc4', mullion: '#444c57', trimHi: '#eceff3',
      glassDark: '#141f29', glassMid: '#243647', glassSky: '#4e6880',
      warm: '#ffd690', cool: '#d2ecff',
      rows: 4, cols: 6, padX: 9, padTop: 14, padBot: 14,
      wallRough: 222, spandrelRough: 206, glassRough: 18,
      wallMetal: 0, spandrelMetal: 0, mullionMetal: 214, glassMetal: 230,
      metal: false, stoneGrain: 6
    },
    // 5: Refined muted terracotta / brick modern apartment (TRUE dielectric masonry!)
    {
      name: 'terracotta',
      wall: '#8f695b', spandrel: '#6d5046', mullion: '#3a3230', trimHi: '#b08b7b',
      glassDark: '#161f28', glassMid: '#263645', glassSky: '#4d6275',
      warm: '#ffd086', cool: '#cde5fa',
      rows: 4, cols: 5, padX: 11, padTop: 18, padBot: 18,
      wallRough: 236, spandrelRough: 218, glassRough: 20,
      wallMetal: 0, spandrelMetal: 0, mullionMetal: 208, glassMetal: 228,
      metal: false, stoneGrain: 11
    }
  ];

  const st = styles[variant % styles.length];
  const rand = seededRand(1200 + variant * 211);

  // Base wall fill
  ctx.fillStyle = st.wall;
  ctx.fillRect(0, 0, w, h);

  rctx.fillStyle = `rgb(${st.wallRough},${st.wallRough},${st.wallRough})`;
  rctx.fillRect(0, 0, rs, rs);

  mctx.fillStyle = `rgb(${st.wallMetal},${st.wallMetal},${st.wallMetal})`;
  mctx.fillRect(0, 0, rs, rs);

  hctx.fillStyle = 'rgb(200,200,200)';
  hctx.fillRect(0, 0, rs, rs);

  // Base surface normal + roughness relief tailored by architectural cladding material!
  if (variant === 5) {
    // Terracotta / apartment running-bond BRICK masonry courses with recessed matte mortar joints!
    hctx.fillStyle = 'rgb(112,112,112)';
    hctx.fillRect(0, 0, rs, rs);
    rctx.fillStyle = 'rgb(248,248,248)';
    rctx.fillRect(0, 0, rs, rs);
    const bh = 6;
    const bw = 16;
    for (let by = 0; by < rs; by += bh) {
      const off = ((by / bh) % 2) * 8;
      for (let bx = -bw; bx < rs + bw; bx += bw) {
        const hv = 196 + Math.floor((rand() - 0.5) * 32);
        hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
        hctx.fillRect(bx + off + 1, by + 1, bw - 2, bh - 2);
        const brv = 208 + Math.floor((rand() - 0.5) * 28);
        rctx.fillStyle = `rgb(${brv},${brv},${brv})`;
        rctx.fillRect(bx + off + 1, by + 1, bw - 2, bh - 2);
        if (rand() < 0.35) {
          ctx.fillStyle = rand() > 0.5 ? 'rgba(255,220,200,0.06)' : 'rgba(30,15,10,0.08)';
          ctx.fillRect((bx + off) * 2, by * 2, bw * 2 - 2, bh * 2 - 2);
        }
      }
    }
  } else if (!st.metal) {
    // Architectural precast concrete / limestone pitting + mottled roughness variation
    const hImg = hctx.getImageData(0, 0, rs, rs);
    const hd = hImg.data;
    const rImg = rctx.getImageData(0, 0, rs, rs);
    const rd = rImg.data;
    for (let i = 0; i < hd.length; i += 4) {
      const n = Math.floor((rand() - 0.5) * 36);
      const hv = Math.max(140, Math.min(235, 198 + n));
      hd[i] = hv; hd[i + 1] = hv; hd[i + 2] = hv;
      const rv = Math.max(194, Math.min(248, st.wallRough + Math.floor((rand() - 0.5) * 26)));
      rd[i] = rv; rd[i + 1] = rv; rd[i + 2] = rv;
    }
    hctx.putImageData(hImg, 0, 0);
    rctx.putImageData(rImg, 0, 0);
  } else {
    // Anodized curtain-wall metal/glass micro-brushed relief + subtle panel roughness sheen variation
    for (let i = 0; i < 64; i++) {
      const px = Math.floor(rand() * rs);
      hctx.fillStyle = rand() > 0.5 ? 'rgba(235,235,235,0.22)' : 'rgba(165,165,165,0.22)';
      hctx.fillRect(px, 0, 2, rs);
      const rv = Math.max(58, Math.min(138, st.wallRough + Math.floor((rand() - 0.5) * 34)));
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(px, 0, 3, rs);
    }
  }

  // Subtle natural architectural cladding grain (stone, precast concrete, or brushed aluminum)
  if (st.stoneGrain > 0) {
    const img = ctx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = (rand() - 0.5) * st.stoneGrain * 2;
      d[i] = Math.max(0, Math.min(255, d[i] + n));
      d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + n));
      d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);
  } else {
    // Faint vertical brushed aluminum / curtain-wall tonal variation across panels
    for (let i = 0; i < 64; i++) {
      const px = Math.floor(rand() * w);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.035)';
      ctx.fillRect(px, 0, 2, h);
    }
  }

  const rowH = h / st.rows;
  const colW = w / st.cols;

  for (let r = 0; r < st.rows; r++) {
    const y = r * rowH;

    // Horizontal architectural slab / spandrel band with subtle top highlight + under-shadow
    ctx.fillStyle = st.spandrel;
    ctx.fillRect(0, y, w, st.padTop + 4);
    ctx.fillStyle = st.trimHi;
    ctx.fillRect(0, y, w, 2.5);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y + st.padTop + 2, w, 3);

    rctx.fillStyle = `rgb(${st.spandrelRough},${st.spandrelRough},${st.spandrelRough})`;
    rctx.fillRect(0, y * 0.5, rs, (st.padTop + 4) * 0.5);
    mctx.fillStyle = `rgb(${st.spandrelMetal},${st.spandrelMetal},${st.spandrelMetal})`;
    mctx.fillRect(0, y * 0.5, rs, (st.padTop + 4) * 0.5);
    hctx.fillStyle = 'rgb(236,236,236)';
    hctx.fillRect(0, y * 0.5, rs, Math.max(2, st.padTop * 0.45));

    // Precast panel seam between stories (for stone/concrete realism)
    if (!st.metal) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(0, y + rowH - 2, w, 2);
      hctx.fillStyle = 'rgb(112,112,112)';
      hctx.fillRect(0, (y + rowH) * 0.5 - 1, rs, 2);
      rctx.fillStyle = 'rgb(246,246,246)';
      rctx.fillRect(0, (y + rowH) * 0.5 - 1, rs, 2);
    }

    // Group office lighting naturally by floor occupancy
    const floorLitBias = rand() < 0.45 ? 0.24 : 0.06;

    for (let col = 0; col < st.cols; col++) {
      const x = col * colW + st.padX;
      const wy = y + st.padTop;
      const winW = colW - st.padX * 2;
      const winH = rowH - st.padTop - st.padBot;

      // Vertical precast panel seam + concrete tie-holes between columns
      if (!st.metal && col > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.11)';
        ctx.fillRect(col * colW - 1, y, 2, rowH);
        hctx.fillStyle = 'rgb(118,118,118)';
        hctx.fillRect(col * colW * 0.5 - 1, y * 0.5, 2, rowH * 0.5);
      }

      // Outer anodized metallic window frame reveal + shadow recess
      ctx.fillStyle = st.mullion;
      ctx.fillRect(x - 2, wy - 2, winW + 4, winH + 4);
      mctx.fillStyle = `rgb(${st.mullionMetal},${st.mullionMetal},${st.mullionMetal})`;
      mctx.fillRect((x - 2) * 0.5, (wy - 2) * 0.5, (winW + 4) * 0.5, (winH + 4) * 0.5);
      rctx.fillStyle = 'rgb(74,74,74)';
      rctx.fillRect((x - 2) * 0.5, (wy - 2) * 0.5, (winW + 4) * 0.5, (winH + 4) * 0.5);
      ctx.fillStyle = 'rgba(8,12,18,0.55)';
      ctx.fillRect(x, wy, winW, 5); // deep top overhang shadow

      // Decide lit vs reflective unlit glazing
      const isLit = rand() < floorLitBias;
      if (isLit) {
        const isWarm = rand() > 0.28;
        // Keep diffuse albedo natural cool/neutral glass so Day mode stays crisp & realistic;
        // emissiveMap drives the rich warm amber glow during Sunset!
        const lg = ctx.createLinearGradient(x, wy, x, wy + winH);
        lg.addColorStop(0, isWarm ? '#7c8d9e' : '#6a889e');
        lg.addColorStop(0.55, isWarm ? '#b6b1a6' : '#90b0c6');
        lg.addColorStop(1, isWarm ? '#5a636c' : '#466175');
        ctx.fillStyle = lg;
        ctx.fillRect(x, wy, winW, winH);

        // Emit ONLY inside the window pane (slightly dimmed near ceiling/blinds for realism!)
        const eg = ectx.createLinearGradient(x, wy, x, wy + winH);
        const dim = 0.55 + rand() * 0.42;
        eg.addColorStop(0, isWarm ? `rgba(210,152,72,${dim * 0.45})` : `rgba(110,175,220,${dim * 0.45})`);
        eg.addColorStop(0.5, isWarm ? `rgba(255,212,138,${dim})` : `rgba(182,232,255,${dim})`);
        eg.addColorStop(1, isWarm ? `rgba(195,134,64,${dim * 0.65})` : `rgba(115,175,210,${dim * 0.65})`);
        ectx.fillStyle = eg;
        ectx.fillRect(x, wy, winW, winH);
      } else {
        // Rich sky-reflective tinted glass gradient (subtle neutral variation per pane!)
        const skyTint = rand();
        const gg = ctx.createLinearGradient(x, wy, x + winW * 0.4, wy + winH);
        gg.addColorStop(0, skyTint > 0.45 ? st.glassSky : st.glassMid);
        gg.addColorStop(0.42, st.glassMid);
        gg.addColorStop(1, st.glassDark);
        ctx.fillStyle = gg;
        ctx.fillRect(x, wy, winW, winH);

        // Subtle diagonal low-E curtain-wall reflection band across glazing
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, wy, winW, winH);
        ctx.clip();
        ctx.fillStyle = `rgba(220,238,255,${0.06 + rand() * 0.11})`;
        ctx.beginPath();
        const ox = (rand() - 0.25) * winW;
        ctx.moveTo(x + ox, wy);
        ctx.lineTo(x + ox + winW * 0.45, wy);
        ctx.lineTo(x + ox + winW * 0.12, wy + winH);
        ctx.lineTo(x + ox - winW * 0.30, wy + winH);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Subtle interior ceiling slab & venetian blinds near upper 25-45%
        if (rand() > 0.45) {
          const blindH = winH * (0.20 + rand() * 0.24);
          ctx.fillStyle = 'rgba(18,22,28,0.28)';
          ctx.fillRect(x, wy, winW, blindH);
          ctx.fillStyle = 'rgba(205,215,228,0.12)';
          ctx.fillRect(x, wy + blindH - 2, winW, 2);
        }
        // Dark interior desk/furniture silhouette along bottom sill
        ctx.fillStyle = 'rgba(8,12,18,0.34)';
        ctx.fillRect(x, wy + winH - 7, winW, 7);
      }

      // Roughness & Metalness: ultra-smooth reflective tinted glass panes vs brushed metal frames & matte stone/brick!
      const paneRough = Math.max(10, Math.min(28, st.glassRough + Math.floor((rand() - 0.5) * 8)));
      rctx.fillStyle = `rgb(${paneRough},${paneRough},${paneRough})`;
      rctx.fillRect(x * 0.5, wy * 0.5, winW * 0.5, winH * 0.5);
      const paneMetal = isLit ? Math.max(145, st.glassMetal - 68) : st.glassMetal;
      mctx.fillStyle = `rgb(${paneMetal},${paneMetal},${paneMetal})`;
      mctx.fillRect(x * 0.5, wy * 0.5, winW * 0.5, winH * 0.5);

      // Fine crisp vertical center mullion bar inside wider window bays
      if (winW > 38) {
        ctx.fillStyle = st.mullion;
        ctx.fillRect(x + winW * 0.5 - 1.2, wy, 2.4, winH);
        ectx.fillStyle = '#000000';
        ectx.fillRect(x + winW * 0.5 - 1.2, wy, 2.4, winH);
        rctx.fillStyle = 'rgb(76,76,76)';
        rctx.fillRect((x + winW * 0.5) * 0.5 - 1, wy * 0.5, 2, winH * 0.5);
        mctx.fillStyle = `rgb(${st.mullionMetal},${st.mullionMetal},${st.mullionMetal})`;
        mctx.fillRect((x + winW * 0.5) * 0.5 - 1, wy * 0.5, 2, winH * 0.5);
      }
      // Subtle horizontal transom bar near top third
      if (winH > 46 && (st.metal || variant === 4)) {
        ctx.fillStyle = st.mullion;
        ctx.fillRect(x, wy + winH * 0.28, winW, 1.8);
        rctx.fillStyle = 'rgb(76,76,76)';
        rctx.fillRect(x * 0.5, (wy + winH * 0.28) * 0.5 - 0.5, winW * 0.5, 1.5);
        mctx.fillStyle = `rgb(${st.mullionMetal},${st.mullionMetal},${st.mullionMetal})`;
        mctx.fillRect(x * 0.5, (wy + winH * 0.28) * 0.5 - 0.5, winW * 0.5, 1.5);
      }

      // Crisp metallic sill ledge highlight at bottom of each window
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(x - 1, wy + winH + 1, winW + 2, 2);
      mctx.fillStyle = `rgb(${st.mullionMetal},${st.mullionMetal},${st.mullionMetal})`;
      mctx.fillRect((x - 1) * 0.5, (wy + winH + 1) * 0.5, (winW + 2) * 0.5, 1.5);
      rctx.fillStyle = 'rgb(64,64,64)';
      rctx.fillRect((x - 1) * 0.5, (wy + winH + 1) * 0.5, (winW + 2) * 0.5, 1.5);

      // Height: window deeply recessed inside mullion frame + subtle sill & raised center mullion rib!
      hctx.fillStyle = 'rgb(42,42,42)';
      hctx.fillRect(x * 0.5, wy * 0.5, winW * 0.5, winH * 0.5);
      // Slight subtle double-glazed pane bow gradient inside window
      const paneBow = 50 + Math.floor(rand() * 14);
      hctx.fillStyle = `rgb(${paneBow},${paneBow},${paneBow})`;
      hctx.fillRect(x * 0.5 + 1.5, wy * 0.5 + 1.5, Math.max(1, winW * 0.5 - 3), Math.max(1, winH * 0.5 - 3));
      // Raised center mullion & transom bar relief
      if (winW > 38) {
        hctx.fillStyle = 'rgb(208,208,208)';
        hctx.fillRect((x + winW * 0.5) * 0.5 - 1, wy * 0.5, 2, winH * 0.5);
      }
      if (winH > 46 && (st.metal || variant === 4)) {
        hctx.fillStyle = 'rgb(198,198,198)';
        hctx.fillRect(x * 0.5, (wy + winH * 0.28) * 0.5 - 0.5, winW * 0.5, 1.5);
      }
      // Raised architectural window sill ledge below frame
      hctx.fillStyle = 'rgb(244,244,244)';
      hctx.fillRect(x * 0.5 - 1, (wy + winH) * 0.5, winW * 0.5 + 2, 2);
    }
  }

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.colorSpace = THREE.NoColorSpace;
  roughMap.wrapS = THREE.RepeatWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 4;

  const metalMap = new THREE.CanvasTexture(mc);
  metalMap.colorSpace = THREE.NoColorSpace;
  metalMap.wrapS = THREE.RepeatWrapping;
  metalMap.wrapT = THREE.RepeatWrapping;
  metalMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(hc, 2.6, THREE.RepeatWrapping, THREE.RepeatWrapping);
  normalMap.anisotropy = 4;

  // Baked procedural architectural AO map (darkens deep window recesses, sills, overhangs & story seams)
  const aoC = document.createElement('canvas');
  aoC.width = rs; aoC.height = rs;
  const aoCtx = aoC.getContext('2d');
  const hSrc = hctx.getImageData(0, 0, rs, rs).data;
  const aoImg = aoCtx.createImageData(rs, rs);
  const aoD = aoImg.data;
  for (let i = 0; i < hSrc.length; i += 4) {
    const hVal = hSrc[i] / 255;
    // Deep recessed frames/windows drop gently toward ~0.58; outer walls stay bright ~1.0
    const ao = Math.round((0.56 + 0.44 * Math.min(1, Math.pow(hVal, 0.72))) * 255);
    aoD[i] = ao; aoD[i + 1] = ao; aoD[i + 2] = ao; aoD[i + 3] = 255;
  }
  aoCtx.putImageData(aoImg, 0, 0);
  // Subtle under-spandrel overhang darkening strip along each story top
  for (let r = 0; r < st.rows; r++) {
    const sy = (r * rowH) * 0.5;
    const og = aoCtx.createLinearGradient(0, sy + (st.padTop * 0.5), 0, sy + (st.padTop * 0.5) + 12);
    og.addColorStop(0, 'rgba(0,0,0,0.42)');
    og.addColorStop(1, 'rgba(0,0,0,0)');
    aoCtx.fillStyle = og;
    aoCtx.fillRect(0, sy + (st.padTop * 0.5), rs, 12);
  }
  const aoMap = new THREE.CanvasTexture(aoC);
  aoMap.colorSpace = THREE.NoColorSpace;
  aoMap.wrapS = THREE.RepeatWrapping;
  aoMap.wrapT = THREE.RepeatWrapping;
  aoMap.anisotropy = 4;

  return { colorMap, emissiveMap, roughMap, metalMap, normalMap, aoMap };
}

export function createBuildingTexture(variant = 0) {
  return createBuildingMaterialMaps(variant).colorMap;
}

/**
 * Generates an equirectangular sky canvas for both the visible sky dome
 * and the PMREMGenerator environment reflections on car paint/glass.
 */
export function createSkyTexture(envConfig) {
  const w = 1024;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const isSunset = envConfig.id === 'sunset';
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, envConfig.skyTop);
  grad.addColorStop(0.26, envConfig.skyMid);
  grad.addColorStop(0.45, envConfig.skyHorizon);
  grad.addColorStop(0.495, isSunset ? '#ffd6a4' : '#f4fbff');
  grad.addColorStop(0.515, isSunset ? '#5e2e3d' : '#2a4154');
  grad.addColorStop(0.60, isSunset ? '#2e1d2a' : '#263544');
  grad.addColorStop(0.76, isSunset ? '#16121d' : '#1b222c');
  grad.addColorStop(1.0, '#0a0d12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp luminous horizon band for dramatic Fresnel reflections across car bodies & curtain-wall glass
  const bandGrad = ctx.createLinearGradient(0, h * 0.41, 0, h * 0.51);
  bandGrad.addColorStop(0, 'rgba(255,220,180,0)');
  bandGrad.addColorStop(0.65, isSunset ? 'rgba(255,180,108,0.56)' : 'rgba(232,247,255,0.52)');
  bandGrad.addColorStop(1, isSunset ? 'rgba(255,225,180,0.40)' : 'rgba(255,255,255,0.42)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(0, h * 0.41, w, h * 0.10);

  // Subtle dark urban skyline reflection silhouettes along horizon line (creates authentic glass & fender striping!)
  const silRand = seededRand(isSunset ? 555 : 222);
  ctx.fillStyle = isSunset ? 'rgba(28, 16, 28, 0.72)' : 'rgba(22, 34, 48, 0.62)';
  for (let bx = 0; bx < w; bx += 18 + Math.floor(silRand() * 26)) {
    const bw = 12 + silRand() * 24;
    const bh = 8 + silRand() * 34;
    ctx.fillRect(bx, h * 0.505 - bh * 0.35, bw, bh);
  }

  // Layered wispy atmospheric clouds with crisp sunlit highlights for rolling car-hood reflections
  const rand = seededRand(isSunset ? 777 : 333);
  for (let i = 0; i < 52; i++) {
    const cx = rand() * w;
    const cy = h * (0.14 + rand() * 0.30);
    const rx = 50 + rand() * 165;
    const ry = 7 + rand() * 20;

    // Darker upper cloud body
    const cgTop = ctx.createRadialGradient(cx, cy - ry * 0.25, 4, cx, cy, rx);
    if (isSunset) {
      cgTop.addColorStop(0, 'rgba(72, 44, 72, 0.34)');
      cgTop.addColorStop(0.55, 'rgba(130, 62, 76, 0.18)');
      cgTop.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      cgTop.addColorStop(0, 'rgba(255, 255, 255, 0.76)');
      cgTop.addColorStop(0.55, 'rgba(218, 238, 255, 0.30)');
      cgTop.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cgTop;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Warm rim-lit bottom edge at sunset
    if (isSunset) {
      const cgRim = ctx.createRadialGradient(cx, cy + ry * 0.35, 3, cx, cy + ry * 0.3, rx * 0.85);
      cgRim.addColorStop(0, 'rgba(255, 212, 146, 0.52)');
      cgRim.addColorStop(0.55, 'rgba(244, 118, 74, 0.22)');
      cgRim.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save();
      ctx.translate(cx, cy + 4);
      ctx.scale(1, (ry * 0.55) / rx);
      ctx.fillStyle = cgRim;
      ctx.beginPath();
      ctx.arc(0, 0, rx * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Soft overhead studio-like daylight fill strip so car roofs & hoods always catch a sleek specular ribbon
  const topStrip = ctx.createLinearGradient(0, h * 0.08, 0, h * 0.22);
  topStrip.addColorStop(0, 'rgba(255,255,255,0)');
  topStrip.addColorStop(0.5, isSunset ? 'rgba(255,198,148,0.22)' : 'rgba(240,250,255,0.28)');
  topStrip.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = topStrip;
  ctx.fillRect(0, h * 0.08, w, h * 0.14);

  // Horizon bright glow band centered where the sun sits + sharp solar specular hotspot
  const sunU = isSunset ? w * 0.5 : w * 0.35;
  const sunV = isSunset ? h * 0.47 : h * 0.28;
  const sunGrad = ctx.createRadialGradient(sunU, sunV, 4, sunU, sunV, 250);
  sunGrad.addColorStop(0, 'rgba(255, 255, 245, 1.0)');
  sunGrad.addColorStop(0.06, 'rgba(255, 248, 218, 0.96)');
  sunGrad.addColorStop(0.16, isSunset ? 'rgba(255, 184, 96, 0.78)' : 'rgba(255, 246, 200, 0.64)');
  sunGrad.addColorStop(0.48, isSunset ? 'rgba(244, 102, 56, 0.32)' : 'rgba(180, 224, 255, 0.22)');
  sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle crisp horizontal anamorphic reflection stripe for PMREM automotive & glass highlights
  const anam = ctx.createLinearGradient(0, h * 0.44, 0, h * 0.51);
  anam.addColorStop(0, 'rgba(255,230,190,0)');
  anam.addColorStop(0.5, isSunset ? 'rgba(255,220,165,0.38)' : 'rgba(235,248,255,0.30)');
  anam.addColorStop(1, 'rgba(255,230,190,0)');
  ctx.fillStyle = anam;
  ctx.fillRect(0, h * 0.44, w, h * 0.07);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}

/**
 * Radial soft shadow sprite anchored under vehicles so cars always look
 * grounded even on Low quality mobile GPUs without shadow maps.
 */
export function createContactShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 128, 18, 64, 128, 120);
  g.addColorStop(0, 'rgba(0,0,0,0.88)');
  g.addColorStop(0.55, 'rgba(0,0,0,0.52)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.translate(64, 128);
  ctx.scale(0.56, 1.0);
  ctx.translate(-64, -128);
  ctx.fillStyle = g;
  ctx.fillRect(-40, 0, 208, 256);
  ctx.restore();
  return new THREE.CanvasTexture(c);
}

/**
 * Radial glow sprite for brake lights, headlights, sun halo, and street lamps.
 */
export function createGlowTexture(innerColor = '#ffffff', outerColor = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.32, innerColor.replace(/[\d.]+\)$/, '0.65)').includes('rgba') ? innerColor : outerColor);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Racing stripe overlay / simple coin icon face texture.
 */
export function createCoinTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 64);
  g.addColorStop(0, '#ffe885');
  g.addColorStop(0.75, '#f5a600');
  g.addColorStop(1, '#b56e00');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(64, 64, 62, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#fff3b0';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(64, 64, 46, 0, Math.PI * 2);
  ctx.stroke();

  // Embossed chevron apex emblem
  ctx.fillStyle = '#8f5200';
  ctx.beginPath();
  ctx.moveTo(64, 34);
  ctx.lineTo(88, 84);
  ctx.lineTo(74, 84);
  ctx.lineTo(64, 60);
  ctx.lineTo(54, 84);
  ctx.lineTo(40, 84);
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Overhead highway gantry sign texture.
 */
export function createGantrySignTexture(textLeft = 'APEX HWY', textRight = 'EXIT 4.2 KM') {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 128;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#0c3b2e';
  ctx.fillRect(0, 0, 768, 128);
  ctx.strokeStyle = '#e8f4ef';
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 752, 112);

  ctx.fillStyle = '#f5a600';
  ctx.fillRect(16, 16, 736, 14);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(textLeft, 34, 76, 360);

  ctx.fillStyle = '#8be9d0';
  ctx.font = '600 28px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(textRight, 732, 76, 310);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Lightweight 2x2 diagonal carbon-fiber weave texture for splitters, wings, diffusers, and skirts.
 */
export function createCarbonTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#141820';
  ctx.fillRect(0, 0, 64, 64);

  const step = 8;
  for (let y = 0; y < 64; y += step) {
    for (let x = 0; x < 64; x += step) {
      const diag = ((x + y) / step) % 2 === 0;
      ctx.fillStyle = diag ? '#252b36' : '#0f1218';
      ctx.fillRect(x, y, step, step);
      ctx.fillStyle = diag ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y, step * 0.5, step * 0.5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

/**
 * Perforated & slotted sport brake disc rotor texture.
 */
export function createBrakeRotorTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const cx = 64;
  const cy = 64;

  const g = ctx.createRadialGradient(cx, cy, 14, cx, cy, 62);
  g.addColorStop(0, '#2a303a');
  g.addColorStop(0.35, '#8c96a4');
  g.addColorStop(0.88, '#aeb8c6');
  g.addColorStop(1, '#4a5260');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle radial brushed rings
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  for (let r = 24; r < 58; r += 3) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  // Cross-drilled ventilation holes
  ctx.fillStyle = '#181d24';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    for (const r of [34, 44, 52]) {
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a + r * 0.015) * r, cy + Math.sin(a + r * 0.015) * r, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Fake volumetric headlight ground-cast beam pool texture (zero SpotLight cost!).
 */
export function createHeadlightBeamTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);

  // Twin overlapping soft beams extending forward (-Z = top of canvas)
  for (const cx of [78, 178]) {
    const grad = ctx.createRadialGradient(cx, 480, 10, cx, 260, 260);
    grad.addColorStop(0.0, 'rgba(255, 250, 228, 0.72)');
    grad.addColorStop(0.28, 'rgba(235, 245, 255, 0.34)');
    grad.addColorStop(0.68, 'rgba(210, 232, 255, 0.10)');
    grad.addColorStop(1.0, 'rgba(200, 225, 255, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx - 24, 505);
    ctx.lineTo(cx - 98, 24);
    ctx.lineTo(cx + 98, 24);
    ctx.lineTo(cx + 24, 505);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Soft elongated rear brake/taillight reflection wash on asphalt.
 */
export function createTaillightPoolTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  for (const cx of [84, 172]) {
    ctx.save();
    ctx.translate(cx, 128);
    ctx.scale(0.68, 1.0);
    const g = ctx.createRadialGradient(0, -28, 4, 0, 0, 108);
    g.addColorStop(0.0, 'rgba(255, 42, 62, 0.78)');
    g.addColorStop(0.35, 'rgba(255, 22, 46, 0.30)');
    g.addColorStop(0.75, 'rgba(255, 10, 25, 0.06)');
    g.addColorStop(1.0, 'rgba(255, 10, 25, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, 108, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Higher-detail Open World city avenue PBR maps (color + roughness + bump)
 * with curb gutters, tire tracks, mineral grain, and crisp amber double divider.
 */
export function createCityRoadTextures() {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  // Reuse fast tileable noise octaves (128 -> bilinear upsampled into 512)
  const nSize = 128;
  const nMacro = buildTileableNoise(nSize, 4, 4, 801);
  const nMid = buildTileableNoise(nSize, 10, 10, 823);
  const nFine = buildTileableNoise(nSize, 24, 24, 859);
  const wearL = buildPeriodicCurve(h, 6, 881);
  const wearR = buildPeriodicCurve(h, 6, 887);
  const grainRand = seededRand(808);

  const sampleN = (buf, nx, ny) => {
    const x = nx * nSize;
    const y = ny * nSize;
    const x0 = Math.floor(x) & 127;
    const y0 = Math.floor(y) & 127;
    const x1 = (x0 + 1) & 127;
    const y1 = (y0 + 1) & 127;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const a = buf[y0 * nSize + x0];
    const b = buf[y0 * nSize + x1];
    const cc = buf[y1 * nSize + x0];
    const d = buf[y1 * nSize + x1];
    return (a + (b - a) * fx) * (1 - fy) + (cc + (d - cc) * fx) * fy;
  };

  const curbPx = 22;
  const img = ctx.createImageData(w, h);
  const data = img.data;

  for (let y = 0; y < h; y++) {
    const ny = y / h;
    for (let x = 0; x < w; x++) {
      const nx = x / w;
      const m = sampleN(nMacro, nx, ny);
      const mid = sampleN(nMid, nx, ny);
      const fine = sampleN(nFine, nx, ny);
      const micro = (grainRand() - 0.5) * 8.5;
      const edgeDist = Math.min(x, w - 1 - x);
      let r;
      let g;
      let b;

      if (edgeDist < curbPx) {
        // Weathered architectural stone curb + recessed drainage gutter bevel
        const cs = (m - 0.5) * 16 + (mid - 0.5) * 10 + micro * 0.55;
        r = 104 + cs;
        g = 111 + cs;
        b = 122 + cs;
        if (edgeDist > curbPx - 5) {
          r += 16; g += 16; b += 18; // stone lip highlight
        }
      } else {
        // Rich mineral-slate urban asphalt (avoids flat crushed black so daylight sheen & grain read clearly!)
        const weather = (m - 0.5) * 18 + (mid - 0.5) * 11 + (fine - 0.5) * 6;
        r = 49 + weather + micro;
        g = 54 + weather + micro;
        b = 63 + weather + micro;

        // Smooth Gaussian tire paths for both lanes
        const isRight = x > w * 0.5;
        const lc = isRight ? w * 0.725 : w * 0.275;
        const mod = 0.72 + (isRight ? wearR[y] : wearL[y]) * 0.45;
        const dl = (x - (lc - 54)) / 30;
        const dr = (x - (lc + 54)) / 30;
        const tire = Math.exp(-dl * dl) + Math.exp(-dr * dr);
        r -= tire * 6.8 * mod;
        g -= tire * 6.8 * mod;
        b -= tire * 6.2 * mod;

        // Gutter ambient occlusion next to stone curbs
        const gd = edgeDist - curbPx;
        if (gd < 24) {
          const t = gd / 24;
          const ao = 0.62 + 0.38 * (t * (2 - t));
          r *= ao; g *= ao; b *= ao;
        }
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.max(8, Math.min(245, r));
      data[idx + 1] = Math.max(9, Math.min(245, g));
      data[idx + 2] = Math.max(12, Math.min(250, b));
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle sealed asphalt cracks & micro tar patch variation (breaks up tiling!)
  ctx.save();
  ctx.strokeStyle = 'rgba(14, 16, 20, 0.58)';
  ctx.lineWidth = 1.6;
  const crRand = seededRand(909);
  for (let i = 0; i < 6; i++) {
    let cx = 64 + crRand() * (w - 128);
    let cy = crRand() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let s = 0; s < 7; s++) {
      cx += (crRand() - 0.5) * 34;
      cy += (crRand() - 0.35) * 32;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }
  // Subtle rectangular asphalt repair patch
  ctx.fillStyle = 'rgba(20, 23, 28, 0.24)';
  ctx.fillRect(108, 180, 96, 72);
  ctx.restore();

  // Subtle stone curb joints (every 64px)
  for (let y = 0; y < h; y += 64) {
    ctx.fillStyle = 'rgba(18, 22, 28, 0.48)';
    ctx.fillRect(0, y, curbPx, 2);
    ctx.fillRect(w - curbPx, y, curbPx, 2);
  }

  // Crisp outer white boundary lines with faint dark edge halo
  for (const lx of [curbPx + 9, w - curbPx - 17]) {
    ctx.fillStyle = 'rgba(8, 10, 14, 0.34)';
    ctx.fillRect(lx - 2, 0, 12, h);
    ctx.fillStyle = '#dde4ec';
    ctx.fillRect(lx, 0, 8, h);
  }

  // Center double amber dashes (exact 4 periods per tile -> zero seam) + amber studs
  for (let y = 16; y < h; y += 128) {
    ctx.fillStyle = 'rgba(8, 10, 14, 0.34)';
    ctx.fillRect(w * 0.5 - 11, y - 1, 22, 74);
    ctx.fillStyle = '#e89d18';
    ctx.fillRect(w * 0.5 - 9, y, 6, 72);
    ctx.fillRect(w * 0.5 + 3, y, 6, 72);

    const studY = (y + 100) % h;
    ctx.fillStyle = 'rgba(10, 12, 16, 0.62)';
    ctx.fillRect(w * 0.5 - 3, studY - 4, 6, 8);
    ctx.fillStyle = '#ffcf5c';
    ctx.fillRect(w * 0.5 - 1.8, studY - 2.4, 3.6, 4.8);
  }

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 4;

  // Higher matte mineral roughness (stops asphalt from looking like shiny plastic in daylight!)
  const rs = 256;
  const rc = document.createElement('canvas');
  rc.width = rs;
  rc.height = rs;
  const rctx = rc.getContext('2d');
  const rImg = rctx.createImageData(rs, rs);
  const rd = rImg.data;
  const rr = seededRand(812);
  for (let y = 0; y < rs; y++) {
    const ny = y / rs;
    for (let x = 0; x < rs; x++) {
      const nx = x / rs;
      const m = sampleN(nMacro, nx, ny);
      const mid = sampleN(nMid, nx, ny);
      const ed = Math.min(x, rs - 1 - x);
      let val;
      if (ed < 11) {
        val = 236 + (m - 0.5) * 14;
      } else {
        val = 220 + (m - 0.5) * 32 + (mid - 0.5) * 18 + (rr() - 0.5) * 12;
        const isRight = x > rs * 0.5;
        const lc = isRight ? rs * 0.725 : rs * 0.275;
        const dl = (x - (lc - 27)) / 16;
        const dr = (x - (lc + 27)) / 16;
        // Worn tire-track bands drop toward ~108-136 (0.42-0.53) so raking daylight catches subtle sheen!
        val -= Math.min(1, Math.exp(-dl * dl) + Math.exp(-dr * dr)) * 96;
      }
      const v = Math.max(92, Math.min(250, Math.round(val)));
      const idx = (y * rs + x) * 4;
      rd[idx] = v; rd[idx + 1] = v; rd[idx + 2] = v; rd[idx + 3] = 255;
    }
  }
  rctx.putImageData(rImg, 0, 0);
  // Subtle sealed asphalt crack sheen + retro-reflective edge lines
  rctx.fillStyle = 'rgb(96,96,96)';
  rctx.fillRect(15, 0, 4, rs);
  rctx.fillRect(rs - 19, 0, 4, rs);
  rctx.fillStyle = 'rgb(104,104,104)';
  rctx.fillRect(rs * 0.5 - 5, 0, 3, rs);
  rctx.fillRect(rs * 0.5 + 2, 0, 3, rs);

  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.colorSpace = THREE.NoColorSpace;
  roughMap.wrapS = THREE.ClampToEdgeWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 4;

  // Detailed mineral grain + hairline crack + patch seam height -> Sobel normal map (512x512)
  const hs = 512;
  const hc = document.createElement('canvas');
  hc.width = hs;
  hc.height = hs;
  const hctx = hc.getContext('2d');
  const hImg = hctx.createImageData(hs, hs);
  const hd = hImg.data;
  const rn = seededRand(818);
  for (let y = 0; y < hs; y++) {
    const ny = y / hs;
    for (let x = 0; x < hs; x++) {
      const nx = x / hs;
      const macro = sampleN(nMacro, nx, ny);
      const mid = sampleN(nMid, nx, ny);
      const fine = sampleN(nFine, nx, ny);
      const ed = Math.min(x, hs - 1 - x);
      let hv = 128 + (macro - 0.5) * 18 + (mid - 0.5) * 20 + (fine - 0.5) * 20 + (rn() - 0.5) * 15;
      if (rn() < 0.022) hv -= 16;
      if (rn() < 0.015) hv += 14;
      if (ed < 22) hv += 42; // raised stone curb
      else if (ed < 30) hv -= 26; // crisp gutter trough
      else {
        const isRight = x > hs * 0.5;
        const lc = isRight ? hs * 0.725 : hs * 0.275;
        const dl = (x - (lc - 54)) / 32;
        const dr = (x - (lc + 54)) / 32;
        hv -= Math.min(1, Math.exp(-dl * dl) + Math.exp(-dr * dr)) * 14;
      }
      const v = Math.max(0, Math.min(255, Math.round(hv)));
      const idx = (y * hs + x) * 4;
      hd[idx] = v; hd[idx + 1] = v; hd[idx + 2] = v; hd[idx + 3] = 255;
    }
  }
  hctx.putImageData(hImg, 0, 0);

  // Subtle branching cracks + rectangular asphalt patch seam bevel
  const drawCityCrack = (sx, sy, len, ang, depth = 0) => {
    let cx = sx, cy = sy, a = ang;
    hctx.strokeStyle = 'rgba(24,24,24,0.88)';
    hctx.lineWidth = depth === 0 ? 2.2 : 1.2;
    hctx.beginPath();
    hctx.moveTo(cx, cy);
    const steps = Math.max(4, Math.floor(len / 10));
    for (let s = 0; s < steps; s++) {
      a += (rn() - 0.5) * 0.72;
      cx += Math.cos(a) * 10;
      cy += Math.sin(a) * 10;
      hctx.lineTo(cx, cy);
      if (depth === 0 && s > 2 && rn() < 0.25) {
        drawCityCrack(cx, cy, len * 0.45, a + (rn() > 0.5 ? 0.65 : -0.65), 1);
      }
    }
    hctx.stroke();
  };
  for (let i = 0; i < 9; i++) {
    drawCityCrack(64 + rn() * (hs - 128), 32 + rn() * (hs - 64), 48 + rn() * 68, rn() * Math.PI * 2, 0);
  }
  // Subtle rectangular repair patch seam
  hctx.strokeStyle = 'rgba(56,56,56,0.85)';
  hctx.lineWidth = 3;
  hctx.strokeRect(112, 160, 128, 96);
  // Subtle raised double-yellow centerlines & white edge lines
  hctx.fillStyle = 'rgb(162,162,162)';
  hctx.fillRect(30, 0, 8, hs);
  hctx.fillRect(hs - 38, 0, 8, hs);
  hctx.fillRect(hs * 0.5 - 10, 0, 6, hs);
  hctx.fillRect(hs * 0.5 + 4, 0, 6, hs);

  const normalMap = heightCanvasToNormalTexture(hc, 2.05, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping);
  normalMap.anisotropy = 4;

  const wetMap = createWetPuddleMask(256, 731, 2);

  return { colorMap, roughMap, normalMap, wetMap };
}

/**
 * Rich architectural concrete/granite sidewalk paver PBR texture set
 * (albedo + deeply beveled joint, pitted stone & hairline crack normal map).
 */
export function createSidewalkMaps() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = s; c.height = s;
  const ctx = c.getContext('2d');

  const hc = document.createElement('canvas');
  hc.width = s; hc.height = s;
  const hctx = hc.getContext('2d');

  const rc = document.createElement('canvas');
  rc.width = s; rc.height = s;
  const rctx = rc.getContext('2d');

  // Deep weathered matte mortar joint base
  ctx.fillStyle = '#6c737d';
  ctx.fillRect(0, 0, s, s);
  hctx.fillStyle = 'rgb(42,42,42)';
  hctx.fillRect(0, 0, s, s);
  rctx.fillStyle = 'rgb(246,246,246)';
  rctx.fillRect(0, 0, s, s);

  const rand = seededRand(444);
  const tile = 64;
  for (let row = 0; row < 4; row++) {
    const xOff = (row % 2) * 32;
    for (let col = -1; col < 5; col++) {
      const x = col * tile + xOff;
      const y = row * tile;
      const v = 148 + Math.floor(rand() * 30);
      const warm = Math.floor((rand() - 0.5) * 10);
      ctx.fillStyle = `rgb(${v + warm},${v + 2},${v + 5 - warm})`;
      ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      // Subtle top-left bevel highlight
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x + 2, y + 2, tile - 4, 2);
      ctx.fillRect(x + 2, y + 2, 2, tile - 4);

      const hv = 198 + Math.floor((rand() - 0.5) * 28);
      hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      // Worn granite paver faces subtly catch grazing sun (0.55-0.70 roughness!)
      const rv = 142 + Math.floor(rand() * 36);
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x + 3, y + 3, tile - 6, tile - 6);
      // Soft inner bevel ramp for realistic stone edges catching sunlight
      hctx.strokeStyle = 'rgb(148,148,148)';
      hctx.lineWidth = 2;
      hctx.strokeRect(x + 3, y + 3, tile - 6, tile - 6);
      rctx.strokeStyle = 'rgb(208,208,208)';
      rctx.lineWidth = 2;
      rctx.strokeRect(x + 3, y + 3, tile - 6, tile - 6);

      // Micro speckles & tactile stone pitting in color, height, and roughness
      for (let sp = 0; sp < 26; sp++) {
        const sx = x + 5 + rand() * (tile - 12);
        const sy = y + 5 + rand() * (tile - 12);
        const sv = 104 + Math.floor(rand() * 88);
        ctx.fillStyle = `rgba(${sv},${sv},${sv},0.18)`;
        ctx.fillRect(sx, sy, 2, 2);
        const hp = hv + (rand() > 0.5 ? 20 : -24);
        hctx.fillStyle = `rgb(${Math.max(60, Math.min(248, hp))},${Math.max(60, Math.min(248, hp))},${Math.max(60, Math.min(248, hp))})`;
        hctx.fillRect(sx, sy, 2, 2);
        const rpv = rv + (rand() > 0.5 ? 28 : -18);
        rctx.fillStyle = `rgb(${Math.max(115, Math.min(240, rpv))},${Math.max(115, Math.min(240, rpv))},${Math.max(115, Math.min(240, rpv))})`;
        rctx.fillRect(sx, sy, 2, 2);
      }
      // Occasional subtle diagonal hairline stone crack
      if (rand() < 0.20) {
        hctx.strokeStyle = 'rgba(65,65,65,0.85)';
        hctx.lineWidth = 1.2;
        rctx.strokeStyle = 'rgba(244,244,244,0.9)';
        rctx.lineWidth = 1.2;
        const y0 = y + 10 + rand() * 32;
        const y1 = y + 18 + rand() * 24;
        const y2 = y + 12 + rand() * 36;
        hctx.beginPath();
        hctx.moveTo(x + 8, y0);
        hctx.lineTo(x + 32, y1);
        hctx.lineTo(x + 54, y2);
        hctx.stroke();
        rctx.beginPath();
        rctx.moveTo(x + 8, y0);
        rctx.lineTo(x + 32, y1);
        rctx.lineTo(x + 54, y2);
        rctx.stroke();
      }
    }
  }

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 4;

  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.colorSpace = THREE.NoColorSpace;
  roughMap.wrapS = THREE.RepeatWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;
  roughMap.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(hc, 2.25, THREE.RepeatWrapping, THREE.RepeatWrapping);
  normalMap.anisotropy = 4;

  return { colorMap, roughMap, normalMap };
}

/**
 * Sunlit architectural concrete sidewalk paver tile texture for waterfront boardwalks & park paths.
 */
export function createSidewalkTexture() {
  return createSidewalkMaps().colorMap;
}

/**
 * Crisp zebra crosswalk texture overlay for city intersections.
 */
export function createCrosswalkTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 64);
  ctx.fillStyle = 'rgba(238, 243, 248, 0.85)';
  for (let x = 14; x < 244; x += 28) {
    ctx.fillRect(x, 6, 15, 52);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Lightweight scrolling coastal bay water shimmer texture (zero shader cost).
 */
export function createWaterTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0c5c78';
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(909);
  for (let i = 0; i < 180; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 12 + rand() * 26;
    const h = 2 + rand() * 4;
    ctx.fillStyle = rand() > 0.45
      ? 'rgba(135, 224, 248, 0.16)'
      : 'rgba(6, 40, 56, 0.24)';
    ctx.fillRect(x, y, w, h);
    // Seamless wrap
    if (x + w > 256) ctx.fillRect(x - 256, y, w, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 18);
  return tex;
}

/**
 * Tiered racing grandstand seating & spectator texture.
 */
export function createGrandstandTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#18202e';
  ctx.fillRect(0, 0, 512, 128);

  const rand = seededRand(612);
  const crowdCols = ['#d9382e', '#00d8f5', '#f5a600', '#eef3f8', '#2a66cc', '#ff6b35', '#1d2738'];
  for (let r = 0; r < 10; r++) {
    const y = 8 + r * 11;
    ctx.fillStyle = r % 2 === 0 ? '#243044' : '#1b2435';
    ctx.fillRect(0, y, 512, 8);
    // Colorful tiny crowd heads & jackets
    for (let x = 6; x < 508; x += 6) {
      if ((Math.floor(x / 64) > 0) && (x % 64 < 8)) continue; // stair aisle
      if (rand() < 0.72) {
        ctx.fillStyle = crowdCols[Math.floor(rand() * crowdCols.length)];
        ctx.fillRect(x, y + 1, 4, 5);
      }
    }
  }
  // Vertical concrete stairways
  ctx.fillStyle = '#4e5a6b';
  for (let x = 60; x < 500; x += 64) {
    ctx.fillRect(x, 0, 8, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

