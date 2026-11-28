import { expect, it } from 'vitest'

import { act } from '@/game/act'
import { newWorld, parseWorld } from '@/game/world'

import { campChoices } from './camp-navigation'

it('returns to an existing camp at the four-camp limit without resetting structures or supplies', () => {
  let world = act(newWorld('83tzj46'), [0, 0, 0], { kind: 'arrive', anchor: [0, 1, 0] }).world
  world = { ...world, inventory: { wood: 4, stone: 5 } }
  world = act(world, [0, 0, 0], { kind: 'build', piece: 'floor', at: [4, 0, 0], yaw: 0 }).world
  for (const anchor of [
    [1, 0, 0],
    [0, 0, 1],
    [-1, 0, 0],
  ] as const)
    world = act(world, [0, 0, 0], { kind: 'arrive', anchor }).world
  const kept = parseWorld(JSON.parse(JSON.stringify(world)))
  if (kept === undefined) throw new Error('saved world failed to parse')
  const choices = campChoices(kept)
  expect(choices).toHaveLength(4)
  expect(choices[0]?.pieces).toBe(1)
  expect(choices[3]?.current).toBe(true)
  const destination = kept.sites.find((s) => s.id === choices[0]?.id)
  if (destination === undefined) throw new Error('picker invented a destination')
  const returned = act(kept, [0, 0, 0], { kind: 'arrive', anchor: destination.anchor })
  expect(returned.ok).toBe(true)
  expect(returned.world.here).toBe(0)
  expect(returned.world.sites).toHaveLength(4)
  expect(returned.world.sites[0]?.pieces).toEqual(destination.pieces)
  expect(returned.world.inventory).toEqual({ wood: 1, stone: 5 })
  expect(campChoices(returned.world)[0]?.current).toBe(true)
  expect(campChoices(undefined)).toEqual([])
})
