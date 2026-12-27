import * as THREE from 'three';
import { createContactShadowTexture, createGlowTexture } from './textures.js';
import { getPBRKit } from './pbrKit.js';

let cache = null;

function createBeveledProfileGeo(points, width, bevel = 0.06) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    s.lineTo(points[i][0], points[i][1]);
  }
  s.closePath();
  const depth = Math.max(0.2, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.8,
    bevelSegments: 2,
    curveSegments: 8
  });
  geo.translate(0, 0, -depth * 0.5);
  // Rotate so profile +X faces forward (-Z)
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function ensureCache() {
  if (cache) return cache;
  const shadowTex = createContactShadowTexture();
  const redGlowTex = createGlowTexture('rgba(255,44,58,0.9)', 'rgba(255,10,30,0)');
  const whiteGlowTex = createGlowTexture('rgba(255,248,220,0.95)', 'rgba(255,240,180,0)');
  const amberGlowTex = createGlowTexture('rgba(255,176,0,0.95)', 'rgba(255,120,0,0)');

  // Pre-allocated curved beveled traffic body silhouettes (drastically better than stacked bricks!)
  const sedanBodyGeo = createBeveledProfileGeo([
    [-2.06, 0.24], [2.04, 0.24], [2.18, 0.44], [2.08, 0.68], [1.22, 0.78],
    [0.54, 1.32], [-0.90, 1.34], [-1.62, 0.84], [-2.12, 0.76], [-2.18, 0.46]
  ], 1.88, 0.07);

  const hatchBodyGeo = createBeveledProfileGeo([
    [-1.88, 0.24], [1.86, 0.24], [1.96, 0.46], [1.86, 0.70], [1.05, 0.80],
    [0.42, 1.36], [-1.36, 1.36], [-1.90, 0.82], [-1.96, 0.46]
  ], 1.82, 0.07);

  const suvBodyGeo = createBeveledProfileGeo([
    [-2.24, 0.30], [2.22, 0.30], [2.36, 0.56], [2.28, 0.92], [1.30, 1.02],
    [0.62, 1.72], [-1.85, 1.72], [-2.28, 1.02], [-2.34, 0.58]
  ], 2.02, 0.08);

  const busBodyGeo = createBeveledProfileGeo([
    [-4.55, 0.42], [4.55, 0.42], [4.70, 0.62], [4.72, 2.74], [4.56, 2.94],
    [4.24, 3.00], [-4.32, 3.00], [-4.60, 2.90], [-4.72, 2.68], [-4.72, 0.64]
  ], 2.52, 0.09);

  const makeTireGeo = (r, w) => {
    const hw = w * 0.5;
    const pts = [
      new THREE.Vector2(r * 0.6, -hw),
      new THREE.Vector2(r * 0.94, -hw * 0.92),
      new THREE.Vector2(r, -hw * 0.6),
      new THREE.Vector2(r, hw * 0.6),
      new THREE.Vector2(r * 0.94, hw * 0.92),
      new THREE.Vector2(r * 0.6, hw)
    ];
    return new THREE.LatheGeometry(pts, 16).rotateZ(Math.PI / 2);
  };

  const pbr = getPBRKit();
  cache = {
    geo: {
      sedanBody: sedanBodyGeo,
      hatchBody: hatchBodyGeo,
      suvBody:   suvBodyGeo,
      busBody:   busBodyGeo,
      tireSmall: makeTireGeo(0.33, 0.24),
      rimSmall:  new THREE.CylinderGeometry(0.19, 0.19, 0.14, 12).rotateZ(Math.PI / 2),
      spokeSmall: new THREE.BoxGeometry(0.03, 0.036, 0.36),
      tireSuv:   makeTireGeo(0.40, 0.28),
      rimSuv:    new THREE.CylinderGeometry(0.23, 0.23, 0.16, 12).rotateZ(Math.PI / 2),
      spokeSuv:  new THREE.BoxGeometry(0.034, 0.044, 0.44),
      tireHeavy: makeTireGeo(0.47, 0.32),
      rimHeavy:  new THREE.CylinderGeometry(0.26, 0.26, 0.18, 12).rotateZ(Math.PI / 2),
      spokeHeavy: new THREE.BoxGeometry(0.038, 0.052, 0.50),
      tailBox:   new THREE.BoxGeometry(0.42, 0.10, 0.07),
      headBox:   new THREE.BoxGeometry(0.40, 0.11, 0.07),
      plateBox:  new THREE.BoxGeometry(0.44, 0.12, 0.04),
      mirrorBox: new THREE.BoxGeometry(0.18, 0.09, 0.12),
      cone:      new THREE.ConeGeometry(0.18, 0.62, 10),
      shadowPlane: new THREE.PlaneGeometry(1, 1)
    },
    mat: {
      tire:      new THREE.MeshStandardMaterial({ color: 0x161920, normalMap: pbr.tireNormalMap, normalScale: new THREE.Vector2(0.75, 0.75), roughness: 0.88 }),
      rim:       new THREE.MeshStandardMaterial({ color: 0xd4dde8, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.24, 0.24), metalness: 0.94, roughness: 0.19, envMapIntensity: 1.75 }),
      barrel:    new THREE.MeshStandardMaterial({ color: 0x1f252e, metalness: 0.68, roughness: 0.46 }),
      glass:     new THREE.MeshPhysicalMaterial({ color: 0x0c1a2a, metalness: 0.86, roughness: 0.05, clearcoat: 1.0, envMapIntensity: 2.15 }),
      tail:      new THREE.MeshBasicMaterial({ color: 0xff2838 }),
      head:      new THREE.MeshBasicMaterial({ color: 0xfff9e2 }),
      amber:     new THREE.MeshBasicMaterial({ color: 0xf7ae12 }),
      plate:     new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.4 }),
      darkFrame: new THREE.MeshStandardMaterial({ color: 0x161a21, roughness: 0.78 }),
      chromeRail:new THREE.MeshStandardMaterial({ color: 0xd8e0ea, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.24, 0.24), metalness: 0.95, roughness: 0.18, envMapIntensity: 1.7 }),
      truckCab:  new THREE.MeshPhysicalMaterial({ color: 0x2f435c, normalMap: pbr.carFlakeNormalMap, normalScale: new THREE.Vector2(0.12, 0.12), metalness: 0.66, roughness: 0.24, clearcoat: 0.88, envMapIntensity: 1.6 }),
      busPod:    new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.42, metalness: 0.15 }),
      busStripe: new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.34, metalness: 0.12 }),
      orange:    new THREE.MeshStandardMaterial({ color: 0xff621a, roughness: 0.45 }),
      white:     new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35 }),
      shadow:    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.64, depthWrite: false }),
      shadowCore:new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.82, depthWrite: false }),
      redSprite: new THREE.SpriteMaterial({ map: redGlowTex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
      whiteSprite: new THREE.SpriteMaterial({ map: whiteGlowTex, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
      amberGlowTex
    },
    sedanMats: [
      0xe8edf3, // Pearl White
      0x1e4a7d, // Deep Navy Metallic
      0x9e1f2c, // Racing Burgundy
      0x3a434f, // Metallic Graphite
      0x1f6454, // British Emerald
      0xb6aa98, // Champagne Silver
      0x181c24, // Obsidian Black
      0xc65b2b, // Sunset Copper
      0x276fb8  // Electric Blue
    ].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, normalMap: pbr.carFlakeNormalMap, normalScale: new THREE.Vector2(0.12, 0.12), metalness: 0.66, roughness: 0.18, clearcoat: 1.0, clearcoatRoughness: 0.05, envMapIntensity: 1.9 })
    ),
    truckMats: [0xedf1f5, 0xd4dde6, 0xe8bc3a, 0x3b658f, 0xd46224].map(
      (color) => new THREE.MeshStandardMaterial({ color, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.42, 0.42), metalness: 0.32, roughness: 0.48, envMapIntensity: 1.15 })
    ),
    busMats: [0x1a5fa6, 0xe4b21c, 0xb82e29, 0x1e7d62, 0xe8edf3].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, normalMap: pbr.carFlakeNormalMap, normalScale: new THREE.Vector2(0.12, 0.12), metalness: 0.50, roughness: 0.24, clearcoat: 0.90, envMapIntensity: 1.55 })
    )
  };
  return cache;
}

