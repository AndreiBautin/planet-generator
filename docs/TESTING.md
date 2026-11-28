# Testing

The November 28 native-input cross-review also found a refused-mode canvas press
could survive opening Craft and act on mouse release. Craft toggles now discard
that pending press, and the mouseup path independently refuses actions while
Craft is open. This DOM sequence was source-reviewed; the native automation
cannot hold a Windows mouse button while pressing Tab, so it is not claimed as
a reproduced native regression test. Capture-gate tests separately cover an
older promise settling after a newer wanted lock and errors with no current
request.
The final review also covers a newer capture request rejecting after an older
grant was kept: the wanted held lock remains captured and can be reacquired
after release. Pending refused-mode clicks are cleared on blur and hide too.
The API starts and resets to an explicit unchecked status; only a validated
response can show Server ready. A real Worker-backed client regression checks
initial contact and reset without inventing an extra request.

Native local Chrome subsequently revisited the held forest shot: the creek
water was visible in the foreground with banks and trees above it; a Fire
cast reduced energy, returned Fire set, drew the simple flame proxies and
removed a nearby burned tree. Takeoff rose above the canopy. This is appearance
and input evidence, not a measured native swimming trajectory. Held movement,
a complete native harvested/built outpost, touch, and prolonged play remain
unchecked. A separate 79-request HTTP fixture sequence exercised the real API
through harvesting, crafting, building, dismantling once, excavation, power
cost/progress, camp travel, JSON reload, death and recovery once. Its renderer
tree proxies and near-death conditions are explicit test fixtures; it did not
edit browser saves or stand in for native play.

`pnpm verify` runs typecheck, lint, the dead-code check (`knip`), the format
check, the tests with coverage, and the build. The build also packages
`dist/server/index.js` and checks that artifact with `Request` and `Response`.
`/verification.json` stays 503 until a release gate writes provenance. The
gate is the pre-push hook (`.githooks/pre-push`) and CI
(`.github/workflows/ci.yml`), which run the same one command so they cannot
disagree.

## What is prioritised

**What would be silently wrong.** In this app that is overwhelmingly
determinism: a generator that changed its output would keep working, keep
drawing believable planets, and quietly change every planet anybody ever
shared. Nothing else would notice. So:

- **Literal values** pin the generator's output (`rng.test.ts`): not "the
  same seed gives the same sequence" — which passes for a generator that
  changed consistently — but the actual numbers.
- **Forks are independent** of each other and of draws from the parent, so
  adding a feature cannot reshape existing terrain.
- **The planet's shape** (`planet.test.ts`, `clouds.test.ts`): pinned
  heights for known seeds, and the properties a reader would notice if they
  broke — the water dial floods land, poles are icy on a temperate world, a
  molten sea never freezes, every kind turns up, cover means cover.
- **Parsing is total**: a malformed seed, link dial or config value degrades
  rather than throws, and a config typo cannot switch on the wrong mode.
- **The patch quadtree** (`lod.test.ts`, `patch-data.test.ts`): the leaves
  tile the sphere exactly once however close the camera is, the ground
  under the camera splits finest and the far side stays whole, ground
  behind the camera stays coarse while ground ahead splits, neighbours
  agree on their shared edge (positions and normals), and the ground a
  glide follows is the ground the patches draw.
- **Fine relief leaves shared planets alone** (`relief.test.ts`): it lives
  on its own fork and the pinned surface heights do not move.
- **Features and surface patterns** (`features.test.ts`,
  `scatter.test.ts`, `relief.test.ts`): a wood at its fullest is nearly a
  tree per spot with undergrowth under it, an arid world grows no forest
  however damp a patch of it, a boreal belt of pines on cold damp ground,
  no forest in real heat, cacti and rock on a desert floor, pack ice plate
  to plate on a frozen sea, columns and cones on a molten one; neither
  layer ever asks for more than one thing per spot on any kind of world;
  dunes over dry lowland and none on snow or at sea, carrying relief where
  crags carry none; a scatter is deterministic, nothing stands on coarse
  patches, a parent tile holds exactly its children's features, every
  feature stands on the ground the patches draw (a floe on the sea), and
  no two are the same size and shade.
