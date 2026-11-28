# TERRA

Procedural planet explorer.

Press **New planet** and a world is born — continents, seas, ice caps,
clouds and a glowing rim of air — that you can spin with a finger, dive
down to and fly over, and share with a link. Every planet comes from a
seed, so the same link always opens the same world, on any device.

**Live:** [andreibautin.github.io/planet-generator](https://andreibautin.github.io/planet-generator/)

## What is in a world

TERRA focuses on the natural world. From orbit: wind-driven clouds, the
terminator, moons with phases and eclipses, rings that shadow the ground,
auroras and a sun with a disc and glare. On the ground: seasonal conifers and
broadleaves, rivers and waterfalls, pack ice, lava crust over glowing seams,
oases and palms, and rock along the coasts. Fly through rain, snow, lightning,
rainbows, dawn mist and moonlight, or dive below the waves to reefs and kelp.

The showcase draws no settlements, farm fields, vehicles or artificial night
lights, and no roaming animals (herds, birds or fish). Their older procedural modules remain in the source; the renderer's
composition in `src/render/scenery.ts` leaves them out.

## On a phone

Open the link, then **Add to Home Screen** (Safari's Share menu on iOS;
**Install app** in Chrome's menu on Android). It opens full-screen like an
app and works offline after the first visit — a planet is generated on the
device, so there is nothing to download per world.

- **Drag** to turn it, **flick** to let it coast, **pinch** (or scroll) to zoom.
- **Fly** glides forward by itself. On desktop, move the mouse toward a side
  to turn, up/down to climb/descend; the centre levels the flight, with no
  dragging or WASD needed. Scroll changes height. On touch, drag to steer
  and pinch for height. **Land** descends to walk on the terrain below;
  **Escape** returns to orbit. Arrow keys/WASD remain optional. **?** lists
  the keys. While flying, **Dive** goes under the sea.
- **Tour** flies itself: to the world's highest peak, largest lake and
  longest river, named as they come into view, then wanders.
- **New planet** makes another; **Back** returns to the one before.
- **Tune** opens the dials — water, temperature, roughness and season. They
  are in the link too, so a shared planet arrives as you tuned it.
- **Share** opens the share sheet, or copies the link where there is none.
- **The rail** on the right: sound; **the camera**, which makes a postcard
  (the view holds still, and you pick a framing, the time of day, the
  height and a caption, with a link back to the same place at the same
  hour — **P** takes a plain picture instead); **the atlas** of every world
  this browser has been to, with a star to keep one; **the star system**,
  whose sister worlds you can fly to (zooming far out opens it too);
  **the map** (**M**), where a press flies there; and **clip**, ten seconds
  of the view as a video.

Five kinds of world turn up — temperate, ocean, desert, frozen and volcanic —
the rarer ones less often, and each has its own name.

## On foot

While flying, **Land** (or the figure on the right) brings you onto the
ground below. Bare-handed: strip bushes for fibre and berries, pick up
stones, fell trees (slowly by hand), then craft an axe, pick and shovel
(Tab). Build three-metre floors, walls and roofs, a campfire and a bed (2,
choose from the palette or press 2/scroll for the next piece, R to rotate);
dig into the ground and fill it again (3);
telekinesis, fire and ice (4 to 6) and flight (F) draw on one energy store
and grow stronger and cheaper with use. Hunger is gentle; nights outside are
cold; some creatures run, some guard their ground, a few hunt. A death
leaves what you carried where you fell, to be recovered once. **T** takes
off again.

Progress is kept in this browser, per seed and generation settings. A stateless
API validates survival, building and power commands (`src/server/worker.ts`);
the browser moves the body against the drawn terrain. Local and Site previews
use the same origin; the existing Pages app calls the declared public Worker.
No account or cloud save.

The saved-camp control on the orbit/flight rail returns to any of this world's
camps with supplies and construction retained. Holding the mouse works one
aimed tree or boulder; release or look away to stop. Craft shows exactly what
is carried and missing; the building outline shares the server's refusal rules.

This is a bounded survival milestone: four 160-metre camps, finite edits and
construction, and at most four unrecovered supply bags (a fifth death discards
the oldest). Full packs refuse harvesting or dismantling that cannot fit;
partial bag recovery leaves the remainder. Rivers and lakes float the body
using the drawn water sheet. Camp structures and creatures use bounded procedural
models, and fires use layered emissive meshes; this is not a finished game,
structural physics system, or an ecology simulator.
See [testing and acceptance limits](docs/TESTING.md).

## Run it

Double-click **`start-app.bat`** (Windows). It checks for Node and pnpm,
installs dependencies on first run, refuses to start if port 5185 is taken,
starts the dev server in its own window, waits for both the page and the actual
survival API, and opens
[http://127.0.0.1:5185](http://127.0.0.1:5185).

`start-app.bat --no-open` performs the same startup and API checks without opening
another project tab. A port collision fails immediately.

Or by hand:

```sh
pnpm install
pnpm dev        # http://127.0.0.1:5185
pnpm verify     # typecheck + lint + dead code + format + tests with coverage + build
```

## The one idea

**A planet is a pure function of its seed.** Generation takes a seed and
four dials and returns numbers; it never touches the renderer, the clock or
`Math.random` — the lint rules make each of those a build error. That is
what lets a link be the whole save file: `?seed=k3m9xqa&w=70` opens the same
planet on any device, today or in a year, and the generator's output is
pinned by literal-value tests so a refactor cannot quietly move every shared
world.

It is also why the slow part could move to workers without a second
thought: a worker is handed a seed, makes its own planet, and by the same
promise gets the same one. The ground streams in as patches of a quadtree
that refine near the camera, so a phone can draw a ridge at your feet and
the horizon behind it.

## Built with

The ground's photographs are CC0 scans from [ambientCG](https://ambientcg.com)
(Grass001, Ground037, Ground054, Rock030, Snow006, Rock035, and Ground077,
Ground003, Moss001, Gravel024 and Ground031 for the biome grounds), cut to
512 px and levelled in the shader so each world keeps its own colours.

TypeScript (strict), Vite, Three.js, Vitest, ESLint and Prettier, managed
with pnpm; a hand-written service worker and a generated icon set, deployed
to GitHub Pages. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[docs/TESTING.md](docs/TESTING.md) and [SECURITY.md](SECURITY.md).
