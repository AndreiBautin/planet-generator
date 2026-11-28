# Architecture

## The shape, and why

Two layers that matter, and two small helpers:

```
src/
  generation/   pure: seed + dials → numbers (heights, colours, positions)
  render/       Three.js: turns those numbers into a scene and draws it
  ui/           the controls (orbit, glide, dials, buttons, share) — drives render
  app/          the link, the config, the clock and the atlas model: pure
  shared/       the logger
  main.ts       the composition root: builds the parts and wires them
  recorder.ts   development only: frame-by-frame driving and measuring,
                loaded by a dynamic import behind config.developer
```

Dependencies point one way: `ui → render → generation`, with `app/` and
`shared/` available to all; `app/` itself reaches only `generation/` and
`shared/`, and `shared/` reaches nothing. **`generation/` imports nothing but itself and
`shared/`** — no Three.js, no DOM, no clock, no `Math.random`.

The domain here is real, which is why it is a layer rather than a folder:
"what does seed k3m9xqa look like" has one right answer that must be the
same on every device and in every release. Isolating it is what makes that
testable in Node without a GPU.

Rendering is not a domain and is not tested by unit tests; it is checked by
eye (see [TESTING.md](TESTING.md)). What _is_ tested on that side is the
logic kept apart from Three.js on purpose — the birth curve, the quality
tiers and governor, the patch quadtree and patch sampling, the swell and
the winds, where a dive lands (`render/places.ts`), the keyboard
(`ui/keys.ts`), and how a finger moves the camera in orbit and in flight.

`render/scene.ts` is still the largest file: `startScene` holds the
renderer, the lights, the per-frame `tick` and the planet swap, because
nearly every part of a frame reads the same camera, sun and shown planet.
What does not need that state lives beside it — `frames.ts` (room and
planet frames), `places.ts`, `starfield.ts`, `post.ts`, `eye-weather.ts`,
`profiler.ts` — and a new per-frame feature goes in a module of its own
with an `update(...)` that `tick` calls, as rain and the kelp do.

For local rain, `surface-data.ts` bakes the world's cloud map; `winds.ts`
carries it, and `eye-weather.ts` reads its cover over the camera.
`scene.ts` passes that strength, eye and near plane to `Rain.update` in
`rain.ts`. Strength eases over elapsed clock time. `rain-motion.ts` defines
the deterministic scene-space drop lattice, life/edge/density fades, wind
slant and cross-faded volume sizes, with numeric mirrors tested in Node.
Its constants are inserted into the GPU shader; the shader draws 3200 soft
ribbons in one mesh. Frozen worlds instead show the retained flake geometry.
This is a bounded local weather effect, without a terrain-contact simulation.

A molten sea follows `water-sheet.ts` through `scene.ts`'s `terrainFor` into
`withLavaDetail` in `lava-detail.ts`. `lava-flow.ts` supplies the tangent current,
fixed hot lanes and locally flow-mapped crust/heat. Organic, warped noise
shapes cooling islands and torn cracks instead of Voronoi cell borders. Its derivative-free GLSL
is inserted after the common noise functions in both shader stages. Vertices
take bounded lift, filtered by the live terrain split angle and the sheet's
depth over its floor; the fragment reads the same field at a pixel footprint
for normals, crust roughness and the heat-to-emission ramp. The molten branch
of `ground-detail.ts` keeps the land's channel and pool masks and reads this
heat field instead of running a separate world-axis texture scroll.

Lava's shore fade uses the same parent-depth interpolation as the ground's
level-of-detail transition. `withLavaDetail` binds `TERRAIN_MORPH`, reads the
sheet's existing `coarseDepth`, and computes `lavaShoreDepth` using
`terrainMorphAt(position)`. That single value feeds both vertex lift and the
fragment depth varying. The whole and quarter water meshes already carry the
required attributes; the change adds no geometry attribute or seed input.

