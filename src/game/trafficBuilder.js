import * as THREE from 'three';
import { createContactShadowTexture, createGlowTexture } from './textures.js';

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

  cache = {
    geo: {
      sedanBody: sedanBodyGeo,
      hatchBody: hatchBodyGeo,
      suvBody:   suvBodyGeo,
      tireSmall: makeTireGeo(0.33, 0.24),
      rimSmall:  new THREE.CylinderGeometry(0.20, 0.20, 0.25, 10).rotateZ(Math.PI / 2),
      tireSuv:   makeTireGeo(0.40, 0.28),
      rimSuv:    new THREE.CylinderGeometry(0.24, 0.24, 0.29, 10).rotateZ(Math.PI / 2),
      tireHeavy: makeTireGeo(0.47, 0.32),
      rimHeavy:  new THREE.CylinderGeometry(0.27, 0.27, 0.33, 10).rotateZ(Math.PI / 2),
      tailBox:   new THREE.BoxGeometry(0.40, 0.12, 0.07),
      headBox:   new THREE.BoxGeometry(0.38, 0.12, 0.07),
      cone:      new THREE.ConeGeometry(0.18, 0.62, 10),
      shadowPlane: new THREE.PlaneGeometry(1, 1)
    },
    mat: {
      tire:      new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.88 }),
      rim:       new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.90, roughness: 0.22, envMapIntensity: 1.5 }),
      glass:     new THREE.MeshPhysicalMaterial({ color: 0x0c1624, metalness: 0.92, roughness: 0.06, clearcoat: 1.0, envMapIntensity: 2.0 }),
      tail:      new THREE.MeshBasicMaterial({ color: 0xff2838 }),
      head:      new THREE.MeshBasicMaterial({ color: 0xfff8dc }),
      amber:     new THREE.MeshBasicMaterial({ color: 0xf7ae12 }),
      darkFrame: new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.82 }),
      chromeRail:new THREE.MeshStandardMaterial({ color: 0xd0d8e4, metalness: 0.94, roughness: 0.18 }),
      truckCab:  new THREE.MeshPhysicalMaterial({ color: 0x354860, metalness: 0.62, roughness: 0.26, clearcoat: 0.8 }),
      busPod:    new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.45 }),
      orange:    new THREE.MeshStandardMaterial({ color: 0xff621a, roughness: 0.45 }),
      white:     new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35 }),
      shadow:    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.78, depthWrite: false }),
      redSprite: new THREE.SpriteMaterial({ map: redGlowTex, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }),
      whiteSprite: new THREE.SpriteMaterial({ map: whiteGlowTex, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false }),
      amberGlowTex
    },
    sedanMats: [0xdbe1e8, 0x2a5488, 0xa82530, 0x45505e, 0x2b705e, 0xaea08c, 0x252b34, 0xcad1d8].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.62, roughness: 0.18, clearcoat: 0.95, clearcoatRoughness: 0.08, envMapIntensity: 1.7 })
    ),
    truckMats: [0xedf1f5, 0xd9e1e8, 0xf2c94c, 0x4b749f, 0xd96b27].map(
      (color) => new THREE.MeshStandardMaterial({ color, metalness: 0.22, roughness: 0.48 })
    ),
    busMats: [0x1c69b5, 0xe8b620, 0xd13c34, 0x268568, 0xe6eaf0].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.48, roughness: 0.24, clearcoat: 0.85, envMapIntensity: 1.5 })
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
  sh.scale.set(w + 0.65, l + 0.72, 1);
  sh.rotation.x = -Math.PI / 2;
  sh.position.y = 0.02;
  group.add(sh);
}

function addTrafficLights(group, w, halfL, yRear, yFront) {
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

    // Flush reflective wrap-around cabin glazing extending past bevel wall
    const winLen = isHatch ? 2.02 : 1.98;
    const win = new THREE.Mesh(new THREE.BoxGeometry(w - 0.01, 0.34, winLen), c.mat.glass);
    win.position.set(0, 1.04, isHatch ? 0.34 : 0.14);
    group.add(win);

    // Recessed front grille & lower trim
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.56, 0.18, 0.10), c.mat.darkFrame);
    grille.position.set(0, 0.42, -l * 0.49);
    group.add(grille);

    for (const [wx, wz] of [[-w * 0.47, -l * 0.31], [w * 0.47, -l * 0.31], [-w * 0.47, l * 0.30], [w * 0.47, l * 0.30]]) {
      const wh = makeWheel('small');
      wh.position.set(wx, 0.33, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.62, 0.56);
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

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, l * 0.48), c.mat.chromeRail);
      rail.position.set(side * 0.66, 1.80, 0.48);
      group.add(rail);
    }

    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.60, 0.24, 0.12), c.mat.darkFrame);
    grille.position.set(0, 0.56, -l * 0.49);
    group.add(grille);

    for (const [wx, wz] of [[-w * 0.47, -l * 0.31], [w * 0.47, -l * 0.31], [-w * 0.47, l * 0.31], [w * 0.47, l * 0.31]]) {
      const wh = makeWheel('suv');
      wh.position.set(wx, 0.40, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.80, 0.72);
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

    // Metallic vertical cargo roll-door frames & chrome side bars
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 5.10), c.mat.amber);
      st.position.set(side * (w * 0.5 + 0.01), 0.92, 0.92);
      const underrun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.0), c.mat.chromeRail);
      underrun.position.set(side * (w * 0.44), 0.56, 0.15);
      group.add(st, underrun);
    }
    const rearDoorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.28, 0.06), c.mat.darkFrame);
    rearDoorSeam.position.set(0, 1.88, 3.57);
    group.add(rearDoorSeam);

    // Aero cab + roof wind deflector fairing
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w - 0.12, 1.66, 1.98), c.mat.truckCab);
    cab.position.set(0, 1.38, -2.65);
    cab.castShadow = true;
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(w - 0.24, 0.65, 1.25), c.mat.truckCab);
    fairing.position.set(0, 2.48, -2.25);
    fairing.rotation.x = 0.42;
    group.add(cab, fairing);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.64, 0.09), c.mat.glass);
    windshield.position.set(0, 1.72, -3.64);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.65, 0.45, 0.10), c.mat.chromeRail);
    grille.position.set(0, 0.96, -3.64);
    group.add(windshield, grille);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w - 0.45, 0.35, l - 0.4), c.mat.darkFrame);
    chassis.position.y = 0.55;
    group.add(chassis);

    for (const [wx, wz] of [[-1.12, -2.55], [1.12, -2.55], [-1.12, 1.35], [1.12, 1.35], [-1.12, 2.55], [1.12, 2.55]]) {
      const wh = makeWheel('heavy');
      wh.position.set(wx, 0.47, wz);
      group.add(wh);
      wheels.push(wh);
    }

    addTrafficLights(group, w, l * 0.5, 0.72, 0.76);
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

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.96, l - 0.32), c.mat.glass);
    winBand.position.y = 1.98;
    group.add(winBand);

    // Chrome window belt trim
    const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, 0.08, l - 0.28), c.mat.chromeRail);
    beltTrim.position.y = 1.48;
    group.add(beltTrim);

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
      wh.position.set(wx, 0.47, wz);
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