function makeWheel(sizeKey) {
  const c = ensureCache();
  const g = new THREE.Group();
  const tireGeo = sizeKey === 'heavy' ? c.geo.tireHeavy : (sizeKey === 'suv' ? c.geo.tireSuv : c.geo.tireSmall);
  const rimGeo  = sizeKey === 'heavy' ? c.geo.rimHeavy  : (sizeKey === 'suv' ? c.geo.rimSuv  : c.geo.rimSmall);
  const spGeo   = sizeKey === 'heavy' ? c.geo.spokeHeavy : (sizeKey === 'suv' ? c.geo.spokeSuv : c.geo.spokeSmall);
  const hw      = sizeKey === 'heavy' ? 0.145 : (sizeKey === 'suv' ? 0.125 : 0.105);

  g.add(new THREE.Mesh(tireGeo, c.mat.tire), new THREE.Mesh(rimGeo, c.mat.barrel));
  // 5-spoke star alloy wheel face on both outer/inner faces!
  for (let i = 0; i < 3; i++) {
    for (const sx of [-1, 1]) {
      const sp = new THREE.Mesh(spGeo, c.mat.rim);
      sp.position.x = sx * hw;
      sp.rotation.x = (i * Math.PI) / 3;
      g.add(sp);
    }
  }
  return g;
}

