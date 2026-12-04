# Planet: design

## Intent
A WorldBox-style god sandbox in 3D, in the browser. A procedural planet at 1/5 Earth scale is
inhabited by intelligent species that found settlements, grow into nations, research and fight
across eras on their own. The player is a god who **messes with them**: disasters and aid, at the
scale of a continent or a single person. The fun is poking the world and watching it react;
emergent story is a side effect, not the goal.

## Goals
- Procedural earth-like planet, radius ~1,274 km (1/5 Earth), seeded and reproducible.
- Two species at launch: **Humans** (temperate plains; adaptable, fast to advance) and
  **Sylvari** (elves; forests; long-lived, slow to start wars, regrow forests). Species are data
  plus a model kit, so more can be added without new sim code.
- Civilizations progress through 6 eras: Bronze → Medieval → Gunpowder → Industrial → Modern → Future.
- **Magic and tech are two parallel research tracks.** A civ can invest in either or both. Magic
  power depends on owning **ley-line tiles** (a planetary resource civs fight over, and a god lever).
- Hybrid simulation: settlements, nations and armies are simulated as **aggregates** planet-wide;
  zooming into an area fills it with **individual people** derived from those aggregates, who
  can be smitten or picked up. Effects on individuals write back to the aggregates.
- God tools work at both scales and show a visible effect within ~1 s.
- Installable PWA, playable on iPad.

## Non-goals (for now)
- More species beyond humans and Sylvari (the user will choose later).
- Multiplayer, campaigns, scripted story, or win conditions.
- Realistic climate or physics simulation.
- Planet-wide simulation of individuals.

## Anti-goals (a failure even if it technically works)
- God tools whose effects are only numbers in a panel. Craters, fire, floods and fleeing crowds must be visible.
- A world that stagnates: civs that stop expanding, fighting or advancing if the player does nothing.
- Unplayable frame rate on iPad.
- Species that are hard to tell apart at a glance.

## Constraints
- **Stack (decided):** plain JavaScript ES modules, no build step, three.js (vendored), PWA, the
  same setup as `ggk202/NaturalSelection`. JSDoc where types help.
- Simulation runs in a **Web Worker** on flat typed arrays. The main thread only renders and handles input.
- Tests: `node --test` for the sim, Playwright smoke tests (as in NaturalSelection).
- Saves in IndexedDB.

## Approaches considered
1. **Same stack as NaturalSelection** (picked): no build, three.js, worker sim, reuse its RNG,
   noise, biome, god-tool UI, storage and test patterns.
2. TypeScript + Vite + three.js: type safety, but a build step and no direct reuse.
3. Game engine (Babylon / Godot or Unity web export): heavy, memory-hungry on iPad, no reuse.

Simulation scale: **hybrid** (picked) over individuals everywhere (too sparse at this planet
size) and a smaller planet (drops the 1/5-Earth goal).
Species: **hand-made cast** (picked) over procedural species or templates with variation.
Magic: **parallel track + ley lines** (picked) over species-bound magic or ley-lines-only.

## Design

