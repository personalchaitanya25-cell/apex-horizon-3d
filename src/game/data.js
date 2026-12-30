export const LANE_COUNT = 4;
export const LANE_WIDTH = 3.6;
export const ROAD_WIDTH = LANE_COUNT * LANE_WIDTH; // 14.4m
export const ROAD_HALF = ROAD_WIDTH / 2; // 7.2m
export const SHOULDER_WIDTH = 1.8;

export const LANE_CENTERS = [
  -1.5 * LANE_WIDTH, // -5.4 (outer left)
  -0.5 * LANE_WIDTH, // -1.8 (inner left)
   0.5 * LANE_WIDTH, // +1.8 (inner right)
   1.5 * LANE_WIDTH  // +5.4 (outer right)
];

export const PAINT_SWATCHES = [
  { id: 'cyan',    name: 'Hyper Cyan',    hex: 0x00d8f5, css: '#00d8f5', metalness: 0.72, roughness: 0.16 },
  { id: 'crimson', name: 'Corsa Red',     hex: 0xd91a2a, css: '#d91a2a', metalness: 0.65, roughness: 0.18 },
  { id: 'amber',   name: 'Solar Gold',    hex: 0xf5a600, css: '#f5a600', metalness: 0.78, roughness: 0.18 },
  { id: 'pearl',   name: 'Arctic Pearl',  hex: 0xeef3f8, css: '#eef3f8', metalness: 0.45, roughness: 0.14 },
  { id: 'cobalt',  name: 'Cobalt GT',     hex: 0x1656f0, css: '#1656f0', metalness: 0.75, roughness: 0.16 },
  { id: 'emerald', name: 'Apex Emerald',  hex: 0x0bb870, css: '#0bb870', metalness: 0.72, roughness: 0.18 },
  { id: 'graphite',name: 'Stealth Carbon',hex: 0x202630, css: '#2c3543', metalness: 0.85, roughness: 0.24 },
  { id: 'tangerine',name: 'Sunset Orange',hex: 0xff5a1f, css: '#ff5a1f', metalness: 0.68, roughness: 0.18 }
];

export const CARS = [
  {
    id: 'veloce',
    name: 'Veloce GT',
    classLabel: 'GT COUPE',
    price: 0,
    bodyStyle: 'coupe',
    defaultPaint: 'crimson',
    accentHex: 0x00e5ff,
    length: 4.55,
    width: 1.98,
    height: 1.18,
    baseStats: {
      topSpeed: 265,    // km/h
      accel: 1.0,       // multiplier
      handling: 1.0,    // multiplier
      nitro: 1.0        // capacity / power multiplier
    },
    ratings: { speed: 62, accel: 64, handling: 68, nitro: 60 },
    desc: 'Balanced mid-engine Italian coupe tuned for crisp highway flow.'
  },
  {
    id: 'apex_rs',
    name: 'Apex RS',
    classLabel: 'TRACK SPEC',
    price: 2500,
    bodyStyle: 'track',
    defaultPaint: 'cyan',
    accentHex: 0x00e5ff,
    length: 4.62,
    width: 2.04,
    height: 1.15,
    baseStats: {
      topSpeed: 295,
      accel: 1.14,
      handling: 1.15,
      nitro: 1.12
    },
    ratings: { speed: 74, accel: 75, handling: 82, nitro: 70 },
    desc: 'High-downforce GT wing and sharp front splitter built to thread tight gaps.'
  },
  {
    id: 'fury_v10',
    name: 'Fury V10',
    classLabel: 'MUSCLE SUPER',
    price: 6000,
    bodyStyle: 'muscle',
    defaultPaint: 'amber',
    accentHex: 0xffb300,
    length: 4.72,
    width: 2.08,
    height: 1.19,
    baseStats: {
      topSpeed: 318,
      accel: 1.28,
      handling: 1.08,
      nitro: 1.25
    },
    ratings: { speed: 84, accel: 88, handling: 76, nitro: 82 },
    desc: 'Brutal V10 launch torque with wide rear haunches and twin racing stripes.'
  },
  {
    id: 'stratos_x',
    name: 'Stratos X',
    classLabel: 'HYPERCAR',
    price: 12000,
    bodyStyle: 'hyper',
    defaultPaint: 'pearl',
    accentHex: 0x00e5ff,
    length: 4.78,
    width: 2.12,
    height: 1.09,
    baseStats: {
      topSpeed: 342,
      accel: 1.38,
      handling: 1.28,
      nitro: 1.32
    },
    ratings: { speed: 92, accel: 91, handling: 90, nitro: 88 },
    desc: 'Low-slung wedge hypercar featuring active aero blades and razor steering.'
  },
  {
    id: 'zenith_e1',
    name: 'Zenith E1',
    classLabel: 'PROTOTYPE',
    price: 22000,
    bodyStyle: 'prototype',
    defaultPaint: 'graphite',
    accentHex: 0xff3b5c,
    length: 4.86,
    width: 2.14,
    height: 1.05,
    baseStats: {
      topSpeed: 368,
      accel: 1.52,
      handling: 1.36,
      nitro: 1.48
    },
    ratings: { speed: 98, accel: 98, handling: 96, nitro: 97 },
    desc: 'Endurance-bred aerodynamic monster with shark-fin stability and twin nitro.'
  }
];

