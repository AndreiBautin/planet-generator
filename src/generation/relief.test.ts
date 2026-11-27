import { describe, expect, it } from 'vitest'

import { createPlanet, surfaceAt, type Surface } from './planet'
import { duneWeight, fineReliefAt, fineReliefWeight, reliefWeightAt } from './relief'
import { parseSeed, type Seed } from './seed'

const parsed = parseSeed('k3m9xqa')
if (parsed === undefined) throw new Error('test seed must parse')
const seed: Seed = parsed

const spot = (over: Partial<Surface>): Surface => ({
  height: 0.1,
  biome: 'land',
  colour: [0, 0, 0],
  moisture: 0.2,
  warmth: 0.85,
  ...over,
})

/** Fixed directions used as reproducible comparison points. */
const POINTS = [
  [0.3, 0.4, 0.86],
  [0.2, 0.5, -0.8],
  [-0.55, 0.12, 0.41],
  [0.91, -0.22, 0.15],
  [0.05, 0.97, -0.2],
] as const

describe('fine relief', () => {
  it('leaves the pinned surface untouched: adding it moves no shared planet', () => {
    // The same value planet.test.ts pins; fine relief has its own fork and
    // never feeds back into surfaceAt.
    const planet = createPlanet(seed)
    expect(surfaceAt(planet, 0.2, 0.5, -0.8).height.toFixed(8)).toMatchInlineSnapshot(
      `"-0.38785192"`,
    )
  })

  it('stays within a small band', () => {
    const planet = createPlanet(seed)
    for (let at = 0; at < 300; at += 1) {
      const value = fineReliefAt(planet, Math.sin(at), Math.cos(at * 1.3), Math.sin(at * 0.7))
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(2.5)
      expect(Number.isFinite(value)).toBe(true)
    }
    const dials = { water: 0.55, temperature: 0, roughness: 1, season: 0.25 } as const
    const rough = createPlanet(seed, dials)
    for (const [x, y, z] of POINTS) {
      for (const height of [0.02, 0.7, 0.95]) {
        for (const warmth of [-0.8, -0.3, 0.4]) {
          const value = fineReliefAt(rough, x, y, z, spot({ height, warmth, biome: 'highland' }))
          expect(value).toBeGreaterThanOrEqual(0)
          expect(value).toBeLessThanOrEqual(2.5)
        }
      }
    }
  })

  it('carries none at the shore, so the coastline does not move', () => {
    expect(fineReliefWeight(-0.1)).toBe(0)
    expect(fineReliefWeight(0)).toBe(0)
    expect(fineReliefWeight(0.02)).toBe(0)
    expect(fineReliefWeight(0.6)).toBeGreaterThan(fineReliefWeight(0.1))
  })

  it('draws dunes over dry lowland and none on a snowfield or at sea', () => {
    const planet = createPlanet(seed)
    expect(duneWeight(planet, spot({}))).toBeGreaterThan(0.9)
    expect(duneWeight({ ...planet, kind: 'arid' }, spot({ warmth: -0.2, moisture: 0.4 }))).toBe(1)
    expect(duneWeight(planet, spot({ warmth: -0.2, moisture: 0.4 }))).toBe(0)
    expect(duneWeight(planet, spot({ biome: 'snow' }))).toBe(0)
    expect(duneWeight(planet, spot({ height: -0.1 }))).toBe(0)
    expect(duneWeight(planet, spot({ height: 0.6 }))).toBe(0)
    // Dune country carries relief where crags would carry none.
    expect(reliefWeightAt(planet, spot({ height: 0.05 }))).toBeGreaterThan(
      fineReliefWeight(0.05) * 3,
    )
    expect(reliefWeightAt(planet, spot({ height: 0.005 }))).toBe(0)
  })

  it('is rougher on a rougher planet', () => {
    const smooth = createPlanet(seed, { water: 0.55, temperature: 0, roughness: 0, season: 0.25 })
    const rough = createPlanet(seed, { water: 0.55, temperature: 0, roughness: 1, season: 0.25 })
    expect(fineReliefAt(rough, 0.3, 0.4, 0.86)).toBeGreaterThan(
      fineReliefAt(smooth, 0.3, 0.4, 0.86),
    )
    const high = spot({ height: 0.92, biome: 'highland', warmth: 0.2, moisture: 0.3 })
    expect(fineReliefAt(rough, 0.3, 0.4, 0.86, high)).toBeGreaterThan(
      fineReliefAt(smooth, 0.3, 0.4, 0.86, high),
    )
  })

  it('repeats on the same seed and keeps low ground on the pre-ridge mix', () => {
    const planet = createPlanet(seed)
    const low = spot({ height: 0.1, warmth: 0.6, moisture: 0.55, biome: 'land' })
    // Height 0.1 is below the mountain mask and too moist for dunes, so
    // this is the lowland crag-and-grain mix. Pinned so a later edit cannot
    // quietly crumple the plains.
    expect(fineReliefAt(planet, 0.3, 0.4, 0.86, low).toFixed(8)).toMatchInlineSnapshot(
      `"0.28794106"`,
    )
    expect(fineReliefAt(planet, 0.3, 0.4, 0.86, low)).toBe(
      fineReliefAt(planet, 0.3, 0.4, 0.86, low),
    )
  })

  it('preserves cold lowland, seabed, drifts, dunes and molten relief outside the mountain pass', () => {
    const planet = createPlanet(seed)
    // Values measured from the pre-mountain source (85ac8c4), not the new
    // implementation. Smoothing the snow band must not spread into them.
    const cases: readonly [Partial<Surface>, boolean, number][] = [
      [{ height: 0.1, warmth: -0.26, biome: 'land', moisture: 0.55 }, false, 0.28581652192018653],
      [{ height: -0.1, warmth: -0.7, biome: 'sea-ice' }, false, 0.28581652192018653],
      [{ height: 0.1, warmth: -0.7, biome: 'snow' }, false, 0.5143322130528024],
      [{ height: 0.1, warmth: 0.85, biome: 'land' }, false, 0.3586880190519613],
      [{ height: 0.9, warmth: 0.6, biome: 'highland' }, true, 0.25895669003289573],
    ]
    for (const [surface, molten, expected] of cases) {
      expect(fineReliefAt({ ...planet, molten }, 0.3, 0.4, 0.86, spot(surface))).toBeCloseTo(
        expected,
        12,
      )
    }
  })

  it('raises a ridge spine on high ground and keeps it under snow', () => {
    const planet = createPlanet(seed, { water: 0.55, temperature: 0, roughness: 1, season: 0.25 })
    const land = spot({ height: 0.9, biome: 'highland', warmth: 0.15, moisture: 0.35 })
    const snow = spot({ height: 0.9, biome: 'snow', warmth: -0.7, moisture: 0.2 })
    const drift = spot({ height: 0.08, biome: 'snow', warmth: -0.7, moisture: 0.2 })
    const landValues = POINTS.map(([x, y, z]) => fineReliefAt(planet, x, y, z, land))
    const snowValues = POINTS.map(([x, y, z]) => fineReliefAt(planet, x, y, z, snow))
    const driftValues = POINTS.map(([x, y, z]) => fineReliefAt(planet, x, y, z, drift))
    const spread = (values: readonly number[]) => Math.max(...values) - Math.min(...values)
    // The spine moves from point to point. A drift sheet does not.
    expect(spread(landValues)).toBeGreaterThan(0.25)
    expect(spread(landValues)).toBeGreaterThan(spread(driftValues) * 1.5)
    // Snow on the same high ground follows the spine, not the lowland drifts.
    let agree = 0
    for (let i = 0; i < POINTS.length; i += 1) {
      const toLand = Math.abs((snowValues[i] ?? 0) - (landValues[i] ?? 0))
      const toDrift = Math.abs((snowValues[i] ?? 0) - (driftValues[i] ?? 0))
      if (toLand < toDrift) agree += 1
    }
    expect(agree).toBeGreaterThanOrEqual(4)
    // Reproducible highland points (roughness 1, height 0.9).
    expect(landValues[0]?.toFixed(6)).toMatchInlineSnapshot(`"0.448021"`)
    expect(snowValues[0]?.toFixed(6)).toMatchInlineSnapshot(`"0.489491"`)
    expect(driftValues[0]?.toFixed(6)).toMatchInlineSnapshot(`"0.514332"`)
  })

  it('changes continuously across the mountain mask and the snow band', () => {
    const planet = createPlanet(seed)
    const [x, y, z] = POINTS[0]
    let previous = fineReliefAt(planet, x, y, z, spot({ height: 0.12, warmth: 0.4, biome: 'land' }))
    for (let step = 1; step <= 20; step += 1) {
      const height = 0.12 + step * 0.04
      const next = fineReliefAt(planet, x, y, z, spot({ height, warmth: 0.4, biome: 'highland' }))
      expect(Math.abs(next - previous)).toBeLessThan(0.12)
      previous = next
    }
    previous = fineReliefAt(planet, x, y, z, spot({ height: 0.9, warmth: -0.5, biome: 'snow' }))
    for (let step = 1; step <= 16; step += 1) {
      const warmth = -0.5 + step * 0.05
      const next = fineReliefAt(
        planet,
        x,
        y,
        z,
        spot({ height: 0.9, warmth, biome: warmth < -0.3 ? 'snow' : 'highland' }),
      )
      expect(Math.abs(next - previous)).toBeLessThan(0.12)
      previous = next
    }
  })
})