- **Flight** (`glide.test.ts`, `flight.test.ts`): a glide stays on the
  sphere, rises before a ridge, never comes below its clearance over bumpy
  ground, turns the way the finger goes, noses up with a finger moving up
  and climbs as it flies, levels itself when left alone and keeps within
  its ceiling and floor, looks up the sky when pitched up, gains speed in a dive and spends it in
  a climb; a dive turned
  back mid-way rises from where it had got to.
- **The rain's reading of the cloud map** (`rain.test.ts`): one bright texel
  in a map is found by the direction that `SphereGeometry` maps to it, and
  an empty or too-small map reads as clear.
- **The baked ground textures** (`ground-atlas.test.ts`): every kind is a
  full square with real variation, the seam is no sharper than the
  sharpest step inside the square (so it tiles), and the colours stay near
  the middle so the biome's colour shows through.
- **The feel, as pure functions** (`orbit.test.ts`, `birth.test.ts`,
  `quality.test.ts`): a flick coasts the same distance however the frames
  fall, a finger that paused does not fling the planet, the birth lands
  exactly on the finished planet, the governor never steps back up.

- **The trust boundaries are total** (`app/parse.fuzz.test.ts`): thousands
  of seeded junk query strings, hostile JSON shapes in storage and one-piece
  mutations of a real link each come out as a valid link, atlas or config,
  and nothing turns the developer tools on in a build.
- **No shader can black out the frame** (`render/shader-pow.test.ts`):
  every GLSL `pow` and `sqrt` base is guarded in the call or listed with
  the reason it cannot go negative, and every `log` is reasoned. One NaN
  pixel is a black screen; three were found by eye before this held them.
- **The keyboard and the profiler** (`ui/keys.test.ts`,
  `render/profiler.test.ts`): an open sheet takes keys before the flight,
  a caption being typed never sends on P, and part timings by frame.

Generation tests run in Node — no DOM, no WebGL — which also keeps the layer
honest about not reaching for either.

## Natural-world composition

`render/scenery.test.ts` checks the real worker map output against the legacy
map pixels while requiring no town markers; it samples real ground patches at
settlement sites to require no fields and restored natural cover, and constructs
the desert renderer to keep pools and palms without caravan meshes. These checks
preserve the generator's existing seeded output while changing what the showcase
composes. The scene also gates the built-feature worker request and aircraft
construction at that same internal policy. The wildlife tests call the same
`composeWildlife` adapter `scene.ts` uses: with `SCENERY` it returns no birds,
herds or fish and leaves the scene empty (so `warmPrograms` has none to
compile); with `wildlife` on it makes and adds all three, so the off case is
not vacuous; and generation still places herds, flocks and schools. Nothing
here renders a frame: that no animal is seen is not checked on screen.

`render/deserts.test.ts` draws the deserts over real terrain (`aaangxg`): an
oasis the native view found across a cliff is measured steep and nothing of it
is drawn, a flat one is drawn with its pool level at its middle and its palms'
feet just into the sand, and every oasis kept passes the slope limits.
`render/stack-model.test.ts` checks the stack is wound outward and closed
below, since its material is one-sided and the arch lays it across its feet.

Tree geometry checks cover bounds, triangle budgets, matching morph attributes,
material tags, outward trunk faces and per-patch GPU attribute ownership. They
cannot establish whether foliage looks convincing, whether LOD transitions are
pleasant or whether a phone sustains the frame rate; those require native visual
and device review.

## Mountains

`render/patches/mountain.test.ts` runs the relief asset through the real
patch sampler at the highest ground of real seeds (`83tzj46`, `9tcwfzj`,
`2257afq`): every vertex stands on `floorRadiusAt` (rivers only cut
below), the arrays are finite and within the relief band, a snowy close
summit has faces steep enough for rock, neighbouring patches agree on
shape, snow, stone and colour along their edge, the straight-line mesh in
a gully stands less than the glide's clearance over the sampled ground,
and a low glide over the range never comes under its clearance on the real
`canopyRadiusAt`. The material rule is checked for snow in hollows and
stone on crests, none on steep ground or in woods, continuity in both the
relief and the cold, and painted snow and greyer rock on a real summit. A
lowland, a dune sea and molten lowland clear of the snow line are pinned
by digest to the renderer before the mountain pass. The relief tests also
pin cold lowland, seabed, drift, dune and molten high-ground values from
the pre-pass source. None of this shows
that the ranges look right; that is native review.

