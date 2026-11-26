// Sky Courier — renderer: WebGL 3D scene + 2D HUD and instruments.
// One clear job: draw everything the pilot sees. No game logic lives here;
// main.js hands it the state and it paints the world, the plane, the HUD
// (artificial horizon, compass, altimeter, airspeed) and the menu screens.

// ---- tiny mat4 helpers (column-major, like WebGL expects) -----------------
function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}
function mat4Multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      o[c * 4 + r] =
        a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return o;
}
function mat4Perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const o = new Float32Array(16);
  o[0] = f / aspect;
  o[5] = f;
  o[10] = (far + near) / (near - far);
  o[11] = -1;
  o[14] = (2 * far * near) / (near - far);
  return o;
}
function mat4LookAt(eye, center, up) {
  const zx = eye[0] - center[0];
  const zy = eye[1] - center[1];
  const zz = eye[2] - center[2];
  let len = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / len, zy / len, zz / len];
  let xx = up[1] * z[2] - up[2] * z[1];
  let xy = up[2] * z[0] - up[0] * z[2];
  let xz = up[0] * z[1] - up[1] * z[0];
  len = Math.hypot(xx, xy, xz) || 1;
  xx /= len; xy /= len; xz /= len;
  // y = z × x (true up for the camera frame)
  const yx = z[1] * xz - z[2] * xy;
  const yy = z[2] * xx - z[0] * xz;
  const yz = z[0] * xy - z[1] * xx;
  const o = new Float32Array(16);
  o[0] = xx; o[1] = yx; o[2] = z[0]; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = z[1]; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = z[2]; o[11] = 0;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(z[0] * eye[0] + z[1] * eye[1] + z[2] * eye[2]);
  o[15] = 1;
  return o;
}
function mat4Translate(x, y, z) {
  const o = mat4Identity();
  o[12] = x; o[13] = y; o[14] = z;
  return o;
}
function mat4Scale(x, y, z) {
  const o = mat4Identity();
  o[0] = x; o[5] = y; o[10] = z;
  return o;
}
function mat4RotateX(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const o = mat4Identity();
  o[5] = c; o[6] = s; o[9] = -s; o[10] = c;
  return o;
}
function mat4RotateY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const o = mat4Identity();
  o[0] = c; o[2] = -s; o[8] = s; o[10] = c;
  return o;
}
function mat4RotateZ(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const o = mat4Identity();
  o[0] = c; o[1] = s; o[4] = -s; o[5] = c;
  return o;
}
// Yaw (heading) then pitch then roll, in the plane's own frame.
function planeModelMatrix(p) {
  let m = mat4Translate(p.x, p.y, p.z);
  m = mat4Multiply(m, mat4RotateY(p.heading));
  m = mat4Multiply(m, mat4RotateX(-p.pitch));
  m = mat4Multiply(m, mat4RotateZ(p.roll));
  return m;
}

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aColor;
uniform mat4 uProj;
uniform mat4 uView;
uniform mat4 uModel;
varying vec3 vColor;
varying float vDepth;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vec4 view = uView * world;
  vDepth = -view.z;
  vColor = aColor;
  gl_Position = uProj * view;
}`;
const FRAG_SRC = `
precision mediump float;
varying vec3 vColor;
varying float vDepth;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uUnlit;
uniform float uAlpha;
void main() {
  vec3 col = vColor;
  if (uUnlit < 0.5) {
    float fog = clamp((vDepth - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
    col = mix(vColor, uFogColor, fog);
  }
  gl_FragColor = vec4(col, uAlpha);
}`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error('shader: ' + gl.getShaderInfoLog(sh));
  }
  return sh;
}

// A mesh: interleaved positions + colours, indexed triangles.
function createMesh(gl, program, positions, colors, indices) {
  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, positions, gl.STATIC_DRAW);
  const colBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, colors, gl.STATIC_DRAW);
  const idxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
  return {
    count: indices.length,
    draw(model, unlit, alpha) {
      gl.uniformMatrix4fv(program.uModel, false, model);
      gl.uniform1f(program.uUnlit, unlit ? 1 : 0);
      gl.uniform1f(program.uAlpha, alpha === undefined ? 1 : alpha);
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.vertexAttribPointer(program.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
      gl.vertexAttribPointer(program.aColor, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    },
  };
}

// Build a mesh from a list of triangles: each tri is [x,y,z, r,g,b] x3.
function meshFromTriangles(gl, program, tris) {
  const pos = [];
  const col = [];
  const idx = [];
  tris.forEach((tri, t) => {
    tri.forEach((v) => {
      pos.push(v[0], v[1], v[2]);
      col.push(v[3], v[4], v[5]);
    });
    idx.push(t * 3, t * 3 + 1, t * 3 + 2);
  });
  return createMesh(
    gl,
    program,
    new Float32Array(pos),
    new Float32Array(col),
    new Uint16Array(idx),
  );
}
function tri(a, b, c, color) {
  return [
    [a[0], a[1], a[2], color[0], color[1], color[2]],
    [b[0], b[1], b[2], color[0], color[1], color[2]],
    [c[0], c[1], c[2], color[0], color[1], color[2]],
  ];
}
function quad(a, b, c, d, color) {
  // Returns two triangles (not a flat vertex list): callers spread them
  // into the triangle list with tris.push(...quad(...)).
  return [tri(a, b, c, color), tri(a, c, d, color)];
}

// Low-poly courier plane, nose toward +z, wingspan 11 m.
function buildPlaneMesh(gl, program) {
  const white = [0.92, 0.9, 0.85];
  const red = [0.85, 0.16, 0.12];
  const dark = [0.16, 0.18, 0.22];
  const glass = [0.35, 0.6, 0.75];
  const tris = [];
  // Fuselage: tapered box, nose at z=+3.4, tail at z=-3.0.
  const nose = [0, 0, 3.4];
  const t1 = [-0.55, 0.35, -3.0];
  const t2 = [0.55, 0.35, -3.0];
  const t3 = [-0.55, -0.45, -3.0];
  const t4 = [0.55, -0.45, -3.0];
  const m1 = [-0.7, 0.5, 0.6];
  const m2 = [0.7, 0.5, 0.6];
  const m3 = [-0.7, -0.55, 0.6];
  const m4 = [0.7, -0.55, 0.6];
  tris.push(tri(nose, m1, m2, white));
  tris.push(tri(nose, m2, m4, white));
  tris.push(tri(nose, m4, m3, white));
  tris.push(tri(nose, m3, m1, white));
  tris.push(...quad(m1, m2, t2, t1, white));
  tris.push(...quad(m2, m4, t4, t2, red));
  tris.push(...quad(m4, m3, t3, t4, white));
  tris.push(...quad(m3, m1, t1, t3, white));
  tris.push(tri(t1, t2, t4, dark));
  tris.push(tri(t1, t4, t3, dark));
  // Canopy (glass bump on top).
  tris.push(tri([-0.45, 0.5, 1.6], [0.45, 0.5, 1.6], [0, 1.05, 0.9], glass));
  tris.push(tri([-0.45, 0.5, 1.6], [0, 1.05, 0.9], [-0.45, 0.5, 0.2], glass));
  tris.push(tri([0.45, 0.5, 1.6], [0.45, 0.5, 0.2], [0, 1.05, 0.9], glass));
  // Main wings (red top, white bottom), span 11 m.
  const w = 5.5;
  tris.push(...quad([-w, 0.12, 1.2], [w, 0.12, 1.2], [w, 0.12, -0.6], [-w, 0.12, -0.6], red));
  tris.push(...quad([-w, 0.08, -0.6], [w, 0.08, -0.6], [w, 0.08, 1.2], [-w, 0.08, 1.2], white));
  // Wing tips.
  tris.push(...quad([-w, 0.08, 1.2], [-w, 0.12, 1.2], [-w, 0.12, -0.6], [-w, 0.08, -0.6], dark));
  tris.push(...quad([w, 0.08, -0.6], [w, 0.12, -0.6], [w, 0.12, 1.2], [w, 0.08, 1.2], dark));
  // Tailplane.
  tris.push(...quad([-2.0, 0.15, -2.4], [2.0, 0.15, -2.4], [2.0, 0.15, -3.0], [-2.0, 0.15, -3.0], red));
  // Vertical fin.
  tris.push(tri([-0.08, 0.3, -2.3], [0.08, 0.3, -2.3], [0, 1.5, -2.9], red));
  tris.push(tri([0.08, 0.3, -2.3], [-0.08, 0.3, -2.3], [0, 1.5, -2.9], red));
  // Red belly stripe.
  tris.push(...quad([-0.71, -0.5, 2.2], [0.71, -0.5, 2.2], [0.71, -0.5, -2.6], [-0.71, -0.5, -2.6], red));
  return meshFromTriangles(gl, program, tris);
}

// Propeller: two thin blades spinning around the z axis at the nose.
function buildPropMesh(gl, program) {
  const dark = [0.12, 0.12, 0.14];
  const tris = [];
  tris.push(...quad([-0.14, 0.2, 3.5], [0.14, 0.2, 3.5], [0.14, 2.1, 3.5], [-0.14, 2.1, 3.5], dark));
  tris.push(...quad([-0.14, -2.1, 3.5], [0.14, -2.1, 3.5], [0.14, -0.2, 3.5], [-0.14, -0.2, 3.5], dark));
  tris.push(...quad([-0.2, -0.2, 3.45], [0.2, -0.2, 3.45], [0.2, 0.2, 3.45], [-0.2, 0.2, 3.45], [0.6, 0.6, 0.6]));
  return meshFromTriangles(gl, program, tris);
}

// A glowing ring: flat annulus in the XY plane, radius 1, thickness 0.06.
function buildRingMesh(gl, program) {
  const tris = [];
  const seg = 40;
  const white = [1, 1, 1];
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2;
    const a1 = ((i + 1) / seg) * Math.PI * 2;
    const r0 = 0.94;
    const r1 = 1.0;
    const p0 = [Math.cos(a0) * r0, Math.sin(a0) * r0, 0];
    const p1 = [Math.cos(a1) * r0, Math.sin(a1) * r0, 0];
    const p2 = [Math.cos(a1) * r1, Math.sin(a1) * r1, 0];
    const p3 = [Math.cos(a0) * r1, Math.sin(a0) * r1, 0];
    tris.push(...quad(p0, p1, p2, p3, white));
    // Back face so the ring reads from both sides.
    tris.push(...quad(p3, p2, p1, p0, white));
  }
  return meshFromTriangles(gl, program, tris);
}

// Low-poly sphere (lat-long) for clouds and the sun.
function buildSphereMesh(gl, program, stacks, slices) {
  const pos = [];
  const col = [];
  const idx = [];
  for (let s = 0; s <= stacks; s++) {
    const phi = (s / stacks) * Math.PI;
    for (let t = 0; t <= slices; t++) {
      const theta = (t / slices) * Math.PI * 2;
      pos.push(
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      );
      col.push(1, 1, 1);
    }
  }
  for (let s = 0; s < stacks; s++) {
    for (let t = 0; t < slices; t++) {
      const a = s * (slices + 1) + t;
      const b = a + slices + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return createMesh(
    gl,
    program,
    new Float32Array(pos),
    new Float32Array(col),
    new Uint16Array(idx),
  );
}

// Simple cube for cargo crates.
function buildCubeMesh(gl, program) {
  const c = [0.62, 0.42, 0.2];
  const tris = [];
  const v = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ];
  const faces = [
    [0, 1, 2, 3], [4, 6, 5, 7], [0, 4, 5, 1],
    [2, 6, 7, 3], [0, 3, 7, 4], [1, 5, 6, 2],
  ];
  for (const f of faces) {
    tris.push(...quad(v[f[0]], v[f[1]], v[f[2]], v[f[3]], c));
  }
  return meshFromTriangles(gl, program, tris);
}

export { mat4Perspective, mat4LookAt, mat4Translate, mat4Scale, mat4RotateY, mat4Multiply };

// ---- Scene + HUD renderer -------------------------------------------------

import { CONFIG, MISSION_NAMES, MISSION_HINTS } from './config.js';
import { RUNWAY, CARGO_TARGET, buildTerrainMesh, terrainHeight } from './world.js';

function setUniform(gl, loc, fn) {
  if (loc !== null && loc !== undefined) fn(loc);
}

export function createRenderer(glCanvas, hudCanvas) {
  const gl = glCanvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) throw new Error('WebGL unavailable');
  const hud = hudCanvas.getContext('2d');

  const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error('program link: ' + gl.getProgramInfoLog(program));
  }
  gl.useProgram(program);
  program.aPos = gl.getAttribLocation(program, 'aPos');
  program.aColor = gl.getAttribLocation(program, 'aColor');
  program.uProj = gl.getUniformLocation(program, 'uProj');
  program.uView = gl.getUniformLocation(program, 'uView');
  program.uModel = gl.getUniformLocation(program, 'uModel');
  program.uFogColor = gl.getUniformLocation(program, 'uFogColor');
  program.uFogNear = gl.getUniformLocation(program, 'uFogNear');
  program.uFogFar = gl.getUniformLocation(program, 'uFogFar');
  program.uUnlit = gl.getUniformLocation(program, 'uUnlit');
  program.uAlpha = gl.getUniformLocation(program, 'uAlpha');
  gl.enableVertexAttribArray(program.aPos);
  gl.enableVertexAttribArray(program.aColor);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(0.58, 0.76, 0.94, 1);

  // --- Static meshes -------------------------------------------------------
  const terrain = buildTerrainMesh();
  const terrainMesh = createMesh(gl, program, terrain.positions, terrain.colors, terrain.indices);
  const planeMesh = buildPlaneMesh(gl, program);
  const propMesh = buildPropMesh(gl, program);
  const ringMesh = buildRingMesh(gl, program);
  const sphereMesh = buildSphereMesh(gl, program, 8, 12);
  const cubeMesh = buildCubeMesh(gl, program);

  // Water: one huge quad at sea level.
  const waterMesh = meshFromTriangles(gl, program, [
    ...quad([-4200, 0.6, -4200], [4200, 0.6, -4200], [4200, 0.6, 4200], [-4200, 0.6, 4200], [0.12, 0.42, 0.72]),
  ]);

  // Runway: asphalt strip + centreline dashes + threshold bars, flat on the plateau.
  const runwayTris = [];
  const ry = RUNWAY.height + 0.4;
  const rw = RUNWAY.width / 2;
  const rz0 = RUNWAY.z - RUNWAY.length / 2;
  const rz1 = RUNWAY.z + RUNWAY.length / 2;
  runwayTris.push(...quad(
    [RUNWAY.x - rw, ry, rz0], [RUNWAY.x + rw, ry, rz0],
    [RUNWAY.x + rw, ry, rz1], [RUNWAY.x - rw, ry, rz1],
    [0.14, 0.14, 0.16],
  ));
  for (let z = rz0 + 30; z < rz1 - 20; z += 50) {
    runwayTris.push(...quad(
      [RUNWAY.x - 1.5, ry + 0.05, z], [RUNWAY.x + 1.5, ry + 0.05, z],
      [RUNWAY.x + 1.5, ry + 0.05, z + 22], [RUNWAY.x - 1.5, ry + 0.05, z + 22],
      [0.95, 0.95, 0.9],
    ));
  }
  for (const zEdge of [rz0 + 8, rz1 - 8]) {
    for (let k = -3; k <= 3; k++) {
      runwayTris.push(...quad(
        [RUNWAY.x + k * 6 - 2, ry + 0.05, zEdge - 4], [RUNWAY.x + k * 6 + 2, ry + 0.05, zEdge - 4],
        [RUNWAY.x + k * 6 + 2, ry + 0.05, zEdge + 4], [RUNWAY.x + k * 6 - 2, ry + 0.05, zEdge + 4],
        [0.95, 0.95, 0.9],
      ));
    }
  }
  const runwayMesh = meshFromTriangles(gl, program, runwayTris);

  // Clouds: positions drift slowly with time.
  const clouds = [];
  const cloudSeed = [11, 23, 37, 41, 53, 67, 71, 83, 97, 101, 113, 127, 131, 149];
  cloudSeed.forEach((s, i) => {
    clouds.push({
      x: ((s * 137) % 3600) - 1800,
      y: 380 + ((s * 29) % 140),
      z: ((s * 211) % 3600) - 1800,
      s: 60 + ((s * 17) % 70),
      drift: 2 + (i % 4),
    });
  });

  // Camera smoothing state.
  const cam = { x: 0, y: 260, z: -1530, lx: 0, ly: 250, lz: -1400 };

  function resize(w, h) {
    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    glCanvas.width = Math.round(w * dpr);
    glCanvas.height = Math.round(h * dpr);
    hudCanvas.width = Math.round(w * dpr);
    hudCanvas.height = Math.round(h * dpr);
    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
  }

  // ---- 3D scene ------------------------------------------------------------
  function renderScene(state, time, dt) {
    const p = state.plane;
    const W = glCanvas.width;
    const H = glCanvas.height;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // Chase camera: behind and above the plane, looking ahead.
    const fx = Math.sin(p.heading);
    const fz = Math.cos(p.heading);
    const tx = p.x - fx * CONFIG.CAMERA_DISTANCE;
    const tz = p.z - fz * CONFIG.CAMERA_DISTANCE;
    const ty = p.y + CONFIG.CAMERA_HEIGHT;
    const k = 1 - Math.exp(-dt * 5);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
    cam.z += (tz - cam.z) * k;
    cam.lx = p.x + fx * 40;
    cam.ly = p.y + p.pitch * 30 - 2;
    cam.lz = p.z + fz * 40;
    const proj = mat4Perspective((62 * Math.PI) / 180, W / H, 0.5, 9000);
    const view = mat4LookAt([cam.x, cam.y, cam.z], [cam.lx, cam.ly, cam.lz], [0, 1, 0]);
    gl.uniformMatrix4fv(program.uProj, false, proj);
    gl.uniformMatrix4fv(program.uView, false, view);
    setUniform(gl, program.uFogColor, (l) => gl.uniform3f(l, 0.74, 0.84, 0.94));
    setUniform(gl, program.uFogNear, (l) => gl.uniform1f(l, CONFIG.FOG_NEAR));
    setUniform(gl, program.uFogFar, (l) => gl.uniform1f(l, CONFIG.FOG_FAR));

    const ident = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    terrainMesh.draw(ident, false, 1);
    waterMesh.draw(ident, false, 0.88);
    runwayMesh.draw(ident, false, 1);

    // Cargo target: pulsing yellow ring flat on the ground.
    const pulse = 1 + Math.sin(time * 3) * 0.04;
    const targetY = terrainHeight(CARGO_TARGET.x, CARGO_TARGET.z) + 0.8;
    let m = mat4Translate(CARGO_TARGET.x, targetY, CARGO_TARGET.z);
    m = mat4Multiply(m, mat4RotateX(-Math.PI / 2));
    m = mat4Multiply(m, mat4Scale(CARGO_TARGET.radius * pulse, CARGO_TARGET.radius * pulse, 1));
    tintedRings.yellow.draw(m, true, 0.95);

    // Rings: next ring glows orange, passed ones green, later ones pale blue.
    state.rings.forEach((ring, i) => {
      const isNext = state.mission === 0 && i === state.ringsCollected;
      const mesh = ring.passed
        ? tintedRings.green
        : isNext
          ? tintedRings.orange
          : tintedRings.pale;
      let rm = mat4Translate(ring.x, ring.y, ring.z);
      rm = mat4Multiply(rm, mat4RotateY(Math.atan2(ring.nx, ring.nz)));
      // Ring mesh already stands in the XY plane facing +z; rotateY alone
      // turns it to face the flight direction. No rotateX: the ring is a
      // vertical gate, not a flat disc.
      rm = mat4Multiply(rm, mat4Scale(ring.radius, ring.radius, ring.radius));
      const scalePulse = isNext ? 1 + Math.sin(time * 4) * 0.03 : 1;
      rm = mat4Multiply(rm, mat4Scale(scalePulse, scalePulse, 1));
      mesh.draw(rm, true, ring.passed ? 0.85 : 1);
    });

    // Cargo crates in the air / on the ground.
    for (const c of state.cargoDrops) {
      const cm = mat4Translate(c.x, c.y, c.z);
      const sm = mat4Multiply(cm, mat4Scale(2.2, 2.2, 2.2));
      cubeMesh.draw(sm, false, 1);
    }

    // Clouds: white flattened spheres drifting east.
    for (const cl of clouds) {
      const cx = cl.x + time * cl.drift;
      const wrapped = ((cx + 2000) % 4000 + 4000) % 4000 - 2000;
      let cm = mat4Translate(wrapped, cl.y, cl.z);
      cm = mat4Multiply(cm, mat4Scale(cl.s, cl.s * 0.32, cl.s * 0.7));
      sphereMesh.draw(cm, true, 0.92);
    }

    // Sun: a bright sphere far in the sky, following the camera.
    let sm = mat4Translate(cam.x - 1400, 950, cam.z - 2400);
    sm = mat4Multiply(sm, mat4Scale(90, 90, 90));
    sphereMesh.draw(sm, true, 1);

    // The plane itself (hidden on the title screen only if parked far away —
    // it is always in frame, which is what the screenshots need).
    const pm = planeModelMatrix(p);
    planeMesh.draw(pm, false, 1);
    // Spinning propeller.
    const propAngle = time * (6 + p.throttle * 40);
    let prm = mat4Multiply(pm, mat4RotateZ(propAngle));
    propMesh.draw(prm, false, 1);
  }

  // Tinted ring meshes (white mesh recoloured per state).
  function tintedRingMesh(color) {
    const tris = [];
    const seg = 40;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      const r0 = 0.94;
      const r1 = 1.0;
      const p0 = [Math.cos(a0) * r0, Math.sin(a0) * r0, 0];
      const p1 = [Math.cos(a1) * r0, Math.sin(a1) * r0, 0];
      const p2 = [Math.cos(a1) * r1, Math.sin(a1) * r1, 0];
      const p3 = [Math.cos(a0) * r1, Math.sin(a0) * r1, 0];
      tris.push(...quad(p0, p1, p2, p3, color));
      tris.push(...quad(p3, p2, p1, p0, color));
    }
    return meshFromTriangles(gl, program, tris);
  }
  const tintedRings = {
    orange: tintedRingMesh([1.0, 0.55, 0.1]),
    green: tintedRingMesh([0.2, 0.9, 0.3]),
    pale: tintedRingMesh([0.75, 0.85, 1.0]),
    yellow: tintedRingMesh([1.0, 0.85, 0.1]),
  };
  // ---- 2D HUD ---------------------------------------------------------------
  const buttons = []; // {x,y,w,h,label,action} in CSS pixels, rebuilt each frame
  function drawHud(state, time) {
    const W = hudCanvas.width;
    const H = hudCanvas.height;
    const dpr = W / glCanvas.clientWidth || 1;
    hud.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = glCanvas.clientWidth;
    const h = glCanvas.clientHeight;
    hud.clearRect(0, 0, w, h);
    buttons.length = 0;
    const p = state.plane;

    if (state.phase === 'title') {
      drawTitle(state, w, h);
      return;
    }
    if (state.phase === 'paused') {
      drawPause(state, w, h);
      return;
    }
    if (state.phase === 'crashed') {
      drawCrash(state, w, h);
      return;
    }
    if (state.phase === 'won') {
      drawWin(state, w, h);
      return;
    }

    // --- Flying HUD ---
    // Top-left: mission, score, timer.
    hud.textAlign = 'left';
    hud.textBaseline = 'top';
    panel(12, 12, 300, 86, 0.55);
    hud.fillStyle = '#fff';
    hud.font = 'bold 17px system-ui, sans-serif';
    hud.fillText(MISSION_NAMES[state.mission], 24, 22);
    hud.font = '14px system-ui, sans-serif';
    hud.fillStyle = '#cfe6ff';
    hud.fillText(MISSION_HINTS[state.mission], 24, 46, 276);
    hud.fillStyle = '#ffd34d';
    hud.font = 'bold 15px system-ui, sans-serif';
    hud.fillText(`SKOR ${state.score}   •   ${formatTime(state.time)}`, 24, 70);

    // Top-centre: big digital readouts — ALT / SPD / HDG.
    const cx = w / 2;
    panel(cx - 210, 12, 420, 56, 0.55);
    hud.textAlign = 'center';
    hud.fillStyle = '#9fc4ff';
    hud.font = 'bold 11px system-ui, sans-serif';
    hud.fillText('ALTITUDE', cx - 140, 20);
    hud.fillText('SPEED', cx, 20);
    hud.fillText('HEADING', cx + 140, 20);
    hud.fillStyle = '#fff';
    hud.font = 'bold 24px system-ui, monospace';
    hud.fillText(`${Math.round(Math.max(0, p.y - terrainHeight(p.x, p.z)))} m`, cx - 140, 34);
    hud.fillText(`${Math.round(p.speed * 3.6)} km/h`, cx, 34);
    const hdg = ((Math.round((p.heading * 180) / Math.PI) % 360) + 360) % 360;
    hud.fillText(`${String(hdg).padStart(3, '0')}°`, cx + 140, 34);

    // Compass strip under the readouts.
    drawCompass(w, h, p.heading);

    // Top-right: fuel + damage bars.
    panel(w - 222, 12, 210, 86, 0.55);
    hud.textAlign = 'left';
    hud.fillStyle = '#fff';
    hud.font = 'bold 13px system-ui, sans-serif';
    hud.fillText('BAHAN BAKAR', w - 210, 22);
    bar(w - 210, 40, 186, 12, p.fuel / 100, p.fuel > 25 ? '#3ecf6e' : '#ff5a3c');
    hud.fillText('LAMBUNG', w - 210, 58);
    bar(w - 210, 76, 186, 12, 1 - p.damage / 100, p.damage < 60 ? '#3ecf6e' : '#ff5a3c');
    hud.fillStyle = '#cfe6ff';
    hud.font = '12px system-ui, sans-serif';
    hud.fillText(`${Math.round(p.fuel)}%`, w - 210, 40);
    hud.textAlign = 'right';
    hud.fillText(`rusak ${Math.round(p.damage)}%`, w - 24, 76);
    hud.textAlign = 'left';

    // Bottom-left: artificial horizon.
    drawArtificialHorizon(96, h - 96, 72, p.pitch, p.roll);

    // Bottom-right: throttle gauge.
    panel(w - 222, h - 110, 210, 98, 0.55);
    hud.fillStyle = '#fff';
    hud.font = 'bold 13px system-ui, sans-serif';
    hud.fillText('THROTTLE', w - 210, h - 100);
    bar(w - 210, h - 80, 186, 12, p.throttle, '#ffd34d');
    hud.fillStyle = '#cfe6ff';
    hud.font = '12px system-ui, sans-serif';
    hud.fillText(`${Math.round(p.throttle * 100)}%  •  Shift naik / Ctrl turun`, w - 210, h - 62);
    hud.fillText(`Ring: ${state.ringsCollected}/${5}  •  Peti: ${state.cargoLeft}`, w - 210, h - 42);

    // Centre reticle + next-target distance.
    const ccx = w / 2;
    const ccy = h / 2;
    hud.strokeStyle = 'rgba(255,255,255,0.85)';
    hud.lineWidth = 2;
    hud.beginPath();
    hud.arc(ccx, ccy, 14, 0, Math.PI * 2);
    hud.moveTo(ccx - 22, ccy);
    hud.lineTo(ccx - 8, ccy);
    hud.moveTo(ccx + 8, ccy);
    hud.lineTo(ccx + 22, ccy);
    hud.moveTo(ccx, ccy - 22);
    hud.lineTo(ccx, ccy - 8);
    hud.moveTo(ccx, ccy + 8);
    hud.lineTo(ccx, ccy + 22);
    hud.stroke();
    const target = nextTarget(state);
    if (target) {
      hud.fillStyle = '#ffd34d';
      hud.font = 'bold 14px system-ui, sans-serif';
      hud.textAlign = 'center';
      hud.fillText(`${target.label} — ${Math.round(target.dist)} m`, ccx, ccy + 34);
    }

    // Transient message banner.
    if (state.message && state.time < state.messageUntil) {
      hud.font = 'bold 20px system-ui, sans-serif';
      hud.textAlign = 'center';
      const tw = hud.measureText(state.message).width;
      panel(ccx - tw / 2 - 16, 128, tw + 32, 40, 0.6);
      hud.fillStyle = '#ffd34d';
      hud.fillText(state.message, ccx, 138);
    }

    // Controls hint, bottom centre.
    hud.fillStyle = 'rgba(255,255,255,0.75)';
    hud.font = '12px system-ui, sans-serif';
    hud.textAlign = 'center';
    hud.fillText('Panah / WASD: pitch & roll   •   Shift/Ctrl: throttle   •   Spasi: drop kargo   •   P: jeda   •   R: ulang', ccx, h - 14);
  }

  function nextTarget(state) {
    const p = state.plane;
    if (state.mission === 0) {
      const ring = state.rings[state.ringsCollected];
      if (!ring) return null;
      return { label: `RING ${state.ringsCollected + 1}/5`, dist: Math.hypot(ring.x - p.x, ring.y - p.y, ring.z - p.z) };
    }
    if (state.mission === 1) {
      return { label: 'TARGET KARGO', dist: Math.hypot(CARGO_TARGET.x - p.x, CARGO_TARGET.z - p.z) };
    }
    return { label: 'RUNWAY', dist: Math.hypot(RUNWAY.x - p.x, RUNWAY.z - p.z) };
  }

  function panel(x, y, w, h, alpha) {
    hud.fillStyle = `rgba(8, 20, 38, ${alpha})`;
    hud.beginPath();
    hud.roundRect(x, y, w, h, 10);
    hud.fill();
    hud.strokeStyle = 'rgba(255,255,255,0.25)';
    hud.lineWidth = 1;
    hud.stroke();
  }

  function bar(x, y, w, h, frac, color) {
    hud.fillStyle = 'rgba(255,255,255,0.18)';
    hud.beginPath();
    hud.roundRect(x, y, w, h, 6);
    hud.fill();
    hud.fillStyle = color;
    hud.beginPath();
    hud.roundRect(x, y, Math.max(0, w * Math.min(1, Math.max(0, frac))), h, 6);
    hud.fill();
  }

  function drawCompass(w, h, heading) {
    const cx = w / 2;
    const y = 84;
    hud.save();
    hud.beginPath();
    hud.rect(cx - 210, y - 6, 420, 26);
    hud.clip();
    hud.fillStyle = 'rgba(8, 20, 38, 0.55)';
    hud.fillRect(cx - 210, y - 6, 420, 26);
    const deg = (heading * 180) / Math.PI;
    hud.font = 'bold 13px system-ui, monospace';
    hud.textAlign = 'center';
    for (let d = -180; d <= 180; d += 15) {
      let rel = ((d - deg) % 360 + 540) % 360 - 180;
      const x = cx + rel * 2.2;
      if (x < cx - 210 || x > cx + 210) continue;
      const cardinal = ((d % 360) + 360) % 360;
      const label = cardinal === 0 ? 'N' : cardinal === 90 ? 'E' : cardinal === 180 ? 'S' : cardinal === 270 ? 'W' : `${String(cardinal).padStart(3, '0')}`;
      hud.fillStyle = d % 90 === 0 ? '#ffd34d' : '#fff';
      hud.fillText(label, x, y + 13);
      hud.fillRect(x - 0.5, y + 16, 1, 4);
    }
    hud.restore();
    hud.fillStyle = '#ff5a3c';
    hud.beginPath();
    hud.moveTo(cx, y - 8);
    hud.lineTo(cx - 6, y - 16);
    hud.lineTo(cx + 6, y - 16);
    hud.closePath();
    hud.fill();
  }

  function drawArtificialHorizon(cx, cy, r, pitch, roll) {
    hud.save();
    hud.beginPath();
    hud.arc(cx, cy, r, 0, Math.PI * 2);
    hud.clip();
    hud.translate(cx, cy);
    hud.rotate(roll);
    const pitchPx = pitch * r * 1.6;
    hud.fillStyle = '#3f8fd2';
    hud.fillRect(-r, -r - pitchPx, r * 2, r + pitchPx);
    hud.fillStyle = '#8a5a2e';
    hud.fillRect(-r, -pitchPx, r * 2, r + pitchPx);
    hud.fillStyle = '#fff';
    hud.fillRect(-r, -pitchPx - 1, r * 2, 2);
    hud.restore();
    hud.strokeStyle = '#fff';
    hud.lineWidth = 2;
    hud.beginPath();
    hud.arc(cx, cy, r, 0, Math.PI * 2);
    hud.stroke();
    // Fixed aircraft symbol.
    hud.fillStyle = '#ffd34d';
    hud.beginPath();
    hud.moveTo(cx - 26, cy);
    hud.lineTo(cx - 6, cy);
    hud.lineTo(cx, cy - 5);
    hud.lineTo(cx + 6, cy);
    hud.lineTo(cx + 26, cy);
    hud.lineTo(cx + 6, cy + 3);
    hud.lineTo(cx - 6, cy + 3);
    hud.closePath();
    hud.fill();
    hud.fillStyle = '#fff';
    hud.font = 'bold 12px system-ui, sans-serif';
    hud.textAlign = 'center';
    hud.fillText('HORIZON', cx, cy + r + 16);
  }

  function bigButton(x, y, w, h, label, action) {
    buttons.push({ x, y, w, h, label, action });
    hud.fillStyle = '#ffb400';
    hud.beginPath();
    hud.roundRect(x, y, w, h, 10);
    hud.fill();
    hud.fillStyle = '#1a1200';
    hud.font = 'bold 20px system-ui, sans-serif';
    hud.textAlign = 'center';
    hud.textBaseline = 'middle';
    hud.fillText(label, x + w / 2, y + h / 2 + 1);
    hud.textBaseline = 'top';
  }

  function drawTitle(state, w, h) {
    hud.fillStyle = 'rgba(6, 18, 36, 0.45)';
    hud.fillRect(0, 0, w, h);
    hud.textAlign = 'center';
    hud.fillStyle = '#ffd34d';
    hud.font = 'bold 58px system-ui, sans-serif';
    hud.fillText('SKY COURIER', w / 2, h * 0.16);
    hud.fillStyle = '#fff';
    hud.font = 'bold 26px system-ui, sans-serif';
    hud.fillText('— ARCHIPELAGO RUN —', w / 2, h * 0.16 + 66);
    hud.font = '16px system-ui, sans-serif';
    hud.fillStyle = '#dceaff';
    const lines = [
      'Tiga misi dalam satu sorti di atas kepulauan tropis:',
      '1. Terbang melewati 5 ring bercahaya',
      '2. Jatuhkan kargo tepat di lingkaran kuning',
      '3. Mendarat mulus di runway pulau utama',
      '',
      'Bahan bakar terbatas — atur throttle. Lambung rusak bila ring terlewat atau menabrak terrain.',
    ];
    lines.forEach((line, i) => hud.fillText(line, w / 2, h * 0.32 + i * 26));
    bigButton(w / 2 - 130, h * 0.62, 260, 56, '✈  TERBANG', 'start');
    hud.fillStyle = 'rgba(255,255,255,0.85)';
    hud.font = '14px system-ui, sans-serif';
    hud.fillText('Panah / WASD — pitch & roll  •  Shift / Ctrl — throttle  •  Spasi — drop kargo  •  P — jeda  •  M — suara', w / 2, h * 0.62 + 76);
    hud.fillText('atau tekan Enter untuk mulai', w / 2, h * 0.62 + 100);
  }

  function drawPause(state, w, h) {
    hud.fillStyle = 'rgba(6, 18, 36, 0.55)';
    hud.fillRect(0, 0, w, h);
    hud.textAlign = 'center';
    hud.fillStyle = '#fff';
    hud.font = 'bold 44px system-ui, sans-serif';
    hud.fillText('JEDA', w / 2, h * 0.3);
    hud.font = '18px system-ui, sans-serif';
    hud.fillStyle = '#dceaff';
    hud.fillText(`Skor ${state.score}  •  ${formatTime(state.time)}  •  ${MISSION_NAMES[state.mission]}`, w / 2, h * 0.3 + 56);
    bigButton(w / 2 - 130, h * 0.48, 260, 52, 'LANJUTKAN', 'resume');
    bigButton(w / 2 - 130, h * 0.48 + 66, 260, 52, 'ULANG DARI AWAL', 'restart');
  }

  function drawCrash(state, w, h) {
    hud.fillStyle = 'rgba(40, 6, 6, 0.55)';
    hud.fillRect(0, 0, w, h);
    hud.textAlign = 'center';
    hud.fillStyle = '#ff6a4d';
    hud.font = 'bold 46px system-ui, sans-serif';
    hud.fillText('PESAWAT JATUH', w / 2, h * 0.24);
    hud.fillStyle = '#fff';
    hud.font = 'bold 22px system-ui, sans-serif';
    hud.fillText(state.crashReason, w / 2, h * 0.24 + 58);
    hud.font = '18px system-ui, sans-serif';
    hud.fillStyle = '#dceaff';
    hud.fillText(`Skor ${state.score}  •  Ring ${state.ringsCollected}/5  •  Waktu ${formatTime(state.time)}`, w / 2, h * 0.24 + 96);
    hud.fillText('Tips: jaga kecepatan di atas 26 m/s agar tidak stall, dan lewati semua ring.', w / 2, h * 0.24 + 126);
    bigButton(w / 2 - 130, h * 0.58, 260, 56, 'TERBANG LAGI  [R]', 'restart');
  }

  function drawWin(state, w, h) {
    hud.fillStyle = 'rgba(6, 32, 18, 0.55)';
    hud.fillRect(0, 0, w, h);
    hud.textAlign = 'center';
    hud.fillStyle = '#7dff9a';
    hud.font = 'bold 46px system-ui, sans-serif';
    hud.fillText('MISI SELESAI! 🎉', w / 2, h * 0.14);
    hud.fillStyle = '#fff';
    hud.font = 'bold 24px system-ui, sans-serif';
    hud.fillText(`SKOR AKHIR: ${state.score}`, w / 2, h * 0.14 + 56);
    const b = state.winBreakdown;
    hud.font = '18px system-ui, sans-serif';
    hud.textAlign = 'left';
    const rows = [
      ['Ring', `${b.rings} poin`],
      ['Kargo (akurasi terbaik)', `${b.cargo} poin`],
      ['Pendaratan', `${b.landing} poin  (kualitas ${state.landingQuality}%)`],
      ['Bonus waktu', `${b.timeBonus} poin`],
      ['Waktu tempuh', formatTime(b.time)],
      ['Bahan bakar tersisa', `${b.fuelLeft}%`],
    ];
    const x0 = w / 2 - 220;
    rows.forEach((row, i) => {
      hud.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.05)';
      hud.fillRect(x0 - 12, h * 0.3 + i * 34 - 4, 464, 30);
      hud.fillStyle = '#dceaff';
      hud.fillText(row[0], x0, h * 0.3 + i * 34);
      hud.textAlign = 'right';
      hud.fillText(row[1], x0 + 440, h * 0.3 + i * 34);
      hud.textAlign = 'left';
    });
    bigButton(w / 2 - 130, h * 0.76, 260, 56, 'MAIN LAGI  [R]', 'restart');
  }

  function formatTime(t) {
    const m = Math.floor(t / 60);
    const s = Math.floor(t % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  return {
    resize,
    renderScene,
    drawHud,
    get buttons() {
      return buttons;
    },
    get gl() {
      return gl;
    },
  };
}
