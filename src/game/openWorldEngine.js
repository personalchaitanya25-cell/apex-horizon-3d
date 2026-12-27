import * as THREE from 'three';
import {
  OW_BOUNDS,
  BAY_WATER,
  BRIDGE_Z_LIST,
  BRIDGE_X_START,
  BRIDGE_X_END,
  ROAD_SEGMENTS,
  LANE_OFFSET,
  PARK_RECT,
  FOUNTAIN,
  SIGNAL_INTERSECTIONS,
  BUILDINGS,
  TRAFFIC_LOOPS,
  SPEED_TRAPS,
  SPRINT_CHECKPOINTS,
  WORLD_COINS,
  getTrafficLightState,
  getGroundHeight,
  isOnRoad,
  getZoneName,
  toWorldMinimap
} from './openWorldMap.js';
import {
  createTerrainTexture,
  createGlowTexture,
  createCoinTexture,
  createCityRoadTextures,
  createCrosswalkTexture,
  createSidewalkTexture
} from './textures.js';
import { createWaterShaderMaterial, syncWaterUniforms } from './shaders.js';
import { createArchitectureKit } from './architecture.js';
import { buildSportsCar } from './carBuilder.js';
import { buildTrafficVehicle, buildParkedVehicle } from './trafficBuilder.js';
import { buildHumanNPC, animateHumanNPC } from './npcBuilder.js';
import {
  buildPetrolStation,
  buildServiceGarage,
  buildBusStop,
  buildStorefrontRow,
  buildParkBench,
  buildParkingLotPad,
  buildStreetSign,
  buildResidentialHouse
} from './cityProps.js';
import { ENVIRONMENTS, getCarById, getPaintById, getEffectiveCarStats } from './data.js';

export class OpenWorldController {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    this.active = false;
    this.built = false;
    this.time = 0;
    this.sessionCoins = 0;
    this.hudTimer = 0;

    // Player free-360° vehicle state
    this.player = null;
    this.px = 0;
    this.py = 0;
    this.pz = 42;
    this.heading = 0; // 0 = facing -Z (North down Main Ave!)
    this.speedMs = 0;
    this.steerAngle = 0;
    this.driftAngle = 0;
    this.wheelSpin = 0;
    this.nitro = 100;
    this.isNitro = false;
    this.isBraking = false;
    this.stuckTimer = 0;
    this.recoveryGhostTimer = 0;

    // Traffic lights visual refs, civilian traffic, pedestrians, coins, missions
    this.trafficLights = [];
    this.civilians = [];
    this.pedestrians = [];
    this.coins = [];
    this.trapCooldowns = new Map();
    this.lampGlowMats = [];
    this.buildingMats = [];
    this.waterMesh = null;

    // Optional Checkpoint Sprint mission state (never mandatory!)
    this.missionActive = false;
    this.missionIdx = 0;
    this.missionTimeMs = 0;
    this.missionBeacon = null;

