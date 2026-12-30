import {
  CARS,
  PAINT_SWATCHES,
  DAILY_REWARDS,
  RACE_DIFFICULTIES,
  RACE_POSITION_REWARDS,
  UPGRADE_MAX_LEVEL,
  getUpgradeCost,
  getEffectiveCarStats,
  getCarById,
  loadSave,
  persistSave,
  getDefaultSave,
  getTodayKey,
  TOUCH_PRESETS,
  cloneTouchItems,
  getDefaultTouchLayout
} from './game/data.js';
import { SoundEngine } from './game/audio.js';
import { GameEngine } from './game/engine.js';
import { ROAD_SEGMENTS, BAY_WATER, PARK_RECT, toWorldMinimap } from './game/openWorldMap.js';

// ================= STATE =================
let save = loadSave();
let garageCarId = save.selectedCarId;
let calloutTimer = null;
let countdownHideTimer = null;
let rotateHintDismissed = false;
let lastRunMode = 'endless'; // 'endless' | 'race' | 'openworld'
let minimapTrackPath = '';
let owMinimapStatic = '';

const sound = new SoundEngine();

// ================= DOM HELPERS =================
const $ = (id) => document.getElementById(id);

const screens = {
  menu: $('screen-menu'),
  garage: $('screen-garage'),
  hud: $('screen-hud')
};

function showScreen(name) {
  Object.entries(screens).forEach(([k, el]) => {
    el.classList.toggle('active', k === name);
  });
  updateRotateHint();
}

function fmtNum(n) {
  return Math.floor(n).toLocaleString('en-US');
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function fmtRaceTime(ms, decimals = 1) {
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  const secStr = secs.toFixed(decimals).padStart(decimals > 0 ? 3 + decimals : 2, '0');
  return `${String(mins).padStart(2, '0')}:${secStr}`;
}

// ================= SPEED LINES SVG =================
function buildSpeedLines() {
  const svg = $('speed-lines');
  const cx = 600;
  const cy = 350;
  let markup = '';
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
    const r1 = 360 + Math.random() * 140;
    const r2 = 680 + Math.random() * 140;
    const x1 = cx + Math.cos(angle) * r1;
    const y1 = cy + Math.sin(angle) * r1 * 0.68;
    const x2 = cx + Math.cos(angle) * r2;
    const y2 = cy + Math.sin(angle) * r2 * 0.68;
    const sw = 1.2 + Math.random() * 2.2;
    const color = i % 3 === 0 ? '#00e5ff' : '#ffffff';
    markup += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${sw.toFixed(1)}" stroke-opacity="0.55" stroke-linecap="round"/>`;
  }
  svg.innerHTML = markup;
}
buildSpeedLines();

// ================= ENGINE =================
const engine = new GameEngine($('game-canvas'), sound, {
  getSave: () => save,
  onHud: updateHud,
  onRaceHud: updateRaceHud,
  onRaceCountdown: handleRaceCountdown,
  onRaceFinish: handleRaceFinish,
  onOpenWorldHud: updateOpenWorldHud,
  onOpenWorldCoin: handleOpenWorldCoin,
  onEvent: handleGameEvent,
  onGameOver: handleGameOver,
  onArcadeEnd: handleArcadeEnd
});

// ================= HUD UPDATE =================
const SPEEDO_CIRCUMFERENCE = 258;
const rpmSegs = Array.from(document.querySelectorAll('#hud-rpm-strip .rpm-seg'));

function renderArcadeRadar(mode, dots, extra = {}) {
  const svg = $('minimap-svg');
  if (!svg) return;
  let markup = '';
  if (mode === 'derby') {
    markup += `<circle cx="50" cy="50" r="42" fill="rgba(20,24,34,0.65)" stroke="rgba(255,255,255,0.28)" stroke-width="2.5"/>`;
    markup += `<circle cx="50" cy="50" r="21" fill="none" stroke="rgba(255,255,255,0.10)" stroke-width="1" stroke-dasharray="3 3"/>`;
    markup += `<circle cx="50" cy="50" r="4.2" fill="#00e5ff" stroke="#fff" stroke-width="1.2"/>`;
  } else {
    // Highway/corridor vertical radar (player near bottom at y=74)
    markup += `<rect x="20" y="6" width="60" height="88" rx="4" fill="rgba(20,26,38,0.68)" stroke="rgba(255,255,255,0.24)" stroke-width="1.6"/>`;
    for (const lx of [35, 50, 65]) {
      markup += `<line x1="${lx}" y1="8" x2="${lx}" y2="92" stroke="rgba(255,255,255,0.14)" stroke-width="1" stroke-dasharray="4 4"/>`;
    }
    if (mode === 'disaster' && typeof extra.wallPct === 'number') {
      const wy = Math.min(93, Math.max(76, 93 - (1 - extra.wallPct / 100) * 16));
      markup += `<rect x="20" y="${wy.toFixed(1)}" width="60" height="${(94 - wy).toFixed(1)}" fill="rgba(255,68,28,0.65)"/>`;
    }
  }
  if (Array.isArray(dots)) {
    for (const d of dots) {
      if (d.kind === 'player') {
        const px = d.x.toFixed(1);
        const py = d.y.toFixed(1);
        markup += `<g transform="translate(${px},${py}) rotate(${(d.rot || 0).toFixed(1)})"><polygon points="0,-5 3.6,3.8 0,1.8 -3.6,3.8" fill="#00e5ff" stroke="#fff" stroke-width="0.9"/></g>`;
      } else if (d.kind === 'bar') {
        markup += `<rect x="${(d.x - (d.w || 10) / 2).toFixed(1)}" y="${(d.y - 1.8).toFixed(1)}" width="${(d.w || 10).toFixed(1)}" height="3.6" rx="1" fill="${d.color}"/>`;
      } else {
        markup += `<circle cx="${d.x.toFixed(1)}" cy="${d.y.toFixed(1)}" r="${(d.r || 2.8).toFixed(1)}" fill="${d.color}" ${d.stroke ? `stroke="${d.stroke}" stroke-width="0.9"` : ''} opacity="${d.op ?? 0.95}"/>`;
      }
    }
  }
  svg.innerHTML = markup;
}

function updateSpeedoAndEffects(data) {
  const absSpeed = Math.abs(data.speedKmh);
  const isRev = data.gear === 'R' || data.speedKmh < -1;
  const rpm = Math.max(0, Math.min(1, data.rpmRatio ?? (absSpeed / Math.max(100, data.maxSpeedKmh))));
  const isRedline = !isRev && rpm > 0.86 && absSpeed > 40;

  $('hud-speed').textContent = absSpeed;
  const gearEl = $('hud-gear');
  gearEl.textContent = isRev ? 'R' : `G${data.gear}`;
  gearEl.classList.toggle('is-reverse', isRev);
  gearEl.classList.toggle('is-redline', isRedline);

  const speedoArc = $('speedo-arc');
  if (speedoArc) {
    const speedPct = Math.min(1, absSpeed / (data.maxSpeedKmh * 1.18));
    speedoArc.style.strokeDashoffset = (SPEEDO_CIRCUMFERENCE * (1 - speedPct)).toFixed(1);
  }

  // Live 12-segment LED RPM shift strip (cyan -> emerald -> amber -> redline)
  const litCount = Math.round(rpm * rpmSegs.length);
  for (let i = 0; i < rpmSegs.length; i++) {
    const el = rpmSegs[i];
    el.classList.toggle('on', i < litCount);
    el.classList.toggle('mid', i >= 4 && i < 7);
    el.classList.toggle('high', i >= 7 && i < 9);
  }
  const rpmTxt = $('hud-rpm-txt');
  if (rpmTxt) rpmTxt.textContent = isRev ? 'REV' : `${(1.2 + rpm * 7.3).toFixed(1)}K`;

  const nitroEl = $('hud-nitro-fill');
  nitroEl.style.width = `${data.nitro.toFixed(1)}%`;
  const nitroPct = $('hud-nitro-pct');
  if (nitroPct) nitroPct.textContent = `${Math.round(data.nitro)}%`;
  const nitroRing = $('ctrl-nitro-ring');
  if (nitroRing) {
    const circ = 191.64;
    const frac = Math.max(0, Math.min(1, data.nitro / 100));
    nitroRing.style.strokeDashoffset = (circ * (1 - frac)).toFixed(2);
  }
  $('ctrl-nitro').classList.toggle('empty', data.nitro < 5);

  const speedOverlay = $('speed-overlay');
  const speedVig = $('speed-vignette');
  if (data.isNitro) {
    speedOverlay.style.opacity = '0.94';
    speedVig.style.opacity = '0.96';
  } else if (absSpeed > 140 && !isRev) {
    const f = Math.min(0.72, (absSpeed - 140) / 160);
    speedOverlay.style.opacity = f.toFixed(2);
    speedVig.style.opacity = (f * 0.52).toFixed(2);
  } else {
    speedOverlay.style.opacity = '0';
    speedVig.style.opacity = '0';
  }
}

