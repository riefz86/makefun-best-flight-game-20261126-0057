// Sky Courier — keyboard and mouse input.
// One clear job: turn raw key/mouse events into one clean input snapshot
// the physics and the menus both read. No game logic lives here.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    pitchUp: false,
    pitchDown: false,
    rollLeft: false,
    rollRight: false,
    throttleUp: false,
    throttleDown: false,
    // Edge-triggered actions, consumed once by main.js each frame.
    dropPressed: false,
    pausePressed: false,
    restartPressed: false,
    startPressed: false,
    mutePressed: false,
    mouseX: 0,
    mouseY: 0,
    mouseClicked: false,
    clickX: 0,
    clickY: 0,
  };

  function refresh() {
    input.pitchUp = keys.has('ArrowUp') || keys.has('KeyW');
    input.pitchDown = keys.has('ArrowDown') || keys.has('KeyS');
    input.rollLeft = keys.has('ArrowLeft') || keys.has('KeyA');
    input.rollRight = keys.has('ArrowRight') || keys.has('KeyD');
    input.throttleUp = keys.has('ShiftLeft') || keys.has('ShiftRight');
    input.throttleDown = keys.has('ControlLeft') || keys.has('ControlRight');
  }

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    refresh();
    if (e.code === 'Space') {
      input.dropPressed = true;
      e.preventDefault();
    }
    if (e.code === 'KeyP' || e.code === 'Escape') input.pausePressed = true;
    if (e.code === 'KeyR') input.restartPressed = true;
    if (e.code === 'Enter') input.startPressed = true;
    if (e.code === 'KeyM') input.mutePressed = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    refresh();
  });
  window.addEventListener('blur', () => {
    keys.clear();
    refresh();
  });

  canvas.addEventListener('mousemove', (e) => {
    const r = canvas.getBoundingClientRect();
    input.mouseX = e.clientX - r.left;
    input.mouseY = e.clientY - r.top;
  });
  canvas.addEventListener('click', (e) => {
    const r = canvas.getBoundingClientRect();
    input.clickX = e.clientX - r.left;
    input.clickY = e.clientY - r.top;
    input.mouseClicked = true;
  });

  // Called once per frame by main.js after it has read the edge flags.
  input.consumeEdges = function consumeEdges() {
    input.dropPressed = false;
    input.pausePressed = false;
    input.restartPressed = false;
    input.startPressed = false;
    input.mutePressed = false;
    input.mouseClicked = false;
  };

  return input;
}
