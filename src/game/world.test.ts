import { describe, expect, it } from 'vitest'

import { columnHeight, frameAt, planOf, toLocal, toPlanet, unit3, type V3 } from './frame'
import { propsOf } from './layout'
import { levelOf, costOf, strengthOf } from './powers'
import { boxDistanceOf, rayBox, shelteredAt } from './shape'
import { LIMITS, newWorld, parseWorld } from './world'

describe('a world read back', () => {
  it('reads a new world and refuses broken ones whole', () => {
    const world = newWorld('83tzj46')
    expect(parseWorld(JSON.parse(JSON.stringify(world)))).toEqual(world)
    expect(parseWorld({ ...world, v: 2 })).toBeUndefined()
    expect(parseWorld({ ...world, seed: 'BAD' })).toBeUndefined()
    expect(parseWorld({ ...world, inventory: { wood: -1 } })).toBeUndefined()
    expect(parseWorld({ ...world, inventory: { gold: 1 } })).toBeUndefined()
    expect(parseWorld({ ...world, inventory: { wood: 1e6 } })).toBeUndefined()
    expect(parseWorld({ ...world, here: 0 })).toBeUndefined()
    expect(
      parseWorld({ ...world, removed: new Array(LIMITS.removed + 1).fill('t:a') }),
    ).toBeUndefined()
    expect(
      parseWorld({ ...world, player: { ...world.player, health: Number.NaN } }),
    ).toBeUndefined()
    expect(parseWorld(null)).toBeUndefined()
  })

  it('refuses ids the world has not yet handed out, and duplicates', () => {
    const world = newWorld('83tzj46')
    const site = {
      id: 0,
      anchor: [0, 1, 0],
      pieces: [{ id: 5, kind: 'wall', at: [0, 0, 0], yaw: 0, hp: 10, burning: 0, melts: 0 }],
      drops: [],
      edits: [],
      fires: [],
      creatures: [],
      damage: [],
    }
    expect(parseWorld({ ...world, sites: [site], here: 0, nextId: 6 })).toBeDefined()
    expect(parseWorld({ ...world, sites: [site], here: 0, nextId: 5 })).toBeUndefined()
  })
})

describe('the camp frame', () => {
  const frame = frameAt(unit3([0.2, 0.9, -0.3]))

  it('goes to the planet and back exactly', () => {
    const p: V3 = [37, -4, 120]
    const back = toLocal(frame, toPlanet(frame, p))
    back.forEach((c, k) => {
      expect(c).toBeCloseTo(p[k] ?? 0, 6)
    })
    const [x, z] = planOf(frame, unit3(toPlanet(frame, [50, 0, -20])))
    expect(x).toBeCloseTo(50, 3)
    expect(z).toBeCloseTo(-20, 3)
  })

  it('measures a column against the ground as a radius, curve included', () => {
    // A smooth sphere 3 m over radius one: 3 m at the anchor, and lower out
    // along the frame's flat plane as the planet curves away beneath it.
    const sphere = (): number => 1 + 3e-4
    expect(columnHeight(frame, 0, 0, sphere)).toBeCloseTo(3, 4)
    const far = columnHeight(frame, 150, 0, sphere) ?? 0
    expect(far).toBeCloseTo(3 - (150 * 150) / 2 / 1e4, 2)
    expect(columnHeight(frame, 0, 0, () => undefined)).toBeUndefined()
  })
})

describe('layout and powers', () => {
  it('lays the same props for the same camp, and different ones elsewhere', () => {
    const a = propsOf('83tzj46', 0, [0, 1, 0])
    expect(propsOf('83tzj46', 0, [0, 1, 0])).toBe(a)
    expect(a.length).toBe(200)
    expect(propsOf('83tzj46', 0, unit3([0.1, 1, 0]))[0]).not.toEqual(a[0])
    expect(a.every((p) => Math.hypot(p.x, p.z) <= 150)).toBe(true)
  })

  it('levels come with use; cost falls and reach grows', () => {
    expect(levelOf(0)).toBe(0)
    expect(levelOf(6)).toBe(1)
    expect(levelOf(1e9)).toBe(10)
    expect(costOf('fire', 10)).toBeLessThan(costOf('fire', 0))
    expect(costOf('fire', 10)).toBeGreaterThanOrEqual(costOf('fire', 0) / 2)
    expect(strengthOf('tk', 5).reach).toBeGreaterThan(strengthOf('tk', 0).reach)
    expect(strengthOf('ice', 5).lasts).toBeGreaterThan(strengthOf('ice', 0).lasts)
  })
})

