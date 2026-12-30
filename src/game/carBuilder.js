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
let sharedGlossBlackMat = null;
let sharedTireMat = null;
let sharedTireGeo = null;
let sharedTireGeoRear = null;
let sharedRotorMat = null;
let sharedPipeMat = null;
let sharedHeatRingMat = null;
let sharedGlassMat = null;
let sharedSmokedGlassMat = null;
let sharedHeadMat = null;
let sharedAmberMat = null;
let sharedProjectorMat = null;
let sharedWheelWellMat = null;
let sharedInteriorDarkMat = null;
let sharedSeatMat = null;
let sharedEngineMetalMat = null;
let sharedMirrorGlassMat = null;
let sharedDashScreenMat = null;
let sharedPlateMat = null;
let sharedChromeMat = null;

const sharedRimMatCache = new Map();
const sharedCalMatCache = new Map();
const sharedHubMatCache = new Map();
let sharedWheelBarrelMat = null;
const sharedWheelGeos = {
  front: null,
  rear: null
};
const sharedArchLipGeos = {
  front: null,
  rear: null
};
const sharedBodyGeoCache = new Map();

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smooth(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Rounded low-profile performance tire via LatheGeometry (with shoulder chamfer & rim bead).
 */
function createLatheTireGeometry(radius, width) {
  const hw = width * 0.5;
  const rInner = radius * 0.67;
  const rSide = radius * 0.86;
  const rShoulder = radius * 0.96;
  const pts = [
    new THREE.Vector2(rInner, -hw * 0.84),
    new THREE.Vector2(rSide, -hw * 1.00),
    new THREE.Vector2(rShoulder, -hw * 0.94),
    new THREE.Vector2(radius, -hw * 0.72),
    new THREE.Vector2(radius, -hw * 0.25),
    new THREE.Vector2(radius * 0.992, 0),
    new THREE.Vector2(radius, hw * 0.25),
    new THREE.Vector2(radius, hw * 0.72),
    new THREE.Vector2(rShoulder, hw * 0.94),
    new THREE.Vector2(rSide, hw * 1.00),
    new THREE.Vector2(rInner, hw * 0.84)
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Stepped deep-dish concave rim barrel profile via LatheGeometry.
 */
function createRimBarrelGeometry(radius, width) {
  const hw = width * 0.5;
  const rLip = radius * 0.715;
  const rStep = radius * 0.675;
  const rWell = radius * 0.615;
  const pts = [
    new THREE.Vector2(rLip, -hw * 0.82),
    new THREE.Vector2(rStep, -hw * 0.74),
    new THREE.Vector2(rWell, -hw * 0.10),
    new THREE.Vector2(rWell, hw * 0.42),
    new THREE.Vector2(rStep, hw * 0.78),
    new THREE.Vector2(rLip, hw * 0.88),
    new THREE.Vector2(rLip * 0.96, hw * 0.92),
    new THREE.Vector2(rWell * 0.98, hw * 0.76)
  ];
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function ensureSharedTextures() {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  if (!sharedRedGlowTex) sharedRedGlowTex = createGlowTexture('rgba(255,44,64,0.95)', 'rgba(255,16,36,0)');
  if (!sharedCyanGlowTex) sharedCyanGlowTex = createGlowTexture('rgba(0,235,255,0.95)', 'rgba(0,140,255,0)');
  if (!sharedWhiteGlowTex) sharedWhiteGlowTex = createGlowTexture('rgba(255,248,228,0.95)', 'rgba(220,240,255,0)');
  if (!sharedCarbonTex) sharedCarbonTex = createCarbonTexture();
  if (!sharedRotorTex) sharedRotorTex = createBrakeRotorTexture();
  if (!sharedHeadlightBeamTex) sharedHeadlightBeamTex = createHeadlightBeamTexture();
  if (!sharedTaillightPoolTex) sharedTaillightPoolTex = createTaillightPoolTexture();

  const pbr = getPBRKit();
  if (!sharedCarbonMat) {
    sharedCarbonMat = new THREE.MeshStandardMaterial({
      map: sharedCarbonTex,
      normalMap: pbr.carbonNormalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: pbr.carbonRoughMap,
      color: 0xffffff,
      metalness: 0.42,
      roughness: 0.36,
      envMapIntensity: 1.1
    });
  }
  if (!sharedGlossBlackMat) {
    sharedGlossBlackMat = new THREE.MeshPhysicalMaterial({
      color: 0x0e1218,
      metalness: 0.35,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.25
    });
  }
  if (!sharedTireMat) {
    sharedTireMat = new THREE.MeshStandardMaterial({
      color: 0x161a22,
      normalMap: pbr.tireNormalMap,
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.88,
      metalness: 0.04
    });
  }
  if (!sharedTireGeo) sharedTireGeo = createLatheTireGeometry(0.36, 0.28);
  if (!sharedTireGeoRear) sharedTireGeoRear = createLatheTireGeometry(0.38, 0.34);

  if (!sharedRotorMat) {
    sharedRotorMat = new THREE.MeshStandardMaterial({
      map: sharedRotorTex,
      metalness: 0.86,
      roughness: 0.28
    });
  }
  if (!sharedPipeMat) {
    sharedPipeMat = new THREE.MeshStandardMaterial({
      color: 0xc8d2de,
      normalMap: pbr.brushedNormalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughnessMap: pbr.brushedRoughMap,
      metalness: 0.88,
      roughness: 0.26,
      envMapIntensity: 1.25
    });
  }
  if (!sharedChromeMat) {
    sharedChromeMat = new THREE.MeshStandardMaterial({
      color: 0xdce4ee,
      metalness: 0.92,
      roughness: 0.18,
      envMapIntensity: 1.35
    });
  }
  if (!sharedHeatRingMat) {
    sharedHeatRingMat = new THREE.MeshStandardMaterial({
      color: 0x4b74ff,
      emissive: 0x1e38aa,
      emissiveIntensity: 0.38,
      metalness: 0.88,
      roughness: 0.22
    });
  }
  if (!sharedGlassMat) {
    sharedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x101c28,
      metalness: 0.62,
      roughness: 0.09,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.9,
      ior: 1.52,
      transparent: true,
      opacity: 0.72,
      envMapIntensity: 1.45
    });
  }
  if (!sharedSmokedGlassMat) {
    sharedSmokedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1118,
      metalness: 0.65,
      roughness: 0.10,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.9,
      transparent: true,
      opacity: 0.80,
      envMapIntensity: 1.35
    });
  }
  if (!sharedHeadMat) {
    sharedHeadMat = new THREE.MeshBasicMaterial({ color: 0xf8fbff });
  }
  if (!sharedAmberMat) {
    sharedAmberMat = new THREE.MeshBasicMaterial({ color: 0xffa619 });
  }
  if (!sharedProjectorMat) {
    sharedProjectorMat = new THREE.MeshStandardMaterial({
      color: 0xdbeeff,
      emissive: 0xaaddff,
      emissiveIntensity: 2.3,
      metalness: 0.9,
      roughness: 0.08
    });
  }
  if (!sharedWheelWellMat) {
    sharedWheelWellMat = new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 0.96, metalness: 0.04 });
  }
  if (!sharedInteriorDarkMat) {
    sharedInteriorDarkMat = new THREE.MeshStandardMaterial({ color: 0x161a21, roughness: 0.88, metalness: 0.06 });
  }
  if (!sharedSeatMat) {
    sharedSeatMat = new THREE.MeshStandardMaterial({ color: 0x242832, roughness: 0.76, metalness: 0.06 });
  }
  if (!sharedEngineMetalMat) {
    sharedEngineMetalMat = new THREE.MeshStandardMaterial({
      color: 0x7b8696,
      normalMap: pbr.brushedNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      metalness: 0.86,
      roughness: 0.28
    });
  }
  if (!sharedMirrorGlassMat) {
    sharedMirrorGlassMat = new THREE.MeshStandardMaterial({ color: 0xc2d8ee, metalness: 0.98, roughness: 0.04, envMapIntensity: 2.2 });
  }
  if (!sharedDashScreenMat) {
    sharedDashScreenMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
  }
  if (!sharedPlateMat) {
    sharedPlateMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.38, metalness: 0.08 });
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
}

/**
 * Generates exact shared body, glass canopy, roof shell & pillar geometries per car model
 * so switching cars or respawning in Open World/Race AI reuses cached GPU buffers cleanly.
 */