function handleArcadeEnd(res) {
  if (!res) return;
  save.coins = (save.coins || 0) + (res.totalCoins || 0);
  persistSave(save);
  const modeNames = {
    police: 'POLICE CHASE',
    derby: 'CRASH DERBY',
    disaster: 'DISASTER ESCAPE',
    stunts: 'MEGA RAMP STUNTS'
  };
  const kicker = $('arc-res-kicker');
  kicker.textContent = modeNames[res.mode] || 'ACTION MODE';
  kicker.classList.toggle('gold', !!res.won);
  $('arc-res-title').textContent = res.title || 'RUN COMPLETE';
  $('arc-res-sub').textContent = res.subtitle || '';
  const grid = $('arc-res-stats');
  grid.innerHTML = (res.stats || []).map((st) =>
    `<div class="stat-cell${st.gold ? ' gold' : ''}"><span>${st.label}</span><strong>${st.value}</strong></div>`
  ).join('');
  $('arcade-meter-wrap').classList.add('hidden');
  $('stunt-air-hint').classList.add('hidden');
  $('modal-arcade-result').classList.remove('hidden');
}

function setArcadeMeter(show, label, pct, colorCss) {
  const wrap = $('arcade-meter-wrap');
  wrap.classList.toggle('hidden', !show);
  if (!show) return;
  $('arcade-meter-label').textContent = label;
  const fill = $('arcade-meter-fill');
  fill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  fill.style.background = colorCss;
}

function updateHud(data) {
  if (data.mode === 'police') {
    const stars = '★'.repeat(data.heat) + '☆'.repeat(Math.max(0, 5 - data.heat));
    $('hud-pol-heat').textContent = stars;
    $('hud-pol-ko').textContent = data.takedowns;
    $('hud-pol-wave').textContent = `${data.waveTimeLeft}s`;
    $('hud-pol-coins').textContent = fmtNum(data.runCoins);
    setArcadeMeter(data.busted > 2, 'BUSTED', data.busted, 'linear-gradient(90deg,#ff3b5c,#ff9500)');
    const comboEl = $('hud-combo');
    if (data.bountyMult > 1) {
      comboEl.textContent = `x${data.bountyMult}`;
      comboEl.classList.remove('hidden');
    } else {
      comboEl.classList.add('hidden');
    }
    if (data.radarDots) renderArcadeRadar('police', data.radarDots);
    updateSpeedoAndEffects(data);
    return;
  }
  if (data.mode === 'derby') {
    $('hud-derby-alive').textContent = `${data.alive}/${data.totalCars}`;
    $('hud-derby-hp').textContent = `${data.hp}%`;
    $('hud-derby-wrecks').textContent = data.wrecks;
    $('hud-derby-coins').textContent = fmtNum(data.runCoins);
    const hpColor = data.hp > 55 ? 'linear-gradient(90deg,#00e676,#00e5ff)' : (data.hp > 28 ? 'linear-gradient(90deg,#ffb300,#ff7b00)' : 'linear-gradient(90deg,#ff2244,#ff7043)');
    setArcadeMeter(true, 'HULL', data.hp, hpColor);
    $('hud-combo').classList.add('hidden');
    if (data.radarDots) renderArcadeRadar('derby', data.radarDots);
    updateSpeedoAndEffects(data);
    return;
  }
  if (data.mode === 'disaster') {
    $('hud-dis-sec').textContent = `${data.sector}/5`;
    $('hud-dis-hp').textContent = data.hasShield ? `🛡 ${data.hp}%` : `${data.hp}%`;
    $('hud-dis-dist').textContent = `${data.distM}m`;
    $('hud-dis-coins').textContent = fmtNum(data.runCoins);
    const wColor = data.wallPct < 35 ? 'linear-gradient(90deg,#ff2244,#ff5a1f)' : 'linear-gradient(90deg,#ff7b00,#ffc233)';
    const meterLbl = data.wallPct < 35 ? 'WALL!' : (data.sectorTag || 'GAP');
    setArcadeMeter(true, meterLbl, data.wallPct, wColor);
    $('hud-combo').classList.add('hidden');
    if (data.radarDots) renderArcadeRadar('disaster', data.radarDots, { wallPct: data.wallPct });
    updateSpeedoAndEffects(data);
    return;
  }
  if (data.mode === 'stunts') {
    $('hud-stunt-score').textContent = fmtNum(data.stuntScore);
    $('hud-stunt-rings').textContent = `${data.ringsHit}/${data.totalRings}`;
    $('hud-stunt-time').textContent = `${data.timeLeft}s`;
    $('hud-stunt-coins').textContent = fmtNum(data.runCoins);
    setArcadeMeter(true, `${data.progressPct}%`, data.progressPct, 'linear-gradient(90deg,#00e5ff,#ffc233)');
    const airHint = $('stunt-air-hint');
    airHint.classList.toggle('hidden', !data.airborne);
    if (data.airborne) {
      const altTxt = typeof data.altM === 'number' ? ` • ALT ${data.altM}m` : '';
      $('stunt-air-pts').textContent = `AIR +${fmtNum(data.unbanked * data.combo)} (x${data.combo})${altTxt}`;
    }
    const comboEl = $('hud-combo');
    if (data.combo > 1) {
      comboEl.textContent = `x${data.combo}`;
      comboEl.classList.remove('hidden');
    } else {
      comboEl.classList.add('hidden');
    }
    updateSpeedoAndEffects(data);
    return;
  }

  $('hud-score').textContent = fmtNum(data.score);
  $('hud-dist').textContent = data.distanceM >= 1000
    ? `${(data.distanceM / 1000).toFixed(2)} km`
    : `${data.distanceM} m`;
  $('hud-coins').textContent = fmtNum(data.runCoins);

  const comboEl = $('hud-combo');
  if (data.combo > 1) {
    comboEl.textContent = `x${data.combo}`;
    comboEl.classList.remove('hidden');
  } else {
    comboEl.classList.add('hidden');
  }
  updateSpeedoAndEffects(data);
}

function ensureMinimapPath() {
  if (minimapTrackPath) return;
  const pts = engine.race.getMinimapPoints();
  minimapTrackPath = pts.map((p, i) =>
    `${i === 0 ? 'M' : 'L'} ${(8 + p.x * 84).toFixed(1)} ${(8 + p.y * 84).toFixed(1)}`
  ).join(' ') + ' Z';
}

function updateRaceHud(data) {
  $('hud-pos').textContent = ordinal(data.position);
  $('hud-pos-total').textContent = `/${data.totalRacers}`;
  $('hud-lap').textContent = `${data.lap}/${data.totalLaps}`;
  $('hud-race-time').textContent = fmtRaceTime(data.raceTimeMs, 1);
  $('hud-combo').classList.add('hidden');

  const lapPct = Math.max(0, Math.min(100, ((data.lap - 1) / Math.max(1, data.totalLaps)) * 100 + (data.lapProgress ?? 0) * (100 / Math.max(1, data.totalLaps))));
  setArcadeMeter(true, `LAP ${data.lap}/${data.totalLaps}`, lapPct, 'linear-gradient(90deg,#00e5ff,#22f59b,#ffc233)');

  updateSpeedoAndEffects(data);

  // Floating AI opponent nameplates
  const npLayer = $('ai-nameplates');
  let html = '';
  for (const np of data.nameplates) {
    html += `<div class="ai-tag" style="left:${np.x}px;top:${np.y}px"><span class="ai-pos">P${np.pos}</span>${np.name}</div>`;
  }
  npLayer.innerHTML = html;

  // Compact SVG circuit minimap
  ensureMinimapPath();
  let dots = '';
  for (const d of data.minimapDots) {
    const cx = (8 + d.x * 84).toFixed(1);
    const cy = (8 + d.y * 84).toFixed(1);
    if (d.isPlayer) {
      dots += `<circle cx="${cx}" cy="${cy}" r="4.8" fill="#00e5ff" stroke="#ffffff" stroke-width="1.4"/>`;
    } else {
      dots += `<circle cx="${cx}" cy="${cy}" r="3.1" fill="#ffb300" opacity="0.9"/>`;
    }
  }
  $('minimap-svg').innerHTML = `<path d="${minimapTrackPath}" fill="none" stroke="rgba(255,255,255,0.28)" stroke-width="4.5" stroke-linejoin="round"/>${dots}`;
}

function ensureOpenWorldMinimap() {
  if (owMinimapStatic) return;
  // Water bay rectangle
  const w0 = toWorldMinimap(BAY_WATER.minX, -195);
  const w1 = toWorldMinimap(BAY_WATER.maxX, 195);
  // Central park rectangle
  const p0 = toWorldMinimap(PARK_RECT.minX, PARK_RECT.minZ);
  const p1 = toWorldMinimap(PARK_RECT.maxX, PARK_RECT.maxZ);
  let markup = `<rect x="${w0.x.toFixed(1)}" y="${w0.y.toFixed(1)}" width="${(w1.x - w0.x).toFixed(1)}" height="${(w1.y - w0.y).toFixed(1)}" fill="rgba(16,138,184,0.45)"/>`;
  markup += `<rect x="${p0.x.toFixed(1)}" y="${p0.y.toFixed(1)}" width="${(p1.x - p0.x).toFixed(1)}" height="${(p1.y - p0.y).toFixed(1)}" rx="2" fill="rgba(38,130,78,0.55)"/>`;
  for (const seg of ROAD_SEGMENTS) {
    const a = toWorldMinimap(seg.x1, seg.z1);
    const b = toWorldMinimap(seg.x2, seg.z2);
    const stroke = seg.kind === 'bridge' ? '#c8d6e5' : (seg.kind === 'highway' ? 'rgba(255,255,255,0.48)' : 'rgba(255,255,255,0.34)');
    const sw = seg.kind === 'highway' ? 3.8 : 3.0;
    markup += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round"/>`;
  }
  owMinimapStatic = markup;
}

