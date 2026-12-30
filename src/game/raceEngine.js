import * as THREE from 'three';
import {
  AI_DRIVERS,
  RACE_DIFFICULTIES,
  RACE_POSITION_REWARDS,
  getCarById,
  getPaintById,
  getEffectiveCarStats
} from './data.js';
import { RaceCircuit, TRACK_ROAD_HALF, TRACK_FULL_HALF } from './raceTrack.js';
import { buildSportsCar } from './carBuilder.js';
import { updateAIRacer } from './aiRacer.js';
import { LocalAITransport } from './network.js';

export class RaceController {
  constructor(engine) {
    this.engine = engine;
    this.scene = engine.scene;
    this.circuit = new RaceCircuit(this.scene);

    this.group = new THREE.Group();
    this.scene.add(this.group);

    this.active = false;
    this.phase = 'idle'; // 'countdown' | 'racing' | 'finished'
    this.countdownTimer = 0;
    this.lastCountdownNum = 4;
    this.raceTimeMs = 0;
    this.lapStartTimeMs = 0;
    this.bestLapMs = Infinity;
    this.totalLaps = 3;
    this.difficulty = RACE_DIFFICULTIES.medium;
    this.transport = null;

    this.racers = [];
    this.playerRacer = null;
    this.lastPlayerPosRank = 1;
    this.finishCameraTimer = 0;
    this.hudTimer = 0;

    // Scratch vectors (zero GC per frame)
    this._pos = new THREE.Vector3();
    this._tan = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._proj = new THREE.Vector3();
    this._camGoal = new THREE.Vector3();
    this._camLook = new THREE.Vector3();

    // Rolling player driving style tracker so AI adapts dynamically
    this.playerStyle = { aggression: 0.25, avgSpeed: 0 };
  }

  getMinimapPoints() {
    return this.circuit.minimapPoints;
  }

  setEnvironment(cfg) {
    this.circuit.setEnvironment(cfg);
    const isSunset = cfg.id === 'sunset';
    for (const r of this.racers) {
      r.mesh?.setEnvironmentLights?.(isSunset);
    }
  }

  start(raceConfig, save) {
    this.cleanup();

    this.totalLaps = Number(raceConfig.laps) === 5 ? 5 : 3;
    this.difficulty = RACE_DIFFICULTIES[raceConfig.difficulty] || RACE_DIFFICULTIES.medium;
    const oppCount = Math.max(5, Math.min(7, Number(raceConfig.opponents) || 7));

    // Hide endless highway & switch on real 3D curving circuit
    for (const c of this.engine.world.chunks) c.visible = false;
    this.engine.world.mountainGroup.visible = false;
    if (this.engine.playerCar) this.engine.playerCar.root.visible = false;
    this.circuit.setVisible(true);

    // Build multiplayer-ready offline transport session
    const chosenAI = AI_DRIVERS.slice(0, oppCount);
    this.transport = new LocalAITransport({
      trackId: 'apex_coast_gp',
      laps: this.totalLaps,
      difficulty: this.difficulty.id,
      opponents: oppCount
    });
    this.transport.connect();

    // Place cars on the 8-slot starting grid (player starts near mid-back for exciting overtakes!)
    const totalRacers = oppCount + 1;
    const playerSlot = Math.max(2, totalRacers - 2); // e.g. slot 6 of 8 (P6)

    const gridDefs = [];
    let aiIdx = 0;
    for (let slot = 0; slot < totalRacers; slot++) {
      if (slot === playerSlot) {
        const carDef = getCarById(save.selectedCarId);
        const paintId = save.paints?.[carDef.id] || carDef.defaultPaint;
        const upgrades = save.upgrades?.[carDef.id] || {};
        const eff = getEffectiveCarStats(carDef, upgrades);
        gridDefs.push({
          isPlayer: true,
          id: 'player',
          name: 'YOU',
          tag: 'PLY',
          num: '01',
          carDef,
          paintDef: getPaintById(paintId),
          stats: eff,
          slot
        });
      } else {
        const drv = chosenAI[aiIdx++];
        const carDef = getCarById(drv.carId);
        gridDefs.push({
          isPlayer: false,
          id: drv.id,
          name: drv.name,
          tag: drv.tag,
          num: drv.num,
          profile: drv,
          carDef,
          paintDef: getPaintById(drv.paintId),
          stats: getEffectiveCarStats(carDef, {}),
          slot
        });
      }
    }

    this.racers = [];
    for (const def of gridDefs) {
      const row = Math.floor(def.slot / 2);
      const col = def.slot % 2;
      const startOffset = -(7.5 + row * 8.2); // behind start/finish line s = 0
      const startD = col === 0 ? -3.4 : 3.4;
      const carObj = buildSportsCar(def.carDef, def.paintDef);
      carObj.setEnvironmentLights?.(this.engine.world.envId !== 'day');
      this.group.add(carObj.root);

      const racer = {
        ...def,
        mesh: carObj,
        s: this.circuit.length + startOffset,
        totalProgress: startOffset,
        d: startD,
        targetD: startD,
        velD: 0,
        speedMs: 0,
        yaw: 0,
        wheelSpin: 0,
        nitro: 100,
        isNitro: false,
        isBraking: false,
        lap: 1,
        finished: false,
        finishTimeMs: 0,
        position: def.slot + 1,
        worldPos: new THREE.Vector3(),
        worldTan: new THREE.Vector3(),
        worldRight: new THREE.Vector3(),
        // AI state
        baseTopSpeedKmh: def.isPlayer ? def.stats.topSpeed : Math.max(255, def.stats.topSpeed * 0.94),
        accelMult: def.isPlayer ? def.stats.accel : (0.94 + Math.random() * 0.14),
        seed: Math.random(),
        decisionTimer: Math.random() * 1.0
      };

      this.placeRacerMesh(racer);
      this.racers.push(racer);
      if (def.isPlayer) this.playerRacer = racer;
    }

    this.lastPlayerPosRank = this.playerRacer.position;
    this.phase = 'countdown';
    this.countdownTimer = 3.6;
    this.lastCountdownNum = 4;
    this.raceTimeMs = 0;
    this.lapStartTimeMs = 0;
    this.bestLapMs = Infinity;
    this.finishCameraTimer = 0;
    this.active = true;

    this.engine.sound.unlock();
    this.engine.sound.setPaused(false);
    this.engine.sound.playIgnitionBark?.();
    this.updateStandings();
    this.engine.cb.onRaceCountdown?.({ text: '3', phase: 'countdown' });
  }