export const UPGRADE_MAX_LEVEL = 5;
export const UPGRADE_BASE_COST = {
  speed: 350,
  accel: 300,
  handling: 280,
  nitro: 320
};

export function getUpgradeCost(stat, currentLevel) {
  const base = UPGRADE_BASE_COST[stat] || 300;
  return Math.round(base * Math.pow(1.62, currentLevel));
}

export function getEffectiveCarStats(car, upgrades = {}) {
  const spdLvl = upgrades.speed || 0;
  const accLvl = upgrades.accel || 0;
  const hndLvl = upgrades.handling || 0;
  const nitLvl = upgrades.nitro || 0;

  return {
    topSpeed: car.baseStats.topSpeed + spdLvl * 11,
    accel: car.baseStats.accel * (1 + accLvl * 0.06),
    handling: car.baseStats.handling * (1 + hndLvl * 0.06),
    nitro: car.baseStats.nitro * (1 + nitLvl * 0.09),
    ratings: {
      speed: Math.min(100, car.ratings.speed + spdLvl * 5),
      accel: Math.min(100, car.ratings.accel + accLvl * 5),
      handling: Math.min(100, car.ratings.handling + hndLvl * 4),
      nitro: Math.min(100, car.ratings.nitro + nitLvl * 5)
    }
  };
}

