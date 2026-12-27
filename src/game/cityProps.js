import * as THREE from 'three';
import { getPBRKit } from './pbrKit.js';

function makeSignTexture(bg, fg, text, sub = '', w = 256, h = 64) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 4;
  ctx.strokeRect(3, 3, w - 6, h - 6);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (sub) {
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.38);
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(sub, w * 0.5, h * 0.75);
  } else {
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.52);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a complete Petrol Station / Fuel Canopy with glowing sign,
 * 4 pump islands, convenience shop, and price totem!
 */
export function buildPetrolStation() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x3b424d, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: pbr.concreteRoughMap, roughness: 0.90 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f6, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.18, 0.18), roughness: 0.34, metalness: 0.32, envMapIntensity: 1.3 });
  const accentMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
  const glowWhite = new THREE.MeshBasicMaterial({ color: 0xfff8e6 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x5c687a, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.28, 0.28), metalness: 0.88, roughness: 0.28, envMapIntensity: 1.6 });
  const pumpMat = new THREE.MeshPhysicalMaterial({ color: 0xd93824, roughness: 0.26, metalness: 0.35, clearcoat: 0.85, envMapIntensity: 1.4 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x16324a, metalness: 0.72, roughness: 0.06, clearcoat: 1.0, envMapIntensity: 2.0 });

  // Paved forecourt pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(28, 0.14, 22), concrete);
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  g.add(pad);

  // Main overhead canopy + glowing APEX FUEL fascia
  const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 0.85, 13), canopyMat);
  roof.position.set(0, 5.4, 2.5);
  roof.castShadow = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.28, 13.2), accentMat);
  trim.position.set(0, 5.25, 2.5);
  g.add(roof, trim);

  const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#141c28', '#ffbb28', 'APEX FUEL', '24H EXPRESS', 256, 72) });
  for (const sz of [9.06, -4.06]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.5), signMat);
    s.position.set(0, 5.45, sz);
    if (sz < 0) s.rotation.y = Math.PI;
    g.add(s);
  }

  // Steel canopy support pillars
  for (const [px, pz] of [[-6.5, 0], [6.5, 0], [-6.5, 5], [6.5, 5]]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 5.2, 8), steelMat);
    col.position.set(px, 2.6, pz);
    g.add(col);
  }

  // Ceiling light strips underneath canopy
  for (const lx of [-4, 0, 4]) {
    const lt = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 9.5), glowWhite);
    lt.position.set(lx, 4.94, 2.5);
    g.add(lt);
  }

  // 2 Pump islands with 4 dual fuel dispensers
  for (const ix of [-3.2, 3.2]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 6.4), canopyMat);
    curb.position.set(ix, 0.22, 2.5);
    g.add(curb);
    for (const pz of [0.8, 4.2]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.95, 0.55), pumpMat);
      pump.position.set(ix, 1.25, pz);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.80, 0.32, 0.60), canopyMat);
      top.position.set(ix, 2.18, pz);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.28, 0.58), glowWhite);
      screen.position.set(ix, 1.55, pz);
      g.add(pump, top, screen);
    }
  }

  // Convenience mart building behind canopy
  const shop = new THREE.Mesh(new THREE.BoxGeometry(16, 4.4, 7.2), canopyMat);
  shop.position.set(0, 2.25, -7.2);
  shop.castShadow = true;
  const shopWin = new THREE.Mesh(new THREE.BoxGeometry(11.5, 2.4, 0.14), glassMat);
  shopWin.position.set(-0.6, 1.65, -3.55);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.6, 0.16), steelMat);
  door.position.set(5.8, 1.4, -3.54);
  g.add(shop, shopWin, door);

  // Roadside Price Totem Sign
  const totem = new THREE.Mesh(new THREE.BoxGeometry(1.9, 6.4, 0.55), steelMat);
  totem.position.set(11.2, 3.2, 8.2);
  const priceTex = makeSignTexture('#141922', '#00e5ff', '95  $3.49', '98  $3.99', 192, 96);
  const priceBoard = new THREE.Mesh(new THREE.BoxGeometry(1.98, 2.2, 0.62), new THREE.MeshBasicMaterial({ map: priceTex }));
  priceBoard.position.set(11.2, 4.8, 8.2);
  g.add(totem, priceBoard);

  return g;
}

/**
 * Builds an Auto Service Garage & Tuning Shop with bay doors, neon sign, and tire stacks.
 */
