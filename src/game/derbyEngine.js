import * as THREE from 'three';
import { CARS, PAINT_SWATCHES } from './data.js';
import { buildSportsCar } from './carBuilder.js';

const ARENA_RADIUS = 46;
const RIVAL_NAMES = ['CRUSHER', 'IRON JAW', 'VANDAL', 'BRUTUS', 'ANVIL'];
const RIVAL_PERSONALITIES = ['rammer', 'hunter', 'flanker', 'brawler', 'opportunist'];

function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Generates a high-contrast painted demolition arena floor canvas texture.
 */
function createArenaFloorTexture() {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d');

  // Dusty dark concrete / scuffed tarmac
  ctx.fillStyle = '#262b34';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * s;
    const y = Math.random() * s;
    const v = 30 + Math.floor(Math.random() * 24);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // Concentric hazard rings & demolition bullseye
  const cx = s * 0.5;
  const cy = s * 0.5;
  ctx.strokeStyle = 'rgba(255, 190, 48, 0.55)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 92, 52, 0.45)';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.25, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.setLineDash([18, 16]);
  ctx.beginPath();
  ctx.arc(cx, cy, s * 0.34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Center demolition X-cross
  ctx.strokeStyle = 'rgba(255, 190, 48, 0.38)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(cx - 56, cy - 56);
  ctx.lineTo(cx + 56, cy + 56);
  ctx.moveTo(cx + 56, cy - 56);
  ctx.lineTo(cx - 56, cy + 56);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class CrashDerbyController {
  constructor(engine) {
    this.engine = engine;
    this.active = false;
    this.root = new THREE.Group();
    this.root.visible = false;
    this.engine.scene.add(this.root);

    this.pillars = [];
    this.rivals = [];
    this.pickups = [];
    this.arenaBuilt = false;

    this.time = 0;
    this.elapsed = 0;
    this.px = 0;
    this.pz = 0;
    this.pvx = 0;
    this.pvz = 0;
    this.pyaw = 0;
    this.speedMs = 0;
    this.playerHp = 100;
    this.maxHp = 100;
    this.nitro = 100;
    this.isNitroActive = false;
    this.wrecks = 0;
    this.wreckStreak = 0;
    this.streakTimer = 0;
    this.shockwaves = [];
    this.damageDealt = 0;
    this.runCoins = 0;
    this.wheelSpin = 0;
    this.shakeAmount = 0;
    this.hitCd = 0;
    this.pickupTimer = 4;
    this.hudTimer = 0;
    this.finished = false;
  }

  buildArena() {
    if (this.arenaBuilt) return;
    this.arenaBuilt = true;

    // Circular arena floor
    const floorMat = new THREE.MeshStandardMaterial({
      map: createArenaFloorTexture(),
      roughness: 0.88,
      metalness: 0.06
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_RADIUS + 2, 40), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    this.root.add(floor);

    // Outer stadium reinforced concrete walls (alternating red/amber hazard barrier blocks)
    const segs = 32;
    const wallGeo = new THREE.BoxGeometry((Math.PI * 2 * ARENA_RADIUS) / segs + 0.35, 3.0, 2.2);
    const wallA = new THREE.MeshStandardMaterial({ color: 0x3a4352, roughness: 0.78 });
    const wallB = new THREE.MeshStandardMaterial({ color: 0x5c332c, roughness: 0.78 });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xffb830 });
    const stripeGeo = new THREE.BoxGeometry((Math.PI * 2 * ARENA_RADIUS) / segs + 0.3, 0.34, 2.35);

    for (let i = 0; i < segs; i++) {
      const ang = (i / segs) * Math.PI * 2;
      const w = new THREE.Mesh(wallGeo, i % 2 === 0 ? wallA : wallB);
      w.position.set(Math.sin(ang) * ARENA_RADIUS, 1.5, Math.cos(ang) * ARENA_RADIUS);
      w.rotation.y = ang;
      w.receiveShadow = true;
      w.castShadow = true;
      this.root.add(w);

      const st = new THREE.Mesh(stripeGeo, stripeMat);
      st.position.set(Math.sin(ang) * ARENA_RADIUS, 2.1, Math.cos(ang) * ARENA_RADIUS);
      st.rotation.y = ang;
      this.root.add(st);

      // Stadium spectator bleacher ring behind wall every 2nd segment
      if (i % 2 === 0) {
        const stand = new THREE.Mesh(new THREE.BoxGeometry(16, 6 + (i % 4), 7), wallA);
        stand.position.set(Math.sin(ang) * (ARENA_RADIUS + 7), 3.2, Math.cos(ang) * (ARENA_RADIUS + 7));
        stand.rotation.y = ang;
        this.root.add(stand);
      }
    }

    // 4 tall stadium floodlight towers
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a313d, metalness: 0.72, roughness: 0.42 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0c8 });
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI * 0.5 + Math.PI * 0.25;
      const lx = Math.sin(ang) * (ARENA_RADIUS + 4);
      const lz = Math.cos(ang) * (ARENA_RADIUS + 4);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.75, 22, 8), poleMat);
      pole.position.set(lx, 11, lz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.4, 1.2), lampMat);
      head.position.set(lx, 21.5, lz);
      head.rotation.y = ang;
      this.root.add(pole, head);
    }

    // 4 concrete bumper pillars inside the arena for tactical slams & cover
    const pillarGeo = new THREE.CylinderGeometry(2.1, 2.35, 3.2, 12);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.72 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc233 });
    const pillarCoords = [[-16, -16], [16, -16], [-16, 16], [16, 16]];
    for (const [x, z] of pillarCoords) {
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(x, 1.6, z);
      p.castShadow = true;
      p.receiveShadow = true;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.26, 2.26, 0.42, 12), ringMat);
      band.position.set(x, 1.15, z);
      this.root.add(p, band);
      this.pillars.push({ x, z, r: 2.35 });
    }
  }

  start(save) {
    this.cleanup();
    this.buildArena();
    this.active = true;
    this.finished = false;
    this.save = save;

    const e = this.engine;
    // Hide endless highway chunks while inside the stadium arena
    for (const ch of e.world.chunks) ch.visible = false;
    e.world.mountainGroup.visible = false;

    this.root.visible = true;
    e.loadPlayerCar(save?.selectedCarId || 'veloce');
    e.camera.far = 420;
    e.camera.updateProjectionMatrix();

    // Place player on outer south rim facing center bullseye
    this.px = 0;
    this.pz = 28;
    this.pvx = 0;
    this.pvz = 0;
    this.pyaw = 0; // facing -Z toward center
    this.speedMs = 0;
    this.playerHp = 100;
    this.nitro = 100;
    this.isNitroActive = false;
    this.wrecks = 0;
    this.wreckStreak = 0;
    this.streakTimer = 0;
    this.damageDealt = 0;
    this.runCoins = 0;
    this.time = 0;
    this.elapsed = 0;
    this.shakeAmount = 0;
    this.hitCd = 0;
    this.pickupTimer = 2.0;

    e.playerCar.root.position.set(this.px, 0, this.pz);
    e.playerCar.root.rotation.set(0, this.pyaw, 0);
    e.playerCar.chassis.rotation.set(0, 0, 0);
    e.sound.unlock();
    e.sound.setPaused(false);

    // Spawn 5 aggressive AI demolition rivals spaced around the arena rim
    for (let i = 0; i < 5; i++) {
      const ang = ((i + 1) / 6) * Math.PI * 2;
      const rx = Math.sin(ang) * 28;
      const rz = Math.cos(ang) * 28;
      const def = CARS[i % CARS.length];
      const paint = PAINT_SWATCHES[(i + 2) % PAINT_SWATCHES.length];
      const model = buildSportsCar(def, paint);
      const yaw = Math.atan2(-rx, -rz) + Math.PI; // face center (-Z local forward)
      model.root.position.set(rx, 0, rz);
      model.root.rotation.y = yaw;
      this.root.add(model.root);

      this.rivals.push({
        name: RIVAL_NAMES[i],
        personality: RIVAL_PERSONALITIES[i],
        model,
        x: rx,
        z: rz,
        vx: 0,
        vz: 0,
        yaw,
        speed: 0,
        hp: 100,
        alive: true,
        nitro: 100,
        aiNitroTimer: 2 + Math.random() * 4,
        aiBoosting: false,
        stuckTimer: 0,
        revTimer: 0,
        hitCd: 0
      });
    }

    // Spawn 2 initial pickups (1 repair + 1 nitro)
    this.spawnPickup('repair', -8, 0);
    this.spawnPickup('nitro', 8, 0);
  }

  cleanup() {
    this.active = false;
    this.root.visible = false;
    const e = this.engine;
    for (const ch of e.world.chunks) ch.visible = true;
    e.world.mountainGroup.visible = true;

    for (const r of this.rivals) this.root.remove(r.model.root);
    for (const p of this.pickups) this.root.remove(p.group);
    for (const sw of this.shockwaves) this.root.remove(sw.mesh);
    this.rivals = [];
    this.pickups = [];
    this.shockwaves = [];
  }

  spawnShockwave(x, z, colorHex = 0xff9d2e) {
    if (!this.shockwaveGeo) {
      this.shockwaveGeo = new THREE.RingGeometry(0.65, 1.15, 24);
      this.shockwaveGeo.rotateX(-Math.PI / 2);
    }
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(this.shockwaveGeo, mat);
    mesh.position.set(x, 0.16, z);
    this.root.add(mesh);
    this.shockwaves.push({ mesh, age: 0 });
  }

  setEnvironment() {
    // Inherits world lighting directly
  }

  spawnPickup(kind, fx, fz) {
    const group = new THREE.Group();
    const isRepair = kind === 'repair';
    const mat = new THREE.MeshStandardMaterial({
      color: isRepair ? 0x00e676 : 0x00e5ff,
      emissive: isRepair ? 0x00a854 : 0x0088aa,
      emissiveIntensity: 0.75,
      metalness: 0.4,
      roughness: 0.25
    });
    const mesh = isRepair
      ? new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.3, 0.5), mat)
      : new THREE.Mesh(new THREE.OctahedronGeometry(0.82, 0), mat);
    if (isRepair) {
      const cross = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.3, 1.3), mat);
      group.add(cross);
    }
    group.add(mesh);
    const x = fx !== undefined ? fx : (Math.random() - 0.5) * 44;
    const z = fz !== undefined ? fz : (Math.random() - 0.5) * 44;
    group.position.set(x, 1.1, z);
    this.root.add(group);
    this.pickups.push({ kind, group, x, z });
  }

  update(dt) {
    if (!this.active || this.finished) return;
    const e = this.engine;
    const stats = e.playerStats;
    const inp = e.input;
    this.time += dt;
    this.elapsed += dt;
    if (this.hitCd > 0) this.hitCd -= dt;

    // 2D free-roam demolition car physics (supports full acceleration, braking, reversing, drifting!)
    const steerInput = Math.max(-1, Math.min(1, (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + (inp.tiltSteer || 0)));
    const gas = inp.accel || (e.save?.settings?.autoGas !== false && !inp.brake);
    const brake = inp.brake;
    const canNitro = inp.nitro && this.nitro > 4;
    this.isNitroActive = canNitro;

    if (canNitro) this.nitro = Math.max(0, this.nitro - 26 * dt);
    else this.nitro = Math.min(100, this.nitro + 9 * dt);

    const maxFwd = 34 * (canNitro ? 1.32 : 1.0); // ~122–162 km/h brutal stadium pace
    const maxRev = -15;
    if (brake && this.speedMs > 1.2) {
      this.speedMs -= 36 * dt;
    } else if (brake) {
      this.speedMs = Math.max(maxRev, this.speedMs - 16 * dt);
    } else if (gas || canNitro) {
      this.speedMs = Math.min(maxFwd, this.speedMs + (22 * stats.accel * (canNitro ? 1.7 : 1.0)) * dt);
    } else {
      this.speedMs *= Math.pow(0.32, dt);
    }

    const handbrake = Boolean(inp.handbrake);
    if (handbrake && this.speedMs > 2) {
      this.speedMs = Math.max(2, this.speedMs - 16 * dt);
      if (Math.random() < 0.6) e.spawnSmoke(this.px, 0.28, this.pz, 1.05);
    }

    const revSign = this.speedMs >= -0.4 ? 1 : -1;
    const turnScale = Math.min(1, Math.abs(this.speedMs) / 7.5);
    this.pyaw -= steerInput * (handbrake ? 3.85 : 2.55) * stats.handling * turnScale * revSign * dt;

    // Forward vector is (-sin(yaw), -cos(yaw))
    const fwdX = -Math.sin(this.pyaw);
    const fwdZ = -Math.cos(this.pyaw);
    const targetVx = fwdX * this.speedMs;
    const targetVz = fwdZ * this.speedMs;
    // Slight drift slip for satisfying arena power-slides
    const grip = brake ? 3.2 : 5.8;
    this.pvx += (targetVx - this.pvx) * Math.min(1, grip * dt);
    this.pvz += (targetVz - this.pvz) * Math.min(1, grip * dt);
    this.px += this.pvx * dt;
    this.pz += this.pvz * dt;

    // Keep player inside circular arena wall with bouncy metallic impact
    const distR = Math.hypot(this.px, this.pz);
    const maxR = ARENA_RADIUS - 2.6;
    if (distR > maxR) {
      const nx = this.px / distR;
      const nz = this.pz / distR;
      this.px = nx * maxR;
      this.pz = nz * maxR;
      const vn = this.pvx * nx + this.pvz * nz;
      if (vn > 0) {
        this.pvx -= 1.45 * vn * nx;
        this.pvz -= 1.45 * vn * nz;
        this.speedMs *= 0.68;
        if (vn > 8) {
          e.spawnSparks(this.px + nx * 1.4, 0.7, this.pz + nz * 1.4, 10, 0xffaa33, 10);
          e.sound.playWallScrape();
        }
      }
    }

    // Collide player with concrete arena pillars
    for (const pil of this.pillars) {
      const dx = this.px - pil.x;
      const dz = this.pz - pil.z;
      const dist = Math.hypot(dx, dz);
      const minD = pil.r + 1.45;
      if (dist < minD && dist > 0.001) {
        const nx = dx / dist;
        const nz = dz / dist;
        this.px = pil.x + nx * minD;
        this.pz = pil.z + nz * minD;
        const vn = this.pvx * nx + this.pvz * nz;
        if (vn < 0) {
          this.pvx -= 1.55 * vn * nx;
          this.pvz -= 1.55 * vn * nz;
          this.speedMs *= 0.6;
          e.spawnSparks(pil.x + nx * pil.r, 0.75, pil.z + nz * pil.r, 12, 0xffbb44, 12);
          e.sound.playCollision(0.65);
        }
      }
    }

    // Player car visuals + hull smoke feedback
    this.wheelSpin += (this.speedMs / 0.36) * dt;
    for (const w of e.playerCar.allWheels) w.spin.rotation.x = -this.wheelSpin;
    for (const fw of e.playerCar.frontWheels) fw.pivot.rotation.y = -steerInput * 0.34;
    e.playerCar.root.position.set(this.px, 0, this.pz);
    e.playerCar.root.rotation.y = this.pyaw;
    e.playerCar.chassis.rotation.z = -steerInput * 0.045 * turnScale;
    e.playerCar.setBraking(brake && this.speedMs > 1.5);
    e.playerCar.setReversing(this.speedMs < -0.5);
    e.playerCar.setNitro(canNitro, this.time);

    if (this.playerHp < 55 && Math.random() < (this.playerHp < 30 ? 0.55 : 0.25)) {
      e.spawnSmoke(this.px, 0.9, this.pz, this.playerHp < 30 ? 1.5 : 0.95, 0.35);
    }

    // Spawn pickups periodically
    this.pickupTimer -= dt;
    if (this.pickupTimer <= 0 && this.pickups.length < 3) {
      this.spawnPickup(Math.random() > 0.45 ? 'repair' : 'nitro');
      this.pickupTimer = 6.5;
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.group.rotation.y += 2.6 * dt;
      pk.group.position.y = 1.1 + Math.sin(this.time * 4 + i) * 0.18;
      if (Math.hypot(this.px - pk.x, this.pz - pk.z) < 2.8) {
        if (pk.kind === 'repair') {
          this.playerHp = Math.min(this.maxHp, this.playerHp + 35);
          e.cb.onEvent?.({ type: 'repair', label: 'REPAIRED +35 HP', points: 0, coins: 0 });
        } else {
          this.nitro = Math.min(100, this.nitro + 55);
          e.cb.onEvent?.({ type: 'nitro', label: 'NITRO REFILL!', points: 0, coins: 0 });
        }
        e.spawnSparks(pk.x, 1.1, pk.z, 12, pk.kind === 'repair' ? 0x00ff88 : 0x00e5ff, 9);
        e.sound.playCoin(2);
        this.root.remove(pk.group);
        this.pickups.splice(i, 1);
      }
    }

    // Update all 5 AI demolition rivals
    for (const r of this.rivals) {
      if (!r.alive) {
        // Wrecked smoking obstacle
        if (Math.random() < 0.25) e.spawnSmoke(r.x, 0.85, r.z, 1.6, 0.30);
        continue;
      }
      if (r.hitCd > 0) r.hitCd -= dt;

      // Pick nearest alive target (mix of player & other rivals so arena feels alive!)
      let tx = this.px;
      let tz = this.pz;
      let bestScore = Math.hypot(this.px - r.x, this.pz - r.z) * (r.personality === 'hunter' ? 0.72 : 1.05);
      for (const other of this.rivals) {
        if (other === r || !other.alive) continue;
        const d = Math.hypot(other.x - r.x, other.z - r.z) * (other.hp < 45 ? 0.7 : 1.0);
        if (d < bestScore) {
          bestScore = d;
          tx = other.x;
          tz = other.z;
        }
      }
      // Hurt opportunists seek repair kits
      if (r.hp < 45 && this.pickups.length > 0) {
        const rep = this.pickups.find((p) => p.kind === 'repair');
        if (rep) { tx = rep.x; tz = rep.z; }
      }

      // Compute steering toward target + reverse recovery if pinned near wall
      const distCenter = Math.hypot(r.x, r.z);
      if (Math.abs(r.speed) < 3.5) r.stuckTimer += dt;
      else r.stuckTimer = 0;

      if (r.stuckTimer > 1.2) {
        r.revTimer = 0.85;
        r.stuckTimer = 0;
      }

      let driveSpeed = 23 + (r.personality === 'rammer' ? 3 : 0);
      r.aiNitroTimer -= dt;
      if (r.aiNitroTimer <= 0) {
        r.aiBoosting = !r.aiBoosting;
        r.aiNitroTimer = r.aiBoosting ? (1.4 + Math.random() * 0.9) : (3.2 + Math.random() * 3.0);
      }
      if (r.aiBoosting && r.revTimer <= 0 && (r.personality === 'rammer' || r.personality === 'hunter')) {
        driveSpeed += 9.5;
        if (Math.random() < 0.35) e.spawnSparks(r.x, 0.35, r.z, 1, 0x00e5ff, 4.5);
      }
      r.model.setNitro(r.aiBoosting && r.revTimer <= 0, this.time);

      if (r.revTimer > 0) {
        r.revTimer -= dt;
        r.speed = -12;
        r.yaw += 2.2 * dt;
      } else {
        let wantX = tx - r.x;
        let wantZ = tz - r.z;
        if (distCenter > ARENA_RADIUS - 8) {
          wantX = -r.x;
          wantZ = -r.z;
        }
        const desiredYaw = Math.atan2(-wantX, -wantZ);
        const yawDiff = wrapAngle(desiredYaw - r.yaw);
        r.yaw += Math.max(-2.3 * dt, Math.min(2.3 * dt, yawDiff * 4.0 * dt));
        r.speed += (driveSpeed - r.speed) * Math.min(1, 2.8 * dt);
      }

      const rfx = -Math.sin(r.yaw);
      const rfz = -Math.cos(r.yaw);
      r.vx += (rfx * r.speed - r.vx) * Math.min(1, 4.5 * dt);
      r.vz += (rfz * r.speed - r.vz) * Math.min(1, 4.5 * dt);
      r.x += r.vx * dt;
      r.z += r.vz * dt;

      // Arena wall clamp
      const rr = Math.hypot(r.x, r.z);
      if (rr > maxR) {
        const nx = r.x / rr;
        const nz = r.z / rr;
        r.x = nx * maxR;
        r.z = nz * maxR;
        r.vx *= -0.4;
        r.vz *= -0.4;
        r.speed *= 0.45;
      }

      // Pillars clamp
      for (const pil of this.pillars) {
        const dx = r.x - pil.x;
        const dz = r.z - pil.z;
        const dist = Math.hypot(dx, dz);
        if (dist < pil.r + 1.4 && dist > 0.001) {
          const nx = dx / dist;
          const nz = dz / dist;
          r.x = pil.x + nx * (pil.r + 1.4);
          r.z = pil.z + nz * (pil.r + 1.4);
          r.vx *= -0.35;
          r.vz *= -0.35;
        }
      }

      // Check AI vs pickup
      for (let pi = this.pickups.length - 1; pi >= 0; pi--) {
        const pk = this.pickups[pi];
        if (pk.kind === 'repair' && Math.hypot(r.x - pk.x, r.z - pk.z) < 2.6) {
          r.hp = Math.min(100, r.hp + 30);
          this.root.remove(pk.group);
          this.pickups.splice(pi, 1);
        }
      }

      // Update rival car visuals
      r.model.root.position.set(r.x, 0, r.z);
      r.model.root.rotation.y = r.yaw;
      for (const w of r.model.allWheels) w.spin.rotation.x -= (r.speed / 0.36) * dt;
      if (r.hp < 50 && Math.random() < (r.hp < 25 ? 0.5 : 0.2)) {
        e.spawnSmoke(r.x, 0.9, r.z, 1.1, 0.28);
      }

      // AI vs Player heavy demolition collision!
      const dx = r.x - this.px;
      const dz = r.z - this.pz;
      const dist = Math.hypot(dx, dz);
      if (dist < 3.1 && dist > 0.01 && r.hitCd <= 0) {
        r.hitCd = 0.36;
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = 3.15 - dist;
        this.px -= nx * overlap * 0.5;
        this.pz -= nz * overlap * 0.5;
        r.x += nx * overlap * 0.5;
        r.z += nz * overlap * 0.5;

        const rvx = this.pvx - r.vx;
        const rvz = this.pvz - r.vz;
        const impact = Math.max(0, rvx * nx + rvz * nz);

        // Bounce impulse
        const knock = Math.max(8, impact * 0.85) + (canNitro ? 10 : 0);
        this.pvx -= nx * knock * 0.45;
        this.pvz -= nz * knock * 0.45;
        r.vx += nx * knock * 0.95;
        r.vz += nz * knock * 0.95;

        // Who was charging head-on?
        const pFwdDot = fwdX * nx + fwdZ * nz;
        const playerAttack = pFwdDot > 0.45 || canNitro;
        const baseDmg = Math.max(8, impact * 1.45);
        const dmgToRival = Math.round(baseDmg * (playerAttack ? (canNitro ? 1.95 : 1.45) : 0.72));
        const dmgToPlayer = Math.round(baseDmg * (playerAttack ? (canNitro ? 0.28 : 0.42) : 0.95));

        r.hp -= dmgToRival;
        this.playerHp -= dmgToPlayer;
        this.damageDealt += dmgToRival;
        this.shakeAmount = Math.max(this.shakeAmount, Math.min(0.55, impact * 0.022 + 0.14));
        const mx = (this.px + r.x) * 0.5;
        const mz = (this.pz + r.z) * 0.5;
        e.spawnSparks(mx, 0.85, mz, 18, 0xffaa33, 14);
        if (impact > 10 || canNitro) this.spawnShockwave(mx, mz, canNitro ? 0x00e5ff : 0xff9d2e);

        if (r.hp <= 0) {
          this.wreckRival(r, true);
        } else {
          e.sound.playCollision(Math.min(1, impact / 26 + 0.35));
          if (playerAttack && dmgToRival >= 18) {
            e.cb.onEvent?.({
              type: 'slam',
              label: canNitro ? 'NITRO SLAM!' : 'HEAVY HIT!',
              points: dmgToRival * 4,
              coins: Math.floor(dmgToRival / 4)
            });
            this.runCoins += Math.floor(dmgToRival / 4);
          }
        }
      }
    }

    // AI vs AI collisions so rivals actually wreck each other!
    for (let i = 0; i < this.rivals.length; i++) {
      const a = this.rivals[i];
      for (let j = i + 1; j < this.rivals.length; j++) {
        const b = this.rivals[j];
        if (!a.alive && !b.alive) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 3.05 && dist > 0.01) {
          const nx = dx / dist;
          const nz = dz / dist;
          const ov = 3.1 - dist;
          if (a.alive) { a.x -= nx * ov * 0.5; a.z -= nz * ov * 0.5; }
          if (b.alive) { b.x += nx * ov * 0.5; b.z += nz * ov * 0.5; }
          const impact = Math.max(0, (a.vx - b.vx) * nx + (a.vz - b.vz) * nz);
          if (impact > 7 && a.hitCd <= 0 && b.hitCd <= 0) {
            a.hitCd = 0.4;
            b.hitCd = 0.4;
            const d = Math.round(impact * 0.85);
            if (a.alive) { a.hp -= d; if (a.hp <= 0) this.wreckRival(a, false); }
            if (b.alive) { b.hp -= d; if (b.hp <= 0) this.wreckRival(b, false); }
            e.spawnSparks((a.x + b.x) * 0.5, 0.8, (a.z + b.z) * 0.5, 10, 0xffaa33, 9);
          }
        }
      }
    }

    // Animate expanding impact shockwave rings
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      const t = sw.age / 0.42;
      if (t >= 1) {
        this.root.remove(sw.mesh);
        this.shockwaves.splice(i, 1);
      } else {
        const sc = 1 + t * 5.2;
        sw.mesh.scale.set(sc, sc, sc);
        sw.mesh.material.opacity = (1 - t) * 0.85;
      }
    }
    if (this.streakTimer > 0) {
      this.streakTimer -= dt;
      if (this.streakTimer <= 0) this.wreckStreak = 0;
    }

    // Check victory / defeat conditions
    const aliveRivals = this.rivals.filter((r) => r.alive).length;
    if (this.playerHp <= 0) {
      this.playerHp = 0;
      this.finishRun(aliveRivals + 1);
      return;
    }
    if (aliveRivals === 0) {
      this.finishRun(1);
      return;
    }

    // Dynamic arena chase camera
    const shakeX = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    const shakeY = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.9);

    const camBack = 9.4 + (canNitro ? 1.1 : 0);
    const desiredCamX = this.px + Math.sin(this.pyaw) * camBack + shakeX;
    const desiredCamZ = this.pz + Math.cos(this.pyaw) * camBack;
    e.camera.position.x += (desiredCamX - e.camera.position.x) * Math.min(1, 7.5 * dt);
    e.camera.position.y += (3.85 - e.camera.position.y) * Math.min(1, 7 * dt) + shakeY;
    e.camera.position.z += (desiredCamZ - e.camera.position.z) * Math.min(1, 7.5 * dt);
    e.camera.lookAt(this.px - Math.sin(this.pyaw) * 4, 0.7, this.pz - Math.cos(this.pyaw) * 4);
    e.camera.fov += ((62 + (canNitro ? 8 : 0)) - e.camera.fov) * Math.min(1, 6 * dt);
    e.camera.updateProjectionMatrix();

    e.lights.dir.position.set(this.px + 28, 34, this.pz - 22);
    e.lights.dir.target.position.set(this.px, 0, this.pz);
    e.lights.dir.target.updateMatrixWorld();

    const speedKmh = Math.abs(this.speedMs) * 3.6;
    const { gear, rpmRatio } = e.getGearInfo(speedKmh, 170);
    e.sound.updateDriving(speedKmh, 170, gear, rpmRatio, true, canNitro, brake, steerInput, 0, this.speedMs < -0.5);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.05;
      const cosY = Math.cos(this.pyaw);
      const sinY = Math.sin(this.pyaw);
      const toArenaRadar = (wx, wz) => {
        const dx = wx - this.px;
        const dz = wz - this.pz;
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        return {
          x: Math.max(10, Math.min(90, 50 + (rx / 58) * 38)),
          y: Math.max(10, Math.min(90, 50 + (rz / 58) * 38))
        };
      };
      const radarDots = [];
      for (const pk of this.pickups) {
        const pt = toArenaRadar(pk.x, pk.z);
        radarDots.push({ x: pt.x, y: pt.y, r: 2.6, color: pk.kind === 'repair' ? '#00e676' : '#00e5ff' });
      }
      for (const r of this.rivals) {
        if (!r.alive) continue;
        const pt = toArenaRadar(r.x, r.z);
        radarDots.push({ x: pt.x, y: pt.y, r: 3.3, color: r.aiBoosting ? '#ff9100' : '#ff3b5c', stroke: '#fff' });
      }
      e.cb.onHud?.({
        mode: 'derby',
        speedKmh: Math.round(speedKmh),
        maxSpeedKmh: 165,
        gear: this.speedMs < -0.5 ? 'R' : gear,
        rpmRatio,
        nitro: this.nitro,
        isNitro: canNitro,
        hp: Math.max(0, Math.round(this.playerHp)),
        alive: aliveRivals + 1,
        totalCars: this.rivals.length + 1,
        wrecks: this.wrecks,
        damageDealt: this.damageDealt,
        runCoins: this.runCoins,
        radarDots
      });
    }
  }

  wreckRival(r, byPlayer) {
    if (!r.alive) return;
    r.alive = false;
    r.hp = 0;
    r.model.paintMat.color.setHex(0x1f1e20);
    r.model.paintMat.roughness = 0.92;
    r.model.chassis.rotation.z = (Math.random() > 0.5 ? 1 : -1) * 0.22;
    r.model.chassis.position.y = -0.06;
    this.spawnShockwave(r.x, r.z, 0xff4518);
    this.engine.spawnSparks(r.x, 1.0, r.z, 28, 0xff6a00, 16);
    this.engine.sound.playTakedown();

    if (byPlayer) {
      this.wrecks++;
      this.wreckStreak++;
      this.streakTimer = 14;
      const bonus = this.wreckStreak >= 3 ? 250 : (this.wreckStreak === 2 ? 120 : 0);
      this.runCoins += 150 + bonus;
      this.nitro = Math.min(100, this.nitro + 30);
      const label = this.wreckStreak >= 3 ? 'RAMPAGE!' : (this.wreckStreak === 2 ? 'DOUBLE WRECK!' : `WRECKED ${r.name}!`);
      this.engine.cb.onEvent?.({
        type: 'wreck',
        label,
        points: 800 + bonus * 4,
        coins: 150 + bonus
      });
    } else {
      this.engine.cb.onEvent?.({
        type: 'ko',
        label: `${r.name} ELIMINATED`,
        points: 0,
        coins: 0
      });
    }
  }

  finishRun(place) {
    this.finished = true;
    const e = this.engine;
    const won = place === 1;
    const placeBonus = won ? 1100 : Math.max(120, (7 - place) * 160);
    const dmgBonus = Math.floor(this.damageDealt * 0.8);
    const totalCoins = this.runCoins + placeBonus + dmgBonus;
    e.sound.updateDriving(0, 170, 1, 0, false, false, false, 0);
    e.sound.playRaceFinish(won);

    e.cb.onArcadeEnd?.({
      mode: 'derby',
      won,
      title: won ? 'CHAMPION!' : `FINISHED #${place}`,
      subtitle: won ? 'Last Car Standing in Crash Derby' : 'Hull Destroyed in the Arena',
      totalCoins,
      stats: [
        { label: 'PLACEMENT', value: `#${place} / 6` },
        { label: 'WRECKS', value: `${this.wrecks}` },
        { label: 'DAMAGE DEALT', value: `${this.damageDealt}` },
        { label: 'TIME SURVIVED', value: `${Math.round(this.elapsed)}s` },
        { label: 'ARENA BONUS', value: `+${placeBonus}` },
        { label: 'TOTAL COINS', value: `+${totalCoins}`, gold: true }
      ]
    });
  }
}
