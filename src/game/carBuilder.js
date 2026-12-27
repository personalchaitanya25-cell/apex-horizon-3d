import * as THREE from 'three';
import {
  createContactShadowTexture,
  createGlowTexture,
  createCarbonTexture,
  createBrakeRotorTexture,
  createHeadlightBeamTexture,
  createTaillightPoolTexture
} from './textures.js';
import { getPBRKit } from './pbrKit.js';

let sharedShadowTex = null;
let sharedRedGlowTex = null;
let sharedCyanGlowTex = null;
let sharedWhiteGlowTex = null;
let sharedCarbonTex = null;
let sharedRotorTex = null;
let sharedHeadlightBeamTex = null;
let sharedTaillightPoolTex = null;
let sharedCarbonMat = null;
let sharedTireMat = null;
let sharedTireGeo = null;
let sharedTireGeoRear = null;
let sharedRotorMat = null;
let sharedPipeMat = null;
let sharedHeatRingMat = null;
let sharedGlassMat = null;
let sharedHeadMat = null;
let sharedProjectorMat = null;
let sharedWheelWellMat = null;
let sharedInteriorDarkMat = null;
let sharedSeatMat = null;
let sharedMirrorGlassMat = null;
let sharedDashScreenMat = null;
let sharedPlateMat = null;

