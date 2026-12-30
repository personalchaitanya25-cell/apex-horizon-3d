import * as THREE from 'three';
import { createContactShadowTexture, createGlowTexture } from './textures.js';
import { getPBRKit } from './pbrKit.js';

let cache = null;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function smooth(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Beveled profile extrusion used for heavy transit coach & aero truck cab silhouettes.
 */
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

/**
 * Computes longitudinal cross-section profile for any passenger vehicle archetype
 * (sedan, hatch, suv, sports) so body, canopy, roof, arch lips & lights align cleanly!
 */
function sampleVehicleStation(u, spec) {
  const { L, W, H, frontZ, rearZ, wheelR, archR, kind } = spec;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const z = -halfL + u * L;

  const isSuv = kind === 'suv';
  const isHatch = kind === 'hatch';
  const isSports = kind === 'sports';

  const noseRound = Math.pow(smooth(0.0, isSuv ? 0.12 : 0.14, u), 0.72);
  const tailRound = 1.0 - (isSuv ? 0.07 : (isHatch ? 0.09 : 0.12)) * smooth(0.89, 1.0, u);
  const baseHW = halfW * ((isSuv ? 0.78 : (isSports ? 0.68 : 0.73)) + (isSuv ? 0.22 : (isSports ? 0.32 : 0.27)) * noseRound) * tailRound;

  const uFront = (frontZ + halfL) / L;
  const uRear = (rearZ + halfL) / L;
  const fArch = Math.exp(-Math.pow((u - uFront) / 0.098, 2));
  const rArch = Math.exp(-Math.pow((u - uRear) / 0.105, 2));
  const waist = Math.exp(-Math.pow((u - 0.50) / 0.16, 2)) * (isSports ? 0.065 : 0.025);
  const flare = (isSports ? 0.075 : (isSuv ? 0.055 : 0.042)) * (fArch * 0.85 + rArch * 1.05) - waist;
  const hw = baseHW + flare;

  // Circular wheel-arch opening cutouts tucking rocker panels cleanly around all 4 tires
  const df = Math.abs(z - frontZ);
  const dr = Math.abs(z - rearZ);
  const archLiftF = df < archR ? Math.sqrt(Math.max(0, archR * archR - df * df)) * 0.90 : 0;
  const archLiftR = dr < archR ? Math.sqrt(Math.max(0, archR * archR - dr * dr)) * 0.92 : 0;
  const archLift = Math.max(archLiftF, archLiftR);
  const archRecess = archLift > 0 ? smooth(0.0, 0.15, archLift) * (isSuv ? 0.14 : 0.13) : 0;

  const yBotBase = (isSuv ? 0.28 : (isSports ? 0.19 : 0.22))
    + (isSuv ? 0.08 : 0.05) * (1.0 - smooth(0.0, 0.09, u))
    + (isSuv ? 0.10 : 0.08) * smooth(0.87, 1.0, u);
  const ySkirt = Math.max(yBotBase, (df < archR ? wheelR + archLiftF : (dr < archR ? wheelR + archLiftR : yBotBase)));

  let yBelt;
  let yDeck;
  if (isSuv) {
    yBelt = 0.68 + 0.34 * smooth(0.0, 0.22, u) + 0.06 * fArch + 0.08 * rArch;
    yDeck = 0.64 + 0.34 * smooth(0.0, 0.22, u) + 0.05 * smooth(0.35, 0.88, u) - 0.04 * smooth(0.92, 1.0, u);
  } else if (isHatch) {
    yBelt = 0.48 + 0.30 * smooth(0.0, 0.22, u) + 0.05 * fArch + 0.07 * rArch;
    yDeck = 0.44 + 0.31 * smooth(0.0, 0.22, u) + 0.06 * smooth(0.32, 0.85, u) - 0.06 * smooth(0.92, 1.0, u);
  } else if (isSports) {
    yBelt = 0.38 + 0.28 * smooth(0.0, 0.26, u) + 0.09 * fArch + 0.12 * rArch;
    yDeck = 0.34 + 0.28 * smooth(0.0, 0.25, u) + 0.11 * smooth(0.45, 0.86, u) - 0.04 * smooth(0.92, 1.0, u);
  } else {
    // sedan
    yBelt = 0.48 + 0.29 * smooth(0.0, 0.23, u) + 0.055 * fArch + 0.075 * rArch;
    yDeck = 0.44 + 0.30 * smooth(0.0, 0.24, u) + 0.08 * smooth(0.40, 0.84, u) - 0.06 * smooth(0.91, 1.0, u);
  }
  yBelt = Math.min(H * 0.72, yBelt);

  const hoodZone = smooth(0.05, 0.14, u) * (1.0 - smooth(0.26, 0.35, u));
  const hoodBulge = hoodZone * (isSports ? 0.032 : (isSuv ? 0.042 : 0.024));
  return { z, hw, yBotBase, ySkirt, yBelt, yDeck, hoodBulge, fArch, rArch, archRecess };
}

/**
 * Generates a lightweight sculpted 22x18 lofted passenger car body shell (CCW outward normals!).
 */
function buildLoftedCarBody(spec) {
  const Nz = 22;
  const profilePts = 18;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const s = sampleVehicleStation(u, spec);
    const yMid = s.ySkirt + (s.yBelt - s.ySkirt) * 0.52;

    const wBot = (s.hw - s.archRecess) * 0.86;
    const wRocker = s.hw - s.archRecess * 0.90;
    const wMid = s.hw * 1.015 - s.archRecess * 0.20;
    const wShoulder = s.hw * 0.95;
    const wCrown = s.hw * 0.80;
    const wHood = s.hw * 0.42;

    const yCrown = Math.max(s.yBelt + 0.015, s.yDeck + (s.fArch * 0.03 + s.rArch * 0.035));

    // 10 pts on right half (0 bottom center -> 9 top center) mirrored to 18 exact pts
    const rightHalf = [
      [0.0,            s.yBotBase],
      [wBot * 0.65,    s.yBotBase],
      [wBot,           s.ySkirt],
      [wRocker,        s.ySkirt + 0.022],
      [wMid,           yMid],
      [wShoulder,      s.yBelt],
      [wCrown,         yCrown],
      [wHood,          s.yDeck + s.hoodBulge],
      [wHood * 0.35,   s.yDeck + s.hoodBulge * 0.45],
      [0.0,            s.yDeck]
    ];
    const ring = rightHalf.slice();
    for (let k = rightHalf.length - 2; k >= 1; k--) {
      ring.push([-rightHalf[k][0], rightHalf[k][1]]);
    }

    for (let ir = 0; ir < profilePts; ir++) {
      positions.push(ring[ir][0], ring[ir][1], s.z);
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

  const capF = positions.length / 3;
  positions.push(0, spec.kind === 'suv' ? 0.50 : 0.36, -spec.L * 0.5 - 0.045);
  uvs.push(0.5, 0);
  for (let ir = 0; ir < profilePts; ir++) {
    indices.push(capF, (ir + 1) % profilePts, ir);
  }

  const tailBase = Nz * profilePts;
  const capB = positions.length / 3;
  positions.push(0, spec.kind === 'suv' ? 0.58 : 0.48, spec.L * 0.5 + 0.03);
  uvs.push(0.5, 1);
  for (let ir = 0; ir < profilePts; ir++) {
    indices.push(capB, tailBase + ir, tailBase + ((ir + 1) % profilePts));
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved wrap-around glass greenhouse (windshield, side windows & rear window)
 * contoured cleanly to each vehicle type's roof rake (replaces rectangular glass bricks!).
 */
function buildLoftedCanopy(spec) {
  const { L, W, H, kind } = spec;
  const halfL = L * 0.5;
  const isSuv = kind === 'suv';
  const isHatch = kind === 'hatch';
  const isSports = kind === 'sports';

  const zFront = isSuv ? -halfL * 0.34 : (isSports ? -halfL * 0.42 : (isHatch ? -halfL * 0.38 : -halfL * 0.38));
  const zBack  = isSuv ?  halfL * 0.86 : (isHatch ?  halfL * 0.80 : (isSports ?  halfL * 0.56 :  halfL * 0.60));
  const yBaseF = isSuv ? 0.96 : (isSports ? 0.62 : 0.72);
  const yBaseB = isSuv ? 1.00 : (isSports ? 0.70 : 0.76);
  const rSlopeStart = isSuv ? 0.82 : (isHatch ? 0.76 : (isSports ? 0.48 : 0.56));
  const fRampEnd = isSuv ? 0.22 : (isSports ? 0.32 : 0.26);

  const Nz = 12;
  const Nr = 10;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = zFront + u * (zBack - zFront);
    const yBase = yBaseF + u * (yBaseB - yBaseF);
    const fR = smooth(0.0, fRampEnd, u);
    const bR = 1.0 - smooth(rSlopeStart, 1.0, u);
    const prof = Math.pow(fR * bR, isSuv ? 0.58 : 0.68);
    const peak = yBase + prof * (H - yBase - 0.015);

    const wBase = W * (isSuv ? 0.43 : (isSports ? 0.41 : 0.42)) * (0.91 + 0.09 * Math.sin(u * Math.PI));
    const wTop = wBase * (isSuv ? 0.82 : (isSports ? 0.70 : 0.76));

    for (let ir = 0; ir <= Nr; ir++) {
      const v = ir / Nr;
      const t = v * 2 - 1;
      const sign = Math.sign(t);
      const absT = Math.abs(t);
      const bowZ = (1.0 - u) * absT * absT * 0.10;
      const sideT = smooth(0.50, 1.0, absT);
      const x = sign * (wTop * Math.min(1, absT / 0.58) + (wBase - wTop) * Math.pow(sideT, 0.85));
      const y = yBase + (peak - yBase) * (1.0 - Math.pow(sideT, 1.75)) + Math.cos(absT * Math.PI * 0.48) * 0.02 * prof;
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
 * Generates a curved painted roof cap matching each vehicle's greenhouse top edge cleanly.
 */
function buildLoftedRoof(spec) {
  const { L, W, H, kind } = spec;
  const halfL = L * 0.5;
  const isSuv = kind === 'suv';
  const isHatch = kind === 'hatch';
  const isSports = kind === 'sports';

  const zFront = isSuv ? -halfL * 0.16 : (isSports ? -halfL * 0.16 : (isHatch ? -halfL * 0.16 : -halfL * 0.16));
  const zBack  = isSuv ?  halfL * 0.72 : (isHatch ?  halfL * 0.60 : (isSports ?  halfL * 0.22 :  halfL * 0.30));
  const wRoof = W * (isSuv ? 0.36 : (isSports ? 0.295 : 0.325));

  const Nz = 6;
  const Nx = 8;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = zFront + u * (zBack - zFront);
    const camberZ = Math.sin(u * Math.PI) * 0.024;
    const wCur = wRoof * (0.94 + 0.06 * Math.sin(u * Math.PI));
    for (let ix = 0; ix <= Nx; ix++) {
      const v = ix / Nx;
      const t = v * 2 - 1;
      const x = t * wCur;
      const drop = Math.pow(Math.abs(t), 2.6) * 0.042;
      positions.push(x, H - 0.014 + camberZ - drop, z);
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
 * Curved fender-arch eyebrow lip molding hugging each circular wheel opening.
 */
function createArchLipGeo(r) {
  const pts = [];
  for (let i = 0; i <= 14; i++) {
    const ang = -0.10 + (i / 14) * (Math.PI + 0.20);
    pts.push(new THREE.Vector3(0, Math.sin(ang) * r, Math.cos(ang) * r));
  }
  const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.026, 6, false);
  geo.scale(1.45, 1.0, 1.0);
  geo.computeVertexNormals();
  return geo;
}

function makeTireGeo(r, w) {
  const hw = w * 0.5;
  const pts = [
    new THREE.Vector2(r * 0.64, -hw * 0.86),
    new THREE.Vector2(r * 0.88, -hw * 1.00),
    new THREE.Vector2(r * 0.96, -hw * 0.92),
    new THREE.Vector2(r, -hw * 0.66),
    new THREE.Vector2(r, hw * 0.66),
    new THREE.Vector2(r * 0.96, hw * 0.92),
    new THREE.Vector2(r * 0.88, hw * 1.00),
    new THREE.Vector2(r * 0.64, hw * 0.86)
  ];
  return new THREE.LatheGeometry(pts, 18).rotateZ(Math.PI / 2);
}

function makeBarrelGeo(r, w) {
  const hw = w * 0.5;
  const pts = [
    new THREE.Vector2(r * 0.65, -hw * 0.78),
    new THREE.Vector2(r * 0.58, -hw * 0.15),
    new THREE.Vector2(r * 0.58, hw * 0.50),
    new THREE.Vector2(r * 0.66, hw * 0.84)
  ];
  return new THREE.LatheGeometry(pts, 16).rotateZ(Math.PI / 2);
}

function makeSpokeGeo(r) {
  const s = new THREE.Shape();
  s.moveTo(-0.022, 0.04);
  s.lineTo(0.022, 0.04);
  s.lineTo(0.014, r * 0.64);
  s.lineTo(-0.014, r * 0.64);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.024, bevelEnabled: false });
  g.translate(0, 0, -0.012);
  g.rotateY(Math.PI / 2);
  return g;
}

const VEHICLE_SPECS = {
  sedan:  { kind: 'sedan',  L: 4.50, W: 1.90, H: 1.38, frontZ: -1.39, rearZ: 1.36, wheelR: 0.33, wheelW: 0.24, archR: 0.39 },
  hatch:  { kind: 'hatch',  L: 3.98, W: 1.84, H: 1.42, frontZ: -1.24, rearZ: 1.24, wheelR: 0.32, wheelW: 0.23, archR: 0.38 },
  suv:    { kind: 'suv',    L: 4.76, W: 2.04, H: 1.78, frontZ: -1.48, rearZ: 1.48, wheelR: 0.40, wheelW: 0.28, archR: 0.46 },
  sports: { kind: 'sports', L: 4.48, W: 2.00, H: 1.20, frontZ: -1.39, rearZ: 1.36, wheelR: 0.34, wheelW: 0.27, archR: 0.40 }
};

function ensureCache() {
  if (cache) return cache;
  const shadowTex = createContactShadowTexture();
  const redGlowTex = createGlowTexture('rgba(255,44,58,0.9)', 'rgba(255,10,30,0)');
  const whiteGlowTex = createGlowTexture('rgba(255,248,220,0.95)', 'rgba(255,240,180,0)');
  const amberGlowTex = createGlowTexture('rgba(255,176,0,0.95)', 'rgba(255,120,0,0)');

  const busBodyGeo = createBeveledProfileGeo([
    [-4.55, 0.42], [4.55, 0.42], [4.70, 0.62], [4.72, 2.74], [4.56, 2.94],
    [4.24, 3.00], [-4.32, 3.00], [-4.60, 2.90], [-4.72, 2.68], [-4.72, 0.64]
  ], 2.52, 0.09);

  // Sculpted beveled aero truck cab silhouette
  const truckCabGeo = createBeveledProfileGeo([
    [-0.95, 0.48], [1.02, 0.48], [1.14, 0.72], [1.16, 1.40], [0.92, 2.18],
    [-0.88, 2.26], [-0.98, 2.08], [-0.98, 0.56]
  ], 2.30, 0.08);

  const mirrorPodGeo = new THREE.SphereGeometry(0.082, 10, 8);
  mirrorPodGeo.scale(1.20, 0.58, 0.85);

  const pbr = getPBRKit();
  cache = {
    geo: {
      sedanBody:    buildLoftedCarBody(VEHICLE_SPECS.sedan),
      sedanCanopy:  buildLoftedCanopy(VEHICLE_SPECS.sedan),
      sedanRoof:    buildLoftedRoof(VEHICLE_SPECS.sedan),
      hatchBody:    buildLoftedCarBody(VEHICLE_SPECS.hatch),
      hatchCanopy:  buildLoftedCanopy(VEHICLE_SPECS.hatch),
      hatchRoof:    buildLoftedRoof(VEHICLE_SPECS.hatch),
      suvBody:      buildLoftedCarBody(VEHICLE_SPECS.suv),
      suvCanopy:    buildLoftedCanopy(VEHICLE_SPECS.suv),
      suvRoof:      buildLoftedRoof(VEHICLE_SPECS.suv),
      sportsBody:   buildLoftedCarBody(VEHICLE_SPECS.sports),
      sportsCanopy: buildLoftedCanopy(VEHICLE_SPECS.sports),
      sportsRoof:   buildLoftedRoof(VEHICLE_SPECS.sports),
      busBody:      busBodyGeo,
      truckCab:     truckCabGeo,

      wellSmall:    new THREE.CylinderGeometry(0.36, 0.36, 0.27, 14, 1, true, 0, Math.PI).rotateZ(Math.PI / 2),
      wellSuv:      new THREE.CylinderGeometry(0.43, 0.43, 0.31, 14, 1, true, 0, Math.PI).rotateZ(Math.PI / 2),
      lipSmall:     createArchLipGeo(0.385),
      lipHatch:     createArchLipGeo(0.375),
      lipSuv:       createArchLipGeo(0.455),
      lipSports:    createArchLipGeo(0.395),

      tireSmall:    makeTireGeo(0.33, 0.24),
      barrelSmall:  makeBarrelGeo(0.33, 0.24),
      lipRingSmall: new THREE.TorusGeometry(0.22, 0.014, 6, 18).rotateY(Math.PI / 2),
      spokeSmall:   makeSpokeGeo(0.33),
      rotorSmall:   new THREE.CylinderGeometry(0.16, 0.16, 0.12, 12).rotateZ(Math.PI / 2),

      tireSuv:      makeTireGeo(0.40, 0.28),
      barrelSuv:    makeBarrelGeo(0.40, 0.28),
      lipRingSuv:   new THREE.TorusGeometry(0.268, 0.016, 6, 18).rotateY(Math.PI / 2),
      spokeSuv:     makeSpokeGeo(0.40),
      rotorSuv:     new THREE.CylinderGeometry(0.19, 0.19, 0.14, 12).rotateZ(Math.PI / 2),

      tireHeavy:    makeTireGeo(0.47, 0.32),
      barrelHeavy:  makeBarrelGeo(0.47, 0.32),
      lipRingHeavy: new THREE.TorusGeometry(0.312, 0.018, 6, 18).rotateY(Math.PI / 2),
      spokeHeavy:   makeSpokeGeo(0.47),
      rotorHeavy:   new THREE.CylinderGeometry(0.22, 0.22, 0.16, 12).rotateZ(Math.PI / 2),

      hubCap:       new THREE.CylinderGeometry(0.055, 0.055, 0.20, 10).rotateZ(Math.PI / 2),
      tailBox:      new THREE.CapsuleGeometry(0.034, 0.29, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.85, 0.55),
      tailGlowBar:  new THREE.CapsuleGeometry(0.020, 0.26, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.78, 0.52),
      headBox:      new THREE.CapsuleGeometry(0.044, 0.26, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.82, 0.52),
      headLens:     new THREE.SphereGeometry(0.030, 8, 6).scale(1.05, 0.92, 0.55),
      drlStrip:     new THREE.CapsuleGeometry(0.011, 0.25, 4, 8).rotateZ(Math.PI / 2).scale(1, 0.9, 0.55),
      plateBox:     new THREE.BoxGeometry(0.44, 0.12, 0.03),
      mirrorPod:    mirrorPodGeo,
      mirrorStalk:  new THREE.BoxGeometry(0.14, 0.028, 0.04),
      cone:         new THREE.ConeGeometry(0.18, 0.62, 10),
      shadowPlane:  new THREE.PlaneGeometry(1, 1),
      centerTailSports: new THREE.CapsuleGeometry(0.013, 1.24, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.8, 0.48),
      centerTailSedan:  new THREE.CapsuleGeometry(0.012, 1.12, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.8, 0.48),
      motoTail:     new THREE.CapsuleGeometry(0.022, 0.15, 4, 8).rotateZ(Math.PI / 2).scale(1, 0.82, 0.55),
      markerBulb:   new THREE.CapsuleGeometry(0.022, 0.09, 4, 6).rotateZ(Math.PI / 2)
    },
    mat: {
      tire:       new THREE.MeshStandardMaterial({ color: 0x161920, normalMap: pbr.tireNormalMap, normalScale: new THREE.Vector2(0.36, 0.36), roughness: 0.88, metalness: 0.02 }),
      rim:        new THREE.MeshStandardMaterial({ color: 0xd8e0ea, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.12, 0.12), roughnessMap: pbr.brushedRoughMap, metalness: 0.88, roughness: 0.32, envMapIntensity: 1.25 }),
      barrel:     new THREE.MeshStandardMaterial({ color: 0x202630, metalness: 0.78, roughness: 0.34, envMapIntensity: 1.0 }),
      rotor:      new THREE.MeshStandardMaterial({ color: 0x86909c, metalness: 0.85, roughness: 0.28, envMapIntensity: 1.1 }),
      caliper:    new THREE.MeshStandardMaterial({ color: 0xc8262e, metalness: 0.42, roughness: 0.26 }),
      glass:      new THREE.MeshPhysicalMaterial({ color: 0x101b26, metalness: 0.62, roughness: 0.09, clearcoat: 1.0, clearcoatRoughness: 0.04, reflectivity: 0.9, envMapIntensity: 1.38 }),
      wellMat:    new THREE.MeshStandardMaterial({ color: 0x0c0e12, roughness: 0.96, side: THREE.DoubleSide }),
      tail:       new THREE.MeshStandardMaterial({ color: 0xff2030, emissive: 0xff1428, emissiveIntensity: 1.25, roughness: 0.18 }),
      head:       new THREE.MeshBasicMaterial({ color: 0xfff9e8 }),
      amber:      new THREE.MeshBasicMaterial({ color: 0xf7ae12 }),
      plate:      new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.42 }),
      darkFrame:  new THREE.MeshStandardMaterial({ color: 0x171b22, roughness: 0.78, metalness: 0.12 }),
      chromeRail: new THREE.MeshStandardMaterial({ color: 0xd8e0ea, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.12, 0.12), metalness: 0.90, roughness: 0.20, envMapIntensity: 1.3 }),
      truckCab:   new THREE.MeshPhysicalMaterial({ color: 0x2b4566, metalness: 0.50, roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.06, envMapIntensity: 1.28 }),
      busPod:     new THREE.MeshStandardMaterial({ color: 0xe6ebf0, roughness: 0.42, metalness: 0.14 }),
      busStripe:  new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.36, metalness: 0.10 }),
      orange:     new THREE.MeshStandardMaterial({ color: 0xff621a, roughness: 0.45 }),
      white:      new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35 }),
      shadow:     new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.64, depthWrite: false }),
      shadowCore: new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.84, depthWrite: false }),
      redSprite:  new THREE.SpriteMaterial({ map: redGlowTex, transparent: true, opacity: 0.19, blending: THREE.AdditiveBlending, depthWrite: false }),
      whiteSprite:new THREE.SpriteMaterial({ map: whiteGlowTex, transparent: true, opacity: 0.17, blending: THREE.AdditiveBlending, depthWrite: false }),
      amberGlowTex
    },
    sedanMats: [
      0xe8edf3, // Pearl White
      0x1e4a7d, // Deep Navy Metallic
      0x9e1f2c, // Racing Burgundy
      0x3a434f, // Metallic Graphite
      0x1f6454, // British Emerald
      0xb6aa98, // Champagne Silver
      0x1a1f28, // Obsidian Black
      0xc65b2b, // Sunset Copper
      0x276fb8, // Electric Blue
      0xdca822, // Solar Yellow
      0x1c7a82, // Alpine Teal
      0x4e2d5e  // Midnight Plum
    ].map(
      (color) => new THREE.MeshPhysicalMaterial({
        color,
        metalness: color === 0xe8edf3 ? 0.35 : 0.56,
        roughness: 0.19,
        clearcoat: 1.0,
        clearcoatRoughness: 0.055,
        reflectivity: 0.9,
        envMapIntensity: 1.35
      })
    ),
    truckMats: [0xedf1f5, 0xd4dde6, 0xe8bc3a, 0x3b658f, 0xd46224].map(
      (color) => new THREE.MeshStandardMaterial({ color, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.28, 0.28), metalness: 0.36, roughness: 0.48, envMapIntensity: 1.0 })
    ),
    busMats: [0x1a5fa6, 0xe4b21c, 0xb82e29, 0x1e7d62, 0xe8edf3].map(
      (color) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.42, roughness: 0.24, clearcoat: 0.85, clearcoatRoughness: 0.065, envMapIntensity: 1.25 })
    )
  };
  return cache;
}

