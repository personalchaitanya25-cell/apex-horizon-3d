import * as THREE from 'three';
import { getPBRKit } from './pbrKit.js';

function makeSignTexture(bg, fg, text, sub = '', w = 256, h = 64, accent = '') {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  // Subtle brushed gradient sheen
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, 'rgba(255,255,255,0.06)');
  grad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  // Clean hairline accent stripe instead of clunky thick border box
  const stripeCol = accent || fg;
  ctx.fillStyle = stripeCol;
  ctx.fillRect(0, h - 5, w, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(0, 0, w, 2);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (sub) {
    ctx.font = '700 26px system-ui, -apple-system, sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.39);
    ctx.fillStyle = 'rgba(235,240,248,0.82)';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(sub, w * 0.5, h * 0.72);
  } else {
    ctx.font = '800 32px system-ui, -apple-system, sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.48);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeInteriorTexture(label, accentHex) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  const hexCss = '#' + accentHex.toString(16).padStart(6, '0');
  const isTech = label === 'TECH';
  const isStyle = label === 'STYLE';
  const isMarket = label === 'MARKET';

  // Warm / cool ambient room depth gradient
  const bg = ctx.createLinearGradient(0, 0, 0, 128);
  if (isTech) {
    bg.addColorStop(0, '#182433');
    bg.addColorStop(0.55, '#1d2d40');
    bg.addColorStop(1, '#0e1622');
  } else if (isStyle) {
    bg.addColorStop(0, '#2e2521');
    bg.addColorStop(0.6, '#3a2e28');
    bg.addColorStop(1, '#1a1412');
  } else if (isMarket) {
    bg.addColorStop(0, '#222b26');
    bg.addColorStop(0.6, '#2b3630');
    bg.addColorStop(1, '#161b18');
  } else {
    bg.addColorStop(0, '#2c1f16');
    bg.addColorStop(0.55, '#3b291d');
    bg.addColorStop(1, '#1c130d');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);

  // Soft overhead pendant light cones painted directly with smooth alpha fade (no flat 3D cones!)
  for (const lx of [42, 128, 214]) {
    const cone = ctx.createRadialGradient(lx, 12, 4, lx, 52, 68);
    cone.addColorStop(0, isTech ? 'rgba(180,235,255,0.42)' : 'rgba(255,220,155,0.44)');
    cone.addColorStop(0.4, isTech ? 'rgba(120,205,245,0.16)' : 'rgba(255,190,105,0.14)');
    cone.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cone;
    ctx.fillRect(lx - 72, 0, 144, 128);

    // Subtle pendant wire + lamp shade
    ctx.strokeStyle = 'rgba(20,22,26,0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, 16); ctx.stroke();
    ctx.fillStyle = isTech ? '#d8f4ff' : '#ffe8b8';
    ctx.beginPath(); ctx.arc(lx, 18, 5, 0, Math.PI * 2); ctx.fill();
  }

  // Interior shelves / racks / counters matching store theme
  if (isTech) {
    ctx.fillStyle = '#0c121b';
    ctx.fillRect(14, 72, 228, 56);
    for (const bx of [28, 86, 144, 198]) {
      ctx.fillStyle = '#1f364d';
      ctx.fillRect(bx, 42, 34, 24);
      ctx.fillStyle = 'rgba(0,210,255,0.45)';
      ctx.fillRect(bx + 2, 44, 30, 20);
      ctx.fillStyle = '#cfd8e4';
      ctx.fillRect(bx + 10, 68, 14, 6);
    }
  } else if (isStyle) {
    // Hanging garment rail & neutral folded displays
    ctx.strokeStyle = '#9aa0a8';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(22, 48); ctx.lineTo(234, 48); ctx.stroke();
    const tones = ['#c8bfb4', '#39404b', '#b86258', '#d9d2c5', '#2c3d4f', '#9c8674'];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = tones[i];
      ctx.fillRect(30 + i * 32, 50, 22, 34);
    }
    ctx.fillStyle = '#221c18';
    ctx.fillRect(16, 92, 224, 36);
  } else if (isMarket) {
    // Tidy tiered shelves with small colorful product packs
    for (const sy of [46, 68, 90]) {
      ctx.fillStyle = '#3c4842';
      ctx.fillRect(16, sy, 224, 5);
      for (let px = 22; px < 226; px += 18) {
        ctx.fillStyle = ((px + sy) % 36 === 0) ? '#d98f4e' : (((px + sy) % 54 === 0) ? '#59a66b' : '#d6d1c4');
        ctx.fillRect(px, sy - 12, 12, 12);
      }
    }
  } else {
    // Cozy CAFE back shelves, jars, chalk menu board, espresso counter
    ctx.fillStyle = '#231710';
    ctx.fillRect(20, 36, 78, 36); // menu board
    ctx.strokeStyle = 'rgba(240,235,220,0.45)';
    ctx.lineWidth = 2;
    for (const ly of [46, 54, 62]) {
      ctx.beginPath(); ctx.moveTo(30, ly); ctx.lineTo(86, ly); ctx.stroke();
    }
    for (const sy of [48, 66]) {
      ctx.fillStyle = '#5c412d';
      ctx.fillRect(116, sy, 120, 4);
      for (let j = 0; j < 6; j++) {
        ctx.fillStyle = j % 2 === 0 ? '#d8c4a8' : hexCss;
        ctx.fillRect(122 + j * 18, sy - 10, 10, 10);
      }
    }
    // Counter bar + espresso silhouette
    ctx.fillStyle = '#1f150f';
    ctx.fillRect(0, 82, 256, 46);
    ctx.fillStyle = '#73533a';
    ctx.fillRect(0, 78, 256, 6);
    ctx.fillStyle = '#9aa4b0';
    ctx.fillRect(156, 60, 28, 18);
  }

  // Soft interior vignette
  const vig = ctx.createRadialGradient(128, 64, 48, 128, 64, 148);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(8,6,4,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 256, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeEndpointBrace(pA, pB, radius, mat) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 6);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(pA).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function buildPlanterFoliage(px, pz, plinthMat, soilMat, leafBaseColor) {
  const g = new THREE.Group();
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.40, 0.54, 10), plinthMat);
  pot.position.set(px, 0.33, pz);
  pot.castShadow = true;
  pot.receiveShadow = true;
  const potRim = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.56, 0.09, 10), plinthMat);
  potRim.position.set(px, 0.58, pz);
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.05, 10), soilMat);
  soil.position.set(px, 0.59, pz);
  g.add(pot, potRim, soil);

  // Tapered woody stem inside planter
  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.048, 0.36, 6),
    new THREE.MeshStandardMaterial({ color: 0x4a392c, roughness: 0.92 })
  );
  stem.position.set(px, 0.72, pz);
  g.add(stem);

  // Layered irregular angled foliage tufts in 3 natural botanical shades (no smooth plastic spheres!)
  const shades = [
    new THREE.MeshStandardMaterial({ color: leafBaseColor, roughness: 0.86, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(leafBaseColor).offsetHSL(0.015, -0.04, 0.06), roughness: 0.84, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(leafBaseColor).offsetHSL(-0.015, 0.02, -0.05), roughness: 0.88, flatShading: true })
  ];
  const tuftGeo = new THREE.DodecahedronGeometry(0.21, 0);
  const offsets = [
    [0, 0.94, 0, 1.05, 0.82, 1.05],
    [-0.22, 0.84, 0.14, 0.85, 0.72, 0.9],
    [0.24, 0.82, 0.12, 0.88, 0.68, 0.84],
    [0.06, 0.80, -0.22, 0.82, 0.74, 0.86],
    [-0.14, 0.98, -0.10, 0.72, 0.66, 0.76],
    [0.14, 1.00, 0.04, 0.64, 0.58, 0.72]
  ];
  for (let i = 0; i < offsets.length; i++) {
    const [ox, oy, oz, sx, sy, sz] = offsets[i];
    const m = new THREE.Mesh(tuftGeo, shades[i % shades.length]);
    m.scale.set(sx, sy, sz);
    m.rotation.set(i * 0.7, i * 1.3, i * 0.4);
    m.position.set(px + ox, oy, pz + oz);
    m.castShadow = true;
    g.add(m);
  }
  return g;
}

