# Stage 1: Planet Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A seeded, procedural 1/5-Earth globe you can orbit and zoom on an iPad, reshape with
god tools (raise, lower, plant forest, meteor), inspect cell by cell, and save/load.

**Architecture:** A geodesic grid (icosphere vertices are cells) plus generation run in a Web
Worker on flat typed arrays. The main thread renders one vertex-coloured, elevation-displaced
globe mesh and sends god-tool commands to the worker. The worker replies with changed cells only.
Same no-build stack as `ggk202/NaturalSelection`, and some of its files are copied verbatim.

**Tech Stack:** Plain JS ES modules, three.js (vendored), Web Worker, IndexedDB, `node --test`,
Playwright (pre-installed).

**Spec:** `docs/superpowers/specs/2026-12-04-planet-design.md` (Phasing → stage 1).

## Global Constraints
- No build step, no npm dependencies. Serve the folder statically. Node 22 for tests.
- Target: M1 iPad Pro at 60 fps. Default grid 40,962 cells (k=64), optional 163,842 (k=128).
- Planet radius 1,274 km = 1.0 render unit. Sea covers ~65% of cells.
- Generation is deterministic from `(seed, k)`.
- Every god tool shows a visible effect within ~1 s.
- Saves carry `schemaVersion: 1`; unknown versions are rejected with a message, never crash.
- Storage calls resolve to `{ ok, value | error }` and never throw (same as NaturalSelection `src/storage.js`).
- Touch first: one-finger orbit, pinch zoom, tap applies the selected tool.

## Review Focus
1. Tap on empty space or the planet's limb: no command and no error.
2. Brush centred on one of the 12 pentagon cells, or on a pole: affects a symmetric disc and doesn't break the neighbour walk.
3. Raising an ocean cell above sea level turns it into valid land with a biome; lowering land below 0 m turns it into ocean.
4. Rapid taps before the worker replies: all edits apply in order, none are lost.
5. Starting a new world while a previous generation is still running: the stale result is ignored.

---

## File Structure
```
index.html, style.css, manifest.webmanifest, sw.js, README.md, package.json
icons/                        copied from NaturalSelection
vendor/three.module.min.js, vendor/OrbitControls.js   copied
.github/workflows/pages.yml   copied, site file list edited
src/main.js                   wiring: worker client, scene, UI
src/storage.js                IndexedDB (adapted from NaturalSelection)
src/sim/rng.js                copied verbatim
src/sim/grid.js               geodesic grid + nearest-cell walk
src/sim/noise3.js             seeded 3D fbm value noise
src/sim/biomes.js             biome table + biomeOf()
src/sim/planet.js             generatePlanet(): elevation, climate, biomes, rivers, ley
src/sim/tools.js              brush + god-tool commands (pure)
src/sim/save.js               serialize/deserialize planet edits
src/sim/worker.js             worker message handling
src/render/scene.js           renderer, camera, controls, pick, effects
src/render/globe.js           globe + water meshes, per-cell updates
src/ui/dom.js                 copied verbatim (h())
src/ui/toolbar.js             god-tool bar + brush
src/ui/inspector.js           cell panel
src/ui/topbar.js              new world, size, save/load/download
test/*.test.js                unit tests
test-e2e/run.js, blank.html   copied verbatim; checks.js new
```

### Shared data shapes (used by every task)
```js
// Grid (Task 2)
{ k, count, pos: Float32Array(3*count) /* unit vectors */, tris: Uint32Array,
  nbrStart: Uint32Array(count+1), nbrs: Uint32Array }   // CSR adjacency
// Planet (Task 4)
{ seed, k, elevation: Float32Array /* metres, sea level 0 */, temperature: Float32Array /* °C */,
  rainfall: Float32Array /* 0..1 */, biome: Uint8Array, flowTo: Int32Array /* -1 = none */,
  river: Uint8Array /* 0/1 */, ley: Float32Array /* 0..1 */ }
// Command (Task 5)
{ tool: 'raise'|'lower'|'forest'|'meteor', cell: number, radiusKm: number }
```

---

### Task 1: Scaffold and boot

