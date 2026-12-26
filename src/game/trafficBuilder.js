import * as THREE from 'three';
import { createContactShadowTexture, createGlowTexture } from './textures.js';

let cache = null;

function ensureCache() {
  if (cache) return cache;
  const shadowTex = createContactShadowTexture();
  const redGlowTex = createGlowTexture('rgba(255,44,58,0.9)', 'rgba(255,10,30,0)');
  const whiteGlowTex = createGlowTexture('rgba(255,248,220,0.95)', 'rgba(255,240,180,0)');
  const amberGlowTex = createGlowTexture('rgba(255,176,0,0.95)', 'rgba(255,120,0,0)');

  // Pre-allocated shared geometries & materials drastically cut GC & shader compile stutter on Android
  cache = {
    geo: {
      tireSmall: new THREE.CylinderGeometry(0.32, 0.32, 0.22, 12).rotateZ(Math.PI / 2),
      rimSmall:  new THREE.CylinderGeometry(0.18, 0.18, 0.24, 10).rotateZ(Math.PI / 2),
      tireSuv:   new THREE.CylinderGeometry(0.39, 0.39, 0.26, 12).rotateZ(Math.PI / 2),
      rimSuv:    new THREE.CylinderGeometry(0.22, 0.22, 0.28, 10).rotateZ(Math.PI / 2),
      tireHeavy: new THREE.CylinderGeometry(0.46, 0.46, 0.30, 12).rotateZ(Math.PI / 2),
      rimHeavy:  new THREE.CylinderGeometry(0.26, 0.26, 0.32, 10).rotateZ(Math.PI / 2),
      tailBox:   new THREE.BoxGeometry(0.36, 0.14, 0.06),
      headBox:   new THREE.BoxGeometry(0.34, 0.14, 0.06),
      cone:      new THREE.ConeGeometry(0.18, 0.62, 10),
      shadowPlane: new THREE.PlaneGeometry(1, 1)
    },
    mat: {
      tire:      new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.90 }),
      rim:       new THREE.MeshStandardMaterial({ color: 0xbac4d1, metalness: 0.85, roughness: 0.28 }),
      glass:     new THREE.MeshPhysicalMaterial({ color: 0x101824, metalness: 0.85, roughness: 0.10, clearcoat: 0.9, envMapIntensity: 1.5 }),
      tail:      new THREE.MeshBasicMaterial({ color: 0xff2838 }),
      head:      new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
      amber:     new THREE.MeshBasicMaterial({ color: 0xf5a600 }),
      darkFrame: new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.85 }),
      chromeRail:new THREE.MeshStandardMaterial({ color: 0xbac2cc, metalness: 0.9, roughness: 0.25 }),
      truckCab:  new THREE.MeshStandardMaterial({ color: 0x2b3648, metalness: 0.55, roughness: 0.32 }),
      busPod:    new THREE.MeshStandardMaterial({ color: 0xe2e7ec, roughness: 0.55 }),
      orange:    new THREE.MeshStandardMaterial({ color: 0xff621a, roughness: 0.5 }),
      white:     new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4 }),
      shadow:    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
      redSprite: new THREE.SpriteMaterial({ map: redGlowTex, transparent: true, opacity: 0.48, blending: THREE.AdditiveBlending, depthWrite: false }),
      whiteSprite: new THREE.SpriteMaterial({ map: whiteGlowTex, transparent: true, opacity: 0.44, blending: THREE.AdditiveBlending, depthWrite: false }),
      amberGlowTex
    },
    sedanMats: [0xd4d9df, 0x2a4d78, 0x8f242c, 0x3b444f, 0x2a6656, 0x998b78, 0x1b1e24, 0xc7ccd2].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.58, roughness: 0.22, clearcoat: 0.92, clearcoatRoughness: 0.11 })
    ),
    truckMats: [0xe8ecf0, 0xd9e1e8, 0xf2c94c, 0x4b749f, 0xd96b27].map(
      (color) => new THREE.MeshStandardMaterial({ color, metalness: 0.18, roughness: 0.52 })
    ),
    busMats: [0x1c69b5, 0xe8b620, 0xd13c34, 0x268568, 0xe6eaf0].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.42, roughness: 0.30, clearcoat: 0.75 })
    )
  };
  return cache;
}

function makeWheel(sizeKey) {
  const c = ensureCache();
  const g = new THREE.Group();
  const tireGeo = sizeKey === 'heavy' ? c.geo.tireHeavy : (sizeKey === 'suv' ? c.geo.tireSuv : c.geo.tireSmall);
  const rimGeo  = sizeKey === 'heavy' ? c.geo.rimHeavy  : (sizeKey === 'suv' ? c.geo.rimSuv  : c.geo.rimSmall);
  g.add(new THREE.Mesh(tireGeo, c.mat.tire), new THREE.Mesh(rimGeo, c.mat.rim));
  return g;
}

function addShadow(group, w, l) {
  const c = ensureCache();
  const sh = new THREE.Mesh(c.geo.shadowPlane, c.mat.shadow);
  sh.scale.set(w + 0.6, l + 0.7, 1);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  group.add(sh);
}

