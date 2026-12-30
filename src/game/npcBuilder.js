import * as THREE from 'three';

let sharedNpcCache = null;

const SKIN_TONES = [0xf2cbb0, 0xdca580, 0xb87d56, 0x825336];
const HAIR_COLORS = [0x1c1715, 0x3b2618, 0x704a2a, 0xb98a4a, 0x242830, 0x5c2b22];
const SHIRT_COLORS = [
  0xe8eef5, 0x1b6ca8, 0xd64545, 0x1e8e68, 0xf2a900,
  0x6a4c93, 0xff6b35, 0x2b3648, 0x00a6b4, 0xd9487a
];
const PANTS_COLORS = [0x1f2a3a, 0x2c3440, 0x4b5563, 0x3e4c5e, 0x5c4b3c, 0x181c24];
const SHOE_COLOR = 0x1a1d24;

function makeFaceTexture(skinHex) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  // Base transparent so feathered face patch blends seamlessly onto head sphere
  ctx.clearRect(0, 0, 128, 128);

  // Subtle translucent cheek contour blush
  for (const cx of [30, 98]) {
    const blush = ctx.createRadialGradient(cx, 74, 2, cx, 74, 20);
    blush.addColorStop(0, 'rgba(185,78,68,0.18)');
    blush.addColorStop(1, 'rgba(185,78,68,0)');
    ctx.fillStyle = blush;
    ctx.beginPath(); ctx.arc(cx, 74, 20, 0, Math.PI * 2); ctx.fill();
  }

  // Soft almond eyes with iris, pupil, specular catchlight
  for (const ex of [42, 86]) {
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.beginPath(); ctx.ellipse(ex, 47, 14, 6.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f5f8fb';
    ctx.beginPath(); ctx.ellipse(ex, 53, 11.5, 6.8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3d2f22';
    ctx.beginPath(); ctx.arc(ex, 53.5, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#12141a';
    ctx.beginPath(); ctx.arc(ex, 53.5, 2.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex - 1.8, 51.5, 1.6, 0, Math.PI * 2); ctx.fill();
  }

  // Natural tapered eyebrows
  ctx.strokeStyle = 'rgba(32,20,14,0.82)';
  ctx.lineWidth = 4.0;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(28, 41); ctx.quadraticCurveTo(42, 36, 55, 40); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(73, 40); ctx.quadraticCurveTo(86, 36, 100, 41); ctx.stroke();

  // Subtle nose bridge shadow
  const nose = ctx.createLinearGradient(60, 56, 68, 82);
  nose.addColorStop(0, 'rgba(70,34,18,0.02)');
  nose.addColorStop(0.6, 'rgba(70,34,18,0.16)');
  nose.addColorStop(1, 'rgba(70,34,18,0.22)');
  ctx.fillStyle = nose;
  ctx.beginPath(); ctx.ellipse(64, 71, 4.2, 8.5, 0, 0, Math.PI * 2); ctx.fill();

  // Subtle warm smile
  ctx.strokeStyle = 'rgba(110,48,42,0.72)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(64, 80, 12, 0.28, Math.PI - 0.28);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeSoftNpcShadowTex() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  g.addColorStop(0, 'rgba(10,12,18,0.52)');
  g.addColorStop(0.45, 'rgba(10,12,18,0.24)');
  g.addColorStop(1, 'rgba(10,12,18,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function hashSeed(n) {
  let x = (n + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function ensureCache() {
  if (sharedNpcCache) return sharedNpcCache;

  const headGeo = new THREE.SphereGeometry(0.145, 16, 14);
  headGeo.scale(0.95, 1.08, 0.98);
  // Curved front face patch hugging the exact head contour (zero floating square!)
  const facePatchGeo = new THREE.SphereGeometry(
    0.1485, 14, 12,
    Math.PI * 0.5 - 0.58, 1.16,
    Math.PI * 0.5 - 0.50, 1.00
  );
  facePatchGeo.scale(0.95, 1.08, 0.98);

  const earGeo = new THREE.SphereGeometry(0.032, 8, 6);
  earGeo.scale(0.55, 1.15, 0.85);
  const neckGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.11, 12);

  // Smooth rounded hair volumes (no flat cylinder cutoffs!)
  const hairCapGeo = new THREE.SphereGeometry(0.153, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
  hairCapGeo.scale(0.98, 1.06, 1.02);
  const hairBobGeo = new THREE.SphereGeometry(0.148, 16, 12);
  hairBobGeo.scale(1.02, 1.16, 0.96);
  const hairBunGeo = new THREE.SphereGeometry(0.072, 12, 10);
  const ponytailGeo = new THREE.CapsuleGeometry(0.036, 0.16, 6, 10);
  const capBrimGeo = new THREE.CylinderGeometry(0.145, 0.156, 0.022, 14, 1, false, -Math.PI * 0.44, Math.PI * 0.88);
  capBrimGeo.rotateY(Math.PI * 0.5);

  const torsoGeo = new THREE.CylinderGeometry(0.188, 0.154, 0.54, 14);
  torsoGeo.scale(1.12, 1.0, 0.68);
  const jacketHemGeo = new THREE.CylinderGeometry(0.164, 0.168, 0.10, 14);
  jacketHemGeo.scale(1.11, 1.0, 0.71);
  const collarGeo = new THREE.TorusGeometry(0.072, 0.019, 6, 14);
  collarGeo.rotateX(Math.PI / 2);
  const beltGeo = new THREE.CylinderGeometry(0.160, 0.160, 0.044, 14);
  beltGeo.scale(1.11, 1.0, 0.72);
  const shoulderGeo = new THREE.SphereGeometry(0.088, 12, 10);
  const pelvisGeo = new THREE.CylinderGeometry(0.156, 0.166, 0.16, 14);
  pelvisGeo.scale(1.10, 1.0, 0.72);

  // 2-segment articulated arms (upper + slight elbow bend forearm)
  const upperArmGeo = new THREE.CylinderGeometry(0.056, 0.048, 0.23, 10);
  upperArmGeo.translate(0, -0.115, 0);
  const elbowGeo = new THREE.SphereGeometry(0.048, 8, 6);
  const lowerArmGeo = new THREE.CylinderGeometry(0.046, 0.040, 0.22, 10);
  lowerArmGeo.translate(0, -0.11, 0);
  const handGeo = new THREE.SphereGeometry(0.043, 10, 8);
  handGeo.translate(0, -0.23, 0);

  // 2-segment articulated legs (thigh + knee + calf)
  const thighGeo = new THREE.CylinderGeometry(0.074, 0.062, 0.30, 10);
  thighGeo.translate(0, -0.15, 0);
  const kneeGeo = new THREE.SphereGeometry(0.060, 8, 6);
  const calfGeo = new THREE.CylinderGeometry(0.059, 0.048, 0.30, 10);
  calfGeo.translate(0, -0.15, 0);
  const shoeGeo = new THREE.SphereGeometry(0.066, 12, 8);
  shoeGeo.scale(0.95, 0.60, 1.78);
  shoeGeo.translate(0, -0.31, 0.048);

  const bagGeo = new THREE.CylinderGeometry(0.072, 0.088, 0.24, 10);
  bagGeo.scale(0.68, 1.0, 1.15);
  bagGeo.translate(0, -0.34, 0);
  const packGeo = new THREE.SphereGeometry(0.145, 12, 10);
  packGeo.scale(0.92, 1.18, 0.52);
  const cupGeo = new THREE.CylinderGeometry(0.038, 0.028, 0.11, 10);
  cupGeo.translate(0, -0.24, 0.07);
  const shadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
  shadowGeo.rotateX(-Math.PI / 2);

  const skinMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.66 }));
  const faceMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({
    map: makeFaceTexture(hex),
    transparent: true,
    depthWrite: false,
    roughness: 0.66,
    polygonOffset: true,
    polygonOffsetFactor: -1
  }));
  const hairMats = HAIR_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.78 }));
  const shirtMats = SHIRT_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.80 }));
  const pantsMats = PANTS_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88 }));
  const shoeMat = new THREE.MeshStandardMaterial({ color: SHOE_COLOR, roughness: 0.58 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x221c18, roughness: 0.45, metalness: 0.15 });
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xc98a22, roughness: 0.56 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.82 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.36 });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: makeSoftNpcShadowTex(),
    transparent: true,
    opacity: 0.85,
    depthWrite: false
  });

  sharedNpcCache = {
    geo: {
      headGeo, facePatchGeo, earGeo, neckGeo, hairCapGeo, hairBobGeo, hairBunGeo, ponytailGeo, capBrimGeo,
      torsoGeo, jacketHemGeo, collarGeo, beltGeo, shoulderGeo, pelvisGeo,
      upperArmGeo, elbowGeo, lowerArmGeo, handGeo,
      thighGeo, kneeGeo, calfGeo, shoeGeo,
      bagGeo, packGeo, cupGeo, shadowGeo
    },
    mat: { skinMats, faceMats, hairMats, shirtMats, pantsMats, shoeMat, beltMat, bagMat, packMat, cupMat, shadowMat }
  };
  return sharedNpcCache;
}

