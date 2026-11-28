import { describe, expect, it } from 'vitest'

import type { Piece } from '@/game/world'

import { aim, placePiece, type Near } from './aim'

const empty: Near = { trees: [], props: [], pieces: [], drops: [], bags: [], creatures: [] }
const flat = (p: readonly [number, number, number]): number => p[1]

describe('aiming', () => {
  it('finds the ground ahead and down, with its normal', () => {
    const target = aim([0, 1.6, 0], [0, -0.6, 0.8], 6, empty, flat)
    expect(target?.kind).toBe('ground')
    if (target?.kind !== 'ground') return
    expect(target.hit[1]).toBeCloseTo(0, 2)
    expect(target.hit[2]).toBeCloseTo(1.6 / 0.75, 1)
    expect(target.normal[1]).toBeCloseTo(1)
  })

  it('takes the nearest thing: a tree trunk before the ground behind it', () => {
    const near: Near = { ...empty, trees: [{ id: 't:1', at: [0, 0, 3], height: 12 }] }
    const target = aim([0, 1.6, 0], [0, 0, 1], 6, near, flat)
    expect(target?.kind).toBe('tree')
    const wall: Piece = { id: 4, kind: 'wall', at: [0, 0, 2], yaw: 0, hp: 1, burning: 0, melts: 0 }
    expect(aim([0, 1.6, 0], [0, 0, 1], 6, { ...near, pieces: [wall] }, flat)?.kind).toBe('piece')
  })

  it('reaches nothing past its reach', () => {
    const near: Near = { ...empty, drops: [{ id: 1, at: [0, 1.6, 9] }] }
    expect(aim([0, 1.6, 0], [0, 0, 1], 6, near, flat)).toBeUndefined()
  })
})

describe('placing pieces', () => {
  const ground = (): number => 1
  it('turns the shown wall and floor by an explicit quarter turn', () => {
    const a = placePiece('wall', [1.5, 1, 2.9], 0, [], ground)
    const b = placePiece('wall', [1.5, 1, 2.9], 0, [], ground, Math.PI / 2)
    expect(b.at[0]).toBeCloseTo(3)
    expect(b.at[2]).toBeCloseTo(1.5)
    expect(a.at[0]).toBeCloseTo(1.5)
    expect(b.yaw - a.yaw).toBeCloseTo(Math.PI / 2)
    expect(placePiece('floor', [1, 1, 1], 0, [], ground, Math.PI / 2).yaw).toBeCloseTo(Math.PI / 2)
    const many = placePiece('wall', [1.5, 1, 2.9], 0, [], ground, (401 * Math.PI) / 2)
    expect(many.yaw).toBeCloseTo(b.yaw)
    expect(placePiece('bed', [1, 1, 1], -200 * Math.PI, [], ground).yaw).toBeCloseTo(0)
  })
  it('snaps a floor to a cell on its highest ground, and a wall to the nearest edge', () => {
    const floor = placePiece('floor', [1, 1, 1], 0.3, [], (x) => 1 + x * 0.1)
    expect(floor.at[0]).toBe(1.5)
    expect(floor.at[2]).toBe(1.5)
    expect(floor.at[1]).toBeCloseTo(1 + 0.3 - 0.05, 1)
    const wall = placePiece('wall', [1.5, 1, 2.9], 0, [], ground)
    expect(wall.at).toEqual([1.5, 0.95, 3])
    expect(wall.yaw).toBe(0)
    const side = placePiece('wall', [2.9, 1, 1.5], 0, [], ground)
    expect(side.at[0]).toBe(3)
    expect(side.yaw).toBeCloseTo(Math.PI / 2)
  })

  it('stands a wall on a floor and a roof on the walls', () => {
    const floor: Piece = {
      id: 1,
      kind: 'floor',
      at: [1.5, 1, 1.5],
      yaw: 0,
      hp: 1,
      burning: 0,
      melts: 0,
    }
    const wall = placePiece('wall', [1.5, 1, 2.9], 0, [floor], ground)
    expect(wall.at[1]).toBeCloseTo(1.2)
    const built: Piece = { ...floor, id: 2, kind: 'wall', at: wall.at, yaw: wall.yaw }
    const roof = placePiece('roof', [1.5, 4, 1.5], 0, [floor, built], ground)
    expect(roof.at[1]).toBeCloseTo(4.2)
  })
})