function addTrafficLights(group, w, halfL, yRear, yFront) {
  const c = ensureCache();
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(c.geo.tailBox, c.mat.tail);
    tl.position.set(side * (w * 0.35), yRear, halfL + 0.01);
    group.add(tl);

    const hl = new THREE.Mesh(c.geo.headBox, c.mat.head);
    hl.position.set(side * (w * 0.35), yFront, -halfL - 0.01);
    group.add(hl);

    const rg = new THREE.Sprite(c.mat.redSprite);
    rg.position.set(side * (w * 0.35), yRear, halfL + 0.12);
    rg.scale.set(0.82, 0.56, 1);
    group.add(rg);

    const wg = new THREE.Sprite(c.mat.whiteSprite);
    wg.position.set(side * (w * 0.35), yFront, -halfL - 0.12);
    wg.scale.set(0.95, 0.65, 1);
    group.add(wg);
  }
}

export function buildTrafficVehicle(type = 'sedan') {
  const c = ensureCache();
  const group = new THREE.Group();
  const wheels = [];

  if (type === 'sedan' || type === 'hatch') {
    const isHatch = type === 'hatch';
    const w = isHatch ? 1.82 : 1.90;
    const l = isHatch ? 3.95 : 4.42;
    const bodyMat = c.sedanMats[Math.floor(Math.random() * c.sedanMats.length)];

    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.58, l), bodyMat);
    lower.position.y = 0.58;
    lower.castShadow = true;
    group.add(lower);

    const cabinLen = isHatch ? l * 0.62 : l * 0.50;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.50, cabinLen), bodyMat);
    cabin.position.set(0, 1.09, isHatch ? 0.28 : 0.08);
    group.add(cabin);

    const win = new THREE.Mesh(new THREE.BoxGeometry(w - 0.19, 0.34, cabinLen + 0.05), c.mat.glass);
    win.position.copy(cabin.position);
    group.add(win);

    // Subtle side bumpers for crisp silhouette
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.14, l + 0.04), c.mat.darkFrame);
    bumper.position.y = 0.34;
    group.add(bumper);

    for (const [wx, wz] of [[-w * 0.48, -l * 0.31], [w * 0.48, -l * 0.31], [-w * 0.48, l * 0.30], [w * 0.48, l * 0.30]]) {
      const wh = makeWheel('small');
      wh.position.set(wx, 0.32, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.64, 0.58);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 1.38 };
  }

  if (type === 'suv') {
    const w = 2.04;
    const l = 4.76;
    const bodyMat = c.sedanMats[Math.floor(Math.random() * c.sedanMats.length)];

    const lower = new THREE.Mesh(new THREE.BoxGeometry(w, 0.72, l), bodyMat);
    lower.position.y = 0.70;
    lower.castShadow = true;
    group.add(lower);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(w - 0.20, 0.66, l * 0.66), bodyMat);
    cabin.position.set(0, 1.36, 0.32);
    group.add(cabin);

    const win = new THREE.Mesh(new THREE.BoxGeometry(w - 0.14, 0.44, l * 0.62), c.mat.glass);
    win.position.copy(cabin.position);
    group.add(win);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, l * 0.52), c.mat.chromeRail);
      rail.position.set(side * 0.66, 1.72, 0.34);
      group.add(rail);
    }

    for (const [wx, wz] of [[-w * 0.48, -l * 0.31], [w * 0.48, -l * 0.31], [-w * 0.48, l * 0.31], [w * 0.48, l * 0.31]]) {
      const wh = makeWheel('suv');
      wh.position.set(wx, 0.39, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.80, 0.76);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 1.76 };
  }

  if (type === 'truck') {
    const w = 2.42;
    const l = 7.4;
    const boxMat = c.truckMats[Math.floor(Math.random() * c.truckMats.length)];

    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2.35, 5.25), boxMat);
    box.position.set(0, 1.88, 0.92);
    box.castShadow = true;
    group.add(box);

    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.08, 5.05), c.mat.amber);
      st.position.set(side * (w * 0.5 + 0.01), 0.95, 0.92);
      group.add(st);
    }

    const cab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 1.65, 1.95), c.mat.truckCab);
    cab.position.set(0, 1.38, -2.65);
    cab.castShadow = true;
    group.add(cab);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.62, 0.08), c.mat.glass);
    windshield.position.set(0, 1.72, -3.62);
    group.add(windshield);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w - 0.45, 0.35, l - 0.4), c.mat.darkFrame);
    chassis.position.y = 0.55;
    group.add(chassis);

    for (const [wx, wz] of [[-1.12, -2.55], [1.12, -2.55], [-1.12, 1.35], [1.12, 1.35], [-1.12, 2.55], [1.12, 2.55]]) {
      const wh = makeWheel('heavy');
      wh.position.set(wx, 0.46, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.72, 0.78);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 3.1 };
  }

  if (type === 'bus') {
    const w = 2.52;
    const l = 9.4;
    const bodyMat = c.busMats[Math.floor(Math.random() * c.busMats.length)];
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, 2.48, l), bodyMat);
    body.position.y = 1.66;
    body.castShadow = true;
    group.add(body);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.92, l - 0.38), c.mat.glass);
    winBand.position.y = 1.98;
    group.add(winBand);

    for (const pz of [-2.2, 1.8]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 1.8), c.mat.busPod);
      pod.position.set(0, 3.02, pz);
      group.add(pod);
    }

    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.22, 0.06), c.mat.amber);
    sign.position.set(0, 2.66, -l * 0.5 - 0.02);
    group.add(sign);

    for (const [wx, wz] of [[-1.18, -2.95], [1.18, -2.95], [-1.18, 2.65], [1.18, 2.65]]) {
      const wh = makeWheel('heavy');
      wh.position.set(wx, 0.46, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.78, 0.72);
    addShadow(group, w, l);
    return { group, wheels, type, halfW: w * 0.5, halfL: l * 0.5, height: 3.15 };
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
