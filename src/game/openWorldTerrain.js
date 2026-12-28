import * as THREE from 'three';
import {
  ROAD_SEGMENTS,
  BAY_WATER,
  PARK_RECT,
  BUILDINGS
} from './openWorldMap.js';
import { simplex2D, fbm2D, ridged2D, createNoiseTerrainTextures } from './noise.js';
import { getPBRKit } from './pbrKit.js';
import { getInstancedPropKit } from './proceduralInstancing.js';

const CHUNK_SIZE = 118;
const GRID_COUNT = 6; // 6x6 chunks covering ~[-354..354] around Apex Bay
const WORLD_ORIGIN_X = -GRID_COUNT * CHUNK_SIZE * 0.5 + 10;
const WORLD_ORIGIN_Z = -GRID_COUNT * CHUNK_SIZE * 0.5;
const SEG_HIGH = 22;
const SEG_LOW = 10;

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function distToRoadSegment(x, z, seg) {
  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - seg.x1) * dx + (z - seg.z1) * dz) / lenSq));
  return Math.hypot(x - (seg.x1 + t * dx), z - (seg.z1 + t * dz));
}

/**
 * Computes [0..1] flatten mask where 0 = completely flat city/road/park (y = -0.05m)
 * and 1 = natural procedural rolling hills & mountains!
 */
function getHillMask(x, z) {
  // 1) Keep coastal bay channel depressed underwater cleanly
  if (x > BAY_WATER.minX - 6 && x < BAY_WATER.maxX + 6) return -1;

  // 2) Keep EVERY road, intersection, bridge approach, and shortcut silky smooth!
  let minRoadMargin = 999;
  for (let i = 0; i < ROAD_SEGMENTS.length; i++) {
    const seg = ROAD_SEGMENTS[i];
    const d = distToRoadSegment(x, z, seg) - (seg.hw + 12.0);
    if (d < minRoadMargin) minRoadMargin = d;
  }
  if (minRoadMargin <= 0) return 0;
  let mask = smoothstep(0, 26, minRoadMargin);

  // 3) Flatten Central Park Plaza + Shopping Street + Parking Lots
  if (x > PARK_RECT.minX - 10 && x < PARK_RECT.maxX + 10 && z > PARK_RECT.minZ - 10 && z < PARK_RECT.maxZ + 10) {
    return 0;
  }
  if (x > -24 && x < 28 && z > -64 && z < 64) return 0; // Main Ave Shopping Street
  if (x > 180 && x < 218 && z > -24 && z < 24) return 0; // East Coastal Parking Lot
  if (x > -60 && x < -24 && z > 84 && z < 114) return 0; // Park South Parking Lot

  // 4) Flatten landmarks (Petrol Station, Service Garage, Residential Houses)
  if (Math.hypot(x + 126, z + 122) < 28) return 0;
  if (Math.hypot(x + 126, z - 122) < 28) return 0;
  if (x > -200 && x < -172 && Math.abs(z) > 95 && Math.abs(z) < 152) return 0;

  // 5) Flatten all Downtown/Coastal Building footprints (+ safety apron)
  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    const dx = Math.abs(x - b.x) - (b.w * 0.5 + 10);
    const dz = Math.abs(z - b.z) - (b.d * 0.5 + 10);
    if (dx <= 0 && dz <= 0) return 0;
  }

  return mask;
}

/**
 * Deterministic Simplex Noise + Ridged Multifractal height sampler for Apex Bay.
 * Guaranteed y = -0.05 under roads/buildings/parks so driving physics stay untouched!
 */
