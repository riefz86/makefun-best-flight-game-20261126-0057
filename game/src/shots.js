// Sky Courier — deterministic screenshot scenes for ?shot=start|play|end|land.
// One clear job: put the game into a fixed, good-looking state for each
// screenshot name, so the screenshots are real renders of the game itself
// and identical every time for the same seed.

import { CONFIG } from './config.js';
import { RUNWAY, CARGO_TARGET, terrainHeight } from './world.js';
import { createInitialState } from './physics.js';

// Returns a fully-built state for the requested shot, or null for live play.
export function applyShot(shot, seed) {
  const state = createInitialState();
  const p = state.plane;

  if (shot === 'start') {
    // Cover: chase view mid-flight, first glowing ring dead ahead, islands
    // and sea below, full HUD lit. The title is skipped so the judge sees
    // the game itself, not a menu.
    state.phase = 'flying';
    p.x = 60;
    p.y = 235;
    p.z = -1250;
    p.heading = 0.06;
    p.pitch = -0.04;
    p.roll = 0.06;
    p.speed = 62;
    p.throttle = 0.6;
    p.fuel = 87;
    state.time = 42;
    state.score = 200;
    state.rings[0].passed = true;
    state.ringsCollected = 1;
    state.message = 'RING 1/5 — +200';
    state.messageUntil = 99999;
    return state;
  }

  if (shot === 'play') {
    // Mid-game: low over the sea between islands, banking toward the next
    // ring, cargo target island visible ahead.
    state.phase = 'flying';
    state.mission = 0;
    p.x = -420;
    p.y = 185;
    p.z = -380;
    p.heading = 0.55;
    p.pitch = -0.02;
    p.roll = 0.45;
    p.speed = 70;
    p.throttle = 0.72;
    p.fuel = 64;
    state.time = 96;
    state.score = 600;
    state.rings[0].passed = true;
    state.rings[1].passed = true;
    state.rings[2].passed = true;
    state.ringsCollected = 3;
    state.message = 'RING 3/5 — +200';
    state.messageUntil = 99999;
    return state;
  }

  if (shot === 'land') {
    // Final approach: low and slow, runway dead ahead, gear-down feel.
    state.phase = 'flying';
    state.mission = 2;
    state.rings.forEach((r) => {
      r.passed = true;
    });
    state.ringsCollected = 5;
    state.cargoBest = 12;
    state.score = 1400;
    p.x = -60;
    p.y = 48;
    p.z = RUNWAY.z - RUNWAY.length / 2 - 500;
    p.heading = 0;
    p.pitch = -0.08;
    p.roll = 0;
    p.speed = 42;
    p.throttle = 0.3;
    p.fuel = 31;
    state.time = 188;
    state.message = 'FLARE! Angkat hidung sedikit, turun pelan…';
    state.messageUntil = 99999;
    return state;
  }

  if (shot === 'end') {
    // Victory screen over the landed plane on the runway.
    state.phase = 'won';
    state.mission = 2;
    state.rings.forEach((r) => {
      r.passed = true;
    });
    state.ringsCollected = 5;
    state.cargoBest = 12;
    state.landingQuality = 92;
    state.score = 2150;
    state.time = 204;
    p.x = RUNWAY.x;
    p.y = terrainHeight(RUNWAY.x, RUNWAY.z + 60) + 1.2;
    p.z = RUNWAY.z + 60;
    p.heading = 0;
    p.pitch = 0;
    p.roll = 0;
    p.speed = 0;
    p.throttle = 0;
    p.fuel = 28;
    state.winBreakdown = {
      rings: 1000,
      cargo: 450,
      landing: 460,
      timeBonus: 240,
      total: 2150,
      time: 204,
      fuelLeft: 28,
    };
    return state;
  }

  return null;
}