  cleanup() {
    for (const r of this.racers) {
      this.group.remove(r.mesh.root);
    }
    this.racers = [];
    this.playerRacer = null;
    this.active = false;
    this.phase = 'idle';
    if (this.transport) {
      this.transport.disconnect();
      this.transport = null;
    }
    // Restore endless world visibility
    this.circuit.setVisible(false);
    this.engine.world.skyGroup.position.set(0, 0, 0);
    for (const c of this.engine.world.chunks) c.visible = true;
    this.engine.world.mountainGroup.visible = true;
    if (this.engine.playerCar) this.engine.playerCar.root.visible = true;
  }

  placeRacerMesh(r) {
    const f = this.circuit.sampleAt(r.s, r.worldPos, r.worldTan, r.worldRight);
    const wx = f.pos.x + f.right.x * r.d;
    const wz = f.pos.z + f.right.z * r.d;
    r.worldPos.set(wx, 0, wz);
    r.mesh.root.position.set(wx, 0, wz);

    // Local car front faces -Z -> yaw = atan2(-tx, -tz)
    const baseYaw = Math.atan2(-f.tangent.x, -f.tangent.z);
    const slipYaw = -r.velD * 0.017;
    r.yaw = baseYaw + slipYaw;
    r.mesh.root.rotation.y = r.yaw;
  }