export function buildServiceGarage() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x394352, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.45, 0.45), roughnessMap: pbr.concreteRoughMap, roughness: 0.78, metalness: 0.25 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x00d8f5, emissive: 0x0088aa, emissiveIntensity: 0.55 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x728092, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.65, 0.65), metalness: 0.78, roughness: 0.36, envMapIntensity: 1.45 });
  const bayDark = new THREE.MeshBasicMaterial({ color: 0x161b24 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161920, normalMap: pbr.tireNormalMap, normalScale: new THREE.Vector2(0.65, 0.65), roughness: 0.90 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2f3540, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.40, 0.40), roughnessMap: pbr.concreteRoughMap, roughness: 0.90 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(28, 0.14, 22), floorMat);
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  g.add(pad);

  const hall = new THREE.Mesh(new THREE.BoxGeometry(20, 6.2, 11), wallMat);
  hall.position.set(0, 3.15, -4.5);
  hall.castShadow = true;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(20.2, 0.35, 11.2), trimMat);
  stripe.position.set(0, 5.8, -4.5);
  g.add(hall, stripe);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 1.35, 0.28),
    new THREE.MeshBasicMaterial({ map: makeSignTexture('#0e1622', '#00e5ff', 'APEX GARAGE', 'TUNE • REPAIR', 256, 72) })
  );
  sign.position.set(0, 6.95, 1.0);
  g.add(sign);

  // 3 service bays (center bay rolled open!)
  for (let i = -1; i <= 1; i++) {
    const bx = i * 5.6;
    if (i === 0) {
      const opening = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.8), bayDark);
      opening.position.set(bx, 2.0, 1.06);
      const liftPost = new THREE.Mesh(new THREE.BoxGeometry(0.26, 2.8, 0.26), trimMat);
      liftPost.position.set(bx - 1.5, 1.5, 0.4);
      const liftPostR = liftPost.clone();
      liftPostR.position.x = bx + 1.5;
      g.add(opening, liftPost, liftPostR);
    } else {
      const roller = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 0.16), doorMat);
      roller.position.set(bx, 2.0, 1.04);
      g.add(roller);
    }
  }

  // Stacked tires beside garage corner
  const tireGeo = new THREE.TorusGeometry(0.32, 0.12, 6, 12);
  tireGeo.rotateX(Math.PI / 2);
  for (let t = 0; t < 4; t++) {
    const ti = new THREE.Mesh(tireGeo, tireMat);
    ti.position.set(11.2, 0.26 + t * 0.24, -1.2);
    g.add(ti);
  }
  return g;
}

/**
 * Builds a sleek glass-and-steel Bus Stop Shelter with bench, route board, and glowing BUS sign.
 */
export function buildBusStop() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x2e394a, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.25, 0.25), metalness: 0.88, roughness: 0.26, envMapIntensity: 1.65 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x8cc8e8, transparent: true, opacity: 0.42, roughness: 0.06, metalness: 0.25, clearcoat: 1.0, envMapIntensity: 2.0 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, normalMap: pbr.woodNormalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.80 });
  const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#0e2a4d', '#ffc233', 'BUS STOP', '', 160, 48) });

  for (const sx of [-1.9, 1.9]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.65, 0.12), frameMat);
    post.position.set(sx, 1.32, -0.6);
    const postF = new THREE.Mesh(new THREE.BoxGeometry(0.10, 2.65, 0.10), frameMat);
    postF.position.set(sx, 1.32, 0.6);
    g.add(post, postF);
  }
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.1, 0.08), glassMat);
  backGlass.position.set(0, 1.35, -0.62);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.18, 1.85), frameMat);
  roof.position.set(0, 2.7, 0);
  const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 0.56), benchMat);
  bench.position.set(0, 0.55, -0.2);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.44, 0.10), signMat);
  sign.position.set(0, 2.95, 0.68);
  g.add(backGlass, roof, bench, sign);
  return g;
}

/**
 * Builds a charming street-level Shop / Cafe storefront kiosk with striped awning,
 * glowing window facade, and outdoor umbrella table!
 */
