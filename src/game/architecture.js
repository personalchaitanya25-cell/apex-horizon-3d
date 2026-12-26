import * as THREE from 'three';
import { createBuildingMaterialMaps } from './textures.js';

/**
 * Shared reusable modern architecture palette & factory used across
 * Endless Highway, Race Circuit, and Apex Bay Open World.
 * Generates 6 distinct architectural silhouettes with separated emissiveMap
 * (lit windows only), roughnessMap, and Sobel normalMap — zero duplicate allocations!
 */
export function createArchitectureKit() {
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 18);
  const wedgeShape = new THREE.Shape();
  wedgeShape.moveTo(-0.5, -0.5);
  wedgeShape.lineTo(0.5, -0.5);
  wedgeShape.lineTo(0.5, 0.5);
  wedgeShape.closePath();
  const unitWedge = new THREE.ExtrudeGeometry(wedgeShape, { depth: 1, bevelEnabled: false });
  unitWedge.translate(0, 0, -0.5);

  const facadeMats = [];
  for (let i = 0; i < 5; i++) {
    const maps = createBuildingMaterialMaps(i);
    const isGlass = i === 0 || i === 2 || i === 3;
    facadeMats.push(new THREE.MeshStandardMaterial({
      map: maps.colorMap,
      emissive: 0xffffff,
      emissiveMap: maps.emissiveMap,
      emissiveIntensity: 0.90,
      roughnessMap: maps.roughMap,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: isGlass ? 0.52 : 0.78,
      metalness: isGlass ? 0.68 : 0.22,
      envMapIntensity: isGlass ? 1.85 : 1.15
    }));
  }

  const trimDarkMat = new THREE.MeshStandardMaterial({ color: 0x242c38, metalness: 0.55, roughness: 0.42 });
  const trimLightMat = new THREE.MeshStandardMaterial({ color: 0xbac3cf, metalness: 0.48, roughness: 0.46 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xc8d2df, metalness: 0.85, roughness: 0.24, envMapIntensity: 1.5 });
  const hvacMat = new THREE.MeshStandardMaterial({ color: 0x56606e, metalness: 0.35, roughness: 0.65 });
  const awningMat = new THREE.MeshStandardMaterial({ color: 0x162230, metalness: 0.65, roughness: 0.32 });
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
  const skyBandCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.82 });
  const skyBandAmber = new THREE.MeshBasicMaterial({ color: 0xffb830, transparent: true, opacity: 0.82 });
  const lobbyGlowMat = new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.82 });

  const skyBands = [skyBandCyan, skyBandAmber, lobbyGlowMat];

  function addRooftopMechanicals(group, w, yTop, d, seed = 0) {
    const hvacCount = (seed % 2) + 1;
    for (let k = 0; k < hvacCount; k++) {
      const box = new THREE.Mesh(unitBox, hvacMat);
      box.scale.set(Math.max(1.2, w * 0.22), 1.4, Math.max(1.2, d * 0.22));
      box.position.set((k - (hvacCount - 1) * 0.5) * w * 0.30, yTop + 0.68, (seed % 3 - 1) * d * 0.14);
      group.add(box);
    }
  }

  function addStorefrontPodium(group, w, d) {
    const podium = new THREE.Mesh(unitBox, trimDarkMat);
    podium.scale.set(w + 1.0, 3.6, d + 1.0);
    podium.position.y = 1.7;
    group.add(podium);

    const glassStrip = new THREE.Mesh(unitBox, lobbyGlowMat);
    glassStrip.scale.set(w + 1.08, 1.35, d + 1.08);
    glassStrip.position.y = 1.4;
    group.add(glassStrip);

    const awning = new THREE.Mesh(unitBox, awningMat);
    awning.scale.set(w + 1.8, 0.28, d + 1.8);
    awning.position.y = 3.55;
    group.add(awning);
  }

  /**
   * Builds a rich multi-part modern building inside a THREE.Group grounded at y = 0.
   */
  function buildBuilding(w, h, d, variant = 0, archStyle = variant % 6) {
    const group = new THREE.Group();
    const mat = facadeMats[variant % facadeMats.length];
    const trimMat = (variant % 2 === 0) ? trimDarkMat : trimLightMat;
    const accent = (variant % 2 === 0) ? skyBandCyan : skyBandAmber;

    // Ground storefront podium (except ultra-narrow blocks)
    if (w >= 8 && d >= 8) {
      addStorefrontPodium(group, w, d);
    }

    if (archStyle === 0) {
      // Stepped setback modern skyscraper
      const h1 = h * 0.68;
      const h2 = h * 0.32;
      const lower = new THREE.Mesh(unitBox, mat);
      lower.scale.set(w, h1, d);
      lower.position.y = h1 * 0.5;
      group.add(lower);

      const cornice1 = new THREE.Mesh(unitBox, trimMat);
      cornice1.scale.set(w + 0.7, 0.7, d + 0.7);
      cornice1.position.y = h1;
      group.add(cornice1);

      const upper = new THREE.Mesh(unitBox, mat);
      upper.scale.set(w * 0.72, h2, d * 0.72);
      upper.position.y = h1 + h2 * 0.5;
      group.add(upper);

      const band = new THREE.Mesh(unitBox, accent);
      band.scale.set(w * 0.75, 0.42, d * 0.75);
      band.position.y = h - 0.5;
      group.add(band);

      const cap = new THREE.Mesh(unitBox, trimDarkMat);
      cap.scale.set(w * 0.52, 2.4, d * 0.52);
      cap.position.y = h + 1.2;
      group.add(cap);

      addRooftopMechanicals(group, w * 0.6, h, d * 0.6, variant);

      if (h > 26) {
        const spire = new THREE.Mesh(unitBox, steelMat);
        spire.scale.set(0.32, 9.5, 0.32);
        spire.position.y = h + 6.8;
        group.add(spire);
        const bcn = new THREE.Mesh(unitBox, beaconMat);
        bcn.scale.set(0.55, 0.55, 0.55);
        bcn.position.y = h + 11.6;
        group.add(bcn);
      }
    } else if (archStyle === 1) {
      // Cantilevered tower with structural exoskeleton vertical fins
      const baseW = w * 0.86;
      const shaft = new THREE.Mesh(unitBox, mat);
      shaft.scale.set(baseW, h, d);
      shaft.position.y = h * 0.5;
      group.add(shaft);

      // Projecting upper cantilevered glass crown
      const crown = new THREE.Mesh(unitBox, mat);
      crown.scale.set(w * 1.08, h * 0.28, d * 1.04);
      crown.position.set(w * 0.08, h * 0.82, 0);
      group.add(crown);

      const finMat = trimLightMat;
      for (const sx of [-1, 1]) {
        const fin = new THREE.Mesh(unitBox, finMat);
        fin.scale.set(0.55, h + 1.6, 0.9);
        fin.position.set(sx * baseW * 0.51, h * 0.5, d * 0.48);
        group.add(fin);
        const finB = new THREE.Mesh(unitBox, finMat);
        finB.scale.set(0.55, h + 1.6, 0.9);
        finB.position.set(sx * baseW * 0.51, h * 0.5, -d * 0.48);
        group.add(finB);
      }

      const roofBand = new THREE.Mesh(unitBox, accent);
      roofBand.scale.set(w * 1.10, 0.38, d * 1.06);
      roofBand.position.set(w * 0.08, h * 0.96, 0);
      group.add(roofBand);
      addRooftopMechanicals(group, w * 0.85, h, d * 0.85, variant + 1);
    } else if (archStyle === 2) {
      // Sleek curved cylindrical glass atrium skyscraper!
      const cyl = new THREE.Mesh(unitCyl, facadeMats[0]);
      cyl.scale.set(Math.min(w, d), h, Math.min(w, d));
      cyl.position.y = h * 0.5;
      group.add(cyl);

      const halo = new THREE.Mesh(unitCyl, trimLightMat);
      halo.scale.set(Math.min(w, d) * 1.06, 0.85, Math.min(w, d) * 1.06);
      halo.position.y = h + 0.1;
      group.add(halo);

      const glowRing = new THREE.Mesh(unitCyl, accent);
      glowRing.scale.set(Math.min(w, d) * 1.08, 0.35, Math.min(w, d) * 1.08);
      glowRing.position.y = h - 0.6;
      group.add(glowRing);

      const cap = new THREE.Mesh(unitCyl, trimDarkMat);
      cap.scale.set(Math.min(w, d) * 0.62, 2.2, Math.min(w, d) * 0.62);
      cap.position.y = h + 1.1;
      group.add(cap);
    } else if (archStyle === 3) {
      // Twin-wing financial tower with glowing central atrium sky-slit
      const wingW = w * 0.42;
      for (const side of [-1, 1]) {
        const wing = new THREE.Mesh(unitBox, mat);
        wing.scale.set(wingW, h * (side < 0 ? 1.0 : 0.88), d);
        wing.position.set(side * (w * 0.28), h * (side < 0 ? 0.5 : 0.44), 0);
        group.add(wing);
      }
      // Connecting skybridge
      const bridge = new THREE.Mesh(unitBox, trimDarkMat);
      bridge.scale.set(w * 0.28, 3.2, d * 0.62);
      bridge.position.y = h * 0.62;
      group.add(bridge);

      const vertFin = new THREE.Mesh(unitBox, accent);
      vertFin.scale.set(0.32, h * 0.92, 0.32);
      vertFin.position.set(0, h * 0.46, d * 0.52);
      group.add(vertFin);

      const mast = new THREE.Mesh(unitBox, steelMat);
      mast.scale.set(0.28, 6.5, 0.28);
      mast.position.set(-w * 0.28, h + 3.2, 0);
      group.add(mast);
      const bcn = new THREE.Mesh(unitBox, beaconMat);
      bcn.scale.set(0.5, 0.5, 0.5);
      bcn.position.set(-w * 0.28, h + 6.6, 0);
      group.add(bcn);
    } else if (archStyle === 4) {
      // Terraced stone/terracotta mid-rise with horizontal projecting balcony slabs!
      const core = new THREE.Mesh(unitBox, facadeMats[variant % 2 === 0 ? 1 : 4]);
      core.scale.set(w, h, d);
      core.position.y = h * 0.5;
      group.add(core);

      const slabs = Math.max(2, Math.floor(h / 5.5));
      for (let s = 1; s < slabs; s++) {
        const sy = (s / slabs) * h;
        const ledge = new THREE.Mesh(unitBox, trimLightMat);
        ledge.scale.set(w + 1.15, 0.42, d + 1.15);
        ledge.position.y = sy;
        group.add(ledge);
      }
      const parapet = new THREE.Mesh(unitBox, trimDarkMat);
      parapet.scale.set(w + 0.8, 0.9, d + 0.8);
      parapet.position.y = h + 0.25;
      group.add(parapet);
      addRooftopMechanicals(group, w * 0.72, h, d * 0.72, variant + 2);
    } else {
      // Contemporary slanted-crown landmark skyscraper
      const baseH = h * 0.82;
      const body = new THREE.Mesh(unitBox, mat);
      body.scale.set(w, baseH, d);
      body.position.y = baseH * 0.5;
      group.add(body);

      const slopeH = h * 0.22;
      const roof = new THREE.Mesh(unitWedge, mat);
      roof.scale.set(w, slopeH, d);
      roof.position.y = baseH + slopeH * 0.5;
      group.add(roof);

      const crownLine = new THREE.Mesh(unitBox, accent);
      crownLine.scale.set(0.45, slopeH + 0.5, d + 0.2);
      crownLine.position.set(w * 0.49, baseH + slopeH * 0.5, 0);
      group.add(crownLine);

      const spire = new THREE.Mesh(unitBox, steelMat);
      spire.scale.set(0.28, 8.0, 0.28);
      spire.position.set(w * 0.35, h + 4.0, 0);
      group.add(spire);
    }

    return group;
  }

  function setEnvironment(cfg) {
    const isSunset = cfg.id === 'sunset';
    for (const fm of facadeMats) {
      fm.emissiveIntensity = isSunset ? 0.92 : 0.10;
    }
    skyBandCyan.opacity = isSunset ? 0.85 : 0.25;
    skyBandAmber.opacity = isSunset ? 0.85 : 0.25;
    lobbyGlowMat.opacity = isSunset ? 0.85 : 0.18;
  }

  return {
    facadeMats,
    buildBuilding,
    setEnvironment,
    trimDarkMat,
    trimLightMat,
    steelMat
  };
}