## What is deliberately not tested, and why

- **Rendering.** Whether a shader looks right is a judgement made by eye in
  the browser, not an assertion. Snapshotting pixels across GPUs and drivers
  produces tests that fail for reasons unrelated to the code. Render code is
  kept thin so there is little logic in it to get wrong.
- **Three.js itself**, and that a mesh was added to a scene: that is testing
  the library, or asserting the code calls what the test expected it to call.
- **Frame timing and performance.** Measured in the browser with real
  hardware when it matters, not in a unit test. The governor's _rule_ is
  tested; whether a given phone needs it is not.
- **The service worker and the worker.** Both are thin glue around browser
  APIs that do not exist in Node. They were checked in a real browser
  against a production build: the worker builds the planet off the main
  thread (a New planet press returns in about a millisecond rather than half
  a second), and with the server stopped a link still opens and generates
  its planet. The deploy's smoke test fetches the manifest and the worker
  from the live site.
- **The terrain streaming, the sky and the fog on screen.** `terrain.ts`
  and the scene are glue around Three.js and workers; they were checked by
  flying in a real browser — patches refine with no cracks, the dive and
  Land work, the desert sky is orange and the night sky dark. Features and the
  ground patterns were judged the same way, on temperate, desert, ocean,
  frozen and volcanic seeds. The agent's
  preview pane draws only when it takes a screenshot, so how quickly the
  ground fills in while flying was not seen at real frame rates, and **a
  real phone was not tried**.
- **The birth animation on screen.** The agent's preview pane does not run
  animation frames while hidden, so the animation was not watched; its
  curve is tested, and it is applied in one small function (`pose`).
- **Most of `render/` and `ui/`, by coverage.** Coverage is gated with
  floors a little under today's figures (`vitest.config.ts`), so it can
  only fall by a deliberate change: generation 93% of lines, app 96%,
  shared 95%, and 58% for the render and ui files that have tests of their
  own. The rest of those folders, WebGL and DOM glue, is outside the count
  on purpose: a floor over it would be met by tests asserting three.js was
  called. The floors are a ratchet, not a target.
- **Wall-clock budgets.** No test asserts how long something takes: one
  that did (hydrology under 3 s) failed on a busy machine, not a slow map.
  Cost is measured with `recorder.bench` and `recorder.profile`.

### Frozen-surface and world-only native checks (2026-11-27)

Parent native Chrome review confirmed the same oasis view loses its herds,
a suitable oasis keeps its new palms, the rejected cliff oasis is absent,
and the corrected coastal arch has solid faces. Short flights over frozen
sea and snowy ground exercised the matte/filtered lighting changes. Shader
errors were checked in the native Console. See HISTORY for exact shots.
These checks do not measure temporal pixel variance, phone cost or every
LOD transition. Dark cliff speckling persists at the rejected-oasis shot;
its cause remains unresolved. Contrast and shadow experiments that did not
remove it were discarded rather than counted as fixes.

### Ground photograph filtering (2026-11-27)

Native Chrome comparison at `83tzj46`, shot
`g,-3.1954,129.1,58,4,13,-11`, showed quieter foreground soil/stone after
reducing photo contrast and separating broad luminance relief from fine colour.
Snowy ground at `g,-2.5,-112.5,0,40,13,-8` and volcanic seed `h999999` in
orbit also rendered. Temperate and volcanic Console inspections showed no
shader errors; the temperate run included a 68ms frame warning. These are
desktop visual checks, not a measured reduction in temporal variance or a
phone performance result. The analytic relief/fine-band footprint assumes
512px photos and about 1.2 mrad per pixel. Other resolutions/FOVs remain
unchecked, as do sustained flight and every blend/LOD transition.

No source-string tests assert the tuning constants: those would not catch a
bad-looking or failing GPU shader. Existing generation/collision tests remain
the regression gate. Angular banks, local water/terrain panes and holes remain
separate from photo grain; this pass does not claim they are repaired.

### Local rain (2026-11-27)

