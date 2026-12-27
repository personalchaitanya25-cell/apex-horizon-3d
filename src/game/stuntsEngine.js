import * as THREE from 'three';
import { createRoadTextures } from './textures.js';

const TRACK_HALF_W = 10.5;
const GRAVITY = 25.0;
const FINISH_Z = 1480;
const RUN_TIME = 95;

// Modular sky stunt course segments: flat decks + giant curved launch ramps + open-air gaps!
const COURSE_SEGMENTS = [
  // Launch straightaway + boost pad -> Ramp 1 (starter big air)
  { type: 'flat', z0: 0, z1: 110, y0: 0, y1: 0, boostZ: 70 },
  { type: 'ramp', z0: 110, z1: 175, y0: 0, y1: 13 },
  // Gap 175..235 -> elevated landing deck
  { type: 'flat', z0: 235, z1: 375, y0: 2, y1: 2, boostZ: 315 },
  { type: 'ramp', z0: 375, z1: 455, y0: 2, y1: 19 },
  // Gap 455..535 (huge air!) -> lower deck -> Ramp 3
  { type: 'flat', z0: 535, z1: 685, y0: 0, y1: 0, boostZ: 620 },
  { type: 'ramp', z0: 685, z1: 765, y0: 0, y1: 21 },
  // Gap 765..855 -> deck 4 -> Ramp 4 (super sky jump!)
  { type: 'flat', z0: 855, z1: 1015, y0: 4, y1: 4, boostZ: 945 },
  { type: 'ramp', z0: 1015, z1: 1105, y0: 4, y1: 28 },
  // Gap 1105..1205 -> elevated finish runway!
  { type: 'flat', z0: 1205, z1: 1560, y0: 2, y1: 2, boostZ: 1290 }
];

// Floating glowing stunt rings positioned right along the aerial jump arcs
const RING_SPECS = [
  { z: 198, y: 17.5, x: 0 },
  { z: 222, y: 13.0, x: 0 },
  { z: 482, y: 24.5, x: -3.2 },
  { z: 514, y: 18.0, x: 2.8 },
  { z: 794, y: 27.0, x: 0 },
  { z: 828, y: 20.0, x: 0 },
  { z: 1138, y: 34.0, x: -2.5 },
  { z: 1172, y: 24.5, x: 2.5 }
];

// Bonus gold stars hovering along mega-ramp peaks and runway lines
const STAR_SPECS = [
  { z: 210, y: 15.8, x: 0 },
  { z: 295, y: 4.2, x: -4.2 },
  { z: 498, y: 21.8, x: 0 },
  { z: 595, y: 2.4, x: 4.2 },
  { z: 812, y: 24.2, x: 0 },
  { z: 920, y: 6.2, x: -3.8 },
  { z: 1155, y: 29.8, x: 0 },
  { z: 1340, y: 4.4, x: 0 }
];

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Evaluates course elevation & ramp slope angle at world progress Z (positive forward).
 * Returns null when over an open-air sky gap!
 */
function sampleCourse(progressZ) {
  for (const s of COURSE_SEGMENTS) {
    if (progressZ >= s.z0 && progressZ <= s.z1) {
      const t = (progressZ - s.z0) / (s.z1 - s.z0);
      if (s.type === 'flat') {
        return { y: s.y0, slope: 0, seg: s };
      }
      // Smooth upward quadratic curve -> buttery launch feel with zero harsh kink!
      const len = s.z1 - s.z0;
      const dy = s.y1 - s.y0;
      const y = s.y0 + dy * (t * t);
      const slope = (2 * dy * t) / len;
      return { y, slope, seg: s };
    }
  }
  return null;
}

