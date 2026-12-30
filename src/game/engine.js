import * as THREE from 'three';
import {
  LANE_CENTERS,
  ROAD_HALF,
  SHOULDER_WIDTH,
  ENVIRONMENTS,
  getCarById,
  getPaintById,
  getEffectiveCarStats
} from './data.js';
import { HighwayWorld } from './world.js';
import { buildSportsCar } from './carBuilder.js';
import { buildTrafficVehicle } from './trafficBuilder.js';
import { createCoinTexture, createGlowTexture, createSmokeTexture } from './textures.js';
import { RaceController } from './raceEngine.js';
import { OpenWorldController } from './openWorldEngine.js';
import { PoliceChaseController } from './policeEngine.js';
import { CrashDerbyController } from './derbyEngine.js';
import { DisasterEscapeController } from './disasterEngine.js';
import { MegaRampStuntsController } from './stuntsEngine.js';
import { LightweightSSAOPass } from './ssaoPass.js';

const STATE = {
  MENU: 'menu',
  GARAGE: 'garage',
  PLAYING: 'playing',
  RACE: 'race',
  OPENWORLD: 'openworld',
  POLICE: 'police',
  DERBY: 'derby',
  DISASTER: 'disaster',
  STUNTS: 'stunts',
  PAUSED: 'paused',
  CRASHED: 'crashed',
  GAMEOVER: 'gameover'
};

const ACTIVE_PLAY_STATES = new Set([
  STATE.PLAYING, STATE.RACE, STATE.OPENWORLD,
  STATE.POLICE, STATE.DERBY, STATE.DISASTER, STATE.STUNTS
]);