/**
 * Detailed separate alloy wheel with stepped rim barrel, 5 tapered concave spokes,
 * machined outer lip, brake rotor, hub cap & subtle caliper (100% shared cached geos!).
 */
function makeWheel(sizeKey, isRight = true) {
  const c = ensureCache();
  const g = new THREE.Group();
  const tireGeo = sizeKey === 'heavy' ? c.geo.tireHeavy : (sizeKey === 'suv' ? c.geo.tireSuv : c.geo.tireSmall);
  const barGeo  = sizeKey === 'heavy' ? c.geo.barrelHeavy : (sizeKey === 'suv' ? c.geo.barrelSuv : c.geo.barrelSmall);
  const lipGeo  = sizeKey === 'heavy' ? c.geo.lipRingHeavy : (sizeKey === 'suv' ? c.geo.lipRingSuv : c.geo.lipRingSmall);
  const spGeo   = sizeKey === 'heavy' ? c.geo.spokeHeavy : (sizeKey === 'suv' ? c.geo.spokeSuv : c.geo.spokeSmall);
  const rotGeo  = sizeKey === 'heavy' ? c.geo.rotorHeavy : (sizeKey === 'suv' ? c.geo.rotorSuv : c.geo.rotorSmall);
  const hw      = sizeKey === 'heavy' ? 0.16 : (sizeKey === 'suv' ? 0.14 : 0.12);
  const sx      = isRight ? 1 : -1;

  g.add(new THREE.Mesh(tireGeo, c.mat.tire), new THREE.Mesh(barGeo, c.mat.barrel));

  const lip = new THREE.Mesh(lipGeo, c.mat.rim);
  lip.position.x = sx * (hw * 0.85);
  const rotor = new THREE.Mesh(rotGeo, c.mat.rotor);
  rotor.position.x = sx * (hw * 0.12);
  const hub = new THREE.Mesh(c.geo.hubCap, c.mat.rim);
  hub.position.x = sx * (hw * 0.25);
  g.add(lip, rotor, hub);

  for (let i = 0; i < 5; i++) {
    const sp = new THREE.Mesh(spGeo, c.mat.rim);
    sp.position.x = sx * (hw * 0.48);
    sp.rotation.order = 'XYZ';
    sp.rotation.x = (i * Math.PI * 2) / 5;
    sp.rotation.z = sx * -0.14;
    g.add(sp);
  }
  return g;
}