function getCarBodyMetrics(carDef) {
  const L = carDef.length;
  const W = carDef.width;
  const H = carDef.height;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const style = carDef.bodyStyle;
  const isHyper = style === 'hyper' || style === 'prototype';
  const isProto = style === 'prototype';
  const isMuscle = style === 'muscle';
  const frontZ = -halfL + 0.90;
  const rearZ = halfL - 0.92;
  const trackFrontX = halfW - 0.095;
  const trackRearX = halfW - 0.070;
  return { L, W, H, halfL, halfW, style, isHyper, isProto, isMuscle, frontZ, rearZ, trackFrontX, trackRearX };
}

/**
 * Helper computing longitudinal body height & width curves shared by body, canopy, roof,
 * pillars, arch lips, and side skirts so every panel lines up seamlessly with zero gaps!
 */
function sampleBodyStation(u, m) {
  const { L, halfL, halfW, isHyper, isMuscle, frontZ, rearZ } = m;
  const z = -halfL + u * L;

  // Planform width tapering at sculpted nose & rear tail
  const noseRound = Math.pow(smooth(0.0, 0.145, u), 0.72);
  const tailRound = 1.0 - 0.115 * smooth(0.895, 1.0, u);
  const baseHW = halfW * (0.68 + 0.32 * noseRound) * tailRound;

  // Muscular widebody fender flares centered precisely on front & rear axle stations
  const uFront = (frontZ + halfL) / L;
  const uRear = (rearZ + halfL) / L;
  const fArch = Math.exp(-Math.pow((u - uFront) / 0.095, 2));
  const rArch = Math.exp(-Math.pow((u - uRear) / 0.108, 2));
  const waist = Math.exp(-Math.pow((u - 0.50) / 0.155, 2)) * (isHyper ? 0.095 : 0.055);
  const flare = (isHyper ? 0.105 : 0.072) * (fArch * 0.78 + rArch * 1.15) - waist;
  const hw = baseHW + flare;

  // Circular wheel-arch opening cutouts tucking the lower skirt up over both tires!
  const archRF = 0.435;
  const archRR = 0.455;
  const df = Math.abs(z - frontZ);
  const dr = Math.abs(z - rearZ);
  const archLiftF = df < archRF ? Math.sqrt(Math.max(0, archRF * archRF - df * df)) * 0.92 : 0;
  const archLiftR = dr < archRR ? Math.sqrt(Math.max(0, archRR * archRR - dr * dr)) * 0.94 : 0;
  const archLift = Math.max(archLiftF, archLiftR);

  // Wheel-well horizontal inward pinch inside the arch opening so tires never poke through painted metal
  const archRecessF = df < archRF ? smooth(0.0, 0.16, archLiftF) * 0.15 : 0;
  const archRecessR = dr < archRR ? smooth(0.0, 0.16, archLiftR) * 0.17 : 0;
  const archRecess = Math.max(archRecessF, archRecessR);

  // Rocker bottom sweeps gracefully up at nose bumper & rear diffuser apron
  const noseUp = 0.055 * (1.0 - smooth(0.0, 0.085, u));
  const tailUp = 0.11 * smooth(0.86, 1.0, u);
  const yBotBase = 0.185 + noseUp + tailUp;
  const ySkirtEdge = Math.max(yBotBase, (df < archRF ? 0.36 + archLiftF : (dr < archRR ? 0.38 + archLiftR : yBotBase)));

  // Beltline (fender peaks over axles, swooping gracefully through the door waist)
  let yBelt;
  if (isMuscle) {
    yBelt = 0.46 + 0.31 * smooth(0.0, 0.20, u) + 0.065 * fArch + 0.095 * rArch;
  } else if (isHyper) {
    yBelt = 0.35 + 0.32 * smooth(0.0, 0.28, u) + 0.11 * fArch + 0.15 * rArch;
  } else {
    yBelt = 0.40 + 0.31 * smooth(0.0, 0.25, u) + 0.095 * fArch + 0.135 * rArch;
  }
  yBelt = Math.min(m.H * 0.77, yBelt);

  // Center hood / rear deckline with sculpted low nose dipping smoothly into splitter
  let yDeck;
  if (isMuscle) {
    yDeck = 0.43 + 0.32 * smooth(0.0, 0.19, u) + 0.05 * smooth(0.38, 0.85, u) + 0.03 * smooth(0.91, 0.99, u);
  } else if (isHyper) {
    yDeck = 0.31 + 0.31 * smooth(0.0, 0.25, u) + 0.14 * smooth(0.45, 0.86, u) - 0.06 * smooth(0.91, 1.0, u);
  } else {
    yDeck = 0.36 + 0.32 * smooth(0.0, 0.25, u) + 0.12 * smooth(0.48, 0.88, u) - 0.04 * smooth(0.93, 1.0, u);
  }

  // Subtle integrated rear ducktail kick-up at trailing edge of body
  const duckKick = smooth(0.89, 0.985, u) * (isMuscle ? 0.095 : 0.045);
  yDeck += duckKick;

  // Sculpted hood valley + twin power-dome ridges flanking center hood!
  const hoodZone = smooth(0.04, 0.14, u) * (1.0 - smooth(0.28, 0.38, u));
  const hoodDip = hoodZone * (isMuscle ? -0.008 : -0.022);
  const powerDome = hoodZone * (isMuscle ? 0.058 : 0.028);

  return { z, hw, yBotBase, ySkirtEdge, yBelt, yDeck, hoodDip, powerDome, fArch, rArch, archRecess, archLift };
}

/**
 * Generates a TRUE sculpted 40x24 lofted supercar body shell with:
 * - Curved wheel-arch cutouts & tucked rocker recesses around all 4 tires
 * - Wide muscular haunches & coke-bottle wasp waist
 * - Crisp shoulder character crease & lower door aero sculpting
 * - Sunken hood aero channel + twin power-dome ridges
 * - Curved nose bumper wrap & subtle rear concave tail cove + ducktail kick
 */
