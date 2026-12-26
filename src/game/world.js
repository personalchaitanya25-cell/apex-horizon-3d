import * as THREE from 'three';
import { ROAD_WIDTH, SHOULDER_WIDTH, LANE_CENTERS, LANE_WIDTH, ENVIRONMENTS } from './data.js';
import {
  createRoadTextures,
  createBarrierTexture,
  createBuildingTexture,
  createTerrainTexture,
  createSkyTexture,
  createGlowTexture,
  createGantrySignTexture
} from './textures.js';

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
    this.buildingMats = [];
    this.envId = 'sunset';
    this.isTwoWay = false;

    this.roadTexturesOneWay = createRoadTextures(false);
    this.roadTexturesTwoWay = createRoadTextures(true);
    this.barrierTex = createBarrierTexture();
    this.terrainTex = createTerrainTexture();
    this.terrainTex.repeat.set(12, 3);
    this.lampGlowTex = createGlowTexture('rgba(255,214,140,0.95)', 'rgba(255,150,50,0)');
    this.sunGlowTex = createGlowTexture('rgba(255,244,200,0.95)', 'rgba(255,150,60,0)');

    this.roadMat = new THREE.MeshStandardMaterial({
      map: this.roadTexturesOneWay.colorMap,
      roughnessMap: this.roadTexturesOneWay.roughMap,
      bumpMap: this.roadTexturesOneWay.bumpMap,
      bumpScale: 0.04,
      roughness: 0.68,
      metalness: 0.12,
      envMapIntensity: 1.25,
      color: 0x9fa3b0
    });
    this.roadMat.map.repeat.set(1, 3);
    this.roadMat.roughnessMap.repeat.set(1, 3);
    this.roadMat.bumpMap.repeat.set(1, 3);

    this.barrierMat = new THREE.MeshStandardMaterial({
      map: this.barrierTex,
      roughness: 0.78,
      metalness: 0.06
    });

    this.groundMat = new THREE.MeshStandardMaterial({
      map: this.terrainTex,
      color: 0x454e54,
      roughness: 0.94,
      metalness: 0.02
    });

    this.poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4452,
      roughness: 0.45,
      metalness: 0.75
    });

    this.trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.92 });
    this.foliageMat = new THREE.MeshStandardMaterial({ color: 0x26593b, roughness: 0.85 });
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x35313e, roughness: 0.95, metalness: 0.04 });

    for (let i = 0; i < 3; i++) {
      this.buildingMats.push(new THREE.MeshStandardMaterial({
        map: createBuildingTexture(i),
        roughness: 0.35,
        metalness: 0.65,
        emissive: 0x1a1410,
        emissiveMap: createBuildingTexture(i),
        emissiveIntensity: 0.6
      }));
    }

    // Build distant sky dome & sun disc/halo
    this.skyGroup = new THREE.Group();
    this.skyGeo = new THREE.SphereGeometry(320, 32, 20);
    this.skyMat = new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
    this.skyMesh = new THREE.Mesh(this.skyGeo, this.skyMat);
    this.skyGroup.add(this.skyMesh);

    this.sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(14, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff4d0, fog: false, depthWrite: false })
    );
    this.sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.sunGlowTex,
      transparent: true,
      opacity: 0.88,
      blending: THREE.AdditiveBlending,
      fog: false,
      depthWrite: false
    }));
    this.sunHalo.scale.set(95, 95, 1);
    this.skyGroup.add(this.sunDisc, this.sunHalo);
    this.scene.add(this.skyGroup);

    // Distant flanking mountain silhouettes (follow player z smoothly)
    this.mountainGroup = this.buildMountains();
    this.scene.add(this.mountainGroup);

    this.buildChunks();
    this.setEnvironment('sunset');
  }

  buildMountains() {
    const group = new THREE.Group();
    const peakGeo = new THREE.ConeGeometry(1, 1, 6);
    for (let i = 0; i < 18; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const peak = new THREE.Mesh(peakGeo, this.rockMat);
      const sx = 28 + Math.random() * 44;
      const sy = 22 + Math.random() * 46;
      const sz = 28 + Math.random() * 44;
      peak.scale.set(sx, sy, sz);
      peak.position.set(
        side * (62 + Math.random() * 88),
        sy * 0.4 - 4,
        -i * 22 + 30
      );
      peak.rotation.y = Math.random() * Math.PI;
      group.add(peak);
    }
    return group;
  }

  buildPalmTree() {
    const tree = new THREE.Group();
    const h = 6.2 + Math.random() * 2.4;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.24, h, 7), this.trunkMat);
    trunk.position.y = h * 0.5;
    trunk.rotation.z = (Math.random() - 0.5) * 0.14;
    tree.add(trunk);

    const crown = new THREE.Group();
    crown.position.set(Math.sin(trunk.rotation.z) * -h * 0.5, h, 0);
    const frondGeo = new THREE.BoxGeometry(0.42, 0.06, 2.8);
    for (let i = 0; i < 7; i++) {
      const frond = new THREE.Mesh(frondGeo, this.foliageMat);
      frond.rotation.y = (i * Math.PI * 2) / 7;
      frond.rotation.x = 0.36;
      frond.position.set(Math.sin(frond.rotation.y) * 1.15, -0.22, Math.cos(frond.rotation.y) * 1.15);
      crown.add(frond);
    }
    tree.add(crown);
    return tree;
  }

  buildGantry(idx) {
    const g = new THREE.Group();
    const span = FULL_DECK_WIDTH + 1.8;
    const h = 7.8;

    const legGeo = new THREE.BoxGeometry(0.55, h, 0.55);
    const leftLeg = new THREE.Mesh(legGeo, this.poleMat);
    leftLeg.position.set(-span * 0.5, h * 0.5, 0);
    const rightLeg = new THREE.Mesh(legGeo, this.poleMat);
    rightLeg.position.set(span * 0.5, h * 0.5, 0);

    const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 0.6, 0.65, 0.65), this.poleMat);
    beam.position.set(0, h, 0);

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
    signBoard.position.set(0, h - 0.1, 0.42);

    g.add(leftLeg, rightLeg, beam, signBoard);
    return g;
  }

  buildChunks() {
    const deckGeo = new THREE.PlaneGeometry(FULL_DECK_WIDTH, CHUNK_LEN);
    deckGeo.rotateX(-Math.PI / 2);

    const groundGeo = new THREE.PlaneGeometry(240, CHUNK_LEN);
    groundGeo.rotateX(-Math.PI / 2);

    const barrierGeo = new THREE.BoxGeometry(0.7, 1.05, CHUNK_LEN);
    const railGeo = new THREE.BoxGeometry(0.16, 0.22, CHUNK_LEN);

    const polePostGeo = new THREE.CylinderGeometry(0.11, 0.15, 7.6, 6);
    const poleArmGeo = new THREE.BoxGeometry(2.6, 0.12, 0.14);
    const lampBulbGeo = new THREE.BoxGeometry(0.7, 0.1, 0.26);
    const reflectorGeo = new THREE.BoxGeometry(0.12, 0.04, 0.22);
    const reflectorMat = new THREE.MeshBasicMaterial({ color: 0xffc857 });

    for (let i = 0; i < CHUNK_COUNT; i++) {
      const chunk = new THREE.Group();
      chunk.position.z = -i * CHUNK_LEN + CHUNK_LEN * 0.5;

      // Asphalt highway surface
      const deck = new THREE.Mesh(deckGeo, this.roadMat);
      deck.receiveShadow = true;
      chunk.add(deck);

      // Surrounding terrain strip
      const ground = new THREE.Mesh(groundGeo, this.groundMat);
      ground.position.y = -0.06;
      ground.receiveShadow = true;
      chunk.add(ground);

      // Left & right Jersey concrete barriers + top steel rail
      for (const side of [-1, 1]) {
        const bx = side * (FULL_DECK_WIDTH * 0.5 + 0.35);
        const barrier = new THREE.Mesh(barrierGeo, this.barrierMat);
        barrier.position.set(bx, 0.52, 0);
        barrier.receiveShadow = true;
        barrier.castShadow = true;
        chunk.add(barrier);

        const rail = new THREE.Mesh(railGeo, this.poleMat);
        rail.position.set(bx - side * 0.2, 1.18, 0);
        chunk.add(rail);
      }

      // Streetlights spaced every 20m along both edges
      for (const lz of [-20, 0, 20]) {
        for (const side of [-1, 1]) {
          const px = side * (FULL_DECK_WIDTH * 0.5 + 0.9);
          const post = new THREE.Mesh(polePostGeo, this.poleMat);
          post.position.set(px, 3.8, lz);
          chunk.add(post);

          const arm = new THREE.Mesh(poleArmGeo, this.poleMat);
          arm.position.set(px - side * 1.25, 7.55, lz);
          chunk.add(arm);

          const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4aa });
          const bulb = new THREE.Mesh(lampBulbGeo, bulbMat);
          bulb.position.set(px - side * 2.2, 7.45, lz);
          chunk.add(bulb);

          const haloMat = new THREE.SpriteMaterial({
            map: this.lampGlowTex,
            transparent: true,
            opacity: 0.72,
            blending: THREE.AdditiveBlending,
            depthWrite: false
          });
          const halo = new THREE.Sprite(haloMat);
          halo.position.set(px - side * 2.2, 7.35, lz);
          halo.scale.set(4.5, 4.5, 1);
          chunk.add(halo);
          this.lampGlowMats.push(haloMat);
        }
      }

      // Cat's-eye lane divider reflectors
      for (let d = 0; d < 3; d++) {
        const dx = (LANE_CENTERS[d] + LANE_WIDTH * 0.5);
        for (let rz = -24; rz <= 24; rz += 12) {
          const ref = new THREE.Mesh(reflectorGeo, reflectorMat);
          ref.position.set(dx, 0.025, rz);
          chunk.add(ref);
        }
      }

      // Roadside palm trees
      for (const side of [-1, 1]) {
        for (let t = 0; t < 3; t++) {
          const palm = this.buildPalmTree();
          palm.position.set(
            side * (FULL_DECK_WIDTH * 0.5 + 4.0 + Math.random() * 5.2),
            0,
            -22 + t * 20 + (Math.random() - 0.5) * 6
          );
          chunk.add(palm);
        }
      }

      // Modern coastal city buildings with setback penthouse crowns & beacons
      const crownGeo = new THREE.BoxGeometry(1, 1, 1);
      const crownMat = new THREE.MeshStandardMaterial({ color: 0x1a202c, metalness: 0.65, roughness: 0.35 });
      const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c });
      for (const side of [-1, 1]) {
        for (let b = 0; b < 2; b++) {
          const bw = 9 + Math.random() * 9;
          const bh = 16 + Math.random() * 34;
          const bd = 12 + Math.random() * 12;
          const mat = this.buildingMats[(i + b + (side > 0 ? 1 : 0)) % this.buildingMats.length];
          const bGroup = new THREE.Group();
          const bx = side * (FULL_DECK_WIDTH * 0.5 + 16 + Math.random() * 18);
          const bz = -16 + b * 32 + (Math.random() - 0.5) * 6;
          bGroup.position.set(bx, 0, bz);

          const bldg = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
          bldg.position.y = bh * 0.5 - 0.2;
          bGroup.add(bldg);

          // Setback architectural crown on taller towers
          if (bh > 24) {
            const cw = bw * 0.68;
            const ch = 2.6 + Math.random() * 2.4;
            const cd = bd * 0.68;
            const crown = new THREE.Mesh(crownGeo, crownMat);
            crown.scale.set(cw, ch, cd);
            crown.position.y = bh + ch * 0.5 - 0.2;
            bGroup.add(crown);

            const beacon = new THREE.Mesh(crownGeo, beaconMat);
            beacon.scale.set(0.45, 0.45, 0.45);
            beacon.position.y = bh + ch + 0.2;
            bGroup.add(beacon);
          }
          chunk.add(bGroup);
        }
      }

      // Overhead highway gantry arch on every other chunk
      if (i % 2 === 1) {
        const gantry = this.buildGantry(Math.floor(i / 2));
        gantry.position.z = 0;
        chunk.add(gantry);
      }

      this.scene.add(chunk);
      this.chunks.push(chunk);
    }
  }

  setTwoWay(enabled) {
    this.isTwoWay = enabled;
    const set = enabled ? this.roadTexturesTwoWay : this.roadTexturesOneWay;
    this.roadMat.map = set.colorMap;
    this.roadMat.roughnessMap = set.roughMap;
    this.roadMat.bumpMap = set.bumpMap;
    this.roadMat.map.repeat.set(1, 3);
    this.roadMat.roughnessMap.repeat.set(1, 3);
    this.roadMat.bumpMap.repeat.set(1, 3);
    this.roadMat.needsUpdate = true;
  }

  setEnvironment(envId, lights = null) {
    const cfg = ENVIRONMENTS[envId] || ENVIRONMENTS.sunset;
    this.envId = cfg.id;

    // Sky texture & PMREM environment map for glossy car clearcoat reflections!
    const skyTex = createSkyTexture(cfg);
    if (this.skyMat.map) this.skyMat.map.dispose();
    this.skyMat.map = skyTex;
    this.skyMat.needsUpdate = true;

    const envRT = this.pmrem.fromEquirectangular(skyTex);
    if (this._envRT) this._envRT.dispose();
    this._envRT = envRT;
    this.scene.environment = envRT.texture;

    // Sun placement
    this.sunDisc.position.set(...cfg.sunPos);
    this.sunHalo.position.set(...cfg.sunPos);
    this.sunDisc.material.color.setHex(cfg.sunColor);
    this.sunDisc.lookAt(0, 0, 0);

    // Fog & exposure
    this.scene.fog = new THREE.Fog(cfg.fogColor, cfg.fogNear, cfg.fogFar);
    this.renderer.toneMappingExposure = cfg.exposure;

    // Material tints
    this.roadMat.color.setHex(cfg.roadTint);
    this.groundMat.color.setHex(cfg.grassTint);
    this.rockMat.color.setHex(cfg.id === 'sunset' ? 0x3b2c3b : 0x5c6e78);

    // Street lamp glow sprites & building lit windows
    for (const m of this.lampGlowMats) {
      m.opacity = cfg.lampGlow ? 0.78 : 0.0;
    }
    for (const bm of this.buildingMats) {
      bm.emissiveIntensity = cfg.buildingWindowAlpha;
    }

    // Update Three.js lights if supplied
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
   * Advances road chunks seamlessly behind the player (scrolling toward +Z).
   */
  update(distanceMoved) {
    if (!distanceMoved) return;
    for (const chunk of this.chunks) {
      chunk.position.z += distanceMoved;
      if (chunk.position.z > CHUNK_LEN * 1.1) {
        chunk.position.z -= TOTAL_SPAN;
      }
    }
    // Keep mountain ring subtle parallax scrolling
    for (const peak of this.mountainGroup.children) {
      peak.position.z += distanceMoved * 0.12;
      if (peak.position.z > 80) {
        peak.position.z -= 396;
      }
    }
  }
}