`rain-motion.test.ts` checks downward motion within a visible life, scene-space
anchoring as the eye moves, bounded wrapping and new anchors per life, life/edge
and density fades, tangent wind, layer cross-fade continuity, stable world fall
speed as the volume widens, and strength easing independent of frame rate.
Constants are shared with the generated GLSL; formulas have a numeric mirror.
These tests deliberately do not assert shader source strings or pixel snapshots:
neither proves a working GPU material or convincing rain.

Native Chrome showed soft, short slanted drops on temperate seed `83tzj46`,
shot `g,25,20,60,4,13,-8`, in place of the baseline's long wire-like streaks.
A short flight and the same view at altitude `30` exercised camera movement
and the wider near-plane volume. Frozen `9tcwfzj`, shot
`g,35,-30,60,4,13,-8`, retained visible flakes. These are desktop checks,
not a measured temporal-popping score, sustained flight or phone benchmark.
Rain has no ground-contact splash or accumulation, no depth-buffer soft
intersection, and no new lighting model. Drops are scene-anchored rather
than carried with planet rotation; snow retains its camera-local volume.

### Lava transport and relief (2026-11-27)

`lava-flow.test.ts` checks tangent, bounded and spatially uneven current;
hot-lane alignment and speed; material heat/crust/height bounds; filtered
mean heat; continuous local renewal and staggered phase; close-up motion
versus quiet orbital detail; and bounded, shore-faded, mesh-filtered lift.
The renderer supplies the live terrain split angle, with a regression check
that different quality settings actually change the relief filtering.
Tuning constants are emitted into GLSL and formulas have numeric mirrors.
Longer cruise tests check 8- and 16-second travel on several patches/phases,
and coarse crust at a footprint that filters out cracks. Each requires enough
nonuniform cases to prevent a vacuous pass. A renewal check requires one
handoff per 32-second cycle and a changed coarse pattern after it. The existing
15 current, heat, continuity and relief checks retain their original bounds.
GPU float32 evaluation, shader compilation, convincing colours/motion and
phone cost require separate native-renderer acceptance; the numeric tests
do not assert shader source strings or stand in for those checks.

This is prescribed material transport, with static hot lanes and two local
flow-mapped reads: a 65% cruise followed by a 35% renewal handoff. The crust subtly morphs when a read renews; it is not a
mass/heat-conserving fluid solver. Land channel masks stay fixed, pixel
footprints use an approximate 1.2 mrad angle, and no cooling history or new
solid terrain accumulates. The existing shoreline geometry remains the
authority; relief is capped by `LAVA_PLATE_HEIGHT` and vanishes at nonpositive
sheet depth. Useful native shots on volcanic `h999999` are
`g,-60,60,0,4,13,-11` over open melt and `g,-60,-30,90,4,13,-11` near a shore,
plus orbit and a temperate/frozen regression view.

### Inland shore containment (2026-11-27)

`patches/patch-data.test.ts` samples an actual downhill dry bank beside
wet water and requires its water sheet below the ground. The old rule
fails there. `shore-level.test.ts` separately checks mixed sea/river
mouths, so a fix cannot remove the ocean clearance exception by accident.
`terrain.test.ts` resolves patch jobs without a GPU and checks that the
whole and quarter water meshes share the live ground stitch buffer.
This verifies composition data, not WebGL output. Native Chrome checked
the documented lake and a short flight, with no Console shader errors;
all transitions, the user's unidentified lake and phone cost remain
unchecked.

### Creek shading (2026-11-27)

`water-sheet.test.ts` checks inland normals against a known inclined plane
and checks that changing a neighbouring dry extension's hidden height
does not tilt the water. The previous radial normals fail the plane test.
The normal work stays in the patch worker. Shader numeric guards remain
covered by `shader-pow.test.ts`; those tests do not compile GLSL.
Native Chrome rendered the documented creek and frozen sea and showed no
Console shader errors. Ripples and foam are judged visually, without
asserting screenshots or duplicating shader code in a unit test. Exact
motion quality, every LOD seam and phone performance remain unmeasured.

### River material transport (2026-11-27)