function updateOpenWorldHud(data) {
  $('hud-ow-zone').textContent = data.zone;
  $('hud-ow-coins').textContent = fmtNum(data.coins);
  const mPill = $('hud-ow-mission');
  const mBtn = $('btn-ow-sprint');
  if (data.missionActive) {
    mPill.classList.remove('hidden');
    $('hud-ow-m-lbl').textContent = `CP ${data.missionIdx}/${data.missionTotal}`;
    $('hud-ow-m-val').textContent = fmtRaceTime(data.missionTimeMs, 1);
    mBtn.textContent = 'STOP';
    mBtn.classList.add('active');
  } else {
    mPill.classList.add('hidden');
    mBtn.textContent = 'SPRINT';
    mBtn.classList.remove('active');
  }
  updateSpeedoAndEffects(data);

  ensureOpenWorldMinimap();
  let dots = '';
  if (Array.isArray(data.trapDots)) {
    for (const tp of data.trapDots) {
      dots += `<polygon points="${tp.x.toFixed(1)},${(tp.y - 3.2).toFixed(1)} ${(tp.x + 2.8).toFixed(1)},${tp.y.toFixed(1)} ${tp.x.toFixed(1)},${(tp.y + 3.2).toFixed(1)} ${(tp.x - 2.8).toFixed(1)},${tp.y.toFixed(1)}" fill="#ffca28" stroke="#0b0f18" stroke-width="0.7"/>`;
    }
  }
  for (const td of data.trafficDots) {
    dots += `<circle cx="${td.x.toFixed(1)}" cy="${td.y.toFixed(1)}" r="1.7" fill="#ffb300" opacity="0.82"/>`;
  }
  // Glowing checkpoint beacon marker
  const cpColor = data.checkpointDot.active ? '#10d884' : '#00e5ff';
  dots += `<circle cx="${data.checkpointDot.x.toFixed(1)}" cy="${data.checkpointDot.y.toFixed(1)}" r="3.4" fill="none" stroke="${cpColor}" stroke-width="1.6"/>`;
  // Directional player arrow
  const px = data.playerDot.x.toFixed(1);
  const py = data.playerDot.y.toFixed(1);
  dots += `<g transform="translate(${px},${py}) rotate(${data.playerDot.headingDeg.toFixed(1)})"><polygon points="0,-5 3.6,4 0,2 -3.6,4" fill="#00e5ff" stroke="#fff" stroke-width="0.9"/></g>`;
  $('minimap-svg').innerHTML = owMinimapStatic + dots;
}

function handleOpenWorldCoin(amount) {
  save.coins += amount;
  persistSave(save);
  $('menu-coins').textContent = fmtNum(save.coins);
}

function handleRaceCountdown({ text, phase }) {
  const el = $('race-countdown');
  el.textContent = text;
  el.classList.toggle('go', phase === 'go');
  el.classList.remove('hidden');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(countdownHideTimer);
  if (phase === 'go') {
    countdownHideTimer = setTimeout(() => el.classList.add('hidden'), 750);
  }
}

function handleRaceFinish(res) {
  save.coins += res.coinsEarned;
  save.racesCompleted = (save.racesCompleted || 0) + 1;
  if (res.position === 1) save.raceWins = (save.raceWins || 0) + 1;
  persistSave(save);

  $('ai-nameplates').innerHTML = '';
  $('race-countdown').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';

  $('lb-kicker').textContent = `${res.laps}-LAP RACE • ${res.difficultyLabel}`;
  $('lb-title').textContent = res.position === 1 ? '1ST PLACE VICTORY!' : `FINISHED ${ordinal(res.position).toUpperCase()}`;
  $('lb-total-time').textContent = fmtRaceTime(res.raceTimeMs, 2);
  $('lb-best-lap').textContent = fmtRaceTime(res.bestLapMs, 2);
  $('lb-coins').textContent = `+${fmtNum(res.coinsEarned)}`;

  const tbl = $('lb-table');
  tbl.innerHTML = res.standings.map((r) => {
    const gap = r.position === 1 ? fmtRaceTime(r.finishTimeMs, 2) : `+${(r.gapMs / 1000).toFixed(2)}s`;
    return `
      <div class="lb-row ${r.isPlayer ? 'is-player' : ''}">
        <span class="lb-pos">${ordinal(r.position)}</span>
        <span class="lb-name">${r.name} <small>${r.tag}</small></span>
        <span class="lb-car">${r.carName}</span>
        <span class="lb-time">${gap}</span>
      </div>
    `;
  }).join('');

  $('modal-leaderboard').classList.remove('hidden');
  refreshMenuMeta();
}

function handleGameEvent(evt) {
  if (!evt || !evt.label) return;
  const el = $('hud-callout');
  $('hud-callout-text').textContent = evt.label;
  $('hud-callout-pts').textContent = evt.points ? `+${evt.points}` : (evt.coins ? `+${evt.coins}c` : '');
  el.classList.remove('hidden');
  el.style.animation = 'none';
  void el.offsetWidth;
  el.style.animation = '';
  clearTimeout(calloutTimer);
  calloutTimer = setTimeout(() => el.classList.add('hidden'), 1200);
}

function handleGameOver(stats) {
  const prevBest = save.bestScore || 0;
  const isNewBest = stats.score > prevBest;
  if (isNewBest) save.bestScore = stats.score;
  if (stats.distanceM > (save.bestDistance || 0)) save.bestDistance = stats.distanceM;
  save.coins += stats.totalCoins;
  save.totalRuns = (save.totalRuns || 0) + 1;
  save.totalNearMisses = (save.totalNearMisses || 0) + stats.nearMisses;
  persistSave(save);

  $('go-new-best').classList.toggle('hidden', !isNewBest);
  $('go-score').textContent = fmtNum(stats.score);
  $('go-dist').textContent = `${(stats.distanceM / 1000).toFixed(2)} km`;
  $('go-speed').textContent = `${stats.topSpeedKmh} km/h`;
  $('go-misses').textContent = stats.nearMisses;
  $('go-coins-run').textContent = `+${fmtNum(stats.runCoins)}`;
  $('go-coins-dist').textContent = `+${fmtNum(stats.distBonus)}`;
  $('go-coins-total').textContent = `+${fmtNum(stats.totalCoins)}`;

  $('speed-overlay').style.opacity = '0';
  $('modal-gameover').classList.remove('hidden');
  refreshMenuMeta();
}

// ================= MENU & META =================
function isDailyAvailable() {
  return save.daily.lastClaimDay !== getTodayKey();
}

const MODE_LABELS = {
  oneway: 'ONE-WAY',
  twoway: 'TWO-WAY',
  race: 'RACE AI',
  openworld: 'OPEN WORLD',
  police: 'POLICE',
  derby: 'DERBY',
  disaster: 'DISASTER',
  stunts: 'STUNTS'
};

const ENV_SVGS = {
  sunset: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v3M5.6 5.6l2.1 2.1M18.4 5.6l-2.1 2.1M3 16h18M7 16a5 5 0 0 1 10 0"></path></svg>',
  day: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path></svg>',
  desert: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 18c4-5 7-5 11 0 3-4 6-4 9 0"></path><circle cx="17" cy="7" r="2.5"></circle></svg>',
  snow: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"></path></svg>'
};

function refreshMenuMeta() {
  const car = getCarById(save.selectedCarId);
  const stats = getEffectiveCarStats(car, save.upgrades[car.id]);
  $('menu-coins').textContent = fmtNum(save.coins);
  $('garage-coins').textContent = fmtNum(save.coins);
  $('menu-best-score').textContent = fmtNum(save.bestScore || 0);
  if ($('menu-car-name')) $('menu-car-name').textContent = car.name.toUpperCase();
  $('menu-car-tag').textContent = car.classLabel;
  if ($('menu-stat-spd')) $('menu-stat-spd').style.width = `${stats.ratings.speed}%`;
  if ($('menu-stat-acc')) $('menu-stat-acc').style.width = `${stats.ratings.accel}%`;
  if ($('menu-stat-hnd')) $('menu-stat-hnd').style.width = `${stats.ratings.handling}%`;
  $('reward-badge').classList.toggle('hidden', !isDailyAvailable());

  const envId = save.settings.environment || 'sunset';
  const envLabels = { sunset: 'SUNSET', day: 'DAY', desert: 'DESERT', snow: 'SNOW' };
  $('env-icon').innerHTML = ENV_SVGS[envId] || ENV_SVGS.sunset;
  $('env-label').textContent = envLabels[envId] || 'SUNSET';

  if ($('mode-active-label')) {
    $('mode-active-label').textContent = MODE_LABELS[save.mode] || 'ONE-WAY';
  }
  if ($('btn-play-label')) {
    $('btn-play-label').textContent = save.mode === 'openworld' ? 'DRIVE' : 'RACE';
  }

  for (const m of Object.keys(MODE_LABELS)) {
    const el = $(`btn-mode-${m}`);
    if (el) el.classList.toggle('active', save.mode === m);
  }
}

function updateRotateHint() {
  const isPortrait = window.innerHeight > window.innerWidth;
  const isMobileLike = window.innerWidth < 820;
  const show = isPortrait && isMobileLike && screens.menu.classList.contains('active') && !rotateHintDismissed;
  $('rotate-hint').classList.toggle('hidden', !show);
}

window.addEventListener('resize', updateRotateHint);
$('btn-dismiss-rotate').addEventListener('click', () => {
  rotateHintDismissed = true;
  updateRotateHint();
});

