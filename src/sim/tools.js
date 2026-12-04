import { RADIUS_KM, recomputeCells, computeRivers } from './planet.js';

const MIN_M = -6000, MAX_M = 8000, RAISE_M = 300, CRATER_M = 2500, RIM_M = 400, FOREST_RAIN = 0.7;
const smooth = (t) => t * t * (3 - 2 * t);

// Cells within radiusKm (great-circle) of center, found by BFS; weight falls off smoothly to 0 at the edge.
export function brushCells(grid, center, radiusKm) {
  const { pos, nbrStart, nbrs } = grid;
  const cx = pos[3 * center], cy = pos[3 * center + 1], cz = pos[3 * center + 2];
  const dist = (i) => Math.acos(Math.min(1, pos[3 * i] * cx + pos[3 * i + 1] * cy + pos[3 * i + 2] * cz)) * RADIUS_KM;
  const seen = new Set([center]), out = [], queue = [center];
  while (queue.length) {
    const i = queue.pop(), d = dist(i);
    out.push([i, radiusKm > 0 ? 1 - smooth(Math.min(1, d / radiusKm)) : 1, d]);
    for (let j = nbrStart[i]; j < nbrStart[i + 1]; j++) {
      const n = nbrs[j];
      if (!seen.has(n) && dist(n) <= radiusKm) { seen.add(n); queue.push(n); }
    }
  }
  return out;
}

const EDITS = {
  raise: (p, i, w) => { p.elevation[i] += RAISE_M * w; },
  lower: (p, i, w) => { p.elevation[i] -= RAISE_M * w; },
  forest: (p, i) => { if (p.elevation[i] >= 0) p.rainfall[i] = Math.max(p.rainfall[i], FOREST_RAIN); },
  meteor: (p, i, w, t) => { // t = distance as a fraction of the radius
    p.elevation[i] += t < 0.8 ? -CRATER_M * (1 - (t / 0.8) ** 2) : RIM_M * Math.sin(Math.PI * (t - 0.8) / 0.2);
  },
};

// Applies one god-tool command; returns the sorted ids of every cell whose rendered state may have changed.
export function applyCommand(grid, planet, cmd) {
  const edit = EDITS[cmd.tool];
  if (!edit || !(cmd.cell >= 0 && cmd.cell < grid.count)) return new Uint32Array(0);
  const cells = brushCells(grid, cmd.cell, cmd.radiusKm);
  for (const [i, w, d] of cells) {
    edit(planet, i, w, cmd.radiusKm > 0 ? d / cmd.radiusKm : 0);
    planet.elevation[i] = Math.min(MAX_M, Math.max(MIN_M, planet.elevation[i])); // camera minDistance assumes ≤ 8000 m
  }
  const changed = new Set(cells.map(([i]) => i));
  recomputeCells(grid, planet, changed);
  const before = Uint8Array.from(planet.river);
  computeRivers(grid, planet);
  for (let i = 0; i < grid.count; i++) if (planet.river[i] !== before[i]) changed.add(i);
  return Uint32Array.from(changed).sort();
}
