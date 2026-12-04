import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid } from '../src/sim/grid.js';
import { generatePlanet, RADIUS_KM } from '../src/sim/planet.js';
import { brushCells, applyCommand } from '../src/sim/tools.js';
import * as B from '../src/sim/biomes.js';

const grid = createGrid(32);
const fresh = () => generatePlanet(grid, 1);
const distKm = (a, b) => Math.acos(Math.min(1, grid.pos[3 * a] * grid.pos[3 * b] + grid.pos[3 * a + 1] * grid.pos[3 * b + 1] + grid.pos[3 * a + 2] * grid.pos[3 * b + 2])) * RADIUS_KM;
const find = (p, f) => { for (let i = 0; i < grid.count; i++) if (f(i)) return i; throw new Error('no such cell'); };

test('raise adds 300 m at the centre', () => {
  const p = fresh(), c = find(p, (i) => p.elevation[i] > 100), before = p.elevation[c];
  const ids = applyCommand(grid, p, { tool: 'raise', cell: c, radiusKm: 100 });
  assert.ok(Math.abs(p.elevation[c] - before - 300) <= 1);
  assert.ok(ids.includes(c));
});

test('raising a shallow cell makes land; lowering land makes shallow sea', () => {
  const p = fresh(), c = find(p, (i) => p.biome[i] === B.SHALLOW);
  while (p.elevation[c] <= 0) applyCommand(grid, p, { tool: 'raise', cell: c, radiusKm: 30 });
  assert.ok(![B.DEEP_OCEAN, B.SHALLOW].includes(p.biome[c]));
  const l = find(p, (i) => p.elevation[i] > 0 && p.elevation[i] < 200);
  while (p.elevation[l] >= 0) applyCommand(grid, p, { tool: 'lower', cell: l, radiusKm: 30 });
  assert.equal(p.biome[l], B.SHALLOW);
});

test('forest wets land only and makes temperate forest at 12 °C', () => {
  const p = fresh();
  const c = find(p, (i) => p.elevation[i] >= 0 && p.temperature[i] > 9 && p.temperature[i] < 19 && p.elevation[i] < 3500);
  const before = Float32Array.from(p.rainfall);
  const ids = applyCommand(grid, p, { tool: 'forest', cell: c, radiusKm: 200 });
  assert.equal(p.biome[c], B.TEMPERATE_FOREST);
  for (const i of ids) {
    if (p.elevation[i] < 0) assert.equal(p.rainfall[i], before[i]);
    else assert.ok(p.rainfall[i] >= 0.7 - 1e-6);
  }
});

test('meteor digs 2500 m at the centre and raises the rim', () => {
  const p = fresh(), c = find(p, (i) => p.elevation[i] > 500), before = Float32Array.from(p.elevation);
  const ids = applyCommand(grid, p, { tool: 'meteor', cell: c, radiusKm: 200 });
  assert.ok(Math.abs(before[c] - p.elevation[c] - 2500) <= 1);
  const rim = [...ids].filter((i) => { const d = distKm(c, i) / 200; return d >= 0.8 && d <= 1; });
  assert.ok(rim.length > 0);
  for (const i of rim) { const dh = p.elevation[i] - before[i]; assert.ok(dh >= -1e-3 && dh <= 400 + 1e-3); }
});

test('brush on a pentagon cell is exactly the disc', () => {
  const pent = find(null, (i) => grid.nbrStart[i + 1] - grid.nbrStart[i] === 5);
  const got = new Set(brushCells(grid, pent, 300).map(([i]) => i));
  for (let i = 0; i < grid.count; i++) assert.equal(got.has(i), distKm(pent, i) <= 300, `cell ${i}`);
});

test('commands replay identically in order', () => {
  const cmds = [{ tool: 'raise', cell: 10, radiusKm: 150 }, { tool: 'meteor', cell: 12, radiusKm: 100 }, { tool: 'lower', cell: 10, radiusKm: 80 }];
  const a = fresh(), b = fresh();
  for (const c of cmds) applyCommand(grid, a, c);
  for (const c of cmds) applyCommand(grid, b, c);
  assert.deepEqual(a.elevation, b.elevation);
  assert.deepEqual(a.biome, b.biome);
});

test('changed ids are sorted and include river changes', () => {
  const p = fresh(), c = find(p, (i) => p.river[i]), before = Uint8Array.from(p.river);
  const ids = applyCommand(grid, p, { tool: 'meteor', cell: c, radiusKm: 150 });
  for (let i = 1; i < ids.length; i++) assert.ok(ids[i] > ids[i - 1]);
  for (let i = 0; i < grid.count; i++) if (p.river[i] !== before[i]) assert.ok(ids.includes(i));
});

test('elevation stays within [-6000, 8000] m', () => {
  const p = fresh();
  for (let n = 0; n < 40; n++) applyCommand(grid, p, { tool: 'raise', cell: 3, radiusKm: 100 });
  for (let n = 0; n < 80; n++) applyCommand(grid, p, { tool: 'lower', cell: 900, radiusKm: 100 });
  for (const e of p.elevation) assert.ok(e >= -6000 && e <= 8000, e);
});
