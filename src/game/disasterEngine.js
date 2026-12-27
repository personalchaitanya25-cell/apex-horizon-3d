import * as THREE from 'three';
import { LANE_CENTERS, ROAD_HALF, SHOULDER_WIDTH } from './data.js';
import { syncSkyUniforms } from './shaders.js';

const ESCAPE_DISTANCE = 2000; // 5 sectors x 400m
const SECTOR_TAGS = ['TREMOR ZONE', 'METEOR STORM', 'LAVA FISSURE', 'FIREWALL', 'ESCAPE GATE'];
const DISASTER_SKY = {
  id: 'sunset',
  skyTop: '#240b0e',
  skyMid: '#5c1814',
  skyHorizon: '#c8421b',
  skyLow: '#ff8a3d',
  sunPos: [20, 14, -240]
};

export class DisasterEscapeController {
  constructor(engine) {
    this.engine = engine;
    this.active = false;
    this.root = new THREE.Group();
    this.engine.scene.add(this.root);

    this.sinkholes = [];
    this.meteors = [];
    this.debris = [];
    this.boostPads = [];
    this.shields = [];
    this.wallGroup = null;

    this.time = 0;
    this.distanceM = 0;
    this.sector = 1;
    this.hp = 100;
    this.hasShield = false;
    this.wallGap = 24; // meters behind player (0 = engulfed!)
    this.hazardsDodged = 0;
    this.runCoins = 0;
    this.topSpeedKmh = 0;

    this.playerX = 0;
    this.playerVelX = 0;
    this.playerY = 0;
    this.playerVy = 0;
    this.speedMs = 0;
    this.nitro = 100;
    this.isNitroActive = false;
    this.wheelSpin = 0;
    this.shakeAmount = 0;
    this.hitCd = 0;
    this.flashTimer = 0;

    this.sinkTimer = 2.0;
    this.meteorTimer = 2.4;
    this.debrisTimer = 3.8;
    this.padTimer = 5.5;
    this.shieldTimer = 9.0;
    this.hudTimer = 0;
    this.finished = false;
    this.shieldRing = null;
  }

  buildDisasterWall() {
    if (this.wallGroup) return;
    const wg = new THREE.Group();

    // Glowing apocalyptic volcanic fissure / storm wave trailing behind the player
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0xff3b10,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(42, 18), coreMat);
    wall.position.set(0, 7.5, 0);
    wg.add(wall);

