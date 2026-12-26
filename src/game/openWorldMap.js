/**
 * Single Source of Truth for the Apex Bay Mini Open-World Map.
 * Shared by 3D geometry builder, collision checks, bridge elevation,
 * civilian AI traffic graph, optional missions, and live HUD minimap.
 */

export const OW_BOUNDS = { minX: -202, maxX: 218, minZ: -195, maxZ: 195 };
export const ROAD_HALF = 7.4; // 14.8m wide 2-lane bidirectional city avenues + shoulders
export const LANE_OFFSET = 3.5;

// Water bay channel dividing Downtown (west) from Scenic Coastal Highway (east)
export const BAY_WATER = { minX: 112, maxX: 160 };

// Bridge deck span along X at z = -84 and z = +84
export const BRIDGE_Z_LIST = [-84, 84];
export const BRIDGE_X_START = 94;
export const BRIDGE_X_END = 178;
export const BRIDGE_MAX_HEIGHT = 6.2;

// All straight road segments [x1, z1, x2, z2, halfWidth, kind]
// kind: 'city' | 'highway' | 'bridge' | 'shortcut'
export const ROAD_SEGMENTS = [
  // North-South City Avenues
  { x1: -168, z1: -84, x2: -168, z2: 84,  hw: 7.4, kind: 'city' },
  { x1: -84,  z1: -158, x2: -84, z2: 158, hw: 7.4, kind: 'city' },
  { x1: 0,    z1: -158, x2: 0,   z2: 158, hw: 7.8, kind: 'city' },
  { x1: 84,   z1: -158, x2: 84,  z2: 158, hw: 7.4, kind: 'city' },

  // East-West City Streets
  { x1: -168, z1: -84, x2: 84,  z2: -84, hw: 7.4, kind: 'city' },
  { x1: -168, z1: 0,   x2: 84,  z2: 0,   hw: 7.8, kind: 'city' },
  { x1: -168, z1: 84,  x2: 84,  z2: 84,  hw: 7.4, kind: 'city' },

  // North & South Outer Connectors
  { x1: -84,  z1: -158, x2: 84, z2: -158, hw: 7.4, kind: 'highway' },
  { x1: -84,  z1: 158,  x2: 84, z2: 158,  hw: 7.4, kind: 'highway' },

  // Arched Suspension Bridges connecting Downtown to East Coastal Highway
  { x1: 84, z1: -84, x2: 188, z2: -84, hw: 7.6, kind: 'bridge' },
  { x1: 84, z1: 84,  x2: 188, z2: 84,  hw: 7.6, kind: 'bridge' },

  // East Scenic Coastal Highway
  { x1: 188, z1: -84, x2: 188, z2: 84, hw: 8.6, kind: 'highway' },

  // Diagonal Palm Boulevard Shortcut cutting NW block (-84, 0) <-> (0, -84)
  { x1: -84, z1: 0, x2: 0, z2: -84, hw: 6.2, kind: 'shortcut' }
];

// Central Bay Park Plaza (drivable courtyard with central stone fountain!)
export const PARK_RECT = { minX: -74, maxX: -10, minZ: 10, maxZ: 74 };
export const FOUNTAIN = { x: -42, z: 42, radius: 7.2 };

// Key Signalized Intersections (for civilian traffic lights!)
export const SIGNAL_INTERSECTIONS = [
  { id: 'i_nw', x: -84, z: -84, phaseOffset: 0 },
  { id: 'i_n',  x: 0,   z: -84, phaseOffset: 6 },
  { id: 'i_ne', x: 84,  z: -84, phaseOffset: 3 },
  { id: 'i_w',  x: -84, z: 0,   phaseOffset: 5 },
  { id: 'i_c',  x: 0,   z: 0,   phaseOffset: 2 },
  { id: 'i_e',  x: 84,  z: 0,   phaseOffset: 7 },
  { id: 'i_sw', x: -84, z: 84,  phaseOffset: 4 },
  { id: 'i_s',  x: 0,   z: 84,  phaseOffset: 1 },
  { id: 'i_se', x: 84,  z: 84,  phaseOffset: 8 }
];

const CYCLE_SEC = 14.0;
/**
 * Returns traffic light state at an intersection for a given axis ('ns' | 'ew').
 * Returns 'green' | 'amber' | 'red'.
 */
export function getTrafficLightState(intersection, timeSec, axis) {
  const t = (timeSec + intersection.phaseOffset) % CYCLE_SEC;
  const nsPeriod = CYCLE_SEC * 0.5;
  if (axis === 'ns') {
    if (t < nsPeriod - 1.6) return 'green';
    if (t < nsPeriod) return 'amber';
    return 'red';
  } else {
    if (t < nsPeriod) return 'red';
    if (t < CYCLE_SEC - 1.6) return 'green';
    return 'amber';
  }
}

