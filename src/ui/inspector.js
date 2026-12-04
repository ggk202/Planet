import { h } from './dom.js';
import { BIOMES } from '../sim/biomes.js';

export function mountInspector(root) {
  const body = h('div');
  const panel = h('div', { id: 'inspector', class: 'panel', hidden: true },
    h('button', { class: 'close', 'aria-label': 'Close', onclick: () => { panel.hidden = true; } }, '✕'), body);
  root.append(panel);
  return {
    show(cell, p) {
      const row = (k, v) => h('div', { class: 'row' }, h('span', {}, k), h('b', {}, v));
      body.replaceChildren(h('h3', {}, BIOMES[p.biome[cell]].name),
        row('Elevation', `${Math.round(p.elevation[cell])} m`),
        row('Temperature', `${p.temperature[cell].toFixed(1)} °C`),
        row('Rainfall', `${Math.round(p.rainfall[cell] * 100)}%`),
        row('River', p.river[cell] ? 'yes' : 'no'),
        row('Ley', `${Math.round(p.ley[cell] * 100)}%`),
        h('div', { class: 'muted' }, `Cell ${cell}`));
      panel.hidden = false;
    },
  };
}
