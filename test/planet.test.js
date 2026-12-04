import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid } from '../src/sim/grid.js';
import { generatePlanet, RADIUS_KM } from '../src/sim/planet.js';
import { biomeOf } from '../src/sim/biomes.js';

const grid = createGrid(32);
const gen = (seed) => generatePlanet(grid, seed);
const p = gen(1);
const frac = (f) => { let n = 0; for (let i = 0; i < grid.count; i++) if (f(i)) n++; return n / grid.count; };
const meanT = (f) => { let s = 0, n = 0; for (let i = 0; i < grid.count; i++) if (f(grid.pos[3 * i + 1])) { s += p.temperature[i]; n++; } return s / n; };

test('radius is 1/5 Earth', () => assert.equal(RADIUS_KM, 1274));
test('deterministic', () => assert.deepEqual(gen(1).elevation, p.elevation));
test('different seeds differ', () => assert.notDeepEqual(gen(2).elevation, p.elevation));
test('~65% ocean', () => { const f = frac((i) => p.elevation[i] < 0); assert.ok(f > 0.63 && f < 0.67, f); });
test('elevation within [-6000, 8000] m', () => { for (const e of p.elevation) assert.ok(e >= -6000 && e <= 8000); });
test('poles colder than equator', () => assert.ok(meanT((y) => Math.abs(y) > 0.9) < meanT((y) => Math.abs(y) < 0.1) - 20));
test('rainfall in [0,1]', () => { for (const r of p.rainfall) assert.ok(r >= 0 && r <= 1); });
test('rivers flow downhill and exist', () => {
  for (let i = 0; i < grid.count; i++) if (p.flowTo[i] >= 0) assert.ok(p.elevation[p.flowTo[i]] < p.elevation[i]);
  const f = frac((i) => p.river[i]); assert.ok(f > 0.002 && f < 0.1, f);
});
test('ley lines', () => {
  for (const l of p.ley) assert.ok(l >= 0 && l <= 1);
  const f = frac((i) => p.ley[i] > 0); assert.ok(f > 0.01 && f < 0.15, f);
  assert.ok(frac((i) => p.ley[i] >= 0.95) * grid.count >= 6);
});
test('biome matches biomeOf for every cell', () => {
  for (let i = 0; i < grid.count; i++) assert.equal(p.biome[i], biomeOf(p.elevation[i], p.temperature[i], p.rainfall[i]));
});
test('generation time k=64 < 1.5 s, k=128 < 5 s', () => {
  for (const [k, ms] of [[64, 1500], [128, 5000]]) {
    const g = createGrid(k), t = performance.now(); generatePlanet(g, 3);
    const dt = performance.now() - t; console.log(`k=${k} generate ${dt.toFixed(0)} ms`); assert.ok(dt < ms, dt);
  }
});