`river-travel.test.ts` checks decreasing distance along a river, confluence
agreement, signed lateral position carried downstream, caching, malformed
receivers/cycles and actual generated segments. `patch-data.test.ts` checks
nonzero phase on wet and hidden bank vertices and exact parent-diagonal
interpolation. `work.test.ts` checks buffer transfer and skirt values;
`terrain.test.ts` checks the vec4 material coordinate and the water attribute
budget on quarter meshes. These tests catch transport/composition failures,
not whether motion looks like fluid. Native motion, shader compilation and
visual limits are recorded separately in the external acceptance receipt.
There is no full fluid simulation, and no claim that every meander, confluence
or LOD seam has been visually accepted.

### Obstacle-aware creek motion (2026-11-27)

The next material review uses the same held creek camera:
`?seed=83tzj46&shot=g,-3.1954,129.1,58,4,13,-11`. Watch multiple frames:
shallow beds should remain readable, grazing water should reflect the sky,
calm reaches should not emit continuous white strings, and small moving surface
detail should break up across the channel while preserving obstacle steering.
Also inspect an ocean and frozen surface because they share `water-detail.ts`.
The full gate catches TypeScript, numeric shader guards and composition, but
does not judge transparency, plausible motion or shader linking on a real GPU.
Do not add source-string assertions for a material tuning pass. Native Console
and appearance checks, with their limitations, belong in the control receipt.

`channel-flow.test.ts` checks no-through-wall velocity, split flow, stagnation,
side acceleration, downstream wake, sealed/slack water, depth-dependent speed,
determinism and finite malformed inputs. `river-obstacles.test.ts` injects an
actual dry cylinder in the same floor/water sampler used for a world tile,
checks that motion bends round it and is zero inside, checks the cached sample
budget/query order and checks phase continuity across a tile inlet. Source
geometry is unchanged; mountain/patch tests retain its pins. `work.test.ts`
checks wake buffer transfer/skirt values and `terrain.test.ts` caps geometry
attributes and checks packed foam data. These numerical checks do not prove
GPU attribute linking: native WebGL failed with an extra wake attribute, which
was packed into the existing slot before final browser review. Exact temporal
realism, all sub-grid gaps, every world-tile/LOD seam and phone performance are
deliberately not claimed by these tests. The external acceptance receipt records
which native view and Console were actually checked.

### Small creek crests (2026-11-27)

`creek-waves.test.ts` checks peak/depth bounds, dry/zero-strength and malformed
inputs, downstream phase motion, exact analytic slopes against finite
differences, spacing/compression fades, fixed phase rates across LOD and
determinism. `terrain.test.ts` checks the new vec4 current packing preserves
every original velocity component and inland kind, contains nonnegative finite material spacing,
conservatively covers horizontal/vertical fine and parent coordinate steps,
copies spacing to skirts, retains
the driver attribute budget and shares the live shoreline stitch in quarters.

Native acceptance must show moving crest shapes at water level, not merely
white highlights from a distant view, and must check shader linking. The CPU
tests cannot prove shader equivalence, GPU appearance, geometric clearance
around every sampled rock, or mobile frame cost; those remain separate checks.
An exported numeric model and generated GLSL share one train table, but no
source-string test is used as a substitute for those visual checks.

### Natural lava visual acceptance

Use the same held close views before and after a material change:
`wmfc5fy&shot=g,-35,35,90,4,13,-11` (hot lane) and
`h999999&shot=g,-60,-30,90,4,13,-11` (cooling skin beside the shore).
A successful shader compile is insufficient: reject a long straight glowing
tile grid, smooth plastic crust, a broad featureless white strip, or a whole
surface drifting at one speed. Check organic broken crust margins, readable
folds/lobes, dark cooled skin against orange exposed melt, and locally carried
motion over more than one renewal period. Also inspect orbit for minification
sparkle, the existing depth-faded shore for protrusion, and a frozen/temperate
world for common-shader regressions. Keep the view and time-of-day consistent
when judging a lighting adjustment; dimming alone does not fix the geometry
of a material pattern. These are native renderer observations, deliberately
not represented by source-string assertions or a synthetic CPU image.

## On foot: survival and its server (2026-11-28)

