# History

## Survival set aside (2026-11-28)

The on-foot camp was tabled. This app is the procedural explorer again:
seed, dials, orbit, Fly, Tour, map, postcard, share, and the static PWA.
Fly glides forward by itself. Drag and touch steer. Land and Escape return
to orbit.

The last survival tree is `preserve/terra-survival-20261128` at
`1ee4bc92fc138ef990009018f5993e71a9921b52`, also kept as
`control/terra-survival-preserved-20261128.bundle`. Resume notes are
[FUTURE-SURVIVAL.md](FUTURE-SURVIVAL.md). The sections below stay as the
record of how the look and the camp were built. They are not instructions
for the explorer.

## Same-origin worker package (2026-11-28)

`pnpm build` still emits the Vite client and `dist-server/worker.js`. The
package step copies that worker to `dist/server/api.js` and embeds the client
files, including the service worker and ground photographs, under an 8MB raw
cap. `/verification.json` reads a null provenance module and answers 503.
The Site id is the existing project and is not published from this tree.

## Spent resources stay spent (2026-11-28)

Felling, rock breaking and burning append to `removed` and stop at
`LIMITS.removed` (4000). They no longer drop the oldest id to make room, so a
tree or rock already spent cannot be taken again. A bush strip keeps its
900-second regrowth record. An entry whose window has elapsed may be reclaimed;
a record still inside the window is never evicted. At that cap a new strip is
refused. Drops, unfinished damage and death bags still discard their oldest
entry: those are not permanent resource ids, and creature respawn is unchanged.

## Small creek crests (2026-11-27)

The clearer material still lacked actual mini waves. Claude implemented
`render/creek-waves.ts`: one table generates both the CPU function and GLSL for
three oblique, mildly sharpened wave trains. Their fixed phases move downstream
on the existing obstacle-aware travel coordinate. The displacement is bounded
by 14% of wet depth and 0.000018 planet radii, then reduced by current, river,
bank, ice and view masks. This replaces the former near-invisible noise heave.

The same function supplies analytic derivatives for matching crest normals;
it does not derive a normal from a moving light pattern. The existing inland
wet-level normal remains the base. Smaller noise detail is reduced to let the
waves read. Water's existing `current` attribute expands from vec3 to vec4:
xyz velocity is copied intact and w bounds neighbouring fine travel/across
steps. The existing `inland` input expands to vec2, retaining kind in x and
parent material spacing in y, so a coarse parent's limit cannot suppress a
fully fine patch. Their limits interpolate with geomorph. The worker's current
buffer and the driver attribute count are unchanged. The same live ground
stitch and whole/quarter water buffers remain in use.

Both independent reviews found that scaled current is not the coordinate's
transit pace: using it to infer geometry spacing could permit aliases in rapids.
The final adapter measures phase-coordinate edge steps directly, copies them
to the skirts, and supplies filter pace one. Current still gates peak amplitude.

Geometry trains fade between eight and four samples per period, using spacing
morphed toward the parent. Wavelengths and phase rates do not change with LOD.
Pixel-filtered analytic slopes retain sub-grid detail. This is a standard
multiscale rendering approximation: fine shading is not a claim that every
distant vertex resolves every capillary wave. No water tessellation, source
world edits, assets, dependencies or publication were added.

Grok reviewed the spacing/shoreline composition and numerical helper; Claude
reviewed the integration adapter. Their exact frozen inputs and limitations
are in the external receipts. Native wave/Console acceptance is separate from
the numeric gate. The normal is not calculated again from displaced vertices,
so adding the full analytic slope in the fragment does not double it.
Existing faceted banks, blue water panes and sub-grid obstacle limitations
remain. These are prescribed traveling waves, not a shallow-water solver.

## Clearer creek surface (2026-11-27)

The obstacle-aware current still looked like slime: the material forced a
dark green, nearly opaque body, suppressed reflections, and reused one wide
sinusoid for lift, shading and parcel-shaped white strings. Claude's material
revision in `water-detail.ts` uses the existing travel/across coordinates for
three filtered moving noise octaves, with a gentler octave in slack water. It
reduces the bounded vertex lift, removes the periodic body-colour wave and
restricts broken foam to energetic runs, rapids and obstacle wakes.

The creek mask lowers shallow alpha so the already-rendered bed shows through,
uses a restrained neutral body tint and restores the rippled surface's sky and
sun response. Its height derivatives are scaled by the distance covered by a
pixel before `detailBump`, whose screen axes are unit vectors. Unresolved
octaves feed roughness instead of sparkling. Clearcoat is disabled on the
creek because its separate smooth normal would overlay an unrippled sheen.
Ocean, lake and frozen-surface paths remain outside the creek mask. There are
no additional vertex attributes, assets or dependencies.

Native integration found bright shard-like glints and excessive foam in that
first candidate. The parent reduced slope amplitudes and softened the residual
slope toward a 0.12 limit rather than a hard 0.6, raised baseline roughness, removed the inverse-
alpha reflection boost, and reduced the maximum foam cover. Four height noise
samples are now evaluated continuously before differentiation, rather than
turning samples on and off at local masks. This costs four height evaluations
on shared water fragments; it is bounded, not a measured GPU optimization.
Claude's follow-up identified the deeper cause: travel-time coordinates stretch
near obstacles, so noise height divided only by frequency can produce excessive
world-space slopes. Octave amplitudes now compensate measured travel/across
coordinate gradients before normal calculation. A later derivative call is not
undefined merely because its input was calculated conditionally; that part of
Grok's first review was not accepted as a GLSL correctness finding.
Raw octave noise is differentiated before the footprint and coordinate-gradient
weights are applied, avoiding higher-order screen derivatives of those weights.

Grok independently diagnosed the opaque-green and repeating-band problem and
reviewed a frozen candidate snapshot. Its suggestion to multiply a global
phase clock by pointwise current was not adopted: the solved travel coordinate
already carries relative transit time, and a spatially varying clock multiplier
would introduce a phase gradient that grows with elapsed time. The shader's
evolving noise is still a visual approximation, not solved water turbulence.

Low alpha is ordinary blending over the drawn bed, not refraction, transmission,
or reflected banks. Angular banks, sampled-obstacle limits, tile/LOD seams and
local water/terrain panes are not repaired by this material change. The full
gate protects composition and numeric guards; actual native view/Console checks
and remaining appearance limits are recorded outside Git with the control receipt.

## 2026-11-27 - World-only asset pass: native acceptance and limits

Integrated Grok's `e253e3e` palms and rock stacks and Claude's `d32c8e5`
wildlife composition plus `1641c59` placement/winding corrections. Birds,
herds and fish are absent from the composed scene; the generation and all
source modules remain available. Palms use 336 triangles and stacks 168,
shared by their existing instanced draws. No packages or new services.

Native Chrome checked these actual local renderer viewpoints:

- `aaangxg`, `shot=g,16.529,82.983,90,4.0,13.00,-11`: palms on a suitable
  oasis; the herds visible beside it before integration were absent after.
- `aaangxg`, `shot=g,-38.174,126.462,90,4.0,13.00,-11`: the original
  floating green bank and detached pool on the cliff are now omitted.
- `aaangxg`, `shot=g,-40.079,80.911,199,4.0,13.00,-11`: the fractured
  stacks and arch show solid outward faces after the winding correction.
- Ice and snow flight checks are described in the frozen-surface entries
  below. They are short desktop observations, not temporal pixel metrics.

A separate dark speckled region remains on the cliff at the rejected oasis
viewpoint. It survived a contrast-curve experiment and an isolation check
with sun-shadow intensity zero. Both experiments were removed, including
the trial fixed-kernel shadow adapter, and shadows restored before the
final gate. Its cause is not established; do not claim all world surfaces
are free of aliasing. The approved changes quiet ice/snow lighting but are
not a universal graphics completion. Phone performance, all LOD transitions
and every seeded placement remain outside this native acceptance.

## 2026-11-27 — Sculpted oasis palms and fractured coastal stacks

The oasis palm was four segments of a square post and seven flat diamonds.
The sea stack was one seven-sided cylinder, pinched by a hash. Both stay
one shared mesh on the existing instanced draw, with the same foot, the
same unit height, and the same materials.

`palm-model.ts` builds the palm `palmGeometry` now returns. The trunk is a
six-sided tube along a short lean, tapering, with ring scars standing proud
of the grooves. Seven outer fronds droop and five shorter ones rise inside
them. Each frond is a midrib with long and short leaflet tips, so the
outline is a row of leaflets. The foot is still y = 0. The crown stays
inside about half a trunk-height of the stem, so a palm does not swallow
the pool it leans over. A few hundred triangles; every oasis still instances
that one mesh, yawed and leaned as before.

`stack-model.ts` builds the stack `pillarGeometry` now returns. Six beds,
each offset and twisted, with a shelf where the radius changes, a bite
taken out of one side, and a shoulder left proud. The base ring is y = 0
and wider than the crown; the top is lower on the fallen side and capped.
The mesh is still about one unit tall with radial extent under 1.2, because
the arch lays this same mesh on its side and the old span scale assumes
that bulk. Yaw per stack is unchanged, and the mesh is not a solid of
revolution, so that yaw changes the silhouette. Spray, shrink-to-the-foot,
and the pool and arch placement are untouched.

No new dial, shader, or placement seed. Checked by geometry tests: bounds,
ring peaks, leaflet reach, outward trunk faces, shelves, a broken crown,
triangle budgets, and that the desert and coast meshes are these models.
The asset authoring worker did not use a browser; parent native acceptance
is recorded above.

## 2026-11-27 - Soften snow lighting without flattening the ranges

The second frozen-surface path is land snow, separate from sea ice. Its
photograph supplied a full normal-map tilt and an additional luminance
bump; on bright snow that fine lighting can sparkle during camera motion.
Snow now contributes 35 percent of its former texture-normal tilt and a
quarter of the extra luminance bump, with roughness at least 0.8 on full
snow cover. The colour photograph, ridge geometry, exposed stone, other
ground layers and molten shader retain their existing paths.

Native review used the same `83tzj46` mountain postcard as the mountain
pass and released it into flight. The white slopes read more softly while
the rock spines and gullies remained visible in successive captures.
This is bounded native observation, not a high-frame-rate temporal
measurement or proof of zero aliasing on every device.

## 2026-11-27 - Quiet frozen-sea detail during flight

Solid pack ice still received animated high-frequency water-ripple normals
and whitecap noise, while its relief was bumped sixfold and its physical
material retained the ocean clearcoat. Those are sources of moving glints
on a surface that should be frozen. The water shader now damps ripples and
whitecaps with ice cover, makes solid ice matte, and bounds its gentler bump
slope. Open water keeps its existing waves and material response.

The ice relief overload accepts a pixel footprint: narrow leads and ridges
fade before they become subpixel, and the slab and hummock noise have their
own frequency filters. Vertex callers still use footprint zero and the
same displacement field; the change is to shading, not world generation,
coastline or flight height. No new attributes, textures or dependencies.

Native Chrome rendered seed `9tcwfzj` at
`shot=g,45,-180,90,8,13,-10`, then released the postcard into flight.
Successive native captures showed the moving camera and readable floes;
the Console at all levels contained Vite connection and structured logger
messages, with no shader errors. This is a short desktop observation, not
a pixel-level temporal measurement or phone acceptance. The reported
surface has not been confirmed as sea ice rather than snowy land; this
pass addresses the concrete frozen-water shader defect. Existing numeric
shader guards remain the automated protection; appearance requires native
review rather than a source-string test that simply repeats the patch.

## 2026-11-27 — The ranges drawn as rock and snow, not tinted hills

Integrates the highland relief below (Grok's `08b5816`, cherry-picked here
as `bff4c17`) through the real patch sampler; no change to the relief
asset itself. The drawn mesh, `groundRadiusAt`, `floorRadiusAt` and
`canopyRadiusAt` all go through `drawnHeight`, so the new ridges reach the
glide, the dive floor and everything grounded with no second path.

What the source showed. On every acceptance seed 68–100 % of ground above
height 0.45 is the snow biome, and there the pinned `surfaceAt` colour is
mostly the palette's highland (sRGB 0.42, 0.35, 0.27 on `83tzj46` and
`2257afq`): the ground shader tints its snow photograph by that vertex
colour, so a snowy range drew as a smooth brown-pink hill. Rock on a steep
face took the palette's highland and peak, saturated as the hill.

What changed, all in `patch-data.ts`, worker-side, only where
`alpineShare` (the relief's own 0.18–0.55 height mask, never molten, never
sea) is open:

- `alpineLook`: snow lies in a range's hollows and is scoured off its
  crests, read from the fine relief at the vertex (gully under 0.3–0.65,
  crest over 0.65–1.15), not from the mesh, so a point has the same snow at
  every level of detail. Below the snow line, cold sheltered flat ground
  holds snow down to warmth −0.16, never in a wood or on a steep face.
  What the wind bares becomes stone.
- `paintAlpine`: snow is painted the palette's ice (×0.92), and bare stone
  is greyed 45 % towards its own luminance, the same warm grey the shader's
  cliffs use.
- No new vertex attribute, uniform, shader code, dial or exposure change.

Measured at the summits, 32 segments (`control/claude-probe-grok.txt`):

| site                              | steep > 0.06 before → after | snowy-summit mean colour | saturation  |
| --------------------------------- | --------------------------- | ------------------------ | ----------- |
| `9tcwfzj` L9, 0.015,−0.053,0.999  | 0.00 → 0.60                 | 0.335 → 0.624            | 0.26 → 0.13 |
| `83tzj46` L9, 0.069,−0.841,0.537  | 0.48 → 0.83                 | 0.298 → 0.363            | 0.24 → 0.14 |
| `83tzj46` L7                      | 0.51 → 0.54                 | 0.289 → 0.510            | 0.24 → 0.08 |
| `aaangxg` L9, −0.659,0.656,−0.368 | 0.84 → 1.00                 | 0.164 → 0.200            | 0.87 → 0.58 |

The steep share is the relief's work; colour and saturation are this
pass. Patch build cost on mountain ground was within run-to-run noise.

Native parent review checked the combined result in Chrome at
`83tzj46`, `shot=g,-2.5,-112.5,0,40,13,-8`, against the same pre-pass
viewpoint: sharper peaks and branching gullies, with snow now white and
rock exposed along the ridges. A second frozen-world view, `9tcwfzj`,
`shot=g,-3.06,0.86,45,25,13,-8`, showed a distinct snowy ridge chain.
These are desktop still-view checks; phone performance and continuous
flight/LOD transitions remain unchecked visually. Automated checks cover
shared ground sampling, edge agreement and a real-ground glide.

Limitations. `2257afq`'s highest point is a
dome at every relief scale (fine relief 0.34–0.36 across a level-9 patch),
so it stays a smooth white summit — a property of the site, not a defect.
`aaangxg`'s summit is now all rock (orange-grey). The parent integration limits the relief snow band to the mountain mask
and restores the complete previous lowland and molten fields
(`relief.test.ts`), including cold lowland near the snow line. Lowland,
dune and molten patch digests also remain identical (`mountain.test.ts`).
Close up, ridge structure is only
as fine as the relief's highest octave (wavelength ~0.03 rad): a level-9
patch spans 0.003 rad, so the closest views show faces and gullies, not
crags.

## 2026-11-27 ? Keep the mountain pass inside its landform boundary

The parent review compared the relief asset against `85ac8c4`, including
cold lowland and sea ice. Smoothing snow by warmth everywhere changed
those paths; high molten ground also inherited the new alpine shape.
The range now blends out of the complete previous relief field, is closed
on molten worlds, and opens the smoother snow band only with the mountain
mask. Five pre-change values guard cold land, seabed, snow drifts, dunes
and molten high ground. A separate source comparison across four seeds
found exact agreement at 28,692 lowland or molten samples.

Native Chrome review at seed `83tzj46`,
`shot=g,-2.5,-112.5,0,40,13,-8`, showed distinct peaks and branching gullies
against the same baseline view. That checks one desktop viewpoint, not all
seeds, LOD transitions or phone performance. Mountain material integration
is a separate pass; no palms, coastal props or wildlife were changed.

## 2026-11-27 — Highland relief keeps a ridge spine under snow

`fineReliefAt` used to throw away every ridge once a point was labelled
snow, including the ranges, and replace it with a soft drift. Lowland snow
still does that. High ground (the mask from height 0.18 to 0.55) is now a
landform on the existing `planet.fine` fork: the warped ridged field is the
spine, a three-octave cross-ridge cuts branching gullies, and the slow warp
picks a scree shoulder against a steeper wall. An apron of the hills keeps
the slope off the spine from falling back to the bare pinned surface. Snow
cover follows warmth through a band around the old −0.3 cut, and on the
ranges it keeps 84% of that backbone plus a little packed snow.

Outside the mask the lowland mix is the previous one. `surfaceAt` is not
touched. Relief stays in the existing 0 to 2.5 band. One extra ridged
sample (three octaves) runs only where the mountain mask is actually open.

Comparison on seed `k3m9xqa`, roughness 1, synthetic height 0.9, direction
`(0.05, 0.97, −0.2)`: the old ridge mix was 0.749 and snow replaced it
with 0.412. The spine there is 1.332, and snow on that high ground is
1.210, so the crest remains. The same seed at `(0.3, 0.4, 0.86)` and
height 0.1 (below the mask, no dunes) stays 0.28794106. Across 21 real
samples above height 0.55 the high point rose from 0.696 to 1.463. These
numbers do not show that the ranges look right.

## 2026-11-27 ? Trees keep their crown shape at a distance

The old far model was still a stepped lathe, so the improved trees appeared
only inside TREE_DETAIL_REACH. Both distance models now come from treeModel:
the near geometry retains its 358 triangles; the far proxy keeps the crown
mass and every third bough at the same height, angle, shade and variation id.
Its 60 triangles comprise a six-triangle trunk, a closed fourteen-triangle
crown and five closed eight-triangle boughs. No new draws or instance streams.
Both models use the subdued foliage deformation, avoiding the old far-model
brightness and angular distortion change. The near reach rises from 0.05 to
0.065 radii: 30 percent farther, with a potential 69 percent larger detailed
area before terrain thinning. Sustained phone performance is not yet measured.

Far mesh tests cover budget, bounds, unit normals, retained bough identities,
compatible shade and closed foliage edges. A static Claude review caught the
initial open bough shoulders; caps were added within the same budget. Appearance
and distance transitions still require native review; geometry checks do not
prove visual quality. The swap remains discrete, rather than a crossfade.

## 2026-11-26 — Near trees are boughs, not a lathe

The near model in `forest.ts` is no longer a surface of revolution. A tapered
trunk (root flare, eight sides) carries three tiers of four fat sprays: a
narrow woody shoulder, a wide foliage waist and a smaller tip, with the next
tier turned so sky stays between the masses. The broadleaf is the same
triangles lifted into a crown. Both stay at or under the old silhouette
(height 1.05, radius about 0.43) and at most 360 triangles. The far model is
still the five-sided lathe of the old outlines, 60 triangles, on the same
instance buffer. Each patch wraps the shared arrays in its own attributes, so
disposing one wood does not free another's buffers. Crown darkening follows
the kind's own height. Trunk quads wind outward.

These tests check budgets, bounds, bark against leaf, taper, gaps, trunk
winding and attribute ownership. They do not prove the trees look right.
That still needs a native look.

Houses were left as they were.

### Fuller crowns, and the ragging tempered (integration)

Seen natively, the draft's crowns read as four cigar-shaped lobes a tier
on a bare pole, the same in every tree, and the vertex shader's ragging
(built for the smooth lathe) made the sculpted facets harsh. On Grok's
foundation (its per-patch attribute ownership and kind-blended crown
height kept):

- **The model** (`nearTree`, 358 triangles): a six-sided trunk flared at
  the root (36), a crown's mass (52, a slim spire or a dome) so no tree is
  a pole with sprays, and fifteen four-sided boughs (270) turned by the
  golden angle, each with its own length, droop, thickness and spin. The
  conifer's shorten up the stem and arch out and down; the broadleaf's fan
  over the dome. Bounds are each kind's old ones: conifer 1.05 by 0.36,
  broadleaf 0.98 by 0.43.