/**
 * Builds a complete Petrol Station / Fuel Canopy with sleek fascia signage,
 * 4 pump islands with bollards, convenience shop, and price totem.
 */
export function buildPetrolStation() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const concrete = new THREE.MeshStandardMaterial({ color: 0x3b424d, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.18, 0.18), roughnessMap: pbr.concreteRoughMap, roughness: 0.92 });
  const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe6ecf2, roughness: 0.36, metalness: 0.28, envMapIntensity: 1.05 });
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xe84a27, emissive: 0x9c2810, emissiveIntensity: 0.25, roughness: 0.35 });
  const glowWhite = new THREE.MeshBasicMaterial({ color: 0xfff8e8 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, metalness: 0.80, roughness: 0.34, envMapIntensity: 1.1 });
  const pumpMat = new THREE.MeshPhysicalMaterial({ color: 0xcf3224, roughness: 0.28, metalness: 0.30, clearcoat: 0.75, envMapIntensity: 1.05 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x162634, metalness: 0.45, roughness: 0.12, clearcoat: 0.8, envMapIntensity: 1.15 });
  const bollardMat = new THREE.MeshStandardMaterial({ color: 0xe6b422, roughness: 0.55 });

  // Paved forecourt pad
  const pad = new THREE.Mesh(new THREE.BoxGeometry(28, 0.14, 22), concrete);
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  g.add(pad);

  // Main overhead canopy + bevel accent fascia
  const roof = new THREE.Mesh(new THREE.BoxGeometry(18, 0.85, 13), canopyMat);
  roof.position.set(0, 5.4, 2.5);
  roof.castShadow = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(18.2, 0.26, 13.2), accentMat);
  trim.position.set(0, 5.20, 2.5);
  const topLip = new THREE.Mesh(new THREE.BoxGeometry(18.3, 0.10, 13.3), steelMat);
  topLip.position.set(0, 5.84, 2.5);
  g.add(roof, trim, topLip);

  const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#141922', '#ffffff', 'APEX FUEL', '24H EXPRESS', 256, 72, '#e84a27') });
  for (const sz of [9.06, -4.06]) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(8.5, 1.38), signMat);
    s.position.set(0, 5.46, sz);
    if (sz < 0) s.rotation.y = Math.PI;
    g.add(s);
  }

  // Tapered steel canopy support pillars with concrete bases
  for (const [px, pz] of [[-6.5, 0], [6.5, 0], [-6.5, 5], [6.5, 5]]) {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.42, 0.65, 10), concrete);
    base.position.set(px, 0.40, pz);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 4.9, 12), canopyMat);
    col.position.set(px, 2.75, pz);
    g.add(base, col);
  }

  // Recessed ceiling light strips underneath canopy
  for (const lx of [-4, 0, 4]) {
    const lt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 9.2), glowWhite);
    lt.position.set(lx, 4.95, 2.5);
    g.add(lt);
  }

  // 2 Pump islands with 4 fuel dispensers + safety bollards
  for (const ix of [-3.2, 3.2]) {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 6.4), canopyMat);
    curb.position.set(ix, 0.21, 2.5);
    g.add(curb);
    for (const bz of [-0.5, 5.5]) {
      const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.82, 8), bollardMat);
      bol.position.set(ix, 0.56, bz);
      g.add(bol);
    }
    for (const pz of [0.8, 4.2]) {
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.92, 0.52), pumpMat);
      pump.position.set(ix, 1.24, pz);
      const sideTrim = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.45, 0.14), steelMat);
      sideTrim.position.set(ix, 1.20, pz);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.26, 0.60), canopyMat);
      top.position.set(ix, 2.18, pz);
      const screen = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.26, 0.54), glowWhite);
      screen.position.set(ix, 1.56, pz);
      g.add(pump, sideTrim, top, screen);
    }
  }

  // Convenience mart building behind canopy with interior depth backing
  const shop = new THREE.Mesh(new THREE.BoxGeometry(16, 4.4, 7.2), canopyMat);
  shop.position.set(0, 2.25, -7.2);
  shop.castShadow = true;
  const shopCap = new THREE.Mesh(new THREE.BoxGeometry(16.3, 0.28, 7.5), steelMat);
  shopCap.position.set(0, 4.52, -7.2);
  const shopInt = new THREE.Mesh(
    new THREE.PlaneGeometry(11.4, 2.35),
    new THREE.MeshBasicMaterial({ map: makeInteriorTexture('MARKET', 0xe84a27) })
  );
  shopInt.position.set(-0.6, 1.65, -3.57);
  const shopWin = new THREE.Mesh(new THREE.PlaneGeometry(11.4, 2.35), glassMat);
  shopWin.position.set(-0.6, 1.65, -3.55);
  const door = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.55, 0.14), steelMat);
  door.position.set(5.8, 1.38, -3.54);
  g.add(shop, shopCap, shopInt, shopWin, door);

  // Roadside Price Totem Sign
  const totem = new THREE.Mesh(new THREE.BoxGeometry(1.9, 6.4, 0.52), steelMat);
  totem.position.set(11.2, 3.2, 8.2);
  const priceTex = makeSignTexture('#141922', '#ffcb38', '95  $3.49', '98  $3.99', 192, 96, '#e84a27');
  const priceBoard = new THREE.Mesh(new THREE.BoxGeometry(1.98, 2.2, 0.58), new THREE.MeshBasicMaterial({ map: priceTex }));
  priceBoard.position.set(11.2, 4.8, 8.2);
  g.add(totem, priceBoard);

  return g;
}

