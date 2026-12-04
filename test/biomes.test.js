import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/sim/biomes.js';
const { biomeOf } = B;

test('biome table', () => {
  assert.equal(biomeOf(-500, 10, 0.5), B.DEEP_OCEAN);
  assert.equal(biomeOf(-100, 10, 0.5), B.SHALLOW);
  assert.equal(biomeOf(100, -20, 0.5), B.ICE);
  assert.equal(biomeOf(4000, 5, 0.5), B.MOUNTAIN);
  assert.equal(biomeOf(100, -5, 0.5), B.TUNDRA);
  assert.equal(biomeOf(100, 4, 0.5), B.TAIGA);
  assert.equal(biomeOf(100, 4, 0.3), B.TUNDRA);
  assert.equal(biomeOf(100, 12, 0.7), B.TEMPERATE_FOREST);
  assert.equal(biomeOf(100, 12, 0.4), B.GRASSLAND);
  assert.equal(biomeOf(100, 12, 0.1), B.DESERT);
  assert.equal(biomeOf(100, 25, 0.7), B.RAINFOREST);
  assert.equal(biomeOf(100, 25, 0.5), B.SAVANNA);
  assert.equal(biomeOf(100, 25, 0.1), B.DESERT);
});

test('every id has a BIOMES entry with a distinct colour', () => {
  const ids = [B.DEEP_OCEAN, B.SHALLOW, B.ICE, B.MOUNTAIN, B.TUNDRA, B.TAIGA, B.TEMPERATE_FOREST, B.GRASSLAND, B.DESERT, B.RAINFOREST, B.SAVANNA];
  for (const id of ids) assert.equal(B.BIOMES[id].id, id);
  assert.equal(new Set(B.BIOMES.map((b) => b.color)).size, B.BIOMES.length);
});