**Files:**
- Create: `package.json`, `index.html`, `style.css`, `manifest.webmanifest`, `README.md`, `src/main.js`
- Copy verbatim from `../NaturalSelection`: `icons/`, `vendor/three.module.min.js`, `vendor/OrbitControls.js`, `src/sim/rng.js`, `src/ui/dom.js`, `test-e2e/run.js`, `test-e2e/blank.html`
- Test: `test/rng.test.js`, `test-e2e/checks.js`

**Interfaces:**
- Produces: `createRng(seed)` (as in NaturalSelection), `h(tag, attrs, ...children)`, the e2e `checks` object pattern.

- [ ] **Step 1:** Copy the files above. `package.json` copies NaturalSelection's scripts (`test`, `e2e`) and is named `planet`. `index.html` mirrors NaturalSelection's (title "Planet", `apple-mobile-web-app-title` "Planet", `<canvas id="view">`, `<div id="ui">`). The manifest has name "Planet", short_name "Planet" and background `#05070d`. `src/main.js` only sets `window.__booted = true`.
- [ ] **Step 2: Write tests.** `test/rng.test.js` checks that the same seed gives the same first 5 values. The `checks.js` test `'boots'` loads `/`, waits for `window.__booted`, and asserts that `errors` is empty.
- [ ] **Step 3:** Run `npm test && npm run e2e`. Expected: both PASS.
- [ ] **Step 4: Commit** `chore: scaffold Planet from NaturalSelection stack`.

### Task 2: Geodesic grid

**Files:** Create `src/sim/grid.js`; Test `test/grid.test.js`

**Interfaces:**
- Produces: `createGrid(k: number) -> Grid` (shape above); `cellAt(grid, x, y, z, start = 0) -> number`.

- [ ] **Step 1: Write failing tests**
```js
test('cell count is 10k²+2', () => { assert.equal(createGrid(8).count, 642); assert.equal(createGrid(64).count, 40962); });
test('12 pentagons, rest hexagons, symmetric', () => {
  const g = createGrid(16); let five = 0;
  for (let i = 0; i < g.count; i++) {
    const n = g.nbrStart[i + 1] - g.nbrStart[i]; if (n === 5) five++; else assert.equal(n, 6);
    for (let j = g.nbrStart[i]; j < g.nbrStart[i + 1]; j++) assert.ok(nbrsOf(g, g.nbrs[j]).includes(i));
  }
  assert.equal(five, 12);
});
test('positions are unit length; tris = 20k² faces', () => { const g = createGrid(8); /* |pos|≈1 ±1e-5 */ assert.equal(g.tris.length, 3 * 20 * 64); });
test('cellAt finds the nearest cell from any start', () => {
  const g = createGrid(16);
  for (const i of [0, 7, 1000, g.count - 1]) assert.equal(cellAt(g, ...posOf(g, i), 123), i);
});
```
- [ ] **Step 2:** Run `node --test test/grid.test.js`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement. Subdivide each icosahedron face into k² triangles and normalise to the sphere. Dedupe shared edge vertices with a Map keyed on rounded coordinates. Build CSR adjacency from the triangle edges. `cellAt` is a greedy walk: move to the neighbour with the largest dot product with (x,y,z) until no neighbour improves. That is exact on a convex Delaunay mesh.
- [ ] **Step 4:** Run the tests. Expected: PASS. Also log `createGrid(128)` build time; it must be < 2 s on desktop.
- [ ] **Step 5: Commit** `feat: geodesic grid with nearest-cell walk`.

### Task 3: 3D noise and biomes

**Files:** Create `src/sim/noise3.js`, `src/sim/biomes.js`; Test `test/noise3.test.js`, `test/biomes.test.js`

**Interfaces:**
- Produces: `createNoise3(rng) -> (x, y, z, octaves = 5) => number in [0,1]`;
  `BIOMES: Array<{ id, name, color: number /* 0xRRGGBB */ }>`, named ids exported as consts;
  `biomeOf(elevM, tempC, rain) -> id`.

- [ ] **Step 1: Write failing tests.** Noise: the same rng seed gives the same value; values over 10k random points lie in [0,1]; `|n(p) - n(p + 1e-4)| < 0.01` (continuity). Biomes: one assert per row of the table below, plus "every id returned has a BIOMES entry".
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Noise is hashed-lattice value noise with smoothstep, summed over octaves (lacunarity 2, gain 0.5) and normalised. `biomeOf` is this exact table, evaluated top-down:

