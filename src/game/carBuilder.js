import * as THREE from 'three';
import { createContactShadowTexture, createGlowTexture } from './textures.js';

let sharedShadowTex = null;
let sharedRedGlowTex = null;
let sharedCyanGlowTex = null;
let sharedWhiteGlowTex = null;

function ensureSharedTextures() {
  if (!sharedShadowTex) sharedShadowTex = createContactShadowTexture();
  if (!sharedRedGlowTex) sharedRedGlowTex = createGlowTexture('rgba(255,48,68,0.95)', 'rgba(255,20,40,0)');
  if (!sharedCyanGlowTex) sharedCyanGlowTex = createGlowTexture('rgba(0,235,255,0.95)', 'rgba(0,140,255,0)');
  if (!sharedWhiteGlowTex) sharedWhiteGlowTex = createGlowTexture('rgba(255,248,225,0.95)', 'rgba(220,240,255,0)');
}

/**
 * Generates a side-profile silhouette shape oriented with front facing -Z
 * (after rotating extruded geometry onto the car's local X/Y/Z frame).
 * Local profile x = forward(+front) / back(-rear), y = height.
 */
function createBodyShape(style, length, height) {
  const halfL = length * 0.5;
  const s = new THREE.Shape();

  if (style === 'hyper' || style === 'prototype') {
    // Low wedge hypercar silhouette
    s.moveTo(-halfL + 0.08, 0.24);
    s.lineTo(halfL - 0.14, 0.22);
    s.quadraticCurveTo(halfL + 0.06, 0.26, halfL - 0.02, 0.44);
    s.quadraticCurveTo(halfL * 0.72, 0.62, halfL * 0.36, 0.68);
    s.quadraticCurveTo(halfL * 0.12, height * 0.96, -halfL * 0.08, height);
    s.quadraticCurveTo(-halfL * 0.46, height * 0.95, -halfL * 0.78, 0.74);
    s.lineTo(-halfL + 0.02, 0.70);
    s.quadraticCurveTo(-halfL - 0.06, 0.52, -halfL + 0.08, 0.24);
  } else if (style === 'muscle') {
    // Long hood, muscular rear haunch
    s.moveTo(-halfL + 0.06, 0.24);
    s.lineTo(halfL - 0.08, 0.24);
    s.lineTo(halfL, 0.42);
    s.quadraticCurveTo(halfL - 0.04, 0.66, halfL * 0.78, 0.70);
    s.lineTo(halfL * 0.30, 0.72);
    s.quadraticCurveTo(halfL * 0.14, height * 0.98, -halfL * 0.05, height);
    s.lineTo(-halfL * 0.38, height * 0.98);
    s.quadraticCurveTo(-halfL * 0.66, 0.86, -halfL * 0.86, 0.78);
    s.lineTo(-halfL, 0.72);
    s.quadraticCurveTo(-halfL - 0.04, 0.46, -halfL + 0.06, 0.24);
  } else {
    // Sleek coupe / track spec
    s.moveTo(-halfL + 0.06, 0.23);
    s.lineTo(halfL - 0.10, 0.22);
    s.quadraticCurveTo(halfL + 0.05, 0.28, halfL - 0.03, 0.48);
    s.quadraticCurveTo(halfL * 0.74, 0.68, halfL * 0.36, 0.72);
    s.quadraticCurveTo(halfL * 0.12, height * 0.98, -halfL * 0.06, height);
    s.lineTo(-halfL * 0.30, height * 0.98);
    s.quadraticCurveTo(-halfL * 0.64, 0.86, -halfL * 0.88, 0.76);
    s.lineTo(-halfL, 0.68);
    s.quadraticCurveTo(-halfL - 0.04, 0.44, -halfL + 0.06, 0.23);
  }
  return s;
}