- **`treeBough`** (a new vertex attribute on both models, the tree
  shader's twelfth): x is how much of the per-tree ragging a vertex takes
  (0.3 near, 1 on the far lathe, which looks as it did), y the bough's
  number. Each tree sizes every bough its own way and draws about one in
  six back into the crown, so no two trees have the same boughs. It is in
  `TREE_PLACE`, so the shadow caster agrees.
- **Depth in the model**: leaf vertices are grey, darker in the crown's
  mass than at a bough's tip. Nothing in the scene was brightened.
- Tests, through the meshes `forestFor` makes: each kind in its own old
  bounds; near and far carry the same attributes; leaf grey and clear of
  the bark threshold; all seventeen pieces wound outward for both kinds;
  no turn of a half to a sixth maps the boughs onto themselves (the draft's
  layout fails it); the near model's ragging weight at most 0.3, the
  far's 1. **None of this shows the trees look right**: not seen on screen
  in this pass.

## 2026-11-26 — Portfolio return

The HUD's Portfolio link returns in the same tab to the TERRA project scene
(`#terra`), not the portfolio welcome. `ui/portfolio.ts` selects port 4357 only
from this app's exact HTTP loopback origin on port 5185; hosted visits use the
published portfolio. It does not inspect referrers, accept arbitrary return URLs,
or change planet/atlas state. The anchor exists before graphics start.
URL tests cover local hosts, hosted use and lookalike origins. Native navigation
and fullscreen retention require separate browser acceptance.
The return control pairs an arrow with a restrained glass button. The five
existing planet actions use the portfolio's wide, thin-rule selector layout
instead of the former central pill; handlers and pressed-state semantics stay
the same, with compact spacing on narrow phones.

## 2026-11-25 — TERRA display identity

Renamed the visible application, splash, document title and installable app to
TERRA, with the descriptor "Procedural planet explorer". Kept the existing
planet-generator URL, cache namespace, manifest id, storage and deterministic
seed format. This is a presentation change; no world generation values moved.

Browser titles now use `TERRA | Procedural Planet Explorer`, matching the
portfolio and other demos. Loading a planet keeps this title; its generated
name stays in the visible HUD.

How Planet Generator got to where it is, round by round: what was reported,
what was tried, what turned out to be the cause, and what was checked on
screen. Moved here from `CLAUDE.md` on 2026-10-14, unedited, when that
file had grown to 2,500 lines of story; `CLAUDE.md` keeps the invariants
and traps distilled from it. Search here for the why behind a number.

## The load-bearing invariants, with their stories

- **No `Math.random`, anywhere.** All randomness comes from
  `generation/rng.ts`, seeded from the URL. A lint error, with a message.
- **Draw from a named fork per feature** (`rng.fork('terrain')`,
  `rng.fork('clouds')`). A shared stream means adding clouds shifts every
  number terrain draws afterwards — every existing planet would change.
- **The literal-value tests in `rng.test.ts` are the promise.** If they
  fail, a change has moved every shared planet. Updating the snapshot is a
  decision to break old links, not a fix.
  **Since the first public deploy the pinned values in `planet.test.ts`
  carry the same weight**: a link to a planet is out in the world, and a
  change that moves those numbers moves the planet behind it. A deliberate
  change of look is allowed — say so in the commit.
- **`generation/` imports nothing but itself and `shared/`.** No Three.js,
  no DOM, no clock — so it runs identically in Node, a worker or a test.
- **Time comes from a `Clock`** (`app/clock.ts`); animate from elapsed time,
  never per frame, so a dropped frame does not slow the planet.
- **Port 5185, strict**, in `vite.config.ts`, `start-app.bat` and the
  README. Change all three together.

- **A worker builds the planet from the seed, not from a planet.** A
  `Planet` holds noise functions, which cannot cross to a worker; the seed
  and dials can, and the seed promise makes the worker's planet the same
  one. Never pass a planet through `postMessage`.
- **Only the newest build is shown** (`builder.ts`): a result for a request
  that was superseded resolves `undefined` and is dropped.
- **Release what a planet held on the GPU** (`release` in `scene.ts`).
  Three does not collect geometry, materials or textures; New planet pressed
  fifty times would otherwise hold fifty planets.

- **Fine relief is added by the renderer, never folded into
  `surfaceAt`.** Every shared link is pinned by `surfaceAt`'s numbers;
  `generation/relief.ts` has its own fork and `relief.test.ts` checks the
  pinned height has not moved.
- **What a glide flies over is what the patches draw.** Both go through
  `groundRadiusAt`/`drawnHeight` in `patch-data.ts`; change one and the
  glide flies through hills or above them.
- **Close-up detail is two things, and neither is the mesh alone.** Fine
  relief shapes the patches; `render/detail.ts` adds per-pixel grain, bumps
  and water ripples, faded out with distance. Without the shader, a dive
  ended in smooth single-colour land however fine the patches were.
- **Split only what is seen.** `selectLeaves` takes the view cone and the
  planet's real peak height: low down, that cut the patches wanted from 573
  to 297 on a phone and from 1,821 to 717 on a desktop, against caches of a
  few hundred. A cache smaller than the view is permanent thrash.
- **Refine a step at a time.** The terrain asks for one level below what it
  is drawing, not for the leaf; asking for the leaf left the whole faces up
  until the finest ground arrived.
- **A biome is made of its features; nothing is dropped onto a base.**
  Reported as _"these seem like random entities dropped onto the original
  stuff"_. `featuresAt` (what stands) and `floorAt` (what covers the floor)
  in `generation/features.ts` run close to one thing per spot where a biome
  is at its fullest — a wood is trees crown to crown with scrub and grass
  under them, pack ice is plates edge to edge with ridges between, a lava
  field is column pavements, cones and rubble — and **the planet's kind
  gates what can grow**: an arid world is desert wherever it is dry enough
  and grows no forest from a damp patch of its noise (it did, and was
  reported). The ground answers to the same fields: `groupingsAt`
  (`generation/grouping.ts`) is read by both the scatterer and
  `samplePatch`, so the painted canopy follows the groves the trees stand
  in and the ground turns stony exactly where the rock lies; `relief.ts`
  draws dry lowland into dunes and snow into drifts, with
  `reliefWeightAt` letting dune country carry relief at a height where
  crags carry none. Rocks are half buried and take the ground's colour,
  grass the turf's.
- **Features stand on a fixed grid, not on the patches.** `scatterPatch`
  (`render/patches/scatter.ts`) takes two candidates per grid cell of
  `CELL` on each cube face, decided by a hash of the cell, so a feature is
  the same one whatever patch carries it and a parent tile is exactly the
  union of its children (tested). That scatter is gone; see "Trees are
  level of detail on the ground's own vertices" below.
  **Each instance shrinks into the ground over the last stretch of the
  range** (`featureMaterial`), because a wood that stopped at the tile
  line was the plainest sign of assets on a base. Past the range the
  ground shader carries the look: `patternAt` writes canopy, sand, snow
  and stone per vertex and `withGroundDetail` draws crowns, ripples, wind
  ridges and cracks from it — and inside the range the canopy slot draws
  the forest floor instead, through the `DETAIL_RANGE` uniform. The sea
  lifts in a swell near the camera (vertex displacement, held still at
  the shore and faded before coarse patches) with foam on the crests; a
  molten world's lowland runs with glowing channels and pools, and its
  sea is plates and seams.
- **The ground wears photographs, with the baked tiles as the first
  frame.** `public/textures/` holds six CC0 scans from ambientCG (Grass001,
  Ground037, Ground054, Rock030, Snow006, Rock035), colour and GL normal,
  cut to 512 px — about 0.9 MB, precached through `PUBLIC_FILES`. The zips
  they were cut from never enter the repo; the cutting was a one-off
  Pillow script, and each colour map's mean linear luminance is recorded
  in `PHOTO_MEANS` so the shader can level it. `textures.ts` starts every
  layer on the baked tile from `ground-atlas.ts` (ready the instant the
  page is) and swaps the photograph in on a shared uniform object when it
  loads — no recompile, every material at once. **The alien palette still
  rules**: `groundLayer` in the shader divides the photo by its mean and
  part-desaturates it before multiplying the biome colour, so an ochre
  world is ochre with grass-shaped grain, not green. The normal maps are
  laid on triplanar as tilts in the planet's frame and brought into view
  space through `DETAIL_NORMAL_MATRIX`, which the scene sets each frame
  from the terrain group's model-view. The path to `public/` comes through
  `config.assetBase` (the lint refuses `import.meta.env` elsewhere).
  Earlier reasoning kept to baked tiles because photographs of Earth's
  sand would be a lie about which planet this is; the levelling is what
  answers that.
- **A finger is a stick, not a hand on the camera.** Asked for as _"fly up
  down diagonal not just side to side"_, then _"flinging up and down moves
  the entire pov instead of tilting it like a plane would"_ and _"I'll go
  all the way across and barely turn"_. `steer` in glide.ts sets a rate of
  turn and a pitch the nose is asked for; `advance` flies it there — the
  heading swings at the rate, which dies away on its own, the nose follows
  the stick and the stick drifts back level, the altitude changes as a
  share of the speed, and the wings bank into the turn (`roll`, which
  `poseOf` applies to the eye's up). A drag the height of the screen is
  about half a turn (tested). Nothing snaps: a fling is felt over the next
  second or two, which is what makes it read as flying rather than the view
  being dragged. Arrow keys and WASD nudge it; pinch and wheel still set
  the height directly.
- **A tile arriving late grows up out of the ground.** Reported as _"stuff
  is rendering late which makes it feel fake"_. Features are fetched to
  `PREFETCH` times the range they are shown at, the tiles **ahead** of the
  camera first (`aheadOf` in lod.ts, which the ground's patches use too),
  and each tile has a material of its own carrying the moment it arrived,
  so its features scale up over `GROW_SECONDS` rather than appearing. One
  material per tile is cheap: the cache key is shared, so it is a few
  uniforms, not a compile.
- **The sea is Gerstner waves, in the vertex shader, with their own
  normals.** Four trains crossing (`withWaterDetail`), each pushing the
  surface along its direction as well as lifting it, so crests sharpen and
  lean; taller running into the shallows; foam where the surface is
  squeezed most (`v_jac`, the Jacobian's vertical term) and along the
  coast. Faded by view distance so coarse far patches are not torn from
  fine near ones, and held still at the shore. Wavelengths are planet-scale
  exaggerations (0.003–0.02 radii): a real swell is invisible from a glide.
- **Lava flows by flow mapping.** `withLavaDetail` carries the crust on a
  noise current and reads it twice, half a cycle apart, cross-faded — the
  only way a pattern moves without stretching forever — with brighter lava
  streaming along the seams; a molten world's land channels carry a fine
  noise down them. Judge motion on a device: the agent's pane shows stills.
- **The clouds churn in the shader.** `cloudsFromTexture` keeps the baked
  map for where the cloud is and, per pixel, bends where it is read with a
  slow noise and breaks the edges into billows that roll through over a
  minute or two. The map's bytes stay on the mesh (`cloudDataOf`) so the
  rain can ask how heavy the cloud over the eye is.
- **Rain is a shower around the eye, where the cloud over it is heavy.**
  `render/rain.ts`: a box of line streaks placed at the eye and turned to
  the local up each frame, falling in the vertex shader; `coverAt` reads
  the baked map the way `SphereGeometry` maps it (tested with one bright
  texel found by direction), in the layer's own frame, and only below
  0.12 radii up. Weather you fly through, not weather seen from orbit.
- **The sun throws shadows near the ground, from a box that follows the
  eye.** `sun.castShadow` only while flying under 0.2 radii up; the shadow
  camera is an orthographic box a few hundredths of a radius across kept
  over the ground under the camera (scene.ts), because a map over the
  whole planet gives a tree a fraction of a texel. Ground and features cast
  and receive, the sea receives. `quality.shadowMap` is 2048 on a desktop,
  1024 on a good phone, 0 on a modest one. The biases are in planet radii
  and tiny; raise them before suspecting anything else if acne appears.
- **Clouds shade the ground.** `cloudShadow` in detail.ts reads the cloud
  layer's own opacity map (`DETAIL_CLOUDS`) where the sun's ray from a
  point meets the layer, in the layer's frame — it turns 0.15 of a turn
  ahead of the ground (`DETAIL_CLOUD_SPIN`), and the sample is offset
  along `DETAIL_CLOUD_SUN` by the layer's height. The texture's mapping is
  `SphereGeometry`'s: u from `atan(z, -x)`, v from `acos(y)`.
- **A dive gains speed and a climb spends it.** `Glide.rush` (glide.ts),
  built from the pitch and bleeding off level; `speedOf` scales by it and
  the lens widens with it (`Pose.rush` → `camera.fov` in scene.ts). The
  one knob that made the flight feel fast was the field of view, not the
  speed.
- **A wood is a stand, not a sprinkle.** Reported as _"trees still spawn
  seemingly randomly"_. `groupingsAt` ramped softly, so every acre got a
  thin scattering; it is a sharp step now — a broad field says where the
  woods are, a finer one roughens the edge, the inside is solid and the
  outside bare but for a ragged margin of single trees — and rock lies in
  outcrops the same way. `grouping.test.ts` holds both bimodal: mostly
  solid or bare, little in between. The ground is painted by the same
  fields, so the canopy pattern and the forest floor stop where the trees
  stop.
- **The planet shadows what stands on it.** A tree's sunward facets were
  lit by a sun under the horizon, so the night side was black ground
  under white trees and floes. `featureMaterial` scales the direct light
  by the sun's height over the feature's own up.
- **Woods stop at the tree line and never grow on snow.** Asked as _"why
  does every biome have trees?"_ — snowfields grew "hardy pines just below
  the snow line" that read as white posts, and highlands grew forest to
  the peaks. `featuresAt`: nothing grows on the `snow` biome, trees thin
  out from height 0.4 and are gone by 0.62, the boreal belt wants the
  milder cold (warmth above −0.5) so a frozen world has a taiga band, not a
  covering; an arid world grows none; a molten one nothing living. Tested.
- **The features are smooth and roughened, not faceted.** Reported as
  _"still looks like a PS1 game"_. `feature-models.ts` subdivides each rock
  and crown and pushes every vertex by a hash of where it is (`roughen`),
  with smooth normals over the result; rock, boulders, columns and cones
  carry a `stony` attribute and wear the ground's stone photograph
  triplanar in the planet's frame (basalt on a molten world); everything
  else is shaded darker towards its foot so a crown has an underside. Floes
  and columns stay faceted on purpose — a plate of ice and a basalt column
  are flat faces.
- **No two trees are the same tree.** `modelsOf` in feature-models.ts
  gives the kinds there are many of several shapes — a spruce, a fir and a
  pine; a round crown, a poplar and an oak; two scrubs, two rocks, two
  boulders — and `featuresFor` deals a tile's instances out among them by
  their place in the tile, one instanced mesh per shape. The ground under
  them is mottled at field scale in `samplePatch` (lusher and drier,
  lighter and darker, from the fine fork), and its roughness follows the
  texture's height in the shader, with a sheen on snow.
- **Trees are green first and the palette second.** An ochre world's
  "lush" painted orange forests that read as dead ones; the forest also
  stops at real heat however wet the ground is. A pine is snow-laden only
  where the ground is snow — tinted by cold alone it stood as a white post
  on brown highland.
- **The sky shader only fills the sky.** Haze over ground is the scene's
  fog. Laying the shader over everything with the ground taken as a sphere
  washed low land out white, because real hills stand above that sphere.
- **This is the planet and the glide, and it was briefly a game.** Eight
  commits (`303c1dc`..`4086e8c`) added a voxel landing, digging and
  building, a salvage airship with modules and fuel, a buried cache read
  off the world's landmarks, and marks drawn from orbit. Reverted in one
  commit on request — _"we've kinda lost the plot… took this from a
  portfolio piece that was supposed to show off graphics and flying"_ —
  and kept whole on the `expedition` branch, which is where to look if
  any of it is wanted back. What survives on `main` is what a reviewer
  sees in ten seconds: the orbit, the dive, the ground up close. Nothing
  from that work should come back as a default-UI feature; a flag or a
  separate page, if at all.

- **Trees are level of detail on the ground's own vertices**
  (`patches/forest.ts`), and every earlier scheme is gone — tiles of their
  own, then trees baked into patches and thinned by distance. Both made a
  tree _appear_ somewhere it was already in plain view: the second by
  design, as each tree waited for its rank's distance, which from a glide's
  height was 20–80 pixels tall. Now a tree stands on a vertex of the
  `TREE_LEVEL` grid; finer ground shows its ancestor's trees, which stand
  exactly on it; coarser patches carry a quarter as many trees a level up,
  **each the same size**. Over the ground's own blend distance, the trees a
  parent lacks dissolve (an ordered dither, `vTreeKeep`), each over its own
  short stretch of the blend, and the ones it shares stay. **No tree ever
  changes size**: growing the shared ones to twice the height kept the
  cover constant, and was reported as trees growing and shrinking as the
  glide changed height. Dithered all through the blend, the woods read as
  a screen door. The distance cap on a tree's height went with it (it too
  shrank trees as the eye came down). No worker time: the ground already
  holds the vertices.
  **The instanced geometry needs the model's index copied too**: without
  it every frame with a tree in it came out empty, with no error anywhere.
  Culled by each patch's bounds, as the model's own know nothing of where
  the instances stand. About 43k trees and 530k triangles before culling
  over a temperate glide on a desktop.

## Rivers and lakes

`generation/hydrology.ts` works out the water for a whole planet once, on
the patches' own level-7 grid: a priority flood from the sea inwards (each
cell drains to the one it was reached from, so nothing flows uphill), then
rain gathered downstream. A river is a run of cells carrying `RIVER_FLOW`;
a lake is a hollow filled more than `LAKE_DEPTH` deep. It is deterministic
and memoised per planet, so every worker agrees and a river is in the ground
from the first patch that holds it — nothing about it arrives late.

- **`LAKE_DEPTH` was 0.002 and drew sheets of shallows** a few thousandths
  deep across whole river valleys. A shallower hollow is still filled so
  water flows across it; it is just not drawn.
- **The water's surface runs one vertex past a shore, level** (`inland` in
  `patch-data.ts`). Left following the ground there, the sheet climbed the
  bank and stood out of it as a jagged grey wall. Dry vertices otherwise
  sit at sea level, as the sea's sheet always did.
- **Inland water is flagged per vertex** (`inland` on the water mesh): no
  swell, no surf, its own shallows. A river is a few ten-thousandths deep,
  which by the sea's thresholds is all surf.
- **A river's banks are judged as level** for rock and stone; carved, they
  are steeper than any hillside.
- The recorder has `diveFrom()` and `glideFrom(position, heading)` so a
  look can start on a chosen feature rather than wherever Fly lands.

## The sea

Colour, surf and reflection are all read from the water's true depth
(`depth` on the water mesh) and the reflected ray, in `withWaterDetail`:

- **Turquoise over the shallows, ink over the deep** (`abyss`), so a
  sandbank shows as a paler patch out at sea.
- **Surf lines** are bands of equal depth moving shorewards, broken by the
  churn noise: they follow the coast's shape without anything knowing where
  the coast is. Not on inland water or under ice.
- **The mirror reads the sky the reflection meets**: `DETAIL_SKY` (the haze)
  at a grazing angle, `DETAIL_ZENITH` (thinner, bluer) looking down. From
  orbit the zenith is black, as there is no sky above the sea there.

## Clouds are three shells from one map

`cloudsFromTexture` returns the base deck with two children: brighter tops
3.5 thousandths higher, drawn only over the thickest cover, and a thin high
cirrus layer made in the shader alone. Children so that turning, scaling,
fading (`cloudsSeenFrom` walks them, each by its own radius) and release
all carry over unchanged; rain, cloud shadows and `cloudDataOf` still read
the base deck's map. **Cirrus streaks need bending and breaking**: plain
latitude-stretched noise read as evenly ruled corduroy from orbit.

## Tour and photo

**Tour** (`ui/tour.ts`, pure and tested) is an autopilot that only turns:
it looks ahead, left and right for land and banks towards it, and meanders
on a slow swing where it is land every way. Height stays the glide's own,
so a pinch still changes it mid-tour; a grab, a drag or a key takes over.
`stickFor` turns a wanted turn rate into the stick input the glide reads,
through the glide's own decay, so the tour flies the same aircraft a
finger does. **`heading × up` points right**, which the first draft had
backwards; the test flies it beside a coast to hold that.

**P** takes a plain picture: it draws a frame and reads it back in the
same task (`scene.capture`), since the drawing buffer is not kept; the
page's controls are HTML over the canvas, so the picture is the view
alone. Share sheet where it takes files, a download otherwise.

**The camera button is postcard mode** (`ui/postcard*.ts`, the arithmetic
pure and tested). Pressing it **holds** the view: `rig.hold('frame')`
stops the flight (the seconds a frame read as nought, so no coast, no
tour, no climb) and `scene.hold(true)` stops the planet turning.

- **Time of day is the planet's turn.** The sun never moves; the hour at a
  point is how far round from the sun's longitude the turn has carried it
  (`hourAt`, `turnForHour` — longitude grows by the turn, as `intoRoom`
  does it). A glide is in the planet's frame, so turning the planet turns
  the sun over it; an orbit is in the room's, so after a turn the orbit is
  put back over the same ground (`rig.place` with `scene.orbitOver`).
- **A held glide is `stillGlide`**: level, at rest, its eye at exactly
  `ground(position) + altitude` — what `startGlide` makes. That equality is
  what lets a link reproduce the picture; the eye a moving glide carries
  eases towards the ground ahead and would not match. While framing, a
  drag turns (`faceGlide`) and tilts (finger up, nose up, as in flight),
  and the tilt goes in the link.
- **The card is composed on a 2D canvas, not in the grade pass**, so it is
  the same card on a phone that has no post pass. The preview over the live
  view uses the same grain tile (a hashed 128 px tile, overlay-blended, one
  tile pixel per CSS pixel) and the same `wordsFor` sizes, so what is framed
  is what is sent.
- **The link is `shot=`** (`app/link.ts`): `g,lat,lon,bearing,altitude‰,hour,tilt`
  or `o,lat,lon,distance,hour`, parsed totally — garbled or out of range
  opens the plain planet. Opened, it lands **held still** with no birth
  animation (`rig.hold('still')`), and the first touch lets it go and flies
  on from there; any button lets go too (`letGo`), because a held rig
  never finishes a Land.
- **Unchecked:** the share sheet itself (the preview cannot share files —
  the download was intercepted instead) and the card on a real phone.

**Five buttons fit a 375-pixel phone only with the narrow-screen gap and
padding** in `index.html`; a sixth needs a different layout, not less
padding.

## Measuring the ground's lateness

`recorder.terrain()` reports how many wanted leaves are drawn coarser
than asked and how near the nearest is; `recorder.root` is the three.js
scene, for bisecting what draws a given pixel (collapse half the patches
with `scale`, `recorder.step(0)`, read the pixel back). **Measure at
real-time pace** (a 33 ms sleep per 33 ms step): at 3–8 ms the workers
are starved and a coarse stand-in close up — a flat snowy lid on a
stretched rock face, a square of land in the shallows — looks like a bug
in whatever was last changed. At real pace on a desktop, nothing within
0.02 of the eye is ever drawn coarse, and within 0.04 in about a tenth of
frames.

- **Stitch is a band, not an edge row**: a finer patch beside a coarser
  one eases into the coarse shape over a quarter of its width, so a
  stand-in meets its finer neighbours without a straight seam.
- **A dry vertex holds the water sheet just under its own ground** (`DRY`
  in patch-data), and the sheet runs one vertex past every shore —
  sea included — level. At sea level, a plateau lake's sheet dived to the
  sea's height and could stand out of the hillside below.
- **Rivers carve through snow**; only their water is withheld there.
  Skipped on snow, the bed stopped dead at the snow line.
- **The cloud tops fade at grazing angles**: edge-on, two shells read as
  a slab with its sides missing.

## Dusk

The sky's own model (single scattering in `atmosphere.ts`) stayed bright
well past sunset while the land went black, because the light on the
ground followed the sun's own `day`. Now:

- **The sky light on the ground follows `twilight`** (the sun from 0.1
  down to −0.2), in the air's own colour rather than reddened sunlight,
  with extra fill while the sun is low and the sky still bright, and a
  faint cool `NIGHT_LIGHT` floor so the land is a shape at night.
- **The ground and the clouds take no direct sun past the terminator**
  (`groundDay`, `cloudDay`): a slope or a cloud's flank turned towards a
  sun already set glowed red across the dark.
- **Stars wait for the sun to be down** (`starlit`).
- **A warm glow round a low sun is added explicitly**, from inside the
  air only. Making scattering steeper with wavelength was tried first: it
  saturated the noon sky to a blue with no red in it, and with steeper
  loss only, a teal world's whole dusk sky went green — which is the
  physics of a teal sky, and not what anybody wants to fly into.

`recorder.sun()` gives the sun's direction in the planet's frame, to start
a glide at a chosen sun height. Don't read it off the light's position:
the shadow camera moves the light.

## Moons and rings

`generation/satellites.ts` decides them from the seed (tested: the same
every time, moons clear of the rings and of each other, rings on about a
quarter of worlds and never a molten one); `render/heavens.ts` draws
them, kept with the clouds when only a dial moves.

- **In the room's frame.** The rings lie in the equator, so the planet's
  turn about its axis leaves them where they are; the moons keep their
  own time (`update`, from the clock).
- **Moons are lit like the ground**, so their phases are just the sun on
  a sphere. Bigger and nearer than a real moon of their size, on purpose.
- **The rings' shadow on the ground** is `ringShadow` in detail.ts, from
  the same bands passed as 16 packed `vec4` uniforms rather than a
  texture: the ground's shader is already near a phone's texture limit.
  The planet's shadow on the rings is the ring shader's own.
- **The band texture lives in a uniform**, where `release` does not look;
  it is disposed by hand when a planet goes.

## Weather

Read off the baked cloud map, like the shower over the eye: a storm is
where the cover passes `STORM` (0.82), and nowhere else (`weather.ts`).

- **Storm bases are slate** in the cloud base's own shader.
- **Rain shafts** are instanced quads under the storm cells, children of
  the cloud layer so they drift with it, each turned to the eye about its
  own vertical. Faded close by, where the shower takes over, and far off,
  where from orbit a storm is its cloud. Coloured from the sky but well
  below it (`SHAFT_LIGHT`): drawn in the sky's own colour they read as
  pillars of light rather than curtains of rain.
- **Lightning** is decided by the clock and a hash of it, so a recorded
  flight sees the same storm every run: every few seconds, a look for a
  storm within a few degrees of the eye, and a double flicker there that
  lights the cloud from inside (`LIGHTNING`, in detail.ts so the cloud
  and the shafts can share it without a cycle) and the land through the
  sky light. About six flashes in thirty seconds of touring an ocean
  world.
- **Snow falls instead of rain on a frozen world** (`Rain.snows`):
  slower, short flakes, swaying. Not yet seen on screen.

## Sound

`render/sound.ts`, made in the browser from two seconds of seeded noise:
wind (band-passed, louder and higher with speed, silent in orbit), surf
(low-passed, in sets, only low over a coast, `coastAround` sampling sea
and land round the eye every few frames), rain (high-passed, the shower's
own strength) and thunder after each lightning strike, delayed and
softened by how far off it struck. **`mixFor` and `thunderFrom` are the
whole decision and are pure and tested**; the class only follows them.
Off until the speaker is pressed: browsers start audio only inside a
gesture. **Not heard by the agent** — the preview plays nothing; what was
checked is the gains moving with the flight (wind ~0.5 in a glide, surf
rising at a coast).

## Landmarks and the guided tour

`generation/landmarks.ts` finds a planet's highest peak, largest lake (a
connected run of lake cells) and longest river (source to mouth along the
drainage) on the hydrology grid, and names them from the seed
(`placeName`). Tested: the peak is the highest cell, the river runs
receiver to receiver into the sea or a lake, the lake is over water.

