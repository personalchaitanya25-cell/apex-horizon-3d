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
  ctx.fillStyle = '#' + skinHex.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 128, 128);

  // Soft brow & cheek contour shading (smooth radial gradients — zero blocky pixels!)
  for (const cx of [28, 100]) {
    const blush = ctx.createRadialGradient(cx, 74, 2, cx, 74, 22);
    blush.addColorStop(0, 'rgba(185,78,68,0.16)');
    blush.addColorStop(1, 'rgba(185,78,68,0)');
    ctx.fillStyle = blush;
    ctx.beginPath(); ctx.arc(cx, 74, 22, 0, Math.PI * 2); ctx.fill();
  }

  // Smooth expressive eyes with almond sclera, iris, pupil, and bright specular catchlight
  for (const ex of [42, 86]) {
    ctx.fillStyle = 'rgba(0,0,0,0.09)';
    ctx.beginPath(); ctx.ellipse(ex, 46, 15, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f6f9fc';
    ctx.beginPath(); ctx.ellipse(ex, 53, 12, 7.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4b3b2c';
    ctx.beginPath(); ctx.arc(ex, 53.5, 5.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#12141a';
    ctx.beginPath(); ctx.arc(ex, 53.5, 3.0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex - 2, 51.5, 1.8, 0, Math.PI * 2); ctx.fill();
  }

  // Smooth curved eyebrows
  ctx.strokeStyle = 'rgba(32,20,14,0.82)';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(28, 41); ctx.quadraticCurveTo(42, 36, 56, 40); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(72, 40); ctx.quadraticCurveTo(86, 36, 100, 41); ctx.stroke();

  // Subtle sculpted nose bridge shadow
  const nose = ctx.createLinearGradient(58, 56, 70, 82);
  nose.addColorStop(0, 'rgba(70,34,18,0.02)');
  nose.addColorStop(0.6, 'rgba(70,34,18,0.16)');
  nose.addColorStop(1, 'rgba(70,34,18,0.24)');
  ctx.fillStyle = nose;
  ctx.beginPath(); ctx.ellipse(64, 71, 4.5, 9, 0, 0, Math.PI * 2); ctx.fill();

  // Smooth natural mouth
  ctx.strokeStyle = 'rgba(110,48,42,0.75)';
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.arc(64, 80, 13, 0.25, Math.PI - 0.25);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function ensureCache() {
  if (sharedNpcCache) return sharedNpcCache;

  const headGeo = new THREE.SphereGeometry(0.145, 16, 14);
  headGeo.scale(0.95, 1.08, 0.98);
  const neckGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.11, 12);
  const hairCapGeo = new THREE.SphereGeometry(0.153, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hairCapGeo.scale(0.98, 1.06, 1.02);
  const hairBackGeo = new THREE.CylinderGeometry(0.132, 0.146, 0.20, 12);
  const ponytailGeo = new THREE.CylinderGeometry(0.048, 0.030, 0.24, 10);
  const capBrimGeo = new THREE.CylinderGeometry(0.145, 0.155, 0.025, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
  capBrimGeo.rotateY(Math.PI * 0.5);
  const torsoGeo = new THREE.CylinderGeometry(0.188, 0.156, 0.54, 14);
  torsoGeo.scale(1.12, 1.0, 0.68);
  const collarGeo = new THREE.TorusGeometry(0.072, 0.018, 6, 14);
  collarGeo.rotateX(Math.PI / 2);
  const beltGeo = new THREE.CylinderGeometry(0.160, 0.160, 0.048, 14);
  beltGeo.scale(1.11, 1.0, 0.72);
  const shoulderGeo = new THREE.SphereGeometry(0.090, 12, 10);
  const pelvisGeo = new THREE.CylinderGeometry(0.156, 0.166, 0.16, 14);
  pelvisGeo.scale(1.10, 1.0, 0.72);
  const armGeo = new THREE.CylinderGeometry(0.058, 0.046, 0.44, 12);
  armGeo.translate(0, -0.22, 0);
  const handGeo = new THREE.SphereGeometry(0.047, 10, 8);
  handGeo.translate(0, -0.45, 0);
  const legGeo = new THREE.CylinderGeometry(0.073, 0.054, 0.58, 12);
  legGeo.translate(0, -0.29, 0);
  // Sculpted rounded sneaker silhouette instead of a rectangular shoe box!
  const shoeGeo = new THREE.SphereGeometry(0.068, 12, 8);
  shoeGeo.scale(0.95, 0.62, 1.75);
  shoeGeo.translate(0, -0.59, 0.045);
  // Rounded leather tote / shopping bag & tapered contoured backpack
  const bagGeo = new THREE.CylinderGeometry(0.072, 0.088, 0.24, 10);
  bagGeo.scale(0.68, 1.0, 1.15);
  bagGeo.translate(0, -0.56, 0);
  const packGeo = new THREE.SphereGeometry(0.145, 12, 10);
  packGeo.scale(0.92, 1.18, 0.52);
  const cupGeo = new THREE.CylinderGeometry(0.04, 0.03, 0.11, 10);
  cupGeo.translate(0, -0.47, 0.08);
  const shadowGeo = new THREE.CircleGeometry(0.46, 16);
  shadowGeo.rotateX(-Math.PI / 2);

  const skinMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.62 }));
  const faceMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({ map: makeFaceTexture(hex), roughness: 0.62 }));
  const hairMats = HAIR_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72 }));
  const shirtMats = SHIRT_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.78 }));
  const pantsMats = PANTS_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.86 }));
  const shoeMat = new THREE.MeshStandardMaterial({ color: SHOE_COLOR, roughness: 0.58 });
  const beltMat = new THREE.MeshStandardMaterial({ color: 0x221c18, roughness: 0.45, metalness: 0.15 });
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xc98a22, roughness: 0.52 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.80 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.35 });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0b0e14, transparent: true, opacity: 0.42, depthWrite: false });

  sharedNpcCache = {
    geo: {
      headGeo, neckGeo, hairCapGeo, hairBackGeo, ponytailGeo, capBrimGeo,
      torsoGeo, collarGeo, beltGeo, shoulderGeo, pelvisGeo, armGeo, handGeo, legGeo, shoeGeo,
      bagGeo, packGeo, cupGeo, shadowGeo
    },
    mat: { skinMats, faceMats, hairMats, shirtMats, pantsMats, shoeMat, beltMat, bagMat, packMat, cupMat, shadowMat }
  };
  return sharedNpcCache;
}

