# Planet

A WorldBox-style god sandbox on a procedural 1/5-Earth planet (radius 1,274 km). Runs in the
browser and installs on an iPad. Stage 1 of 6: the planet and terrain god tools; civilizations come next.

## Use it
- **Touch:** drag to orbit, pinch to zoom. Tap with the selected tool.
- **Tools (bottom):** 🔍 inspect a cell, 🏔 raise land, 🕳 lower land, 🌲 plant forest, ☄️ meteor.
  The brush grows as you zoom out.
- **Top bar:** seed (leave empty for a random one), size (Normal 41k cells, Detailed 164k cells),
  🆕 new world, 💾 save, 📂 load, ⬇ download JSON, ⬆ import JSON. Edits autosave every minute.
- `?seed=123` in the URL opens that world.

## Install on iPad
1. In repo **Settings → Pages**, set **Source: GitHub Actions** (one-time).
2. Merge to `main`. The workflow deploys to `https://<user>.github.io/Planet/`.
3. Open it in Safari → Share → **Add to Home Screen**. After the first load it works offline.

## Develop
No build step. Serve the folder with any static server, e.g. `npx serve .`.
- `npm test`: unit tests for the simulation (Node 22).
- `npm run e2e`: browser smoke tests (Playwright + Chromium).

Performance (desktop, Node): generation 0.2 s at 41k cells, 1.0 s at 164k cells.
iPad numbers: not measured yet.

Design: `docs/superpowers/specs/`. Plans: `docs/superpowers/plans/`.
