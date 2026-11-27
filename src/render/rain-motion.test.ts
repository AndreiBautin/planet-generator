import { describe, expect, it } from 'vitest'

import {
  RAIN_DROPS,
  approachRainStrength,
  densityFade,
  dropAt,
  dropLook,
  edgeFade,
  emptyLayers,
  lifeFade,
  rainDrift,
  rainLayers,
} from './rain-motion'

type Vec3 = [number, number, number]
const dot = (a: readonly number[], b: readonly number[]): number =>
  (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0)
const length = (a: readonly number[]): number => Math.sqrt(dot(a, a))
const unit = (a: Vec3): Vec3 => {
  const l = length(a)
  return [a[0] / l, a[1] / l, a[2] / l]
}

const BOX = 0.012
const eye: Vec3 = [0.3, 0.8, 0.52]
const up = unit(eye)
const drift = rainDrift(up, [0, 0, 0])

/** A time inside one life of `drop`, `life` through it, found by stepping. */
function lifeAt(drop: number, want: number): number {
  for (let t = 100; t < 104; t += 0.0005)
    if (Math.abs(dropAt(drop, t, eye, up, drift, BOX).life - want) < 0.002) return t
  throw new Error('no such life')
}

describe('rain drops', () => {
  it('keep world fall speed when the near plane widens the volume', () => {
    const velocities: number[] = []
    for (const box of [BOX / Math.sqrt(2), BOX * Math.sqrt(2), BOX * 8]) {
      const a = dropAt(17, 0.41, [0, 0, 0], [0, 1, 0], [0.1, 0, 0], box)
      const b = dropAt(17, 0.4101, [0, 0, 0], [0, 1, 0], [0.1, 0, 0], box)
      expect(b.life).toBeGreaterThan(a.life)
      velocities.push((b.offset[1] - a.offset[1]) / 0.0001)
    }
    expect(velocities[0]).toBeLessThan(0)
    for (const velocity of velocities) expect(velocity).toBeCloseTo(velocities[0] ?? 0, 10)
  })

  it('ease weather changes equally at different frame rates and settle in both directions', () => {
    let fine = 0
    for (let frame = 0; frame < 60; frame += 1) fine = approachRainStrength(fine, 1, 1 / 60)
    expect(fine).toBeCloseTo(approachRainStrength(0, 1, 1), 12)
    expect(fine).toBeGreaterThan(0.9)
    expect(fine).toBeLessThan(1)
    expect(approachRainStrength(1, 0, 1)).toBeCloseTo(1 - fine, 12)
    expect(approachRainStrength(0.4, 1, 0)).toBeCloseTo(0.4)
    expect(approachRainStrength(0.4, 1, -1)).toBeCloseTo(0.4)
    expect(approachRainStrength(0.4, 1, NaN)).toBeCloseTo(0.4)
  })

  it('fall down the local up through a life, never up', () => {
    for (const drop of [0, 1, 17, 999, RAIN_DROPS - 1]) {
      const start = lifeAt(drop, 0.2)
      let last = Infinity
      for (let k = 0; k < 20; k += 1) {
        const place = dropAt(drop, start + k * 0.02, eye, up, drift, BOX)
        if (place.life < 0.2 || place.life > 0.9) break
        const height = dot(place.offset, up)
        // Wraps happen only past the edge, where the drop is unseen; within a
        // seen stretch the height only ever goes down.
        if (edgeFade(length(place.offset), BOX) > 0) expect(height).toBeLessThan(last)
        last = height
      }
    }
  })

  it('stand still in the world as the eye moves: the rain is not a cage', () => {
    const t = 250.37
    const moved: Vec3 = [eye[0] + 0.0011, eye[1] - 0.0007, eye[2] + 0.0004]
    const movedUp = unit(moved)
    const movedDrift = rainDrift(movedUp, [0, 0, 0])
    let compared = 0
    for (let drop = 0; drop < 400; drop += 1) {
      const a = dropAt(drop, t, eye, up, drift, BOX).offset
      const b = dropAt(drop, t, moved, movedUp, movedDrift, BOX).offset
      const worldA = a.map((v, i) => v + (eye[i] ?? 0))
      const worldB = b.map((v, i) => v + (moved[i] ?? 0))
      const apart = length(worldA.map((v, i) => v - (worldB[i] ?? 0)))
      // The same copy of the drop, unless it wrapped to another lattice copy.
      if (apart < BOX * 0.5) {
        compared += 1
        // Only the turn of the up over the move shifts it, by a fraction of the move.
        expect(apart).toBeLessThan(0.0013 * 0.02)
      }
    }
    expect(compared).toBeGreaterThan(300)
  })

  it('are drawn at the copy nearest the eye, inside the half box', () => {
    for (let drop = 0; drop < 500; drop += 1) {
      const { offset, life } = dropAt(drop, 31.4 + drop * 0.01, eye, up, drift, BOX)
      for (const v of offset) expect(Math.abs(v)).toBeLessThanOrEqual(BOX * 0.5 + 1e-12)
      expect(life).toBeGreaterThanOrEqual(0)
      expect(life).toBeLessThan(1)
    }
  })

  it('start each life somewhere new', () => {
    const before = dropAt(5, lifeAt(5, 0.995), eye, up, drift, BOX)
    const after = dropAt(5, lifeAt(5, 0.995) + 0.01, eye, up, drift, BOX)
    expect(after.life).toBeLessThan(0.05)
    expect(length(before.offset.map((v, i) => v - (after.offset[i] ?? 0)))).toBeGreaterThan(
      BOX * 0.05,
    )
  })

  it('fade out at both ends of a life, at the cube faces and below their rank', () => {
    expect(lifeFade(0)).toBe(0)
    expect(lifeFade(1)).toBe(0)
    expect(lifeFade(0.5)).toBe(1)
    // Where a drop wraps to the far side of the box it is unseen.
    expect(edgeFade(BOX * 0.5, BOX)).toBe(0)
    expect(edgeFade(BOX * 0.1, BOX)).toBe(1)
    expect(densityFade(0.6, 0.3)).toBe(0)
    expect(densityFade(0.1, 1)).toBe(1)
    // The shower thickens steadily: the share drawn rises with the strength,
    // a little behind it (1.15 s − 0.075, the soft step's middle).
    for (const strength of [0.25, 0.5, 0.75]) {
      let drawn = 0
      for (let drop = 0; drop < RAIN_DROPS; drop += 1)
        drawn += densityFade(dropLook(drop).rank, strength)
      expect(Math.abs(drawn / RAIN_DROPS - (strength * 1.15 - 0.075))).toBeLessThan(0.03)
    }
  })

  it('vary in look within bounds, half in each layer', () => {
    let second = 0
    for (let drop = 0; drop < RAIN_DROPS; drop += 1) {
      const look = dropLook(drop)
      expect(look.bright).toBeGreaterThanOrEqual(0.45)
      expect(look.bright).toBeLessThanOrEqual(1)
      expect(look.length).toBeLessThan(0.05)
      second += look.layer
    }
    expect(second).toBe(RAIN_DROPS / 2)
  })
})

