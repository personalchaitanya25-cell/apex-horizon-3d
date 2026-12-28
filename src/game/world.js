import * as THREE from 'three';
import { ROAD_WIDTH, SHOULDER_WIDTH, LANE_CENTERS, LANE_WIDTH, ENVIRONMENTS } from './data.js';
import {
  createRoadTextures,
  createBarrierTexture,
  createTerrainTexture,
  createSkyTexture,
  createGlowTexture,
  createGantrySignTexture
} from './textures.js';
import { createSkyShaderMaterial, syncSkyUniforms, enhanceWetRoadMaterial, syncWetRoadUniforms } from './shaders.js';
import { createArchitectureKit } from './architecture.js';
import { getPBRKit } from './pbrKit.js';
import { createNoiseTerrainTextures } from './noise.js';
import {
  getInstancedPropKit,
  buildInstancedMesh,
  createRng,
  makeTint,
  INSTANCING_QUALITY
} from './proceduralInstancing.js';

const CHUNK_LEN = 60;
const CHUNK_COUNT = 6;
const TOTAL_SPAN = CHUNK_LEN * CHUNK_COUNT; // 360m seamless loop
const FULL_DECK_WIDTH = ROAD_WIDTH + SHOULDER_WIDTH * 2; // 18.0m

export class HighwayWorld {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    this.chunks = [];
    this.lampGlowMats = [];
    this.envId = 'sunset';
    this.isTwoWay = false;
    this.skyTime = 0;

    // Shared modern architecture & GPU procedural instancing kits
    this.archKit = createArchitectureKit();
    this.propKit = getInstancedPropKit();
    this.chunkInstMeta = [];
    this._tmpObj = new THREE.Object3D();
    this.quality = 'medium';

    this.roadTexturesOneWay = createRoadTextures(false);
    this.roadTexturesTwoWay = createRoadTextures(true);
    this.barrierTex = createBarrierTexture();
    this.terrainTex = createTerrainTexture();
    this.terrainTex.repeat.set(14, 4);
    this.lampGlowTex = createGlowTexture('rgba(255,220,152,0.95)', 'rgba(255,155,60,0)');