- **Only thawed water counts.** Water is not drawn on snow, so a lake in
  a snowfield is a dip in the snow; the first tour named one and showed a
  white hill.
- **Tour is guided now** (`guideStep` in `ui/tour.ts`, pure and tested):
  nearest sight first, high to cross the distance (a glide is faster
  higher) and low to arrive, down a river from its source to its mouth,
  lingering over the others, then wandering as before.
- **A sight is named as it comes into view, not when it is underneath**
  (`SIGHTED`, 0.06 rad): the glide looks ahead, and a caption over the
  spot directly below named something out of frame.
- Time of day is wherever the planet's turn puts it; a sight can be
  reached at dusk.

## Phone performance

Measured on the modest phone profile (`?record&cores=4`, 375×812, pixel
ratio 1.5, seed 83tzj46, a 600-frame tour at real-time pace) with
`recorder.stats()`, which reads `renderer.info` for the whole frame
(`autoReset` is off and the scene resets it once per tick, or it reports
only the last pass). Medians / p95:

|        | Draw calls | Triangles     | Script ms   |
| ------ | ---------- | ------------- | ----------- |
| Before | 191 / 221  | 0.86M / 1.18M | 13.6 / 29.7 |
| After  | 160 / 189  | 0.87M / 1.24M | 7.0 / 10.2  |

**Measured on a desktop GPU with the phone profile**, so the script time
is real and the fill cost is not. A real phone's frame time is unmeasured.

What cost most and showed least:

- **The stitch band allocated per vertex.** It rebuilt a closure and its
  neighbour list for every vertex of every patch on every neighbour
  change — 4.7 ms of the frame. The falloff is one array computed once
  (`stitchFalloff`) and a patch's neighbours are cached on its entry.
- **Trees were two draws per patch**, a trunk and a crown of each kind.
  One lathe model now morphs conifer to broadleaf per instance (the
  `broadleaf` attribute, `treeFate.z`), bark and leaf by vertex colour:
  one draw per patch, 77 calls down to about half.
- **Cirrus is off and the cloud shells coarser on a modest phone**
  (`quality.cirrus`, `quality.cloudSegments`). A third transparent shell
  over the whole screen is fill a phone pays for and a glance at a phone
  does not show.

**Measure at real-time pace.** Stepping the recorder with short sleeps
starves the build workers, so patches arrive late, stand-ins stay up and
the numbers describe a frame nobody flies. `?cores=N` pretends the
hardware count for `pickQuality`, development builds only.

## Seen at last: snow, the rings' shadow, the sound

Three features shipped on reasoning were checked on screen (seed `9tcwfzj`
is frozen and ringed; `83tzj46` temperate), and looking found four faults
no test could:

- **The water sheet did not geomorph, and speckled every world from
  orbit.** Past the shores it sits `DRY` under the ground; the ground
  slides towards its parent's shape and the sheet stayed put, so on any
  rough slope it showed through as dots of water — and of ice, on a frozen
  world. In the water shader a vertex with `depth <= 0` now slides to the
  coarse ground at the same depth under it. Found by switching the water
  material's `colorWrite` off and watching the speckle go; **hiding a mesh
  does not work for this, terrain resets `visible` every frame.**
- **A lake stopped at its deep cells.** `lake` was set only where the fill
  stood `LAKE_DEPTH` over the floor, and `waterAt` dilates by one cell, so
  the water ended where the grid did and shores were staircases. A lake
  now spreads over every flooded cell of its hollow at its own level
  (`hydrology.test.ts` holds that no dry neighbour lies under a lake). It
  made lakes about half as big again — **and stood trees up in them**, so
  `pattern`'s canopy is cleared wherever water covers the ground.
- **Pack ice was nought on every land vertex**, so a strip of open water
  followed the grid's triangles round each frozen coast. `ice` is now set
  from warmth everywhere; under the land the sheet is hidden anyway, and
  frozen lakes and rivers ice over as a bonus.
- **The rings shaded only the ground.** `ringShadowFrom(p, sun)` is shared
  now: the water dims its sun light under the bands, and the clouds take
  them too, with the sun in the cloud layer's frame
  (`DETAIL_CLOUD_LAYER_SUN`, turned `1.15×` as the clouds are).

**The sound was measured, not heard**: the gains read off the live graph
over a glide — wind ~0.45 in the air and none in orbit, surf ~0.44 along a
coast, rain 0.5 under a storm, three claps of thunder in twenty seconds
held under one. The levels are right; whether it sounds good is unchecked.

**`?shot=` is the way to put the camera anywhere for a check**: build one
with `shotOf` and `linkFor` in the page and open it with `&record`. A
module imported by hand after an edit is a fresh copy (`?t=` differs), so
read live state through the recorder, not through a second import.

**Not fixed, seen in passing:** land from orbit is a patchwork of
hard-edged dark polygons — the canopy pattern at coarse levels.

## Valley fog at dawn

Mist lies in the valley floors round sunrise and is gone by mid-morning
(`render/valley-fog.ts`, on the ground, the water and the trees). Each
point's own local hour decides it — the rule `ui/postcard.ts`'s `hourAt`
uses — so dawn sweeps round the planet with the day; 1:30 to 10:30, thickest
from 5 to 8.

- **Where: a depth baked per vertex** (`PatchData.mist`, the `mistTop` and
  `treeMist` attributes). The floor of the ground round a point is the
  drainage map's heights over two rings of cells, **their mean less one
  standard deviation** (`floorHeightAt`); mist stands `MIST_DEPTH` over it,
  about the lowest fifth of the land on the worlds measured. Over a lake or
  river it lies just over the water; over the open sea there is none.
- **A depth, not a height.** The first version stored the mist's top as a
  radius and compared it in the shader with the ground's drawn position —
  which is blended towards the parent's shape, so the mist read as under
  the ground almost everywhere and drew nothing.
- **Not a minimum, even a soft one.** A deep cell entering the rings as a
  point crosses a cell edge takes a minimum over at once, and the mist's
  edge stepped; `hydrology.test.ts` holds the floor continuous. Weights
  fall to nothing at the rings' edge for the same reason.
- **Not the lake's level over its shores.** The level a lake holds nearby
  comes off the drainage cells, and mist laid flat to it drew their square
  edges across the land.
- **Drawing:** how far the sight line runs through the mist — its depth over
  the point stretched by how shallowly the line climbs, the whole line when
  the eye is in it — at density 380, never more than 62% opaque, broken by
  two frequencies of roll so it is wisps rather than a sheet. **Paler than
  the sunlight**: lit by the dawn sun's own orange it read as sand. Fades
  out above ~0.1 radii, where it is a grey stain rather than mist.
- **The trap that cost the most time:** the scene rewrites the mist's
  colours every frame, so a debug test that set them to red and then
  stepped a frame painted nothing and looked like the effect was dead. The
  honest test is the density: at 180 the shallow mist was simply invisible.

## Volcanic worlds: plumes, embers, lava light

- **Volcanoes are the tallest summits** (`generation/volcanoes.ts`, tested):
  drainage cells higher than all eight round them, tallest first, at most
  14, kept 0.12 radians apart. None on a world that is not molten.
- **A plume is a stream of puffs, not a quad** (`render/volcanic.ts`). One
  tall billboard was tried first, shaded every way, and always read as a
  beam of light. Each volcano has 28 soft round sprites that leave the vent,
  rise, bend downwind (so a plume is visible from orbit as a trail rather
  than end-on) and grow as they thin, then start again — motion as a
  function of time in the shader, nothing moved per frame. Brown-grey ash
  lit on top and shadowed beneath, near black on the night side, and orange
  at the foot from the vent. Children of the terrain group, released with
  it (`userData.withGround`).
- **Embers** are the rain's arrangement going upwards: points in a box
  round the eye, additive, flickering, dying as they rise, on a molten
  world below about 0.05 radii.
- **The lava sea lights the ground just above it**, falling off over
  0.0009 radii. The first strength lit whole slopes like daylight.
- **Seen in passing, not fixed:** on the night side of `h999999` a low
  slope near the lava draws pale cream, as though lit — it was there before
  any of this, and its cause is not yet found.

## Tilt and seasons

Each planet leans by a seeded `tilt` (3° to 34°, `rng.fork('tilt')`, so no
other draw moved), and **Season** is a fourth dial (`s=` in the link, 0 the
north's midsummer, 0.5 its midwinter).

- **The sun moves, the planet does not.** The spin axis stays y, as every
  other part assumes (clouds, rings, hydrology, latitude bands); the sun's
  declination is `sunDeclination` = tilt · cos(2π·season), set on the light,
  the sky's own sun uniform and everything that reads `sunDirection`, every
  frame. Its side of the room never changes, so the turn is still the time
  of day and the postcard hours still read true. Midnight sun and polar
  night follow from the geometry alone.
- **The cold moves with it**: `surfaceAt` adds uy · sin(declination) · 1.1
  to warmth, so the summer pole sheds its snow and the winter one spreads
  it — at 34° tilt to the mid-latitudes. It is a dial, so it rebuilds the
  ground like the others.
- **The default is the equinox (0.25)**, where both terms are nought: every
  link made before seasons opens on exactly the same ground. The light's old
  fixed place stood 15° north; that is the one thing an old link shows
  differently, and only in where the shadows fall.

## Aurora

`render/aurora.ts`: a curtain round each pole, on an oval about 21° from
it that wanders a few degrees, standing from 1.016 to 1.06 radii, drawn
additively — green at its foot, red and violet up its height, rays
drifting along it. Put out on the day side and through twilight by the
sun, so it is seen through polar night and on any night side near the
poles. None on molten or arid worlds; its brightness is the seed's own
(`auroraStrength`).

- **It lives in the heavens' group**, built and released with the moons and
  rings, in the room's frame and scaled with the planet's birth.
- **It lights the snow under it** (`DETAIL_AURORA`, in the ground's light
  block): a faint green on the night side under the band. At three times
  the shipped strength the snow read as green daylight.
- Seen: from orbit as a folding oval over a 34°-tilted world in polar night
  (`9jkv67g&s=50`), and from the ground beneath it.

## Surf and coasts

The coast's foam was there and too narrow to see from a glide. In the
water shader now:

- **The wash**: a band of foam at the water's edge whose reach runs up and
  back (`reach`, a few ten-thousandths of depth, on a slow sine broken by
  the churn), seen out to about a radius-unit of view distance.
- **Breaking lines**: `fract(depth · 1250 + time · 0.22)` — a sharp front
  with foam trailing on its seaward side, between depths 0.0002 and 0.0034,
  broken by the churn. Lines of equal depth follow the coast's shape and
  run in towards it.
- **A turquoise band** along the beach where the sand shows through, laid
  over the shallows' existing lightening.

All three are off over ice and on lakes and rivers (`v_inland`). Seen from
a low glide along a bay on `83tzj46`; a faint diagonal shading in the
deeper water there looked like a level-of-detail seam at first and moved
with the view as the shelf's edge, so it was left.

## Atlas

The globe button under the camera opens every world this browser has been
to, kept ones first, each with a picture from orbit; a press opens it, the
star keeps it. Stored in this browser only — no account, nothing sent.

- **`app/atlas.ts` is the model, pure and tested**: one entry a seed (a dial
  moved on a world updates its entry rather than filing a world per notch),
  the newest first, at most 24 unkept, kept ones never pushed out, and
  `parseAtlas` reading storage as `unknown` and dropping whatever it cannot
  trust — a picture must be a `data:image/` URL.
- **`ui/atlas-store.ts` is the only file that may touch `localStorage`**,
  and a lint rule (`no-restricted-globals` and `no-restricted-properties`)
  says so; proved by a probe file that both forms were refused in.
  A full store drops the older pictures and tries once more.
- **The picture is taken 3.5 seconds after a world is shown**, only if it
  is still that world and the view is still the orbit (not a glide, not a
  postcard): `scene.capture`, cropped to the middle square, 160 px JPEG,
  about 9 KB.
- **In the agent's hidden pane nothing is filed** unless frames are stepped
  with `?record`: a world only counts as shown once its ground has arrived,
  which needs frames.

## Star systems

Zooming out past the farthest orbit (wheel or pinch, a deliberate push
rather than one notch: `rig.onBeyond`) or the system button shows the
planet's star and its worlds; choosing one flies there.

- **The system is decided by one seed, its home** (`generation/system.ts`,
  tested): three to six worlds, the home among them, the others' seeds
  derived from the home's, orbits widening outwards by a ratio. A sibling's
  link carries `sys=<home>` (`app/link.ts`), so every member opens the same
  system; without one a planet is the home of its own. New planet makes a
  new home; reopening from the atlas does too (the atlas does not keep the
  home — a sibling kept there becomes its own system's home).
- **The journey is one unbroken shot**: `rig.dolly` eases the orbit out to
  18 radii (past the usual limit, by ratio so the far end is not a crawl)
  with the system's picture up and the destination ringed; the next world
  is made and born where this one was (`show(true)`, the birth animation);
  then the camera dollies in to 3.2. The old world stays on screen, small,
  until the new one's ground has arrived.
- **The picture is SVG** (`ui/system-panel.ts`): orbits as slanted
  ellipses, each world a lit globe in its kind's sea and land, nearer ones
  drawn over further, with a list of buttons under it for a finger or a
  keyboard. The view's own controls step aside while it is up
  (`.systeming`).
- Checked: from 83tzj46, opened the system (Xarzuhu, four worlds) and flew
  to Quique, which arrived as a frozen world with `sys=83tzj46` in its link.
  The journey's middle was not caught on screen — a canvas grab in the
  hidden pane took only a corner of the device-pixel buffer.

## Loose ends, round four

- **The pale slope on a volcanic night was a lava pool glowing as one
  sheet.** Found by elimination: the scene's three lights and the haze
  changed nothing, and switching off the volcanic ground material blacked
  it out. A pool now crusts over like the sea, dark plates and the glow in
  the cracks between them (`crack` in the lava ground block).
- **The patchwork on land from orbit was the canopy threshold on a
  per-vertex weight.** Far off, each vertex's wood weight spreads over its
  fan of triangles as a hexagon, so any threshold drew hexagons. Widening
  the threshold did not help; past `pixelSpan` 0.0006–0.004 the weight now
  darkens the land directly, with no threshold, and the woods are soft
  shading from orbit. Checked by switching the canopy off entirely (the
  patchwork went, and so did the forests) before choosing the fix.
- **The atlas keeps a world's system** (`AtlasEntry.home`, read as the seed
  itself for an entry written before), so a sibling reopened from it is
  back in its own system.
- **The journey between worlds was seen on screen at last**: grabbing the
  whole canvas buffer scaled down (the earlier grab drew only a corner of
  the device-pixel buffer) shows the home world shrinking away, the next
  born small in its place and growing as the camera comes in.

## City lights

Temperate and ocean worlds are lived on (`generation/settlements.ts`,
tested): every land cell of the drainage map scored for coast, a big river,
low ground and a mild climate (with a little chance, so the best sites are
not all one coast), up to 150 towns kept apart, the best sites largest.

- **Lights**: each town a cluster of points, gaussian round its heart,
  never on water; roads of fainter points between near neighbours, bending
  a little. Additive, warm sodium or cold white, lit only where it is dark
  (on through the dusk). Lifted in proportion to how far off they are seen,
  so a coarse patch drawn over the true ground does not swallow them.
- **Glow**: points alone are a few sparks from a glide, so the towns also
  bake a glow map (`townGlow`, 1024 × 512, read in the ground's light block
  as `detailCities`) — warm light on the ground round each town at night.
- **Made in the build worker** (`lights` job in `work.ts`): scoring the
  planet's land is ~0.6 s, a hitch on every arrival when it ran on the
  page. Asked for after the ground near the eye, and dropped if the planet
  changed before it came.
- **The worker's planet cache now keys on every dial.** It left out the
  season, so moving the Season dial within a session handed back the old
  planet and the ground kept the old snow line — a bug from the seasons
  round, caught while adding the job.

## Waterfalls and rapids

- **Rapids are the river's own slope** (`rapids` in `patch-data.ts`, a water
  attribute): the gradient of the water level across each river vertex, in
  radii per radian, white from 0.15 to all white at 0.45. Taken **one-sided
  where only one neighbour is water** — a river is often a single vertex
  wide, and asking for water on both sides found white water on almost
  nothing. Only between water and water, so a bank never reads as a fall.
  About 8% of inland water vertices carry some, 1% are all white.
- **The shader** (`withWaterDetail`) pales the aerated water and lays
  streaked foam over it, solid from afar so a fall shows as a white thread
  from a glide. Damped by ice.
- **Spray at the big drops** (`generation/waterfalls.ts`, tested; spray in
  `render/waterfalls.ts`): river segments of the drainage map that fall at
  least 0.05 to the next cell, the 20 steepest kept apart, each **snapped
  onto the channel as drawn** — `waterAt` wanders a river off the line
  between cell centres, and spray placed on that line hung over a dry
  hillside. None on snow, and none where the water ices over (warmth under
  `FREEZES + 0.3`): the first fall looked at was a frozen river in fog.
  Puffs like the volcanic plumes, low and pale, gone from orbit.
- **Found in the build worker** (`falls` job): it needs the drainage map,
  ~0.4 s when the page had to make its own.

## Birds

- **Where** (`generation/birds.ts`, tested): at most one flock to a cell of
  the drainage map, decided by the cell and the seed alone, so a flock is
  always over the same valley. Gulls over the sea, mostly near coasts; dark
  land birds over the ground, fewer the drier it is. None on a molten
  world or where the water would ice.
- **Drawn** (`render/birds.ts`): a few triangles a bird — body and two long
  narrow wings bent at the elbow (broad wings read as scraps of paper) —
  instanced, every turn, bank, wingbeat and glide a function of time in the
  vertex shader. Gulls white with black tips, beating slower and gliding
  more; land birds near black, flying clear of the canopy. Gone to roost at
  dusk.
- **No popping**: the flocks are those of two rings of cells round the eye,
  re-gathered only when the eye changes cell, each kept in its slot; a bird
  fades out by 0.02 radii, well inside the rings' reach, so a flock joining
  or leaving the set is never seen to. Nothing at all above 0.06.

## Eclipses and meteors

- **Solar eclipses** (`render/eclipse.ts`, tested): a moon between the sun
  and the ground throws its shadow — a dark core (6% of the sun left) and a
  soft edge that widens with distance behind the moon. The moons' positions
  go to the shaders each frame as `vec4(centre, radius)`, in the ground's
  frame (`DETAIL_MOONS`) and the cloud layer's (`DETAIL_CLOUD_MOONS`, which
  turns faster). Ground, water, clouds and **trees** all read it; trees
  needed a planet-frame varying (`vTreePlanet`) to. With moons 4–9 radii
  out and orbits tilted a little, a shadow crosses the world on many turns
  of a moon, for some seconds. Under it the whole day dims — the exposure,
  sky and all, not only the ground — when the eye is low.
- **Lunar eclipses**: a moon in the planet's shadow (`moonLight`) dims to a
  dark red and glows faintly, the red of every sunset on the rim at once.
  Seen on screen: a dark red-brown disc beside the planet from a wide
  orbit at dusk, back to grey once it left the shadow.