export function sampleProceduralHeight(x, z) {
  const mask = getHillMask(x, z);
  if (mask < 0) {
    // Coastal bay seabed smoothly recessed beneath animated water shader
    return -3.2;
  }
  if (mask <= 0.001) return -0.05;

  // Outer perimeter mountain ring starts ramping up naturally past city blocks
  const edgeX = Math.max(0, Math.abs(x - 10) - 188);
  const edgeZ = Math.max(0, Math.abs(z) - 156);
  const outerDist = Math.hypot(edgeX, edgeZ);
  const mountainWeight = smoothstep(4, 78, outerDist);

  // Subtle rolling meadow hills inside empty blocks & greenbelts
  const meadow = fbm2D(x * 0.011, z * 0.011, 4) * 0.5 + 0.5;
  const hillH = (meadow * meadow) * 9.5;

  // Broad, majestic coastal mountain range (avoids sharp needle-cone spikes!)
  const massif = fbm2D(x * 0.0044 + 1.9, z * 0.0044 - 2.3, 4) * 0.5 + 0.5;
  const ridgeRaw = ridged2D(x * 0.0052 + 4.2, z * 0.0052 - 1.8, 3);
  const softRidge = ridgeRaw * (0.45 + 0.55 * massif); // round off razor-sharp pyramid tips
  const foothills = (fbm2D(x * 0.013 - 2.1, z * 0.013 + 3.4, 3) * 0.5 + 0.5) * 9.5;
  const detail = fbm2D(x * 0.022, z * 0.022, 2) * 2.6;
  const mtnH = mountainWeight * (massif * 26.0 + softRidge * 24.0 + foothills + detail);

  return -0.05 + mask * (hillH * 0.65 + mtnH);
}

function writeVertexColor(out, idx, h, slope, palette, nVar) {
  const cGrass = palette.grass;
  const cSlope = palette.slope;
  const cRock = palette.rock;
  const cPeak = palette.peak;

  let r = cGrass[0], g = cGrass[1], b = cGrass[2];
  // Multi-tone natural grass + damp moss + warm meadow patchiness from Simplex noise
  const patch = nVar * 0.11;
  r += patch * 0.9; g += patch * 1.15; b -= patch * 0.45;

  // Blend dry dirt/soil band along gentle slopes & mid-elevations
  const dirtAmt = smoothstep(0.10, 0.30, slope + Math.max(0, nVar * 0.14));
  r = r * (1 - dirtAmt * 0.65) + cSlope[0] * (dirtAmt * 0.65);
  g = g * (1 - dirtAmt * 0.65) + cSlope[1] * (dirtAmt * 0.65);
  b = b * (1 - dirtAmt * 0.65) + cSlope[2] * (dirtAmt * 0.65);

  // Blend steeper slopes into natural stratified cliff rock
  const rockAmt = smoothstep(0.22, 0.56, slope + Math.max(0, (h - 16) / 40));
  r = r * (1 - rockAmt) + cRock[0] * rockAmt;
  g = g * (1 - rockAmt) + cRock[1] * rockAmt;
  b = b * (1 - rockAmt) + cRock[2] * rockAmt;

  // Blend high peaks into sunlit alpine caps / mesa highlights
  const peakAmt = smoothstep(32, 54, h + nVar * 6.0);
  r = r * (1 - peakAmt) + cPeak[0] * peakAmt;
  g = g * (1 - peakAmt) + cPeak[1] * peakAmt;
  b = b * (1 - peakAmt) + cPeak[2] * peakAmt;

  out[idx] = Math.max(0, Math.min(1, r));
  out[idx + 1] = Math.max(0, Math.min(1, g));
  out[idx + 2] = Math.max(0, Math.min(1, b));
}

