import * as THREE from 'three';
import {
  createContactShadowTexture,
  createGlowTexture,
  createCarbonTexture,
  createBrakeRotorTexture,
  createHeadlightBeamTexture,
  createTaillightPoolTexture
} from './textures.js';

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
let sharedWheelWellMat = null;

function createLatheTireGeometry(radius, width) {
  const hw = width * 0.5;
  const rInner = radius * 0.65;
  const rShoulder = radius * 0.94;
  // Curved sidewall profile with realistic rounded tire shoulders & flat tread patch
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

  if (!sharedCarbonMat) {
    sharedCarbonMat = new THREE.MeshStandardMaterial({
      map: sharedCarbonTex,
      color: 0xffffff,
      metalness: 0.45,
      roughness: 0.30,
      envMapIntensity: 1.4
    });
  }
  if (!sharedTireMat) {
    sharedTireMat = new THREE.MeshStandardMaterial({
      color: 0x16191f,
      roughness: 0.86,
      metalness: 0.06
    });
  }
  if (!sharedTireGeo) sharedTireGeo = createLatheTireGeometry(0.36, 0.28);
  if (!sharedTireGeoRear) sharedTireGeoRear = createLatheTireGeometry(0.38, 0.34);
  if (!sharedRotorMat) {
    sharedRotorMat = new THREE.MeshStandardMaterial({
      map: sharedRotorTex,
      metalness: 0.90,
      roughness: 0.24
    });
  }
  if (!sharedPipeMat) {
    sharedPipeMat = new THREE.MeshStandardMaterial({ color: 0xc8d2df, metalness: 0.96, roughness: 0.14 });
  }
  if (!sharedHeatRingMat) {
    sharedHeatRingMat = new THREE.MeshStandardMaterial({ color: 0x4b74ff, emissive: 0x1e38aa, emissiveIntensity: 0.4, metalness: 0.9, roughness: 0.2 });
  }
  if (!sharedGlassMat) {
    sharedGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b1524,
      metalness: 0.94,
      roughness: 0.03,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      envMapIntensity: 2.35
    });
  }
  if (!sharedHeadMat) {
    sharedHeadMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff });
  }
  if (!sharedWheelWellMat) {
    sharedWheelWellMat = new THREE.MeshStandardMaterial({ color: 0x0c0e13, roughness: 0.95 });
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

  // Longitudinal stations u = 0 (nose -halfL) .. 1 (tail +halfL)
  const Nz = 26;
  // Cross-section ring points around the body perimeter (18 vertices per station, counter-clockwise looking from front)
  const profilePts = 18;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = -halfL + u * L;

    // Planform nose & tail taper
    const noseTaper = smooth(0.0, 0.14, u);
    const tailTaper = 1.0 - 0.16 * smooth(0.88, 1.0, u);
    const baseWidth = halfW * (0.64 + 0.36 * noseTaper) * tailTaper;

    // Muscular wheel arch flares centered over front (u≈0.20) and rear (u≈0.79) axles
    const fArch = Math.exp(-Math.pow((u - 0.21) / 0.095, 2));
    const rArch = Math.exp(-Math.pow((u - 0.79) / 0.105, 2));
    const waistPinch = Math.exp(-Math.pow((u - 0.50) / 0.16, 2)) * (isHyper ? 0.09 : 0.045);
    const flare = (isHyper ? 0.13 : 0.085) * (fArch * 0.8 + rArch * 1.15) - waistPinch;
    const stationHW = baseWidth + flare;

    // Underbody ground clearance height (raised slightly at nose splitter & rear diffuser)
    const yBot = 0.20 + 0.06 * (1.0 - smooth(0.0, 0.10, u)) + 0.10 * smooth(0.86, 1.0, u);

    // Beltline / shoulder crease height (flows smoothly over front & rear haunches!)
    let yBelt = 0.44 + 0.28 * smooth(0.02, 0.26, u);
    yBelt += 0.09 * fArch + 0.13 * rArch;
    if (isMuscle) yBelt = 0.48 + 0.28 * smooth(0.0, 0.18, u) + 0.08 * rArch;
    else if (isHyper) yBelt = 0.36 + 0.32 * smooth(0.0, 0.28, u) + 0.11 * fArch + 0.14 * rArch;
    yBelt = Math.min(H * 0.78, yBelt);

    // Centerline hood / roof / rear deck profile (lower body stops under cabin)
    let yDeck;
    if (isMuscle) {
      yDeck = 0.46 + 0.30 * smooth(0.0, 0.18, u) + 0.08 * smooth(0.35, 0.85, u);
    } else if (isHyper) {
      yDeck = 0.34 + 0.30 * smooth(0.0, 0.22, u) + 0.16 * smooth(0.45, 0.82, u) - 0.10 * smooth(0.88, 1.0, u);
    } else {
      yDeck = 0.42 + 0.30 * smooth(0.0, 0.24, u) + 0.12 * smooth(0.45, 0.84, u) - 0.08 * smooth(0.90, 1.0, u);
    }
    // Slight sculptural power-bulge ridge along hood center
    const hoodBulge = (u > 0.08 && u < 0.36) ? Math.sin(((u - 0.08) / 0.28) * Math.PI) * 0.045 : 0;

    // Cross-section curve (right bottom -> right rocker -> right flare -> right shoulder -> top deck -> left shoulder -> left flare -> left rocker -> left bottom)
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

  // Cap front nose (-Z outward) & rear tail (+Z outward) cleanly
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
 * Generates a sleek curved fastback glass greenhouse lofted to sit seamlessly over the body!
 */
function buildCanopyGeometry(carDef) {
  const L = carDef.length;
  const W = carDef.width;
  const H = carDef.height;
  const halfL = L * 0.5;
  const style = carDef.bodyStyle;
  const isMuscle = style === 'muscle';
  const isHyper = style === 'hyper' || style === 'prototype';

  const zFront = isMuscle ? -halfL * 0.30 : (isHyper ? -halfL * 0.52 : -halfL * 0.44);
  const zBack = isMuscle ? halfL * 0.62 : (isHyper ? halfL * 0.68 : halfL * 0.64);
  const yBaseFront = isHyper ? 0.62 : 0.68;
  const yBaseBack = isHyper ? 0.72 : 0.76;

  const Nz = 12;
  const Nr = 9; // left base -> curved glass -> roof crown -> right base
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iz = 0; iz <= Nz; iz++) {
    const u = iz / Nz;
    const z = zFront + u * (zBack - zFront);

    // Smooth teardrop canopy silhouette
    const yBase = yBaseFront + u * (yBaseBack - yBaseFront);
    const dome = Math.sin(Math.pow(u, isMuscle ? 0.9 : 0.72) * Math.PI);
    const yPeak = yBase + dome * (H - yBase + 0.06);
    const wBase = (W * 0.42) * (0.86 + 0.14 * Math.sin(u * Math.PI));
    const wTop = wBase * (0.64 + 0.14 * Math.sin(u * Math.PI));

    for (let ir = 0; ir <= Nr; ir++) {
      const v = ir / Nr;
      const t = v * 2 - 1; // -1 .. +1
      const sign = Math.sign(t);
      const absT = Math.abs(t);
      const x = sign * (wTop * absT + (wBase - wTop) * Math.pow(absT, 2.6));
      const y = yBase + (yPeak - yBase) * Math.cos(absT * Math.PI * 0.49);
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

function buildWheel(isRear = false, caliperColor = 0xff2b3d, rimColor = 0xe6edf5) {
  const radius = isRear ? 0.38 : 0.36;
  const width = isRear ? 0.34 : 0.28;
  const wheelPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  wheelPivot.add(spinGroup);

  // Curved LatheGeometry rubber tire with rounded sidewalls!
  const tire = new THREE.Mesh(isRear ? sharedTireGeoRear : sharedTireGeo, sharedTireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Deep-dish polished alloy outer lip ring
  const lipGeo = new THREE.TorusGeometry(radius * 0.68, 0.024, 8, 22);
  lipGeo.rotateY(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.14,
    metalness: 0.96,
    envMapIntensity: 1.9
  });
  for (const sx of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, rimMat);
    lip.position.x = sx * (width * 0.44);
    spinGroup.add(lip);
  }

  // Recessed inner alloy barrel (sits BEHIND the spokes & brake rotor!)
  const barrelGeo = new THREE.CylinderGeometry(radius * 0.65, radius * 0.65, width * 0.46, 18);
  barrelGeo.rotateZ(Math.PI / 2);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x202733, roughness: 0.38, metalness: 0.78 });
  spinGroup.add(new THREE.Mesh(barrelGeo, barrelMat));

  // Cross-drilled brake disc rotor clearly visible through spokes
  const rotorGeo = new THREE.CylinderGeometry(radius * 0.50, radius * 0.50, width * 0.62, 16);
  rotorGeo.rotateZ(Math.PI / 2);
  spinGroup.add(new THREE.Mesh(rotorGeo, sharedRotorMat));

  // 5 Y-split concave alloy twin spokes positioned crisply flush with outer rim lip
  const spokeGeo = new THREE.BoxGeometry(0.042, radius * 0.068, radius * 0.62);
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

  // Anodized center-lock hub cap
  const hubGeo = new THREE.CylinderGeometry(radius * 0.16, radius * 0.16, width * 0.88, 12);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMat = new THREE.MeshStandardMaterial({ color: caliperColor, metalness: 0.78, roughness: 0.22 });
  spinGroup.add(new THREE.Mesh(hubGeo, hubMat));

  // Non-rotating sport floating brake caliper tucked cleanly behind Y-spokes
  const calGeo = new THREE.BoxGeometry(width * 0.34, radius * 0.26, radius * 0.20);
  const calMat = new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.24, metalness: 0.42 });
  const caliper = new THREE.Mesh(calGeo, calMat);
  caliper.position.set(0, 0.04, -radius * 0.36);
  wheelPivot.add(caliper);

  return { pivot: wheelPivot, spin: spinGroup };
}

