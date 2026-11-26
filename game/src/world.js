// Sky Courier — the archipelago: islands, runway, rings and cargo target.
// One clear job: describe the world. terrainHeight(x, z) is the single source
// of truth used by both the renderer (mesh) and the physics (collisions).

import { CONFIG } from './config.js';
import { createFbm } from './random.js';

// Island blobs: { x, z, radius, peak }. The runway island is the big flat one.
export const ISLANDS = [
  { x: 0, z: 1150, radius: 620, peak: 26 }, // runway island (home base)
  { x: -780, z: 350, radius: 420, peak: 150 }, // twin-peak volcano island
  { x: -720, z: -650, radius: 380, peak: 120 },
  { x: 760, z: -350, radius: 430, peak: 175 }, // tall mountain island
  { x: 820, z: 750, radius: 330, peak: 95 },
  { x: -250, z: -1250, radius: 300, peak: 80 },
  { x: 350, z: -1150, radius: 260, peak: 60 },
  { x: -1350, z: -250, radius: 300, peak: 110 },
  { x: 1350, z: -50, radius: 280, peak: 70 },
  { x: 150, z: 300, radius: 150, peak: 22 }, // small sandy islets
  { x: -450, z: 1050, radius: 140, peak: 18 },
  { x: 620, z: 1450, radius: 160, peak: 24 },
];

// Runway: a flattened strip on the home island, heading north (+z).
export const RUNWAY = {
  x: 0,
  z: 1150,
  length: 560,
  width: 56,
  heading: 0, // along +z
  height: 6, // flattened plateau height
};

// Cargo drop target: a marked circle on the grass east of the runway.
export const CARGO_TARGET = { x: 320, z: 950, radius: CONFIG.CARGO_TARGET_RADIUS };

// Flight path: start in the south, rings arc toward the runway island.
export const START = { x: 0, y: 260, z: -1500, heading: 0 };

// Rings along the route: position, altitude and facing (normal = flight direction).
export function buildRings() {
  const defs = [
    { x: 0, y: 250, z: -1050, tilt: 0 },
    { x: -260, y: 210, z: -620, tilt: 0.35 },
    { x: -560, y: 240, z: -180, tilt: -0.3 },
    { x: -300, y: 190, z: 320, tilt: 0.4 },
    { x: 60, y: 170, z: 760, tilt: -0.2 },
  ];
  return defs.map((d, i) => ({
    index: i,
    x: d.x,
    y: d.y,
    z: d.z,
    radius: CONFIG.RING_RADIUS,
    // Ring plane normal: mostly along the route, tilted a little for style.
    nx: Math.sin(d.tilt),
    ny: 0,
    nz: Math.cos(d.tilt),
    passed: false,
    missed: false,
  }));
}

const fbm = createFbm(20261126);

function smoothstep(a, b, t) {
  const x = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

// Distance from a point to the runway rectangle (in the runway's frame).
function runwayDistance(x, z) {
  const dx = Math.abs(x - RUNWAY.x);
  const dz = Math.abs(z - RUNWAY.z);
  const ox = Math.max(0, dx - RUNWAY.width / 2);
  const oz = Math.max(0, dz - RUNWAY.length / 2);
  return Math.hypot(ox, oz);
}

// Terrain height in metres. Sea floor sits at -25; islands rise above 0.
export function terrainHeight(x, z) {
  let h = -25;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z) / isl.radius;
    if (d >= 1.2) continue;
    const fall = 1 - smoothstep(0.55, 1.0, d);
    const detail = 1 + 0.35 * fbm(x * 0.004 + isl.x, z * 0.004 + isl.z, 3);
    h += isl.peak * fall * fall * detail;
  }
  // Rolling detail everywhere, stronger on land.
  h += 6 * fbm(x * 0.01, z * 0.01, 3) * Math.max(0, Math.min(1, (h + 25) / 60));
  // Flatten the runway plateau so landings are fair.
  const rd = runwayDistance(x, z);
  const flat = 1 - smoothstep(40, 220, rd);
  h = h * (1 - flat) + RUNWAY.height * flat;
  return h;
}

// Colour of the terrain at a height, with a little noise variation.
// Returns [r, g, b] in 0..1.
export function terrainColor(x, z, h) {
  const v = fbm(x * 0.05, z * 0.05, 2) * 0.08;
  if (h < 1.5) return [0.86 + v, 0.78 + v, 0.55 + v]; // sand
  if (h < 45) return [0.32 + v, 0.55 + v, 0.24 + v]; // grass
  if (h < 95) return [0.25 + v, 0.45 + v, 0.20 + v]; // deep green
  if (h < 140) return [0.45 + v, 0.38 + v, 0.32 + v]; // rock
  return [0.88 + v, 0.88 + v, 0.9 + v]; // snow caps
}

// Build the terrain mesh (positions, colours, indices) for the renderer.
export function buildTerrainMesh() {
  const N = CONFIG.TERRAIN_GRID;
  const W = CONFIG.WORLD;
  const step = (2 * W) / N;
  const positions = [];
  const colors = [];
  const indices = [];
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -W + i * step;
      const z = -W + j * step;
      const h = terrainHeight(x, z);
      positions.push(x, h, z);
      const c = terrainColor(x, z, h);
      colors.push(c[0], c[1], c[2]);
    }
  }
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i;
      const b = a + 1;
      const c = a + N + 1;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  return {
    positions: new Float32Array(positions),
    colors: new Float32Array(colors),
    indices: new Uint16Array(indices),
  };
}
