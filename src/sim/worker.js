// Sim worker. Every message carries `gen`; commands for an older world are dropped.
import { createGrid } from './grid.js';
import { generatePlanet } from './planet.js';
import { applyCommand } from './tools.js';
import { serializePlanet, deserializePlanet } from './save.js';

const GRID_SIZES = [8, 16, 32, 64, 128]; // untrusted saves must not request a huge grid
let gen = -1, grid = null, planet = null;
const grids = new Map(); // grid depends only on k

const gridFor = (k) => { if (!grids.has(k)) grids.set(k, createGrid(k)); return grids.get(k); };
const sendWorld = (restored = false) => postMessage({ type: 'world', gen, grid, planet, restored });

// Main may have skipped the world this worker holds (it was waiting for this load), so re-send it under the new gen.
function loadFailed(m, message) {
  postMessage({ type: 'error', gen: m.gen, message });
  if (planet) { gen = m.gen; sendWorld(true); }
}

onmessage = ({ data: m }) => {
  try {
    if (m.type === 'generate') {
      grid = gridFor(m.k); planet = generatePlanet(grid, m.seed); gen = m.gen;
      return sendWorld();
    }
    if (m.type === 'load') {
      if (!GRID_SIZES.includes(m.data?.k)) return loadFailed(m, 'not a planet save');
      const g = gridFor(m.data?.k), r = deserializePlanet(m.data, g);
      if (!r.ok) return loadFailed(m, r.error);
      grid = g; planet = r.planet; gen = m.gen;
      return sendWorld();
    }
    if (m.type === 'save') return postMessage({ type: 'saved', gen: m.gen, data: m.gen === gen && planet ? serializePlanet(planet) : null });
    if (m.gen !== gen || !planet) return;
    if (m.type === 'command') {
      const ids = applyCommand(grid, planet, m.cmd), pick = (a) => a.constructor.from(ids, (i) => a[i]);
      return postMessage({ type: 'cells', gen, ids, elevation: pick(planet.elevation), biome: pick(planet.biome),
        river: pick(planet.river), temperature: pick(planet.temperature), rainfall: pick(planet.rainfall) });
    }
  } catch (e) {
    postMessage({ type: 'error', gen: m.gen, message: String(e?.message || e) });
  }
};
