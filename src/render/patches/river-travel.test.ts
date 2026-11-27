import { describe, expect, it } from 'vitest'

import type { Vec3 } from '@/generation/cube'
import { cellCentre, cellOf, hydrologyOf, RIVER_FLOW, type Hydrology } from '@/generation/hydrology'
import { createPlanet } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'

import { riverSectionAt, riverTravelAt } from './river-travel'

const CELLS = 6 * 128 * 128
const STEP = 2 / 128

const unit = (x: number, y: number, z: number): Vec3 => {
  const l = Math.hypot(x, y, z)
  return [x / l, y / l, z / l]
}
const lerp = (a: Vec3, b: Vec3, t: number): Vec3 =>
  unit(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)

/** A dry, seaward world into which river cells are written by hand. */
function blank(): {
  water: Hydrology
  river: (cell: number, down: number, flow?: number) => void
} {
  const water: Hydrology = {
    height: new Float32Array(CELLS),
    lake: new Float32Array(CELLS).fill(Number.NEGATIVE_INFINITY),
    flow: new Float32Array(CELLS),
    receiver: new Int32Array(CELLS).fill(-1),
    centres: new Float32Array(CELLS * 3),
  }
  const place = (cell: number): void => {
    const [x, y, z] = cellCentre(cell)
    water.centres[cell * 3] = x
    water.centres[cell * 3 + 1] = y
    water.centres[cell * 3 + 2] = z
  }
  const river = (cell: number, down: number, flow = RIVER_FLOW * 2): void => {
    place(cell)
    if (down >= 0 && down < CELLS) place(down)
    water.receiver[cell] = down
    water.flow[cell] = flow
    water.height[cell] = 0.01
    if (down >= 0 && down < CELLS) water.height[down] = 0.01
  }
  return { water, river }
}

/** Distinct cells along a line of face coordinates on the +x face. */
function line(from: [number, number], to: [number, number]): number[] {
  const cells: number[] = []
  for (let i = 0; i <= 400; i += 1) {
    const t = i / 400
    const cell = cellOf(unit(1, from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t))
    if (cells.at(-1) !== cell) cells.push(cell)
  }
  return cells
}

function chain(river: (cell: number, down: number) => void, cells: number[], end: number): void {
  for (let i = 0; i < cells.length; i += 1) river(cells[i] ?? 0, cells[i + 1] ?? end)
}

