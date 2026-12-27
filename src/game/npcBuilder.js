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
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#' + skinHex.toString(16).padStart(6, '0');
  ctx.fillRect(0, 0, 64, 64);

  // Subtle shading under chin/brows
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(10, 18, 16, 4);
  ctx.fillRect(38, 18, 16, 4);

  // Expressive eyes (white sclera + dark iris + highlight)
  for (const ex of [20, 44]) {
    ctx.fillStyle = '#f8fbff';
    ctx.fillRect(ex - 5, 25, 10, 6);
    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(ex - 2.5, 25.5, 5, 5.5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(ex - 1, 26, 2, 2);
  }
  // Eyebrows
  ctx.fillStyle = 'rgba(32,20,14,0.85)';
  ctx.fillRect(14, 21, 12, 2.6);
  ctx.fillRect(38, 21, 12, 2.6);

  // Nose shadow
  ctx.fillStyle = 'rgba(65,30,15,0.22)';
  ctx.fillRect(30, 32, 4, 8);

  // Natural smile
  ctx.strokeStyle = 'rgba(92,42,36,0.72)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(32, 41, 7, 0.2, Math.PI - 0.2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function ensureCache() {
  if (sharedNpcCache) return sharedNpcCache;

  const headGeo = new THREE.BoxGeometry(0.28, 0.30, 0.28);
  const hairCapGeo = new THREE.BoxGeometry(0.31, 0.14, 0.31);
  const hairBackGeo = new THREE.BoxGeometry(0.29, 0.24, 0.12);
  const ponytailGeo = new THREE.BoxGeometry(0.11, 0.22, 0.12);
  const capBrimGeo = new THREE.BoxGeometry(0.26, 0.04, 0.18);
  const torsoGeo = new THREE.BoxGeometry(0.40, 0.56, 0.22);
  const pelvisGeo = new THREE.BoxGeometry(0.38, 0.14, 0.21);
  const armGeo = new THREE.BoxGeometry(0.13, 0.44, 0.13);
  armGeo.translate(0, -0.20, 0);
  const handGeo = new THREE.BoxGeometry(0.11, 0.10, 0.11);
  handGeo.translate(0, -0.45, 0);
  const legGeo = new THREE.BoxGeometry(0.155, 0.58, 0.16);
  legGeo.translate(0, -0.29, 0);
  const shoeGeo = new THREE.BoxGeometry(0.16, 0.10, 0.25);
  shoeGeo.translate(0, -0.60, 0.045);
  const bagGeo = new THREE.BoxGeometry(0.18, 0.24, 0.10);
  bagGeo.translate(0, -0.56, 0);
  const packGeo = new THREE.BoxGeometry(0.30, 0.36, 0.14);
  const cupGeo = new THREE.CylinderGeometry(0.04, 0.03, 0.11, 6);
  cupGeo.translate(0, -0.47, 0.08);
  const shadowGeo = new THREE.CircleGeometry(0.38, 12);
  shadowGeo.rotateX(-Math.PI / 2);

  const skinMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.72 }));
  const faceMats = SKIN_TONES.map((hex) => new THREE.MeshStandardMaterial({ map: makeFaceTexture(hex), roughness: 0.72 }));
  const hairMats = HAIR_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.85 }));
  const shirtMats = SHIRT_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.78 }));
  const pantsMats = PANTS_COLORS.map((hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 0.88 }));
  const shoeMat = new THREE.MeshStandardMaterial({ color: SHOE_COLOR, roughness: 0.75 });
  const bagMat = new THREE.MeshStandardMaterial({ color: 0xe6a117, roughness: 0.65 });
  const packMat = new THREE.MeshStandardMaterial({ color: 0x3b4858, roughness: 0.82 });
  const cupMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.4 });
  const shadowMat = new THREE.MeshBasicMaterial({ color: 0x0b0e14, transparent: true, opacity: 0.36, depthWrite: false });

  sharedNpcCache = {
    geo: {
      headGeo, hairCapGeo, hairBackGeo, ponytailGeo, capBrimGeo,
      torsoGeo, pelvisGeo, armGeo, handGeo, legGeo, shoeGeo,
      bagGeo, packGeo, cupGeo, shadowGeo
    },
    mat: { skinMats, faceMats, hairMats, shirtMats, pantsMats, shoeMat, bagMat, packMat, cupMat, shadowMat }
  };
  return sharedNpcCache;
}