Tested in Node: every command and its refusals (`game/act.test.ts`;
`game/parse.test.ts` spoils each field of each request and world in turn),
the simulation's vitals, energy, creatures, fire, ice, death and determinism
(`game/simulate.test.ts`), the camp frame, the carving field and its mesh
(vertices on the sampled zero), props, powers and shelter
(`game/world.test.ts`), the worker's routes, limits and refusals
(`server/worker.test.ts`), the API client's ordering, offline state and reset
against the real worker (`ui/survival-api.test.ts`), body physics
(`ui/walk.test.ts`), aiming and piece snapping (`ui/aim.test.ts`) and the
rig's on-foot hand-over (`ui/rig.test.ts`). `src/game/**` and
`src/server/**` have coverage floors of their own.

Not tested, and not seen on screen by this work: the cut shader and carved
meshes as drawn, the camp's models and materials, the drop and take-off on a
device, pointer lock and touch controls, frame cost with a camp in view, and
whether `drawnGround` agrees with the picture at every level of detail,
stitched edge and arriving patch (it reads the fine vertices; a patch sliding
in or a stitched edge can be centimetres off for a moment). Native visual
review is the parent's.
`src/shared/bounded-json.test.ts` checks UTF-8 chunk boundaries, actual byte limits, cancellation, malformed JSON and lock release after interrupted reads. Worker tests send length-less multibyte streams and foreign origins. Survival client tests reject wrong-seed/stale-revision replies, bound pending requests, abort old work on reset, and prevent status-listener reentrancy from adopting a discarded world. These CPU tests do not establish the rendered survival loop.
A full-capacity World fixture exercises every storage list through the real Worker and checks request/response budgets. Long-running regrowth timestamps survive JSON reload past 1000 seconds. Pages integration tests cover the exact public origin, preflight, unrelated-origin rejection, local-server rejection and absence of credential permission. Configuration tests reject an undeclared API base rather than silently redirect browser data.

### On-foot input (2026-11-28)

A native check found key 5 not choosing Fire, Craft not seen opening after
Escape, and canvas clicks not confirming a cast. In the source: keys were read
by `event.code` only (an empty, `Unidentified` or `Numpad5` code did nothing),
a HUD button kept focus after a click so Space or Enter pressed it again, held
keys outlived the Craft panel and a hidden page, and a refused pointer lock
left every click on the view asking for the lock again and never acting; a
cast that worked said nothing. `ui/survival-input.test.ts` drives the actual
listeners (`attachKeys`) with dispatched events: code, key-only,
`Unidentified` and number-pad digits, repeat, release by meaning, chords,
typed fields, inactive state, blur, and every outcome of `requestCapture`.
The DOM wiring in `survival.ts` (mouse modes, Craft, HUD focus) is not run in
Node; whether Craft was really unseen or an automation artefact is the
parent's native recheck.
The final artifact check requests every service-worker precache file (including all normal maps), validates nonempty bytes, and checks HEAD on a missing resource. It also asserts the integrated Worker transport budget and foreign-origin rejection, preventing an older worker worktree build from passing as the hardened release.

A full stack refuses a bush, pebble, dismantle, cook and bonus dig without
changing the source, then accepts the same action once the stack has room.
A death bag recovers what fits, keeps the remainder, and is gone only after
the rest is taken. A fell at `LIMITS.drops` leaves the oldest drop and the
tree. Each successful world still parses. These checks do not draw the camp.

A cross-review then found two lifecycle gaps: a pointer lock granted after
Craft opened, the survivor left, or the world changed was kept (the page only
exited a lock it already held), and keys pressed with Craft open still walked
the survivor. `createCaptureGate` now owns capture by epoch and releases late
or unpermitted grants at `pointerlockchange`; `attachKeys` takes a panel
state. `survival-input.test.ts` covers late grants by promise and by change
event alone, a grant landing after Craft closed again, asking while not
permitted, revoking a held lock, refusal and `pointerlockerror`, and
Craft-open W, digit, E and F suppression with Tab and Escape still acting and
Space, Enter and arrows left native.

Native Chrome on the integrated November 28 source confirmed Tab opening Craft,
arrow/Enter recipe activation (an honest insufficient-materials response), Tab
closing it, key 6 selecting Ice, a real canvas cast producing a solid slab that
remained after selecting Hands, and Escape releasing the cursor. This does not
exercise every late pointer-grant race or sustained movement sequence.