The lava adapter caps the palette's emissive gain locally, keeps rough basalt
readable, and uses the shared current and `lavaTier` to carry a finer cooling
film. That film affects emission and a small, shore-faded normal relief only;
it adds no geometry. Its analytic footprint includes the stream-aligned
stretch, and it fades away before orbit. This material adjustment does not
change the common post-processing exposure or other world's water shaders.

`main.ts` is long for the same reason: it is the one place that holds the
seed, the dials, the system's home and the planet on screen, and most of
its length is panels (atlas, map, system, postcard) whose handlers change
exactly that state. A control that needs only the rig and the planet gets a
file of its own (`ui/dive-button.ts`, `ui/clip-button.ts`); one that
changes which world is shown stays in `main.ts`, where that state lives.

## The rules are lint errors, not prose

`eslint.config.js` enforces, each with a message saying why:

| Rule                                           | Where                       | Why                                                                        |
| ---------------------------------------------- | --------------------------- | -------------------------------------------------------------------------- |
| No `three`, `render/`, `ui/` or `app/` imports | `generation/`               | Generation must run anywhere and give the same numbers.                    |
| No `ui/` imports                               | `render/`                   | The controls drive the renderer, never the reverse.                        |
| No `three`, `render/` or `ui/` imports         | `app/`                      | The link, config and atlas model stay pure and tested in Node.             |
| No imports from the app                        | `shared/`                   | The bottom layer: everything may import it.                                |
| No `new Worker`                                | outside `render/builder.ts` | One place owns the pool, superseding and the queue cap.                    |
| No `localStorage`                              | outside `ui/atlas-store.ts` | Storage is read once, as `unknown`, by a total parser.                     |
| No `Math.random`                               | everywhere                  | One stray call breaks "the same link opens the same planet". Use an `Rng`. |
| No `Date.now`, `new Date()`, `performance.now` | outside `app/clock.ts`      | Time is a parameter, so it can be held still or driven.                    |
| No `import.meta.env`                           | outside `app/config.ts`     | Configuration is parsed once, totally, with defaults.                      |
| No `console`                                   | outside `shared/logger.ts`  | One sink, level-filtered, scalars only.                                    |

Each was proven to fire by writing the violation and watching the build
reject it. `knip` (in `pnpm verify`) fails on an export or a file nothing
reaches, and the page's Content-Security-Policy is described in
[SECURITY.md](../SECURITY.md).

## One request, end to end

Opening `https://andreibautin.github.io/planet-generator/?seed=k3m9xqa&w=70`
and pressing Fly:

