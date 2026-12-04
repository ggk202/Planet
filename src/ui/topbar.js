import { h } from './dom.js';
import { toJSON, fromJSON } from '../sim/save.js';
import { listWorlds, loadWorld, deleteWorld } from '../storage.js';

const SIZES = [[64, 'Normal (41k cells)'], [128, 'Detailed (164k cells)']];

export function mountTopbar(root, app) {
  const seed = h('input', { id: 'seed', type: 'number', inputmode: 'numeric', 'aria-label': 'Seed', min: 1 });
  const size = h('select', { id: 'size', 'aria-label': 'World size' }, SIZES.map(([k, label]) => h('option', { value: k }, label)));
  const list = h('div', { id: 'worlds', class: 'panel', hidden: true });
  const toastEl = h('div', { id: 'toast', class: 'panel toast', hidden: true });
  const file = h('input', { id: 'import', type: 'file', accept: '.json,application/json', hidden: true, onchange: importFile });
  const btn = (icon, label, onclick) => h('button', { title: label, 'aria-label': label, onclick }, icon);

  root.append(h('div', { id: 'topbar', class: 'panel' },
    seed, btn('🎲', 'Random seed', () => { seed.value = randomSeed(); }), size,
    btn('🆕', 'New world', () => app.generate(Number(seed.value) || randomSeed(), Number(size.value))),
    btn('💾', 'Save', () => app.save()),
    btn('📂', 'Load', showList),
    btn('⬇', 'Download', download),
    btn('⬆', 'Import', () => file.click())), list, toastEl, file);

  let timer = 0;
  function toast(text) {
    toastEl.textContent = text; toastEl.hidden = false;
    clearTimeout(timer); timer = setTimeout(() => { toastEl.hidden = true; }, 3500);
  }

  async function showList() {
    if (!list.hidden) { list.hidden = true; return; }
    const r = await listWorlds();
    if (!r.ok) return toast(`Could not read saves: ${r.error}`);
    list.replaceChildren(r.value.length ? '' : h('div', { class: 'muted' }, 'No saved worlds yet.'),
      ...r.value.map((w) => h('div', { class: 'row' },
        h('button', { class: 'world-item', onclick: () => open(w.id) }, `${w.name} · ${new Date(w.updatedAt).toLocaleString()}`),
        h('button', { 'aria-label': `Delete ${w.name}`, onclick: async () => { await deleteWorld(w.id); list.hidden = true; showList(); } }, '🗑'))));
    list.hidden = false;
  }
  async function open(id) {
    list.hidden = true;
    const r = await loadWorld(id);
    if (!r.ok || !r.value) return toast(`Could not load: ${r.error || 'missing'}`);
    app.load(r.value, id);
  }
  async function download() {
    const data = await app.snapshot();
    if (!data) return toast('The world is still being made; try again in a moment.');
    const a = h('a', { href: URL.createObjectURL(new Blob([toJSON(data)], { type: 'application/json' })), download: `planet-${data.seed}.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function importFile() {
    const f = file.files[0];
    file.value = '';
    if (!f) return;
    const r = fromJSON(await f.text());
    if (!r.ok) return toast(r.error);
    app.load(r.data);
  }

  return {
    toast,
    setWorld(s, k) { seed.value = ''; seed.placeholder = `Seed ${s}`; size.value = k; }, // empty field: New world rolls a fresh seed
  };
}

export const randomSeed = () => 1 + Math.floor(Math.random() * 1e9);