const BIOME_PALETTES = {
  sunset: {
    grass: [0.30, 0.44, 0.27],
    slope: [0.46, 0.37, 0.29],
    rock:  [0.34, 0.29, 0.36],
    peak:  [0.62, 0.48, 0.48],
    rockHex: 0x625666,
    tuftHex: 0x456b38,
    pineHex: 0x265438
  },
  day: {
    grass: [0.27, 0.49, 0.25],
    slope: [0.47, 0.41, 0.30],
    rock:  [0.42, 0.45, 0.50],
    peak:  [0.86, 0.90, 0.95],
    rockHex: 0x76808a,
    tuftHex: 0x3b7234,
    pineHex: 0x215836
  },
  desert: {
    grass: [0.74, 0.52, 0.31],
    slope: [0.68, 0.40, 0.23],
    rock:  [0.54, 0.30, 0.20],
    peak:  [0.86, 0.65, 0.46],
    rockHex: 0x9b5a3a,
    tuftHex: 0x948040,
    pineHex: 0x4d733e
  },
  snow: {
    grass: [0.78, 0.85, 0.92],
    slope: [0.56, 0.64, 0.72],
    rock:  [0.38, 0.45, 0.53],
    peak:  [0.95, 0.98, 1.00],
    rockHex: 0x687686,
    tuftHex: 0x6c8882,
    pineHex: 0x28544e
  }
};

function buildChunkGeometry(cx, cz, segs) {
  const geo = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const hCache = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const wx = cx + pos.getX(i);
    const wz = cz + pos.getZ(i);
    const h = sampleProceduralHeight(wx, wz);
    pos.setY(i, h);
    hCache[i] = h;
  }
  geo.computeVertexNormals();
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return { geo, hCache };
}

function paintChunkColors(geo, hCache, cx, cz, palette) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const col = geo.attributes.color.array;
  for (let i = 0; i < pos.count; i++) {
    const wx = cx + pos.getX(i);
    const wz = cz + pos.getZ(i);
    const ny = Math.max(0, Math.min(1, norm.getY(i)));
    const slope = 1 - ny;
    const nVar = simplex2D(wx * 0.032, wz * 0.032);
    writeVertexColor(col, i * 3, hCache[i], slope, palette, nVar);
  }
  geo.attributes.color.needsUpdate = true;
}

/**
 * Chunk-based procedural Simplex Noise terrain controller with LOD meshes,
 * instanced low-poly boulders, grass tufts, and mountain conifers!
 */
