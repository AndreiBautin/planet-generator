import type { V3 } from '@/game/frame'

/**
 * A body on foot, in a camp's frame (metres, y up): walking, jumping,
 * falling, swimming and flying, against a solid given as a signed field
 * (positive in the air, the ground and everything built as negative).
 *
 * Pure, like glide.ts: the field is a parameter, so the body can be tested
 * over made-up ground, and the page passes the one built from the drawn
 * ground, the carved chunks, the pieces and the trees (survival.ts).
 *
 * The body is three spheres stacked into a capsule, pushed out of the
 * solid along the field's slope: up out of the ground, back off a wall.
 * A push that is mostly upward is standing on something.
 */
export type Field = (p: V3) => number

export interface Body {
  /** Where the feet are. */
  readonly at: V3
  readonly velocity: V3
  /** Facing, radians about the vertical; 0 looks along +z. */
  readonly yaw: number
  /** Looking up (positive) or down, radians. */
  readonly pitch: number
  readonly grounded: boolean
  readonly flying: boolean
  readonly swimming: boolean
}

export interface Intent {
  /** −1 to 1: back to forward, left to right. */
  readonly forward: number
  readonly strafe: number
  readonly jump: boolean
  readonly sprint: boolean
  /** Flying: up (1) or down (−1). */
  readonly rise: number
  /** Wants to fly, and may (energy permitting, survival.ts decides). */
  readonly fly: boolean
}

const EYE = 1.62
/** How far over the water an afloat eye is held at least, metres. */
const EYE_OVER_WATER = 0.12
const RADIUS = 0.32
const SPHERES = [RADIUS, 0.9, EYE - 0.12] as const
const GRAVITY = 9.8
const WALK = 4.2
const SPRINT = 7
const JUMP = 4.6
const TERMINAL = 45
const MAX_PITCH = 1.45
/** A push this much upward is ground underfoot, not a wall. */
const STANDS = 0.6

export const restingBody = (at: V3): Body => ({
  at,
  velocity: [0, 0, 0],
  yaw: 0,
  pitch: 0,
  grounded: false,
  flying: false,
  swimming: false,
})

/** Turn the view by a mouse movement, radians. */
export const look = (body: Body, turn: number, tilt: number): Body => ({
  ...body,
  yaw: body.yaw + turn,
  pitch: Math.max(-MAX_PITCH, Math.min(MAX_PITCH, body.pitch + tilt)),
})

/** Which way the eye looks, as a unit vector in the frame. */
export const facing = (body: Body): V3 => [
  Math.sin(body.yaw) * Math.cos(body.pitch),
  Math.sin(body.pitch),
  Math.cos(body.yaw) * Math.cos(body.pitch),
]

export const eyeOf = (body: Body): V3 => [body.at[0], body.at[1] + EYE, body.at[2]]

/** Distance to the solid's surface, from the field and its slope (the field need not be a true distance). */
function gapOf(field: Field, p: V3): { readonly gap: number; readonly normal: V3 } {
  const f = field(p)
  if (f > 3) return { gap: f, normal: [0, 1, 0] }
  const h = 0.05
  const g: V3 = [
    (field([p[0] + h, p[1], p[2]]) - field([p[0] - h, p[1], p[2]])) / (2 * h),
    (field([p[0], p[1] + h, p[2]]) - field([p[0], p[1] - h, p[2]])) / (2 * h),
    (field([p[0], p[1], p[2] + h]) - field([p[0], p[1], p[2] - h])) / (2 * h),
  ]
  const length = Math.hypot(g[0], g[1], g[2])
  if (length < 1e-6) return { gap: f, normal: [0, 1, 0] }
  return { gap: f / length, normal: [g[0] / length, g[1] / length, g[2] / length] }
}

/** Water the body floats in: the sea's level in the frame, if any. */
export interface Water {
  readonly level: number
}

export interface Pace {
  /** Top flying speed, metres a second. */
  readonly flySpeed: number
}

/**
 * Move the body on by `seconds`, in steps short enough not to pass through
 * a wall a step: at most a thirtieth of a second each.
 */