function buildSculptedBodyGeometry(m) {
  const Nz = 40;
  const profilePts = 24;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const s = sampleBodyStation(u, m);

    // Slight concave rear tail tuck at very back face for authentic exotic rear cove
    const zCove = smooth(0.94, 1.0, u) * 0.055;
    const yMid = s.ySkirtEdge + (s.yBelt - s.ySkirtEdge) * 0.50;
    const yCrease = s.ySkirtEdge + (s.yBelt - s.ySkirtEdge) * 0.78;

    // Door waist lower aero scoop indentation between axles
    const doorZone = smooth(0.29, 0.38, u) * (1.0 - smooth(0.60, 0.70, u));
    const doorTuck = doorZone * (m.isHyper ? 0.068 : 0.042);

    const wBot = (s.hw - s.archRecess) * 0.88;
    const wRocker = s.hw - s.archRecess * 0.92;
    const wLowerSide = s.hw * 0.995 - doorTuck - s.archRecess * 0.48;
    const wFlareMid = s.hw * 1.02 - doorTuck * 0.55 - s.archRecess * 0.14;
    const wShoulder = s.hw * 0.955;
    const wFenderCrown = s.hw * 0.825;
    const wHoodRidge = s.hw * 0.44;
    const wCenterHood = s.hw * 0.16;

    const yFenderTop = Math.max(s.yBelt + 0.02, s.yDeck + (s.fArch * 0.055 + s.rArch * 0.065) - s.hoodDip * 0.4);
    const yRidgeTop = s.yDeck + s.powerDome;
    const yCenterTop = s.yDeck + s.hoodDip;

    // Right half: 13 pts from bottom center (0) -> right side -> top center (12), CCW in XY looking from +Z
    const rightHalf = [
      [0.0,                 s.yBotBase,                                   s.z - zCove * 0.3],
      [wBot * 0.38,         s.yBotBase,                                   s.z - zCove * 0.3],
      [wBot * 0.76,         s.yBotBase + 0.006,                           s.z - zCove * 0.3],
      [wBot,                s.ySkirtEdge,                                 s.z - zCove * 0.3],
      [wRocker,             s.ySkirtEdge + 0.024,                         s.z - zCove * 0.4],
      [wLowerSide,          s.ySkirtEdge + (yMid - s.ySkirtEdge) * 0.52,  s.z - zCove * 0.6],
      [wFlareMid,           yMid,                                         s.z - zCove * 0.7],
      [wShoulder * 1.015,   yCrease,                                      s.z - zCove * 0.6],
      [wShoulder,           s.yBelt,                                      s.z - zCove * 0.25],
      [wFenderCrown,        yFenderTop,                                   s.z],
      [wHoodRidge,          yRidgeTop,                                    s.z],
      [wCenterHood,         yCenterTop + 0.008,                           s.z],
      [0.0,                 yCenterTop,                                   s.z]
    ];

    // Mirror indices 11..1 to complete exact 24-point fold-free closed loop
    const ring = rightHalf.slice();
    for (let k = rightHalf.length - 2; k >= 1; k--) {
      ring.push([-rightHalf[k][0], rightHalf[k][1], rightHalf[k][2]]);
    }

    for (let ir = 0; ir < profilePts; ir++) {
      const p = ring[ir];
      positions.push(p[0], p[1], p[2]);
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

  // Sculpted rounded front bumper nose cap
  const capFrontIdx = positions.length / 3;
  positions.push(0, 0.34, -m.halfL - 0.055);
  uvs.push(0.5, 0);
  for (let ir = 0; ir < profilePts; ir++) {
    const nextR = (ir + 1) % profilePts;
    indices.push(capFrontIdx, nextR, ir);
  }

  // Sculpted recessed rear bumper tail cap
  const tailBase = Nz * profilePts;
  const capBackIdx = positions.length / 3;
  positions.push(0, 0.46, m.halfL - 0.035);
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
 * Generates curved widebody wheel-arch flare lip moldings wrapping tightly around each wheel opening.
 */
function getWheelArchLipGeo(isRear) {
  const key = isRear ? 'rear' : 'front';
  if (sharedArchLipGeos[key]) return sharedArchLipGeos[key];
  const r = isRear ? 0.445 : 0.425;
  const pts = [];
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const ang = -0.14 + (i / segs) * (Math.PI + 0.28);
    pts.push(new THREE.Vector3(0, Math.sin(ang) * r, Math.cos(ang) * r));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 18, 0.032, 7, false);
  geo.scale(1.55, 1.0, 1.0); // flatten horizontally for sleek flared fender eyebrow!
  geo.computeVertexNormals();
  sharedArchLipGeos[key] = geo;
  return geo;
}

/**
 * Generates a TRUE curved wrap-around automotive glass greenhouse (windshield,
 * side windows, fastback rear glass) nestled seamlessly inside the shoulder deck.
 */
function buildCanopyGeometry(m) {
  const { halfL, W, H, isMuscle, isHyper, isProto } = m;
  const zFront = isMuscle ? -halfL * 0.28 : (isHyper ? -halfL * 0.48 : -halfL * 0.42);
  const zBack = isMuscle ? halfL * 0.54 : (isHyper ? halfL * 0.62 : halfL * 0.58);
  const yBaseFront = isHyper ? 0.58 : 0.64;
  const yBaseBack = isHyper ? 0.68 : 0.72;

  const Nz = 18;
  const Nr = 14;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = zFront + u * (zBack - zFront);
    const yBase = yBaseFront + u * (yBaseBack - yBaseFront);

    // Sleek coupe roofline: fast raked windshield -> taut arched roof -> long fastback rear sweep!
    const frontRamp = smooth(0.0, isMuscle ? 0.25 : 0.30, u);
    const rearSlope = 1.0 - smooth(isMuscle ? 0.62 : 0.48, 1.0, u);
    const profile = Math.pow(frontRamp * rearSlope, 0.66);
    const roofPeak = yBase + profile * (H - yBase + 0.015);

    const wScale = isProto ? 0.34 : 0.405;
    const wBase = W * wScale * (0.88 + 0.12 * Math.sin(u * Math.PI));
    const wTop = wBase * (isMuscle ? 0.77 : (isProto ? 0.62 : 0.70));

    for (let ir = 0; ir <= Nr; ir++) {
      const v = ir / Nr;
      const t = v * 2 - 1;
      const sign = Math.sign(t);
      const absT = Math.abs(t);
      // Curved windshield bow in Z so glass wraps smoothly around corners
      const bowZ = (1.0 - u) * absT * absT * 0.14;
      const sideT = smooth(0.50, 1.0, absT);
      const x = sign * (wTop * Math.min(1, absT / 0.58) + (wBase - wTop) * Math.pow(sideT, 0.85));
      const domeArc = Math.cos(absT * Math.PI * 0.48) * 0.028 * profile;
      const y = yBase + (roofPeak - yBase) * (1.0 - Math.pow(sideT, 1.75)) + domeArc;
      positions.push(x, y, z + bowZ);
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
 * Generates a curved double-bubble sculpted roof panel capping the glass greenhouse
 * (replaces the flat boxy plank roof completely!).
 */
function buildRoofShellGeometry(m) {
  const { halfL, W, H, isMuscle, isHyper, isProto } = m;
  const zFront = isMuscle ? -halfL * 0.08 : (isHyper ? -halfL * 0.18 : -halfL * 0.14);
  const zBack = isMuscle ? halfL * 0.28 : (isHyper ? halfL * 0.22 : halfL * 0.20);
  const wRoof = W * (isProto ? 0.24 : (isMuscle ? 0.31 : 0.285));

  const Nz = 10;
  const Nx = 12;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = zFront + u * (zBack - zFront);
    const camberZ = Math.sin(u * Math.PI) * 0.038;
    const wCur = wRoof * (0.94 + 0.06 * Math.sin(u * Math.PI));

    for (let ix = 0; ix <= Nx; ix++) {
      const v = ix / Nx;
      const t = v * 2 - 1;
      const absT = Math.abs(t);
      const x = t * wCur;
      // Subtle aerodynamic double-bubble contour (dip at center, raised over driver/passenger)
      const bubble = Math.sin(absT * Math.PI) * (isMuscle ? 0.008 : 0.022);
      const edgeDrop = Math.pow(absT, 3.0) * 0.052;
      const y = H - 0.008 + camberZ + bubble - edgeDrop;
      positions.push(x, y, z + (1 - u) * absT * absT * 0.045);
      uvs.push(v, u);
    }
  }

  const stride = Nx + 1;
  for (let iz = 0; iz < Nz; iz++) {
    for (let ix = 0; ix < Nx; ix++) {
      const a = iz * stride + ix;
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
 * Generates curved flying-buttress C-pillar side sail panels connecting rear roof corners
 * down smoothly onto the muscular rear haunches (classic Ferrari/GT3/McLaren aero detail!).
 */
function buildFlyingButtressGeo(m) {
  const { halfL, H, isMuscle } = m;
  const zTop = isMuscle ? halfL * 0.25 : halfL * 0.17;
  const zTail = halfL * 0.72;
  const s = new THREE.Shape();
  s.moveTo(zTop - 0.14, H - 0.03);
  s.quadraticCurveTo(zTop + 0.36, H - 0.08, zTail, 0.74);
  s.lineTo(zTail - 0.18, 0.73);
  s.quadraticCurveTo(zTop + 0.14, H - 0.22, zTop - 0.06, H - 0.12);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 2,
    curveSegments: 10
  });
  geo.translate(0, 0, -0.0325);
  // Map shape X -> +Z
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates curved extruded front splitter following the sculpted nose planform.
 */
function buildFrontSplitterGeo(m) {
  const { halfW } = m;
  const w = halfW * 0.96;
  const s = new THREE.Shape();
  s.moveTo(-w, 0.24);
  s.quadraticCurveTo(-w * 0.85, -0.20, 0, -0.28);
  s.quadraticCurveTo(w * 0.85, -0.20, w, 0.24);
  s.lineTo(w * 0.92, 0.30);
  s.quadraticCurveTo(0, 0.18, -w * 0.92, 0.30);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 12
  });
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function getCachedCarGeos(carDef) {
  const key = `${carDef.id}_${carDef.bodyStyle}_${carDef.length}_${carDef.width}_${carDef.height}`;
  let entry = sharedBodyGeoCache.get(key);
  if (entry) return entry;
  const m = getCarBodyMetrics(carDef);
  entry = {
    m,
    bodyGeo: buildSculptedBodyGeometry(m),
    canopyGeo: buildCanopyGeometry(m),
    roofGeo: buildRoofShellGeometry(m),
    buttressGeo: buildFlyingButtressGeo(m),
    splitterGeo: buildFrontSplitterGeo(m)
  };
  sharedBodyGeoCache.set(key, entry);
  return entry;
}

/**
 * Visible interior cockpit with bolstered bucket seats, curved dash cowl, digital gauge cluster,
 * flat-bottom sports wheel, center tunnel, mirror & track/muscle roll-bar.
 */
function buildVisibleInterior(chassis, m, accentMat) {
  const { H, W, style } = m;
  const isProto = style === 'prototype';
  const showRollBar = style === 'track' || style === 'muscle' || isProto;

  const cabin = new THREE.Group();
  cabin.position.set(0, 0.54, 0.08);
  chassis.add(cabin);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(W * 0.56, 0.06, 1.44), sharedInteriorDarkMat);
  floor.position.set(0, 0.02, 0.04);
  cabin.add(floor);

  // Center console tunnel + brushed metallic gear shifter
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.19, 1.15), sharedInteriorDarkMat);
  consoleBox.position.set(0, 0.11, -0.05);
  const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.012, 0.12, 8), sharedChromeMat);
  shifter.position.set(0, 0.25, -0.10);
  cabin.add(consoleBox, shifter);

  // Twin bolstered sport bucket seats
  const bolsterGeo = new THREE.BoxGeometry(0.065, 0.36, 0.13);
  for (const sx of (isProto ? [0] : [-0.30, 0.30])) {
    const pan = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.09, 0.42), sharedSeatMat);
    pan.position.set(sx, 0.09, 0.18);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.10), sharedSeatMat);
    back.position.set(sx, 0.29, 0.36);
    back.rotation.x = -0.22;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.13, 0.09), sharedSeatMat);
    head.position.set(sx, 0.51, 0.41);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.27, 0.02), accentMat);
    stripe.position.set(sx, 0.30, 0.305);
    stripe.rotation.x = -0.22;
    cabin.add(pan, back, head, stripe);

    for (const bx of [-0.16, 0.16]) {
      const bolster = new THREE.Mesh(bolsterGeo, sharedSeatMat);
      bolster.position.set(sx + bx, 0.27, 0.31);
      bolster.rotation.x = -0.22;
      cabin.add(bolster);
    }
  }

  // Curved dashboard cowl + glowing digital instrument cluster & center display
  const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 0.55, 0.17, 0.36), sharedInteriorDarkMat);
  dash.position.set(0, 0.23, -0.48);
  const cluster = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.025), sharedDashScreenMat);
  cluster.position.set(isProto ? 0 : -0.30, 0.30, -0.32);
  const infotain = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.022), sharedDashScreenMat);
  infotain.position.set(0, 0.28, -0.31);
  infotain.rotation.x = -0.22;
  cabin.add(dash, cluster, infotain);

  // Flat-bottom sports steering wheel with 12-o'clock accent ring
  const steerX = isProto ? 0 : -0.30;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.122, 0.017, 8, 18), sharedCarbonMat);
  wheelRim.position.set(steerX, 0.27, -0.24);
  wheelRim.rotation.x = -0.38;
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.055, 10), accentMat);
  wheelHub.rotation.x = Math.PI / 2 - 0.38;
  wheelHub.position.set(steerX, 0.27, -0.24);
  cabin.add(wheelRim, wheelHub);

  // Hanging interior rear-view mirror
  const rvMirror = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.025), sharedInteriorDarkMat);
  rvMirror.position.set(0, H - 0.64, -0.20);
  cabin.add(rvMirror);

  if (showRollBar) {
    const barGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.44, 8);
    for (const sx of [-0.39, 0.39]) {
      const post = new THREE.Mesh(barGeo, accentMat);
      post.position.set(sx, 0.28, 0.56);
      cabin.add(post);
    }
    const cross = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.78, 8), accentMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 0.50, 0.56);
    cabin.add(cross);
  }
}