| Condition | Biome |
|---|---|
| e < −200 | DEEP_OCEAN |
| e < 0 | SHALLOW |
| t < −10 | ICE |
| e > 3500 | MOUNTAIN |
| t < 0 | TUNDRA |
| t < 8 | rain > 0.45 ? TAIGA : TUNDRA |
| t < 20 | rain > 0.6 ? TEMPERATE_FOREST : rain > 0.25 ? GRASSLAND : DESERT |
| else | rain > 0.65 ? RAINFOREST : rain > 0.3 ? SAVANNA : DESERT |

Colours are the builder's call, but must be distinct at a glance.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: 3D noise and biome table`.

### Task 4: Planet generation

**Files:** Create `src/sim/planet.js`; Test `test/planet.test.js`

**Interfaces:**
- Consumes: `createGrid`, `createRng`, `createNoise3`, `biomeOf`.
- Produces: `generatePlanet(grid, seed) -> Planet`; `recomputeCells(grid, planet, ids: Iterable<number>)` (recomputes temperature and biome for those cells; reused by Task 5); `RADIUS_KM = 1274`.

- [ ] **Step 1: Write failing tests** on `createGrid(32)`:
```js
test('deterministic', () => assert.deepEqual(gen(1).elevation, gen(1).elevation));
test('different seeds differ', ...);
test('~65% ocean', () => { const f = frac(p, i => p.elevation[i] < 0); assert.ok(f > 0.63 && f < 0.67); });
test('poles colder than equator', () => assert.ok(meanT(|y| > 0.9) < meanT(|y| < 0.1) - 20));
test('rivers flow downhill', () => { for i with flowTo[i] >= 0: assert.ok(elevation[flowTo[i]] < elevation[i]); });
test('ley lines', () => { ley in [0,1]; 0.01 < frac(ley > 0) < 0.15; count(ley >= 0.95) >= 6; });
test('biome matches biomeOf for every cell', ...);
```
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, in this order:
  1. Raw elevation = noise3 fbm (6 octaves) at pos × 1.5, plus a low-frequency continent term (2 octaves at pos × 0.6, weighted ×2). Sea level is the 65th percentile of the raw values. Map below → [−6000, 0) m and above → [0, 8000] m, squaring the land part so mountains are rare.
  2. Temperature = `28 − 55·y²` °C (y = latitude axis), minus 6.5 °C per km of land elevation.
  3. Rainfall = noise3 (separate octave set) × (1 − 0.5·min(1, seaDistCells/20)), where `seaDistCells` is a BFS from ocean cells.
  4. `flowTo` = the lowest neighbour if it's lower, otherwise −1 (land only). Accumulate rainfall in descending elevation order; `river = 1` where accumulated flow > 40 (tuned so rivers are visible at k=64).
  5. Ley: 6 random node cells; connect each to its 2 nearest nodes along great circles. `ley = max(0, 1 − distKm/60)` to the nearest arc, and 1.0 within 40 km of a node.
  6. Biome via `recomputeCells` over all cells.
- [ ] **Step 4:** Run. Expected: PASS. Log k=64 and k=128 generation times; they must be < 1.5 s and < 5 s on desktop.
- [ ] **Step 5: Commit** `feat: procedural planet generation`.

### Task 5: God-tool commands (pure)

**Files:** Create `src/sim/tools.js`; Test `test/tools.test.js`

**Interfaces:**
- Consumes: `recomputeCells`, `RADIUS_KM`.
- Produces: `brushCells(grid, center, radiusKm) -> Array<[cell, weight 0..1]>` (BFS over neighbours within great-circle distance; weight = smoothstep falloff to the edge);
  `applyCommand(grid, planet, cmd) -> Uint32Array` (changed cell ids, sorted).