// ================= GARAGE =================
function renderGarage() {
  const car = getCarById(garageCarId);
  const owned = save.unlockedCars.includes(car.id);
  const equipped = save.selectedCarId === car.id;
  const upgrades = save.upgrades[car.id] || {};
  const stats = getEffectiveCarStats(car, upgrades);
  const paintId = save.paints[car.id] || car.defaultPaint;

  $('garage-coins').textContent = fmtNum(save.coins);
  $('garage-car-class').textContent = car.classLabel;
  $('garage-car-name').textContent = car.name;
  $('garage-car-desc').textContent = car.desc;

  const badge = $('garage-owned-badge');
  if (equipped) {
    badge.textContent = 'EQUIPPED';
    badge.classList.remove('locked');
  } else if (owned) {
    badge.textContent = 'OWNED';
    badge.classList.remove('locked');
  } else {
    badge.textContent = `LOCKED`;
    badge.classList.add('locked');
  }

  // Stats + real upgrade buttons
  const statDefs = [
    { key: 'speed',    label: 'TOP SPEED',    value: `${stats.topSpeed} KM/H`, pct: stats.ratings.speed },
    { key: 'accel',    label: 'ACCELERATION', value: `${stats.ratings.accel}`,  pct: stats.ratings.accel },
    { key: 'handling', label: 'HANDLING',     value: `${stats.ratings.handling}`, pct: stats.ratings.handling },
    { key: 'nitro',    label: 'NITRO POWER',  value: `${stats.ratings.nitro}`,  pct: stats.ratings.nitro }
  ];

  const statsList = $('garage-stats-list');
  statsList.innerHTML = '';
  for (const s of statDefs) {
    const lvl = upgrades[s.key] || 0;
    const cost = getUpgradeCost(s.key, lvl);
    const isMax = lvl >= UPGRADE_MAX_LEVEL;
    const canAfford = owned && !isMax && save.coins >= cost;

    const row = document.createElement('div');
    row.className = 'stat-row';
    row.innerHTML = `
      <div class="stat-meta"><span>${s.label} <small>L${lvl}/${UPGRADE_MAX_LEVEL}</small></span><strong>${s.value}</strong></div>
      <button class="upg-btn" ${canAfford ? '' : 'disabled'}>${isMax ? 'MAX' : `+ ${fmtNum(cost)}`}</button>
      <div class="stat-bar"><div class="stat-fill" style="width:${s.pct}%"></div></div>
    `;
    const btn = row.querySelector('.upg-btn');
    btn.addEventListener('click', () => {
      sound.unlock();
      if (!owned || isMax || save.coins < cost) return;
      save.coins -= cost;
      if (!save.upgrades[car.id]) save.upgrades[car.id] = {};
      save.upgrades[car.id][s.key] = lvl + 1;
      persistSave(save);
      sound.playCoin(lvl + 2);
      if (car.id === save.selectedCarId) engine.refreshCarStats();
      renderGarage();
      refreshMenuMeta();
    });
    statsList.appendChild(row);
  }

  // Paint swatches
  const swatchWrap = $('garage-paint-swatches');
  swatchWrap.innerHTML = '';
  for (const sw of PAINT_SWATCHES) {
    const b = document.createElement('button');
    b.className = `swatch-btn ${paintId === sw.id ? 'active' : ''}`;
    b.style.background = sw.css;
    b.title = sw.name;
    b.setAttribute('aria-label', sw.name);
    b.addEventListener('click', () => {
      sound.unlock();
      sound.playUiTap();
      save.paints[car.id] = sw.id;
      persistSave(save);
      engine.updateCarPaint(sw.id);
      renderGarage();
    });
    swatchWrap.appendChild(b);
  }

  // Main action button
  const actionBtn = $('btn-garage-action');
  if (!owned) {
    actionBtn.textContent = `BUY FOR ${fmtNum(car.price)} COINS`;
    actionBtn.disabled = save.coins < car.price;
  } else if (equipped) {
    actionBtn.textContent = 'RACE WITH THIS CAR';
    actionBtn.disabled = false;
  } else {
    actionBtn.textContent = 'EQUIP & SELECT';
    actionBtn.disabled = false;
  }

  // Car selector strip
  const strip = $('garage-car-strip');
  strip.innerHTML = '';
  for (const c of CARS) {
    const isOwned = save.unlockedCars.includes(c.id);
    const isEq = save.selectedCarId === c.id;
    const card = document.createElement('button');
    card.className = `car-card-mini ${c.id === garageCarId ? 'active' : ''}`;
    card.innerHTML = `
      <div class="mini-name">${c.name}</div>
      <div class="mini-sub ${isEq ? 'equipped' : (!isOwned ? 'price' : '')}">
        ${isEq ? 'EQUIPPED' : isOwned ? c.classLabel : `<span class="coin-dot" style="width:9px;height:9px"></span> ${fmtNum(c.price)}`}
      </div>
    `;
    card.addEventListener('click', () => {
      sound.unlock();
      sound.playUiTap();
      garageCarId = c.id;
      engine.loadPlayerCar(c.id, save.paints[c.id] || c.defaultPaint);
      renderGarage();
    });
    strip.appendChild(card);
  }
}

$('btn-garage-action').addEventListener('click', () => {
  sound.unlock();
  const car = getCarById(garageCarId);
  const owned = save.unlockedCars.includes(car.id);
  if (!owned) {
    if (save.coins < car.price) return;
    save.coins -= car.price;
    save.unlockedCars.push(car.id);
    save.selectedCarId = car.id;
    persistSave(save);
    sound.playCoin(6);
    renderGarage();
    refreshMenuMeta();
    return;
  }
  if (save.selectedCarId !== car.id) {
    save.selectedCarId = car.id;
    persistSave(save);
    sound.playUiTap();
    renderGarage();
    refreshMenuMeta();
    return;
  }
  startGame();
});

// ================= DAILY REWARDS =================
function renderRewards() {
  const grid = $('rewards-grid');
  grid.innerHTML = '';
  const available = isDailyAvailable();
  const streakIdx = save.daily.streak % DAILY_REWARDS.length;

  DAILY_REWARDS.forEach((amount, idx) => {
    const claimed = idx < streakIdx || (idx === streakIdx && !available);
    const today = idx === streakIdx && available;
    const cell = document.createElement('div');
    cell.className = `rew-day ${claimed ? 'claimed' : ''} ${today ? 'today' : ''}`;
    cell.innerHTML = `<span>DAY ${idx + 1}</span><strong>+${amount}</strong>`;
    grid.appendChild(cell);
  });

  const btn = $('btn-claim-daily');
  if (available) {
    btn.disabled = false;
    btn.textContent = `CLAIM +${DAILY_REWARDS[streakIdx]} COINS`;
  } else {
    btn.disabled = true;
    btn.textContent = 'CLAIMED TODAY — COME BACK TOMORROW';
  }
}

$('btn-claim-daily').addEventListener('click', () => {
  if (!isDailyAvailable()) return;
  sound.unlock();
  const streakIdx = save.daily.streak % DAILY_REWARDS.length;
  const reward = DAILY_REWARDS[streakIdx];
  save.coins += reward;
  save.daily.streak = streakIdx + 1;
  save.daily.lastClaimDay = getTodayKey();
  persistSave(save);
  sound.playCoin(7);
  renderRewards();
  refreshMenuMeta();
});

// ================= SETTINGS =================
function syncSettingsUI() {
  const s = save.settings;
  document.querySelectorAll('#set-env button').forEach((b) => {
    b.classList.toggle('active', b.dataset.val === s.environment);
  });
  document.querySelectorAll('#set-quality button').forEach((b) => {
    b.classList.toggle('active', b.dataset.val === s.quality);
  });
  document.querySelectorAll('#set-controls button').forEach((b) => {
    b.classList.toggle('active', b.dataset.val === s.controls);
  });
  $('set-auto-accel').checked = Boolean(s.autoAccel);
  $('set-sfx').checked = s.sfx !== false;
  $('set-volume').value = s.volume ?? 0.75;
}

document.querySelectorAll('#set-env button').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.settings.environment = btn.dataset.val;
    persistSave(save);
    engine.setEnvironment(save.settings.environment);
    syncSettingsUI();
    refreshMenuMeta();
  });
});

document.querySelectorAll('#set-quality button').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.settings.quality = btn.dataset.val;
    persistSave(save);
    engine.applySettings();
    syncSettingsUI();
  });
});

document.querySelectorAll('#set-controls button').forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.settings.controls = btn.dataset.val;
    persistSave(save);
    if (save.settings.controls === 'tilt') requestTiltPermission();
    syncSettingsUI();
    applyControlsVisibility();
  });
});

$('set-auto-accel').addEventListener('change', (e) => {
  save.settings.autoAccel = e.target.checked;
  persistSave(save);
});

$('set-sfx').addEventListener('change', (e) => {
  save.settings.sfx = e.target.checked;
  persistSave(save);
  sound.setConfig(save.settings.sfx, save.settings.volume);
});

$('set-volume').addEventListener('input', (e) => {
  save.settings.volume = parseFloat(e.target.value);
  persistSave(save);
  sound.setConfig(save.settings.sfx, save.settings.volume);
});

