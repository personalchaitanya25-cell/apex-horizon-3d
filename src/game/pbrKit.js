import * as THREE from 'three';
import { heightCanvasToNormalTexture } from './textures.js';

let cachedKit = null;

function makeRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function makeCanvas(size = 128) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

/**
 * Shared lightweight procedural PBR texture kit (128x128 seamless maps).
 * Total GPU memory is well under ~1 MB while dramatically upgrading specular
 * reflections, surface micro-relief, roughness contrast, and realism on Android!
 */
export function getPBRKit() {
  if (cachedKit) return cachedKit;

  // 1) Woven Carbon Fiber normal + roughness map (cars, wings, diffusers, stripes)
  const carbC = makeCanvas(128);
  const carbCtx = carbC.getContext('2d');
  const carbRC = makeCanvas(128);
  const carbRCtx = carbRC.getContext('2d');
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      const parity = ((x / 8) + (y / 8)) % 2 === 0;
      carbCtx.fillStyle = parity ? 'rgb(205,205,205)' : 'rgb(95,95,95)';
      carbCtx.fillRect(x, y, 7, 7);
      carbCtx.fillStyle = 'rgb(40,40,40)';
      carbCtx.fillRect(x + 7, y, 1, 8);
      carbCtx.fillRect(x, y + 7, 8, 1);

      carbRCtx.fillStyle = parity ? 'rgb(70,70,70)' : 'rgb(118,118,118)';
      carbRCtx.fillRect(x, y, 8, 8);
    }
  }
  const carbonNormalMap = heightCanvasToNormalTexture(carbC, 1.5);
  carbonNormalMap.repeat.set(3, 3);
  const carbonRoughMap = new THREE.CanvasTexture(carbRC);
  carbonRoughMap.wrapS = THREE.RepeatWrapping;
  carbonRoughMap.wrapT = THREE.RepeatWrapping;
  carbonRoughMap.repeat.set(3, 3);

  // 2) Subtle Tire Tread normal + roughness map
  const tireC = makeCanvas(128);
  const tireCtx = tireC.getContext('2d');
  tireCtx.fillStyle = 'rgb(155,155,155)';
  tireCtx.fillRect(0, 0, 128, 128);
  tireCtx.fillStyle = 'rgb(45,45,45)';
  for (const gx of [24, 52, 76, 104]) {
    tireCtx.fillRect(gx, 0, 6, 128);
  }
  for (let y = 0; y < 128; y += 16) {
    tireCtx.beginPath();
    tireCtx.moveTo(0, y);
    tireCtx.lineTo(22, y + 8);
    tireCtx.lineTo(22, y + 12);
    tireCtx.lineTo(0, y + 4);
    tireCtx.fill();
    tireCtx.beginPath();
    tireCtx.moveTo(128, y);
    tireCtx.lineTo(106, y + 8);
    tireCtx.lineTo(106, y + 12);
    tireCtx.lineTo(128, y + 4);
    tireCtx.fill();
  }
  const tireNormalMap = heightCanvasToNormalTexture(tireC, 1.9);

  // 3) Smooth Automotive Clearcoat & Clean Panel Seam maps (ZERO per-pixel sand noise/sparkle!)
  const flakeC = makeCanvas(128);
  const flakeCtx = flakeC.getContext('2d');
  flakeCtx.fillStyle = 'rgb(128,128,128)';
  flakeCtx.fillRect(0, 0, 128, 128);
  const carFlakeNormalMap = heightCanvasToNormalTexture(flakeC, 0.08);
  carFlakeNormalMap.repeat.set(2, 2);

  // Clean uniform satin-gloss metallic roughness map (128x128: silky ~0.18 with tiny soft variation)
  const flakeRC = makeCanvas(128);
  const flakeRCtx = flakeRC.getContext('2d');
  const frGrad = flakeRCtx.createLinearGradient(0, 0, 128, 128);
  frGrad.addColorStop(0, 'rgb(44,44,44)');
  frGrad.addColorStop(0.5, 'rgb(52,52,52)');
  frGrad.addColorStop(1, 'rgb(44,44,44)');
  flakeRCtx.fillStyle = frGrad;
  flakeRCtx.fillRect(0, 0, 128, 128);
  const carFlakeRoughMap = new THREE.CanvasTexture(flakeRC);
  carFlakeRoughMap.colorSpace = THREE.NoColorSpace;
  carFlakeRoughMap.wrapS = THREE.RepeatWrapping;
  carFlakeRoughMap.wrapT = THREE.RepeatWrapping;
  carFlakeRoughMap.repeat.set(2, 2);
  carFlakeRoughMap.anisotropy = 4;

  // Clean smooth automotive panel seams (NO random pixel noise)
  const panelC = makeCanvas(256);
  const pCtx = panelC.getContext('2d');
  pCtx.fillStyle = 'rgb(138,138,138)';
  pCtx.fillRect(0, 0, 256, 256);
  pCtx.strokeStyle = 'rgba(72,72,72,0.55)';
  pCtx.lineWidth = 2;
  pCtx.strokeRect(1, 1, 254, 126);
  pCtx.strokeRect(1, 129, 126, 126);
  pCtx.strokeRect(129, 129, 126, 126);
  const carPanelNormalMap = heightCanvasToNormalTexture(panelC, 0.35);
  carPanelNormalMap.repeat.set(1, 1);

  // Ultra-subtle smooth clearcoat normal (flat silk finish for liquid car reflections)
  const ccC = makeCanvas(64);
  const ccCtx = ccC.getContext('2d');
  ccCtx.fillStyle = 'rgb(128,128,128)';
  ccCtx.fillRect(0, 0, 64, 64);
  const clearcoatNormalMap = heightCanvasToNormalTexture(ccC, 0.05);
  clearcoatNormalMap.repeat.set(1, 1);

  // 4) Smooth Brushed Steel / Aluminum normal + calibrated roughness map (no harsh sparkle)
  const metC = makeCanvas(128);
  const metCtx = metC.getContext('2d');
  const metRC = makeCanvas(128);
  const metRCtx = metRC.getContext('2d');
  const mRand = makeRand(313);
  metCtx.fillStyle = 'rgb(128,128,128)';
  metCtx.fillRect(0, 0, 128, 128);
  metRCtx.fillStyle = 'rgb(74,74,74)';
  metRCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    const shade = 120 + Math.floor(mRand() * 16);
    metCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    metCtx.fillRect(0, y, 128, 2);
    const rShade = 64 + Math.floor(mRand() * 20);
    metRCtx.fillStyle = `rgb(${rShade},${rShade},${rShade})`;
    metRCtx.fillRect(0, y, 128, 2);
  }
  const brushedNormalMap = heightCanvasToNormalTexture(metC, 0.32);
  const brushedRoughMap = new THREE.CanvasTexture(metRC);
  brushedRoughMap.colorSpace = THREE.NoColorSpace;
  brushedRoughMap.wrapS = THREE.RepeatWrapping;
  brushedRoughMap.wrapT = THREE.RepeatWrapping;
  brushedRoughMap.anisotropy = 4;

  // 5) Smooth Architectural Precast Concrete normal + matte roughness map (NO static noise!)
  const concC = makeCanvas(256);
  const concCtx = concC.getContext('2d');
  const concRC = makeCanvas(256);
  const concRCtx = concRC.getContext('2d');
  concCtx.fillStyle = 'rgb(138,138,138)';
  concCtx.fillRect(0, 0, 256, 256);
  concRCtx.fillStyle = 'rgb(218,218,218)';
  concRCtx.fillRect(0, 0, 256, 256);
  const cRand = makeRand(404);
  // Broad soft mottled concrete blotches instead of per-pixel TV static
  for (let i = 0; i < 42; i++) {
    const x = cRand() * 256;
    const y = cRand() * 256;
    const r = 18 + cRand() * 36;
    const g = concCtx.createRadialGradient(x, y, 2, x, y, r);
    const v = 124 + Math.floor(cRand() * 28);
    g.addColorStop(0, `rgba(${v},${v},${v},0.34)`);
    g.addColorStop(1, 'rgba(138,138,138,0)');
    concCtx.fillStyle = g;
    concCtx.fillRect(x - r, y - r, r * 2, r * 2);

    const rg = concRCtx.createRadialGradient(x, y, 2, x, y, r);
    const rv = 204 + Math.floor(cRand() * 32);
    rg.addColorStop(0, `rgba(${rv},${rv},${rv},0.32)`);
    rg.addColorStop(1, 'rgba(218,218,218,0)');
    concRCtx.fillStyle = rg;
    concRCtx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Clean precast expansion seams & subtle tie-holes
  concCtx.fillStyle = 'rgba(72,72,72,0.58)';
  concCtx.fillRect(0, 126, 256, 3);
  concCtx.fillRect(126, 0, 3, 256);
  concRCtx.fillStyle = 'rgb(242,242,242)';
  concRCtx.fillRect(0, 126, 256, 3);
  concRCtx.fillRect(126, 0, 3, 256);
  for (const [tx, ty] of [[28, 28], [100, 28], [156, 28], [228, 28], [28, 100], [100, 100], [156, 156], [228, 228]]) {
    concCtx.beginPath();
    concCtx.arc(tx, ty, 2.5, 0, Math.PI * 2);
    concCtx.fill();
  }
  const concreteNormalMap = heightCanvasToNormalTexture(concC, 0.72);
  concreteNormalMap.repeat.set(2, 2);
  const concreteRoughMap = new THREE.CanvasTexture(concRC);
  concreteRoughMap.colorSpace = THREE.NoColorSpace;
  concreteRoughMap.wrapS = THREE.RepeatWrapping;
  concreteRoughMap.wrapT = THREE.RepeatWrapping;
  concreteRoughMap.repeat.set(2, 2);
  concreteRoughMap.anisotropy = 4;

  // 5b) Clean Running-Bond Brick Masonry normal map (soft mortar relief, zero shimmer)
  const brickC = makeCanvas(256);
  const brkCtx = brickC.getContext('2d');
  brkCtx.fillStyle = 'rgb(90,90,90)';
  brkCtx.fillRect(0, 0, 256, 256);
  const brkRand = makeRand(612);
  const brH = 16;
  const brW = 42;
  for (let by = 0; by < 256; by += brH) {
    const off = ((by / brH) % 2) * 21;
    for (let bx = -brW; bx < 256 + brW; bx += brW) {
      const hv = 176 + Math.floor((brkRand() - 0.5) * 18);
      brkCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      brkCtx.fillRect(bx + off + 2, by + 2, brW - 4, brH - 4);
    }
  }
  const brickNormalMap = heightCanvasToNormalTexture(brickC, 0.95);
  brickNormalMap.repeat.set(2, 2);

  // 6) Smooth Layered Rock Strata normal map (256x256: soft sculptural facets)
  const rockC = makeCanvas(256);
  const rockCtx = rockC.getContext('2d');
  rockCtx.fillStyle = 'rgb(128,128,128)';
  rockCtx.fillRect(0, 0, 256, 256);
  const rRand = makeRand(919);
  for (let y = 0; y < 256; y += 12) {
    const v = 108 + Math.floor(Math.sin(y * 0.14) * 20 + (rRand() - 0.5) * 20);
    rockCtx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    rockCtx.fillRect(0, y, 256, 12);
  }
  for (let i = 0; i < 36; i++) {
    const x = rRand() * 256;
    const y = rRand() * 256;
    const rw = 24 + rRand() * 54;
    const rh = 16 + rRand() * 34;
    const v = 86 + Math.floor(rRand() * 88);
    rockCtx.fillStyle = `rgba(${v},${v},${v},0.34)`;
    rockCtx.beginPath();
    rockCtx.moveTo(x, y);
    rockCtx.lineTo(x + rw * 0.7, y - rh * 0.25);
    rockCtx.lineTo(x + rw, y + rh * 0.4);
    rockCtx.lineTo(x + rw * 0.3, y + rh);
    rockCtx.closePath();
    rockCtx.fill();
  }
  const rockNormalMap = heightCanvasToNormalTexture(rockC, 1.05);
  rockNormalMap.repeat.set(2, 2);

  // 7) Soft Tree Bark normal map
  const barkC = makeCanvas(128);
  const barkCtx = barkC.getContext('2d');
  barkCtx.fillStyle = 'rgb(128,128,128)';
  barkCtx.fillRect(0, 0, 128, 128);
  const bRand = makeRand(515);
  for (let i = 0; i < 42; i++) {
    const x = Math.floor(bRand() * 128);
    const v = 90 + Math.floor(bRand() * 76);
    barkCtx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    barkCtx.fillRect(x, Math.floor(bRand() * 128), 4 + Math.floor(bRand() * 4), 22 + Math.floor(bRand() * 32));
  }
  const barkNormalMap = heightCanvasToNormalTexture(barkC, 0.95);
  barkNormalMap.repeat.set(1, 3);

  // 8) Smooth Corrugated Metal Door normal map
  const doorC = makeCanvas(128);
  const doorCtx = doorC.getContext('2d');
  for (let y = 0; y < 128; y++) {
    const v = Math.round(128 + Math.sin((y / 8) * Math.PI * 2) * 58);
    doorCtx.fillStyle = `rgb(${v},${v},${v})`;
    doorCtx.fillRect(0, y, 128, 1);
  }
  const corrugatedNormalMap = heightCanvasToNormalTexture(doorC, 1.05);

  // 9) Smooth Wood Plank normal map
  const woodC = makeCanvas(128);
  const woodCtx = woodC.getContext('2d');
  woodCtx.fillStyle = 'rgb(132,132,132)';
  woodCtx.fillRect(0, 0, 128, 128);
  const wRand = makeRand(808);
  for (let y = 0; y < 128; y += 4) {
    const v = 114 + Math.floor(wRand() * 36);
    woodCtx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    woodCtx.fillRect(0, y, 128, 4);
  }
  const woodNormalMap = heightCanvasToNormalTexture(woodC, 0.72);

  cachedKit = {
    carbonNormalMap,
    carbonRoughMap,
    tireNormalMap,
    carFlakeNormalMap,
    carFlakeRoughMap,
    carPanelNormalMap,
    clearcoatNormalMap,
    brushedNormalMap,
    brushedRoughMap,
    concreteNormalMap,
    concreteRoughMap,
    brickNormalMap,
    rockNormalMap,
    barkNormalMap,
    corrugatedNormalMap,
    woodNormalMap
  };
  return cachedKit;
}
