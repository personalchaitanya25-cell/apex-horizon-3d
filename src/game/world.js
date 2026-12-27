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
import { createSkyShaderMaterial, syncSkyUniforms } from './shaders.js';
import { createArchitectureKit } from './architecture.js';
import { getPBRKit } from './pbrKit.js';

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

    // Shared modern architecture kit (reused by Race Circuit & Open World too!)
    this.archKit = createArchitectureKit();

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
      normalScale: new THREE.Vector2(0.42, 0.42),
      roughness: 0.92,
      metalness: 0.05,
      envMapIntensity: 0.95,
      color: 0xe6eaf2
    });
    this.roadMat.map.repeat.set(1, 3);
    this.roadMat.roughnessMap.repeat.set(1, 3);
    this.roadMat.normalMap.repeat.set(1, 3);

    const pbr = getPBRKit();
    this.barrierMat = new THREE.MeshStandardMaterial({
      map: this.barrierTex,
      normalMap: pbr.concreteNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: pbr.concreteRoughMap,
      roughness: 0.78,
      metalness: 0.08,
      color: 0xf0f3f7
    });

    this.groundMat = new THREE.MeshStandardMaterial({
      map: this.terrainTex,
      normalMap: pbr.concreteNormalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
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

    // Distant flanking layered mountain ridges & skyline silhouette ring
    this.mountainGroup = this.buildMountainsAndHorizon();
    this.scene.add(this.mountainGroup);

    // Shared palm geometry so all chunks draw fast on mobile (curved tapered fronds!)
    this.palmTrunkGeo = new THREE.CylinderGeometry(0.11, 0.24, 1, 7);
    this.palmFrondGeo = (() => {
      const segs = 5;
      const pos = [];
      const idx = [];
      const widths = [0.16, 0.36, 0.40, 0.26, 0.12, 0.0];
      const len = 3.05;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const z = t * len;
        const y = Math.sin(t * Math.PI * 0.85) * 0.62 - t * t * 1.15;
        const hw = widths[s];
        const vDip = hw * 0.28;
        pos.push(-hw, y - vDip, z);
        pos.push(0, y + 0.05, z);
        pos.push(hw, y - vDip, z);
      }
      for (let s = 0; s < segs; s++) {
        const b = s * 3;
        idx.push(b, b + 3, b + 1, b + 1, b + 3, b + 4);
        idx.push(b + 1, b + 4, b + 2, b + 2, b + 4, b + 5);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    })();
    this.foliageMat.side = THREE.DoubleSide;
    this.foliageAltMat.side = THREE.DoubleSide;
    this.coconutGeo = new THREE.DodecahedronGeometry(0.14, 0);
    this.coconutMat = new THREE.MeshStandardMaterial({ color: 0x4f3620, roughness: 0.92 });

    this.buildChunks();
    this.setEnvironment('sunset');
  }

  buildMountainsAndHorizon() {
    const group = new THREE.Group();
    const peakGeo = new THREE.ConeGeometry(1, 1, 7);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const peak = new THREE.Mesh(peakGeo, this.rockMat);
      const sx = 32 + Math.random() * 48;
      const sy = 22 + Math.random() * 38;
      const sz = 32 + Math.random() * 48;
      peak.scale.set(sx, sy, sz);
      peak.position.set(side * (72 + Math.random() * 72), sy * 0.36 - 5, -i * 22 + 30);
      peak.rotation.y = Math.random() * Math.PI;
      group.add(peak);
    }
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const peak = new THREE.Mesh(peakGeo, this.rockFarMat);
      const sx = 52 + Math.random() * 64;
      const sy = 48 + Math.random() * 68;
      const sz = 52 + Math.random() * 64;
      peak.scale.set(sx, sy, sz);
      peak.position.set(side * (142 + Math.random() * 58), sy * 0.40 - 6, -i * 28 + 30);
      peak.rotation.y = Math.random() * Math.PI;
      group.add(peak);
    }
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
    return group;
  }

  buildPalmTree() {
    const tree = new THREE.Group();
    const h = 6.4 + Math.random() * 2.8;
    const lean = (Math.random() - 0.5) * 0.16;
    const trunk = new THREE.Mesh(this.palmTrunkGeo, this.trunkMat);
    trunk.scale.set(1, h, 1);
    trunk.position.y = h * 0.5;
    trunk.rotation.z = lean;
    tree.add(trunk);

    const crown = new THREE.Group();
    crown.position.set(Math.sin(lean) * -h * 0.5, h - 0.08, 0);
    for (let i = 0; i < 8; i++) {
      const yaw = (i * Math.PI * 2) / 8 + Math.random() * 0.14;
      const leaf = new THREE.Mesh(this.palmFrondGeo, i % 2 === 0 ? this.foliageMat : this.foliageAltMat);
      leaf.rotation.y = yaw;
      leaf.rotation.x = i % 2 === 0 ? -0.14 : 0.08;
      const ls = 0.86 + Math.random() * 0.24;
      leaf.scale.set(ls, ls, ls);
      crown.add(leaf);
    }
    for (let c = 0; c < 3; c++) {
      const nut = new THREE.Mesh(this.coconutGeo, this.coconutMat);
      const a = (c / 3) * Math.PI * 2;
      nut.position.set(Math.cos(a) * 0.2, -0.16, Math.sin(a) * 0.2);
      crown.add(nut);
    }
    tree.add(crown);
    return tree;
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
    const deckGeo = new THREE.PlaneGeometry(FULL_DECK_WIDTH, CHUNK_LEN);
    deckGeo.rotateX(-Math.PI / 2);

    const groundGeo = new THREE.PlaneGeometry(260, CHUNK_LEN);
    groundGeo.rotateX(-Math.PI / 2);

    const barrierGeo = new THREE.BoxGeometry(0.76, 1.08, CHUNK_LEN);
    const railGeo = new THREE.BoxGeometry(0.18, 0.22, CHUNK_LEN);
    const polePostGeo = new THREE.CylinderGeometry(0.10, 0.15, 7.6, 6);
    const poleArmGeo = new THREE.BoxGeometry(2.6, 0.12, 0.14);
    const lampBulbGeo = new THREE.BoxGeometry(0.72, 0.1, 0.28);
    const reflectorGeo = new THREE.BoxGeometry(0.12, 0.04, 0.24);
    const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xffd066 });
    const delineatorPostGeo = new THREE.BoxGeometry(0.10, 0.85, 0.06);
    const delineatorTipGeo = new THREE.BoxGeometry(0.12, 0.18, 0.08);
    const delineatorTipMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
    const shrubGeo = new THREE.DodecahedronGeometry(0.95, 0);

    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunk = new THREE.Group();
      chunk.position.z = -i * CHUNK_LEN + CHUNK_LEN * 0.5;

      const deck = new THREE.Mesh(deckGeo, this.roadMat);
      deck.receiveShadow = true;
      chunk.add(deck);

      const ground = new THREE.Mesh(groundGeo, this.groundMat);
      ground.position.y = -0.06;
      ground.receiveShadow = true;
      chunk.add(ground);

      for (const side of [-1, 1]) {
        const bx = side * (FULL_DECK_WIDTH * 0.5 + 0.38);
        const barrier = new THREE.Mesh(barrierGeo, this.barrierMat);
        barrier.position.set(bx, 0.54, 0);
        barrier.receiveShadow = true;
        barrier.castShadow = true;
        chunk.add(barrier);

        const rail = new THREE.Mesh(railGeo, this.poleMat);
        rail.position.set(bx - side * 0.22, 1.22, 0);
        chunk.add(rail);

        for (let dz = -25; dz <= 25; dz += 10) {
          const dPost = new THREE.Mesh(delineatorPostGeo, this.poleMat);
          dPost.position.set(bx - side * 0.30, 1.04, dz);
          chunk.add(dPost);

          const dTip = new THREE.Mesh(delineatorTipGeo, delineatorTipMat);
          dTip.position.set(bx - side * 0.32, 1.40, dz);
          chunk.add(dTip);
        }
      }

      for (const lz of [-20, 0, 20]) {
        for (const side of [-1, 1]) {
          const px = side * (FULL_DECK_WIDTH * 0.5 + 0.94);
          const post = new THREE.Mesh(polePostGeo, this.poleMat);
          post.position.set(px, 3.8, lz);
          chunk.add(post);

          const arm = new THREE.Mesh(poleArmGeo, this.poleMat);
          arm.position.set(px - side * 1.25, 7.55, lz);
          chunk.add(arm);

          const bulb = new THREE.Mesh(lampBulbGeo, this.bulbMat);
          bulb.position.set(px - side * 2.2, 7.45, lz);
          chunk.add(bulb);

          const halo = new THREE.Sprite(this.sharedLampHaloMat);
          halo.position.set(px - side * 2.2, 7.35, lz);
          halo.scale.set(4.6, 4.6, 1);
          chunk.add(halo);
        }
      }

      for (let d = 0; d < 3; d++) {
        const dx = (LANE_CENTERS[d] + LANE_WIDTH * 0.5);
        for (let rz = -24; rz <= 24; rz += 12) {
          const ref = new THREE.Mesh(reflectorGeo, reflectorMat);
          ref.position.set(dx, 0.025, rz);
          chunk.add(ref);
        }
      }

      for (const side of [-1, 1]) {
        for (let t = 0; t < 3; t++) {
          const palm = this.buildPalmTree();
          palm.position.set(
            side * (FULL_DECK_WIDTH * 0.5 + 4.4 + Math.random() * 5.0),
            0,
            -22 + t * 20 + (Math.random() - 0.5) * 6
          );
          chunk.add(palm);

          const shrub = new THREE.Mesh(shrubGeo, t % 2 === 0 ? this.foliageMat : this.foliageAltMat);
          const sc = 0.72 + Math.random() * 0.65;
          shrub.scale.set(sc * 1.35, sc * 0.78, sc * 1.55);
          shrub.position.set(side * (FULL_DECK_WIDTH * 0.5 + 2.5 + Math.random() * 2.0), 0.36, -18 + t * 20 + (Math.random() - 0.5) * 5);
          chunk.add(shrub);
        }
      }

      // 6 genuinely distinct modern architectural skyscraper styles flanking the highway!
      for (const side of [-1, 1]) {
        for (let b = 0; b < 2; b++) {
          const bw = 11 + Math.random() * 11;
          const bh = 16 + Math.random() * 50;
          const bd = 12 + Math.random() * 12;
          const variant = (i * 3 + b * 2 + (side > 0 ? 1 : 0)) % 6;
          const archStyle = (i * 2 + b + (side > 0 ? 3 : 0)) % 6;
          const bGroup = this.archKit.buildBuilding(bw, bh, bd, variant, archStyle);
          const bx = side * (FULL_DECK_WIDTH * 0.5 + 18 + Math.random() * 18);
          const bz = -16 + b * 32 + (Math.random() - 0.5) * 5;
          bGroup.position.set(bx, -0.1, bz);
          chunk.add(bGroup);
        }
      }

      if (i % 2 === 1) {
        const gantry = this.buildGantry(Math.floor(i / 2));
        gantry.position.z = 0;
        chunk.add(gantry);
      }

      // Lightweight roadside props: striped safety cones & yellow/black chevron hazard sign!
      if (i % 2 === 0) {
        const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5a18, roughness: 0.65 });
        const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const coneGeo = new THREE.ConeGeometry(0.22, 0.62, 6);
        const bandGeo = new THREE.CylinderGeometry(0.11, 0.16, 0.12, 6);
        const side = (i % 4 === 0) ? 1 : -1;
        const baseX = side * (FULL_DECK_WIDTH * 0.5 + 1.4);
        for (let c = 0; c < 3; c++) {
          const cg = new THREE.Group();
          const cone = new THREE.Mesh(coneGeo, coneMat);
          cone.position.y = 0.31;
          const band = new THREE.Mesh(bandGeo, stripeMat);
          band.position.y = 0.34;
          cg.add(cone, band);
          cg.position.set(baseX, 0, -14 + c * 3.4);
          chunk.add(cg);
        }

        // Yellow/black chevron directional warning board on steel post
        const chevPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 6), this.poleMat);
        chevPost.position.set(baseX + side * 0.45, 1.1, -2.5);
        chunk.add(chevPost);
        if (!this.chevronTex) {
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
        }
        const chevBoard = new THREE.Mesh(
          new THREE.BoxGeometry(1.45, 0.72, 0.08),
          new THREE.MeshBasicMaterial({ map: this.chevronTex })
        );
        chevBoard.position.set(baseX + side * 0.45, 2.15, -2.5);
        chevBoard.rotation.y = side * -0.18;
        chunk.add(chevBoard);
      }

      this.scene.add(chunk);
      this.chunks.push(chunk);
    }
  }

  setQuality(quality = 'medium') {
    this.quality = quality;
    const isPotato = quality === 'potato';
    this.roadMat.normalScale.set(isPotato ? 0.0 : 0.42, isPotato ? 0.0 : 0.42);
    this.barrierMat.normalScale.set(isPotato ? 0.0 : 0.55, isPotato ? 0.0 : 0.55);
    this.groundMat.normalScale.set(isPotato ? 0.0 : 0.24, isPotato ? 0.0 : 0.24);
    this.rockMat.normalScale.set(isPotato ? 0.0 : 0.75, isPotato ? 0.0 : 0.75);
    this.poleMat.normalScale.set(isPotato ? 0.0 : 0.28, isPotato ? 0.0 : 0.28);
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
    if (this.quality !== 'potato') {
      const skyTex = createSkyTexture(cfg);
      const envRT = this.pmrem.fromEquirectangular(skyTex);
      skyTex.dispose();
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
   * Advances road chunks seamlessly behind the player and drifts GLSL sky clouds.
   */
  update(distanceMoved) {
    this.skyTime += 0.016;
    if (this.skyMat?.uniforms?.uTime) {
      this.skyMat.uniforms.uTime.value = this.skyTime;
    }
    if (!distanceMoved) return;
    for (const chunk of this.chunks) {
      chunk.position.z += distanceMoved;
      if (chunk.position.z > CHUNK_LEN * 1.1) {
        chunk.position.z -= TOTAL_SPAN;
      }
    }
    for (const peak of this.mountainGroup.children) {
      if (peak.position.z > -150) {
        peak.position.z += distanceMoved * 0.10;
        if (peak.position.z > 80) peak.position.z -= 396;
      }
    }
  }
}
