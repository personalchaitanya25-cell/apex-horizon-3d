import * as THREE from 'three';
import { LANE_CENTERS, ROAD_HALF, SHOULDER_WIDTH, CARS } from './data.js';
import { buildSportsCar } from './carBuilder.js';
import { buildTrafficVehicle } from './trafficBuilder.js';

const POLICE_WHITE = { id: 'pol_w', hex: 0xecf1f8, metalness: 0.45, roughness: 0.22 };
const POLICE_DARK = { id: 'pol_d', hex: 0x111722, metalness: 0.62, roughness: 0.28 };
const POLICE_DEF = CARS[1]; // Apex RS chassis silhouette for aggressive interceptor look

let sharedPoliceDecalMat = null;
function getPoliceDecalMat() {
  if (sharedPoliceDecalMat) return sharedPoliceDecalMat;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0e1624';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#f2f6fb';
  ctx.fillRect(0, 8, 256, 48);
  ctx.fillStyle = '#0e1624';
  ctx.font = 'bold 40px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('POLICE', 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedPoliceDecalMat = new THREE.MeshBasicMaterial({ map: tex });
  return sharedPoliceDecalMat;
}

/**
 * Builds a sleek Police Interceptor reusing the sculpted sports car model
 * plus a front bull-bar push bumper, POLICE door decals, and flashing red/blue LED roof lightbar.
 */
function buildPoliceInterceptor(seed = 0) {
  const car = buildSportsCar(POLICE_DEF, seed % 2 === 0 ? POLICE_WHITE : POLICE_DARK);
  const group = car.root;

  const darkMat = new THREE.MeshStandardMaterial({ color: 0x141a24, metalness: 0.72, roughness: 0.30 });
  const redMat = new THREE.MeshBasicMaterial({ color: 0xff2244 });
  const blueMat = new THREE.MeshBasicMaterial({ color: 0x1b8dff });
  const whiteTrim = new THREE.MeshStandardMaterial({ color: 0xf0f4fa, metalness: 0.35, roughness: 0.25 });

  // Side accent stripe door wrap + POLICE typography decals
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.26, 2.0), seed % 2 === 0 ? darkMat : whiteTrim);
  stripe.position.set(0, 0.56, 0.02);
  car.chassis.add(stripe);

  const decalMat = getPoliceDecalMat();
  for (const sx of [-1, 1]) {
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.24), decalMat);
    decal.position.set(sx * 1.055, 0.56, 0.02);
    decal.rotation.y = sx * (Math.PI / 2);
    car.chassis.add(decal);
  }

  // Heavy-duty front interceptor push-bar bullbar
  const barTop = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.10, 0.12), darkMat);
  barTop.position.set(0, 0.52, -2.38);
  car.chassis.add(barTop);
  for (const sx of [-0.46, 0.46]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.46, 0.16), darkMat);
    post.position.set(sx, 0.36, -2.34);
    car.chassis.add(post);
  }

  // Roof LED Lightbar housing + red/blue strobe pods
  const podBase = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.10, 0.24), darkMat);
  podBase.position.set(0, 1.24, -0.08);
  car.chassis.add(podBase);

  const redLed = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.22), redMat);
  redLed.position.set(-0.30, 1.28, -0.08);
  car.chassis.add(redLed);

  const blueLed = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.12, 0.22), blueMat);
  blueLed.position.set(0.30, 1.28, -0.08);
  car.chassis.add(blueLed);

  // Additive strobe halos (visible from long distance!)
  const makeStrobe = (colorHex, x) => {
    const mat = new THREE.SpriteMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const sp = new THREE.Sprite(mat);
    sp.position.set(x, 1.38, -0.08);
    sp.scale.set(2.4, 2.4, 1);
    car.chassis.add(sp);
    return sp;
  };
  const redHalo = makeStrobe(0xff2244, -0.32);
  const blueHalo = makeStrobe(0x1b8dff, 0.32);

  return {
    car,
    group,
    redLed,
    blueLed,
    redHalo,
    blueHalo
  };
}

