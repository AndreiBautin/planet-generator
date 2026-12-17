# TERRA

Generate, explore and share seeded planets in the browser.

**Live demo:** [Explore TERRA](https://andreibautin.github.io/planet-generator/)

On Dec 17, 2026, the GitHub Pages deployment was verified at [commit `07b0772`](https://github.com/andreibautin/planet-generator/commit/07b0772b697171f27c27655e673605269f4b3aa2).

**Verify:** `pnpm verify`

**Engineering decision and tradeoff:** Generate each world locally as a pure
function of its seed and four dials. Links reproduce worlds without a hosted
game backend, but generator changes must preserve that promise: literal-value
tests pin the output so refactors cannot silently change shared worlds.

## Explore

Procedural planet explorer.

Press **New planet**, choose a type and settings, then **Generate** and a world is born - continents, seas, ice caps,
clouds and a glowing rim of air - that you can spin with a finger, dive
down to and fly over, and share with a link. Every planet comes from a
seed. The same link opens the same world. The planet is generated in this
browser, in workers. There is no hosted game backend.

## What is in a world

TERRA focuses on the natural world. From orbit: wind-driven clouds, the
terminator, moons with phases and eclipses, rings that shadow the ground,
auroras and a sun with a disc and glare. On the ground: seasonal conifers and
broadleaves, rivers and waterfalls, pack ice, lava crust over glowing seams,
oases and palms, and rock along the coasts. Fly through rain, snow, lightning,
rainbows, dawn mist and moonlight, or dive below the waves to reefs and kelp.

The showcase draws no settlements, farm fields, vehicles or artificial night
lights, and no roaming animals (herds, birds or fish). Their older procedural
modules remain in the source; `src/render/scenery.ts` leaves them out.

An on-foot survival experiment was tried and then set aside. It is not in
this app. The archive and the untouched local saves are noted in
[docs/FUTURE-SURVIVAL.md](docs/FUTURE-SURVIVAL.md).

## On a phone

Open the link, then **Add to Home Screen** (Safari's Share menu on iOS;
**Install app** in Chrome's menu on Android). It opens full-screen like an
app and works offline after the first visit. A planet is generated on the
device, so there is nothing to download per world.

- **Drag** to turn it, **flick** to let it coast, **pinch** (or scroll) to zoom.
- **Fly** dives to the ground in the middle of the view and glides on by
  itself: move the cursor away from the centre to steer without holding a button,
  bring it back to the centre to level out, or drag on touchscreens. Scroll or pinch to
  change height. **Land** rises back into orbit. Arrow keys (or WASD) and
  Escape work on a keyboard; **?** lists the keys. While flying, **Dive**
  goes under the sea.
- **Tour** flies itself: to the world's highest peak, largest lake and
  longest river, named as they come into view, then wanders.
- **New planet** opens a draft: Random, Temperate, Ocean, Desert, Frozen or Volcanic, with water, temperature, roughness and season. **Generate** creates it; Cancel or Escape leaves the current world and link untouched. **Back** returns to the one before.
- **Tune** opens the dials - sea level (lava level on volcanic worlds), temperature, roughness and season. They
  are in the link too, so a shared planet arrives as you tuned it.
- **Share** opens the share sheet, or copies the link where there is none.
- **The rail** on the right: sound; **the camera**, which makes a postcard
  (the view holds still, and you pick a framing, the time of day, the
  height and a caption, with a link back to the same place at the same
  hour - **P** takes a plain picture instead); **the atlas** of every world
  this browser has been to, with a star to keep one; **the star system**,
  whose sister worlds you can fly to (zooming far out opens it too);
  **the map** (**M**), where a press flies there; and **clip**, ten seconds
  of the view as a video.

Five kinds of world turn up - temperate, ocean, desert, frozen and volcanic -
the rarer ones less often, and each has its own name.

## The one idea

**A planet is a pure function of its seed.** Generation takes a seed and
four dials and returns numbers. It never touches the renderer, the clock or
`Math.random`. A link is the save for the world itself:
`?seed=k3m9xqa&w=70` opens the same planet on any device. The generator's
output is pinned by literal-value tests so a refactor cannot quietly move
every shared world.

A worker is handed a seed, makes its own planet, and by the same promise
gets the same one. The ground streams in as patches of a quadtree that
refine near the camera.

## Built with

The ground's photographs are CC0 scans from [ambientCG](https://ambientcg.com)
(Grass001, Ground037, Ground054, Rock030, Snow006, Rock035, and Ground077,
Ground003, Moss001, Gravel024 and Ground031 for the biome grounds), cut to
512 px and levelled in the shader so each world keeps its own colours.

TypeScript (strict), Vite, Three.js, Vitest, ESLint and Prettier, managed
with pnpm; a hand-written service worker and a generated icon set, deployed
as a static site to GitHub Pages. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[docs/TESTING.md](docs/TESTING.md) and [SECURITY.md](SECURITY.md).

## Run it

Double-click **`start-app.bat`** (Windows). It checks for Node and pnpm,
installs dependencies on first run, refuses to start if port 5185 is taken,
starts the dev server in its own window and opens
[http://127.0.0.1:5185](http://127.0.0.1:5185).

Or by hand:

```sh
pnpm install
pnpm dev        # http://127.0.0.1:5185
pnpm verify     # typecheck + lint + dead code + format + tests with coverage + build
```
