# Camp visuals

The camp is drawn by `CampView` in `src/render/survival/camp-view.ts`. The
meshes are built in `src/render/survival/camp-build.ts`. The page calls
`place`, `show`, `showGhost`, `showFires`, `animate` and `dispose`, and does
not have to change for a new model.

## What stays true

A built piece is still the box in `PIECE_SPECS`. Its `at` is the middle of
the base. Joists, boards, pegs, braces, stone courses, thatch layers, the
bed and the campfire ring all sit inside that box, on the ground. They do
not add a collider. Ice stays a clear block of the same size. A piece under
half health swaps its wood, plank, thatch and end grain for the charred
material. A burning piece keeps that and adds small flames inside the box.

A creature is drawn inside its `CREATURES` radius in the ground plane, with
its feet at y = 0. The server still hits that radius; the silhouette does
not claim a wider body. Skitter is low, six-legged, with antennae. Grazer is
a heavy body with a neck, head, back plates and a tail. Stalker is long and
low, with a narrow head and a tail. `animate` walks them to the server
position. A fourth `animate` argument, `reduced` (default false), turns off
the cosmetic flame spin, flame pulse, bag bob, and creature idle. Legs still
swing from the pace of the server displacement. There is no clock and no
random number in the mesh.

Bushes are stems and leaf clumps. Berries are omitted while the bush is in
the picked regrowth window, as before. Boulders and pebbles are faceted.
Drops are short logs, stones, haunches, fibre twists, berries or a hafted
tool, in a stack of at most three. A death bag is a tied sack. Its slow
pulse uses a stored scale, so it does not grow over time.

Fire on the ground is a few layered tongues, not one cone. Their scale is
set from the stored base each frame.

## Feedback

`view.feedback()` returns how many pieces, loose objects, creatures and
ground fires are in the groups. It changes nothing. Callers can ignore it.

## Cost

Stable pieces are not rebuilt while their kind, place, yaw, burn and health
band stay the same. A new seed or site id clears the camp groups and those
caches; a child the page added on `root` is left in place. Creature ids that
come back as another kind are rebuilt. Loose drops and bags are keyed with
the place. A bush is keyed by whether it is inside the 900-second bare
window, so fruit returns when that window ends. A ground fire keeps its
meshes while its id, place and radius stay; fuel only changes the stored
flame height. A rebuilt piece disposes only the geometries marked owned.
Shared rock, flame, log and sack geometries are disposed in `dispose` with
the materials. Dug ground keeps its own geometry, disposed when the chunk
goes. No new light is added.