export const ENVIRONMENTS = {
  sunset: {
    id: 'sunset',
    label: 'Sunset',
    skyTop: '#1b2f5a',
    skyMid: '#6e4e72',
    skyHorizon: '#e99864',
    skyLow: '#f8cb92',
    sunColor: 0xffe6ba,
    sunGlow: '#ffaa64',
    sunPos: [56, 28, -240],
    fogColor: 0xc98b6c,
    fogDensity: 0.00145,
    fogNear: 120,
    fogFar: 360,
    hemiSky: 0xffcda0,
    hemiGround: 0x2c344d,
    hemiIntensity: 0.92,
    dirColor: 0xffd28f,
    dirIntensity: 2.85,
    dirPos: [42, 30, -24],
    fillColor: 0x6ea0eb,
    fillIntensity: 0.68,
    roadTint: 0xd0d6e2,
    grassTint: 0x8ea48c,
    lampGlow: true,
    buildingWindowAlpha: 0.72,
    exposure: 1.0
  },
  day: {
    id: 'day',
    label: 'Daylight',
    skyTop: '#1253a3',
    skyMid: '#3f90d9',
    skyHorizon: '#a8d3ee',
    skyLow: '#dceef8',
    sunColor: 0xfff5dc,
    sunGlow: '#ffe8ad',
    sunPos: [-98, 92, -195],
    fogColor: 0xa4c8e2,
    fogDensity: 0.00125,
    fogNear: 135,
    fogFar: 385,
    hemiSky: 0xd0eaff,
    hemiGround: 0x4c584e,
    hemiIntensity: 0.96,
    dirColor: 0xfff1d2,
    dirIntensity: 3.15,
    dirPos: [-36, 52, 20],
    fillColor: 0x7cb8eb,
    fillIntensity: 0.52,
    roadTint: 0xe8edf5,
    grassTint: 0xb8ccb2,
    lampGlow: false,
    buildingWindowAlpha: 0.14,
    exposure: 0.96
  },
  desert: {
    id: 'desert',
    label: 'Desert',
    skyTop: '#2466a8',
    skyMid: '#7cb5e2',
    skyHorizon: '#f1c792',
    skyLow: '#fae1b8',
    sunColor: 0xfff0cc,
    sunGlow: '#ffd485',
    sunPos: [55, 62, -220],
    fogColor: 0xdfb482,
    fogDensity: 0.0021,
    fogNear: 95,
    fogFar: 310,
    hemiSky: 0xffe4b5,
    hemiGround: 0x9b5a34,
    hemiIntensity: 1.48,
    dirColor: 0xffe4b0,
    dirIntensity: 2.75,
    dirPos: [38, 48, -18],
    fillColor: 0xf4a86c,
    fillIntensity: 0.78,
    roadTint: 0xe6ddd0,
    grassTint: 0xd08854,
    lampGlow: false,
    buildingWindowAlpha: 0.16,
    exposure: 1.02
  },
  snow: {
    id: 'snow',
    label: 'Snow',
    skyTop: '#29578c',
    skyMid: '#6b9bc7',
    skyHorizon: '#dbeaf6',
    skyLow: '#f4f9ff',
    sunColor: 0xf4f9ff,
    sunGlow: '#dceeff',
    sunPos: [-45, 58, -230],
    fogColor: 0xcbe0f0,
    fogDensity: 0.0022,
    fogNear: 90,
    fogFar: 295,
    hemiSky: 0xeaf4ff,
    hemiGround: 0x8ea6be,
    hemiIntensity: 1.52,
    dirColor: 0xf0f6ff,
    dirIntensity: 2.45,
    dirPos: [-32, 46, 20],
    fillColor: 0xa2c8ee,
    fillIntensity: 1.05,
    roadTint: 0xdde5ef,
    grassTint: 0xe6eef6,
    lampGlow: false,
    buildingWindowAlpha: 0.22,
    exposure: 1.0
  }
};

export const DAILY_REWARDS = [500, 750, 1100, 1500, 2000, 2750, 4000];

export const RACE_DIFFICULTIES = {
  easy: {
    id: 'easy',
    label: 'EASY',
    speedFactor: 0.78,
    cornerBrakeSkill: 0.78,
    reactionSpeed: 0.65,
    aggression: 0.25,
    nitroUsage: 0.20,
    rewardMult: 1.0,
    desc: 'Relaxed pace ideal for learning the circuit.'
  },
  medium: {
    id: 'medium',
    label: 'MEDIUM',
    speedFactor: 0.89,
    cornerBrakeSkill: 0.88,
    reactionSpeed: 0.82,
    aggression: 0.45,
    nitroUsage: 0.42,
    rewardMult: 1.35,
    desc: 'Balanced pack racing with active overtakes.'
  },
  hard: {
    id: 'hard',
    label: 'HARD',
    speedFactor: 0.99,
    cornerBrakeSkill: 0.96,
    reactionSpeed: 0.95,
    aggression: 0.68,
    nitroUsage: 0.65,
    rewardMult: 1.8,
    desc: 'Fast, assertive rivals contesting every apex.'
  },
  pro: {
    id: 'pro',
    label: 'PRO',
    speedFactor: 1.08,
    cornerBrakeSkill: 1.05,
    reactionSpeed: 1.12,
    aggression: 0.85,
    nitroUsage: 0.85,
    rewardMult: 2.5,
    desc: 'Champion-tier pace, late braking, sharp defense.'
  }
};

