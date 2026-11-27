/**
 * What the showcase draws: the natural world.
 *
 * TERRA is shown as land, water, weather, woods, rock and wild life. The
 * built world — towns and their roads, bridges and carts, harbours, ships
 * and lighthouses, ruins, balloons and airships, caravans with their
 * riders, and the lights, glow and fields of settlements — is not drawn,
 * not asked of a worker and not warmed. The generation that places it is
 * untouched (settlements.ts and the rest keep their forks and pinned
 * values), so a link still names the same planet; the renderer simply
 * does not compose it.
 *
 * One composition, read where each part is wired (scene.ts, deserts.ts,
 * patch-data.ts, work.ts), rather than a dial: there is no control for it.
 */
export interface Scenery {
  /** Whether anything made by hand is drawn, along with its traces on the ground and the map. */
  readonly built: boolean
}

export const SCENERY: Scenery = { built: false }
