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

checks['storage roundtrip'] = async ({ page, base, assert }) => {
  await blank(page, base);
  const r = await page.evaluate(async () => {
    const s = await import('/src/storage.js');
    const saved = await s.saveWorld('w1', 'World 1', { schemaVersion: 1, seed: 3, k: 8, elevation: new Float32Array([1, 2]), rainfall: new Float32Array([0.5, 0.5]) });
    const list = await s.listWorlds();
    const loaded = await s.loadWorld('w1');
    await s.deleteWorld('w1');
    const after = await s.listWorlds();
    return { saved: saved.ok, names: list.value.map((w) => w.name), seed: list.value[0].seed, elev: Array.from(loaded.value.elevation), isF32: loaded.value.elevation instanceof Float32Array, after: after.value.length };
  });
  assert.deepEqual(r, { saved: true, names: ['World 1'], seed: 3, elev: [1, 2], isF32: true, after: 0 });
};

checks['storage failure is non-fatal'] = async ({ page, base, assert }) => {
  await blank(page, base);
  const r = await page.evaluate(async () => {
    indexedDB.open = () => { throw new Error('blocked'); };
    const s = await import('/src/storage.js');
    return [await s.saveWorld('x', 'X', {}), await s.listWorlds(), await s.loadWorld('x')].map((x) => x.ok);
  });
  assert.deepEqual(r, [false, false, false]);
};

checks['save and load world'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const { c, e } = await elevAtCentre(page);
  await page.click('button[aria-label="Raise"]');
  await page.mouse.click(512, 384);
  await page.waitForFunction(([c, e]) => window.__app.planet.elevation[c] > e + 299, [c, e]);
  await page.click('button[aria-label="Save"]');
  await page.waitForFunction(() => /Saved/.test(document.getElementById('toast').textContent));
  const seed = await page.evaluate(() => window.__app.seed);
  await page.click('button[aria-label="New world"]');
  await page.waitForFunction((s) => window.__app.seed !== s && window.__app.worldGen === window.__app.pendingGen, seed);
  await page.click('button[aria-label="Load"]');
  await page.click(`.world-item >> text=Seed ${seed}`);
  await page.waitForFunction((s) => window.__app.seed === s && window.__app.worldGen === window.__app.pendingGen, seed);
  assert.ok(Math.abs((await page.evaluate((c) => window.__app.planet.elevation[c], c)) - e - 300) <= 1);
};

checks['new world mid-generation'] = async ({ page, base, assert }) => {
  await ready(page, base);
  await page.evaluate(() => { window.__app.generate(11, 128); window.__app.generate(12, 32); });
  await page.waitForFunction(() => window.__app.worldGen === window.__app.pendingGen, null, { timeout: 30000 });
  await page.waitForTimeout(500);
  assert.deepEqual(await page.evaluate(() => [window.__app.grid.count, window.__app.seed]), [10242, 12]);
};

checks['bad save rejected'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const before = await page.evaluate(() => window.__app.seed);
  await page.setInputFiles('#import', { name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ schemaVersion: 2, seed: 1, k: 64, elevation: '', rainfall: '' })) });
  await page.waitForFunction(() => /version/.test(document.getElementById('toast').textContent));
  await page.setInputFiles('#import', { name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('{nope') });
  await page.waitForFunction(() => /not a planet/.test(document.getElementById('toast').textContent));
  assert.equal(await page.evaluate(() => window.__app.seed), before);
};

checks['failed load during pending generation keeps editing alive'] = async ({ page, base, assert }) => {
  await ready(page, base);
  await page.evaluate(() => { window.__app.generate(5, 32); window.__app.load({ schemaVersion: 2, k: 64 }); });
  await page.waitForFunction(() => window.__app.worldGen === window.__app.pendingGen, null, { timeout: 15000 });
  const { c, e } = await elevAtCentre(page);
  await page.evaluate((c) => window.__app.send({ tool: 'raise', cell: c, radiusKm: 50 }), c);
  await page.waitForFunction(([c, e]) => window.__app.planet.elevation[c] > e + 299, [c, e], { timeout: 5000 });
  assert.equal(await page.evaluate(() => window.__app.seed), 5);
};

checks['snapshot answers even while a world is generating'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const r = await page.evaluate(async () => {
    window.__app.generate(6, 32);
    const first = await Promise.race([window.__app.snapshot(), new Promise((r) => setTimeout(() => r('hung'), 5000))]);
    return first === null ? 'null' : first === 'hung' ? 'hung' : first.seed;
  });
  assert.notEqual(r, 'hung');
  assert.notEqual(r, 6); // a stale request must not be answered with the next world
};

checks['new world saves unsaved edits first'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const seed = await page.evaluate(() => window.__app.seed);
  await page.click('button[aria-label="Raise"]');
  await page.mouse.click(512, 384);
  await page.waitForFunction(() => window.__app.dirty);
  await page.click('button[aria-label="New world"]');
  await page.waitForFunction((s) => window.__app.seed !== s && window.__app.worldGen === window.__app.pendingGen, seed);
  const names = await page.evaluate(async () => (await (await import('/src/storage.js')).listWorlds()).value.map((w) => w.name));
  assert.ok(names.includes(`Seed ${seed}`), names.join());
};

checks['pick hits the mountain you see'] = async ({ page, base, assert }) => {
  await ready(page, base);
  const c = await page.evaluate(() => window.__view.pick(512, 384));
  await page.evaluate((c) => { for (let i = 0; i < 50; i++) window.__app.send({ tool: 'raise', cell: c, radiusKm: 120 }); }, c);
  await page.waitForFunction((c) => window.__app.planet.elevation[c] > 7000, c);
  await page.mouse.move(512, 384); await page.mouse.down(); await page.mouse.move(512, 250, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(1500);
  const [x, y] = await page.evaluate((c) => window.__view.project(c), c);
  const got = await page.evaluate(([x, y]) => window.__view.pick(x, y), [x, y]);
  assert.equal(got, c, JSON.stringify({ x, y, got, c, elev: await page.evaluate(([a, b]) => [window.__app.planet.elevation[a], window.__app.planet.elevation[b]], [c, got]) }));
};