/**
 * Builds an Auto Service Garage & Tuning Shop with bay doors, lift posts, and tire stacks.
 */
export function buildServiceGarage() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x39424e, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.18, 0.18), roughnessMap: pbr.concreteRoughMap, roughness: 0.85, metalness: 0.18 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0xe5392a, emissive: 0x8a1c12, emissiveIntensity: 0.28, roughness: 0.4 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x222832, metalness: 0.78, roughness: 0.38, envMapIntensity: 1.0 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x6f7c8e, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.28, 0.28), metalness: 0.65, roughness: 0.40, envMapIntensity: 1.05 });
  const bayDark = new THREE.MeshBasicMaterial({ color: 0x161b24 });
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.90 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x2e343e, roughness: 0.92 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(28, 0.14, 22), floorMat);
  pad.position.y = 0.07;
  pad.receiveShadow = true;
  g.add(pad);

  const hall = new THREE.Mesh(new THREE.BoxGeometry(20, 6.2, 11), wallMat);
  hall.position.set(0, 3.15, -4.5);
  hall.castShadow = true;
  const cornice = new THREE.Mesh(new THREE.BoxGeometry(20.5, 0.32, 11.4), steelMat);
  cornice.position.set(0, 6.26, -4.5);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(20.2, 0.24, 11.2), trimMat);
  stripe.position.set(0, 5.75, -4.5);
  g.add(hall, cornice, stripe);

  const sign = new THREE.Mesh(
    new THREE.BoxGeometry(9.2, 1.32, 0.24),
    new THREE.MeshBasicMaterial({ map: makeSignTexture('#141922', '#ffffff', 'APEX GARAGE', 'TUNE • REPAIR', 256, 72, '#e5392a') })
  );
  sign.position.set(0, 6.95, 1.0);
  g.add(sign);

  // 3 service bays with steel header frames (center bay rolled open!)
  for (let i = -1; i <= 1; i++) {
    const bx = i * 5.6;
    const frameTop = new THREE.Mesh(new THREE.BoxGeometry(4.55, 0.20, 0.24), steelMat);
    frameTop.position.set(bx, 3.96, 1.08);
    g.add(frameTop);
    if (i === 0) {
      const opening = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 3.8), bayDark);
      opening.position.set(bx, 2.0, 1.06);
      const liftPost = new THREE.Mesh(new THREE.BoxGeometry(0.22, 2.8, 0.22), trimMat);
      liftPost.position.set(bx - 1.5, 1.5, 0.5);
      const liftPostR = liftPost.clone();
      liftPostR.position.x = bx + 1.5;
      g.add(opening, liftPost, liftPostR);
    } else {
      const roller = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.8, 0.14), doorMat);
      roller.position.set(bx, 2.0, 1.04);
      g.add(roller);
    }
  }

  // Stacked tires beside garage corner
  const tireGeo = new THREE.TorusGeometry(0.32, 0.12, 8, 14);
  tireGeo.rotateX(Math.PI / 2);
  for (let t = 0; t < 4; t++) {
    const ti = new THREE.Mesh(tireGeo, tireMat);
    ti.position.set(11.2, 0.26 + t * 0.24, -1.2);
    g.add(ti);
  }
  return g;
}

