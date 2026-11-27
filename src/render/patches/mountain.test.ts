import { describe, expect, it } from 'vitest'

import { createPlanet, surfaceAt, type Planet } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'

import { directionOn, patchAt, patchUv, type PatchKey, type Vec3 } from './cube'
import { alpineLook, alpineShare, floorRadiusAt, groundRadiusAt, samplePatch } from './patch-data'

/**
 * The mountains as the renderer draws them: the relief asset
 * (generation/relief.ts) run through the real patch sampler and the real
 * ground the glide flies over. Sites are the highest ground a
 * 20 000-point scan of each planet found, and lowland, dune and molten
 * patches from the same scan (control packet, demo-claude-02).
 */
const planetOf = (text: string): Planet => {
  const seed = parseSeed(text)
  if (seed === undefined) throw new Error(`test seed ${text} must parse`)
  return createPlanet(seed)
}

const temperate = planetOf('2257afq')
const frozen = planetOf('9tcwfzj')
const golden = planetOf('83tzj46')
const arid = planetOf('aaangxg')
const molten = planetOf('h999999')

const SUMMIT_2257: Vec3 = [-0.6392, 0.2966, 0.7096]
const SUMMIT_83T: Vec3 = [0.069, -0.8409, 0.5369]
const SUMMIT_9TC: Vec3 = [0.015, -0.0534, 0.9985]
const SEGMENTS = 32
const SIDE = SEGMENTS + 1

const radius = (array: Float32Array, v: number): number =>
  Math.hypot(array[v * 3] ?? 0, array[v * 3 + 1] ?? 0, array[v * 3 + 2] ?? 0)

const directionOf = (key: PatchKey, i: number, j: number): Vec3 => {
  const [u, v] = patchUv(key, i / SEGMENTS, j / SEGMENTS)
  return directionOn(key.face, u, v)
}

/** A cheap digest of a patch's typed arrays, exact to the bit. */
const digest = (arrays: readonly Float32Array[]): string => {
  let hash = 0x811c9dc5
  for (const array of arrays) {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0
  }
  return hash.toString(16)
}