describe('shapes', () => {
  it('measures a turned wall and hits it with a ray', () => {
    expect(boxDistanceOf('wall', [0, 0, 0], 0, [0, 1.5, 0])).toBeLessThan(0)
    expect(boxDistanceOf('wall', [0, 0, 0], 0, [0, 1.5, 1])).toBeCloseTo(0.9)
    expect(boxDistanceOf('wall', [0, 0, 0], Math.PI / 2, [1, 1.5, 0])).toBeCloseTo(0.9)
    const piece = { kind: 'wall' as const, at: [0, 0, 0] as V3, yaw: 0 }
    expect(rayBox(piece, [0, 1.5, 5], [0, 0, -1], 10)).toBeCloseTo(4.9)
    expect(rayBox(piece, [0, 1.5, 5], [0, 0, 1], 10)).toBe(Infinity)
  })

  it('needs a roof over and two walls round to count as shelter', () => {
    const piece = (id: number, kind: 'wall' | 'roof', at: V3, yaw = 0) => ({
      id,
      kind,
      at,
      yaw,
      hp: 50,
      burning: 0,
      melts: 0,
    })
    const roof = piece(1, 'roof', [0, 3, 0])
    const wallA = piece(2, 'wall', [0, 0, 1.5])
    const wallB = piece(3, 'wall', [1.5, 0, 0], Math.PI / 2)
    expect(shelteredAt([roof, wallA, wallB], [0, 0, 0])).toBe(true)
    expect(shelteredAt([roof, wallA], [0, 0, 0])).toBe(false)
    expect(shelteredAt([wallA, wallB], [0, 0, 0])).toBe(false)
    expect(shelteredAt([roof, wallA, wallB], [6, 0, 0])).toBe(false)
  })
})

describe('carving', () => {
  it('digs a cave under a hill: air inside the sphere, ground still over it', async () => {
    const { densityIn, fieldAt, meshChunk, sampleChunk, chunksOf, MAX_CHUNKS } =
      await import('./carve')
    const ground = (): number => 6
    const edits = [{ at: [4, 2, 4] as V3, radius: 1.5, op: 'dig' as const }]
    expect(fieldAt([4, 2, 4], 6, edits)).toBeGreaterThan(0)
    expect(fieldAt([4, 5, 4], 6, edits)).toBeLessThan(0)
    const key = [0, 0, 0] as const
    const samples = sampleChunk(key, ground, edits)
    expect(densityIn(samples, key, [4, 2, 4])).toBeGreaterThan(0)
    expect(densityIn(samples, key, [4, 5, 4])).toBeLessThan(0)
    expect(densityIn(samples, key, [1, 7, 1])).toBeGreaterThan(0)
    const mesh = meshChunk(samples, key)
    expect(mesh.positions.length).toBeGreaterThan(0)
    expect(mesh.positions.length % 9).toBe(0)
    // Every vertex sits on the zero of the sampled field.
    for (let v = 0; v < mesh.positions.length; v += 3 * 37) {
      const p: V3 = [mesh.positions[v] ?? 0, mesh.positions[v + 1] ?? 0, mesh.positions[v + 2] ?? 0]
      expect(Math.abs(densityIn(samples, key, p))).toBeLessThan(0.05)
    }
    // A wide dig touches several chunks; the count is what the ground can cut.
    expect(chunksOf([{ at: [8, 8, 8], radius: 1, op: 'dig' }])).toHaveLength(8)
    expect(MAX_CHUNKS).toBe(24)
  })
})
