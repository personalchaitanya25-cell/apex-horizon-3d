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
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x263142, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: pbr.brushedRoughMap, metalness: 0.92, roughness: 0.88, envMapIntensity: 2.1 });
  const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x304a60, transparent: true, opacity: 0.56, roughness: 0.03, metalness: 0.86, clearcoat: 1.0, clearcoatRoughness: 0.015, envMapIntensity: 2.85 });
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, normalMap: pbr.woodNormalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 0.78 });
  const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#0e2a4d', '#ffc233', 'BUS STOP', '', 192, 52) });
  const adMat = new THREE.MeshBasicMaterial({ map: makeSignTexture('#132136', '#00e5ff', 'APEX BAY', 'ROUTE 14', 160, 240) });

  // Cylindrical flanged steel support posts (zero boxy pillars!)
  for (const sx of [-1.95, 1.95]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 2.74, 10), frameMat);
    post.position.set(sx, 1.37, -0.62);
    post.castShadow = true;
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.10, 12), frameMat);
    base.position.set(sx, 0.11, -0.62);
    g.add(post, base);
  }
  const backGlass = new THREE.Mesh(new THREE.BoxGeometry(3.82, 2.15, 0.06), glassMat);
  backGlass.position.set(0, 1.38, -0.62);
  const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.15, 1.48), glassMat);
  sideGlass.position.set(-1.95, 1.38, 0.08);
  // Curved cantilevered aluminum & tempered-glass shelter canopy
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

  // Framed illuminated transit route display box
  const adFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.02, 1.32), frameMat);
  adFrame.position.set(1.96, 1.28, 0.06);
  adFrame.castShadow = true;
  const lightBox = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.86), adMat);
  lightBox.rotation.y = Math.PI / 2;
  lightBox.position.set(2.045, 1.28, 0.06);
  const lightBoxBack = lightBox.clone();
  lightBoxBack.rotation.y = -Math.PI / 2;
  lightBoxBack.position.x = 1.875;

  // Slatted wooden bench on contoured steel brackets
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
  const sign = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.44, 0.09), signMat);
  sign.position.set(0, 2.98, 0.94);
  g.add(backGlass, sideGlass, roof, adFrame, lightBox, lightBoxBack, sign);
  return g;
}

/**
 * Builds a detailed architectural urban Shop / Cafe storefront with textured stone plinth,
 * pilasters, stepped cornice, curved fabric awning with steel rods, entrance door,
 * warm recessed interior, HVAC fan unit, and tapered planters with multi-cluster shrubs.
 */
