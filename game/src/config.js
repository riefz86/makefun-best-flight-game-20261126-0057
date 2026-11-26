// Sky Courier — Archipelago Run: shared tuning constants.
// One clear job: every number the rest of the game agrees on lives here.
export const CONFIG = {
  // World size (metres). The archipelago spans [-WORLD, WORLD] on x and z.
  WORLD: 2000,
  SEA_LEVEL: 0,
  // Flight model.
  MAX_SPEED: 95, // m/s at full throttle
  STALL_SPEED: 26, // below this the plane sinks
  CRUISE_THROTTLE: 0.55,
  PITCH_RATE: 0.9, // rad/s at full stick
  ROLL_RATE: 1.6,
  MAX_PITCH: 0.55,
  MAX_ROLL: 1.1,
  TURN_RATE: 0.055, // heading change per unit roll and speed
  FUEL_START: 100,
  FUEL_BURN_BASE: 0.12, // per second
  FUEL_BURN_THROTTLE: 0.45, // per second at full throttle
  DAMAGE_MISSED_RING: 15,
  DAMAGE_MAX: 100,
  // Missions.
  RING_COUNT: 5,
  RING_RADIUS: 26,
  CARGO_CRATES: 3,
  CARGO_TARGET_RADIUS: 55,
  LAND_MAX_SPEED: 48,
  LAND_MAX_PITCH: 0.18,
  LAND_MAX_SINK: 6,
  // Scoring.
  SCORE_RING: 200,
  SCORE_CARGO_MAX: 500,
  SCORE_LAND_MAX: 500,
  SCORE_TIME_BONUS: 400,
  // Rendering.
  CAMERA_DISTANCE: 24,
  CAMERA_HEIGHT: 8,
  FOG_NEAR: 500,
  FOG_FAR: 3200,
  TERRAIN_GRID: 120,
};

export const MISSION_NAMES = [
  'MISI 1 — LEWATI RING',
  'MISI 2 — JATUHKAN KARGO',
  'MISI 3 — MENDARAT DI RUNWAY',
];

export const MISSION_HINTS = [
  'Terbang melewati 5 ring bercahaya. Jangan lewatkan ring — lambung rusak!',
  'Tekan SPASI di atas lingkaran target untuk menjatuhkan kargo. 3 peti tersedia.',
  'Turun pelan ke runway: kecepatan di bawah 48 m/s, hidung hampir datar.',
];
