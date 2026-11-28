# Working on Planet Generator

A browser app that generates a planet from a seed and lets you fly around
it. **A planet is a pure function of its seed** — that one promise decides
most of what follows. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for
the shape, [docs/TESTING.md](docs/TESTING.md) for what is and is not tested,
[SECURITY.md](SECURITY.md) for the threat model, and
[docs/HISTORY.md](docs/HISTORY.md) for every round of work, report and fix
behind the rules below — search it for the why behind any number.

## Before you finish anything

```sh
pnpm verify    # typecheck + lint + knip + format:check + tests with coverage + build
```

Use `pnpm typecheck` (`tsc -b`), never `tsc --noEmit` against the root
config: it is a solution file of references, and `--noEmit` against it
checks nothing. The pre-push hook runs `pnpm verify` and full `pnpm audit`;
CI runs the same, and refuses a lockfile entry outside the npm
registry. Coverage has floors (`vitest.config.ts`): lower one only as a
decision, in the commit message.

## The promise: the same link opens the same planet

- **No `Math.random`, anywhere.** All randomness comes from
  `generation/rng.ts`, seeded from the URL. A lint error, with a message.
- **Draw from a named fork per feature** (`rng.fork('terrain')`). A shared
  stream means adding clouds shifts every number terrain draws afterwards.
- **The pinned values in `rng.test.ts` and `planet.test.ts` are the
  promise.** If they fail, a change has moved every shared planet. Updating
  them is a decision to break old links; a deliberate change of look is
  allowed — say so in the commit.
- **`generation/` imports nothing but itself and `shared/`**: no Three.js,
  no DOM, no clock. `app/` reaches only `generation/` and `shared/`.
  `shared/` reaches nothing. All lint rules.
- **Fine relief is added by the renderer, never folded into `surfaceAt`**
  (`generation/relief.ts`, its own fork; `relief.test.ts` checks the pinned
  height has not moved).
- **A new dial defaults to where every old link already is.** Season's
  default (0.25, the equinox) makes both seasonal terms nought; the woods
  stay summer green there. Do the same for the next one.
- **Time comes from a `Clock`** (`app/clock.ts`); animate from elapsed time,
  never per frame. Anything moving in the world (ships, lightning, carts,
  eruptions) is a function of `DETAIL_TIME`, so every device and a recorded
  run see it in the same place.
- **Port 5185, strict**, in `vite.config.ts`, `start-app.bat` and the
  README. Change all three together.

## Workers and the GPU

- **A worker builds from the seed and dials, never from a `Planet`** (it
  holds noise functions, which cannot cross `postMessage`). Only
  `render/builder.ts` makes a `Worker` (lint). Only the newest build is
  shown; a superseded result resolves `undefined`.
- **The worker's planet cache keys on every dial.** It once left out the
  season and served the old snow line.
- **Nothing that reads the drainage map runs on the page**: hydrology,
  lights/harbours/ruins, falls, sights, the world map are worker jobs
  (`render/work.ts`). The page adopts the map (`adoptHydrology`).