function addShadow(group, w, l) {
  const c = ensureCache();
  // Soft outer penumbra + tighter darker core so traffic sits grounded in Daylight
  const outer = new THREE.Mesh(c.geo.shadowPlane, c.mat.shadow);
  outer.scale.set(w + 1.05, l + 1.15, 1);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.022;

  const core = new THREE.Mesh(c.geo.shadowPlane, c.mat.shadowCore);
  core.scale.set(w + 0.25, l + 0.30, 1);
  core.rotation.x = -Math.PI / 2;
  core.position.y = 0.026;
  group.add(outer, core);
}

function addMirrors(group, w, y, z, bodyMat) {
  const c = ensureCache();
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(c.geo.mirrorBox, bodyMat);
    m.position.set(side * (w * 0.5 + 0.09), y, z);
    group.add(m);
  }
}

function addTrafficLights(group, w, halfL, yRear, yFront, showPlate = true) {
  const c = ensureCache();
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(c.geo.tailBox, c.mat.tail);
    tl.position.set(side * (w * 0.34), yRear, halfL + 0.01);
    group.add(tl);

    const hl = new THREE.Mesh(c.geo.headBox, c.mat.head);
    hl.position.set(side * (w * 0.34), yFront, -halfL - 0.01);
    group.add(hl);

    const rg = new THREE.Sprite(c.mat.redSprite);
    rg.position.set(side * (w * 0.34), yRear, halfL + 0.12);
    rg.scale.set(0.76, 0.50, 1);
    group.add(rg);

    const wg = new THREE.Sprite(c.mat.whiteSprite);
    wg.position.set(side * (w * 0.34), yFront, -halfL - 0.12);
    wg.scale.set(0.88, 0.58, 1);
    group.add(wg);
  }
  if (showPlate) {
    const plR = new THREE.Mesh(c.geo.plateBox, c.mat.plate);
    plR.position.set(0, yRear - 0.15, halfL + 0.01);
    group.add(plR);
  }
}

