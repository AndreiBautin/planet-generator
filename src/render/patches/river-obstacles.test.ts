import { expect, it } from 'vitest'

import { directionOn, patchUv, type Vec3 } from './cube'
import { riverObstacleAt } from './river-obstacles'

const key = { face: 4, level: 7, x: 64, y: 64 } as const
const [u, v] = patchUv(key, 0.5, 0.5)
const centre = directionOn(key.face, u, v)
const unit = (x: number, y: number, z: number): Vec3 => {
  const length = Math.hypot(x, y, z)
  return [x / length, y / length, z / length]
}
const at = (dx: number, dy: number): Vec3 => unit(centre[0] + dx, centre[1] + dy, centre[2])
function channel() {
  let calls = 0
  const sample = (p: Vec3) => {
    calls += 1
    const solid = Math.hypot(p[0] - centre[0], p[1] - centre[1]) < 0.0012
    return {
      floor: solid ? 1.003 : 1,
      water: 1.002,
      river: 1,
      travel: 0.1 - p[0],
      across: p[1] - centre[1],
    }
  }
  return { sample, calls: () => calls }
}

it('splits the actual sampled current round a dry rock and carries no motion inside it', () => {
  const world = {}
  const probe = channel()
  const upperAt = at(-0.001, 0.0014)
  const upper = riverObstacleAt(world, upperAt, probe.sample)
  const lower = riverObstacleAt(world, at(-0.001, -0.0014), probe.sample)
  expect(upper.velocity[0]).toBeGreaterThan(0)
  expect(lower.velocity[0]).toBeGreaterThan(0)
  expect(upper.velocity[1]).toBeGreaterThan(0.01)
  expect(lower.velocity[1]).toBeLessThan(-0.01)
  const blocked = riverObstacleAt(world, at(0, 0), probe.sample)
  expect(blocked.velocity).toEqual([0, 0, 0])
  expect(blocked.wake).toBe(0)
  expect(
    Math.abs(
      upper.velocity[0] * upperAt[0] +
        upper.velocity[1] * upperAt[1] +
        upper.velocity[2] * upperAt[2],
    ),
  ).toBeLessThan(0.0001)
})

it('caches a bounded world tile and returns the same field regardless of query order', () => {
  const world = {}
  const probe = channel()
  const first = riverObstacleAt(world, at(-0.002, 0.0015), probe.sample)
  const sampled = probe.calls()
  expect(sampled).toBeLessThan(10000)
  expect(sampled).toBeGreaterThan(100)
  riverObstacleAt(world, at(0.002, 0.0015), probe.sample)
  expect(probe.calls()).toBe(sampled + 1) // Only the exact query's solid check.
  const secondProbe = channel()
  const secondWorld = {}
  riverObstacleAt(secondWorld, at(0.002, 0.0015), secondProbe.sample)
  expect(riverObstacleAt(secondWorld, at(-0.002, 0.0015), secondProbe.sample)).toEqual(first)
  expect(Number.isFinite(first.travel)).toBe(true)
  expect(first.wake).toBeGreaterThanOrEqual(0)
  expect(first.wake).toBeLessThanOrEqual(1)
})

it('anchors transported phase continuously at a world-tile inlet', () => {
  const world = {}
  const probe = channel()
  const [eu, ev] = patchUv(key, 0, 0.5)
  const edge = directionOn(key.face, eu, ev)
  const left = unit(edge[0] - 1e-8, edge[1], edge[2])
  const right = unit(edge[0] + 1e-8, edge[1], edge[2])
  const a = riverObstacleAt(world, left, probe.sample)
  const b = riverObstacleAt(world, right, probe.sample)
  expect(Math.abs(a.travel - b.travel)).toBeLessThan(1e-6)
  expect(Math.abs(a.across - b.across)).toBeLessThan(1e-6)
})