/**
 * Builds a sleek glass-and-steel Bus Stop Shelter with bench, route board, and clean BUS sign.
 */
export function buildBusStop() {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x263140, metalness: 0.78, roughness: 0.36, envMapIntensity: 1.05 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x2d4558, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0.42, clearcoat: 0.85, clearcoatRoughness: 0.06, envMapIntensity: 1.15 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, normalMap: pbr.woodNormalMap, normalScale: new THREE.Vector2(0.24, 0.24), roughness: 0.78 });
  const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#14253e', '#ffffff', 'BUS STOP', '', 192, 52, '#f4b41a') });
  const adMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#141c28', '#ffffff', 'APEX BAY', 'ROUTE 14', 160, 240, '#e5392a') });

  for (const sx of [-1.95, 1.95]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 2.74, 10), frameMat);
    post.position.set(sx, 1.37, -0.62);
    post.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.10, 12), frameMat);
    base.position.set(sx, 0.11, -0.62);
    g.add(post, base);
  }
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.82, 2.15, 0.05), glassMat);
  backGlass.position.set(0, 1.38, -0.62);
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.15, 1.48), glassMat);
  sideGlass.position.set(-1.95, 1.38, 0.08);
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.92, 0);
  roofShape.quadraticCurveTo(0.18, 0.34, 1.12, -0.06);
  roofShape.lineTo(1.12, -0.14);
  roofShape.quadraticCurveTo(0.18, 0.24, -0.92, -0.08);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 4.55, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  roofGeo.rotateY(Math.PI / 2);
  roofGeo.translate(-2.275, 2.72, 0.12);
  const roof = new THREE.Mesh(roofGeo, frameMat);
  roof.castShadow = true;
  roof.receiveShadow = true;

  const adFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.02, 1.32), frameMat);
  adFrame.position.set(1.96, 1.28, 0.06);
  adFrame.castShadow = true;
  const lightBox = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.86), adMat);
  lightBox.rotation.y = Math.PI / 2;
  lightBox.position.set(2.045, 1.28, 0.06);
  const lightBoxBack = lightBox.clone();
  lightBoxBack.rotation.y = -Math.PI / 2;
  lightBoxBack.position.x = 1.875;

  for (const bz of [-0.34, -0.18, -0.02]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.065, 0.12), benchMat);
    slat.position.set(-0.2, 0.56, bz);
    slat.castShadow = true;
    g.add(slat);
  }
  for (const bx of [-1.1, 0.7]) {
    const bLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.50, 8), frameMat);
    bLeg.position.set(bx, 0.29, -0.18);
    g.add(bLeg);
  }
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.42, 0.09), signMat);
  sign.position.set(0, 2.98, 0.94);
  g.add(backGlass, sideGlass, roof, adFrame, lightBox, lightBoxBack, sign);
  return g;
}

