import { describe, expect, it } from 'vitest'

import { METRE, unit3, type V3 } from '@/game/frame'
import { faceCoordinates } from '@/generation/cube'

import { groundOnPatch, waterOnPatch } from './drawn-surface'
import { BANK, CREEK, LAKE, patchFor, SEGMENTS, UNDRAWN_LAKE } from './drawn-surface.fixture'

const surfaceAt = (direction: V3) => {
  const { patch, key } = patchFor(direction)
  const { u, v } = faceCoordinates(direction)
  const ground = groundOnPatch(
    { positions: patch.positions, colours: patch.colours },
    key,
    SEGMENTS,
    u,
    v,
    direction,
  )
  const sea = patch.sea
  const water = waterOnPatch(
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
    direction,
  )
  return { ground, water }
}

describe('the drawn surface on real patches', () => {
  it('finds the creek at the forest shot: drawn water metres over the drawn bed', () => {
    const { ground, water } = surfaceAt(CREEK)
    expect(ground).toBeDefined()
    expect(water.kind).toBe('water')
    if (water.kind !== 'water' || ground === undefined) return
    expect(water.inland).toBe(true)
    // Deep enough to drown an eye standing on the bed: the reported defect.
    expect((water.radius - ground.radius) / METRE).toBeGreaterThan(1.62)
  })

  it('finds the lake, deep over its floor', () => {
    const { ground, water } = surfaceAt(LAKE)
    expect(water.kind).toBe('water')
    if (water.kind !== 'water' || ground === undefined) return
    expect(water.inland).toBe(true)
    expect((water.radius - ground.radius) / METRE).toBeGreaterThan(2)
  })

  it('reads no water on the dry forest floor beside the creek', () => {
    const { ground, water } = surfaceAt(BANK)
    expect(ground).toBeDefined()
    expect(water.kind).toBe('dry')
  })

  it('reads no water where the drainage map has a lake the patch does not draw', () => {
    const { patch } = patchFor(UNDRAWN_LAKE)
    expect(patch.sea).toBeUndefined()
    expect(surfaceAt(UNDRAWN_LAKE).water.kind).toBe('dry')
  })

  it('reads no water on a patch that has no sheet', () => {
    const { key } = patchFor(BANK)
    const { u, v } = faceCoordinates(BANK)
    expect(waterOnPatch(undefined, key, SEGMENTS, u, v, BANK)).toEqual({ kind: 'dry' })
  })

  it('meets the ground on the drawn triangle itself', () => {
    const { patch, key } = patchFor(CREEK)
    // At a vertex of the grid, the hit is that vertex's own radius.
    const corner: V3 = [patch.positions[0] ?? 0, patch.positions[1] ?? 0, patch.positions[2] ?? 1]
    const length = Math.hypot(...corner)
    const at = unit3(corner)
    const { u, v } = faceCoordinates(at)
    const ground = groundOnPatch(
      { positions: patch.positions, colours: patch.colours },
      key,
      SEGMENTS,
      u,
      v,
      at,
    )
    expect(ground?.radius).toBeCloseTo(length, 7)
  })
})