export const AI_DRIVERS = [
  { id: 'ai_1', name: 'Kaito T.',  tag: 'JPN', num: '07', carId: 'stratos_x', paintId: 'cobalt',    personality: 'aggressive', baseSkill: 1.03, aggression: 0.84, defenseSkill: 0.78, mistakeRate: 0.14, preferredLane: -1.9 },
  { id: 'ai_2', name: 'Elena C.',  tag: 'ITA', num: '14', carId: 'apex_rs',   paintId: 'crimson',   personality: 'balanced',   baseSkill: 1.00, aggression: 0.56, defenseSkill: 0.62, mistakeRate: 0.08, preferredLane:  1.9 },
  { id: 'ai_3', name: 'Marcus R.', tag: 'USA', num: '22', carId: 'fury_v10',  paintId: 'amber',     personality: 'aggressive', baseSkill: 0.97, aggression: 0.88, defenseSkill: 0.74, mistakeRate: 0.18, preferredLane: -5.2 },
  { id: 'ai_4', name: 'Priya N.',  tag: 'IND', num: '09', carId: 'zenith_e1', paintId: 'cyan',      personality: 'balanced',   baseSkill: 1.04, aggression: 0.64, defenseSkill: 0.70, mistakeRate: 0.06, preferredLane:  1.9 },
  { id: 'ai_5', name: 'Sofia A.',  tag: 'ESP', num: '31', carId: 'veloce',    paintId: 'pearl',     personality: 'beginner',   baseSkill: 0.90, aggression: 0.28, defenseSkill: 0.25, mistakeRate: 0.22, preferredLane:  5.2 },
  { id: 'ai_6', name: 'Lucas M.',  tag: 'DEU', num: '44', carId: 'apex_rs',   paintId: 'emerald',   personality: 'balanced',   baseSkill: 0.98, aggression: 0.52, defenseSkill: 0.58, mistakeRate: 0.09, preferredLane: -1.9 },
  { id: 'ai_7', name: 'Devon B.',  tag: 'GBR', num: '88', carId: 'fury_v10',  paintId: 'tangerine', personality: 'beginner',   baseSkill: 0.88, aggression: 0.32, defenseSkill: 0.30, mistakeRate: 0.24, preferredLane:  5.2 }
];

export const RACE_POSITION_REWARDS = [1200, 850, 620, 460, 350, 260, 200, 150];

const STORAGE_KEY = 'apex_horizon_save_v1';

export function getDefaultSave() {
  return {
    coins: 1200,
    bestScore: 0,
    bestDistance: 0,
    totalRuns: 0,
    totalNearMisses: 0,
    raceWins: 0,
    racesCompleted: 0,
    selectedCarId: 'veloce',
    unlockedCars: ['veloce'],
    paints: {
      veloce: 'crimson',
      apex_rs: 'cyan',
      fury_v10: 'amber',
      stratos_x: 'pearl',
      zenith_e1: 'graphite'
    },
    upgrades: {},
    mode: 'oneway', // 'oneway' | 'twoway' | 'race'
    raceConfig: {
      laps: 3,
      difficulty: 'medium',
      opponents: 7
    },
    settings: {
      environment: 'sunset',
      quality: 'medium', // 'low' | 'medium' | 'high'
      sfx: true,
      volume: 0.75,
      autoAccel: false,
      controls: 'buttons', // 'buttons' | 'tilt'
      music: true,
      touchLayout: getDefaultTouchLayout()
    },
    daily: {
      streak: 0,
      lastClaimDay: ''
    }
  };
}

