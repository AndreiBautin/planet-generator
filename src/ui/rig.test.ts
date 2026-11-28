import { describe, expect, it } from 'vitest'

import { fixedClock } from '@/app/clock'
import { SEA_RADIUS } from '@/render/water'

import { createRig } from './rig'
import type { Vec3 } from './glide'

/** Fly the rig for `seconds`, a frame at a time; the eye's distance from the centre at each frame. */
function flyFor(
  rig: ReturnType<typeof createRig>,
  clock: ReturnType<typeof fixedClock>,
  seconds: number,
): number[] {
  const eyes: number[] = []
  for (let t = 0; t < seconds; t += 1 / 30) {
    clock.advance(1000 / 30)
    const eye = rig.view().surface?.eye
    if (eye !== undefined) eyes.push(Math.hypot(...eye))
  }
  return eyes
}

describe('under the sea', () => {
  const start = (): {
    rig: ReturnType<typeof createRig>
    clock: ReturnType<typeof fixedClock>
  } => {
    const clock = fixedClock(0)
    // Sea everywhere: the surface is the ground the air flies over.
    const rig = createRig(clock, () => () => SEA_RADIUS)
    rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    flyFor(rig, clock, 3)
    return { rig, clock }
  }

  it('goes under deep water and stays under the surface', () => {
    const { rig, clock } = start()
    expect(rig.submerge(() => SEA_RADIUS - 0.015)).toBe(true)
    const eyes = flyFor(rig, clock, 4)
    expect(eyes.at(-1) ?? 2).toBeLessThan(SEA_RADIUS)
    expect(eyes.at(-1) ?? 0).toBeGreaterThan(SEA_RADIUS - 0.015)
  })

  it('will not dive into a lagoon', () => {
    const { rig } = start()
    expect(rig.submerge(() => SEA_RADIUS - 0.002)).toBe(false)
    expect(rig.submerged()).toBe(false)
  })

  it('dives into a warm sea, where the reefs are', () => {
    // Warm seas run 0.006 to 0.008 deep; refusing them hid the coral from below.
    const { rig } = start()
    expect(rig.submerge(() => SEA_RADIUS - 0.0065)).toBe(true)
  })

  it('comes up by itself where the water grows shallow, and says so', () => {
    const { rig, clock } = start()
    let depth = 0.015
    rig.submerge(() => SEA_RADIUS - depth)
    flyFor(rig, clock, 3)
    const told: boolean[] = []
    rig.onSurface((shallow) => told.push(shallow))
    depth = 0.002
    const eyes = flyFor(rig, clock, 4)
    expect(rig.submerged()).toBe(false)
    expect(told).toEqual([true])
    // Up into the air again, not left under the surface.
    expect(eyes.at(-1) ?? 0).toBeGreaterThan(SEA_RADIUS)
  })

  it('crosses the surface without a jump, either way', () => {
    const { rig, clock } = start()
    const before = flyFor(rig, clock, 0.1)
    rig.submerge(() => SEA_RADIUS - 0.015)
    const down = [...before.slice(-1), ...flyFor(rig, clock, 4)]
    rig.submerge(undefined)
    const up = [...down.slice(-1), ...flyFor(rig, clock, 4)]
    const steps = [...down, ...up]
      .slice(1)
      .map((eye, k) => Math.abs(eye - ([...down, ...up][k] ?? eye)))
    // A frame's settling, never a leap through the surface (about 0.01).
    expect(Math.max(...steps)).toBeLessThan(0.003)
  })
})

