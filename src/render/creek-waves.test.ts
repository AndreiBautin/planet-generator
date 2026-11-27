import { describe, expect, it } from 'vitest'

import { creekWaveAt } from './creek-waves'

const PEAK = 0.000018
const base = {
  travel: 0.0123,
  across: 0.0004,
  seconds: 7.3,
  depth: 0.001,
  strength: 1,
  speed: 1,
  spacing: 0,
}

/** Heights along a line of travel at a fixed across and time. */
function heights(over: Partial<typeof base>, from: number, step: number, count: number): number[] {
  return Array.from(
    { length: count },
    (_, i) => creekWaveAt({ ...base, ...over, travel: from + i * step }).height,
  )
}

function rms(values: readonly number[]): number {
  return Math.sqrt(values.reduce((sum, v) => sum + v * v, 0) / values.length)
}

function correlation(a: readonly number[], b: readonly number[]): number {
  let ab = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i += 1) {
    const x = a[i] ?? 0
    const y = b[i] ?? 0
    ab += x * y
    aa += x * x
    bb += y * y
  }
  return ab / Math.sqrt(aa * bb)
}

describe('creek mini waves', () => {
  it('stand within the peak bound, finite, and do stand', () => {
    let tallest = 0
    for (let i = 0; i < 4000; i += 1) {
      const wave = creekWaveAt({
        ...base,
        travel: i * 0.0000371,
        across: ((i * 7) % 13) * 0.00009,
        seconds: i * 0.173,
      })
      for (const v of [wave.height, wave.along, wave.across]) expect(Number.isFinite(v)).toBe(true)
      expect(Math.abs(wave.height)).toBeLessThanOrEqual(PEAK + 1e-15)
      tallest = Math.max(tallest, Math.abs(wave.height))
    }
    // Actual waves: most of the bound, far above the old 3e-6 heave cap.
    expect(tallest).toBeGreaterThan(PEAK * 0.6)
  })

  it('scale with depth, strength and speed, never past their bound', () => {
    for (let i = 0; i < 500; i += 1) {
      const at = { ...base, travel: i * 0.00011, seconds: i * 0.31 }
      const shallow = creekWaveAt({ ...at, depth: 0.00005, strength: 0.5, speed: 0.4 })
      expect(Math.abs(shallow.height)).toBeLessThanOrEqual(0.00005 * 0.14 * 0.5 * 0.4 + 1e-15)
      const fast = creekWaveAt({ ...at, strength: 3, speed: 5 })
      expect(Math.abs(fast.height)).toBeLessThanOrEqual(PEAK + 1e-15)
    }
  })

  it('lie still where masked: no strength, no current, dry or no depth', () => {
    for (const over of [
      { strength: 0 },
      { strength: -1 },
      { speed: 0 },
      { speed: -0.5 },
      { depth: 0 },
      { depth: -0.001 },
    ]) {
      for (let i = 0; i < 50; i += 1) {
        const wave = creekWaveAt({ ...base, ...over, travel: i * 0.0001, seconds: i })
        expect(wave).toEqual({ height: 0, along: 0, across: 0 })
      }
    }
  })

  it('lie still on malformed input', () => {
    for (const over of [
      { travel: Number.NaN },
      { across: Number.POSITIVE_INFINITY },
      { seconds: Number.NaN },
      { depth: Number.POSITIVE_INFINITY },
      { strength: Number.NaN },
      { speed: Number.NEGATIVE_INFINITY },
      { spacing: Number.NaN },
      { spacing: -0.0001 },
    ])
      expect(creekWaveAt({ ...base, ...over })).toEqual({ height: 0, along: 0, across: 0 })
  })

  it('carry their crests downstream, toward falling travel', () => {
    // A shift a quarter of the middle wavelength: the pattern a moment on
    // should match the present one read further upstream (higher travel).
    const rate = 0.0006
    const shift = 0.0002
    const dt = shift / rate
    const later = heights({ seconds: base.seconds + dt }, 0.01, 0.00001, 600)
    const upstream = heights({}, 0.01 + shift, 0.00001, 600)
    const downstream = heights({}, 0.01 - shift, 0.00001, 600)
    expect(correlation(later, upstream)).toBeGreaterThan(0.9)
    expect(correlation(later, downstream)).toBeLessThan(0.5)
  })

  it('do not shear over time: a slow current moves the same crests at the same rate', () => {
    const slow = heights({ speed: 0.3, seconds: 5000 }, 0.01, 0.00001, 400)
    const fast = heights({ speed: 1, seconds: 5000 }, 0.01, 0.00001, 400)
    expect(correlation(slow, fast)).toBeGreaterThan(0.999)
  })

  it('slope as their height does, along and across', () => {
    const h = 1e-8
    for (let i = 0; i < 200; i += 1) {
      const at = {
        ...base,
        travel: 0.003 + i * 0.0000913,
        across: -0.0005 + ((i * 11) % 17) * 0.00007,
        seconds: i * 0.47,
        spacing: (i % 5) * 0.00003,
      }
      const wave = creekWaveAt(at)
      const dS =
        (creekWaveAt({ ...at, travel: at.travel + h }).height -
          creekWaveAt({ ...at, travel: at.travel - h }).height) /
        (2 * h)
      const dA =
        (creekWaveAt({ ...at, across: at.across + h }).height -
          creekWaveAt({ ...at, across: at.across - h }).height) /
        (2 * h)
      const scale = (PEAK * (Math.PI * 2)) / 0.00045
      expect(Math.abs(wave.along - dS)).toBeLessThan(scale * 1e-4)
      expect(Math.abs(wave.across - dA)).toBeLessThan(scale * 1e-4)
    }
  })

  it('fade with coarse spacing, and are gone before four vertices a period', () => {
    const at = (spacing: number, speed = 1): number =>
      rms(heights({ spacing, speed }, 0.01, 0.0000137, 2000)) / Math.min(1, speed)
    let last = Number.POSITIVE_INFINITY
    for (const spacing of [0, 0.00005, 0.0001, 0.00015, 0.0002, 0.0003, 0.00035]) {
      const now = at(spacing)
      expect(now).toBeLessThanOrEqual(last + 1e-15)
      last = now
    }
    expect(at(0.0014 / 4)).toBe(0)
    // Slow water packs travel tighter, so the trains fade at a finer spacing.
    expect(at(0.0001, 0.3)).toBeLessThan(at(0.0001, 1) * 0.8)
    expect(at(0.0014 * 0.25 * 0.25, 0.1)).toBe(0)
  })

  it('keep their wavelength and rate as they fade: only the longest train is left', () => {
    // At this spacing only the 0.0014 train (crests tilted 0.25 across) is left.
    const spacing = 0.0002
    const period = 0.0014 * Math.hypot(1, 0.25)
    const frequency = 0.0006 / period
    for (let i = 0; i < 100; i += 1) {
      const at = { ...base, spacing, travel: 0.004 + i * 0.000037, seconds: i * 0.29 }
      const here = creekWaveAt(at).height
      expect(creekWaveAt({ ...at, travel: at.travel + period }).height).toBeCloseTo(here, 12)
      expect(creekWaveAt({ ...at, seconds: at.seconds + 1 / frequency }).height).toBeCloseTo(
        here,
        12,
      )
    }
    expect(rms(heights({ spacing }, 0.01, 0.0000137, 2000))).toBeGreaterThan(0)
  })

  it('are a pure function of their input', () => {
    const a = creekWaveAt({ ...base, seconds: 123.456 })
    creekWaveAt({ ...base, seconds: 9 })
    expect(creekWaveAt({ ...base, seconds: 123.456 })).toEqual(a)
  })
})