### Planet
- **Grid:** geodesic hex grid (the dual of a subdivided icosahedron: 12 pentagons, the rest
  hexagons). Default 40,962 cells (~22 km across) with an optional 163,842 (~11 km) for strong
  devices. *(Builder's call: final cell count after a perf test on iPad.)* Each cell stores
  neighbours, position, elevation, temperature, rainfall, biome, resources, ley strength,
  owner nation, settlement id, and transient state (fire, flood, plague, pollution).
- **Generation:** layered 3D noise for continents and mountains (plate-like ridges are a nice to
  have), ~65% ocean. Temperature from latitude and elevation, rainfall from noise and
  distance to sea. Biomes via a Whittaker-style lookup (reuse NaturalSelection's biome ideas).
  Rivers from downhill flow accumulation. **Ley lines:** a handful of great-circle arcs between
  random nodes. Cells near them get ley strength, and node cells are strongest.
- **Rendering:** one globe mesh with per-cell colour and displaced elevation, a water sphere,
  and a simple atmosphere rim. Orbit camera with zoom from full planet to ground level.

### Species (data)
Each species defines: preferred and tolerated biomes, birth and death rates, lifespan,
aggression and diplomacy bias, tech vs magic research bias, expansion rate, colours,
and a **model kit** (body, buildings per era, units per era).
- Humans: plains/grassland preference, high growth, tech bias, medium aggression.
- Sylvari: forest preference, low growth and long life, magic bias, low aggression,
  their territory slowly turns back into forest.

### Aggregate simulation (worker, planet-wide)
- **Time:** 1 tick = 1 in-game month. Default speed ~1 in-game year per 2 s, adjustable,
  pausable. *(Builder tunes.)*
- **Settlement:** cell, population, food, production, buildings level, defence, culture,
  happiness. Grows with food from the surrounding cells, founds new settlements nearby when
  large enough, and can starve, rebel or be captured.
- **Nation:** species, settlements, territory, treasury, tech points and era, magic points and
  era, relations with other nations, and the ley strength it controls (which scales magic output).
  Nations split (civil war or rebellion) and merge (conquest).
- **Research:** two tracks of 6 eras each. Tech era unlocks buildings and units (guns,
  rail, planes, nukes, orbital). Magic era unlocks mage units, wards and spells (fireball
  barrages, healing, weather calling, teleporting armies). A nation's era shown visually is the
  higher of the two, styled by which track leads.
- **Diplomacy & war:** relations drift from border friction, species difference, competition for
  ley lines and resources, and god events. War sends **armies** (aggregate unit stacks with
  strength, moving cell by cell) and, from the Gunpowder era, fleets. Battles are resolved as
  aggregates. Peace, alliances and vassals stay simple.
- **Late-era consequences:** industrial pollution spreads over cells and harms growth. Modern
  nations can use nukes (craters, fallout). The Future era can launch orbital stations or leave
  the planet. *(How "leaving" looks is the builder's call; it must not end the game.)*
- **Anti-stagnation:** a small random "pressure" system (ambition, famine, succession crises,
  inventions) keeps nations moving when the player is idle.

### Close-up layer (main thread, cosmetic but hittable)
- Below a camera altitude threshold, visible cells near settlements and armies spawn
  **individuals**: count is proportional to the aggregate population and capped (~1–3k
  instanced meshes). They walk between buildings, work fields, flee from disasters and fight
  in battles. Buildings render per settlement level, era and species.
- Each individual maps to its parent settlement or army. Killing one decrements the aggregate.
  Picking one up and dropping them elsewhere moves one unit of population (or kills them if
  dropped into the sea or from a height).
- Zooming out despawns individuals. Aggregates remain authoritative.

### God tools
Tool bar like NaturalSelection's god mode; each tool has a brush size that scales with zoom.
- **Disasters:** meteor (crater, fire, kills), earthquake, volcano, tsunami/flood, plague
  (spreads via trade and contact), drought, wildfire, lightning, and *drain ley line*.
- **Aid:** rain, bountiful harvest, heal/cure, inspire (research boost), bless (army strength),
  *surge ley line*.
- **Terrain:** raise/lower land, plant forest.
- **Life:** spawn a settlement of a chosen species, smite one person, pick up & drop.
- **Inspect:** click a cell, settlement, nation, army or person for a panel of its stats.
Every tool must produce a visible effect (particles, decal or terrain change) immediately,
even if the aggregate consequences unfold over the following ticks.

### UI
Top bar: play/pause, speed, world (new seed, size), saves. Bottom: god tool bar. Side panel:
inspector. A small nations list with era, population and wars. Touch first (orbit, pinch zoom, tap tool).

### Persistence
Save/load full world state (seed, cell arrays, entities) to IndexedDB, plus JSON download.

## Phasing (my call; the builder may reorder within reason)
1. **Planet:** grid, generation, globe rendering, camera, terrain god tools, saves.
2. **Civs at aggregate level:** humans and Sylvari, settlements, expansion, nations, research to
   era 2, territory rendering, disasters and aid that affect the aggregates.
3. **Close-up layer:** individuals, buildings, smite and pick up.
4. **War & diplomacy:** armies, battles, fleets, nation splits.
5. **Magic & ley lines:** magic track, ley ownership, spells, ley god tools.
6. **Later eras:** eras 3–6 content, pollution, nukes, future, orbital.

Each phase ends in something playable and deployable.

## Calls made after review (my calls, user may override)
- **Close-up scale:** a cell is ~22 km, so zooming in generates a detailed local terrain patch
  per visible cell from its data (biome, elevation, rivers). People and buildings are drawn
  exaggerated, not true scale, so they stay readable.
- **Determinism:** generation is deterministic from the seed. History is seeded-random but not
  replay-deterministic. God commands are queued into the worker and applied at the next tick.
- **Saves:** carry a schema version. Incompatible saves are rejected with a message until the
  format stabilises; no migrations before then.

## Decided by user after review
- **Target:** M1 iPad Pro at 60 fps. This sets cell count, individual cap and effects budget.
- **Extinction:** an empty planet stays empty until the player spawns someone. The
  anti-stagnation pressure only acts on living nations.
- **AI escalation:** AI nations can use nukes and planet-scale spells on their own; the world
  can wreck itself.

## Left to the builder
Exact formulas and balance numbers, grid cell count after perf testing, file layout,
model-kit art details (low-poly, built from parts, per-species palettes), visual effects,
and which NaturalSelection modules to copy versus rewrite.
