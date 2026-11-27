import { expect, it } from 'vitest'

import { SEA_RADIUS } from '../water'
import { dryWaterLevel } from './shore-level'

it('buries an inland extension on a downhill dry bank', () => {
  expect(dryWaterLevel(1.01, 1.02, false)).toBeLessThan(1.01)
})

it('preserves the ocean ramp even beside a higher river mouth', () => {
  expect(dryWaterLevel(1.001, 1.02, true)).toBe(SEA_RADIUS)
  expect(dryWaterLevel(1.001, SEA_RADIUS, true)).toBe(SEA_RADIUS)
})

it('holds an uphill extension level or under its bank, and hides water away from shores', () => {
  expect(dryWaterLevel(1.03, 1.02, false)).toBe(1.02)
  expect(dryWaterLevel(1.03, 0, false)).toBeLessThan(1.03)
  expect(dryWaterLevel(1.03, 1.04, true)).toBeLessThan(1.03)
})