/**
 * Smooth arched bridge deck height at (x, z). Returns 0 on flat city/highway/park.
 */
export function getGroundHeight(x, z) {
  if (x > BRIDGE_X_START && x < BRIDGE_X_END) {
    for (const bz of BRIDGE_Z_LIST) {
      if (Math.abs(z - bz) < 10.5) {
        const u = (x - BRIDGE_X_START) / (BRIDGE_X_END - BRIDGE_X_START); // 0..1
        return Math.sin(u * Math.PI) * BRIDGE_MAX_HEIGHT;
      }
    }
  }
  return 0;
}

/**
 * True if (x, z) is over the open water bay (and NOT on one of the bridge decks).
 */
export function isInWater(x, z) {
  if (x > BAY_WATER.minX - 2 && x < BAY_WATER.maxX + 2) {
    for (const bz of BRIDGE_Z_LIST) {
      if (Math.abs(z - bz) < 9.5) return false;
    }
    return true;
  }
  return false;
}

/**
 * Distance from point (x, z) to road segment [x1,z1]-[x2,z2]
 */
function distToSegment(x, z, seg) {
  const dx = seg.x2 - seg.x1;
  const dz = seg.z2 - seg.z1;
  const lenSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - seg.x1) * dx + (z - seg.z1) * dz) / lenSq));
  const px = seg.x1 + t * dx;
  const pz = seg.z1 + t * dz;
  return Math.hypot(x - px, z - pz);
}

/**
 * Returns true if point (x, z) sits on paved asphalt road or drivable park plaza.
 */
export function isOnRoad(x, z) {
  for (const seg of ROAD_SEGMENTS) {
    if (distToSegment(x, z, seg) <= seg.hw + 0.6) return true;
  }
  if (x >= PARK_RECT.minX && x <= PARK_RECT.maxX && z >= PARK_RECT.minZ && z <= PARK_RECT.maxZ) {
    return true;
  }
  return false;
}

/**
 * Returns human-readable zone name for HUD display.
 */
export function getZoneName(x, z) {
  if (x > BRIDGE_X_START && x < BRIDGE_X_END) {
    if (Math.abs(z + 84) < 12) return 'NORTH BRIDGE';
    if (Math.abs(z - 84) < 12) return 'SOUTH BRIDGE';
  }
  if (x >= 160) return 'EAST HIGHWAY';
  if (x >= PARK_RECT.minX && x <= PARK_RECT.maxX && z >= PARK_RECT.minZ && z <= PARK_RECT.maxZ) {
    return 'CENTRAL PARK';
  }
  if (x < -90) return 'WEST BOULEVARD';
  if (z < -90) return 'NORTH EXPRESS';
  if (z > 90) return 'SOUTH PROMENADE';
  if (x > -84 && x < 0 && z > -84 && z < 0) return 'PALM SHORTCUT';
  return 'DOWNTOWN CITY';
}

// Solid buildings placed strictly inside block interiors (never blocking roads/bridges!)
export const BUILDINGS = [
  // NE Downtown Towers (x: 16..68, z: -68..-16)
  { x: 42, z: -42, w: 30, d: 30, h: 42, variant: 0 },
  // SE Downtown Towers (x: 16..68, z: 16..68)
  { x: 42, z: 42,  w: 28, d: 28, h: 34, variant: 1 },
  // North Downtown Block (x: -66..-18, z: -140..-102)
  { x: -42, z: -121, w: 36, d: 24, h: 28, variant: 2 },
  // North-East Downtown Block (x: 18..66, z: -140..-102)
  { x: 42, z: -121, w: 34, d: 24, h: 38, variant: 0 },
  // South Downtown Block (x: -66..-18, z: 102..140)
  { x: -42, z: 121, w: 36, d: 24, h: 25, variant: 1 },
  // South-East Downtown Block (x: 18..66, z: 102..140)
  { x: 42, z: 121, w: 32, d: 24, h: 31, variant: 2 },
  // West Block North (x: -148..-104, z: -64..-20)
  { x: -126, z: -42, w: 26, d: 28, h: 22, variant: 1 },
  // West Block South (x: -148..-104, z: 20..64)
  { x: -126, z: 42,  w: 28, d: 26, h: 26, variant: 0 },
  // Far West Edge Accents (outside road -168)
  { x: -189, z: -42, w: 18, d: 34, h: 24, variant: 2 },
  { x: -189, z: 42,  w: 18, d: 32, h: 20, variant: 1 },
  // Decorative East Coastal Resort Towers (east of highway x = 188)
  { x: 209, z: -44, w: 16, d: 26, h: 26, variant: 0 },
  { x: 209, z: 44,  w: 16, d: 26, h: 22, variant: 2 }
];