export class OpenWorldTerrain {
  constructor(parentGroup) {
    this.root = new THREE.Group();
    parentGroup.add(this.root);

    const maps = createNoiseTerrainTextures();
    const pbr = getPBRKit();
    this.terrainMat = new THREE.MeshStandardMaterial({
      map: maps.colorMap,
      normalMap: maps.normalMap,
      normalScale: new THREE.Vector2(0.88, 0.88),
      roughnessMap: maps.roughMap,
      vertexColors: true,
      roughness: 0.94,
      metalness: 0.02
    });
    const pk = getInstancedPropKit();
    this.rockMat = pk.mat.rockMat;
    this.tuftMat = pk.mat.grassMat;
    this.trunkMat = pk.mat.trunkMat;
    this.pineMat = pk.mat.pineLeafMat;

    // Reuse upgraded multi-tier fluted pine, arching grass tuft & clustered boulder geometries
    const rockGeo = pk.geo.rockLoGeo;
    const tuftGeo = pk.geo.grassTuftLoGeo;
    const trunkGeo = pk.geo.pineTrunkGeo;
    const pineGeo = pk.geo.pineCanopyHiGeo;

    this.chunks = [];

    const dummy = new THREE.Object3D();
    const tmpCol = new THREE.Color();

    for (let gx = 0; gx < GRID_COUNT; gx++) {
      for (let gz = 0; gz < GRID_COUNT; gz++) {
        const cx = WORLD_ORIGIN_X + (gx + 0.5) * CHUNK_SIZE;
        const cz = WORLD_ORIGIN_Z + (gz + 0.5) * CHUNK_SIZE;

        // Build High LOD & Low LOD chunk meshes
        const hi = buildChunkGeometry(cx, cz, SEG_HIGH);
        const lo = buildChunkGeometry(cx, cz, SEG_LOW);

        const highMesh = new THREE.Mesh(hi.geo, this.terrainMat);
        highMesh.position.set(cx, 0, cz);
        highMesh.receiveShadow = true;

        const lowMesh = new THREE.Mesh(lo.geo, this.terrainMat);
        lowMesh.position.set(cx, 0, cz);
        lowMesh.visible = false;

        this.root.add(highMesh, lowMesh);

        // Scatter natural low-poly boulders, grass tufts, and mountain conifers via Simplex noise!
        const chunkRocks = [];
        const chunkTufts = [];
        const chunkTrunks = [];
        const chunkPines = [];

        const step = 14;
        for (let lx = -CHUNK_SIZE * 0.45; lx <= CHUNK_SIZE * 0.45; lx += step) {
          for (let lz = -CHUNK_SIZE * 0.45; lz <= CHUNK_SIZE * 0.45; lz += step) {
            const jx = simplex2D(cx + lx * 0.13, cz + lz * 0.17) * 6.0;
            const jz = simplex2D(cx + lx * 0.19 + 3.1, cz + lz * 0.11 - 2.4) * 6.0;
            const wx = cx + lx + jx;
            const wz = cz + lz + jz;

            const mask = getHillMask(wx, wz);
            if (mask < 0.35) continue; // never place rocks/trees on roads, parks, or city plots!

            const h = sampleProceduralHeight(wx, wz);
            // Skip very steep cliff faces so distant LOD triangles never leave floating rocks or trees
            const dhx = Math.abs(sampleProceduralHeight(wx + 5, wz) - sampleProceduralHeight(wx - 5, wz));
            const dhz = Math.abs(sampleProceduralHeight(wx, wz + 5) - sampleProceduralHeight(wx, wz - 5));
            if (Math.max(dhx, dhz) > 4.2) continue;

            const nPick = simplex2D(wx * 0.08, wz * 0.08);
            const nForest = fbm2D(wx * 0.015 + 7.4, wz * 0.015 - 3.9, 2);
            const nTint = 0.84 + (simplex2D(wx * 0.21 + 1.3, wz * 0.21 - 2.7) * 0.5 + 0.5) * 0.30;

            if (nPick > 0.38 && h < 24) {
              // Natural rock / boulder outcrop sunk firmly into slope
              const sc = 0.85 + Math.abs(nPick) * 2.15;
              dummy.position.set(wx, h - sc * 0.35, wz);
              dummy.rotation.set(nPick * 0.16, wx * 0.37, nForest * 0.14);
              dummy.scale.set(sc * (1.05 + Math.abs(nForest) * 0.35), sc * 0.78, sc * 0.95);
              dummy.updateMatrix();
              chunkRocks.push({ m: dummy.matrix.clone(), t: nTint });
            } else if (nForest > 0.04 && h > 0.5 && h < 20) {
              // Natural multi-tier conifer pine cluster firmly rooted in hills
              const sc = 0.82 + Math.abs(nForest) * 1.35;
              dummy.position.set(wx, h - 0.85, wz);
              dummy.rotation.set((nPick * 0.04), wx * 0.5, (nForest * 0.04));
              dummy.scale.set(sc, sc * (0.88 + Math.abs(nPick) * 0.42), sc);
              dummy.updateMatrix();
              chunkTrunks.push({ m: dummy.matrix.clone(), t: 0.88 + nTint * 0.14 });
              chunkPines.push({ m: dummy.matrix.clone(), t: nTint });
            } else if (nPick < -0.18 && h < 11) {
              // Arching grass tuft cluster on sunlit meadows
              const sc = 0.72 + Math.abs(nPick) * 0.85;
              dummy.position.set(wx, h - 0.12, wz);
              dummy.rotation.set(0, wz * 0.4, 0);
              dummy.scale.set(sc, sc * (0.72 + Math.abs(nForest) * 0.32), sc);
              dummy.updateMatrix();
              chunkTufts.push({ m: dummy.matrix.clone(), t: nTint });
            }
          }
        }

        const makeInst = (geo, mat, items) => {
          if (items.length === 0) return null;
          const im = new THREE.InstancedMesh(geo, mat, items.length);
          for (let i = 0; i < items.length; i++) {
            im.setMatrixAt(i, items[i].m);
            tmpCol.setRGB(items[i].t, items[i].t, items[i].t * 0.96);
            im.setColorAt(i, tmpCol);
          }
          im.instanceMatrix.needsUpdate = true;
          if (im.instanceColor) im.instanceColor.needsUpdate = true;
          im.computeBoundingSphere();
          this.root.add(im);
          return { mesh: im, baseCount: items.length };
        };

        const props = {
          rocks: makeInst(rockGeo, this.rockMat, chunkRocks),
          tufts: makeInst(tuftGeo, this.tuftMat, chunkTufts),
          trunks: makeInst(trunkGeo, this.trunkMat, chunkTrunks),
          pines: makeInst(pineGeo, this.pineMat, chunkPines)
        };

        this.chunks.push({ cx, cz, hi, lo, highMesh, lowMesh, props });
      }
    }

    this.currentEnv = 'sunset';
    this.setEnvironment('sunset');
  }

