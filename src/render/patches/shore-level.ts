import { SEA_RADIUS } from '../water'

/** A hidden extension of the water sheet beyond the wet vertices. */
const DRY = 0.0004

export function dryWaterLevel(ground: number, spill: number, besideSea: boolean): number {
  // Only the sea covers the coastal clearance ramp. Keep that separate
  // from spill: a nearby river mouth may carry a higher water level.
  if (besideSea && ground < SEA_RADIUS) return SEA_RADIUS
  // A lower dry slope can lie outside a lake's basin. Extending the lake
  // level onto it left a floating pane, and disabled its dry geomorph.
  return spill > 0 ? Math.min(spill, ground - DRY) : ground - DRY
}
