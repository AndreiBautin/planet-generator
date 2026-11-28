import { expect, it } from 'vitest'

import { newWorld, parseWorld } from './world'

it('reloads regrowth timestamps beyond 1000 seconds without treating them as damage', () => {
  const world = { ...newWorld('83tzj46'), time: 1800, picked: [['b:abc', 1799.5]] }
  expect(parseWorld(JSON.parse(JSON.stringify(world)))).toEqual(world)
  for (const entry of [
    null,
    [],
    ['b:abc'],
    ['?', 1],
    ['b:abc', -1],
    ['b:abc', 1e12],
    ['b:abc', '1799'],
  ])
    expect(parseWorld({ ...world, picked: [entry] })).toBeUndefined()
})