export function buildTrafficVehicle(type = 'sedan') {
  const c = ensureCache();
  const group = new THREE.Group();
  const wheels = [];

  if (type === 'sedan' || type === 'hatch') {
    const isHatch = type === 'hatch';
    const w = isHatch ? 1.82 : 1.90;
    const l = isHatch ? 3.96 : 4.40;
    const bodyMat = c.sedanMats[Math.floor(Math.random() * c.sedanMats.length)];

    const body = new THREE.Mesh(isHatch ? c.geo.hatchBody : c.geo.sedanBody, bodyMat);
    body.castShadow = true;
    group.add(body);

    // Flush angled front windshield, rear window & side window panels with B-pillar!
    const winLen = isHatch ? 1.86 : 1.82;
    const winZ = isHatch ? 0.34 : 0.16;
    const sideGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.32, winLen), c.mat.glass);
    sideGlass.position.set(0, 1.04, winZ);
    group.add(sideGlass);
    // Crisp B-pillar divider bar across side windows
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.33, 0.10), c.mat.darkFrame);
    bPillar.position.set(0, 1.04, winZ + 0.08);
    group.add(bPillar);
    // Subtle painted roof panel & shark-fin antenna
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w - 0.34, 0.04, isHatch ? 1.56 : 1.38), bodyMat);
    roof.position.set(0, isHatch ? 1.36 : 1.34, isHatch ? 0.32 : 0.18);
    group.add(roof);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.08, 0.16), c.mat.darkFrame);
    fin.position.set(0, isHatch ? 1.40 : 1.38, isHatch ? 0.90 : 0.68);
    group.add(fin);

    // Subtle sport rear trunk lip spoiler + lower diffuser trim
    const lip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, 0.055, 0.16), c.mat.darkFrame);
    lip.position.set(0, isHatch ? 1.35 : 0.86, isHatch ? 1.42 : 2.02);
    group.add(lip);
    const diff = new THREE.Mesh(new THREE.BoxGeometry(w * 0.78, 0.14, 0.10), c.mat.darkFrame);
    diff.position.set(0, 0.32, l * 0.49);
    group.add(diff);

    // Center high-mount LED brake strip
    const chmsl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.05), c.mat.tail);
    chmsl.position.set(0, 1.24, isHatch ? 1.34 : 0.96);
    group.add(chmsl);

    // Recessed front grille + lower fog-light bar
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.18, 0.10), c.mat.darkFrame);
    grille.position.set(0, 0.42, -l * 0.49);
    const grillBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.54, 0.035, 0.12), c.mat.chromeRail);
    grillBar.position.set(0, 0.46, -l * 0.49);
    group.add(grille, grillBar);

    addMirrors(group, w, 0.94, -0.58, bodyMat);

    for (const [wx, wz] of [[-w * 0.47, -l * 0.31], [w * 0.47, -l * 0.31], [-w * 0.47, l * 0.30], [w * 0.47, l * 0.30]]) {
      const wh = makeWheel('small');
      wh.position.set(wx, 0.33, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.62, 0.56, true);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 1.38 };
  }

  if (type === 'suv') {
    const w = 2.04;
    const l = 4.74;
    const bodyMat = c.sedanMats[Math.floor(Math.random() * c.sedanMats.length)];

    const body = new THREE.Mesh(c.geo.suvBody, bodyMat);
    body.castShadow = true;
    group.add(body);

    const win = new THREE.Mesh(new THREE.BoxGeometry(w + 0.01, 0.44, l * 0.54), c.mat.glass);
    win.position.set(0, 1.36, 0.44);
    group.add(win);
    for (const pz of [-0.08, 0.94]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, 0.45, 0.10), c.mat.darkFrame);
      pillar.position.set(0, 1.36, pz);
      group.add(pillar);
    }

    // Roof rails + crossbars
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, l * 0.48), c.mat.chromeRail);
      rail.position.set(side * 0.66, 1.79, 0.48);
      group.add(rail);
    }
    for (const cz of [-0.24, 0.88]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.045, 0.08), c.mat.darkFrame);
      cross.position.set(0, 1.81, cz);
      group.add(cross);
    }

    // Rear silver skidplate & front slatted grille
    const skid = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.18, 0.10), c.mat.chromeRail);
    skid.position.set(0, 0.42, l * 0.49);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.60, 0.28, 0.12), c.mat.darkFrame);
    grille.position.set(0, 0.62, -l * 0.49);
    const grillBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.04, 0.14), c.mat.chromeRail);
    grillBar.position.set(0, 0.66, -l * 0.49);
    group.add(skid, grille, grillBar);

    addMirrors(group, w, 1.18, -0.62, bodyMat);

    for (const [wx, wz] of [[-w * 0.47, -l * 0.31], [w * 0.47, -l * 0.31], [-w * 0.47, l * 0.31], [w * 0.47, l * 0.31]]) {
      const wh = makeWheel('suv');
      wh.position.set(wx, 0.40, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.82, 0.72, true);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 1.82 };
  }

  if (type === 'truck') {
    const w = 2.42;
    const l = 7.4;
    const boxMat = c.truckMats[Math.floor(Math.random() * c.truckMats.length)];

    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2.38, 5.28), boxMat);
    box.position.set(0, 1.88, 0.92);
    box.castShadow = true;
    group.add(box);

    // Metallic vertical cargo roll-door frames, amber side markers, chrome underrun & fuel tanks
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 5.10), c.mat.amber);
      st.position.set(side * (w * 0.5 + 0.01), 0.92, 0.92);
      const underrun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.0), c.mat.chromeRail);
      underrun.position.set(side * (w * 0.44), 0.56, 0.15);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.25, 10).rotateX(Math.PI / 2), c.mat.chromeRail);
      tank.position.set(side * 0.98, 0.62, -1.35);
      group.add(st, underrun, tank);
    }
    const rearDoorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.28, 0.06), c.mat.darkFrame);
    rearDoorSeam.position.set(0, 1.88, 3.57);
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 0.16, 0.12), c.mat.chromeRail);
    rearBar.position.set(0, 0.52, 3.60);
    group.add(rearDoorSeam, rearBar);

    // Aero cab + roof wind deflector fairing + side cab windows & wing mirrors
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 1.66, 1.98), c.mat.truckCab);
    cab.position.set(0, 1.38, -2.65);
    cab.castShadow = true;
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.65, 1.25), c.mat.truckCab);
    fairing.position.set(0, 2.48, -2.25);
    fairing.rotation.x = 0.42;
    group.add(cab, fairing);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.64, 0.09), c.mat.glass);
    windshield.position.set(0, 1.72, -3.64);
    const cabSideGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.56, 1.12), c.mat.glass);
    cabSideGlass.position.set(0, 1.72, -2.85);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.45, 0.10), c.mat.chromeRail);
    grille.position.set(0, 0.96, -3.64);
    group.add(windshield, cabSideGlass, grille);

    // Roof amber clearance LEDs
    for (const mx of [-0.65, 0, 0.65]) {
      const mk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), c.mat.amber);
      mk.position.set(mx, 2.26, -3.56);
      group.add(mk);
    }

    addMirrors(group, w, 1.68, -3.32, c.mat.darkFrame);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w - 0.45, 0.35, l - 0.4), c.mat.darkFrame);
    chassis.position.y = 0.55;
    group.add(chassis);

    for (const [wx, wz] of [[-1.12, -2.55], [1.12, -2.55], [-1.12, 1.35], [1.12, 1.35], [-1.12, 2.55], [1.12, 2.55]]) {
      const wh = makeWheel('heavy');
      wh.position.set(wx, 0.47, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.72, 0.76, true);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 3.1 };
  }

  if (type === 'bus') {
    const w = 2.52;
    const l = 9.4;
    const bodyMat = c.busMats[Math.floor(Math.random() * c.busMats.length)];
    const body = new THREE.Mesh(c.geo.busBody, bodyMat);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Lower dark bumper skirt + wheel arch trim running along both sides
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.38, l + 0.04), c.mat.darkFrame);
    skirt.position.y = 0.56;
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.32, 0.24), c.mat.darkFrame);
    frontBumper.position.set(0, 0.56, -l * 0.5 - 0.01);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.32, 0.24), c.mat.darkFrame);
    rearBumper.position.set(0, 0.56, l * 0.5 + 0.01);
    group.add(skirt, frontBumper, rearBumper);

    // Crisp white transit livery accent stripe below windows
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.20, l - 0.24), c.mat.busStripe);
    stripe.position.y = 1.24;
    group.add(stripe);

    // Panoramic tinted windows (slightly protruding flush bezel) + slim mullions
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.96, l - 0.34), c.mat.glass);
    winBand.position.y = 1.98;
    group.add(winBand);

    for (let pz = -3.4; pz <= 3.4; pz += 1.7) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.98, 0.11), c.mat.darkFrame);
      p.position.set(0, 1.98, pz);
      group.add(p);
    }

    // Front panoramic windshield bezel + rear tinted glass panel
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 1.08, 0.09), c.mat.glass);
    frontGlass.position.set(0, 1.96, -l * 0.5 - 0.02);
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.32, 0.68, 0.08), c.mat.glass);
    rearGlass.position.set(0, 2.08, l * 0.5 + 0.01);
    group.add(frontGlass, rearGlass);

    // Chrome window belt trim + rear engine vent louvers
    const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, 0.07, l - 0.28), c.mat.chromeRail);
    beltTrim.position.y = 1.48;
    const rearLouver = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.56, 0.07), c.mat.darkFrame);
    rearLouver.position.set(0, 0.98, l * 0.5 + 0.02);
    group.add(beltTrim, rearLouver);

    // Sculpted twin roof AC units with dark grille vents
    for (const pz of [-2.1, 1.85]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 1.9), c.mat.busPod);
      pod.position.set(0, 3.10, pz);
      const podVent = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.06, 1.35), c.mat.darkFrame);
      podVent.position.set(0, 3.21, pz);
      group.add(pod, podVent);
    }

    // Dark marquee housing + glowing amber LED destination banner
    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.32, 0.10), c.mat.darkFrame);
    signFrame.position.set(0, 2.66, -l * 0.5 - 0.02);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.19, 0.08), c.mat.amber);
    sign.position.set(0, 2.66, -l * 0.5 - 0.05);
    group.add(signFrame, sign);

    addMirrors(group, w + 0.04, 1.78, -l * 0.5 + 0.12, c.mat.darkFrame);

    for (const [wx, wz] of [[-1.18, -2.95], [1.18, -2.95], [-1.18, 2.65], [1.18, 2.65]]) {
      const wh = makeWheel('heavy');
      wh.position.set(wx, 0.47, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.78, 0.72, true);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 3.24 };
  }

  if (type === 'motorcycle') {
    const bikeColors = [0xd91a2a, 0x00a8e8, 0xffb300, 0x16a34a, 0xe8edf3, 0x222730];
    const bikeColor = bikeColors[Math.floor(Math.random() * bikeColors.length)];
    const bikeMat = new THREE.MeshPhysicalMaterial({ color: bikeColor, metalness: 0.72, roughness: 0.18, clearcoat: 1.0 });
    const riderJackets = [0x1c212b, 0x7c1f24, 0x1b4c7d, 0x2f3b32];
    const jacketMat = new THREE.MeshStandardMaterial({ color: riderJackets[Math.floor(Math.random() * riderJackets.length)], roughness: 0.65 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x252e3e, roughness: 0.85 });
    const helmetMat = new THREE.MeshPhysicalMaterial({ color: Math.random() > 0.5 ? 0xf2f6fa : bikeColor, metalness: 0.5, roughness: 0.14, clearcoat: 1.0 });

    const wheelGeo = new THREE.TorusGeometry(0.28, 0.085, 8, 16);
    wheelGeo.rotateY(Math.PI / 2);
    const discGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.04, 12);
    discGeo.rotateZ(Math.PI / 2);
    for (const wz of [-0.72, 0.72]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(0, 0.36, wz);
      wGroup.add(new THREE.Mesh(wheelGeo, c.mat.tire), new THREE.Mesh(discGeo, c.mat.rim));
      group.add(wGroup);
      wheels.push(wGroup);
    }

    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.40, 0.78), c.mat.darkFrame);
    engine.position.set(0, 0.52, 0.02);
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.62), bikeMat);
    tank.position.set(0, 0.84, -0.18);
    tank.rotation.x = 0.12;
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.56), bikeMat);
    fairing.position.set(0, 0.82, -0.58);
    fairing.rotation.x = -0.35;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.06), c.mat.glass);
    screen.position.set(0, 1.04, -0.66);
    screen.rotation.x = -0.65;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.10, 0.58), c.mat.darkFrame);
    seat.position.set(0, 0.78, 0.32);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.16, 0.42), bikeMat);
    tail.position.set(0, 0.84, 0.68);
    tail.rotation.x = 0.25;
    const fork = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.64, 0.08), c.mat.chromeRail);
    fork.position.set(0, 0.66, -0.62);
    fork.rotation.x = -0.28;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.05, 0.05), c.mat.darkFrame);
    bar.position.set(0, 0.96, -0.50);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.72, 8).rotateX(Math.PI / 2), c.mat.chromeRail);
    exhaust.position.set(0.20, 0.42, 0.46);
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.08), c.mat.head);
    hl.position.set(0, 0.84, -0.88);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.07, 0.06), c.mat.tail);
    tl.position.set(0, 0.88, 0.90);
    group.add(engine, tank, fairing, screen, seat, tail, fork, bar, exhaust, hl, tl);

    // Helmeted Motorcycle Rider leaning forward naturally
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.54, 0.24), jacketMat);
    torso.position.set(0, 1.12, 0.12);
    torso.rotation.x = -0.44;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 10, 8), helmetMat);
    helmet.position.set(0, 1.48, -0.06);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, 0.10), c.mat.glass);
    visor.position.set(0, 1.47, -0.18);
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.42, 0.10), jacketMat);
      arm.position.set(sx * 0.24, 1.06, -0.22);
      arm.rotation.x = 0.88;
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.48, 0.15), pantsMat);
      leg.position.set(sx * 0.19, 0.64, 0.14);
      leg.rotation.x = 0.22;
      group.add(arm, leg);
    }
    group.add(torso, helmet, visor);

    const rg = new THREE.Sprite(c.mat.redSprite);
    rg.position.set(0, 0.88, 0.98);
    rg.scale.set(0.55, 0.42, 1);
    const wg = new THREE.Sprite(c.mat.whiteSprite);
    wg.position.set(0, 0.84, -0.96);
    wg.scale.set(0.68, 0.46, 1);
    group.add(rg, wg);

    addShadow(group, 0.95, 2.0);
    return { group, wheels, type, halfW: 0.48, halfL: 1.02, height: 1.66 };
  }

  if (type === 'sports') {
    const w = 1.98;
    const l = 4.46;
    const bodyMat = c.sedanMats[Math.floor(Math.random() * c.sedanMats.length)];
    const body = new THREE.Mesh(c.geo.sedanBody, bodyMat);
    body.scale.set(1.06, 0.86, 1.02);
    body.castShadow = true;
    group.add(body);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.05, 0.28), c.mat.darkFrame);
    wing.position.set(0, 0.98, l * 0.43);
    const stL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.12), c.mat.darkFrame);
    stL.position.set(-0.55, 0.86, l * 0.43);
    const stR = stL.clone();
    stR.position.x = 0.55;
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, 0.26, 1.72), c.mat.glass);
    glass.position.set(0, 0.92, 0.14);
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, 0.05, 0.24), c.mat.darkFrame);
    splitter.position.set(0, 0.20, -l * 0.48);
    group.add(wing, stL, stR, glass, splitter);
    addMirrors(group, w, 0.82, -0.58, bodyMat);
    for (const [wx, wz] of [[-w * 0.49, -l * 0.31], [w * 0.49, -l * 0.31], [-w * 0.49, l * 0.30], [w * 0.49, l * 0.30]]) {
      const wh = makeWheel('small');
      wh.position.set(wx, 0.33, wz);
      group.add(wh);
      wheels.push(wh);
    }
    addTrafficLights(group, w, l * 0.5, 0.54, 0.48, true);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 1.24 };
  }

  // Construction Road Barrier + Cones + Flashing Amber Beacon
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.52, 0.22), c.mat.orange);
  board.position.y = 0.82;
  board.castShadow = true;
  group.add(board);

  for (const bx of [-0.75, 0, 0.75]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.54, 0.25), c.mat.white);
    band.position.set(bx, 0.82, 0);
    band.rotation.z = 0.25;
    group.add(band);
  }
  for (const sx of [-1.05, 1.05]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.78, 0.32), c.mat.darkFrame);
    leg.position.set(sx, 0.39, 0);
    group.add(leg);
  }
  for (const cx of [-0.9, 0.9]) {
    const cone = new THREE.Mesh(c.geo.cone, c.mat.orange);
    cone.position.set(cx, 0.31, 0.75);
    group.add(cone);
  }
  const beacon = new THREE.Sprite(new THREE.SpriteMaterial({
    map: c.mat.amberGlowTex, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  beacon.position.set(0, 1.38, 0);
  beacon.scale.set(1.25, 1.25, 1);
  group.add(beacon);

  addShadow(group, 2.5, 1.4);
  return { group, wheels: [], beacon, type: 'barrier', halfW: 1.22, halfL: 0.55, height: 1.2 };
}

/**
 * Lightweight parked vehicle wrapper for parking lots, garages, and fuel stations.
 * Disables glowing headlight sprites to save mobile GPU fill rate!
 */
export function buildParkedVehicle(type = 'sedan') {
  const v = buildTrafficVehicle(type);
  v.group.traverse((obj) => {
    if (obj.isSprite) obj.visible = false;
  });
  return v;
}
