import { createScene } from './render/scene.js';
import { mountToolbar } from './ui/toolbar.js';
import { mountInspector } from './ui/inspector.js';

const view = createScene(document.getElementById('view'));
const worker = new Worker(new URL('./sim/worker.js', import.meta.url), { type: 'module' });

// pendingGen = newest world requested; worldGen = world on screen (commands target it).
export const app = {
  pendingGen: 0, worldGen: 0, grid: null, planet: null, onError: (msg) => console.warn(msg),
  generate(seed, k = 64) { app.seed = seed; worker.postMessage({ type: 'generate', gen: ++app.pendingGen, seed, k }); },
  send(cmd) { worker.postMessage({ type: 'command', gen: app.worldGen, cmd }); },
};

worker.onmessage = ({ data: m }) => {
  if (m.type === 'world') {
    if (m.gen !== app.pendingGen) return; // a newer world was requested meanwhile
    Object.assign(app, { worldGen: m.gen, grid: m.grid, planet: m.planet });
    view.setWorld(m.grid, m.planet);
  } else if (m.type === 'cells') {
    if (m.gen === app.worldGen) view.updateCells(m);
  } else if (m.type === 'error') {
    if (m.gen === app.pendingGen) app.onError(m.message);
  }
};

const ui = document.getElementById('ui');
const inspector = mountInspector(ui);
mountToolbar(ui, { send: (cmd) => app.send(cmd), scene: view, onInspect: (cell) => inspector.show(cell, app.planet) });

window.__app = app;
window.__view = view;
const urlSeed = Number(new URLSearchParams(location.search).get('seed'));
app.generate(Number.isInteger(urlSeed) && urlSeed > 0 ? urlSeed : Math.floor(Math.random() * 1e9));
window.__booted = true;