/**
 * Adds curved double-bubble roof shell, swept TubeGeometry A-pillars, flush B-pillars,
 * flying-buttress C-pillars, mid-engine bay plenum/valve covers, wipers & aero shark fin!
 */
function buildRoofAndPillars(chassis, cached, paintMat, accentMat) {
  const { m, roofGeo, buttressGeo } = cached;
  const { halfL, W, H, style, isMuscle, isHyper, isProto } = m;
  const useCarbonRoof = style === 'track' || style === 'hyper' || style === 'prototype';
  const roofMat = useCarbonRoof ? sharedCarbonMat : paintMat;

  // Curved double-bubble sculpted roof deck
  const roof = new THREE.Mesh(roofGeo, roofMat);
  roof.castShadow = true;
  roof.receiveShadow = true;
  chassis.add(roof);

  // Curved swept TubeGeometry A-pillars hugging the EXACT curved windshield edge (zero gap!)
  const zFrontBase = isMuscle ? -halfL * 0.28 : (isHyper ? -halfL * 0.48 : -halfL * 0.42);
  const zBackBase = isMuscle ? halfL * 0.54 : (isHyper ? halfL * 0.62 : halfL * 0.58);
  const yBaseFront = isHyper ? 0.58 : 0.64;
  const yBaseBack = isHyper ? 0.68 : 0.72;
  const wRoof = W * (isProto ? 0.24 : (isMuscle ? 0.31 : 0.285));

  const sampleCanopyEdge = (u, absT) => {
    const z = zFrontBase + u * (zBackBase - zFrontBase);
    const yBase = yBaseFront + u * (yBaseBack - yBaseFront);
    const frontRamp = smooth(0.0, isMuscle ? 0.25 : 0.30, u);
    const rearSlope = 1.0 - smooth(isMuscle ? 0.62 : 0.48, 1.0, u);
    const profile = Math.pow(frontRamp * rearSlope, 0.66);
    const roofPeak = yBase + profile * (H - yBase + 0.015);
    const wBase = W * (isProto ? 0.34 : 0.405) * (0.88 + 0.12 * Math.sin(u * Math.PI));
    const wTop = wBase * (isMuscle ? 0.77 : (isProto ? 0.62 : 0.70));
    const bowZ = (1.0 - u) * absT * absT * 0.14;
    const sideT = smooth(0.50, 1.0, absT);
    const x = wTop * Math.min(1, absT / 0.58) + (wBase - wTop) * Math.pow(sideT, 0.85);
    const domeArc = Math.cos(absT * Math.PI * 0.48) * 0.028 * profile;
    const y = yBase + (roofPeak - yBase) * (1.0 - Math.pow(sideT, 1.75)) + domeArc;
    return { x, y, z: z + bowZ };
  };

  for (const side of [-1, 1]) {
    const p0 = sampleCanopyEdge(0.02, 0.68);
    const p1 = sampleCanopyEdge(0.16, 0.62);
    const p2 = sampleCanopyEdge(0.30, 0.56);
    const aCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * p0.x, p0.y, p0.z),
      new THREE.Vector3(side * p1.x, p1.y, p1.z),
      new THREE.Vector3(side * p2.x, p2.y, p2.z)
    ]);
    const aPillar = new THREE.Mesh(new THREE.TubeGeometry(aCurve, 12, 0.026, 7, false), sharedGlossBlackMat);
    chassis.add(aPillar);

    // Flush raked B-pillar dividing side door glass from quarter glass
    const pBTop = sampleCanopyEdge(0.50, 0.60);
    const pBBot = sampleCanopyEdge(0.50, 0.96);
    const bPillar = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.34, 0.052), sharedGlossBlackMat);
    bPillar.position.set(side * (pBTop.x * 0.5 + pBBot.x * 0.5), (pBTop.y + pBBot.y) * 0.5, (pBTop.z + pBBot.z) * 0.5);
    bPillar.rotation.z = side * Math.atan2(pBBot.x - pBTop.x, pBTop.y - pBBot.y);
    chassis.add(bPillar);

    // Sculpted flying-buttress C-pillar sail panel flowing onto rear haunches!
    const buttress = new THREE.Mesh(buttressGeo, paintMat);
    buttress.position.set(side * (wRoof * 0.98), 0, 0);
    buttress.rotation.y = side * -0.05;
    buttress.castShadow = true;
    chassis.add(buttress);
  }

  // Twin sleek windshield wipers resting flush along base of windshield glass
  const wPos = sampleCanopyEdge(0.03, 0.25);
  for (const wx of [-0.20, 0.20]) {
    const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.012, 0.018), sharedGlossBlackMat);
    wiper.position.set(wx, wPos.y + 0.004, wPos.z + 0.03);
    wiper.rotation.y = -0.10;
    wiper.rotation.x = 0.42;
    chassis.add(wiper);
  }

  // Sculpted extruded aerodynamic shark-fin roof antenna
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.09, 0);
  finShape.lineTo(0.09, 0);
  finShape.quadraticCurveTo(0.04, 0.075, -0.04, 0.085);
  finShape.closePath();
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.022, bevelEnabled: false });
  finGeo.translate(0, 0, -0.011);
  finGeo.rotateY(Math.PI / 2);
  const antenna = new THREE.Mesh(finGeo, sharedGlossBlackMat);
  antenna.position.set(0, H + 0.022, isMuscle ? 0.32 : 0.16);
  chassis.add(antenna);

  // Rear window louvers (Muscle) OR Mid-Engine Glass Bay showing V8/V10 plenum & valve covers!
  if (isMuscle) {
    for (let i = 0; i < 4; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(wRoof * 1.92, 0.024, 0.095), sharedCarbonMat);
      slat.position.set(0, H * 0.88 - i * 0.052, halfL * 0.30 + i * 0.145);
      slat.rotation.x = 0.26;
      chassis.add(slat);
    }
  } else {
    // Visible dark engine cradle + twin metallic valve covers + center plenum beneath fastback glass
    const engineY = isHyper ? 0.66 : 0.70;
    const engineZ = halfL * 0.45;
    const bay = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.72), sharedWheelWellMat);
    bay.position.set(0, engineY - 0.01, engineZ);
    const plenum = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.09, 0.56), sharedCarbonMat);
    plenum.position.set(0, engineY + 0.04, engineZ);
    chassis.add(bay, plenum);
    for (const sx of [-0.19, 0.19]) {
      const vc = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.52), sharedEngineMetalMat);
      vc.position.set(sx, engineY + 0.025, engineZ);
      vc.rotation.z = sx * -1.1;
      const coil = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.025, 0.44), accentMat);
      coil.position.set(sx, engineY + 0.06, engineZ);
      coil.rotation.z = sx * -1.1;
      chassis.add(vc, coil);
    }
    // Engine-bay cooling vent louvres on outer deck
    for (let i = 0; i < 4; i++) {
      const louver = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.018, 0.055), sharedGlossBlackMat);
      louver.position.set(0, engineY + 0.095 - i * 0.024, engineZ - 0.16 + i * 0.16);
      louver.rotation.x = 0.18;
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

