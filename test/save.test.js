import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGrid } from '../src/sim/grid.js';
import { generatePlanet } from '../src/sim/planet.js';
import { applyCommand } from '../src/sim/tools.js';
import { serializePlanet, deserializePlanet, toJSON, fromJSON } from '../src/sim/save.js';

const grid = createGrid(16);
const edited = () => { const p = generatePlanet(grid, 9); applyCommand(grid, p, { tool: 'raise', cell: 5, radiusKm: 400 }); applyCommand(grid, p, { tool: 'forest', cell: 50, radiusKm: 400 }); return p; };

test('round trip restores elevation, rainfall and biome', () => {
  const p = edited(), data = serializePlanet(p);
  assert.equal(data.schemaVersion, 1);
  const r = deserializePlanet(data, grid);
  assert.equal(r.ok, true);
  assert.deepEqual(r.planet.elevation, p.elevation);
  assert.deepEqual(r.planet.rainfall, p.rainfall);
  assert.deepEqual(r.planet.biome, p.biome);
  assert.deepEqual(r.planet.river, p.river);
});

test('serialized arrays are copies', () => {
  const p = edited(), data = serializePlanet(p);
  p.elevation[0] = 12345;
  assert.notEqual(data.elevation[0], 12345);
});

test('rejects unknown schemaVersion', () => {
  const r = deserializePlanet({ ...serializePlanet(edited()), schemaVersion: 2 }, grid);
  assert.equal(r.ok, false);
  assert.match(r.error, /version/);
});

test('rejects wrong array length or grid size', () => {
  const d = serializePlanet(edited());
  assert.equal(deserializePlanet({ ...d, elevation: new Float32Array(3) }, grid).ok, false);
  assert.equal(deserializePlanet({ ...d, k: 32 }, grid).ok, false);
  assert.equal(deserializePlanet(null, grid).ok, false);
});

test('JSON round trip', () => {
  const d = serializePlanet(edited()), back = fromJSON(toJSON(d));
  assert.equal(back.ok, true);
  assert.deepEqual(back.data, d);
  assert.equal(fromJSON('{nope').ok, false);
});