function createLatheTireGeometry(radius, width) {
  const hw = width * 0.5;
  const rInner = radius * 0.65;
  const rShoulder = radius * 0.94;
  const pts = [
    new THREE.Vector2(rInner, -hw * 0.88),
    new THREE.Vector2(rShoulder * 0.86, -hw),
    new THREE.Vector2(rShoulder, -hw * 0.92),
    new THREE.Vector2(radius, -hw * 0.68),
    new THREE.Vector2(radius, hw * 0.68),
    new THREE.Vector2(rShoulder, hw * 0.92),
    new THREE.Vector2(rShoulder * 0.86, hw),
    new THREE.Vector2(rInner, hw * 0.88)
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function ensureSharedTextures() {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  if (!sharedRedGlowTex) sharedRedGlowTex = createGlowTexture('rgba(255,48,68,0.95)', 'rgba(255,20,40,0)');
  if (!sharedCyanGlowTex) sharedCyanGlowTex = createGlowTexture('rgba(0,235,255,0.95)', 'rgba(0,140,255,0)');
  if (!sharedWhiteGlowTex) sharedWhiteGlowTex = createGlowTexture('rgba(255,248,225,0.95)', 'rgba(220,240,255,0)');
  if (!sharedCarbonTex) sharedCarbonTex = createCarbonTexture();
  if (!sharedRotorTex) sharedRotorTex = createBrakeRotorTexture();
  if (!sharedHeadlightBeamTex) sharedHeadlightBeamTex = createHeadlightBeamTexture();
  if (!sharedTaillightPoolTex) sharedTaillightPoolTex = createTaillightPoolTexture();

  const pbr = getPBRKit();
  if (!sharedCarbonMat) {
    sharedCarbonMat = new THREE.MeshStandardMaterial({
      map: sharedCarbonTex,
      normalMap: pbr.carbonNormalMap,
      normalScale: new THREE.Vector2(0.72, 0.72),
      roughnessMap: pbr.carbonRoughMap,
      color: 0xffffff,
      metalness: 0.52,
      roughness: 0.34,
      envMapIntensity: 1.65
    });
  }
  if (!sharedTireMat) {
    sharedTireMat = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      normalMap: pbr.tireNormalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.86,
      metalness: 0.06
    });
  }
  if (!sharedTireGeo) sharedTireGeo = createLatheTireGeometry(0.36, 0.28);
  if (!sharedTireGeoRear) sharedTireGeoRear = createLatheTireGeometry(0.38, 0.34);
  if (!sharedRotorMat) {
    sharedRotorMat = new THREE.MeshStandardMaterial({
      map: sharedRotorTex,
      metalness: 0.94,
      roughness: 0.20
    });
  }
  if (!sharedPipeMat) {
    sharedPipeMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e2,
      normalMap: pbr.brushedNormalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: pbr.brushedRoughMap,
      metalness: 0.96,
      roughness: 0.22
    });
  }
  if (!sharedHeatRingMat) {
    sharedHeatRingMat = new THREE.MeshStandardMaterial({ color: 0x4b74ff, emissive: 0x1e38aa, emissiveIntensity: 0.45, metalness: 0.9, roughness: 0.2 });
  }
  // Tinted reflective automotive glass revealing the sculpted interior cockpit underneath!
  if (!sharedGlassMat) {
    sharedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1829,
      metalness: 0.28,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.56,
      envMapIntensity: 2.35
    });
  }
  if (!sharedHeadMat) {
    sharedHeadMat = new THREE.MeshBasicMaterial({ color: 0xf8fbff });
  }
  if (!sharedProjectorMat) {
    sharedProjectorMat = new THREE.MeshStandardMaterial({
      color: 0xdbeeff,
      emissive: 0xaaddff,
      emissiveIntensity: 2.2,
      metalness: 0.9,
      roughness: 0.1
    });
  }
  if (!sharedWheelWellMat) {
    sharedWheelWellMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.95 });
  }
  if (!sharedInteriorDarkMat) {
    sharedInteriorDarkMat = new THREE.MeshStandardMaterial({ color: 0x191d24, roughness: 0.88, metalness: 0.08 });
  }
  if (!sharedSeatMat) {
    sharedSeatMat = new THREE.MeshStandardMaterial({ color: 0x262a33, roughness: 0.78, metalness: 0.06 });
  }
  if (!sharedMirrorGlassMat) {
    sharedMirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xc2d8ee, metalness: 0.98, roughness: 0.05, envMapIntensity: 2.2 });
  }
  if (!sharedDashScreenMat) {
    sharedDashScreenMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  }
  if (!sharedPlateMat) {
    sharedPlateMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.4, metalness: 0.1 });
  }
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smooth(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Generates a TRUE sculpted multi-station lofted supercar body BufferGeometry
 * with flared front/rear fenders, coke-bottle waist, sloped hood, tumblehome sides,
 * curved haunches, and crisp shoulder crease lines. Forward = -Z.
 */
function buildSculptedBodyGeometry(carDef) {
  const L = carDef.length;
  const W = carDef.width;
  const H = carDef.height;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const style = carDef.bodyStyle;

  const isHyper = style === 'hyper' || style === 'prototype';
  const isMuscle = style === 'muscle';

  const Nz = 26;
  const profilePts = 18;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = -halfL + u * L;

    const noseTaper = smooth(0.0, 0.14, u);
    const tailTaper = 1.0 - 0.14 * smooth(0.89, 1.0, u);
    const baseWidth = halfW * (0.64 + 0.36 * noseTaper) * tailTaper;

    const fArch = Math.exp(-Math.pow((u - 0.21) / 0.095, 2));
    const rArch = Math.exp(-Math.pow((u - 0.79) / 0.105, 2));
    const waistPinch = Math.exp(-Math.pow((u - 0.50) / 0.16, 2)) * (isHyper ? 0.10 : 0.05);
    const flare = (isHyper ? 0.14 : 0.09) * (fArch * 0.85 + rArch * 1.18) - waistPinch;
    const stationHW = baseWidth + flare;

    const yBot = 0.20 + 0.06 * (1.0 - smooth(0.0, 0.10, u)) + 0.10 * smooth(0.86, 1.0, u);

    let yBelt = 0.44 + 0.28 * smooth(0.02, 0.26, u);
    yBelt += 0.09 * fArch + 0.13 * rArch;
    if (isMuscle) yBelt = 0.49 + 0.29 * smooth(0.0, 0.18, u) + 0.08 * rArch;
    else if (isHyper) yBelt = 0.36 + 0.32 * smooth(0.0, 0.28, u) + 0.11 * fArch + 0.14 * rArch;
    yBelt = Math.min(H * 0.78, yBelt);

    let yDeck;
    if (isMuscle) {
      yDeck = 0.46 + 0.30 * smooth(0.0, 0.18, u) + 0.08 * smooth(0.35, 0.85, u);
    } else if (isHyper) {
      yDeck = 0.34 + 0.30 * smooth(0.0, 0.22, u) + 0.16 * smooth(0.45, 0.82, u) - 0.10 * smooth(0.88, 1.0, u);
    } else {
      yDeck = 0.42 + 0.30 * smooth(0.0, 0.24, u) + 0.12 * smooth(0.45, 0.84, u) - 0.08 * smooth(0.90, 1.0, u);
    }
    const hoodBulge = (u > 0.08 && u < 0.36) ? Math.sin(((u - 0.08) / 0.28) * Math.PI) * (isMuscle ? 0.068 : 0.042) : 0;

    const tumble = 0.82 - 0.08 * (1.0 - fArch - rArch);
    const yMid = yBot + (yBelt - yBot) * 0.54;
    const wRocker = stationHW * 0.92;
    const wFlare = stationHW * 1.03;
    const wShoulder = stationHW * 0.91;
    const wDeckOuter = stationHW * tumble;
    const wDeckInner = wDeckOuter * 0.44;

    const ring = [
      [0.0,          yBot],
      [wRocker * 0.55, yBot],
      [wRocker,      yBot + 0.035],
      [wFlare * 0.99, yBot + (yMid - yBot) * 0.55],
      [wFlare,       yMid],
      [wShoulder * 1.01, yMid + (yBelt - yMid) * 0.62],
      [wShoulder,    yBelt],
      [wDeckOuter,   yBelt + (yDeck - yBelt) * 0.58],
      [wDeckInner,   yDeck + hoodBulge * 0.55],
      [0.0,          yDeck + hoodBulge],
      [-wDeckInner,  yDeck + hoodBulge * 0.55],
      [-wDeckOuter,  yBelt + (yDeck - yBelt) * 0.58],
      [-wShoulder,   yBelt],
      [-wShoulder * 1.01, yMid + (yBelt - yMid) * 0.62],
      [-wFlare,      yMid],
      [-wFlare * 0.99, yBot + (yMid - yBot) * 0.55],
      [-wRocker,     yBot + 0.035],
      [-wRocker * 0.55, yBot]
    ];

    for (let ir = 0; ir < profilePts; ir++) {
      const [rx, ry] = ring[ir];
      positions.push(rx, ry, z);
      uvs.push(ir / profilePts, u);
    }
  }

  for (let iz = 0; iz < Nz; iz++) {
    for (let ir = 0; ir < profilePts; ir++) {
      const nextR = (ir + 1) % profilePts;
      const a = iz * profilePts + ir;
      const b = iz * profilePts + nextR;
      const c = (iz + 1) * profilePts + ir;
      const d = (iz + 1) * profilePts + nextR;
      indices.push(a, b, c, b, d, c);
    }
  }

  const capFrontIdx = positions.length / 3;
  positions.push(0, 0.36, -halfL - 0.03);
  uvs.push(0.5, 0);
  for (let ir = 0; ir < profilePts; ir++) {
    const nextR = (ir + 1) % profilePts;
    indices.push(capFrontIdx, nextR, ir);
  }
  const tailBase = Nz * profilePts;
  const capBackIdx = positions.length / 3;
  positions.push(0, 0.52, halfL + 0.02);
  uvs.push(0.5, 1);
  for (let ir = 0; ir < profilePts; ir++) {
    const nextR = (ir + 1) % profilePts;
    indices.push(capBackIdx, tailBase + ir, tailBase + nextR);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a realistic low-slung flattened supercar glass greenhouse
 * (NOT a pointy bubble!) framed cleanly by A/B/C pillars and a roof deck cap.
 */
function buildCanopyGeometry(carDef) {
  const L = carDef.length;
  const W = carDef.width;
  const H = carDef.height;
  const halfL = L * 0.5;
  const style = carDef.bodyStyle;
  const isMuscle = style === 'muscle';
  const isHyper = style === 'hyper' || style === 'prototype';
  const isProto = style === 'prototype';

  const zFront = isMuscle ? -halfL * 0.28 : (isHyper ? -halfL * 0.48 : -halfL * 0.40);
  const zBack = isMuscle ? halfL * 0.56 : (isHyper ? halfL * 0.62 : halfL * 0.58);
  const yBaseFront = isHyper ? 0.62 : 0.69;
  const yBaseBack = isHyper ? 0.72 : 0.76;

  const Nz = 12;
  const Nr = 10;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = zFront + u * (zBack - zFront);

    const yBase = yBaseFront + u * (yBaseBack - yBaseFront);
    // Flat-topped fastback profile (plateau across the middle instead of egg dome!)
    const frontRamp = smooth(0.0, isMuscle ? 0.26 : 0.30, u);
    const rearSlope = 1.0 - smooth(isMuscle ? 0.66 : 0.54, 1.0, u);
    const dome = Math.pow(frontRamp * rearSlope, 0.72);
    const roofPeak = yBase + dome * (H - yBase + 0.04);

    const baseScale = isProto ? 0.34 : 0.40;
    const wBase = (W * baseScale) * (0.90 + 0.10 * Math.sin(u * Math.PI));
    const wTop = wBase * (isMuscle ? 0.78 : (isProto ? 0.64 : 0.72));

    for (let ir = 0; ir <= Nr; ir++) {
      const v = ir / Nr;
      const t = v * 2 - 1;
      const sign = Math.sign(t);
      const absT = Math.abs(t);
      // Flat glass roof deck curving crisply into raked side windows
      const sideT = smooth(0.55, 1.0, absT);
      const x = sign * (wTop * Math.min(1, absT / 0.65) + (wBase - wTop) * sideT);
      const y = yBase + (roofPeak - yBase) * (1.0 - Math.pow(sideT, 1.85));
      positions.push(x, y, z);
      uvs.push(v, u);
    }
  }

  const stride = Nr + 1;
  for (let iz = 0; iz < Nz; iz++) {
    for (let ir = 0; ir < Nr; ir++) {
      const a = iz * stride + ir;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Adds a visible interior cockpit (Alcantara tub, twin bucket seats with accent harness,
 * center console, dashboard cowl, glowing digital gauge screen, flat-bottom steering wheel,
 * rear-view mirror, and sport roll-bar on Track/Muscle/Prototype cars).
 */
function buildVisibleInterior(chassis, carDef, accentMat) {
  const H = carDef.height;
  const W = carDef.width;
  const isProto = carDef.bodyStyle === 'prototype';
  const showRollBar = carDef.bodyStyle === 'track' || carDef.bodyStyle === 'muscle' || isProto;

  const cabin = new THREE.Group();
  cabin.position.set(0, 0.56, 0.08);
  chassis.add(cabin);

  // Dark tub floor + center console tunnel
  const floor = new THREE.Mesh(new THREE.BoxGeometry(W * 0.58, 0.06, 1.48), sharedInteriorDarkMat);
  floor.position.set(0, 0.02, 0.05);
  cabin.add(floor);

  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.19, 1.15), sharedInteriorDarkMat);
  consoleBox.position.set(0, 0.12, -0.05);
  cabin.add(consoleBox);

  // Twin sculpted sport bucket seats + headrests + accent shoulder stripes
  for (const sx of (isProto ? [0] : [-0.30, 0.30])) {
    const pan = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.10, 0.42), sharedSeatMat);
    pan.position.set(sx, 0.10, 0.18);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.42, 0.10), sharedSeatMat);
    back.position.set(sx, 0.30, 0.36);
    back.rotation.x = -0.22;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.13, 0.09), sharedSeatMat);
    head.position.set(sx, 0.52, 0.41);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.02), accentMat);
    stripe.position.set(sx, 0.31, 0.30);
    stripe.rotation.x = -0.22;
    cabin.add(pan, back, head, stripe);
  }

  // Dashboard cowl + glowing digital instrument cluster
  const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 0.56, 0.18, 0.34), sharedInteriorDarkMat);
  dash.position.set(0, 0.24, -0.48);
  cabin.add(dash);

  const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.08, 0.03), sharedDashScreenMat);
  cluster.position.set(isProto ? 0 : -0.30, 0.31, -0.33);
  cabin.add(cluster);

  // Flat-bottom sports steering wheel on driver side
  const steerX = isProto ? 0 : -0.30;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 8, 16), sharedCarbonMat);
  wheelRim.position.set(steerX, 0.28, -0.24);
  wheelRim.rotation.x = -0.38;
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.06, 8), accentMat);
  wheelHub.rotation.x = Math.PI / 2 - 0.38;
  wheelHub.position.set(steerX, 0.28, -0.24);
  cabin.add(wheelRim, wheelHub);

  // Interior rear-view mirror hanging beneath windshield header
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.045, 0.03), sharedInteriorDarkMat);
  rvMirror.position.set(0, H - 0.66, -0.22);
  cabin.add(rvMirror);

  // Track/Muscle/Prototype visible roll-cage hoop behind seats
  if (showRollBar) {
    const hoopMat = accentMat;
    const barGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.44, 6);
    for (const sx of [-0.40, 0.40]) {
      const post = new THREE.Mesh(barGeo, hoopMat);
      post.position.set(sx, 0.28, 0.56);
      cabin.add(post);
    }
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.80, 6), hoopMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 0.50, 0.56);
    cabin.add(cross);
  }
}

