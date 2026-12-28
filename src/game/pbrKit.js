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

  // 3) Subtle Metallic Micro-Flake + Automotive Panel Seam & Clearcoat Orange-Peel normal maps
  const flakeC = makeCanvas(128);
  const flakeCtx = flakeC.getContext('2d');
  const fImg = flakeCtx.createImageData(128, 128);
  const fd = fImg.data;
  const fRand = makeRand(707);
  for (let i = 0; i < fd.length; i += 4) {
    const v = 108 + Math.floor(fRand() * 44);
    fd[i] = v; fd[i + 1] = v; fd[i + 2] = v; fd[i + 3] = 255;
  }
  flakeCtx.putImageData(fImg, 0, 0);
  const carFlakeNormalMap = heightCanvasToNormalTexture(flakeC, 0.45);
  carFlakeNormalMap.repeat.set(6, 6);

  // Subtle automotive metallic flake roughness map (256x256: glossy clearcoat base + sparkling micro-flake speckles)
  const flakeRC = makeCanvas(256);
  const flakeRCtx = flakeRC.getContext('2d');
  const frImg = flakeRCtx.createImageData(256, 256);
  const frd = frImg.data;
  const frRand = makeRand(909);
  for (let i = 0; i < frd.length; i += 4) {
    const r = frRand();
    // Base glossy metallic coat ~0.16 (41); scattered micro-flakes dip smoother (26) or scatter brighter (78)
    let v = 42 + Math.floor((r - 0.5) * 14);
    if (frRand() < 0.08) v = 24;
    else if (frRand() < 0.06) v = 84;
    frd[i] = v; frd[i + 1] = v; frd[i + 2] = v; frd[i + 3] = 255;
  }
  flakeRCtx.putImageData(frImg, 0, 0);
  const carFlakeRoughMap = new THREE.CanvasTexture(flakeRC);
  carFlakeRoughMap.colorSpace = THREE.NoColorSpace;
  carFlakeRoughMap.wrapS = THREE.RepeatWrapping;
  carFlakeRoughMap.wrapT = THREE.RepeatWrapping;
  carFlakeRoughMap.repeat.set(6, 6);
  carFlakeRoughMap.anisotropy = 4;

  // Subtle automotive body-panel shut-line seams + micro-flake base (256x256)
  const panelC = makeCanvas(256);
  const pCtx = panelC.getContext('2d');
  pCtx.fillStyle = 'rgb(138,138,138)';
  pCtx.fillRect(0, 0, 256, 256);
  const pImg = pCtx.getImageData(0, 0, 256, 256);
  const pd = pImg.data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const wave = Math.sin((x / 256) * Math.PI * 8) * Math.cos((y / 256) * Math.PI * 8) * 6;
      const v = Math.max(0, Math.min(255, Math.round(138 + wave + (fRand() - 0.5) * 20)));
      const idx = (y * 256 + x) * 4;
      pd[idx] = v; pd[idx + 1] = v; pd[idx + 2] = v; pd[idx + 3] = 255;
    }
  }
  pCtx.putImageData(pImg, 0, 0);
  // Crisp beveled panel shut-lines (hood/door/fender joints)
  pCtx.strokeStyle = 'rgba(42,42,42,0.82)';
  pCtx.lineWidth = 2;
  pCtx.strokeRect(1, 1, 254, 126);
  pCtx.strokeRect(1, 129, 126, 126);
  pCtx.strokeRect(129, 129, 126, 126);
  const carPanelNormalMap = heightCanvasToNormalTexture(panelC, 1.05);
  carPanelNormalMap.repeat.set(2, 2);

  // Ultra-subtle periodic clearcoat orange-peel wave (128x128) for flowing liquid reflections
  const ccC = makeCanvas(128);
  const ccCtx = ccC.getContext('2d');
  const ccImg = ccCtx.createImageData(128, 128);
  const ccd = ccImg.data;
  for (let y = 0; y < 128; y++) {
    const ay = (y / 128) * Math.PI * 2;
    for (let x = 0; x < 128; x++) {
      const ax = (x / 128) * Math.PI * 2;
      const peel = Math.sin(ax * 5 + Math.cos(ay * 4)) * 0.5 + Math.cos(ay * 6 - Math.sin(ax * 3)) * 0.5;
      const v = Math.round(128 + peel * 26);
      const idx = (y * 128 + x) * 4;
      ccd[idx] = v; ccd[idx + 1] = v; ccd[idx + 2] = v; ccd[idx + 3] = 255;
    }
  }
  ccCtx.putImageData(ccImg, 0, 0);
  const clearcoatNormalMap = heightCanvasToNormalTexture(ccC, 0.42);
  clearcoatNormalMap.repeat.set(4, 4);

  // 4) Brushed Steel / Aluminum normal + calibrated roughness map (0.21-0.37 anisotropic metal sheen)
  const metC = makeCanvas(128);
  const metCtx = metC.getContext('2d');
  const metRC = makeCanvas(128);
  const metRCtx = metRC.getContext('2d');
  const mImg = metCtx.createImageData(128, 128);
  const md = mImg.data;
  const mrImg = metRCtx.createImageData(128, 128);
  const mrd = mrImg.data;
  const mRand = makeRand(313);
  for (let y = 0; y < 128; y++) {
    const rowBase = 116 + Math.floor(mRand() * 28);
    const rBase = 58 + Math.floor(mRand() * 28);
    for (let x = 0; x < 128; x++) {
      const jit = Math.floor((mRand() - 0.5) * 18);
      const v = Math.max(0, Math.min(255, rowBase + jit));
      const rv = Math.max(48, Math.min(102, rBase + Math.floor(jit * 0.5)));
      const idx = (y * 128 + x) * 4;
      md[idx] = v; md[idx + 1] = v; md[idx + 2] = v; md[idx + 3] = 255;
      mrd[idx] = rv; mrd[idx + 1] = rv; mrd[idx + 2] = rv; mrd[idx + 3] = 255;
    }
  }
  metCtx.putImageData(mImg, 0, 0);
  metRCtx.putImageData(mrImg, 0, 0);
  const brushedNormalMap = heightCanvasToNormalTexture(metC, 0.95);
  const brushedRoughMap = new THREE.CanvasTexture(metRC);
  brushedRoughMap.colorSpace = THREE.NoColorSpace;
  brushedRoughMap.wrapS = THREE.RepeatWrapping;
  brushedRoughMap.wrapT = THREE.RepeatWrapping;
  brushedRoughMap.anisotropy = 4;

  // 5) Detailed Weathered Precast Concrete normal + calibrated matte roughness map (256x256: 0.78-0.97!)
  const concC = makeCanvas(256);
  const concCtx = concC.getContext('2d');
  const concRC = makeCanvas(256);
  const concRCtx = concRC.getContext('2d');
  const cImg = concCtx.createImageData(256, 256);
  const cd = cImg.data;
  const crImg = concRCtx.createImageData(256, 256);
  const crd = crImg.data;
  const cRand = makeRand(404);
  for (let i = 0; i < cd.length; i += 4) {
    let v = 132 + Math.floor((cRand() - 0.5) * 48);
    let rv = 216 + Math.floor((cRand() - 0.5) * 30);
    if (cRand() < 0.04) { v -= 38; rv += 24; } // concrete air void pit is rougher
    v = Math.max(30, Math.min(235, v));
    rv = Math.max(190, Math.min(250, rv));
    cd[i] = v; cd[i + 1] = v; cd[i + 2] = v; cd[i + 3] = 255;
    crd[i] = rv; crd[i + 1] = rv; crd[i + 2] = rv; crd[i + 3] = 255;
  }
  concCtx.putImageData(cImg, 0, 0);
  concRCtx.putImageData(crImg, 0, 0);
  // Precast panel expansion seams + subtle tie-holes (rougher inside joints)
  concCtx.fillStyle = 'rgba(34,34,34,0.82)';
  concCtx.fillRect(0, 126, 256, 3);
  concCtx.fillRect(126, 0, 3, 256);
  concRCtx.fillStyle = 'rgb(248,248,248)';
  concRCtx.fillRect(0, 126, 256, 3);
  concRCtx.fillRect(126, 0, 3, 256);
  for (const [tx, ty] of [[28, 28], [100, 28], [156, 28], [228, 28], [28, 100], [100, 100], [156, 156], [228, 228]]) {
    concCtx.beginPath();
    concCtx.arc(tx, ty, 3, 0, Math.PI * 2);
    concCtx.fill();
    concRCtx.beginPath();
    concRCtx.arc(tx, ty, 3, 0, Math.PI * 2);
    concRCtx.fill();
  }
  // Hairline stucco crack
  concCtx.strokeStyle = 'rgba(42,42,42,0.75)';
  concCtx.lineWidth = 1.4;
  concCtx.beginPath();
  concCtx.moveTo(160, 180);
  concCtx.lineTo(188, 206);
  concCtx.lineTo(222, 218);
  concCtx.stroke();
  const concreteNormalMap = heightCanvasToNormalTexture(concC, 2.05);
  concreteNormalMap.repeat.set(2, 2);
  const concreteRoughMap = new THREE.CanvasTexture(concRC);
  concreteRoughMap.colorSpace = THREE.NoColorSpace;
  concreteRoughMap.wrapS = THREE.RepeatWrapping;
  concreteRoughMap.wrapT = THREE.RepeatWrapping;
  concreteRoughMap.repeat.set(2, 2);
  concreteRoughMap.anisotropy = 4;

  // 5b) Running-Bond Brick Masonry normal map (256x256: recessed mortar joints + per-brick relief)
  const brickC = makeCanvas(256);
  const brkCtx = brickC.getContext('2d');
  brkCtx.fillStyle = 'rgb(48,48,48)';
  brkCtx.fillRect(0, 0, 256, 256);
  const brkRand = makeRand(612);
  const brH = 16;
  const brW = 42;
  for (let by = 0; by < 256; by += brH) {
    const off = ((by / brH) % 2) * 21;
    for (let bx = -brW; bx < 256 + brW; bx += brW) {
      const hv = 194 + Math.floor((brkRand() - 0.5) * 34);
      brkCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      brkCtx.fillRect(bx + off + 2, by + 2, brW - 4, brH - 4);
    }
  }
  const brickNormalMap = heightCanvasToNormalTexture(brickC, 2.35);
  brickNormalMap.repeat.set(2, 2);

  // 6) Layered Fractured Rock Strata normal map (256x256: mountains, cliffs, boulders)
  const rockC = makeCanvas(256);
  const rockCtx = rockC.getContext('2d');
  rockCtx.fillStyle = 'rgb(128,128,128)';
  rockCtx.fillRect(0, 0, 256, 256);
  const rRand = makeRand(919);
  // Horizontal sedimentary rock strata bands + angular fractured crags
  for (let y = 0; y < 256; y += 6) {
    const v = 90 + Math.floor(Math.sin(y * 0.14) * 34 + (rRand() - 0.5) * 44);
    rockCtx.fillStyle = `rgba(${v},${v},${v},0.55)`;
    rockCtx.fillRect(0, y, 256, 6);
  }
  for (let i = 0; i < 84; i++) {
    const x = rRand() * 256;
    const y = rRand() * 256;
    const rw = 14 + rRand() * 48;
    const rh = 10 + rRand() * 28;
    const v = 50 + Math.floor(rRand() * 165);
    rockCtx.fillStyle = `rgba(${v},${v},${v},0.46)`;
    rockCtx.beginPath();
    rockCtx.moveTo(x, y);
    rockCtx.lineTo(x + rw * 0.7, y - rh * 0.25);
    rockCtx.lineTo(x + rw, y + rh * 0.4);
    rockCtx.lineTo(x + rw * 0.3, y + rh);
    rockCtx.closePath();
    rockCtx.fill();
  }
  const rockNormalMap = heightCanvasToNormalTexture(rockC, 2.55);
  rockNormalMap.repeat.set(2, 2);

  // 7) Tree Bark normal map (palm trunks, pine trunks)
  const barkC = makeCanvas(128);
  const barkCtx = barkC.getContext('2d');
  barkCtx.fillStyle = 'rgb(128,128,128)';
  barkCtx.fillRect(0, 0, 128, 128);
  const bRand = makeRand(515);
  for (let i = 0; i < 90; i++) {
    const x = Math.floor(bRand() * 128);
    const v = 55 + Math.floor(bRand() * 150);
    barkCtx.fillStyle = `rgba(${v},${v},${v},0.65)`;
    barkCtx.fillRect(x, Math.floor(bRand() * 128), 3 + Math.floor(bRand() * 4), 16 + Math.floor(bRand() * 28));
  }
  const barkNormalMap = heightCanvasToNormalTexture(barkC, 2.2);
  barkNormalMap.repeat.set(1, 3);

  // 8) Corrugated Metal Door normal map (Service Garage bay doors & industrial walls)
  const doorC = makeCanvas(128);
  const doorCtx = doorC.getContext('2d');
  for (let y = 0; y < 128; y++) {
    const v = Math.round(128 + Math.sin((y / 8) * Math.PI * 2) * 85);
    doorCtx.fillStyle = `rgb(${v},${v},${v})`;
    doorCtx.fillRect(0, y, 128, 1);
  }
  const corrugatedNormalMap = heightCanvasToNormalTexture(doorC, 2.1);

  // 9) Wood Plank normal map (park benches)
  const woodC = makeCanvas(128);
  const woodCtx = woodC.getContext('2d');
  woodCtx.fillStyle = 'rgb(138,138,138)';
  woodCtx.fillRect(0, 0, 128, 128);
  const wRand = makeRand(808);
  for (let y = 0; y < 128; y += 2) {
    const v = 105 + Math.floor(wRand() * 58);
    woodCtx.fillStyle = `rgba(${v},${v},${v},0.48)`;
    woodCtx.fillRect(0, y, 128, 2);
  }
  const woodNormalMap = heightCanvasToNormalTexture(woodC, 1.45);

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
