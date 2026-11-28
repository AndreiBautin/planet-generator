/**
 * Coming down from a glide to stand on the ground: a controlled descent,
 * not a fall. Pure and stepped by injected seconds, like walk.ts, so every
 * bound below is a test rather than a hope.
 *
 * The eye starts exactly where the glide's eye was, and goes straight down.
 * It speeds up gently and brakes so that it meets the floor at a walking
 * pace: at every moment it goes no faster than it could still stop from,
 * at `brake`, over the height left. The floor is re-read every step, so a
 * finer patch or a roof underneath simply brakes sooner. The brake is set
 * from the starting height, so a high glide is not a long wait: every
 * descent from 40 m up takes about the same few seconds.
 */

/** Metres a second the feet meet the floor at: a step down, not a fall. */
export const TOUCH_SPEED = 0.8
/** Braking, m/s²: gentle through the last metres, and at most this far up. */
const BRAKE_LOW = 5
const BRAKE_HIGH = 60
/** Braking above the last metres, at least. */
const BRAKE_START = 8
/** The last metres are braked gently, whatever the height it started from. */
const FLARE = 6
/** Speeding up is this much quicker than braking: a light start, a long settle. */
const SPEED_UP = 1.5
/** Brake harder than planned, up to this many times, when the floor rises nearer. */
const EMERGENCY = 2
/** Without a floor to measure, the descent holds this long before giving up. */
export const FLOOR_WAIT = 3
/** The descent is over within this many metres of the floor. */
const SETTLED = 0.02

export interface Descent {
  /** Downward speed, metres a second. */
  readonly speed: number
  /** Planned braking, m/s², from the height it started at. */
  readonly brake: number
  /** Seconds it has gone on without a floor beneath it. */
  readonly unseen: number
}

export interface DescentStep {
  readonly descent: Descent
  /** How far down to move the feet this step, metres (never negative). */
  readonly drop: number
  /** The feet are on the floor: walking takes over. */
  readonly landed: boolean
  /** No floor was found in time: hand back to the glide rather than hang in the sky. */
  readonly lost: boolean
}

/** A descent from `height` metres over the floor, still at the start. */
export function startDescent(height: number): Descent {
  const h = Number.isFinite(height) ? Math.max(0, height) : 0
  return { speed: 0, brake: Math.min(BRAKE_HIGH, Math.max(BRAKE_START, h / 8)), unseen: 0 }
}

/**
 * The fastest the feet may be going `height` metres over the floor, to
 * meet it at `TOUCH_SPEED`: braking at `brake` down to `FLARE` metres, and
 * gently (`BRAKE_LOW`) through the last of it, so even a descent from the
 * highest glide settles onto the ground rather than stopping hard on it.
 */
export const allowedSpeed = (height: number, brake: number): number => {
  const h = Math.max(0, height)
  return Math.sqrt(
    TOUCH_SPEED * TOUCH_SPEED +
      2 * BRAKE_LOW * Math.min(h, FLARE) +
      2 * Math.max(BRAKE_LOW, brake) * Math.max(0, h - FLARE),
  )
}

/**
 * One step of the descent. `height` is the feet over the floor now, or
 * undefined when nothing is drawn beneath them yet: then the descent slows
 * to a hover, and after `FLOOR_WAIT` seconds says it is lost.
 */
export function stepDescent(
  descent: Descent,
  height: number | undefined,
  seconds: number,
): DescentStep {
  const dt = Number.isFinite(seconds) ? Math.min(0.25, Math.max(0, seconds)) : 0
  if (height === undefined || !Number.isFinite(height)) {
    const unseen = descent.unseen + dt
    const speed = Math.max(0, descent.speed - descent.brake * dt)
    // Slowing to a stop, and the distance that takes, at most.
    const drop = ((descent.speed + speed) / 2) * dt
    return {
      descent: { ...descent, speed, unseen },
      drop,
      landed: false,
      lost: unseen >= FLOOR_WAIT,
    }
  }
  if (height <= SETTLED) {
    return {
      descent: { ...descent, speed: 0, unseen: 0 },
      drop: Math.max(0, height),
      landed: true,
      lost: false,
    }
  }
  let speed = descent.speed
  let left = height
  let drop = 0
  let t = dt
  while (t > 1e-9) {
    const h = Math.min(t, 1 / 60)
    const allowed = allowedSpeed(left, descent.brake)
    speed =
      speed < allowed
        ? Math.min(allowed, speed + descent.brake * SPEED_UP * h)
        : Math.max(allowed, speed - descent.brake * EMERGENCY * h)
    const step = speed * h
    if (step >= left - SETTLED) {
      return {
        descent: { ...descent, speed: 0, unseen: 0 },
        drop: drop + left,
        landed: true,
        lost: false,
      }
    }
    drop += step
    left -= step
    t -= h
  }
  return { descent: { ...descent, speed, unseen: 0 }, drop, landed: false, lost: false }
}

/**
 * How far the feet at `feet` can really go down, up to `want` metres,
 * without the lowest sphere of the body (`radius`, its centre that far over
 * the feet) entering the solid. The field is positive in the air, as for
 * walk.ts; a tree or a ledge the floor did not account for stops it there.
 */
export function clearDrop(
  field: (p: readonly [number, number, number]) => number,
  feet: readonly [number, number, number],
  want: number,
  radius: number,
): number {
  if (!(want > 0)) return 0
  const clear = (down: number): boolean =>
    field([feet[0], feet[1] - down + radius, feet[2]]) >= radius
  if (!clear(0)) return 0
  // Down half a sphere at a time, so a thin roof is not stepped over; then
  // the first touch found to a millimetre or so.
  const steps = Math.max(1, Math.ceil(want / (radius / 2)))
  let low = 0
  for (let k = 1; k <= steps; k += 1) {
    const down = (want * k) / steps
    if (clear(down)) {
      low = down
      continue
    }
    let high = down
    for (let n = 0; n < 20; n += 1) {
      const mid = (low + high) / 2
      if (clear(mid)) low = mid
      else high = mid
    }
    return low
  }
  return want
}