$('btn-reset-save').addEventListener('click', () => {
  if (!confirm('Reset all coins, unlocked cars, upgrades, and high scores?')) return;
  save = getDefaultSave();
  persistSave(save);
  garageCarId = save.selectedCarId;
  engine.save = save;
  engine.applySettings();
  engine.loadPlayerCar(save.selectedCarId);
  syncSettingsUI();
  refreshMenuMeta();
  renderGarage();
});

// ================= TILT STEERING =================
let tiltListenerAttached = false;
function requestTiltPermission() {
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    DeviceOrientationEvent.requestPermission().then((res) => {
      if (res === 'granted') attachTiltListener();
    }).catch(() => {});
  } else {
    attachTiltListener();
  }
}

function attachTiltListener() {
  if (tiltListenerAttached) return;
  tiltListenerAttached = true;
  window.addEventListener('deviceorientation', (e) => {
    const activeDrive = engine.state === 'playing' || engine.state === 'race' || engine.state === 'openworld' ||
      engine.state === 'police' || engine.state === 'derby' || engine.state === 'disaster' || engine.state === 'stunts';
    if (save.settings.controls !== 'tilt' || !activeDrive) {
      engine.input.tiltSteer = 0;
      return;
    }
    const isLandscape = window.innerWidth > window.innerHeight;
    const rawTilt = isLandscape ? (e.beta || 0) : (e.gamma || 0);
    // Deadzone 2.5 deg, full lock at 22 deg
    const abs = Math.abs(rawTilt);
    if (abs < 2.5) {
      engine.input.tiltSteer = 0;
    } else {
      const sign = Math.sign(rawTilt);
      engine.input.tiltSteer = Math.max(-1, Math.min(1, sign * (abs - 2.5) / 19.5));
    }
  });
}

function applyControlsVisibility() {
  const isTilt = save.settings.controls === 'tilt';
  document.querySelector('.touch-left').style.opacity = isTilt ? '0.32' : '';
}

// ================= MULTI-TOUCH CONTROLS & LAYOUT CUSTOMIZER =================
const touchControlsEl = $('touch-controls');
const editorEl = $('controls-editor');
const ctrlSlots = Array.from(document.querySelectorAll('.ctrl-slot'));
const STYLE_ORDER = ['glass', 'outline', 'solid'];
const SLOT_LABELS = { steer: 'STEER', gas: 'GAS', brake: 'BRAKE', nitro: 'NITRO', hb: 'HB DRIFT' };

let isEditingControls = false;
let editorSource = null; // 'pause' | 'settings'
let editorDraft = null;
let selectedSlotId = null; // null => ALL controls

function deepCloneLayout(src) {
  const base = src || getDefaultTouchLayout();
  const items = {};
  for (const k of ['steer', 'gas', 'brake', 'nitro', 'hb']) {
    const it = base.items?.[k] || TOUCH_PRESETS.default.items[k];
    items[k] = {
      x: Number.isFinite(it.x) ? it.x : TOUCH_PRESETS.default.items[k].x,
      y: Number.isFinite(it.y) ? it.y : TOUCH_PRESETS.default.items[k].y,
      scale: Number.isFinite(it.scale) ? it.scale : 1.0,
      opacity: Number.isFinite(it.opacity) ? it.opacity : null
    };
  }
  return {
    preset: base.preset || 'default',
    style: STYLE_ORDER.includes(base.style) ? base.style : 'glass',
    globalOpacity: Number.isFinite(base.globalOpacity) ? base.globalOpacity : 0.82,
    globalScale: Number.isFinite(base.globalScale) ? base.globalScale : 1.0,
    items
  };
}

function clampSlotPct(xPct, yPct, slotEl) {
  const vw = Math.max(320, window.innerWidth || 920);
  const vh = Math.max(320, window.innerHeight || 460);
  const rect = slotEl ? slotEl.getBoundingClientRect() : null;
  const hw = rect && rect.width > 10 ? Math.min(vw * 0.25, rect.width * 0.5 + 8) : 44;
  const hh = rect && rect.height > 10 ? Math.min(vh * 0.25, rect.height * 0.5 + 8) : 40;
  const minX = (hw / vw) * 100;
  const maxX = 100 - minX;
  const minY = Math.max(12, (hh / vh) * 100);
  const maxY = 100 - Math.max(4, (hh / vh) * 100);
  return {
    x: Math.max(minX, Math.min(maxX, xPct)),
    y: Math.max(minY, Math.min(maxY, yPct))
  };
}

function applyTouchLayout(layout = save.settings.touchLayout) {
  const l = layout || getDefaultTouchLayout();
  if (!touchControlsEl) return;
  touchControlsEl.dataset.ctrlStyle = l.style || 'glass';

  for (const el of ctrlSlots) {
    const id = el.dataset.ctrlId;
    const item = l.items?.[id] || TOUCH_PRESETS.default.items[id];
    if (!item) continue;
    const scale = Math.max(0.65, Math.min(1.5, (item.scale ?? 1.0) * (l.globalScale ?? 1.0)));
    const op = Math.max(0.20, Math.min(1.0, item.opacity ?? l.globalOpacity ?? 0.82));
    el.style.setProperty('--slot-scale', scale.toFixed(3));
    el.style.setProperty('--slot-opacity', op.toFixed(2));
    el.style.setProperty('--slot-x', `${item.x.toFixed(2)}%`);
    el.style.setProperty('--slot-y', `${item.y.toFixed(2)}%`);
    // Clamp after scale is applied if viewport dimensions are visible
    if (el.offsetWidth > 0) {
      const clamped = clampSlotPct(item.x, item.y, el);
      el.style.setProperty('--slot-x', `${clamped.x.toFixed(2)}%`);
      el.style.setProperty('--slot-y', `${clamped.y.toFixed(2)}%`);
    }
    el.classList.toggle('is-selected', isEditingControls && selectedSlotId === id);
  }
}

function syncEditorToolbar() {
  if (!editorDraft) return;
  const targetChip = $('editor-target-chip');
  targetChip.textContent = selectedSlotId ? `${SLOT_LABELS[selectedSlotId] || selectedSlotId}` : 'ALL';
  $('editor-style-btn').textContent = `STYLE: ${(editorDraft.style || 'glass').toUpperCase()}`;

  document.querySelectorAll('#editor-presets button').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === editorDraft.preset);
  });

  const opInput = $('editor-opacity');
  const scInput = $('editor-scale');
  if (selectedSlotId && editorDraft.items[selectedSlotId]) {
    const it = editorDraft.items[selectedSlotId];
    const opPct = Math.round((it.opacity ?? editorDraft.globalOpacity) * 100);
    const scPct = Math.round((it.scale ?? 1.0) * 100);
    opInput.value = opPct;
    $('editor-opacity-val').textContent = `${opPct}%`;
    scInput.value = scPct;
    $('editor-scale-val').textContent = `${scPct}%`;
  } else {
    const opPct = Math.round((editorDraft.globalOpacity ?? 0.82) * 100);
    const scPct = Math.round((editorDraft.globalScale ?? 1.0) * 100);
    opInput.value = opPct;
    $('editor-opacity-val').textContent = `${opPct}%`;
    scInput.value = scPct;
    $('editor-scale-val').textContent = `${scPct}%`;
  }
}

function openControlsEditor(source = 'settings') {
  sound.unlock();
  sound.playUiTap();
  editorSource = source;
  editorDraft = deepCloneLayout(save.settings.touchLayout);
  selectedSlotId = 'gas';
  isEditingControls = true;

  // Clear any held inputs before editing
  engine.input.left = false;
  engine.input.right = false;
  engine.input.accel = false;
  engine.input.brake = false;
  engine.input.handbrake = false;
  engine.input.nitro = false;
  document.querySelectorAll('.pressed').forEach((el) => el.classList.remove('pressed'));

  if (source === 'settings') {
    $('modal-settings').classList.add('hidden');
    touchControlsEl.classList.add('editor-preview');
  } else if (source === 'pause') {
    $('modal-pause').classList.add('hidden');
  }

  // Temporarily ensure parent HUD section is visible when previewing from menu
  const gameScreen = $('screen-hud');
  if (source === 'settings' && gameScreen && !gameScreen.classList.contains('active')) {
    touchControlsEl.dataset.wasDetached = '1';
    document.body.appendChild(touchControlsEl);
  }

  touchControlsEl.classList.add('is-editing');
  document.body.classList.add('is-editing-controls');
  editorEl.classList.remove('hidden');
  applyTouchLayout(editorDraft);
  syncEditorToolbar();
}

function closeControlsEditor(commit = false) {
  if (!isEditingControls) return;
  sound.playUiTap();
  if (commit && editorDraft) {
    save.settings.touchLayout = deepCloneLayout(editorDraft);
    persistSave(save);
  }
  isEditingControls = false;
  selectedSlotId = null;
  editorDraft = null;

  touchControlsEl.classList.remove('is-editing', 'editor-preview');
  document.body.classList.remove('is-editing-controls');
  editorEl.classList.add('hidden');

  if (touchControlsEl.dataset.wasDetached === '1') {
    delete touchControlsEl.dataset.wasDetached;
    $('screen-hud')?.appendChild(touchControlsEl);
  }

  applyTouchLayout(save.settings.touchLayout);
  applyControlsVisibility();

  if (editorSource === 'settings') {
    $('modal-settings').classList.remove('hidden');
  } else if (editorSource === 'pause') {
    $('modal-pause').classList.remove('hidden');
  }
  editorSource = null;
}