- **Release what a planet held on the GPU** (`release` in `scene.ts`).
  Three collects nothing. A texture held in a uniform (the rings' bands) is
  disposed by hand.
- **Every patch geometry wraps the shared index array in its own
  attribute.** Disposing a geometry frees its index's buffer.
- **The ground's vertex shader is at WebGL's sixteen attributes.** A new
  per-vertex attribute on the ground must replace one.
- **A world's programs are made before it is shown** (`precompile`), and a
  dive's are warmed in orbit (`render/warm.ts`). `compileAsync` compiles for
  the render target bound at the time — bind the composer's `readBuffer`
  first. Anything new and heavy built at arrival goes through
  `compileHeld`. `recorder.stats().programs` jumping marks a compile.
- **`sun.castShadow` is always on**; low down, `shadowMap.needsUpdate` is
  set, every `SHADOW_EVERY` frames. Toggling `castShadow` recompiles every
  program. The map must exist before anything samples it — **after any
  shadow change, look at the orbit**: a missing map shadowed the whole day
  side once.
- **Only woods within `TREE_SHADOW_REACH` cast; past `TREE_DETAIL_REACH`
  trees use the 60-triangle model.** `VisibleGroup` skips hidden children
  in `updateMatrixWorld` — use it for anything that parks thousands of
  hidden objects.
- **Both tree models are sculpted by `treeModel`** (`forest.ts`): near and far
  share crown shapes and bough ids, the far one closed at 60 triangles.
  `treeBough.x` is how much of `TREE_PLACE`'s ragging a vertex takes
  (`FOLIAGE_RAG`, 0.3, on both) and `treeBough.y` its bough. Both must carry
  every attribute the shader reads; a new one on one goes on both.

## The ground, the trees and what stands on them

- **What a glide flies over is what the patches draw**: both go through
  `groundRadiusAt`/`drawnHeight` in `patch-data.ts`. The glide's floor is
  `canopyRadiusAt` (ground plus trees); things that stand on the ground use
  `groundRadiusAt`.
- **The drawn mesh is not the true ground on rough terrain** — it runs
  straight between vertices and can stand 0.0006 over `groundRadiusAt` on a
  dune. Small models on rough ground take the highest ground near them
  (`FEEL` in `oases.ts`), or are buried.
- **Mountains are relief plus their materials, both worker-side**: the
  ridges are `fineReliefAt` (through `drawnHeight`, so flight agrees); snow
  and bare stone on them are `alpineLook`/`paintAlpine` in `patch-data.ts`,
  gated by `alpineShare` (the relief's own height mask, never molten).
  Snow there is read from the fine relief at the vertex, not the mesh, so
  it does not move with the level of detail. The pinned colour of a high
  snowfield is mostly highland: it must be painted, or the snow photo is
  tinted brown or pink. `mountain.test.ts` pins lowland, dune and molten
  patches bit for bit.
- **Split only what is seen, a step at a time** (`selectLeaves` with the
  view cone; ask for one level below what is drawn, not the leaf). Patches
  ahead of the camera first (`aheadOf`).
- **Trees are level of detail on the ground's own vertices**
  (`patches/forest.ts`): finer ground shows its ancestor's trees, coarser
  ground a quarter as many, **each the same size**. No tree ever changes
  size — that was reported as trees growing and shrinking. The instanced
  geometry needs the model's index copied too, or nothing draws.
- **A biome is made of its features, and the planet's kind gates what can
  grow** (`featuresAt`, `floorAt`, `groupingsAt`): woods are stands with a
  sharp edge, rock lies in outcrops, the ground is painted from the same
  fields so the canopy stops where the trees stop. Nothing grows on snow,
  trees are gone by height 0.62, an arid world grows no forest, a molten
  one nothing living. Tested; reported every time it slipped.
- **Trees are green first and the palette second**; snow-laden only where
  the ground is snow.
- **The ground wears photographs levelled to the alien palette** (CC0
  scans, `public/textures/`, `PHOTO_MEANS`): colour maps are
  `SRGBColorSpace`, normal maps and baked tiles linear. Reading a photo as
  linear clipped the grass to one tone. Photos swap in on a shared uniform,
  no recompile.
- **Ground photo gradients are explicit** (`render/ground-detail.ts`). Take
  position derivatives before material/triplanar branches and pass them to
  `textureGrad`; implicit texture derivatives inside those branches can
  choose unstable mips. Luminance bump uses a separately filtered broad photo,
  not the fine colour grain. Its footprint is analytic so differentiating
  relief does not differentiate a screen derivative again. The current fade
  calibration assumes 512px photos and about 1.2 mrad per pixel; changing the
  texture size or camera presentation needs a new grazing-ground check.
- **`NearCells` holds three rings of cells** (`HELD_REACH` 0.026); anything
  it holds must fade out inside that, measured from its anchor, or it is met
  part-grown. Two rings reached only 0.0175 near cube seams.
- **Empty instance slots are not drawn** (`drawOnlyLive`); a sized array
  has holes `indexOf(undefined)` skips — fill it.
- **Nothing built is drawn** (`render/scenery.ts`, `SCENERY.built` false):
  no towns, roads, bridges, carts, harbours, ships, lighthouses, ruins,
  aircraft, caravans, city lights, settlement glow, fields, clearings or map
  towns. The generation still places them; the renderer does not compose
  them, and does not ask a worker for them.
- **An oasis is drawn only on gentle ground** (`oasisFits`, deserts.ts):
  a flat pool and draped bank on a cliff stood up the face. Measure the
  drawn ground (`groundRadiusAt`); do not move or flatten the generation.
- **Nothing roams in the scenery** (`SCENERY.wildlife` false; survival's
  camp creatures are separate, server-simulated, drawn only in a camp): `composeWildlife`
  (`render/wildlife.ts`) makes no birds, herds or fish, so none is added,
  updated or warmed. Their generation and pins stay. Kelp, reefs, marine
  snow and weather are not wildlife and stay. With `built` on:
- **The towns are made from the lights** (settlements.ts): a house where a
  window is lit, a road where the faint lights run, the canopy cleared under
  both (`townCoverOf`); `TOWN_LIGHT` is shared so they cannot disagree.
  Thresholds read back from float32 sit a hair under their literal (0.45
  became 0.44).
- **Every built model wears `weathered.ts`** (roughening, moss on facets that
  face up, no sun through the planet, own light that fades with the day).
  Night light on everything is one shared town glow (`town-glow.ts`) and
  moonlight (`moonlight.ts`, added at `aomap_fragment`, which nothing
  replaces; `withMoonlight` returns if already applied).

## Water

- **Hydrology is a priority flood on the level-7 grid**, deterministic and
  memoised per planet. Lakes spread over every flooded cell at their level;
  water is withheld on snow but rivers still carve it.
- **The water sheet runs one vertex past every shore, level**, held under
  dry ground (`DRY`), and level at the water's height where `liftOf` sinks
  low land under `SEA_RADIUS` — otherwise panes of water stand in the
  beach. Dry vertices are discarded in the shader; dry vertices geomorph
  with the ground. Water must share the live ground `stitch` attribute,
  including quarter meshes. `shore-level.ts` keeps inland dry extensions
  below ground; track a neighbouring sea separately from a higher river
  spill so river mouths retain the sea-level clearance ramp. `inland` is settled from wet neighbours.
- **Inland water normals follow wet levels** (`water-sheet.ts`), never the
  hidden dry bank extension. Preserve them in the water vertex shader:
  replacing them with radial swell normals flattens cascades. Stream noise
  filters by its flow-coordinate footprint, and phase offsets stay fixed
  across wraps; changing the noise seed popped the visible phase.
- **Stream motion uses river material coordinates** (`river-travel.ts`),
  sampled only in workers. `travel` is a water vec4: fine/parent outlet
  distance, fine/parent lateral position. Extend it over hidden bank vertices,
  interpolate it with ground morph/stitch and transfer its buffer. Zeroing bank
  coordinates filtered motion out of narrow creeks. Do not add it to ground's
  already full attribute list or put drainage work on the page.
- **Creek obstacles are sampled with the same carved floor/water rule**
  (`wetHeightAt`, patch-data.ts). `river-obstacles.ts` caches fixed world tiles,
  not camera-dependent fields; only level 6+ patches use the bounded worker
  solve. The local steady field is not a full fluid simulation. Pack wake into
  water's existing `rapids` attribute (vec4); an extra wake attribute exceeded
  the actual driver limit even when the geometry attribute count looked safe.
- **The swell is one table** (`swell.ts`): the water shader is generated
  from it and ships ride it by `swellHeaveAt`. Its steepnesses are held
  short of folding by `swell.test.ts`.
- **Creek mini waves share one table** (`creek-waves.ts`) for radial vertex
  lift and analytic fragment slopes. Water's `current` GPU attribute is vec4:
  xyz remains velocity, w bounds neighbour steps in fine material coordinates;
  water's `inland` is vec2 (x kind, y parent material spacing). Worker fields
  remain xyz current and scalar inland.
  Never include w in a speed calculation or infer spacing from scaled velocity.
  The helper's filter pace is one for these material-unit steps; gate its peak
  separately with current. Morph spacing with travel; unresolved
  geometry waves fade instead of changing wavelength. The inland base normal
  still follows wet levels, so fragment wave slopes must add to it.
- **Under the sea**: `rig.submerge`, `DEEP_ENOUGH` 0.0042 (reefs and kelp
  live in water that shallow); neither crossing may step more than a
  frame's settling (`rig.test.ts`).

## Shaders

- **One NaN pixel is a black screen.** `pow`, `sqrt` and `log` bases are
  held by `shader-pow.test.ts`: guard in the call or list the reason.
  Square a signed value by multiplying. Clamp anything interpolation can
  push past its range.
- **Shader errors are silent.** An undeclared varying, a GLSL keyword as a
  name (`out`), a vertex shader calling a derivative (`NOISE_VERTEX` exists
  for this), a uniform declared twice: the program fails and the thing just
  is not drawn. **After any shader patch, look for the thing**, and read the
  console for `VALIDATE_STATUS`.
- **A new noise fades by its own pixel span** (`pixelSpan`, `cloudSpan`) or
  it sparkles from orbit. Textures sampled minified and moving need mipmaps.
- **Points under ~2.6 px twinkle** as the planet turns; size up and dim by
  area.
- **Rain falls down radial up** (`rain-motion.ts`), with lifecycle and
  world-volume wrap fades. Keep its speed and drop size independent of the
  near-plane volume. The numeric helper mirrors the GLSL and supplies its
  constants; tests do not compile the shader. In `rain.ts`, ribbon winding
  must face the camera, near fade uses view depth, and clipping must make
  the same decision for all four corners or a faint tail can stretch across
  the screen. Cloud-strength easing uses elapsed `DETAIL_TIME` seconds.
- **The sky shader only fills the sky**; haze over ground is the fog.
- **Lava uses `lava-flow.ts`**, injected after `NOISE` and before `main`.
  Keep the helper derivative-free: both shader stages use it. Its current,
  moving crust, hot lanes and heat ramp replace the old independent scrolls.
  Vertex relief uses the existing sheet `depth` and the live terrain split
  angle (`TERRAIN_MORPH.y`); a fixed grid angle underfilters coarse devices.
  Fade the bump at the shore too. Analytic pixel footprints keep derivatives
  out of the height later differentiated for normals. Numeric mirrors test
  rules; they do not compile GLSL or guarantee float32 pixel agreement.
- Lava shore relief must use the depth of the ground currently drawn:
  `mix(depth, coarseDepth, terrainMorphAt(position))`, for both vertex lift
  and fragment bump. The water sheet already carries both depths and the
  morph attributes. Using fine depth alone can expose raised crust while
  a coarse parent or stitched edge is still drawn. Keep this in the lava
  adapter; do not change the seed's terrain or add another attribute.
- **Tone mapping is AgX at exposure 1.15 with a mild grade.** Judge exposure
  at a low sun over sand or snow. No film grain: a fixed per-pixel hash
  reads as noise on a moving picture.
- **The sun's light is cut past the terminator in every material**
  (`groundDay`, `treeDay`, `weathered`), which is why moonlight is a
  uniform term, not a second light.

## Flight, controls and the page

- **Desktop flight is a sustained mouse stick**: `controls.ts` reports the
  normalised canvas position without a press; `glide.advance` follows a bounded
  rate, never repeated additive `steer` calls. `rig.ts` clears it for holds,
  tours, walking, camera changes and visible UI. Touch keeps drag steering.
  **Land** means descend into walking; **Escape** keeps the orbit return.

- **A finger is a stick, not a hand on the camera** (`steer`/`advance` in
  glide.ts): a rate of turn and a pitch the nose follows, banking into
  turns; a drag the height of the screen is about half a turn. Pitch is
  clamped near −12.6°, so a link's tilt past that does nothing.
- **What a key does is `keyAction`** (`ui/keys.ts`, pure, tested).
- **A held glide is `stillGlide`**: its eye at exactly ground + altitude,
  which is what lets a `shot=` link reproduce a picture. A link opens held
  still; the first touch or any button lets go.
- **Links are parsed totally** (`app/link.ts`, fuzzed): a garbled or
  out-of-range part opens the plain planet. A glide link under 4‰ altitude
  is refused and opens in orbit — silently.
- **Only `ui/atlas-store.ts` and `ui/survival-store.ts` touch
  `localStorage`** (lint); both read as `unknown` through total parsers;
  atlas pictures must be base64 JPEG.
- **The rail is one flex column**; a mode hides a button with
  `display: none`. No per-mode offsets. Five dock buttons fit 375 px; a
  sixth needs a different layout. Sheets use `showSheet`/`hideSheet`;
  sliders need `refreshSliders()` after a programmatic value.
- **The planet and the glide stay first.** Orbit, Fly, Tour and every
  panel work as before; on-foot survival is entered only from a glide
  (Walk here) and left by taking off. The old `expedition` branch is not
  its source and nothing from it is restored. The survival direction was
  asked for explicitly (2026-11-28) and supersedes the earlier rule that
  this was only the planet and the glide.

## On foot: survival and its server (2026-11-28)

- **The server decides; the browser keeps.** `src/server/worker.ts` is a
  stateless fetch Worker over `src/game/` (pure, Node-tested). Every
  change to a survivor's world (harvest, craft, build, dig, powers,
  sleep, death, time) is `act` or `simulate` there. The page never
  changes a `World` itself; it adopts answers (`survival-api.ts`).
- **A request's world is read when it is sent, and answers are adopted
  in order** (`createApi`). Capturing the world at click time let two
  quick presses spend one log twice. `api.reset()` on a ground change
  drops answers still in flight.
- **Bounded everything**: `MAX_BODY`, `LIMITS`, `MAX_BATCH` seconds per
  simulation, `MAX_CHUNKS` carved chunks (the ground shader's cut array).
  A malformed or oversized request is refused whole, never mended.
- **`game/` imports only itself, `generation/` and `shared/`; `server/`
  never imports the renderer or the page** (lint). Survival randomness
  is `rng.fork('survival')` or a hash of seed and tick: no pin moved.
- **Collision is the drawn ground**: `Terrain.drawnGround` intersects the
  finest drawn patch's own triangle; carved chunks collide with the same
  samples `meshChunk` draws; pieces with `game/shape.ts` boxes. Do not
  collide on foot with `groundRadiusAt`: it is not what is drawn.
- **Water on foot is the drawn water sheet** (`Terrain.drawnWater`,
  `patches/drawn-surface.ts`): the same patch and triangle as the ground,
  visible where the water shader draws it (interpolated `dry` ≤ 0.97, and
  inland water with depth left). `ui/survival-water.ts` measures it along
  the camp column; a drawn patch with no water there is none; no patch
  drawn falls back to the sea's level; a molten sea is crust. Never guess
  a river level from the ground or read the drainage map on the page. A
  body floats with its eye at least 0.12 m over the surface (`walk.ts`).
- **Dug ground is a cut plus a mesh**: `survival/cut.ts` discards ground
  fragments (colour and shadow) inside carved chunk boxes, by uniform;
  no attribute was added. The carved mesh has its own simpler material.
- **Felled trees are size nought in the instance buffer** (`fellIn`), by
  id from the tree's rounded direction (`treeIdOf`), applied to patches
  as they arrive.
- **On foot the near plane is 2e-5** (`CameraView.onFoot`); a metre is
  `METRE` (1e-4) planet radii. A camp is a flat frame (`game/frame.ts`)
  whose heights are measured along its own columns.
- **Saves are `ui/survival-store.ts` only** (lint), keyed by seed and
  dials; an unreadable save is left untouched and survival refuses to
  start rather than overwrite it.
- **On-foot keys go through `attachKeys`** (`ui/survival-input.ts`): named
  by `event.code`, or by `event.key` when the code is empty or
  `Unidentified`; number-pad digits are the row digits; Ctrl/Alt/Meta
  chords and typed fields are left alone; held keys are cleared on blur,
  a hidden page, opening Craft and leaving. The mouse is `free` (a click
  only asks for capture), `captured`, or `refused` (drag to look, click
  to act) — a refused capture is said, never a click that does nothing.
  HUD buttons never take focus, so Space and Enter cannot press them again.
- **The mouse capture is owned through `createCaptureGate`**: a request
  carries an epoch; opening Craft, leaving on foot, a world change and a
  hidden page `revoke` it. A grant kept is one asked for in the current
  epoch while `permitted` (on foot, no panel, page shown); any other is let
  go at `pointerlockchange`. While Craft is open `attachKeys` holds
  nothing and answers only Tab and Escape, leaving Space, Enter and the
  arrows to the recipe buttons; keys are cleared on open and close.
- **Port 5185 serves the API too**: the `terra-api` plugin in
  `vite.config.ts` runs the same worker under dev (`ssrLoadModule`) and
  preview (`dist-server/worker.js`). `pnpm build` makes both bundles.

## Traps

- **The page has a CSP** (`index.html`): anything from another origin, or a
  new `blob:`/`data:` use outside images and media, is blocked silently.
  The build strips the dev server's `ws:` and `blob:` workers (its
  reconnect after a restart) and fails if it cannot find them.
- **Pages shares one origin across the account**: the service worker's
  caches are `planet-generator-*` and it deletes only those.
- **The service worker matches with `ignoreVary`**, and its version hashes
  its own source.
- **`BASE_PATH` is set by the deploy** (`/planet-generator/`). In Git Bash
  prefix `MSYS_NO_PATHCONV=1`; `vite preview` needs `--base`.
- **Icons are generated**: `node scripts/generate-icons.mjs`.
- **Python edits on Windows**: open with `encoding='utf-8'` and
  `newline=''`, or the file comes back cp1252 or CRLF.
- **TypeScript is pinned to 6.x** (typescript-eslint). `crypto.getRandomValues`
  wants a `Uint8Array<ArrayBuffer>`.
- **No wall-clock bounds in tests**: they fail on a busy machine, and
  under coverage.
- **A full pack does not eat the source** (`game/act.ts`): a bush, pebble,
  dismantle, cook, or dig stone is refused whole unless every gained item
  fits the stack. A death bag hands over what fits and keeps the rest until
  a later recover empties it. A fell or a broken boulder is refused when the
  new drop would pass `LIMITS.drops`, so an older drop is not discarded for
  it. A creature's meat drop still uses that oldest-drop slice.

## Checking a change on screen

- **The preview pane draws only while taking a screenshot**, and a hidden
  pane throttles timers to seconds. Pacing and animation are judged on a
  device; `docs/PHONE_CHECKLIST.md` is what only a phone can answer.
- **`?record`** (development builds) puts `window.recorder` on the page:
  `step(ms)`, `bench`, `profile`, `stats`, `terrain`, `sun`, `diveFrom`,
  `glideFrom`, `root`. **Step at real-time pace** (a 33 ms sleep per 33 ms
  step) or the workers starve and stand-ins look like bugs.
- **`?shot=` puts the camera anywhere**: build one with `shotOf` and
  `linkFor`. Golden hour toward the sun on `83tzj46`:
  `shot=g,-9.55,8.738,272,4.0,17.50,8`. Seeds: `83tzj46` temperate,
  `9tcwfzj` frozen and ringed, `h999999` molten, `aaangxg` arid.
- **Screenshots in record mode can be stale**: draw
  `recorder.canvas.toDataURL()` into an overlay `<img>` and screenshot that.
  The pane's `zoom` captures the live canvas, not the overlay. A black
  capture may be a 0 × 0 viewport — set a size first.
- **To find what draws a pixel**, hide or `colorWrite = false` one material
  at a time and read the pixel back; terrain resets `visible` each frame.
  Measure flicker as shimmer per cell over frames, at the reporter's size.
- **The scene rewrites many uniforms every frame**; to force one for a
  check, patch its setter, or the next tick undoes it.
- **Measure a change by what it touched** (`recorder.profile()` medians,
  GPU timer queries), not by the frame's total, which drifts run to run.

## Where new code goes

Generation rule → `generation/` (pure, tested, own fork). Visual →
`render/`, as a module with an `update(...)` that `tick` calls; anything
slow per vertex in `patch-data.ts` or a job in `work.ts`. Control → `ui/`,
with the decision as a pure function beside the DOM wiring. Link format →
`app/link.ts`. Config → `app/config.ts` plus `.env.example`. A new file the
app needs offline from `public/` → `PUBLIC_FILES` in `vite.config.ts`. What
was done and why → a section in `docs/HISTORY.md`; a new invariant or trap
that came out of it → a line here.

## Left open

- Unseen: everything on a real phone, the share sheets, the crest glow with
  the sun ahead, crease shading on a cliff, the rings from below, moonlight
  on water and snow.
- An intermittent 300–510 ms frame some seconds into `9tcwfzj` (JavaScript,
  not a compile or the driver); not found.
- The polish series is closed at the user's request: do not propose more
  look work unprompted.

- Near and far tree proxies share treeModel crown shapes, shading and retained
  bough ids; keep the far foliage closed and at 60 triangles. Do not restore
  the old lathe as a distance shortcut: its silhouette change was visible.