function addShadow(group, w, l) {
  const c = ensureCache();
  const outer = new THREE.Mesh(c.geo.shadowPlane, c.mat.shadow);
  outer.scale.set(w + 1.05, l + 1.15, 1);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = 0.022;
  outer.userData.isFakeShadow = true;

  const core = new THREE.Mesh(c.geo.shadowPlane, c.mat.shadowCore);
  core.scale.set(w + 0.24, l + 0.28, 1);
  core.rotation.x = -Math.PI / 2;
  core.position.y = 0.026;
  core.userData.isFakeShadow = true;
  group.add(outer, core);
}

function addTeardropMirrors(group, w, y, z, bodyMat) {
  const c = ensureCache();
  for (const side of [-1, 1]) {
    const stalk = new THREE.Mesh(c.geo.mirrorStalk, c.mat.darkFrame);
    stalk.position.set(side * (w * 0.46), y - 0.02, z);
    stalk.rotation.z = side * 0.24;
    const cap = new THREE.Mesh(c.geo.mirrorPod, bodyMat);
    cap.position.set(side * (w * 0.52), y + 0.015, z + 0.01);
    cap.rotation.y = side * -0.14;
    group.add(stalk, cap);
  }
}

function addTrafficLights(group, w, halfL, yRear, yFront, showPlate = true, angleFront = false) {
  const c = ensureCache();
  for (const side of [-1, 1]) {
    const tlFrame = new THREE.Mesh(c.geo.tailBox, c.mat.darkFrame);
    tlFrame.position.set(side * (w * 0.34), yRear, halfL + 0.004);
    const tl = new THREE.Mesh(c.geo.tailGlowBar, c.mat.tail);
    tl.position.set(side * (w * 0.34), yRear, halfL + 0.018);
    group.add(tlFrame, tl);

    const hl = new THREE.Group();
    hl.position.set(side * (w * 0.34), yFront, -halfL - 0.006);
    const hlHousing = new THREE.Mesh(c.geo.headBox, c.mat.darkFrame);
    const lensOut = new THREE.Mesh(c.geo.headLens, c.mat.head);
    lensOut.position.set(side * 0.068, 0.004, -0.020);
    const lensIn = new THREE.Mesh(c.geo.headLens, c.mat.head);
    lensIn.scale.setScalar(0.84);
    lensIn.position.set(side * -0.052, 0.004, -0.020);
    const drl = new THREE.Mesh(c.geo.drlStrip, c.mat.head);
    drl.position.set(0, -0.024, -0.022);
    hl.add(hlHousing, lensOut, lensIn, drl);
    if (angleFront) {
      hl.rotation.y = side * -0.20;
      hl.rotation.x = -0.18;
    }
    group.add(hl);

    const rg = new THREE.Sprite(c.mat.redSprite);
    rg.position.set(side * (w * 0.34), yRear, halfL + 0.12);
    rg.scale.set(0.56, 0.30, 1);
    group.add(rg);

    const wg = new THREE.Sprite(c.mat.whiteSprite);
    wg.position.set(side * (w * 0.34), yFront, -halfL - 0.12);
    wg.scale.set(0.60, 0.34, 1);
    group.add(wg);
  }
  if (showPlate) {
    const plR = new THREE.Mesh(c.geo.plateBox, c.mat.plate);
    plR.position.set(0, yRear - 0.15, halfL + 0.02);
    group.add(plR);
  }
}

