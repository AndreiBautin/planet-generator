import { expect, it } from 'vitest'

import { act } from './act'
import { buildReason, type BuildPlan } from './build'
import { newWorld, type World } from './world'

const arrived = act(newWorld('83tzj46'), [0, 0, 0], { kind: 'arrive', anchor: [0, 1, 0] }).world
const stocked: World = { ...arrived, inventory: { wood: 40, stone: 40, fiber: 40 } }
const plan: BuildPlan = { piece: 'wall', at: [0, 0, 4], yaw: 0 }

it('makes the preview agree with actual build refusals, without consuming resources', () => {
  const cases: readonly [World, BuildPlan, string | undefined][] = [
    [stocked, plan, undefined],
    [arrived, plan, 'Not enough'],
    [stocked, { ...plan, at: [0, 0, 10] }, 'Too far'],
    [stocked, { ...plan, at: [0, 0, 0] }, 'Stand clear'],
  ]
  for (const [world, build, expected] of cases) {
    const before = JSON.stringify(world)
    expect(buildReason(world, [0, 0, 0], build)).toBe(expected)
    const result = act(world, [0, 0, 0], { kind: 'build', ...build })
    expect(result.ok).toBe(expected === undefined)
    expect(result.reason).toBe(expected)
    expect(JSON.stringify(world)).toBe(before)
  }
})

it('detects an existing rotated wall and accepts a different edge', () => {
  const built = act(stocked, [0, 0, 0], { kind: 'build', ...plan }).world
  expect(buildReason(built, [0, 0, 0], plan)).toBe('Already built there')
  expect(buildReason(built, [0, 0, 0], { ...plan, at: [3, 0, 4] })).toBeUndefined()
})

it('rejects quarter-turned duplicates of square pieces without spending', () => {
  for (const piece of ['floor', 'roof', 'campfire'] as const) {
    const build = { ...plan, piece }
    const built = act(stocked, [0, 0, 0], { kind: 'build', ...build }).world
    const duplicate = { ...build, yaw: Math.PI / 2 }
    expect(buildReason(built, [0, 0, 0], duplicate)).toBe('Already built there')
    const denied = act(built, [0, 0, 0], { kind: 'build', ...duplicate })
    expect(denied.ok).toBe(false)
    expect(denied.world.inventory).toEqual(built.inventory)
  }
})

it('rejects capacity, camp boundary and dead-player plans before spending', () => {
  const site = stocked.sites[0]
  if (site === undefined) throw new Error('arrival did not create a site')
  const wall = {
    id: 1,
    kind: 'wall' as const,
    at: [4, 0, 4] as const,
    yaw: 0,
    hp: 80,
    burning: 0,
    melts: 0,
  }
  const full: World = {
    ...stocked,
    sites: [{ ...site, pieces: Array.from({ length: 160 }, (_, k) => ({ ...wall, id: k + 1 })) }],
  }
  expect(buildReason(full, [0, 0, 0], plan)).toBe('The camp holds no more')
  expect(act(full, [0, 0, 0], { kind: 'build', ...plan }).world.inventory).toEqual(
    stocked.inventory,
  )
  expect(buildReason(stocked, [159, 0, 0], { ...plan, at: [161, 0, 0] })).toBe('Outside the camp')
  expect(
    buildReason({ ...stocked, player: { ...stocked.player, dead: true } }, [0, 0, 0], plan),
  ).toBe('Dead')
  expect(buildReason(newWorld('83tzj46'), [0, 0, 0], plan)).toBe('Not in a camp')
})
