import { describe, expect, it } from 'vitest'

import {
  allowedSpeed,
  clearDrop,
  FLOOR_WAIT,
  startDescent,
  stepDescent,
  TOUCH_SPEED,
  type Descent,
} from './landing'

/** Fly a descent from `height` over a floor `floor(t)` at 60 frames a second. */
function fly(height: number, floor: (t: number) => number = () => 0, frame = 1 / 60) {
  let descent: Descent = startDescent(height)
  let feet = height
  let t = 0
  let top = 0
  let jolt = 0
  let last = 0
  const path: number[] = []
  while (t < 60) {
    const before = descent.speed
    const step = stepDescent(descent, feet - floor(t), frame)
    feet -= step.drop
    t += frame
    path.push(feet)
    if (step.landed) {
      return { t, feet, top, jolt, impact: before, path, floor: floor(t) }
    }
    top = Math.max(top, step.descent.speed)
    jolt = Math.max(jolt, Math.abs(step.descent.speed - before) / frame)
    descent = step.descent
    last = feet
  }
  throw new Error(`never landed from ${String(height)}: at ${String(last)}`)
}

describe('a requested landing', () => {
  it('comes down from every glide height to the floor, without going under it', () => {
    for (const height of [3, 40, 160, 600, 1200]) {
      const run = fly(height)
      expect(run.feet).toBeCloseTo(0, 6)
      expect(Math.min(...run.path)).toBeGreaterThanOrEqual(-1e-9)
      // Always downward: never bouncing back up.
      for (let k = 1; k < run.path.length; k += 1)
        expect(run.path[k]).toBeLessThanOrEqual((run.path[k - 1] ?? 0) + 1e-9)
    }
  })

  it('takes a few seconds whatever the height, not a long wait in the sky', () => {
    expect(fly(40).t).toBeLessThan(6)
    expect(fly(160).t).toBeLessThan(7)
    expect(fly(1200).t).toBeLessThan(10)
    expect(fly(3).t).toBeLessThan(2.5)
  })

  it('meets the floor at a walking pace, with bounded speed and braking', () => {
    for (const height of [40, 160, 1200]) {
      const run = fly(height)
      const brake = startDescent(height).brake
      // Going no faster than a step down as it arrives.
      // (the speed entering its final frame, a few centimetres up).
      expect(run.impact).toBeLessThan(allowedSpeed(0.12, 5))
      expect(run.impact).toBeGreaterThanOrEqual(TOUCH_SPEED)
      expect(run.top).toBeLessThanOrEqual(allowedSpeed(height, brake))
      // Speed changes no faster than the braking planned (plus a frame's rounding).
      expect(run.jolt).toBeLessThanOrEqual(brake * 1.5 + 1e-6)
    }
    expect(fly(40).top).toBeLessThan(25)
    expect(startDescent(1e9).brake).toBe(60)
    expect(startDescent(Number.NaN).brake).toBe(8)
  })

  it('brakes sooner, still without passing through, when a roof appears below', () => {
    // A floor that rises to 20 m four seconds in, under a descent from 160 m.
    const run = fly(160, (t) => (t > 1.5 ? 20 : 0))
    expect(run.floor).toBe(20)
    expect(run.feet).toBeCloseTo(20, 6)
    expect(Math.min(...run.path)).toBeGreaterThanOrEqual(20 - 1e-9)
  })

  it('stops at once when it is already standing', () => {
    const step = stepDescent(startDescent(0), 0.01, 1 / 60)
    expect(step).toMatchObject({ landed: true, lost: false, drop: 0.01 })
    expect(stepDescent(startDescent(5), -0.3, 1 / 60)).toMatchObject({ landed: true, drop: 0 })
  })

  it('slows to a hover over undrawn ground, and gives up rather than hang there', () => {
    let descent: Descent = { ...startDescent(100), speed: 20 }
    let fallen = 0
    let lost = false
    let t = 0
    while (!lost && t < 10) {
      const step = stepDescent(descent, undefined, 1 / 60)
      fallen += step.drop
      descent = step.descent
      lost = step.lost
      t += 1 / 60
    }
    expect(lost).toBe(true)
    expect(t).toBeGreaterThanOrEqual(FLOOR_WAIT - 1e-9)
    expect(t).toBeLessThan(FLOOR_WAIT + 0.05)
    expect(descent.speed).toBe(0)
    // 20 m/s braked at 12.5 m/s²: 16 m, and no further.
    expect(fallen).toBeCloseTo((20 * 20) / (2 * descent.brake), 0)
    // Seeing the floor again starts the wait over.
    expect(stepDescent(descent, 50, 1 / 60).descent.unseen).toBe(0)
  })

  it('ignores a bad time step', () => {
    const d = startDescent(50)
    expect(stepDescent(d, 50, Number.NaN).drop).toBe(0)
    expect(stepDescent(d, 50, -1).drop).toBe(0)
    // A stalled tab's long frame moves at most a quarter second.
    expect(stepDescent(d, 50, 10).drop).toBeLessThan(allowedSpeed(50, d.brake) * 0.25)
  })
})

describe('the body against the solid', () => {
  const RADIUS = 0.32
  const ground = (p: readonly [number, number, number]): number => p[1]

  it('drops all the way through open air', () => {
    expect(clearDrop(ground, [0, 30, 0], 10, RADIUS)).toBe(10)
    expect(clearDrop(ground, [0, 30, 0], 0, RADIUS)).toBe(0)
  })

  it('stops the lowest sphere on the ground', () => {
    const d = clearDrop(ground, [0, 2, 0], 10, RADIUS)
    expect(d).toBeCloseTo(2, 3)
    expect(d).toBeLessThanOrEqual(2)
  })

  it('does not step over a thin roof the floor did not know about', () => {
    // A 0.2 m slab from 5.0 to 5.2 m over open ground.
    const roof = (p: readonly [number, number, number]): number =>
      Math.min(p[1], Math.max(p[1] - 5.2, 5 - p[1]))
    const d = clearDrop(roof, [0, 8, 0], 6, RADIUS)
    expect(d).toBeCloseTo(2.8, 3)
    expect(d).toBeLessThanOrEqual(2.8)
  })

  it('does not move a body already touching', () => {
    expect(clearDrop(ground, [0, -0.1, 0], 3, RADIUS)).toBe(0)
  })
})
