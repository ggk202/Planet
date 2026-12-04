import { generatePlanet, recomputeCells, computeRivers } from './planet.js';

export const SCHEMA_VERSION = 1;

// Only the editable state is saved; everything else regenerates from the seed.
export const serializePlanet = (p) => ({
  schemaVersion: SCHEMA_VERSION, seed: p.seed, k: p.k,
  elevation: Float32Array.from(p.elevation), rainfall: Float32Array.from(p.rainfall),
});

export function deserializePlanet(data, grid) {
  if (!data || typeof data !== 'object') return { ok: false, error: 'not a planet save' };
  if (data.schemaVersion !== SCHEMA_VERSION) return { ok: false, error: `unsupported save version ${data.schemaVersion}` };
  if (data.k !== grid.k) return { ok: false, error: `save is for grid size ${data.k}, not ${grid.k}` };
  if (!(data.elevation instanceof Float32Array) || !(data.rainfall instanceof Float32Array)
    || data.elevation.length !== grid.count || data.rainfall.length !== grid.count) return { ok: false, error: 'save data is corrupt' };
  const planet = generatePlanet(grid, data.seed);
  planet.elevation.set(data.elevation);
  planet.rainfall.set(data.rainfall);
  recomputeCells(grid, planet, planet.elevation.keys());
  computeRivers(grid, planet);
  return { ok: true, planet };
}

const b64 = (arr) => {
  const bytes = new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s) => new Float32Array(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer);

export const toJSON = (d) => JSON.stringify({ ...d, elevation: b64(d.elevation), rainfall: b64(d.rainfall) });

export function fromJSON(text) {
  try {
    const d = JSON.parse(text);
    return { ok: true, data: { ...d, elevation: unb64(d.elevation), rainfall: unb64(d.rainfall) } };
  } catch (e) {
    return { ok: false, error: `not a planet file (${e.message})` };
  }
}