describe('mountains as drawn', () => {
  const sites: readonly (readonly [string, Planet, Vec3, number])[] = [
    ['2257afq summit, close', temperate, SUMMIT_2257, 9],
    ['2257afq summit, medium', temperate, SUMMIT_2257, 7],
    ['83tzj46 summit, close', golden, SUMMIT_83T, 9],
    ['9tcwfzj summit, close', frozen, SUMMIT_9TC, 9],
  ]

  it.each(sites)(
    '%s: every vertex stands on the ground the glide and dive sample',
    (_, planet, at, level) => {
      const key = patchAt(at, level)
      const patch = samplePatch(planet, key, SEGMENTS)
      let checked = 0
      for (let j = 0; j <= SEGMENTS; j += 1) {
        for (let i = 0; i <= SEGMENTS; i += 1) {
          const drawn = radius(patch.positions, j * SIDE + i)
          const floor = floorRadiusAt(planet, directionOf(key, i, j))
          // A river cuts its bed below the ground; nothing stands above it.
          expect(drawn).toBeLessThanOrEqual(floor + 2e-6)
          if (floor - drawn < 2e-6) checked += 1
        }
      }
      // Rivers are few on a summit: almost all of it is the bare ground.
      expect(checked).toBeGreaterThan(SIDE * SIDE * 0.9)
    },
  )

  it.each(sites)('%s: stays finite and within its band', (_, planet, at, level) => {
    const patch = samplePatch(planet, patchAt(at, level), SEGMENTS)
    for (const array of [patch.positions, patch.normals, patch.colours, patch.pattern]) {
      expect(array.every(Number.isFinite)).toBe(true)
    }
    expect(patch.pattern.every((w) => w >= 0 && w <= 1)).toBe(true)
    expect(patch.colours.every((c) => c >= 0 && c < 1.6)).toBe(true)
    // The relief band (relief.test.ts: under 2.5) on the highest ground
    // there is, lifted as the patches lift it.
    const ceiling = 1 + (1.3 + 2.5 * 0.2) * planet.relief * 0.7 + 0.003
    for (let v = 0; v < SIDE * SIDE; v += 1) {
      expect(radius(patch.positions, v)).toBeGreaterThan(1)
      expect(radius(patch.positions, v)).toBeLessThan(ceiling)
    }
  })

  it('draws a range rather than a smooth hill: a snowy close summit has faces steep enough for rock', () => {
    const patch = samplePatch(frozen, patchAt(SUMMIT_9TC, 9), SEGMENTS)
    let steep = 0
    for (let v = 0; v < SIDE * SIDE; v += 1) {
      const r = radius(patch.positions, v)
      const up =
        ((patch.normals[v * 3] ?? 0) * (patch.positions[v * 3] ?? 0) +
          (patch.normals[v * 3 + 1] ?? 0) * (patch.positions[v * 3 + 1] ?? 0) +
          (patch.normals[v * 3 + 2] ?? 0) * (patch.positions[v * 3 + 2] ?? 0)) /
        r
      if (1 - up > 0.06) steep += 1
    }
    // Before the mountain asset the drifts on this snowfield discarded the
    // ridges: none of it was steeper than the rock threshold (0.6 after).
    expect(steep / (SIDE * SIDE)).toBeGreaterThan(0.3)
  })

  it('agrees with its neighbour along a shared edge across a range: shape, snow, stone and colour', () => {
    const key = patchAt(SUMMIT_83T, 9)
    const left = samplePatch(golden, key, SEGMENTS)
    const right = samplePatch(golden, { ...key, x: key.x + 1 }, SEGMENTS)
    for (let j = 0; j <= SEGMENTS; j += 1) {
      const mine = j * SIDE + SEGMENTS
      const theirs = j * SIDE
      expect(radius(left.positions, mine)).toBeCloseTo(radius(right.positions, theirs), 6)
      for (let k = 0; k < 4; k += 1) {
        expect(left.pattern[mine * 4 + k]).toBeCloseTo(right.pattern[theirs * 4 + k] ?? 0, 3)
        expect(left.coarsePattern[mine * 4 + k]).toBeCloseTo(
          right.coarsePattern[theirs * 4 + k] ?? 0,
          3,
        )
      }
      for (let k = 0; k < 3; k += 1) {
        expect(left.colours[mine * 3 + k]).toBeCloseTo(right.colours[theirs * 3 + k] ?? 0, 3)
        expect(left.coarseColours[mine * 3 + k]).toBeCloseTo(
          right.coarseColours[theirs * 3 + k] ?? 0,
          3,
        )
      }
    }
  })

  it('lays the mesh close enough to the sampled ground that a glide at its clearance clears it', () => {
    // The drawn mesh runs straight between vertices; in a gully it stands
    // above the true ground. Over the finest ground a glide flies over, it
    // must stand above it by less than the glide's clearance (0.0025).
    for (const [planet, at, level] of [
      [golden, SUMMIT_83T, 8],
      [golden, SUMMIT_83T, 9],
      [frozen, SUMMIT_9TC, 9],
    ] as const) {
      const key = patchAt(at, level)
      const patch = samplePatch(planet, key, SEGMENTS)
      let worst = 0
      for (let j = 0; j <= SEGMENTS; j += 1) {
        for (let i = 0; i < SEGMENTS; i += 1) {
          const a = j * SIDE + i
          const mid = (radius(patch.positions, a) + radius(patch.positions, a + 1)) / 2
          const [u, v] = patchUv(key, (i + 0.5) / SEGMENTS, j / SEGMENTS)
          worst = Math.max(worst, mid - groundRadiusAt(planet, directionOn(key.face, u, v)))
        }
      }
      expect(worst).toBeLessThan(0.0025)
    }
  })
})