    // Realistic dark PBR asphalt with subtle Sobel normalMap + organic tire-track roughnessMap
    this.roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTexturesOneWay.colorMap,
      roughnessMap: this.roadTexturesOneWay.roughMap,
      normalMap: this.roadTexturesOneWay.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.95,
      color: 0xe6eaf2
    });
    this.roadMat.map.repeat.set(1, 3);
    this.roadMat.roughnessMap.repeat.set(1, 3);
    this.roadMat.normalMap.repeat.set(1, 3);
    this.roadTexturesOneWay.wetMap.repeat.set(1, 3);
    this.roadTexturesTwoWay.wetMap.repeat.set(1, 3);
    this._wetScrollZ = 0;
    enhanceWetRoadMaterial(this.roadMat, {
      wetMap: this.roadTexturesOneWay.wetMap,
      wetStrength: 0.86,
      isSunset: true,
      lampSpacing: 30.0,
      hasSideBuildings: true
    });

    const pbr = getPBRKit();
    const terrainNoiseMaps = createNoiseTerrainTextures();
    terrainNoiseMaps.normalMap.repeat.set(14, 4);
    this.barrierMat = new THREE.MeshStandardMaterial({
      map: this.barrierTex,
      normalMap: pbr.concreteNormalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: pbr.concreteRoughMap,
      roughness: 1.0,
      metalness: 0.0,
      color: 0xf0f3f7
    });

    this.groundMat = new THREE.MeshStandardMaterial({
      map: this.terrainTex,
      normalMap: terrainNoiseMaps.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      color: 0xaab8a6,
      roughness: 0.92,
      metalness: 0.02
    });

    this.poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4454,
      normalMap: pbr.brushedNormalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: pbr.brushedRoughMap,
      roughness: 0.34,
      metalness: 0.88,
      envMapIntensity: 1.5
    });

    this.trunkMat = new THREE.MeshStandardMaterial({
      color: 0x6b4b30,
      normalMap: pbr.barkNormalMap,
      normalScale: new THREE.Vector2(0.65, 0.65),
      roughness: 0.92
    });
    this.foliageMat = new THREE.MeshStandardMaterial({ color: 0x2b6e44, roughness: 0.76 });
    this.foliageAltMat = new THREE.MeshStandardMaterial({ color: 0x38824e, roughness: 0.78 });
    this.rockMat = new THREE.MeshStandardMaterial({
      color: 0x4b4254,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.94,
      metalness: 0.04
    });
    this.rockFarMat = new THREE.MeshStandardMaterial({
      color: 0x695060,
      normalMap: pbr.rockNormalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.98,
      metalness: 0.02
    });
    this.skylineSilMat = new THREE.MeshStandardMaterial({ color: 0x2c2b40, roughness: 0.85, metalness: 0.25 });
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe8ba });
    this.sharedLampHaloMat = new THREE.SpriteMaterial({
      map: this.lampGlowTex,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.lampGlowMats.push(this.sharedLampHaloMat);

    // Lightweight GLSL atmospheric Rayleigh/Mie sky dome (replaces blown-out blob sun!)
    this.skyGroup = new THREE.Group();
    this.skyGeo = new THREE.SphereGeometry(380, 32, 20);
    this.skyMat = createSkyShaderMaterial(ENVIRONMENTS.sunset);
    this.skyMesh = new THREE.Mesh(this.skyGeo, this.skyMat);
    this.skyGroup.add(this.skyMesh);
    this.scene.add(this.skyGroup);

    // Distant flanking layered mountain ridges (GPU instanced) & skyline silhouette ring
    this.mountainGroup = this.buildMountainsAndHorizon();
    this.scene.add(this.mountainGroup);

    this.foliageMat.side = THREE.DoubleSide;
    this.foliageAltMat.side = THREE.DoubleSide;

    this.buildChunks();
    this.setEnvironment('sunset');
  }

  buildMountainsAndHorizon() {
    const group = new THREE.Group();
    const rng = createRng(1337);
    const peakGeo = new THREE.ConeGeometry(1, 1, 7);
    const dummy = new THREE.Object3D();

    this.mountainNearData = [];
    const nearItems = [];
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = 32 + rng() * 48;
      const sy = 22 + rng() * 38;
      const sz = 32 + rng() * 48;
      const x = side * (72 + rng() * 72);
      const y = sy * 0.36 - 5;
      const z = -i * 22 + 30;
      const ry = rng() * Math.PI;
      this.mountainNearData.push({ x, y, z, sx, sy, sz, ry });
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      nearItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.86, 1.12, 0.05) });
    }
    this.nearMountainsMesh = buildInstancedMesh(peakGeo, this.rockMat, nearItems, { frustumCulled: false });
    if (this.nearMountainsMesh) group.add(this.nearMountainsMesh);

    this.mountainFarData = [];
    const farItems = [];
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const sx = 52 + rng() * 64;
      const sy = 48 + rng() * 68;
      const sz = 52 + rng() * 64;
      const x = side * (142 + rng() * 58);
      const y = sy * 0.40 - 6;
      const z = -i * 28 + 30;
      const ry = rng() * Math.PI;
      this.mountainFarData.push({ x, y, z, sx, sy, sz, ry });
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      farItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.88, 1.12, 0.04) });
    }
    this.farMountainsMesh = buildInstancedMesh(peakGeo, this.rockFarMat, farItems, { frustumCulled: false });
    if (this.farMountainsMesh) group.add(this.farMountainsMesh);

    // Distant downtown skyline stepped glass towers straight ahead framing the vanishing point
    for (let i = 0; i < 20; i++) {
      const ang = -Math.PI * 0.85 + (i / 19) * Math.PI * 0.70;
      const dist = 212 + (i % 3) * 18;
      const tw = 14 + (i % 4) * 5;
      const th = 24 + ((i * 19) % 52);
      const td = 14 + (i % 3) * 4;
      const tMesh = this.archKit.buildSkylineTower(tw, th, td, i);
      tMesh.position.set(Math.cos(ang) * dist, -1, Math.sin(ang) * dist);
      tMesh.rotation.y = (i % 3 - 1) * 0.14;
      group.add(tMesh);
    }

    // Extra instanced distant skyline blocks filling gaps cleanly on horizon (1 draw call!)
    const skylineItems = [];
    for (let i = 0; i < 28; i++) {
      const ang = -Math.PI * 0.92 + (i / 27) * Math.PI * 0.84;
      const dist = 242 + rng() * 34;
      const tw = 10 + rng() * 14;
      const th = 18 + rng() * 44;
      const td = 10 + rng() * 12;
      dummy.position.set(Math.cos(ang) * dist, -1.5, Math.sin(ang) * dist);
      dummy.rotation.set(0, (rng() - 0.5) * 0.5, 0);
      dummy.scale.set(tw, th, td);
      dummy.updateMatrix();
      skylineItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.78, 1.08, 0.05) });
    }
    const extraSkyline = buildInstancedMesh(this.propKit.geo.buildingLoGeo, this.archKit.facadeMats[0], skylineItems);
    if (extraSkyline) group.add(extraSkyline);

    return group;
  }

  buildGantry(idx) {
    const g = new THREE.Group();
    const span = FULL_DECK_WIDTH + 1.8;
    const h = 8.0;

    const legGeo = new THREE.BoxGeometry(0.62, h, 0.62);
    const leftLeg = new THREE.Mesh(legGeo, this.poleMat);
    leftLeg.position.set(-span * 0.5, h * 0.5, 0);
    const rightLeg = new THREE.Mesh(legGeo, this.poleMat);
    rightLeg.position.set(span * 0.5, h * 0.5, 0);

    // Double steel truss overhead gantry chords
    const beamTop = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.36, 0.55), this.poleMat);
    beamTop.position.set(0, h + 0.45, 0);
    const beamBot = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.36, 0.55), this.poleMat);
    beamBot.position.set(0, h - 0.35, 0);

    const labels = [
      ['APEX COAST', 'EXPRESS 2.4 KM'],
      ['BAYVIEW HWY', 'DOWNTOWN 6 KM'],
      ['SKYLINE LOOP', 'HARBOR 1.8 KM']
    ];
    const pair = labels[idx % labels.length];
    const signTex = createGantrySignTexture(pair[0], pair[1]);
    const signBoard = new THREE.Mesh(
      new THREE.BoxGeometry(10.8, 1.8, 0.25),
      new THREE.MeshBasicMaterial({ map: signTex })
    );
    signBoard.position.set(0, h + 0.05, 0.42);

    g.add(leftLeg, rightLeg, beamTop, beamBot, signBoard);
    return g;
  }

  buildChunks() {
    const pk = this.propKit;
    const deckGeo = new THREE.PlaneGeometry(FULL_DECK_WIDTH, CHUNK_LEN);
    deckGeo.rotateX(-Math.PI / 2);

    const groundGeo = new THREE.PlaneGeometry(260, CHUNK_LEN);
    groundGeo.rotateX(-Math.PI / 2);

    const barrierGeo = new THREE.BoxGeometry(0.76, 1.08, CHUNK_LEN);
    const railGeo = new THREE.BoxGeometry(0.18, 0.22, CHUNK_LEN);
    const dummy = this._tmpObj;

    // Build shared chevron warning texture once
    const cc = document.createElement('canvas');
    cc.width = 128; cc.height = 64;
    const cctx = cc.getContext('2d');
    cctx.fillStyle = '#ffbe0b';
    cctx.fillRect(0, 0, 128, 64);
    cctx.fillStyle = '#161a22';
    for (let cx = -16; cx < 128; cx += 36) {
      cctx.beginPath();
      cctx.moveTo(cx, 0);
      cctx.lineTo(cx + 18, 0);
      cctx.lineTo(cx + 34, 32);
      cctx.lineTo(cx + 18, 64);
      cctx.lineTo(cx, 64);
      cctx.lineTo(cx + 16, 32);
      cctx.closePath();
      cctx.fill();
    }
    this.chevronTex = new THREE.CanvasTexture(cc);
    this.chevronTex.colorSpace = THREE.SRGBColorSpace;
    const chevBoardMat = new THREE.MeshBasicMaterial({ map: this.chevronTex });
    const chevPostGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6);
    const chevBoardGeo = new THREE.BoxGeometry(1.45, 0.72, 0.08);

    const edgeClearX = FULL_DECK_WIDTH * 0.5; // 9.0m road+shoulder edge (roads 100% clear)

    for (let i = 0; i < CHUNK_COUNT; i++) {
      const rng = createRng(5000 + i * 7919);
      const chunk = new THREE.Group();
      chunk.position.z = -i * CHUNK_LEN + CHUNK_LEN * 0.5;

      const deck = new THREE.Mesh(deckGeo, this.roadMat);
      deck.receiveShadow = true;
      chunk.add(deck);

      const ground = new THREE.Mesh(groundGeo, this.groundMat);
      ground.position.y = -0.06;
      ground.receiveShadow = true;
      chunk.add(ground);

      // Barriers & guardrails + instanced delineators
      const delPostItems = [];
      const delTipItems = [];
      for (const side of [-1, 1]) {
        const bx = side * (edgeClearX + 0.38);
        const barrier = new THREE.Mesh(barrierGeo, this.barrierMat);
        barrier.position.set(bx, 0.54, 0);
        barrier.receiveShadow = true;
        barrier.castShadow = true;
        chunk.add(barrier);

        const rail = new THREE.Mesh(railGeo, this.poleMat);
        rail.position.set(bx - side * 0.22, 1.22, 0);
        chunk.add(rail);

        for (let dz = -25; dz <= 25; dz += 10) {
          dummy.position.set(bx - side * 0.30, 1.04, dz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          delPostItems.push({ matrix: dummy.matrix.clone() });

          dummy.position.set(bx - side * 0.32, 1.40, dz);
          dummy.updateMatrix();
          delTipItems.push({ matrix: dummy.matrix.clone() });
        }
      }
      const delPostsMesh = buildInstancedMesh(pk.geo.delineatorPostGeo, pk.mat.poleMat, delPostItems);
      const delTipsMesh = buildInstancedMesh(pk.geo.delineatorTipGeo, pk.mat.delineatorTipMat, delTipItems);
      if (delPostsMesh) chunk.add(delPostsMesh);
      if (delTipsMesh) chunk.add(delTipsMesh);

      // Instanced streetlight poles (merged post+arm) & bulbs (halo sprites stay shared)
      const lampPoleItems = [];
      const lampBulbItems = [];
      for (const lz of [-20, 0, 20]) {
        for (const side of [-1, 1]) {
          const px = side * (edgeClearX + 0.94);
          dummy.position.set(px, 0, lz);
          // lampPoleGeo arm extends along +X, so rotate PI when on right side to point inward
          dummy.rotation.set(0, side > 0 ? Math.PI : 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          lampPoleItems.push({ matrix: dummy.matrix.clone() });

          dummy.position.set(px - side * 2.2, 7.45, lz);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          lampBulbItems.push({ matrix: dummy.matrix.clone() });

          const halo = new THREE.Sprite(this.sharedLampHaloMat);
          halo.position.set(px - side * 2.2, 7.35, lz);
          halo.scale.set(4.6, 4.6, 1);
          chunk.add(halo);
        }
      }
      const lampPolesMesh = buildInstancedMesh(pk.geo.lampPoleGeo, pk.mat.poleMat, lampPoleItems);
      const lampBulbsMesh = buildInstancedMesh(pk.geo.lampBulbGeo, pk.mat.bulbMat, lampBulbItems);
      if (lampPolesMesh) chunk.add(lampPolesMesh);
      if (lampBulbsMesh) chunk.add(lampBulbsMesh);

      // Instanced cat's-eye lane reflectors
      const refItems = [];
      for (let d = 0; d < 3; d++) {
        const dx = (LANE_CENTERS[d] + LANE_WIDTH * 0.5);
        for (let rz = -24; rz <= 24; rz += 12) {
          dummy.position.set(dx, 0.025, rz);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          refItems.push({ matrix: dummy.matrix.clone() });
        }
      }
      const refMesh = buildInstancedMesh(pk.geo.reflectorGeo, pk.mat.reflectorMat, refItems);
      if (refMesh) chunk.add(refMesh);

      // GPU-instanced Palm Trees (interleaved L/R so potato/low density stays symmetric!)
      const palmTrunkItems = [];
      const palmCrownItems = [];
      const propShadowItems = [];
      for (let t = 0; t < 5; t++) {
        for (const side of [-1, 1]) {
          const isBack = t >= 3;
          const h = isBack ? (5.8 + rng() * 4.2) : (6.4 + rng() * 2.8);
          const lean = (rng() - 0.5) * 0.18;
          const yaw = rng() * Math.PI * 2;
          const x = side * (edgeClearX + (isBack ? 11.5 + rng() * 14.0 : 4.2 + rng() * 4.8));
          const z = isBack ? (-26 + (t - 3) * 28 + (rng() - 0.5) * 10) : (-22 + t * 20 + (rng() - 0.5) * 6);
          const tint = makeTint(rng, 0.80, 1.16, 0.08);

          dummy.position.set(x, -0.04, z);
          dummy.rotation.set(0, 0, lean);
          dummy.scale.set(1, h, 1);
          dummy.updateMatrix();
          palmTrunkItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.85, 1.1, 0.05) });

          // Crown sits directly at the top of the leaning trunk
          const crownScale = (0.88 + rng() * 0.28) * (isBack ? 1.08 : 1.0);
          dummy.position.set(x - Math.sin(lean) * h, h * Math.cos(lean) - 0.14, z);
          dummy.rotation.set(0, yaw, lean * 0.65);
          dummy.scale.set(crownScale, crownScale, crownScale);
          dummy.updateMatrix();
          palmCrownItems.push({ matrix: dummy.matrix.clone(), color: tint });

          dummy.position.set(x, -0.025, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(5.4 * crownScale, 1, 5.4 * crownScale);
          dummy.updateMatrix();
          propShadowItems.push({ matrix: dummy.matrix.clone() });
        }
      }
      const palmTrunksMesh = buildInstancedMesh(pk.geo.palmTrunkGeo, pk.mat.trunkMat, palmTrunkItems, { castShadow: true });
      const palmCrownsHiMesh = buildInstancedMesh(pk.geo.palmCrownHiGeo, pk.mat.palmLeafMat, palmCrownItems, { castShadow: true });
      const palmCrownsLoMesh = buildInstancedMesh(pk.geo.palmCrownLoGeo, pk.mat.palmLeafMat, palmCrownItems);
      if (palmTrunksMesh) chunk.add(palmTrunksMesh);
      if (palmCrownsHiMesh) chunk.add(palmCrownsHiMesh);
      if (palmCrownsLoMesh) { palmCrownsLoMesh.visible = false; chunk.add(palmCrownsLoMesh); }

      // GPU-instanced Roadside Shrubs (interleaved L/R, 1 draw call/chunk)
      const shrubItems = [];
      for (let s = 0; s < 5; s++) {
        for (const side of [-1, 1]) {
          const sc = 0.72 + rng() * 0.72;
          const x = side * (edgeClearX + 2.5 + rng() * 9.5);
          const z = -25 + s * 12.5 + (rng() - 0.5) * 6;
          dummy.position.set(x, -0.04, z);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.set(sc * (0.9 + rng() * 0.45), sc * (0.8 + rng() * 0.4), sc * (0.9 + rng() * 0.45));
          dummy.updateMatrix();
          shrubItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.78, 1.16, 0.08) });

          dummy.position.set(x, -0.025, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(2.9 * sc, 1, 2.9 * sc);
          dummy.updateMatrix();
          propShadowItems.push({ matrix: dummy.matrix.clone() });
        }
      }
      const shrubsMesh = buildInstancedMesh(pk.geo.shrubHiGeo, pk.mat.shrubMat, shrubItems, { castShadow: true });
      if (shrubsMesh) chunk.add(shrubsMesh);

      // GPU-instanced Grass Blade Tufts (interleaved L/R, auto-disabled on Potato!)
      const grassItems = [];
      for (let g = 0; g < 14; g++) {
        for (const side of [-1, 1]) {
          const sc = 0.65 + rng() * 0.75;
          const x = side * (edgeClearX + 2.1 + rng() * 19.0);
          const z = -28 + rng() * 56;
          dummy.position.set(x, -0.05, z);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * (0.75 + rng() * 0.65), sc);
          dummy.updateMatrix();
          grassItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.78, 1.18, 0.09) });
        }
      }
      const grassMesh = buildInstancedMesh(pk.geo.grassTuftHiGeo, pk.mat.grassMat, grassItems);
      if (grassMesh) chunk.add(grassMesh);

      // GPU-instanced Boulders / Rocks flanking highway outskirts (interleaved L/R, |x| > 15m)
      const rockItems = [];
      for (let r = 0; r < 5; r++) {
        for (const side of [-1, 1]) {
          const sc = 0.65 + rng() * 1.45;
          const x = side * (edgeClearX + 7.5 + rng() * 28.0);
          const z = -26 + rng() * 52;
          dummy.position.set(x, -0.08, z);
          dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
          dummy.scale.set(sc * (0.9 + rng() * 0.6), sc * (0.55 + rng() * 0.5), sc * (0.9 + rng() * 0.5));
          dummy.updateMatrix();
          rockItems.push({ matrix: dummy.matrix.clone(), color: makeTint(rng, 0.76, 1.14, 0.07) });

          dummy.position.set(x, -0.025, z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(3.4 * sc, 1, 3.4 * sc);
          dummy.updateMatrix();
          propShadowItems.push({ matrix: dummy.matrix.clone() });
        }
      }
      const rocksMesh = buildInstancedMesh(pk.geo.rockHiGeo, pk.mat.rockMat, rockItems, { castShadow: true });
      if (rocksMesh) chunk.add(rocksMesh);

      const propShadowMesh = buildInstancedMesh(pk.geo.contactShadowGeo, pk.mat.contactShadowMat, propShadowItems);
      if (propShadowMesh) chunk.add(propShadowMesh);

      // 6 genuinely distinct modern architectural skyscraper styles flanking the highway!
      for (const side of [-1, 1]) {
        for (let b = 0; b < 2; b++) {
          const bw = 11 + rng() * 11;
          const bh = 16 + rng() * 50;
          const bd = 12 + rng() * 12;
          const variant = (i * 3 + b * 2 + (side > 0 ? 1 : 0)) % 6;
          const archStyle = (i * 2 + b + (side > 0 ? 3 : 0)) % 6;
          const bGroup = this.archKit.buildBuilding(bw, bh, bd, variant, archStyle);
          const bx = side * (edgeClearX + 18 + rng() * 18);
          const bz = -16 + b * 32 + (rng() - 0.5) * 5;
          bGroup.position.set(bx, -0.1, bz);
          chunk.add(bGroup);
        }
      }

      if (i % 2 === 1) {
        const gantry = this.buildGantry(Math.floor(i / 2));
        gantry.position.z = 0;
        chunk.add(gantry);
      }

      // Instanced roadside safety cones + chevron sign on alternating chunks
      let conesMesh = null;
      let coneBandsMesh = null;
      if (i % 2 === 0) {
        const side = (i % 4 === 0) ? 1 : -1;
        const baseX = side * (edgeClearX + 1.4);
        const coneItems = [];
        for (let c = 0; c < 3; c++) {
          dummy.position.set(baseX, 0, -14 + c * 3.4);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          coneItems.push({ matrix: dummy.matrix.clone() });
        }
        conesMesh = buildInstancedMesh(pk.geo.coneBodyGeo, pk.mat.coneMat, coneItems);
        coneBandsMesh = buildInstancedMesh(pk.geo.coneBandGeo, pk.mat.coneBandMat, coneItems);
        if (conesMesh) chunk.add(conesMesh);
        if (coneBandsMesh) chunk.add(coneBandsMesh);

        const chevPost = new THREE.Mesh(chevPostGeo, this.poleMat);
        chevPost.position.set(baseX + side * 0.45, 1.1, -2.5);
        chunk.add(chevPost);
        const chevBoard = new THREE.Mesh(chevBoardGeo, chevBoardMat);
        chevBoard.position.set(baseX + side * 0.45, 2.15, -2.5);
        chevBoard.rotation.y = side * -0.18;
        chunk.add(chevBoard);
      }

      this.chunkInstMeta.push({
        chunk,
        palmTrunksMesh,
        palmTrunksBase: palmTrunkItems.length,
        palmCrownsHiMesh,
        palmCrownsLoMesh,
        palmCrownsBase: palmCrownItems.length,
        shrubsMesh,
        shrubsBase: shrubItems.length,
        grassMesh,
        grassBase: grassItems.length,
        rocksMesh,
        rocksBase: rockItems.length,
        conesMesh,
        coneBandsMesh
      });

      this.scene.add(chunk);
      this.chunks.push(chunk);
    }
  }

  _updateChunkLOD() {
    const q = INSTANCING_QUALITY[this.quality] || INSTANCING_QUALITY.medium;
    const lodCutZ = -(115 * q.lodMult);
    const hidePropZ = -(195 * q.distMult);

    for (let i = 0; i < this.chunkInstMeta.length; i++) {
      const m = this.chunkInstMeta[i];
      const z = m.chunk.position.z;
      const isNear = z > lodCutZ;
      const isMid = z > hidePropZ;

      const palmCnt = Math.max(1, Math.floor(m.palmTrunksBase * q.density));
      if (m.palmTrunksMesh) {
        m.palmTrunksMesh.count = palmCnt;
        m.palmTrunksMesh.visible = true;
      }
      if (m.palmCrownsHiMesh && m.palmCrownsLoMesh) {
        m.palmCrownsHiMesh.count = palmCnt;
        m.palmCrownsLoMesh.count = palmCnt;
        m.palmCrownsHiMesh.visible = isNear;
        m.palmCrownsLoMesh.visible = !isNear;
      }
      if (m.shrubsMesh) {
        m.shrubsMesh.count = Math.max(1, Math.floor(m.shrubsBase * q.density));
        m.shrubsMesh.visible = isMid;
      }
      if (m.grassMesh) {
        m.grassMesh.count = Math.max(1, Math.floor(m.grassBase * q.density));
        m.grassMesh.visible = q.grassEnabled && isNear;
      }
      if (m.rocksMesh) {
        m.rocksMesh.count = Math.max(1, Math.floor(m.rocksBase * q.rockDensity));
        m.rocksMesh.visible = isMid;
      }
      if (m.conesMesh && m.coneBandsMesh) {
        m.conesMesh.visible = isNear;
        m.coneBandsMesh.visible = isNear;
      }
    }
  }

  setQuality(quality = 'medium') {
    this.quality = quality;
    const isPotato = quality === 'potato';
    this.roadMat.normalScale.set(isPotato ? 0.0 : 0.82, isPotato ? 0.0 : 0.82);
    this.barrierMat.normalScale.set(isPotato ? 0.0 : 0.82, isPotato ? 0.0 : 0.82);
    this.groundMat.normalScale.set(isPotato ? 0.0 : 0.62, isPotato ? 0.0 : 0.62);
    this.rockMat.normalScale.set(isPotato ? 0.0 : 0.75, isPotato ? 0.0 : 0.75);
    this.poleMat.normalScale.set(isPotato ? 0.0 : 0.28, isPotato ? 0.0 : 0.28);
    syncWetRoadUniforms(this.roadMat, ENVIRONMENTS[this.envId] || ENVIRONMENTS.sunset, quality);
    this.propKit.setQuality(quality);
    this._updateChunkLOD();
    if (isPotato && this._envRT) {
      this.scene.environment = null;
    } else if (!isPotato && this._envRT) {
      this.scene.environment = this._envRT.texture;
    }
  }

  setTwoWay(enabled) {
    this.isTwoWay = enabled;
    const set = enabled ? this.roadTexturesTwoWay : this.roadTexturesOneWay;
    this.roadMat.map = set.colorMap;
    this.roadMat.roughnessMap = set.roughMap;
    this.roadMat.normalMap = set.normalMap;
    this.roadMat.map.repeat.set(1, 3);
    this.roadMat.roughnessMap.repeat.set(1, 3);
    this.roadMat.normalMap.repeat.set(1, 3);
    if (this.roadMat.userData?.wetUniforms) {
      this.roadMat.userData.wetUniforms.uWetMap.value = set.wetMap;
    }
    this.roadMat.needsUpdate = true;
  }

  setEnvironment(envId, lights = null) {
    const cfg = ENVIRONMENTS[envId] || ENVIRONMENTS.sunset;
    this.envId = cfg.id;
    const isSunset = cfg.id === 'sunset';
    const isDesert = cfg.id === 'desert';
    const isSnow = cfg.id === 'snow';

    // Update GLSL sky dome uniforms + equirectangular PMREM reflection map (skipped on Potato!)
    syncSkyUniforms(this.skyMat, cfg);
    syncWetRoadUniforms(this.roadMat, cfg, this.quality);
    if (this.quality !== 'potato') {
      const skyTex = createSkyTexture(cfg);
      // Build a true linear HDR environment scene so PMREM captures real >1.0 solar & cloud highlights
      const envScene = new THREE.Scene();
      const envSphere = new THREE.Mesh(
        new THREE.SphereGeometry(50, 32, 20),
        new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, toneMapped: false })
      );
      envScene.add(envSphere);

      // Real HDR solar radiance disc aligned directly to environment sun position
      const sunVec = new THREE.Vector3(...(cfg.sunPos || [56, 26, -240])).normalize();
      const sunCol = new THREE.Color(isSunset ? '#ffd8a0' : '#fff7e0');
      const sunGain = isSunset ? 8.5 : 11.0;
      const sunDisc = new THREE.Mesh(
        new THREE.SphereGeometry(5.2, 16, 12),
        new THREE.MeshBasicMaterial({ color: sunCol.clone().multiplyScalar(sunGain), toneMapped: false })
      );
      sunDisc.position.copy(sunVec).multiplyScalar(42);
      envScene.add(sunDisc);

      // Soft bright HDR solar aureole ring for smooth rolling clearcoat highlights across curved hoods
      const sunHalo = new THREE.Mesh(
        new THREE.SphereGeometry(12.5, 16, 12),
        new THREE.MeshBasicMaterial({
          color: sunCol.clone().multiplyScalar(isSunset ? 2.4 : 2.8),
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
          toneMapped: false
        })
      );
      sunHalo.position.copy(sunVec).multiplyScalar(43);
      envScene.add(sunHalo);

      // Subtle overhead studio sky bounce strip so roofs & hoods gleam cleanly even away from the sun
      const zenithFill = new THREE.Mesh(
        new THREE.PlaneGeometry(60, 22),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(isSunset ? '#e8a88c' : '#d8eeff').multiplyScalar(isSunset ? 1.35 : 1.75),
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.35,
          toneMapped: false
        })
      );
      zenithFill.position.set(0, 38, 0);
      zenithFill.rotation.x = Math.PI / 2;
      envScene.add(zenithFill);

      const envRT = this.pmrem.fromScene(envScene, 0.015, 0.1, 120);
      skyTex.dispose();
      envScene.traverse((o) => {
        if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); }
      });
      if (this._envRT) this._envRT.dispose();
      this._envRT = envRT;
      this.scene.environment = envRT.texture;
    } else {
      this.scene.environment = null;
    }

    // Smooth atmospheric exponential fog matching exact sky horizon color
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, cfg.fogDensity || 0.0028);
    this.renderer.toneMappingExposure = cfg.exposure;

    // Environment-matched terrain, mountain, foliage & skyline tints
    this.roadMat.color.setHex(cfg.roadTint);
    this.groundMat.color.setHex(cfg.grassTint);
    this.propKit.setEnvironment(cfg.id);
    if (isDesert) {
      this.rockMat.color.setHex(0xb8663a);
      this.rockFarMat.color.setHex(0xd48e5e);
      this.foliageMat.color.setHex(0x4b743c);
      this.foliageAltMat.color.setHex(0x648444);
      this.skylineSilMat.color.setHex(0x9a6d52);
    } else if (isSnow) {
      this.rockMat.color.setHex(0xd8e6f4);
      this.rockFarMat.color.setHex(0xeaf2fa);
      this.foliageMat.color.setHex(0x2d5b54);
      this.foliageAltMat.color.setHex(0x3f7068);
      this.skylineSilMat.color.setHex(0x9bb2c8);
    } else {
      this.rockMat.color.setHex(isSunset ? 0x4b4254 : 0x627c8c);
      this.rockFarMat.color.setHex(isSunset ? 0x735262 : 0x8aa8bc);
      this.foliageMat.color.setHex(0x2b6e44);
      this.foliageAltMat.color.setHex(0x38824e);
      this.skylineSilMat.color.setHex(isSunset ? 0x3b3148 : 0x7898b0);
    }

    // Street lamp glow sprites & 6-style architecture lighting
    for (const m of this.lampGlowMats) {
      m.opacity = cfg.lampGlow ? 0.78 : 0.0;
    }
    this.archKit.setEnvironment(cfg);

    if (lights) {
      lights.hemi.color.setHex(cfg.hemiSky);
      lights.hemi.groundColor.setHex(cfg.hemiGround);
      lights.hemi.intensity = cfg.hemiIntensity;
      lights.dir.color.setHex(cfg.dirColor);
      lights.dir.intensity = cfg.dirIntensity;
      lights.fill.color.setHex(cfg.fillColor);
      lights.fill.intensity = cfg.fillIntensity;
    }
  }

  /**
   * Advances road chunks seamlessly behind the player, updates instanced LODs,
   * scrolls parallax mountain instances, and drifts GLSL sky clouds.
   */
  update(distanceMoved) {
    this.skyTime += 0.016;
    if (this.skyMat?.uniforms?.uTime) {
      this.skyMat.uniforms.uTime.value = this.skyTime;
    }
    const wu = this.roadMat?.userData?.wetUniforms;
    if (wu) {
      wu.uWetTime.value = this.skyTime;
      if (distanceMoved) {
        this._wetScrollZ = (this._wetScrollZ + distanceMoved) % 180;
        wu.uWetScrollZ.value = this._wetScrollZ;
      }
    }
    if (!distanceMoved) return;
    for (const chunk of this.chunks) {
      chunk.position.z += distanceMoved;
      if (chunk.position.z > CHUNK_LEN * 1.1) {
        chunk.position.z -= TOTAL_SPAN;
      }
    }
    this._updateChunkLOD();

    // Update GPU-instanced near & far mountain parallax (zero GC!)
    const dummy = this._tmpObj;
    const scrollLayer = (data, mesh) => {
      if (!mesh || !data) return;
      for (let i = 0; i < data.length; i++) {
        const p = data[i];
        p.z += distanceMoved * 0.10;
        if (p.z > 80) p.z -= 396;
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.ry, 0);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    };
    scrollLayer(this.mountainNearData, this.nearMountainsMesh);
    scrollLayer(this.mountainFarData, this.farMountainsMesh);
  }
}
