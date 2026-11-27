import { cellOf, neighboursOf, RIVER_FLOW, type Hydrology } from '@/generation/hydrology'
import type { Vec3 } from '@/generation/cube'

/**
 * How far a point's water has still to run: the distance to the outlet
 * along the receiver chain, read continuously along the nearest river
 * segment round the point. It falls downstream, so a ripple phase built on
 * it (`travel + speed * time`) moves with the water, and two streams agree
 * where they join, since both end at the same cell.
 *
 * Units are the unit sphere's: the sum of centre-to-receiver chords, about
 * radians at this grid's size. Nought where no river segment is near.
 */
const outlets = new WeakMap<Hydrology, Float64Array>()

const segment = (c: Float32Array, a: number, b: number): number => {
  const length = Math.hypot(
    (c[b * 3] ?? 0) - (c[a * 3] ?? 0),
    (c[b * 3 + 1] ?? 0) - (c[a * 3 + 1] ?? 0),
    (c[b * 3 + 2] ?? 0) - (c[a * 3 + 2] ?? 0),
  )
  return Number.isFinite(length) ? length : 0
}

/**
 * Every cell's distance to its outlet, walked iteratively: each chain is
 * followed until it reaches the sea, an invalid receiver, a cell already
 * known, or a cell on the walk itself (a cycle, ended there at nought),
 * then unwound. Each cell is visited once, so the whole is linear.
 */
function outletDistances(water: Hydrology): Float64Array {
  const known = outlets.get(water)
  if (known !== undefined) return known
  const cells = Math.min(water.receiver.length, Math.floor(water.centres.length / 3))
  const distance = new Float64Array(cells)
  // 0 unvisited, 1 on the current walk, 2 done.
  const state = new Uint8Array(cells)
  const path: number[] = []
  for (let start = 0; start < cells; start += 1) {
    if (state[start] === 2) continue
    path.length = 0
    let cell = start
    let base = 0
    for (;;) {
      state[cell] = 1
      path.push(cell)
      const down = water.receiver[cell] ?? -1
      if (!Number.isInteger(down) || down < 0 || down >= cells || down === cell) break
      if (state[down] === 2) {
        base = (distance[down] ?? 0) + segment(water.centres, cell, down)
        break
      }
      if (state[down] === 1) break // A cycle: end it here.
      cell = down
    }
    // The last cell on the walk takes `base`; each before it adds its step.
    let at = path.length - 1
    let last = path[at] ?? start
    distance[last] = base
    state[last] = 2
    for (at -= 1; at >= 0; at -= 1) {
      const up = path[at] ?? start
      distance[up] = (distance[last] ?? 0) + segment(water.centres, up, last)
      state[up] = 2
      last = up
    }
  }
  outlets.set(water, distance)
  return distance
}

export function riverSectionAt(
  hydrology: Hydrology,
  direction: Vec3,
  near: Map<number, readonly number[]>,
): { readonly travel: number; readonly across: number } {
  const [x, y, z] = direction
  const cell = cellOf(direction)
  let around = near.get(cell)
  if (around === undefined) {
    around = [cell, ...neighboursOf(cell)]
    near.set(cell, around)
  }
  const distance = outletDistances(hydrology)
  const cells = distance.length
  const c = hydrology.centres
  let nearest = Number.POSITIVE_INFINITY
  let travel = 0
  let across = 0
  for (const k of around) {
    if (k < 0 || k >= cells) continue
    const down = hydrology.receiver[k] ?? -1
    if (down < 0 || down >= cells || down === k) continue
    if ((hydrology.flow[k] ?? 0) < RIVER_FLOW || (hydrology.height[k] ?? 0) <= 0) continue
    const ax = c[k * 3] ?? 0
    const ay = c[k * 3 + 1] ?? 0
    const az = c[k * 3 + 2] ?? 0
    const ux = (c[down * 3] ?? 0) - ax
    const uy = (c[down * 3 + 1] ?? 0) - ay
    const uz = (c[down * 3 + 2] ?? 0) - az
    const t = Math.min(
      1,
      Math.max(
        0,
        ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz || 1),
      ),
    )
    const gap = Math.hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t)
    if (!(gap < nearest)) continue
    const from = distance[k] ?? 0
    const to = distance[down] ?? 0
    const value = from + (to - from) * t
    if (!Number.isFinite(value)) continue
    nearest = gap
    travel = value
    // A signed cross-channel coordinate carried with the same nearest
    // segment. Foam can keep its texture identity as it moves downstream.
    const sx = uy * z - uz * y
    const sy = uz * x - ux * z
    const sz = ux * y - uy * x
    const side = Math.hypot(sx, sy, sz)
    across =
      side > 1e-12
        ? ((x - ax - ux * t) * sx + (y - ay - uy * t) * sy + (z - az - uz * t) * sz) / side
        : 0
  }
  return { travel, across }
}

export function riverTravelAt(
  hydrology: Hydrology,
  direction: Vec3,
  near: Map<number, readonly number[]>,
): number {
  return riverSectionAt(hydrology, direction, near).travel
}