- **Meteors** (`render/meteors.ts`): 32 streaks, each waiting 14–40 s and
  burning for under a second somewhere new, all a function of time in the
  shader; a third of worlds are in a shower, three times as often, all
  fleeing one radiant. Only on the night side from low down.
  - **Drawn 0.3 radii out, past a glide's horizon**, so a ridge or a cloud
    in front hides one by depth, as it would.
  - **Mostly low in the sky**: a glide looks slightly down, and sees the
    sky only to about ten degrees over the horizon. The first version put
    them from 17° up and **none was ever on screen** — found by forcing
    every streak to burn and seeing the one that happened to be in view.
  - **Double-sided quads**: which face a streak turns to the eye depends
    on which way it runs, and half of them were culled.

## Weather that travels

`render/winds.ts`, tested. The cloud map is carried by winds by latitude —
easterly in the tropics, westerly at the middle latitudes, easterly again
near the poles — so a storm comes up over the horizon, passes and goes on.

- **Two copies, half a period apart.** Carried as it stands the field
  shears without end (two latitudes drift apart for ever), so each copy is
  reborn every 300 s somewhere new round the world. A copy is worn away
  towards rebirth, edges first and cores last, **all the way to nothing at
  the moment it is reborn** — at 0.6 its storm cores still showed faintly
  and popped. The two are joined by keeping the heavier reading, not by
  averaging, which washed every storm to half. One copy is always whole.
- **One reader.** The layer, its shadow on the ground and water, the rain
  shafts (drawn once per copy, turned by their latitude's wind and faded
  as their copy wears), the shower over the eye and the lightning all read
  the cloud through `winds.ts`, so a storm is where it is drawn.
  `coverAt` moved there; `rain.ts` re-exports it.
- **Checked by frame difference**: crossing a rebirth changes the picture
  no more than any other second. The motion itself is held by a test, not
  watched on screen.

## Flythrough clips

The Clip button (`ui/clip-button.ts`) records ten seconds of whatever the
view is doing — a glide, a dive, a stretch of the tour — as a video with
the world's name over the opening and the sound if it is on.

- **Copied as each frame is drawn** (`scene.onFrame`, `ui/clip-recorder.ts`):
  the view's canvas is cleared once a frame is shown, so read on a timer of
  its own it is black. Each frame is drawn onto a canvas of the clip's size
  (no wider than 1280), the title laid over it, and that canvas streamed to
  `MediaRecorder`. MP4 where the browser can make it (what phones play and
  share sheets take), WebM otherwise (`clipFormat`, tested).
- **The sound** comes from a tap on the soundscape's master
  (`Soundscape.stream`); only its picture tracks are stopped after, or the
  next clip would be silent. None if the sound has never been on.
- **Saved by a second press**, not when recording ends: the share sheet
  only opens inside a press, and ten seconds on the press that started the
  clip no longer counts. The button turns into a save arrow for it.
- Checked in the preview with downloads stubbed: a 960 × 600 MP4 of a glide
  with the title in it, played back. **The sound is in it**: with the sound
  turned on by a real press, a glide's clip decoded to audio peaking at
  0.6. From orbit the track is there and silent, which is the soundscape
  being quiet up there, not the clip. **The share sheet was not
  exercised** — it needs a phone.

## Under the sea

The Dive button (shown while flying) takes the glide under the water,
over the sea bed (`floorRadiusAt`, the ground without the sea laid over
it) and under a ceiling just below the surface, so passing waves do not
lift the eye into the air (`rig.submerge`). Pressed again, or once the
water is too shallow to fly in, the glide comes up.

- **Neither crossing is a jump**, and both were at first. Going in, the
  ceiling held from the moment of the dive and put the eye under the
  water in a frame; it now holds only once the eye has sunk past it.
  Coming up, the air's clearance over the sea put the eye 0.01 higher in a
  frame; the glide now keeps flying over the sea bed (`rising`) until it is
  clear of the water, then hands over at the height it was climbing to.
  Checked by tracking the eye: no step larger than an ordinary frame's.
