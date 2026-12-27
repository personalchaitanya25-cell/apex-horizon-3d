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

  // 3) Subtle Metallic Micro-Flake normal map for automotive clearcoat paint sparkle
  const flakeC = makeCanvas(128);
  const flakeCtx = flakeC.getContext('2d');
  const fImg = flakeCtx.createImageData(128, 128);
  const fd = fImg.data;
  const fRand = makeRand(707);
  for (let i = 0; i < fd.length; i += 4) {
    const v = 112 + Math.floor(fRand() * 34);
    fd[i] = v; fd[i + 1] = v; fd[i + 2] = v; fd[i + 3] = 255;
  }
  flakeCtx.putImageData(fImg, 0, 0);
  const carFlakeNormalMap = heightCanvasToNormalTexture(flakeC, 0.35);
  carFlakeNormalMap.repeat.set(6, 6);

  // 4) Brushed Steel / Aluminum normal + roughness map (poles, garages, bus stops, trim)
  const metC = makeCanvas(128);
  const metCtx = metC.getContext('2d');
  const mImg = metCtx.createImageData(128, 128);
  const md = mImg.data;
  const mRand = makeRand(313);
  for (let y = 0; y < 128; y++) {
    const rowBase = 116 + Math.floor(mRand() * 28);
    for (let x = 0; x < 128; x++) {
      const v = Math.max(0, Math.min(255, rowBase + Math.floor((mRand() - 0.5) * 20)));
      const idx = (y * 128 + x) * 4;
      md[idx] = v; md[idx + 1] = v; md[idx + 2] = v; md[idx + 3] = 255;
    }
  }
  metCtx.putImageData(mImg, 0, 0);
  const brushedNormalMap = heightCanvasToNormalTexture(metC, 0.85);
  const brushedRoughMap = new THREE.CanvasTexture(metC);
  brushedRoughMap.wrapS = THREE.RepeatWrapping;
  brushedRoughMap.wrapT = THREE.RepeatWrapping;

  // 5) Weathered Concrete normal + roughness map (barriers, roofs, sidewalks, piers, shops)
  const concC = makeCanvas(128);
  const concCtx = concC.getContext('2d');
  const cImg = concCtx.createImageData(128, 128);
  const cd = cImg.data;
  const cRand = makeRand(404);
  for (let i = 0; i < cd.length; i += 4) {
    const v = 104 + Math.floor(cRand() * 52);
    cd[i] = v; cd[i + 1] = v; cd[i + 2] = v; cd[i + 3] = 255;
  }
  concCtx.putImageData(cImg, 0, 0);
  concCtx.fillStyle = 'rgba(40,40,40,0.45)';
  concCtx.fillRect(0, 63, 128, 2);
  concCtx.fillRect(63, 0, 2, 128);
  const concreteNormalMap = heightCanvasToNormalTexture(concC, 1.35);
  concreteNormalMap.repeat.set(2, 2);
  const concreteRoughMap = new THREE.CanvasTexture(concC);
  concreteRoughMap.wrapS = THREE.RepeatWrapping;
  concreteRoughMap.wrapT = THREE.RepeatWrapping;
  concreteRoughMap.repeat.set(2, 2);

  // 6) Craggy Rock normal map (mountains, cliffs, boulders)
  const rockC = makeCanvas(128);
  const rockCtx = rockC.getContext('2d');
  rockCtx.fillStyle = 'rgb(128,128,128)';
  rockCtx.fillRect(0, 0, 128, 128);
  const rRand = makeRand(919);
  for (let i = 0; i < 64; i++) {
    const x = rRand() * 128;
    const y = rRand() * 128;
    const rw = 10 + rRand() * 34;
    const rh = 6 + rRand() * 20;
    const v = 60 + Math.floor(rRand() * 145);
    rockCtx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    rockCtx.fillRect(x, y, rw, rh);
  }
  const rockNormalMap = heightCanvasToNormalTexture(rockC, 2.1);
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
  const barkNormalMap = heightCanvasToNormalTexture(barkC, 2.0);
  barkNormalMap.repeat.set(1, 3);

  // 8) Corrugated Metal Door normal map (Service Garage bay doors & industrial walls)
  const doorC = makeCanvas(128);
  const doorCtx = doorC.getContext('2d');
  for (let y = 0; y < 128; y++) {
    const v = Math.round(128 + Math.sin((y / 8) * Math.PI * 2) * 85);
    doorCtx.fillStyle = `rgb(${v},${v},${v})`;
    doorCtx.fillRect(0, y, 128, 1);
  }
  const corrugatedNormalMap = heightCanvasToNormalTexture(doorC, 2.0);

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
  const woodNormalMap = heightCanvasToNormalTexture(woodC, 1.3);

  cachedKit = {
    carbonNormalMap,
    carbonRoughMap,
    tireNormalMap,
    carFlakeNormalMap,
    brushedNormalMap,
    brushedRoughMap,
    concreteNormalMap,
    concreteRoughMap,
    rockNormalMap,
    barkNormalMap,
    corrugatedNormalMap,
    woodNormalMap
  };
  return cachedKit;
}
