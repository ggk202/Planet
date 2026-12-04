import { createScene } from './render/scene.js';
import { mountToolbar } from './ui/toolbar.js';
import { mountInspector } from './ui/inspector.js';
import { mountTopbar, randomSeed } from './ui/topbar.js';
import { saveWorld } from './storage.js';

const AUTOSAVE_MS = 60000;
const view = createScene(document.getElementById('view'));
const worker = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' });
let snapshotWaiters = [];

// pendingGen = newest world requested; worldGen = world on screen (commands target it).
export const app = {
  pendingGen: 0, worldGen: 0, grid: null, planet: null, seed: 0, worldId: null, dirty: false,
  async generate(seed, k = 64) { await app.flush(); app.nextId = `world-${Date.now()}`; worker.postMessage({ type: 'generate', gen: ++app.pendingGen, seed, k }); },
  async load(data, id = `world-${Date.now()}`) { await app.flush(); app.nextId = id; worker.postMessage({ type: 'load', gen: ++app.pendingGen, data }); },
  flush() { return app.dirty ? app.save({ quiet: true }) : null; }, // never lose edits when the world changes
  send(cmd) { worker.postMessage({ type: 'command', gen: app.worldGen, cmd }); },
  snapshot() { return new Promise((resolve) => { snapshotWaiters.push(resolve); worker.postMessage({ type: 'save', gen: app.worldGen }); }); },
  async save({ quiet = false } = {}) {
    const data = await app.snapshot();
    if (!data) { topbar.toast('The world is still being made; try again in a moment.'); return { ok: false }; }
    const r = await saveWorld(app.worldId, `Seed ${data.seed}`, data);
    if (r.ok) app.dirty = false;
    if (!quiet || !r.ok) topbar.toast(r.ok ? 'Saved' : `Save failed: ${r.error}`);
    return r;
  },
};

worker.onmessage = ({ data: m }) => {
  if (m.type === 'world') {
    if (m.gen !== app.pendingGen) return; // a newer world was requested meanwhile
    const same = m.restored && m.planet.seed === app.seed && m.grid.k === app.grid?.k; // a failed load gave back the world on screen
    Object.assign(app, { worldGen: m.gen, grid: m.grid, planet: m.planet, seed: m.planet.seed });
    if (!same) Object.assign(app, { worldId: app.nextId, dirty: false });
    view.setWorld(m.grid, m.planet);
    topbar.setWorld(m.planet.seed, m.grid.k);
  } else if (m.type === 'cells') {
    if (m.gen === app.worldGen) { view.updateCells(m); app.dirty = true; }
  } else if (m.type === 'saved') {
    snapshotWaiters.shift()?.(m.data); // the worker answers every save in order
  } else if (m.type === 'error') {
    if (m.gen === app.pendingGen) topbar.toast(m.message);
  }
};

const ui = document.getElementById('ui');
const inspector = mountInspector(ui);
const topbar = mountTopbar(ui, app);
mountToolbar(ui, { send: (cmd) => app.send(cmd), scene: view, onInspect: (cell) => inspector.show(cell, app.planet) });
setInterval(() => app.flush(), AUTOSAVE_MS);
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') app.flush(); }); // iPad apps get killed in the background

window.__app = app;
window.__view = view;
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
app.generate(Number.isInteger(urlSeed) && urlSeed > 0 ? urlSeed : randomSeed());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('service worker:', e));
window.__booted = true;