function addPassengerCarShell(group, wheels, type, spec, bodyGeo, canopyGeo, roofGeo, lipGeo, wellGeo) {
  const c = ensureCache();
  const { L, W, H, frontZ, rearZ, wheelR, wheelW } = spec;
  const isSuv = type === 'suv';
  const isHatch = type === 'hatch';
  const isSports = type === 'sports';
  const bodyMat = c.sedanMats[Math.floor(Math.random() * c.sedanMats.length)];

  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Curved wrap-around glass canopy + curved painted roof shell + slim B-pillars!
  const canopy = new THREE.Mesh(canopyGeo, c.mat.glass);
  const roof = new THREE.Mesh(roofGeo, isSports ? c.mat.darkFrame : bodyMat);
  roof.castShadow = true;
  group.add(canopy, roof);

  // Open-ended inner wheel-well liners + painted (or matte-black SUV cladding) fender-arch lips + flush wheels!
  const lipMat = isSuv ? c.mat.darkFrame : bodyMat;
  const trackX = W * 0.5 - wheelW * 0.5 - 0.02;
  const wheelSize = isSuv ? 'suv' : 'small';

  for (const [side, wz] of [[-1, frontZ], [1, frontZ], [-1, rearZ], [1, rearZ]]) {
    const well = new THREE.Mesh(wellGeo, c.mat.wellMat);
    well.position.set(side * (trackX - 0.02), wheelR, wz);
    const lip = new THREE.Mesh(lipGeo, lipMat);
    lip.position.set(side * (W * 0.5 - 0.015), wheelR, wz);
    group.add(well, lip);

    const wh = makeWheel(wheelSize, side > 0);
    wh.position.set(side * trackX, wheelR, wz);
    group.add(wh);
    wheels.push(wh);
  }

  // Side skirts + bumpers + recessed front grille + dual exhaust tips
  const skirtMat = c.mat.darkFrame;
  for (const side of [-1, 1]) {
    const sk = new THREE.Mesh(new THREE.BoxGeometry(0.10, isSuv ? 0.11 : 0.06, L * 0.44), skirtMat);
    sk.position.set(side * (W * 0.5 - 0.06), isSuv ? 0.30 : 0.22, 0.02);
    group.add(sk);
  }

  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * (isSuv ? 0.58 : 0.52), isSuv ? 0.24 : 0.14, 0.10), c.mat.darkFrame);
  grille.position.set(0, isSuv ? 0.64 : (isSports ? 0.29 : 0.39), -L * 0.5 - 0.005);
  const gBar = new THREE.Mesh(new THREE.BoxGeometry(W * (isSuv ? 0.54 : 0.50), 0.028, 0.12), c.mat.chromeRail);
  gBar.position.set(0, isSuv ? 0.68 : (isSports ? 0.31 : 0.41), -L * 0.5 - 0.012);
  group.add(grille, gBar);

  const rearDiff = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, isSuv ? 0.16 : 0.13, 0.14), isSuv ? c.mat.chromeRail : c.mat.darkFrame);
  rearDiff.position.set(0, isSuv ? 0.38 : 0.28, L * 0.5 - 0.04);
  group.add(rearDiff);

  for (const ex of [-0.36, 0.36]) {
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.18, 10).rotateX(Math.PI / 2), c.mat.chromeRail);
    tip.position.set(ex, isSuv ? 0.36 : 0.27, L * 0.5 + 0.01);
    group.add(tip);
  }

  // Distinct per-type details
  if (isSuv) {
    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, L * 0.46), c.mat.chromeRail);
      rail.position.set(side * 0.60, H + 0.025, 0.44);
      group.add(rail);
    }
    for (const cz of [-0.22, 0.90]) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.04, 0.07), c.mat.darkFrame);
      cross.position.set(0, H + 0.04, cz);
      group.add(cross);
    }
    // Tall bold lower grille bar
    const gBar2 = new THREE.Mesh(new THREE.BoxGeometry(W * 0.52, 0.024, 0.12), c.mat.chromeRail);
    gBar2.position.set(0, 0.60, -L * 0.5 - 0.012);
    group.add(gBar2);
  } else if (isHatch) {
    // Integrated roof hatch spoiler + shark-fin antenna
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.05, 0.20), bodyMat);
    spoiler.position.set(0, H - 0.02, L * 0.34);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.07, 0.15), c.mat.darkFrame);
    fin.position.set(0, H + 0.025, 0.56);
    group.add(spoiler, fin);
  } else if (isSports) {
    // Extruded-style front splitter + rear aero wing on twin pylons + full-width smoked tail bar
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(W * 0.94, 0.045, 0.24), c.mat.darkFrame);
    splitter.position.set(0, 0.20, -L * 0.5 + 0.02);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(W * 0.90, 0.042, 0.26), c.mat.darkFrame);
    wing.position.set(0, 0.96, L * 0.41);
    wing.rotation.x = 0.12;
    for (const sx of [-0.50, 0.50]) {
      const py = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.22, 0.12), c.mat.darkFrame);
      py.position.set(sx, 0.85, L * 0.41);
      group.add(py);
    }
    const bar = new THREE.Mesh(c.geo.centerTailSports, c.mat.tail);
    bar.position.set(0, 0.56, L * 0.5 + 0.016);
    group.add(splitter, wing, bar);
  } else {
    // Sedan trunk lip spoiler + shark-fin + sleek rounded tail accent bar
    const lip = new THREE.Mesh(new THREE.BoxGeometry(W * 0.72, 0.045, 0.14), bodyMat);
    lip.position.set(0, 0.82, L * 0.44);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.07, 0.15), c.mat.darkFrame);
    fin.position.set(0, H + 0.025, 0.46);
    const tBar = new THREE.Mesh(c.geo.centerTailSedan, c.mat.tail);
    tBar.position.set(0, 0.62, L * 0.5 + 0.016);
    group.add(lip, fin, tBar);
  }

  addTeardropMirrors(group, W, isSuv ? 1.12 : (isSports ? 0.78 : 0.90), isSports ? -0.58 : -0.54, bodyMat);
  addTrafficLights(group, W, L * 0.5, isSuv ? 0.86 : (isSports ? 0.56 : 0.62), isSuv ? 0.78 : (isSports ? 0.46 : 0.56), true, true);
  addShadow(group, W, L);
  return { group, wheels, type, halfW: W * 0.5, halfL: L * 0.5, height: H };
}

