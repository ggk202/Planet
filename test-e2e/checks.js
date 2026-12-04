export const checks = {};

checks['boots'] = async ({ page, base, errors, assert }) => {
  await page.goto(`${base}/`);
  await page.waitForFunction(() => window.__booted, null, { timeout: 15000 });
  assert.deepEqual(errors, []);
};
