import { expect, it } from 'vitest'

import { edgeOrder } from './patch-data'
import { waterSheetOf } from './water-sheet'

function sheet(slope: number, dryBank = false, hiddenLevel = 0.7) {
  const count = 21 // 3 by 3 grid, then four skirts of 3.
  const positions = new Float32Array(count * 3)
  const coarsePositions = new Float32Array(count * 4)
  const water = new Float32Array(count)
  const dry = new Float32Array(count)
  for (let j = 0; j < 3; j += 1) {
    for (let i = 0; i < 3; i += 1) {
      const v = j * 3 + i
      const x = (i - 1) * 0.01
      const y = (j - 1) * 0.01
      const length = Math.hypot(x, y, 1)
      positions.set([x / length, y / length, 1 / length], v * 3)
      // A plane z = 1.02 + slope * x, sampled in radial coordinates.
      water[v] = (1.02 * length) / (1 - slope * x)
    }
  }
  if (dryBank) {
    dry[5] = 1
    water[5] = hiddenLevel // Hidden extension must not tilt its wet neighbour.
  }
  let v = 9
  for (const edge of edgeOrder(2))
    for (const from of edge) {
      positions.set(positions.subarray(from * 3, from * 3 + 3), v * 3)
      water[v] = water[from] ?? 0
      dry[v] = dry[from] ?? 0
      v += 1
    }
  for (let k = 0; k < count; k += 1)
    coarsePositions.set(positions.subarray(k * 3, k * 3 + 3), k * 4)
  return waterSheetOf({ positions, coarsePositions, water, dry })
}

it('lights a sloping inland sheet by its slope rather than the radial direction', () => {
  const result = sheet(0.4)
  const length = Math.hypot(0.4, 1)
  for (let v = 0; v < 9; v += 1) {
    expect(result.normals[v * 3]).toBeCloseTo(-0.4 / length, 4)
    expect(result.normals[v * 3 + 1]).toBeCloseTo(0, 4)
    expect(result.normals[v * 3 + 2]).toBeCloseTo(1 / length, 4)
  }
})

it('does not turn a hidden dry bank into a downward-facing water normal', () => {
  const result = sheet(0, true)
  expect(Math.abs(result.normals[4 * 3] ?? 0)).toBeLessThan(0.01)
  expect(result.normals.slice(12, 15)).toEqual(sheet(0, true, 0.2).normals.slice(12, 15))
  expect(result.normals[4 * 3 + 1]).toBeCloseTo(0, 3)
  expect(result.normals[4 * 3 + 2]).toBeCloseTo(1, 3)
  expect(result.normals.every(Number.isFinite)).toBe(true)
})