    // Pre-allocated scratch vectors (zero GC per frame)
    this._camGoal = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
  }

  buildOnce() {
    if (this.built) return;
    this.built = true;

    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    // 1) Readable Coastal Terrain Ground (no double-darkening!)
    const terrainTex = createTerrainTexture();
    terrainTex.repeat.set(24, 24);
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      color: 0xaab8a6,
      roughness: 0.92,
      metalness: 0.02
    });
    const westGround = new THREE.Mesh(new THREE.PlaneGeometry(340, 440), this.terrainMat);
    westGround.rotation.x = -Math.PI / 2;
    westGround.position.set(-58, -0.05, 0);
    westGround.receiveShadow = true;

    const eastGround = new THREE.Mesh(new THREE.PlaneGeometry(110, 440), this.terrainMat);
    eastGround.rotation.x = -Math.PI / 2;
    eastGround.position.set(214, -0.05, 0);
    eastGround.receiveShadow = true;
    this.root.add(westGround, eastGround);

    // Distant coastal hill silhouettes & skyline horizon curtain around perimeter
    const hillGeo = new THREE.ConeGeometry(1, 1, 7);
    const hillMat = new THREE.MeshStandardMaterial({ color: 0x4b4254, roughness: 0.96 });
    const silBoxMat = new THREE.MeshStandardMaterial({ color: 0x3b3148, roughness: 0.85, metalness: 0.2 });
    this.hillMat = hillMat;
    this.silBoxMat = silBoxMat;
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2;
      const dist = 255 + (i % 3) * 28;
      const hill = new THREE.Mesh(hillGeo, hillMat);
      hill.scale.set(55 + (i % 4) * 18, 28 + (i % 5) * 12, 55 + (i % 3) * 14);
      hill.position.set(Math.cos(ang) * dist, 10, Math.sin(ang) * dist);
      this.root.add(hill);
    }
    // Shared modern architecture kit (reused for both skyline horizon & downtown blocks)
    this.archKit = createArchitectureKit();
    for (let i = 0; i < 16; i++) {
      const ang = -Math.PI * 0.8 + (i / 15) * Math.PI * 1.4;
      const sh = 26 + ((i * 19) % 48);
      const sw = 16 + (i % 3) * 6;
      const sil = this.archKit.buildSkylineTower(sw, sh, 16, i);
      sil.position.set(Math.cos(ang) * 238, -2, Math.sin(ang) * 225);
      this.root.add(sil);
    }

    // 2) Animated GLSL Coastal Bay Water Channel (Fresnel sky reflections, ripples, sun path & shoreline foam!)
    this.waterMat = createWaterShaderMaterial(ENVIRONMENTS.sunset);
    this.waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, 460, 1, 1), this.waterMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.set(136, -1.6, 0);
    this.root.add(this.waterMesh);

    // Concrete seawall embankments + sunlit paver waterfront boardwalk promenades + harbor rails & glowing bollards
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a93a0, roughness: 0.78 });
    const paverTex = createSidewalkTexture();
    paverTex.repeat.set(3, 60);
    const promenadeMat = new THREE.MeshStandardMaterial({ map: paverTex, color: 0xe6eaf0, roughness: 0.78 });
    const bollardMat = new THREE.MeshStandardMaterial({ color: 0x3b4454, metalness: 0.75, roughness: 0.35 });
    const bollardGlowMat = new THREE.MeshBasicMaterial({ color: 0xffd584 });
    const harborRailMat = new THREE.MeshStandardMaterial({ color: 0xc2ccd8, metalness: 0.78, roughness: 0.28 });

    for (const [sx, side] of [[BAY_WATER.minX - 1.2, -1], [BAY_WATER.maxX + 1.2, 1]]) {
      const bank = new THREE.Mesh(unitBox, wallMat);
      bank.scale.set(2.8, 2.8, 440);
      bank.position.set(sx, -1.1, 0);
      this.root.add(bank);

      // Sunlit concrete paver boardwalk promenade along bayfront
      const walk = new THREE.Mesh(unitBox, promenadeMat);
      walk.scale.set(9.5, 0.24, 420);
      walk.position.set(sx + side * 5.8, 0.06, 0);
      walk.receiveShadow = true;
      this.root.add(walk);

      // Harbor railing top rail
      const hRail = new THREE.Mesh(unitBox, harborRailMat);
      hRail.scale.set(0.14, 0.14, 420);
      hRail.position.set(sx + side * 1.1, 1.02, 0);
      this.root.add(hRail);

      // Waterfront bollards with warm glow caps every 24m
      for (let bz = -168; bz <= 168; bz += 24) {
        const post = new THREE.Mesh(unitBox, bollardMat);
        post.scale.set(0.28, 1.08, 0.28);
        post.position.set(sx + side * 1.1, 0.54, bz);
        const cap = new THREE.Mesh(unitBox, bollardGlowMat);
        cap.scale.set(0.22, 0.18, 0.22);
        cap.position.set(sx + side * 1.1, 1.14, bz);
        this.root.add(post, cap);
      }
    }

    // 3) PBR City Roads with Sobel normalMap + Shortcut + Crosswalks + Arched Suspension Bridges
    const cityMaps = createCityRoadTextures();
    this.roadMat = new THREE.MeshStandardMaterial({
      map: cityMaps.colorMap,
      roughnessMap: cityMaps.roughMap,
      normalMap: cityMaps.normalMap,
      normalScale: new THREE.Vector2(0.40, 0.40),
      roughness: 0.92,
      metalness: 0.05,
      envMapIntensity: 0.95,
      color: 0xe6eaf2
    });

    for (const seg of ROAD_SEGMENTS) {
      if (seg.kind === 'bridge') continue;
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) + seg.hw * 1.4;
      const ang = Math.atan2(dx, dz);

      const texClone = cityMaps.colorMap.clone();
      texClone.needsUpdate = true;
      texClone.repeat.set(1, Math.max(2, Math.round(len / 18)));
      const roughClone = cityMaps.roughMap.clone();
      roughClone.needsUpdate = true;
      roughClone.repeat.set(1, Math.max(2, Math.round(len / 18)));
      const normClone = cityMaps.normalMap.clone();
      normClone.needsUpdate = true;
      normClone.repeat.set(1, Math.max(2, Math.round(len / 18)));

      const mat = new THREE.MeshStandardMaterial({
        map: texClone,
        roughnessMap: roughClone,
        normalMap: normClone,
        normalScale: new THREE.Vector2(0.40, 0.40),
        roughness: 0.92,
        metalness: 0.05,
        envMapIntensity: 0.95,
        color: seg.kind === 'highway' ? 0xe0e6f0 : 0xe8edf5
      });

      const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(seg.hw * 2, len), mat);
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.rotation.z = ang;
      roadMesh.position.set((seg.x1 + seg.x2) * 0.5, seg.kind === 'shortcut' ? 0.04 : 0.02, (seg.z1 + seg.z2) * 0.5);
      roadMesh.receiveShadow = true;
      this.root.add(roadMesh);
    }

    // Matching dark asphalt intersection patches + crisp 4-way zebra crosswalks
    const asphaltPlain = new THREE.MeshStandardMaterial({
      color: 0x232831,
      roughness: 0.80,
      metalness: 0.06,
      envMapIntensity: 0.95
    });
    const crosswalkMat = new THREE.MeshBasicMaterial({
      map: createCrosswalkTexture(),
      transparent: true,
      opacity: 0.92,
      depthWrite: false
    });
    const crosswalkGeo = new THREE.PlaneGeometry(13.2, 2.4);
    for (const inter of SIGNAL_INTERSECTIONS) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(16.4, 16.4), asphaltPlain);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(inter.x, 0.035, inter.z);
      patch.receiveShadow = true;
      this.root.add(patch);

      for (const [cx, cz, ry] of [
        [0, -7.2, 0], [0, 7.2, 0], [-7.2, 0, Math.PI / 2], [7.2, 0, Math.PI / 2]
      ]) {
        const cw = new THREE.Mesh(crosswalkGeo, crosswalkMat);
        cw.rotation.x = -Math.PI / 2;
        cw.rotation.z = ry;
        cw.position.set(inter.x + cx, 0.042, inter.z + cz);
        this.root.add(cw);
      }
    }

    // Build BOTH Iconic Arched Suspension Bridges with Concrete Bay Piers, Truss Girders, Striped Deck, Main Cables & Hangers!
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xd8e1ec, metalness: 0.80, roughness: 0.24, envMapIntensity: 1.65 });
    const trussMat = new THREE.MeshStandardMaterial({ color: 0x8d99aa, metalness: 0.65, roughness: 0.36 });
    const pierMat = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, roughness: 0.72 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x5c6678, metalness: 0.65, roughness: 0.34 });
    const cableMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f6, metalness: 0.86, roughness: 0.20 });
    const deckSegs = 24;
    const bridgeSpan = BRIDGE_X_END - BRIDGE_X_START;
    const pylonTopY = 19.6;
    const pylonXs = [118, 154];
    const pylonGlowMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });

    const cableYAt = (x) => {
      if (x <= pylonXs[0]) {
        const t = (x - BRIDGE_X_START) / (pylonXs[0] - BRIDGE_X_START);
        return 1.2 + Math.pow(Math.max(0, t), 1.45) * (pylonTopY - 1.2);
      }
      if (x >= pylonXs[1]) {
        const t = (BRIDGE_X_END - x) / (BRIDGE_X_END - pylonXs[1]);
        return 1.2 + Math.pow(Math.max(0, t), 1.45) * (pylonTopY - 1.2);
      }
      const u = (x - pylonXs[0]) / (pylonXs[1] - pylonXs[0]) - 0.5;
      return 9.4 + (u * u) * 4 * (pylonTopY - 9.4);
    };

    for (const bz of BRIDGE_Z_LIST) {
      for (const cx of [89, 183]) {
        const apron = new THREE.Mesh(new THREE.PlaneGeometry(12, 15.2), asphaltPlain);
        apron.rotation.x = -Math.PI / 2;
        apron.position.set(cx, 0.03, bz);
        this.root.add(apron);
      }

      for (let i = 0; i < deckSegs; i++) {
        const x0 = BRIDGE_X_START + (i / deckSegs) * bridgeSpan;
        const x1 = BRIDGE_X_START + ((i + 1) / deckSegs) * bridgeSpan;
        const y0 = getGroundHeight(x0, bz);
        const y1 = getGroundHeight(x1, bz);
        const xm = (x0 + x1) * 0.5;
        const ym = (y0 + y1) * 0.5;
        const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.25;
        const slope = Math.atan2(y1 - y0, x1 - x0);

        // Readable asphalt road deck slab
        const slab = new THREE.Mesh(unitBox, asphaltPlain);
        slab.scale.set(segLen, 0.55, 15.4);
        slab.position.set(xm, ym - 0.26, bz);
        slab.rotation.z = slope;
        slab.receiveShadow = true;
        this.root.add(slab);

        // Bright steel underside deck girder fascia (replaces dark flat silhouette!)
        const girder = new THREE.Mesh(unitBox, trussMat);
        girder.scale.set(segLen, 0.92, 16.0);
        girder.position.set(xm, ym - 0.85, bz);
        girder.rotation.z = slope;
        this.root.add(girder);

        // Subtle crisp center stripe on bridge deck
        if (i % 2 === 0) {
          const dash = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: 0xf7ae12 }));
          dash.scale.set(segLen * 0.55, 0.05, 0.24);
          dash.position.set(xm, ym + 0.04, bz);
          dash.rotation.z = slope;
          this.root.add(dash);
        }

        const cy0 = cableYAt(x0);
        const cy1 = cableYAt(x1);
        const cLen = Math.hypot(x1 - x0, cy1 - cy0) + 0.1;
        const cSlope = Math.atan2(cy1 - cy0, x1 - x0);
        const cym = (cy0 + cy1) * 0.5;

        for (const side of [-1, 1]) {
          const r = new THREE.Mesh(unitBox, railMat);
          r.scale.set(segLen, 0.95, 0.45);
          r.position.set(xm, ym + 0.45, bz + side * 7.6);
          r.rotation.z = slope;
          this.root.add(r);

          const cab = new THREE.Mesh(unitBox, cableMat);
          cab.scale.set(cLen, 0.30, 0.30);
          cab.position.set(xm, cym, bz + side * 8.1);
          cab.rotation.z = cSlope;
          this.root.add(cab);

          if (i % 2 === 1 && cym - ym > 1.2) {
            const hangerH = cym - ym;
            const hanger = new THREE.Mesh(unitBox, cableMat);
            hanger.scale.set(0.12, hangerH, 0.12);
            hanger.position.set(xm, ym + hangerH * 0.5, bz + side * 8.1);
            this.root.add(hanger);
          }
        }
      }

      // Twin Suspension Towers + Concrete Water Foundation Piers + Glowing Cyan Crossbeams
      for (const px of pylonXs) {
        const pier = new THREE.Mesh(unitBox, pierMat);
        pier.scale.set(4.8, 7.2, 20.4);
        pier.position.set(px, -1.6, bz);
        this.root.add(pier);

        for (const side of [-1, 1]) {
          const pylon = new THREE.Mesh(unitBox, steelMat);
          pylon.scale.set(1.9, 22.5, 1.9);
          pylon.position.set(px, 9.8, bz + side * 8.1);
          this.root.add(pylon);
        }
        const cross = new THREE.Mesh(unitBox, steelMat);
        cross.scale.set(1.7, 1.4, 18.2);
        cross.position.set(px, 18.8, bz);
        this.root.add(cross);

        const crossMid = new THREE.Mesh(unitBox, steelMat);
        crossMid.scale.set(1.2, 0.9, 17.6);
        crossMid.position.set(px, 12.2, bz);
        this.root.add(crossMid);

        const b = new THREE.Mesh(unitBox, pylonGlowMat);
        b.scale.set(0.55, 0.55, 16.5);
        b.position.set(px, 19.9, bz);
        this.root.add(b);
      }
    }

    // 4) Central Bay Park Plaza + Stone Fountain with Animated Spray + Multi-tier Trees
    const parkGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(PARK_RECT.maxX - PARK_RECT.minX, PARK_RECT.maxZ - PARK_RECT.minZ),
      new THREE.MeshStandardMaterial({ color: 0x3b7d4e, roughness: 0.88 })
    );
    parkGrass.rotation.x = -Math.PI / 2;
    parkGrass.position.set(FOUNTAIN.x, 0.015, FOUNTAIN.z);
    parkGrass.receiveShadow = true;
    this.root.add(parkGrass);

    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(22, 28),
      new THREE.MeshStandardMaterial({ map: paverTex.clone(), color: 0xd8dee6, roughness: 0.78 })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(FOUNTAIN.x, 0.03, FOUNTAIN.z);
    plaza.receiveShadow = true;
    this.root.add(plaza);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xcbd3de, roughness: 0.65 });
    const fRim = new THREE.Mesh(new THREE.CylinderGeometry(FOUNTAIN.radius, FOUNTAIN.radius + 0.4, 0.95, 24), stoneMat);
    fRim.position.set(FOUNTAIN.x, 0.48, FOUNTAIN.z);
    const fWater = new THREE.Mesh(
      new THREE.CylinderGeometry(FOUNTAIN.radius - 0.6, FOUNTAIN.radius - 0.6, 0.98, 22),
      new THREE.MeshPhysicalMaterial({ color: 0x18b4e4, metalness: 0.35, roughness: 0.08, clearcoat: 1.0, envMapIntensity: 1.7 })
    );
    fWater.position.set(FOUNTAIN.x, 0.50, FOUNTAIN.z);
    const fSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.3, 4.2, 12), stoneMat);
    fSpire.position.set(FOUNTAIN.x, 2.2, FOUNTAIN.z);
    this.fountainJet = new THREE.Mesh(
      new THREE.ConeGeometry(0.85, 3.2, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xaef0ff, transparent: true, opacity: 0.52, side: THREE.DoubleSide, depthWrite: false })
    );
    this.fountainJet.rotation.x = Math.PI;
    this.fountainJet.position.set(FOUNTAIN.x, 5.2, FOUNTAIN.z);
    this.root.add(fRim, fWater, fSpire, this.fountainJet);

    // Lush multi-tier park & coastal waterfront boulevard trees
    const trunkGeo = new THREE.CylinderGeometry(0.20, 0.34, 4.2, 6);
    const canopyLowGeo = new THREE.ConeGeometry(2.5, 3.6, 7);
    const canopyMidGeo = new THREE.ConeGeometry(1.9, 3.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b4b30, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x2b7344, roughness: 0.78 });
    const leafAltMat = new THREE.MeshStandardMaterial({ color: 0x3b8a50, roughness: 0.76 });
    const treePositions = [
      [-64, 22], [-20, 22], [-64, 62], [-20, 62], [-64, 42], [-20, 42],
      [-42, -26], [-26, -42], [-58, -58], [-16, -70], [-70, -16],
      [102, -52], [102, -24], [102, 24], [102, 52],
      [172, -48], [172, 0], [172, 48], [202, -68], [202, 68],
      [-150, -68], [-150, 68], [-150, 0]
    ];
    for (let ti = 0; ti < treePositions.length; ti++) {
      const [tx, tz] = treePositions[ti];
      const sc = 0.88 + (ti % 3) * 0.14;
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.scale.set(sc, sc, sc);
      tr.position.set(tx, 2.1 * sc, tz);
      const cn1 = new THREE.Mesh(canopyLowGeo, ti % 2 === 0 ? leafMat : leafAltMat);
      cn1.scale.set(sc, sc, sc);
      cn1.position.set(tx, 4.2 * sc, tz);
      const cn2 = new THREE.Mesh(canopyMidGeo, leafAltMat);
      cn2.scale.set(sc, sc, sc);
      cn2.position.set(tx, 6.2 * sc, tz);
      this.root.add(tr, cn1, cn2);
    }

    // 5) 6-Style Varied Modern Architecture Downtown & Waterfront Towers (reusing shared archKit!)
    for (let bi = 0; bi < BUILDINGS.length; bi++) {
      const b = BUILDINGS[bi];
      const bGroup = this.archKit.buildBuilding(b.w, b.h, b.d, (b.variant + bi) % 6, bi % 6);
      bGroup.position.set(b.x, -0.05, b.z);
      this.root.add(bGroup);
    }

    // 6) Real Working Traffic Light Signals at all 9 City Intersections (shared halo material!)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, metalness: 0.76, roughness: 0.40 });
    const lampGlowTex = createGlowTexture('rgba(255,214,140,0.88)', 'rgba(255,150,50,0)');
    const sharedHaloMat = new THREE.SpriteMaterial({
      map: lampGlowTex, transparent: true, opacity: 0.58, blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.lampGlowMats.push(sharedHaloMat);

    for (const inter of SIGNAL_INTERSECTIONS) {
      const post = new THREE.Mesh(unitBox, poleMat);
      post.scale.set(0.32, 6.2, 0.32);
      post.position.set(inter.x + 8.6, 3.1, inter.z + 8.6);
      this.root.add(post);

      const armNS = new THREE.Mesh(unitBox, poleMat);
      armNS.scale.set(0.24, 0.24, 3.2);
      armNS.position.set(inter.x + 8.6, 5.9, inter.z + 7.2);
      this.root.add(armNS);

      const nsMat = new THREE.MeshBasicMaterial({ color: 0x10d884 });
      const ewMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });

      const nsOrb = new THREE.Mesh(unitBox, nsMat);
      nsOrb.scale.set(0.42, 0.42, 0.42);
      nsOrb.position.set(inter.x + 8.6, 5.55, inter.z + 6.2);
      const ewOrb = new THREE.Mesh(unitBox, ewMat);
      ewOrb.scale.set(0.42, 0.42, 0.42);
      ewOrb.position.set(inter.x + 6.2, 5.55, inter.z + 8.6);
      this.root.add(nsOrb, ewOrb);

      const halo = new THREE.Sprite(sharedHaloMat);
      halo.position.set(inter.x + 7.4, 6.5, inter.z + 7.4);
      halo.scale.set(5.4, 5.4, 1);
      this.root.add(halo);

      this.trafficLights.push({ inter, nsMat, ewMat });
    }

    // 7) Optional Speed Trap Gates (glowing neon cyan/amber highway arches!)
    const trapPillarMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.72 });
    const trapBeamMat = new THREE.MeshBasicMaterial({ color: 0xffb300 });
    for (const st of SPEED_TRAPS) {
      const g = new THREE.Group();
      const y = getGroundHeight(st.x, st.z);
      g.position.set(st.x, y, st.z);
      g.rotation.y = st.angle;
      for (const side of [-1, 1]) {
        const p = new THREE.Mesh(unitBox, trapPillarMat);
        p.scale.set(0.45, 7.2, 0.45);
        p.position.set(side * 8.2, 3.6, 0);
        g.add(p);
      }
      const beam = new THREE.Mesh(unitBox, trapBeamMat);
      beam.scale.set(16.8, 0.55, 0.45);
      beam.position.set(0, 7.2, 0);
      g.add(beam);
      this.root.add(g);
    }

    // 8) Optional Checkpoint Sprint Beacon (single reusable glowing cylinder!)
    this.missionBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(5.6, 5.6, 16, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x00e5ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false
      })
    );
    this.root.add(this.missionBeacon);
    this.placeMissionBeacon();

    // 9) Spinning Collectible Coins across the Open World
    const coinGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.16, 14);
    coinGeo.rotateX(Math.PI / 2);
    const coinMat = new THREE.MeshStandardMaterial({
      map: createCoinTexture(), color: 0xffd24d, emissive: 0xb87200, emissiveIntensity: 0.45, metalness: 0.85, roughness: 0.2
    });
    const coinHaloMat = new THREE.SpriteMaterial({
      map: createGlowTexture('rgba(255,214,64,0.85)', 'rgba(255,150,0,0)'),
      transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false
    });
    for (const cPos of WORLD_COINS) {
      const g = new THREE.Group();
      const mesh = new THREE.Mesh(coinGeo, coinMat);
      const halo = new THREE.Sprite(coinHaloMat);
      halo.scale.set(2.0, 2.0, 1);
      g.add(mesh, halo);
      const baseY = getGroundHeight(cPos.x, cPos.z) + 1.15;
      g.position.set(cPos.x, baseY, cPos.z);
      this.root.add(g);
      this.coins.push({ group: g, mesh, x: cPos.x, z: cPos.z, baseY, respawnTimer: 0 });
    }

    // 10) Living Open World Locations & Street Props (Petrol Station, Service Garage, Shopping Street, Bus Stops, Parking Lots, Benches, Residential, Signs)
    const fuelStation = buildPetrolStation();
    fuelStation.position.set(-126, 0, -122);
    this.root.add(fuelStation);

    const garage = buildServiceGarage();
    garage.position.set(-126, 0, 122);
    garage.rotation.y = Math.PI;
    this.root.add(garage);

    // Shopping Street concrete sidewalks flanking Main Avenue (so shops, bus stop & shoppers sit on real pavement!)
    const swTex = createSidewalkTexture();
    swTex.repeat.set(2, 18);
    const swMat = new THREE.MeshStandardMaterial({ map: swTex, color: 0xdce2ea, roughness: 0.84 });
    for (const [swX, swZ, swLen] of [
      [12.2, 42, 62],  // East Shopping Street South (STYLE/MARKET + Bus Stop)
      [12.2, -42, 62], // East Shopping Street North (CAFE/TECH)
      [-12.2, -42, 62] // West Downtown Sidewalk North
    ]) {
      const sw = new THREE.Mesh(new THREE.BoxGeometry(8.8, 0.12, swLen), swMat);
      sw.position.set(swX, -0.04, swZ);
      sw.receiveShadow = true;
      this.root.add(sw);
    }

    // Shopping Street Storefronts right along Main Avenue (visible immediately from player spawn!)
    const shopDefs = [
      { x: 18.5, z: -48, ry: -Math.PI / 2, label: 'CAFE',   color: 0xff6b35 },
      { x: 18.5, z: -36, ry: -Math.PI / 2, label: 'TECH',   color: 0x00b4d8 },
      { x: 18.5, z: 36,  ry: -Math.PI / 2, label: 'STYLE',  color: 0xe63946 },
      { x: 18.5, z: 48,  ry: -Math.PI / 2, label: 'MARKET', color: 0x2a9d8f }
    ];
    for (const sh of shopDefs) {
      const store = buildStorefrontRow(sh.label, sh.color);
      store.position.set(sh.x, 0, sh.z);
      store.rotation.y = sh.ry;
      this.root.add(store);
    }

    // 3 Glass Bus Stop Shelters at key avenues (with waiting NPCs!)
    const busStops = [
      { x: 10.2,  z: 22,  ry: -Math.PI / 2 },
      { x: -73.8, z: -42, ry: -Math.PI / 2 },
      { x: -42,   z: 73.2, ry: 0 }
    ];
    for (const bs of busStops) {
      const shelter = buildBusStop();
      shelter.position.set(bs.x, 0, bs.z);
      shelter.rotation.y = bs.ry;
      this.root.add(shelter);
    }

    // Central Park wooden benches facing the fountain plaza
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.25;
      const bench = buildParkBench();
      bench.position.set(FOUNTAIN.x + Math.cos(ang) * 14.5, 0, FOUNTAIN.z + Math.sin(ang) * 14.5);
      bench.rotation.y = Math.atan2(-Math.cos(ang), -Math.sin(ang));
      this.root.add(bench);
    }

    // Marked Asphalt Parking Lots + Parked Vehicles (zero headlight sprite overhead!)
    const parkLots = [
      { x: 204, z: 0,   w: 14, d: 24, ry: Math.PI / 2, stalls: 5 },
      { x: -42, z: 100, w: 22, d: 11, ry: 0,           stalls: 5 }
    ];
    for (const pl of parkLots) {
      const pad = buildParkingLotPad(pl.w, pl.d, pl.stalls);
      pad.position.set(pl.x, 0.03, pl.z);
      pad.rotation.z = pl.ry;
      this.root.add(pad);
    }

    const parkedDefs = [
      // At Petrol Station fuel bays
      { x: -129.2, z: -119.5, ry: Math.PI / 2, type: 'sedan' },
      { x: -122.8, z: -119.5, ry: Math.PI / 2, type: 'suv' },
      // At Service Garage apron
      { x: -120.5, z: 115, ry: 0, type: 'sports' },
      { x: -131.5, z: 115, ry: 0.15, type: 'motorcycle' },
      // At East Coastal Parking Lot
      { x: 204, z: -8, ry: Math.PI / 2, type: 'sports' },
      { x: 204, z: -3, ry: Math.PI / 2, type: 'suv' },
      { x: 204, z: 2,  ry: Math.PI / 2, type: 'sedan' },
      { x: 204, z: 7,  ry: Math.PI / 2, type: 'motorcycle' },
      // At Central Park South Parking Lot
      { x: -49, z: 100, ry: 0, type: 'hatch' },
      { x: -44, z: 100, ry: 0, type: 'sports' },
      { x: -39, z: 100, ry: 0, type: 'sedan' },
      { x: -34, z: 100, ry: 0, type: 'suv' }
    ];
    for (const pk of parkedDefs) {
      const v = buildParkedVehicle(pk.type);
      v.group.position.set(pk.x, 0, pk.z);
      v.group.rotation.y = pk.ry;
      this.root.add(v.group);
    }

    // Cozy Residential Townhouses along far west & coastal neighborhoods
    const houseDefs = [
      { x: -188, z: -112, ry: Math.PI / 2, wall: 0xd8cec0, roof: 0x7c3e32 },
      { x: -188, z: -134, ry: Math.PI / 2, wall: 0xe6dfd3, roof: 0x455a6e },
      { x: -188, z: 112,  ry: Math.PI / 2, wall: 0xd1d8dc, roof: 0x6b3a2e },
      { x: -188, z: 134,  ry: Math.PI / 2, wall: 0xe2d2bd, roof: 0x3b4e44 }
    ];
    for (const hd of houseDefs) {
      const h = buildResidentialHouse(hd.wall, hd.roof);
      h.position.set(hd.x, 0, hd.z);
      h.rotation.y = hd.ry;
      this.root.add(h);
    }

    // Street Signs (STOP, SPEED 60, PARKING)
    const signDefs = [
      { x: 9.8,  z: 9.8,   ry: 0, kind: 'stop' },
      { x: -9.8, z: -9.8,  ry: Math.PI, kind: 'stop' },
      { x: 9.8,  z: -74,   ry: 0, kind: 'speed' },
      { x: 176,  z: -24,   ry: -Math.PI / 2, kind: 'speed' },
      { x: 196,  z: -14,   ry: -Math.PI / 2, kind: 'parking' },
      { x: -54,  z: 94,    ry: 0, kind: 'parking' }
    ];
    for (const sd of signDefs) {
      const sg = buildStreetSign(sd.kind);
      sg.position.set(sd.x, 0, sd.z);
      sg.rotation.y = sd.ry;
      this.root.add(sg);
    }

    // 11) Realistic Articulated Human NPCs (Sidewalk Walkers, Crosswalk Crossers, Bus Stop Waiters, Park & Café Hangouts!)
    const propCycle = ['none', 'bag', 'none', 'coffee', 'backpack', 'none'];
    const addNpc = (cfg, seed) => {
      const prop = cfg.prop || propCycle[seed % propCycle.length];
      const npc = buildHumanNPC(seed, prop);
      npc.root.position.set(cfg.x, 0, cfg.z);
      if (cfg.yaw !== undefined) npc.root.rotation.y = cfg.yaw;
      this.root.add(npc.root);
      this.pedestrians.push({
        npc,
        kind: cfg.kind, // 'walk' | 'cross' | 'idle'
        path: cfg.path || null,
        inter: cfg.inter || null,
        axis: cfg.axis || 'ew',
        baseX: cfg.x,
        baseZ: cfg.z,
        x: cfg.x,
        z: cfg.z,
        yaw: cfg.yaw || 0,
        t: cfg.t ?? Math.random(),
        dir: cfg.dir ?? (Math.random() > 0.5 ? 1 : -1),
        speed: cfg.speed ?? (0.06 + (seed % 4) * 0.015),
        phase: seed * 1.13,
        fleeOffset: 0
      });
    };

    let npcSeed = 1;
    // Sidewalk shoppers & city walkers
    const walkPaths = [
      { x1: 12.2, z1: -62, x2: 12.2, z2: -14 }, // Shopping Street North (CAFE/TECH)
      { x1: 12.2, z1: 16,  x2: 12.2, z2: 64 },  // Shopping Street South (STYLE/MARKET)
      { x1: -12.2, z1: -64, x2: -12.2, z2: -16 },
      { x1: -62, z1: 18, x2: -22, z2: 18 },     // Central Park walkways
      { x1: -62, z1: 66, x2: -22, z2: 66 },
      { x1: -62, z1: 22, x2: -62, z2: 62 },
      { x1: -22, z1: 22, x2: -22, z2: 62 },
      { x1: 108, z1: -66, x2: 108, z2: 66 },    // Waterfront Boardwalk Promenade!
      { x1: 165, z1: -62, x2: 165, z2: 62 }     // East Bay Promenade!
    ];
    for (const p of walkPaths) {
      for (let k = 0; k < 3; k++) {
        const t = (k + 0.3) / 3;
        addNpc({
          kind: 'walk',
          path: p,
          x: p.x1 + (p.x2 - p.x1) * t,
          z: p.z1 + (p.z2 - p.z1) * t,
          t,
          dir: k % 2 === 0 ? 1 : -1,
          speed: 0.042 + (npcSeed % 3) * 0.014,
          prop: p.x1 > 10 ? (k === 1 ? 'bag' : 'none') : undefined
        }, npcSeed++);
      }
    }

    // Signal-aware Zebra Crosswalk Pedestrians (wait for red car signal before crossing!)
    const crossDefs = [
      { inter: SIGNAL_INTERSECTIONS[4], path: { x1: -10.5, z1: -7.2, x2: 10.5, z2: -7.2 }, axis: 'ns' },
      { inter: SIGNAL_INTERSECTIONS[4], path: { x1: -7.2, z1: -10.5, x2: -7.2, z2: 10.5 }, axis: 'ew' },
      { inter: SIGNAL_INTERSECTIONS[7], path: { x1: -10.5, z1: 76.8, x2: 10.5, z2: 76.8 }, axis: 'ns' },
      { inter: SIGNAL_INTERSECTIONS[1], path: { x1: -10.5, z1: -76.8, x2: 10.5, z2: -76.8 }, axis: 'ns' }
    ];
    for (const cd of crossDefs) {
      for (let k = 0; k < 2; k++) {
        addNpc({
          kind: 'cross',
          inter: cd.inter,
          axis: cd.axis,
          path: cd.path,
          x: cd.path.x1,
          z: cd.path.z1,
          t: k * 0.9,
          dir: k === 0 ? 1 : -1,
          speed: 0.16
        }, npcSeed++);
      }
    }

    // Bus Stop waiters + Café shoppers + Park fountain hangouts (idle breathing & looking around!)
    const idleSpots = [
      { x: 10.1, z: 21.3, yaw: -Math.PI / 2, prop: 'backpack' },
      { x: 10.1, z: 22.8, yaw: -Math.PI / 2, prop: 'coffee' },
      { x: -73.7, z: -42.5, yaw: -Math.PI / 2, prop: 'bag' },
      { x: -41.4, z: 73.0, yaw: 0, prop: 'none' },
      { x: -43.0, z: 73.0, yaw: 0.3, prop: 'coffee' },
      { x: 14.5, z: -47.5, yaw: -Math.PI / 2, prop: 'coffee' },
      { x: 14.5, z: 36.2, yaw: -Math.PI / 2, prop: 'bag' },
      { x: -42 + 12, z: 42 + 2, yaw: -Math.PI / 2, prop: 'none' },
      { x: -42 - 12, z: 42 - 3, yaw: Math.PI / 2, prop: 'coffee' },
      { x: -126, z: -116, yaw: 0, prop: 'none' }, // Petrol station attendant!
      { x: -126, z: 118, yaw: Math.PI, prop: 'none' } // Garage mechanic!
    ];
    for (const sp of idleSpots) {
      addNpc({ kind: 'idle', ...sp }, npcSeed++);
    }

    // 12) Intelligent Civilian Traffic Pool (20 vehicles: sedans, hatchbacks, SUVs, sports cars, motorcycles, trucks & buses!)
    const types = [
      'sedan', 'motorcycle', 'suv', 'sports', 'hatch',
      'truck', 'motorcycle', 'bus', 'sedan', 'sports',
      'suv', 'motorcycle', 'hatch', 'sedan', 'truck',
      'sports', 'motorcycle', 'bus', 'suv', 'sedan'
    ];
    for (let i = 0; i < 20; i++) {
      const loop = TRAFFIC_LOOPS[i % TRAFFIC_LOOPS.length];
      const vType = types[i % types.length];
      const veh = buildTrafficVehicle(vType);
      this.root.add(veh.group);
      const startSeg = i % loop.length;
      const frac = (i % 3) * 0.3 + 0.15;
      const maxSpd = vType === 'bus' || vType === 'truck'
        ? 12.2
        : (vType === 'motorcycle' ? 20.5 : (vType === 'sports' ? 21.5 : 15.2 + (i % 4) * 1.5));
      this.civilians.push({
        veh,
        loop,
        segIdx: startSeg,
        segT: frac,
        x: 0, z: 0, y: 0, yaw: 0,
        speedMs: 0,
        maxSpeedMs: maxSpd,
        wheelSpin: 0,
        halfL: veh.halfL
      });
    }
  }

  placeMissionBeacon() {
    if (!this.missionBeacon) return;
    const cp = SPRINT_CHECKPOINTS[this.missionIdx % SPRINT_CHECKPOINTS.length];
    const y = getGroundHeight(cp.x, cp.z);
    this.missionBeacon.position.set(cp.x, y + 8, cp.z);
    this.missionBeacon.material.color.setHex(this.missionActive ? 0x10d884 : 0x00e5ff);
  }

  setEnvironment(cfg) {
    if (!this.built) return;
    const isSunset = cfg.id === 'sunset';
    const isDesert = cfg.id === 'desert';
    const isSnow = cfg.id === 'snow';
    this.terrainMat.color.setHex(cfg.grassTint);
    for (const m of this.lampGlowMats) {
      m.opacity = cfg.lampGlow ? 0.62 : 0.0;
    }
    if (this.archKit) {
      this.archKit.setEnvironment(cfg);
    }
    if (this.hillMat) {
      this.hillMat.color.setHex(isDesert ? 0xb8663a : (isSnow ? 0xd8e6f4 : (isSunset ? 0x4b4254 : 0x627c8c)));
    }
    if (this.silBoxMat) {
      this.silBoxMat.color.setHex(isDesert ? 0x9a6d52 : (isSnow ? 0x9bb2c8 : (isSunset ? 0x3b3148 : 0x7898b0)));
    }
    if (this.waterMat) {
      syncWaterUniforms(this.waterMat, cfg);
    }
    if (this.player) {
      this.player.setEnvironmentLights?.(isSunset);
    }
  }

  start(save) {
    this.buildOnce();
    const envCfg = ENVIRONMENTS[this.engine.world.envId] || ENVIRONMENTS.sunset;
    this.setEnvironment(envCfg);

    // Hide Endless highway & Race circuit cleanly
    for (const c of this.engine.world.chunks) c.visible = false;
    this.engine.world.mountainGroup.visible = false;
    if (this.engine.playerCar) this.engine.playerCar.root.visible = false;
    if (this.engine.race.active) this.engine.race.cleanup();

    // Remove previous open-world player car if any
    if (this.player) this.root.remove(this.player.root);
    const carDef = getCarById(save.selectedCarId);
    const paintDef = getPaintById(save.paints?.[carDef.id] || carDef.defaultPaint);
    const upgrades = save.upgrades?.[carDef.id] || {};
    this.playerCarDef = carDef;
    this.playerStats = getEffectiveCarStats(carDef, upgrades);
    this.player = buildSportsCar(carDef, paintDef);
    this.player.setEnvironmentLights?.(this.engine.world.envId !== 'day');
    this.root.add(this.player.root);

    // Spawn player on Main Avenue facing North toward Downtown & glowing Start Beacon!
    this.px = 3.5;
    this.pz = 42;
    this.py = getGroundHeight(this.px, this.pz);
    this.heading = 0; // 0 = -Z
    this.speedMs = 0;
    this.steerAngle = 0;
    this.driftAngle = 0;
    this.nitro = 100;
    this.stuckTimer = 0;
    this.recoveryGhostTimer = 0;
    this.sessionCoins = 0;
    this.missionActive = false;
    this.missionIdx = 0;
    this.missionTimeMs = 0;
    this.placeMissionBeacon();

    this.root.visible = true;
    this.active = true;
    this.engine.camera.far = 680;
    this.engine.camera.updateProjectionMatrix();
    this.engine.sound.unlock();
    this.engine.sound.setPaused(false);
    this.hudTimer = 0;
  }

  cleanup() {
    this.active = false;
    this.root.visible = false;
    this.engine.world.skyGroup.position.set(0, 0, 0);
    for (const c of this.engine.world.chunks) c.visible = true;
    this.engine.world.mountainGroup.visible = true;
    if (this.engine.playerCar) this.engine.playerCar.root.visible = true;
  }

  toggleSprintMission() {
    if (!this.active) return;
    if (this.missionActive) {
      this.missionActive = false;
      this.missionIdx = 0;
      this.missionTimeMs = 0;
      this.placeMissionBeacon();
    } else {
      this.missionActive = true;
      this.missionIdx = 1;
      this.missionTimeMs = 0;
      this.placeMissionBeacon();
      this.engine.sound.playLapComplete(false);
      this.engine.cb.onEvent?.({ type: 'raceCallout', label: 'SPRINT STARTED!', points: '' });
    }
  }

  resolveBuildingCollision(x, z, radius = 1.45) {
    let rx = x, rz = z;
    let hit = false;

    // 1) Central park fountain cylinder
    const fx = rx - FOUNTAIN.x;
    const fz = rz - FOUNTAIN.z;
    const fd = Math.hypot(fx, fz);
    const minFD = FOUNTAIN.radius + radius;
    if (fd < minFD && fd > 0.001) {
      rx = FOUNTAIN.x + (fx / fd) * minFD;
      rz = FOUNTAIN.z + (fz / fd) * minFD;
      hit = true;
    }

    // 2) Building AABBs (smooth minimum-axis pushout!)
    for (const b of BUILDINGS) {
      const hx = b.w * 0.5 + radius;
      const hz = b.d * 0.5 + radius;
      const dx = rx - b.x;
      const dz = rz - b.z;
      if (Math.abs(dx) < hx && Math.abs(dz) < hz) {
        const px = hx - Math.abs(dx);
        const pz = hz - Math.abs(dz);
        if (px < pz) rx += (dx >= 0 ? px : -px);
        else rz += (dz >= 0 ? pz : -pz);
        hit = true;
      }
    }

    // 3) Coastal bay water walls (keep player safely on land or bridge deck!)
    const onBridgeZ = BRIDGE_Z_LIST.some((bz) => Math.abs(rz - bz) < 6.4);
    if (onBridgeZ && rx > BRIDGE_X_START && rx < BRIDGE_X_END) {
      // Keep cleanly between bridge guardrails
      for (const bz of BRIDGE_Z_LIST) {
        if (Math.abs(rz - bz) < 8.5) {
          const clampedZ = Math.max(bz - 5.9, Math.min(bz + 5.9, rz));
          if (clampedZ !== rz) { rz = clampedZ; hit = true; }
        }
      }
    } else if (rx > BAY_WATER.minX - radius && rx < BAY_WATER.maxX + radius) {
      if (rx < (BAY_WATER.minX + BAY_WATER.maxX) * 0.5) rx = BAY_WATER.minX - radius;
      else rx = BAY_WATER.maxX + radius;
      hit = true;
    }

    // 4) World perimeter clamping
    const cX = Math.max(OW_BOUNDS.minX + radius, Math.min(OW_BOUNDS.maxX - radius, rx));
    const cZ = Math.max(OW_BOUNDS.minZ + radius, Math.min(OW_BOUNDS.maxZ - radius, rz));
    if (cX !== rx || cZ !== rz) { rx = cX; rz = cZ; hit = true; }

    return { x: rx, z: rz, hit };
  }

  updatePlayer(dt) {
    const inp = this.engine.input;
    const stats = this.playerStats;
    const autoAccel = Boolean(this.engine.save?.settings?.autoAccel);
    const gas = inp.accel || (autoAccel && !inp.brake);
    const brake = inp.brake;
    const steer = Math.max(-1, Math.min(1,
      (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + inp.tiltSteer
    ));

    if (this.recoveryGhostTimer > 0) this.recoveryGhostTimer = Math.max(0, this.recoveryGhostTimer - dt);

    const onAsphalt = isOnRoad(this.px, this.pz);
    const gripFactor = onAsphalt ? 1.0 : 0.84;

    const canNitro = inp.nitro && this.nitro > 4 && !brake && this.speedMs >= 0;
    this.isNitro = canNitro;
    if (canNitro) this.nitro = Math.max(0, this.nitro - (26 / stats.nitro) * dt);
    else if (Math.abs(this.speedMs) * 3.6 > 100) this.nitro = Math.min(100, this.nitro + 3.4 * dt);

    const baseMaxMs = (stats.topSpeed / 3.6) * (onAsphalt ? 0.92 : 0.62);
    const maxMs = canNitro ? baseMaxMs * 1.24 : baseMaxMs;
    const minSpeedMs = -10.5; // -38 km/h manual reverse!

    if (canNitro) {
      this.speedMs += (26.0 * stats.accel) * dt;
    } else if (gas) {
      if (this.speedMs < 0) this.speedMs += 28.0 * dt;
      else {
        const frac = this.speedMs / baseMaxMs;
        this.speedMs += (19.0 * stats.accel * Math.max(0.28, 1 - frac * 0.65)) * dt;
      }
    } else if (brake) {
      if (this.speedMs > 0.5) this.speedMs -= 32.0 * dt;
      else this.speedMs -= 14.5 * dt; // manual reverse!
    } else {
      const drag = onAsphalt ? 3.8 : 6.2;
      if (this.speedMs > 0) this.speedMs = Math.max(0, this.speedMs - (drag + this.speedMs * 0.08) * dt);
      else if (this.speedMs < 0) this.speedMs = Math.min(0, this.speedMs + 6.5 * dt);
    }

    this.speedMs = Math.max(minSpeedMs, Math.min(maxMs, this.speedMs));
    const speedKmh = this.speedMs * 3.6;
    const absKmh = Math.abs(speedKmh);
    const isReversing = this.speedMs < -0.5;
    const handbrake = Boolean(inp.handbrake);
    if (handbrake && this.speedMs > 3) {
      this.speedMs = Math.max(3, this.speedMs - 16 * dt);
      if (Math.random() < 0.65) this.engine.spawnSmoke(this.px, 0.25, this.pz, 1.05);
    }
    this.isBraking = (brake || handbrake) && this.speedMs > 2.0;

    // True 360° Ackermann-style steering turning rate (with snappy Handbrake drift bite!)
    this.steerAngle += (steer - this.steerAngle) * Math.min(1, 10.5 * dt);
    const turnSpeed = (1.55 + 0.55 * stats.handling) * (handbrake ? 1.62 : 1.0) * Math.min(1, absKmh / 24) * (1.0 - Math.min(0.45, absKmh / 360));
    const dirSign = isReversing ? -1 : 1;
    this.heading -= this.steerAngle * turnSpeed * dirSign * dt;

    // Smooth drift slip angle & billowing rear tire smoke!
    const driftFactor = (!isReversing && absKmh > 68 && Math.abs(this.steerAngle) > 0.52)
      ? Math.min(1, (Math.abs(this.steerAngle) - 0.45) * 1.45 * gripFactor)
      : 0;
    const targetDrift = -this.steerAngle * driftFactor * 0.24;
    this.driftAngle += (targetDrift - this.driftAngle) * Math.min(1, 7.5 * dt);

    const moveHeading = this.heading + this.driftAngle * 0.5;
    const fwdX = -Math.sin(moveHeading);
    const fwdZ = -Math.cos(moveHeading);

    const nextX = this.px + fwdX * this.speedMs * dt;
    const nextZ = this.pz + fwdZ * this.speedMs * dt;
    const col = this.resolveBuildingCollision(nextX, nextZ, 1.45);
    this.px = col.x;
    this.pz = col.z;
    if (col.hit && Math.abs(this.speedMs) > 5) {
      this.speedMs *= 0.88;
      this.engine.shakeAmount = Math.max(this.engine.shakeAmount, 0.12);
      this.engine.sound.playWallScrape();
      this.engine.spawnSparks(this.px, this.py + 0.55, this.pz, 4, 0xffd24d, 7);
    }

    // Intelligent stuck auto-recovery
    if ((gas || brake) && absKmh < 8 && col.hit) {
      this.stuckTimer += dt;
      if (this.stuckTimer > 2.0) {
        this.stuckTimer = 0;
        this.px = 3.5; this.pz = 42; this.heading = 0; this.speedMs = 0;
        this.recoveryGhostTimer = 1.4;
        this.engine.cb.onEvent?.({ type: 'raceCallout', label: 'AUTO RECOVERY', points: '' });
      }
    } else {
      this.stuckTimer = Math.max(0, this.stuckTimer - dt);
    }

    // Smooth elevation & bridge slope pitch!
    const prevY = this.py;
    const targetY = getGroundHeight(this.px, this.pz);
    this.py += (targetY - this.py) * Math.min(1, 18 * dt);
    const slopePitch = Math.atan2(this.py - prevY, Math.max(0.08, Math.abs(this.speedMs) * dt));

    // Drift tire smoke & off-road dust puffs
    if ((driftFactor > 0.2 || (!onAsphalt && absKmh > 40)) && Math.random() < 0.55) {
      const rx = -Math.sin(this.heading) * -1.4;
      const rz = -Math.cos(this.heading) * -1.4;
      this.engine.spawnSmoke(this.px + rx, this.py + 0.25, this.pz + rz, driftFactor > 0.2 ? 1.25 : 0.95);
    }

    // Apply transforms to player sports car mesh
    this.player.root.position.set(this.px, this.py, this.pz);
    this.player.root.rotation.y = this.heading + this.driftAngle;

    this.wheelSpin += (this.speedMs / 0.36) * dt;
    for (const fw of this.player.frontWheels) fw.pivot.rotation.y = -this.steerAngle * 0.32;
    for (const w of this.player.allWheels) w.spin.rotation.x = -this.wheelSpin;

    const roll = this.steerAngle * Math.min(0.075, absKmh * 0.00055);
    const dynPitch = canNitro ? -0.028 : (this.isBraking ? 0.030 : (gas && !isReversing ? -0.012 : 0));
    this.player.chassis.rotation.z += (roll - this.player.chassis.rotation.z) * Math.min(1, 11 * dt);
    this.player.chassis.rotation.x += (dynPitch + Math.max(-0.18, Math.min(0.18, slopePitch * 0.7)) - this.player.chassis.rotation.x) * Math.min(1, 10 * dt);

    this.player.setBraking(this.isBraking);
    this.player.setReversing?.(isReversing);
    this.player.setGhost?.(this.recoveryGhostTimer > 0, this.time);
    this.player.setNitro(canNitro, this.time);

    if (canNitro && Math.random() < 0.65) {
      this.engine.spawnSparks(this.px + Math.sin(this.heading) * 2.2, this.py + 0.28, this.pz + Math.cos(this.heading) * 2.2, 1, 0x00e5ff, 3.6);
      this.engine.shakeAmount = Math.max(this.engine.shakeAmount, 0.055);
    }

    const { gear, rpmRatio } = this.engine.getGearInfo(speedKmh, stats.topSpeed);
    this.engine.sound.updateDriving(speedKmh, stats.topSpeed, gear, rpmRatio, true, canNitro, brake, this.steerAngle, driftFactor, isReversing);
  }

  updateCivilians(dt) {
    const q = this.engine.save?.settings?.quality || 'medium';
    const maxCiv = q === 'potato' ? 10 : (q === 'low' ? 14 : this.civilians.length);
    for (let ci = 0; ci < this.civilians.length; ci++) {
      const c = this.civilians[ci];
      const active = ci < maxCiv;
      c.veh.group.visible = active;
      if (!active) continue;
      const a = c.loop[c.segIdx];
      const b = c.loop[(c.segIdx + 1) % c.loop.length];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const segLen = Math.hypot(dx, dz) || 1;
      const dirX = dx / segLen;
      const dirZ = dz / segLen;
      const rightX = -dirZ;
      const rightZ = dirX;

      // Compute position on right-hand traffic lane
      const wx = a.x + dx * c.segT + rightX * LANE_OFFSET;
      const wz = a.z + dz * c.segT + rightZ * LANE_OFFSET;

      let mustStop = false;

      // 1) Check red / amber traffic light right ahead along current axis!
      const axis = Math.abs(dirX) > Math.abs(dirZ) ? 'ew' : 'ns';
      for (const inter of SIGNAL_INTERSECTIONS) {
        const toX = inter.x - wx;
        const toZ = inter.z - wz;
        const ahead = toX * dirX + toZ * dirZ;
        const lat = Math.abs(toX * rightX + toZ * rightZ);
        if (ahead > 9.0 && ahead < 18.0 && lat < 5.2) {
          const state = getTrafficLightState(inter, this.time, axis);
          if (state === 'red' || state === 'amber') {
            mustStop = true;
            break;
          }
        }
      }

      // 2) React smoothly to player's car blocking lane ahead!
      if (!mustStop) {
        const toPX = this.px - wx;
        const toPZ = this.pz - wz;
        const pAhead = toPX * dirX + toPZ * dirZ;
        const pLat = Math.abs(toPX * rightX + toPZ * rightZ);
        if (pAhead > 2.0 && pAhead < 14.5 + c.halfL && pLat < 3.6 && Math.abs(this.py - c.y) < 3.5) {
          mustStop = true;
        }
      }

      // 3) React to other civilian cars ahead
      if (!mustStop) {
        for (const o of this.civilians) {
          if (o === c) continue;
          const ox = o.x - wx;
          const oz = o.z - wz;
          const oAhead = ox * dirX + oz * dirZ;
          const oLat = Math.abs(ox * rightX + oz * rightZ);
          if (oAhead > 2.0 && oAhead < 11.5 + c.halfL + o.halfL && oLat < 3.2) {
            mustStop = true;
            break;
          }
        }
      }

      const targetSpeed = mustStop ? 0 : c.maxSpeedMs;
      if (targetSpeed > c.speedMs) c.speedMs = Math.min(targetSpeed, c.speedMs + 6.5 * dt);
      else c.speedMs = Math.max(0, c.speedMs - 14.0 * dt);

      c.segT += (c.speedMs * dt) / segLen;
      if (c.segT >= 1) {
        c.segT -= 1;
        c.segIdx = (c.segIdx + 1) % c.loop.length;
      }

      // Smoothly interpolate position & heading
      const targetYaw = Math.atan2(-dirX, -dirZ);
      let dYaw = targetYaw - c.yaw;
      while (dYaw > Math.PI) dYaw -= Math.PI * 2;
      while (dYaw < -Math.PI) dYaw += Math.PI * 2;
      c.yaw += dYaw * Math.min(1, 6.5 * dt);

      c.x = wx;
      c.z = wz;
      c.y = getGroundHeight(c.x, c.z);
      c.veh.group.position.set(c.x, c.y, c.z);
      c.veh.group.rotation.y = c.yaw;

      c.wheelSpin += (c.speedMs / 0.35) * dt;
      for (const wh of c.veh.wheels) wh.rotation.x = -c.wheelSpin;

      // Gentle player-vs-civilian bump separation
      if (this.recoveryGhostTimer <= 0 && Math.abs(this.py - c.y) < 2.2) {
        const bx = this.px - c.x;
        const bz = this.pz - c.z;
        const bd = Math.hypot(bx, bz);
        const minD = c.veh.halfW + 1.4;
        if (bd < minD && bd > 0.01) {
          this.px += (bx / bd) * (minD - bd) * 0.7;
          this.pz += (bz / bd) * (minD - bd) * 0.7;
          this.speedMs *= 0.72;
          this.engine.shakeAmount = Math.max(this.engine.shakeAmount, 0.14);
          this.engine.sound.playCollision(0.55);
          this.engine.spawnSparks((this.px + c.x) * 0.5, this.py + 0.55, (this.pz + c.z) * 0.5, 4, 0xffd24d, 7);
        }
      }
    }
  }

  updateActivities(dt) {
    // Traffic light orbs
    for (const tl of this.trafficLights) {
      const ns = getTrafficLightState(tl.inter, this.time, 'ns');
      const ew = getTrafficLightState(tl.inter, this.time, 'ew');
      tl.nsMat.color.setHex(ns === 'green' ? 0x10d884 : (ns === 'amber' ? 0xffb300 : 0xff3b5c));
      tl.ewMat.color.setHex(ew === 'green' ? 0x10d884 : (ew === 'amber' ? 0xffb300 : 0xff3b5c));
    }

    // Realistic Animated Human NPCs (density-scaled & distance-culled for mobile FPS!)
    const q = this.engine.save?.settings?.quality || 'medium';
    const maxNpc = q === 'potato' ? 18 : (q === 'low' ? 28 : this.pedestrians.length);
    const hideDistSq = q === 'potato' ? 115 * 115 : 165 * 165;
    const animDistSq = q === 'potato' ? 68 * 68 : 112 * 112;

    for (let pi = 0; pi < this.pedestrians.length; pi++) {
      const ped = this.pedestrians[pi];
      if (pi >= maxNpc) {
        ped.npc.root.visible = false;
        continue;
      }

      const dpx = this.px - ped.x;
      const dpz = this.pz - ped.z;
      const distSq = dpx * dpx + dpz * dpz;
      if (distSq > hideDistSq) {
        ped.npc.root.visible = false;
        continue;
      }
      ped.npc.root.visible = true;

      let moving = false;
      let isAlert = false;
      let targetYaw = ped.yaw;

      // Vehicle proximity avoidance / natural step-back reaction!
      if (distSq < 9.5 * 9.5) {
        const dist = Math.sqrt(distSq) || 0.1;
        isAlert = dist < 6.0;
        if (dist < 5.5 && ped.kind !== 'idle') {
          // Step briskly perpendicular away from approaching car
          const awayX = -dpx / dist;
          const awayZ = -dpz / dist;
          ped.x += awayX * 2.8 * dt;
          ped.z += awayZ * 2.8 * dt;
          moving = true;
          targetYaw = Math.atan2(awayX, awayZ);
        } else {
          // Turn head / gaze naturally toward passing sports car
          targetYaw = Math.atan2(dpx, dpz);
        }
      }

      if (!isAlert) {
        if (ped.kind === 'walk' && ped.path) {
          ped.t += ped.dir * ped.speed * dt;
          if (ped.t > 1) { ped.t = 1; ped.dir = -1; }
          else if (ped.t < 0) { ped.t = 0; ped.dir = 1; }
          const nx = ped.path.x1 + (ped.path.x2 - ped.path.x1) * ped.t;
          const nz = ped.path.z1 + (ped.path.z2 - ped.path.z1) * ped.t;
          const dx = nx - ped.x;
          const dz = nz - ped.z;
          ped.x += dx * Math.min(1, 5.5 * dt);
          ped.z += dz * Math.min(1, 5.5 * dt);
          if (Math.hypot(dx, dz) > 0.02) targetYaw = Math.atan2(dx, dz);
          moving = true;
        } else if (ped.kind === 'cross' && ped.path && ped.inter) {
          const light = getTrafficLightState(ped.inter, this.time, ped.axis);
          const midRoad = ped.t > 0.18 && ped.t < 0.82;
          // Cross cleanly when cars on this axis have RED signal, OR finish crossing if already in road!
          if (light === 'red' || midRoad) {
            ped.t += ped.dir * ped.speed * dt;
            if (ped.t >= 1) { ped.t = 1; ped.dir = -1; }
            else if (ped.t <= 0) { ped.t = 0; ped.dir = 1; }
            const nx = ped.path.x1 + (ped.path.x2 - ped.path.x1) * ped.t;
            const nz = ped.path.z1 + (ped.path.z2 - ped.path.z1) * ped.t;
            targetYaw = Math.atan2(nx - ped.x, nz - ped.z);
            ped.x = nx;
            ped.z = nz;
            moving = true;
          } else {
            // Wait attentively at curb looking down crosswalk
            const lookX = ped.dir > 0 ? ped.path.x2 - ped.x : ped.path.x1 - ped.x;
            const lookZ = ped.dir > 0 ? ped.path.z2 - ped.z : ped.path.z1 - ped.z;
            targetYaw = Math.atan2(lookX, lookZ);
          }
        }
      }

      // Smoothly interpolate facing yaw
      let dyaw = targetYaw - ped.yaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      ped.yaw += dyaw * Math.min(1, 7.5 * dt);

      ped.npc.root.position.set(ped.x, 0, ped.z);
      ped.npc.root.rotation.y = ped.yaw;

      // Distance-based animation LOD
      if (distSq <= animDistSq) {
        ped.phase += (moving ? (isAlert ? 11.5 : 7.2) : 2.1) * dt;
        animateHumanNPC(ped.npc, ped.phase, moving, isAlert ? 1.2 : 1.0, isAlert);
      }
    }

    // Collectible coins
    for (const c of this.coins) {
      if (c.respawnTimer > 0) {
        c.respawnTimer -= dt;
        if (c.respawnTimer <= 0) c.group.visible = true;
        continue;
      }
      c.mesh.rotation.y += 3.8 * dt;
      c.group.position.y = c.baseY + Math.sin(this.time * 4 + c.x) * 0.14;
      if (Math.hypot(this.px - c.x, this.pz - c.z) < 2.8 && Math.abs(this.py - (c.baseY - 1.15)) < 2.8) {
        c.group.visible = false;
        c.respawnTimer = 28;
        this.sessionCoins += 25;
        this.nitro = Math.min(100, this.nitro + 12);
        this.engine.cb.onOpenWorldCoin?.(25);
        this.engine.sound.playCoin(3);
      }
    }

    // Optional Speed Traps
    const speedKmh = Math.abs(this.speedMs) * 3.6;
    for (const st of SPEED_TRAPS) {
      const cd = this.trapCooldowns.get(st.id) || 0;
      if (cd > 0) { this.trapCooldowns.set(st.id, cd - dt); continue; }
      if (Math.hypot(this.px - st.x, this.pz - st.z) < 8.5 && speedKmh >= 95) {
        this.trapCooldowns.set(st.id, 6.0);
        const beat = speedKmh >= st.targetKmh;
        const reward = beat ? st.reward : Math.round(st.reward * 0.3);
        this.sessionCoins += reward;
        this.engine.cb.onOpenWorldCoin?.(reward);
        this.engine.sound.playNearMiss();
        this.engine.cb.onEvent?.({
          type: 'raceCallout',
          label: beat ? `SPEED TRAP ${Math.round(speedKmh)} KM/H!` : `${Math.round(speedKmh)} / ${st.targetKmh} KM/H`,
          points: beat ? reward : 0
        });
      }
    }

    // Optional Checkpoint Sprint Mission
    this.missionBeacon.rotation.y += 1.6 * dt;
    const cp = SPRINT_CHECKPOINTS[this.missionIdx % SPRINT_CHECKPOINTS.length];
    if (this.missionActive) this.missionTimeMs += dt * 1000;
    if (Math.hypot(this.px - cp.x, this.pz - cp.z) < 7.8) {
      if (!this.missionActive) {
        this.missionActive = true;
        this.missionIdx = 1;
        this.missionTimeMs = 0;
        this.placeMissionBeacon();
        this.engine.sound.playLapComplete(false);
        this.engine.cb.onEvent?.({ type: 'raceCallout', label: 'SPRINT STARTED!', points: '' });
      } else {
        this.missionIdx++;
        if (this.missionIdx >= SPRINT_CHECKPOINTS.length) {
          const bonus = this.missionTimeMs < 48000 ? 750 : 450;
          this.sessionCoins += bonus;
          this.engine.cb.onOpenWorldCoin?.(bonus);
          this.engine.sound.playRaceFinish(true);
          this.engine.cb.onEvent?.({ type: 'raceCallout', label: 'SPRINT COMPLETE!', points: bonus });
          this.missionActive = false;
          this.missionIdx = 0;
          this.missionTimeMs = 0;
        } else {
          this.engine.sound.playLapComplete(this.missionIdx === SPRINT_CHECKPOINTS.length - 1);
          this.engine.cb.onEvent?.({ type: 'raceCallout', label: `CHECKPOINT ${this.missionIdx}/${SPRINT_CHECKPOINTS.length - 1}`, points: '' });
        }
        this.placeMissionBeacon();
      }
    }
  }

  updateCamera(dt) {
    const cam = this.engine.camera;
    const absKmh = Math.abs(this.speedMs) * 3.6;

    let dist = 7.15;
    let height = 2.28;
    let lookAhead = 14;
    let baseFov = 58;
    if (this.engine.cameraMode === 1) {
      dist = 4.9; height = 1.78; lookAhead = 18; baseFov = 64;
    } else if (this.engine.cameraMode === 2) {
      dist = 12.2; height = 7.6; lookAhead = 6; baseFov = 56;
    }

    const backX = Math.sin(this.heading);
    const backZ = Math.cos(this.heading);
    const shakeX = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount : 0;
    const shakeY = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount : 0;
    this.engine.shakeAmount = Math.max(0, this.engine.shakeAmount - dt * 1.8);

    this._camGoal.set(
      this.px + backX * (dist + (this.isNitro ? 0.95 : 0)) + shakeX,
      this.py + height + shakeY,
      this.pz + backZ * (dist + (this.isNitro ? 0.95 : 0))
    );
    cam.position.lerp(this._camGoal, Math.min(1, 9.5 * dt));

    this._camLook.set(
      this.px - backX * lookAhead,
      this.py + 0.72,
      this.pz - backZ * lookAhead
    );
    cam.lookAt(this._camLook);

    const targetFov = baseFov + Math.min(14, (absKmh / 310) * 14) + (this.isNitro ? 9 : 0);
    cam.fov += (targetFov - cam.fov) * Math.min(1, 6 * dt);
    const bankTarget = -this.steerAngle * Math.min(0.032, absKmh * 0.00018);
    this._camBank = (this._camBank || 0) + (bankTarget - (this._camBank || 0)) * Math.min(1, 8 * dt);
    cam.rotateZ(this._camBank);
    cam.updateProjectionMatrix();
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;

    this.updatePlayer(dt);
    this.updateCivilians(dt);
    this.updateActivities(dt);
    this.updateCamera(dt);

    // Keep sky dome & directional shadow rig centered around player
    this.engine.world.skyGroup.position.set(this.px, 0, this.pz);
    if (this.engine.world.skyMat?.uniforms?.uTime) {
      this.engine.world.skyMat.uniforms.uTime.value = this.time;
    }
    this.engine.lights.dir.position.set(this.px + 28, this.py + 34, this.pz - 22);
    this.engine.lights.dir.target.position.set(this.px, this.py, this.pz);
    this.engine.lights.dir.target.updateMatrixWorld();

    // Animate GLSL coastal water waves, Fresnel sky shimmer & fountain jet spray
    if (this.waterMat?.uniforms?.uTime) {
      this.waterMat.uniforms.uTime.value = this.time;
    }
    if (this.fountainJet) {
      const pulse = 0.92 + Math.sin(this.time * 9.5) * 0.14;
      this.fountainJet.scale.set(pulse, 0.95 + Math.cos(this.time * 11) * 0.12, pulse);
      this.fountainJet.rotation.y += 1.6 * dt;
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.06;
      const speedKmh = this.speedMs * 3.6;
      const { gear, rpmRatio } = this.engine.getGearInfo(speedKmh, this.playerStats.topSpeed);
      const pm = toWorldMinimap(this.px, this.pz);
      const cp = SPRINT_CHECKPOINTS[this.missionIdx % SPRINT_CHECKPOINTS.length];
      const cm = toWorldMinimap(cp.x, cp.z);

      this.engine.cb.onOpenWorldHud?.({
        speedKmh: Math.round(speedKmh),
        maxSpeedKmh: this.playerStats.topSpeed,
        gear,
        rpmRatio,
        nitro: this.nitro,
        isNitro: this.isNitro,
        zone: getZoneName(this.px, this.pz),
        coins: this.sessionCoins,
        missionActive: this.missionActive,
        missionTimeMs: this.missionTimeMs,
        missionIdx: this.missionIdx,
        missionTotal: SPRINT_CHECKPOINTS.length - 1,
        playerDot: { x: pm.x, y: pm.y, headingDeg: (-this.heading * 180) / Math.PI },
        checkpointDot: { x: cm.x, y: cm.y, active: this.missionActive },
        trapDots: SPEED_TRAPS.map((st) => toWorldMinimap(st.x, st.z)),
        trafficDots: this.civilians.map((c) => toWorldMinimap(c.x, c.z))
      });
    }
  }
}
