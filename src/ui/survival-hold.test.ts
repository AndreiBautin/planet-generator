import { expect, it } from 'vitest'

import { createHeldHarvest } from './survival-hold'

it('spaces work and never catches up multiple swings after a late frame', () => {
  const hold = createHeldHarvest()
  hold.start(100, 'tree')
  expect(hold.next(700, 'tree', true)).toBe(false)
  expect(hold.next(750, 'tree', true)).toBe(true)
  expect(hold.next(10000, 'tree', true)).toBe(true)
  expect(hold.next(10001, 'tree', true)).toBe(false)
})

it('waits for the previous server action without queueing more work', () => {
  const hold = createHeldHarvest()
  hold.start(0, 'tree')
  expect(hold.next(700, 'tree', true, true)).toBe(false)
  expect(hold.next(1400, 'tree', true, true)).toBe(false)
  expect(hold.next(1500, 'tree', true, false)).toBe(true)
  expect(hold.next(1501, 'tree', true, false)).toBe(false)
})

it('cancels on release, aim change, panel, blur or capture loss rather than resuming later', () => {
  const hold = createHeldHarvest()
  for (const [target, ready] of [
    ['other', true],
    [undefined, true],
    ['tree', false],
  ] as const) {
    hold.start(0, 'tree')
    expect(hold.next(700, target, ready)).toBe(false)
    expect(hold.next(1400, 'tree', true)).toBe(false)
  }
  hold.start(0, 'tree')
  hold.stop()
  expect(hold.next(700, 'tree', true)).toBe(false)
})