1. The **service worker** (`scripts/sw.js`, emitted as `sw.js` by the plugin
   in `vite.config.ts` with the build's exact file list) answers from cache
   if the network is down; otherwise the page loads normally.
2. **`src/main.ts`** reads the config (`app/config.ts`) and the link
   (**`app/link.ts` → `parseLink`**): the seed through `generation/seed.ts`,
   the dials as whole percentages, anything garbled read as its default.
3. **`render/quality.ts` → `pickQuality`** chooses the patch size, how fine
   the ground may split, the cloud texture size, the shadow map and the
   pixel ratio from the screen and core count. **`render/builder.ts`**
   starts a pool of workers (`render/build.worker.ts`, which runs
   `render/work.ts`); every job carries the seed and dials, never a planet,
   and a result for a request that was superseded is dropped.
4. `show` (`main.ts`) calls **`generation/planet.ts` → `createPlanet`** —
   cheap: kind, name and noise functions, each from its own named `fork` of
   the seed. The name goes on screen at once (`ui/hud.ts`). A worker builds
   the drainage map (the `hydrology` job, `generation/hydrology.ts`) and the
   page adopts it with `adoptHydrology`, so rivers, lakes and everything
   that reads them agree with the workers.
5. **`render/scene.ts` → `show`** starts a **`render/patches/terrain.ts`**
   for the planet behind the one on screen and asks a worker for its clouds.
   Each frame the terrain asks **`patches/lod.ts` → `selectLeaves`** which
   cube-sphere patches the camera's view cone needs, requests the missing
   ones ahead of the camera first, and draws the finest one it has for
   each. A worker answers with **`patches/patch-data.ts` → `samplePatch`**
   (height, biome, colour, fine relief from `generation/relief.ts`, water,
   mist, the trees on the ground's own vertices) and the water sheet
   (`patches/water-sheet.ts`), as transferred typed arrays. The sheet's inland
   normals follow neighbouring wet levels, while `water-detail.ts` uses the
   same sampled downhill current for stream ripples and foam. River material
   coordinates from `patches/river-travel.ts` travel through the worker's sheet
   and `work.ts` transfer list to a water-only attribute in `terrain.ts`;
   `water-detail.ts` uses them for downstream foam and a bounded surface ripple.
   Fine river samples pass through `river-obstacles.ts`'s fixed world-tile cache
   and `channel-flow.ts`'s bounded steady solve, using the same carved floor and
   water levels. Wake strength travels in the worker sheet and is packed with
   rapids in `terrain.ts`; no new GPU attribute or page-thread solver is needed.
   `creek-waves.ts` generates small crest displacement and analytic slopes from
   one wave table. The water-only current attribute packs material-coordinate
   fine edge spacing in w; inland.y holds parent edge spacing. Both are
   measured from travel/across fields and blended by geomorph;
   the shader uses it to fade geometry frequencies before undersampling, while
   pixel-filtered normal detail handles crests below the mesh resolution.
6. When the whole faces and the clouds are in, the scene builds the sky,
   air and heavens round the new world and **compiles its shader programs
   first** (`precompile`, so its first frame does not stall), then swaps it
   in (`arrive`), releases the old one's GPU memory and starts the birth
   animation (`render/birth.ts`). `render/scenery.ts` selects a natural-world
   composition: no `lights` worker job, built scenery or aircraft are created,
   and `render/wildlife.ts` makes no birds, herds or fish (`SCENERY.wildlife`
   false), so none is in the scene to update or warm.
   `patches/patch-data.ts` leaves settlement clearings and fields out, and the
   map job in `render/work.ts` requests `bakeMap` without town markers or
   settlement placement. A warm-up (`render/warm.ts`) compiles the natural
   features a dive will need while the planet is still in orbit.
7. **Fly**: `ui/rig.ts` asks the scene where to start (`diveFrom` →
   `render/places.ts`: land under the view that runs on ahead) and starts a
   glide (**`ui/glide.ts`**), which travels a great circle and keeps above
   `canopyRadiusAt` — the same arithmetic the patches and trees are drawn
   with. `ui/flight.ts` blends the orbit camera into the glide over the
   dive; gestures (`ui/controls.ts`) and keys (`ui/keys.ts`) steer it.
   Desktop hover supplies a normalised sustained stick to `glide.advance`;
   it sets a bounded turn rate instead of accumulating pointer-event deltas.
   `rig.ts` clears the stick on camera changes, holds, and open UI; the DOM
   adapter clears it on leave, cancellation, focus loss and hidden documents.
   Touch retains drag steering. The main **Land** control enters survival's
   descent; **Escape** retains the eased return to orbit.

## Where new code goes

- A new rule of the world (terrain, biomes, cloud cover): `generation/`,
  pure, with a test beside it, drawing randomness from a named `fork`.
- A new visual (a shader, a mesh): `render/`. Anything slow per vertex
  goes in `render/patches/patch-data.ts` or `render/work.ts`, where the
  workers run it.
- A new control: `ui/`, which calls into `render/`, with what it decides
  as a pure function beside the DOM wiring (as `keys.ts` and `glide.ts`).
- Anything that reads the drainage map: a worker job in `render/work.ts`,
  never on the page.
- A new piece of configuration: `app/config.ts`, with a default, a test and
  a line in `.env.example`.

## On foot: survival and its server

```
src/
  game/      pure survival rules: World, commands (act), time (simulate),
             camp frame, carving field, layout, powers, goals
  server/    worker.ts: fetch Worker, /api/health and /api/terra/{new,act,simulate}
```

The browser holds each world (`ui/survival-store.ts`, per seed and dials) and
the server holds nothing. A request carries the world and one command, or a
batch of seconds; the server checks it (`parseWorld`, `parseCommand`,
`parseConditions`, all total and bounded), changes it, and answers. The page
adopts the answer, saves it and draws it. If the server cannot be reached the
HUD says so, actions wait, and the last answer stays saved.

From a glide, **Walk here** (`ui/survival.ts`) asks the server to `arrive`:
a new camp (with its creatures, `game/layout.ts`) or the one within 400 m. The
camp is a flat metre frame laid at its anchor (`game/frame.ts`); the survivor
falls from the glide's eye to the ground. `rig.walk` hands the camera to the
survivor, and `CameraView.onFoot` brings the near plane in.

The body (`ui/walk.ts`) is a capsule of spheres pushed out of one field:

- the drawn ground: `Terrain.drawnGround`, the ray from the planet's
  centre meeting the finest drawn patch's own triangle (`patchIndex`
  order), sampled on a quarter-metre grid;
- carved chunks: 8 m cubes sampled on a 0.5 m grid (`game/carve.ts`),
  drawn by marching tetrahedra from the same samples, with the ground's
  fragments cut away inside their boxes (`render/survival/cut.ts`). A dig
  is a sphere of air applied over the ground's height, so digging into a
  hillside leaves the hill over it: a tunnel, not only a crater;
- built pieces (`game/shape.ts` boxes), tree trunks from the drawn forest
  (`Terrain.treesNear`) and boulders.

Trees are the renderer's own: a tree's id is its rounded direction
(`treeIdOf`); felling sets its instance size to nought (`fellIn`) on every
patch that draws it, now and as patches arrive. Rocks, stones and bushes are
`game/layout.ts` props from the seed's `survival` fork: the same list on the
page (which draws only those on dry ground) and on the server (which checks a
harvest against it).

`render/survival/camp-view.ts` draws pieces, props, drops, death bags,
creatures, fires, ice and carved chunks under the scene's `camp` group (it
turns with the planet), in weathered materials so nothing is sunlit past the
terminator. No light is added: fire is emissive and bloomed.