The Windows `start-app.bat --no-open` was actually run with port 5185 free:
the page and `/api/health` answered and the launcher returned success. A second
run refused the occupied port with exit 1. The test server/window was stopped
and the existing operator preview restored. Vite and the launcher now bind
`127.0.0.1`, matching portfolio links instead of depending on Windows localhost
IPv4/IPv6 resolution. Dependency installation on a fresh machine and a missing
Node/pnpm installation were not induced.

### Inland water on foot (2026-11-28)

A ground review found a drop at the 83tzj46 forest shot sliding into a creek
carved about 8 m into the forest floor and resting on its bed with the eye
2.6 m under the river, because only the sea floated a body. The survivor now
reads the drawn water sheet. `render/patches/drawn-surface.test.ts` reads real
worker patches (`samplePatch` with the planet's drainage map, at level 9):
the creek where that drop comes to rest has drawn water deeper than an eye
over its bed; a lake vertex the worker draws (found by searching real patches,
3 m deep) reads as inland water; the forest floor beside the creek and a place
where the drainage map holds a lake the patch does not draw read dry; a patch
with no sheet reads dry; the ground hit on a grid vertex is that vertex's
radius. `ui/survival-water.test.ts` drops the real body into that creek and
that lake with the page's water rule (it floats, eye over the surface, feet
over the bed), checks the column level against the sheet under the anchor,
and covers a dry patch (no water), no patch drawn (sea fallback) and a molten
world (none). `ui/walk.test.ts` holds an afloat eye over the water after a
fast fall, and keeps flying out of water and wading in shallows.
Not tested: the shader's small wave lift over the sheet, and the native look
from the water's surface.

### Survival interaction and presentation polish

Build-preview tests call the actual server `act` and check its refusal and
unchanged inventory, including quarter-turned square duplicates. Placement
tests keep a rotated wall on its cell's edge and bound yaw after many turns.
Harvest tests use saved work and parse colon-containing tree ids. Held-work
tests cover cadence, backpressure, cancellation and no late catch-up burst.
The camp picker regression JSON-round-trips four camps, returns through the
actual arrival command, and retains the original structures and supplies.
Camp model tests check collision envelopes, owned/shared geometry disposal,
site changes, berry regrowth, fire reuse and reduced cosmetic motion. Feedback
allocation/disposal is exercised without a GPU. These checks do not replace
native rendering.

Native local Chrome checks in this pass observed the world-ready first-person
handoff, a four-camp picker returning to Camp 1, current vitals and server state,
Craft costs/prerequisites with arrow navigation and an unavailable recipe that
does not execute, Tab close, and direct Wall selection in Build. Fullscreen and
Escape cursor release were retained. A sustained native mining/building run,
every new procedural structure/creature in its final lighting, touch layout,
and every tool-clipping angle remain unchecked. Pointer-relative drag automation
did not reliably aim the camera; it is not claimed as successful playtesting.

### Mouse flight and landing controls

`ui/glide.test.ts` holds a normalised mouse stick across 30/144 Hz frames,
checks the centre dead zone, bounded sustained rates, neutral recovery and
non-finite input. `ui/rig.test.ts` checks automatic forward movement without
grab/drag/keys, frame-time cancellation when UI opens, and postcard/tour/walking
isolation. `ui/controls.test.ts` drives the event adapter with no mouse-down,
touch, capture loss, blur, visibility and disposal. These are CPU/event-adapter
tests, not a real browser's pointer-capture implementation.

Native local Chrome showed automatic forward flight after Fly, the new Land
route and hint, and terrain advancing without held keys or dragging. The
supported Windows input API positions the pointer using a click, so a pure
hover-only native gesture was not separately automated; event-adapter tests
cover that path. Touch steering and physical mouse feel at every sensitivity
remain user acceptance checks.

The integrated local native check also used the actual Land dock button,
observed the view descend to the snow terrain with Health 100 and Server ready,
then pressed T and observed the on-foot HUD give way to the automatic glide.
It did not simulate a delayed production network, touch landing, or native
touchdown on every roof/water/terrain case. Rig tests hold a banked pose for an
eight-second simulated request and check exact initial camera continuity,
the 600 ms walking blend, failed/cancelled hold release and orbit return.