- [ ] **Step 1: Write failing tests** on `createGrid(32)`, seed 1:
  - `raise` adds up to 300 m at the centre; the centre's elevation increases by 300 ± 1.
  - Raising a SHALLOW cell repeatedly until > 0 m gives a land biome (not DEEP_OCEAN or SHALLOW). `lower` on land until < 0 gives SHALLOW.
  - `forest` sets rainfall to max(rain, 0.7) on land cells only. A cell at 12 °C becomes TEMPERATE_FOREST; ocean cells are unchanged.
  - `meteor` with radiusKm 40: the centre drops by 800 m, and cells at 0.8–1.0 of the radius rise by up to 200 m.
  - Brush centred on a pentagon cell (degree 5): every returned cell is within radiusKm, and the result contains every cell within radiusKm (checked against brute force).
  - Commands applied in sequence equal the same commands replayed on a fresh copy (order preserved).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Each tool mutates elevation or rainfall over `brushCells`, then calls `recomputeCells` on the changed ids.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: terrain god-tool commands`.

### Task 6: Worker and save format

**Files:** Create `src/sim/worker.js`, `src/sim/save.js`; Test `test/save.test.js`, e2e `'worker generates'`

**Interfaces:**
- Consumes: `createGrid`, `generatePlanet`, `applyCommand`.
- Produces: `serializePlanet(planet) -> { schemaVersion: 1, seed, k, elevation, rainfall }` (typed arrays as-is; IndexedDB clones them);
  `deserializePlanet(data, grid) -> { ok: true, planet } | { ok: false, error }` (regenerates from seed, overwrites elevation and rainfall, then `recomputeCells` on all cells; rejects an unknown schemaVersion or array length ≠ grid.count);
  `toJSON(data) / fromJSON(text)` (typed arrays ↔ base64) for download.
  Worker protocol (every message carries `gen`, the generation id from main):
  - main→worker: `{type:'generate', gen, seed, k}`, `{type:'command', gen, cmd}`, `{type:'load', gen, data}`, `{type:'save', gen}`
  - worker→main: `{type:'world', gen, grid:{pos,tris,nbrStart,nbrs,k,count}, planet}`, `{type:'cells', gen, ids, elevation, biome, river}` (values for `ids` only), `{type:'saved', gen, data}`, `{type:'error', gen, message}`

- [ ] **Step 1: Write failing tests.** Save round trip (generate → raise → serialize → deserialize gives equal elevation and biome); rejects `schemaVersion: 2`; rejects a wrong length; JSON round trip. In e2e `'worker generates'`, a page module posts `generate` (k=32) and receives `world` with `grid.count === 10242` within 10 s.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The worker keeps only the current `gen`. A `command` with an old `gen` is dropped, and main ignores replies whose `gen` isn't current (Review Focus 5). Commands are processed in arrival order (Review Focus 4).
- [ ] **Step 4:** Run `npm test && npm run e2e`. Expected: PASS.
- [ ] **Step 5: Commit** `feat: sim worker and save format`.

### Task 7: Globe rendering, camera, picking

**Files:** Create `src/render/scene.js`, `src/render/globe.js`; Modify `src/main.js`; e2e `'globe renders'`, `'pick'`

**Interfaces:**
- Consumes: the worker `world` and `cells` messages, `BIOMES`, `cellAt`.
- Produces: `createScene(canvas) -> { setWorld(grid, planet), updateCells(msg), pick(clientX, clientY) -> number|null /* cell */, altitudeKm(): number, flash(cell, color, ms) }`.
  `window.__view` is set to that object for e2e.

- [ ] **Step 1: Write failing e2e checks.** `'globe renders'`: after boot, the centre canvas pixel isn't the background colour. `'pick'`: `__view.pick(center)` returns an integer; `__view.pick(5, 5)` (space) returns `null` (Review Focus 1).
- [ ] **Step 2:** Run `npm run e2e`. Expected: FAIL.
- [ ] **Step 3:** Implement.
  - Globe: one `BufferGeometry` from `grid.pos` and `tris`. Vertex radius = `1 + max(0, elev)·10/1274000` (10× elevation exaggeration), with vertex colour from biome, blended toward blue where `river`. Light shading comes from a `MeshLambertMaterial` with vertex colours.
  - Water: a sphere at radius 1.0, semi-transparent blue. Background `#05070d`, with a simple additive rim (fresnel) sphere for atmosphere.
  - `updateCells` writes only the changed vertices and sets `needsUpdate`.
  - Controls: OrbitControls around the origin, `minDistance 1.02`, `maxDistance 4`, pan disabled, and rotate speed scaled by `(distance − 1)` so close zoom isn't twitchy.
  - `pick`: analytic ray–unit-sphere intersection, then `cellAt`; `null` on a miss.
  - `flash`: a short-lived sprite or ring at the cell, fading over `ms`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: globe rendering, orbit camera, picking`.

### Task 8: God-tool bar and inspector

**Files:** Create `src/ui/toolbar.js`, `src/ui/inspector.js`, `style.css` additions; Modify `src/main.js`; e2e `'raise via tap'`, `'inspect'`, `'rapid taps'`

**Interfaces:**
- Consumes: `h`, `scene.pick`, `scene.altitudeKm`, `scene.flash`, the worker client `send(cmd)`.
- Produces: `mountToolbar(root, { send, scene, onInspect })`, `mountInspector(root) -> { show(cell, planet) }`.

- [ ] **Step 1: Write failing e2e checks.**
  - `'raise via tap'`: select 🏔 Raise and tap the centre twice; the cell's elevation rises by 600 ± 1 m.
  - `'rapid taps'`: 10 taps in one frame give +3000 m (Review Focus 4).
  - `'inspect'`: tapping shows a panel with biome name, elevation (m), temperature (°C), rainfall (%), river yes/no, and ley %.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement, following NaturalSelection `src/ui/godmode.js` for the tap detection (TAP_PX 10, TAP_MS 250) and button pattern. Tools: 🔍 Inspect, 🏔 Raise, 🕳 Lower, 🌲 Forest, ☄️ Meteor. Brush radius is `clamp(altitudeKm·0.05, 25, 400)` km; the meteor is a fixed 40 km. On tap, the tool calls `send(cmd)` and `scene.flash` at once (visible within 1 s); the meteor flash is orange, 600 ms. Buttons get `aria-label`s.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5: Commit** `feat: god tools and cell inspector`.

### Task 9: Top bar, storage, offline, deploy

**Files:** Create `src/storage.js`, `src/ui/topbar.js`, `sw.js`, `.github/workflows/pages.yml`; Modify `src/main.js`, `README.md`; e2e `'storage roundtrip'`, `'save and load world'`, `'new world mid-generation'`, `'bad save rejected'`

**Interfaces:**
- Consumes: the worker `save`/`load` messages, `toJSON`/`fromJSON`.
- Produces: `saveWorld(id, name, data)`, `loadWorld(id)`, `listWorlds()`, `deleteWorld(id)` (DB `planet`, stores `worlds` (meta) and `worldData`; same never-throw contract as NaturalSelection `src/storage.js`, which it adapts).

- [ ] **Step 1: Write failing e2e checks.**
  - Storage round trip, adapted from NaturalSelection's.
  - `'save and load world'`: raise a cell, save, start a new world, load; the cell's elevation is restored.
  - `'new world mid-generation'`: start k=128 then immediately k=32; the final world has count 10242 (Review Focus 5).
  - `'bad save rejected'`: loading a `schemaVersion: 2` blob shows a toast and keeps the current world.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The top bar has a seed field with 🎲 random, a size toggle (Normal 41k / Detailed 164k), 💾 Save, 📂 Load (list), ⬇ Download JSON and ⬆ Import JSON. Autosave every 60 s while there are unsaved edits. `sw.js` copies NaturalSelection's network-first worker with cache `planet-v1` and this project's file list. `pages.yml` copies NaturalSelection's, with the site file list `index.html style.css manifest.webmanifest sw.js icons src vendor`. The README covers use, iPad install and develop, mirroring NaturalSelection's.
- [ ] **Step 4:** Run `npm test && npm run e2e`. Expected: all PASS.
- [ ] **Step 5: Manual perf check.** Serve over LAN and open on an M1 iPad Pro. At k=64: orbit and zoom at a steady 60 fps (Safari Web Inspector timeline), and generation < 3 s. Record the k=128 numbers in the README. If k=64 misses 60 fps, open an issue before stage 2.
- [ ] **Step 6: Commit** `feat: saves, offline support, Pages deploy`.

---

## Not in stage 1 (later plans)
Civilizations, settlements and nations (stage 2); close-up individuals and detail patches (3);
war (4); magic and ley gameplay (5; ley data exists from Task 4); eras 3–6 (6).
Disasters beyond the meteor, and fire, arrive with stage 2, where they have something to hit.