// Closed civilian traffic patrol loops (right-hand lane offsets applied dynamically!)
export const TRAFFIC_LOOPS = [
  // Loop 1: Full Grand Coastal Highway + Bridges + Downtown West
  [
    { x: 0,   z: 84 },
    { x: 84,  z: 84 },
    { x: 188, z: 84 },
    { x: 188, z: -84 },
    { x: 84,  z: -84 },
    { x: 0,   z: -84 },
    { x: 0,   z: 0 }
  ],
  // Loop 2: Reverse Grand Coastal Loop (opposing bridge & highway traffic!)
  [
    { x: 84,  z: -84 },
    { x: 188, z: -84 },
    { x: 188, z: 84 },
    { x: 84,  z: 84 },
    { x: 84,  z: 0 }
  ],
  // Loop 3: Downtown Inner East Loop
  [
    { x: 0,  z: -84 },
    { x: 84, z: -84 },
    { x: 84, z: 84 },
    { x: 0,  z: 84 }
  ],
  // Loop 4: Downtown West & North-South Avenue Loop
  [
    { x: -84,  z: -84 },
    { x: 0,    z: -84 },
    { x: 0,    z: 0 },
    { x: -84,  z: 0 }
  ],
  // Loop 5: West Ring + South Avenue Loop
  [
    { x: -168, z: -84 },
    { x: -84,  z: -84 },
    { x: -84,  z: 84 },
    { x: -168, z: 84 }
  ],
  // Loop 6: North Express Outer Loop
  [
    { x: -84, z: -158 },
    { x: 84,  z: -158 },
    { x: 84,  z: -84 },
    { x: -84, z: -84 }
  ],
  // Loop 7: South Promenade Outer Loop
  [
    { x: 84,  z: 158 },
    { x: -84, z: 158 },
    { x: -84, z: 84 },
    { x: 84,  z: 84 }
  ]
];

// Optional Speed Trap Gates (drive through fast for bonus coins!)
export const SPEED_TRAPS = [
  { id: 'st_east',   x: 188, z: 0,    angle: 0,            targetKmh: 190, reward: 220, label: 'COASTAL STRAIGHT' },
  { id: 'st_nbridge',x: 136, z: -84,  angle: Math.PI / 2,  targetKmh: 165, reward: 180, label: 'NORTH BRIDGE' },
  { id: 'st_sbridge',x: 136, z: 84,   angle: Math.PI / 2,  targetKmh: 165, reward: 180, label: 'SOUTH BRIDGE' },
  { id: 'st_main',   x: 0,   z: -42,  angle: 0,            targetKmh: 155, reward: 160, label: 'DOWNTOWN AVE' }
];

// Optional Checkpoint Sprint Route (triggered by driving through the glowing Start beacon or clicking Mission!)
export const SPRINT_CHECKPOINTS = [
  { x: 0,    z: -42,  label: 'CITY START' },
  { x: 0,    z: -158, label: 'NORTH EXPRESS' },
  { x: 136,  z: -84,  label: 'NORTH BRIDGE' },
  { x: 188,  z: 0,    label: 'COASTAL STRAIGHT' },
  { x: 136,  z: 84,   label: 'SOUTH BRIDGE' },
  { x: -42,  z: 62,   label: 'CENTRAL PARK' }
];

// Collectible Coins scattered across interesting landmarks
export const WORLD_COINS = [
  { x: -42, z: -42 }, { x: -24, z: -60 }, { x: -60, z: -24 }, // Diagonal Palm Shortcut
  { x: -42, z: 22 },  { x: -22, z: 42 },  { x: -62, z: 42 },  { x: -42, z: 62 }, // Park Fountain ring
  { x: 122, z: -84 }, { x: 150, z: -84 }, // North Bridge
  { x: 122, z: 84 },  { x: 150, z: 84 },  // South Bridge
  { x: 188, z: -36 }, { x: 188, z: 0 },   { x: 188, z: 36 },  // East Coastal Highway
  { x: -168, z: 0 },  { x: 0, z: -158 },  { x: 0, z: 158 },   { x: 84, z: 0 }
];

/**
 * Normalizes any world (x, z) to [0..100] SVG minimap coordinates.
 */
export function toWorldMinimap(x, z) {
  const spanX = OW_BOUNDS.maxX - OW_BOUNDS.minX;
  const spanZ = OW_BOUNDS.maxZ - OW_BOUNDS.minZ;
  const span = Math.max(spanX, spanZ);
  const offX = (span - spanX) * 0.5;
  const offZ = (span - spanZ) * 0.5;
  return {
    x: 4 + ((x - OW_BOUNDS.minX + offX) / span) * 92,
    y: 4 + ((z - OW_BOUNDS.minZ + offZ) / span) * 92
  };
}