/**
 * Builds an articulated, stylized-realistic rounded human NPC (zero blocky cubes!).
 * Supports smooth limb walk cycles, head look-around, idle sway, and held props.
 * Forward = +Z (rotates cleanly with Math.atan2(dx, dz)).
 */
export function buildHumanNPC(seed = 0, propKind = 'none') {
  const c = ensureCache();
  const root = new THREE.Group();
  const scale = 0.94 + ((seed * 17) % 15) * 0.01;
  root.scale.set(scale, scale, scale);

  const skinIdx = seed % SKIN_TONES.length;
  const hairIdx = (seed * 3) % HAIR_COLORS.length;
  const shirtIdx = (seed * 5) % SHIRT_COLORS.length;
  const pantsIdx = (seed * 7) % PANTS_COLORS.length;
  const hairStyle = seed % 4; // 0 short, 1 bob, 2 ponytail, 3 baseball cap

  const skinMat = c.mat.skinMats[skinIdx];
  const faceMat = c.mat.faceMats[skinIdx];
  const hairMat = c.mat.hairMats[hairIdx];
  const shirtMat = c.mat.shirtMats[shirtIdx];
  const pantsMat = c.mat.pantsMats[pantsIdx];

  // Fallback contact shadow disc (hidden when real soft shadows + SSAO are enabled)
  const sh = new THREE.Mesh(c.geo.shadowGeo, c.mat.shadowMat);
  sh.position.y = 0.025;
  sh.userData.isFakeShadow = true;
  root.add(sh);

  const body = new THREE.Group();
  body.position.y = 0.72;
  root.add(body);

  // Pelvis + Rounded Torso + Shoulders + Neck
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
  const collar = new THREE.Mesh(c.geo.collarGeo, shirtMat);
  collar.position.set(0, 0.645, 0);
  const belt = new THREE.Mesh(c.geo.beltGeo, c.mat.beltMat);
  belt.position.set(0, 0.125, 0);
  body.add(pelvis, torso, shL, shR, neck, collar, belt);

  if (propKind === 'backpack') {
    const pack = new THREE.Mesh(c.geo.packGeo, c.mat.packMat);
    pack.position.set(0, 0.42, -0.15);
    pack.castShadow = true;
    body.add(pack);
  }

  // Smooth Rounded Head Pivot with painted expressive face decal on +Z
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.73, 0);
  const head = new THREE.Mesh(c.geo.headGeo, skinMat);
  head.position.y = 0.14;
  head.castShadow = true;
  // Curved face features mapped on front face patch
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.18), faceMat);
  facePlane.position.set(0, 0.14, 0.138);
  headPivot.add(head, facePlane);

  const hairTop = new THREE.Mesh(c.geo.hairCapGeo, hairStyle === 3 ? shirtMat : hairMat);
  hairTop.position.set(0, 0.175, -0.01);
  headPivot.add(hairTop);
  if (hairStyle === 1) {
    const back = new THREE.Mesh(c.geo.hairBackGeo, hairMat);
    back.position.set(0, 0.11, -0.06);
    headPivot.add(back);
  } else if (hairStyle === 2) {
    const tail = new THREE.Mesh(c.geo.ponytailGeo, hairMat);
    tail.position.set(0, 0.11, -0.15);
    tail.rotation.x = 0.35;
    headPivot.add(tail);
  } else if (hairStyle === 3) {
    const brim = new THREE.Mesh(c.geo.capBrimGeo, shirtMat);
    brim.position.set(0, 0.20, 0.14);
    headPivot.add(brim);
  }
  body.add(headPivot);

  // Tapered Rounded Arms (casting real soft shadows)
  const armL = new THREE.Group();
  armL.position.set(-0.23, 0.59, 0);
  const armLM = new THREE.Mesh(c.geo.armGeo, shirtMat); armLM.castShadow = true;
  armL.add(armLM, new THREE.Mesh(c.geo.handGeo, skinMat));
  const armR = new THREE.Group();
  armR.position.set(0.23, 0.59, 0);
  const armRM = new THREE.Mesh(c.geo.armGeo, shirtMat); armRM.castShadow = true;
  armR.add(armRM, new THREE.Mesh(c.geo.handGeo, skinMat));
  if (propKind === 'bag') {
    const bag = new THREE.Mesh(c.geo.bagGeo, c.mat.bagMat);
    bag.castShadow = true;
    armR.add(bag);
  } else if (propKind === 'coffee') {
    const cup = new THREE.Mesh(c.geo.cupGeo, c.mat.cupMat);
    armR.add(cup);
  }
  body.add(armL, armR);

  // Tapered Rounded Legs & Shoes (casting real grounded shadows!)
  const legL = new THREE.Group();
  legL.position.set(-0.095, 0.04, 0);
  const legLM = new THREE.Mesh(c.geo.legGeo, pantsMat); legLM.castShadow = true;
  const shoeLM = new THREE.Mesh(c.geo.shoeGeo, c.mat.shoeMat); shoeLM.castShadow = true;
  legL.add(legLM, shoeLM);
  const legR = new THREE.Group();
  legR.position.set(0.095, 0.04, 0);
  const legRM = new THREE.Mesh(c.geo.legGeo, pantsMat); legRM.castShadow = true;
  const shoeRM = new THREE.Mesh(c.geo.shoeGeo, c.mat.shoeMat); shoeRM.castShadow = true;
  legR.add(legRM, shoeRM);
  body.add(legL, legR);

  return {
    root,
    body,
    headPivot,
    armL,
    armR,
    legL,
    legR,
    hasBag: propKind === 'bag'
  };
}