export function buildStorefrontRow(label = 'CAFE', accentHex = 0xff6b35) {
  const g = new THREE.Group();
  const pbr = getPBRKit();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xd8d1c7, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.85, 0.85), roughnessMap: pbr.concreteRoughMap, roughness: 1.0, metalness: 0.0 });
  const plinthMat = new THREE.MeshStandardMaterial({ color: 0x454d59, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.90, 0.90), roughnessMap: pbr.concreteRoughMap, roughness: 1.0, metalness: 0.0 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e242e, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.28, 0.28), roughnessMap: pbr.brushedRoughMap, metalness: 0.92, roughness: 0.88, envMapIntensity: 2.0 });
  const brassMat = new THREE.MeshStandardMaterial({ color: 0xd6b064, metalness: 0.94, roughness: 0.22, envMapIntensity: 2.1 });
  const interiorMat = new THREE.MeshBasicMaterial({ color: 0x4d3c28 });
  const shelfMat = new THREE.MeshBasicMaterial({ color: 0x8f6b48 });
  const winGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x223444, transparent: true, opacity: 0.56, metalness: 0.86, roughness: 0.035, clearcoat: 1.0, clearcoatRoughness: 0.015, envMapIntensity: 2.9 });
  const warmBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });

  // Crisp high-res striped canvas fabric awning texture
  const ac = document.createElement('canvas');
  ac.width = 256; ac.height = 128;
  const actx = ac.getContext('2d');
  const hexCss = '#' + accentHex.toString(16).padStart(6, '0');
  for (let x = 0; x < 256; x += 32) {
    actx.fillStyle = (x / 32) % 2 === 0 ? hexCss : '#f0ece4';
    actx.fillRect(x, 0, 32, 128);
  }
  const awningTex = new THREE.CanvasTexture(ac);
  awningTex.colorSpace = THREE.SRGBColorSpace;
  awningTex.wrapS = THREE.RepeatWrapping;
  awningTex.anisotropy = 8;
  const awningMat = new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.78 });
  const signTex = makeSignTexture('#141a24', hexCss, label, '', 256, 64);
  const shrubMat = new THREE.MeshStandardMaterial({ color: 0x2c6e3a, roughness: 0.82 });
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.96 });

  // Main textured stucco body + dark stone plinth + stepped cornice + architectural side pilasters
  const body = new THREE.Mesh(new THREE.BoxGeometry(9.6, 4.5, 5.2), wallMat);
  body.position.y = 2.25;
  body.castShadow = true;
  body.receiveShadow = true;
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(9.74, 0.56, 5.34), plinthMat);
  plinth.position.y = 0.28;
  plinth.receiveShadow = true;
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(9.96, 0.34, 5.56), trimMat);
  parapet.position.y = 4.56;
  parapet.castShadow = true;
  const corniceLip = new THREE.Mesh(new THREE.BoxGeometry(10.16, 0.14, 5.74), plinthMat);
  corniceLip.position.y = 4.78;
  corniceLip.castShadow = true;
  for (const px of [-4.65, 4.65]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(0.46, 4.5, 0.28), plinthMat);
    pil.position.set(px, 2.25, 2.66);
    pil.castShadow = true;
    pil.receiveShadow = true;
    g.add(pil);
  }

  // Detailed rooftop mechanical HVAC unit with circular fan shroud collar
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.92, 1.5), plinthMat);
  hvac.position.set(2.2, 5.10, -0.6);
  hvac.castShadow = true;
  const fanShroud = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.18, 12), trimMat);
  fanShroud.position.set(2.2, 5.62, -0.6);
  g.add(body, plinth, parapet, corniceLip, hvac, fanShroud);

  // Warm recessed interior backing + glowing pendant lights behind reflective shop glass
  const interior = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.25), interiorMat);
  interior.position.set(0, 1.62, 2.61);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.28, 0.08), shelfMat);
  shelf.position.set(0, 1.38, 2.62);
  g.add(interior, shelf);
  for (const px of [-2.2, 0, 2.2]) {
    const pendant = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.16, 10), warmBulbMat);
    pendant.position.set(px, 2.38, 2.63);
    g.add(pendant);
  }
  const winGlass = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.25), winGlassMat);
  winGlass.position.set(0, 1.62, 2.65);
  g.add(winGlass);

  // Crisp anodized mullions + central brass-handled entrance door + stone sill
  for (const mx of [-3.6, -1.2, 1.2, 3.6]) {
    const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.38, 0.14), trimMat);
    mullion.position.set(mx, 1.62, 2.68);
    g.add(mullion);
  }
  const doorHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8), brassMat);
  doorHandle.position.set(0.28, 1.36, 2.74);
  const kickPlate = new THREE.Mesh(new THREE.BoxGeometry(2.26, 0.22, 0.06), trimMat);
  kickPlate.position.set(0, 0.62, 2.70);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(7.52, 0.18, 0.26), plinthMat);
  sill.position.set(0, 0.48, 2.69);
  g.add(doorHandle, kickPlate, sill);

  // Curved barrel-front fabric café awning + steel support rods
  const awShape = new THREE.Shape();
  awShape.moveTo(0, 0.42);
  awShape.quadraticCurveTo(1.18, 0.34, 1.72, -0.32);
  awShape.lineTo(1.72, -0.56);
  awShape.lineTo(1.66, -0.56);
  awShape.lineTo(1.66, -0.32);
  awShape.quadraticCurveTo(1.14, 0.26, 0, 0.34);
  awShape.closePath();
  const awGeo = new THREE.ExtrudeGeometry(awShape, { depth: 8.85, bevelEnabled: false, curveSegments: 8 });
  awGeo.rotateY(-Math.PI / 2);
  awGeo.translate(4.425, 2.95, 2.62);
  const awning = new THREE.Mesh(awGeo, awningMat);
  awning.castShadow = true;
  awning.receiveShadow = true;
  g.add(awning);
  for (const rx of [-4.15, 0, 4.15]) {
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.35, 6), trimMat);
    rod.position.set(rx, 2.66, 3.25);
    rod.rotation.x = 1.08;
    g.add(rod);
  }

  // Framed fascia signboard
  const signFrame = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.96, 0.16), trimMat);
  signFrame.position.set(0, 3.94, 2.66);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4.56, 0.78), new THREE.MeshBasicMaterial({ map: signTex }));
  sign.position.set(0, 3.94, 2.75);
  g.add(signFrame, sign);

  // Flanking tapered octagonal stone planters with multi-lobe sculpted shrubbery
  for (const px of [-4.15, 4.15]) {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.42, 0.56, 8), plinthMat);
    pot.position.set(px, 0.34, 3.28);
    pot.castShadow = true;
    pot.receiveShadow = true;
    const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.06, 8), soilMat);
    soil.position.set(px, 0.61, 3.28);
    g.add(pot, soil);
    for (const [bx, by, bz, br] of [[0, 0.86, 0, 0.36], [-0.22, 0.76, 0.14, 0.25], [0.22, 0.78, -0.10, 0.24]]) {
      const lobe = new THREE.Mesh(new THREE.SphereGeometry(br, 10, 8), shrubMat);
      lobe.scale.set(1.08, 0.86, 1.04);
      lobe.position.set(px + bx, by, 3.28 + bz);
      lobe.castShadow = true;
      g.add(lobe);
    }
  }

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
