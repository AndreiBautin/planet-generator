import { expect, it } from 'vitest'

import { harvestProgress, hitPercent } from './harvest-progress'

it('shows remaining swings from saved work and the selected tool, not local click counts', () => {
  expect(harvestProgress(1.5, 4, 0.5)).toBe('38% · 5 hits left')
  expect(harvestProgress(1.5, 4, 2)).toBe('38% · 2 hits left')
  expect(harvestProgress(3.5, 4, 2)).toBe('88% · 1 hit left')
  expect(harvestProgress(-2, 4, 0.5)).toBe('0% · 8 hits left')
})

it('reads the final fraction after a renderer tree or generated prop id', () => {
  expect(hitPercent('hit:t:abc:xyz:0.38')).toBe(38)
  expect(hitPercent('hit:p:0:9:0.60')).toBe(60)
  expect(hitPercent('hit:t:bad:NaN')).toBe(0)
})
