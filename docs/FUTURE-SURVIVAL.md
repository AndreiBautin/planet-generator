# Survival, later

On-foot survival is not in the explorer. Nothing in the current UI starts
it. This note is only how to find the last complete tree and how its saves
were stored.

## Archive

- Branch: `preserve/terra-survival-20261128`
- Commit: `1ee4bc92fc138ef990009018f5993e71a9921b52`
- Bundle: `control/terra-survival-preserved-20261128.bundle` (outside this
  app repo; a complete git bundle of that tree)

Check out that commit to resume the camp, the page that walks, and the
rules under `src/game/`. Do not copy that UI back into the explorer as a
partial screen.

## Saves

Saves from that tree are local to the browser that wrote them. They were
not uploaded to a hosted game backend.

- Storage: `localStorage`
- Prefix: `planet-generator.terra.v1.`
- Key after the prefix: the seed when the dials are the defaults, otherwise
  `seed.dials` (`placeKey` in `src/ui/survival-store.ts` on that commit)
- Value: JSON for one world. `parseWorld` accepts it or refuses it whole.
  An unreadable entry is left untouched. A new visit must not overwrite it.

Those keys are not the explorer's atlas. Leave them in place.

## What that tree was

A seed still generated the planet in the browser. The camp was a separate
local world: pieces, pack, fires, and time, decided by a same-origin worker
that stored nothing. The page adopted answers and wrote the JSON above.
Visual polish of the planet through `b03f9206942dad41a5071f3e6007ebfc5ec8ee91`
stays in the explorer. The camp models and the walk do not.