describe('rainDrift', () => {
  it('lies along the ground, gentle, and calm at a pole', () => {
    for (const at of [[1, 0, 0], [0.2, 0.5, -0.8], [-0.6, -0.3, 0.1], up] as Vec3[]) {
      const u = unit(at)
      const d = rainDrift(u, [0, 0, 0])
      expect(Math.abs(dot(d, u))).toBeLessThan(1e-12)
      expect(length(d)).toBeLessThan(0.25)
    }
    expect(length(rainDrift([0, 1, 0], [0, 0, 0]))).toBeLessThan(1e-12)
    // Not calm everywhere: the rain slants at the equator.
    expect(length(rainDrift([1, 0, 0], [0, 0, 0]))).toBeGreaterThan(0.1)
  })
})

describe('rainLayers', () => {
  it('weigh to one and change a box only while it is unseen', () => {
    const layers = emptyLayers()
    let last: [number, number] | undefined
    let lastWeight: [number, number] = [0, 0]
    for (let near = 0; near < 0.02; near += 0.00001) {
      rainLayers(near, layers)
      expect(layers.weight[0] + layers.weight[1]).toBeCloseTo(1, 9)
      if (last !== undefined) {
        for (const i of [0, 1] as const) {
          if (layers.box[i] !== last[i]) {
            expect(layers.weight[i]).toBeLessThan(0.01)
            expect(lastWeight[i]).toBeLessThan(0.01)
          }
        }
      }
      last = [layers.box[0], layers.box[1]]
      lastWeight = [layers.weight[0], layers.weight[1]]
    }
  })

  it('share the weight at the ground and widen past the near plane high up', () => {
    const low = rainLayers(0.0005, emptyLayers())
    expect(low.weight[0]).toBeCloseTo(0.5, 9)
    const high = rainLayers(0.006, emptyLayers())
    const seen = high.weight[0] > high.weight[1] ? high.box[0] : high.box[1]
    // The box most seen stands several near planes across.
    expect(seen).toBeGreaterThan(0.006 * 4)
  })
})