export class GameEngine {
  constructor(canvas, sound, callbacks) {
    this.canvas = canvas;
    this.sound = sound;
    this.cb = callbacks || {};

    this.state = STATE.MENU;
    this.save = this.cb.getSave ? this.cb.getSave() : null;

    // Renderer tuned for mid-range Android Chrome
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();

    // Camera
    this.camera = new THREE.PerspectiveCamera(64, window.innerWidth / window.innerHeight, 0.2, 420);
    this.cameraMode = 0; // 0 chase, 1 close action, 2 high tactical

    // Lighting rig
    this.lights = {
      hemi: new THREE.HemisphereLight(0xffb585, 0x222638, 1.05),
      dir: new THREE.DirectionalLight(0xffc98f, 2.3),
      fill: new THREE.DirectionalLight(0x5280c9, 0.75)
    };
    this.lights.dir.position.set(28, 30, -24);
    this.lights.dir.castShadow = true;
    this.lights.dir.shadow.mapSize.set(1024, 1024);
    this.lights.dir.shadow.camera.near = 2;
    this.lights.dir.shadow.camera.far = 145;
    const d = 38;
    this.lights.dir.shadow.camera.left = -d;
    this.lights.dir.shadow.camera.right = d;
    this.lights.dir.shadow.camera.top = d;
    this.lights.dir.shadow.camera.bottom = -d;
    this.lights.dir.shadow.bias = -0.00045;
    this.lights.dir.shadow.normalBias = 0.045;
    this.lights.dir.shadow.radius = 2.8;

    this.lights.fill.position.set(-20, 14, 24);
    this.scene.add(this.lights.hemi, this.lights.dir, this.lights.dir.target, this.lights.fill);

    // Lightweight Depth-Aware Screen-Space Ambient Occlusion pass (single scene render!)
    this.ssaoPass = new LightweightSSAOPass(this.renderer);

    // Endless highway world, Circuit Race, Open World & 4 Arcade Action Mode controllers
    this.world = new HighwayWorld(this.scene, this.renderer);
    this.race = new RaceController(this);
    this.openWorld = new OpenWorldController(this);
    this.police = new PoliceChaseController(this);
    this.derby = new CrashDerbyController(this);
    this.disaster = new DisasterEscapeController(this);
    this.stunts = new MegaRampStuntsController(this);
    this.resumeState = STATE.PLAYING;

    // Player car
    this.playerCar = null;
    this.playerCarDef = null;
    this.playerStats = null;
    this.playerX = 0;
    this.playerVelX = 0;
    this.playerYaw = 0;
    this.speedMs = 0; // meters/sec
    this.nitro = 100; // 0..100
    this.isNitroActive = false;
    this.wheelSpin = 0;
    this.garageAngle = 0.65;
    this.garageDrag = false;
    this.garageLastX = 0;

    // Input state
    this.input = {
      left: false,
      right: false,
      accel: false,
      brake: false,
      handbrake: false,
      nitro: false,
      tiltSteer: 0
    };

    // Traffic & coins pools
    this.traffic = [];
    this.coins = [];
    this.spawnTimer = 0;
    this.coinTimer = 0;
    this.coinGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.14, 16);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({
      map: createCoinTexture(),
      color: 0xffd24d,
      emissive: 0xb87200,
      emissiveIntensity: 0.45,
      metalness: 0.85,
      roughness: 0.22
    });
    this.coinHaloTex = createGlowTexture('rgba(255,214,64,0.85)', 'rgba(255,150,0,0)');
    this.coinHaloMat = new THREE.SpriteMaterial({
      map: this.coinHaloTex,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    // Reusable spark/debris particle pool
    this.particles = [];
    const sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.28);
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(
        sparkGeo,
        new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 0.9 })
      );
      m.visible = false;
      this.scene.add(m);
      this.particles.push({ mesh: m, life: 0, maxLife: 0.4, vx: 0, vy: 0, vz: 0 });
    }

    // Reusable billowing drift tire smoke pool (shared texture, zero GC)
    this.smokeParticles = [];
    const smokeTex = createSmokeTexture();
    for (let i = 0; i < 32; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false
      }));
      s.visible = false;
      this.scene.add(s);
      this.smokeParticles.push({ sprite: s, life: 0, maxLife: 0.6, vx: 0, vy: 0, vz: 0, size: 1.0 });
    }

    // Run stats
    this.distanceM = 0;
    this.score = 0;
    this.runCoins = 0;
    this.nearMisses = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.topSpeedKmh = 0;
    this.crashTimer = 0;
    this.crashSpinVel = 0;
    this.shakeAmount = 0;
    this.time = 0;
    this.hudEmitTimer = 0;

    // Speed lines canvas callback data & adaptive mobile DPR state
    this.rafId = null;
    this.lastTs = 0;
    this.maxTargetDpr = 1.5;
    this.adaptiveDpr = 1.5;
    this.fpsAccum = 0;
    this.fpsFrames = 0;

    this.applySettings();
    this.loadPlayerCar(this.save?.selectedCarId || 'veloce');
    this.resize();
    this.setupGaragePointer();

    window.addEventListener('resize', () => this.resize());
    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  setupGaragePointer() {
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.state !== STATE.GARAGE) return;
      this.garageDrag = true;
      this.garageLastX = e.clientX;
    });
    window.addEventListener('pointermove', (e) => {
      if (!this.garageDrag || this.state !== STATE.GARAGE) return;
      const dx = e.clientX - this.garageLastX;
      this.garageLastX = e.clientX;
      this.garageAngle += dx * 0.009;
    });
    window.addEventListener('pointerup', () => {
      this.garageDrag = false;
    });
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  applySettings() {
    const s = this.save?.settings || {};
    const q = s.quality || 'medium';
    const nativeDpr = window.devicePixelRatio || 1;
    this.isPotato = q === 'potato';

    const setShadowBounds = (size, dist, far, radius, bias, normalBias) => {
      const sh = this.lights.dir.shadow;
      sh.camera.left = -dist;
      sh.camera.right = dist;
      sh.camera.top = dist;
      sh.camera.bottom = -dist;
      sh.camera.far = far;
      sh.camera.updateProjectionMatrix();
      sh.radius = radius;
      sh.bias = bias;
      sh.normalBias = normalBias;
      if (sh.mapSize.x !== size) {
        sh.mapSize.set(size, size);
        if (sh.map) {
          sh.map.dispose();
          sh.map = null;
        }
      }
    };

    if (q === 'potato') {
      this.maxTargetDpr = 0.95;
      this.adaptiveDpr = 0.95;
      this.renderer.setPixelRatio(0.95);
      this.renderer.shadowMap.enabled = false;
      this.camera.far = 405;
      this.camera.updateProjectionMatrix();
    } else if (q === 'low') {
      this.maxTargetDpr = Math.min(nativeDpr, 1.25);
      this.adaptiveDpr = this.maxTargetDpr;
      this.renderer.setPixelRatio(this.adaptiveDpr);
      this.renderer.shadowMap.enabled = true;
      this.camera.far = 420;
      this.camera.updateProjectionMatrix();
      setShadowBounds(512, 26, 120, 1.4, -0.0005, 0.05);
    } else if (q === 'high') {
      this.maxTargetDpr = Math.min(nativeDpr, 2.25);
      this.adaptiveDpr = this.maxTargetDpr;
      this.renderer.setPixelRatio(this.adaptiveDpr);
      this.renderer.shadowMap.enabled = true;
      this.camera.far = 480;
      this.camera.updateProjectionMatrix();
      setShadowBounds(2048, 44, 155, 1.8, -0.00035, 0.04);
    } else {
      // MEDIUM (default): crisp direct hardware MSAA canvas render (zero offscreen RT blur!)
      this.maxTargetDpr = Math.min(nativeDpr, 1.75);
      this.adaptiveDpr = this.maxTargetDpr;
      this.renderer.setPixelRatio(this.adaptiveDpr);
      this.renderer.shadowMap.enabled = true;
      this.camera.far = 420;
      this.camera.updateProjectionMatrix();
      setShadowBounds(1024, 34, 140, 1.6, -0.0004, 0.045);
    }
    this.ssaoPass?.setQuality(q);
    this._syncFakeShadowVisibility();

    const envId = s.environment || 'sunset';
    const envCfg = ENVIRONMENTS[envId] || ENVIRONMENTS.sunset;
    this.ssaoPass?.setEnvironment(envId);
    this.world.setQuality?.(q);
    this.race.circuit.setQuality?.(q);
    if (this.openWorld.instancedProps) {
      this.openWorld.instancedProps.update(this.openWorld.px, this.openWorld.pz, q);
    }
    if (this.openWorld.procTerrain) {
      this.openWorld.procTerrain.updateLOD(this.openWorld.px, this.openWorld.pz, q);
    }
    this.world.setEnvironment(envId, this.lights);
    this.race.setEnvironment(envCfg);
    this.openWorld.setEnvironment(envCfg);
    this.playerCar?.setEnvironmentLights?.(envId === 'sunset');
    this.world.setTwoWay(this.save?.mode === 'twoway');
    this.sound.setConfig(s.sfx !== false, s.volume ?? 0.75);
  }

  _syncFakeShadowVisibility() {
    const useFake = !this.renderer.shadowMap.enabled;
    this.scene.traverse((obj) => {
      if (obj.userData?.isFakeShadow) obj.visible = useFake;
    });
  }

  renderFrame() {
    if (this.ssaoPass) {
      this.ssaoPass.render(this.scene, this.camera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  setEnvironment(envId) {
    const envCfg = ENVIRONMENTS[envId] || ENVIRONMENTS.sunset;
    this.ssaoPass?.setEnvironment(envId);
    this.world.setEnvironment(envId, this.lights);
    if (envCfg.dirPos) {
      this.lights.dir.position.set(...envCfg.dirPos);
    }
    this.race.setEnvironment(envCfg);
    this.openWorld.setEnvironment(envCfg);
    this.playerCar?.setEnvironmentLights?.(envId === 'sunset');
  }

  setMode(mode) {
    this.world.setTwoWay(mode === 'twoway');
  }

  loadPlayerCar(carId, previewPaintId = null) {
    if (this.playerCar) {
      this.scene.remove(this.playerCar.root);
    }
    const carDef = getCarById(carId);
    const paintId = previewPaintId || this.save?.paints?.[carId] || carDef.defaultPaint;
    const paintDef = getPaintById(paintId);
    const upgrades = this.save?.upgrades?.[carId] || {};

    this.playerCarDef = carDef;
    this.playerStats = getEffectiveCarStats(carDef, upgrades);
    this.sound?.setCarProfile?.(carId);
    this.playerCar = buildSportsCar(carDef, paintDef);
    this.playerCar.setEnvironmentLights?.((this.save?.settings?.environment || 'sunset') === 'sunset');
    this.playerCar.root.position.set(this.playerX, 0, 0);
    this.scene.add(this.playerCar.root);
  }

  updateCarPaint(paintId) {
    if (!this.playerCar) return;
    this.playerCar.setPaint(getPaintById(paintId));
  }

  refreshCarStats() {
    if (!this.playerCarDef) return;
    const upgrades = this.save?.upgrades?.[this.playerCarDef.id] || {};
    this.playerStats = getEffectiveCarStats(this.playerCarDef, upgrades);
  }

  cleanupAllModes() {
    if (this.race.active) this.race.cleanup();
    if (this.openWorld.active) this.openWorld.cleanup();
    if (this.police.active) this.police.cleanup();
    if (this.derby.active) this.derby.cleanup();
    if (this.disaster.active) this.disaster.cleanup();
    if (this.stunts.active) this.stunts.cleanup();
  }

  resetInputs() {
    this.input.left = false;
    this.input.right = false;
    this.input.accel = false;
    this.input.brake = false;
    this.input.handbrake = false;
    this.input.nitro = false;
  }

  setState(nextState) {
    if (nextState === STATE.PAUSED && ACTIVE_PLAY_STATES.has(this.state)) {
      this.resumeState = this.state;
      this.state = STATE.PAUSED;
      this.sound.setPaused(true);
      return;
    }
    this.state = nextState;
    if (nextState === STATE.MENU || nextState === STATE.GARAGE) {
      this.cleanupAllModes();
      this.clearEntities();
      this.playerX = 0;
      this.playerVelX = 0;
      this.playerYaw = 0;
      this.speedMs = nextState === STATE.MENU ? 24 : 0;
      this.playerCar.root.position.set(0, 0, 0);
      this.playerCar.root.rotation.set(0, 0, 0);
      this.playerCar.chassis.rotation.set(0, 0, 0);
      this.playerCar.setNitro(false, this.time);
      this.playerCar.setBraking(false);
      this.sound.setPaused(true);
    } else if (ACTIVE_PLAY_STATES.has(nextState)) {
      this.sound.setPaused(false);
    }
  }

  resumeActive() {
    this.state = this.resumeState || STATE.PLAYING;
    this.sound.setPaused(false);
  }

  startOpenWorld() {
    this.cleanupAllModes();
    this.clearEntities();
    this.resetInputs();
    this.resumeState = STATE.OPENWORLD;
    this.state = STATE.OPENWORLD;
    this.openWorld.start(this.save);
  }

  startPoliceChase() {
    this.cleanupAllModes();
    this.clearEntities();
    this.resetInputs();
    this.resumeState = STATE.POLICE;
    this.state = STATE.POLICE;
    this.police.start(this.save);
  }

  startCrashDerby() {
    this.cleanupAllModes();
    this.clearEntities();
    this.resetInputs();
    this.resumeState = STATE.DERBY;
    this.state = STATE.DERBY;
    this.derby.start(this.save);
  }

  startDisasterEscape() {
    this.cleanupAllModes();
    this.clearEntities();
    this.resetInputs();
    this.resumeState = STATE.DISASTER;
    this.state = STATE.DISASTER;
    this.disaster.start(this.save);
  }

  startMegaRampStunts() {
    this.cleanupAllModes();
    this.clearEntities();
    this.resetInputs();
    this.resumeState = STATE.STUNTS;
    this.state = STATE.STUNTS;
    this.stunts.start(this.save);
  }

  startRace(raceConfig) {
    this.cleanupAllModes();
    this.clearEntities();
    this.resetInputs();
    this.resumeState = STATE.RACE;
    this.state = STATE.RACE;
    this.camera.far = 900;
    this.camera.updateProjectionMatrix();
    this.race.start(raceConfig, this.save);
  }

  startRun() {
    this.cleanupAllModes();
    this.camera.far = 420;
    this.camera.updateProjectionMatrix();
    this.resumeState = STATE.PLAYING;
    this.clearEntities();
    this.loadPlayerCar(this.save?.selectedCarId || 'veloce');
    this.world.setTwoWay(this.save?.mode === 'twoway');

    this.playerX = LANE_CENTERS[2];
    this.playerVelX = 0;
    this.playerYaw = 0;
    this.playerCar.root.position.set(this.playerX, 0, 0);
    this.playerCar.root.rotation.set(0, 0, 0);
    this.playerCar.chassis.rotation.set(0, 0, 0);

    this.speedMs = 22; // crisp rolling launch (~80 km/h) so action feels immediate
    this.nitro = 100;
    this.isNitroActive = false;
    this.distanceM = 0;
    this.score = 0;
    this.runCoins = 0;
    this.nearMisses = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.topSpeedKmh = 80;
    this.crashTimer = 0;
    this.shakeAmount = 0;
    this.spawnTimer = 0.6;
    this.coinTimer = 1.6;

    // Reset inputs
    this.input.left = false;
    this.input.right = false;
    this.input.accel = false;
    this.input.brake = false;
    this.input.nitro = false;

    this.state = STATE.PLAYING;
    this.sound.unlock();
    this.sound.setPaused(false);
    this.sound.playIgnitionBark?.();

    // Pre-populate a couple distant traffic cars so highway feels alive immediately
    this.spawnTrafficVehicle(LANE_CENTERS[1], -68, 'sedan', false);
    this.spawnTrafficVehicle(LANE_CENTERS[3], -112, 'suv', false);
    this.spawnCoinArc(LANE_CENTERS[2], -52, 5);
  }

  cycleCamera() {
    this.cameraMode = (this.cameraMode + 1) % 3;
    return this.cameraMode;
  }

  clearEntities() {
    for (const t of this.traffic) {
      this.scene.remove(t.mesh.group);
    }
    this.traffic.length = 0;
    for (const c of this.coins) {
      this.scene.remove(c.group);
    }
    this.coins.length = 0;
    for (const p of this.particles) {
      p.life = 0;
      p.mesh.visible = false;
    }
    for (const s of this.smokeParticles) {
      s.life = 0;
      s.sprite.visible = false;
    }
  }

  spawnSmoke(x, y, z, scale = 1.25, opacity = 0.48, colorHex = null) {
    if (this.isPotato && Math.random() < 0.55) return;
    const isDesert = this.save?.settings?.environment === 'desert';
    const tint = colorHex ?? (isDesert ? 0xd8a878 : 0xeef3f8);
    for (const s of this.smokeParticles) {
      if (s.life > 0) continue;
      s.life = 0.42 + Math.random() * 0.30;
      s.maxLife = s.life;
      s.size = scale;
      s.sprite.position.set(x, y, z);
      s.sprite.scale.set(scale * 0.7, scale * 0.7, 1);
      s.sprite.material.color.setHex(tint);
      s.sprite.material.opacity = opacity;
      s.sprite.visible = true;
      s.vx = (Math.random() - 0.5) * 1.4;
      s.vy = 0.9 + Math.random() * 1.1;
      s.vz = (Math.random() - 0.5) * 1.4;
      break;
    }
  }

  spawnSparks(x, y, z, count = 12, colorHex = 0xffcb5c, speed = 11) {
    const cap = this.isPotato ? Math.max(1, Math.floor(count * 0.45)) : count;
    let spawned = 0;
    for (const p of this.particles) {
      if (p.life > 0) continue;
      p.life = 0.25 + Math.random() * 0.35;
      p.maxLife = p.life;
      p.mesh.position.set(x, y, z);
      p.mesh.material.color.setHex(colorHex);
      p.mesh.material.opacity = 1;
      p.mesh.visible = true;
      p.vx = (Math.random() - 0.5) * speed;
      p.vy = 2.0 + Math.random() * speed * 0.7;
      p.vz = (Math.random() - 0.3) * speed;
      spawned++;
      if (spawned >= cap) break;
    }
  }

  updateParticles(dt) {
    for (const p of this.particles) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += (p.vz + this.speedMs * 0.35) * dt;
      if (p.mesh.position.y < 0.08) {
        p.mesh.position.y = 0.08;
        p.vy *= -0.35;
      }
      p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
      p.mesh.rotation.x += 12 * dt;
      p.mesh.rotation.y += 9 * dt;
    }
    for (const s of this.smokeParticles) {
      if (s.life <= 0) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.sprite.visible = false;
        continue;
      }
      const frac = 1 - s.life / s.maxLife;
      s.sprite.position.x += s.vx * dt;
      s.sprite.position.y += s.vy * dt;
      s.sprite.position.z += (s.vz + this.speedMs * 0.25) * dt;
      const sc = s.size * (0.7 + frac * 1.45);
      s.sprite.scale.set(sc, sc, 1);
      s.sprite.material.opacity = Math.max(0, (1 - frac) * 0.44);
    }
  }

  pickTrafficType(difficulty) {
    const r = Math.random();
    if (r < 0.32) return 'sedan';
    if (r < 0.52) return 'hatch';
    if (r < 0.70) return 'suv';
    if (r < 0.84) return 'truck';
    if (r < 0.93 + (difficulty > 0.4 ? 0.02 : 0)) return 'bus';
    return 'barrier';
  }

  spawnTrafficVehicle(laneX, z, type, oncoming = false) {
    const actualType = oncoming && type === 'barrier' ? 'sedan' : type;
    const mesh = buildTrafficVehicle(actualType);
    mesh.group.position.set(laneX, 0, z);
    if (oncoming) {
      mesh.group.rotation.y = Math.PI;
    }
    this.scene.add(mesh.group);

    let speedMs = 0;
    if (actualType === 'barrier') {
      speedMs = 0;
    } else if (actualType === 'bus' || actualType === 'truck') {
      speedMs = (62 + Math.random() * 20) / 3.6;
    } else {
      speedMs = (74 + Math.random() * 34) / 3.6;
    }

    this.traffic.push({
      mesh,
      laneX,
      z,
      type: actualType,
      oncoming,
      speedMs,
      nearMissed: false,
      halfW: mesh.halfW,
      halfL: mesh.halfL
    });
  }

  spawnTrafficWave() {
    const isTwoWay = this.save?.mode === 'twoway';
    const difficulty = Math.min(1, this.distanceM / 4500);
    const spawnZ = -195;

    // Identify lanes that already have a vehicle too close to spawnZ
    const blocked = new Set();
    for (const t of this.traffic) {
      if (t.z < -130 && t.z > -240) {
        const idx = LANE_CENTERS.findIndex((lx) => Math.abs(lx - t.laneX) < 0.5);
        if (idx >= 0) blocked.add(idx);
      }
    }

    const candidates = [0, 1, 2, 3].filter((idx) => !blocked.has(idx));
    if (candidates.length === 0) return;

    // Always leave at least 1 clear lane across the wave
    const maxSpawn = Math.min(candidates.length, Math.random() < 0.25 + difficulty * 0.45 ? 2 : 1);
    const shuffled = candidates.sort(() => Math.random() - 0.5);

    let spawnedCount = 0;
    for (const idx of shuffled) {
      if (spawnedCount >= maxSpawn) break;
      // Avoid blocking all 4 lanes simultaneously
      if (blocked.size + spawnedCount >= 3) break;

      const oncoming = isTwoWay && idx < 2;
      const type = this.pickTrafficType(difficulty);
      const zJitter = spawnZ - Math.random() * 22;
      this.spawnTrafficVehicle(LANE_CENTERS[idx], zJitter, type, oncoming);
      spawnedCount++;
    }
  }

  spawnCoinArc(laneX, startZ, count = 5) {
    for (let i = 0; i < count; i++) {
      const g = new THREE.Group();
      const coinMesh = new THREE.Mesh(this.coinGeo, this.coinMat);
      const halo = new THREE.Sprite(this.coinHaloMat);
      halo.scale.set(1.85, 1.85, 1);
      g.add(coinMesh, halo);
      g.position.set(laneX, 1.05, startZ - i * 4.5);
      this.scene.add(g);
      this.coins.push({ group: g, coinMesh, x: laneX, z: startZ - i * 4.5, collected: false });
    }
  }

  getGearInfo(speedKmh, maxSpeedKmh) {
    if (speedKmh < -1) return { gear: 'R', rpmRatio: Math.min(1, Math.abs(speedKmh) / 40) };
    const ratio = Math.max(0, Math.min(1.25, speedKmh / maxSpeedKmh));
    const gearThresholds = [0, 0.16, 0.34, 0.52, 0.70, 0.86, 1.4];
    let gear = 1;
    let rpmRatio = 0.25;
    for (let i = 0; i < 6; i++) {
      if (ratio >= gearThresholds[i] && ratio < gearThresholds[i + 1]) {
        gear = i + 1;
        const span = gearThresholds[i + 1] - gearThresholds[i];
        rpmRatio = Math.min(1, 0.28 + ((ratio - gearThresholds[i]) / span) * 0.72);
        break;
      }
    }
    return { gear, rpmRatio };
  }

  updatePlaying(dt) {
    const stats = this.playerStats;
    const autoAccel = Boolean(this.save?.settings?.autoAccel);
    const gas = this.input.accel || (autoAccel && !this.input.brake);
    const brake = this.input.brake;
    const steerInput = Math.max(-1, Math.min(1,
      (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0) + this.input.tiltSteer
    ));

    // Nitro logic
    const canNitro = this.input.nitro && this.nitro > 4 && !brake && this.speedMs >= 0;
    this.isNitroActive = canNitro;
    if (canNitro) {
      const drainRate = 28 / stats.nitro;
      this.nitro = Math.max(0, this.nitro - drainRate * dt);
    } else if (this.speedMs * 3.6 > 125) {
      this.nitro = Math.min(100, this.nitro + 3.2 * dt);
    }

    // Acceleration, braking, MANUAL REVERSE, & top speed curve
    const baseMaxMs = stats.topSpeed / 3.6;
    const effectiveMaxMs = canNitro ? baseMaxMs * 1.28 : baseMaxMs;
    const minSpeedMs = autoAccel ? 16 : -10.5; // -38 km/h manual reverse!

    if (canNitro) {
      this.speedMs += (26.0 * stats.accel) * dt;
    } else if (gas) {
      if (this.speedMs < 0) {
        this.speedMs += 26.0 * dt;
      } else {
        const speedFrac = this.speedMs / baseMaxMs;
        const torque = Math.max(0.28, 1.0 - speedFrac * 0.68);
        this.speedMs += (17.5 * stats.accel * torque) * dt;
      }
    } else if (brake) {
      if (this.speedMs > 0.5) {
        this.speedMs -= 32.0 * dt;
      } else if (!autoAccel) {
        // Engage smooth manual reverse!
        this.speedMs -= 14.0 * dt;
      } else {
        this.speedMs = Math.max(0, this.speedMs - 32.0 * dt);
      }
    } else {
      // Natural aerodynamic coasting drag (toward 0 from either direction)
      if (this.speedMs > 0) this.speedMs = Math.max(0, this.speedMs - (3.6 + this.speedMs * 0.08) * dt);
      else if (this.speedMs < 0) this.speedMs = Math.min(0, this.speedMs + 6.5 * dt);
    }

    this.speedMs = Math.max(minSpeedMs, Math.min(effectiveMaxMs, this.speedMs));
    const speedKmh = this.speedMs * 3.6;
    const absKmh = Math.abs(speedKmh);
    const isReversing = this.speedMs < -0.5;
    if (speedKmh > this.topSpeedKmh) this.topSpeedKmh = speedKmh;

    const handbrake = Boolean(this.input.handbrake);
    if (handbrake && this.speedMs > 4) {
      this.speedMs = Math.max(4, this.speedMs - 14.5 * dt);
    }

    // Lateral steering physics (velocity sensitive + handbrake drift boost + reverse flip!)
    const maxLatSpeed = (11.2 + Math.min(4.8, absKmh * 0.015) + (handbrake ? 5.2 : 0)) * stats.handling;
    const steerScale = Math.min(1, 0.35 + absKmh / 90);
    const dirFlip = isReversing ? -0.65 : 1.0;
    const targetVelX = steerInput * maxLatSpeed * steerScale * dirFlip;
    const response = (steerInput !== 0 ? 11.5 * stats.handling : 14.0) * (handbrake ? 0.65 : 1.0);
    this.playerVelX += (targetVelX - this.playerVelX) * Math.min(1, response * dt);
    this.playerX += this.playerVelX * dt;

    // Outer guard rail clamping with smooth slide, sparks & scrape SFX
    const maxBoundX = ROAD_HALF + SHOULDER_WIDTH - this.playerCarDef.width * 0.5 - 0.15;
    if (Math.abs(this.playerX) > maxBoundX) {
      const side = Math.sign(this.playerX);
      this.playerX = side * maxBoundX;
      if (Math.abs(this.playerVelX) > 2.0) {
        this.spawnSparks(this.playerX + side * 0.9, 0.55, 0.6, 5, 0xffd24d, 9);
        this.shakeAmount = Math.max(this.shakeAmount, 0.12);
        this.sound.playWallScrape();
        this.speedMs *= 0.96;
      }
      this.playerVelX = -this.playerVelX * 0.16;
    }

    // Drift factor & rear tire smoke (boosted dramatically by Handbrake!)
    const driftFactor = handbrake && absKmh > 35
      ? Math.max(0.75, Math.min(1, Math.abs(this.playerVelX) / 6.5))
      : ((absKmh > 110 && Math.abs(this.playerVelX) > 5.8)
        ? Math.min(1, (Math.abs(this.playerVelX) - 5.2) / 6.0)
        : 0);
    if (driftFactor > 0.2 && Math.random() < driftFactor * 0.72) {
      this.spawnSmoke(this.playerX - 0.72, 0.22, 1.45, 1.05 + driftFactor * 0.50);
      this.spawnSmoke(this.playerX + 0.72, 0.22, 1.45, 1.05 + driftFactor * 0.50);
    }

    // Visual chassis rotation, body roll, pitch, and wheel spin
    const targetYaw = -this.playerVelX * (0.018 + driftFactor * 0.016);
    this.playerYaw += (targetYaw - this.playerYaw) * Math.min(1, 14 * dt);
    this.playerCar.root.position.set(this.playerX, 0, 0);
    this.playerCar.root.rotation.y = this.playerYaw;

    const targetRoll = -this.playerVelX * 0.013;
    const targetPitch = canNitro ? -0.028 : (brake && this.speedMs > 6 ? 0.032 : (gas ? -0.012 : 0));
    this.playerCar.chassis.rotation.z += (targetRoll - this.playerCar.chassis.rotation.z) * Math.min(1, 12 * dt);
    this.playerCar.chassis.rotation.x += (targetPitch - this.playerCar.chassis.rotation.x) * Math.min(1, 10 * dt);
    this.playerCar.chassis.position.y = Math.sin(this.time * (18 + absKmh * 0.08)) * (absKmh > 140 ? 0.012 : 0.004);

    this.wheelSpin += (this.speedMs / 0.36) * dt;
    const frontSteerAngle = -steerInput * 0.28;
    for (const fw of this.playerCar.frontWheels) fw.pivot.rotation.y = frontSteerAngle;
    for (const w of this.playerCar.allWheels) w.spin.rotation.x = -this.wheelSpin;

    this.playerCar.setBraking(brake && this.speedMs > 2.5);
    this.playerCar.setReversing?.(isReversing);
    this.playerCar.setNitro(canNitro, this.time);

    if (canNitro && Math.random() < 0.65) {
      this.spawnSparks(this.playerX + (Math.random() - 0.5) * 0.9, 0.28, 2.35, 1, 0x00e5ff, 4.5);
      this.shakeAmount = Math.max(this.shakeAmount, 0.065);
    }

    // Distance & score accumulation (only forward progress counts toward score/distance!)
    const moved = this.speedMs * dt;
    if (moved > 0) {
      this.distanceM += moved;
      const modeMult = this.save?.mode === 'twoway' ? 2.0 : 1.0;
      this.score += moved * (0.6 + speedKmh * 0.008) * modeMult;
    }

    // Combo timer decay
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }

    // Advance endless highway
    this.world.update(moved);
    const wu = this.world.roadMat?.userData?.wetUniforms;
    if (wu) {
      wu.uWetCarPos.value.set(this.playerX, 0, 0);
      wu.uWetCarFwd.value.set(0, -1);
      wu.uWetCarBrake.value = this.input.brake ? 1.0 : 0.0;
    }

    // Traffic wave spawning
    const difficulty = Math.min(1, this.distanceM / 4500);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this.spawnTrafficWave();
      const baseInterval = 1.48 - difficulty * 0.62;
      const speedFactor = Math.max(0.68, 1.35 - speedKmh / 240);
      this.spawnTimer = Math.max(0.46, baseInterval * speedFactor * (0.85 + Math.random() * 0.35));
    }

    // Coin ribbon spawning
    this.coinTimer -= dt;
    if (this.coinTimer <= 0) {
      const openLane = LANE_CENTERS[Math.floor(Math.random() * LANE_CENTERS.length)];
      this.spawnCoinArc(openLane, -185, 5);
      this.coinTimer = 3.2 + Math.random() * 2.5;
    }

    // Update traffic, collisions & near-misses
    const pHalfW = this.playerCarDef.width * 0.44;
    const pHalfL = this.playerCarDef.length * 0.43;

    for (let i = this.traffic.length - 1; i >= 0; i--) {
      const t = this.traffic[i];
      const relSpeed = t.oncoming ? (this.speedMs + t.speedMs) : (this.speedMs - t.speedMs);
      t.z += relSpeed * dt;
      t.mesh.group.position.z = t.z;

      // Spin traffic wheels
      for (const wh of t.mesh.wheels) {
        wh.rotation.x -= (t.speedMs / 0.35) * dt;
      }
      // Pulse barrier amber beacon
      if (t.mesh.beacon) {
        const pulse = 0.55 + 0.45 * Math.sin(this.time * 12);
        t.mesh.beacon.material.opacity = pulse;
        t.mesh.beacon.scale.set(1.1 + pulse * 0.35, 1.1 + pulse * 0.35, 1);
      }

      // Collision check (forgiving inset boxes)
      const dx = Math.abs(this.playerX - t.laneX);
      const dz = Math.abs(t.z);
      const hitX = dx < (pHalfW + t.halfW * 0.86);
      const hitZ = dz < (pHalfL + t.halfL * 0.86);

      if (hitX && hitZ) {
        this.triggerCrash(t);
        return;
      }

      // Thrilling Near-Miss detection!
      if (!t.nearMissed && t.z > pHalfL + t.halfL * 0.5 && speedKmh > 95) {
        const nearGap = pHalfW + t.halfW + 1.32;
        if (dx < nearGap) {
          t.nearMissed = true;
          this.nearMisses++;
          this.combo = Math.min(8, this.combo + 1);
          this.comboTimer = 3.8;
          const isOncomingBonus = t.oncoming ? 1.5 : 1.0;
          const bonusPts = Math.round(150 * this.combo * isOncomingBonus);
          const bonusCoins = 10 + this.combo * 3;
          this.score += bonusPts;
          this.runCoins += bonusCoins;
          this.nitro = Math.min(100, this.nitro + 18);
          this.shakeAmount = Math.max(this.shakeAmount, 0.08);
          this.sound.playNearMiss();
          this.cb.onEvent?.({
            type: 'nearMiss',
            label: t.oncoming ? 'CLOSE CALL!' : 'NEAR MISS',
            points: bonusPts,
            combo: this.combo,
            coins: bonusCoins
          });
        }
      }

      // Recycle past behind camera or far ahead
      if (t.z > 28 || t.z < -260) {
        this.scene.remove(t.mesh.group);
        this.traffic.splice(i, 1);
      }
    }

    // Update coins & pickups
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.z += moved;
      c.group.position.z = c.z;
      c.coinMesh.rotation.y += 4.2 * dt;
      c.group.position.y = 1.05 + Math.sin(this.time * 5 + i) * 0.14;

      if (!c.collected && Math.abs(this.playerX - c.x) < 1.85 && Math.abs(c.z) < 2.65) {
        c.collected = true;
        this.runCoins += 15;
        this.score += 40 * this.combo;
        this.nitro = Math.min(100, this.nitro + 3.5);
        this.spawnSparks(c.x, 1.05, 0, 6, 0xffdf59, 6);
        this.sound.playCoin(this.combo);
        this.scene.remove(c.group);
        this.coins.splice(i, 1);
        continue;
      }

      if (c.z > 18) {
        this.scene.remove(c.group);
        this.coins.splice(i, 1);
      }
    }

    // Update engine / nitro / wind / drift screech / reverse whine Web Audio
    const { gear, rpmRatio } = this.getGearInfo(speedKmh, stats.topSpeed);
    const audioDrift = (absKmh > 110 && Math.abs(this.playerVelX) > 5.8)
      ? Math.min(1, (Math.abs(this.playerVelX) - 5.2) / 6.0)
      : 0;
    this.sound.updateDriving(speedKmh, stats.topSpeed, gear, rpmRatio, true, canNitro, brake, steerInput, audioDrift, isReversing);

    // Emit throttled HUD updates (~20 Hz keeps DOM snappy & lightweight on Android)
    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0) {
      this.hudEmitTimer = 0.05;
      this.cb.onHud?.({
        speedKmh: Math.round(speedKmh),
        maxSpeedKmh: stats.topSpeed,
        gear,
        rpmRatio,
        nitro: this.nitro,
        isNitro: canNitro,
        score: Math.floor(this.score),
        distanceM: Math.floor(this.distanceM),
        runCoins: this.runCoins,
        combo: this.combo,
        nearMisses: this.nearMisses
      });
    }
  }

  triggerCrash(trafficObj) {
    this.state = STATE.CRASHED;
    this.crashTimer = 1.45;
    this.shakeAmount = 0.62;
    this.crashSpinVel = (this.playerX >= trafficObj.laneX ? 1 : -1) * 4.8;
    this.playerCar.setNitro(false, this.time);
    this.playerCar.setBraking(true);
    this.sound.playCrash();
    this.sound.updateDriving(0, 260, 1, 0, false, false, false, 0);

    // Dramatic crash spark shower
    this.spawnSparks(this.playerX, 0.85, -1.2, 34, 0xff9f43, 18);
    this.spawnSparks(this.playerX, 0.75, -0.8, 22, 0xff3b5c, 15);
  }

  updateCrashed(dt) {
    this.crashTimer -= dt;
    this.speedMs = Math.max(0, this.speedMs - 26 * dt);
    this.world.update(this.speedMs * dt * 0.45);
    this.playerCar.root.rotation.y += this.crashSpinVel * dt * (this.crashTimer / 1.45);
    this.playerCar.chassis.rotation.z = Math.sin(this.crashTimer * 18) * 0.09;

    if (this.crashTimer <= 0) {
      this.state = STATE.GAMEOVER;
      const distBonus = Math.floor(this.distanceM / 12);
      const totalEarnedCoins = this.runCoins + distBonus;
      this.cb.onGameOver?.({
        score: Math.floor(this.score),
        distanceM: Math.floor(this.distanceM),
        runCoins: this.runCoins,
        distBonus,
        totalCoins: totalEarnedCoins,
        nearMisses: this.nearMisses,
        topSpeedKmh: Math.round(this.topSpeedKmh)
      });
    }
  }

  updateCamera(dt) {
    if (this.state === STATE.MENU) {
      // Hero highway low three-quarter rolling sweep showing sculpted car & city skyline
      const sway = Math.sin(this.time * 0.35) * 2.1;
      this.camera.position.set(2.2 + sway, 1.98, 6.55);
      this.camera.lookAt(0, 0.72, -10);
      this.camera.fov += (50 - this.camera.fov) * Math.min(1, 5 * dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    if (this.state === STATE.GARAGE) {
      if (!this.garageDrag) {
        this.garageAngle += dt * 0.30;
      }
      const isLandscape = window.innerWidth > window.innerHeight;
      const dist = isLandscape ? 6.45 : 7.6;
      const cx = Math.sin(this.garageAngle) * dist;
      const cz = Math.cos(this.garageAngle) * dist;
      const offsetX = isLandscape ? 1.42 : 0;
      const camPos = new THREE.Vector3(cx, isLandscape ? 1.72 : 2.15, cz);
      this.camera.position.lerp(camPos, Math.min(1, 8 * dt));
      const lookRight = new THREE.Vector3(Math.cos(this.garageAngle), 0, -Math.sin(this.garageAngle)).multiplyScalar(offsetX);
      this.camera.lookAt(lookRight.x, isLandscape ? 0.56 : 0.05, lookRight.z);
      this.camera.fov += (44 - this.camera.fov) * Math.min(1, 6 * dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    // Gameplay / Crash cameras (heroic lower supercar scale + rich horizon depth)
    const speedKmh = this.speedMs * 3.6;
    let targetX = this.playerX * 0.86;
    let targetY = 2.18;
    let targetZ = 7.35;
    let lookY = -0.15;
    let lookZ = -18;
    let baseFov = 58;

    if (this.cameraMode === 1) {
      targetX = this.playerX * 0.96;
      targetY = 1.68;
      targetZ = 5.1;
      lookY = 0.08;
      lookZ = -26;
      baseFov = 64;
    } else if (this.cameraMode === 2) {
      targetX = this.playerX * 0.78;
      targetY = 5.2;
      targetZ = 10.6;
      lookY = 0.0;
      lookZ = -16;
      baseFov = 56;
    }

    // Subtle lag + nitro punch-back
    const nitroPull = this.isNitroActive ? 0.95 : 0;
    const shakeX = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    const shakeY = this.shakeAmount > 0 ? (Math.random() - 0.5) * this.shakeAmount : 0;
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 1.8);

    this.camera.position.x += (targetX - this.camera.position.x) * Math.min(1, 10 * dt);
    this.camera.position.y += (targetY - this.camera.position.y) * Math.min(1, 8 * dt);
    this.camera.position.z += ((targetZ + nitroPull) - this.camera.position.z) * Math.min(1, 8 * dt);
    this.camera.position.x += shakeX;
    this.camera.position.y += shakeY;

    this.camera.lookAt(this.playerX * 0.65 + shakeX * 0.4, lookY, lookZ);

    const speedFovBoost = Math.min(16, (speedKmh / 340) * 16);
    const targetFov = baseFov + speedFovBoost + (this.isNitroActive ? 10 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, 6 * dt);
    const bankTarget = Math.max(-0.032, Math.min(0.032, -this.playerVelX * 0.0022));
    this._camBank = (this._camBank || 0) + (bankTarget - (this._camBank || 0)) * Math.min(1, 8 * dt);
    this.camera.rotateZ(this._camBank);
    this.camera.updateProjectionMatrix();
  }

  adaptResolution(rawDt) {
    // Only adjust dynamically when player isn't on a low-end manual lock
    if (this.maxTargetDpr <= 1.0 || rawDt > 0.25) return;
    this.fpsAccum += rawDt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 1.8) {
      const avgFps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      if (avgFps < 36 && this.adaptiveDpr > 1.0) {
        this.adaptiveDpr = Math.max(1.0, +(this.adaptiveDpr - 0.15).toFixed(2));
        this.renderer.setPixelRatio(this.adaptiveDpr);
      } else if (avgFps > 54 && this.adaptiveDpr < this.maxTargetDpr) {
        this.adaptiveDpr = Math.min(this.maxTargetDpr, +(this.adaptiveDpr + 0.15).toFixed(2));
        this.renderer.setPixelRatio(this.adaptiveDpr);
      }
    }
  }

  loop(ts) {
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const rawDt = (ts - this.lastTs) / 1000;
    this.lastTs = ts;
    const dt = Math.min(rawDt, 0.05);
    this.time += dt;
    this.adaptResolution(rawDt);

    if (this.state === STATE.RACE) {
      this.race.update(dt, this.time);
      this.updateParticles(dt);
      this.renderFrame();
      return;
    }

    if (this.state === STATE.OPENWORLD) {
      this.openWorld.update(dt);
      this.updateParticles(dt);
      this.renderFrame();
      return;
    }

    if (this.state === STATE.POLICE) {
      this.police.update(dt);
      this.updateParticles(dt);
      this.renderFrame();
      return;
    }

    if (this.state === STATE.DERBY) {
      this.derby.update(dt);
      this.updateParticles(dt);
      this.renderFrame();
      return;
    }

    if (this.state === STATE.DISASTER) {
      this.disaster.update(dt);
      this.updateParticles(dt);
      this.renderFrame();
      return;
    }

    if (this.state === STATE.STUNTS) {
      this.stunts.update(dt);
      this.updateParticles(dt);
      this.renderFrame();
      return;
    }

    if (this.state === STATE.PAUSED && this.resumeState !== STATE.PLAYING) {
      this.renderFrame();
      return;
    }

    if (this.state === STATE.MENU) {
      this.world.update(24 * dt);
      this.wheelSpin += (24 / 0.36) * dt;
      for (const w of this.playerCar.allWheels) w.spin.rotation.x = -this.wheelSpin;
      this.playerCar.root.position.x = Math.sin(this.time * 0.55) * 1.6;
      this.playerCar.root.rotation.y = -Math.cos(this.time * 0.55) * 0.05;
    } else if (this.state === STATE.GARAGE) {
      this.playerCar.chassis.position.y = Math.sin(this.time * 2.2) * 0.008;
    } else if (this.state === STATE.PLAYING) {
      this.updatePlaying(dt);
    } else if (this.state === STATE.CRASHED) {
      this.updateCrashed(dt);
    }

    this.updateParticles(dt);
    this.updateCamera(dt);

    // Keep shadow directional light anchored to player X/Z
    this.lights.dir.position.set(this.playerX + 28, 30, -24);
    this.lights.dir.target.position.set(this.playerX, 0, -10);
    this.lights.dir.target.updateMatrixWorld();

    this.renderFrame();
  }
}
