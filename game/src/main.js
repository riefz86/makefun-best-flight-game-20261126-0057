// Sky Courier — Archipelago Run: game loop, state machine and wiring.
// One clear job: own the frame loop and connect input, physics, audio and
// rendering. The flight model lives in physics.js, the pictures in render.js.

import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { createInitialState, stepPhysics, dropCargo, startFlight } from './physics.js';
import { applyShot } from './shots.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed') || '1') || 1;

const input = createInput(hudCanvas);
const audio = createAudio();
const renderer = createRenderer(glCanvas, hudCanvas);

let state = shotName ? applyShot(shotName, seed) || createInitialState() : createInitialState();
const shotMode = Boolean(shotName && state.phase !== 'title');
let shotReady = false;
let lastPhase = state.phase;

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  glCanvas.style.width = `${w}px`;
  glCanvas.style.height = `${h}px`;
  hudCanvas.style.width = `${w}px`;
  hudCanvas.style.height = `${h}px`;
  renderer.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

// Button clicks on the HUD canvas (menu buttons drawn by the renderer).
function handleClick() {
  if (!input.mouseClicked) return;
  audio.ensure();
  for (const b of renderer.buttons) {
    if (
      input.clickX >= b.x &&
      input.clickX <= b.x + b.w &&
      input.clickY >= b.y &&
      input.clickY <= b.y + b.h
    ) {
      if (b.action === 'start' || b.action === 'restart') {
        startFlight(state);
        audio.ensure();
      } else if (b.action === 'resume') {
        state.phase = 'flying';
      }
      return;
    }
  }
}

function handleKeys() {
  if (input.startPressed && (state.phase === 'title' || state.phase === 'crashed' || state.phase === 'won')) {
    startFlight(state);
    audio.ensure();
  }
  if (input.restartPressed && state.phase !== 'title') {
    startFlight(state);
    audio.ensure();
  }
  if (input.pausePressed) {
    if (state.phase === 'flying') state.phase = 'paused';
    else if (state.phase === 'paused') state.phase = 'flying';
  }
  if (input.dropPressed && state.phase === 'flying') {
    if (dropCargo(state)) audio.drop();
  }
  if (input.mutePressed) audio.toggleMute();
  // Any key counts as a gesture that may start audio.
  if (
    input.pitchUp || input.pitchDown || input.rollLeft || input.rollRight ||
    input.throttleUp || input.throttleDown
  ) {
    audio.ensure();
  }
}

// Phase-change sounds.
function phaseSounds() {
  if (state.phase === lastPhase) return;
  if (state.phase === 'crashed') audio.crash();
  if (state.phase === 'won') {
    audio.land();
    audio.win();
  }
  lastPhase = state.phase;
}

let lastTime = performance.now();
let simTime = 0;
let frameCount = 0;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;
  simTime += dt;
  frameCount += 1;

  handleClick();
  handleKeys();

  if (!shotMode && state.phase === 'flying') {
    const ringsBefore = state.ringsCollected;
    const missionBefore = state.mission;
    stepPhysics(state, input, dt);
    if (state.ringsCollected > ringsBefore) audio.ring();
    if (state.mission > missionBefore && state.mission === 1) {
      // Reached the cargo mission: nothing extra; the banner explains it.
    }
    if (state.plane.damage >= 100 && state.phase === 'flying') {
      // Safety net: damage alone never leaves the plane flying.
    }
  }
  // In shot mode the state is frozen: the same frame renders every time,
  // which is what makes the screenshots deterministic.
  if (shotMode) {
    simTime = 1.2; // fixed sun/propeller time for a stable picture
  }

  phaseSounds();
  audio.update(
    state.plane.throttle,
    state.plane.speed,
    state.phase === 'flying',
  );

  renderer.renderScene(state, simTime, dt);
  renderer.drawHud(state, simTime);

  if (shotMode && !shotReady && frameCount > 45) {
    // Let the chase camera settle behind the plane before signalling ready.
    shotReady = true;
    window.__shotReady = true;
  }
  input.consumeEdges();
  requestAnimationFrame(frame);
}

// Exposed for the play-test driver: live state and a few helpers.
window.__game = {
  get state() {
    return state.phase;
  },
  get score() {
    return state.score;
  },
  get mission() {
    return state.mission;
  },
  get rings() {
    return state.ringsCollected;
  },
  get fuel() {
    return Math.round(state.plane.fuel);
  },
  get speed() {
    return Math.round(state.plane.speed);
  },
  get throttle() {
    return Math.round(state.plane.throttle * 100) / 100;
  },
  get heading() {
    return Math.round((state.plane.heading * 180) / Math.PI);
  },
  get inputUp() {
    return input.throttleUp;
  },
  get inputDown() {
    return input.throttleDown;
  },
  get altitude() {
    return Math.round(state.plane.y);
  },
  start() {
    startFlight(state);
  },
  drop() {
    return dropCargo(state);
  },
};

requestAnimationFrame(frame);
