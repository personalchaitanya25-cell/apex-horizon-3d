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
  createBuildingTexture,
  createGlowTexture,
  createCoinTexture
} from './textures.js';
import { buildSportsCar } from './carBuilder.js';
import { buildTrafficVehicle } from './trafficBuilder.js';
import { getCarById, getPaintById, getEffectiveCarStats } from './data.js';

function createCityRoadStripeTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#262b34';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt mineral grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = Math.random() > 0.5 ? 210 : 12;
    ctx.fillStyle = `rgba(${v},${v},${v + 5},0.06)`;
    ctx.fillRect(x, y, 2, 2);
  }
  // White curb edges
  ctx.fillStyle = 'rgba(235,240,245,0.86)';
  ctx.fillRect(6, 0, 6, 256);
  ctx.fillRect(244, 0, 6, 256);
  // Dashed center divider (amber double hints)
  ctx.fillStyle = '#f5a600';
  for (let y = 12; y < 256; y += 64) {
    ctx.fillRect(123, y, 4, 34);
    ctx.fillRect(129, y, 4, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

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

    // 1) Textured Terrain Ground (split west/east around coastal bay water channel)
    const terrainTex = createTerrainTexture();
    terrainTex.repeat.set(22, 22);
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      color: 0x454e54,
      roughness: 0.94,
      metalness: 0.02
    });
    const westGround = new THREE.Mesh(new THREE.PlaneGeometry(340, 440), this.terrainMat);
    westGround.rotation.x = -Math.PI / 2;
    westGround.position.set(-58, -0.05, 0);
    westGround.receiveShadow = true;

    const eastGround = new THREE.Mesh(new THREE.PlaneGeometry(95, 440), this.terrainMat);
    eastGround.rotation.x = -Math.PI / 2;
    eastGround.position.set(207, -0.05, 0);
    eastGround.receiveShadow = true;
    this.root.add(westGround, eastGround);

    // 2) Coastal Bay Water Channel (glistening turquoise sea under the twin bridges!)
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b6380,
      metalness: 0.55,
      roughness: 0.14,
      clearcoat: 1.0,
      envMapIntensity: 1.6
    });
    this.waterMesh = new THREE.Mesh(new THREE.PlaneGeometry(54, 460), waterMat);
    this.waterMesh.rotation.x = -Math.PI / 2;
    this.waterMesh.position.set(136, -1.6, 0);
    this.root.add(this.waterMesh);

    // Concrete seawall embankments lining bay channel
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x565f6d, roughness: 0.85 });
    for (const sx of [BAY_WATER.minX - 1.2, BAY_WATER.maxX + 1.2]) {
      const bank = new THREE.Mesh(unitBox, wallMat);
      bank.scale.set(2.4, 2.6, 440);
      bank.position.set(sx, -1.1, 0);
      this.root.add(bank);
    }

    // 3) Flat Roads + Shortcut + Arched Suspension Bridges
    const roadTex = createCityRoadStripeTexture();
    this.roadMat = new THREE.MeshStandardMaterial({
      map: roadTex,
      roughness: 0.72,
      metalness: 0.10,
      color: 0xa4aab8
    });

    for (const seg of ROAD_SEGMENTS) {
      if (seg.kind === 'bridge') continue; // built with real arched geometry below
      const dx = seg.x2 - seg.x1;
      const dz = seg.z2 - seg.z1;
      const len = Math.hypot(dx, dz) + seg.hw * 1.4;
      const ang = Math.atan2(dx, dz);

      const texClone = roadTex.clone();
      texClone.needsUpdate = true;
      texClone.repeat.set(1, Math.max(2, Math.round(len / 18)));
      const mat = new THREE.MeshStandardMaterial({
        map: texClone,
        roughness: 0.72,
        metalness: 0.10,
        color: seg.kind === 'highway' ? 0x9aa2b2 : 0xa6acb8
      });

      const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(seg.hw * 2, len), mat);
      roadMesh.rotation.x = -Math.PI / 2;
      roadMesh.rotation.z = ang;
      roadMesh.position.set((seg.x1 + seg.x2) * 0.5, seg.kind === 'shortcut' ? 0.04 : 0.02, (seg.z1 + seg.z2) * 0.5);
      roadMesh.receiveShadow = true;
      this.root.add(roadMesh);
    }

    // Clean intersection patches (covering double-striped overlaps cleanly!)
    const asphaltPlain = new THREE.MeshStandardMaterial({ color: 0x262b34, roughness: 0.75 });
    for (const inter of SIGNAL_INTERSECTIONS) {
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(16.2, 16.2), asphaltPlain);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(inter.x, 0.035, inter.z);
      patch.receiveShadow = true;
      this.root.add(patch);
    }

    // Build BOTH real Arched Suspension Bridges (z = -84 & z = +84)
    const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd4e0, metalness: 0.78, roughness: 0.28 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x2d3748, metalness: 0.6, roughness: 0.4 });
    const deckSegs = 24;
    const bridgeSpan = BRIDGE_X_END - BRIDGE_X_START;
    for (const bz of BRIDGE_Z_LIST) {
      // Connectors x=84..94 and x=178..188
      for (const cx of [89, 183]) {
        const apron = new THREE.Mesh(new THREE.PlaneGeometry(12, 15.2), asphaltPlain);
        apron.rotation.x = -Math.PI / 2;
        apron.position.set(cx, 0.03, bz);
        this.root.add(apron);
      }

      // Curved deck planks matching exact getGroundHeight(x, z)!
      for (let i = 0; i < deckSegs; i++) {
        const x0 = BRIDGE_X_START + (i / deckSegs) * bridgeSpan;
        const x1 = BRIDGE_X_START + ((i + 1) / deckSegs) * bridgeSpan;
        const y0 = getGroundHeight(x0, bz);
        const y1 = getGroundHeight(x1, bz);
        const xm = (x0 + x1) * 0.5;
        const ym = (y0 + y1) * 0.5;
        const segLen = Math.hypot(x1 - x0, y1 - y0) + 0.25;
        const slope = Math.atan2(y1 - y0, x1 - x0);

        const slab = new THREE.Mesh(unitBox, asphaltPlain);
        slab.scale.set(segLen, 0.65, 15.4);
        slab.position.set(xm, ym - 0.30, bz);
        slab.rotation.z = slope;
        slab.receiveShadow = true;
        this.root.add(slab);

        // Guard rails along bridge edges
        for (const side of [-1, 1]) {
          const r = new THREE.Mesh(unitBox, railMat);
          r.scale.set(segLen, 0.9, 0.45);
          r.position.set(xm, ym + 0.45, bz + side * 7.6);
          r.rotation.z = slope;
          this.root.add(r);
        }
      }

      // Twin Iconic Suspension Pylons + Cables
      for (const px of [118, 154]) {
        for (const side of [-1, 1]) {
          const pylon = new THREE.Mesh(unitBox, steelMat);
          pylon.scale.set(1.8, 22, 1.8);
          pylon.position.set(px, 9.5, bz + side * 8.1);
          this.root.add(pylon);
        }
        const cross = new THREE.Mesh(unitBox, steelMat);
        cross.scale.set(1.6, 1.4, 18.0);
        cross.position.set(px, 18.5, bz);
        this.root.add(cross);

        // Decorative glowing pylon beacon
        const b = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: 0x00e5ff }));
        b.scale.set(0.6, 0.6, 16.5);
        b.position.set(px, 19.6, bz);
        this.root.add(b);
      }
    }

    // 4) Central Bay Park Plaza + Stone Fountain + Trees
    const parkGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(PARK_RECT.maxX - PARK_RECT.minX, PARK_RECT.maxZ - PARK_RECT.minZ),
      new THREE.MeshStandardMaterial({ color: 0x2c613e, roughness: 0.92 })
    );
    parkGrass.rotation.x = -Math.PI / 2;
    parkGrass.position.set(FOUNTAIN.x, 0.015, FOUNTAIN.z);
    parkGrass.receiveShadow = true;
    this.root.add(parkGrass);

    // Circular stone plaza around fountain (great for drifting / donuts!)
    const plaza = new THREE.Mesh(
      new THREE.CircleGeometry(22, 28),
      new THREE.MeshStandardMaterial({ color: 0x5c6470, roughness: 0.82 })
    );
    plaza.rotation.x = -Math.PI / 2;
    plaza.position.set(FOUNTAIN.x, 0.03, FOUNTAIN.z);
    plaza.receiveShadow = true;
    this.root.add(plaza);

    // Central tiered stone fountain
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xbac2cc, roughness: 0.72 });
    const fRim = new THREE.Mesh(new THREE.CylinderGeometry(FOUNTAIN.radius, FOUNTAIN.radius + 0.4, 0.95, 24), stoneMat);
    fRim.position.set(FOUNTAIN.x, 0.48, FOUNTAIN.z);
    const fWater = new THREE.Mesh(
      new THREE.CylinderGeometry(FOUNTAIN.radius - 0.6, FOUNTAIN.radius - 0.6, 0.98, 22),
      new THREE.MeshPhysicalMaterial({ color: 0x16a8d6, metalness: 0.3, roughness: 0.1, clearcoat: 1.0 })
    );
    fWater.position.set(FOUNTAIN.x, 0.50, FOUNTAIN.z);
    const fSpire = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.3, 4.2, 12), stoneMat);
    fSpire.position.set(FOUNTAIN.x, 2.2, FOUNTAIN.z);
    this.root.add(fRim, fWater, fSpire);

    // Stylized park & boulevard trees (shared geometry/materials)
    const trunkGeo = new THREE.CylinderGeometry(0.22, 0.34, 4.2, 6);
    const canopyGeo = new THREE.ConeGeometry(2.3, 5.2, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.92 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x26633d, roughness: 0.84 });
    const treePositions = [
      [-64, 22], [-20, 22], [-64, 62], [-20, 62], [-64, 42], [-20, 42],
      [-42, -26], [-26, -42], [-58, -58], [-16, -70], [-70, -16],
      [172, -48], [172, 0], [172, 48], [202, -68], [202, 68],
      [-150, -68], [-150, 68], [-150, 0]
    ];
    for (const [tx, tz] of treePositions) {
      const tr = new THREE.Mesh(trunkGeo, trunkMat);
      tr.position.set(tx, 2.1, tz);
      const cn = new THREE.Mesh(canopyGeo, leafMat);
      cn.position.set(tx, 5.2, tz);
      this.root.add(tr, cn);
    }

    // 5) Downtown Skyscrapers & Coastal Towers with Setback Crowns & Rooftop Beacons
    for (let i = 0; i < 3; i++) {
      const tex = createBuildingTexture(i);
      this.buildingMats.push(new THREE.MeshStandardMaterial({
        map: tex,
        emissive: 0x1a1410,
        emissiveMap: tex,
        emissiveIntensity: 0.72,
        roughness: 0.35,
        metalness: 0.65
      }));
    }
    const crownMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, metalness: 0.65, roughness: 0.35 });
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });

    for (const b of BUILDINGS) {
      const mat = this.buildingMats[b.variant % this.buildingMats.length];
      const box = new THREE.Mesh(unitBox, mat);
      box.scale.set(b.w, b.h, b.d);
      box.position.set(b.x, b.h * 0.5 - 0.1, b.z);
      box.castShadow = true;
      box.receiveShadow = true;
      this.root.add(box);

      if (b.h >= 24) {
        const crown = new THREE.Mesh(unitBox, crownMat);
        crown.scale.set(b.w * 0.66, 2.8, b.d * 0.66);
        crown.position.set(b.x, b.h + 1.3, b.z);
        this.root.add(crown);

        const bcn = new THREE.Mesh(unitBox, beaconMat);
        bcn.scale.set(0.55, 0.55, 0.55);
        bcn.position.set(b.x, b.h + 3.0, b.z);
        this.root.add(bcn);
      }
    }

    // 6) Real Working Traffic Light Signals at all 9 City Intersections
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, metalness: 0.72, roughness: 0.45 });
    const lampGlowTex = createGlowTexture('rgba(255,214,140,0.88)', 'rgba(255,150,50,0)');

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

      // Subtle warm intersection streetlamp halo
      const haloMat = new THREE.SpriteMaterial({
        map: lampGlowTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false
      });
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(inter.x + 7.4, 6.5, inter.z + 7.4);
      halo.scale.set(5.2, 5.2, 1);
      this.lampGlowMats.push(haloMat);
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

    // 10) Lightweight decorative walking pedestrians around Central Park & Downtown sidewalks
    const pedGeo = new THREE.CapsuleGeometry(0.28, 0.85, 4, 6);
    const pedColors = [0xe8f1f8, 0x00d8f5, 0xffb300, 0xff5a5f, 0x2ecc71];
    const pedPaths = [
      { x1: -62, z1: 18, x2: -22, z2: 18 },
      { x1: -62, z1: 66, x2: -22, z2: 66 },
      { x1: -62, z1: 22, x2: -62, z2: 62 },
      { x1: -22, z1: 22, x2: -22, z2: 62 },
      { x1: 12,  z1: -68, x2: 12, z2: -16 },
      { x1: 12,  z1: 16,  x2: 12, z2: 68 }
    ];
    for (let i = 0; i < 12; i++) {
      const p = pedPaths[i % pedPaths.length];
      const mat = new THREE.MeshStandardMaterial({ color: pedColors[i % pedColors.length], roughness: 0.7 });
      const mesh = new THREE.Mesh(pedGeo, mat);
      this.root.add(mesh);
      this.pedestrians.push({
        mesh, path: p, t: Math.random(), dir: Math.random() > 0.5 ? 1 : -1, speed: 0.08 + Math.random() * 0.05
      });
    }

    // 11) Intelligent Civilian Traffic Pool (14 cars patrolling the city + bridges + highway!)
    const types = ['sedan', 'hatch', 'suv', 'sedan', 'truck', 'bus', 'hatch'];
    for (let i = 0; i < 14; i++) {
      const loop = TRAFFIC_LOOPS[i % TRAFFIC_LOOPS.length];
      const vType = types[i % types.length];
      const veh = buildTrafficVehicle(vType);
      this.root.add(veh.group);
      const startSeg = i % loop.length;
      const frac = (i % 2 === 0) ? 0.25 : 0.65;
      this.civilians.push({
        veh,
        loop,
        segIdx: startSeg,
        segT: frac,
        x: 0, z: 0, y: 0, yaw: 0,
        speedMs: 0,
        maxSpeedMs: vType === 'bus' || vType === 'truck' ? 12.5 : (15 + (i % 4) * 1.8),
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
    this.terrainMat.color.setHex(cfg.grassTint);
    for (const m of this.lampGlowMats) {
      m.opacity = cfg.lampGlow ? 0.58 : 0.0;
    }
    for (const bm of this.buildingMats) {
      bm.emissiveIntensity = cfg.buildingWindowAlpha;
    }
    if (this.waterMesh) {
      this.waterMesh.material.color.setHex(cfg.id === 'sunset' ? 0x154b66 : 0x0c7ba3);
    }
  }

  start(save) {
    this.buildOnce();
    this.setEnvironment(this.engine.world.envId === 'day'
      ? { grassTint: 0x3b6344, lampGlow: false, buildingWindowAlpha: 0.25, id: 'day' }
      : { grassTint: 0x2b303a, lampGlow: true, buildingWindowAlpha: 0.9, id: 'sunset' }
    );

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
    this.isBraking = brake && this.speedMs > 2.0;

    // True 360° Ackermann-style steering turning rate
    this.steerAngle += (steer - this.steerAngle) * Math.min(1, 10.5 * dt);
    const turnSpeed = (1.55 + 0.55 * stats.handling) * Math.min(1, absKmh / 24) * (1.0 - Math.min(0.45, absKmh / 360));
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
    for (const c of this.civilians) {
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

    // Walking pedestrians
    for (const ped of this.pedestrians) {
      ped.t += ped.dir * ped.speed * dt;
      if (ped.t > 1) { ped.t = 1; ped.dir = -1; }
      else if (ped.t < 0) { ped.t = 0; ped.dir = 1; }
      const x = ped.path.x1 + (ped.path.x2 - ped.path.x1) * ped.t;
      const z = ped.path.z1 + (ped.path.z2 - ped.path.z1) * ped.t;
      ped.mesh.position.set(x, 0.72 + Math.abs(Math.sin(this.time * 8 + ped.t * 20)) * 0.06, z);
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

    let dist = 8.4;
    let height = 2.9;
    let lookAhead = 12;
    let baseFov = 62;
    if (this.engine.cameraMode === 1) {
      dist = 5.4; height = 2.1; lookAhead = 18; baseFov = 68;
    } else if (this.engine.cameraMode === 2) {
      dist = 13.5; height = 8.2; lookAhead = 6; baseFov = 58;
    }

    const backX = Math.sin(this.heading);
    const backZ = Math.cos(this.heading);
    const shakeX = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount : 0;
    const shakeY = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount : 0;
    this.engine.shakeAmount = Math.max(0, this.engine.shakeAmount - dt * 1.8);

    this._camGoal.set(
      this.px + backX * (dist + (this.isNitro ? 1.0 : 0)) + shakeX,
      this.py + height + shakeY,
      this.pz + backZ * (dist + (this.isNitro ? 1.0 : 0))
    );
    cam.position.lerp(this._camGoal, Math.min(1, 9.5 * dt));

    this._camLook.set(
      this.px - backX * lookAhead,
      this.py + 0.85,
      this.pz - backZ * lookAhead
    );
    cam.lookAt(this._camLook);

    const targetFov = baseFov + Math.min(14, (absKmh / 310) * 14) + (this.isNitro ? 9 : 0);
    cam.fov += (targetFov - cam.fov) * Math.min(1, 6 * dt);
    cam.updateProjectionMatrix();
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;

    this.updatePlayer(dt);
    this.updateCivilians(dt);
    this.updateActivities(dt);
    this.updateCamera(dt);

    // Keep sky dome, horizon sun & directional shadow rig centered around player
    this.engine.world.skyGroup.position.set(this.px, 0, this.pz);
    this.engine.lights.dir.position.set(this.px + 28, this.py + 34, this.pz - 22);
    this.engine.lights.dir.target.position.set(this.px, this.py, this.pz);
    this.engine.lights.dir.target.updateMatrixWorld();

    // Subtle water shimmer
    if (this.waterMesh) {
      this.waterMesh.position.y = -1.6 + Math.sin(this.time * 1.4) * 0.08;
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
        trafficDots: this.civilians.map((c) => toWorldMinimap(c.x, c.z))
      });
    }
  }
}