/**
 * Animates a human NPC smoothly with walk stride OR subtle idle breathing/head-look.
 */
export function animateHumanNPC(npc, phase, isMoving, speedRatio = 1, isAlert = false) {
  if (isMoving) {
    const swing = Math.sin(phase) * (isAlert ? 0.68 : 0.48) * Math.min(1.25, speedRatio);
    npc.legL.rotation.x = swing;
    npc.legR.rotation.x = -swing;
    npc.armL.rotation.x = -swing * 0.85;
    npc.armR.rotation.x = npc.hasBag ? (-0.12 + swing * 0.25) : (swing * 0.85);
    npc.body.position.y = 0.72 + Math.abs(Math.cos(phase)) * 0.045;
    npc.headPivot.rotation.y = Math.sin(phase * 0.35) * 0.14;
  } else {
    npc.legL.rotation.x *= 0.84;
    npc.legR.rotation.x *= 0.84;
    npc.armL.rotation.x = Math.sin(phase * 0.6) * 0.04;
    npc.armR.rotation.x = npc.hasBag ? -0.1 : -Math.sin(phase * 0.6) * 0.04;
    npc.body.position.y = 0.72 + Math.sin(phase * 1.4) * 0.015;
    npc.headPivot.rotation.y = Math.sin(phase * 0.7) * 0.36;
  }
}
