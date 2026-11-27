/**
 * What the showcase draws: the natural world.
 *
 * TERRA is shown as land, water, weather, woods, rock and the plants of
 * the sea. The built world — towns and their roads, bridges and carts,
 * harbours, ships and lighthouses, ruins, balloons and airships, caravans
 * with their riders, and the lights, glow and fields of settlements — is
 * not drawn, not asked of a worker and not warmed. Nor is anything that
 * roams: the herds, the flocks of birds and the schools of fish
 * (wildlife.ts), so what moves is the weather, the water and the light,
 * and the eye is on the ground the generator made. The generation that
 * places either is untouched (settlements.ts, herds.ts, birds.ts, fish.ts
 * and the rest keep their forks and pinned values), so a link still names
 * the same planet; the renderer simply does not compose it.
 *
 * One composition, read where each part is wired (scene.ts, deserts.ts,
 * patch-data.ts, work.ts, wildlife.ts), rather than a dial: there is no
 * control for it.
 */
export interface Scenery {
  /** Whether anything made by hand is drawn, along with its traces on the ground and the map. */
  readonly built: boolean
  /** Whether the animals that roam are drawn: herds, flocks and schools. Kelp, reefs and woods are plants, and stay. */
  readonly wildlife: boolean
}

export const SCENERY: Scenery = { built: false, wildlife: false }