// Editor toolbar wiring
$('editor-target-chip').addEventListener('click', () => {
  sound.playUiTap();
  selectedSlotId = selectedSlotId ? null : 'gas';
  applyTouchLayout(editorDraft);
  syncEditorToolbar();
});

document.querySelectorAll('#editor-presets button').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!editorDraft) return;
    sound.playUiTap();
    const key = btn.dataset.preset;
    editorDraft.preset = key;
    editorDraft.items = cloneTouchItems(key);
    editorDraft.globalScale = 1.0;
    applyTouchLayout(editorDraft);
    syncEditorToolbar();
  });
});

$('editor-style-btn').addEventListener('click', () => {
  if (!editorDraft) return;
  sound.playUiTap();
  const idx = STYLE_ORDER.indexOf(editorDraft.style);
  editorDraft.style = STYLE_ORDER[(idx + 1) % STYLE_ORDER.length];
  applyTouchLayout(editorDraft);
  syncEditorToolbar();
});

$('editor-opacity').addEventListener('input', (e) => {
  if (!editorDraft) return;
  const val = Math.max(0.2, Math.min(1.0, Number(e.target.value) / 100));
  if (selectedSlotId && editorDraft.items[selectedSlotId]) {
    editorDraft.items[selectedSlotId].opacity = val;
  } else {
    editorDraft.globalOpacity = val;
    for (const k of Object.keys(editorDraft.items)) editorDraft.items[k].opacity = null;
  }
  applyTouchLayout(editorDraft);
  syncEditorToolbar();
});

$('editor-scale').addEventListener('input', (e) => {
  if (!editorDraft) return;
  const val = Math.max(0.7, Math.min(1.4, Number(e.target.value) / 100));
  if (selectedSlotId && editorDraft.items[selectedSlotId]) {
    editorDraft.items[selectedSlotId].scale = val;
    editorDraft.preset = 'custom';
  } else {
    editorDraft.globalScale = val;
  }
  applyTouchLayout(editorDraft);
  syncEditorToolbar();
});

$('editor-reset').addEventListener('click', () => {
  if (!editorDraft) return;
  sound.playUiTap();
  editorDraft = getDefaultTouchLayout();
  selectedSlotId = 'gas';
  applyTouchLayout(editorDraft);
  syncEditorToolbar();
});
$('editor-cancel').addEventListener('click', () => closeControlsEditor(false));
$('editor-save').addEventListener('click', () => closeControlsEditor(true));

$('btn-open-customizer')?.addEventListener('click', () => openControlsEditor('settings'));
$('btn-pause-controls')?.addEventListener('click', () => openControlsEditor('pause'));

// Drag-to-reposition handler for every .ctrl-slot when editing
for (const slot of ctrlSlots) {
  let dragId = null;
  let startX = 0;
  let startY = 0;
  let origXPct = 0;
  let origYPct = 0;

  slot.addEventListener('pointerdown', (e) => {
    if (!isEditingControls || !editorDraft) return;
    e.preventDefault();
    e.stopPropagation();
    const id = slot.dataset.ctrlId;
    selectedSlotId = id;
    dragId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    origXPct = editorDraft.items[id].x;
    origYPct = editorDraft.items[id].y;
    try { slot.setPointerCapture(e.pointerId); } catch {}
    applyTouchLayout(editorDraft);
    syncEditorToolbar();
  }, { capture: true });

  slot.addEventListener('pointermove', (e) => {
    if (!isEditingControls || !editorDraft || dragId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const vw = Math.max(320, window.innerWidth || 920);
    const vh = Math.max(320, window.innerHeight || 460);
    const nx = origXPct + ((e.clientX - startX) / vw) * 100;
    const ny = origYPct + ((e.clientY - startY) / vh) * 100;
    const clamped = clampSlotPct(nx, ny, slot);
    const id = slot.dataset.ctrlId;
    editorDraft.items[id].x = Number(clamped.x.toFixed(2));
    editorDraft.items[id].y = Number(clamped.y.toFixed(2));
    editorDraft.preset = 'custom';
    applyTouchLayout(editorDraft);
    document.querySelectorAll('#editor-presets button').forEach((b) => b.classList.remove('active'));
  }, { capture: true });

  const endDrag = (e) => {
    if (dragId === e.pointerId) dragId = null;
  };
  slot.addEventListener('pointerup', endDrag, { capture: true });
  slot.addEventListener('pointercancel', endDrag, { capture: true });
}

window.addEventListener('resize', () => {
  applyTouchLayout(isEditingControls && editorDraft ? editorDraft : save.settings.touchLayout);
});

function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch {}
}

function bindHoldControl(el, keyName) {
  const activePointers = new Set();

  const updateState = () => {
    const down = activePointers.size > 0;
    engine.input[keyName] = down;
    el.classList.toggle('pressed', down);
  };

  el.addEventListener('pointerdown', (e) => {
    if (isEditingControls) return;
    e.preventDefault();
    sound.unlock();
    activePointers.add(e.pointerId);
    try { el.setPointerCapture(e.pointerId); } catch {}
    haptic(8);
    updateState();
  });

  const release = (e) => {
    activePointers.delete(e.pointerId);
    updateState();
  };

  el.addEventListener('pointerup', release);
  el.addEventListener('pointercancel', release);
  el.addEventListener('lostpointercapture', release);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// Smooth thumb-slide steering pad so quick chicane swaps between < and > feel effortless
const touchLeftPad = document.querySelector('.touch-left');
const btnLeft = $('ctrl-left');
const btnRight = $('ctrl-right');
const steerPointers = new Map();

function applySteerPad() {
  let leftDown = false;
  let rightDown = false;
  for (const dir of steerPointers.values()) {
    if (dir === 'left') leftDown = true;
    else if (dir === 'right') rightDown = true;
  }
  engine.input.left = leftDown;
  engine.input.right = rightDown;
  btnLeft.classList.toggle('pressed', leftDown);
  btnRight.classList.toggle('pressed', rightDown);
}

function resolveSteerDir(clientX) {
  const rect = touchLeftPad.getBoundingClientRect();
  return clientX < (rect.left + rect.width * 0.5) ? 'left' : 'right';
}

touchLeftPad.addEventListener('pointerdown', (e) => {
  if (isEditingControls) return;
  e.preventDefault();
  sound.unlock();
  try { touchLeftPad.setPointerCapture(e.pointerId); } catch {}
  steerPointers.set(e.pointerId, resolveSteerDir(e.clientX));
  haptic(8);
  applySteerPad();
});
touchLeftPad.addEventListener('pointermove', (e) => {
  if (isEditingControls || !steerPointers.has(e.pointerId)) return;
  const next = resolveSteerDir(e.clientX);
  if (steerPointers.get(e.pointerId) !== next) {
    steerPointers.set(e.pointerId, next);
    haptic(6);
    applySteerPad();
  }
});
const releaseSteer = (e) => {
  if (steerPointers.delete(e.pointerId)) applySteerPad();
};
touchLeftPad.addEventListener('pointerup', releaseSteer);
touchLeftPad.addEventListener('pointercancel', releaseSteer);
touchLeftPad.addEventListener('lostpointercapture', releaseSteer);
touchLeftPad.addEventListener('contextmenu', (e) => e.preventDefault());

bindHoldControl($('ctrl-gas'), 'accel');
bindHoldControl($('ctrl-brake'), 'brake');
bindHoldControl($('ctrl-handbrake'), 'handbrake');
bindHoldControl($('ctrl-nitro'), 'nitro');

// Apply saved layout immediately on boot
applyTouchLayout(save.settings.touchLayout);

// Bonus keyboard controls (seamless testing on laptops without affecting mobile touch)
const keyMap = {
  ArrowLeft: ['left', 'ctrl-left'],
  KeyA: ['left', 'ctrl-left'],
  ArrowRight: ['right', 'ctrl-right'],
  KeyD: ['right', 'ctrl-right'],
  ArrowUp: ['accel', 'ctrl-gas'],
  KeyW: ['accel', 'ctrl-gas'],
  ArrowDown: ['brake', 'ctrl-brake'],
  KeyS: ['brake', 'ctrl-brake'],
  KeyH: ['handbrake', 'ctrl-handbrake'],
  KeyE: ['handbrake', 'ctrl-handbrake'],
  Space: ['nitro', 'ctrl-nitro'],
  ShiftLeft: ['nitro', 'ctrl-nitro'],
  ShiftRight: ['nitro', 'ctrl-nitro']
};

window.addEventListener('keydown', (e) => {
  if (isEditingControls) {
    if (e.code === 'Escape') closeControlsEditor(false);
    return;
  }
  const isDriving = engine.state === 'playing' || engine.state === 'race' || engine.state === 'openworld' ||
    engine.state === 'police' || engine.state === 'derby' || engine.state === 'disaster' || engine.state === 'stunts';
  if (e.code === 'Escape' && isDriving) {
    pauseGame();
    return;
  }
  if (e.code === 'KeyC' && isDriving) {
    engine.cycleCamera();
    return;
  }
  const map = keyMap[e.code];
  if (map) {
    e.preventDefault();
    sound.unlock();
    engine.input[map[0]] = true;
    $(map[1]).classList.add('pressed');
  }
});

window.addEventListener('keyup', (e) => {
  const map = keyMap[e.code];
  if (map) {
    engine.input[map[0]] = false;
    $(map[1]).classList.remove('pressed');
  }
});

// ================= OPEN WORLD LAUNCH MODAL =================
function renderOpenWorldSetup() {
  const picker = $('ow-car-picker');
  picker.innerHTML = '';
  for (const c of CARS) {
    if (!save.unlockedCars.includes(c.id)) continue;
    const chip = document.createElement('button');
    chip.className = `ow-car-chip ${save.selectedCarId === c.id ? 'active' : ''}`;
    chip.innerHTML = `<div class="chip-name">${c.name}</div><div class="chip-sub">${c.classLabel}</div>`;
    chip.addEventListener('click', () => {
      sound.unlock(); sound.playUiTap();
      save.selectedCarId = c.id;
      persistSave(save);
      engine.loadPlayerCar(c.id);
      renderOpenWorldSetup();
      refreshMenuMeta();
    });
    picker.appendChild(chip);
  }
  document.querySelectorAll('#ow-env-group button').forEach((b) => {
    b.classList.toggle('active', b.dataset.val === save.settings.environment);
  });
}

function openOpenWorldSetup() {
  sound.unlock(); sound.playUiTap();
  renderOpenWorldSetup();
  $('modal-openworld-setup').classList.remove('hidden');
}

document.querySelectorAll('#ow-env-group button').forEach((b) => {
  b.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.settings.environment = b.dataset.val;
    persistSave(save);
    engine.setEnvironment(save.settings.environment);
    renderOpenWorldSetup();
    syncSettingsUI();
    refreshMenuMeta();
  });
});