  updatePlayer(dt, time) {
    const p = this.playerRacer;
    const stats = p.stats;
    const inp = this.engine.input;
    const autoAccel = Boolean(this.engine.save?.settings?.autoAccel);
    const gas = inp.accel || (autoAccel && !inp.brake);
    const brake = inp.brake;
    const steer = Math.max(-1, Math.min(1,
      (inp.right ? 1 : 0) - (inp.left ? 1 : 0) + inp.tiltSteer
    ));

    // Ensure recovery state fields exist cleanly
    if (p.stuckTimer === undefined) p.stuckTimer = 0;
    if (p.recoveryGhostTimer === undefined) p.recoveryGhostTimer = 0;
    if (p.driftCharge === undefined) p.driftCharge = 0;
    if (p.recoveryGhostTimer > 0) p.recoveryGhostTimer = Math.max(0, p.recoveryGhostTimer - dt);

    // Slipstream draft check behind any AI car directly ahead
    let drafting = false;
    for (const other of this.racers) {
      if (other.isPlayer) continue;
      const ds = other.totalProgress - p.totalProgress;
      if (ds > 4.5 && ds < 22 && Math.abs(other.d - p.d) < 2.2 && p.speedMs > 34) {
        drafting = true;
        break;
      }
    }

    const canNitro = inp.nitro && p.nitro > 4 && !brake && this.phase === 'racing' && p.speedMs >= 0;
    p.isNitro = canNitro;
    if (canNitro) {
      p.nitro = Math.max(0, p.nitro - (27 / stats.nitro) * dt);
    } else if (p.speedMs * 3.6 > 120) {
      p.nitro = Math.min(100, p.nitro + (drafting ? 9.5 : 3.2) * dt);
    }

    const baseMaxMs = (stats.topSpeed / 3.6) * (drafting ? 1.07 : 1.0);
    const maxMs = canNitro ? baseMaxMs * 1.26 : baseMaxMs;
    const minSpeedMs = autoAccel ? 0 : -10.5; // -38 km/h manual reverse!

    if (this.phase === 'countdown') {
      p.speedMs = 0;
      p.isBraking = false;
      p.mesh.chassis.position.y = gas ? Math.sin(time * 52) * 0.015 : Math.sin(time * 18) * 0.004;
      p.mesh.setNitro(gas && Math.sin(time * 28) > 0.2, time);
      this.engine.sound.updateDriving(gas ? 110 : 25, stats.topSpeed, 1, gas ? 0.72 : 0.22, true, false, false, 0);
      return;
    }

    if (this.phase === 'finished') {
      p.speedMs = Math.max(0, p.speedMs - 16 * dt);
      p.isNitro = false;
      p.isBraking = p.speedMs > 8;
      p.s += p.speedMs * dt;
      p.totalProgress += p.speedMs * dt;
      return;
    }

    // Track player driving style so AI reacts dynamically to aggressive vs smooth players
    const steerAggro = Math.abs(steer) * (p.speedMs > 30 ? 1.0 : 0.35);
    this.playerStyle.aggression += (steerAggro - this.playerStyle.aggression) * Math.min(1, 0.9 * dt);
    this.playerStyle.avgSpeed += (Math.max(0, p.speedMs) - this.playerStyle.avgSpeed) * Math.min(1, 0.6 * dt);

    // Active Racing acceleration, braking, & MANUAL REVERSE
    if (canNitro) {
      p.speedMs += (26.5 * stats.accel) * dt;
    } else if (gas) {
      if (p.speedMs < 0) {
        p.speedMs += 28.0 * dt; // crisp snap back into forward gear
      } else {
        const frac = p.speedMs / baseMaxMs;
        const torque = Math.max(0.28, 1.0 - frac * 0.66);
        p.speedMs += (19.0 * stats.accel * torque) * dt;
      }
    } else if (brake) {
      if (p.speedMs > 0.5) {
        p.speedMs -= 34.0 * dt;
      } else if (!autoAccel) {
        p.speedMs -= 15.0 * dt; // engage manual reverse smoothly
      } else {
        p.speedMs = Math.max(0, p.speedMs - 34.0 * dt);
      }
    } else {
      if (p.speedMs > 0) p.speedMs = Math.max(0, p.speedMs - (3.8 + p.speedMs * 0.075) * dt);
      else if (p.speedMs < 0) p.speedMs = Math.min(0, p.speedMs + 6.8 * dt);
    }

    p.speedMs = Math.max(minSpeedMs, Math.min(maxMs, p.speedMs));
    const speedKmh = p.speedMs * 3.6;
    const absKmh = Math.abs(speedKmh);
    const isReversing = p.speedMs < -0.5;
    p.isBraking = brake && p.speedMs > 2.5;

    // Gentle centrifugal push on high-speed corners (always re-clamped below!)
    const frame = this.circuit.sampleAt(p.s, this._pos, this._tan, this._right);
    const cornerLoad = Math.abs(frame.curvature) * Math.max(0, p.speedMs) * Math.max(0, p.speedMs);
    if (cornerLoad > 12) {
      const outwardSign = -Math.sign(frame.curvature);
      p.d += outwardSign * Math.min(3.5, (cornerLoad - 12) * 0.095) * dt;
    }

    // Intelligent stuck detection & automatic recovery (only when player is trying to move or trapped)
    const tryingToMove = gas || brake || canNitro;
    if (tryingToMove && absKmh < 12 && !isReversing) {
      p.stuckTimer += dt;
      if (p.stuckTimer > 2.1) {
        p.stuckTimer = 0;
        p.recoveryGhostTimer = 1.45;
        p.d = Math.max(-2.5, Math.min(2.5, p.d * 0.35)); // gently pull back toward open track center
        p.velD = 0;
        p.speedMs = Math.max(12, p.speedMs);
        this.engine.cb.onEvent?.({ type: 'raceCallout', label: 'AUTO RECOVERY', points: '' });
      }
    } else {
      p.stuckTimer = Math.max(0, p.stuckTimer - dt * 1.6);
    }

    const handbrake = Boolean(inp.handbrake);
    if (handbrake && p.speedMs > 5) {
      p.speedMs = Math.max(5, p.speedMs - 14.0 * dt);
      p.isBraking = true;
    }

    // Lateral steering (with handbrake drift bite & natural reverse flip)
    const maxLat = (11.6 + Math.min(4.6, absKmh * 0.015) + (handbrake ? 5.2 : 0)) * stats.handling;
    const steerScale = Math.min(1, 0.36 + absKmh / 85);
    const dirFlip = isReversing ? -0.65 : 1.0;
    const targetVelD = steer * maxLat * steerScale * dirFlip;
    const resp = (steer !== 0 ? 11.8 * stats.handling : 14.0) * (handbrake ? 0.65 : 1.0);
    p.velD += (targetVelD - p.velD) * Math.min(1, resp * dt);
    p.d += p.velD * dt;

    // Outer barrier clamping with smooth wall-sliding, sparks & scrape SFX
    const maxD = TRACK_FULL_HALF - p.carDef.width * 0.5 - 0.35;
    if (Math.abs(p.d) > maxD) {
      const side = Math.sign(p.d);
      p.d = side * maxD;
      if (Math.abs(p.velD) > 1.8) {
        this.engine.spawnSparks(p.worldPos.x, 0.55, p.worldPos.z, 5, 0xffd24d, 8);
        this.engine.shakeAmount = Math.max(this.engine.shakeAmount, 0.12);
        this.engine.sound.playWallScrape();
        p.speedMs *= 0.96;
      }
      // Slide cleanly along barrier without sticking or wild bounce
      p.velD = -p.velD * 0.16;
    }

    // Drifting detection, billowing rear tire smoke & mini nitro charge reward!
    const driftFactor = (!isReversing && absKmh > 105 && (Math.abs(p.velD) > 5.6 || cornerLoad > 15))
      ? Math.min(1, Math.max((Math.abs(p.velD) - 5.0) / 5.5, (cornerLoad - 14) / 14))
      : 0;
    p.driftFactor = driftFactor;
    if (driftFactor > 0.18) {
      p.nitro = Math.min(100, p.nitro + driftFactor * 5.2 * dt);
      if (Math.random() < driftFactor * 0.65) {
        const rearX = p.worldPos.x - p.worldTan.x * 1.45;
        const rearZ = p.worldPos.z - p.worldTan.z * 1.45;
        this.engine.spawnSmoke(rearX - p.worldRight.x * 0.72, 0.22, rearZ - p.worldRight.z * 0.72, 1.05 + driftFactor * 0.45);
        this.engine.spawnSmoke(rearX + p.worldRight.x * 0.72, 0.22, rearZ + p.worldRight.z * 0.72, 1.05 + driftFactor * 0.45);
      }
    }

    const moved = p.speedMs * dt;
    p.s += moved;
    p.totalProgress += moved;

    // Front wheel steering & dynamic suspension roll/pitch
    for (const fw of p.mesh.frontWheels) fw.pivot.rotation.y = -steer * 0.28;
    p.mesh.chassis.rotation.z += (-p.velD * 0.013 - p.mesh.chassis.rotation.z) * Math.min(1, 12 * dt);
    const pitch = canNitro ? -0.028 : (p.isBraking ? 0.030 : (gas && !isReversing ? -0.012 : 0));
    p.mesh.chassis.rotation.x += (pitch - p.mesh.chassis.rotation.x) * Math.min(1, 10 * dt);
    p.mesh.chassis.position.y = Math.sin(time * (18 + absKmh * 0.08)) * (absKmh > 140 ? 0.012 : 0.004);
    p.mesh.setReversing?.(isReversing);
    p.mesh.setGhost?.(p.recoveryGhostTimer > 0, time);

    if (canNitro && Math.random() < 0.65) {
      const exX = p.worldPos.x - p.worldTan.x * 2.3;
      const exZ = p.worldPos.z - p.worldTan.z * 2.3;
      this.engine.spawnSparks(exX, 0.28, exZ, 1, 0x00e5ff, 3.8);
      this.engine.shakeAmount = Math.max(this.engine.shakeAmount, 0.06);
    }

    // Engine / wind / drift / reverse Web Audio
    const { gear, rpmRatio } = this.engine.getGearInfo(speedKmh, stats.topSpeed);
    this.engine.sound.updateDriving(speedKmh, stats.topSpeed, gear, rpmRatio, true, canNitro, brake, steer, driftFactor, isReversing);

    // Send local snapshot into multiplayer-ready transport
    this.transport?.sendPlayerState({
      s: p.s, d: p.d, speedMs: p.speedMs, yaw: p.yaw,
      isNitro: p.isNitro, isBraking: p.isBraking, lap: p.lap
    });
  }