/**
 * Adds a crisp painted roof deck, slender A/B/C pillars framing the glass,
 * and rear engine bay louvers so cars read with crisp automotive panel lines.
 */
function buildRoofAndPillars(chassis, carDef, paintMat) {
  const L = carDef.length;
  const W = carDef.width;
  const H = carDef.height;
  const halfL = L * 0.5;
  const style = carDef.bodyStyle;
  const isMuscle = style === 'muscle';
  const isHyper = style === 'hyper' || style === 'prototype';
  const useCarbonRoof = style === 'track' || style === 'hyper' || style === 'prototype';

  const roofMat = useCarbonRoof ? sharedCarbonMat : paintMat;
  const roofW = W * (style === 'prototype' ? 0.46 : 0.56);
  const roofLen = isMuscle ? L * 0.24 : L * 0.20;
  const roofZ = isMuscle ? 0.16 : 0.04;
  const roofY = H - 0.005;

  const roof = new THREE.Mesh(new THREE.BoxGeometry(roofW, 0.055, roofLen), roofMat);
  roof.position.set(0, roofY, roofZ);
  roof.castShadow = true;
  chassis.add(roof);

  // Raked A-pillars (windshield sides) & C-pillars (rear quarter sides)
  const pMat = sharedCarbonMat;
  for (const side of [-1, 1]) {
    const aPillar = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.52, 0.065), pMat);
    aPillar.position.set(side * (roofW * 0.56), H * 0.80, roofZ - roofLen * 0.5 - 0.22);
    aPillar.rotation.x = isHyper ? 1.05 : 0.90;
    aPillar.rotation.z = side * 0.22;
    chassis.add(aPillar);

    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.34, 0.06), pMat);
    bPillar.position.set(side * (roofW * 0.62), H * 0.82, roofZ + 0.16);
    bPillar.rotation.z = side * 0.24;
    chassis.add(bPillar);

    const cPillar = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.54, 0.085), roofMat);
    cPillar.position.set(side * (roofW * 0.58), H * 0.80, roofZ + roofLen * 0.5 + 0.24);
    cPillar.rotation.x = isMuscle ? -0.92 : -1.08;
    cPillar.rotation.z = side * 0.18;
    chassis.add(cPillar);
  }

  // Rear window louvers on Muscle / engine-bay cooling slats on Mid-Engine Hyper/Coupe/Track
  if (isMuscle) {
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(roofW * 0.96, 0.025, 0.09), sharedCarbonMat);
      slat.position.set(0, H * 0.86 - i * 0.055, roofZ + roofLen * 0.5 + 0.14 + i * 0.14);
      slat.rotation.x = 0.25;
      chassis.add(slat);
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.022, 0.07), sharedCarbonMat);
      louver.position.set(0, 0.77 - i * 0.028, halfL * 0.44 + i * 0.14);
      louver.rotation.x = 0.16;
      chassis.add(louver);
    }
  }
}

