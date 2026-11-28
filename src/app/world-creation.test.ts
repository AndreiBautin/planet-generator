import { describe, expect, it } from 'vitest'

import { PLANET_KINDS, type PlanetKind } from '@/generation/kinds'
import { createPlanet, DEFAULT_DIALS, surfaceAt } from '@/generation/planet'
import { newSeed, parseSeed, type Seed } from '@/generation/seed'

import { linkFor, parseLink } from './link'
import { findSeedForKind, MAX_SEED_ATTEMPTS } from './world-creation'

function stream(): () => Seed {
  let n = 0
  return () => {
    n += 1
    return newSeed((bytes) => {
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = (n * 17 + i * 13) & 255
    })
  }
}

describe('findSeedForKind', () => {
  it('accepts the first matching candidate without consuming another seed', () => {
    const candidate = stream()()
    let draws = 0
    expect(
      findSeedForKind(createPlanet(candidate).kind, () => {
        draws += 1
        return candidate
      }),
    ).toBe(candidate)
    expect(draws).toBe(1)
  })
  it('returns a seed whose planet is each real kind', () => {
    const found = new Map<PlanetKind, Seed>()
    for (const kind of PLANET_KINDS) {
      const seed = findSeedForKind(kind, stream())
      expect(seed).toBeDefined()
      expect(createPlanet(seed as Seed).kind).toBe(kind)
      found.set(kind, seed as Seed)
    }
    expect(found.size).toBe(PLANET_KINDS.length)
  })

  it('takes the first draw for any and does not keep looking', () => {
    let draws = 0
    const seed = findSeedForKind('any', () => {
      draws += 1
      return newSeed((bytes) => {
        bytes.fill(draws)
      })
    })
    expect(draws).toBe(1)
    expect(seed).toBeDefined()
  })

  it('stops after the attempt cap when every draw is the wrong kind', () => {
    const wrong = parseSeed('2222222')
    expect(wrong).toBeDefined()
    const stuck = createPlanet(wrong as Seed).kind
    const wanted = PLANET_KINDS.find((kind) => kind !== stuck)
    expect(wanted).toBeDefined()
    let draws = 0
    const found = findSeedForKind(wanted as PlanetKind, () => {
      draws += 1
      return wrong as Seed
    })
    expect(found).toBeUndefined()
    expect(draws).toBe(MAX_SEED_ATTEMPTS)
    expect(MAX_SEED_ATTEMPTS).toBe(256)
  })

  it('keeps the kind and a surface sample through a link with other dials', () => {
    const seed = findSeedForKind('oceanic', stream())
    expect(seed).toBeDefined()
    const dials = { ...DEFAULT_DIALS, water: 0.82, temperature: -0.35, roughness: 0.2, season: 0.6 }
    const parsed = parseLink(linkFor(seed as Seed, dials))
    expect(parsed.seed).toBe(seed)
    expect(parsed.dials).toEqual(dials)
    const opened = createPlanet(parsed.seed as Seed, parsed.dials)
    const made = createPlanet(seed as Seed, dials)
    expect(opened.kind).toBe('oceanic')
    expect(opened.kind).toBe(made.kind)
    expect(surfaceAt(opened, 0.2, 0.9, 0.3).height).toBe(surfaceAt(made, 0.2, 0.9, 0.3).height)
  })
})
