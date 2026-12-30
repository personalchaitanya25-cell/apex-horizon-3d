import * as THREE from 'three';
import { createBuildingMaterialMaps } from './textures.js';
import { getPBRKit } from './pbrKit.js';

/**
 * Shared reusable modern architecture palette & factory used across
 * Endless Highway, Race Circuit, and Apex Bay Open World.
 * - 6 realistic modern PBR facade materials (curtain-wall glass, limestone, obsidian,
 *   silver-teal, white precast concrete, muted terracotta)
 * - World-proportional UV geometry cache so windows stay crisp & unstretched at every scale
 * - Detailed ground storefront podiums with columns, glass balcony railings,
 *   recessed rooftop parapets, elevator cores, HVAC housings, spires & skyline silhouettes
 * - Lightweight shared materials & quantized geometries optimized for Android mobile GPUs
 */
export function createArchitectureKit() {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(-0.5, -0.5);
  wedgeShape.lineTo(0.5, -0.5);
  wedgeShape.lineTo(0.5, 0.5);
  wedgeShape.closePath();
  const unitWedge = new THREE.ExtrudeGeometry(wedgeShape, { depth: 1, bevelEnabled: false });
  unitWedge.translate(0, 0, -0.5);

  // Small quantized caches so every tower keeps realistic window aspect ratios without memory bloat
  const boxCache = new Map();
  const cylCache = new Map();
  const TILE_W = 14; // ~14m facade width per texture repeat
  const TILE_H = 16; // ~16m (~4-5 floors) per texture repeat

  function getFacadeBox(w, h, d) {
    const qw = Math.max(4, Math.round(w / 4) * 4);
    const qh = Math.max(6, Math.round(h / 6) * 6);
    const qd = Math.max(4, Math.round(d / 4) * 4);
    const key = `${qw}x${qh}x${qd}`;
    if (boxCache.has(key)) return boxCache.get(key);

    const geo = new THREE.BoxGeometry(1, 1, 1);
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const nx = Math.abs(norm.getX(i));
      const ny = Math.abs(norm.getY(i));
      if (ny > 0.5) {
        // Keep top/bottom flat (no windows mapped onto roof deck!)
        uv.setXY(i, 0.02, 0.02);
      } else if (nx > 0.5) {
        const u = (pos.getZ(i) + 0.5) * (qd / TILE_W);
        const v = (pos.getY(i) + 0.5) * (qh / TILE_H);
        uv.setXY(i, u, v);
      } else {
        const u = (pos.getX(i) + 0.5) * (qw / TILE_W);
        const v = (pos.getY(i) + 0.5) * (qh / TILE_H);
        uv.setXY(i, u, v);
      }
    }
    uv.needsUpdate = true;
    boxCache.set(key, geo);
    return geo;
  }

  function getFacadeCyl(diameter, h) {
    const qd = Math.max(6, Math.round(diameter / 4) * 4);
    const qh = Math.max(8, Math.round(h / 6) * 6);
    const key = `c${qd}x${qh}`;
    if (cylCache.has(key)) return cylCache.get(key);

    const geo = new THREE.CylinderGeometry(0.5, 0.5, 1, 20);
    const norm = geo.attributes.normal;
    const uv = geo.attributes.uv;
    const uScale = Math.max(2, Math.round((Math.PI * qd) / TILE_W));
    const vScale = qh / TILE_H;
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(norm.getY(i)) > 0.5) {
        uv.setXY(i, 0.02, 0.02);
      } else {
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
    }
    uv.needsUpdate = true;
    cylCache.set(key, geo);
    return geo;
  }

  // Build 6 cohesive PBR facade materials
  const facadeMats = [];
  const matSpecs = [
    { env: 1.15, norm: 0.28 }, // 0: Sapphire low-E curtain-wall glass
    { env: 0.90, norm: 0.36 }, // 1: Warm limestone & bronze glazing (dielectric stone!)
    { env: 1.20, norm: 0.26 }, // 2: Obsidian steel & smoked glass
    { env: 1.12, norm: 0.28 }, // 3: Silver-teal sea glass high-rise
    { env: 0.85, norm: 0.34 }, // 4: Modern white precast residential (dielectric concrete!)
    { env: 0.82, norm: 0.38 }  // 5: Warm muted terracotta brick apartment (dielectric masonry!)
  ];
  for (let i = 0; i < 6; i++) {
    const maps = createBuildingMaterialMaps(i);
    const sp = matSpecs[i];
    const mat = new THREE.MeshStandardMaterial({
      map: maps.colorMap,
      emissive: 0xffffff,
      emissiveMap: maps.emissiveMap,
      emissiveIntensity: 0.46,
      roughnessMap: maps.roughMap,
      metalnessMap: maps.metalMap,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(sp.norm, sp.norm),
      aoMap: maps.aoMap,
      aoMapIntensity: 0.65,
      roughness: 1.0,
      metalness: 1.0,
      envMapIntensity: sp.env
    });
    // Real rendering-pipeline ground contact AO: gently grounds building bases into sidewalks (y=0..4.8m)
    mat.customProgramCacheKey = () => 'bldg-ground-ao-v1';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vBldgWorldY;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvBldgWorldY = (modelMatrix * vec4(transformed, 1.0)).y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vBldgWorldY;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float baseAo = mix(0.62, 1.0, smoothstep(0.0, 4.8, vBldgWorldY));
          diffuseColor.rgb *= baseAo;`
        );
    };
    facadeMats.push(mat);
  }

  const pbr = getPBRKit();
  const trimDarkMat = new THREE.MeshStandardMaterial({
    color: 0x242c38, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.16, 0.16),
    roughnessMap: pbr.brushedRoughMap, metalness: 0.72, roughness: 0.45, envMapIntensity: 1.15
  });
  const trimLightMat = new THREE.MeshStandardMaterial({
    color: 0xc0c8d2, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: pbr.concreteRoughMap, metalness: 0.05, roughness: 0.88, envMapIntensity: 0.75
  });
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xbac4d0, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.16, 0.16),
    roughnessMap: pbr.brushedRoughMap, metalness: 0.82, roughness: 0.35, envMapIntensity: 1.25
  });
  const roofDeckMat = new THREE.MeshStandardMaterial({
    color: 0x282e38, normalMap: pbr.concreteNormalMap, normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: pbr.concreteRoughMap, metalness: 0.0, roughness: 0.94, envMapIntensity: 0.65
  });
  const hvacMat = new THREE.MeshStandardMaterial({
    color: 0x626c7a, normalMap: pbr.corrugatedNormalMap, normalScale: new THREE.Vector2(0.26, 0.26),
    metalness: 0.62, roughness: 0.48, envMapIntensity: 1.0
  });
  const awningMat = new THREE.MeshStandardMaterial({
    color: 0x1a222e, normalMap: pbr.brushedNormalMap, normalScale: new THREE.Vector2(0.14, 0.14),
    metalness: 0.72, roughness: 0.38, envMapIntensity: 1.1
  });
  const balconyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x3b586e,
    metalness: 0.65,
    roughness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0.58,
    envMapIntensity: 1.15
  });
  const lobbyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162230,
    emissive: 0x2a1e12,
    emissiveIntensity: 0.20,
    metalness: 0.55,
    roughness: 0.16,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.10
  });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
  const skyBandCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.78 });
  const skyBandAmber = new THREE.MeshBasicMaterial({ color: 0xffbe42, transparent: true, opacity: 0.78 });

  /**
   * Adds a recessed dark roof membrane, raised parapet frame, elevator core penthouse,
   * louvered HVAC cooling housings, and optional spire/beacon.
   */
  function addRooftopStructures(group, w, yTop, d, seed = 0, addSpire = false) {
    // Dark weatherproof roof deck inset cleanly inside parapet
    const deck = new THREE.Mesh(unitBox, roofDeckMat);
    deck.scale.set(w * 0.96, 0.28, d * 0.96);
    deck.position.y = yTop + 0.08;
    group.add(deck);

    // Architectural parapet perimeter wall rim (4 slim strips)
    const rimMat = (seed % 2 === 0) ? trimDarkMat : trimLightMat;
    const pH = 0.95;
    const pT = 0.45;
    for (const sz of [-1, 1]) {
      const bar = new THREE.Mesh(unitBox, rimMat);
      bar.scale.set(w + 0.35, pH, pT);
      bar.position.set(0, yTop + pH * 0.5, sz * (d * 0.5));
      group.add(bar);
    }
    for (const sx of [-1, 1]) {
      const bar = new THREE.Mesh(unitBox, rimMat);
      bar.scale.set(pT, pH, d + 0.35);
      bar.position.set(sx * (w * 0.5), yTop + pH * 0.5, 0);
      group.add(bar);
    }

    // Elevated elevator / stairwell penthouse core
    const coreW = Math.max(2.6, w * 0.34);
    const coreD = Math.max(2.6, d * 0.34);
    const coreH = 2.4 + (seed % 3) * 0.9;
    const core = new THREE.Mesh(unitBox, trimDarkMat);
    core.scale.set(coreW, coreH, coreD);
    core.position.set((seed % 2 === 0 ? -1 : 1) * w * 0.14, yTop + coreH * 0.5, 0);
    group.add(core);

    // Louvered HVAC mechanical units beside core
    const hvacCount = (seed % 2) + 1;
    for (let k = 0; k < hvacCount; k++) {
      const box = new THREE.Mesh(unitBox, hvacMat);
      box.scale.set(Math.max(1.3, w * 0.18), 1.35, Math.max(1.3, d * 0.18));
      box.position.set(
        (seed % 2 === 0 ? 1 : -1) * w * 0.22,
        yTop + 0.72,
        (k - (hvacCount - 1) * 0.5) * d * 0.26
      );
      group.add(box);
    }

    if (addSpire) {
      const spireH = 7.5 + (seed % 3) * 2.5;
      const sx = (seed % 2 === 0 ? -1 : 1) * w * 0.14;
      const spire = new THREE.Mesh(unitBox, steelMat);
      spire.scale.set(0.26, spireH, 0.26);
      spire.position.set(sx, yTop + coreH + spireH * 0.5, 0);
      group.add(spire);
      const bcn = new THREE.Mesh(unitBox, beaconMat);
      bcn.scale.set(0.52, 0.52, 0.52);
      bcn.position.set(sx, yTop + coreH + spireH + 0.26, 0);
      group.add(bcn);
    }
  }

  /**
   * Builds a double-height architectural storefront podium with recessed reflective
   * glass, overhanging metal canopy, and evenly spaced structural lobby columns.
   */
  function addStorefrontPodium(group, w, d) {
    const pw = w + 0.7;
    const pd = d + 0.7;
    const lobbyH = 3.8;

    // Recessed glossy lobby glazing core
    const lobby = new THREE.Mesh(unitBox, lobbyGlassMat);
    lobby.scale.set(pw - 0.35, lobbyH - 0.3, pd - 0.35);
    lobby.position.y = (lobbyH - 0.3) * 0.5;
    group.add(lobby);

    // Overhanging metal entrance canopy slab
    const canopy = new THREE.Mesh(unitBox, awningMat);
    canopy.scale.set(pw + 1.1, 0.36, pd + 1.1);
    canopy.position.y = lobbyH;
    group.add(canopy);

    // Dark plinth curb at street level
    const plinth = new THREE.Mesh(unitBox, trimDarkMat);
    plinth.scale.set(pw + 0.15, 0.42, pd + 0.15);
    plinth.position.y = 0.21;
    group.add(plinth);

    // Perimeter lobby columns (front/back + sides) for real architectural depth
    const colCountX = Math.max(3, Math.floor(pw / 4.2));
    for (let i = 0; i <= colCountX; i++) {
      const cx = -pw * 0.5 + (i / colCountX) * pw;
      for (const sz of [-1, 1]) {
        const col = new THREE.Mesh(unitBox, trimDarkMat);
        col.scale.set(0.46, lobbyH, 0.46);
        col.position.set(cx, lobbyH * 0.5, sz * (pd * 0.5));
        group.add(col);
      }
    }
  }

  /**
   * Builds a rich multi-part modern building inside a THREE.Group grounded at y = 0.
   */
  function buildBuilding(w, h, d, variant = 0, archStyle = variant % 6) {
    const group = new THREE.Group();
    const matIdx = variant % facadeMats.length;
    const mat = facadeMats[matIdx];
    const trimMat = (variant % 2 === 0) ? trimDarkMat : trimLightMat;
    const accent = (variant % 2 === 0) ? skyBandCyan : skyBandAmber;

    if (w >= 8 && d >= 8) {
      addStorefrontPodium(group, w, d);
    }

    if (archStyle === 0) {
      // Stepped 3-tier modern setback glass skyscraper
      const h1 = h * 0.62;
      const h2 = h * 0.24;
      const h3 = h * 0.14;
      const lower = new THREE.Mesh(getFacadeBox(w, h1, d), mat);
      lower.scale.set(w, h1, d);
      lower.position.y = h1 * 0.5;
      group.add(lower);

      const cornice1 = new THREE.Mesh(unitBox, trimMat);
      cornice1.scale.set(w + 0.65, 0.55, d + 0.65);
      cornice1.position.y = h1;
      group.add(cornice1);

      const w2 = w * 0.80;
      const d2 = d * 0.80;
      const mid = new THREE.Mesh(getFacadeBox(w2, h2, d2), mat);
      mid.scale.set(w2, h2, d2);
      mid.position.y = h1 + h2 * 0.5;
      group.add(mid);

      const cornice2 = new THREE.Mesh(unitBox, trimMat);
      cornice2.scale.set(w2 + 0.55, 0.48, d2 + 0.55);
      cornice2.position.y = h1 + h2;
      group.add(cornice2);

      const w3 = w * 0.58;
      const d3 = d * 0.58;
      const upper = new THREE.Mesh(getFacadeBox(w3, h3, d3), mat);
      upper.scale.set(w3, h3, d3);
      upper.position.y = h1 + h2 + h3 * 0.5;
      group.add(upper);

      const band = new THREE.Mesh(unitBox, accent);
      band.scale.set(w3 + 0.25, 0.30, d3 + 0.25);
      band.position.y = h - 0.5;
      group.add(band);

      addRooftopStructures(group, w3, h, d3, variant, h > 28);
    } else if (archStyle === 1) {
      // Grounded cantilevered tower with exoskeleton steel fins & recessed transfer floor
      const baseW = w * 0.88;
      const shaftH = h * 0.72;
      const shaft = new THREE.Mesh(getFacadeBox(baseW, shaftH, d), mat);
      shaft.scale.set(baseW, shaftH, d);
      shaft.position.y = shaftH * 0.5;
      group.add(shaft);

      // Recessed dark steel transfer floor under the cantilever so upper block never looks floating
      const transfer = new THREE.Mesh(unitBox, trimDarkMat);
      transfer.scale.set(w * 0.96, 1.4, d * 0.98);
      transfer.position.set(w * 0.03, shaftH + 0.65, 0);
      group.add(transfer);

      const crownW = w * 1.06;
      const crownD = d * 1.02;
      const crownH = h * 0.28;
      const crown = new THREE.Mesh(getFacadeBox(crownW, crownH, crownD), mat);
      crown.scale.set(crownW, crownH, crownD);
      crown.position.set(w * 0.05, shaftH + crownH * 0.5, 0);
      group.add(crown);

      // Continuous exoskeleton vertical steel mullions anchoring the cantilever to ground
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const fin = new THREE.Mesh(unitBox, trimLightMat);
          fin.scale.set(0.48, h + 0.4, 0.68);
          fin.position.set(sx * baseW * 0.50, h * 0.5, sz * d * 0.48);
          group.add(fin);
        }
      }

      const roofBand = new THREE.Mesh(unitBox, accent);
      roofBand.scale.set(crownW + 0.22, 0.28, crownD + 0.22);
      roofBand.position.set(w * 0.05, h - 0.55, 0);
      group.add(roofBand);

      addRooftopStructures(group, crownW * 0.88, h, crownD * 0.88, variant + 1, false);
    } else if (archStyle === 2) {
      // Sleek curved cylindrical glass landmark with vertical anodized fins & glass crown drum
      const diam = Math.min(w, d);
      const cyl = new THREE.Mesh(getFacadeCyl(diam, h), facadeMats[variant % 2 === 0 ? 0 : 3]);
      cyl.scale.set(diam, h, diam);
      cyl.position.y = h * 0.5;
      group.add(cyl);

      // 6 slim radial vertical blade fins catching sunset/day highlights
      for (let f = 0; f < 6; f++) {
        const ang = (f / 6) * Math.PI * 2;
        const fin = new THREE.Mesh(unitBox, trimLightMat);
        fin.scale.set(0.28, h * 0.96, 0.72);
        fin.position.set(Math.cos(ang) * (diam * 0.51), h * 0.48, Math.sin(ang) * (diam * 0.51));
        fin.rotation.y = -ang + Math.PI * 0.5;
        group.add(fin);
      }

      const halo = new THREE.Mesh(unitCyl, trimLightMat);
      halo.scale.set(diam * 1.05, 0.68, diam * 1.05);
      halo.position.y = h + 0.1;
      group.add(halo);

      const glowRing = new THREE.Mesh(unitCyl, accent);
      glowRing.scale.set(diam * 1.06, 0.24, diam * 1.06);
      glowRing.position.y = h - 0.55;
      group.add(glowRing);

      const crownDrum = new THREE.Mesh(unitCyl, trimDarkMat);
      crownDrum.scale.set(diam * 0.66, 2.5, diam * 0.66);
      crownDrum.position.y = h + 1.3;
      group.add(crownDrum);

      if (h > 26) {
        const spire = new THREE.Mesh(unitBox, steelMat);
        spire.scale.set(0.24, 8.5, 0.24);
        spire.position.y = h + 6.6;
        group.add(spire);
        const bcn = new THREE.Mesh(unitBox, beaconMat);
        bcn.scale.set(0.5, 0.5, 0.5);
        bcn.position.y = h + 11.0;
        group.add(bcn);
      }
    } else if (archStyle === 3) {
      // Asymmetric twin-wing financial tower with glazed suspended skybridge
      const wingW = w * 0.42;
      const hA = h;
      const hB = h * 0.84;
      const wingL = new THREE.Mesh(getFacadeBox(wingW, hA, d), mat);
      wingL.scale.set(wingW, hA, d);
      wingL.position.set(-w * 0.28, hA * 0.5, 0);
      group.add(wingL);

      const wingR = new THREE.Mesh(getFacadeBox(wingW, hB, d), mat);
      wingR.scale.set(wingW, hB, d);
      wingR.position.set(w * 0.28, hB * 0.5, 0);
      group.add(wingR);

      // Glazed suspended skybridge (facade glass core + dark structural top/bottom beams)
      const bridgeY = h * 0.60;
      const bridgeW = w * 0.26;
      const bridgeGlass = new THREE.Mesh(getFacadeBox(bridgeW, 3.2, d * 0.58), mat);
      bridgeGlass.scale.set(bridgeW, 3.2, d * 0.58);
      bridgeGlass.position.y = bridgeY;
      group.add(bridgeGlass);
      for (const sy of [-1.75, 1.75]) {
        const deck = new THREE.Mesh(unitBox, trimDarkMat);
        deck.scale.set(bridgeW + 0.3, 0.38, d * 0.62);
        deck.position.y = bridgeY + sy;
        group.add(deck);
      }

      // Slim vertical atrium accent line
      const vertFin = new THREE.Mesh(unitBox, accent);
      vertFin.scale.set(0.24, h * 0.86, 0.24);
      vertFin.position.set(0, h * 0.43, d * 0.50);
      group.add(vertFin);

      const mast = new THREE.Mesh(unitBox, steelMat);
      mast.scale.set(0.26, 7.2, 0.26);
      mast.position.set(-w * 0.28, hA + 3.6, 0);
      group.add(mast);
      const bcn = new THREE.Mesh(unitBox, beaconMat);
      bcn.scale.set(0.48, 0.48, 0.48);
      bcn.position.set(-w * 0.28, hA + 7.4, 0);
      group.add(bcn);
    } else if (archStyle === 4) {
      // Luxury modern residential tower with floor slabs & translucent glass balcony railings!
      const coreMat = facadeMats[variant % 2 === 0 ? 4 : 5];
      const core = new THREE.Mesh(getFacadeBox(w, h, d), coreMat);
      core.scale.set(w, h, d);
      core.position.y = h * 0.5;
      group.add(core);

      // Wrap balconies every ~4.6m vertically with slim concrete slab + tinted glass balustrade
      const stepH = 4.6;
      const levels = Math.min(9, Math.max(2, Math.floor((h - 4.2) / stepH)));
      const bw = w + 1.25;
      const bd = d + 1.25;
      for (let s = 1; s <= levels; s++) {
        const sy = 3.8 + s * stepH;
        if (sy > h - 1.2) break;
        const slab = new THREE.Mesh(unitBox, trimLightMat);
        slab.scale.set(bw, 0.30, bd);
        slab.position.y = sy;
        group.add(slab);

        // Sleek translucent glass balcony railing around slab perimeter
        const rail = new THREE.Mesh(unitBox, balconyGlassMat);
        rail.scale.set(bw - 0.12, 0.85, bd - 0.12);
        rail.position.y = sy + 0.56;
        group.add(rail);
      }

      addRooftopStructures(group, w, h, d, variant + 2, false);
    } else {
      // Contemporary slanted-crown landmark glass skyscraper
      const baseH = h * 0.80;
      const body = new THREE.Mesh(getFacadeBox(w, baseH, d), mat);
      body.scale.set(w, baseH, d);
      body.position.y = baseH * 0.5;
      group.add(body);

      const slopeH = h * 0.22;
      const roof = new THREE.Mesh(unitWedge, mat);
      roof.scale.set(w, slopeH, d);
      roof.position.y = baseH + slopeH * 0.5;
      group.add(roof);

      const crownLine = new THREE.Mesh(unitBox, accent);
      crownLine.scale.set(0.32, slopeH + 0.4, d + 0.18);
      crownLine.position.set(w * 0.49, baseH + slopeH * 0.5, 0);
      group.add(crownLine);

      const crownCap = new THREE.Mesh(unitBox, trimDarkMat);
      crownCap.scale.set(w * 0.30, 0.65, d + 0.25);
      crownCap.position.set(w * 0.36, h + 0.1, 0);
      group.add(crownCap);

      const spire = new THREE.Mesh(unitBox, steelMat);
      spire.scale.set(0.26, 8.8, 0.26);
      spire.position.set(w * 0.36, h + 4.4, 0);
      group.add(spire);
      const bcn = new THREE.Mesh(unitBox, beaconMat);
      bcn.scale.set(0.48, 0.48, 0.48);
      bcn.position.set(w * 0.36, h + 9.0, 0);
      group.add(bcn);
    }

    // Enable real PCF soft shadow casting & receiving across every structural tower mesh!
    group.traverse((child) => {
      if (!child.isMesh) return;
      const mat = child.material;
      if (mat === beaconMat || mat === skyBandCyan || mat === skyBandAmber) return;
      child.castShadow = true;
      child.receiveShadow = true;
    });

    return group;
  }

  /**
   * Ultra-lightweight multi-tier distant skyline tower (2-4 meshes) replacing
   * flat solid silhouette blocks on the horizon with real stepped glass towers!
   */
  function buildSkylineTower(w, h, d, seed = 0) {
    const group = new THREE.Group();
    const mat = facadeMats[seed % facadeMats.length];
    const main = new THREE.Mesh(getFacadeBox(w, h, d), mat);
    main.scale.set(w, h, d);
    main.position.y = h * 0.5;
    group.add(main);

    if (seed % 3 !== 2) {
      const topH = h * 0.22;
      const top = new THREE.Mesh(getFacadeBox(w * 0.66, topH, d * 0.66), mat);
      top.scale.set(w * 0.66, topH, d * 0.66);
      top.position.y = h + topH * 0.5 - 0.5;
      group.add(top);

      if (h > 36) {
        const mast = new THREE.Mesh(unitBox, steelMat);
        mast.scale.set(0.4, 9.0, 0.4);
        mast.position.y = h + topH + 3.8;
        group.add(mast);
      }
    }
    return group;
  }

  function setEnvironment(cfg) {
    const isSunset = cfg.id === 'sunset';
    for (const fm of facadeMats) {
      fm.emissiveIntensity = isSunset ? 0.92 : 0.08;
    }
    skyBandCyan.opacity = isSunset ? 0.80 : 0.22;
    skyBandAmber.opacity = isSunset ? 0.80 : 0.22;
    lobbyGlassMat.emissiveIntensity = isSunset ? 0.82 : 0.06;
    balconyGlassMat.opacity = isSunset ? 0.48 : 0.58;
  }

  return {
    facadeMats,
    buildBuilding,
    buildSkylineTower,
    setEnvironment,
    trimDarkMat,
    trimLightMat,
    steelMat
  };
}