function getRimColorForStyle(style) {
  switch (style) {
    case 'muscle': return 0xd4a458; // satin bronze/gold
    case 'track': return 0x7c8796; // forged gunmetal
    case 'hyper': return 0xeaf0f7; // diamond-cut silver
    case 'prototype': return 0x3b414c; // stealth anthracite
    default: return 0xe2e8f0; // classic brushed alloy
  }
}

const sharedRimMatCache = new Map();
const sharedCalMatCache = new Map();
const sharedHubMatCache = new Map();
let sharedWheelBarrelMat = null;
const sharedWheelGeos = {
  front: null,
  rear: null
};

function getWheelGeoSet(isRear) {
  const key = isRear ? 'rear' : 'front';
  if (sharedWheelGeos[key]) return sharedWheelGeos[key];
  const radius = isRear ? 0.38 : 0.36;
  const width = isRear ? 0.34 : 0.28;
  const lipGeo = new THREE.TorusGeometry(radius * 0.68, 0.024, 8, 22);
  lipGeo.rotateY(Math.PI / 2);
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, width * 0.46, 18);
  barrelGeo.rotateZ(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(radius * 0.50, radius * 0.50, width * 0.62, 16);
  rotorGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(0.042, radius * 0.068, radius * 0.62);
  const hubGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 0.88, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const calGeo = new THREE.BoxGeometry(width * 0.34, radius * 0.26, radius * 0.20);
  sharedWheelGeos[key] = { radius, width, lipGeo, barrelGeo, rotorGeo, spokeGeo, hubGeo, calGeo };
  return sharedWheelGeos[key];
}

