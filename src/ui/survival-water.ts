import { columnHeight, type Frame } from '@/game/frame'
import type { DrawnWater } from '@/render/patches/drawn-surface'
import { SEA_RADIUS } from '@/render/water'

/**
 * The water a survivor's column stands in, as the frame's height: the drawn
 * sheet over that column (Terrain.drawnWater), the sea, a lake or a river.
 *
 * - drawn water: its surface, measured along the column as the ground is;
 * - a drawn patch with no water there: none;
 * - no patch drawn yet: the sea's level, as before inland water was read,
 *   so a body over the open sea still floats while its patch arrives.
 *
 * A molten world's sea is crust to stand on (survival.ts field), never
 * water to float in, so it has none here.
 */
export function waterColumn(
  frame: Frame,
  x: number,
  z: number,
  water: (direction: readonly [number, number, number]) => DrawnWater | undefined,
  molten: boolean,
): { readonly level: number; readonly inland: boolean } | undefined {
  if (molten) return undefined
  let inland = false
  const level = columnHeight(frame, x, z, (direction) => {
    const drawn = water(direction)
    if (drawn === undefined) {
      inland = false
      return SEA_RADIUS
    }
    if (drawn.kind === 'dry') return undefined
    inland = drawn.inland
    return drawn.radius
  })
  return level === undefined ? undefined : { level, inland }
}
