// Seeded 3D fractal value noise in [0,1] (hashed lattice, smoothstep, lacunarity 2, gain 0.5).
export function createNoise3(rng) {
  const perm = new Uint8Array(512), vals = new Float32Array(256);
  for (let i = 0; i < 256; i++) { perm[i] = i; vals[i] = rng.next(); }
  for (let i = 255; i > 0; i--) { const j = Math.floor(rng.next() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 256; i++) perm[256 + i] = perm[i];
  const at = (x, y, z) => vals[perm[perm[perm[x & 255] + (y & 255)] + (z & 255)]];
  const s = (t) => t * t * (3 - 2 * t), lerp = (a, b, t) => a + (b - a) * t;
  const value = (x, y, z) => {
    const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
    const fx = s(x - x0), fy = s(y - y0), fz = s(z - z0);
    const c = (dx, dy, dz) => at(x0 + dx, y0 + dy, z0 + dz);
    return lerp(
      lerp(lerp(c(0, 0, 0), c(1, 0, 0), fx), lerp(c(0, 1, 0), c(1, 1, 0), fx), fy),
      lerp(lerp(c(0, 0, 1), c(1, 0, 1), fx), lerp(c(0, 1, 1), c(1, 1, 1), fx), fy), fz);
  };
  return (x, y, z, octaves = 5) => {
    let sum = 0, amp = 1, total = 0, f = 1;
    for (let o = 0; o < octaves; o++) { sum += amp * value(x * f + o * 17.3, y * f, z * f); total += amp; amp *= 0.5; f *= 2; }
    return sum / total;
  };
}