    const lowerMat = new THREE.MeshBasicMaterial({
      color: 0xffa624,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(36, 6.5), lowerMat);
    glow.position.set(0, 2.2, -0.5);
    wg.add(glow);

    // Jagged dark basalt wave silhouettes
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x201514, emissive: 0x5c1808, emissiveIntensity: 0.7, roughness: 0.9 });
    for (let i = -3; i <= 3; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(3.4 + (Math.abs(i) % 2) * 1.4, 12 + (3 - Math.abs(i)) * 2.2, 6), rockMat);
      spike.position.set(i * 4.5, 4.5, 1.2);
      spike.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      wg.add(spike);
    }

    this.wallGroup = wg;
    this.root.add(wg);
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

    // Dramatic apocalyptic crimson-amber atmosphere & sky dome override
    syncSkyUniforms(e.world.skyMat, DISASTER_SKY);
    e.scene.fog = new THREE.FogExp2(0x612214, 0.0052);
    e.lights.hemi.color.setHex(0xff8c52);
    e.lights.hemi.groundColor.setHex(0x2d100a);
    e.lights.hemi.intensity = 1.45;
    e.lights.dir.color.setHex(0xffa458);
    e.lights.dir.intensity = 2.45;

    // Protective glowing shield halo around player car (visible only when hasShield)
    this.shieldRing = new THREE.Mesh(
      new THREE.SphereGeometry(2.55, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.24, wireframe: true })
    );
    this.shieldRing.visible = false;
    e.playerCar.root.add(this.shieldRing);

    this.buildDisasterWall();
    this.wallGroup.visible = true;

    this.playerX = LANE_CENTERS[1];
    this.playerVelX = 0;
    this.playerY = 0;
    this.playerVy = 0;
    this.speedMs = 30;
    this.nitro = 100;
    this.isNitroActive = false;
    this.wheelSpin = 0;
    this.shakeAmount = 0;
    this.hitCd = 0;

    this.time = 0;
    this.distanceM = 0;
    this.sector = 1;
    this.hp = 100;
    this.hasShield = false;
    this.wallGap = 24;
    this.hazardsDodged = 0;
    this.runCoins = 0;
    this.topSpeedKmh = 108;

    this.sinkTimer = 1.6;
    this.meteorTimer = 2.2;
    this.debrisTimer = 3.2;
    this.padTimer = 4.5;
    this.shieldTimer = 8.0;
    this.flashTimer = 0;
    this.hudTimer = 0;

    e.playerCar.root.position.set(this.playerX, 0, 0);
    e.playerCar.root.rotation.set(0, 0, 0);
    e.playerCar.chassis.rotation.set(0, 0, 0);
    e.sound.unlock();
    e.sound.setPaused(false);
    e.sound.playDisasterRumble();

    // Seed an immediate visual collapsing road slab & jump pad ahead so excitement starts instantly!
    this.spawnSinkhole(LANE_CENTERS[2], -92);
    this.spawnBoostPad(LANE_CENTERS[1], -66);
  }

  cleanup() {
    this.active = false;
    const e = this.engine;
    if (this.shieldRing && this.shieldRing.parent) {
      this.shieldRing.parent.remove(this.shieldRing);
      this.shieldRing = null;
    }
    while (this.root.children.length > 0) {
      this.root.remove(this.root.children[0]);
    }
    this.wallGroup = null;
    this.sinkholes = [];
    this.meteors = [];
    this.debris = [];
    this.boostPads = [];
    this.shields = [];

    // Restore original Sunset / Day lighting & fog cleanly
    const envId = e.save?.settings?.environment || 'sunset';
    e.world.setEnvironment(envId, e.lights);
  }

  spawnDebris() {
    const side = Math.random() > 0.5 ? 1 : -1;
    const startX = side * (ROAD_HALF + 0.8);
    const z = -155 - Math.random() * 25;
    const group = new THREE.Group();
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 0.95, 2.4, 10),
      new THREE.MeshStandardMaterial({ color: 0x2c1b16, emissive: 0xff4512, emissiveIntensity: 0.78, roughness: 0.82 })
    );
    barrel.rotation.z = Math.PI / 2;
    barrel.position.y = 0.95;
    group.add(barrel);
    group.position.set(startX, 0, z);
    this.root.add(group);
    this.debris.push({
      group,
      barrel,
      x: startX,
      z,
      vx: -side * (3.6 + this.sector * 0.55),
      hit: false,
      passed: false
    });
  }

  setEnvironment() {
    // Keeps apocalyptic crimson atmosphere while active
  }

  spawnSinkhole(forceX, forceZ) {
    const group = new THREE.Group();
    const x = forceX !== undefined ? forceX : LANE_CENTERS[Math.floor(Math.random() * 4)];
    const z = forceZ !== undefined ? forceZ : -178;

    // Fiery magma pit void under collapsed asphalt
    const pit = new THREE.Mesh(
      new THREE.PlaneGeometry(3.55, 11.2),
      new THREE.MeshBasicMaterial({ color: 0x160402 })
    );
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.05;
    group.add(pit);

    const lava = new THREE.Mesh(
      new THREE.PlaneGeometry(2.8, 9.6),
      new THREE.MeshBasicMaterial({ color: 0xff4512, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending })
    );
    lava.rotation.x = -Math.PI / 2;
    lava.position.y = 0.07;
    group.add(lava);

    // Tilting broken concrete slab sitting above the pit initially
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 0.24, 10.6),
      new THREE.MeshStandardMaterial({ color: 0x2d3038, emissive: 0x802008, emissiveIntensity: 0.45, roughness: 0.9 })
    );
    slab.position.set(0, 0.09, 0);
    group.add(slab);

    // Warning border strips
    const warnMat = new THREE.MeshBasicMaterial({ color: 0xff7b00 });
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.08, 0.4), warnMat);
    w1.position.set(0, 0.14, 5.4);
    group.add(w1);

    group.position.set(x, 0, z);
    this.root.add(group);
    this.sinkholes.push({ group, slab, lava, x, z, collapsed: false, collapseAnim: 0, passed: false, hit: false });
  }

  spawnMeteor() {
    const laneX = LANE_CENTERS[Math.floor(Math.random() * 4)];
    const z = -112 - Math.random() * 40;
    const group = new THREE.Group();

    // Shrinking ground warning target ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff3b10,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.2, 20), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.12;
    group.add(ring);

    const boulder = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.45, 0),
      new THREE.MeshStandardMaterial({ color: 0x3b2218, emissive: 0xff5a18, emissiveIntensity: 0.85, roughness: 0.85 })
    );
    boulder.position.set(0, 38, 0);
    group.add(boulder);

    group.position.set(laneX, 0, z);
    this.root.add(group);
    this.meteors.push({ group, ring, boulder, x: laneX, z, timer: 1.45, impacted: false, hit: false, passed: false });
  }

  spawnBoostPad(forceX, forceZ) {
    const x = forceX !== undefined ? forceX : LANE_CENTERS[Math.floor(Math.random() * 4)];
    const z = forceZ !== undefined ? forceZ : -170;
    const group = new THREE.Group();
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(2.9, 0.12, 7.2),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.78 })
    );
    pad.position.y = 0.08;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 0.14, 2.2),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    stripe.position.set(0, 0.10, -1.6);
    group.add(pad, stripe);
    group.position.set(x, 0, z);
    this.root.add(group);
    this.boostPads.push({ group, x, z, used: false });
  }

  spawnShield() {
    const x = LANE_CENTERS[Math.floor(Math.random() * 4)];
    const z = -175;
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.95, 1),
      new THREE.MeshBasicMaterial({ color: 0x00e5ff, wireframe: true })
    );
    orb.position.set(x, 1.25, z);
    this.root.add(orb);
    this.shields.push({ mesh: orb, x, z, taken: false });
  }

  takeHazardHit(dmg, speedFactor, label) {
    const e = this.engine;
    if (this.hitCd > 0) return;
    this.hitCd = 0.8;
    if (this.hasShield) {
      this.hasShield = false;
      if (this.shieldRing) this.shieldRing.visible = false;
      e.spawnSparks(this.playerX, 1.1, 0, 18, 0x00e5ff, 12);
      e.sound.playRingPass(2);
      e.cb.onEvent?.({ type: 'shield', label: 'SHIELD ABSORBED!', points: 100, coins: 0 });
      return;
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.speedMs = Math.max(12, this.speedMs * speedFactor);
    this.wallGap = Math.max(0, this.wallGap - 6.5);
    this.shakeAmount = 0.52;
    e.spawnSparks(this.playerX, 0.85, 0, 26, 0xff5a18, 16);
    e.sound.playDisasterRumble();
    e.cb.onEvent?.({ type: 'hazard', label, points: 0, coins: 0 });
    if (this.hp <= 0) this.finishRun(false, 'VEHICLE DESTROYED');
  }

  update(dt) {
    if (!this.active || this.finished) return;
    const e = this.engine;
    const stats = e.playerStats;
    const inp = e.input;
    this.time += dt;
    if (this.hitCd > 0) this.hitCd -= dt;

    // Controls
    const steerInput = Math.max(-1, Math.min(1, (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.tiltSteer || 0)));
    const accel = inp.accel || (e.save?.settings?.autoGas !== false);
    const brake = inp.brake;
    const canNitro = inp.nitro && this.nitro > 4;
    this.isNitroActive = canNitro;

    if (canNitro) this.nitro = Math.max(0, this.nitro - 28 * dt);
    else this.nitro = Math.min(100, this.nitro + 8 * dt);

    const maxMs = (stats.topSpeed / 3.6) * (canNitro ? 1.24 : 1.0);
    if (brake) {
      this.speedMs = Math.max(10, this.speedMs - 34 * dt);
    } else if (accel || canNitro) {
      this.speedMs = Math.min(maxMs, this.speedMs + 17 * stats.accel * (canNitro ? 1.8 : 1.0) * dt);
    } else {
      this.speedMs = Math.max(16, this.speedMs - 6 * dt);
    }

    const speedKmh = this.speedMs * 3.6;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    const handbrake = Boolean(inp.handbrake);
    if (handbrake && this.speedMs > 6) {
      this.speedMs = Math.max(6, this.speedMs - 14.5 * dt);
      if (Math.random() < 0.65) e.spawnSmoke(this.playerX, 0.25, 1.4, 1.1);
    }

    this.playerVelX += (steerInput * (13.0 + (handbrake ? 5.2 : 0)) * stats.handling - this.playerVelX) * Math.min(1, (handbrake ? 7.0 : 10.5) * dt);
    this.playerX += this.playerVelX * dt;
    const boundX = ROAD_HALF + SHOULDER_WIDTH - 1.15;
    if (Math.abs(this.playerX) > boundX) {
      this.playerX = Math.sign(this.playerX) * boundX;
      this.playerVelX = 0;
    }

    // Vertical jump arc from Emergency Boost Pads
    if (this.playerY > 0 || this.playerVy > 0) {
      this.playerVy -= 26 * dt;
      this.playerY += this.playerVy * dt;
      if (this.playerY <= 0) {
        this.playerY = 0;
        this.playerVy = 0;
        this.shakeAmount = Math.max(this.shakeAmount, 0.14);
      }
    }

    this.wheelSpin += (this.speedMs / 0.36) * dt;
    for (const w of e.playerCar.allWheels) w.spin.rotation.x = -this.wheelSpin;
    for (const fw of e.playerCar.frontWheels) fw.pivot.rotation.y = -steerInput * 0.3;
    e.playerCar.root.position.set(this.playerX, this.playerY, 0);
    e.playerCar.root.rotation.y = -this.playerVelX * 0.025;
    e.playerCar.chassis.rotation.x = this.playerY > 0.1 ? Math.max(-0.28, Math.min(0.28, this.playerVy * 0.025)) : 0;
    e.playerCar.chassis.rotation.z = this.playerVelX * 0.008;
    e.playerCar.setBraking(brake);
    e.playerCar.setNitro(canNitro, this.time);
    if (this.shieldRing) {
      this.shieldRing.rotation.y += 2.2 * dt;
      this.shieldRing.visible = this.hasShield;
    }

    const moved = this.speedMs * dt;
    this.distanceM += moved;
    e.world.update(moved);

    // Chasing volcanic disaster wall pressure
    const wallSpeedMs = 30 + this.sector * 3.8; // escalates each sector!
    this.wallGap += (this.speedMs - wallSpeedMs) * dt * 0.48;
    this.wallGap = Math.min(34, this.wallGap);
    if (this.wallGroup) {
      this.wallGroup.position.z = Math.max(4.5, this.wallGap * 0.65 + 4.5);
      if (Math.random() < 0.65) {
        e.spawnSparks((Math.random() - 0.5) * 18, 0.6 + Math.random() * 5, this.wallGroup.position.z - 1.5, 1, 0xff5a18, 9);
      }
    }
    if (this.wallGap <= 0) {
      this.finishRun(false, 'ENGULFED BY SHOCKWAVE');
      return;
    }

    // Floating ambient embers drifting past camera
    if (Math.random() < 0.5) {
      e.spawnSparks((Math.random() - 0.5) * 20, 2 + Math.random() * 6, -32, 1, 0xff8c30, 5);
    }

    // Sector progression & Escaped victory!
    const nextSector = Math.min(5, Math.floor(this.distanceM / 400) + 1);
    if (nextSector > this.sector) {
      this.sector = nextSector;
      const bonus = 140 + this.sector * 60;
      this.runCoins += bonus;
      this.nitro = Math.min(100, this.nitro + 30);
      e.sound.playLapComplete(this.sector === 5);
      e.cb.onEvent?.({ type: 'sector', label: `SECTOR ${this.sector}!`, points: bonus * 2, coins: bonus });
    }
    if (this.distanceM >= ESCAPE_DISTANCE) {
      this.finishRun(true, 'OUTRAN THE DISASTER!');
      return;
    }

    // Collapsing Road Sinkholes
    this.sinkTimer -= dt;
    if (this.sinkTimer <= 0) {
      this.spawnSinkhole();
      this.sinkTimer = Math.max(1.35, 2.75 - this.sector * 0.24);
    }
    for (let i = this.sinkholes.length - 1; i >= 0; i--) {
      const sh = this.sinkholes[i];
      sh.z += moved;
      sh.group.position.z = sh.z;
      // Trigger dramatic tilt-collapse as player approaches
      if (!sh.collapsed && sh.z > -82) {
        sh.collapsed = true;
        e.sound.playDisasterRumble();
      }
      if (sh.collapsed) {
        sh.collapseAnim = Math.min(1, sh.collapseAnim + dt * 2.2);
        sh.slab.rotation.x = sh.collapseAnim * 0.52;
        sh.slab.position.y = 0.09 - sh.collapseAnim * 2.1;
      }
      sh.lava.material.opacity = 0.65 + Math.sin(this.time * 10 + i) * 0.2;

      if (!sh.hit && this.playerY < 1.1 && Math.abs(this.playerX - sh.x) < 1.95 && Math.abs(sh.z) < 4.9) {
        sh.hit = true;
        this.takeHazardHit(34, 0.58, 'ROAD COLLAPSED!');
        if (this.finished) return;
      }
      if (!sh.passed && sh.z > 6) {
        sh.passed = true;
        if (!sh.hit) {
          this.hazardsDodged++;
          this.runCoins += 22;
        }
      }
      if (sh.z > 24) {
        this.root.remove(sh.group);
        this.sinkholes.splice(i, 1);
      }
    }

    // Falling Meteors / Flaming Boulders
    this.meteorTimer -= dt;
    if (this.meteorTimer <= 0) {
      this.spawnMeteor();
      this.meteorTimer = Math.max(1.6, 3.2 - this.sector * 0.25);
    }
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.z += moved;
      m.group.position.z = m.z;
      if (!m.impacted) {
        m.timer -= dt;
        const pct = Math.max(0.05, m.timer / 1.45);
        m.boulder.position.y = pct * 38;
        m.ring.scale.set(0.75 + pct * 0.9, 0.75 + pct * 0.9, 1);
        if (m.timer <= 0) {
          m.impacted = true;
          m.boulder.position.y = 1.0;
          m.ring.visible = false;
          this.flashTimer = 0.16;
          this.shakeAmount = Math.max(this.shakeAmount, Math.max(0, 0.36 - Math.abs(m.z) * 0.003));
          e.spawnSparks(m.x, 0.8, m.z, 20, 0xff6200, 14);
          e.sound.playDisasterRumble();
        }
      } else {
        m.boulder.rotation.x += 0.5 * dt;
      }
      if (m.impacted && !m.hit && this.playerY < 1.4 && Math.abs(this.playerX - m.x) < 2.15 && Math.abs(m.z) < 2.4) {
        m.hit = true;
        this.takeHazardHit(36, 0.52, 'BOULDER IMPACT!');
        if (this.finished) return;
      }
      if (!m.passed && m.z > 6) {
        m.passed = true;
        if (!m.hit) { this.hazardsDodged++; this.runCoins += 25; }
      }
      if (m.z > 24) {
        this.root.remove(m.group);
        this.meteors.splice(i, 1);
      }
    }

    // Rolling flaming debris barrels crossing highway lanes
    this.debrisTimer -= dt;
    if (this.debrisTimer <= 0) {
      this.spawnDebris();
      this.debrisTimer = Math.max(2.6, 5.2 - this.sector * 0.45);
    }
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const db = this.debris[i];
      db.z += moved;
      db.x += db.vx * dt;
      if (Math.abs(db.x) > ROAD_HALF + 0.6) db.vx = -db.vx;
      db.group.position.set(db.x, 0, db.z);
      db.barrel.rotation.x += 4.8 * dt;
      if (!db.hit && this.playerY < 1.5 && Math.abs(this.playerX - db.x) < 2.05 && Math.abs(db.z) < 1.9) {
        db.hit = true;
        this.takeHazardHit(28, 0.65, 'DEBRIS CRASH!');
        if (this.finished) return;
      }
      if (!db.passed && db.z > 6) {
        db.passed = true;
        if (!db.hit) { this.hazardsDodged++; this.runCoins += 20; }
      }
      if (db.z > 24) {
        this.root.remove(db.group);
        this.debris.splice(i, 1);
      }
    }

    // Emergency Launch Pads
    this.padTimer -= dt;
    if (this.padTimer <= 0) {
      this.spawnBoostPad();
      this.padTimer = 6.0 + Math.random() * 2.5;
    }
    for (let i = this.boostPads.length - 1; i >= 0; i--) {
      const bp = this.boostPads[i];
      bp.z += moved;
      bp.group.position.z = bp.z;
      if (!bp.used && Math.abs(this.playerX - bp.x) < 2.1 && Math.abs(bp.z) < 3.6) {
        bp.used = true;
        this.playerVy = 12.2; // crisp aerial hop clear over sinkholes!
        this.nitro = Math.min(100, this.nitro + 22);
        this.wallGap = Math.min(34, this.wallGap + 5);
        this.runCoins += 30;
        e.sound.playStuntLaunch();
        e.cb.onEvent?.({ type: 'boost', label: 'BOOST JUMP!', points: 200, coins: 30 });
      }
      if (bp.z > 24) {
        this.root.remove(bp.group);
        this.boostPads.splice(i, 1);
      }
    }

    // Shield Orbs
    this.shieldTimer -= dt;
    if (this.shieldTimer <= 0 && !this.hasShield) {
      this.spawnShield();
      this.shieldTimer = 10.5;
    }
    for (let i = this.shields.length - 1; i >= 0; i--) {
      const sh = this.shields[i];
      sh.z += moved;
      sh.mesh.position.z = sh.z;
      sh.mesh.rotation.y += 3.0 * dt;
      if (!sh.taken && Math.abs(this.playerX - sh.x) < 2.2 && Math.abs(sh.z) < 2.5) {
        sh.taken = true;
        this.hasShield = true;
        e.sound.playRingPass(3);
        e.cb.onEvent?.({ type: 'shield', label: 'SHIELD READY', points: 100, coins: 0 });
        this.root.remove(sh.mesh);
        this.shields.splice(i, 1);
        continue;
      }
      if (sh.z > 20) {
        this.root.remove(sh.mesh);
        this.shields.splice(i, 1);
      }
    }

    // Sky impact lighting flash pulse
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      e.lights.dir.intensity = 2.45 + (this.flashTimer / 0.16) * 2.2;
    } else {
      e.lights.dir.intensity = 2.45;
    }

    // Dynamic chase camera with subtle rumble shake
    const sx = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    const sy = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.9);

    e.camera.position.x += (this.playerX * 0.84 - e.camera.position.x) * Math.min(1, 9 * dt) + sx;
    e.camera.position.y += ((2.45 + this.playerY * 0.55) - e.camera.position.y) * Math.min(1, 8 * dt) + sy;
    e.camera.position.z += ((7.8 + (canNitro ? 0.9 : 0)) - e.camera.position.z) * Math.min(1, 8 * dt);
    e.camera.lookAt(this.playerX * 0.65, this.playerY * 0.4 + 0.15, -18);
    e.camera.fov += ((60 + Math.min(14, (speedKmh / 330) * 14) + (canNitro ? 9 : 0)) - e.camera.fov) * Math.min(1, 6 * dt);
    e.camera.updateProjectionMatrix();

    e.lights.dir.position.set(this.playerX + 26, 30, -24);
    e.lights.dir.target.position.set(this.playerX, 0, -10);
    e.lights.dir.target.updateMatrixWorld();

    const { gear, rpmRatio } = e.getGearInfo(speedKmh, stats.topSpeed);
    e.sound.updateDriving(speedKmh, stats.topSpeed, gear, rpmRatio, true, canNitro, brake, steerInput, 0, false);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.05;
      const toRadarX = (wx) => 50 + (wx / (ROAD_HALF + 1.8)) * 27;
      const toRadarY = (wz) => Math.max(9, Math.min(82, 74 + (wz / 170) * 65));
      const radarDots = [];
      for (const sh of this.sinkholes) {
        if (sh.z < -165 || sh.z > 10) continue;
        radarDots.push({ kind: 'bar', x: toRadarX(sh.x), y: toRadarY(sh.z), w: 12, color: '#ff3b10' });
      }
      for (const m of this.meteors) {
        if (m.z < -165 || m.z > 10) continue;
        radarDots.push({ x: toRadarX(m.x), y: toRadarY(m.z), r: 3.1, color: '#ff9d2e', stroke: '#fff' });
      }
      for (const db of this.debris) {
        if (db.z < -165 || db.z > 10) continue;
        radarDots.push({ x: toRadarX(db.x), y: toRadarY(db.z), r: 2.8, color: '#ff5252' });
      }
      for (const bp of this.boostPads) {
        if (bp.z < -165 || bp.z > 10) continue;
        radarDots.push({ x: toRadarX(bp.x), y: toRadarY(bp.z), r: 2.7, color: '#00e5ff' });
      }
      radarDots.push({ kind: 'player', x: toRadarX(this.playerX), y: 74, rot: 0 });

      e.cb.onHud?.({
        mode: 'disaster',
        speedKmh: Math.round(speedKmh),
        maxSpeedKmh: stats.topSpeed,
        gear,
        rpmRatio,
        nitro: this.nitro,
        isNitro: canNitro,
        hp: Math.round(this.hp),
        hasShield: this.hasShield,
        sector: this.sector,
        sectorTag: SECTOR_TAGS[Math.min(SECTOR_TAGS.length - 1, this.sector - 1)],
        distM: Math.floor(this.distanceM),
        goalM: ESCAPE_DISTANCE,
        wallPct: Math.round((this.wallGap / 34) * 100),
        runCoins: this.runCoins,
        radarDots
      });
    }
  }

  finishRun(won, reason) {
    this.finished = true;
    const e = this.engine;
    const bonus = won ? 1000 : Math.floor(this.distanceM / 4);
    const totalCoins = this.runCoins + bonus;
    e.sound.updateDriving(0, 260, 1, 0, false, false, false, 0);
    e.sound.playRaceFinish(won);

    e.cb.onArcadeEnd?.({
      mode: 'disaster',
      won,
      title: won ? 'ESCAPED!' : 'TRAPPED!',
      subtitle: reason,
      totalCoins,
      stats: [
        { label: 'DISTANCE', value: `${Math.floor(this.distanceM)}m / ${ESCAPE_DISTANCE}m` },
        { label: 'SECTOR REACHED', value: `${this.sector} / 5` },
        { label: 'HAZARDS DODGED', value: `${this.hazardsDodged}` },
        { label: 'TOP SPEED', value: `${Math.round(this.topSpeedKmh)} km/h` },
        { label: won ? 'ESCAPE BONUS' : 'SURVIVAL BONUS', value: `+${bonus}` },
        { label: 'TOTAL COINS', value: `+${totalCoins}`, gold: true }
      ]
    });
  }
}