describe('the rig between orbit and flight', () => {
  const GROUND = 1.01
  const start = (): {
    rig: ReturnType<typeof createRig>
    clock: ReturnType<typeof fixedClock>
  } => {
    const clock = fixedClock(0)
    return { rig: createRig(clock, () => () => GROUND), clock }
  }
  const over = (): { yaw: number; pitch: number } => ({ yaw: 0.3, pitch: 0.2 })

  it('flies after Fly and is back in orbit once it has landed', () => {
    const { rig, clock } = start()
    expect(rig.flying()).toBe(false)
    expect(rig.height().kind).toBe('orbit')
    rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    flyFor(rig, clock, 4)
    expect(rig.flying()).toBe(true)
    expect(rig.height().kind).toBe('glide')
    expect(rig.viewpoint()).toBeDefined()
    rig.land(over)
    expect(rig.flying()).toBe(false)
    flyFor(rig, clock, 6)
    expect(rig.view().blend).toBe(0)
    expect(rig.viewpoint()).toBeUndefined()
  })

  it('holds a dive as a glide at once, and drops a rise straight to the orbit', () => {
    const diving = start()
    diving.rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    diving.rig.hold('frame')
    expect(diving.rig.flying()).toBe(true)
    expect(diving.rig.view().blend).toBe(1)

    const rising = start()
    rising.rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    flyFor(rising.rig, rising.clock, 4)
    rising.rig.land(over)
    rising.rig.hold('frame')
    expect(rising.rig.view().blend).toBe(0)
    expect(rising.rig.viewpoint()).toBeUndefined()
  })

  it('places a held glide with its eye exactly the asked height over the ground', () => {
    // What lets a shot link reproduce the picture (postcard.ts).
    const { rig } = start()
    rig.hold('still')
    rig.place({ kind: 'glide', position: [0, 1, 0], heading: [1, 0, 0], altitude: 0.02, tilt: 0.1 })
    const eye = rig.view().surface?.eye
    expect(eye).toBeDefined()
    expect(Math.hypot(...(eye ?? [0, 0, 0]))).toBeCloseTo(GROUND + 0.02, 9)
    expect(rig.viewpoint()?.tilt).toBeCloseTo(0.1, 9)
  })

  it('keeps an orbit placed or set within its distances', () => {
    const { rig } = start()
    rig.place({ kind: 'orbit', yaw: 0, pitch: 9, distance: 99 })
    expect(rig.height().value).toBe(6)
    rig.setHeight(0.5)
    expect(rig.height().value).toBe(1.9)
  })

  it('opens the system only on a deliberate push past the farthest orbit', () => {
    const { rig } = start()
    let opened = 0
    rig.onBeyond(() => (opened += 1))
    rig.gestures.wheel(400)
    expect(opened).toBe(0)
    rig.setHeight(6)
    rig.gestures.wheel(200)
    expect(opened).toBe(0)
    rig.gestures.wheel(300)
    expect(opened).toBe(1)
  })

  it('stops the tour when a hand takes over, and cut drops everything', () => {
    const { rig, clock } = start()
    const said: boolean[] = []
    rig.onTour((on) => said.push(on))
    rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    flyFor(rig, clock, 4)
    rig.tour(true)
    expect(rig.touring()).toBe(true)
    rig.nudge(0.04, 0)
    expect(rig.touring()).toBe(false)
    expect(said).toEqual([true, false])
    rig.cut()
    expect(rig.flying()).toBe(false)
    expect(rig.view().blend).toBe(0)
  })
})

describe('on foot', () => {
  it('poses the camera from the survivor, ignores gestures, and takes off into a glide where it stood', () => {
    const clock = fixedClock(0)
    const rig = createRig(clock, () => () => 1)
    rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    flyFor(rig, clock, 3)
    const eye: [number, number, number] = [0, 0, 1.0043]
    rig.walk(() => ({ eye, look: [1e-4, 0, 1.0002], up: [0, 0, 1], rush: 0 }))
    expect(rig.walking()).toBe(true)
    expect(rig.flying()).toBe(false)
    const view = rig.view()
    expect(view.onFoot).toBe(true)
    expect(view.blend).toBe(1)
    expect(view.surface?.eye).toEqual(eye)
    // A drag on the canvas is the survivor's look, not the orbit's.
    const before = rig.view().orbit
    rig.gestures.drag(300, 0, 0.1, 800)
    expect(rig.view().orbit).toEqual(before)
    rig.takeOff({ position: [0, 0, 1], heading: [1, 0, 0], eye: 1.0043 })
    expect(rig.walking()).toBe(false)
    expect(rig.flying()).toBe(true)
    // It rises from the eye's own height, not from a jump to cruising.
    clock.advance(1000 / 30)
    const first = rig.view().surface?.eye ?? [0, 0, 0]
    expect(Math.hypot(...first)).toBeLessThan(1.0045)
    expect(Math.hypot(...first)).toBeGreaterThan(1.0041)
    expect(rig.glideEye()).toBeGreaterThan(1.004)
  })
})