/**
 * Builds an articulated, diverse stylized-realistic human NPC.
 * Uses hashed color indices so ALL shirts/hairs/pants/skins distribute evenly.
 */
export function buildHumanNPC(seed = 0, propKind = 'none') {
  const c = ensureCache();
  const root = new THREE.Group();
  const scale = 0.92 + (hashSeed(seed + 5) % 16) * 0.01;
  root.scale.set(scale, scale, scale);

  // Hash-distributed indices — fixes the gcd(5,10) & gcd(3,6) clone bug!
  const skinIdx   = hashSeed(seed * 3 + 11) % SKIN_TONES.length;
  const hairIdx   = hashSeed(seed * 5 + 23) % HAIR_COLORS.length;
  const shirtIdx  = hashSeed(seed * 7 + 37) % SHIRT_COLORS.length;
  const pantsIdx  = hashSeed(seed * 11 + 53) % PANTS_COLORS.length;
  const hairStyle = hashSeed(seed * 13 + 71) % 5; // 0 short, 1 soft bob, 2 ponytail, 3 baseball cap, 4 bun
  const isJacket  = (hashSeed(seed * 17 + 91) % 3) === 0;

  const skinMat = c.mat.skinMats[skinIdx];
  const faceMat = c.mat.faceMats[skinIdx];
  const hairMat = c.mat.hairMats[hairIdx];
  const shirtMat = c.mat.shirtMats[shirtIdx];
  const pantsMat = c.mat.pantsMats[pantsIdx];
  const capMat = c.mat.shirtMats[(shirtIdx + 3) % SHIRT_COLORS.length];

  // Soft Gaussian radial contact shadow disc
  const sh = new THREE.Mesh(c.geo.shadowGeo, c.mat.shadowMat);
  sh.position.y = 0.024;
  sh.userData.isFakeShadow = true;
  root.add(sh);

  const body = new THREE.Group();
  body.position.y = 0.72;
  root.add(body);

  // Pelvis + Rounded Torso + Shoulders + Neck + Optional jacket hem contrast
  const pelvis = new THREE.Mesh(c.geo.pelvisGeo, pantsMat);
  pelvis.position.y = 0.06;
  pelvis.castShadow = true;
  const torso = new THREE.Mesh(c.geo.torsoGeo, shirtMat);
  torso.position.y = 0.39;
  torso.castShadow = true;
  const shL = new THREE.Mesh(c.geo.shoulderGeo, shirtMat);
  shL.position.set(-0.20, 0.59, 0);
  shL.castShadow = true;
  const shR = new THREE.Mesh(c.geo.shoulderGeo, shirtMat);
  shR.position.set(0.20, 0.59, 0);
  shR.castShadow = true;
  const neck = new THREE.Mesh(c.geo.neckGeo, skinMat);
  neck.position.set(0, 0.68, 0);
  const collar = new THREE.Mesh(c.geo.collarGeo, isJacket ? pantsMat : shirtMat);
  collar.position.set(0, 0.645, 0);
  const belt = new THREE.Mesh(c.geo.beltGeo, c.mat.beltMat);
  belt.position.set(0, 0.125, 0);
  body.add(pelvis, torso, shL, shR, neck, collar, belt);
  if (isJacket) {
    const hem = new THREE.Mesh(c.geo.jacketHemGeo, shirtMat);
    hem.position.y = 0.15;
    body.add(hem);
  }

  if (propKind === 'backpack') {
    const pack = new THREE.Mesh(c.geo.packGeo, c.mat.packMat);
    pack.position.set(0, 0.42, -0.15);
    pack.castShadow = true;
    body.add(pack);
  }

  // Smooth Rounded Head Pivot with curved transparent face patch & subtle ears
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.73, 0);
  const head = new THREE.Mesh(c.geo.headGeo, skinMat);
  head.position.y = 0.14;
  head.castShadow = true;
  const facePatch = new THREE.Mesh(c.geo.facePatchGeo, faceMat);
  facePatch.position.y = 0.14;
  const earL = new THREE.Mesh(c.geo.earGeo, skinMat);
  earL.position.set(-0.136, 0.135, 0.0);
  const earR = new THREE.Mesh(c.geo.earGeo, skinMat);
  earR.position.set(0.136, 0.135, 0.0);
  headPivot.add(head, facePatch, earL, earR);

  const hairTop = new THREE.Mesh(c.geo.hairCapGeo, hairStyle === 3 ? capMat : hairMat);
  hairTop.position.set(0, 0.175, -0.01);
  headPivot.add(hairTop);
  if (hairStyle === 1) {
    const bob = new THREE.Mesh(c.geo.hairBobGeo, hairMat);
    bob.position.set(0, 0.14, -0.048);
    headPivot.add(bob);
  } else if (hairStyle === 2) {
    const tail = new THREE.Mesh(c.geo.ponytailGeo, hairMat);
    tail.position.set(0, 0.10, -0.155);
    tail.rotation.x = 0.42;
    headPivot.add(tail);
  } else if (hairStyle === 3) {
    const brim = new THREE.Mesh(c.geo.capBrimGeo, capMat);
    brim.position.set(0, 0.20, 0.138);
    headPivot.add(brim);
  } else if (hairStyle === 4) {
    const bun = new THREE.Mesh(c.geo.hairBunGeo, hairMat);
    bun.position.set(0, 0.24, -0.125);
    headPivot.add(bun);
  }
  body.add(headPivot);

  // 2-Segment Articulated Arms (gentle natural elbow bend!)
  const makeArm = (sx, isRight) => {
    const arm = new THREE.Group();
    arm.position.set(sx * 0.228, 0.59, 0);
    const upper = new THREE.Mesh(c.geo.upperArmGeo, shirtMat);
    upper.castShadow = true;
    const fore = new THREE.Group();
    fore.position.set(0, -0.225, 0);
    fore.rotation.x = (isRight && propKind === 'coffee') ? -0.68 : -0.18;
    const elbow = new THREE.Mesh(c.geo.elbowGeo, isJacket ? shirtMat : skinMat);
    const lower = new THREE.Mesh(c.geo.lowerArmGeo, isJacket ? shirtMat : skinMat);
    lower.castShadow = true;
    const hand = new THREE.Mesh(c.geo.handGeo, skinMat);
    fore.add(elbow, lower, hand);
    if (isRight && propKind === 'bag') {
      const bag = new THREE.Mesh(c.geo.bagGeo, c.mat.bagMat);
      bag.castShadow = true;
      fore.add(bag);
    } else if (isRight && propKind === 'coffee') {
      const cup = new THREE.Mesh(c.geo.cupGeo, c.mat.cupMat);
      fore.add(cup);
    }
    arm.add(upper, fore);
    return arm;
  };
  const armL = makeArm(-1, false);
  const armR = makeArm(1, true);
  body.add(armL, armR);

  // 2-Segment Articulated Legs (gentle knee bend + rounded sneakers!)
  const makeLeg = (sx) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.095, 0.04, 0);
    const thigh = new THREE.Mesh(c.geo.thighGeo, pantsMat);
    thigh.castShadow = true;
    const shin = new THREE.Group();
    shin.position.set(0, -0.295, 0);
    const knee = new THREE.Mesh(c.geo.kneeGeo, pantsMat);
    const calf = new THREE.Mesh(c.geo.calfGeo, pantsMat);
    calf.castShadow = true;
    const shoe = new THREE.Mesh(c.geo.shoeGeo, c.mat.shoeMat);
    shoe.castShadow = true;
    shin.add(knee, calf, shoe);
    leg.add(thigh, shin);
    leg.userData.shin = shin;
    return leg;
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  body.add(legL, legR);

  return {
    root,
    body,
    headPivot,
    armL,
    armR,
    legL,
    legR,
    hasBag: propKind === 'bag',
    hasCoffee: propKind === 'coffee'
  };
}