export class MegaRampStuntsController {
  constructor(engine) {
    this.engine = engine;
    this.active = false;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.engine.scene.add(this.root);

    this.courseBuilt = false;
    this.rings = [];
    this.stars = [];
    this.boostPads = [];

    this.time = 0;
    this.timeLeft = RUN_TIME;
    this.progressZ = 0;
    this.px = 0;
    this.pvx = 0;
    this.py = 0;
    this.pvy = 0;
    this.speedMs = 0;
    this.nitro = 100;
    this.isNitroActive = false;
    this.airborne = false;
    this.airTime = 0;
    this.jumpStartZ = 0;
    this.bestJumpM = 0;
    this.lastSafeZ = 0;
    this.lastSafeY = 0;

    // Trick rotation accumulators
    this.pitch = 0;
    this.roll = 0;
    this.pitchAccum = 0;
    this.rollAccum = 0;
    this.unbankedPts = 0;
    this.combo = 1;
    this.totalScore = 0;
    this.tricksDone = 0;
    this.ringsHit = 0;
    this.starsHit = 0;
    this.cleanLandings = 0;
    this.runCoins = 0;

    this.wheelSpin = 0;
    this.shakeAmount = 0;
    this.hudTimer = 0;
    this.finished = false;
  }

  buildCourse() {
    if (this.courseBuilt) return;
    this.courseBuilt = true;

    const roadTex = createRoadTextures(false);
    roadTex.colorMap.repeat.set(1, 2);
    const deckMat = new THREE.MeshStandardMaterial({
      map: roadTex.colorMap,
      roughness: 0.85,
      metalness: 0.12,
      color: 0xf4f8ff,
      side: THREE.DoubleSide
    });
    const railCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const railGold = new THREE.MeshBasicMaterial({ color: 0xffc233 });
    const underMat = new THREE.MeshStandardMaterial({ color: 0x1d2838, metalness: 0.65, roughness: 0.42 });
    const padMat = new THREE.MeshBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.86 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc233 });
    const ringCyan = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
    const railGeo = new THREE.BoxGeometry(0.45, 0.72, 1);

    for (const s of COURSE_SEGMENTS) {
      const steps = s.type === 'ramp' ? 20 : 6;
      const len = s.z1 - s.z0;
      const dz = len / steps;

      for (let i = 0; i < steps; i++) {
        const zA = s.z0 + i * dz;
        const zB = zA + dz;
        const tA = (zA - s.z0) / len;
        const tB = (zB - s.z0) / len;
        const yA = s.type === 'ramp' ? s.y0 + (s.y1 - s.y0) * (tA * tA) : s.y0;
        const yB = s.type === 'ramp' ? s.y0 + (s.y1 - s.y0) * (tB * tB) : s.y0;

        const segLen = Math.hypot(dz, yB - yA) + 0.12;
        const pitch = Math.atan2(yB - yA, dz);
        const midZ = -((zA + zB) * 0.5);
        const midY = (yA + yB) * 0.5;

        const slab = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 2, 0.85, segLen), s.type === 'ramp' ? underMat : deckMat);
        slab.position.set(0, midY - 0.42, midZ);
        slab.rotation.x = pitch;
        slab.receiveShadow = true;
        this.root.add(slab);

        if (s.type === 'ramp') {
          // Top luminous asphalt surface on ramp
          const top = new THREE.Mesh(new THREE.PlaneGeometry(TRACK_HALF_W * 2, segLen), deckMat);
          top.position.set(0, midY + 0.03, midZ);
          top.rotation.x = -Math.PI / 2 + pitch;
          this.root.add(top);
        }

        // Neon side guardrails (cyan on decks, gold on giant ramps!)
        for (const sx of [-1, 1]) {
          const r = new THREE.Mesh(railGeo, s.type === 'ramp' ? railGold : railCyan);
          r.scale.set(1, 1, segLen);
          r.position.set(sx * (TRACK_HALF_W + 0.2), midY + 0.35, midZ);
          r.rotation.x = pitch;
          this.root.add(r);
        }
      }

      // Support pillar under flat decks for epic high-altitude depth
      if (s.type === 'flat') {
        const midZ = -(s.z0 + s.z1) * 0.5;
        const pil = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.6, 56, 10), underMat);
        pil.position.set(0, s.y0 - 28.5, midZ);
        this.root.add(pil);
      }

      // Glowing launch chevrons at ramp lip
      if (s.type === 'ramp') {
        const lip = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 1.6, 0.16, 2.2), railGold);
        lip.position.set(0, s.y1 + 0.12, -s.z1 + 1.1);
        this.root.add(lip);
      }

      // Boost pad leading into each ramp
      if (s.boostZ) {
        const pad = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.14, 14), padMat);
        pad.position.set(0, s.y0 + 0.08, -s.boostZ);
        this.root.add(pad);
        this.boostPads.push({ z: s.boostZ, y: s.y0, used: false });
      }
    }

    // Floating Neon Stunt Rings
    const ringGeo = new THREE.TorusGeometry(6.2, 0.48, 10, 28);
    RING_SPECS.forEach((spec, idx) => {
      const m = new THREE.Mesh(ringGeo, idx % 2 === 0 ? ringMat : ringCyan);
      m.position.set(spec.x, spec.y, -spec.z);
      this.root.add(m);
      this.rings.push({ ...spec, mesh: m, hit: false });
    });

    // Floating Gold Bonus Stars (spin brightly on jump arcs & decks!)
    const starGeo = new THREE.OctahedronGeometry(1.55, 0);
    const starMat = new THREE.MeshStandardMaterial({
      color: 0xffd54f, emissive: 0xffa000, emissiveIntensity: 0.72, metalness: 0.85, roughness: 0.2
    });
    STAR_SPECS.forEach((spec) => {
      const m = new THREE.Mesh(starGeo, starMat);
      m.position.set(spec.x, spec.y, -spec.z);
      this.root.add(m);
      this.stars.push({ ...spec, mesh: m, hit: false });
    });

    // Epic Finish Gate Arch at FINISH_Z
    const archGroup = new THREE.Group();
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(1.6, 16, 1.6), underMat);
      col.position.set(sx * (TRACK_HALF_W + 0.4), 10, -FINISH_Z);
      archGroup.add(col);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(TRACK_HALF_W * 2 + 2.4, 2.6, 1.6), railGold);
    bar.position.set(0, 17, -FINISH_Z);
    archGroup.add(bar);
    this.root.add(archGroup);

    // Scenic low-altitude clouds below course so jumps feel MASSIVE!
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xeef5fc, transparent: true, opacity: 0.42 });
    const cloudGeo = new THREE.SphereGeometry(18, 10, 8);
    for (let i = 0; i < 18; i++) {
      const cl = new THREE.Mesh(cloudGeo, cloudMat);
      cl.scale.set(1.6 + (i % 3) * 0.5, 0.28, 1.2 + (i % 2) * 0.5);
      cl.position.set(((i * 73) % 180) - 90, -28 - (i % 4) * 5, -i * 95);
      this.root.add(cl);
    }
  }

  start(save) {
    this.buildCourse();
    this.active = true;
    this.finished = false;
    this.save = save;

    const e = this.engine;
    for (const ch of e.world.chunks) ch.visible = false;
    e.world.mountainGroup.visible = false;

    this.root.visible = true;
    e.loadPlayerCar(save?.selectedCarId || 'veloce');
    e.camera.far = 900;
    e.camera.updateProjectionMatrix();

    // Reset course rings, bonus stars & boost pads
    for (const r of this.rings) {
      r.hit = false;
      r.mesh.visible = true;
      r.mesh.scale.set(1, 1, 1);
    }
    for (const st of this.stars) {
      st.hit = false;
      st.mesh.visible = true;
    }
    this.starsHit = 0;
    for (const p of this.boostPads) p.used = false;

    this.time = 0;
    this.timeLeft = RUN_TIME;
    this.progressZ = 8;
    this.px = 0;
    this.pvx = 0;
    this.py = 0;
    this.pvy = 0;
    this.speedMs = 26;
    this.nitro = 100;
    this.isNitroActive = false;
    this.airborne = false;
    this.airTime = 0;
    this.jumpStartZ = 0;
    this.bestJumpM = 0;
    this.lastSafeZ = 10;
    this.lastSafeY = 0;

    this.pitch = 0;
    this.roll = 0;
    this.pitchAccum = 0;
    this.rollAccum = 0;
    this.unbankedPts = 0;
    this.combo = 1;
    this.totalScore = 0;
    this.tricksDone = 0;
    this.ringsHit = 0;
    this.cleanLandings = 0;
    this.runCoins = 0;
    this.shakeAmount = 0;

    e.playerCar.root.position.set(this.px, this.py, -this.progressZ);
    e.playerCar.root.rotation.set(0, 0, 0);
    e.playerCar.chassis.rotation.set(0, 0, 0);
    e.sound.unlock();
    e.sound.setPaused(false);
  }

  cleanup() {
    this.active = false;
    this.root.visible = false;
    const e = this.engine;
    for (const ch of e.world.chunks) ch.visible = true;
    e.world.mountainGroup.visible = true;
    e.camera.far = 420;
    e.camera.updateProjectionMatrix();
  }

  setEnvironment() {
    // Inherits sky shader & daylight/sunset lighting directly
  }

  respawnOnDeck() {
    this.progressZ = this.lastSafeZ;
    this.py = this.lastSafeY + 1.0;
    this.pvy = 0;
    this.px = 0;
    this.pvx = 0;
    this.speedMs = 28;
    this.pitch = 0;
    this.roll = 0;
    this.pitchAccum = 0;
    this.rollAccum = 0;
    this.unbankedPts = 0;
    this.combo = 1;
    this.airborne = false;
    this.engine.cb.onEvent?.({ type: 'reset', label: 'BACK ON TRACK', points: 0, coins: 0 });
  }

  update(dt) {
    if (!this.active || this.finished) return;
    const e = this.engine;
    const stats = e.playerStats;
    const inp = e.input;
    this.time += dt;
    this.timeLeft -= dt;
    if (this.timeLeft <= 0) {
      this.finishRun(false);
      return;
    }

    const steerInput = Math.max(-1, Math.min(1, (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.tiltSteer || 0)));
    const gas = inp.accel || (e.save?.settings?.autoGas !== false && !inp.brake);
    const brake = inp.brake;
    const canNitro = inp.nitro && this.nitro > 4;
    this.isNitroActive = canNitro;

    if (canNitro) this.nitro = Math.max(0, this.nitro - 25 * dt);
    else this.nitro = Math.min(100, this.nitro + 9 * dt);

    // Forward propulsion
    const maxMs = Math.max(58, stats.topSpeed / 3.6) * (canNitro ? 1.24 : 1.0);
    if (!this.airborne) {
      if (brake) this.speedMs = Math.max(12, this.speedMs - 34 * dt);
      else if (gas || canNitro) this.speedMs = Math.min(maxMs, this.speedMs + 22 * stats.accel * (canNitro ? 1.8 : 1.0) * dt);
      else this.speedMs = Math.max(20, this.speedMs - 6 * dt);
    } else if (canNitro) {
      // Mid-air nitro boosts carry & hang-time!
      this.speedMs = Math.min(maxMs + 10, this.speedMs + 16 * dt);
      this.pvy += 5.5 * dt;
    }

    this.progressZ += this.speedMs * dt;
    if (this.progressZ >= FINISH_Z) {
      this.finishRun(true);
      return;
    }

    // Steering vs Mid-Air Tricks!
    if (!this.airborne) {
      this.pvx += (steerInput * 14 * stats.handling - this.pvx) * Math.min(1, 9.5 * dt);
      this.px += this.pvx * dt;
      this.px = Math.max(-(TRACK_HALF_W - 1.3), Math.min(TRACK_HALF_W - 1.3, this.px));
    } else {
      // Gentle lateral air drift + full 360° Barrel Rolls (Left/Right) & Front/Back Flips (Gas/Brake)!
      this.px += steerInput * 4.2 * dt;
      this.px = Math.max(-TRACK_HALF_W - 4, Math.min(TRACK_HALF_W + 4, this.px));

      const rollRate = steerInput * 6.2;
      this.roll += rollRate * dt;
      this.rollAccum += Math.abs(rollRate * dt);
      if (this.rollAccum >= Math.PI * 1.88) {
        this.rollAccum -= Math.PI * 2;
        this.tricksDone++;
        this.combo = Math.min(8, this.combo + 1);
        this.unbankedPts += 400;
        this.nitro = Math.min(100, this.nitro + 18);
        e.sound.playStuntTrick();
        e.cb.onEvent?.({ type: 'trick', label: 'BARREL ROLL!', points: 400 * this.combo, coins: 35 });
        this.runCoins += 35;
      }

      let pitchRate = 0;
      if (inp.accel) pitchRate = -5.6; // Front flip
      else if (inp.brake) pitchRate = 5.6; // Back flip
      this.pitch += pitchRate * dt;
      this.pitchAccum += Math.abs(pitchRate * dt);
      if (this.pitchAccum >= Math.PI * 1.88) {
        this.pitchAccum -= Math.PI * 2;
        this.tricksDone++;
        this.combo = Math.min(8, this.combo + 1);
        const isBack = pitchRate > 0;
        const pts = isBack ? 500 : 450;
        this.unbankedPts += pts;
        this.nitro = Math.min(100, this.nitro + 22);
        e.sound.playStuntTrick();
        e.cb.onEvent?.({ type: 'trick', label: isBack ? 'BACK FLIP!' : 'FRONT FLIP!', points: pts * this.combo, coins: 45 });
        this.runCoins += 45;
      }
    }

    // Track elevation & launch physics
    const ground = sampleCourse(this.progressZ);
    if (!this.airborne) {
      if (ground && Math.abs(this.px) <= TRACK_HALF_W + 0.5) {
        if (ground.seg.type === 'flat') {
          this.lastSafeZ = Math.max(8, this.progressZ - 14);
          this.lastSafeY = ground.y;
        }
        this.py = ground.y;
        this.pitch += (Math.atan(ground.slope) - this.pitch) * Math.min(1, 14 * dt);
        this.roll += (0 - this.roll) * Math.min(1, 14 * dt);
        this.pvy = ground.slope * this.speedMs;

        // Launch cleanly right at ramp exit edge!
        if (ground.seg.type === 'ramp' && this.progressZ > ground.seg.z1 - 2.2) {
          this.airborne = true;
          this.airTime = 0;
          this.jumpStartZ = this.progressZ;
          this.pvy = Math.max(15.5, ground.slope * this.speedMs * 1.18);
          this.unbankedPts = 200;
          e.sound.playStuntLaunch();
          e.spawnSparks(this.px, this.py + 0.3, -this.progressZ, 12, 0xffc233, 10);
        }
      } else {
        // Rolled off edge into open air
        this.airborne = true;
        this.airTime = 0;
        this.jumpStartZ = this.progressZ;
      }
    } else {
      // Airborne ballistics!
      this.airTime += dt;
      this.pvy -= GRAVITY * dt;
      this.py += this.pvy * dt;

      if (ground && Math.abs(this.px) <= TRACK_HALF_W + 1.0 && this.pvy <= 0 && this.py <= ground.y + 0.4 && this.py >= ground.y - 3.5) {
        // LANDED!
        this.py = ground.y;
        this.pvy = 0;
        this.airborne = false;
        const jumpDist = Math.round(this.progressZ - this.jumpStartZ);
        if (jumpDist > this.bestJumpM) this.bestJumpM = jumpDist;

        const pitchErr = Math.abs(wrapAngle(this.pitch));
        const rollErr = Math.abs(wrapAngle(this.roll));
        const isClean = pitchErr < 1.05 && rollErr < 1.1;

        if (isClean) {
          const distBonus = Math.max(0, jumpDist * 8);
          const banked = Math.round((this.unbankedPts + distBonus) * this.combo);
          this.totalScore += banked;
          this.cleanLandings++;
          this.runCoins += Math.floor(banked / 20);
          this.shakeAmount = 0.22;
          e.spawnSparks(this.px, this.py + 0.3, -this.progressZ, 18, 0x00ffaa, 12);
          e.sound.playRingPass(this.combo);
          e.cb.onEvent?.({ type: 'land', label: `CLEAN LAND! ${jumpDist}m`, points: banked, coins: Math.floor(banked / 20) });
        } else {
          // Rough bounce — resets unbanked combo cleanly without annoying instant death
          this.speedMs = Math.max(18, this.speedMs * 0.72);
          this.shakeAmount = 0.42;
          e.spawnSparks(this.px, this.py + 0.3, -this.progressZ, 20, 0xff5a1f, 14);
          e.sound.playCollision(0.75);
          e.cb.onEvent?.({ type: 'rough', label: 'ROUGH LANDING', points: 0, coins: 0 });
        }
        this.unbankedPts = 0;
        this.combo = 1;
        this.pitchAccum = 0;
        this.rollAccum = 0;
        this.pitch = 0;
        this.roll = 0;
      } else if (this.py < -22) {
        this.respawnOnDeck();
      }
    }

    // Boost pads
    for (const p of this.boostPads) {
      if (!p.used && Math.abs(this.progressZ - p.z) < 7.5 && Math.abs(this.py - p.y) < 2.0 && Math.abs(this.px) < 4.0) {
        p.used = true;
        this.speedMs = Math.min(72, Math.max(this.speedMs + 16, 48));
        this.nitro = Math.min(100, this.nitro + 35);
        this.shakeAmount = 0.16;
        e.sound.playStuntLaunch();
        e.cb.onEvent?.({ type: 'boost', label: 'TURBO PAD!', points: 150, coins: 20 });
        this.totalScore += 150;
        this.runCoins += 20;
      }
    }

    // Stunt Rings
    for (const r of this.rings) {
      r.mesh.rotation.z += 1.4 * dt;
      if (!r.hit && Math.abs(this.progressZ - r.z) < 5.5 && Math.hypot(this.px - r.x, this.py - r.y) < 7.6) {
        r.hit = true;
        r.mesh.visible = false;
        this.ringsHit++;
        this.combo = Math.min(8, this.combo + 1);
        this.unbankedPts += 350;
        this.nitro = Math.min(100, this.nitro + 30);
        this.runCoins += 45;
        e.spawnSparks(r.x, r.y, -r.z, 18, 0xffc233, 14);
        e.sound.playRingPass(this.combo);
        e.cb.onEvent?.({ type: 'ring', label: 'SKY RING!', points: 350 * this.combo, coins: 45 });
      }
    }

    // Floating Gold Bonus Stars
    for (const st of this.stars) {
      if (st.hit) continue;
      st.mesh.rotation.y += 2.8 * dt;
      st.mesh.position.y = st.y + Math.sin(this.time * 3.8 + st.z) * 0.45;
      if (Math.abs(this.progressZ - st.z) < 4.5 && Math.hypot(this.px - st.x, this.py - st.y) < 4.8) {
        st.hit = true;
        st.mesh.visible = false;
        this.starsHit++;
        this.totalScore += 120;
        this.runCoins += 25;
        this.nitro = Math.min(100, this.nitro + 16);
        e.spawnSparks(st.x, st.y, -st.z, 12, 0xffd54f, 11);
        e.sound.playCoin(3);
        e.cb.onEvent?.({ type: 'star', label: 'BONUS STAR!', points: 120, coins: 25 });
      }
    }

    // Update car transforms (full 3D pitch & roll!)
    this.wheelSpin += (this.speedMs / 0.36) * dt;
    for (const w of e.playerCar.allWheels) w.spin.rotation.x = -this.wheelSpin;
    for (const fw of e.playerCar.frontWheels) fw.pivot.rotation.y = this.airborne ? 0 : -steerInput * 0.28;
    e.playerCar.root.position.set(this.px, this.py, -this.progressZ);
    e.playerCar.root.rotation.set(0, 0, 0);
    e.playerCar.chassis.rotation.set(this.pitch, 0, this.roll);
    e.playerCar.setBraking(brake && !this.airborne);
    e.playerCar.setNitro(canNitro, this.time);

    // Epic high-flying chase camera
    const sx = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    const sy = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.9);

    const camBack = this.airborne ? 11.2 : (8.4 + (canNitro ? 1.0 : 0));
    const camHeight = this.airborne ? 3.8 : 2.9;
    e.camera.position.x += (this.px * 0.72 - e.camera.position.x) * Math.min(1, 7 * dt) + sx;
    e.camera.position.y += ((this.py + camHeight) - e.camera.position.y) * Math.min(1, 6 * dt) + sy;
    e.camera.position.z += ((-this.progressZ + camBack) - e.camera.position.z) * Math.min(1, 10 * dt);
    e.camera.lookAt(this.px * 0.55, this.py + (this.airborne ? 0.5 : 0.9), -this.progressZ - 18);
    e.camera.fov += ((this.airborne ? 68 : 62) + (canNitro ? 8 : 0) - e.camera.fov) * Math.min(1, 5 * dt);
    e.camera.updateProjectionMatrix();

    e.lights.dir.position.set(this.px + 28, this.py + 34, -this.progressZ - 24);
    e.lights.dir.target.position.set(this.px, this.py, -this.progressZ - 8);
    e.lights.dir.target.updateMatrixWorld();

    const speedKmh = this.speedMs * 3.6;
    const { gear, rpmRatio } = e.getGearInfo(speedKmh, stats.topSpeed);
    e.sound.updateDriving(speedKmh, stats.topSpeed, gear, rpmRatio, true, canNitro, brake && !this.airborne, steerInput, 0, false);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.05;
      e.cb.onHud?.({
        mode: 'stunts',
        speedKmh: Math.round(speedKmh),
        maxSpeedKmh: stats.topSpeed,
        gear,
        rpmRatio,
        nitro: this.nitro,
        isNitro: canNitro,
        stuntScore: this.totalScore,
        combo: this.combo,
        airborne: this.airborne,
        altM: Math.max(0, Math.round(this.py)),
        unbanked: this.unbankedPts,
        ringsHit: this.ringsHit,
        totalRings: this.rings.length,
        timeLeft: Math.max(0, Math.ceil(this.timeLeft)),
        progressPct: Math.min(100, Math.round((this.progressZ / FINISH_Z) * 100)),
        runCoins: this.runCoins
      });
    }
  }

  finishRun(reachedGoal) {
    this.finished = true;
    const e = this.engine;
    const scoreCoins = Math.floor(this.totalScore / 14);
    const goalBonus = reachedGoal ? 600 : 0;
    const totalCoins = this.runCoins + scoreCoins + goalBonus;
    e.sound.updateDriving(0, 280, 1, 0, false, false, false, 0);
    e.sound.playRaceFinish(reachedGoal || this.totalScore >= 1500);

    e.cb.onArcadeEnd?.({
      mode: 'stunts',
      won: reachedGoal,
      title: reachedGoal ? 'COURSE COMPLETE!' : 'TIME UP!',
      subtitle: reachedGoal ? 'Conquered the Sky Stunt Park!' : 'Stunt Run Finished',
      totalCoins,
      stats: [
        { label: 'STUNT SCORE', value: `${this.totalScore.toLocaleString()}` },
        { label: 'TRICKS LANDED', value: `${this.tricksDone}` },
        { label: 'RINGS HIT', value: `${this.ringsHit} / ${this.rings.length}` },
        { label: 'BEST JUMP', value: `${this.bestJumpM}m` },
        { label: 'COURSE BONUS', value: `+${goalBonus}` },
        { label: 'TOTAL COINS', value: `+${totalCoins}`, gold: true }
      ]
    });
  }
}