export const TOUCH_PRESETS = {
  default: {
    label: 'DEFAULT',
    items: {
      steer: { x: 13, y: 84, scale: 1.0, opacity: null },
      brake: { x: 77, y: 86, scale: 1.0, opacity: null },
      gas:   { x: 90, y: 81, scale: 1.0, opacity: null },
      nitro: { x: 77, y: 63, scale: 1.0, opacity: null },
      hb:    { x: 90, y: 55, scale: 1.0, opacity: null }
    }
  },
  compact: {
    label: 'COMPACT',
    items: {
      steer: { x: 11, y: 87, scale: 0.86, opacity: null },
      brake: { x: 80, y: 88, scale: 0.86, opacity: null },
      gas:   { x: 91, y: 84, scale: 0.88, opacity: null },
      nitro: { x: 80, y: 69, scale: 0.84, opacity: null },
      hb:    { x: 91, y: 62, scale: 0.84, opacity: null }
    }
  },
  swap: {
    label: 'SWAP',
    items: {
      steer: { x: 87, y: 84, scale: 1.0, opacity: null },
      brake: { x: 23, y: 86, scale: 1.0, opacity: null },
      gas:   { x: 10, y: 81, scale: 1.0, opacity: null },
      nitro: { x: 23, y: 63, scale: 1.0, opacity: null },
      hb:    { x: 10, y: 55, scale: 1.0, opacity: null }
    }
  }
};

export function cloneTouchItems(presetKey = 'default') {
  const src = (TOUCH_PRESETS[presetKey] || TOUCH_PRESETS.default).items;
  const out = {};
  for (const [k, v] of Object.entries(src)) {
    out[k] = { x: v.x, y: v.y, scale: v.scale, opacity: v.opacity };
  }
  return out;
}

export function getDefaultTouchLayout() {
  return {
    preset: 'default',
    style: 'glass', // 'glass' | 'outline' | 'solid'
    globalOpacity: 0.82,
    globalScale: 1.0,
    items: cloneTouchItems('default')
  };
}

function mergeTouchLayout(raw) {
  const def = getDefaultTouchLayout();
  if (!raw || typeof raw !== 'object') return def;
  const items = cloneTouchItems('default');
  if (raw.items && typeof raw.items === 'object') {
    for (const k of Object.keys(items)) {
      const src = raw.items[k];
      if (!src || typeof src !== 'object') continue;
      items[k] = {
        x: Number.isFinite(src.x) ? Math.max(4, Math.min(96, src.x)) : items[k].x,
        y: Number.isFinite(src.y) ? Math.max(10, Math.min(95, src.y)) : items[k].y,
        scale: Number.isFinite(src.scale) ? Math.max(0.7, Math.min(1.4, src.scale)) : items[k].scale,
        opacity: Number.isFinite(src.opacity) ? Math.max(0.2, Math.min(1.0, src.opacity)) : null
      };
    }
  }
  const style = ['glass', 'outline', 'solid'].includes(raw.style) ? raw.style : def.style;
  return {
    preset: typeof raw.preset === 'string' ? raw.preset : def.preset,
    style,
    globalOpacity: Number.isFinite(raw.globalOpacity) ? Math.max(0.2, Math.min(1.0, raw.globalOpacity)) : def.globalOpacity,
    globalScale: Number.isFinite(raw.globalScale) ? Math.max(0.7, Math.min(1.4, raw.globalScale)) : def.globalScale,
    items
  };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSave();
    const parsed = JSON.parse(raw);
    const def = getDefaultSave();
    return {
      ...def,
      ...parsed,
      paints: { ...def.paints, ...(parsed.paints || {}) },
      upgrades: { ...(parsed.upgrades || {}) },
      raceConfig: { ...def.raceConfig, ...(parsed.raceConfig || {}) },
      settings: {
        ...def.settings,
        ...(parsed.settings || {}),
        touchLayout: mergeTouchLayout(parsed.settings?.touchLayout)
      },
      daily: { ...def.daily, ...(parsed.daily || {}) },
      unlockedCars: Array.isArray(parsed.unlockedCars) && parsed.unlockedCars.length
        ? Array.from(new Set(['veloce', ...parsed.unlockedCars]))
        : ['veloce']
    };
  } catch {
    return getDefaultSave();
  }
}

export function persistSave(save) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

export function getTodayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function getCarById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}

export function getPaintById(id) {
  return PAINT_SWATCHES.find((p) => p.id === id) || PAINT_SWATCHES[0];
}