/**
 * Animates a human NPC smoothly with stride knee bend OR subtle idle breathing/head-look.
 */
export function animateHumanNPC(npc, phase, isMoving, speedRatio = 1, isAlert = false) {
  if (isMoving) {
    const swing = Math.sin(phase) * (isAlert ? 0.65 : 0.44) * Math.min(1.22, speedRatio);
    npc.legL.rotation.x = swing;
    npc.legR.rotation.x = -swing;
    // Natural knee flex on the backward/trailing phase
    if (npc.legL.userData.shin) npc.legL.userData.shin.rotation.x = Math.max(0, -swing * 0.55);
    if (npc.legR.userData.shin) npc.legR.userData.shin.rotation.x = Math.max(0, swing * 0.55);
    npc.armL.rotation.x = -swing * 0.78;
    npc.armR.rotation.x = npc.hasCoffee ? -0.18 : (npc.hasBag ? (-0.12 + swing * 0.22) : (swing * 0.78));
    npc.body.position.y = 0.72 + Math.abs(Math.cos(phase)) * 0.042;
    npc.headPivot.rotation.y = Math.sin(phase * 0.35) * 0.14;
  } else {
    npc.legL.rotation.x *= 0.84;
    npc.legR.rotation.x *= 0.84;
    if (npc.legL.userData.shin) npc.legL.userData.shin.rotation.x *= 0.84;
    if (npc.legR.userData.shin) npc.legR.userData.shin.rotation.x *= 0.84;
    npc.armL.rotation.x = Math.sin(phase * 0.6) * 0.04;
    npc.armR.rotation.x = npc.hasCoffee ? -0.15 : (npc.hasBag ? -0.1 : -Math.sin(phase * 0.6) * 0.04);
    npc.body.position.y = 0.72 + Math.sin(phase * 1.4) * 0.014;
    npc.headPivot.rotation.y = Math.sin(phase * 0.7) * 0.34;
  }
}