describe('riverTravelAt on a synthetic river', () => {
  const { water, river } = blank()
  const main = line([-0.3, 0.1], [0.3, 0.1])
  chain(river, main, -1)
  const join = main[Math.floor(main.length / 2)] ?? 0
  const [jx, jy, jz] = cellCentre(join)
  const tributary = line([jy / jx, jz / jx + STEP * 10], [jy / jx, jz / jx + STEP * 1.2]).filter(
    (cell) => !main.includes(cell),
  )
  chain(river, tributary, join)
  const near = new Map<number, readonly number[]>()

  it('falls steadily downstream along the channel to nought at the outlet', () => {
    let last = Number.POSITIVE_INFINITY
    const first = cellCentre(main[0] ?? 0)
    const end = cellCentre(main.at(-1) ?? 0)
    for (let i = 0; i <= 500; i += 1) {
      const travel = riverTravelAt(water, lerp(first, end, i / 500), near)
      expect(Number.isFinite(travel)).toBe(true)
      expect(travel).toBeLessThanOrEqual(last + 1e-9)
      last = travel
    }
    expect(last).toBeCloseTo(0, 6)
    const top = riverTravelAt(water, first, near)
    // About the chords' sum: the main line is ~0.6 face units, ~0.55 rad long.
    expect(top).toBeGreaterThan(0.4)
    expect(top).toBeLessThan(0.7)
    expect(near.size).toBeGreaterThan(0)
  })

  it('keeps a signed cross-channel coordinate as foam moves along a reach', () => {
    const index = Math.floor(main.length / 4)
    const a = cellCentre(main[index] ?? 0)
    const b = cellCentre(main[index + 1] ?? 0)
    const middle = lerp(a, b, 0.5)
    const tangent = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const
    const side = unit(
      tangent[1] * middle[2] - tangent[2] * middle[1],
      tangent[2] * middle[0] - tangent[0] * middle[2],
      tangent[0] * middle[1] - tangent[1] * middle[0],
    )
    const offset = (along: number, across: number): Vec3 => {
      const p = lerp(a, b, along)
      return unit(p[0] + side[0] * across, p[1] + side[1] * across, p[2] + side[2] * across)
    }
    const left = riverSectionAt(water, offset(0.3, 0.0003), near)
    const right = riverSectionAt(water, offset(0.3, -0.0003), near)
    const downstream = riverSectionAt(water, offset(0.7, 0.0003), near)
    expect(left.across).toBeCloseTo(0.0003, 6)
    expect(right.across).toBeCloseTo(-0.0003, 6)
    expect(downstream.across).toBeCloseTo(left.across, 6)
    expect(downstream.travel).toBeLessThan(left.travel)
  })

  it('agrees where a tributary joins the main stream', () => {
    const at = cellCentre(join)
    const before = cellCentre(main[main.indexOf(join) - 1] ?? 0)
    const fromTributary = cellCentre(tributary.at(-1) ?? 0)
    const centre = riverTravelAt(water, at, near)
    const mainSide = riverTravelAt(water, lerp(at, before, 0.02), near)
    const tributarySide = riverTravelAt(water, lerp(at, fromTributary, 0.02), near)
    expect(Math.abs(mainSide - centre)).toBeLessThan(STEP * 0.05)
    expect(Math.abs(tributarySide - centre)).toBeLessThan(STEP * 0.05)
    expect(mainSide).toBeGreaterThanOrEqual(centre)
    expect(tributarySide).toBeGreaterThanOrEqual(centre)
    // And upstream along the tributary it keeps rising.
    const head = riverTravelAt(water, cellCentre(tributary[0] ?? 0), near)
    expect(head).toBeGreaterThan(tributarySide)
  })

  it('is nought away from any river, and for a dry or sea cell', () => {
    expect(riverTravelAt(water, unit(-1, 0.2, 0.3), near)).toBe(0)
    const { water: dry } = blank()
    expect(riverTravelAt(dry, cellCentre(main[3] ?? 0), new Map())).toBe(0)
  })

  it('caches per hydrology without changing it', () => {
    const receiver = water.receiver.slice()
    const flow = water.flow.slice()
    const p = cellCentre(main[5] ?? 0)
    expect(riverTravelAt(water, p, new Map())).toBe(riverTravelAt(water, p, near))
    expect(water.receiver).toEqual(receiver)
    expect(water.flow).toEqual(flow)
  })
})

describe('riverTravelAt on malformed drainage', () => {
  it('stays finite and bounded through a cycle, a self loop and a wild receiver', () => {
    const { water, river } = blank()
    const ring = line([0, -0.2], [0.05, -0.2])
    expect(ring.length).toBeGreaterThan(3)
    chain(river, ring, ring[0] ?? 0) // Closes on itself.
    const self = cellOf(unit(1, 0.4, 0.4))
    river(self, self)
    const wild = cellOf(unit(1, -0.4, 0.4))
    river(wild, 1e9)
    const nan = cellOf(unit(1, 0.4, -0.4))
    const next = cellOf(unit(1, 0.4 + STEP, -0.4))
    river(nan, next)
    water.centres[next * 3] = Number.NaN
    const near = new Map<number, readonly number[]>()
    for (const cell of [...ring, self, wild, nan]) {
      const travel = riverTravelAt(water, cellCentre(cell), near)
      expect(Number.isFinite(travel)).toBe(true)
      expect(travel).toBeGreaterThanOrEqual(0)
      expect(travel).toBeLessThan(1)
    }
  })
})

describe('riverTravelAt on a real planet', () => {
  it('falls along a generated river', () => {
    const seed = parseSeed('83tzj46')
    if (seed === undefined) throw new Error('test seed must parse')
    const water = hydrologyOf(createPlanet(seed))
    const near = new Map<number, readonly number[]>()
    let checked = 0
    for (let k = 0; k < CELLS && checked < 40; k += 7) {
      const down = water.receiver[k] ?? -1
      if (down < 0 || (water.flow[k] ?? 0) < RIVER_FLOW * 4 || (water.height[k] ?? 0) <= 0) continue
      const a = cellCentre(k)
      const b = cellCentre(down)
      const upper = riverTravelAt(water, lerp(a, b, 0.25), near)
      const lower = riverTravelAt(water, lerp(a, b, 0.75), near)
      expect(Number.isFinite(upper)).toBe(true)
      expect(upper).toBeGreaterThan(0)
      expect(lower).toBeLessThan(upper)
      checked += 1
    }
    expect(checked).toBeGreaterThan(10)
  })
})