  setEnvironment(envId = 'sunset') {
    const palette = BIOME_PALETTES[envId] || BIOME_PALETTES.sunset;
    this.currentEnv = envId;
    this.rockMat.color.setHex(palette.rockHex);
    this.tuftMat.color.setHex(palette.tuftHex);
    this.pineMat.color.setHex(palette.pineHex);
    for (const ch of this.chunks) {
      paintChunkColors(ch.hi.geo, ch.hi.hCache, ch.cx, ch.cz, palette);
      paintChunkColors(ch.lo.geo, ch.lo.hCache, ch.cx, ch.cz, palette);
    }
  }

  /**
   * Distance-based chunk LOD switching & quality-tier density scaling (zero GC per frame!).
   */
  updateLOD(px, pz, quality = 'medium') {
    const isPotato = quality === 'potato';
    const isLow = quality === 'low';
    const highDistSq = isPotato ? 0 : (isLow ? 125 * 125 : 185 * 185);
    const maxDistSq = isPotato ? 260 * 260 : (isLow ? 340 * 340 : 440 * 440);
    const propDensity = isPotato ? 0.45 : (isLow ? 0.72 : (quality === 'high' ? 1.0 : 0.88));
    this.terrainMat.normalScale.set(isPotato ? 0 : 0.88, isPotato ? 0 : 0.88);

    const applyEntry = (entry, visible, density) => {
      if (!entry) return;
      entry.mesh.visible = visible;
      if (visible) {
        const cnt = Math.max(1, Math.floor(entry.baseCount * density));
        if (entry.mesh.count !== cnt) entry.mesh.count = cnt;
      }
    };

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      const dx = ch.cx - px;
      const dz = ch.cz - pz;
      const dSq = dx * dx + dz * dz;

      if (dSq > maxDistSq) {
        ch.highMesh.visible = false;
        ch.lowMesh.visible = false;
        applyEntry(ch.props.rocks, false, propDensity);
        applyEntry(ch.props.tufts, false, propDensity);
        applyEntry(ch.props.trunks, false, propDensity);
        applyEntry(ch.props.pines, false, propDensity);
        continue;
      }

      const useHigh = dSq <= highDistSq;
      ch.highMesh.visible = useHigh;
      ch.lowMesh.visible = !useHigh;

      const showLargeProps = !isPotato || dSq < 190 * 190;
      applyEntry(ch.props.rocks, showLargeProps, propDensity);
      applyEntry(ch.props.trunks, showLargeProps, propDensity);
      applyEntry(ch.props.pines, showLargeProps, propDensity);
      applyEntry(ch.props.tufts, useHigh && !isPotato, propDensity);
    }
  }
}