  resolveCollisions() {
    // 2 iterative passes guarantee cars squeezed between rivals and walls NEVER escape or get trapped
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < this.racers.length; i++) {
        for (let j = i + 1; j < this.racers.length; j++) {
          const a = this.racers[i];
          const b = this.racers[j];
          // Ghost invulnerability during brief post-stuck recovery
          if ((a.recoveryGhostTimer || 0) > 0 || (b.recoveryGhostTimer || 0) > 0) continue;

          const ds = b.totalProgress - a.totalProgress;
          const dd = b.d - a.d;
          const minS = (a.carDef.length + b.carDef.length) * 0.46;
          const minD = (a.carDef.width + b.carDef.width) * 0.48;

          if (Math.abs(ds) < minS && Math.abs(dd) < minD) {
            const involvesPlayer = a.isPlayer || b.isPlayer;
            const overlapD = minD - Math.abs(dd);
            const overlapS = minS - Math.abs(ds);

            // Side-by-side touches separate smoothly laterally instead of snapping longitudinally
            if (overlapD < overlapS * 1.15) {
              const signD = dd >= 0 ? 1 : -1;
              const maxDA = TRACK_FULL_HALF - a.carDef.width * 0.5 - 0.35;
              const maxDB = TRACK_FULL_HALF - b.carDef.width * 0.5 - 0.35;
              a.d = Math.max(-maxDA, Math.min(maxDA, a.d - signD * overlapD * 0.55));
              b.d = Math.max(-maxDB, Math.min(maxDB, b.d + signD * overlapD * 0.55));
              a.velD = Math.max(-8, Math.min(8, a.velD - signD * 2.1));
              b.velD = Math.max(-8, Math.min(8, b.velD + signD * 2.1));
            } else {
              const signS = ds >= 0 ? 1 : -1;
              a.totalProgress -= signS * overlapS * 0.5;
              b.totalProgress += signS * overlapS * 0.5;
              a.s -= signS * overlapS * 0.5;
              b.s += signS * overlapS * 0.5;
              const avg = (a.speedMs + b.speedMs) * 0.5;
              a.speedMs = a.speedMs * 0.68 + avg * 0.32;
              b.speedMs = b.speedMs * 0.68 + avg * 0.32;
            }

            if (involvesPlayer && pass === 0) {
              const mx = (a.worldPos.x + b.worldPos.x) * 0.5;
              const mz = (a.worldPos.z + b.worldPos.z) * 0.5;
              const impactRel = Math.abs(a.speedMs - b.speedMs) + Math.abs(a.velD - b.velD) * 0.5;
              const intensity = Math.min(1, Math.max(0.3, impactRel / 18));
              this.engine.spawnSparks(mx, 0.55, mz, 5, 0xffd24d, 7);
              this.engine.shakeAmount = Math.max(this.engine.shakeAmount, 0.08 + intensity * 0.12);
              this.engine.sound.playCollision(intensity);
            }
          }
        }
      }
    }
  }

  updateStandings() {
    const sorted = [...this.racers].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    sorted.forEach((r, idx) => {
      r.position = idx + 1;
    });
    return sorted;
  }

  checkLaps() {
    const totalRaceDist = this.totalLaps * this.circuit.length;
    for (const r of this.racers) {
      if (r.finished) continue;
      const computedLap = Math.min(this.totalLaps, Math.max(1, Math.floor(Math.max(0, r.totalProgress) / this.circuit.length) + 1));
      if (r.isPlayer && computedLap > r.lap) {
        const lapMs = this.raceTimeMs - this.lapStartTimeMs;
        if (lapMs < this.bestLapMs && r.lap >= 1) this.bestLapMs = lapMs;
        this.lapStartTimeMs = this.raceTimeMs;
        const isFinal = computedLap === this.totalLaps;
        this.engine.sound.playLapComplete(isFinal);
        this.engine.cb.onEvent?.({
          type: 'raceCallout',
          label: isFinal ? 'FINAL LAP!' : `LAP ${computedLap} / ${this.totalLaps}`,
          points: ''
        });
      }
      r.lap = computedLap;

      if (r.totalProgress >= totalRaceDist) {
        r.finished = true;
        r.finishTimeMs = this.raceTimeMs;
        if (r.isPlayer) {
          this.handlePlayerFinish();
        }
      }
    }
  }

  handlePlayerFinish() {
    this.phase = 'finished';
    this.finishCameraTimer = 2.6;
    const playerFinishMs = this.playerRacer.finishTimeMs;
    const lapMs = this.raceTimeMs - this.lapStartTimeMs;
    if (lapMs < this.bestLapMs) this.bestLapMs = lapMs;

    // Project finishing times for racers still slightly behind so leaderboard is complete immediately
    const totalDist = this.totalLaps * this.circuit.length;
    for (const r of this.racers) {
      if (!r.finished) {
        const rem = Math.max(0, totalDist - r.totalProgress);
        const estSpeed = Math.max(38, r.speedMs);
        r.finishTimeMs = playerFinishMs + (rem / estSpeed) * 1000;
      }
    }

    const sorted = this.updateStandings();
    const pos = this.playerRacer.position;
    const baseReward = RACE_POSITION_REWARDS[Math.min(pos - 1, RACE_POSITION_REWARDS.length - 1)] || 150;
    const lapsBonus = this.totalLaps === 5 ? 1.45 : 1.0;
    const totalCoins = Math.round(baseReward * this.difficulty.rewardMult * lapsBonus);

    this.engine.sound.playRaceFinish(pos <= 3);
    this.transport?.sendFinish({ racerId: 'player', finishTimeMs: playerFinishMs, position: pos });

    this._pendingResults = {
      position: pos,
      totalRacers: this.racers.length,
      laps: this.totalLaps,
      difficultyLabel: this.difficulty.label,
      raceTimeMs: playerFinishMs,
      bestLapMs: Number.isFinite(this.bestLapMs) ? this.bestLapMs : playerFinishMs / this.totalLaps,
      coinsEarned: totalCoins,
      standings: sorted.map((r) => ({
        position: r.position,
        name: r.name,
        tag: r.tag,
        carName: r.carDef.name,
        isPlayer: r.isPlayer,
        finishTimeMs: r.finishTimeMs,
        gapMs: Math.max(0, r.finishTimeMs - sorted[0].finishTimeMs)
      }))
    };
  }

  update(dt, time) {
    if (!this.active) return;

    // 1) Countdown Phase
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const num = Math.ceil(this.countdownTimer - 0.55);
      if (num > 0 && num <= 3 && num !== this.lastCountdownNum) {
        this.lastCountdownNum = num;
        this.engine.sound.playCountdown(false);
        this.engine.cb.onRaceCountdown?.({ text: String(num), phase: 'countdown' });
      } else if (this.countdownTimer <= 0.55 && this.lastCountdownNum !== 0) {
        this.lastCountdownNum = 0;
        this.phase = 'racing';
        this.engine.sound.playCountdown(true);
        this.engine.cb.onRaceCountdown?.({ text: 'GO!', phase: 'go' });
        // Give player a crisp launch boost if holding GAS at GO!
        if (this.engine.input.accel || this.engine.save?.settings?.autoAccel) {
          this.playerRacer.speedMs = 16;
          this.engine.shakeAmount = 0.14;
        }
      }
    } else if (this.phase === 'racing') {
      this.raceTimeMs += dt * 1000;
    } else if (this.phase === 'finished') {
      this.finishCameraTimer -= dt;
      if (this.finishCameraTimer <= 0 && this._pendingResults) {
        const res = this._pendingResults;
        this._pendingResults = null;
        this.engine.cb.onRaceFinish?.(res);
      }
    }

    // 2) Update Player & AI racers
    this.updatePlayer(dt, time);
    for (const r of this.racers) {
      if (!r.isPlayer) {
        const prevS = r.s;
        updateAIRacer(r, this.racers, this.playerRacer, this.circuit, this.difficulty, dt, time, this.phase === 'racing' || this.phase === 'finished', this.playerStyle);
        if (this.phase === 'racing' || this.phase === 'finished') {
          r.totalProgress += (r.s - prevS);
          r.mesh.chassis.rotation.z += (-r.velD * 0.012 - r.mesh.chassis.rotation.z) * Math.min(1, 10 * dt);
          r.mesh.setReversing?.(r.speedMs < -0.5);
          r.mesh.setGhost?.((r.recoveryGhostTimer || 0) > 0, time);
        }
      }
    }

    if (this.phase === 'racing') {
      this.resolveCollisions();
      this.checkLaps();
      // Slipstream Drafting behind AI opponents ahead on the circuit!
      const p = this.playerRacer;
      let drafting = false;
      if (p.speedMs > 24) {
        for (const r of this.racers) {
          if (r.isPlayer) continue;
          const ds = (r.totalProgress || 0) - (p.totalProgress || 0);
          if (ds > 5.5 && ds < 24 && Math.abs(r.d - p.d) < 1.95) {
            drafting = true;
            break;
          }
        }
      }
      if (drafting) {
        p.speedMs = Math.min(p.stats.topSpeed / 3.6 * 1.18, p.speedMs + 5.2 * dt);
        p.nitro = Math.min(100, p.nitro + 8 * dt);
        this._draftTimer = (this._draftTimer || 0) + dt;
        if (this._draftTimer > 0.65 && !this._draftShown) {
          this._draftShown = true;
          this.engine.cb.onEvent?.({ type: 'raceCallout', label: 'DRAFTING! +NITRO', points: 0 });
        }
      } else {
        this._draftTimer = 0;
        this._draftShown = false;
      }
    }

    // 3) Sync 3D meshes, spinning wheels, brake glow & nitro flames
    for (const r of this.racers) {
      this.placeRacerMesh(r);
      r.wheelSpin += (r.speedMs / 0.36) * dt;
      for (const w of r.mesh.allWheels) w.spin.rotation.x = -r.wheelSpin;
      r.mesh.setBraking(r.isBraking);
      if (this.phase !== 'countdown') r.mesh.setNitro(r.isNitro, time);
    }

    // Distance-based GPU instancing LOD & culling around the player (~5 Hz, zero GC)
    this._lodTimer = (this._lodTimer || 0) - dt;
    if (this._lodTimer <= 0 && this.playerRacer) {
      this._lodTimer = 0.2;
      const q = this.engine.save?.settings?.quality || 'medium';
      this.circuit.updateLOD(this.playerRacer.worldPos.x, this.playerRacer.worldPos.z, q);
    }

    // Keep sky dome & sun horizon centered around the moving player on the circuit
    this.engine.world.skyGroup.position.set(this.playerRacer.worldPos.x, 0, this.playerRacer.worldPos.z);

    // 4) Update Standings & Overtake callouts
    const sorted = this.updateStandings();
    if (this.phase === 'racing' && this.playerRacer.position < this.lastPlayerPosRank) {
      this.engine.sound.playOvertake();
      this.engine.cb.onEvent?.({
        type: 'raceCallout',
        label: `OVERTAKE! P${this.playerRacer.position}`,
        points: ''
      });
    }
    this.lastPlayerPosRank = this.playerRacer.position;

    // 5) Update Cinematic Camera following Player along curving 3D track
    this.updateCamera(dt, time);

    // Move directional shadow light with player on the circuit
    this.engine.lights.dir.position.set(this.playerRacer.worldPos.x + 28, 30, this.playerRacer.worldPos.z - 22);
    this.engine.lights.dir.target.position.copy(this.playerRacer.worldPos);
    this.engine.lights.dir.target.updateMatrixWorld();

    // 6) Emit throttled Race HUD + AI Nameplate projections + Minimap dots (~20Hz)
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.05;
      this.emitHud(sorted);
    }
  }

  updateCamera(dt, time) {
    const p = this.playerRacer;
    const cam = this.engine.camera;
    const speedKmh = Math.abs(p.speedMs) * 3.6;

    if (this.phase === 'countdown') {
      const sweep = Math.sin(time * 1.1) * 4.2;
      const goalX = p.worldPos.x - p.worldTan.x * 9.5 + p.worldRight.x * sweep;
      const goalZ = p.worldPos.z - p.worldTan.z * 9.5 + p.worldRight.z * sweep;
      this._camGoal.set(goalX, 3.1, goalZ);
      cam.position.lerp(this._camGoal, Math.min(1, 5 * dt));
      cam.lookAt(
        p.worldPos.x + p.worldTan.x * 16,
        1.1,
        p.worldPos.z + p.worldTan.z * 16
      );
      cam.fov += (56 - cam.fov) * Math.min(1, 5 * dt);
      cam.updateProjectionMatrix();
      return;
    }

    if (this.phase === 'finished') {
      const ang = this.finishCameraTimer * 1.25;
      this._camGoal.set(
        p.worldPos.x + Math.sin(ang) * 7.8,
        2.6,
        p.worldPos.z + Math.cos(ang) * 7.8
      );
      cam.position.lerp(this._camGoal, Math.min(1, 6 * dt));
      cam.lookAt(p.worldPos.x, 0.85, p.worldPos.z);
      cam.fov += (50 - cam.fov) * Math.min(1, 5 * dt);
      cam.updateProjectionMatrix();
      return;
    }

    // Active gameplay camera aligned smoothly to curving tangent
    if (this.engine.world.skyMat?.uniforms?.uTime) {
      this.engine.world.skyMat.uniforms.uTime.value = time;
    }
    let dist = 7.4;
    let height = 2.28;
    let lookAhead = 18;
    let lookY = -0.15;
    let baseFov = 58;
    if (this.engine.cameraMode === 1) {
      dist = 5.1; height = 1.72; lookAhead = 24; lookY = 0.08; baseFov = 64;
    } else if (this.engine.cameraMode === 2) {
      dist = 10.8; height = 5.4; lookAhead = 16; lookY = 0.0; baseFov = 56;
    }

    const nitroPull = p.isNitro ? 1.0 : 0;
    const shakeX = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount : 0;
    const shakeY = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount : 0;
    const shakeZ = this.engine.shakeAmount > 0 ? (Math.random() - 0.5) * this.engine.shakeAmount * 0.5 : 0;
    this.engine.shakeAmount = Math.max(0, this.engine.shakeAmount - dt * 1.8);

    this._camGoal.set(
      p.worldPos.x - p.worldTan.x * (dist + nitroPull) + shakeX,
      height + shakeY,
      p.worldPos.z - p.worldTan.z * (dist + nitroPull) + shakeZ
    );
    cam.position.lerp(this._camGoal, Math.min(1, 10 * dt));
    cam.lookAt(
      p.worldPos.x + p.worldTan.x * lookAhead,
      lookY,
      p.worldPos.z + p.worldTan.z * lookAhead
    );

    const targetFov = baseFov + Math.min(15, (speedKmh / 340) * 15) + (p.isNitro ? 9 : 0);
    cam.fov += (targetFov - cam.fov) * Math.min(1, 6 * dt);
    const bankTarget = Math.max(-0.032, Math.min(0.032, -(p.velD || 0) * 0.0020));
    this._camBank = (this._camBank || 0) + (bankTarget - (this._camBank || 0)) * Math.min(1, 7 * dt);
    cam.rotateZ(this._camBank);
    cam.updateProjectionMatrix();
  }

  emitHud(sorted) {
    const p = this.playerRacer;
    const speedKmh = p.speedMs * 3.6;
    const { gear, rpmRatio } = this.engine.getGearInfo(speedKmh, p.stats.topSpeed);

    // Project floating AI nameplates into viewport pixel coords with collision-free vertical nudging!
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const nameplates = [];
    if (this.phase === 'racing') {
      const nearby = this.racers
        .filter((r) => !r.isPlayer)
        .map((r) => ({ r, dist: r.worldPos.distanceTo(p.worldPos) }))
        .filter((o) => o.dist < 56)
        .sort((a, b) => a.dist - b.dist)
        .slice(0, 3);

      for (const { r, dist } of nearby) {
        this._proj.set(r.worldPos.x, 1.98, r.worldPos.z).project(this.engine.camera);
        if (this._proj.z > -1 && this._proj.z < 1) {
          const sx = Math.max(46, Math.min(vw - 46, (this._proj.x * 0.5 + 0.5) * vw));
          const sy = Math.max(58, Math.min(vh - 110, (-this._proj.y * 0.5 + 0.5) * vh));
          nameplates.push({
            id: r.id,
            name: r.name,
            pos: r.position,
            x: Math.round(sx),
            y: Math.round(sy),
            dist: Math.round(dist)
          });
        }
      }
      // Prevent vertical pile-up when AI cars bunch closely in front
      nameplates.sort((a, b) => b.y - a.y);
      for (let i = 0; i < nameplates.length; i++) {
        for (let j = 0; j < i; j++) {
          const dx = Math.abs(nameplates[i].x - nameplates[j].x);
          const dy = Math.abs(nameplates[i].y - nameplates[j].y);
          if (dx < 82 && dy < 24) {
            nameplates[i].y = Math.max(56, nameplates[j].y - 25);
          }
        }
      }
    }

    const minimapDots = this.racers.map((r) => {
      const m = this.circuit.toMinimapXY(r.worldPos);
      return { id: r.id, x: m.x, y: m.y, isPlayer: r.isPlayer, pos: r.position };
    });

    const lapProgress = this.circuit.length > 0
      ? Math.max(0, Math.min(1, ((Math.max(0, p.totalProgress || 0) % this.circuit.length) / this.circuit.length)))
      : 0;

    this.engine.cb.onRaceHud?.({
      speedKmh: Math.round(speedKmh),
      maxSpeedKmh: p.stats.topSpeed,
      gear,
      rpmRatio,
      nitro: p.nitro,
      isNitro: p.isNitro,
      position: p.position,
      totalRacers: this.racers.length,
      lap: p.lap,
      totalLaps: this.totalLaps,
      lapProgress,
      raceTimeMs: this.raceTimeMs,
      nameplates,
      minimapDots,
      top3: sorted.slice(0, 3).map((r) => ({ name: r.name, pos: r.position, isPlayer: r.isPlayer }))
    });
  }
}
