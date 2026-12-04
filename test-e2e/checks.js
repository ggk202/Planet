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