function getWheelGeoSet(isRear) {
  const key = isRear ? 'rear' : 'front';
  if (sharedWheelGeos[key]) return sharedWheelGeos[key];
  const radius = isRear ? 0.38 : 0.36;
  const width = isRear ? 0.34 : 0.28;
  const barrelGeo = createRimBarrelGeometry(radius, width);
  const lipRingGeo = new THREE.TorusGeometry(radius * 0.695, 0.018, 8, 26);
  lipRingGeo.rotateY(Math.PI / 2);
  const rotorGeo = new THREE.CylinderGeometry(radius * 0.51, radius * 0.51, width * 0.56, 20);
  rotorGeo.rotateZ(Math.PI / 2);

  // Tapered concave split-Y spoke blade (ExtrudeGeometry)
  const spShape = new THREE.Shape();
  spShape.moveTo(-0.020, 0.045);
  spShape.lineTo(0.020, 0.045);
  spShape.lineTo(0.012, radius * 0.66);
  spShape.lineTo(-0.012, radius * 0.66);
  spShape.closePath();
  const spokeGeo = new THREE.ExtrudeGeometry(spShape, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1 });
  spokeGeo.translate(0, 0, -0.013);
  spokeGeo.rotateY(Math.PI / 2);

  const hubGeo = new THREE.CylinderGeometry(radius * 0.165, radius * 0.175, width * 0.72, 14);
  hubGeo.rotateZ(Math.PI / 2);
  const lugGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.04, 6);
  lugGeo.rotateZ(Math.PI / 2);

  // Sculpted curved multi-piston Brembo-style brake caliper hugging the rotor arc!
  const calShape = new THREE.Shape();
  const rIn = radius * 0.40;
  const rOut = radius * 0.57;
  calShape.absarc(0, 0, rOut, -0.45, 0.45, false);
  calShape.absarc(0, 0, rIn, 0.45, -0.45, true);
  calShape.closePath();
  const calGeo = new THREE.ExtrudeGeometry(calShape, { depth: width * 0.34, bevelEnabled: true, bevelThickness: 0.010, bevelSize: 0.008, bevelSegments: 1, curveSegments: 8 });
  calGeo.translate(0, 0, -width * 0.17);
  calGeo.rotateY(Math.PI / 2);

  sharedWheelGeos[key] = { radius, width, barrelGeo, lipRingGeo, rotorGeo, spokeGeo, hubGeo, lugGeo, calGeo };
  return sharedWheelGeos[key];
}