- **What it sees** (`render/underwater.ts`, applied last in the frame so it
  overrules the air): the haze becomes the water's, teal and paler near the
  surface, dim at night; the sky, clouds, moons, birds, meteors and rain
  go; the surface is drawn from below as a bright rippled ceiling (the
  sea's material goes double-sided only while under); the sun through the
  waves draws caustics on the sea bed (`DETAIL_UNDER`), fading with depth;
  and specks of marine snow hang round the eye.
- **Dived to a third of the depth**, near the sea bed, where there is
  something to see: at half the depth the bed was a fog.
- **At night it was a black screen**, which reads as broken: the water now
  keeps a fifth of its light, and the marine snow glows faintly blue-green
  of its own after dark, so a night dive is a dark full of sparks.
- **`rig.test.ts` holds the dive**: under and staying under, refusing a
  lagoon, coming up by itself in the shallows (and saying so), and no step
  through the surface bigger than a frame's settling — that last one fails
  if the ceiling is held from the moment of the dive, as it first was.
- Not seen: a phone.

## Sunbeams

`render/sunbeams.ts`, a pass on the finished frame before the bloom: each
pixel looks back along the line to the sun, gathering the frame's
brightness above a threshold with each step counting less, and adds it in
the sun's own colour. The bright sky round the sun is the light; a cloud,
a ridge or a tree between is dark and leaves a dark ray behind it, so the
beams fall exactly where the picture shows a gap.

- **Strength** (`sunbeamStrength`, tested): strongest with the sun low and
  in view from near the ground, much less overhead, gone below the horizon,
  from orbit, under the sea, and with the sun well off the screen (a point
  behind the eye projects mirrored, so it counts as not in view at all).
- **Tuned by eye with a switch**, since the first strength drew nothing
  anyone would notice: 3.5 times that is clear rays over the trees at dusk
  without washing out the land.
- **Only with the post pass**, so not on a modest phone, which draws
  straight to the screen.

## Rivers that flow

- **The current** comes from the drainage map (`waterAt` → `flow`, tested
  to run towards the cell a river drains into and along the ground): each
  nearby stretch's direction, weighted by how near it is, so it turns
  smoothly round a bend and through a confluence rather than switching
  where one stretch's reach ends. Per water vertex as `current`
  (patch-data.ts), as long as it is fast: a slow stretch half, white water
  two.
- **The shader carries ripples and foam down it**, streaked along the flow,
  as a flow map: two readings half a cycle apart, each carried for a cycle
  (about three seconds) then begun again elsewhere, blended so neither
  jumps. Carried for ever, a bend would stretch the pattern without end.
  The rapids' white water rides the same current.
- Checked in the preview by frame difference over a second: the river
  changes, the land beside it does not. **The direction was checked by
  the test, not by eye.**

## Reefs and fish

- **Reefs** (`reef` in patch-data.ts, a ground attribute; drawn in the
  ground's shader): warm sea bed from just under the surface to 0.006
  down, as clumps of coral in reds, oranges and violets with the plain bed
  between. Seen through the shallows from above — the turquoise lagoons
  read as reef flats — and close to on a dive.
- **Fish** (`generation/fish.ts`, tested; `render/fish.ts`): at most a
  school to a sea cell, by the cell and the seed, on rolls of their own
  (the birds' rolls would put a school under every gull flock). Silver
  and blue anywhere open, orange too where it is warm. Drawn only under
  the water, side-on with a beating tail, circling between the bed and
  the surface, hazed by the water by hand (a shader of its own takes no
  fog).
- **Kept to the cells round the eye by `NearCells`** (render/near-cells.ts),
  now shared with the birds: things in two rings of cells, each holding
  its slot while near, so nothing pops.
- **Tuned on the dive**: at first the nearest school was always just past
  the fade (0.012) and a seen one was five pixels long. They fade at 0.02
  now, as far as the haze lets anything be seen, and are drawn larger than
  life, as the birds are.

## Sister worlds and the galaxy

- **The galaxy's band** (`galaxyBand` in generation/stars.ts; drawn in
  `buildSky`): its plane from the seed, 6000 faint stars crowded along it
  as a bell either side and clumped into a few clouds, and behind them a
  soft glow, mottled, edge frayed, with a dark lane down its middle. The
  first glow was a broad even grey sweep; narrowed and made clumpier.
  Fades with the stars by day (the sky's opacity now walks its children).
- **Sister worlds** (`skyWorlds` in generation/system.ts, tested;
  `render/sisters.ts`): the system's other worlds where they would stand
  from here, the star in the sun's direction and the orbits in the plane
  holding it and the horizontal square to it. Brightness with size
  squared, over the square of the distance between and of the world's own
  distance from the star, and with how much of its lit face is turned
  this way — beyond the star full, between a dark crescent (which can
  still out-shine a far full one, being near: the test says so). Drawn as
  small discs with a glow, in pale versions of their colours, coming out
  a little before the stars. Recomputed only when the sun moves.
- Seen: an evening star over a sunset from a glide, and the band behind
  the planet from orbit.

## Towns you can see

`render/towns.ts`. The buildings and roads are **made from the lights**
(settlements.ts, placed on the drawn ground in the worker): each light of
a town is a house, and the fainter lights strung between towns are a
road, so a house stands wherever a window is lit at night and the two
cannot disagree.

- **Houses**: boxes with pitched roofs, white to ochre walls, red roofs,
  bigger towards a town's bright heart, each turned its own way and sunk a
  little so a slope does not stand it on a corner. Instanced, one mesh per
  cell of the drainage map, so only cells near the eye are drawn; they grow
  up out of the ground from 0.05 to 0.032 radii rather than appearing.
- **Roads**: a narrow strip along each run of road lights, broken where
  two lights are further apart than 0.0045 (another road), faded with
  distance as the houses grow.
- **Town lights now keep off rivers and lakes** (settlements.ts, `dry`,
  tested): the first low pass showed houses standing in a river channel
  and on a waterfall's lip. That moves the lights too, which is right.
- **The threshold between a town's light and a road's is 0.44**, not the
  0.45 a town light starts at: stored as a float32, 0.45 comes back a hair
  under it, and the faintest houses vanished.
- Not done: trees still grow among the houses.

## Lighter first load

- **Three.js is a chunk of its own** (`codeSplitting` in vite.config.ts):
  about 575 kB of the 815 the app was in one file. It changes only when
  the library is upgraded, so a deploy of the app leaves it cached on
  every device that has opened the app before; the app's own chunk is
  about 245 kB (81 gzipped). The size warning is set just above three's
  chunk (600 kB), so a real jump still warns.
- **The optional panels were not split off**, on measurement: clips,
  postcards, the atlas and the system view are a few kB of the app's
  chunk, and loading them on first use would make the clip and postcard
  buttons start asynchronously for almost nothing.
- Checked by serving the production build: both chunks load, the planet
  draws, no console errors.

## Flicker from orbit (reported on a desktop)

Found by holding the camera, stepping frames 16–33 ms apart and marking
pixels that change a lot and change back. That is how to look for it
again: a screenshot shows nothing.

- **The cloud map had no mipmaps.** Sampled minified with the winds
  (winds.ts) and the turn moving it a fraction of a texel a frame, each
  pixel landed on a different texel each frame and every cloud edge — and
  every coast under a cloud's shadow on the ground — sparkled. Mipmapped
  now, and so are the moons' faces and the towns' glow map, which had the
  same fault. Flipping pixels fell three to four times.
- **The coral read raw from orbit.** Its clumps and lumps were finer than
  a pixel and every warm coast sparkled; each noise now fades to its
  average once a pixel spans its grain, as the canopy's always did. So do
  the clouds' billows, for the planet's rim, where the shell is seen
  edge-on.
- **The near plane stands back from orbit** — half the way to the nearest
  thing that can be in front (the air, a ring, a moon), where it was capped
  at a tenth. Not the cause, as it turned out, but ten times the depth
  precision from orbit for nothing.
- **Left:** the rim itself (silhouettes crossing pixels as the planet
  turns, under 4× multisampling), rain (by design), and a faint line where
  a waterfall's sheet meets the cliff's foot.
- **A new noise in a shader fades by its own pixel span**, or it will
  sparkle from orbit. `pixelSpan` in the ground shader, `cloudSpan` in the
  clouds'.

## Towns, finished

- **Trees cleared under the houses and across the fields**
  (`townCoverOf` in settlements.ts, tested; read in patch-data.ts as the
  canopy is decided): `house` near a town light, `farm` in a ring round
  each town out past its houses, both bucketed by drainage-map cell so a
  point asks only about what is near. A wood used to stand through the
  roofs.
- **Fields** (`farm`, a ground attribute; drawn in the ground's shader):
  plots of ripe wheat, green and ploughed earth with darker hedges, on open
  ground — thinning on a beach or a steep slope rather than ruled out by
  any at all, which left a coastal town's fields at nothing. Faded to their
  average colour once a pixel spans a plot.
  - **The plots are laid on the two axes the ground faces least along**,
    as a cube's face would be. A frame of the point's own (east and north
    at that point) is square to the point, so `dot(p, east)` was nought
    everywhere and every point read the same plot. A grid turned by a noise
    was tried and drew the hedges as wavy streaks.
- **Lit windows at night** (`growNear` in towns.ts): two rows of small
  warm panes along each wall, three houses in four lit, coming on through
  the dusk.
- **`TOWN_LIGHT` lives in settlements.ts now**, shared with towns.ts, so
  the house and the cleared ground under it cannot disagree about which
  lights are houses.
- Seen: the town in open grass with fields round it by day, and windows
  lit against the town's glow at night.

## Harbours and ships

A coastal town has a harbour (`generation/harbours.ts`, tested): the
nearest shore to its heart within its reach, a pier out from there, and a
**mouth** a little offshore that must be open sea — twice over, so a lake
or a narrow inlet is no harbour. **Lanes join two mouths when the great
circle between them is sea at every sample**; a ship goes out along it and
back, so a lane is a closed loop. A harbour with no lane keeps a loop of
its own offshore if the water there is open, so no harbour sits empty.
Computed in the worker with the lights (the `lights` job carries
`harbours`), because it walks the surface thousands of times.

`render/ships.ts` draws them: piers as instanced boxes on posts, ships as
an instanced hull with a **square sail across the ship** — a fore-and-aft
sail was drawn first and read as a sliver from astern, which is where a
glide nearly always sees a ship from — and a **V-wake**, two foam arms
spreading from the stern with churned water between that fades first.
**Ships move by `DETAIL_TIME`**, along the lane by arc length, so every
device puts a ship in the same place at the same moment, and are drawn
only within 0.06 rad of the eye: from orbit a ship is a speck that
sparkles as it moves.

**Checking it was the hard part, and the method is worth keeping.** Record
time is deterministic (`DETAIL_TIME` is 5.95 s after 150 steps of 33 ms),
so a `Ships` built in the page from `harboursOf` and updated to that time
says where a ship will be; `shotOf` aims a held-still glide link at it,
and a canvas readback diffed with the group shown and hidden finds it on
screen. A glide link's altitude must be at least 4‰ or the link is
refused and the app opens in orbit — the first two attempts did exactly
that, silently. The ship came out under the HUD at the bottom of the
frame; screenshots in record mode can be stale, so the crop was drawn into
an overlay image and that was screenshotted.

**Ships are lit like houses**, so in the blue daytime haze both read cool;
the hull colours were lifted once for that. **Not seen: a pier on
screen** — its matrices were checked numerically (on the shore, along
`out`, tiny) but no view in the session put one in frame.

## Kelp, light under the sea, and reefs from below

- **Reefs could not be seen from below, and the cause was the dive, not
  the reef.** Warm seas here run 0.006 to 0.008 deep, reefs thinned out by
  0.006, and the dive wanted 0.006 of water under its ceiling (0.0072 in
  all) — so every reef was in water too shallow to dive into. Two changes:
  `DEEP_ENOUGH` in rig.ts is 0.0042 (a little over the 0.0025 the glide
  keeps off the bed, so a dive has room before it surfaces by itself; a
  lagoon at 0.002 is still refused, and `rig.test.ts` → "dives into a warm
  sea" fails at the old value), and reefs stay full to 0.007 and fade by
  0.012 (`REEF_FULL`, `REEF_DEEPEST` in patch-data.ts). Seen: coral clumps
  across the bed on a dive, fish over them.
- **Kelp** (`generation/kelp.ts`, tested; `render/kelp.ts`): the cool
  sea's reef, at most a forest to a drainage cell where the water is too
  cold for coral (`KELP_WARMEST` 0.2) and open, on rolls of its own apart
  from the fish. Each stalk a ribbon of twelve segments from the bed most
  of the way to the surface, blades widening and narrowing, twisting as
  it rises, swaying with the swell and leaning with a current — all in the
  shader by time. Grows only where the bed is 0.0035 to 0.016 down, which
  is water a dive can be in: the first range (to 0.009) put nearly every
  forest where no dive could reach it. Kept round the eye by `NearCells`
  as the fish are.
- **Kelp lit by the haze as the fish are came out the water's blue**, and
  then pale grey-pink once lifted; colours are linear in these shaders and
  read twice as pale on screen. Dark olive values, a lighter rib and
  ruffled edges, so a blade close by is not a flat plank.
- **Light shafts** (`render/sea-light.ts`): soft additive quads hanging
  from the surface, slanted the way the sun comes in and bent towards
  straight down, fading as they fall and shimmering as waves pass. The
  sunbeams pass is off under the sea, since it works from the sun's place
  on the screen. **Anchored to a lattice on the planet**, one shaft to at
  most half the cells, so swimming moves through them rather than
  carrying them along; gathered each frame round the point of the surface
  over the eye (deep down, the eye's own cells never reach the surface)
  and faded out by distance from that point **inside** the lattice's
  reach, so none pops at the rim.
- **A NaN in a shaft blacked out the whole frame.** `pow(1.0 - y, …)` with
  `y` interpolated a hair past 1 is NaN, additive blending carried it, and
  the bloom spread it over everything. Found by hiding each new mesh in
  turn and reading a pixel back. The coordinate is clamped now and the
  output floored at zero.
- **Checked by reading the frame back**, not by screenshot: in record mode
  the pane's screenshot shows a stale frame, so the render call was
  wrapped to copy the canvas after the last pass and the copy shown as an
  image. A frame-to-frame difference with the shafts on and off found no
  recurring jump.
- Not seen: a phone, and kelp at night.

## Herds

- **Where** (`generation/herds.ts`, tested): at most a herd to a drainage
  cell, on rolls of their own apart from the birds, on open `land` — not
  the shore, the high ground or the snow, not where it is too cold for
  grass, and **not in the woods** (`featuresAt`'s trees over 0.4), where
  a herd would stand inside the trees. More where it is grassland than
  scrub. Three coats by the land: tawny on warm dry plains, brown in the
  temperate grass, dark where it is cold. The first thresholds (trees
  under 0.25, a third the chance) left this world with almost none: seven
  in ten land cells carry more trees than that.
- **Drawn** (`render/herds.ts`) as boxes in the PS1 way — a body with a
  higher rump, four legs, a tail, and a head on a neck that pivots at the
  shoulders: down to graze most of the time, up now and then to look
  round. **Instanced meshes in the scene's own light and fog**, not a
  shader of their own, so a herd is lit and hazed exactly as the ground
  under it; with a little of their own coat as light, since flanks away
  from a high sun went black against ground the terrain lights more
  kindly.
- **The ground is measured once per beast**, when its herd comes near:
  each stands where it was placed, turning slowly and shuffling a step
  back and forth, so nothing samples the surface frame by frame. A beast
  in the water or on ground too steep to stand on (the rise over two body
  lengths) is not drawn.
- **Larger than life**, as the birds and trees are: at 0.00013 a herd
  under a glide was specks beside trees ten times its height. 0.0002 now,
  and spread over 0.0011.
- Kept round the eye by `NearCells`; a beast shrinks away between 0.0104
  and 0.016 from the eye, where it is a few pixels, rather than vanishing.
- Seen: a tawny herd of fifteen grazing on a hillside from a glide. Not
  seen: the dark kind, a herd at dusk, a phone.

## Rainbows, sea fog, and snow you can see

- **Snow on a frozen world was never seen, and the cause was the near
  plane.** The shower box is 0.006 across round the eye; the near plane
  sits about a fifth of the eye's height out (0.0059 at 0.03 up), and the
  shower falls up to 0.12 high — so the box was clipped away almost whole
  (7 pixels changed with the flakes on). `Rain.update` takes the near
  plane and widens the box to four times it, the flakes sized by the same
  factor so a flake is the same few pixels at any height. **Rain had the
  same fault**: high over hills the streaks were clipped too.
- **Snow is flakes, not streaks**: a `Points` of its own beside the rain's
  lines, three times as many, swaying, fading in at the top of the box and
  out at its foot so none appears where the fall wraps. As a line a hair
  long a flake was a pixel. Seen: a snow shower over the ice of `9tcwfzj`.
- **Rainbows** (`render/rainbow.ts`, `rainbowStrength` tested): with the
  sun low at your back, sunlight on the eye and rain out on the far side
  (cloud sampled 0.015 to 0.06 away from the sun, the same flowing cover
  every reader uses), a soft bow round the point straight away from the
  sun, a fainter reversed second bow outside it and a brighter sky inside.
  Drawn on a sphere 0.03 round the eye with the depth test on, so near
  hills stand in front of its feet and far ones behind the rain. **Drawn
  at 26 degrees, not 42**: the view is 45 degrees tall and a glide looks
  a little down, so a true bow ringed the whole screen and only its
  corners showed — measured, every point of the ring fell off the frame.
  **Its feet fade towards the horizon**, because the sphere meets the sea a
  few hundredths out and the bow ended there in a hard line across the
  water. Softened towards white: a pure spectrum read as a test card.
  **Eased over 1.6 s**: read straight off the cloud under a fast glide it
  came and went in a second. Measured over 150 s of a low-sun glide: two
  rainbows, of about one and three seconds before easing. The look was
  checked by forcing it on; the trigger by flying.
- **Sea fog** (`seaFogOver` in patch-data.ts, tested): the dawn mist laid
  over cool coastal water too — warm air over cold water — where the sea
  was always given a depth under its surface, which draws nothing. Cool,
  not over the pack ice, and near a coast read off how shallow the sea is.
  The first reach (to a height of −0.035) was a strip a few thousandths
  wide on a coast that shelves fast; to −0.07 it is a bank. Seen: a white
  bank over the near water at dawn. **It reads a little like a sandbank**
  where it ends, being the mist's own flat colour.
- **Reefs from above are back to the shallows.** Running them deeper for
  the dive (above) blotched the warm seas pink from a glide; the ground
  shader now shows from above only the coral down to 0.006 and all of it
  under the sea (`detailUnder`).
- Not seen: a rainbow over land, sea fog from orbit, a phone.

## Lighthouses and ruins

- **A lighthouse beside each harbour** (`Harbour.light` in
  generation/harbours.ts, tested): a little way along the coast from the
  pier, back to land if the coast bends in there, then out to the water's
  edge — and two steps back from it, since the drawn shore is not quite
  where the surface turns to sea and the last step of land stood the tower
  in the shallows. Most harbours get one (93 of 93 on `83tzj46`).
- **Drawn** (`render/lighthouses.ts`) as a tapering white tower with red
  bands, a dark gallery, a lantern and a red cap, built once as instanced
  meshes, each on the ground measured for it. **At each tower's own dusk**
  (its up against the sun, in the planet's frame) the lantern lights and
  two beams turn round it, back to back, each two crossed additive quads
  bright at the lamp and along its middle. Hard-edged, the quads read as
  planks; they fade to their edges now.
- **Ruins on the hilltops** (`generation/ruins.ts`, tested): a drainage
  cell higher than every cell round it, on a lived-on world only, under no
  snow, and at least 0.03 from a living town — whose builders would have
  carted the stones off. About fifty on `83tzj46`. **Found in the build
  worker** with the lights and harbours (`ruinsOf`, on the `lights` job),
  since it reads the drainage map, which the main thread does not hold.
- **Drawn** (`render/ruins.ts`) as stone boxes and columns: a ring of
  twelve columns at broken heights on a two-step platform, now and then a
  lintel, drums fallen among them; or a fort's four walls in gapped
  stretches with tower stumps at the corners and tumbled blocks. Built only
  for those near the eye, a stone at a time where the ground was measured
  for it, shrinking into the ground at the edge of their reach. Pale stone
  with a little light of its own, as the herds have.
- **A sized array has holes, and `indexOf(undefined)` skips them**: the
  ruins' slots were `new Array(n)`, so no ruin ever found a free slot and
  none was drawn — with every test green. Filled with `undefined` now.
  `NearCells` gets away with the same construction only because `reset`
  fills it.
- Seen: a lighthouse by day and turning at night beside a lit town, a
  temple and a fort by day. Not seen: a phone, a ruin at night.

## The phone pass

- **Sunbeams on a modest phone** (`render/sun-fan.ts`): the screen-space
  pass reads the finished frame, and a modest phone draws straight to the
  screen with no frame to read, so it had no beams at all. It gets a fan
  of eighteen soft rays standing in the sky round the sun instead — one
  draw, a few dozen triangles — at the strength `sunbeamStrength` gives
  the pass. **The depth test does the occluding**: the fan stands past the
  ground, so a ridge in front of the sun cuts it off. Clouds do not, which
  is why the pass is still the one for every device that can afford it.
  The first fan was hard wedges, a flag's rising sun; each ray is soft
  across its width now, the width divided by how far along it is so the
  softness holds all the way out from the sun.
- **`docs/PHONE_CHECKLIST.md`** is what only a phone can answer — first
  load, smoothness, heat, the share sheets — with a shot link straight to
  each feature of this backlog on the live site.
- Seen: the fan at sunset on the modest profile (`?cores=4`, 375 × 812).
  Not measured: what it costs on a real phone, which is the checklist's
  job.

## Autumn and spring

`render/leaves.ts` (`leafSeason`, tested; the same rule as GLSL for the
trees in `patches/forest.ts` and the woods painted on the ground in
`detail.ts`): the Season dial turns the woods — red, orange and gold in
autumn, bare grey-brown twigs in winter, fresh green in spring with now and
then a tree in pink-white blossom. Each tree a few days before or after its
neighbours by its own roll, so a wood colours in patches.

- **The default equinox (0.25) stays summer green everywhere**, so every
  link made before this opens on the same woods. That fixed the edges of
  the windows: the south runs half a year on, so its phase at the default
  is 0.75, and spring begun at 0.72 opened the south in blossom; winter
  ending at 0.75 caught it too. Autumn now starts at 0.27, winter ends by
  0.72 and spring starts at 0.78 — the gaps between are plain green.
- **The band is lower than Earth's**: these worlds are colder, their woods
  growing mostly between about 6 and 23 degrees with snow from about 40, so
  the first band (17 to 30 degrees) found almost no trees to turn. Out of
  the tropics from about 6 degrees, full by about 14.
- **One conifer in four turns too, as a larch.** The temperate woods here
  are nearly all conifer — `featuresAt` gave broadleaf at most 0.13 on
  `83tzj46` — and with the broadleaves alone an autumn turned a tree in ten.
- **How strong is the planet's lean**: `seasonStrength`, nothing below
  about 2 degrees, full by about 14.
- Seen: gold and orange larches among the dark conifers in autumn (`s=35`),
  a bare one in winter (`s=58`). **From orbit the change is faint** — the
  woods painted on the ground take it, but there the canopy is a dark tone
  more than a colour. Not seen: blossom, which wants a broadleaf wood in
  spring.

## Bridges and traffic

- **Where a road crosses water** (`Settlements.bridges` in
  generation/settlements.ts, tested): from the last dry ground before it to
  the first after, **spanning the water alone** with a little bank either
  side (`BRIDGE_BANK`), and only under `LONGEST_BRIDGE`. Three wrong answers
  first, each measured: the road's steps (0.0028) walk straight over a
  river, so at the steps alone a whole world had one bridge; looking along
  finely still found one, because **a road's lights scatter sideways** up to
  about 0.008 either side of its line, so two in a row over a river were
  usually further apart than any bridge — spanning light to light, 162 of
  163 crossings came out too long. Found by counting each stage with a
  probe in the test runner. Now 9 to 26 a world.
- **Kept cheap**: a stretch that skipped a step (over the sea, a lake, a
  wide river) is looked along with the full dry test; any other only for a
  river or a lake (`inlandWater`), which returns at once where the cells
  round about have none. Fine sampling with the full test made the
  settlements take seconds and timed out a test.
- **Drawn** (`render/bridges.ts`, the banks' ground found in the build
  worker): a stone deck arched enough to clear the water, low parapets, and
  piers into the river under a long one. **A box built to stand on its base
  is placed by its foot** — the piers were placed by their middle and stood
  half their height up through the deck.
- **Traffic** (`render/traffic.ts`): a horse and a covered wagon on each
  road longer than 0.004, two on a long one, back and forth at a walk by the
  shared clock, with a lantern hung over the front after dusk — a warm point
  in the dark between the towns' glows. A road broken at a river is two
  roads to the carts, which turn back at the water. With the herds' little
  light of their own, or a high sun left the wagons' sides sky-blue.
- **Seen**: two bridges over a river in a town (one arched, with a pier),
  a wagon on a road by day and its lantern by night. **Houses stood in
  that same river**: a light kept off the channel (`river < 0.2`) but the
  channel is carved and its sheet drawn a vertex past the water's edge,
  so a house just off it stood in the drawn water. A house now wants dry
  ground `HOUSE_MARGIN` (0.0006 rad) round it in four directions
  (`clear` in settlements.ts, held by the test); roads are not asked,
  since they bridge. Seen: the town at the gorge with every house clear
  of the river.

## Rocky coasts

- **Where** (`generation/coasts.ts`, tested): at most a group to a drainage
  cell, on rolls of its own, where land standing at least 0.022 high has
  open water within 0.008 — the sea face of high ground. One to four stacks
  in the shallows off the shore (over water, not past the shelf at −0.03),
  and in about a third of groups an arch, both feet in the water. Found by
  sampling the surface, so it runs on the page with `NearCells` as the
  birds and fish do. The first threshold (0.045 high within 0.005) found two
  groups on a whole world: these coasts are mostly low.
- **Drawn** (`render/rocks.ts`): jagged seven-sided pillars of the world's
  high-ground colour, narrowing and broken at the top, leaning a little;
  an arch is two broad feet with a thick block laid across. Spray bursts
  white round each pillar's foot as its wave comes in. Shrinks into the sea
  at the edge of its reach.
- **Three looks that read wrong, all from the water**: thin pillars read as
  a pier's piles; a pillar stood from a bed thirty times deeper than its
  height in air showed mostly as a long shaft through the clear shallows,
  so a pillar now starts no more than 0.0009 under the surface; and **the
  water along a shore is drawn well above the sea's own level** (checked by
  painting the stacks red: at a thousandth above `SEA_RADIUS` only their
  tops cleared it), so stacks stand 0.0016 to 0.0032 over it. With a little
  light of their own colour, as the herds and ruins have.
- Seen: three stacks and an arch off a wooded shore at midday. Not seen: a
  frozen world's coast, spray at dusk, a phone.

## Eruptions

`render/eruptions.ts` (`eruption`, `eruptionSeed`, tested): each volcano on a
molten world goes through a cycle of its own — quiet, then about a third
of its 45 seconds fountaining — keyed from where it stands, so they do not
all go at once.

- **Fountains**: seventy glowing bombs a vent, each thrown at its own angle
  and speed, arcing up and falling back, yellow-white at the core and red
  at the edge, thrown only while the volcano erupts.
- **Flows**: from each volcano three rivers of lava, the steepest way down
  its flanks to the lava sea or a hollow (found once per world on the page
  from a few thousand surface samples), as ribbons on the ground: a dark
  crust crawling downhill, cracked open to the glow, hotter near the vent
  and in mid-stream, brighter while the volcano erupts.
- **The plume** (volcanic.ts) grows a little and burns a little fiercer at
  the vent while its volcano erupts. Doubled, the lit puffs at the vent
  swelled into one glowing ball over the summit.
- **The seed is passed in, never hashed on the GPU.** The same hash in
  32-bit floats is a different number, so the fountains, the flows and the
  plume each kept their own time. `ERUPTION_GLSL` takes the seed from
  `eruptionSeed` as an attribute everywhere.
- **A GLSL keyword as a name failed in silence**: the bombs' direction was
  called `out`, the shader did not compile, and the fountains drew nothing
  with no error on the page. Found by diffing the frame with the points on
  and off (nothing changed) after reproducing their arithmetic in
  JavaScript (they should have been there).
- **Fixed since** (backlog 8): close to a volcano at night its plume was
  a large glowing mass. Two causes, the second the bigger: the vent's
  light was added to every young puff as raw orange, and the night ash
  itself was 0.05 — far brighter than the black sky, so the whole column
  read as lit. The vent now lights the smoke's own dark brown, mostly from
  beneath and falling off fast with height, and the night ash is 0.012: a
  dark shape against the stars with its foot glowing.
- Seen: a fountain over a vent and three flows down its flank at night on
  `h999999`. Not seen: a fountain by day, a phone.

## Deserts that live

`generation/oases.ts` (`oasisIn`, `caravanIn`, `desertAt`, tested on the
arid seed `aaangxg`) and `render/deserts.ts`: on desert ground — the
features' cactus share, scaled back up to a share of desert — a drainage
cell may hold an oasis (one in seven, deep desert only) and a caravan (one
in five, desert the whole way), each decided by the cell and the seed.

- **Dunes** (detail.ts): on sand, near enough that a crest spans pixels,
  long ripples run across the ground on a fixed wind — a slow rise to the
  crest and a shaded lee face — warped so they do not read as ruled lines.
- **Oases**: a still pool with a slow ripple of light, a ring of green
  round it, and six to fifteen palms leaning out over the water.
- **Caravans**: four to eight camels, each with an indigo-robed rider,
  plodding there and back along a way of their own by the shared clock,
  bobbing with each stride.
- **The drawn ground is not the true ground on a dune.** The mesh runs
  straight between vertices about 0.0003 apart, and on a steep dune face it
  stood up to 0.0006 above `groundRadiusAt` — over twice a camel's height.
  The first caravans were drawn, in view, and entirely buried: found by
  drawing them with the depth test off. Each point of a way now takes the
  **highest** ground within 0.0003 of it (`FEEL`), and a way rougher than
  0.0006 across that is not walked (`ROUGHEST`) — which turns away about
  three caravans in five, so caravans were made twice as common to keep
  their number. Anything else set on rough ground by `groundRadiusAt`
  alone has this problem.
- **The glide's pitch is clamped to about −12.6°**, so a `shot` link's tilt
  past that does nothing: to look down at something, stand further off.
- **Camels were first a pale grey-beige** and read as ghosts on the sand;
  a dark coat and an indigo rider stand out against it.
- Seen: dunes and an oasis with palms on `aaangxg`, and a caravan on the
  dunes at `shot=g,-36.734,126.65,270,4.0,10.00,-30`. Not seen: a phone,
  a caravan at night.

## Balloons and airships

`generation/aircraft.ts` (`balloonsIn`, `airshipIn`, tested) and
`render/aircraft.ts`: on any world that is not molten, a drainage cell may
hold a meet of one to four hot-air balloons (one in twenty, over thawed
land only) and an airship (one in seventy, over land or sea).

- **Balloons**: faceted teardrop envelopes in twelve gores of two colours
  (two instanced meshes, one per half of the gores, each with its own
  instance colour), a wicker basket on four ropes. Each drifts slowly round
  the meet's point at its own pace on one wind, rising and sinking a
  little and turning on its rope. Its burner fires for a breath every few
  seconds: a flame at the mouth, and at night the whole envelope glows
  from inside in its own colours, like a lantern.
- **Airships**: a long hull with cruciform fins, a gondola and two engine
  pods, in one of five muted hull colours, cruising a slow round of its
  patch of sky with its nose along the way and bobbing gently; the
  gondola's windows lit after dusk.
- **Flown clear of the hills**: each is flown over the highest ground
  under its whole round (`highestUnder`, sampled on two rings), so a round
  over a ridge never passes into it.
- **Their own light follows the day.** The little own-colour light the
  herds and camels carry kept the balloons in full colour against black
  ground at night; it is an instance attribute (`craftLight`) now, faded
  with the sun, beside the burner's glow.
- **The fade is measured from the anchor, inside the guaranteed reach.**
  `NearCells` holds two rings of cells round the eye's, so anything inside
  its own cell within two cells (0.0245) is always held; these shrink away
  between 0.015 and 0.023 from their anchor. The deserts used 0.02–0.03,
  past that reach, so an oasis at the edge could appear part-grown as its
  cell came in: they use the same numbers now, and a caravan is read from
  where it set out, since its camels walk out of their own cell.
- **An airship within about two hull lengths is cut by the near plane** —
  seen as a pale crescent and a floating gondola. Flying into one does
  this; it is the camera, not the model.
- Seen: a meet of four over snowy woods by day and the burner glowing at
  night, and an airship by day and lit at night, on `k3m9xqa`. Not seen:
  the flame itself up close, a phone.

## Comets

`generation/comet.ts` (`cometOf`, `cometInSky`, tested) and
`render/comet.ts`: about one world in three has a great comet in its sky,
decided by the seed — its head 30–70° from the sun, so it shows at dusk
and dawn and on through the night, and its tail 15–30° long.

- **The tail streams away from the sun**, not behind the comet along its
  path: `cometInSky` takes the anti-sun direction less its part along the
  head, and a test holds the tail square to the head and pointing away.
- **Two tails, as a great comet has**: a broad pale dust tail fanning out
  and curling a little off the straight, brighter along its leading edge,
  and a longer, narrow blue ion tail dead straight, its streamers drifting
  slowly outward. A hard nucleus in a soft green-white coma.
- **Drawn as the sister worlds are**: round the eye just inside the far
  plane, so the ground and the clouds hide it; out with the stars, a
  little before them, and faintly there by day, as a great comet is. It
  stands still among the stars and is laid out again only when the sun
  moves (the seasons), not each frame.
- **The oasis glowed green at night**, found looking at the comet over
  the desert: the little own-colour light that keeps shaded sides from the
  sky's blue went on burning in the dark. It fades with the sun where the
  eye is now (`desertDay`), and the pool darkens with it — the balloons'
  fix, as one uniform, since an oasis is never far from the eye.
- Seen: the comet over the desert at dusk on `aaangxg`
  (`shot=g,-36.734,126.65,302,6.0,19.40,0`), and the oasis dark under it.
  Not seen: from orbit, a phone.

## The world map

`generation/world-map.ts` (`bakeMap`, `mapPoint`, `mapDirection`, tested)
and `ui/map-panel.ts`: the map button (under the clip's) or **M** opens
the world laid flat — latitude up the side, longitude across, the planet's
+z at the middle — and a press anywhere on it flies there, heading north.

- **Drawn as the ground is from orbit**, from `surfaceAt`'s own colours,
  shaded as if lit from the north-west so the ranges stand off the page,
  with sea ice, lakes and the biggest rivers (the top 1.5% of the drainage
  map's flow on land) drawn on, faint lines every thirty degrees, and the
  towns as warm squares, larger for the larger.
- **Baked in the builder's worker** (`kind: 'map'`), 512 across, the first
  time it is opened for a world and kept until the seed or a dial changes:
  about 130,000 surface samples is too slow for the page.
- **Where the eye is**: a ring in orbit, an arrow the way it looks when
  flying (`eyeFacing` on the scene, its bearing worked out along the
  ground), moved every frame while the sheet is open.
- **The pixel art is the point**: the canvas is drawn at 512 and shown
  with `image-rendering: pixelated`, a chart in the PS1 manner rather
  than a smoothed photograph.
- **The Dive button moved down a place when flying** (+290) to make room.
- **A press flies on the way it was going**: flying, the new glide keeps
  the bearing the eye had (`bearingOf`, measured 90° before and 91° after a
  jump); from orbit it heads north.
- **On a phone the map is 680 wide and scrolls sideways**, opening centred
  on the eye: fitted to the screen it was 343 by 173, too small to read or
  to aim a press at.
- **The browser pane's screenshot showed the map canvas filling the whole
  view**, header and all gone — the tool captured the canvas, not the
  page. The layout was checked by measuring instead: at 375 the map is
  343 by 173 with nothing over the edge.
- **The season's snow is on the map.** `surfaceAt` reads the season (the
  sun's declination warms one hemisphere), and the ground draws its snow
  from that same biome — so the map and the ground agree. A note here said
  otherwise for a release, written from an assumption after a flight landed
  in snow; checked against the code, it was wrong.
- Seen: maps of `k3m9xqa` and `83tzj46`, a press flying there and the
  arrow following north; a molten world bakes (tested). Not seen: a real phone.

## Trees and houses that do not look stamped out

Asked for as making the assets "look natural and varied like the terrain
does" rather than "clearly assets". A wood was two models in rows and a
town one red-roofed box turned every which way.

- **Every tree its own** (forest.ts, `TREE_PLACE`): wider or slimmer,
  taller or squatter, leaning a little its own way, a conifer's tiers each
  their own width and a broadleaf's crown lobed — all from its hash, in the
  vertex shader, in both the colour and the shadow passes so the shadow
  is the tree's. Its colour shifts in hue tree to tree, is mottled across
  the crown, and warms towards the top.
- **The shade is not blue.** The sky's light in shade lit a wood's dark
  side as a blue wall against green ground; trees and houses take it with
  most of its colour taken out (`indirectDiffuse` mixed towards its own
  luminance), and houses a little own-colour light by day.
- **Houses are built for their climate** (towns.ts, `houseStyle`, tested):
  steep slate over timber or stone where it is cold, tile or thatch over
  pale or timbered walls in the temperate middle, flat-roofed adobe where
  it is hot and dry, steep thatch over wood where it is hot and wet — each
  house picking among its climate's ways, so a village is of a piece
  without being one house repeated. The roof's pitch, its colour and the
  walls' are an instance attribute; the walls darken at the foot and each
  face differs a touch.
- **The bands are where towns stand, not the planet's.** Settlements keep
  to mild, wet enough ground: across five worlds their warmth ran 0.15 to
  0.31 and moisture 0.40 to 0.68. Bands at the planet's own extremes (cold
  below −0.15, hot over 0.3) put every town everywhere in the temperate
  one; measured before believing the first build.
- **A town has a shape**: houses face its heart (the cell's houses'
  mean), give or take a little or square to it, rather than each its own
  way; cottages, long houses and the odd second storey near the bright
  middle; and the brightest house of a cell a tower with a steeple.
- Seen: a temperate village and its woods on `83tzj46` and a mixed one
  with flat roofs on `2257afq`. Not seen: a cold-climate village close to,
  a phone.

## Weathering: every model out in the weather

`render/weathered.ts` (`weather`): one shader patch every built and grown
thing on the ground shares — ruins, sea stacks, bridges, lighthouses,
herds, wagons, ships and piers, palms, camels and the oasis green, and the
houses' walls — wrapped round whatever patch the material already had.

- **Rough**: each vertex nudged by a hash of where it is in the model, so
  no block is cut true and no two stones alike. Keyed on the position, so
  the corners several faces share move together and nothing cracks.
- **Mottle, top and foot**: the colour patched by noise, moss or lichen
  gathered on the faces that look up, darker low down where wet and dirt
  splash. **The grain is in planet radii, measured on the model as
  placed** — in the model's own units a wide slab of a ruin got three
  patches and read as one clean grey.
- **No sun through the planet.** These models were lit by the sun past
  the terminator, which the ground and the trees cut and they did not: a
  ruin glowed a dusky red at midnight in the reddened low sun. The sun's
  direct light is cut where each fragment stands, as for the trees.
- **Their own light goes with the day** (backlog 8, item 1). Each had a
  constant own-colour light so a shaded side was not black or sky-blue;
  that is faded with the sun now, in one place, and the sky's light in
  shade loses most of its blue, as for the trees and houses.
- **The hot-wet towns were one tan**: thatch over timber, both brown, so a
  whole village read as one colour. Thatch now runs golden to old grey,
  walls timber, whitewash or red-earth plaster, and a tiled roof here and
  there.
- **Two shader bugs from editing it, both silent**: a varying used and not
  declared failed the program, and the ruin simply was not drawn — found
  only because it had been on screen a minute before. **After any shader
  patch, look for the thing, not for an error.**
- Seen: the ruin by day (moss, chipped columns) and dark at midnight, the
  temperate village and the hot-wet one. Not seen close since the change:
  herds, sea stacks, bridges, lighthouses, ships, palms and camels — the
  patch is the same one, and the program for each compiled.

## Nothing appears part-grown at the edge of reach

**`NearCells` holds three rings of cells, and the two it held reached
less far than everything here assumed.** Two rings were taken to reach
two cells, 0.0245, every way; measured over thousands of eyes, they
reached only 0.0175 near the edges of the cube's faces, where a step of
one cell across the seam goes less far. Nearly everything held by them —
flocks, fish, balloons, oases, caravans, sea stacks — fades out between
0.02 and 0.026, so near a seam one could be met part-grown as its cell
came into the rings. Three rings reach just short of 0.0265 at the worst
(`HELD_REACH`, 0.026, held by a test scattered over the cube and crowded
at its corners and edges).

- **Nearest first.** The held cells are filled in order of nearness, so
  were the slots ever short it is the far ones, past where anything is
  drawn, that go without — a slot freed later would otherwise let a near
  thing in all at once.
- **Slots raised to fit**: 49 cells hold up to 43 schools of fish, 45
  kelp beds and 33 herds on the worlds measured, so those went to 48, 48
  and 40. Kelp already overflowed its 24 under two rings.
- **Sea stacks fade by their cell's centre too**: the search for a coast
  can carry a group half a cell outside its own cell, so its own distance
  says nothing about whether its cell is held.
- Checked: the reach by test, every program linking, the caravan still
  drawn. Not measured: frame time with more schools and herds held.

## Nothing buried in the ground it stands on

The drawn ground is a mesh that runs straight between its vertices, and
`groundRadiusAt` is the true height between them: on rough ground the two
part by more than a small model's height (the camels were buried whole,
see Deserts). Each model was measured by drawing it with the depth test
on and off and counting what the ground hid.

- **The oasis's green ring was a flat disc** across dunes, 41% under the
  sand. Oases never move, so it is draped now: rings out from the middle,
  the ground measured under each point once when the oasis comes near, a
  hair over it, drawn a touch nearer than it stands (polygon offset).
  27% hidden after, the rest behind dune crests in front of it.
- **The pool stays at the ground under its middle.** Both other levels
  were tried and were worse: at the highest ground under it the pool
  floated over its hollow like a plate on a stalk, and at the lowest on
  its rim it was buried whole — these pools stand on slopes, not in
  hollows. Its uphill edge in the sand reads as a shore.
- **Palms** were 2–9% hidden, by dunes in front; ruins and houses, seen
  close, stand clear. Herds were not measured (they draw only with the
  eye low, and the views tried were in woods).

## Empty slots are not drawn

`render/instances.ts` (`drawOnlyLive`, tested): the near-the-eye models
keep a slot for everything they might hold and park the empty ones at a
scale of nought — and the GPU drew every triangle of them. Counted in a
village: 640 herd instances drawn with none alive, 425 wagons with 3, and
sea stacks, camels, ruins, palms and balloons all with none — about
200,000 triangles of nothing, most of what the models on the ground cost.
Each update now sets the mesh's `count` to one past its last live slot
(slots before it still draw, since they are not packed — packing would
move things between slots, which is what pops). Measured after: 35,000
instanced triangles drawn, 197,000 skipped; the caravan drawn as before.

- **Not done**: fish, kelp and birds hide their empty instances in the
  vertex shader rather than by scale, so they still submit them — cheap
  (a few triangles each), and they would need the same trim keyed on
  their own attributes.
- **Scene totals are not comparable run to run**: `recorder.stats()`
  counts every pass of the last frame, shadows included, and the terrain
  streams in at its own pace, so the same view read 1.18M then 1.52M
  triangles minutes apart. Measure a change by what the changed thing
  draws, not by the frame's total.
- **Shot links past the glide's pitch** (backlog 8, item 6): a link's
  tilt beyond about −12.6° is clamped, but the app only writes links from
  the glide's own pitch, so only a hand-written link meets it. Left as is.

## One light at night for the ground and everything on it

`render/town-glow.ts` (`TOWN_GLOW_GLSL`, `withTownGlow`): the towns' glow
map read at a point of the planet's frame, by the ground, the trees and
every weathered model alike (backlog 8, item 7).

- **The ground took the towns' light alone, as a flat orange of its own.**
  So at night the sand round a village shone a bright beige while the
  houses and woods, which took none of it — and since the weathering, no
  light of their own at night either — stood as black silhouettes against
  it. Now the glow is light falling on each surface's own colour, the same
  for all of them: a village at night is lit windows in warmly lit walls,
  the glow pooling round the town and fading into dark woods.
- **Narrower and dimmer than the ground's old glow** (cubed rather than
  squared, 0.7 rather than a flat 0.5 emitted): given to everything at the
  old reach, a village at half past ten looked like a golden evening.
- **From orbit the towns still show**: their light sprites (city-lights.ts)
  carry that, not the ground's glow.
- Seen: the village at dusk, night and dawn side by side, and the night
  side from orbit. Not seen: a town on a cold or a desert world at night.

## From orbit, and the last models looked at

- **The blobs over the night side were lighthouse beams.** Measured by
  hiding each object in turn over the brightest blob: 98% of it was the
  beams, sized and lit for the coast seen from low over it, so from orbit
  each turning beam was a great soft patch over every harbour and the
  bloom made it bigger. They fade out with distance now (gone a fifth of a
  radius off); the night side reads as strings of town lights along the
  coasts and roads.
- **Herds never showed on land much above the sea.** Their fade measured
  from each beast's direction on the unit sphere rather than where it
  stands, so the ground's own height counted as distance; with the eye
  0.016 off the beasts gone, anything standing much above radius one was
  always too far. Measured from where the beast stands now; seen grazing.
- **The moss went on the sides too.** `weathered.ts` read up-ness from the
  models' smoothed normals, which lean upward towards a top edge, so a sea
  stack's sides took the lichen in blotches — camouflage print. Up-ness is
  the facet's own now, from its slope on screen (`dFdx`/`dFdy` of the view
  position, scaled before crossing and turned to face the eye — three's
  `vViewPosition` runs from the surface _to_ the eye, and the first build
  had it backwards and found no tops at all). The stack's mottle is softer
  and broader as well.
- Seen: the night side from orbit, a herd grazing, a sea stack, the ruin's
  moss after the change, and a bridge in a town on the coast. Ships were
  not looked at again (colour mottle only).

## The shore, and what floats on it

**Pale glassy shards stood over every low coast, and three wrong causes
were ruled out before the right one.** Wave fold-over was real (the trains'
steepness summed to 0.83, past a fold once shoaled — halved now) and fixing
it changed nothing about the shards; neither did a river-settle edit, a
below-ground discard, killing the waves, the ice, the inland flag or the
ripple bump. What found it was **colouring the water by its own facet
normal**: near-vertical faces of water along the shore.

**The cause is the ramp in `liftOf`.** Land rises to `LAND_CLEARANCE` over
a band of height either side of nought, so land with a height just over
nought is drawn _under_ `SEA_RADIUS`. The dry vertex next to the sea then
held its sheet at `ground − DRY` — below the sea — and the triangle from
the sea vertex ran down into the beach as a tilted pane. Now a dry vertex
whose ground lies under the water beside it holds the sheet **level** at
that water's height (`patch-data.ts`), and every dry vertex carries
`dry = 1`: the water fades clear towards one and is discarded among them
(`detail.ts`). The shore reads as turquoise shallows going over sand.
`patch-data.test.ts` → "holds the sheet level over land sunk below the sea
beside it" fails without the rule, on a real coast of seed 83tzj46.

**`inland` is settled from the wet neighbours too** (`terrain.ts`): every
dry vertex's sheet sits above sea level wherever its ground does, so read
raw it called the whole coast a lake and blended lake shading into every
shore triangle.

**Ships ride the swell (`swell.ts`).** The swell heaves about five times a
hull's height, so a ship at a fixed height sailed under a blue lid of sea.
The four Gerstner trains are one table: the water's shader is generated
from it (`SWELL_TRAINS_GLSL`) and `swellHeaveAt` lifts hulls and wakes by
the same heave, faded with distance as the shader fades it. It shoals and
stills by the depth under the hull as the shader does (`swellHeaveAt`'s
`depth`, one `floorRadiusAt` sounding a drawn ship a frame, the wake
taking the hull's), so a ship by a harbour rides the taller wave drawn
there; held by `swell.test.ts`. No ice or inland damping: the lanes are
open water. **Not seen on screen** — the test holds it, and a ship by a
pier was never in frame in this session.

## A comet blacked out the frame; cliffs, and the stacks off them

**One NaN pixel is a black screen, and a comet made one everywhere.** The
comet's tail took `pow(1.0 - along, …)`, and interpolated across a
triangle `along` runs a hair past 1 at the tip: pow of a negative is NaN.
The tail draws first (`renderOrder = -1`), and ordinary blending carries
NaN through everything drawn over it — NaN times nought is still NaN — so
any view with the tail across it came out pure black, with no error
anywhere. Found by reading the scene's half-float target back
(`readRenderTargetPixels`, decoded by hand): every pixel's alpha was NaN,
and hiding materials one at a time named the tail. **Any `pow`, `sqrt`,
`log` or `normalize` that can see a negative or a zero is a candidate
for the same blackout**; the cliff code below guards its `normalize` for
that reason.

**Cliffs are read per pixel (`detail.ts`, `cliff`).** A vertex's
steepness is averaged with the flat ground round it, so a gorge one grid
step wide read as a gentle bank at both ends and its wall was painted
grass — and the triplanar texture, projected along the radial direction
rather than the face, smeared it down the wall in green streaks. The
ground shader now takes each face's own slope from its screen
derivatives: past about 50° from level it is stone in the ground's rock
colour, textured along the face. Excusing a river's banks from the rock
rule (`patch-data.ts`) was the first suspect and changed nothing here.
Checked against islands from orbit with the rule switched off: their
pale patches were there before it.

**Sea stacks are stout and the colour of the cliff.** They were cylinders
0.3 over 0.62 at about one to four, in the highland colour darkened — on
a world with brown highlands, a row of near-black pilings off a pale
shore. They are 0.5 over 0.8, drawn `STOUT` (1.4×) wider than placed, in
the ground's rock weathered towards the shore's colour. The spray rings
the wider foot.

**Not changed, and looked at:** herds (stand on the grass, weathered,
none buried), bridges, and the towns' night glow from orbit and the top
of the glide range — sparks with a faint halo on the larger towns, not
the blooms an earlier note feared.

**Audited after the comet: two more could black out a frame.** GLSL's
`pow` is undefined for a negative base whatever the exponent, and two
Gaussians squared a signed offset with it: the aurora's light on the
ground (`detail.ts`, the band either side of 0.37 rad from the pole) and
the dark lane down the galaxy band (`scene.ts`). Both square by hand now.
`sea-light.ts` had been fixed for exactly this once before, which is why
this paragraph exists. **Square a signed value by multiplying, and clamp
any other `pow` base that interpolation or noise can push below nought.**
The other `pow`, `sqrt` and `log` sites were read and take bases that
cannot go negative (`max`, `abs`, `fract`, noise in 0–1, a guarded
discriminant).

**The milky river in the gorge under the coastal town's bridge is
whitewater, on purpose**: the river falls from the town to the sea, its
`rapids` read 1 throughout, and a waterfall is drawn solid white so it
reads from afar. Left as it is.

## The glide clears the trees

**The glide kept its distance from the ground alone, and at its lowest
flew through the pines.** Its floor is `canopyRadiusAt` now
(`patch-data.ts`, wired in `main.ts`): the ground plus `TREE_TOP` where
the patches would grow a wood, read from the same canopy and groves the
ground is painted from — so over open grass and the sea nothing changes.
`groundRadiusAt` stays the floor for everything that stands _on_ the
ground. It costs about what `groundRadiusAt` does (0.03 ms a call,
measured).

**And it looks to either side** (`groundAhead` in `glide.ts`, `ABREAST`):
skimming a coast it passed a shore pine broadside, close enough to fill
half the view, because only the line ahead was sampled.

**What actually filled the view was a stand-in's tree.** While finer
patches load, a coarse patch stands in close to the eye (`TERRAIN_STATS`
read 170 stand-ins, the nearest 0.0066 away), and its trees are each
drawn for 4^(6 − level) trees at a far patch's distance — a level-4 pine
0.0068 tall, 0.005 from the eye. The forest shader caps a tree's height
at 0.35 of its distance from the eye, never below the finest level's
tallest (`forest.ts`). Normal LOD never meets the cap: a level-5 tree is
capped only nearer than 0.012 and a level-4 one nearer than 0.019, far
inside where those levels are drawn. **The record mode makes this easy to
see and the real flight can hit it too**: stepping frames faster than the
workers build patches leaves stand-ins near the eye, which a slow device
does as well.

## The ground's photographs were read as linear, and the grass went flat

Reported as grassy slopes reading as featureless yellow-green up close
(the herd shot). Measured: the sunlit slope's luminance had a standard
deviation of 2 on a mean of 200, the whole thing sitting on the tone
map's shoulder.

- **The cause was colour space, not the texture's scale.** The colour
  maps were loaded as `NoColorSpace`, so the shader read sRGB bytes raw
  (grass averages 0.32) and divided them by the photo's _linear_ mean
  (0.09): every layer was levelled by the wrong number — grass 3.5× too
  bright, stone 2×, snow 0.7× — and the sunlit grass clipped to one tone.
  A note in `textures.ts` had reasoned that reading a photo as linear
  "only deepens its shadows"; it is the other way round. The colour maps
  are `SRGBColorSpace` now, decoded by the GPU on sampling, and the
  `PHOTO_MEANS` match. The baked tiles (linear around 0.5) and the normal
  maps stay linear. Checked by switching the texture off: the untextured
  slope sat at 123, textured and levelled it sits at 124.
- **Relief had been a constant since the first photograph arrived.** It
  read the texture's alpha, which the baked tile filled with height and a
  JPEG fills with 1. It is the levelled luminance now, for both.
- **The grain is pushed out 1.8× from the level** (`GRAIN` in detail.ts):
  at a glide's height the near scale sits about two mip levels down and
  the blades average towards one tone. Scaling the texture coarser (450
  or 800 repeats) did less than this and would show the repeat sooner.
- Seen after: the herd's hillside as turf, the beach and sea stacks, a
  frozen slope, and a volcano's flank on `h999999` by day (basalt as dark
  grained rock under the plume and the flows; aim at a volcano with
  `volcanoesOf` imported in the page, as the lava sea is most of the
  world), and the dunes of `aaangxg` with their ripples and grain (sand's
  own factor was near 1, so it moved least). Not seen: a phone.

## Every shader `pow` is audited by a test

`src/render/shader-pow.test.ts` reads every renderer's source through
`import.meta.glob` (raw), finds each GLSL `pow(` and takes its base. A
base that is one whole `max`, `abs`, `clamp` or `acos` call passes by
itself; any other must be listed in `REASONED` with the file, the exact
base and why it cannot go below nought, and a reason for a `pow` that is
gone fails too. A new `pow` fails the gate until someone has thought
about its base — which is the whole point, after the comet, the aurora
and the galaxy lane each blacked out the frame the same way and each was
found by eye. The first run caught one site the hand audit had missed
listing (the lightning's acos in `weather.ts`, safe as it happens).
`sqrt` and `log` are held the same way (`REASONED_SQRT`, `REASONED_LOG`;
a `log` is never guarded by its call, since `max(x, 0.0)` can be nought).
`normalize` is not: 183 sites, most of fixed or unit vectors.

## The rings' shadow, and the stall at the start of a dive

- **The planet's shadow on the rings was a cylinder with a hard edge**:
  two parallel straight lines across the rings, which read as the rings
  being clipped off (reported with a picture). It is a cone now
  (`heavens.ts`): the umbra narrows down its length and the penumbra
  widens, both exaggerated as the sun here is drawn big, and the rings in
  shadow are not black — the planet's lit face shines on the near bands
  (`shine`, falling off outwards). Seen on `9tcwfzj` from orbit at dusk
  as a soft, tapering band with the rings still visible inside it.
- **Switching `sun.castShadow` on at the start of a dive recompiled
  every program.** Measured by stepping a dive at real pace with
  `renderer.info.programs.length` read each frame: the frame the eye
  passed 0.2 radii took 766 ms and compiled 14 programs, since
  `castShadow` is part of every lit material's program key. The sun
  always casts now; from orbit the shadow pass is skipped
  (`shadowMap.autoUpdate = false`, `needsUpdate` only when low) and the
  shadow's `intensity` is nought. That frame is 46 ms after.
  **And the map must exist before anything samples it**: the first
  deploy of this never ran the pass on a page opened in orbit, every
  material sampled a map that was not there, and the whole day side came
  out in shadow — a flat teal disc with the night's town lights on it
  (reported with a picture within the hour). The pass runs once while
  `sun.shadow.map` is null. **An orbit screenshot after any shadow change
  is not optional**: the dive was measured and the orbit was not looked
  at.
- **What is left of the descent's stall is first use**: about eighteen
  programs over four frames two seconds into the dive (trees and their
  depth pass, the ground's depth pass, seven `weathered` variants, the
  three cloud shells going double-sided, birds, herds, rain), 0.65 s in
  all, the worst frame 323 ms. `renderer.compileAsync(scene, camera)` in
  orbit compiled 51 programs and spared none of them: the depth passes
  are not materials the scene holds, and the rest do not exist yet.
- **The warm-up** (`render/warm.ts`, `Terrain.warmers`, `forestWarmers`)
  fixes that, at 2.5, 6 and 10 s after a planet is shown. Why
  `compileAsync` had spared nothing: it compiles **for the renderer as it
  stands**, and called with no render target bound it made programs for
  the screen's colour space and tone mapping, while the frame, drawn into
  the post pipeline's target, needed its own — so the composer's
  `readBuffer` is bound first. The clouds and the sea, which flip `side`
  under the eye, are compiled both ways; the trees, their depth pass and
  the ground's depth pass come from throwaway meshes added for the call
  (the depth materials as plain materials — a render target's key has no
  tone mapping either way, so the program is the same one the shadow
  pass wants). After: the dive compiles one program and its worst frame
  is 49 ms; the warm-up is one frame of about 150 ms in orbit, with the
  planet at rest. Not measured: a phone.
- **Screen flashing, reported, was not reproduced.** Per-frame means over
  300 orbit frames and a 700-frame dive, then per-cell jump-and-return
  over a held glide (nothing) and orbit (single cells in the birth
  animation only). In a moving glide the per-cell detector fires on
  ordinary motion and says nothing. What does brighten the whole view on
  purpose: lightning near the eye lights the land 2.5× for a quarter
  second with no bolt drawn (`weather.ts`), and an eclipse dims the whole
  day. **Measuring with a frame readback every step starves the workers**
  — stand-ins climbed to 134 and `pending` sat at its cap of 24 until the
  readback stopped — the known trap, met again.

## The orbit flickered, and it was the town lights

Reported as the screen "sort of flickers" on the orbit screen, after a
first pass had found nothing. The first pass measured single-frame jumps
at 1000 × 640; this one measured **shimmer** — per cell of a 96 × 54
grid, the mean frame-to-frame change against the mean two-frame change,
hot where the first is the larger — at 1920 × 1080. Eight hot cells, all
on the night side where the towns are, and hiding every `Points`
material took them to nought.

- **A 1.3 px point twinkles.** From orbit `city-lights.ts` sized each
  light at its floor of 1.3 px, and as the planet turned a point that
  small snapped between covering one pixel and parts of two; the bloom
  made each snap a flash. The points are never under 2.6 px now, dimmed
  by the ratio of the areas so a town gives the same light. Three runs
  of 120 frames after: no hot cell.
- **Measure shimmer, not jumps, and at the reporter's size**: a jump
  detector asks for a change that comes back the next frame, and a
  twinkle that keeps changing never qualifies.
- Not checked: the night side close up at the new size (the lights are
  larger and dimmer there too, by the same rule).

## Lightning has a bolt

The flash lit the cloud from inside and the land for a quarter second
with nothing drawn, so from a glide under a storm the whole view
brightened and dimmed for no visible reason — the likeliest cause of the
"screen flashing" report that nothing else reproduced. `render/bolt.ts`
draws the channel: a jagged line from the cloud base to the ground
under the strike with two forks, additive, shown for as long as the
flash lasts (`boltSegments` is pure and tested: starts at the cloud,
ends at the foot, never wanders far, the same bolt for the same strike).

- **In the cloud layer's frame**, a child of it as the rain shafts are,
  since the strike is decided there (`Lightning.at`); the ground under
  it is read in the planet's frame through `intoRoom` and
  `inPlanetFrame` with the layer's `1.15×` turn.
- **Checking it took a low glide aimed at it.** The strike came within
  200 frames of a tour on `fa4ut4f`, but the eye was over the deck and
  the bolt below it; and the scene hides the bolt every tick when there
  is no flash, so forcing `visible` by hand does nothing — pin it with a
  getter. Seen: the bolt with a fork into the woods under the rain.
- **The browser pane came back 0 × 0** after a viewport reset, and the
  frame copy threw; set a size explicitly before recording.

## The orbit "flicker" is not in the pixels, and `?stats` says what is

A screen recording of the orbit (2544 × 1384, 30 fps, 143 frames) was
read frame by frame: the mean brightness falls smoothly as the planet
turns, with no pulse, and a per-cell shimmer measure over its 108
distinct frames found nothing. What it did show is **the app drawing
10–15 frames a second on that machine** — each app frame held for two
or three recorder frames — which judders, and judder gets reported as
flicker. In the hidden pane at the same size on the same GPU (an RTX
3060 Ti) a frame costs 14.6 ms with a full GPU sync, so the slowness is
not the scene's cost; something about that window or browser is, and
that needs a reading from inside it.

- **`?stats`** (any build) writes a readout under the build label every
  half second: a typical and a slow frame in ms from the governor's own
  window, the viewport and pixel ratio, draw calls, and what the browser
  calls the GPU (`gpuName`, through `WEBGL_debug_renderer_info`, empty
  where hidden). `scene.stats()` carries `frameMs`, `slowFrameMs` and
  `gpu` now; `lastFrames` keeps the governor's last full window so a
  reading is never of an empty one.
- **A hidden pane reads 0 ms and 0 calls**: it draws only for a
  screenshot, so the readout is only meaningful in a window that is
  shown.
- **The night side close up after the town-light change** is still
  unchecked.

## The orbit stutter: a governor that could not see dropped frames

With `?stats` the reporter's window read **17 ms typical, 17 ms slow**,
at 2560 × 1305 and pixel ratio 1 on an RTX 3060 Ti — a steady 60 Hz by
the numbers, and stuttering to the eye. Measured here at that size with
GPU timer queries (`EXT_disjoint_timer_query_webgl2`, the honest way;
a `readPixels` sync per frame is ±3 ms of noise and named five points
as a 3 ms cost) the GPU takes 11–12 ms a typical orbit frame and 16–20
in stretches as the planet turns, with the CPU at 3.5 ms. That is right
on a 60 Hz screen's line: a frame that misses one refresh in twenty
leaves the median at 17 and the picture hitching three times a second.

- **The governor judged by the median alone**, which a dropped frame
  never moves, and its floor was ratio 1, which a desktop at ratio 1
  already sits at. It steps down now when more than `DROPPED_SHARE`
  (3%) of a window's frames exceed `DROPPED_FRAME_MS` (26), and the
  ratios run to 0.75 (`quality.test.ts` holds both). At 0.75 a 2560-wide
  window is under two million pixels, which is about 7 ms here.
- **Not verified in the reporter's window**: the pane runs manual
  frames, where the governor is off by design. `?stats` shows the ratio,
  so the step to 0.75 and whether the stutter goes with it are a
  reading away.
- **No single object is the cost.** The water, ground, two cloud
  shells, the air and the sky are each a planet's worth of pixels with a
  heavy fragment shader, and the post stack is cheap by comparison
  (bloom under 1 ms). Thinning any one of them from orbit is a round of
  its own; the governor is the fix that does not depend on which.
- The recorder has `postPasses()` now, each pass with `enabled`, for
  measuring the post stack.

## Polish, round one: the trees

The agenda changed on 2026-10-08: the flicker and stutter settled, the
ask is now a premium, modern look — "make assets look nice, more
realistic, that wow factor" — over bug hunting. The trees first, as the
asset most in view from a glide, and a wood of dark five-sided cones was
the plainest PS1 tell in the app.

- **The model** (`forest.ts`): seven sides round the trunk, not five,
  and five tiers for a conifer (eleven rings; the broadleaf has eleven
  too, as the lathe must), 140 triangles a tree against 60. In the
  vertex shader each tier's rim or crown's lobe is pushed out or in by
  its own hash (`rag`), so no silhouette is a clean polygon, and the
  conifer's tiers droop at the rim.
- **The leaves are lit as leaves**: a wrap term carries the sun round
  into the shade, a translucency term shines it through from behind in
  warm yellow-green (`vTreeLeaf` says which vertices are leaf, from the
  model's vertex colour), and the sky's light favours a crown's top over
  its underside. A cone lit as a wall was a black side and a green side.
- **Cost**: the frame's triangles across every pass went from 6.9M to
  12.6M over a wood (the shadow pass draws the trees too). GPU timer
  queries read 21 ms after against 30 ms before at 1600 × 900, which
  says the measurement moves more with the pane's state than with the
  trees; the governor is the backstop.
- **A silent shader error again**: the leaf varying was declared in the
  vertex shader and not the fragment's, the program failed to link, and
  the woods drew as flat dark blobs on the ground — found by the
  console's `VALIDATE_STATUS` message, not by any thrown error.
- Seen: the woods close to under rain and at the ridge in morning light.
  Not seen: a broadleaf wood close up, autumn, a phone.

## Polish, round two: the clouds have relief

From orbit the deck was a painted sheet: a flat sphere lit by its own
sphere normal, so a heap of cloud had no lit side, no shaded side and no
edge. In `clouds.ts` now:

- **The normal is bent by the cover's relief** (`cloudHeight`: the cover
  through a smoothstep plus the billows), from its screen derivatives,
  with the bump-from-derivative arithmetic three uses for bump maps
  inlined at `normal_fragment_maps` — so each heap takes the sun on one
  side and shade on the other, and its edge turns away. `CLOUD_BUMP` is
  0.012: at 0.004 the relief was there and too faint to read from orbit.
  The base deck and the tops take it; the cirrus does not.
- **A silver lining**: light through the thin edges (`cloudEdge`, the
  cover's own fade), brighter against the sun.
- **Judge it side-lit.** With the sun behind the eye (`o,…,14.00`) the
  relief barely shows and the first look read as no change; at 17:30 the
  heaps stand up.
- Seen: `p43fuk9` from orbit at dusk, heaps with lit tops and shaded
  undersides. Not seen: the deck from a glide beneath it since the
  change, the tops shell edge-on, a phone.

## Polish, round three: houses that are houses

A box with a lid read as a toy. `houseGeometry` (towns.ts) now builds
walls, a roof whose slopes run out past the walls to eaves hung a little
below the wall tops (with undersides, so the overhang has a thickness
from below), gables at the wall planes, and a stone chimney through one
slope — marked for the shader by a third vertex colour. The pitch
scaling leaves the eaves alone (they sit below y = 1). In the shader:
windows by day as well as by night (dark glass in a pale frame, two rows
a face, the same `vHouseGlass` the night's lit panes use), a door on the
front, the roof in courses. Seen: the gorge town on `83tzj46` at 11:00.
Not seen: a cold-climate or flat-roofed town since the change, a phone.

## Polish, rounds four and five: a taller sea, a lava sea that moves

- **The swell is six trains and twice as tall** (`swell.ts`): a long
  ground swell (0.032 radii, 14 s) under everything, then shorter trains
  from more directions; four read as a regular pattern from a glide, six
  as a sea. The steepnesses sum to about 0.6 — 0.6 × 0.8 × 1.7 = 0.82,
  short of folding in the shallows; `swell.test.ts` holds the fold
  bound. The ships ride the same table, so they rose with it.
- **The lava sea heaves** (`withLavaDetail`, detail.ts): two slow long
  swells along the vertical in the vertex shader, faded with distance as
  the water's are. The crust's current is faster (0.006, cycle 0.1),
  surges run down the seams, and now and then a plate **boils open** —
  its skin thins to the glow by a noise keyed on the plate and time, and
  darkens again. Asked for as lava that flows "instead of just being a
  flat entity". Checked by frame difference over a second (75 per pixel
  over the lower half) and seen heaving at the horizon on `h999999`.
- Not seen: open sea from a low glide after the change, a phone.

## Polish, round six: AgX and a grade

- **Tone mapping is AgX** (`renderer.toneMapping`), not ACES: ACES burnt
  the whites (snow, cloud tops, a sunlit beach) and pushed warm colours
  orange. AgX on its own is neutral and flat — the first frame read as
  washed — so the grade pass (`GRADE_SHADER`, after the OutputPass, in
  display space) adds a gentle S-curve through mid-grey (0.35 of a
  smoothstep) and 1.15 saturation, and `EXPOSURE` is 1.3 (was 1.15):
  the richness ACES had, with soft highlights.
- **Ambient occlusion was looked at and not done.** three's GTAO and
  SSAO passes draw the scene again under an override normal material,
  and nothing here survives that: the trees, the houses and the ground
  are placed and shaped in their own vertex shaders, so an override
  draws them somewhere else. An AO term needs to be written per
  material (the trees' and houses' foot darkening is the start of one).
- Seen: the gorge town and orbit at dusk. Not seen: a sunset glide,
  snow at noon (the whites are where AgX differs most), a phone (no
  post pass there — the modest profile still tone-maps with AgX, without
  the grade).

## Polish, round seven: the water up close, and the grain

- **Ripples at three scales** (`withWaterDetail`, `normal_fragment_maps`):
  the finest stretched along one wind direction so they streak as
  wind-blown water does rather than pebbling, and only within 0.03 of
  the eye.
- **Sparkling glints**: near the eye the roughness drops towards 0.07
  with a fine noise mottled across it (`roughnessmap_fragment`), so the
  sun's highlight breaks into glitter rather than lying as one sheet;
  rough again under ice.
- **Light through the crests**: a wave between the eye and the sun
  glows green-turquoise along its top (`v_heave`, the eye-to-sun term to
  the fourth), which is what makes the sea read as a body of water and
  not a blue skin. **Not seen**: the glide starts nose-up and inland, and
  the one shot aimed at the sun showed sky; the bay at 17:00 with the sun
  to the side is what was looked at.
- **The film grain is gone** (2026-10-13), reported grainy a second time
  at 0.016: a fixed hash per pixel stands still over a moving picture.
  Before that it was halved (`grain` 0.016, was 0.035): reported
  as "a bit grainy sometimes" on a 2560-wide desktop, where the per-pixel
  film grain is finer than intended and reads as noise rather than
  texture.
- **Exposure is back to 1.15.** At 1.3 (round six) the beach and the
  houses at 08:00 blew out to white; the grade's S-curve is 0.22 now, not
  0.35, for the same reason. Judge an exposure change at a low sun over
  sand or snow, not at noon over woods.

## Polish, round eight: the sun has a disc, and the beams were the grain

There was no sun: a brightness in the haze and the beams it threw. The
sky shader (`atmosphere.ts`) now draws a disc about a degree across
(larger than life, as the moons are) in the light the air has left it
(`sunTint`, set each frame from scene.ts's `sunlightThrough`, so it is
white at noon and orange at the rim), with a tight glare round it, from
inside the air only.

- **It could not be seen at first**: the sky within ten degrees of a low
  sun was white for 240 pixels, so the disc had nothing to stand out
  from. Measured by a brightness profile across the sun's screen
  position. Capping the Mie forward peak changed nothing and trimming
  the dusk lobe little; **the beams pass was the wash** (profile 620–753
  with it, 497–748 without). It is held back within a few hundredths of
  the frame round the sun (`clear`), and its own disc and glare belong
  there.
- **The beams' jitter was the grain** reported earlier: a per-pixel hash
  along each ray read as noise across every sunlit haze. It is an
  ordered dither now (interleaved gradient noise on `gl_FragCoord`), and
  `BEAM_STRENGTH` is 3.2 (was 5.6) with the add weighted to the sun
  (`0.25 + 0.6 · near`): the first disc shot had a mustard blob of
  gathered light across the whole village.
- **To aim at the sun**: the bearing from the eye to the sun's horizontal
  component, with a positive tilt; the glide starts nose-up, so a
  `glideFrom` toward the sun showed sky. The shot link with the sun at
  NDC (−0.02, 0.88) is `g,-9.55,8.738,272,4.0,17.50,8`.
- Seen: golden hour toward the sun over the coastal town. Not seen: the
  disc at noon (small and white, behind the eye in most views), through
  a cloud (the sky draws over the clouds, so the disc will show through
  thin cloud and should not through a storm), a phone.

## Polish, round nine: lava and ice as surfaces, not paint

Reported: lava "still just one flat surface", and ice the same. Both
were painted on the sea sheet with no relief. Now:

- **One function each for the vertex and the fragment shader**, in
  `NOISE` (`iceRelief`, `lavaPlates`), so the heights the vertices are
  raised by and the heights the normals are bent by cannot disagree.
  `NOISE_VERTEX` is `NOISE` without `detailBump`: that one takes screen
  derivatives, which a vertex shader has not, and the vertex shader
  refused to compile with it in — found by the console, the lava having
  drawn as a flat dark sheet.
- **Lava**: plates stand `LAVA_PLATE_HEIGHT` (0.0005) proud of the melt,
  their rims sagging to the seams, ropes of crust wrinkling their tops;
  the fragment bends the normal by the same height and keeps the seam
  and plate id in globals for the emissive block. The crust is basalt
  (`vec3(0.022, …)`), dull (roughness 0.92 off the seams), and takes a
  quarter of the sky's orange fill and half the sun — **as a darkened
  orange under that light it still read as pink coral**, measured by the
  median pixel near the eye (214, 108, 70) against the darkest quarter
  (111, 52, 37). The seams are 0.07 of a cell wide (were 0.12), the
  hairline cracks 0.03 (were 0.1), the boils rarer; the median is crust
  now (125, 58, 41).
- **Ice**: floes stand `ICE_HEIGHT` (0.0004) over the leads, with a
  pressure ridge where floes meet, a dome and hummocks on each; painted
  snow-bright on top, old-ice blue at the rims, dark water in the leads,
  faded to an average from orbit where a pixel spans a lead.
- **To look at pack ice**, a shot link at 4‰ over open sea: a
  `glideFrom` starts at 0.038 up, where a floe a ship's height tall is
  nothing. Open sea on `9tcwfzj` was found by sampling `surfaceAt` on a
  ring round candidate points; (−40, −180) is one.
- Seen: both from a low glide. Not seen: either from orbit after the
  change, lava at night, a phone.

## Polish, round ten: moonlight

The night side had a flat floor of ambient (`NIGHT_LIGHT`) and the
towns' glow, and no moon on the ground. `render/moonlight.ts`:

- **Not a second three.js light.** Every custom material cuts the sun's
  direct light past the terminator (`groundDay`, `treeDay`, …), which
  would cut a second directional light with it. The moon is a uniform
  (`MOON_LIGHT`: direction in view space, strength) and a term each
  material adds at `#include <aomap_fragment>` — which follows
  `lights_fragment_end` in every three shader and which nothing here
  replaces, so it lands after the cuts. `withMoonlight(shader)` is called
  from `passThrough` (ground, water, lava), the trees, the houses and
  `weathered`; **a house is weathered and a town, and both ask**, so the
  call returns if the uniform is already there — declared twice, the
  program failed and every house drew black.
- **`moonlightOf` is pure and tested**: the brightest moon by lit
  fraction squared and size, out by day, and only once risen over the
  eye (the eye's own direction from the centre, since the moons sit in
  the room's frame).
- **Strength is far over a real moon's**, on purpose: at `MOON_STRENGTH`
  0.42 a moonlit hillside measured no brighter than a moonless one (the
  lower half of the frame at luma 0.5 of 255); at 1.6 a risen moon gives
  luma 22, which reads as moonlight. Measured by patching the uniform's
  `set`, since the scene writes it every frame and a plain assignment
  lasts one tick.
- **Most of the surface's colour is taken out under the moon** (0.7
  towards luminance): lit green, the hillside read as a dim day.
- **The pane's viewport collapsed to 0 × 0 twice during this round**,
  each time reading as a black frame; check `recorder.canvas.width`
  before believing a black capture.
- Seen: the herd hillside at 02:00 on `83tzj46` (the moon was on the
  horizon at 23:00 there), and the village at 23:00, where the town glow
  still rules. Not seen: moonlight on water or snow, two moons at once,
  a phone.

## Polish, round eleven: the ground close up

- **A third photograph scale** (`r`, 6000 repeats) within `detailClose`
  of the eye, for the four layers with normal maps: the near scale is
  four texels to a pixel from a low glide and its blades and pebbles
  average away; this one is about a texel a pixel there. Blended in at
  up to half as the eye nears, albedo, relief and tilt alike, scaled by
  the four layers' share of the total.
- **Creases are darker** (`detailCrease`): the ground's curvature from
  the screen derivatives of its smooth normal against its position —
  normals that converge as the position runs is a hollow — darkening
  the sky's light by up to 0.4 and the sun's by up to 0.16 within 0.25
  of the eye. **Not seen doing anything**: the hillside and the beach
  looked at are smooth; a gully or a rock face close up is where it
  should show, and nobody has looked.
- **The water's glassy floor is 0.11, not 0.07**: at 0.07 the midday sun
  lay on the shallows by the sea stacks as one white sheet. Changed
  after the last look, so unverified.
- Seen: the herd hillside (grain, standard deviation 5.9 at 1600 wide)
  and the beach by the stacks. Not seen: a cliff close up, snow close
  up, a phone.

## Polish, round twelve: the rings, again

Reported with two pictures of `ww2jeyw`: the far side of the ring cut
off along a straight horizontal line, and the planet seen through the
near side with its blue rim drawn over the ring.

- **The far plane stopped at the air's shell** (eye distance + 1 +
  `AIR_RADIUS`), and a ring reaching past that was cut along the plane —
  a straight line. It reaches to the rings' outer edge and the farthest
  moon now (`reach`, scaled by the birth scale). The moons had been
  past it too.
- **The rim over the ring** was the air shell (renderOrder 10) drawing
  after the ring (5): the ring writes no depth, so the shell's far side
  passed the test and blended over it. The ring is renderOrder 11.
  Measured by setting it to 20 live and seeing no change, which is what
  said the rest was the ring's own translucency.
- **The ring was a veil**: alpha was 0.85 of the band texture's value,
  about half overall, so the planet and its rim showed through the whole
  near side. Alpha is `min(1, solid × 2.2)` now — the main bands opaque,
  the thin ones still see-through — with the bands' own light and dark
  put back into the colour (`0.72 + 0.45 · solid`) and fine grooves
  across the width, since opaque and flat it read as a beige sheet.
- **The pane's `zoom` captures the live canvas, not the overlay image**:
  three zooms in this session showed a frame other than the one
  captured. To see a crop of a captured frame, draw the crop into the
  overlay and take a plain screenshot.
- Seen: `ww2jeyw` from 8° above the plane at 3.6 out. Not seen: from
  below the plane, from a glide under the rings, the rings' shadow on the
  ground since the alpha change (it reads the band texture, not the
  alpha, so it should be as before), a phone.

## The polish series, closed

Twelve rounds on 2026-10-08 after the flicker and stutter work: trees,
clouds, houses, swell, lava, AgX and the grade, water surface and grain,
the sun's disc and the beams, lava and ice relief, moonlight, the ground
close up, the rings. A final sweep of the hero shots (temperate, molten,
frozen with rings) found one regression and fixed it: **the lava plates'
seams, a pixel wide from orbit, sparkled as red static** — faded to the
sea's average glow by pixel span (`seamSeen`), as every other noise here
is. The README has a paragraph of what is in a world now.

Left unverified from the series, for whoever picks it up: the water's
crest glow with the sun ahead, the crease shading on a cliff close up,
the rings from below the plane and from a glide beneath them, moonlight
on water and snow, and everything on a phone (`docs/PHONE_CHECKLIST.md`).

## The chrome, restyled (2026-10-13)

- **Tokens at the top of `index.html`'s style** (`--glass`, `--blur`,
  `--ease`, `--display`, …): a new control takes them rather than its own
  numbers. No web font — the app is offline-first and precached, so the
  display face is a system stack (Segoe UI Variable, SF Pro).
- **The rail is one `<nav class="rail">`**, a flex column: a mode hides a
  button with `display: none` and the rest close up. There are no per-mode
  `top` offsets any more; do not add one back. Its tooltips are
  `data-tip`.
- **Sheets animate in only.** They hide by the `hidden` attribute, so a
  fade out would need each panel to wait for it.
- **`booting` on the body** holds the splash until the first world is
  shown, and a 15 s timer lifts it whatever happens. **`idle`**
  (`ui/idle.ts`, from the Clock) fades the chrome while flying or touring
  untouched; a `.click()` from a script fires no pointer event, so in
  record mode it goes idle at once — that is the harness, not a bug.
- Phone at 375: the flying dock (with "Land") is exactly gutter to gutter.
  A sixth dock button needs a different layout.
- **Sheets fade out too** (`ui/sheet.ts`): `hideSheet` plays `closing`
  for 220 ms before setting `hidden`; a panel's own `open` flag changes at
  once. Use `showSheet`/`hideSheet` for a new sheet, never `hidden` directly.
- **Sliders are drawn in CSS**; their lit track is `--fill`, which only
  `ui/sliders.ts` sets. Code that sets a range input's value must call
  `refreshSliders()` — a programmatic value fires no event.
- **From orbit, round two**: clouds are warped into fronts in
  `generation/clouds.ts` (not pinned; the ground is untouched), the air
  thins faster with height when seen from outside, and the terminator's
  warm band is in the ground and cloud shaders — the air's shader cannot
  paint on the disc, the planet's depth hides the shell's far side there.

## Performance round (2026-10-13)

**Measure with `recorder.bench(frames)` and `recorder.profile()`** (record
mode only): a fixed seed stepped at real pace, medians and p95 of script
ms, GPU ms (timer queries, collected when ready), calls and triangles,
and the frame split by part (`mark` in scene.ts's tick). **Read medians**:
the mean put the warm-up's 480 ms and collections into whichever part was
running, and named the flight as 8 ms when it is 0.3. Tour numbers vary
run to run with what streams in (24–32 ms script after, same build);
compare a change by the part it touched, not the frame's total.

- **The terrain group held ~10,400 objects, 1,555 shown**, and three's
  `updateMatrixWorld` walks hidden children, twice a frame: 8 ms each.
  `VisibleGroup` (patches/visible-group.ts) skips hidden children and
  marks them stale. Anything else that parks thousands of hidden objects
  in the graph has the same cost.
- **Only woods within `TREE_SHADOW_REACH` (0.04) cast**: the shadow box
  is 0.23 across, and its trees were 40% of a glide's triangles.
- **The page adopts its drainage map from a worker** (`adoptHydrology`,
  the `hydrology` job): building it on the page was a 909 ms frame on the
  first press of Fly.
- **Looked at and left**: the post passes (no CPU cost found; GPU per pass
  unmeasured), the orbit's layers (no single one above the run's own
  2–4 ms drift), six workers instead of three (finer ground, but 10 ms
  more script drawing it), byte-packed patch attributes (the upload is
  small, and packing the pattern could move trees), and the per-frame
  updates of the models on the ground (about 1 ms together).
- **A record-mode screenshot can show the splash long after the planet
  is up**: draw `canvas.toDataURL()` into an overlay `<img>` to see the
  frame.

### Round two

- **Patch arrivals are outside the frame the bench times** (they land in
  the worker's message handler). Measured separately they were 11 ms a
  frame of a tour, 83% the water sheet; `waterSheetOf`
  (patches/water-sheet.ts) runs in the worker now. Time a new per-arrival
  step the same way, with a probe round `nodeFor`, not with the bench.
- **The shadow map is drawn every other frame** (`SHADOW_EVERY`): it is
  sampled through the matrix it was drawn with, so a skipped frame is a
  frame stale, never misplaced. It was a third of a held glide's GPU time.
- **Trees past `TREE_DETAIL_REACH` (0.05) use a 60-triangle model**
  (`setTreeDetail`, forest.ts): trees were 84% of the phone profile's
  triangles.
- **Nothing that reads the drainage map runs on the page**: the map
  itself (`hydrology` job, every world), the tour's sights and the
  volcanoes (`sights` job). Anything new that reads it goes in a job.
- **Phone profile, after** (`?record&cores=4`, 375 × 812, tour): 0.94M
  triangles, 180 calls, GPU 9.5 ms median, script 10.8 ms median.
- **A world's programs are made before it is shown** (`precompile` in
  scene.ts, `compileAsync` on the coming terrain and clouds): its first
  frame compiled them all, 1.2 s on a temperate world, 2.9 s molten.
- **The water sheet's skirt follows its edge by index** (`edgeOrder`):
  string keys there made the sheet slow enough, once in the worker, to
  make the ground arrive measurably later.
- **The far tree model is visible at 3× magnification** — plain cones on
  a distant ridge where the near model has ragged tiers — and at native
  size differs in 1.4 pixels per thousand (`shot=g,-9.55,8.738,272,4.0,11.00,-8`).
  Raise `TREE_DETAIL_REACH` if it is ever noticed.
- **The stitch stays on the CPU, on purpose**: a moving glide eases ~146
  patches' edges a frame (1.2 ms, and as many small uploads), but the
  shader version needs four weights a patch on the GPU — a texture the
  ground's phone texture budget cannot spare, or a per-patch uniform that
  makes three upload every ground uniform on each of ~330 draws.
- **Batching the ground was prototyped and not adopted** — it is on the
  `batch-prototype` branch, behind `?batch`. It drew correctly and halved
  the draw calls, but saved only 0.7 ms of render script over a tour and
  cost ~30 ms more GPU, for reasons not found (see that commit). **The
  ground's vertex shader is at WebGL's sixteen attributes**: any new
  per-vertex attribute on the ground must replace one.
- **The towns arrive compiled, and so do a world's sky, air and
  heavens**: the towns' objects are built into a held group and added
  once `compileHeld` has made their programs; the heavens, air and sky
  (and the rain shafts) are built in `buildAround` before a world is
  shown, so `precompile` covers them. The ~400 ms towns frame is gone and
  the frame a world appears in compiles ~4 programs, ~40 ms.
  `recorder.stats().programs` counts programs: a jump marks a compile.
- **Left, intermittent**: a frame of 300–510 ms some seconds into the
  frozen `9tcwfzj`, in 2 of 5 runs. Switching the warm-up off removed it
  in the run tried; in the slow frames measured no WebGL call took over 1 ms
  (every method of the context wrapped), `onBeforeCompile` totalled 1 ms,
  and the heap never passed 75 MB — so it is JavaScript, not the driver or
  a compile, and not found. The frame `precompile` starts in costs
  105–1,000 ms on first load in the dev server.
- **A hidden pane left for long throttles its timers to seconds**; a run
  of `await sleep` steps then crawls and `javascript_tool` times out. A
  reload does not cure it; showing the pane does.

The demo return is an unboxed chevron with a 44px hit area, keyboard focus ring,
accessible project-specific label and a Back to portfolio tooltip. Hover adds a
subtle glow; no persistent Portfolio text competes with the scene.

## The natural world only (2026-11-26)

Asked to drop the houses, cities, blimps, ships and the rest of the built
world so TERRA showcases nature. `render/scenery.ts` holds one composition,
`SCENERY.built`, false, read where each part is wired; there is no control
for it, and the generation is untouched (settlements, harbours, ruins,
aircraft and caravans keep their forks and pinned values, so a link names
the same planet).

- **Not drawn, not asked for, not warmed**: the `lights` job (towns, roads,
  bridges, carts, harbours, ships, lighthouses, ruins and the city lights
  from orbit) is never requested (`scene.ts`), so none of it is built or
  ticks, and `DETAIL_CITY_LIGHT` stays nought — no settlement glow on the
  ground or the woods (`town-glow.ts`). No `Aircraft` is made.
- **No trace left on the ground**: `samplePatch` asks for no town cover, so
  the canopy is not cleared over a town's site and no fields are painted
  (`farm` is nought). The glide's floor (`canopyRadiusAt`) never counted
  the clearings, so it now matches the drawn wood there exactly.
- **No towns on the map**: `bakeMap(planet, width, includeTowns)` defaults to
  the old output; the worker asks for none and never places settlements.
- **Caravans go too**: their camels carry robed riders. The oases and palms
  stay; `Deserts` makes no camel mesh and no caravan cells.
- `scenery.test.ts` checks each of these through the real worker answer,
  patch and desert, and every one of its tests fails with `built: true`.
- Not seen on screen: the nature-only planet has not been looked at in
  a browser in this pass.

## Nothing roaming (2026-11-27)

Asked to take the animals out too, so the showcase is the generated world
itself. Until now the birds (land flocks and gulls), the herds and the fish
schools were made unconditionally in `scene.ts`, added to the scene, warmed
with it and updated every frame; only the camels had gone, with the built
world.

- `SCENERY` gains `wildlife: false` — the same fixed composition, no
  control. `composeWildlife` (`render/wildlife.ts`) is the one place the
  three are made; with wildlife off it makes nothing, so there are no
  instance buffers, no programs for `warmPrograms` and nothing in `tick`.
- Kept: woods, palms, coastal rock, kelp, reefs, marine snow, rain, snow,
  lightning and the rest of the weather. `birds.ts`, `herds.ts`, `fish.ts`
  in `generation/` and `render/` stay, with their forks and pinned values.
- README and the phone checklist no longer promise herds, flocks or fish;
  the herd viewpoint now asks for an empty hillside.
- `scenery.test.ts` goes through the real adapter both ways. Not seen on
  screen in this pass.

## Integrating the palms and stacks; oases off the cliffs (2026-11-27)

Grok's sculpted palm and bedded stack (`palm-model.ts`, `stack-model.ts`,
e253e3e) taken in whole, with three corrections found in integration.

- **The stack was wound inside out**: 475 of 483 normals pointed in and its
  crown faced down. The rock material draws front faces only, so a stack
  would have shown the inside of its far wall. `tri` now winds
  counter-clockwise from outside; `stack-model.test.ts` checks the signed
  volume, the walls' normals and that the stacks' real material is
  one-sided — it fails on the old order.
- **Closed underneath**: the old cylinder had a base and the new mesh did
  not. Stacks bury their foot in the sea bed, but the arch lays the same
  mesh across its feet with that open face down, so the sky would have
  shown through the span from below. Seven triangles: 168 in all, under the budget of 280.
  The arch's bounds are otherwise as before (feet 0.0008 apart, lintel
  about ±0.0013), so its ends still run into the legs.
- **Oases on cliffs**: native acceptance at
  `aaangxg&shot=g,-38.174,126.462,90,4.0,13.00,-11` saw an oasis (cell 116)
  with its green bank standing up a cliff face and its pool hanging off it.
  Generation places an oasis in any desert cell; on that world half lie on
  ground steeper than 0.79 under their pool, and this one measured 2 under
  the pool and 1.16 across the bank. `oasisGround` (`deserts.ts`) measures
  `groundRadiusAt` at 24 points under the pool and the bank's 64; one
  steeper than `POOL_TILT` 0.2 under the pool or `BANK_SLOPE` 0.3 across the
  bank is not found by `NearCells`, so it takes no slot and nothing of it
  is built. About one in twelve of `aaangxg`'s oases are kept. `oasisIn`
  and the ground are untouched. `deserts.test.ts` draws `Deserts` over the
  real terrain: nothing within the cliff oasis's bank, and the flat one
  (cell 11190, 16.530, 83.402) drawn with its pool at its middle and every
  palm's foot just into the sand. It fails without the check.
- For native acceptance: `?seed=aaangxg&shot=g,16.530,82.982,90,4.0,13.00,-11`
  looks east at the flat oasis from the same distance as the failed view.
  Not looked at on screen in this pass.

## Keep inland shore extensions under the ground (2026-11-27)

The floating-lake report exposed two render composition errors. In a real
83tzj46 patch (face 0, level 6, x 60, y 29, 16 segments), a dry bank held
its neighbour's lake level 0.000958 planet radii above its own ground. The
coastal-clearance exception had been applied to inland water too.
`patches/shore-level.ts` now keeps inland dry extensions below the drawn
ground. Only a neighbouring sea covers the sea-level clearance ramp;
that sea is tracked separately from the highest spill, preserving a beach
even where a higher river mouth is also adjacent. Actual wet lake levels,
generation, seed pins and flight terrain are unchanged.

The water mesh also lacked the live `stitch` attribute already read by
its morph shader. `terrain.ts` now shares the ground's attribute with
water, including quarter meshes: dry water follows the same edge shape
when meeting coarser terrain. No new ground attribute or shader code.

Regression evidence: the real downhill-bank test fails before the fix;
shore-level cases cover inland, mixed river/sea mouths and ordinary
coasts; the Terrain composition test checks live sharing across whole
and quarter meshes. Native Chrome reviewed the lake at
`?seed=83tzj46&shot=g,-3.1954,129.1,90,4,13,-11`, then a short flight out
of it. The lake remained visible with joined banks, and the Console had
no shader errors. This is not acceptance of the reporter's exact lake
(no link supplied), all LOD transitions, every river geometry, or phone
performance. Angular whitewater and the previously documented cliff
speckling remain outside this narrow fix.

## Creek flow and slope lighting (2026-11-27)

The creek at `?seed=83tzj46&shot=g,-3.1954,129.1,58,4,13,-11`
read as a white strip laid on the bank. `water-detail.ts` now uses the
existing downhill current to carry stream ripples as well as foam.
Still pools have softer ripples; fast reaches keep visible water between
broken foam patches, fading foam at the bank. Stream body colour is a
restrained green, with less sky wash and clearcoat. Ocean and ice terms
keep their existing masks.

The two flow phases sample the same noise field with fixed offsets and a
smooth blend. Previously changing noise seeds at a cycle boundary popped
the visible phase. Blend contrast is normalised to reduce cyclic foam
pulsing, and filtering reads the actual flow-coordinate pixel footprint,
including direction changes at bends. Stream roughness is applied before
the distant roughness floor. Ice derivatives are computed outside its
conditional branch. Grok reviewed the phase/asset approach; Claude
reviewed GLSL scope and identified filtering and roughness issues before
these corrections. Neither reviewer performed browser acceptance.

`patches/water-sheet.ts` derives smooth inland normals from adjacent wet
levels, extrapolating the local level over dry neighbours instead of
following the hidden sheet below the bank. The vertex shader preserves
these inland normals; it previously replaced them with radial ocean
normals. The numerical tests check an inclined plane and independence
from a dry neighbour's artificial hidden level. Water positions, terrain,
seed pins, resource composition and collision surfaces are unchanged.

Native Chrome reviewed the creek and its adjacent lake at the above shot,
and frozen water at `?seed=9tcwfzj&shot=g,45,-180,90,8,13,-10`.
The creek remained visible with less broad white coverage and slope
lighting. The native Console showed no shader errors. The final creek
view was restored. These observations do not measure temporal variance
or phone cost. The river channel and its bank remain angular; local
water/terrain panes and the earlier cliff-speckling report are not claimed
solved by this material change. This is an animated shader over generated
hydrology, not a full fluid simulation.

Blender is suitable for future reusable shoreline meshes or baked tileable
normal/foam maps. A fluid bake for each generated seed would not scale;
course, depth, current and placement stay procedural. No Blender asset,
new dependency, texture download or external paid service was added here.

## Follow river coordinates instead of moving highlights (2026-11-27)

The previous creek material was rejected in motion: static-looking water with
white lighting passing over it. This replaces its two-phase noise advection.
Claude implemented `patches/river-travel.ts` and its initial numerical tests.
The render worker caches receiver-chain distances per Hydrology, without
mutating generation, and samples distance to the outlet along the nearest
active river segment. The parent integration added signed cross-channel
coordinates. A foam parcel's longitudinal progress and lateral coordinate
now both follow that river frame, rather than illuminating fixed world noise.
Tests prove downstream decline, matching travel at a tributary join, signed
cross-channel position, deterministic caching, finite malformed input and
positive downstream decline on generated rivers.

`patch-data.ts` samples these values worker-side, extends them across hidden
banks and computes parent interpolants with the ground's diagonal rule.
`water-sheet.ts`, `work.ts` and `terrain.ts` carry the four floats as one water
attribute: distance fine/parent and lateral position fine/parent. It is
transferred, including skirts, and shared by quarter meshes. Water uses 14
attribute slots; ground stays at 16. Numerical tests check the transfer,
parent interpolation and nonzero bank extension, which prevents motion from
being filtered away in a single-vertex-wide creek.

`water-detail.ts` moves foam parcels with `distance * 450 + time * 0.65`:
the constant-phase surface moves towards decreasing distance, downstream.
Parcel opacity is zero at identity changes. Detail noise is expressed in
parcel-progress and cross-channel coordinates, with pixel-footprint filtering.
A small radial surface ripple follows the same phase, capped at 12% of local
depth and 0.000025 planet radii, fading at dry banks and distance. Terrain and
flight collision surfaces do not move. Stream specular, clearcoat and normal
highlight strength are reduced so light bands do not carry the whole effect.

Grok's bounded design review highlighted nearest-segment and LOD discontinuity
risks; the parent-field and bank tests cover data composition, not all visual
seams. Its claim that the selected phase required distance to increase towards
the outlet was not adopted: solving d*450+t*.65=constant gives decreasing d,
which is the direction tested by the helper. Meanders are still sampled from
the nearby straight receiver segment, not a continuous fluid solver. Cross-
channel frames can change at junctions or switches between unrelated rivers.
Existing angular banks and local water/terrain panes remain unresolved.

## Creek flow around exposed ground (2026-11-27)

The moving material still crossed rock islands. A straight drainage-line
coordinate cannot react to the ground. `patches/channel-flow.ts`, implemented
by Claude and extended during integration, now solves a bounded steady local
flow. Dry nodes are walls: no velocity component may point into a dry neighbour.
Wet-boundary outlet distance drives 100 potential-relaxation sweeps, weighted
by water depth; downstream velocity and upwind travel time then distinguish a
fast shallow riffle, slower pool and slack pocket. Lateral material coordinates
are carried from upstream, and a lee-side wake signal fades downstream.

`patches/river-obstacles.ts` samples the very same carved floor/water calculation
as the terrain (`wetHeightAt` in patch-data.ts), on fixed level-7 world tiles:
64 segments with six halo nodes on each side, 77 squared samples. It caches at
most 24 tiles per planet/worker, and is used only from terrain level 6 onwards;
orbit patches cannot resolve the obstacles and must not solve fine tiles all
over the world. There is no drainage or solver work on the page. Exact dry query
points return zero current, interpolation reads only wet nodes, and the result
is projected tangent to the planet. Transport-coordinate corrections ease to
the raw coordinate at each world-tile boundary to remove an accumulated time
offset; physical current still honours the walls.

The shader clips non-positive inland depth and takes wake-driven foam/curl from
the solver. Still river pockets retain their river body colour instead of
switching to the sea's blue when their velocity falls. The surface and terrain
positions, seeds and collision rules are unchanged except for the existing
bounded material ripple. A first native compile exceeded the GPU attribute
limit and hid the water. Wake was then packed into the existing `rapids` vec4
(x rapids, y fine wake, z parent wake, w channel coverage), rather than adding an attribute. Buffer
transfer, skirt copies, parent values and quarter-mesh packing are tested.
Counting only BufferGeometry attributes missed the driver's extra shader inputs;
the actual browser compile is required.

Tests cover island splitting, zero wall-normal velocity, front stagnation and
faster sides, downstream wakes, a dead-end bay, a sealed pool, depth-dependent
riffles/pools, finite malformed input, repeatability and unchanged inputs. The
world adapter checks actual sampled-rock blocking, tangent velocities, bounded
cached sampling, query-order independence and phase continuity at a tile inlet.
Grok reviewed residual seam/convergence/cost risks; it did not perform native
acceptance. External receipts hold the final native checks and cost probe.

This is a steady depth-weighted potential approximation, not time-dependent
shallow-water or Navier-Stokes simulation. The wake signal is not a solved vortex;
there is no changing volume, backwater level or splash spray. Narrow passages
below the fixed sampling grid, tile/LOD/face boundaries and disagreement between
analytic terrain and a coarse rendered triangle remain limits. Coarse stand-ins
can temporarily use the original drainage flow while fine patches arrive.
Existing angular banks, local water/terrain panes and cliff speckling remain
separate defects. No game work, new assets/dependencies or publication.

## Quieter ground photographs (2026-11-27)

Foreground soil and stone combined amplified photo contrast, fine luminance
bump and normal-map detail. Ground photographs now receive explicit texture
gradients captured before material/triplanar branches. Contrast gain is lower,
the near colour yields to the broad photo as it minifies, and the finest band
is gated by its own footprint. Relief comes from a separately filtered broad
photo rather than the fine grain; normal-map shares fade in instead of stepping
on. Crease darkening is shallower and reduced on cliffs.

Generation, geometry, biome weights, seeds and collision are unchanged. No new
samplers, vertex attributes, assets, dependencies or global blur were added.
Native desktop ground, snow and volcanic checks are described in TESTING.
The footprint calibration is approximate; phone cost, other resolutions and
sustained-flight stability have not been measured. Water panes and terrain
holes remain open. Claude implemented the owned shader change, Grok reviewed
the baseline and frozen patch, and Codex integrated and checked the renderer.

## Rain that falls through the scene (2026-11-27)

The old local shower was hard one-pixel lines whose fall formula moved upward
and teleported at its wrap. Rain now uses a bounded scene-space lattice of
3200 soft tapered ribbons, with varied widths, lengths, brightness and density
ranks. Drops fall downward with a latitude-dependent wind slant, fade over
their life and volume boundaries, and fade before the camera's near plane.
Two interleaved volume sizes cross-fade without moving the lattice in view.
Snow retains its flakes and seeds, with the same fall-sign correction.

Codex integration corrected the ribbon winding and made clipping decisions
constant across all four corners, preventing faint tails from stretching
across the screen. Near-plane volume size no longer changes world fall speed
or drop dimensions; near-lens streak length is bounded by an approximate
32-pixel scale. Sampled cloud strength eases over elapsed time rather than
switching the whole shower immediately. Native comparison and limits are in
TESTING. No world-generation, terrain, assets, dependencies or controls changed.

## Keep link sharing in the page (2026-11-27)

Windows' native Share picker stalled above the fullscreen browser while
loading share targets, preventing normal interaction. The link Share action
now copies the exact URL and confirms it with the existing toast; if clipboard
access fails, it points to the address bar. It never launches the system picker.
Regression tests cover available native Share, denied clipboard and missing
clipboard. Picture, clip and postcard file-sharing behavior is unchanged.

## Coherent slow lava transport (2026-11-27)

The molten surface looked like a conveyor belt: crust moved at a constant
0.006 radii/s, seam texture moved four times faster, a sawtooth surge repeated
every four seconds, and orbital rivers slid along a different world axis.
`lava-flow.ts` replaces these with an uneven tangent current, fixed hot lanes
along stream levels and crust/rafts/folds carried through them. Nominal speed
is 0.00012 radii/s, capped at 0.0005. Renewal is staggered across the surface;
one shared heat/crust field drives the dark basalt and red/orange/yellow melt.
The global sine heave and independent scrolling layers are removed.

Claude implemented and verified the owned sea field; Grok independently
reviewed the baseline and frozen implementation. Codex connected land-channel
heat to the same field, bound vertex filtering to the actual terrain quality,
and applied the shoreline depth fade to the bump as well as the lift. Existing
sheet attributes are reused. Generation, seed worlds, terrain topology, water,
ice, rain and controls remain intact; no assets, dependencies or samplers were
added. TESTING distinguishes the numeric gate from native GPU acceptance and
documents local pattern renewal and the absence of a fluid/cooling-history solve.

### Lava heat calibration after native close review

The first integrated hot lanes rendered too evenly bright at the close postcard
view. Heat now follows the transported rope and fold fields, and cooled crust
retains the same carried grain in its diffuse response. The CPU mirror and GLSL
share the coefficients. A focused regression checks variation inside a hot lane
and bounds its peak; motion and temporal continuity assertions remain unchanged.
A proposed cell-edge warp was rejected because the existing carried-pattern
correlation test regressed. Crust boundaries consequently remain stylized and
polygonal. Native Chrome showed changing orange bands on `wmfc5fy` and a rendered
shore on `h999999`; this is a procedural material, not a fluid simulation.

### Organic lava and one-way material transport

The previous field's half-cycle triangle blend cancelled the weighted sample
age for a locally linear pattern. Fine nonlinear cracks could pass the short
height-correlation test while coarse crust remained nearly stationary or
rewound over longer intervals. The replacement uses a one-way cruise with a
shorter, spatially staggered renewal handoff; longer cruise regressions must
check the crust itself as well as height. Static hot lanes describe where
flow runs, not the motion of the skin moving through them.

Warped, rotated noise replaces the large Voronoi plates. Cooling islands,
torn cracks and ropy folds share that field, with pixel and mesh filters kept
separate. The material adapter caps emissive gain locally, retains rough
basalt shading, and carries a fine cooling film through the same current and
read-point helper. Its normal relief is small and shore-faded; it adds no
geometry. Stream stretch is bounded by the film's filtering scale. Near-pool
occlusion fades out before orbit to avoid drawing artificial contour bands.

The shore adapter now mixes fine and coarse sheet depth with the terrain's
morph, using that value for both vertex lift and fragment bump. Terrain,
seed generation, other worlds' materials and the shared post grade are
unchanged. This is still prescribed material flow and local renewal, without
a mass/heat solver, cooling history or accumulated new rock.

### On foot: survival, powers and a server (2026-11-28)

Asked for explicitly after a full questionnaire: from flying, drop into a
light survival game on the exact planet, with a real bounded backend and
browser-only saves. This supersedes the earlier "the planet and the glide"
rule for this one entry point; orbit, glide and tour are unchanged.

Decisions: the server is stateless and authoritative over a world the browser
holds, so there is no account or database, and a reload cannot duplicate
anything (the save is the last answer). Collision reads the drawn patches'
own triangles rather than `groundRadiusAt`, because the two differ by river
carving and coarse-mesh offsets. Dug ground cannot be a heightfield (tunnels),
so it is a sampled field in 8 m chunks drawn by marching tetrahedra, with the
drawn ground cut away inside carved boxes by a uniform array: the ground's
vertex shader has no attribute to spare. Felling sets a drawn tree's instance
size to nought, by an id taken from its place.

Found while building: an API client that captured the world at click time let
two queued requests spend the same log twice; requests now read the world when
sent and adopt answers in order. Take-off first jumped the eye 23 m to the
glide's clearance; the survivor now climbs to 42 m and the glide starts at
that height.

Limits: a camp is 160 m across, four per world; at most 24 chunks carved per
camp; creatures move on the server in x and z only and are placed on the
drawn ground by the page; inland rivers and lakes are wadeable beds (only the
sea floats a body, and a molten sea is crust); the carved mesh does not wear
the ground's photographs; nothing here has been looked at on screen by this
work.
