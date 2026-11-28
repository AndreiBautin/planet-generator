import { describe, expect, it } from 'vitest'

import type { V3 } from '@/game/frame'
import { boxDistanceOf } from '@/game/shape'

import {
  eyeOf,
  facing,
  look,
  restingBody,
  stepBody,
  type Body,
  type Field,
  type Intent,
} from './walk'

const still: Intent = { forward: 0, strafe: 0, jump: false, sprint: false, rise: 0, fly: false }
const pace = { flySpeed: 10 }
const flat: Field = (p) => p[1]
const run = (field: Field, intent: Intent, seconds: number, start: V3 = [0, 0, 0]) => {
  let body = { ...restingBody(start), grounded: true }
  for (let t = 0; t < seconds; t += 0.05) body = stepBody(body, intent, 0.05, field, pace)
  return body
}

describe('a body on foot', () => {
  it('falls onto the ground and stands on it', () => {
    const body = run(flat, still, 3, [0, 10, 0])
    expect(body.at[1]).toBeCloseTo(0, 1)
    expect(body.grounded).toBe(true)
  })

  it('walks forward at a walking pace, and faster sprinting', () => {
    const walked = run(flat, { ...still, forward: 1 }, 2)
    expect(walked.at[2]).toBeGreaterThan(6)
    expect(walked.at[2]).toBeLessThan(9)
    const sprinted = run(flat, { ...still, forward: 1, sprint: true }, 2)
    expect(sprinted.at[2]).toBeGreaterThan(walked.at[2])
  })

  it('climbs a slope and follows it down without flying off', () => {
    const slope: Field = (p) => p[1] - p[2] * 0.4
    const up = run(slope, { ...still, forward: 1 }, 3)
    expect(up.at[1]).toBeCloseTo(up.at[2] * 0.4, 0)
    expect(up.grounded).toBe(true)
  })

  it('is stopped by a wall', () => {
    const wall: Field = (p) => Math.min(p[1], boxDistanceOf('wall', [0, 0, 4], 0, p))
    const body = run(wall, { ...still, forward: 1 }, 3)
    expect(body.at[2]).toBeLessThan(4 - 0.1 - 0.3)
  })

  it('jumps, and stands on a built floor', () => {
    const floor: Field = (p) => Math.min(p[1], boxDistanceOf('floor', [0, 0, 0], 0, p))
    const body = run(floor, still, 1, [0, 1, 0])
    expect(body.at[1]).toBeCloseTo(0.2, 1)
    let jumping = { ...body }
    jumping = stepBody(jumping, { ...still, jump: true }, 0.05, floor, pace)
    expect(jumping.velocity[1]).toBeGreaterThan(3)
  })

  it('flies where it looks, without falling', () => {
    let body = look(restingBody([0, 5, 0]), 0, 0.5)
    for (let t = 0; t < 2; t += 0.05)
      body = stepBody(body, { ...still, forward: 1, fly: true }, 0.05, flat, pace)
    expect(body.at[1]).toBeGreaterThan(10)
    expect(body.at[2]).toBeGreaterThan(10)
    expect(facing(body)[1]).toBeCloseTo(Math.sin(0.5))
  })

  it('floats in deep water rather than walking the bed', () => {
    let body = restingBody([0, -5, 0])
    for (let t = 0; t < 4; t += 0.05)
      body = stepBody(body, still, 0.05, (p) => p[1] + 6, pace, { level: 0 })
    expect(body.swimming).toBe(true)
    expect(body.at[1]).toBeGreaterThan(-1.6)
  })

  it('holds an afloat eye over the water at once, even falling in deep', () => {
    // Fallen in at speed, feet five metres under the surface, the bed at eight.
    let body: Body = { ...restingBody([0, -5, 0]), velocity: [0, -20, 0] }
    body = stepBody(body, still, 1 / 30, (p) => p[1] + 8, pace, { level: 0 })
    expect(body.swimming).toBe(true)
    expect(eyeOf(body)[1]).toBeGreaterThan(0.1)
    // And a swimmer is never pulled under while floating on.
    for (let t = 0; t < 3; t += 1 / 30) {
      body = stepBody(body, still, 1 / 30, (p) => p[1] + 8, pace, { level: 0 })
      expect(eyeOf(body)[1]).toBeGreaterThan(0.1)
    }
  })

  it('still flies out of the water and walks out of the shallows', () => {
    let body = restingBody([0, -1.5, 0])
    for (let t = 0; t < 1; t += 1 / 30)
      body = stepBody(body, { ...still, fly: true, rise: 1 }, 1 / 30, (p) => p[1] + 8, pace, {
        level: 0,
      })
    expect(body.swimming).toBe(false)
    expect(body.at[1]).toBeGreaterThan(0)
    // Half a metre of water over firm ground: standing, not swimming.
    let wading = restingBody([0, 0, 0])
    for (let t = 0; t < 1; t += 1 / 30)
      wading = stepBody(wading, still, 1 / 30, (p) => p[1], pace, { level: 0.5 })
    expect(wading.swimming).toBe(false)
    expect(wading.grounded).toBe(true)
  })
})
