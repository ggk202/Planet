import { createRng } from './rng.js';
import { createNoise3 } from './noise3.js';
import { biomeOf } from './biomes.js';

export const RADIUS_KM = 1274;
const OCEAN_FRACTION = 0.65, LEY_NODES = 6, LEY_WIDTH_KM = 60, LEY_NODE_KM = 40;

export function generatePlanet(grid, seed) {
  const { count, pos, k } = grid;
  const rng = createRng(seed);
  const shape = createNoise3(rng), continents = createNoise3(rng), wet = createNoise3(rng);

  // 1. Elevation: detail + weighted continent term, sea level at the 65th percentile.
  const raw = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const x = pos[3 * i], y = pos[3 * i + 1], z = pos[3 * i + 2];
    raw[i] = shape(x * 1.5, y * 1.5, z * 1.5, 6) + 2 * continents(x * 0.6, y * 0.6, z * 0.6, 2);
  }
  const sorted = Float32Array.from(raw).sort();
  const sea = sorted[Math.floor(OCEAN_FRACTION * count)], lo = sorted[0], hi = sorted[count - 1];
  const elevation = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    elevation[i] = raw[i] < sea ? -6000 * (sea - raw[i]) / (sea - lo) : 8000 * ((raw[i] - sea) / (hi - sea)) ** 2;
  }

  // 3. Rainfall: noise, drier with distance from the sea (BFS in cells).
  const seaDist = bfsDistance(grid, (i) => elevation[i] < 0);
  const rainfall = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const n = wet(pos[3 * i] * 2, pos[3 * i + 1] * 2, pos[3 * i + 2] * 2, 4);
    rainfall[i] = Math.min(1, Math.max(0, (n - 0.2) / 0.6)) * (1 - 0.5 * Math.min(1, seaDist[i] / 20));
  }

  const planet = { seed, k, elevation, temperature: new Float32Array(count), rainfall, biome: new Uint8Array(count),
    flowTo: new Int32Array(count), river: new Uint8Array(count), ley: leyLines(grid, rng) };
  computeRivers(grid, planet);
  recomputeCells(grid, planet, range(count)); // 2. temperature, 6. biome
  return planet;
}

// Temperature and biome follow elevation and rainfall; call after any edit.
export function recomputeCells(grid, planet, ids) {
  const { pos } = grid, { elevation, temperature, rainfall, biome } = planet;
  for (const i of ids) {
    const y = pos[3 * i + 1];
    temperature[i] = 28 - 55 * y * y - 6.5 * Math.max(0, elevation[i]) / 1000;
    biome[i] = biomeOf(elevation[i], temperature[i], rainfall[i]);
  }
}

// 4. Rivers: each land cell drains to its lowest lower neighbour; rainfall accumulates downstream.
export function computeRivers(grid, planet) {
  const { count, nbrStart, nbrs, k } = grid, { elevation, rainfall, flowTo, river } = planet;
  const land = [];
  for (let i = 0; i < count; i++) {
    flowTo[i] = -1;
    if (elevation[i] < 0) continue;
    land.push(i);
    let low = elevation[i];
    for (let j = nbrStart[i]; j < nbrStart[i + 1]; j++) if (elevation[nbrs[j]] < low) { low = elevation[nbrs[j]]; flowTo[i] = nbrs[j]; }
  }
  land.sort((a, b) => elevation[b] - elevation[a]);
  const acc = new Float32Array(count), threshold = 40 * (k / 64) ** 2; // same river density on any grid size
  for (const i of land) {
    acc[i] += rainfall[i];
    if (flowTo[i] >= 0) acc[flowTo[i]] += acc[i];
  }
  for (let i = 0; i < count; i++) river[i] = elevation[i] >= 0 && acc[i] > threshold ? 1 : 0;
}

// 5. Ley lines: great-circle arcs from each of 6 random nodes to its 2 nearest nodes.
function leyLines(grid, rng) {
  const { count, pos } = grid, p = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  const nodes = Array.from({ length: LEY_NODES }, () => p(Math.floor(rng.next() * count)));
  const arcs = new Map();
  nodes.forEach((a, i) => {
    nodes.map((b, j) => [angle(a, b), j]).filter(([, j]) => j !== i).sort((x, y) => x[0] - y[0]).slice(0, 2)
      .forEach(([, j]) => arcs.set(`${Math.min(i, j)}-${Math.max(i, j)}`, [nodes[i], nodes[j]]));
  });
  const ley = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const q = p(i);
    let best = 0;
    for (const n of nodes) if (angle(q, n) * RADIUS_KM <= LEY_NODE_KM) best = 1;
    for (const [a, b] of arcs.values()) best = Math.max(best, 1 - arcDistance(q, a, b) * RADIUS_KM / LEY_WIDTH_KM);
    ley[i] = best;
  }
  return ley;
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

// Angular distance from unit vector q to the minor arc a→b.
function arcDistance(q, a, b) {
  const n = cross(a, b), ln = Math.hypot(...n);
  if (ln < 1e-9) return angle(q, a);
  const s = dot(q, n) / ln;
  const proj = q.map((v, i) => v - s * n[i] / ln), lp = Math.hypot(...proj);
  if (lp > 1e-9) {
    const u = proj.map((v) => v / lp);
    if (Math.abs(angle(a, u) + angle(u, b) - angle(a, b)) < 1e-6) return Math.asin(Math.min(1, Math.abs(s)));
  }
  return Math.min(angle(q, a), angle(q, b));
}

export function bfsDistance(grid, isSource) {
  const { count, nbrStart, nbrs } = grid, dist = new Int32Array(count).fill(-1), queue = new Uint32Array(count);
  let head = 0, tail = 0;
  for (let i = 0; i < count; i++) if (isSource(i)) { dist[i] = 0; queue[tail++] = i; }
  while (head < tail) {
    const i = queue[head++];
    for (let j = nbrStart[i]; j < nbrStart[i + 1]; j++) if (dist[nbrs[j]] < 0) { dist[nbrs[j]] = dist[i] + 1; queue[tail++] = nbrs[j]; }
  }
  for (let i = 0; i < count; i++) if (dist[i] < 0) dist[i] = count; // no sea at all
  return dist;
}

const range = (n) => Array.from({ length: n }, (_, i) => i);