export function stepBody(
  body: Body,
  intent: Intent,
  seconds: number,
  field: Field,
  pace: Pace,
  water?: Water,
): Body {
  if (!(seconds > 0)) return body
  let out = body
  let left = Math.min(seconds, 0.25)
  while (left > 1e-6) {
    const h = Math.min(left, 1 / 30)
    out = substep(out, intent, h, field, pace, water)
    left -= h
  }
  return out
}

function substep(
  body: Body,
  intent: Intent,
  h: number,
  field: Field,
  pace: Pace,
  water?: Water,
): Body {
  const sin = Math.sin(body.yaw)
  const cos = Math.cos(body.yaw)
  const length = Math.hypot(intent.forward, intent.strafe)
  const f = length > 1 ? intent.forward / length : intent.forward
  const s = length > 1 ? intent.strafe / length : intent.strafe
  // Forward is where the eye faces along the ground; right is a quarter turn clockwise from above.
  const wishX = sin * f - cos * s
  const wishZ = cos * f + sin * s
  let [vx, vy, vz] = body.velocity
  const flying = intent.fly
  const swimming = !flying && water !== undefined && body.at[1] + 1.1 < water.level
  if (flying) {
    const speed = pace.flySpeed * (intent.sprint ? 1.6 : 1)
    const ease = 1 - Math.exp(-5 * h)
    // In flight forward is where the eye looks, up and down included.
    const lookUp = Math.sin(body.pitch) * f
    vx += (wishX * Math.cos(body.pitch) * speed - vx) * ease
    vz += (wishZ * Math.cos(body.pitch) * speed - vz) * ease
    vy += ((lookUp + intent.rise) * speed - vy) * ease
  } else if (swimming) {
    const speed = WALK * 0.55
    const ease = 1 - Math.exp(-4 * h)
    vx += (wishX * speed - vx) * ease
    vz += (wishZ * speed - vz) * ease
    // Floating: drawn up to the surface, kicking up with jump.
    const lift = (water.level - 1.1 - body.at[1]) * 3 + (intent.jump ? 2 : 0)
    vy += (lift - vy) * ease
  } else {
    const speed = intent.sprint ? SPRINT : WALK
    // Sure-footed on the ground, a little steering in the air.
    const ease = 1 - Math.exp((body.grounded ? -12 : -1.5) * h)
    vx += (wishX * speed - vx) * ease
    vz += (wishZ * speed - vz) * ease
    vy = Math.max(-TERMINAL, vy - GRAVITY * h)
    if (intent.jump && body.grounded) vy = JUMP
  }
  let at: V3 = [body.at[0] + vx * h, body.at[1] + vy * h, body.at[2] + vz * h]
  let grounded = false
  for (let pass = 0; pass < 4; pass += 1) {
    let moved = false
    for (const height of SPHERES) {
      const centre: V3 = [at[0], at[1] + height, at[2]]
      const { gap, normal } = gapOf(field, centre)
      if (gap >= RADIUS) continue
      const push = RADIUS - gap
      at = [at[0] + normal[0] * push, at[1] + normal[1] * push, at[2] + normal[2] * push]
      moved = true
      // Velocity into the surface is spent; along it is kept.
      const into = vx * normal[0] + vy * normal[1] + vz * normal[2]
      if (into < 0) {
        vx -= into * normal[0]
        vy -= into * normal[1]
        vz -= into * normal[2]
      }
      if (normal[1] > STANDS && height === RADIUS) grounded = true
    }
    if (!moved) break
  }
  // Afloat, the eye never sinks under the water it floats in: easing up
  // from a fall, it is held at the surface.
  if (swimming) {
    const lowest = water.level - EYE + EYE_OVER_WATER
    if (at[1] < lowest) {
      at = [at[0], lowest, at[2]]
      vy = Math.max(vy, 0)
    }
  }
  // Standing still on a slope does not slide down it.
  if (grounded && !flying && vy < 0) vy = 0
  if (!grounded && !flying && !swimming && body.grounded && vy <= 0) {
    // Walking off a step down: stay on the ground if it is just below.
    const { gap } = gapOf(field, [at[0], at[1] + RADIUS, at[2]])
    if (gap < RADIUS + 0.35) {
      at = [at[0], at[1] - (gap - RADIUS), at[2]]
      grounded = true
    }
  }
  return { ...body, at, velocity: [vx, vy, vz], grounded, flying, swimming }
}
