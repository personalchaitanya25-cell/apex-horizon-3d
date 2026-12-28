import * as THREE from 'three';
import {
  createRoadTextures,
  createBarrierTexture,
  createTerrainTexture,
  createGlowTexture,
  createGrandstandTexture
} from './textures.js';
import { createArchitectureKit } from './architecture.js';
import { getPBRKit } from './pbrKit.js';
import { createNoiseTerrainTextures } from './noise.js';
import { enhanceWetRoadMaterial, syncWetRoadUniforms } from './shaders.js';
import {
  getInstancedPropKit,
  ChunkedInstancedManager,
  createRng,
  makeTint
} from './proceduralInstancing.js';

export const TRACK_ROAD_HALF = 8.4; // Wider 4-lane racing circuit (16.8m asphalt) for thrilling overtakes
export const TRACK_SHOULDER = 1.6;
export const TRACK_FULL_HALF = TRACK_ROAD_HALF + TRACK_SHOULDER; // 10.0m barrier edge
export const TRACK_LANE_OFFSETS = [-5.6, -1.9, 1.9, 5.6];

const UP_VEC = new THREE.Vector3(0, 1, 0);

/**
 * Builds a real, continuous closed 3D highway racing circuit with sweeping corners,
 * high-speed straights, S-curves, apex curbs, checkered Start/Finish gantry,
 * starting grid slots, grandstands, palms, lit skyscrapers, and streetlamps.
 */
export class RaceCircuit {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.scene.add(this.root);

    // Closed clockwise coastal-city circuit (~1,380m per lap)
    // Start/Finish straight runs toward -Z along x = 0 so initial camera looks straight ahead
    const controlPoints = [
      new THREE.Vector3(0, 0, 80),
      new THREE.Vector3(0, 0, -140),
      new THREE.Vector3(8, 0, -290),
      new THREE.Vector3(75, 0, -395),
      new THREE.Vector3(210, 0, -415),
      new THREE.Vector3(330, 0, -345),
      new THREE.Vector3(370, 0, -210),
      new THREE.Vector3(295, 0, -90),
      new THREE.Vector3(315, 0, 65),
      new THREE.Vector3(375, 0, 200),
      new THREE.Vector3(300, 0, 325),
      new THREE.Vector3(145, 0, 330),
      new THREE.Vector3(35, 0, 255)
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, true, 'catmullrom', 0.45);
    this.length = this.curve.getLength();
    this.samples = 420;
    this.frames = [];
    this.curvatures = new Float32Array(this.samples);

    this.precomputeFrames();
    this.minimapPoints = this.computeMinimapPoints(96);
    this.lampGlowMats = [];
    this.buildingMats = [];