function getCachedWheelMats(rimColor, caliperColor) {
  if (!sharedWheelBarrelMat) {
    sharedWheelBarrelMat = new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.38, metalness: 0.78 });
  }
  let rimMat = sharedRimMatCache.get(rimColor);
  if (!rimMat) {
    rimMat = new THREE.MeshStandardMaterial({
      color: rimColor,
      roughness: 0.14,
      metalness: 0.96,
      envMapIntensity: 1.95
    });
    sharedRimMatCache.set(rimColor, rimMat);
  }
  let hubMat = sharedHubMatCache.get(caliperColor);
  if (!hubMat) {
    hubMat = new THREE.MeshStandardMaterial({ color: caliperColor, metalness: 0.78, roughness: 0.22 });
    sharedHubMatCache.set(caliperColor, hubMat);
  }
  let calMat = sharedCalMatCache.get(caliperColor);
  if (!calMat) {
    calMat = new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.24, metalness: 0.42 });
    sharedCalMatCache.set(caliperColor, calMat);
  }
  return { rimMat, barrelMat: sharedWheelBarrelMat, hubMat, calMat };
}

function buildWheel(isRear = false, caliperColor = 0xff2b3d, rimColor = 0xe6edf5) {
  const { radius, width, lipGeo, barrelGeo, rotorGeo, spokeGeo, hubGeo, calGeo } = getWheelGeoSet(isRear);
  const { rimMat, barrelMat, hubMat, calMat } = getCachedWheelMats(rimColor, caliperColor);
  const wheelPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  wheelPivot.add(spinGroup);

  const tire = new THREE.Mesh(isRear ? sharedTireGeoRear : sharedTireGeo, sharedTireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, rimMat);
    lip.position.x = sx * (width * 0.44);
    spinGroup.add(lip);
  }

  spinGroup.add(new THREE.Mesh(barrelGeo, barrelMat));
  spinGroup.add(new THREE.Mesh(rotorGeo, sharedRotorMat));

  for (let i = 0; i < 5; i++) {
    const baseAngle = (i * Math.PI * 2) / 5;
    for (const sgn of [-0.14, 0.14]) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.rotation.x = baseAngle + sgn;
      spoke.position.x = width * 0.41;
      spinGroup.add(spoke);
      const spokeIn = new THREE.Mesh(spokeGeo, rimMat);
      spokeIn.rotation.x = baseAngle + sgn;
      spokeIn.position.x = -width * 0.41;
      spinGroup.add(spokeIn);
    }
  }

  spinGroup.add(new THREE.Mesh(hubGeo, hubMat));

  const caliper = new THREE.Mesh(calGeo, calMat);
  caliper.position.set(0, 0.04, -radius * 0.36);
  wheelPivot.add(caliper);

  return { pivot: wheelPivot, spin: spinGroup };
}

/**
 * Builds a detailed, realistic sculpted sports car with visible interior cockpit,
 * painted roof & A/B/C pillars, distinct model aero/louvers/spoilers, dual-projector
 * LED headlights, signature taillight bar, F1 rain light, reflective mirrors,
 * rounded torus tires, deep-dish Y-spoke alloy rims, and contact shadows.
 */