describe('mouse flight', () => {
  const start = (
    mayPoint?: () => boolean,
  ): {
    rig: ReturnType<typeof createRig>
    clock: ReturnType<typeof fixedClock>
  } => {
    const clock = fixedClock(0)
    const rig = createRig(clock, () => () => 1, mayPoint)
    rig.fly({ position: [0, 0, 1], heading: [1, 0, 0] })
    flyFor(rig, clock, 3)
    return { rig, clock }
  }

  it('flies forward and turns from mouse position without any grab, drag or key', () => {
    const { rig, clock } = start()
    const before = rig.viewpoint()?.position
    rig.gestures.point?.({ x: 0.8, y: 0 })
    flyFor(rig, clock, 1)
    expect(rig.viewpoint()?.position).not.toEqual(before)
    expect(Math.abs(rig.viewpoint()?.heading[1] ?? 0)).toBeGreaterThan(0.2)
  })

  it('clears a held turn when a sheet opens, without waiting for a mouse event', () => {
    let allowed = true
    const { rig, clock } = start(() => allowed)
    rig.gestures.point?.({ x: 1, y: 0 })
    flyFor(rig, clock, 0.3)
    allowed = false
    flyFor(rig, clock, 3)
    allowed = true
    const heading = rig.viewpoint()?.heading ?? [0, 0, 0]
    flyFor(rig, clock, 1)
    const after = rig.viewpoint()?.heading ?? [0, 0, 0]
    expect(Math.abs(after[1] - heading[1])).toBeLessThan(0.002)
  })

  it('never turns a held postcard, a tour, or a walking camera on hover', () => {
    const { rig, clock } = start()
    rig.hold('frame')
    const before = rig.viewpoint()
    rig.gestures.point?.({ x: 1, y: -1 })
    flyFor(rig, clock, 2)
    expect(rig.viewpoint()).toEqual(before)
    rig.hold(undefined)
    rig.tour(true)
    rig.gestures.point?.({ x: 1, y: -1 })
    expect(rig.touring()).toBe(true)
    rig.walk(() => ({ eye: [0, 0, 1], look: [1, 0, 1], up: [0, 0, 1], rush: 0 }))
    const view = rig.view().surface
    rig.gestures.point?.({ x: 1, y: -1 })
    flyFor(rig, clock, 1)
    expect(rig.view().surface).toEqual(view)
  })

  it('freezes the actual banked eye during arrival latency, then eases into walking', () => {
    const { rig, clock } = start()
    rig.gestures.point?.({ x: 1, y: 0 })
    flyFor(rig, clock, 0.5)
    const before = rig.view().surface
    expect(before).toBeDefined()
    rig.hold('landing')
    rig.gestures.drag(500, 200, 0.1, 1000)
    rig.gestures.wheel(300)
    rig.nudge(0.5, 0.5)
    rig.tour(true)
    flyFor(rig, clock, 8)
    expect(rig.view().surface).toEqual(before)
    const target = {
      eye: before?.eye ?? ([0, 0, 1] as const),
      look: before?.look ?? ([1, 0, 1] as const),
      up: [0, 0, 1] as const,
      rush: 0,
    }
    rig.walk(() => target)
    expect(rig.view().surface).toEqual(before)
    clock.advance(300)
    const middle = rig.view().surface
    expect(middle?.up).not.toEqual(before?.up)
    expect(middle?.up).not.toEqual(target.up)
    clock.advance(300)
    expect(rig.view().surface).toEqual(target)
  })

  it('resumes or returns to orbit after a pending landing is cancelled', () => {
    const { rig, clock } = start()
    rig.hold('landing')
    const before = rig.viewpoint()?.position
    flyFor(rig, clock, 8)
    expect(rig.viewpoint()?.position).toEqual(before)
    rig.hold(undefined)
    flyFor(rig, clock, 0.5)
    expect(rig.viewpoint()?.position).not.toEqual(before)
    rig.hold('landing')
    rig.land(() => ({ yaw: 0, pitch: 0 }))
    flyFor(rig, clock, 3)
    expect(rig.view().blend).toBe(0)
  })

  it('blends view rays equally despite walking look targets being 10000 times nearer', () => {
    const { rig, clock } = start()
    rig.hold('landing')
    const before = rig.view().surface
    if (before === undefined) throw new Error('expected glide')
    const a: Vec3 = [
      before.look[0] - before.eye[0],
      before.look[1] - before.eye[1],
      before.look[2] - before.eye[2],
    ]
    const size = Math.hypot(...a)
    const ray: Vec3 = [a[0] / size, a[1] / size, a[2] / size]
    // A perpendicular view at the real walking scale.
    const side: Vec3 = [-ray[2], 0, ray[0]]
    const n = Math.hypot(...side)
    const target = {
      ...before,
      look: [
        before.eye[0] + (side[0] / n) * 1e-4,
        before.eye[1] + (side[1] / n) * 1e-4,
        before.eye[2] + (side[2] / n) * 1e-4,
      ] as Vec3,
    }
    rig.walk(() => target)
    clock.advance(300)
    const middle = rig.view().surface
    if (middle === undefined) throw new Error('expected foot view')
    const d = middle.look.map((v, i) => v - (middle.eye[i] ?? 0))
    const cosine = d.reduce((sum, v, i) => sum + v * (ray[i] ?? 0), 0) / Math.hypot(...d)
    expect(cosine).toBeCloseTo(Math.SQRT1_2, 6)
  })
})