function buildWheel(radius = 0.36, width = 0.28, caliperColor = 0xff2b3d, rimColor = 0xdbe3ee) {
  const wheelPivot = new THREE.Group();
  const spinGroup = new THREE.Group();
  wheelPivot.add(spinGroup);

  // Rubber tire
  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, 20);
  tireGeo.rotateZ(Math.PI / 2);
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x16191f,
    roughness: 0.88,
    metalness: 0.05
  });
  const tire = new THREE.Mesh(tireGeo, tireMat);
  tire.castShadow = true;
  spinGroup.add(tire);

  // Outer alloy rim barrel
  const rimGeo = new THREE.CylinderGeometry(radius * 0.68, radius * 0.68, width + 0.02, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const rimMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.22,
    metalness: 0.92
  });
  const rim = new THREE.Mesh(rimGeo, rimMat);
  spinGroup.add(rim);

  // Inner dark recessed drum
  const drumGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 14);
  drumGeo.rotateZ(Math.PI / 2);
  const drumMat = new THREE.MeshStandardMaterial({
    color: 0x101319,
    roughness: 0.55,
    metalness: 0.6
  });
  const drum = new THREE.Mesh(drumGeo, drumMat);
  spinGroup.add(drum);

  // 5 twin alloy spokes
  const spokeMat = new THREE.MeshStandardMaterial({
    color: rimColor,
    roughness: 0.2,
    metalness: 0.94
  });
  const spokeGeo = new THREE.BoxGeometry(width + 0.045, radius * 0.13, radius * 0.62);
  for (let i = 0; i < 5; i++) {
    const spoke = new THREE.Mesh(spokeGeo, spokeMat);
    spoke.rotation.x = (i * Math.PI * 2) / 5;
    spinGroup.add(spoke);
  }

  // Brake disc (non-rotating caliper hint)
  const hubGeo = new THREE.CylinderGeometry(radius * 0.22, radius * 0.22, width + 0.055, 10);
  hubGeo.rotateZ(Math.PI / 2);
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x222832, metalness: 0.9, roughness: 0.25 });
  spinGroup.add(new THREE.Mesh(hubGeo, hubMat));

  // Sport brake caliper visible between spokes
  const calGeo = new THREE.BoxGeometry(width + 0.03, radius * 0.24, radius * 0.22);
  const calMat = new THREE.MeshStandardMaterial({ color: caliperColor, roughness: 0.3, metalness: 0.35 });
  const caliper = new THREE.Mesh(calGeo, calMat);
  caliper.position.set(0, 0.02, -radius * 0.34);
  wheelPivot.add(caliper);

  return { pivot: wheelPivot, spin: spinGroup };
}

/**
 * Builds a complete, richly detailed player sports car with controllable
 * paint material, rotating/steering wheels, glowing lights, nitro exhaust flames,
 * dynamic underglow, and contact shadow.
 *
 * Facing direction: -Z (forward down the highway).
 */