describe('the mountain materials', () => {
  it('lays snow in the hollows of a range and bares its crests, from the relief alone', () => {
    const surface = surfaceAt(temperate, ...SUMMIT_2257)
    expect(surface.biome).toBe('snow')
    const base = { canopy: 0, sand: 0, snow: 1, stone: 0 }
    const gully = alpineLook(temperate, surface, 0.1, 0, base)
    const crest = alpineLook(temperate, surface, 1.6, 0, base)
    expect(gully.snow).toBeCloseTo(1, 6)
    expect(crest.snow).toBeLessThan(0.6)
    // What snow leaves is stone, not grass.
    expect(crest.snow + crest.stone).toBeCloseTo(1, 6)
  })

  it('holds snow a little below the snow line in a cold hollow, and none on a steep face or in a wood', () => {
    const surface = {
      ...surfaceAt(temperate, ...SUMMIT_2257),
      biome: 'highland',
      warmth: -0.25,
    } as const
    const open = { canopy: 0, sand: 0, snow: 0, stone: 0.4 }
    expect(alpineLook(temperate, surface, 0.1, 0, open).snow).toBeGreaterThan(0.5)
    expect(alpineLook(temperate, surface, 0.1, 0.3, open).snow).toBe(0)
    expect(alpineLook(temperate, surface, 0.1, 0, { ...open, canopy: 1 }).snow).toBe(0)
    // Warm ground holds none however sheltered.
    expect(alpineLook(temperate, { ...surface, warmth: 0.1 }, 0.1, 0, open).snow).toBe(0)
  })

  it('moves smoothly with the relief and the cold, so the snow edge does not step across a range', () => {
    const surface = surfaceAt(temperate, ...SUMMIT_2257)
    const base = { canopy: 0, sand: 0, snow: 0.9, stone: 0.1 }
    const snowAt = (fine: number, warmth: number): number =>
      alpineLook(temperate, { ...surface, warmth }, fine, 0.02, base).snow
    // A step of a thousandth in either never moves the snow by more than a
    // continuous slope can: a jump anywhere would show as one big change.
    for (let fine = 0; fine <= 2.5; fine += 0.001) {
      expect(Math.abs(snowAt(fine + 0.001, -0.6) - snowAt(fine, -0.6))).toBeLessThan(0.005)
    }
    const open = { canopy: 0, sand: 0, snow: 0, stone: 0.3 }
    for (let warmth = -0.4; warmth <= 0; warmth += 0.001) {
      const a = alpineLook(temperate, { ...surface, biome: 'highland', warmth }, 0.2, 0, open).snow
      const b = alpineLook(
        temperate,
        { ...surface, biome: 'highland', warmth: warmth + 0.001 },
        0.2,
        0,
        open,
      ).snow
      expect(Math.abs(b - a)).toBeLessThan(0.02)
    }
  })

  it('paints a snowy summit as snow and its bare rock greyer than the palette', () => {
    const key = patchAt(SUMMIT_83T, 9)
    const patch = samplePatch(golden, key, SEGMENTS)
    let snowy = 0
    let snowyLight = 0
    let rocky = 0
    let rockySpread = 0
    for (let v = 0; v < SIDE * SIDE; v += 1) {
      const r = patch.colours[v * 3] ?? 0
      const g = patch.colours[v * 3 + 1] ?? 0
      const b = patch.colours[v * 3 + 2] ?? 0
      const snow = patch.pattern[v * 4 + 2] ?? 0
      const stone = patch.pattern[v * 4 + 3] ?? 0
      if (snow > 0.8) {
        snowy += 1
        snowyLight += (r + g + b) / 3
      } else if (stone > 0.6) {
        rocky += 1
        rockySpread += (Math.max(r, g, b) - Math.min(r, g, b)) / Math.max(r, g, b, 1e-6)
      }
    }
    expect(snowy).toBeGreaterThan(0)
    expect(rocky).toBeGreaterThan(0)
    // The pinned colour of a high snowfield is mostly the highland palette
    // (sRGB 0.42, 0.35, 0.27 here: about 0.12 in linear light); snow drawn
    // on it is much brighter.
    expect(snowyLight / snowy).toBeGreaterThan(0.45)
    // The palette's highland is about half as saturated again as this.
    expect(rockySpread / rocky).toBeLessThan(0.35)
  })
})

describe('everything that is not a mountain', () => {
  it('is no mountain: the sea, the lowland and every molten world', () => {
    const lowland = surfaceAt(golden, ...directionOf({ face: 4, level: 7, x: 22, y: 102 }, 16, 16))
    expect(alpineShare(golden, lowland)).toBe(0)
    expect(alpineShare(molten, surfaceAt(molten, -0.483, -0.3722, 0.7926))).toBe(0)
    expect(alpineShare(golden, { ...lowland, height: -0.1 })).toBe(0)
  })

  // Digests of patches drawn by the renderer before the mountain pass
  // (85ac8c4): a lowland, a dune sea and molten lowland, all clear of the
  // snow line and of the mountain mask. relief.test.ts also guards cold
  // lowland near the snow line against the pre-mountain relief values.
  // The mountain work may move none of them by a bit.
  const unchanged: readonly (readonly [string, Planet, PatchKey, string])[] = [
    ['temperate lowland', golden, { face: 4, level: 7, x: 22, y: 102 }, '492f42a4'],
    ['arid dune sea', arid, { face: 2, level: 7, x: 7, y: 37 }, '8de176ad'],
    ['molten lowland', molten, { face: 2, level: 7, x: 45, y: 116 }, 'd9b2beb1'],
  ]
  it.each(unchanged)('draws the %s exactly as before', (_, planet, key, expected) => {
    const patch = samplePatch(planet, key, SEGMENTS)
    expect(
      digest([
        patch.positions,
        patch.normals,
        patch.colours,
        patch.pattern,
        patch.coarsePositions,
        patch.coarseColours,
        patch.ground,
      ]),
    ).toBe(expected)
  })
})