/**
 * Builds a premium, sculpted, multi-station lofted sports car with curved fenders,
 * tumblehome sides, rounded torus tires, deep-dish Y-spoke wheels, carbon weave aero,
 * crisp LED lights, titanium exhausts, contact AO, and zero-SpotLight light pools.
 * Forward = -Z.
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

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: paintDef.hex,
    metalness: paintDef.metalness,
    roughness: paintDef.roughness,
    clearcoat: 1.0,
    clearcoatRoughness: 0.035,
    envMapIntensity: 2.15
  });

  const carbonMat = sharedCarbonMat;
  const glassMat = sharedGlassMat;

  const accentMat = new THREE.MeshStandardMaterial({
    color: carDef.accentHex,
    emissive: carDef.accentHex,
    emissiveIntensity: 0.9,
    roughness: 0.18,
    metalness: 0.55
  });

  // 1) Sculpted lofted main body shell (smooth curves & flared haunches!)
  const bodyGeo = buildSculptedBodyGeometry(carDef);
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  chassis.add(mainBody);

  // Tuck wheel-well shadow liner tightly inside fenders (zero hood poke-through!)
  const wellGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.30, 12, 1, false, 0, Math.PI);
  wellGeo.rotateZ(Math.PI / 2);
  const frontZ = -halfL + 0.90;
  const rearZ = halfL - 0.92;
  const trackX = halfW + 0.04; // flush wide stance: clears body flank completely so rims/spokes shine!
  for (const [wx, wz] of [[-trackX + 0.08, frontZ], [trackX - 0.08, frontZ], [-trackX + 0.08, rearZ], [trackX - 0.08, rearZ]]) {
    const well = new THREE.Mesh(wellGeo, sharedWheelWellMat);
    well.position.set(wx, 0.33, wz);
    chassis.add(well);
  }

  // 2) Sculpted curved fastback glass greenhouse (seamless dome without flat cap!)
  const canopyGeo = buildCanopyGeometry(carDef);
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.castShadow = true;
  chassis.add(canopy);

  // 3) Carbon-fiber lower aero skirts, accent blades & sleek recessed side air scoop
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(width + 0.06, 0.08, length * 0.54), carbonMat);
  skirt.position.set(0, 0.20, 0.04);
  chassis.add(skirt);

  for (const side of [-1, 1]) {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, length * 0.52), accentMat);
    trim.position.set(side * (halfW + 0.025), 0.18, 0.04);
    chassis.add(trim);

    // Sculpted teardrop side mirrors on slender stalks
    const stalk = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.035, 0.05), carbonMat);
    stalk.position.set(side * (halfW * 0.88), height * 0.65, -halfL * 0.24);
    const housing = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), paintMat);
    housing.scale.set(1.3, 0.62, 1.0);
    housing.position.set(side * (halfW + 0.04), height * 0.68, -halfL * 0.23);
    chassis.add(stalk, housing);
  }

  // 4) Aggressive front splitter, side canards & wide carbon intake grille
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width * 0.94, 0.05, 0.46), carbonMat);
  splitter.position.set(0, 0.18, -halfL + 0.16);
  chassis.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.56, 0.16, 0.14), sharedWheelWellMat);
  grille.position.set(0, 0.30, -halfL + 0.12);
  chassis.add(grille);

  for (const side of [-1, 1]) {
    const canard = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.26), carbonMat);
    canard.position.set(side * (halfW * 0.84), 0.30, -halfL + 0.22);
    canard.rotation.z = side * 0.35;
    chassis.add(canard);
  }

  // Rear multi-fin carbon diffuser
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.84, 0.22, 0.28), carbonMat);
  diffuser.position.set(0, 0.28, halfL - 0.12);
  chassis.add(diffuser);
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.22, 0.30), carbonMat);
    fin.position.set(f * 0.24, 0.26, halfL - 0.06);
    chassis.add(fin);
  }

  // 5) Swan-neck aero rear wing with curved airfoil endplates
  if (carDef.bodyStyle !== 'muscle') {
    const wingW = carDef.bodyStyle === 'coupe' ? width * 0.86 : width * 1.04;
    const wingH = (carDef.bodyStyle === 'track' || carDef.bodyStyle === 'prototype') ? height * 0.98 : height * 0.80;
    const wingChord = carDef.bodyStyle === 'coupe' ? 0.22 : 0.34;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.048, wingChord), carbonMat);
    blade.position.set(0, wingH, halfL - 0.20);
    blade.rotation.x = 0.12;
    blade.castShadow = true;
    chassis.add(blade);

    const endMat = carDef.bodyStyle === 'coupe' ? paintMat : accentMat;
    for (const side of [-1, 1]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.20, wingChord + 0.10), endMat);
      endPlate.position.set(side * wingW * 0.5, wingH - 0.02, halfL - 0.18);
      chassis.add(endPlate);

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.04, wingH - 0.60, 0.14), carbonMat);
      pylon.position.set(side * (width * 0.24), 0.60 + (wingH - 0.60) * 0.5, halfL - 0.26);
      chassis.add(pylon);
    }
  }

  if (carDef.bodyStyle === 'prototype') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.34, 1.15), paintMat);
    fin.position.set(0, height * 0.94, halfL * 0.42);
    chassis.add(fin);
  }

  // 6) Crisp sculpted LED DRL headlights
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.065, 0.10), sharedHeadMat);
    hl.position.set(side * (halfW * 0.58), 0.48, -halfL + 0.16);
    hl.rotation.y = side * 0.26;
    hl.rotation.x = -0.15;
    chassis.add(hl);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedWhiteGlowTex,
      color: 0xeef6ff,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    glow.position.set(side * (halfW * 0.58), 0.48, -halfL + 0.05);
    glow.scale.set(0.82, 0.48, 1);
    chassis.add(glow);
  }

  // 7) Full-width signature 3D LED taillight bar + dynamic brake flare
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff1c34,
    emissive: 0xff142c,
    emissiveIntensity: 2.0,
    roughness: 0.16
  });
  const brakeGlowSprites = [];
  const bar = new THREE.Mesh(new THREE.BoxGeometry(width * 0.80, 0.055, 0.08), tailMat);
  bar.position.set(0, 0.58, halfL - 0.04);
  chassis.add(bar);

  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.40, 0.10, 0.09), tailMat);
    tl.position.set(side * (halfW * 0.58), 0.58, halfL - 0.02);
    chassis.add(tl);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedRedGlowTex,
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    sprite.position.set(side * (halfW * 0.58), 0.58, halfL + 0.12);
    sprite.scale.set(0.88, 0.55, 1);
    chassis.add(sprite);
    brakeGlowSprites.push(sprite);
  }

  // 8) Titanium exhaust nozzles with heat-blued rings & layered nitro flames
  const exhaustOffsets = (carDef.bodyStyle === 'hyper' || carDef.bodyStyle === 'muscle' || carDef.bodyStyle === 'prototype')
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

  // 9) Wheels (curved torus tires, deep-dish Y-spoke alloy rims, perforated rotors)
  const caliperColor = carDef.accentHex === 0xffb300 ? 0xffb300 : 0xff2b3d;
  const frontLeft = buildWheel(false, caliperColor);
  frontLeft.pivot.position.set(-trackX, 0.36, frontZ);
  const frontRight = buildWheel(false, caliperColor);
  frontRight.pivot.position.set(trackX, 0.36, frontZ);
  const rearLeft = buildWheel(true, caliperColor);
  rearLeft.pivot.position.set(-trackX - 0.015, 0.38, rearZ);
  const rearRight = buildWheel(true, caliperColor);
  rearRight.pivot.position.set(trackX + 0.015, 0.38, rearZ);
  root.add(frontLeft.pivot, frontRight.pivot, rearLeft.pivot, rearRight.pivot);

  // 10) Reverse LED backup lights + shark-fin roof antenna
  const revMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff, emissive: 0xffffff, emissiveIntensity: 0.0, roughness: 0.2
  });
  for (const side of [-1, 1]) {
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.07), revMat);
    rl.position.set(side * 0.24, 0.44, halfL - 0.01);
    chassis.add(rl);
  }
  const antenna = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.10, 0.20), carbonMat);
  antenna.position.set(0, height - 0.02, 0.30);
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
    map: sharedCyanGlowTex, color: carDef.accentHex, transparent: true, opacity: 0.24, blending: THREE.AdditiveBlending, depthWrite: false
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
      underglowMat.opacity = isSunsetLights ? 0.26 : 0.08;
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
      underglowMat.opacity = active ? 0.58 : (isSunsetLights ? 0.26 : 0.08);
    }
  };
}
