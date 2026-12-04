import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRng } from '../src/sim/rng.js';
import { createNoise3 } from '../src/sim/noise3.js';

test('same seed gives the same value', () => {
  assert.equal(createNoise3(createRng(5))(0.3, -0.2, 0.9), createNoise3(createRng(5))(0.3, -0.2, 0.9));
});

test('values lie in [0,1] and are continuous', () => {
  const n = createNoise3(createRng(1)), r = createRng(2);
  for (let i = 0; i < 10000; i++) {
    const x = r.range(-5, 5), y = r.range(-5, 5), z = r.range(-5, 5), v = n(x, y, z);
    assert.ok(v >= 0 && v <= 1);
    assert.ok(Math.abs(v - n(x + 1e-4, y, z)) < 0.01);
  }
});

test('different seeds differ', () => {
  assert.notEqual(createNoise3(createRng(1))(0.5, 0.5, 0.5), createNoise3(createRng(2))(0.5, 0.5, 0.5));
});