/**
 * Builds an articulated, visually varied low-poly realistic human NPC.
 * Supports smooth limb walk cycles, head look-around, idle sway, and held props.
 * Forward = +Z (rotates cleanly with Math.atan2(dx, dz)).
 */
export function buildHumanNPC(seed = 0, propKind = 'none') {
  const c = ensureCache();
  const root = new THREE.Group();
  const scale = 0.94 + ((seed * 17) % 15) * 0.01; // varied natural heights ~1.65–1.85m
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

  // Ground contact shadow disc (zero dynamic shadow cost on potato phones!)
  const sh = new THREE.Mesh(c.geo.shadowGeo, c.mat.shadowMat);
  sh.position.y = 0.025;
  root.add(sh);

  const body = new THREE.Group();
  body.position.y = 0.72;
  root.add(body);

  // Pelvis + Torso
  const pelvis = new THREE.Mesh(c.geo.pelvisGeo, pantsMat);
  pelvis.position.y = 0.06;
  const torso = new THREE.Mesh(c.geo.torsoGeo, shirtMat);
  torso.position.y = 0.40;
  body.add(pelvis, torso);

  if (propKind === 'backpack') {
    const pack = new THREE.Mesh(c.geo.packGeo, c.mat.packMat);
    pack.position.set(0, 0.42, -0.17);
    body.add(pack);
  }

  // Articulated Head Pivot with painted expressive face on +Z
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0);
  const headMats = [skinMat, skinMat, hairMat, skinMat, faceMat, skinMat];
  const head = new THREE.Mesh(c.geo.headGeo, headMats);
  head.position.y = 0.14;
  headPivot.add(head);

  const hairTop = new THREE.Mesh(c.geo.hairCapGeo, hairStyle === 3 ? shirtMat : hairMat);
  hairTop.position.set(0, 0.27, -0.01);
  headPivot.add(hairTop);
  if (hairStyle === 1) {
    const back = new THREE.Mesh(c.geo.hairBackGeo, hairMat);
    back.position.set(0, 0.13, -0.12);
    headPivot.add(back);
  } else if (hairStyle === 2) {
    const tail = new THREE.Mesh(c.geo.ponytailGeo, hairMat);
    tail.position.set(0, 0.16, -0.18);
    tail.rotation.x = 0.3;
    headPivot.add(tail);
  } else if (hairStyle === 3) {
    const brim = new THREE.Mesh(c.geo.capBrimGeo, shirtMat);
    brim.position.set(0, 0.23, 0.18);
    headPivot.add(brim);
  }
  body.add(headPivot);

  // Articulated Arms pivoting from shoulders
  const armL = new THREE.Group();
  armL.position.set(-0.265, 0.62, 0);
  armL.add(new THREE.Mesh(c.geo.armGeo, shirtMat), new THREE.Mesh(c.geo.handGeo, skinMat));
  const armR = new THREE.Group();
  armR.position.set(0.265, 0.62, 0);
  armR.add(new THREE.Mesh(c.geo.armGeo, shirtMat), new THREE.Mesh(c.geo.handGeo, skinMat));
  if (propKind === 'bag') {
    const bag = new THREE.Mesh(c.geo.bagGeo, c.mat.bagMat);
    armR.add(bag);
  } else if (propKind === 'coffee') {
    const cup = new THREE.Mesh(c.geo.cupGeo, c.mat.cupMat);
    armR.add(cup);
  }
  body.add(armL, armR);

  // Articulated Legs pivoting from hips
  const legL = new THREE.Group();
  legL.position.set(-0.105, 0.04, 0);
  legL.add(new THREE.Mesh(c.geo.legGeo, pantsMat), new THREE.Mesh(c.geo.shoeGeo, c.mat.shoeMat));
  const legR = new THREE.Group();
  legR.position.set(0.105, 0.04, 0);
  legR.add(new THREE.Mesh(c.geo.legGeo, pantsMat), new THREE.Mesh(c.geo.shoeGeo, c.mat.shoeMat));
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