function getCachedWheelMats(rimColor, caliperColor) {
  if (!sharedWheelBarrelMat) {
    sharedWheelBarrelMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.32, metalness: 0.84, envMapIntensity: 1.5 });
  }
  let rimMat = sharedRimMatCache.get(rimColor);
  if (!rimMat) {
    rimMat = new THREE.MeshStandardMaterial({
      color: rimColor,
      roughness: 0.14,
      metalness: 0.96,
      envMapIntensity: 2.05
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
    calMat = new THREE.MeshPhysicalMaterial({ color: caliperColor, roughness: 0.20, metalness: 0.38, clearcoat: 0.9 });
    sharedCalMatCache.set(caliperColor, calMat);
  }
  return { rimMat, barrelMat: sharedWheelBarrelMat, hubMat, calMat };
}

/**
 * Builds a realistic deep-dish concave split-5-Y alloy wheel with stepped rim lip,
 * lug bolts, slotted carbon-ceramic rotor, and curved multi-piston brake caliper!
 */
function buildWheel(isRear = false, caliperColor = 0xff2b3d, rimColor = 0xe6edf5, isRightSide = true) {
  const { radius, width, barrelGeo, lipRingGeo, rotorGeo, spokeGeo, hubGeo, lugGeo, calGeo } = getWheelGeoSet(isRear);
  const { rimMat, barrelMat, hubMat, calMat } = getCachedWheelMats(rimColor, caliperColor);
  const wheelPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  wheelPivot.add(spinGroup);

  const tire = new THREE.Mesh(isRear ? sharedTireGeoRear : sharedTireGeo, sharedTireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  const barrel = new THREE.Mesh(barrelGeo, barrelMat);
  spinGroup.add(barrel);

  const sideSign = isRightSide ? 1 : -1;
  const outerLip = new THREE.Mesh(lipRingGeo, rimMat);
  outerLip.position.x = sideSign * (width * 0.43);
  spinGroup.add(outerLip);

  const rotor = new THREE.Mesh(rotorGeo, sharedRotorMat);
  rotor.position.x = sideSign * (width * 0.06);
  spinGroup.add(rotor);

  // 10 sculpted concave split-5-Y spokes curving inward toward the recessed hub!
  for (let i = 0; i < 5; i++) {
    const baseAngle = (i * Math.PI * 2) / 5;
    for (const spread of [-0.145, 0.145]) {
      const spoke = new THREE.Mesh(spokeGeo, rimMat);
      spoke.position.x = sideSign * (width * 0.25);
      // Slight concave rake angling spokes inward from outer rim lip to hub
      spoke.rotation.order = 'XYZ';
      spoke.rotation.x = baseAngle + spread;
      spoke.rotation.z = sideSign * -0.18;
      spinGroup.add(spoke);
    }

    // 5 machined chrome lug bolts circling the center cap
    const lug = new THREE.Mesh(lugGeo, sharedChromeMat);
    lug.position.set(
      sideSign * (width * 0.31),
      Math.cos(baseAngle) * (radius * 0.105),
      Math.sin(baseAngle) * (radius * 0.105)
    );
    spinGroup.add(lug);
  }

  // Center-lock anodized cap ring
  const hub = new THREE.Mesh(hubGeo, hubMat);
  hub.position.x = sideSign * (width * 0.02);
  spinGroup.add(hub);

  // Curved multi-piston caliper hugging the rotor edge (stays stationary when wheel spins!)
  const caliper = new THREE.Mesh(calGeo, calMat);
  caliper.position.x = sideSign * (width * 0.08);
  caliper.rotation.x = Math.PI; // place caliper neatly on upper-rear quadrant like real mid-engine supercars!
  wheelPivot.add(caliper);

  return { pivot: wheelPivot, spin: spinGroup };
}

/**
 * Builds a realistic sculpted sports car with lofted widebody shell, circular wheel-arch
 * cutouts & flared fender lips, curved double-bubble roof & glass canopy, flying-buttress
 * C-pillars, mid-engine bay V8/V10 plenum, curved front splitter, side aero skirts,
 * extruded swan-neck GT wing, optical DRL headlights & wrap-around 3D OLED taillights,
 * sculpted mirrors, deep-dish concave split-5-Y alloy wheels, and dual-layer contact AO.
 */
export function buildSportsCar(carDef, paintDef) {
  ensureSharedTextures();
  const root = new THREE.Group();
  const chassis = new THREE.Group();
  root.add(chassis);

  const cached = getCachedCarGeos(carDef);
  const { m, bodyGeo, canopyGeo, splitterGeo } = cached;
  const { L, W, H, halfL, halfW, style, isMuscle, isHyper, frontZ, rearZ, trackFrontX, trackRearX } = m;

  const isPearl = paintDef.id === 'pearl';
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintDef.hex,
    metalness: isPearl ? 0.36 : Math.min(0.66, Math.max(0.45, paintDef.metalness)),
    roughness: isPearl ? 0.24 : 0.17,
    clearcoat: 1.0,
    clearcoatRoughness: 0.055,
    reflectivity: 0.9,
    ior: 1.52,
    envMapIntensity: 1.42
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: carDef.accentHex,
    emissive: carDef.accentHex,
    emissiveIntensity: 0.80,
    roughness: 0.18,
    metalness: 0.55
  });

  // 1) Sculpted lofted main body shell + dark recessed inner wheel-well liners + flared arch lip moldings!
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  chassis.add(mainBody);

  // Open-ended inner wheel-well liners (openEnded = true prevents solid black semicircles blocking rims!)
  const wellFrontGeo = new THREE.CylinderGeometry(0.39, 0.39, 0.31, 18, 1, true, 0, Math.PI);
  wellFrontGeo.rotateZ(Math.PI / 2);
  const wellRearGeo = new THREE.CylinderGeometry(0.41, 0.41, 0.35, 18, 1, true, 0, Math.PI);
  wellRearGeo.rotateZ(Math.PI / 2);

  for (const [side, wz, isRear] of [
    [-1, frontZ, false], [1, frontZ, false],
    [-1, rearZ, true], [1, rearZ, true]
  ]) {
    const wellX = side * ((isRear ? trackRearX : trackFrontX) - 0.045);
    const well = new THREE.Mesh(isRear ? wellRearGeo : wellFrontGeo, sharedWheelWellMat);
    well.position.set(wellX, isRear ? 0.38 : 0.36, wz);
    chassis.add(well);

    // Sculpted painted fender-arch eyebrow lip wrapping tightly around the circular wheel opening
    const lip = new THREE.Mesh(getWheelArchLipGeo(isRear), paintMat);
    lip.position.set(side * (isRear ? halfW + 0.008 : halfW - 0.014), isRear ? 0.38 : 0.36, wz);
    lip.castShadow = true;
    chassis.add(lip);
  }

  // 2) Detailed visible interior cockpit + curved wrap-around glass canopy + double-bubble roof & buttresses!
  buildVisibleInterior(chassis, m, accentMat);

  const canopy = new THREE.Mesh(canopyGeo, sharedGlassMat);
  canopy.castShadow = true;
  chassis.add(canopy);

  buildRoofAndPillars(chassis, cached, paintMat, accentMat);

  // 3) Model-specific hood vents, muscle shaker scoop, ducktail & flush contoured racing stripes
  if (isMuscle) {
    const scoop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.095, 0.86), sharedCarbonMat);
    scoop.position.set(0, 0.77, -halfL * 0.44);
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.055, 0.06), sharedWheelWellMat);
    intake.position.set(0, 0.77, -halfL * 0.44 - 0.43);
    chassis.add(scoop, intake);

    // Sculpted wide curved ducktail spoiler
    const dtShape = new THREE.Shape();
    dtShape.moveTo(0, 0);
    dtShape.quadraticCurveTo(0.18, 0.03, 0.25, 0.16);
    dtShape.lineTo(0.16, 0.16);
    dtShape.quadraticCurveTo(0.08, 0.06, -0.06, 0.02);
    dtShape.closePath();
    const dtGeo = new THREE.ExtrudeGeometry(dtShape, { depth: W * 0.88, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2 });
    dtGeo.translate(0, 0, -W * 0.44);
    dtGeo.rotateY(-Math.PI / 2);
    const ducktail = new THREE.Mesh(dtGeo, paintMat);
    ducktail.position.set(0, 0.74, halfL - 0.24);
    ducktail.castShadow = true;
    chassis.add(ducktail);
  } else if (style === 'track' || isHyper) {
    const sv = sampleBodyStation(0.18, m);
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.020, 0.36), sharedWheelWellMat);
    vent.position.set(0, sv.yDeck + sv.hoodDip + 0.008, sv.z);
    vent.rotation.x = 0.28;
    chassis.add(vent);
  }

  // Twin gloss-black racing stripes built as curved ribbons hugging exact hood & roof contours!
  if (style === 'coupe' || isMuscle) {
    const buildHoodStripe = (xCenter, halfStripeW, u0, u1) => {
      const segs = 12;
      const pos = [];
      const idx = [];
      for (let i = 0; i <= segs; i++) {
        const u = u0 + (i / segs) * (u1 - u0);
        const st = sampleBodyStation(u, m);
        // Sample exact hood height between centerline and ridge
        const hInner = st.yDeck + st.hoodDip + 0.009;
        const hOuter = st.yDeck + st.hoodDip + st.powerDome * 0.32 + 0.009;
        const xIn = xCenter - halfStripeW;
        const xOut = xCenter + halfStripeW;
        pos.push(xIn, Math.abs(xIn) > Math.abs(xOut) ? hOuter : hInner, st.z);
        pos.push(xOut, Math.abs(xOut) > Math.abs(xIn) ? hOuter : hInner, st.z);
        if (i < segs) {
          const a = i * 2;
          idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    for (const sx of [-0.15, 0.15]) {
      chassis.add(new THREE.Mesh(buildHoodStripe(sx, 0.068, 0.04, 0.28), sharedGlossBlackMat));
    }
  }

  // 4) Contoured carbon side skirts, upright rear aero shark-fins, tucked side intakes, door seams & teardrop mirrors
  const mirrorCapGeo = new THREE.SphereGeometry(0.088, 12, 8);
  mirrorCapGeo.scale(1.22, 0.56, 0.88);
  for (const side of [-1, 1]) {
    // Sculpted rocker side skirt hugging lower coke-bottle waist
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.056, L * 0.44), sharedCarbonMat);
    skirt.position.set(side * (halfW - 0.04), 0.195, 0.02);
    skirt.rotation.y = side * -0.02;
    const skirtAccent = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.020, L * 0.42), accentMat);
    skirtAccent.position.set(side * (halfW + 0.018), 0.182, 0.02);
    // Upright rear side-skirt winglet ahead of rear wheel arch
    const finlet = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.145, 0.22), sharedCarbonMat);
    finlet.position.set(side * (halfW + 0.005), 0.25, rearZ - 0.54);
    finlet.rotation.x = 0.22;
    chassis.add(skirt, skirtAccent, finlet);

    // Flush aerodynamic door handle
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.024, 0.17), sharedGlossBlackMat);
    handle.position.set(side * (halfW - 0.025), 0.65, 0.10);
    chassis.add(handle);

    // Recessed side cooling intake pod tucked cleanly inside the sculpted waist
    if (style !== 'muscle') {
      const intakeCove = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.24, 0.44), sharedWheelWellMat);
      intakeCove.position.set(side * (halfW - 0.075), 0.50, 0.50);
      intakeCove.rotation.y = side * -0.10;
      const intakeBlade = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.26, 0.085), sharedCarbonMat);
      intakeBlade.position.set(side * (halfW - 0.032), 0.50, 0.34);
      intakeBlade.rotation.z = side * 0.10;
      chassis.add(intakeCove, intakeBlade);
    }

    // Sleek sculpted teardrop side mirrors on slender angled stalks + reflective glass lens
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.026, 0.042), sharedCarbonMat);
    stalk.position.set(side * (halfW * 0.85), H * 0.635, -halfL * 0.24);
    stalk.rotation.z = side * 0.24;
    const mCap = new THREE.Mesh(mirrorCapGeo, paintMat);
    mCap.position.set(side * (halfW + 0.022), H * 0.675, -halfL * 0.23);
    mCap.rotation.y = side * -0.14;
    const mSignal = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.012, 0.016), sharedAmberMat);
    mSignal.position.set(side * (halfW + 0.045), H * 0.675, -halfL * 0.23 - 0.068);
    mSignal.rotation.y = side * -0.14;
    const mGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.13, 0.062), sharedMirrorGlassMat);
    mGlass.position.set(side * (halfW + 0.022), H * 0.675, -halfL * 0.23 + 0.072);
    mGlass.rotation.y = side * -0.14;
    chassis.add(stalk, mCap, mSignal, mGlass);
  }

  // 5) Curved front aero bumper splitter, vertical splitter struts, recessed LOW intake grille & corner canards
  const splitter = new THREE.Mesh(splitterGeo, sharedCarbonMat);
  splitter.position.set(0, 0.20, -halfL + 0.16);
  splitter.castShadow = true;
  chassis.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.50, 0.105, 0.10), sharedWheelWellMat);
  grille.position.set(0, 0.258, -halfL - 0.015);
  chassis.add(grille);
  for (const gy of [0.235, 0.282]) {
    const slat = new THREE.Mesh(new THREE.BoxGeometry(W * 0.48, 0.014, 0.115), sharedGlossBlackMat);
    slat.position.set(0, gy, -halfL - 0.022);
    chassis.add(slat);
  }
  for (const side of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.095, 6), sharedChromeMat);
    strut.position.set(side * 0.30, 0.232, -halfL - 0.048);
    strut.rotation.x = 0.22;
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.026, 0.20), sharedCarbonMat);
    canard.position.set(side * (halfW * 0.80), 0.285, -halfL + 0.28);
    canard.rotation.z = side * 0.36;
    canard.rotation.y = side * 0.24;
    const winglet = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.115, 0.20), sharedCarbonMat);
    winglet.position.set(side * (halfW * 0.88), 0.245, -halfL + 0.34);
    chassis.add(strut, canard, winglet);
  }

  // 6) Sculpted concave rear bumper fascia, carbon multi-fin diffuser & recessed license plate cove
  const fascia = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.26, 0.10), sharedGlossBlackMat);
  fascia.position.set(0, 0.53, halfL - 0.07);
  chassis.add(fascia);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.025), sharedPlateMat);
  plate.position.set(0, 0.42, halfL - 0.015);
  chassis.add(plate);

  // Rear diffuser undertray with 6 angled aero vortex strakes
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(W * 0.82, 0.19, 0.34), sharedCarbonMat);
  diffuser.position.set(0, 0.27, halfL - 0.18);
  diffuser.rotation.x = -0.14;
  chassis.add(diffuser);
  for (const fx of [-0.58, -0.36, -0.15, 0.15, 0.36, 0.58]) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.030, 0.22, 0.34), sharedCarbonMat);
    fin.position.set(fx, 0.26, halfL - 0.11);
    fin.rotation.x = -0.16;
    chassis.add(fin);
  }

  // 7) Extruded cambered airfoil GT wing mounted on authentic curved SWAN-NECK uprights!
  if (!isMuscle) {
    const wingW = style === 'coupe' ? W * 0.92 : W * 1.05;
    const wingH = (style === 'track' || style === 'prototype') ? H * 0.99 : H * 0.82;
    const wingChord = style === 'coupe' ? 0.25 : 0.35;

    const foil = new THREE.Shape();
    foil.moveTo(-wingChord * 0.5, 0.0);
    foil.quadraticCurveTo(0, 0.044, wingChord * 0.5, 0.014);
    foil.quadraticCurveTo(0, -0.010, -wingChord * 0.5, 0.0);
    const wingGeo = new THREE.ExtrudeGeometry(foil, {
      depth: wingW,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.008,
      bevelSegments: 2
    });
    wingGeo.translate(0, 0, -wingW * 0.5);
    wingGeo.rotateY(Math.PI / 2);
    const blade = new THREE.Mesh(wingGeo, sharedCarbonMat);
    blade.position.set(0, wingH, halfL - 0.18);
    blade.rotation.x = 0.14;
    blade.castShadow = true;
    chassis.add(blade);

    // Sculpted beveled aerodynamic endplates
    const epShape = new THREE.Shape();
    epShape.moveTo(-wingChord * 0.58, -0.10);
    epShape.lineTo(wingChord * 0.62, -0.04);
    epShape.lineTo(wingChord * 0.54, 0.12);
    epShape.lineTo(-wingChord * 0.50, 0.08);
    epShape.closePath();
    const epGeo = new THREE.ExtrudeGeometry(epShape, { depth: 0.028, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelSegments: 1 });
    epGeo.translate(0, 0, -0.014);
    epGeo.rotateY(Math.PI / 2);
    const endMat = style === 'coupe' ? paintMat : accentMat;

    // Curved swan-neck top-mounted upright pylons (Porsche GT3 RS / McLaren style!)
    const pylonBaseY = 0.70;
    const pylonTopY = wingH + 0.068;
    const snShape = new THREE.Shape();
    snShape.moveTo(-0.08, pylonBaseY);
    snShape.quadraticCurveTo(-0.05, pylonTopY, 0.06, pylonTopY);
    snShape.lineTo(0.11, wingH + 0.022);
    snShape.lineTo(0.05, wingH + 0.022);
    snShape.quadraticCurveTo(0.01, pylonTopY - 0.045, 0.0, pylonBaseY);
    snShape.closePath();
    const snGeo = new THREE.ExtrudeGeometry(snShape, { depth: 0.032, bevelEnabled: false, curveSegments: 8 });
    snGeo.translate(0, 0, -0.016);
    snGeo.rotateY(-Math.PI / 2);

    for (const side of [-1, 1]) {
      const endPlate = new THREE.Mesh(epGeo, endMat);
      endPlate.position.set(side * (wingW * 0.5 + 0.012), wingH + 0.01, halfL - 0.18);
      endPlate.castShadow = true;
      chassis.add(endPlate);

      const pylon = new THREE.Mesh(snGeo, sharedCarbonMat);
      pylon.position.set(side * (W * 0.21), 0, halfL - 0.24);
      pylon.castShadow = true;
      chassis.add(pylon);
    }
  }

  // Endurance dorsal shark fin on Prototype cars
  if (style === 'prototype') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.34, 1.24), paintMat);
    fin.position.set(0, H * 0.94, halfL * 0.42);
    chassis.add(fin);
  }

  // 8) Flush swept-back sculpted teardrop LED DRL headlights (ZERO square boxes!)
  const hlStation = sampleBodyStation(0.068, m);
  const hlY = hlStation.yDeck + 0.015;
  const hlZ = hlStation.z;
  const hlBezelGeo = new THREE.SphereGeometry(0.18, 14, 8);
  hlBezelGeo.scale(1.02, 0.16, 0.78);
  const hlDrlGeo = new THREE.CapsuleGeometry(0.011, 0.24, 4, 10);
  hlDrlGeo.rotateZ(Math.PI / 2);
  const hlSideGeo = new THREE.CapsuleGeometry(0.010, 0.16, 4, 10);
  hlSideGeo.rotateX(Math.PI / 2);
  const hlAmberGeo = new THREE.SphereGeometry(0.018, 8, 6);
  hlAmberGeo.scale(0.85, 0.55, 1.45);
  for (const side of [-1, 1]) {
    const hlGroup = new THREE.Group();
    hlGroup.position.set(side * (hlStation.hw * 0.70), hlY, hlZ);
    hlGroup.rotation.order = 'YXZ';
    hlGroup.rotation.y = side * -0.34;
    hlGroup.rotation.x = -0.36;

    const bezel = new THREE.Mesh(hlBezelGeo, sharedGlossBlackMat);
    hlGroup.add(bezel);

    // Swept smooth LED DRL signature tube
    const drl = new THREE.Mesh(hlDrlGeo, sharedHeadMat);
    drl.position.set(0, 0.020, -0.088);
    drl.rotation.y = side * 0.16;
    const drlSide = new THREE.Mesh(hlSideGeo, sharedHeadMat);
    drlSide.position.set(side * 0.128, 0.020, 0.004);
    const amber = new THREE.Mesh(hlAmberGeo, sharedAmberMat);
    amber.position.set(side * 0.132, 0.020, 0.072);
    hlGroup.add(drl, drlSide, amber);

    // Twin crystal projector lenses nestled cleanly inside the dark bezel
    for (const px of [-0.068, 0.052]) {
      const lens = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 8), sharedProjectorMat);
      lens.scale.set(1.0, 0.65, 1.0);
      lens.position.set(px, 0.022, -0.018);
      hlGroup.add(lens);
    }
    chassis.add(hlGroup);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedWhiteGlowTex,
      color: 0xeef6ff,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    glow.position.set(side * (hlStation.hw * 0.72), hlY + 0.02, hlZ - 0.16);
    glow.scale.set(0.72, 0.38, 1);
    chassis.add(glow);
  }

  // 9) Smoked wrap-around sculpted taillight housing + smooth full-width capsule LED bar + sleek oval/curved OLED signatures
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff1830,
    emissive: 0xff1026,
    emissiveIntensity: 2.0,
    roughness: 0.12
  });
  const brakeGlowSprites = [];
  const opticalStripGeo = new THREE.CapsuleGeometry(0.062, W * 0.72, 6, 14);
  opticalStripGeo.rotateZ(Math.PI / 2);
  opticalStripGeo.scale(1.0, 0.92, 0.68);
  const opticalStrip = new THREE.Mesh(opticalStripGeo, sharedSmokedGlassMat);
  opticalStrip.position.set(0, 0.565, halfL - 0.032);
  chassis.add(opticalStrip);

  const laserBarGeo = new THREE.CapsuleGeometry(0.012, W * 0.74, 4, 12);
  laserBarGeo.rotateZ(Math.PI / 2);
  const laserBar = new THREE.Mesh(laserBarGeo, tailMat);
  laserBar.position.set(0, 0.568, halfL - 0.002);
  chassis.add(laserBar);

  // Center triangular F1 rain/brake LED inside diffuser
  const f1Shape = new THREE.Shape();
  f1Shape.moveTo(-0.072, 0.042);
  f1Shape.lineTo(0.072, 0.042);
  f1Shape.lineTo(0, -0.052);
  f1Shape.closePath();
  const f1Brake = new THREE.Mesh(new THREE.ExtrudeGeometry(f1Shape, { depth: 0.035, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 }), tailMat);
  f1Brake.position.set(0, 0.25, halfL - 0.02);
  chassis.add(f1Brake);

  const tailArcGeo = new THREE.TorusGeometry(0.062, 0.014, 8, 16, Math.PI * 1.15);
  for (const side of [-1, 1]) {
    // Twin sculpted rounded LED light signatures per corner (zero rectangular cubes!)
    for (let seg = 0; seg < 2; seg++) {
      const arc = new THREE.Mesh(tailArcGeo, tailMat);
      arc.position.set(side * (halfW * 0.52 + seg * 0.145), 0.562, halfL + 0.004 - seg * 0.006);
      arc.rotation.z = side * -0.58;
      arc.scale.set(1.18, 0.72, 1.0);
      chassis.add(arc);
    }

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedRedGlowTex,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    sprite.position.set(side * (halfW * 0.58), 0.565, halfL + 0.12);
    sprite.scale.set(0.80, 0.42, 1);
    chassis.add(sprite);
    brakeGlowSprites.push(sprite);
  }

  // 10) Titanium exhaust nozzles with dark inner bores, heat-blued rings & layered nitro flames
  const exhaustOffsets = (style === 'hyper' || isMuscle || style === 'prototype' || style === 'track')
    ? [-0.50, -0.32, 0.32, 0.50]
    : [-0.42, 0.42];
  const pipeGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.26, 16);
  pipeGeo.rotateX(Math.PI / 2);
  const boreGeo = new THREE.CylinderGeometry(0.053, 0.053, 0.27, 14);
  boreGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.068, 0.011, 7, 16);

  const nitroFlames = [];
  const outerFlameGeo = new THREE.ConeGeometry(0.11, 1.38, 10);
  outerFlameGeo.rotateX(Math.PI / 2);
  outerFlameGeo.translate(0, 0, 0.69);
  const innerFlameGeo = new THREE.ConeGeometry(0.06, 0.88, 8);
  innerFlameGeo.rotateX(Math.PI / 2);
  innerFlameGeo.translate(0, 0, 0.44);

  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(pipeGeo, sharedPipeMat);
    pipe.position.set(ex, 0.28, halfL - 0.05);
    const bore = new THREE.Mesh(boreGeo, sharedWheelWellMat);
    bore.position.set(ex, 0.28, halfL - 0.042);
    const tipRing = new THREE.Mesh(ringGeo, sharedHeatRingMat);
    tipRing.position.set(ex, 0.28, halfL + 0.075);
    chassis.add(pipe, bore, tipRing);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(ex, 0.28, halfL + 0.09);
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

  // 11) Flush-fit deep-dish concave split-5-Y alloy wheels nestled cleanly inside the wheel arches!
  const caliperColor = carDef.accentHex === 0xffb300 ? 0xffb300 : 0xff2b3d;
  const rimColor = getRimColorForStyle(style);
  const frontLeft = buildWheel(false, caliperColor, rimColor, false);
  frontLeft.pivot.position.set(-trackFrontX, 0.36, frontZ);
  const frontRight = buildWheel(false, caliperColor, rimColor, true);
  frontRight.pivot.position.set(trackFrontX, 0.36, frontZ);
  const rearLeft = buildWheel(true, caliperColor, rimColor, false);
  rearLeft.pivot.position.set(-trackRearX, 0.38, rearZ);
  const rearRight = buildWheel(true, caliperColor, rimColor, true);
  rearRight.pivot.position.set(trackRearX, 0.38, rearZ);
  root.add(frontLeft.pivot, frontRight.pivot, rearLeft.pivot, rearRight.pivot);

  // 12) Recessed twin LED reverse lamps
  const revMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.18
  });
  for (const side of [-1, 1]) {
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.042, 0.05), revMat);
    rl.position.set(side * 0.34, 0.43, halfL - 0.015);
    chassis.add(rl);
  }

  // 13) Fallback contact shadow planes (hidden automatically when real soft shadows + SSAO are enabled!)
  const shadowOuter = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 1.55, L + 1.65),
    new THREE.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, opacity: 0.68, depthWrite: false })
  );
  shadowOuter.rotation.x = -Math.PI / 2;
  shadowOuter.position.y = 0.022;
  shadowOuter.userData.isFakeShadow = true;
  root.add(shadowOuter);

  const shadowCore = new THREE.Mesh(
    new THREE.PlaneGeometry(W + 0.32, L + 0.28),
    new THREE.MeshBasicMaterial({ map: sharedShadowTex, transparent: true, opacity: 0.92, depthWrite: false })
  );
  shadowCore.rotation.x = -Math.PI / 2;
  shadowCore.position.y = 0.026;
  shadowCore.userData.isFakeShadow = true;
  root.add(shadowCore);

  const underglowMat = new THREE.MeshBasicMaterial({
    map: sharedCyanGlowTex, color: carDef.accentHex, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.45, L + 0.16), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.03;
  root.add(underglow);

  const headPoolMat = new THREE.MeshBasicMaterial({
    map: sharedHeadlightBeamTex, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const headPool = new THREE.Mesh(new THREE.PlaneGeometry(W * 2.65, 11.2), headPoolMat);
  headPool.rotation.x = -Math.PI / 2;
  headPool.position.set(0, 0.035, -halfL - 5.2);
  root.add(headPool);

  const tailPoolMat = new THREE.MeshBasicMaterial({
    map: sharedTaillightPoolTex, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false
  });
  const tailPool = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.6, 3.0), tailPoolMat);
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
        s.material.opacity = isBraking ? 0.96 : 0.42;
        s.scale.set(isBraking ? 1.52 : 0.86, isBraking ? 1.0 : 0.52, 1);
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