// ================= RACE SETUP MODAL =================
function syncRaceSetupUI() {
  const rc = save.raceConfig || { laps: 3, difficulty: 'medium', opponents: 7 };
  document.querySelectorAll('#race-diff-group button').forEach((b) => {
    b.classList.toggle('active', b.dataset.val === rc.difficulty);
  });
  document.querySelectorAll('#race-laps-group button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.val) === Number(rc.laps));
  });
  document.querySelectorAll('#race-opps-group button').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.val) === Number(rc.opponents));
  });
  const diff = RACE_DIFFICULTIES[rc.difficulty] || RACE_DIFFICULTIES.medium;
  $('race-diff-desc').textContent = diff.desc;
  const reward = Math.round(RACE_POSITION_REWARDS[0] * diff.rewardMult * (Number(rc.laps) === 5 ? 1.45 : 1.0));
  $('race-preview-reward').textContent = fmtNum(reward);
}

function openRaceSetup() {
  sound.unlock();
  sound.playUiTap();
  syncRaceSetupUI();
  $('modal-race-setup').classList.remove('hidden');
}

document.querySelectorAll('#race-diff-group button').forEach((b) => {
  b.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.raceConfig.difficulty = b.dataset.val;
    persistSave(save);
    syncRaceSetupUI();
  });
});
document.querySelectorAll('#race-laps-group button').forEach((b) => {
  b.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.raceConfig.laps = Number(b.dataset.val);
    persistSave(save);
    syncRaceSetupUI();
  });
});
document.querySelectorAll('#race-opps-group button').forEach((b) => {
  b.addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.raceConfig.opponents = Number(b.dataset.val);
    persistSave(save);
    syncRaceSetupUI();
  });
});

// ================= NAVIGATION & ACTIONS =================
function setHudMode(modeKey) {
  const isRace = modeKey === 'race';
  const isOw = modeKey === 'openworld';
  const isPol = modeKey === 'police';
  const isDerby = modeKey === 'derby';
  const isDis = modeKey === 'disaster';
  const isStunts = modeKey === 'stunts';
  const isEndless = !isRace && !isOw && !isPol && !isDerby && !isDis && !isStunts;

  $('endless-hud-metrics').classList.toggle('hidden', !isEndless);
  $('race-hud-metrics').classList.toggle('hidden', !isRace);
  $('ow-hud-metrics').classList.toggle('hidden', !isOw);
  $('police-hud-metrics').classList.toggle('hidden', !isPol);
  $('derby-hud-metrics').classList.toggle('hidden', !isDerby);
  $('disaster-hud-metrics').classList.toggle('hidden', !isDis);
  $('stunts-hud-metrics').classList.toggle('hidden', !isStunts);
  $('race-minimap').classList.toggle('hidden', !isRace && !isOw && !isPol && !isDerby && !isDis);
  $('btn-ow-sprint').classList.toggle('hidden', !isOw);
  $('arcade-meter-wrap').classList.add('hidden');
  $('stunt-air-hint').classList.add('hidden');
  if (!isRace) {
    $('ai-nameplates').innerHTML = '';
    $('race-countdown').classList.add('hidden');
  }
  if (!isOw) {
    $('hud-ow-mission').classList.add('hidden');
  }
}

function startArcadeMode(modeKey) {
  sound.unlock();
  sound.playUiTap();
  lastRunMode = modeKey;
  $('modal-pause').classList.add('hidden');
  $('modal-gameover').classList.add('hidden');
  $('modal-leaderboard').classList.add('hidden');
  $('modal-arcade-result').classList.add('hidden');
  $('hud-callout').classList.add('hidden');
  $('hud-combo').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';
  setHudMode(modeKey);
  applyControlsVisibility();
  showScreen('hud');
  if (modeKey === 'police') engine.startPoliceChase();
  else if (modeKey === 'derby') engine.startCrashDerby();
  else if (modeKey === 'disaster') engine.startDisasterEscape();
  else if (modeKey === 'stunts') engine.startMegaRampStunts();
}

function startOpenWorldMode() {
  sound.unlock();
  sound.playUiTap();
  lastRunMode = 'openworld';
  $('modal-openworld-setup').classList.add('hidden');
  $('modal-pause').classList.add('hidden');
  $('modal-gameover').classList.add('hidden');
  $('modal-leaderboard').classList.add('hidden');
  $('modal-arcade-result').classList.add('hidden');
  $('hud-callout').classList.add('hidden');
  $('hud-combo').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';
  setHudMode('openworld');
  applyControlsVisibility();
  showScreen('hud');
  engine.startOpenWorld();
}

function startAiRace() {
  sound.unlock();
  sound.playUiTap();
  lastRunMode = 'race';
  $('modal-race-setup').classList.add('hidden');
  $('modal-pause').classList.add('hidden');
  $('modal-gameover').classList.add('hidden');
  $('modal-leaderboard').classList.add('hidden');
  $('modal-arcade-result').classList.add('hidden');
  $('hud-callout').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';
  setHudMode('race');
  applyControlsVisibility();
  showScreen('hud');
  engine.startRace(save.raceConfig);
}

function startGame() {
  if (save.mode === 'race') {
    openRaceSetup();
    return;
  }
  if (save.mode === 'openworld') {
    openOpenWorldSetup();
    return;
  }
  if (save.mode === 'police' || save.mode === 'derby' || save.mode === 'disaster' || save.mode === 'stunts') {
    startArcadeMode(save.mode);
    return;
  }
  sound.unlock();
  sound.playUiTap();
  lastRunMode = 'endless';
  $('modal-pause').classList.add('hidden');
  $('modal-gameover').classList.add('hidden');
  $('modal-leaderboard').classList.add('hidden');
  $('modal-arcade-result').classList.add('hidden');
  $('hud-callout').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';
  setHudMode('endless');
  applyControlsVisibility();
  showScreen('hud');
  engine.startRun();
}

function restartCurrent() {
  if (lastRunMode === 'race') startAiRace();
  else if (lastRunMode === 'openworld') startOpenWorldMode();
  else if (lastRunMode === 'police' || lastRunMode === 'derby' || lastRunMode === 'disaster' || lastRunMode === 'stunts') startArcadeMode(lastRunMode);
  else startGame();
}

function pauseGame() {
  const canPause = engine.state === 'playing' || engine.state === 'race' || engine.state === 'openworld' ||
    engine.state === 'police' || engine.state === 'derby' || engine.state === 'disaster' || engine.state === 'stunts';
  if (!canPause) return;
  sound.playUiTap();
  const labels = {
    openworld: ['FREE ROAM PAUSED', 'RESUME DRIVING'],
    police: ['PURSUIT PAUSED', 'RESUME CHASE'],
    derby: ['DERBY PAUSED', 'RESUME ARENA'],
    disaster: ['ESCAPE PAUSED', 'RESUME RUN'],
    stunts: ['STUNTS PAUSED', 'RESUME JUMP']
  };
  const pair = labels[engine.state] || ['RACE PAUSED', 'RESUME RACE'];
  const pauseModal = $('modal-pause');
  pauseModal.querySelector('.modal-kicker').textContent = pair[0];
  $('btn-resume').textContent = pair[1];
  engine.setState('paused');
  pauseModal.classList.remove('hidden');
}

function resumeGame() {
  if (engine.state !== 'paused') return;
  sound.playUiTap();
  $('modal-pause').classList.add('hidden');
  engine.resumeActive();
}

function goToMenu() {
  sound.playUiTap();
  $('modal-pause').classList.add('hidden');
  $('modal-gameover').classList.add('hidden');
  $('modal-leaderboard').classList.add('hidden');
  $('modal-race-setup').classList.add('hidden');
  $('modal-openworld-setup').classList.add('hidden');
  $('modal-arcade-result').classList.add('hidden');
  $('arcade-meter-wrap').classList.add('hidden');
  $('stunt-air-hint').classList.add('hidden');
  $('ai-nameplates').innerHTML = '';
  $('race-countdown').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';
  engine.loadPlayerCar(save.selectedCarId);
  engine.setState('menu');
  refreshMenuMeta();
  showScreen('menu');
}

