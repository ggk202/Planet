import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid, cellAt } from '../src/sim/grid.js';

const nbrsOf = (g, i) => Array.from(g.nbrs.subarray(g.nbrStart[i], g.nbrStart[i + 1]));
const posOf = (g, i) => [g.pos[3 * i], g.pos[3 * i + 1], g.pos[3 * i + 2]];

test('cell count is 10k²+2', () => {
  assert.equal(createGrid(8).count, 642);
  assert.equal(createGrid(64).count, 40962);
});

test('12 pentagons, rest hexagons, adjacency symmetric', () => {
  const g = createGrid(16);
  let five = 0;
  for (let i = 0; i < g.count; i++) {
    const n = g.nbrStart[i + 1] - g.nbrStart[i];
    if (n === 5) five++; else assert.equal(n, 6);
    for (const j of nbrsOf(g, i)) assert.ok(nbrsOf(g, j).includes(i));
  }
  assert.equal(five, 12);
});

test('positions are unit length; tris = 20k² faces', () => {
  const g = createGrid(8);
  for (let i = 0; i < g.count; i++) assert.ok(Math.abs(Math.hypot(...posOf(g, i)) - 1) < 1e-5);
  assert.equal(g.tris.length, 3 * 20 * 64);
});

test('cellAt finds the nearest cell from any start', () => {
  const g = createGrid(16);
  for (const i of [0, 7, 1000, g.count - 1]) assert.equal(cellAt(g, ...posOf(g, i), 123), i);
});

test('k=128 builds in under 2 s', () => {
  const t = performance.now();
  assert.equal(createGrid(128).count, 163842);
  assert.ok(performance.now() - t < 2000, `${performance.now() - t} ms`);
});

test('triangles wind outward (counter-clockwise seen from outside)', () => {
  const g = createGrid(4), p = (i) => posOf(g, i);
  for (let t = 0; t < g.tris.length; t += 3) {
    const [a, b, c] = [p(g.tris[t]), p(g.tris[t + 1]), p(g.tris[t + 2])];
    const u = b.map((v, i) => v - a[i]), w = c.map((v, i) => v - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    assert.ok(n[0] * a[0] + n[1] * a[1] + n[2] * a[2] > 0);
  }
});
