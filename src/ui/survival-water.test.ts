import { describe, expect, it } from 'vitest'

import { columnHeight, frameAt, toLocal, unit3, type V3 } from '@/game/frame'
import { faceCoordinates, patchAt } from '@/generation/cube'
import { groundOnPatch, waterOnPatch } from '@/render/patches/drawn-surface'
import { CREEK, LAKE, patchFor } from '@/render/patches/drawn-surface.fixture'
import { SEA_RADIUS } from '@/render/water'

import { waterColumn } from './survival-water'
import { eyeOf, restingBody, stepBody, type Field } from './walk'

const SEGMENTS = 32

/** The drawn ground and water of the one real patch holding `anchor`, as the page reads them. */
function drawnNear(anchor: V3) {
  const { patch, key } = patchFor(anchor)
  const same = (d: readonly [number, number, number]): boolean => {
    const k = patchAt(d, key.level)
    return k.face === key.face && k.x === key.x && k.y === key.y
  }
  const ground = (d: readonly [number, number, number]) => {
    if (!same(d)) return undefined
    const { u, v } = faceCoordinates(d)
    return groundOnPatch(
      { positions: patch.positions, colours: patch.colours },
      key,
      SEGMENTS,
      u,
      v,
      d,
    )?.radius
  }
  const water = (d: readonly [number, number, number]) => {
    if (!same(d)) return undefined
    const sea = patch.sea
    const { u, v } = faceCoordinates(d)
    return waterOnPatch(
      sea === undefined
        ? undefined
        : {
            positions: sea.positions,
            dry: patch.dry,
            depth: sea.depth,
            inland: sea.inland,
            inlandStride: 1,
          },
      key,
      SEGMENTS,
      u,
      v,
      d,
    )
  }
  return { ground, water }
}

/** Drop a body in from a few metres up and let it settle, with the page's own water rule. */
function dropInto(anchor: V3) {
  const frame = frameAt(anchor)
  const { ground, water } = drawnNear(anchor)
  const groundY = (x: number, z: number) => columnHeight(frame, x, z, ground)
  const field: Field = (p) => {
    const g = groundY(p[0], p[2])
    return g === undefined ? 50 : p[1] - g
  }
  const bed = groundY(0, 0) ?? 0
  let body = restingBody([0, bed + 6, 0])
  const still = { forward: 0, strafe: 0, jump: false, sprint: false, rise: 0, fly: false }
  let surface: number | undefined
  for (let t = 0; t < 10; t += 1 / 30) {
    const column = waterColumn(frame, body.at[0], body.at[2], water, false)
    surface = column?.level
    body = stepBody(
      body,
      still,
      1 / 30,
      field,
      { flySpeed: 9 },
      column === undefined ? undefined : { level: column.level },
    )
  }
  return { body, bed, surface, frame, water, ground }
}

describe('inland water, on real drawn patches', () => {
  it('floats a survivor dropped into the forest shot’s creek, eye above the water', () => {
    const { body, bed, surface } = dropInto(CREEK)
    expect(surface).toBeDefined()
    if (surface === undefined) return
    expect(surface - bed).toBeGreaterThan(1.62)
    expect(body.swimming).toBe(true)
    expect(eyeOf(body)[1]).toBeGreaterThan(surface)
    expect(body.at[1]).toBeGreaterThan(bed)
  })

  it('floats one in the lake the same way', () => {
    const { body, surface } = dropInto(LAKE)
    expect(surface).toBeDefined()
    if (surface === undefined) return
    expect(body.swimming).toBe(true)
    expect(eyeOf(body)[1]).toBeGreaterThan(surface)
  })

  it('reads the creek level in the frame’s own column, consistent with the sheet', () => {
    const frame = frameAt(CREEK)
    const { water } = drawnNear(CREEK)
    const column = waterColumn(frame, 0, 0, water, false)
    expect(column?.inland).toBe(true)
    const drawn = water(CREEK)
    if (drawn?.kind !== 'water' || column === undefined) throw new Error('no creek')
    // The column's height and the sheet's radius under the anchor agree.
    const local = toLocal(frame, [
      CREEK[0] * drawn.radius,
      CREEK[1] * drawn.radius,
      CREEK[2] * drawn.radius,
    ])
    expect(column.level).toBeCloseTo(local[1], 2)
  })
})

describe('when there is no inland water to read', () => {
  const frame = frameAt(unit3([0.2, 0.9, 0.1]))
  it('has none over a drawn patch that is dry there', () => {
    expect(waterColumn(frame, 0, 0, () => ({ kind: 'dry' }), false)).toBeUndefined()
  })

  it('falls back to the sea while no patch is drawn', () => {
    const column = waterColumn(frame, 0, 0, () => undefined, false)
    expect(column?.inland).toBe(false)
    expect(column?.level).toBeCloseTo(columnHeight(frame, 0, 0, () => SEA_RADIUS) ?? Number.NaN, 6)
  })

  it('never floats a body on a molten world', () => {
    expect(
      waterColumn(frame, 0, 0, () => ({ kind: 'water', radius: 1.01, inland: true }), true),
    ).toBeUndefined()
  })
})