export function buildStorefrontRow(label = 'CAFE', accentHex = 0xff6b35) {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6e2dc, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: pbr.concreteRoughMap, roughness: 0.84 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x262d38, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.25, 0.25), metalness: 0.72, roughness: 0.38, envMapIntensity: 1.4 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x2a455e, emissive: 0xffd28a, emissiveIntensity: 0.48, metalness: 0.72, roughness: 0.12, envMapIntensity: 1.9 });
  const awningMat = new THREE.MeshStandardMaterial({ color: accentHex, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.30, 0.30), roughness: 0.62 });
  const signTex = makeSignTexture('#181d26', '#' + accentHex.toString(16).padStart(6, '0'), label, '', 192, 48);

  const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.2, 5.2), wallMat);
  body.position.y = 2.1;
  body.castShadow = true;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.2), winMat);
  win.position.set(0, 1.55, 2.63);
  // Crisp glass mullion dividers + entrance door frame for realistic shopfront look
  for (const mx of [-3.6, -1.2, 1.2, 3.6]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.35, 0.10), trimMat);
    mullion.position.set(mx, 1.55, 2.66);
    g.add(mullion);
  }
  const sill = new THREE.Mesh(new THREE.BoxGeometry(7.45, 0.16, 0.22), trimMat);
  sill.position.set(0, 0.44, 2.68);
  g.add(sill);
  const awning = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.18, 1.85), awningMat);
  awning.position.set(0, 2.85, 3.25);
  awning.rotation.x = 0.25;
  const sign = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.82, 0.18), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 3.65, 2.68);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(9.9, 0.36, 5.5), trimMat);
  parapet.position.y = 4.25;
  g.add(body, win, awning, sign, parapet);
  return g;
}

/**
 * Builds a wooden slat Park Bench.
 */
export function buildParkBench() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const wood = new THREE.MeshStandardMaterial({ color: 0x8d5b34, normalMap: pbr.woodNormalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.84 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x222730, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.24, 0.24), metalness: 0.82, roughness: 0.34, envMapIntensity: 1.4 });
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.10, 0.56), wood);
  seat.position.y = 0.48;
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.48, 0.09), wood);
  back.position.set(0, 0.78, -0.24);
  back.rotation.x = -0.18;
  for (const sx of [-0.88, 0.88]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.48, 0.50), iron);
    leg.position.set(sx, 0.24, 0);
    g.add(leg);
  }
  g.add(seat, back);
  return g;
}

/**
 * Builds a painted Asphalt Parking Lot pad with white stall markings.
 */
export function buildParkingLotPad(width = 24, depth = 14, stalls = 5) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#2b303a';
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = 'rgba(238,244,250,0.88)';
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 492, 236);
  const step = 492 / stalls;
  for (let i = 1; i < stalls; i++) {
    const x = 10 + i * step;
    ctx.beginPath();
    ctx.moveTo(x, 12);
    ctx.lineTo(x, 178);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.90 })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.03;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a crisp roadside Traffic Sign (SPEED 60, STOP, PARKING, etc.).
 */
export function buildStreetSign(kind = 'speed') {
  const g = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.06, 2.8, 6),
    new THREE.MeshStandardMaterial({ color: 0x8d97a6, metalness: 0.8, roughness: 0.3 })
  );
  pole.position.y = 1.4;
  g.add(pole);

  let mat;
  if (kind === 'stop') {
    mat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#c81e28', '#ffffff', 'STOP', '', 128, 128) });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.75, 0.06), mat);
    head.position.y = 2.65;
    g.add(head);
  } else if (kind === 'parking') {
    mat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#0e58c8', '#ffffff', 'P', '', 96, 96) });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.72, 0.06), mat);
    head.position.y = 2.65;
    g.add(head);
  } else {
    mat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#f4f6f8', '#141922', '60', 'KM/H', 128, 128) });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.86, 0.06), mat);
    head.position.y = 2.65;
    g.add(head);
  }
  return g;
}

/**
 * Builds a cozy two-story residential townhouse with pitched roof, porch & lit windows.
 */
export function buildResidentialHouse(wallHex = 0xd8cec0, roofHex = 0x7c3e32) {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.80 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffebb8 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.75 });

  const body = new THREE.Mesh(new THREE.BoxGeometry(10.5, 6.2, 9.2), wallMat);
  body.position.y = 3.1;
  body.castShadow = true;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(8.2, 3.2, 4), roofMat);
  roof.position.y = 7.75;
  roof.rotation.y = Math.PI / 4;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.4, 0.14), doorMat);
  door.position.set(0, 1.2, 4.65);
  g.add(body, roof, door);

  for (const wx of [-3.0, 3.0]) {
    for (const wy of [2.1, 4.6]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.4), winMat);
      w.position.set(wx, wy, 4.64);
      g.add(w);
    }
  }
  return g;
}
