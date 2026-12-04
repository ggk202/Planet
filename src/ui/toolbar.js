import { h } from './dom.js';

const TOOLS = [['inspect', '🔍', 'Inspect'], ['raise', '🏔', 'Raise'], ['lower', '🕳', 'Lower'], ['forest', '🌲', 'Forest'], ['meteor', '☄️', 'Meteor']];
const FLASH = { raise: [0xffffff, 400], lower: [0x9fd0ff, 400], forest: [0x7dff7a, 500], meteor: [0xff8a1f, 600] };
const TAP_PX = 10, TAP_MS = 250, METEOR_KM = 40;
export const brushKm = (altitudeKm) => Math.min(400, Math.max(25, altitudeKm * 0.05));

export function mountToolbar(root, { send, scene, onInspect }) {
  let tool = 'inspect';
  const btns = TOOLS.map(([id, icon, label]) => h('button', { 'data-tool': id, title: label, 'aria-label': label, onclick: () => { tool = id; sync(); } }, icon));
  const hint = h('div', { class: 'hint' });
  root.append(h('div', { id: 'tools', class: 'panel' }, btns), hint);
  function sync() {
    for (const b of btns) b.classList.toggle('on', b.dataset.tool === tool);
    hint.textContent = TOOLS.find((t) => t[0] === tool)[2];
  }

  function apply(x, y) {
    const cell = scene.pick(x, y);
    if (cell == null) return;
    if (tool === 'inspect') return onInspect(cell);
    const radiusKm = tool === 'meteor' ? Math.max(METEOR_KM, brushKm(scene.altitudeKm()) * 1.5) : brushKm(scene.altitudeKm());
    send({ tool, cell, radiusKm });
    scene.flash(cell, ...FLASH[tool], radiusKm);
  }

  const canvas = scene.canvas, downs = new Map();
  canvas.addEventListener('pointerdown', (e) => downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now(), multi: downs.size > 0 }));
  canvas.addEventListener('pointerup', (e) => {
    const d = downs.get(e.pointerId);
    downs.delete(e.pointerId);
    if (!d || d.multi || !e.isPrimary) return; // pinches are camera moves, not taps
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < TAP_PX && performance.now() - d.t < TAP_MS) apply(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', (e) => downs.delete(e.pointerId));
  sync();
  return { get tool() { return tool; } };
}