    this.buildGeometry();
  }

  precomputeFrames() {
    for (let i = 0; i < this.samples; i++) {
      const u = i / this.samples;
      const pos = this.curve.getPointAt(u);
      const tangent = this.curve.getTangentAt(u).setY(0).normalize();
      const right = new THREE.Vector3().crossVectors(tangent, UP_VEC).normalize();
      this.frames.push({ pos, tangent, right, u });
    }

    // Signed curvature at each sample (positive = right turn, negative = left turn)
    const stepLen = this.length / this.samples;
    for (let i = 0; i < this.samples; i++) {
      const prev = this.frames[(i - 2 + this.samples) % this.samples].tangent;
      const next = this.frames[(i + 2) % this.samples].tangent;
      const crossY = prev.z * next.x - prev.x * next.z; // sign for right/left turn
      const dot = Math.max(-1, Math.min(1, prev.dot(next)));
      const angle = Math.acos(dot);
      this.curvatures[i] = (Math.sign(crossY) * angle) / (stepLen * 4);
    }
  }

  wrapS(s) {
    const m = s % this.length;
    return m < 0 ? m + this.length : m;
  }

  /**
   * Exact interpolated track frame at arc-length s (meters along lap).
   * Zero per-call allocations when caller passes scratch vectors!
   */
  sampleAt(s, outPos = new THREE.Vector3(), outTan = new THREE.Vector3(), outRight = new THREE.Vector3()) {
    const ws = this.wrapS(s);
    const f = (ws / this.length) * this.samples;
    const i0 = Math.floor(f) % this.samples;
    const i1 = (i0 + 1) % this.samples;
    const t = f - Math.floor(f);

    const f0 = this.frames[i0];
    const f1 = this.frames[i1];

    outPos.lerpVectors(f0.pos, f1.pos, t);
    outTan.lerpVectors(f0.tangent, f1.tangent, t).normalize();
    outRight.crossVectors(outTan, UP_VEC).normalize();

    return {
      pos: outPos,
      tangent: outTan,
      right: outRight,
      curvature: this.curvatures[i0] * (1 - t) + this.curvatures[i1] * t
    };
  }

  /**
   * Returns maximum absolute upcoming curvature between s and s + lookAheadM
   * so AI racers realistically brake before corners and accelerate cleanly out.
   */
  getUpcomingCurvature(s, lookAheadM = 65) {
    const startIdx = Math.floor((this.wrapS(s) / this.length) * this.samples);
    const steps = Math.max(2, Math.floor((lookAheadM / this.length) * this.samples));
    let maxK = 0;
    for (let k = 0; k <= steps; k++) {
      const idx = (startIdx + k) % this.samples;
      const absK = Math.abs(this.curvatures[idx]);
      if (absK > maxK) maxK = absK;
    }
    return maxK;
  }

  /**
   * Returns normalized world XZ polygon points [0..1] for the HUD minimap.
   */
  computeMinimapPoints(count = 96) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    const pts = [];
    for (let i = 0; i < count; i++) {
      const p = this.curve.getPointAt(i / count);
      pts.push({ x: p.x, z: p.z });
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const span = Math.max(maxX - minX, maxZ - minZ) || 1;
    const padX = (span - (maxX - minX)) * 0.5;
    const padZ = (span - (maxZ - minZ)) * 0.5;
    this.minimapBounds = { minX: minX - padX, minZ: minZ - padZ, span };
    return pts.map((p) => ({
      x: (p.x - this.minimapBounds.minX) / span,
      y: (p.z - this.minimapBounds.minZ) / span
    }));
  }

  toMinimapXY(worldPos) {
    if (!this.minimapBounds) return { x: 0.5, y: 0.5 };
    return {
      x: (worldPos.x - this.minimapBounds.minX) / this.minimapBounds.span,
      y: (worldPos.z - this.minimapBounds.minZ) / this.minimapBounds.span
    };
  }

  createRibbonGeometry(halfWidthLeft, halfWidthRight, yOffset, uScale = 1, vRepeat = 48) {
    const segs = this.samples;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const f = this.frames[i % segs];
      const lx = f.pos.x + f.right.x * halfWidthLeft;
      const lz = f.pos.z + f.right.z * halfWidthLeft;
      const rx = f.pos.x + f.right.x * halfWidthRight;
      const rz = f.pos.z + f.right.z * halfWidthRight;

      const vIdx = i * 6;
      positions[vIdx] = lx;
      positions[vIdx + 1] = yOffset;
      positions[vIdx + 2] = lz;
      positions[vIdx + 3] = rx;
      positions[vIdx + 4] = yOffset;
      positions[vIdx + 5] = rz;

      const uvIdx = i * 4;
      const v = (i / segs) * vRepeat;
      uvs[uvIdx] = 0;
      uvs[uvIdx + 1] = v;
      uvs[uvIdx + 2] = uScale;
      uvs[uvIdx + 3] = v;

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  createVerticalWallGeometry(offsetRight, height, vRepeat = 80) {
    const segs = this.samples;
    const positions = new Float32Array((segs + 1) * 2 * 3);
    const uvs = new Float32Array((segs + 1) * 2 * 2);
    const indices = [];

    for (let i = 0; i <= segs; i++) {
      const f = this.frames[i % segs];
      const wx = f.pos.x + f.right.x * offsetRight;
      const wz = f.pos.z + f.right.z * offsetRight;

      const vIdx = i * 6;
      positions[vIdx] = wx;
      positions[vIdx + 1] = 0;
      positions[vIdx + 2] = wz;
      positions[vIdx + 3] = wx;
      positions[vIdx + 4] = height;
      positions[vIdx + 5] = wz;

      const uvIdx = i * 4;
      const u = (i / segs) * vRepeat;
      uvs[uvIdx] = u;
      uvs[uvIdx + 1] = 0;
      uvs[uvIdx + 2] = u;
      uvs[uvIdx + 3] = 1;

      if (i < segs) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        if (offsetRight > 0) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  createCheckerTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    const sq = 32;
    for (let y = 0; y < 128; y += sq) {
      for (let x = 0; x < 512; x += sq) {
        ctx.fillStyle = ((x / sq + y / sq) % 2 === 0) ? '#f4f7fa' : '#0b0e14';
        ctx.fillRect(x, y, sq, sq);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  createBannerTexture() {
    const c = document.createElement('canvas');
    c.width = 768;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#08101c';
    ctx.fillRect(0, 0, 768, 128);
    // Checkered flanks
    for (let side of [0, 688]) {
      for (let y = 0; y < 128; y += 20) {
        for (let x = 0; x < 80; x += 20) {
          ctx.fillStyle = ((x / 20 + y / 20) % 2 === 0) ? '#f4f7fa' : '#0b0e14';
          ctx.fillRect(side + x, y, 20, 20);
        }
      }
    }
    ctx.fillStyle = '#00e5ff';
    ctx.fillRect(88, 14, 592, 6);
    ctx.fillRect(88, 108, 592, 6);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('START  /  FINISH', 384, 65);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  buildGeometry() {
    // 1) Wide surrounding textured coastal terrain plane (readable neutral tint!)
    const terrainTex = createTerrainTexture();
    terrainTex.repeat.set(42, 42);
    const terrainNoiseMaps = createNoiseTerrainTextures();
    terrainNoiseMaps.normalMap.repeat.set(32, 32);
    const pbr = getPBRKit();
    const terrainMat = new THREE.MeshStandardMaterial({
      map: terrainTex,
      normalMap: terrainNoiseMaps.normalMap,
      normalScale: new THREE.Vector2(0.62, 0.62),
      color: 0xaab8a6,
      roughness: 0.92,
      metalness: 0.02
    });
    const terrain = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), terrainMat);
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.set(185, -0.08, -30);
    terrain.receiveShadow = true;
    this.terrainMat = terrainMat;
    this.root.add(terrain);

    // 2) Curved 4-lane dark asphalt deck with subtle Sobel normalMap & organic roughnessMap
    const roadTex = createRoadTextures(false);
    roadTex.colorMap.repeat.set(1, 1);
    roadTex.roughMap.repeat.set(1, 1);
    roadTex.normalMap.repeat.set(1, 1);
    this.roadMat = new THREE.MeshStandardMaterial({
      map: roadTex.colorMap,
      roughnessMap: roadTex.roughMap,
      normalMap: roadTex.normalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughness: 1.0,
      metalness: 0.04,
      envMapIntensity: 0.95,
      color: 0xe6eaf2,
      side: THREE.DoubleSide
    });
    roadTex.wetMap.repeat.set(1, 1);
    enhanceWetRoadMaterial(this.roadMat, {
      wetMap: roadTex.wetMap,
      wetStrength: 0.86,
      isSunset: true,
      lampSpacing: 34.0,
      hasSideBuildings: false
    });
    const roadMesh = new THREE.Mesh(
      this.createRibbonGeometry(-TRACK_FULL_HALF, TRACK_FULL_HALF, 0.0, 1, 72),
      this.roadMat
    );
    roadMesh.receiveShadow = true;
    this.root.add(roadMesh);

    // 3) Outer Jersey barriers (left & right walls)
    const barrierTex = createBarrierTexture();
    barrierTex.repeat.set(1, 1);
    const barrierMat = new THREE.MeshStandardMaterial({
      map: barrierTex,
      normalMap: pbr.concreteNormalMap,
      normalScale: new THREE.Vector2(0.82, 0.82),
      roughnessMap: pbr.concreteRoughMap,
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    const leftWall = new THREE.Mesh(this.createVerticalWallGeometry(-TRACK_FULL_HALF - 0.1, 1.15, 76), barrierMat);
    const rightWall = new THREE.Mesh(this.createVerticalWallGeometry(TRACK_FULL_HALF + 0.1, 1.15, 76), barrierMat);
    this.root.add(leftWall, rightWall);

    // 4) Checkered Start / Finish Line painted on track + Overhead Arch Gantry at s = 0
    const f0 = this.frames[0];
    const angle0 = Math.atan2(f0.tangent.x, f0.tangent.z);

    const sfGroup = new THREE.Group();
    sfGroup.position.copy(f0.pos);
    sfGroup.rotation.y = angle0;

    const lineMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(TRACK_ROAD_HALF * 2, 2.8),
      new THREE.MeshBasicMaterial({ map: this.createCheckerTexture(), polygonOffset: true, polygonOffsetFactor: -1 })
    );
    lineMesh.rotation.x = -Math.PI / 2;
    lineMesh.position.y = 0.03;
    sfGroup.add(lineMesh);

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x2a3342, metalness: 0.78, roughness: 0.35 });
    const span = TRACK_FULL_HALF * 2 + 2.0;
    for (const side of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.85, 8.6, 1.1), pillarMat);
      p.position.set(side * span * 0.5, 4.3, 0);
      sfGroup.add(p);
    }
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(span + 0.8, 2.35, 0.55),
      new THREE.MeshBasicMaterial({ map: this.createBannerTexture() })
    );
    banner.position.set(0, 8.0, 0);
    sfGroup.add(banner);
    this.root.add(sfGroup);

    // 5) Starting Grid Boxes behind the finish line (for 8 cars!)
    const gridMat = new THREE.MeshBasicMaterial({ color: 0xf4f7fa, opacity: 0.65, transparent: true });
    for (let slot = 0; slot < 8; slot++) {
      const row = Math.floor(slot / 2);
      const col = slot % 2;
      const gs = this.length - (7.5 + row * 8.2);
      const gd = col === 0 ? -3.4 : 3.4;
      const frame = this.sampleAt(gs);
      const gAng = Math.atan2(frame.tangent.x, frame.tangent.z);
      const bx = frame.pos.x + frame.right.x * gd;
      const bz = frame.pos.z + frame.right.z * gd;
      const box = new THREE.Group();
      box.position.set(bx, 0.025, bz);
      box.rotation.y = gAng;
      const frontBar = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 0.25).rotateX(-Math.PI / 2), gridMat);
      frontBar.position.z = 2.4;
      const lBar = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.2).rotateX(-Math.PI / 2), gridMat);
      lBar.position.set(-1.35, 0, 1.3);
      const rBar = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 2.2).rotateX(-Math.PI / 2), gridMat);
      rBar.position.set(1.35, 0, 1.3);
      box.add(frontBar, lBar, rBar);
      this.root.add(box);
    }

    // 6) Roadside Grandstands flanking Start/Finish straight (tiered spectator seating + LED fascia!)
    const standTex = createGrandstandTexture();
    const standMat = new THREE.MeshStandardMaterial({
      map: standTex,
      roughness: 0.62,
      metalness: 0.18
    });
    const standSideMat = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.68, metalness: 0.35 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x0b7ba0, roughness: 0.32, metalness: 0.68 });
    const fasciaMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    for (const sPos of [20, 65, this.length - 45]) {
      const fr = this.sampleAt(sPos);
      const ang = Math.atan2(fr.tangent.x, fr.tangent.z);
      for (const side of [-1, 1]) {
        const gs = new THREE.Group();
        gs.position.set(
          fr.pos.x + fr.right.x * side * (TRACK_FULL_HALF + 10.5),
          0,
          fr.pos.z + fr.right.z * side * (TRACK_FULL_HALF + 10.5)
        );
        gs.rotation.y = ang;
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(8, 6.5, 28),
          [standMat, standMat, standSideMat, standSideMat, standSideMat, standSideMat]
        );
        base.position.y = 3.25;
        const roof = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.45, 29), roofMat);
        roof.position.set(-side * 1.1, 7.6, 0);
        roof.rotation.z = side * 0.12;
        const fascia = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 29.2), fasciaMat);
        fascia.position.set(-side * 6.3, 6.9, 0);
        gs.add(base, roof, fascia);
        this.root.add(gs);
      }
    }

    // 7) Chunked GPU-Instanced Trackside Props, Palms, Trees, Grass, Rocks, Curbs & Background Buildings
    const lampGlowTex = createGlowTexture('rgba(255,214,140,0.92)', 'rgba(255,150,50,0)');
    const sharedLampHaloMat = new THREE.SpriteMaterial({
      map: lampGlowTex, transparent: true, opacity: 0.68, blending: THREE.AdditiveBlending, depthWrite: false
    });
    this.lampGlowMats.push(sharedLampHaloMat);

    const chevMat = new THREE.MeshBasicMaterial({ color: 0xffb300 });
    const chevGeo = new THREE.BoxGeometry(0.18, 0.95, 2.2);
    const curbGeo = new THREE.BoxGeometry(0.55, 0.05, 3.2);
    const curbRedMat = new THREE.MeshStandardMaterial({ color: 0xd9382e, roughness: 0.68 });
    const curbWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf0f4f8, roughness: 0.62 });
    this.archKit = createArchitectureKit();
    this.propKit = getInstancedPropKit();

    const pk = this.propKit;
    this.instancedProps = new ChunkedInstancedManager(this.root, 140);
    const ip = this.instancedProps;
    ip.registerLayer('lampPole',   { geoHi: pk.geo.lampPoleGeo,     mat: pk.mat.poleMat,     category: 'prop',     shuffleGroup: 'lamp',    lodDist: 180, maxDist: 420 });
    ip.registerLayer('lampBulb',   { geoHi: pk.geo.lampBulbGeo,     mat: pk.mat.bulbMat,     category: 'prop',     shuffleGroup: 'lamp',    lodDist: 180, maxDist: 420 });
    ip.registerLayer('curbRed',    { geoHi: curbGeo,                mat: curbRedMat,         category: 'prop',     lodDist: 180, maxDist: 380 });
    ip.registerLayer('curbWhite',  { geoHi: curbGeo,                mat: curbWhiteMat,       category: 'prop',     lodDist: 180, maxDist: 380 });
    ip.registerLayer('chevron',    { geoHi: chevGeo,                mat: chevMat,            category: 'prop',     lodDist: 180, maxDist: 400 });
    ip.registerLayer('palmTrunk',  { geoHi: pk.geo.palmTrunkGeo,    geoLo: pk.geo.palmTrunkLowGeo, mat: pk.mat.trunkMat, category: 'tree', shuffleGroup: 'palm', lodDist: 180, maxDist: 420, castShadow: true });
    ip.registerLayer('palmCrown',  { geoHi: pk.geo.palmCrownHiGeo,  geoLo: pk.geo.palmCrownLoGeo,  mat: pk.mat.palmLeafMat, category: 'tree', shuffleGroup: 'palm', lodDist: 155, maxDist: 420, castShadow: true });
    ip.registerLayer('pineTrunk',  { geoHi: pk.geo.pineTrunkGeo,    mat: pk.mat.trunkMat,    category: 'tree',     shuffleGroup: 'pine',    lodDist: 190, maxDist: 430, castShadow: true });
    ip.registerLayer('pineCanopy', { geoHi: pk.geo.pineCanopyHiGeo, geoLo: pk.geo.pineCanopyLoGeo, mat: pk.mat.pineLeafMat, category: 'tree', shuffleGroup: 'pine', lodDist: 165, maxDist: 430, castShadow: true });
    ip.registerLayer('parkTrunk',  { geoHi: pk.geo.parkTrunkGeo,    mat: pk.mat.trunkMat,    category: 'tree',     shuffleGroup: 'park',    lodDist: 190, maxDist: 420, castShadow: true });
    ip.registerLayer('parkCanopy', { geoHi: pk.geo.parkCanopyHiGeo, geoLo: pk.geo.parkCanopyLoGeo, mat: pk.mat.parkLeafMat, category: 'tree', shuffleGroup: 'park', lodDist: 160, maxDist: 420, castShadow: true });
    ip.registerLayer('shrub',      { geoHi: pk.geo.shrubHiGeo,      geoLo: pk.geo.shrubLoGeo, mat: pk.mat.shrubMat, category: 'shrub', lodDist: 120, maxDist: 280, castShadow: true });
    ip.registerLayer('grass',      { geoHi: pk.geo.grassTuftHiGeo,  geoLo: pk.geo.grassTuftLoGeo, mat: pk.mat.grassMat, category: 'grass', lodDist: 85, maxDist: 190 });
    ip.registerLayer('rock',       { geoHi: pk.geo.rockHiGeo,       geoLo: pk.geo.rockLoGeo, mat: pk.mat.rockMat, category: 'rock', lodDist: 135, maxDist: 340, castShadow: true });
    ip.registerLayer('propShadow', { geoHi: pk.geo.contactShadowGeo, mat: pk.mat.contactShadowMat, category: 'prop', lodDist: 190, maxDist: 260 });
    ip.registerLayer('bgTower0',   { geoHi: pk.geo.buildingHiGeo,   geoLo: pk.geo.buildingLoGeo, mat: this.archKit.facadeMats[0], category: 'building', shuffleGroup: 'bg0', lodDist: 320, maxDist: 650 });
    ip.registerLayer('bgCap0',     { geoHi: pk.geo.roofCapGeo,      geoLo: pk.geo.roofCapLoGeo,  mat: pk.mat.roofCapMat, category: 'building', shuffleGroup: 'bg0', lodDist: 320, maxDist: 650 });
    ip.registerLayer('bgTower1',   { geoHi: pk.geo.buildingHiGeo,   geoLo: pk.geo.buildingLoGeo, mat: this.archKit.facadeMats[1], category: 'building', shuffleGroup: 'bg1', lodDist: 320, maxDist: 650 });
    ip.registerLayer('bgCap1',     { geoHi: pk.geo.roofCapGeo,      geoLo: pk.geo.roofCapLoGeo,  mat: pk.mat.roofCapMat, category: 'building', shuffleGroup: 'bg1', lodDist: 320, maxDist: 650 });
    ip.registerLayer('bgTower2',   { geoHi: pk.geo.buildingHiGeo,   geoLo: pk.geo.buildingLoGeo, mat: this.archKit.facadeMats[2], category: 'building', shuffleGroup: 'bg2', lodDist: 320, maxDist: 650 });
    ip.registerLayer('bgCap2',     { geoHi: pk.geo.roofCapGeo,      geoLo: pk.geo.roofCapLoGeo,  mat: pk.mat.roofCapMat, category: 'building', shuffleGroup: 'bg2', lodDist: 320, maxDist: 650 });

    const rng = createRng(31415);
    const dummy = new THREE.Object3D();

    const addShadowDisc = (x, z, radius) => {
      dummy.position.set(x, -0.04, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(radius * 2, 1, radius * 2);
      dummy.updateMatrix();
      ip.addInstance('propShadow', x, z, dummy.matrix.clone());
    };

    // Fast minimum distance to circuit spline (sampled every 2 frames = 210 checks) so zero props ever hit road!
    const isClearOfTrack = (x, z, minClear = TRACK_FULL_HALF + 4.0) => {
      const minSq = minClear * minClear;
      for (let k = 0; k < this.samples; k += 2) {
        const fp = this.frames[k].pos;
        const dx = x - fp.x;
        const dz = z - fp.z;
        if (dx * dx + dz * dz < minSq) return false;
      }
      return true;
    };

    const addPalm = (x, z, h) => {
      const lean = (rng() - 0.5) * 0.16;
      const yaw = rng() * Math.PI * 2;
      dummy.position.set(x, -0.04, z);
      dummy.rotation.set(0, 0, lean);
      dummy.scale.set(1, h, 1);
      dummy.updateMatrix();
      ip.addInstance('palmTrunk', x, z, dummy.matrix.clone(), makeTint(rng, 0.86, 1.12, 0.05));

      const cs = 0.84 + rng() * 0.30;
      dummy.position.set(x - Math.sin(lean) * h, h * Math.cos(lean) - 0.14, z);
      dummy.rotation.set(0, yaw, lean * 0.65);
      dummy.scale.set(cs, cs, cs);
      dummy.updateMatrix();
      ip.addInstance('palmCrown', x, z, dummy.matrix.clone(), makeTint(rng, 0.80, 1.16, 0.08));
      addShadowDisc(x, z, 2.8 * cs);
    };

    for (let i = 0; i < this.samples; i += 10) {
      const f = this.frames[i];
      const ang = Math.atan2(f.tangent.x, f.tangent.z);
      const k = this.curvatures[i];

      // Instanced streetlamps (merged post+arm + bulb; halo sprite kept shared)
      for (const side of (i % 20 === 0 ? [-1, 1] : [1])) {
        const px = f.pos.x + f.right.x * side * (TRACK_FULL_HALF + 1.0);
        const pz = f.pos.z + f.right.z * side * (TRACK_FULL_HALF + 1.0);

        // lampPoleGeo arm extends along +X local; after rotation.y = ang, local +X = (cos(ang), 0, -sin(ang)) = -right
        // So align arm inward toward track center:
        const inDirX = -f.right.x * side;
        const inDirZ = -f.right.z * side;
        const armYaw = Math.atan2(-inDirZ, inDirX);

        dummy.position.set(px, 0, pz);
        dummy.rotation.set(0, armYaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ip.addInstance('lampPole', px, pz, dummy.matrix.clone());

        const bx = px + inDirX * 2.1;
        const bz = pz + inDirZ * 2.1;
        dummy.position.set(bx, 7.25, bz);
        dummy.rotation.set(0, ang, 0);
        dummy.updateMatrix();
        ip.addInstance('lampBulb', bx, bz, dummy.matrix.clone());

        const halo = new THREE.Sprite(sharedLampHaloMat);
        halo.position.set(bx, 7.1, bz);
        halo.scale.set(4.6, 4.6, 1);
        this.root.add(halo);
      }

      // Instanced low-profile red/white apex rumble curbs
      if (Math.abs(k) > 0.0042) {
        const innerSide = k > 0 ? 1 : -1;
        for (let sub = 0; sub < 4; sub++) {
          const cf = this.frames[(i + sub * 2) % this.samples];
          const cx = cf.pos.x + cf.right.x * innerSide * (TRACK_ROAD_HALF + 0.38);
          const cz = cf.pos.z + cf.right.z * innerSide * (TRACK_ROAD_HALF + 0.38);
          dummy.position.set(cx, 0.02, cz);
          dummy.rotation.set(0, Math.atan2(cf.tangent.x, cf.tangent.z), 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          ip.addInstance(sub % 2 === 0 ? 'curbRed' : 'curbWhite', cx, cz, dummy.matrix.clone());
        }
      }

      // Instanced corner chevron boards
      if (Math.abs(k) > 0.0055) {
        const outerSide = k > 0 ? -1 : 1;
        const bx = f.pos.x + f.right.x * outerSide * (TRACK_FULL_HALF + 0.65);
        const bz = f.pos.z + f.right.z * outerSide * (TRACK_FULL_HALF + 0.65);
        dummy.position.set(bx, 1.85, bz);
        dummy.rotation.set(0, ang, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ip.addInstance('chevron', bx, bz, dummy.matrix.clone());
      }

      // Instanced palm trees flanking the circuit
      if (i % 10 === 0 && i > 25) {
        for (const side of [-1, 1]) {
          if (rng() > 0.62) continue;
          const distOut = TRACK_FULL_HALF + 5.5 + rng() * 5.2;
          const tx = f.pos.x + f.right.x * side * distOut;
          const tz = f.pos.z + f.right.z * side * distOut;
          if (!isClearOfTrack(tx, tz, TRACK_FULL_HALF + 3.2)) continue;
          addPalm(tx, tz, 6.0 + rng() * 3.0);
        }
      }

      // Procedural grass tufts, shrubs, rocks & background trees along every track frame
      for (const side of [-1, 1]) {
        // Grass tufts just past outer barrier
        for (let g = 0; g < 3; g++) {
          const distOut = TRACK_FULL_HALF + 3.0 + rng() * 24.0;
          const gx = f.pos.x + f.right.x * side * distOut + (rng() - 0.5) * 8;
          const gz = f.pos.z + f.right.z * side * distOut + (rng() - 0.5) * 8;
          if (!isClearOfTrack(gx, gz, TRACK_FULL_HALF + 2.2)) continue;
          const sc = 0.72 + rng() * 0.90;
          dummy.position.set(gx, -0.06, gz);
          dummy.rotation.set(0, rng() * Math.PI * 2, 0);
          dummy.scale.set(sc, sc * (0.75 + rng() * 0.65), sc);
          dummy.updateMatrix();
          ip.addInstance('grass', gx, gz, dummy.matrix.clone(), makeTint(rng, 0.78, 1.18, 0.10));
        }

        // Roadside shrub
        if (rng() < 0.75) {
          const distOut = TRACK_FULL_HALF + 4.0 + rng() * 14.0;
          const sx = f.pos.x + f.right.x * side * distOut;
          const sz = f.pos.z + f.right.z * side * distOut;
          if (isClearOfTrack(sx, sz, TRACK_FULL_HALF + 2.8)) {
            const sc = 0.75 + rng() * 0.85;
            dummy.position.set(sx, -0.06, sz);
            dummy.rotation.set(0, rng() * Math.PI * 2, 0);
            dummy.scale.set(sc * (0.9 + rng() * 0.4), sc * (0.8 + rng() * 0.4), sc * (0.9 + rng() * 0.4));
            dummy.updateMatrix();
            ip.addInstance('shrub', sx, sz, dummy.matrix.clone(), makeTint(rng, 0.78, 1.16, 0.08));
            addShadowDisc(sx, sz, 1.45 * sc);
          }
        }

        // Outskirt rock outcrop
        if (rng() < 0.55) {
          const distOut = TRACK_FULL_HALF + 11.0 + rng() * 44.0;
          const rx = f.pos.x + f.right.x * side * distOut;
          const rz = f.pos.z + f.right.z * side * distOut;
          if (isClearOfTrack(rx, rz, TRACK_FULL_HALF + 6.0)) {
            const sc = 0.9 + rng() * 2.2;
            dummy.position.set(rx, -0.10, rz);
            dummy.rotation.set((rng() - 0.5) * 0.3, rng() * Math.PI * 2, (rng() - 0.5) * 0.3);
            dummy.scale.set(sc * (0.9 + rng() * 0.55), sc * (0.58 + rng() * 0.5), sc * (0.9 + rng() * 0.5));
            dummy.updateMatrix();
            ip.addInstance('rock', rx, rz, dummy.matrix.clone(), makeTint(rng, 0.76, 1.14, 0.07));
            addShadowDisc(rx, rz, 1.8 * sc);
          }
        }

        // Background pine/broadleaf tree groves
        if (rng() < 0.85) {
          const distOut = TRACK_FULL_HALF + 14.0 + rng() * 46.0;
          const tx = f.pos.x + f.right.x * side * distOut;
          const tz = f.pos.z + f.right.z * side * distOut;
          if (isClearOfTrack(tx, tz, TRACK_FULL_HALF + 8.5)) {
            const sc = 0.9 + rng() * 0.75;
            dummy.position.set(tx, -0.08, tz);
            dummy.rotation.set((rng() - 0.5) * 0.05, rng() * Math.PI * 2, (rng() - 0.5) * 0.05);
            dummy.scale.set(sc, sc * (0.92 + rng() * 0.4), sc);
            dummy.updateMatrix();
            const tm = dummy.matrix.clone();
            if (rng() < 0.58) {
              ip.addInstance('pineTrunk', tx, tz, tm, makeTint(rng, 0.85, 1.12, 0.05));
              ip.addInstance('pineCanopy', tx, tz, tm, makeTint(rng, 0.80, 1.16, 0.08));
              addShadowDisc(tx, tz, 3.2 * sc);
            } else {
              ip.addInstance('parkTrunk', tx, tz, tm, makeTint(rng, 0.85, 1.12, 0.05));
              ip.addInstance('parkCanopy', tx, tz, tm, makeTint(rng, 0.82, 1.16, 0.09));
              addShadowDisc(tx, tz, 3.5 * sc);
            }
          }
        }
      }

      // 6-style varied modern architectural city skyline framing the circuit!
      if (i % 30 === 0) {
        for (const side of [-1, 1]) {
          const distOut = TRACK_FULL_HALF + 28 + rng() * 32;
          const bx = f.pos.x + f.right.x * side * distOut;
          const bz = f.pos.z + f.right.z * side * distOut;
          const bw = 14 + rng() * 14;
          const bh = 22 + rng() * 48;
          const bd = 14 + rng() * 14;
          const variant = (Math.floor(i / 30) * 2 + (side > 0 ? 1 : 0)) % 6;
          const archStyle = (Math.floor(i / 30) + (side > 0 ? 3 : 0)) % 6;
          const bGroup = this.archKit.buildBuilding(bw, bh, bd, variant, archStyle);
          bGroup.position.set(bx, -0.1, bz);
          bGroup.rotation.y = ang;
          this.root.add(bGroup);
        }
      }

      // Extra GPU-instanced skyline towers filling outer horizon gaps in 3 facade styles
      if (i % 15 === 0) {
        for (const side of [-1, 1]) {
          const distOut = TRACK_FULL_HALF + 64 + rng() * 68;
          const bx = f.pos.x + f.right.x * side * distOut;
          const bz = f.pos.z + f.right.z * side * distOut;
          if (!isClearOfTrack(bx, bz, TRACK_FULL_HALF + 32)) continue;
          const bw = 13 + rng() * 17;
          const bd = 13 + rng() * 16;
          const bh = 20 + rng() * 46;
          dummy.position.set(bx, -0.6, bz);
          dummy.rotation.set(0, ang + (rng() - 0.5) * 0.4, 0);
          dummy.scale.set(bw, bh, bd);
          dummy.updateMatrix();
          const bm = dummy.matrix.clone();
          const styleIdx = (Math.floor(i / 15) + (side > 0 ? 1 : 0)) % 3;
          ip.addInstance(`bgTower${styleIdx}`, bx, bz, bm, makeTint(rng, 0.78, 1.10, 0.06));
          ip.addInstance(`bgCap${styleIdx}`, bx, bz, bm);
        }
      }
    }

    ip.build(4242);
    ip.update(0, 0, 'medium');
  }

  updateLOD(px, pz, quality = 'medium') {
    this._lastLodX = px;
    this._lastLodZ = pz;
    if (this.instancedProps) {
      this.instancedProps.update(px, pz, quality);
    }
  }

  setQuality(quality = 'medium') {
    this._quality = quality;
    const isPotato = quality === 'potato';
    if (this.roadMat) this.roadMat.normalScale.set(isPotato ? 0 : 0.82, isPotato ? 0 : 0.82);
    if (this.terrainMat) this.terrainMat.normalScale.set(isPotato ? 0 : 0.62, isPotato ? 0 : 0.62);
    if (this._envCfg) syncWetRoadUniforms(this.roadMat, this._envCfg, quality);
    if (this.propKit) this.propKit.setQuality(quality);
    if (this.instancedProps) {
      this.instancedProps.update(this._lastLodX || 0, this._lastLodZ || 0, quality);
    }
  }

  setEnvironment(cfg) {
    this._envCfg = cfg;
    this.roadMat.color.setHex(cfg.roadTint);
    this.terrainMat.color.setHex(cfg.grassTint);
    syncWetRoadUniforms(this.roadMat, cfg, this._quality || 'medium');
    for (const m of this.lampGlowMats) {
      m.opacity = cfg.lampGlow ? 0.78 : 0.0;
    }
    if (this.archKit) {
      this.archKit.setEnvironment(cfg);
    }
    if (this.propKit) {
      this.propKit.setEnvironment(cfg.id);
    }
  }

  setVisible(visible) {
    this.root.visible = visible;
  }
}