export function buildTrafficVehicle(type = 'sedan') {
  const c = ensureCache();
  const group = new THREE.Group();
  const wheels = [];

  if (type === 'sedan') {
    return addPassengerCarShell(group, wheels, 'sedan', VEHICLE_SPECS.sedan, c.geo.sedanBody, c.geo.sedanCanopy, c.geo.sedanRoof, c.geo.lipSmall, c.geo.wellSmall);
  }
  if (type === 'hatch') {
    return addPassengerCarShell(group, wheels, 'hatch', VEHICLE_SPECS.hatch, c.geo.hatchBody, c.geo.hatchCanopy, c.geo.hatchRoof, c.geo.lipHatch, c.geo.wellSmall);
  }
  if (type === 'suv') {
    return addPassengerCarShell(group, wheels, 'suv', VEHICLE_SPECS.suv, c.geo.suvBody, c.geo.suvCanopy, c.geo.suvRoof, c.geo.lipSuv, c.geo.wellSuv);
  }
  if (type === 'sports') {
    return addPassengerCarShell(group, wheels, 'sports', VEHICLE_SPECS.sports, c.geo.sportsBody, c.geo.sportsCanopy, c.geo.sportsRoof, c.geo.lipSports, c.geo.wellSmall);
  }

  if (type === 'truck') {
    const w = 2.42;
    const l = 7.4;
    const boxMat = c.truckMats[Math.floor(Math.random() * c.truckMats.length)];

    const box = new THREE.Mesh(new THREE.BoxGeometry(w, 2.38, 5.24), boxMat);
    box.position.set(0, 1.90, 0.94);
    box.castShadow = true;
    box.receiveShadow = true;
    group.add(box);

    // Metallic corner rails, amber markers, chrome underrun bars, fuel tanks & rear mudflaps
    for (const side of [-1, 1]) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 5.06), c.mat.amber);
      st.position.set(side * (w * 0.5 + 0.01), 0.92, 0.94);
      const underrun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 3.0), c.mat.chromeRail);
      underrun.position.set(side * (w * 0.44), 0.56, 0.15);
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.25, 10).rotateX(Math.PI / 2), c.mat.chromeRail);
      tank.position.set(side * 0.98, 0.62, -1.35);
      const flap = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.05), c.mat.darkFrame);
      flap.position.set(side * 0.98, 0.42, 3.22);
      group.add(st, underrun, tank, flap);
    }
    const rearDoorSeam = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.28, 0.06), c.mat.darkFrame);
    rearDoorSeam.position.set(0, 1.90, 3.57);
    const rearBar = new THREE.Mesh(new THREE.BoxGeometry(w - 0.16, 0.18, 0.14), c.mat.chromeRail);
    rearBar.position.set(0, 0.52, 3.60);
    group.add(rearDoorSeam, rearBar);

    // Sculpted beveled aero truck cab + roof wind fairing + bumper
    const cab = new THREE.Mesh(c.geo.truckCab, c.mat.truckCab);
    cab.position.set(0, 0, -2.68);
    cab.castShadow = true;
    cab.receiveShadow = true;
    const fairing = new THREE.Mesh(new THREE.BoxGeometry(w - 0.26, 0.62, 1.22), c.mat.truckCab);
    fairing.position.set(0, 2.52, -2.22);
    fairing.rotation.x = 0.46;
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(w - 0.04, 0.34, 0.24), c.mat.darkFrame);
    bumper.position.set(0, 0.58, -3.68);
    group.add(cab, fairing, bumper);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(w - 0.28, 0.62, 0.08), c.mat.glass);
    windshield.position.set(0, 1.72, -3.72);
    windshield.rotation.x = -0.22;
    const cabSideGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, 0.56, 1.12), c.mat.glass);
    cabSideGlass.position.set(0, 1.72, -2.84);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.44, 0.10), c.mat.chromeRail);
    grille.position.set(0, 0.96, -3.74);
    group.add(windshield, cabSideGlass, grille);

    for (const mx of [-0.65, 0, 0.65]) {
      const mk = new THREE.Mesh(c.geo.markerBulb, c.mat.amber);
      mk.position.set(mx, 2.26, -3.56);
      group.add(mk);
    }

    addTeardropMirrors(group, w, 1.68, -3.32, c.mat.darkFrame);

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(w - 0.45, 0.35, l - 0.4), c.mat.darkFrame);
    chassis.position.y = 0.55;
    group.add(chassis);

    for (const [wx, wz] of [[-1.12, -2.55], [1.12, -2.55], [-1.12, 1.35], [1.12, 1.35], [-1.12, 2.55], [1.12, 2.55]]) {
      const wh = makeWheel('heavy', wx > 0);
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

    const skirt = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.38, l + 0.04), c.mat.darkFrame);
    skirt.position.y = 0.56;
    const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.32, 0.24), c.mat.darkFrame);
    frontBumper.position.set(0, 0.56, -l * 0.5 - 0.01);
    const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.32, 0.24), c.mat.darkFrame);
    rearBumper.position.set(0, 0.56, l * 0.5 + 0.01);
    group.add(skirt, frontBumper, rearBumper);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(w + 0.06, 0.20, l - 0.24), c.mat.busStripe);
    stripe.position.y = 1.24;
    group.add(stripe);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.96, l - 0.34), c.mat.glass);
    winBand.position.y = 1.98;
    group.add(winBand);
    for (let pz = -3.4; pz <= 3.4; pz += 1.7) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, 0.98, 0.11), c.mat.darkFrame);
      p.position.set(0, 1.98, pz);
      group.add(p);
    }

    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.18, 1.08, 0.09), c.mat.glass);
    frontGlass.position.set(0, 1.96, -l * 0.5 - 0.02);
    const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(w - 0.32, 0.68, 0.08), c.mat.glass);
    rearGlass.position.set(0, 2.08, l * 0.5 + 0.01);
    group.add(frontGlass, rearGlass);

    const beltTrim = new THREE.Mesh(new THREE.BoxGeometry(w + 0.07, 0.07, l - 0.28), c.mat.chromeRail);
    beltTrim.position.y = 1.48;
    const rearLouver = new THREE.Mesh(new THREE.BoxGeometry(w * 0.66, 0.56, 0.07), c.mat.darkFrame);
    rearLouver.position.set(0, 0.98, l * 0.5 + 0.02);
    group.add(beltTrim, rearLouver);

    for (const pz of [-2.1, 1.85]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.24, 1.9), c.mat.busPod);
      pod.position.set(0, 3.10, pz);
      const podVent = new THREE.Mesh(new THREE.BoxGeometry(1.20, 0.06, 1.35), c.mat.darkFrame);
      podVent.position.set(0, 3.21, pz);
      group.add(pod, podVent);
    }

    const signFrame = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.32, 0.10), c.mat.darkFrame);
    signFrame.position.set(0, 2.66, -l * 0.5 - 0.02);
    const sign = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.19, 0.08), c.mat.amber);
    sign.position.set(0, 2.66, -l * 0.5 - 0.05);
    group.add(signFrame, sign);

    addTeardropMirrors(group, w + 0.04, 1.78, -l * 0.5 + 0.12, c.mat.darkFrame);

    for (const [wx, wz] of [[-1.18, -2.95], [1.18, -2.95], [-1.18, 2.65], [1.18, 2.65]]) {
      const wh = makeWheel('heavy', wx > 0);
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

    const wheelGeo = new THREE.TorusGeometry(0.28, 0.085, 8, 18);
    wheelGeo.rotateY(Math.PI / 2);
    const discGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.04, 14);
    discGeo.rotateZ(Math.PI / 2);
    for (const wz of [-0.72, 0.72]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(0, 0.36, wz);
      wGroup.add(new THREE.Mesh(wheelGeo, c.mat.tire), new THREE.Mesh(discGeo, c.mat.rim));
      group.add(wGroup);
      wheels.push(wGroup);
    }

    const engine = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.20, 0.62, 10).rotateX(Math.PI / 2), c.mat.darkFrame);
    engine.position.set(0, 0.50, 0.02);
    // Sculpted curved teardrop tank & front fairing cowl
    const tank = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), bikeMat);
    tank.scale.set(0.86, 0.66, 1.55);
    tank.position.set(0, 0.86, -0.18);
    const fairing = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), bikeMat);
    fairing.scale.set(0.92, 0.82, 1.38);
    fairing.position.set(0, 0.83, -0.60);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.22, 0.04), c.mat.glass);
    screen.position.set(0, 1.04, -0.68);
    screen.rotation.x = -0.65;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.08, 0.54), c.mat.darkFrame);
    seat.position.set(0, 0.78, 0.32);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.56, 8).rotateX(Math.PI / 2), bikeMat);
    tail.position.set(0, 0.85, 0.72);
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.028, 0.66, 8), c.mat.chromeRail);
    fork.position.set(0.08, 0.66, -0.62);
    fork.rotation.x = -0.28;
    const forkL = fork.clone();
    forkL.position.x = -0.08;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.68, 8).rotateZ(Math.PI / 2), c.mat.darkFrame);
    bar.position.set(0, 0.96, -0.50);
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.74, 10).rotateX(Math.PI / 2), c.mat.chromeRail);
    exhaust.position.set(0.20, 0.42, 0.46);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), c.mat.head);
    hl.scale.set(1.22, 0.68, 0.56);
    hl.position.set(0, 0.84, -0.88);
    const tl = new THREE.Mesh(c.geo.motoTail, c.mat.tail);
    tl.position.set(0, 0.88, 0.92);
    group.add(engine, tank, fairing, screen, seat, tail, fork, forkL, bar, exhaust, hl, tl);

    // Sculpted helmeted motorcycle rider leaning forward with natural elbows & bent knees
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.148, 0.54, 12), jacketMat);
    torso.scale.set(1.16, 1.0, 0.72);
    torso.position.set(0, 1.12, 0.12);
    torso.rotation.x = -0.46;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.10, 8), c.mat.darkFrame);
    neck.position.set(0, 1.35, -0.02);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.165, 14, 12), helmetMat);
    helmet.scale.set(0.96, 1.02, 1.12);
    helmet.position.set(0, 1.48, -0.06);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 8, -0.78, 1.56, 1.0, 0.72), c.mat.glass);
    visor.position.set(0, 1.47, -0.09);
    const shGeo = new THREE.SphereGeometry(0.078, 10, 8);
    const gloveGeo = new THREE.SphereGeometry(0.044, 8, 6);
    for (const sx of [-1, 1]) {
      const sh = new THREE.Mesh(shGeo, jacketMat);
      sh.position.set(sx * 0.21, 1.29, 0.01);
      const uArm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.30, 8), jacketMat);
      uArm.position.set(sx * 0.24, 1.16, -0.10);
      uArm.rotation.set(0.76, 0, sx * 0.12);
      const fArm = new THREE.Mesh(new THREE.CylinderGeometry(0.040, 0.036, 0.28, 8), jacketMat);
      fArm.position.set(sx * 0.27, 1.02, -0.34);
      fArm.rotation.set(1.18, 0, sx * -0.14);
      const glove = new THREE.Mesh(gloveGeo, c.mat.darkFrame);
      glove.position.set(sx * 0.29, 0.96, -0.49);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.058, 0.36, 8), pantsMat);
      thigh.position.set(sx * 0.19, 0.74, 0.08);
      thigh.rotation.x = 0.85;
      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.048, 0.34, 8), pantsMat);
      shin.position.set(sx * 0.19, 0.50, 0.12);
      shin.rotation.x = -0.38;
      const boot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 8, 6), c.mat.darkFrame);
      boot.scale.set(0.9, 0.65, 1.65);
      boot.position.set(sx * 0.19, 0.36, 0.20);
      group.add(sh, uArm, fArm, glove, thigh, shin, boot);
    }
    group.add(torso, neck, helmet, visor);

    const rg = new THREE.Sprite(c.mat.redSprite);
    rg.position.set(0, 0.88, 0.98);
    rg.scale.set(0.42, 0.26, 1);
    const wg = new THREE.Sprite(c.mat.whiteSprite);
    wg.position.set(0, 0.84, -0.96);
    wg.scale.set(0.50, 0.32, 1);
    group.add(rg, wg);

    addShadow(group, 0.95, 2.0);
    return { group, wheels, type, halfW: 0.48, halfL: 1.02, height: 1.66 };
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