/**
 * Builds a detailed architectural urban Shop / Cafe storefront with warm stucco facade,
 * side-wall paneling & downspout, painted fake-depth interior window, recessed curved awning
 * with mathematically exact brace arms, crisp modern sign, and leafy botanical planters.
 */
export function buildStorefrontRow(label = 'CAFE', accentHex = 0xff6b35) {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const hexCss = '#' + accentHex.toString(16).padStart(6, '0');
  const wallTint = label === 'TECH' ? 0xd2d8e0 : (label === 'STYLE' ? 0xdfd7cf : (label === 'MARKET' ? 0xd6dbd4 : 0xdcd3c6));
  const wallMat = new THREE.MeshStandardMaterial({ color: wallTint, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.14, 0.14), roughness: 0.92, metalness: 0.0 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x3b424d, roughness: 0.88, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d232c, metalness: 0.72, roughness: 0.36, envMapIntensity: 1.05 });
  const sideBandMat = new THREE.MeshStandardMaterial({ color: 0x525a66, roughness: 0.82 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd4ae62, metalness: 0.86, roughness: 0.24, envMapIntensity: 1.2 });
  const interiorMat = new THREE.MeshBasicMaterial({ map: makeInteriorTexture(label, accentHex) });
  const winGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x1e3040, transparent: true, opacity: 0.34, metalness: 0.35, roughness: 0.08, clearcoat: 0.85, clearcoatRoughness: 0.05, envMapIntensity: 1.05 });

  // Crisp striped canvas fabric awning texture with subtle woven shade
  const ac = document.createElement('canvas');
  ac.width = 256; ac.height = 128;
  const actx = ac.getContext('2d');
  for (let x = 0; x < 256; x += 32) {
    actx.fillStyle = (x / 32) % 2 === 0 ? hexCss : '#ede8df';
    actx.fillRect(x, 0, 32, 128);
  }
  const shade = actx.createLinearGradient(0, 0, 0, 128);
  shade.addColorStop(0, 'rgba(0,0,0,0.12)');
  shade.addColorStop(1, 'rgba(255,255,255,0.06)');
  actx.fillStyle = shade;
  actx.fillRect(0, 0, 256, 128);
  const awningTex = new THREE.CanvasTexture(ac);
  awningTex.colorSpace = THREE.SRGBColorSpace;
  awningTex.wrapS = THREE.RepeatWrapping;
  awningTex.anisotropy = 4;
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.84, side: THREE.DoubleSide });
  const signTex = makeSignTexture('#141922', '#f4f6fa', label, '', 256, 64, hexCss);
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.96 });

  // Main warm stucco body + stone plinth + stepped cornice + pilasters
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.5, 5.2), wallMat);
  body.position.y = 2.25;
  body.castShadow = true;
  body.receiveShadow = true;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.74, 0.56, 5.34), plinthMat);
  plinth.position.y = 0.28;
  plinth.receiveShadow = true;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(9.94, 0.32, 5.52), trimMat);
  parapet.position.y = 4.56;
  parapet.castShadow = true;
  const corniceLip = new THREE.Mesh(new THREE.BoxGeometry(10.12, 0.14, 5.70), plinthMat);
  corniceLip.position.y = 4.78;
  corniceLip.castShadow = true;
  for (const px of [-4.62, 4.62]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.46, 4.5, 0.28), plinthMat);
    pil.position.set(px, 2.25, 2.66);
    pil.castShadow = true;
    pil.receiveShadow = true;
    g.add(pil);
  }

  // Side-wall architectural detailing (recessed string course, faux clerestory vents & rainwater downspout!)
  for (const sx of [-1, 1]) {
    const course = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 4.95), sideBandMat);
    course.position.set(sx * 4.82, 3.22, 0);
    const sideLower = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 4.95), sideBandMat);
    sideLower.position.set(sx * 4.82, 1.48, 0);
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 4.35, 8), trimMat);
    pipe.position.set(sx * 4.84, 2.28, -2.18);
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.52, 1.15), trimMat);
    vent.position.set(sx * 4.82, 3.72, 0.5);
    g.add(course, sideLower, pipe, vent);
  }

  // Rooftop HVAC unit with circular fan shroud collar
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.90, 1.5), plinthMat);
  hvac.position.set(2.2, 5.08, -0.6);
  hvac.castShadow = true;
  const fanShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.16, 12), trimMat);
  fanShroud.position.set(2.2, 5.58, -0.6);
  g.add(body, plinth, parapet, corniceLip, hvac, fanShroud);

  // Painted fake-depth warm interior behind crisp low-glare smoked shop glass (no flat floating cones!)
  const interior = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.25), interiorMat);
  interior.position.set(0, 1.62, 2.615);
  const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.25), winGlassMat);
  winGlass.position.set(0, 1.62, 2.65);
  g.add(interior, winGlass);

  // Anodized mullions + central brass-handled entrance door + stone sill
  for (const mx of [-3.6, -1.2, 1.2, 3.6]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.38, 0.14), trimMat);
    mullion.position.set(mx, 1.62, 2.68);
    g.add(mullion);
  }
  const doorHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.54, 8), brassMat);
  doorHandle.position.set(0.28, 1.36, 2.74);
  const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.22, 0.06), trimMat);
  kickPlate.position.set(0, 0.62, 2.70);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.18, 0.26), plinthMat);
  sill.position.set(0, 0.48, 2.69);
  g.add(doorHandle, kickPlate, sill);

  // Curved barrel-front fabric awning cleanly nestled between the front pilasters + flashing + exact-endpoint braces!
  const awWidth = 8.48;
  const awShape = new THREE.Shape();
  awShape.moveTo(0, 0.42);
  awShape.quadraticCurveTo(1.08, 0.34, 1.56, -0.26);
  awShape.lineTo(1.56, -0.48);
  awShape.lineTo(1.50, -0.48);
  awShape.lineTo(1.50, -0.26);
  awShape.quadraticCurveTo(1.04, 0.27, 0, 0.34);
  awShape.closePath();
  const awGeo = new THREE.ExtrudeGeometry(awShape, { depth: awWidth, bevelEnabled: false, curveSegments: 8 });
  awGeo.rotateY(-Math.PI / 2);
  awGeo.translate(awWidth * 0.5, 2.95, 2.63);
  const awning = new THREE.Mesh(awGeo, awningMat);
  awning.castShadow = true;
  awning.receiveShadow = true;
  const awFlash = new THREE.Mesh(new THREE.BoxGeometry(awWidth + 0.08, 0.09, 0.10), trimMat);
  awFlash.position.set(0, 3.36, 2.66);
  const awHem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, awWidth + 0.04, 8).rotateZ(Math.PI / 2), trimMat);
  awHem.position.set(0, 2.66, 4.13);
  g.add(awning, awFlash, awHem);

  // Mathematically exact steel support braces connecting front wall -> underside of awning front hem
  for (const rx of [-3.95, 0, 3.95]) {
    const pWall = new THREE.Vector3(rx, 2.38, 2.66);
    const pUnderAwning = new THREE.Vector3(rx, 2.74, 3.92);
    g.add(makeEndpointBrace(pWall, pUnderAwning, 0.022, trimMat));
  }

  // Sleek framed fascia signboard
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.94, 0.16), trimMat);
  signFrame.position.set(0, 3.94, 2.66);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.58, 0.78), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 3.94, 2.75);
  g.add(signFrame, sign);

  // Flanking tapered planters with multi-shade jagged botanical foliage (no plastic balls!)
  const plantColor = label === 'CAFE' ? 0x3b6e3c : (label === 'TECH' ? 0x336947 : 0x456e38);
  g.add(buildPlanterFoliage(-4.05, 3.24, plinthMat, soilMat, plantColor));
  g.add(buildPlanterFoliage( 4.05, 3.24, plinthMat, soilMat, plantColor));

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
  const pbr = getPBRKit();
  const wallMat = new THREE.MeshStandardMaterial({ color: wallHex, normalMap: pbr.brickNormalMap, normalScale: new THREE.Vector2(1.05, 1.05), roughness: 0.86 });
  const roofMat = new THREE.MeshStandardMaterial({ color: roofHex, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.80 });
  const winMat = new THREE.MeshBasicMaterial({ color: 0xffebb8 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, normalMap: pbr.woodNormalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.75 });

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