function goToGarage() {
  sound.unlock();
  sound.playUiTap();
  $('modal-gameover').classList.add('hidden');
  $('modal-leaderboard').classList.add('hidden');
  $('modal-arcade-result').classList.add('hidden');
  $('arcade-meter-wrap').classList.add('hidden');
  $('stunt-air-hint').classList.add('hidden');
  $('ai-nameplates').innerHTML = '';
  $('race-countdown').classList.add('hidden');
  $('speed-overlay').style.opacity = '0';
  garageCarId = save.selectedCarId;
  engine.loadPlayerCar(garageCarId);
  engine.setState('garage');
  renderGarage();
  showScreen('garage');
}

// Button bindings
$('btn-play').addEventListener('click', startGame);
$('btn-start-ai-race').addEventListener('click', startAiRace);
$('btn-enter-openworld').addEventListener('click', startOpenWorldMode);
$('btn-ow-setup-close').addEventListener('click', () => {
  sound.playUiTap();
  $('modal-openworld-setup').classList.add('hidden');
});
$('btn-ow-sprint').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  engine.openWorld.toggleSprintMission();
});
$('btn-race-setup-close').addEventListener('click', () => {
  sound.playUiTap();
  $('modal-race-setup').classList.add('hidden');
});
$('btn-open-garage').addEventListener('click', goToGarage);
$('btn-garage-back').addEventListener('click', goToMenu);
$('btn-pause').addEventListener('click', pauseGame);
$('btn-resume').addEventListener('click', resumeGame);
$('btn-pause-restart').addEventListener('click', restartCurrent);
$('btn-pause-menu').addEventListener('click', goToMenu);
$('btn-go-restart').addEventListener('click', startGame);
$('btn-go-garage').addEventListener('click', goToGarage);
$('btn-go-menu').addEventListener('click', goToMenu);
$('btn-lb-restart').addEventListener('click', startAiRace);
$('btn-lb-garage').addEventListener('click', goToGarage);
$('btn-lb-menu').addEventListener('click', goToMenu);

$('btn-camera').addEventListener('click', () => {
  sound.unlock();
  sound.playUiTap();
  engine.cycleCamera();
});

$('btn-env-toggle').addEventListener('click', () => {
  sound.unlock();
  sound.playUiTap();
  const order = ['sunset', 'day', 'desert', 'snow'];
  const idx = order.indexOf(save.settings.environment);
  save.settings.environment = order[(idx + 1) % order.length];
  persistSave(save);
  engine.setEnvironment(save.settings.environment);
  refreshMenuMeta();
  syncSettingsUI();
});

function setModeDrawerOpen(open) {
  const drawer = $('mode-drawer');
  const toggle = $('btn-mode-toggle');
  if (!drawer || !toggle) return;
  drawer.classList.toggle('hidden', !open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.classList.toggle('open', open);
}

$('btn-mode-toggle')?.addEventListener('click', (e) => {
  e.stopPropagation();
  sound.unlock(); sound.playUiTap();
  const isOpen = !$('mode-drawer').classList.contains('hidden');
  setModeDrawerOpen(!isOpen);
});

document.addEventListener('click', (e) => {
  const drawer = $('mode-drawer');
  const toggle = $('btn-mode-toggle');
  if (!drawer || drawer.classList.contains('hidden')) return;
  if (!drawer.contains(e.target) && !toggle?.contains(e.target)) {
    setModeDrawerOpen(false);
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') setModeDrawerOpen(false);
});

$('btn-mode-oneway').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  save.mode = 'oneway';
  persistSave(save);
  engine.setMode('oneway');
  refreshMenuMeta();
  setModeDrawerOpen(false);
});
$('btn-mode-twoway').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  save.mode = 'twoway';
  persistSave(save);
  engine.setMode('twoway');
  refreshMenuMeta();
  setModeDrawerOpen(false);
});
$('btn-mode-race').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  save.mode = 'race';
  persistSave(save);
  refreshMenuMeta();
  setModeDrawerOpen(false);
});
$('btn-mode-openworld').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  save.mode = 'openworld';
  persistSave(save);
  refreshMenuMeta();
  setModeDrawerOpen(false);
});
for (const m of ['police', 'derby', 'disaster', 'stunts']) {
  $(`btn-mode-${m}`).addEventListener('click', () => {
    sound.unlock(); sound.playUiTap();
    save.mode = m;
    persistSave(save);
    refreshMenuMeta();
    setModeDrawerOpen(false);
  });
}
$('btn-arc-restart').addEventListener('click', () => startArcadeMode(lastRunMode));
$('btn-arc-garage').addEventListener('click', goToGarage);
$('btn-arc-menu').addEventListener('click', goToMenu);

$('btn-rewards').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  renderRewards();
  $('modal-rewards').classList.remove('hidden');
});
$('btn-rewards-close').addEventListener('click', () => {
  sound.playUiTap();
  $('modal-rewards').classList.add('hidden');
});

$('btn-settings').addEventListener('click', () => {
  sound.unlock(); sound.playUiTap();
  syncSettingsUI();
  $('modal-settings').classList.remove('hidden');
});
$('btn-settings-close').addEventListener('click', () => {
  sound.playUiTap();
  $('modal-settings').classList.add('hidden');
});

// ================= DOWNLOADS & APP INFO HUB =================
const RELEASES_LATEST_URL = 'https://github.com/personalchaitanya25-cell/apex-horizon-3d/releases/latest';
let dlCopyResetTimer = null;

function detectRuntimePlatform() {
  const ua = navigator.userAgent || '';
  const isCapacitorNative = !!window.Capacitor?.isNativePlatform?.();
  if (isCapacitorNative || (/android/i.test(ua) && /; wv\)/i.test(ua))) {
    return { key: 'android', label: 'ANDROID APP' };
  }
  if (/electron/i.test(ua)) {
    return { key: 'windows', label: 'WINDOWS APP' };
  }
  if (/android/i.test(ua)) {
    return { key: 'android', label: 'ANDROID WEB' };
  }
  if (/win/i.test(ua)) {
    return { key: 'windows', label: 'WINDOWS WEB' };
  }
  return { key: 'web', label: 'WEB BROWSER' };
}

function openDownloadsModal() {
  sound.unlock();
  sound.playUiTap();
  const info = detectRuntimePlatform();
  const badge = $('dl-platform-badge');
  if (badge) badge.textContent = info.label;
  document.querySelectorAll('#modal-downloads .dl-card[data-platform]').forEach((card) => {
    card.classList.toggle('is-current', card.dataset.platform === info.key);
  });
  $('modal-downloads').classList.remove('hidden');
  $('btn-downloads-close')?.focus({ preventScroll: true });
}

function closeDownloadsModal() {
  sound.playUiTap();
  $('modal-downloads').classList.add('hidden');
}

$('btn-downloads')?.addEventListener('click', openDownloadsModal);
$('btn-settings-downloads')?.addEventListener('click', () => {
  $('modal-settings').classList.add('hidden');
  openDownloadsModal();
});
$('btn-downloads-close')?.addEventListener('click', closeDownloadsModal);
$('modal-downloads')?.addEventListener('click', (e) => {
  if (e.target === $('modal-downloads')) closeDownloadsModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('modal-downloads').classList.contains('hidden')) {
    closeDownloadsModal();
  }
});

// Guide Tabs (Install / Update / Controls)
document.querySelectorAll('#dl-tabs [data-dl-tab]').forEach((tabBtn) => {
  tabBtn.addEventListener('click', () => {
    sound.playUiTap();
    const target = tabBtn.dataset.dlTab;
    document.querySelectorAll('#dl-tabs [data-dl-tab]').forEach((b) => {
      const active = b.dataset.dlTab === target;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('#modal-downloads [data-dl-pane]').forEach((pane) => {
      pane.classList.toggle('active', pane.dataset.dlPane === target);
    });
  });
});

// One-tap Copy Share Link
$('btn-dl-copy')?.addEventListener('click', async () => {
  sound.playUiTap();
  const btn = $('btn-dl-copy');
  const lbl = $('dl-copy-label');
  let ok = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(RELEASES_LATEST_URL);
      ok = true;
    }
  } catch { /* fallback below */ }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = RELEASES_LATEST_URL;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch { ok = false; }
  }
  if (btn && lbl) {
    btn.classList.toggle('is-copied', ok);
    lbl.textContent = ok ? 'COPIED ✓' : 'COPY FAILED';
    clearTimeout(dlCopyResetTimer);
    dlCopyResetTimer = setTimeout(() => {
      btn.classList.remove('is-copied');
      lbl.textContent = 'COPY LINK';
    }, 1900);
  }
});

// Fullscreen + Android Chrome landscape lock when supported
$('btn-fullscreen').addEventListener('click', async () => {
  sound.unlock();
  sound.playUiTap();
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen?.();
      await screen.orientation?.lock?.('landscape').catch(() => {});
    } else {
      await document.exitFullscreen?.();
    }
  } catch {
    // Some webviews disallow fullscreen or orientation lock
  }
});

// Auto-pause cleanly when tab/app goes to background on Android
document.addEventListener('visibilitychange', () => {
  const active = engine.state === 'playing' || engine.state === 'race' || engine.state === 'openworld' ||
    engine.state === 'police' || engine.state === 'derby' || engine.state === 'disaster' || engine.state === 'stunts';
  if (document.hidden && active) {
    pauseGame();
  }
});

// Initial sync
refreshMenuMeta();
syncSettingsUI();
updateRotateHint();
