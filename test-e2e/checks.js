export const checks = {};

checks['boots'] = async ({ page, base, errors, assert }) => {
  await page.goto(`${base}/`);
  await page.waitForFunction(() => window.__booted, null, { timeout: 15000 });
  assert.deepEqual(errors, []);
};

const blank = (page, base) => page.goto(`${base}/test-e2e/blank.html`);

checks['worker generates'] = async ({ page, base, assert }) => {
  await blank(page, base);
  const r = await page.evaluate(() => new Promise((resolve, reject) => {
    const w = new Worker('/src/sim/worker.js', { type: 'module' });
    w.onerror = (e) => reject(new Error(e.message));
    w.onmessage = ({ data }) => resolve({ type: data.type, gen: data.gen, count: data.grid?.count, elev: data.planet?.elevation?.length });
    w.postMessage({ type: 'generate', gen: 1, seed: 7, k: 32 });
    setTimeout(() => reject(new Error('timeout')), 10000);
  }));
  assert.deepEqual(r, { type: 'world', gen: 1, count: 10242, elev: 10242 });
};

checks['worker applies commands in order and drops stale ones'] = async ({ page, base, assert }) => {
  await blank(page, base);
  const r = await page.evaluate(() => new Promise((resolve) => {
    const w = new Worker('/src/sim/worker.js', { type: 'module' }), msgs = [];
    let start;
    w.onmessage = ({ data }) => {
      msgs.push(data);
      if (data.type === 'world') {
        start = data.planet.elevation[100];
        for (let i = 0; i < 10; i++) w.postMessage({ type: 'command', gen: 1, cmd: { tool: 'raise', cell: 100, radiusKm: 50 } });
        w.postMessage({ type: 'command', gen: 0, cmd: { tool: 'raise', cell: 100, radiusKm: 50 } });
        w.postMessage({ type: 'save', gen: 1 });
      }
      if (data.type === 'saved') resolve({ cells: msgs.filter((m) => m.type === 'cells').length, rise: data.data.elevation[100] - start });
    };
    w.postMessage({ type: 'generate', gen: 1, seed: 7, k: 32 });
    setTimeout(() => resolve({ timeout: true }), 10000);
  }));
  assert.equal(r.cells, 10);
  assert.ok(Math.abs(r.rise - 3000) < 1, r.rise);
};

// RGB of one screen pixel (a 1×1 PNG: every PNG filter leaves a lone pixel's bytes raw).
import { inflateSync } from 'node:zlib';
export async function pixel(page, x, y) {
  const png = await page.screenshot({ clip: { x, y, width: 1, height: 1 } });
  const parts = [];
  for (let o = 8; o < png.length; o += 12 + png.readUInt32BE(o)) {
    if (png.toString('latin1', o + 4, o + 8) === 'IDAT') parts.push(png.subarray(o + 8, o + 8 + png.readUInt32BE(o)));
  }
  const raw = inflateSync(Buffer.concat(parts));
  return [raw[1], raw[2], raw[3]];
}
const ready = async (page, base) => {
  await page.goto(`${base}/`);
  await page.waitForFunction(() => window.__app?.planet, null, { timeout: 20000 });
  await page.waitForTimeout(300);
};

checks['globe renders'] = async ({ page, base, errors, assert }) => {
  await ready(page, base);
  const [r, g, b] = await pixel(page, 512, 384);
  assert.ok(Math.abs(r - 0x05) + Math.abs(g - 0x07) + Math.abs(b - 0x0d) > 30, `centre pixel is background: ${[r, g, b]}`);
  assert.deepEqual(errors, []);
};

checks['pick'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const r = await page.evaluate(() => [window.__view.pick(512, 384), window.__view.pick(5, 5)]);
  assert.ok(Number.isInteger(r[0]) && r[0] >= 0, r[0]);
  assert.equal(r[1], null);
};

const elevAtCentre = (page) => page.evaluate(() => { const c = window.__view.pick(512, 384); return { c, e: window.__app.planet.elevation[c] }; });

checks['raise via tap'] = async ({ page, base, assert, errors }) => {
  await ready(page, base);
  const { c, e } = await elevAtCentre(page);
  await page.click('button[aria-label="Raise"]');
  await page.mouse.click(512, 384);
  await page.mouse.click(512, 384);
  await page.waitForFunction(([c, e]) => window.__app.planet.elevation[c] >= e + 599, [c, e], { timeout: 5000 });
  assert.ok(Math.abs((await page.evaluate((c) => window.__app.planet.elevation[c], c)) - e - 600) <= 1);
  assert.deepEqual(errors, []);
};

checks['rapid taps'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const { c, e } = await elevAtCentre(page);
  await page.click('button[aria-label="Raise"]');
  await page.evaluate(() => {
    const cv = document.getElementById('view'), o = { clientX: 512, clientY: 384, isPrimary: true, bubbles: true, pointerId: 1 };
    for (let i = 0; i < 10; i++) { cv.dispatchEvent(new PointerEvent('pointerdown', o)); cv.dispatchEvent(new PointerEvent('pointerup', o)); }
  });
  await page.waitForFunction(([c, e]) => window.__app.planet.elevation[c] >= e + 2999, [c, e], { timeout: 5000 });
  assert.ok(Math.abs((await page.evaluate((c) => window.__app.planet.elevation[c], c)) - e - 3000) <= 1);
};

checks['inspect'] = async ({ page, base, assert }) => {
  await ready(page, base);
  await page.click('button[aria-label="Inspect"]');
  await page.mouse.click(512, 384);
  const text = await page.textContent('#inspector');
  for (const s of ['Elevation', ' m', 'Temperature', '°C', 'Rainfall', '%', 'River', 'Ley']) assert.ok(text.includes(s), `missing ${s}: ${text}`);
  const biome = await page.evaluate(() => window.__app.planet.biome[window.__view.pick(512, 384)]);
  const { BIOMES } = await import('../src/sim/biomes.js');
  assert.ok(text.includes(BIOMES[biome].name), text);
};