export class PoliceChaseController {
  constructor(engine) {
    this.engine = engine;
    this.active = false;
    this.root = new THREE.Group();
    this.engine.scene.add(this.root);

    this.cops = [];
    this.roadblocks = [];
    this.spikeStrips = [];
    this.traffic = [];
    this.coins = [];

    this.time = 0;
    this.elapsed = 0;
    this.distanceM = 0;
    this.score = 0;
    this.runCoins = 0;
    this.heat = 1;
    this.takedowns = 0;
    this.roadblocksEvaded = 0;
    this.bountyMult = 1;
    this.bountyTimer = 0;
    this.bustedMeter = 0; // 0..100
    this.wave = 1;
    this.waveTimer = 0;
    this.topSpeedKmh = 0;

    this.playerX = 0;
    this.playerVelX = 0;
    this.speedMs = 0;
    this.nitro = 100;
    this.isNitroActive = false;
    this.wheelSpin = 0;
    this.shakeAmount = 0;
    this.hitCooldown = 0;

    this.spawnBlockTimer = 6.5;
    this.spikeTimer = 9.5;
    this.spawnTrafficTimer = 1.6;
    this.coinTimer = 2.4;
    this.sirenTimer = 0;
    this.sirenHigh = false;
    this.hudTimer = 0;
    this.finished = false;
  }

  start(save) {
    this.cleanup();
    this.active = true;
    this.finished = false;
    this.save = save;

    const e = this.engine;
    e.world.setTwoWay(false);
    e.loadPlayerCar(save?.selectedCarId || 'veloce');
    e.camera.far = 460;
    e.camera.updateProjectionMatrix();

    this.playerX = LANE_CENTERS[2];
    this.playerVelX = 0;
    this.speedMs = 28; // crisp 100 km/h hot-pursuit launch
    this.nitro = 100;
    this.isNitroActive = false;
    this.wheelSpin = 0;
    this.shakeAmount = 0;
    this.hitCooldown = 0;

    this.time = 0;
    this.elapsed = 0;
    this.distanceM = 0;
    this.score = 0;
    this.runCoins = 0;
    this.heat = 1;
    this.takedowns = 0;
    this.roadblocksEvaded = 0;
    this.bountyMult = 1;
    this.bountyTimer = 0;
    this.bustedMeter = 0;
    this.wave = 1;
    this.waveTimer = 0;
    this.topSpeedKmh = 100;

    this.spawnBlockTimer = 7.5;
    this.spikeTimer = 9.0;
    this.spawnTrafficTimer = 1.5;
    this.coinTimer = 2.0;
    this.sirenTimer = 0.2;
    this.hudTimer = 0;

    e.playerCar.root.position.set(this.playerX, 0, 0);
    e.playerCar.root.rotation.set(0, 0, 0);
    e.playerCar.chassis.rotation.set(0, 0, 0);
    e.sound.unlock();
    e.sound.setPaused(false);

    // Launch with 2 active interceptors visibly flanking & blocking ahead (red/blue strobes in frame!)
    this.spawnCop(-4.2, -5.5, 'flank', -1);
    this.spawnCop(3.8, -16.5, 'chase', 1);

    // Initial distant traffic & coins
    this.spawnTraffic(LANE_CENTERS[1], -95);
    this.spawnCoinArc(LANE_CENTERS[2], -58, 5);
  }

  cleanup() {
    this.active = false;
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.cops = [];
    this.roadblocks = [];
    this.spikeStrips = [];
    this.traffic = [];
    this.coins = [];
  }

  setEnvironment() {
    // Uses HighwayWorld environment lighting directly
  }

  spawnCop(x, z, role = 'chase', side = 1) {
    const model = buildPoliceInterceptor(this.cops.length);
    model.group.position.set(x, 0, z);
    this.root.add(model.group);
    this.cops.push({
      model,
      x,
      z,
      vx: 0,
      speedMs: this.speedMs + 2,
      hp: 100,
      role,
      side,
      state: 'active', // 'active' | 'wrecked'
      spinVel: 0,
      targetOffsetZ: role === 'flank' ? (-4.5 + Math.random() * 5.2) : (-15.0 + Math.random() * 5.5),
      ramTimer: 2 + Math.random() * 2.5,
      hitCd: 0
    });
  }

