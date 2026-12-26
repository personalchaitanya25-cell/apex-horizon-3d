import { TRACK_LANE_OFFSETS, TRACK_ROAD_HALF, TRACK_FULL_HALF } from './raceTrack.js';

// Module-level scratch vectors so AI ticks generate zero GC allocations per frame
import * as THREE from 'three';
const _tmpP = new THREE.Vector3();
const _tmpT = new THREE.Vector3();
const _tmpR = new THREE.Vector3();

/**
 * Human-like autonomous racing AI controller.
 * - Distinct personalities: 'aggressive', 'balanced', 'beginner'
 * - Smooth spring-damped steering & lane commitment (no instant direction snapping)
 * - Dynamic reaction to player's speed, lateral aggression & position
 * - Occasional realistic driving mistakes (late braking, wide apex exit, hesitation)
 * - Corner speed anticipation, drafting, multi-car overtaking & defensive blocking
 * - Automatic stuck detection & intelligent reverse/unstuck recovery
 */
export function updateAIRacer(ai, allRacers, player, track, difficulty, dt, time, raceActive, playerStyle = null) {
  if (!raceActive) {
    ai.isBraking = false;
    ai.isNitro = false;
    ai.steerInput = 0;
    return;
  }

  // Coast smoothly once finished
  if (ai.finished) {
    ai.speedMs = Math.max(18, ai.speedMs - 12 * dt);
    ai.s += ai.speedMs * dt;
    ai.isNitro = false;
    ai.isBraking = ai.speedMs > 24;
    ai.velD *= Math.max(0, 1 - 6 * dt);
    ai.steerInput *= Math.max(0, 1 - 6 * dt);
    return;
  }

  const personality = ai.profile.personality || 'balanced';
  const isAggro = personality === 'aggressive';
  const isBeginner = personality === 'beginner';

  // Ensure optional state fields exist cleanly
  if (ai.steerInput === undefined) ai.steerInput = 0;
  if (ai.commitTimer === undefined) ai.commitTimer = 0;
  if (ai.mistakeTimer === undefined) ai.mistakeTimer = 0;
  if (ai.mistakeType === undefined) ai.mistakeType = null;
  if (ai.stuckTimer === undefined) ai.stuckTimer = 0;
  if (ai.recoveryTimer === undefined) ai.recoveryTimer = 0;
  if (ai.recoveryGhostTimer === undefined) ai.recoveryGhostTimer = 0;

  // Tick recovery ghost invulnerability
  if (ai.recoveryGhostTimer > 0) ai.recoveryGhostTimer = Math.max(0, ai.recoveryGhostTimer - dt);

  // 0) Intelligent AI Stuck Detection & Auto-Recovery
  if (ai.recoveryTimer > 0) {
    ai.recoveryTimer -= dt;
    // Gently back up and steer toward clearest lane away from barrier
    const safeLaneD = Math.abs(ai.d) > TRACK_ROAD_HALF - 2.2 ? -Math.sign(ai.d) * 2.0 : 0;
    ai.speedMs = Math.max(-7.5, ai.speedMs - 16 * dt);
    ai.s += ai.speedMs * dt;
    const recDir = Math.sign(safeLaneD - ai.d);
    ai.velD += (recDir * 6.5 - ai.velD) * Math.min(1, 6 * dt);
    ai.d = Math.max(-(TRACK_FULL_HALF - 1.5), Math.min(TRACK_FULL_HALF - 1.5, ai.d + ai.velD * dt));
    ai.isBraking = false;
    ai.isNitro = false;
    ai.steerInput = recDir * 0.6;
    if (ai.recoveryTimer <= 0) {
      ai.speedMs = Math.max(10, Math.abs(ai.speedMs));
      ai.targetD = safeLaneD;
      ai.stuckTimer = 0;
      ai.recoveryGhostTimer = 1.25;
    }
    return;
  }

  if (Math.abs(ai.speedMs) < 3.6) {
    ai.stuckTimer += dt;
    if (ai.stuckTimer > 1.8) {
      ai.recoveryTimer = 0.72;
      ai.recoveryGhostTimer = 1.6;
      ai.stuckTimer = 0;
      return;
    }
  } else {
    ai.stuckTimer = Math.max(0, ai.stuckTimer - dt * 1.5);
  }

  // 1) Base pace from driver skill × difficulty × personality × organic rhythm
  const rhythm = Math.sin(time * (isAggro ? 0.56 : 0.36) + ai.seed * 6.28) * 0.032
               + Math.sin(time * 0.19 + ai.seed * 3.14) * 0.02;
  const maxBaseMs = (ai.baseTopSpeedKmh / 3.6) * difficulty.speedFactor * ai.profile.baseSkill * (1 + rhythm);

  // Subtle fair rubber-banding so races stay pack-tight & competitive
  const gapToPlayer = ai.totalProgress - player.totalProgress;
  let rubberBand = 1.0;
  if (difficulty.id !== 'pro') {
    if (gapToPlayer > 115) rubberBand = Math.max(0.87, 1.0 - (gapToPlayer - 115) * 0.0009);
    else if (gapToPlayer < -95) rubberBand = Math.min(1.09, 1.0 + (-gapToPlayer - 95) * 0.0008);
  } else {
    if (gapToPlayer > 165) rubberBand = 0.94;
    else if (gapToPlayer < -115) rubberBand = 1.06;
  }

  // Adapt subtly to player's observed pace & driving aggressiveness
  const playerAggro = playerStyle?.aggression || 0;
  const safetyPadding = isBeginner ? 1.55 : (isAggro ? 0.85 : 1.15);
  const dynamicPadding = safetyPadding + Math.min(0.65, playerAggro * 0.45);

  // 2) Occasional human-like driving mistakes (frame-rate independent!)
  if (ai.mistakeTimer > 0) {
    ai.mistakeTimer -= dt;
    if (ai.mistakeTimer <= 0) ai.mistakeType = null;
  } else {
    const baseMistakeChance = (ai.profile.mistakeRate || 0.1) * (difficulty.id === 'pro' ? 0.35 : difficulty.id === 'hard' ? 0.65 : 1.0);
    // Roll per-second scaled cleanly by dt
    if (Math.random() < baseMistakeChance * 0.22 * dt) {
      ai.mistakeType = Math.random() < 0.45 ? 'wideExit' : (Math.random() < 0.7 ? 'lateBrake' : 'hesitate');
      ai.mistakeTimer = 0.85 + Math.random() * 0.95;
    }
  }

  // 3) Corner curvature lookahead (aggressive brakes later & harder, beginner brakes early)
  const lookAheadM = isBeginner ? 92 : (isAggro ? 68 : 80);
  const upcomingK = track.getUpcomingCurvature(ai.s, lookAheadM);
  const curFrame = track.sampleAt(ai.s + 26, _tmpP, _tmpT, _tmpR);

  let gripMs = 66 + 22 * difficulty.cornerBrakeSkill + (isAggro ? 6 : isBeginner ? -7 : 0);
  if (ai.mistakeType === 'lateBrake') gripMs *= 1.14; // briefly over-commits into corner
  if (ai.mistakeType === 'hesitate') gripMs *= 0.88;  // momentarily cautious throttle

  const cornerSafeMs = upcomingK > 0.0011
    ? Math.max(26, gripMs / (1 + upcomingK * 112))
    : maxBaseMs * 1.18;

  let desiredSpeedMs = Math.min(maxBaseMs * rubberBand, cornerSafeMs);

  // 4) Scan nearby cars ahead, alongside, and behind (drafting & threat awareness)
  let blockerAhead = null;
  let minAheadDist = Infinity;
  let avoidForce = 0;
  let drafting = false;

  ai.commitTimer = Math.max(0, ai.commitTimer - dt);
  ai.decisionTimer -= dt;
  const wantNewDecision = ai.decisionTimer <= 0 && ai.commitTimer <= 0;

  for (const other of allRacers) {
    if (other === ai) continue;
    const ds = other.totalProgress - ai.totalProgress;
    const dd = other.d - ai.d;
    const absD = Math.abs(dd);

    // Slipstream drafting behind a car ahead
    if (ds > 5.0 && ds < 22 && absD < 2.2 && ai.speedMs > 30) {
      drafting = true;
    }

    // Obstacle / slower car directly ahead in our corridor
    const aheadRange = isAggro ? 38 : (isBeginner ? 30 : 34);
    if (ds > 2.2 && ds < aheadRange && absD < 2.45 + dynamicPadding * 0.25) {
      if (ds < minAheadDist) {
        minAheadDist = ds;
        blockerAhead = other;
      }
    }

    // Immediate side-by-side spatial awareness & collision avoidance
    if (Math.abs(ds) < 6.0 && absD < 2.65 + dynamicPadding * 0.35) {
      const pushDir = dd >= 0 ? -1 : 1;
      const weight = other.isPlayer ? (isBeginner ? 1.45 : isAggro ? 0.78 : 1.12) : 0.85;
      avoidForce += pushDir * weight * (1.0 - absD / 3.8);
    }
  }

  if (drafting && !blockerAhead) {
    desiredSpeedMs *= 1.05;
  }

  // 5) Lane selection / Overtaking / Defensive Driving planner
  if (blockerAhead && blockerAhead.speedMs <= ai.speedMs + (isAggro ? 8.5 : 5.5) && ai.commitTimer <= 0.15) {
    let bestLaneD = ai.targetD;
    let bestScore = -999;

    for (const laneD of TRACK_LANE_OFFSETS) {
      let penalty = Math.abs(laneD - ai.d) * (isAggro ? 1.1 : 1.65);
      // Penalize occupied lanes
      for (const other of allRacers) {
        if (other === ai) continue;
        const ds = other.totalProgress - ai.totalProgress;
        if (Math.abs(other.d - laneD) < 2.5 && ds > -7.5 && ds < 44) {
          penalty += (ds > 0 ? 52 : 34);
        }
      }
      // Inside apex preference on bends
      if (Math.abs(curFrame.curvature) > 0.002) {
        const apexSign = Math.sign(curFrame.curvature);
        penalty -= (laneD * apexSign) * 0.55;
      }
      const score = -penalty;
      if (score > bestScore) {
        bestScore = score;
        bestLaneD = laneD;
      }
    }

    ai.targetD = bestLaneD;
    ai.commitTimer = 0.85 + Math.random() * 0.55; // hold chosen lane smoothly!
    ai.decisionTimer = 0.8 + Math.random() * 0.5;

    // Close behind blocker & still shifting lanes -> modulate throttle/brake smoothly
    if (minAheadDist < 12.0 && Math.abs(blockerAhead.d - ai.d) < 2.25) {
      desiredSpeedMs = Math.min(desiredSpeedMs, blockerAhead.speedMs * (isAggro ? 0.96 : 0.88));
    }
  } else if (wantNewDecision) {
    if (Math.abs(curFrame.curvature) > 0.0022) {
      const apexSign = Math.sign(curFrame.curvature);
      // Wide exit mistake drifts gently away from apex
      const apexOffset = ai.mistakeType === 'wideExit'
        ? -apexSign * 2.8
        : apexSign * (TRACK_ROAD_HALF - (isBeginner ? 4.4 : 2.9));
      ai.targetD = apexOffset;
    } else if (
      ai.totalProgress > player.totalProgress &&
      ai.totalProgress - player.totalProgress < 30 &&
      (difficulty.id === 'hard' || difficulty.id === 'pro' || isAggro) &&
      Math.random() < (ai.profile.defenseSkill || 0.5) * 0.65
    ) {
      // Defensive blocking line on straights (fairly stays within road bounds)
      ai.targetD = Math.max(-5.2, Math.min(5.2, player.d + (Math.random() - 0.5) * 0.7));
      ai.commitTimer = 0.9 + Math.random() * 0.6;
    } else {
      ai.targetD = ai.profile.preferredLane + (Math.random() - 0.5) * (isBeginner ? 2.4 : 1.5);
    }
    ai.decisionTimer = 1.0 + Math.random() * 1.1;
  }

  // Apply gentle lateral repulsion if side-by-side (never slams into walls)
  const maxD = TRACK_ROAD_HALF - 1.25;
  const effectiveTargetD = Math.max(-maxD, Math.min(maxD, ai.targetD + avoidForce * 1.8));

  // 6) Smart dt-scaled Nitro usage on straights
  const isStraight = upcomingK < 0.0021;
  const behindPlayer = ai.totalProgress < player.totalProgress - 6;
  const wantsNitro =
    isStraight &&
    ai.nitro > (isAggro ? 28 : 42) &&
    !blockerAhead &&
    ai.mistakeType !== 'hesitate' &&
    (behindPlayer || Math.random() < difficulty.nitroUsage * (isAggro ? 0.55 : 0.25) * dt);

  if (wantsNitro) {
    ai.isNitro = true;
    ai.nitro = Math.max(0, ai.nitro - 25 * dt);
    desiredSpeedMs *= 1.15;
  } else {
    ai.isNitro = false;
    ai.nitro = Math.min(100, ai.nitro + (drafting ? 8.0 : 3.2) * dt);
  }

  // 7) Smooth Longitudinal Acceleration / Braking with torque curve
  if (desiredSpeedMs > ai.speedMs) {
    const frac = ai.speedMs / Math.max(25, maxBaseMs);
    const torque = Math.max(0.32, 1.0 - frac * 0.58);
    const accelRate = (16.5 * torque + (ai.isNitro ? 9.0 : 0)) * ai.accelMult;
    ai.speedMs = Math.min(desiredSpeedMs, ai.speedMs + accelRate * dt);
    ai.isBraking = false;
  } else {
    const diff = ai.speedMs - desiredSpeedMs;
    const brakeRate = Math.min(30, 8 + diff * 1.9);
    ai.speedMs = Math.max(10, ai.speedMs - brakeRate * dt);
    ai.isBraking = diff > 2.8;
  }

  // 8) Spring-damped human steering (smooth wheel angle + realistic lateral velocity)
  const dError = effectiveTargetD - ai.d;
  const rawSteerCmd = Math.max(-1, Math.min(1, dError * 0.42));
  const steerResp = 5.5 + difficulty.reactionSpeed * 2.5;
  ai.steerInput += (rawSteerCmd - ai.steerInput) * Math.min(1, steerResp * dt);

  const latMax = 7.6 + difficulty.reactionSpeed * 2.5 + (isAggro ? 0.9 : isBeginner ? -0.8 : 0);
  const targetVelD = ai.steerInput * latMax;
  ai.velD += (targetVelD - ai.velD) * Math.min(1, 8.2 * dt);
  ai.d = Math.max(-maxD, Math.min(maxD, ai.d + ai.velD * dt));

  // Rotate front wheels visibly according to smooth AI steering
  if (ai.mesh?.frontWheels) {
    for (const fw of ai.mesh.frontWheels) {
      fw.pivot.rotation.y = -ai.steerInput * 0.26;
    }
  }

  // 9) Advance along circuit
  ai.s += ai.speedMs * dt;
}
