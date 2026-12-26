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
  tex.wrapS = wrapS;
  tex.wrapT = wrapT;
  return tex;
}

/**
 * High-detail 4-lane asphalt road PBR texture set with readable mineral grain,
 * tire wear sheen, tar seams, rumble curbs, shoulder AO, and tangent-space normalMap.
 */
export function createRoadTextures(isTwoWay = false) {
  const w = 1024;
  const h = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  // Crisp readable mid-charcoal asphalt (never crushed to pure black!)
  ctx.fillStyle = '#3c414d';
  ctx.fillRect(0, 0, w, h);

  // Lighter concrete/gravel shoulder margins
  const shoulderPx = Math.floor(w * (1.8 / 18.0));
  ctx.fillStyle = '#4e5563';
  ctx.fillRect(0, 0, shoulderPx, h);
  ctx.fillRect(w - shoulderPx, 0, shoulderPx, h);

  // Drainage gutter seam along barrier base
  ctx.fillStyle = 'rgba(18, 22, 28, 0.65)';
  ctx.fillRect(0, 0, 16, h);
  ctx.fillRect(w - 16, 0, 16, h);

  const roadStart = shoulderPx;
  const roadEnd = w - shoulderPx;
  const roadSpan = roadEnd - roadStart;
  const lanePx = roadSpan / 4;

  // Tire wear tracks & subtle center oil strip per lane
  for (let i = 0; i < 4; i++) {
    const cx = roadStart + lanePx * (i + 0.5);
    const trackGrad = ctx.createLinearGradient(cx - lanePx * 0.46, 0, cx + lanePx * 0.46, 0);
    trackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    trackGrad.addColorStop(0.22, 'rgba(18,22,30,0.44)');
    trackGrad.addColorStop(0.36, 'rgba(0,0,0,0)');
    trackGrad.addColorStop(0.50, 'rgba(26,30,40,0.20)');
    trackGrad.addColorStop(0.64, 'rgba(0,0,0,0)');
    trackGrad.addColorStop(0.78, 'rgba(18,22,30,0.44)');
    trackGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = trackGrad;
    ctx.fillRect(cx - lanePx * 0.48, 0, lanePx * 0.96, h);
  }

  // Tactile mineral aggregate speckle (visible even on mid-range mobile screens!)
  const rand = seededRand(42);
  for (let i = 0; i < 32000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const bright = rand() > 0.46;
    const alpha = 0.06 + rand() * 0.12;
    const size = rand() > 0.72 ? 2 : 1;
    ctx.fillStyle = bright
      ? `rgba(218,226,238,${alpha})`
      : `rgba(14,17,22,${alpha + 0.05})`;
    ctx.fillRect(x, y, size, size);
  }

  // Longitudinal cold-joint seams & realistic tar repair patches
  for (let s = 0; s < 3; s++) {
    const sx = roadStart + lanePx * (s + 1);
    ctx.fillStyle = 'rgba(20,23,28,0.45)';
    ctx.fillRect(sx - 3, 0, 6, h);
  }
  ctx.fillStyle = 'rgba(34, 38, 46, 0.42)';
  ctx.fillRect(roadStart + lanePx * 0.14, 190, lanePx * 0.72, 110);
  ctx.fillRect(roadStart + lanePx * 2.18, 650, lanePx * 0.68, 130);

  // Subtle tar-sealed cracks
  ctx.strokeStyle = 'rgba(14, 17, 22, 0.50)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 8; k++) {
    let cx = roadStart + rand() * roadSpan;
    let cy = rand() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let st = 0; st < 7; st++) {
      cx += (rand() - 0.5) * 30;
      cy += 18 + rand() * 24;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Baked ambient occlusion right beside concrete barriers
  const leftAO = ctx.createLinearGradient(0, 0, shoulderPx + 24, 0);
  leftAO.addColorStop(0, 'rgba(0,0,0,0.48)');
  leftAO.addColorStop(0.65, 'rgba(0,0,0,0.12)');
  leftAO.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = leftAO;
  ctx.fillRect(0, 0, shoulderPx + 24, h);

  const rightAO = ctx.createLinearGradient(w, 0, w - shoulderPx - 24, 0);
  rightAO.addColorStop(0, 'rgba(0,0,0,0.48)');
  rightAO.addColorStop(0.65, 'rgba(0,0,0,0.12)');
  rightAO.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = rightAO;
  ctx.fillRect(w - shoulderPx - 24, 0, shoulderPx + 24, h);

  // Outer rumble strips (alternating crisp red/white racing curbs)
  const stripeH = 64;
  for (let y = 0; y < h; y += stripeH) {
    const isAlt = ((y / stripeH) % 2) === 0;
    ctx.fillStyle = isAlt ? 'rgba(240, 244, 248, 0.94)' : 'rgba(218, 52, 44, 0.90)';
    ctx.fillRect(roadStart - 22, y, 16, stripeH);
    ctx.fillRect(roadEnd + 6, y, 16, stripeH);
  }

  // Solid crisp outer lane boundary lines
  ctx.fillStyle = '#f5f8fc';
  ctx.fillRect(roadStart - 2, 0, 12, h);
  ctx.fillRect(roadEnd - 10, 0, 12, h);

  // Inner lane dividers
  for (let i = 1; i < 4; i++) {
    const x = roadStart + lanePx * i;
    if (isTwoWay && i === 2) {
      ctx.fillStyle = '#f7ae12';
      ctx.fillRect(x - 10, 0, 7, h);
      ctx.fillRect(x + 3, 0, 7, h);
    } else {
      ctx.fillStyle = 'rgba(246, 249, 252, 0.95)';
      const dashLen = 112;
      const dashGap = 144;
      for (let y = 24; y < h; y += dashLen + dashGap) {
        ctx.fillRect(x - 5, y, 10, dashLen);
      }
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 8;

  // High-contrast roughness map (glossy worn tire tracks reflect sunset sky sharply!)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#c8c8c8';
  rctx.fillRect(0, 0, 512, 512);
  const sh512 = (shoulderPx / w) * 512;
  const lane512 = ((roadSpan / w) * 512) / 4;
  for (let i = 0; i < 4; i++) {
    const cx = sh512 + lane512 * (i + 0.5);
    rctx.fillStyle = '#484848'; // glossy tire ruts catch sky & car tail reflections
    rctx.fillRect(cx - 26, 0, 18, 512);
    rctx.fillRect(cx + 8, 0, 18, 512);
    rctx.fillStyle = '#6c6c6c';
    rctx.fillRect(cx - 7, 0, 14, 512);
  }
  const randR = seededRand(99);
  for (let i = 0; i < 8000; i++) {
    const v = 105 + Math.floor(randR() * 120);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(randR() * 512, randR() * 512, 2, 2);
  }
  rctx.fillStyle = '#383838'; // reflective thermoplastic road paint
  rctx.fillRect(sh512 - 1, 0, 7, 512);
  rctx.fillRect(512 - sh512 - 6, 0, 7, 512);

  const roughMap = new THREE.CanvasTexture(roughCanvas);
  roughMap.wrapS = THREE.ClampToEdgeWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;

  // Height canvas -> Sobel tangent-space normalMap + bumpMap
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  const randB = seededRand(202);
  for (let i = 0; i < 16000; i++) {
    const v = 64 + Math.floor(randB() * 128);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(randB() * 512, randB() * 512, 2, 2);
  }
  for (let s = 0; s < 3; s++) {
    const sx = sh512 + lane512 * (s + 1);
    bctx.fillStyle = '#404040';
    bctx.fillRect(sx - 2, 0, 4, 512);
  }
  for (let y = 0; y < 512; y += 32) {
    bctx.fillStyle = (y / 32) % 2 === 0 ? '#f0f0f0' : '#a0a0a0';
    bctx.fillRect(sh512 - 11, y, 8, 32);
    bctx.fillRect(512 - sh512 + 3, y, 8, 32);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 1.85, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping);

  return { colorMap, roughMap, normalMap, bumpMap };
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
 * Generates 5 distinct modern architectural facade PBR sets:
 *  0: Coastal Blue Glass Curtain Wall
 *  1: Warm Travertine Stone & Recessed Ribbon Windows
 *  2: Dark Bronze Vertical-Fin High-Rise
 *  3: Brushed Silver Aluminum Corporate Tower
 *  4: Modern Concrete & Terracotta Balcony Mid-Rise
 * Separating emissiveMap from colorMap ensures ONLY lit windows glow (never blank walls!).
 */
export function createBuildingMaterialMaps(variant = 0) {
  const w = 256;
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

  const rc = document.createElement('canvas');
  rc.width = 128;
  rc.height = 256;
  const rctx = rc.getContext('2d');
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, 128, 256);

  const hc = document.createElement('canvas');
  hc.width = 128;
  hc.height = 256;
  const hctx = hc.getContext('2d');
  hctx.fillStyle = '#d8d8d8'; // raised mullions/walls
  hctx.fillRect(0, 0, 128, 256);

  const styles = [
    { name: 'glassBlue', wall: '#283d54', band: '#426080', mullion: '#1d2d40', glassA: '#1d3c5c', glassB: '#3b6b94', warm: '#ffd98e', cool: '#9ce6ff', rows: 22, cols: 8, roughWall: '#7c7c7c', metal: true },
    { name: 'stone',     wall: '#9b8f7e', band: '#b5a894', mullion: '#7d7264', glassA: '#2b3e52', glassB: '#486882', warm: '#ffd285', cool: '#cde8ff', rows: 16, cols: 6, roughWall: '#e2e2e2', metal: false },
    { name: 'bronze',    wall: '#3a302d', band: '#5c4b42', mullion: '#28201d', glassA: '#262f3e', glassB: '#495a74', warm: '#ffc978', cool: '#a8d6f5', rows: 24, cols: 10, roughWall: '#888888', metal: true },
    { name: 'silver',    wall: '#7e8999', band: '#a0abbc', mullion: '#5a6473', glassA: '#233b54', glassB: '#4a7090', warm: '#ffe0a2', cool: '#88e2ff', rows: 20, cols: 8, roughWall: '#6a6a6a', metal: true },
    { name: 'concrete',  wall: '#8c6d5c', band: '#a68776', mullion: '#684f42', glassA: '#253445', glassB: '#465e73', warm: '#ffd488', cool: '#b4e4ff', rows: 14, cols: 5, roughWall: '#dcdcdc', metal: false }
  ];
  const st = styles[variant % styles.length];
  ctx.fillStyle = st.wall;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical sky-reflection gradient + base grounding AO
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(210, 230, 255, 0.14)');
  vGrad.addColorStop(0.55, 'rgba(255, 190, 145, 0.06)');
  vGrad.addColorStop(1, 'rgba(0, 0, 0, 0.28)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(0, 0, w, h);

  const rowH = h / st.rows;
  const colW = w / st.cols;
  const rand = seededRand(500 + variant * 137);

  for (let r = 0; r < st.rows; r++) {
    const y = r * rowH;
    const isMech = (r === 1 || r === Math.floor(st.rows * 0.55));
    const isLobby = r === st.rows - 1;

    // Cornice / floor slab band
    ctx.fillStyle = isMech ? '#2a303a' : st.band;
    ctx.fillRect(0, y, w, isMech ? rowH * 0.65 : (st.metal ? 4 : 7));
    rctx.fillStyle = st.roughWall;
    rctx.fillRect(0, y * 0.5, 128, 4);

    // Horizontal louver highlight on stone/concrete mid-rises
    if (!st.metal) {
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.fillRect(0, y + 1, w, 2);
    }

    const floorLitChance = rand() * 0.42;
    for (let col = 0; col < st.cols; col++) {
      const padX = st.metal ? 3 : 5;
      const x = col * colW + padX;
      const winW = colW - padX * 2;
      const winH = rowH - (st.metal ? 7 : 10);
      const wy = y + (st.metal ? 5 : 8);

      if (isMech) {
        ctx.fillStyle = '#181c22';
        ctx.fillRect(x, wy, winW, winH * 0.6);
        hctx.fillStyle = '#383838';
        hctx.fillRect(x * 0.5, wy * 0.5, winW * 0.5, winH * 0.3);
        continue;
      }

      const roll = rand() + floorLitChance;
      if (isLobby) {
        ctx.fillStyle = '#ffe1a4';
        ectx.fillStyle = 'rgba(255, 214, 138, 0.88)';
        ectx.fillRect(x, wy, winW, winH);
      } else if (roll > 0.90) {
        const glow = rand() > 0.32 ? st.warm : st.cool;
        ctx.fillStyle = glow;
        ectx.fillStyle = glow;
        ectx.fillRect(x, wy, winW, winH);
      } else if (roll > 0.62) {
        ctx.fillStyle = st.glassB;
      } else {
        ctx.fillStyle = st.glassA;
      }
      ctx.fillRect(x, wy, winW, winH);

      // Subtle interior curtain/blinds texture & diagonal sky glint
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(x, wy, winW * 0.36, winH * 0.42);
      ctx.fillStyle = 'rgba(10,16,24,0.28)';
      ctx.fillRect(x, wy, winW, 3);

      // Roughness: crisp glossy glass pane
      rctx.fillStyle = '#1f1f1f';
      rctx.fillRect(x * 0.5, wy * 0.5, winW * 0.5, winH * 0.5);

      // Height: recessed window frame -> catches raking sunset light cleanly!
      hctx.fillStyle = '#484848';
      hctx.fillRect(x * 0.5, wy * 0.5, winW * 0.5, winH * 0.5);
    }
  }

  // Structural corner pilasters
  ctx.fillStyle = st.mullion;
  ctx.fillRect(0, 0, 10, h);
  ctx.fillRect(w - 10, 0, 10, h);

  // Dark subtle ambient occlusion at ground contact
  const baseAO = ctx.createLinearGradient(0, h - 56, 0, h);
  baseAO.addColorStop(0, 'rgba(0,0,0,0)');
  baseAO.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = baseAO;
  ctx.fillRect(0, h - 56, w, 56);

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.wrapS = THREE.RepeatWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;

  const normalMap = heightCanvasToNormalTexture(hc, 2.2);

  return { colorMap, emissiveMap, roughMap, normalMap };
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
  grad.addColorStop(0.28, envConfig.skyMid);
  grad.addColorStop(0.47, envConfig.skyHorizon);
  grad.addColorStop(0.525, envConfig.skyLow);
  grad.addColorStop(0.60, isSunset ? '#4c2c38' : '#7ba6c2');
  grad.addColorStop(0.72, isSunset ? '#201a28' : '#3a4f5e');
  grad.addColorStop(1.0, '#0d1118');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crisp subtle horizon atmospheric glow band
  const bandGrad = ctx.createLinearGradient(0, h * 0.42, 0, h * 0.56);
  bandGrad.addColorStop(0, 'rgba(255,200,140,0)');
  bandGrad.addColorStop(0.5, isSunset ? 'rgba(255,155,90,0.34)' : 'rgba(235,248,255,0.32)');
  bandGrad.addColorStop(1, 'rgba(255,200,140,0)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(0, h * 0.42, w, h * 0.14);

  // Layered wispy atmospheric clouds with sunlit rim undersides
  const rand = seededRand(isSunset ? 777 : 333);
  for (let i = 0; i < 52; i++) {
    const cx = rand() * w;
    const cy = h * (0.16 + rand() * 0.30);
    const rx = 50 + rand() * 165;
    const ry = 7 + rand() * 20;

    // Darker upper cloud body
    const cgTop = ctx.createRadialGradient(cx, cy - ry * 0.25, 4, cx, cy, rx);
    if (isSunset) {
      cgTop.addColorStop(0, 'rgba(72, 44, 72, 0.34)');
      cgTop.addColorStop(0.55, 'rgba(130, 62, 76, 0.18)');
      cgTop.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      cgTop.addColorStop(0, 'rgba(255, 255, 255, 0.50)');
      cgTop.addColorStop(0.6, 'rgba(210, 232, 248, 0.20)');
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
      cgRim.addColorStop(0, 'rgba(255, 198, 128, 0.38)');
      cgRim.addColorStop(0.55, 'rgba(244, 118, 74, 0.16)');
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

  // Horizon bright glow band centered where the sun sits
  const sunU = isSunset ? w * 0.5 : w * 0.35;
  const sunV = isSunset ? h * 0.48 : h * 0.30;
  const sunGrad = ctx.createRadialGradient(sunU, sunV, 6, sunU, sunV, 240);
  sunGrad.addColorStop(0, 'rgba(255, 252, 232, 0.98)');
  sunGrad.addColorStop(0.14, isSunset ? 'rgba(255, 184, 96, 0.72)' : 'rgba(255, 246, 200, 0.54)');
  sunGrad.addColorStop(0.48, isSunset ? 'rgba(244, 102, 56, 0.28)' : 'rgba(180, 224, 255, 0.18)');
  sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal anamorphic sunset reflection stripe for PMREM car highlights
  if (isSunset) {
    const anam = ctx.createLinearGradient(0, h * 0.44, 0, h * 0.52);
    anam.addColorStop(0, 'rgba(255,190,120,0)');
    anam.addColorStop(0.5, 'rgba(255,215,155,0.28)');
    anam.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = anam;
    ctx.fillRect(0, h * 0.44, w, h * 0.08);
  }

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

  // Readable charcoal asphalt (no crushed black!)
  ctx.fillStyle = '#3b414e';
  ctx.fillRect(0, 0, w, h);

  // Raised concrete curb stone edge strips
  ctx.fillStyle = '#7c8594';
  ctx.fillRect(0, 0, 18, h);
  ctx.fillRect(w - 18, 0, 18, h);
  ctx.fillStyle = 'rgba(18,22,28,0.58)';
  ctx.fillRect(18, 0, 10, h);
  ctx.fillRect(w - 28, 0, 10, h);

  // Subtle tire wear tracks per lane
  for (const lx of [w * 0.27, w * 0.73]) {
    const tg = ctx.createLinearGradient(lx - 78, 0, lx + 78, 0);
    tg.addColorStop(0, 'rgba(0,0,0,0)');
    tg.addColorStop(0.26, 'rgba(16,20,28,0.40)');
    tg.addColorStop(0.5, 'rgba(0,0,0,0)');
    tg.addColorStop(0.74, 'rgba(16,20,28,0.40)');
    tg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = tg;
    ctx.fillRect(lx - 80, 0, 160, h);
  }

  // Tactile mineral grain
  const rand = seededRand(808);
  for (let i = 0; i < 12000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const bright = rand() > 0.48;
    ctx.fillStyle = bright ? 'rgba(218,226,238,0.09)' : 'rgba(14,17,22,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Concrete curb expansion seams
  ctx.fillStyle = 'rgba(20,24,30,0.42)';
  for (let y = 0; y < h; y += 64) {
    ctx.fillRect(0, y, 18, 3);
    ctx.fillRect(w - 18, y, 18, 3);
  }

  // Crisp outer white lines
  ctx.fillStyle = 'rgba(246,249,252,0.95)';
  ctx.fillRect(28, 0, 8, h);
  ctx.fillRect(w - 36, 0, 8, h);

  // Center double amber dashes
  ctx.fillStyle = '#f7ae12';
  for (let y = 16; y < h; y += 128) {
    ctx.fillRect(w * 0.5 - 9, y, 6, 72);
    ctx.fillRect(w * 0.5 + 3, y, 6, 72);
  }

  const colorMap = new THREE.CanvasTexture(c);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.ClampToEdgeWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.anisotropy = 4;

  // High-contrast roughness map
  const rc = document.createElement('canvas');
  rc.width = 256;
  rc.height = 256;
  const rctx = rc.getContext('2d');
  rctx.fillStyle = '#c4c4c4';
  rctx.fillRect(0, 0, 256, 256);
  for (const lx of [69, 187]) {
    rctx.fillStyle = '#4c4c4c';
    rctx.fillRect(lx - 22, 0, 14, 256);
    rctx.fillRect(lx + 8, 0, 14, 256);
  }
  const roughMap = new THREE.CanvasTexture(rc);
  roughMap.wrapS = THREE.ClampToEdgeWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;

  // Height -> normal map
  const hc = document.createElement('canvas');
  hc.width = 256;
  hc.height = 256;
  const hctx = hc.getContext('2d');
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, 256, 256);
  hctx.fillStyle = '#e0e0e0';
  hctx.fillRect(0, 0, 10, 256);
  hctx.fillRect(246, 0, 10, 256);
  const randN = seededRand(818);
  for (let i = 0; i < 6000; i++) {
    const v = 70 + Math.floor(randN() * 116);
    hctx.fillStyle = `rgb(${v},${v},${v})`;
    hctx.fillRect(randN() * 256, randN() * 256, 2, 2);
  }
  const normalMap = heightCanvasToNormalTexture(hc, 1.6, THREE.ClampToEdgeWrapping, THREE.RepeatWrapping);

  return { colorMap, roughMap, normalMap };
}

/**
 * Sunlit architectural concrete sidewalk paver tile texture for waterfront boardwalks & park paths.
 */
export function createSidewalkTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9aa3b0';
  ctx.fillRect(0, 0, 256, 256);

  const rand = seededRand(444);
  for (let y = 0; y < 256; y += 64) {
    for (let x = 0; x < 256; x += 64) {
      const v = 138 + Math.floor(rand() * 28);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
      ctx.fillRect(x + 2, y + 2, 60, 60);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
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

