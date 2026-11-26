// Sky Courier — flight model: throttle, pitch, roll, lift/stall, fuel, damage.
// One clear job: turn control input + time into a new aircraft state.
// Pure logic: no rendering, no DOM, no audio here.

import { CONFIG, MISSION_NAMES } from './config.js';
import { START, RUNWAY, CARGO_TARGET, buildRings, terrainHeight } from './world.js';

export function createInitialState() {
  return {
    phase: 'title', // title | flying | paused | crashed | landed | won
    time: 0,
    score: 0,
    mission: 0, // 0 rings, 1 cargo, 2 landing
    message: '',
    messageUntil: 0,
    plane: {
      x: START.x,
      y: START.y,
      z: START.z,
      heading: START.heading,
      pitch: 0,
      roll: 0,
      speed: 55,
      throttle: CONFIG.CRUISE_THROTTLE,
      fuel: CONFIG.FUEL_START,
      damage: 0,
    },
    rings: buildRings(),
    ringsCollected: 0,
    cargoLeft: CONFIG.CARGO_CRATES,
    cargoDrops: [], // {x, y, z, vy, landed, accuracy}
    cargoBest: null, // best drop accuracy in metres
    landed: false,
    crashReason: '',
    winBreakdown: null,
    // Landing quality, filled on touchdown.
    landingQuality: 0,
  };
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function setMessage(state, text, seconds) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

// Advance the simulation by dt seconds. `input` is the live input snapshot.
export function stepPhysics(state, input, dt) {
  const p = state.plane;
  if (state.phase !== 'flying') return;

  state.time += dt;

  // --- Throttle -----------------------------------------------------------
  if (input.throttleUp) p.throttle = clamp(p.throttle + dt * 0.7, 0, 1);
  if (input.throttleDown) p.throttle = clamp(p.throttle - dt * 0.7, 0, 1);
  if (p.fuel <= 0) p.throttle = 0; // out of fuel: glide only

  // --- Attitude -----------------------------------------------------------
  const pitchIn = (input.pitchUp ? 1 : 0) - (input.pitchDown ? 1 : 0);
  const rollIn = (input.rollRight ? 1 : 0) - (input.rollLeft ? 1 : 0);
  p.pitch = clamp(
    p.pitch + pitchIn * CONFIG.PITCH_RATE * dt,
    -CONFIG.MAX_PITCH,
    CONFIG.MAX_PITCH,
  );
  // Stick released: ease back toward level flight, gently.
  if (pitchIn === 0) p.pitch *= Math.max(0, 1 - dt * 0.6);
  const targetRoll = rollIn * CONFIG.MAX_ROLL;
  p.roll += (targetRoll - p.roll) * Math.min(1, dt * 4);
  // Banked turn: heading follows roll, faster at higher speed.
  p.heading += -p.roll * CONFIG.TURN_RATE * p.speed * dt * 0.16;

  // --- Speed, lift and stall ----------------------------------------------
  const targetSpeed = p.throttle * CONFIG.MAX_SPEED;
  const accel = p.speed < targetSpeed ? 6 : 9; // drag bites harder than thrust
  p.speed += clamp(targetSpeed - p.speed, -accel * dt, accel * dt);
  if (p.fuel <= 0) p.speed = Math.max(0, p.speed - 4 * dt);

  const stalled = p.speed < CONFIG.STALL_SPEED;
  let vy = p.speed * Math.sin(p.pitch);
  if (stalled) vy -= (CONFIG.STALL_SPEED - p.speed) * 0.55; // sink when slow
  if (p.speed < 8) vy -= 3; // almost stopped: fall

  // --- Position -------------------------------------------------------------
  const fx = Math.sin(p.heading);
  const fz = Math.cos(p.heading);
  p.x += fx * p.speed * dt;
  p.z += fz * p.speed * dt;
  p.y += vy * dt;
  // Soft world edge: steer the pilot back instead of a hard wall.
  const edge = 1900;
  if (Math.abs(p.x) > edge || Math.abs(p.z) > edge) {
    setMessage(state, 'BALIK — BATAS WILAYAH!', 1.2);
    p.heading += Math.PI * dt * 0.4;
  }

  // --- Fuel -----------------------------------------------------------------
  p.fuel = Math.max(
    0,
    p.fuel - (CONFIG.FUEL_BURN_BASE + CONFIG.FUEL_BURN_THROTTLE * p.throttle) * dt,
  );
  if (p.fuel <= 0 && state.messageUntil < state.time) {
    setMessage(state, 'BAHAN BAKAR HABIS — MELUNCUR!', 2);
  }

  // --- Cargo in flight -------------------------------------------------------
  for (const c of state.cargoDrops) {
    if (c.landed) continue;
    c.vy -= 9.8 * dt;
    c.y += c.vy * dt;
    const ground = terrainHeight(c.x, c.z);
    if (c.y <= ground + 1) {
      c.y = ground + 1;
      c.landed = true;
      c.accuracy = Math.hypot(c.x - CARGO_TARGET.x, c.z - CARGO_TARGET.z);
      if (state.cargoBest === null || c.accuracy < state.cargoBest) {
        state.cargoBest = c.accuracy;
      }
      const pts = Math.max(0, Math.round(CONFIG.SCORE_CARGO_MAX * (1 - c.accuracy / 120)));
      state.score += pts;
      setMessage(
        state,
        c.accuracy <= CARGO_TARGET.radius
          ? `KARGO TEPAT SASARAN! +${pts} poin`
          : `Kargo mendarat ${Math.round(c.accuracy)} m dari target (+${pts})`,
        3,
      );
      if (state.mission === 1 && c.accuracy <= CARGO_TARGET.radius) {
        advanceMission(state);
      }
    }
  }

  // --- Rings ------------------------------------------------------------------
  if (state.mission === 0) checkRings(state);

  // --- Terrain / landing -------------------------------------------------------
  const ground = terrainHeight(p.x, p.z);
  const onRunway =
    Math.abs(p.x - RUNWAY.x) <= RUNWAY.width / 2 &&
    Math.abs(p.z - RUNWAY.z) <= RUNWAY.length / 2;
  const heightAboveGround = p.y - ground;

  if (heightAboveGround <= 0.5) {
    const sinkRate = -vy;
    const gentle =
      onRunway &&
      p.speed <= CONFIG.LAND_MAX_SPEED &&
      Math.abs(p.pitch) <= CONFIG.LAND_MAX_PITCH &&
      sinkRate <= CONFIG.LAND_MAX_SINK;
    if (state.mission === 2 && gentle) {
      landPlane(state, sinkRate);
      return;
    }
    if (onRunway && gentle && state.mission !== 2) {
      // Touch-and-go on the runway before the landing mission: allow it.
      p.y = ground + 0.6;
      p.speed = Math.max(18, p.speed * 0.985);
      return;
    }
    crashPlane(state, onRunway ? 'MENDARAT TERLALU KERAS DI RUNWAY' : 'MENABRAK TERRAIN');
    return;
  }

  // Low over the runway during the landing mission: show the flare hint.
  if (state.mission === 2 && onRunway && heightAboveGround < 40 && state.messageUntil < state.time) {
    setMessage(state, 'FLARE! Angkat hidung sedikit, turun pelan…', 1.5);
  }
}

function checkRings(state) {
  const p = state.plane;
  const ring = state.rings[state.ringsCollected];
  if (!ring) return;
  // Signed distance of the plane from the ring plane, along the ring normal.
  const dx = p.x - ring.x;
  const dy = p.y - ring.y;
  const dz = p.z - ring.z;
  const along = dx * ring.nx + dy * ring.ny + dz * ring.nz;
  // Plane just crossed the ring plane going forward.
  if (along > 0 && !ring.crossed) {
    ring.crossed = true;
    const radial = Math.sqrt(
      Math.max(0, dx * dx + dy * dy + dz * dz - along * along),
    );
    if (radial <= ring.radius) {
      ring.passed = true;
      state.ringsCollected += 1;
      state.score += CONFIG.SCORE_RING;
      setMessage(
        state,
        `RING ${state.ringsCollected}/${CONFIG.RING_COUNT} — +${CONFIG.SCORE_RING}`,
        2,
      );
      if (state.ringsCollected >= CONFIG.RING_COUNT) advanceMission(state);
    } else {
      ring.missed = true;
      state.ringsCollected += 1; // move on to the next ring
      state.plane.damage = Math.min(
        CONFIG.DAMAGE_MAX,
        state.plane.damage + CONFIG.DAMAGE_MISSED_RING,
      );
      setMessage(
        state,
        `RING TERLEWAT! Lambung rusak +${CONFIG.DAMAGE_MISSED_RING}%`,
        2.5,
      );
      if (state.plane.damage >= CONFIG.DAMAGE_MAX) {
        crashPlane(state, 'LAMBUNG HANCUR');
        return;
      }
      if (state.ringsCollected >= CONFIG.RING_COUNT) advanceMission(state);
    }
  }
}

function advanceMission(state) {
  state.mission += 1;
  if (state.mission <= 2) {
    setMessage(state, `${MISSION_NAMES[state.mission]} — ${state.mission === 1 ? 'cari lingkaran kuning di samping runway' : 'arahkan ke runway, turun pelan'}`, 3.5);
  }
}

function landPlane(state, sinkRate) {
  const p = state.plane;
  const speedScore = 1 - clamp(p.speed / CONFIG.LAND_MAX_SPEED, 0, 1) * 0.5;
  const softScore = 1 - clamp(sinkRate / CONFIG.LAND_MAX_SINK, 0, 1) * 0.5;
  state.landingQuality = Math.round((speedScore * 0.5 + softScore * 0.5) * 100);
  const pts = Math.round(CONFIG.SCORE_LAND_MAX * (state.landingQuality / 100));
  state.score += pts;
  const timeBonus = Math.max(0, CONFIG.SCORE_TIME_BONUS - Math.round(state.time * 1.5));
  state.score += timeBonus;
  state.landed = true;
  state.phase = 'won';
  state.winBreakdown = {
    rings: state.rings.filter((r) => r.passed).length * CONFIG.SCORE_RING,
    cargo: state.cargoBest === null ? 0 : Math.max(0, Math.round(CONFIG.SCORE_CARGO_MAX * (1 - state.cargoBest / 120))),
    landing: pts,
    timeBonus,
    total: state.score,
    time: state.time,
    fuelLeft: Math.round(p.fuel),
  };
}

function crashPlane(state, reason) {
  state.phase = 'crashed';
  state.crashReason = reason;
}

// Drop one cargo crate from the plane (mission 2).
export function dropCargo(state) {
  if (state.phase !== 'flying' || state.mission !== 1) return false;
  if (state.cargoLeft <= 0) return false;
  const p = state.plane;
  state.cargoLeft -= 1;
  state.cargoDrops.push({
    x: p.x,
    y: p.y - 2,
    z: p.z,
    vy: 0,
    landed: false,
    accuracy: null,
  });
  setMessage(state, `Kargo dijatuhkan! Sisa peti: ${state.cargoLeft}`, 1.5);
  return true;
}

// Start a fresh flight from the title screen.
export function startFlight(state) {
  const fresh = createInitialState();
  Object.assign(state, fresh);
  state.phase = 'flying';
}
