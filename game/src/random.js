// Sky Courier — deterministic randomness.
// One clear job: a seeded RNG and smooth value noise so the archipelago
// (and every screenshot) is identical for the same seed.

// mulberry32: small, fast, seedable PRNG.
export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Smooth 2D value noise built from a seeded grid of random gradients.
export function createNoise2D(seed) {
  const rng = createRng(seed * 7919 + 13);
  const perm = new Uint8Array(512);
  const base = new Uint8Array(256);
  for (let i = 0; i < 256; i++) base[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = base[i];
    base[i] = base[j];
    base[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = base[i & 255];

  function fade(t) {
    return t * t * (3 - 2 * t);
  }
  function grad(hash, x, y) {
    // 4 gradient directions, cheap and smooth enough for terrain detail.
    switch (hash & 3) {
      case 0: return x + y;
      case 1: return -x + y;
      case 2: return x - y;
      default: return -x - y;
    }
  }
  return function noise(x, y) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = fade(xf);
    const v = fade(yf);
    const aa = grad(perm[(perm[xi & 255] + yi) & 255], xf, yf);
    const ba = grad(perm[(perm[(xi + 1) & 255] + yi) & 255], xf - 1, yf);
    const ab = grad(perm[(perm[xi & 255] + yi + 1) & 255], xf, yf - 1);
    const bb = grad(perm[(perm[(xi + 1) & 255] + yi + 1) & 255], xf - 1, yf - 1);
    const x1 = aa + (ba - aa) * u;
    const x2 = ab + (bb - ab) * u;
    return (x1 + (x2 - x1) * v) * 0.7; // roughly [-1, 1]
  };
}

// Fractal Brownian motion: a few octaves of the value noise.
export function createFbm(seed) {
  const noise = createNoise2D(seed);
  return function fbm(x, y, octaves) {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      sum += noise(x * freq, y * freq) * amp;
      norm += amp;
      amp *= 0.5;
      freq *= 2.1;
    }
    return sum / norm;
  };
}