export function buildSportsCar(carDef, paintDef) {
  ensureSharedTextures();
  const root = new THREE.Group();
  const chassis = new THREE.Group(); // receives body roll, pitch & bounce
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
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.5
  });

  const carbonMat = new THREE.MeshStandardMaterial({
    color: 0x141820,
    metalness: 0.45,
    roughness: 0.38
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b121e,
    metalness: 0.9,
    roughness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.8
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: carDef.accentHex,
    emissive: carDef.accentHex,
    emissiveIntensity: 0.85,
    roughness: 0.2,
    metalness: 0.5
  });

  // 1) Sculpted main body via beveled ExtrudeGeometry
  const bodyShape = createBodyShape(carDef.bodyStyle, length, height);
  const bodyDepth = width - 0.16;
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: bodyDepth,
    bevelEnabled: true,
    bevelThickness: 0.10,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 16
  });
  // Center depth along Z then rotate so shape's +X faces -Z (forward)
  bodyGeo.translate(0, 0, -bodyDepth * 0.5);
  bodyGeo.rotateY(Math.PI / 2);

  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  chassis.add(mainBody);

  // 2) Wide flared lower rocker / side skirts + wheel arch shoulders
  const skirtGeo = new THREE.BoxGeometry(width + 0.08, 0.14, length * 0.62);
  const skirt = new THREE.Mesh(skirtGeo, carbonMat);
  skirt.position.set(0, 0.23, 0.04);
  chassis.add(skirt);

  // Side aero intake blades for supercar depth
  const intakeGeo = new THREE.BoxGeometry(0.10, 0.28, 0.72);
  for (const side of [-1, 1]) {
    const intake = new THREE.Mesh(intakeGeo, carbonMat);
    intake.position.set(side * (halfW - 0.01), 0.52, 0.22);
    intake.rotation.y = side * 0.08;
    chassis.add(intake);

    // Subtle colored aero trim line on lower skirt
    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.035, length * 0.54), accentMat);
    trim.position.set(side * (halfW + 0.03), 0.19, 0.04);
    chassis.add(trim);
  }

  // 3) Sculpted tinted glass cabin canopy (sits cleanly over the fastback crest)
  const canopyLen = carDef.bodyStyle === 'muscle' ? length * 0.42 : length * 0.48;
  const canopyGeo = new THREE.BoxGeometry(width - 0.36, height * 0.36, canopyLen, 4, 2, 6);
  // Taper top slightly for sleek automotive tumblehome
  const pos = canopyGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > 0) {
      pos.setX(i, pos.getX(i) * 0.79);
      if (z < 0) pos.setZ(i, z * 0.66); // sloped windshield
      else pos.setZ(i, z * 0.80); // sloped rear glass
    }
  }
  canopyGeo.computeVertexNormals();
  const canopy = new THREE.Mesh(canopyGeo, glassMat);
  canopy.position.set(0, height * 0.81, carDef.bodyStyle === 'muscle' ? 0.28 : 0.06);
  chassis.add(canopy);

  // Side mirrors (stalk + teardrop housing)
  const mirrorGeo = new THREE.BoxGeometry(0.24, 0.10, 0.16);
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(mirrorGeo, paintMat);
    m.position.set(side * (halfW + 0.04), height * 0.66, -halfL * 0.22);
    chassis.add(m);
  }

  // Twin racing stripes for muscle & track models
  if (carDef.bodyStyle === 'muscle' || carDef.bodyStyle === 'track') {
    const stripeMat = new THREE.MeshStandardMaterial({
      color: carDef.bodyStyle === 'muscle' ? 0x111419 : 0xffffff,
      roughness: 0.25,
      metalness: 0.4
    });
    for (const sx of [-0.17, 0.17]) {
      const hoodStripe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.02, length * 0.34), stripeMat);
      hoodStripe.position.set(sx, 0.69, -halfL * 0.56);
      hoodStripe.rotation.x = 0.15;
      chassis.add(hoodStripe);
    }
  }

  // 4) Aggressive front splitter + grille intake
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(width + 0.12, 0.06, 0.42), carbonMat);
  splitter.position.set(0, 0.18, -halfL + 0.10);
  chassis.add(splitter);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(width * 0.68, 0.18, 0.12), carbonMat);
  grille.position.set(0, 0.32, -halfL + 0.04);
  chassis.add(grille);

  // Rear carbon diffuser
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.22, 0.22), carbonMat);
  diffuser.position.set(0, 0.28, halfL - 0.05);
  chassis.add(diffuser);
  for (let f = -2; f <= 2; f++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.20, 0.24), carbonMat);
    fin.position.set(f * 0.26, 0.26, halfL - 0.02);
    chassis.add(fin);
  }

  // 5) Model-specific Aero Wing / Shark Fin
  if (carDef.bodyStyle === 'track' || carDef.bodyStyle === 'hyper' || carDef.bodyStyle === 'prototype' || carDef.bodyStyle === 'coupe') {
    const wingW = carDef.bodyStyle === 'coupe' ? width * 0.82 : width * 1.02;
    const wingH = carDef.bodyStyle === 'track' || carDef.bodyStyle === 'prototype' ? height * 0.96 : height * 0.78;
    const wingChord = carDef.bodyStyle === 'coupe' ? 0.20 : 0.34;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(wingW, 0.05, wingChord), carbonMat);
    blade.position.set(0, wingH, halfL - 0.18);
    blade.rotation.x = 0.10;
    blade.castShadow = true;
    chassis.add(blade);

    // Wing endplates
    const endMat = carDef.bodyStyle === 'coupe' ? paintMat : accentMat;
    for (const side of [-1, 1]) {
      const endPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, wingChord + 0.08), endMat);
      endPlate.position.set(side * wingW * 0.5, wingH, halfL - 0.18);
      chassis.add(endPlate);

      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.04, wingH - 0.62, 0.14), carbonMat);
      pylon.position.set(side * (width * 0.26), 0.62 + (wingH - 0.62) * 0.5, halfL - 0.24);
      chassis.add(pylon);
    }
  }

  // Shark fin stabilizer for Prototype
  if (carDef.bodyStyle === 'prototype') {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 1.15), paintMat);
    fin.position.set(0, height * 0.92, halfL * 0.42);
    chassis.add(fin);
  }

  // 6) Glowing Front LED Headlights
  const headMat = new THREE.MeshBasicMaterial({ color: 0xf4faff });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.10), headMat);
    hl.position.set(side * (halfW - 0.32), 0.51, -halfL + 0.05);
    hl.rotation.y = side * 0.18;
    chassis.add(hl);

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedWhiteGlowTex,
      color: 0xeef6ff,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    glow.position.set(side * (halfW - 0.32), 0.51, -halfL - 0.06);
    glow.scale.set(0.85, 0.55, 1);
    chassis.add(glow);
  }

  // 7) Rear LED Taillights + Dynamic Brake Glow
  const tailMat = new THREE.MeshStandardMaterial({
    color: 0xff1f36,
    emissive: 0xff1a30,
    emissiveIntensity: 1.8,
    roughness: 0.2
  });
  const brakeGlowSprites = [];
  if (carDef.bodyStyle === 'hyper' || carDef.bodyStyle === 'prototype') {
    // Wrap-around cyberpunk/hypercar LED bar
    const bar = new THREE.Mesh(new THREE.BoxGeometry(width - 0.20, 0.07, 0.08), tailMat);
    bar.position.set(0, 0.58, halfL + 0.01);
    chassis.add(bar);
  }
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.09), tailMat);
    tl.position.set(side * (halfW - 0.34), 0.58, halfL + 0.01);
    chassis.add(tl);

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedRedGlowTex,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    sprite.position.set(side * (halfW - 0.34), 0.58, halfL + 0.14);
    sprite.scale.set(0.95, 0.65, 1);
    chassis.add(sprite);
    brakeGlowSprites.push(sprite);
  }

  // 8) Exhaust Nozzles & Layered Nitro Flame Cones
  const exhaustOffsets = (carDef.bodyStyle === 'hyper' || carDef.bodyStyle === 'muscle' || carDef.bodyStyle === 'prototype')
    ? [-0.52, -0.34, 0.34, 0.52]
    : [-0.46, 0.46];
  const pipeGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.22, 12);
  pipeGeo.rotateX(Math.PI / 2);
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0xb0bac8, metalness: 0.95, roughness: 0.2 });

  const nitroFlames = [];
  const outerFlameGeo = new THREE.ConeGeometry(0.11, 1.35, 10);
  outerFlameGeo.rotateX(Math.PI / 2);
  outerFlameGeo.translate(0, 0, 0.68);
  const innerFlameGeo = new THREE.ConeGeometry(0.06, 0.85, 8);
  innerFlameGeo.rotateX(Math.PI / 2);
  innerFlameGeo.translate(0, 0, 0.42);

  for (const ex of exhaustOffsets) {
    const pipe = new THREE.Mesh(pipeGeo, pipeMat);
    pipe.position.set(ex, 0.28, halfL + 0.03);
    chassis.add(pipe);

    const flameGroup = new THREE.Group();
    flameGroup.position.set(ex, 0.28, halfL + 0.08);
    flameGroup.visible = false;

    const outer = new THREE.Mesh(outerFlameGeo, new THREE.MeshBasicMaterial({
      color: 0x00d9ff,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    const inner = new THREE.Mesh(innerFlameGeo, new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: sharedCyanGlowTex,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    }));
    halo.scale.set(0.75, 0.75, 1);
    halo.position.z = 0.22;

    flameGroup.add(outer, inner, halo);
    chassis.add(flameGroup);
    nitroFlames.push(flameGroup);
  }

  // 9) Wheels (front axle steers, all 4 spin)
  const wheelRadius = 0.36;
  const frontZ = -halfL + 0.88;
  const rearZ = halfL - 0.90;
  const trackX = halfW - 0.08;
  const caliperColor = carDef.accentHex === 0xffb300 ? 0xffb300 : 0xff2b3d;

  const frontLeft = buildWheel(wheelRadius, 0.28, caliperColor);
  frontLeft.pivot.position.set(-trackX, wheelRadius, frontZ);
  const frontRight = buildWheel(wheelRadius, 0.28, caliperColor);
  frontRight.pivot.position.set(trackX, wheelRadius, frontZ);
  const rearLeft = buildWheel(wheelRadius + 0.02, 0.32, caliperColor);
  rearLeft.pivot.position.set(-trackX - 0.01, wheelRadius + 0.02, rearZ);
  const rearRight = buildWheel(wheelRadius + 0.02, 0.32, caliperColor);
  rearRight.pivot.position.set(trackX + 0.01, wheelRadius + 0.02, rearZ);

  root.add(frontLeft.pivot, frontRight.pivot, rearLeft.pivot, rearRight.pivot);

  // 10) White LED Reverse Backup Lights + Roof Aero Antenna
  const revMat = new THREE.MeshStandardMaterial({
    color: 0xe6f2ff,
    emissive: 0xffffff,
    emissiveIntensity: 0.0,
    roughness: 0.2
  });
  for (const side of [-1, 1]) {
    const rl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.08), revMat);
    rl.position.set(side * 0.28, 0.44, halfL + 0.015);
    chassis.add(rl);
  }
  const antenna = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.11, 0.22), carbonMat);
  antenna.position.set(0, height + 0.04, 0.35);
  chassis.add(antenna);

  // 11) Ground Contact Shadow + Subtle Accent Underglow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(width + 0.85, length + 0.95),
    new THREE.MeshBasicMaterial({
      map: sharedShadowTex,
      transparent: true,
      opacity: 0.78,
      depthWrite: false
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  const underglowMat = new THREE.MeshBasicMaterial({
    map: sharedCyanGlowTex,
    color: carDef.accentHex,
    transparent: true,
    opacity: 0.26,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const underglow = new THREE.Mesh(new THREE.PlaneGeometry(width + 0.5, length + 0.2), underglowMat);
  underglow.rotation.x = -Math.PI / 2;
  underglow.position.y = 0.03;
  root.add(underglow);

  return {
    root,
    chassis,
    paintMat,
    tailMat,
    revMat,
    underglowMat,
    brakeGlowSprites,
    nitroFlames,
    frontWheels: [frontLeft, frontRight],
    allWheels: [frontLeft, frontRight, rearLeft, rearRight],
    setPaint(p) {
      paintMat.color.setHex(p.hex);
      paintMat.metalness = p.metalness;
      paintMat.roughness = p.roughness;
    },
    setBraking(isBraking) {
      tailMat.emissiveIntensity = isBraking ? 4.2 : 1.7;
      for (const s of brakeGlowSprites) {
        s.material.opacity = isBraking ? 0.95 : 0.45;
        s.scale.set(isBraking ? 1.55 : 0.9, isBraking ? 1.05 : 0.6, 1);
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
          const pulse = 0.85 + Math.sin(time * 48 + i * 2.1) * 0.28;
          f.scale.set(0.95 + (pulse - 0.85) * 0.4, 0.95, pulse * 1.15);
        }
      }
      underglowMat.opacity = active ? 0.58 : 0.24;
    }
  };
}