The survival polish follows that same path. `game/build.ts` is shared by the
server build command and the client's placement preview; it does not invent a
second set of resource or clearance rules. `ui/harvest-progress.ts` reads saved
work, while `ui/survival-hold.ts` spaces held mining without queued requests.
`render/survival-feedback.ts` keeps bounded reusable held-tool and impact meshes
in the camp frame. See [interaction details](SURVIVAL-INTERACTION.md),
[survival UI](SURVIVAL-UI.md), and [camp models](SURVIVAL-VISUALS.md).

Time: about once a second the page sends `simulate` with the seconds since the
last batch (at most 12), the seconds flown, the sun's height over the camp,
the rain, and the trees standing near any fire. The server steps a quarter
second at a time: hunger, warmth (night, rain, shelter, fire), health, energy
and flight, creatures (skitters flee, grazers keep their ground, stalkers hunt
day and night alike and fear fire), fire spreading to wooden pieces and
reported trees, ice melting, death (a bag of everything carried, recovered
once), and dawn counting a night survived.
`shared/transport-limits.ts` budgets 1 MiB for a request and 2 MiB for a response. The API tests round-trip a World filled to every accepted collection limit, including long identifiers and fractional coordinates; accepted saves cannot exceed the transport budget merely by reaching those limits. Regrowth timestamps have the world-time range, separate from damage amounts. Malformed UTF-8 is rejected. For the existing GitHub Pages URL, the deployment sets VITE_TERRA_API_BASE to the public Terra Worker and CSP names that one host. The Worker permits credential-free JSON preflights from the existing Pages origin only on its public host. Local development and the Worker-hosted frontend stay same-origin. Existing Pages browser saves and seed URLs retain their origin.