  spawnRoadblock() {
    const group = new THREE.Group();
    const z = -195;
    // Always guarantee at least 1 wide clearly open escape lane!
    const openIdx = Math.floor(Math.random() * 4);
    const blockIndices = [];
    const blockCount = this.heat >= 3 ? 3 : 2;
    for (let i = 0; i < 4; i++) {
      if (i !== openIdx && blockIndices.length < blockCount) {
        blockIndices.push(i);
      }
    }
    // Shuffle slightly when blocking 2 lanes so gap moves dynamically
    if (blockCount === 2) {
      const candidates = [0, 1, 2, 3].filter((i) => i !== openIdx);
      blockIndices.length = 0;
      for (let i = candidates.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
      }
      blockIndices.push(candidates[0], candidates[1]);
    }

    const barrierMat = new THREE.MeshStandardMaterial({ color: 0x3b4452, roughness: 0.72, metalness: 0.15 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
    const flareMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff6200, roughness: 0.6 });
    const barGeo = new THREE.BoxGeometry(3.2, 0.92, 0.72);
    const stripeGeo = new THREE.BoxGeometry(3.26, 0.20, 0.76);
    const coneGeo = new THREE.ConeGeometry(0.26, 0.72, 8);
    const flareGeo = new THREE.SphereGeometry(0.24, 8, 8);

    const hazards = [];
    for (const li of blockIndices) {
      const lx = LANE_CENTERS[li];
      // Add either an angled parked cruiser OR heavy concrete barrier + glowing flares
      if (li === blockIndices[0] && Math.random() > 0.35) {
        const cruiser = buildPoliceInterceptor(li);
        cruiser.group.position.set(lx, 0, 0);
        cruiser.group.rotation.y = (lx < 0 ? 0.55 : -0.55);
        group.add(cruiser.group);
        hazards.push({ x: lx, halfW: 1.55, halfL: 2.0, cruiser });
      } else {
        const bar = new THREE.Mesh(barGeo, barrierMat);
        bar.position.set(lx, 0.46, 0);
        const st = new THREE.Mesh(stripeGeo, stripeMat);
        st.position.set(lx, 0.70, 0);
        const c1 = new THREE.Mesh(coneGeo, coneMat);
        c1.position.set(lx - 1.15, 0.36, 1.4);
        const c2 = new THREE.Mesh(coneGeo, coneMat);
        c2.position.set(lx + 1.15, 0.36, 1.4);
        const fl = new THREE.Mesh(flareGeo, flareMat);
        fl.position.set(lx, 0.24, 2.2);
        group.add(bar, st, c1, c2, fl);
        hazards.push({ x: lx, halfW: 1.5, halfL: 0.9 });
      }
    }

    // Subtle green chevron arrow indicator on open lane so mobile players read gap instantly!
    const openX = LANE_CENTERS[openIdx];
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.75 });
    const guide = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 3.6), arrowMat);
    guide.position.set(openX, 0.08, 1.5);
    group.add(guide);

    group.position.set(0, 0, z);
    this.root.add(group);
    this.roadblocks.push({ group, z, hazards, passed: false, openX });
  }

  spawnSpikeStrip() {
    const group = new THREE.Group();
    const z = -192;
    const laneIdx = Math.floor(Math.random() * 4);
    // Cover 2 adjacent lanes (leaves 2 clear lanes!)
    const startIdx = Math.min(2, laneIdx);
    const lx1 = LANE_CENTERS[startIdx];
    const lx2 = LANE_CENTERS[startIdx + 1];
    const centerX = (lx1 + lx2) * 0.5;
    const span = Math.abs(lx2 - lx1) + 2.8;

    const baseMat = new THREE.MeshStandardMaterial({ color: 0x202630, metalness: 0.85, roughness: 0.28 });
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xe6edf5, metalness: 0.95, roughness: 0.14 });
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xffd000, transparent: true, opacity: 0.85 });

    const bar = new THREE.Mesh(new THREE.BoxGeometry(span, 0.10, 0.42), baseMat);
    bar.position.set(centerX, 0.05, 0);
    group.add(bar);

    const spikeGeo = new THREE.ConeGeometry(0.06, 0.26, 4);
    const count = Math.floor(span / 0.45);
    for (let i = 0; i <= count; i++) {
      const sp = new THREE.Mesh(spikeGeo, spikeMat);
      sp.position.set(centerX - span * 0.46 + (i / count) * span * 0.92, 0.16, 0);
      group.add(sp);
    }

    const warnLine = new THREE.Mesh(new THREE.BoxGeometry(span, 0.04, 0.18), warnMat);
    warnLine.position.set(centerX, 0.04, 1.8);
    group.add(warnLine);

    group.position.set(0, 0, z);
    this.root.add(group);
    this.spikeStrips.push({ group, warnLine, x: centerX, halfW: span * 0.48, z, hit: false, passed: false });
  }

  spawnTraffic(x, z) {
    const types = ['sedan', 'hatch', 'suv', 'truck'];
    const type = types[Math.floor(Math.random() * types.length)];
    const mesh = buildTrafficVehicle(type);
    mesh.group.position.set(x, 0, z);
    this.root.add(mesh.group);
    const speedMs = type === 'truck' ? 14 : (17 + Math.random() * 6);
    this.traffic.push({
      mesh,
      x,
      z,
      speedMs,
      halfW: type === 'truck' ? 1.25 : 0.95,
      halfL: type === 'truck' ? 3.7 : 2.15
    });
  }

  spawnCoinArc(x, startZ, count) {
    const e = this.engine;
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const coinMesh = new THREE.Mesh(e.coinGeo, e.coinMat);
      const halo = new THREE.Sprite(e.coinHaloMat);
      halo.scale.set(1.7, 1.7, 1);
      g.add(coinMesh, halo);
      const z = startZ - i * 4.5;
      g.position.set(x, 1.05, z);
      this.root.add(g);
      this.coins.push({ group: g, coinMesh, x, z, collected: false });
    }
  }

  update(dt) {
    if (!this.active || this.finished) return;
    const e = this.engine;
    const stats = e.playerStats;
    const inp = e.input;
    this.time += dt;
    this.elapsed += dt;
    this.waveTimer += dt;
    if (this.hitCooldown > 0) this.hitCooldown -= dt;

    // Police siren alternating wail
    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = this.heat >= 3 ? 0.34 : 0.44;
      this.sirenHigh = !this.sirenHigh;
      const nearestCop = this.cops.some((c) => c.state === 'active' && Math.abs(c.z) < 28);
      if (nearestCop) e.sound.playSirenPulse(this.sirenHigh);
    }

    // Steering & forward acceleration (reusing responsive highway controls!)
    const steerInput = Math.max(-1, Math.min(1, (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.tiltSteer || 0)));
    const accel = inp.accel || (e.save?.settings?.autoGas !== false);
    const brake = inp.brake;
    const canNitro = inp.nitro && this.nitro > 4;
    this.isNitroActive = canNitro;

    if (canNitro) {
      this.nitro = Math.max(0, this.nitro - 28 * dt);
    } else {
      this.nitro = Math.min(100, this.nitro + 8.5 * dt);
    }

    const maxMs = (stats.topSpeed / 3.6) * (canNitro ? 1.24 : 1.0);
    if (brake) {
      this.speedMs = Math.max(8, this.speedMs - 34 * dt);
    } else if (accel || canNitro) {
      const accelRate = (16 * stats.accel) * (canNitro ? 1.9 : 1.0);
      this.speedMs = Math.min(maxMs, this.speedMs + accelRate * dt);
    } else {
      this.speedMs = Math.max(16, this.speedMs - 5 * dt);
    }

    const speedKmh = this.speedMs * 3.6;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    const handbrake = Boolean(inp.handbrake);
    if (handbrake && this.speedMs > 6) {
      this.speedMs = Math.max(6, this.speedMs - 14.5 * dt);
      if (Math.random() < 0.65) e.spawnSmoke(this.playerX, 0.25, 1.4, 1.1);
    }

    const steerPower = (12.6 + (handbrake ? 5.2 : 0)) * stats.handling;
    const targetVx = steerInput * steerPower;
    this.playerVelX += (targetVx - this.playerVelX) * Math.min(1, (handbrake ? 7.0 : 10.5) * dt);
    this.playerX += this.playerVelX * dt;

    // Gentle wall bounce along shoulders
    const boundX = ROAD_HALF + SHOULDER_WIDTH - 1.15;
    if (Math.abs(this.playerX) > boundX) {
      this.playerX = Math.sign(this.playerX) * boundX;
      this.playerVelX = -this.playerVelX * 0.25;
      this.speedMs = Math.max(14, this.speedMs * 0.94);
      e.spawnSparks(this.playerX + Math.sign(this.playerX) * 0.8, 0.5, 0, 5, 0xffaa33, 6);
      e.sound.playWallScrape();
    }

    // Update player visuals
    this.wheelSpin += (this.speedMs / 0.36) * dt;
    for (const w of e.playerCar.allWheels) w.spin.rotation.x = -this.wheelSpin;
    for (const fw of e.playerCar.frontWheels) fw.pivot.rotation.y = -steerInput * 0.30;
    e.playerCar.root.position.set(this.playerX, 0, 0);
    e.playerCar.root.rotation.y = -this.playerVelX * 0.025;
    e.playerCar.chassis.rotation.z = this.playerVelX * 0.008;
    e.playerCar.setBraking(brake);
    e.playerCar.setNitro(canNitro, this.time);
    if (canNitro && Math.random() < 0.55) {
      e.spawnSparks(this.playerX + (Math.random() - 0.5) * 0.8, 0.28, 2.3, 1, 0x00e5ff, 4.5);
    }

    const moved = this.speedMs * dt;
    this.distanceM += moved;
    this.score += moved * (0.85 + this.heat * 0.22);
    e.world.update(moved);

    // Wave / Heat progression (5 intense Heat waves -> 150s escape!)
    if (this.waveTimer >= 26) {
      this.waveTimer = 0;
      if (this.heat < 5) {
        this.heat++;
        this.wave++;
        const bonus = 150 + this.heat * 80;
        this.runCoins += bonus;
        this.score += 500 * this.heat;
        this.nitro = Math.min(100, this.nitro + 35);
        e.sound.playLapComplete(this.heat === 5);
        e.cb.onEvent?.({
          type: 'police',
          label: `HEAT LEVEL ${this.heat}!`,
          points: 500 * this.heat,
          coins: bonus
        });
        // Add reinforcements up to 4 active interceptors
        const activeCops = this.cops.filter((c) => c.state === 'active').length;
        if (activeCops < Math.min(4, 1 + this.heat)) {
          const sx = (Math.random() > 0.5 ? 1 : -1) * 4.8;
          this.spawnCop(sx, -26, this.heat % 2 === 0 ? 'flank' : 'chase', Math.sign(sx));
        }
      } else {
        // Survived Heat 5 wave -> Escaped Victory!
        this.finishRun('ESCAPED');
        return;
      }
    }

    // Keep patrol pressure alive
    if (this.cops.filter((c) => c.state === 'active').length < Math.min(3, 1 + Math.floor(this.heat / 2))) {
      const side = Math.random() > 0.5 ? 1 : -1;
      this.spawnCop(side * 4.5, -24, Math.random() > 0.4 ? 'flank' : 'chase', side);
    }

    // Flash strobe lightbars on all active cops
    const flashA = Math.sin(this.time * 19) > 0;
    const pHalfW = e.playerCarDef.width * 0.46;
    const pHalfL = e.playerCarDef.length * 0.46;
    let copsClose = 0;

    for (let i = this.cops.length - 1; i >= 0; i--) {
      const c = this.cops[i];
      if (c.hitCd > 0) c.hitCd -= dt;

      if (c.state === 'wrecked') {
        c.z += (this.speedMs - 5) * dt;
        c.model.group.position.set(c.x, 0, c.z);
        c.model.group.rotation.y += c.spinVel * dt;
        c.model.redHalo.material.opacity = 0;
        c.model.blueHalo.material.opacity = 0;
        if (Math.random() < 0.35) e.spawnSmoke(c.x, 0.7, c.z, 1.4);
        if (c.z > 32) {
          this.root.remove(c.model.group);
          this.cops.splice(i, 1);
        }
        continue;
      }

      // Intelligent Pursuit & Flanking AI
      c.model.redHalo.material.opacity = flashA ? 0.85 : 0.05;
      c.model.blueHalo.material.opacity = !flashA ? 0.85 : 0.05;
      c.ramTimer -= dt;

      let targetX = this.playerX + (c.role === 'flank' ? c.side * 2.55 : 0);
      let targetZ = c.targetOffsetZ;
      if (c.ramTimer <= 0) {
        // Attempt aggressive pit-maneuver / flank pinch!
        targetX = this.playerX;
        targetZ = -0.2;
        if (c.ramTimer < -1.8) c.ramTimer = 2.6 + Math.random() * 2.2;
      }
      targetX = Math.max(-ROAD_HALF - 0.6, Math.min(ROAD_HALF + 0.6, targetX));

      // Smart cop avoidance around civilian traffic ahead
      for (const tr of this.traffic) {
        if (Math.abs(tr.z - c.z) < 12 && Math.abs(tr.x - targetX) < 2.2) {
          targetX += tr.x >= 0 ? -3.4 : 3.4;
          targetX = Math.max(-ROAD_HALF - 0.5, Math.min(ROAD_HALF + 0.5, targetX));
          break;
        }
      }

      const dx = targetX - c.x;
      c.vx += (Math.max(-9.5, Math.min(9.5, dx * 3.8)) - c.vx) * Math.min(1, 5.5 * dt);
      c.x += c.vx * dt;

      // Rubber-band relative Z position so pursuit stays intense & clearly visible!
      const dzDesired = targetZ - c.z;
      const copChaseBoost = 1 + this.heat * 0.06;
      const relZVel = Math.max(-16, Math.min(18, dzDesired * 1.65 * copChaseBoost));
      c.z += relZVel * dt;

      // Keep active interceptors inside dramatic chase camera framing
      if (c.z > 4.2) c.z = 4.2;
      if (c.z < -28) c.z = -28;

      c.model.group.position.set(c.x, 0, c.z);
      c.model.group.rotation.y = -c.vx * 0.028;
      for (const w of c.model.car.allWheels) w.spin.rotation.x = -this.wheelSpin;

      // Detect closeness for Busted pressure
      const distPlayer = Math.hypot(c.x - this.playerX, c.z);
      if (distPlayer < 9.5) copsClose++;

      // Collision / Takedown Combat!
      const cdx = Math.abs(c.x - this.playerX);
      const cdz = Math.abs(c.z);
      if (cdx < pHalfW + 0.92 && cdz < pHalfL + 2.05 && c.hitCd <= 0) {
        c.hitCd = 0.42;
        const slamPower = Math.abs(this.playerVelX - c.vx) + (canNitro ? 14 : 0) + (this.speedMs > 55 ? 6 : 0);
        const pushDir = this.playerX <= c.x ? 1 : -1;
        c.x += pushDir * 1.65;
        c.vx += pushDir * 12;
        this.playerVelX -= pushDir * 4.5;
        this.shakeAmount = Math.max(this.shakeAmount, 0.28);
        e.spawnSparks((c.x + this.playerX) * 0.5, 0.75, c.z * 0.5, 16, 0xffaa33, 14);
        e.spawnSparks((c.x + this.playerX) * 0.5, 0.95, c.z * 0.5, 8, 0x33aaff, 10);

        if (slamPower > 9.5 || canNitro) {
          c.hp -= canNitro ? 75 : 52;
        } else {
          c.hp -= 28;
          this.speedMs = Math.max(12, this.speedMs * 0.88);
        }

        if (c.hp <= 0) {
          c.state = 'wrecked';
          c.spinVel = pushDir * 6.5;
          this.takedowns++;
          this.bountyMult = Math.min(5, this.bountyMult + 1);
          this.bountyTimer = 10;
          this.bustedMeter = Math.max(0, this.bustedMeter - 35);
          this.nitro = Math.min(100, this.nitro + 28);
          const tkCoins = 85 * this.bountyMult;
          const tkPts = 650 * this.bountyMult;
          this.runCoins += tkCoins;
          this.score += tkPts;
          e.sound.playTakedown();
          e.cb.onEvent?.({ type: 'takedown', label: `TAKEDOWN x${this.bountyMult}!`, points: tkPts, coins: tkCoins });
        } else {
          e.sound.playCollision(0.85);
        }
      }
    }

    // Bounty combo timer decay
    if (this.bountyTimer > 0) {
      this.bountyTimer -= dt;
      if (this.bountyTimer <= 0) this.bountyMult = 1;
    }

    // Update Busted Meter (rises when slow + pinned by cops; drains smoothly when speeding away!)
    if (copsClose > 0 && speedKmh < 102) {
      const rate = (15 + copsClose * 9) * (speedKmh < 60 ? 1.55 : 0.85);
      this.bustedMeter = Math.min(100, this.bustedMeter + rate * dt);
      if (this.bustedMeter >= 100) {
        this.finishRun('BUSTED');
        return;
      }
    } else {
      this.bustedMeter = Math.max(0, this.bustedMeter - (speedKmh > 140 ? 20 : 9) * dt);
    }

    // Roadblocks spawn & evasion
    this.spawnBlockTimer -= dt;
    if (this.spawnBlockTimer <= 0) {
      this.spawnRoadblock();
      this.spawnBlockTimer = Math.max(6.2, 12.2 - this.heat * 1.15);
    }

    for (let i = this.roadblocks.length - 1; i >= 0; i--) {
      const rb = this.roadblocks[i];
      rb.z += moved;
      rb.group.position.z = rb.z;

      // Flash cruiser lightbars inside roadblock
      for (const h of rb.hazards) {
        if (h.cruiser) {
          h.cruiser.redHalo.material.opacity = flashA ? 0.82 : 0.04;
          h.cruiser.blueHalo.material.opacity = !flashA ? 0.82 : 0.04;
        }
        if (this.hitCooldown <= 0 && Math.abs(this.playerX - h.x) < pHalfW + h.halfW * 0.8 && Math.abs(rb.z) < pHalfL + h.halfL * 0.8) {
          this.hitCooldown = 0.7;
          if (canNitro) {
            // Smashing through at Nitro slams car aside with heavy sparks!
            this.speedMs = Math.max(20, this.speedMs * 0.74);
            this.shakeAmount = 0.45;
            e.spawnSparks(this.playerX, 0.8, 0, 24, 0xffaa33, 16);
            e.sound.playCollision(0.95);
          } else {
            this.speedMs = Math.max(9, this.speedMs * 0.42);
            this.bustedMeter = Math.min(100, this.bustedMeter + 24);
            this.shakeAmount = 0.50;
            e.spawnSparks(this.playerX, 0.8, 0, 22, 0xff3b5c, 15);
            e.sound.playCollision(1.0);
          }
        }
      }

      if (!rb.passed && rb.z > 4.5) {
        rb.passed = true;
        this.roadblocksEvaded++;
        this.bountyTimer = Math.max(this.bountyTimer, 8);
        const evCoins = 35 * this.bountyMult;
        this.runCoins += evCoins;
        this.score += 240 * this.bountyMult;
        e.sound.playNearMiss();
        e.cb.onEvent?.({ type: 'evade', label: 'BLOCK EVADED!', points: 240 * this.bountyMult, coins: evCoins });
      }

      if (rb.z > 28) {
        this.root.remove(rb.group);
        this.roadblocks.splice(i, 1);
      }
    }

    // Spike strip hazards (pulse warning line + puncture slowdown!)
    this.spikeTimer -= dt;
    if (this.spikeTimer <= 0) {
      this.spawnSpikeStrip();
      this.spikeTimer = Math.max(7.2, 13.5 - this.heat * 1.1);
    }
    for (let i = this.spikeStrips.length - 1; i >= 0; i--) {
      const sp = this.spikeStrips[i];
      sp.z += moved;
      sp.group.position.z = sp.z;
      sp.warnLine.material.opacity = 0.45 + Math.abs(Math.sin(this.time * 12)) * 0.5;
      if (!sp.hit && Math.abs(this.playerX - sp.x) < sp.halfW + pHalfW * 0.4 && Math.abs(sp.z) < 1.35) {
        sp.hit = true;
        this.speedMs = Math.max(11, this.speedMs * 0.52);
        this.bustedMeter = Math.min(100, this.bustedMeter + 22);
        this.bountyMult = 1;
        this.shakeAmount = 0.48;
        e.spawnSparks(this.playerX, 0.3, 0, 20, 0xffd000, 14);
        e.sound.playCollision(0.95);
        e.cb.onEvent?.({ type: 'hazard', label: 'SPIKE HIT!', points: 0, coins: 0 });
      }
      if (!sp.passed && sp.z > 4.5) {
        sp.passed = true;
        if (!sp.hit) {
          this.runCoins += 30 * this.bountyMult;
          e.cb.onEvent?.({ type: 'evade', label: 'SPIKES DODGED!', points: 180, coins: 30 * this.bountyMult });
        }
      }
      if (sp.z > 26) {
        this.root.remove(sp.group);
        this.spikeStrips.splice(i, 1);
      }
    }

    // Sparse civilian traffic
    this.spawnTrafficTimer -= dt;
    if (this.spawnTrafficTimer <= 0) {
      const lx = LANE_CENTERS[Math.floor(Math.random() * 4)];
      this.spawnTraffic(lx, -195);
      this.spawnTrafficTimer = 2.0 + Math.random() * 1.4;
    }
    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      t.z += (this.speedMs - t.speedMs) * dt;
      t.mesh.group.position.z = t.z;
      for (const wh of t.mesh.wheels) wh.rotation.x -= (t.speedMs / 0.35) * dt;
      if (this.hitCooldown <= 0 && Math.abs(this.playerX - t.x) < pHalfW + t.halfW * 0.8 && Math.abs(t.z) < pHalfL + t.halfL * 0.8) {
        this.hitCooldown = 0.55;
        this.speedMs = Math.max(12, this.speedMs * 0.62);
        this.bustedMeter = Math.min(100, this.bustedMeter + 12);
        this.shakeAmount = 0.36;
        const push = this.playerX >= t.x ? 1 : -1;
        this.playerVelX += push * 7.5;
        e.spawnSparks(this.playerX, 0.7, 0, 14, 0xffaa33, 12);
        e.sound.playCollision(0.8);
      }
      if (t.z > 28) {
        this.root.remove(t.mesh.group);
        this.traffic.splice(i, 1);
      }
    }

    // Coin arcs
    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      this.spawnCoinArc(LANE_CENTERS[Math.floor(Math.random() * 4)], -185, 5);
      this.coinTimer = 3.8 + Math.random() * 2.2;
    }
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const co = this.coins[i];
      co.z += moved;
      co.group.position.z = co.z;
      co.coinMesh.rotation.y += 4.2 * dt;
      if (!co.collected && Math.abs(this.playerX - co.x) < 1.9 && Math.abs(co.z) < 2.6) {
        co.collected = true;
        this.runCoins += 15;
        this.nitro = Math.min(100, this.nitro + 4);
        e.sound.playCoin(1);
        this.root.remove(co.group);
        this.coins.splice(i, 1);
        continue;
      }
      if (co.z > 18) {
        this.root.remove(co.group);
        this.coins.splice(i, 1);
      }
    }

    // Dynamic chase camera slightly pulled back so pursuing cop cruisers stay visible!
    const shakeX = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    const shakeY = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.8);

    const targetX = this.playerX * 0.80;
    e.camera.position.x += (targetX - e.camera.position.x) * Math.min(1, 9 * dt) + shakeX;
    e.camera.position.y += (2.55 - e.camera.position.y) * Math.min(1, 7 * dt) + shakeY;
    e.camera.position.z += ((8.8 + (canNitro ? 0.8 : 0)) - e.camera.position.z) * Math.min(1, 7 * dt);
    e.camera.lookAt(this.playerX * 0.62, 0.25, -16);
    const tFov = 60 + Math.min(14, (speedKmh / 330) * 14) + (canNitro ? 8 : 0);
    e.camera.fov += (tFov - e.camera.fov) * Math.min(1, 6 * dt);
    e.camera.updateProjectionMatrix();

    // Update shadow rig & driving audio
    e.lights.dir.position.set(this.playerX + 28, 30, -24);
    e.lights.dir.target.position.set(this.playerX, 0, -10);
    e.lights.dir.target.updateMatrixWorld();

    const { gear, rpmRatio } = e.getGearInfo(speedKmh, stats.topSpeed);
    e.sound.updateDriving(speedKmh, stats.topSpeed, gear, rpmRatio, true, canNitro, brake, steerInput, 0, false);

    // Emit HUD
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.05;
      const toRadarX = (wx) => 50 + (wx / (ROAD_HALF + 1.8)) * 27;
      const toRadarY = (wz) => Math.max(9, Math.min(91, 74 + (wz / 170) * 65));
      const radarDots = [];
      for (const rb of this.roadblocks) {
        if (rb.z < -168 || rb.z > 24) continue;
        radarDots.push({ kind: 'bar', x: 50, y: toRadarY(rb.z), w: 54, color: 'rgba(255,170,32,0.88)' });
      }
      for (const sp of this.spikeStrips) {
        if (sp.z < -168 || sp.z > 24) continue;
        radarDots.push({ kind: 'bar', x: toRadarX(sp.x), y: toRadarY(sp.z), w: 24, color: '#ffd000' });
      }
      for (const c of this.cops) {
        if (c.state !== 'active') continue;
        radarDots.push({ x: toRadarX(c.x), y: toRadarY(c.z), r: 3.3, color: flashA ? '#ff2a4d' : '#1b8dff', stroke: '#fff' });
      }
      radarDots.push({ kind: 'player', x: toRadarX(this.playerX), y: 74, rot: 0 });

      e.cb.onHud?.({
        mode: 'police',
        speedKmh: Math.round(speedKmh),
        maxSpeedKmh: stats.topSpeed,
        gear,
        rpmRatio,
        nitro: this.nitro,
        isNitro: canNitro,
        heat: this.heat,
        takedowns: this.takedowns,
        bountyMult: this.bountyMult,
        busted: Math.round(this.bustedMeter),
        runCoins: this.runCoins,
        roadblocksEvaded: this.roadblocksEvaded,
        waveTimeLeft: Math.max(0, Math.ceil(26 - this.waveTimer)),
        copsClose,
        radarDots
      });
    }
  }

  finishRun(outcome) {
    this.finished = true;
    const e = this.engine;
    const escaped = outcome === 'ESCAPED';
    const bounty = escaped ? (450 + this.heat * 180) : Math.floor(this.distanceM / 18);
    const totalCoins = this.runCoins + bounty;
    e.sound.updateDriving(0, 260, 1, 0, false, false, false, 0);
    e.sound.playRaceFinish(escaped);
    e.cb.onArcadeEnd?.({
      mode: 'police',
      won: escaped,
      title: escaped ? 'ESCAPED!' : 'BUSTED!',
      subtitle: escaped ? `Outran Heat Level ${this.heat} Pursuit` : `Caught at Heat Level ${this.heat}`,
      totalCoins,
      stats: [
        { label: 'HEAT LEVEL', value: `${this.heat} / 5` },
        { label: 'TAKEDOWNS', value: `${this.takedowns}` },
        { label: 'BLOCKS EVADED', value: `${this.roadblocksEvaded}` },
        { label: 'DISTANCE', value: `${Math.floor(this.distanceM)}m` },
        { label: escaped ? 'ESCAPE BOUNTY' : 'SURVIVAL BONUS', value: `+${bounty}` },
        { label: 'TOTAL COINS', value: `+${totalCoins}`, gold: true }
      ]
    });
  }
}