export function buildSportsCar(carDef, paintDef) {
  ensureSharedTextures();
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const length = carDef.length;
  const width = carDef.width;
  const height = carDef.height;
  const halfL = length * 0.5;
  const halfW = width * 0.5;
  const style = carDef.bodyStyle;

  const pbr = getPBRKit();
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintDef.hex,
    metalness: paintDef.metalness,
    roughness: paintDef.roughness,
    normalMap: pbr.carFlakeNormalMap,
    normalScale: new THREE.Vector2(0.14, 0.14),
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 2.25
  });

  const carbonMat = sharedCarbonMat;
  const glassMat = sharedGlassMat;

  const accentMat = new THREE.MeshStandardMaterial({
    color: carDef.accentHex,
    emissive: carDef.accentHex,
    emissiveIntensity: 0.85,
    roughness: 0.18,
    metalness: 0.55
  });

  // 1) Sculpted lofted main body shell
  const bodyGeo = buildSculptedBodyGeometry(carDef);
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  chassis.add(mainBody);

  // Wheel-well inner shadow liners
  const wellGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.30, 12, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);
  const frontZ = -halfL + 0.90;
  const rearZ = halfL - 0.92;
  const trackX = halfW + 0.04;
  for (const [wx, wz] of [[-trackX + 0.08, frontZ], [trackX - 0.08, frontZ], [-trackX + 0.08, rearZ], [trackX - 0.08, rearZ]]) {
    const well = new THREE.Mesh(wellGeo, sharedWheelWellMat);
    well.position.set(wx, 0.33, wz);
    chassis.add(well);
  }

  // 2) Visible detailed interior cockpit + semi-transparent glass greenhouse + painted roof & pillars
  buildVisibleInterior(chassis, carDef, accentMat);
  const canopyGeo = buildCanopyGeometry(carDef);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.castShadow = true;
  chassis.add(canopy);
  buildRoofAndPillars(chassis, carDef, paintMat);

  // 3) Model-specific signature exterior details
  if (style === 'muscle') {
    // Raised carbon shaker hood scoop + wide painted ducktail lip spoiler
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.10, 0.88), carbonMat);
    scoop.position.set(0, 0.78, -halfL * 0.44);
    chassis.add(scoop);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.06, 0.06), sharedWheelWellMat);
    intake.position.set(0, 0.78, -halfL * 0.44 - 0.44);
    chassis.add(intake);

    const ducktail = new THREE.Mesh(new THREE.BoxGeometry(width * 0.90, 0.14, 0.24), paintMat);
    ducktail.position.set(0, 0.76, halfL - 0.14);
    ducktail.rotation.x = -0.58;
    chassis.add(ducktail);
  } else if (style === 'track') {
    // Hood heat-extractor vent
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.03, 0.42), sharedWheelWellMat);
    vent.position.set(0, 0.70, -halfL * 0.46);
    vent.rotation.x = 0.14;
    chassis.add(vent);
  }

  // Twin gloss-black racing stripes along hood, roof & rear deck on Coupe & Muscle models
  if (style === 'coupe' || style === 'muscle') {
    const stripeMat = sharedCarbonMat;
    for (const sx of [-0.21, 0.21]) {
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.025, length * 0.34), stripeMat);
      hoodStripe.position.set(sx, style === 'muscle' ? 0.77 : 0.67, -halfL * 0.56);
      hoodStripe.rotation.x = style === 'muscle' ? 0.14 : 0.22;
      chassis.add(hoodStripe);

      const roofStripe = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.025, length * 0.20), stripeMat);
      roofStripe.position.set(sx, height + 0.028, style === 'muscle' ? 0.16 : 0.04);
      chassis.add(roofStripe);

      const deckStripe = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.025, length * 0.24), stripeMat);
      deckStripe.position.set(sx, style === 'muscle' ? 0.78 : 0.73, halfL * 0.60);
      deckStripe.rotation.x = style === 'muscle' ? -0.05 : -0.10;
      chassis.add(deckStripe);
    }
  }

  // Carbon-fiber lower aero skirts, side accent blades & sculpted side intake scoops
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.08, length * 0.54), carbonMat);
  skirt.position.set(0, 0.20, 0.04);
  chassis.add(skirt);

  for (const side of [-1, 1]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, length * 0.52), accentMat);
    trim.position.set(side * (halfW + 0.025), 0.18, 0.04);
    chassis.add(trim);

    // Side air intake blade behind doors (supercar cooling scoop!)
    if (style === 'hyper' || style === 'coupe' || style === 'track' || style === 'prototype') {
      const scoopBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.54), carbonMat);
      scoopBlade.position.set(side * (halfW - 0.03), 0.48, 0.46);
      scoopBlade.rotation.y = side * -0.14;
      chassis.add(scoopBlade);
    }

    // Teardrop side mirrors on slender stalks WITH reflective glass lenses!
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.05), carbonMat);
    stalk.position.set(side * (halfW * 0.88), height * 0.65, -halfL * 0.24);
    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), paintMat);
    housing.scale.set(1.3, 0.62, 1.0);
    housing.position.set(side * (halfW + 0.04), height * 0.68, -halfL * 0.23);
    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.065), sharedMirrorGlassMat);
    mGlass.position.set(side * (halfW + 0.045), height * 0.68, -halfL * 0.23 + 0.086);
    chassis.add(stalk, housing, mGlass);
  }

  // 4) Aggressive front splitter, side canards & recessed carbon intake grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.05, 0.46), carbonMat);
  splitter.position.set(0, 0.18, -halfL + 0.16);
  chassis.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.58, 0.16, 0.14), sharedWheelWellMat);
  grille.position.set(0, 0.30, -halfL + 0.12);
  chassis.add(grille);

  for (const side of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.04, 0.28), carbonMat);
    canard.position.set(side * (halfW * 0.84), 0.30, -halfL + 0.22);
    canard.rotation.z = side * 0.35;
    chassis.add(canard);
  }

  // Rear fascia blacked-out trim panel, multi-fin carbon diffuser & recessed license plate
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.28, 0.08), sharedWheelWellMat);
  fascia.position.set(0, 0.52, halfL - 0.03);
  chassis.add(fascia);

  if (!sharedPlateMat.map) {
    const pc = document.createElement('canvas');
    pc.width = 160; pc.height = 48;
    const pctx = pc.getContext('2d');
    pctx.fillStyle = '#e8eef5';
    pctx.fillRect(0, 0, 160, 48);
    pctx.strokeStyle = '#182230';
    pctx.lineWidth = 5;
    pctx.strokeRect(2, 2, 156, 44);
    pctx.fillStyle = '#0f62d6';
    pctx.fillRect(5, 5, 20, 38);
    pctx.fillStyle = '#121822';
    pctx.font = 'bold 26px sans-serif';
    pctx.textAlign = 'center';
    pctx.textBaseline = 'middle';
    pctx.fillText('SR-07', 92, 25);
    const pTex = new THREE.CanvasTexture(pc);
    pTex.colorSpace = THREE.SRGBColorSpace;
    sharedPlateMat.map = pTex;
    sharedPlateMat.needsUpdate = true;
  }
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.03), sharedPlateMat);
  plate.position.set(0, 0.42, halfL + 0.02);
  chassis.add(plate);

  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, 0.22, 0.28), carbonMat);
  diffuser.position.set(0, 0.28, halfL - 0.12);
  chassis.add(diffuser);
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.30), carbonMat);
    fin.position.set(f * 0.24, 0.26, halfL - 0.06);
    chassis.add(fin);
  }

  // 5) Swan-neck aero rear wing (distinct sizing per bodyStyle)
  if (style !== 'muscle') {
    const wingW = style === 'coupe' ? width * 0.88 : width * 1.04;
    const wingH = (style === 'track' || style === 'prototype') ? height * 0.99 : height * 0.81;
    const wingChord = style === 'coupe' ? 0.24 : 0.36;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.048, wingChord), carbonMat);
    blade.position.set(0, wingH, halfL - 0.20);
    blade.rotation.x = 0.12;
    blade.castShadow = true;
    chassis.add(blade);

    const endMat = style === 'coupe' ? paintMat : accentMat;
    for (const side of [-1, 1]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.21, wingChord + 0.12), endMat);
      endPlate.position.set(side * wingW * 0.5, wingH - 0.02, halfL - 0.18);
      chassis.add(endPlate);

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.04, wingH - 0.60, 0.14), carbonMat);
      pylon.position.set(side * (width * 0.24), 0.60 + (wingH - 0.60) * 0.5, halfL - 0.26);
      chassis.add(pylon);
    }
  }

  if (style === 'prototype') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.36, 1.25), paintMat);
    fin.position.set(0, height * 0.94, halfL * 0.42);
    chassis.add(fin);
  }

  // 6) Sculpted dual-projector LED DRL headlights with dark housing bezels
  for (const side of [-1, 1]) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.11, 0.12), sharedWheelWellMat);
    bezel.position.set(side * (halfW * 0.58), 0.48, -halfL + 0.18);
    bezel.rotation.y = side * 0.26;
    bezel.rotation.x = -0.15;
    chassis.add(bezel);

    const drl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.032, 0.06), sharedHeadMat);
    drl.position.set(side * (halfW * 0.58), 0.45, -halfL + 0.14);
    drl.rotation.y = side * 0.26;
    chassis.add(drl);

    for (const px of [-0.09, 0.09]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), sharedProjectorMat);
      lens.position.set(side * (halfW * 0.58) + px, 0.495, -halfL + 0.13);
      chassis.add(lens);
    }

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedWhiteGlowTex,
      color: 0xeef6ff,
      transparent: true,
      opacity: 0.50,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    glow.position.set(side * (halfW * 0.58), 0.48, -halfL + 0.04);
    glow.scale.set(0.84, 0.48, 1);
    chassis.add(glow);
  }

  // 7) Full-width signature 3D LED taillight bar + F1 center rain/brake light
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff1c34,
    emissive: 0xff142c,
    emissiveIntensity: 2.0,
    roughness: 0.16
  });
  const brakeGlowSprites = [];
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.80, 0.05, 0.08), tailMat);
  bar.position.set(0, 0.58, halfL - 0.01);
  chassis.add(bar);

  // Center F1 rain/brake LED inside diffuser
  const f1Brake = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.05), tailMat);
  f1Brake.position.set(0, 0.26, halfL + 0.04);
  chassis.add(f1Brake);

  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.095, 0.08), tailMat);
    tl.position.set(side * (halfW * 0.58), 0.58, halfL + 0.01);
    chassis.add(tl);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedRedGlowTex,
      transparent: true,
      opacity: 0.46,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    sprite.position.set(side * (halfW * 0.58), 0.58, halfL + 0.14);
    sprite.scale.set(0.88, 0.55, 1);
    chassis.add(sprite);
    brakeGlowSprites.push(sprite);
  }

  // 8) Titanium exhaust nozzles with heat-blued rings & layered nitro flames
  const exhaustOffsets = (style === 'hyper' || style === 'muscle' || style === 'prototype' || style === 'track')
    ? [-0.50, -0.32, 0.32, 0.50]
    : [-0.42, 0.42];
  const pipeGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.24, 14);
  pipeGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.068, 0.012, 6, 14);

  const nitroFlames = [];
  const outerFlameGeo = new THREE.ConeGeometry(0.11, 1.38, 10);
  outerFlameGeo.rotateX(Math.PI / 2);
  outerFlameGeo.translate(0, 0, 0.69);
  const innerFlameGeo = new THREE.ConeGeometry(0.06, 0.88, 8);
  innerFlameGeo.rotateX(Math.PI / 2);
  innerFlameGeo.translate(0, 0, 0.44);

  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(pipeGeo, sharedPipeMat);
    pipe.position.set(ex, 0.28, halfL - 0.01);
    const tipRing = new THREE.Mesh(ringGeo, sharedHeatRingMat);
    tipRing.position.set(ex, 0.28, halfL + 0.105);
    chassis.add(pipe, tipRing);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(ex, 0.28, halfL + 0.12);
    flameGroup.visible = false;

    const outer = new THREE.Mesh(outerFlameGeo, new THREE.MeshBasicMaterial({
      color: 0x00d9ff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    const inner = new THREE.Mesh(innerFlameGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.96, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedCyanGlowTex, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    halo.scale.set(0.76, 0.76, 1);
    halo.position.z = 0.22;

    flameGroup.add(outer, inner, halo);
    chassis.add(flameGroup);
    nitroFlames.push(flameGroup);
  }

  // 9) Wheels with distinct alloy rim finishes per model
  const caliperColor = carDef.accentHex === 0xffb300 ? 0xffb300 : 0xff2b3d;
  const rimColor = getRimColorForStyle(style);
  const frontLeft = buildWheel(false, caliperColor, rimColor);
  frontLeft.pivot.position.set(-trackX, 0.36, frontZ);
  const frontRight = buildWheel(false, caliperColor, rimColor);
  frontRight.pivot.position.set(trackX, 0.36, frontZ);
  const rearLeft = buildWheel(true, caliperColor, rimColor);
  rearLeft.pivot.position.set(-trackX - 0.015, 0.38, rearZ);
  const rearRight = buildWheel(true, caliperColor, rimColor);
  rearRight.pivot.position.set(trackX + 0.015, 0.38, rearZ);
  root.add(frontLeft.pivot, frontRight.pivot, rearLeft.pivot, rearRight.pivot);

  // 10) Reverse LED backup lights + shark-fin roof antenna
  const revMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.2
  });
  for (const side of [-1, 1]) {
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.06), revMat);
    rl.position.set(side * 0.34, 0.44, halfL + 0.02);
    chassis.add(rl);
  }
  const antenna = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.09, 0.18), carbonMat);
  antenna.position.set(0, height + 0.05, 0.26);
  chassis.add(antenna);

  // 11) Contact AO Shadow + Subtle Underglow + Tight Zero-Edge Asphalt Light Pools
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.90, length + 0.95),
    new THREE.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, opacity: 0.85, depthWrite: false })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  const underglowMat = new THREE.MeshBasicMaterial({
    map: sharedCyanGlowTex, color: carDef.accentHex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.45, length + 0.16), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.03;
  root.add(underglow);

  const headPoolMat = new THREE.MeshBasicMaterial({
    map: sharedHeadlightBeamTex, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const headPool = new THREE.Mesh(new THREE.PlaneGeometry(width * 2.65, 11.2), headPoolMat);
  headPool.rotation.x = -Math.PI / 2;
  headPool.position.set(0, 0.035, -halfL - 5.2);
  root.add(headPool);

  const tailPoolMat = new THREE.MeshBasicMaterial({
    map: sharedTaillightPoolTex, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const tailPool = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.6, 3.0), tailPoolMat);
  tailPool.rotation.x = -Math.PI / 2;
  tailPool.position.set(0, 0.035, halfL + 1.05);
  root.add(tailPool);

  let isSunsetLights = true;

  return {
    root,
    chassis,
    paintMat,
    tailMat,
    revMat,
    underglowMat,
    headPoolMat,
    tailPoolMat,
    brakeGlowSprites,
    nitroFlames,
    frontWheels: [frontLeft, frontRight],
    allWheels: [frontLeft, frontRight, rearLeft, rearRight],
    setPaint(p) {
      paintMat.color.setHex(p.hex);
      paintMat.metalness = p.metalness;
      paintMat.roughness = p.roughness;
    },
    setEnvironmentLights(isSunset) {
      isSunsetLights = Boolean(isSunset);
      headPoolMat.opacity = isSunsetLights ? 0.38 : 0.08;
      tailPoolMat.opacity = isSunsetLights ? 0.28 : 0.10;
      underglowMat.opacity = isSunsetLights ? 0.24 : 0.08;
    },
    setBraking(isBraking) {
      tailMat.emissiveIntensity = isBraking ? 4.8 : 2.0;
      tailPoolMat.opacity = isBraking ? 0.78 : (isSunsetLights ? 0.28 : 0.08);
      for (const s of brakeGlowSprites) {
        s.material.opacity = isBraking ? 0.96 : 0.45;
        s.scale.set(isBraking ? 1.55 : 0.88, isBraking ? 1.02 : 0.55, 1);
      }
    },
    setReversing(isReversing) {
      revMat.emissiveIntensity = isReversing ? 3.5 : 0.0;
    },
    setGhost(active, time = 0) {
      paintMat.transparent = active;
      paintMat.opacity = active ? (0.48 + 0.25 * Math.sin(time * 24)) : 1.0;
    },
    setNitro(active, time) {
      for (let i = 0; i < nitroFlames.length; i++) {
        const f = nitroFlames[i];
        f.visible = active;
        if (active) {
          const pulse = 0.88 + Math.sin(time * 52 + i * 2.1) * 0.30;
          f.scale.set(0.98 + (pulse - 0.88) * 0.45, 0.98, pulse * 1.25);
        }
      }
      underglowMat.opacity = active ? 0.58 : (isSunsetLights ? 0.24 : 0.08);
    }
  };
}
