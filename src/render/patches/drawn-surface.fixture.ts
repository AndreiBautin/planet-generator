import { frameAt, toPlanet, unit3, type V3 } from '@/game/frame'
import { patchAt } from '@/generation/cube'
import { hydrologyOf } from '@/generation/hydrology'
import { createPlanet, DEFAULT_DIALS } from '@/generation/planet'
import type { Seed } from '@/generation/seed'

import { samplePatch, type PatchData } from './patch-data'

/**
 * The drawn ground and water at real places, from the patches the build
 * worker makes (samplePatch) at the finest level a survivor stands on.
 * The forest shot on 83tzj46 drops onto a creek carved into the forest
 * floor; the lake is on the same world.
 */
const planet = createPlanet('83tzj46' as Seed, DEFAULT_DIALS)
hydrologyOf(planet)
export const SEGMENTS = 32
const LEVEL = 9

/** lat/lon the same way the postcard link reads them (ui/postcard.ts directionOf). */
const directionOf = (lat: number, lon: number): V3 => {
  const a = (lat * Math.PI) / 180
  const o = (lon * Math.PI) / 180
  return [Math.cos(a) * Math.sin(o), Math.sin(a), Math.cos(a) * Math.cos(o)]
}
const SHOT = directionOf(-9.55, 8.738)
const shotFrame = frameAt(SHOT)
/** Where a drop from the shot comes to rest: in the creek's channel (ground review). */
export const CREEK: V3 = unit3(toPlanet(shotFrame, [-2.3, 0, 3.6]))
export const BANK: V3 = unit3(toPlanet(shotFrame, [30, 0, -30]))
/** A vertex well inside a lake the worker draws, 3 m deep (found by searching real patches). */
export const LAKE: V3 = unit3([-0.5218286648719964, -0.4562416887792821, 0.7207900983904665])
/** Where the drainage map holds a lake value but the patch draws none: no water must be read. */
export const UNDRAWN_LAKE: V3 = directionOf(-27.5, -35.5)

const patches = new Map<string, PatchData>()
export function patchFor(direction: V3): { patch: PatchData; key: ReturnType<typeof patchAt> } {
  const key = patchAt(direction, LEVEL)
  const name = `${String(key.face)}/${String(key.x)}/${String(key.y)}`
  let patch = patches.get(name)
  if (patch === undefined) {
    patch = samplePatch(planet, key, SEGMENTS)
    patches.set(name, patch)
  }
  return { patch, key }
}
