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
 * High-detail 4-lane asphalt road texture with shoulders, rumble strips,
 * subtle tire tracks, fine aggregate grain, and crisp markings.
 */
export function createRoadTextures(isTwoWay = false) {
  const w = 1024;
  const h = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d');

  // Base dark asphalt
  ctx.fillStyle = '#252932';
  ctx.fillRect(0, 0, w, h);

  // Subtle shoulder tone (left and right outer margins)
  const shoulderPx = Math.floor(w * (1.8 / 18.0));
  ctx.fillStyle = '#2d313a';
  ctx.fillRect(0, 0, shoulderPx, h);
  ctx.fillRect(w - shoulderPx, 0, shoulderPx, h);

  const roadStart = shoulderPx;
  const roadEnd = w - shoulderPx;
  const roadSpan = roadEnd - roadStart;
  const lanePx = roadSpan / 4;

  // Tire wear tracks down each lane for authentic highway depth
  for (let i = 0; i < 4; i++) {
    const cx = roadStart + lanePx * (i + 0.5);
    const trackGrad = ctx.createLinearGradient(cx - lanePx * 0.42, 0, cx + lanePx * 0.42, 0);
    trackGrad.addColorStop(0, 'rgba(0,0,0,0)');
    trackGrad.addColorStop(0.24, 'rgba(12,14,18,0.34)');
    trackGrad.addColorStop(0.4, 'rgba(0,0,0,0)');
    trackGrad.addColorStop(0.6, 'rgba(0,0,0,0)');
    trackGrad.addColorStop(0.76, 'rgba(12,14,18,0.34)');
    trackGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = trackGrad;
    ctx.fillRect(cx - lanePx * 0.45, 0, lanePx * 0.9, h);
  }

  // Fine mineral aggregate noise
  const rand = seededRand(42);
  for (let i = 0; i < 24000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const bright = rand() > 0.5;
    const alpha = 0.04 + rand() * 0.08;
    const size = rand() > 0.8 ? 2 : 1;
    ctx.fillStyle = bright
      ? `rgba(210,218,230,${alpha})`
      : `rgba(8,10,14,${alpha + 0.05})`;
    ctx.fillRect(x, y, size, size);
  }

  // Subtle longitudinal asphalt seam cracks / tar patches
  for (let s = 0; s < 3; s++) {
    const sx = roadStart + lanePx * (s + 1);
    ctx.fillStyle = 'rgba(10,12,16,0.38)';
    ctx.fillRect(sx - 3, 0, 6, h);
  }
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.34)';
  ctx.lineWidth = 2;
  for (let k = 0; k < 6; k++) {
    let cx = roadStart + rand() * roadSpan;
    let cy = rand() * h;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let st = 0; st < 7; st++) {
      cx += (rand() - 0.5) * 28;
      cy += 18 + rand() * 24;
      ctx.lineTo(cx, cy);
    }
    ctx.stroke();
  }

  // Outer rumble strips (alternating crisp red/white racing curbs on shoulder edge)
  const stripeH = 64;
  for (let y = 0; y < h; y += stripeH) {
    const isAlt = ((y / stripeH) % 2) === 0;
    ctx.fillStyle = isAlt ? 'rgba(232, 236, 240, 0.85)' : 'rgba(215, 56, 48, 0.78)';
    ctx.fillRect(roadStart - 18, y, 12, stripeH);
    ctx.fillRect(roadEnd + 6, y, 12, stripeH);
  }

  // Solid crisp outer lane boundary lines
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(roadStart - 2, 0, 11, h);
  ctx.fillRect(roadEnd - 9, 0, 11, h);

  // Inner lane dividers
  for (let i = 1; i < 4; i++) {
    const x = roadStart + lanePx * i;
    if (isTwoWay && i === 2) {
      ctx.fillStyle = '#f5a600';
      ctx.fillRect(x - 10, 0, 7, h);
      ctx.fillRect(x + 3, 0, 7, h);
    } else {
      ctx.fillStyle = 'rgba(240, 244, 248, 0.92)';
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

  // Roughness map (glossy worn tire sheen vs rougher aggregate)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d');
  rctx.fillStyle = '#c4c4c4';
  rctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4; i++) {
    const cx = (shoulderPx / w) * 512 + ((roadSpan / w) * 512 / 4) * (i + 0.5);
    rctx.fillStyle = '#707070';
    rctx.fillRect(cx - 22, 0, 15, 512);
    rctx.fillRect(cx + 7, 0, 15, 512);
  }
  const randR = seededRand(99);
  for (let i = 0; i < 7000; i++) {
    const v = 130 + Math.floor(randR() * 96);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(randR() * 512, randR() * 512, 2, 2);
  }
  const roughMap = new THREE.CanvasTexture(roughCanvas);
  roughMap.wrapS = THREE.ClampToEdgeWrapping;
  roughMap.wrapT = THREE.RepeatWrapping;

  // Bump map for tactile micro-aggregate asphalt relief
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const bctx = bumpCanvas.getContext('2d');
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);
  const randB = seededRand(202);
  for (let i = 0; i < 12000; i++) {
    const v = 90 + Math.floor(randB() * 78);
    bctx.fillStyle = `rgb(${v},${v},${v})`;
    bctx.fillRect(randB() * 512, randB() * 512, 2, 2);
  }
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;

  return { colorMap, roughMap, bumpMap };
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
  ctx.fillStyle = '#38463e';
  ctx.fillRect(0, 0, 512, 512);

  const rand = seededRand(314);
  for (let i = 0; i < 160; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 18 + rand() * 48;
    const shade = rand() > 0.5 ? 'rgba(66, 94, 70, 0.24)' : 'rgba(30, 38, 34, 0.26)';
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 6500; i++) {
    const v = 45 + Math.floor(rand() * 45);
    ctx.fillStyle = `rgba(${v},${v + 12},${v},0.22)`;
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
 * Concrete Jersey barrier texture with subtle weathering & reflective chevron strips.
 */
export function createBarrierTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6c727d';
  ctx.fillRect(0, 0, 512, 128);

  const rand = seededRand(123);
  for (let i = 0; i < 3200; i++) {
    const g = 78 + Math.floor(rand() * 64);
    ctx.fillStyle = `rgba(${g},${g + 2},${g + 6},0.28)`;
    ctx.fillRect(rand() * 512, rand() * 128, 3, 2);
  }
  // Vertical panel seams
  ctx.fillStyle = 'rgba(20,24,30,0.45)';
  for (let x = 0; x < 512; x += 128) {
    ctx.fillRect(x, 0, 4, 128);
  }
  // Reflective top trim stripe
  ctx.fillStyle = 'rgba(245, 247, 250, 0.72)';
  ctx.fillRect(0, 14, 512, 10);
  // Subtle diagonal amber safety markers
  ctx.fillStyle = '#f5a600';
  for (let x = 32; x < 512; x += 128) {
    ctx.fillRect(x, 10, 26, 18);
  }
  // Dark grime near base
  const grad = ctx.createLinearGradient(0, 80, 0, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(12,14,18,0.55)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 80, 512, 48);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Modern glass skyscraper facade texture with lit window bands.
 */
export function createBuildingTexture(variant = 0) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');

  const palettes = [
    ['#1b2433', '#2a374c'],
    ['#222834', '#333b4c'],
    ['#1a2c38', '#254050']
  ];
  const [base, band] = palettes[variant % palettes.length];
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 512);

  // Horizontal glass mullions
  const rows = 20;
  const cols = 8;
  const rand = seededRand(500 + variant * 131);

  for (let r = 0; r < rows; r++) {
    const y = r * (512 / rows);
    ctx.fillStyle = band;
    ctx.fillRect(0, y, 256, 6);
    for (let col = 0; col < cols; col++) {
      const x = col * (256 / cols) + 4;
      const lit = rand();
      if (lit > 0.72) {
        ctx.fillStyle = lit > 0.9 ? 'rgba(255, 224, 150, 0.95)' : 'rgba(120, 212, 245, 0.55)';
      } else {
        ctx.fillStyle = 'rgba(15, 25, 38, 0.8)';
      }
      ctx.fillRect(x, y + 8, (256 / cols) - 8, (512 / rows) - 11);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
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

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, envConfig.skyTop);
  grad.addColorStop(0.32, envConfig.skyMid);
  grad.addColorStop(0.50, envConfig.skyHorizon);
  grad.addColorStop(0.56, envConfig.skyLow);
  grad.addColorStop(0.68, envConfig.id === 'sunset' ? '#2c2233' : '#4a6070');
  grad.addColorStop(1.0, '#10141c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft wispy atmospheric clouds
  const rand = seededRand(envConfig.id === 'sunset' ? 777 : 333);
  for (let i = 0; i < 42; i++) {
    const cx = rand() * w;
    const cy = h * (0.20 + rand() * 0.28);
    const rx = 55 + rand() * 140;
    const ry = 8 + rand() * 20;
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    if (envConfig.id === 'sunset') {
      cg.addColorStop(0, 'rgba(255, 194, 132, 0.28)');
      cg.addColorStop(0.6, 'rgba(232, 114, 88, 0.14)');
      cg.addColorStop(1, 'rgba(0,0,0,0)');
    } else {
      cg.addColorStop(0, 'rgba(255, 255, 255, 0.42)');
      cg.addColorStop(0.6, 'rgba(220, 238, 252, 0.16)');
      cg.addColorStop(1, 'rgba(0,0,0,0)');
    }
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Horizon bright glow band centered where the sun sits
  const sunU = envConfig.id === 'sunset' ? w * 0.5 : w * 0.35;
  const sunV = envConfig.id === 'sunset' ? h * 0.48 : h * 0.30;
  const sunGrad = ctx.createRadialGradient(sunU, sunV, 6, sunU, sunV, 210);
  sunGrad.addColorStop(0, 'rgba(255, 252, 230, 0.95)');
  sunGrad.addColorStop(0.15, envConfig.id === 'sunset' ? 'rgba(255, 180, 96, 0.65)' : 'rgba(255, 246, 200, 0.5)');
  sunGrad.addColorStop(0.55, envConfig.id === 'sunset' ? 'rgba(240, 100, 56, 0.22)' : 'rgba(180, 224, 255, 0.16)');
  sunGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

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
