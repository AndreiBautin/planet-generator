import { describe, expect, it } from 'vitest'

import {
  LAVA_CYCLE,
  LAVA_GRID_ANGLE,
  LAVA_GRID_FOOTPRINT,
  LAVA_PIXEL_ANGLE,
  LAVA_SPEED,
  LAVA_SPEED_MOST,
  lavaCurrent,
  lavaLift,
  lavaSurface,
} from './lava-flow'

type Vec3 = [number, number, number]

/** Points spread evenly over the sphere (a Fibonacci lattice). */
function sphere(count: number): Vec3[] {
  return Array.from({ length: count }, (_, i) => {
    const z = 1 - (2 * (i + 0.5)) / count
    const r = Math.sqrt(1 - z * z)
    const a = i * 2.399963
    return [Math.cos(a) * r, z, Math.sin(a) * r]
  })
}

/** A small square of points on the sphere round `centre`, `step` radii apart. */
function square(centre: Vec3, side: number, step: number): Vec3[] {
  const len = Math.hypot(...centre)
  const up: Vec3 = [centre[0] / len, centre[1] / len, centre[2] / len]
  const east: Vec3 = normal([-up[2], 0, up[0]])
  const north: Vec3 = [
    up[1] * east[2] - up[2] * east[1],
    up[2] * east[0] - up[0] * east[2],
    up[0] * east[1] - up[1] * east[0],
  ]
  const out: Vec3[] = []
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      const a = (i - side / 2) * step
      const b = (j - side / 2) * step
      out.push(
        normal([
          up[0] + east[0] * a + north[0] * b,
          up[1] + east[1] * a + north[1] * b,
          up[2] + east[2] * a + north[2] * b,
        ]),
      )
    }
  }
  return out
}

function normal(v: Vec3): Vec3 {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}

const speedOf = (p: Vec3): number => Math.hypot(...lavaCurrent(p).velocity)
const mean = (values: readonly number[]): number =>
  values.reduce((sum, v) => sum + v, 0) / values.length

function correlation(a: readonly number[], b: readonly number[]): number {
  const ma = mean(a)
  const mb = mean(b)
  let ab = 0
  let aa = 0
  let bb = 0
  for (let i = 0; i < a.length; i += 1) {
    const x = (a[i] ?? 0) - ma
    const y = (b[i] ?? 0) - mb
    ab += x * y
    aa += x * x
    bb += y * y
  }
  return ab / Math.sqrt(aa * bb)
}

describe('the lava current', () => {
  const points = sphere(4000)

  it('runs along the surface, finite and never past its bound', () => {
    for (const p of points) {
      const { velocity } = lavaCurrent(p)
      for (const v of velocity) expect(Number.isFinite(v)).toBe(true)
      const speed = Math.hypot(...velocity)
      expect(speed).toBeLessThanOrEqual(LAVA_SPEED_MOST * (1 + 1e-9))
      // Tangent: no part of it along the up.
      expect(Math.abs(velocity[0] * p[0] + velocity[1] * p[1] + velocity[2] * p[2])).toBeLessThan(
        speed * 1e-9 + 1e-15,
      )
    }
  })

  it('is slow and uneven, with no drift of the whole sea one way', () => {
    const speeds = points.map(speedOf).sort((a, b) => a - b)
    const median = speeds[speeds.length >> 1] ?? 0
    const p10 = speeds[Math.floor(speeds.length * 0.1)] ?? 0
    const p90 = speeds[Math.floor(speeds.length * 0.9)] ?? 0
    expect(median).toBeGreaterThan(LAVA_SPEED * 0.6)
    expect(median).toBeLessThan(LAVA_SPEED * 1.5)
    // Gyres with slack water and quick stretches, not a belt at one pace.
    expect(p90 / p10).toBeGreaterThan(3)
    // Summed over the sphere the current nearly cancels: a belt or a
    // global drift would sum to a good share of its mean speed.
    const sum = points.reduce<Vec3>(
      (acc, p) => {
        const v = lavaCurrent(p).velocity
        return [acc[0] + v[0], acc[1] + v[1], acc[2] + v[2]]
      },
      [0, 0, 0],
    )
    expect(Math.hypot(...sum) / points.length).toBeLessThan(mean(speeds) * 0.1)
  })

  it('is perceptible close up and still from orbit', () => {
    const median = [...points.map(speedOf)].sort((a, b) => a - b)[points.length >> 1] ?? 0
    // Pixels a second for crust seen straight down from 0.01 and from 2 radii.
    const close = median / (0.01 * LAVA_PIXEL_ANGLE)
    const orbit = median / (2 * LAVA_PIXEL_ANGLE)
    expect(close).toBeGreaterThan(4)
    expect(close).toBeLessThan(30)
    expect(orbit).toBeLessThan(0.1)
  })

  it('runs along its hot lanes, and faster in them', () => {
    const inLane: number[] = []
    const outside: number[] = []
    for (const p of points) {
      const current = lavaCurrent(p)
      const lane = lavaSurface(p, 0, 0).lane
      const speed = Math.hypot(...current.velocity)
      if (lane > 0.5) {
        inLane.push(speed)
        const g = current.across
        const along =
          (current.velocity[0] * g[0] + current.velocity[1] * g[1] + current.velocity[2] * g[2]) /
          (speed * Math.hypot(...g))
        // A lane is a band round a level line of the stream function, and
        // the current runs along those lines: never across a lane.
        expect(Math.abs(along)).toBeLessThan(1e-9)
      } else if (lane < 0.05) {
        outside.push(speed)
      }
    }
    expect(inLane.length).toBeGreaterThan(points.length * 0.005)
    expect(inLane.length).toBeLessThan(points.length * 0.15)
    expect(mean(inLane)).toBeGreaterThan(mean(outside) * 1.5)
  })
})

describe('the lava surface', () => {
  it('carries cooler skin through a hot lane instead of making a uniform bright stripe', () => {
    const patch = square([0.47, -0.574, 0.671], 40, 0.00005)
    const lane = patch.map((p) => lavaSurface(p, 4, 0.000006)).filter((s) => s.lane > 0.8)
    expect(lane.length).toBeGreaterThan(300)
    const heat = lane.map((s) => s.heat / s.lane)
    expect(Math.max(...heat)).toBeLessThan(0.9)
    expect(Math.max(...heat) - Math.min(...heat)).toBeGreaterThan(0.08)
  })

  it('stays within its bounds', () => {
    const points = sphere(1500)
    points.forEach((p, i) => {
      const s = lavaSurface(p, i * 0.731, [0, 1e-5, 1e-3, 0.01, 0.1][i % 5] ?? 0)
      for (const v of [s.heat, s.height, s.crust, s.lane, s.blend]) {
        expect(Number.isFinite(v)).toBe(true)
        expect(v).toBeGreaterThanOrEqual(0)
        expect(v).toBeLessThanOrEqual(1)
      }
    })
  })

  it('is mostly dark crust, with a hot share that is not the whole sea', () => {
    const heats = sphere(4000)
      .map((p) => lavaSurface(p, 5, 0).heat)
      .sort((a, b) => a - b)
    // At least half the sea is cooled crust, barely glowing...
    expect(heats[2000]).toBeLessThan(0.1)
    // ...and a tenth of it glows orange or hotter.
    expect(heats[3600]).toBeGreaterThan(0.4)
    expect(heats[3999]).toBeGreaterThan(0.65)
  })

  it('keeps its average as the footprint grows', () => {
    const points = sphere(4000)
    const near = mean(points.map((p) => lavaSurface(p, 5, 0).heat))
    for (const fp of [0.001, 0.003, 0.01, 0.03]) {
      const far = mean(points.map((p) => lavaSurface(p, 5, fp).heat))
      expect(Math.abs(far - near) / near).toBeLessThan(0.25)
    }
  })

  it('carries its pattern with the current', () => {
    // A close patch, sampled finer than a plate.
    const patch = square([0.31, 0.62, 0.72], 40, 0.0004)
    const dt = 2
    const t = 3.2
    const before = patch.map((p) => lavaSurface(p, t, 0).height)
    const moved = (sign: number): number[] =>
      patch.map((p) => {
        const v = lavaCurrent(p).velocity
        const q = normal([
          p[0] + v[0] * dt * sign,
          p[1] + v[1] * dt * sign,
          p[2] + v[2] * dt * sign,
        ])
        return lavaSurface(q, t + dt, 0).height
      })
    const carried = correlation(before, moved(1))
    const still = correlation(
      before,
      patch.map((p) => lavaSurface(p, t + dt, 0).height),
    )
    const against = correlation(before, moved(-1))
    expect(carried).toBeGreaterThan(0.9)
    expect(carried).toBeGreaterThan(still)
    expect(still).toBeGreaterThan(against)
  })

  // Patches off the hot lanes (a lane is a fixed streamline channel), at
  // several phases of the renewal.
  const cruisePatches: Vec3[] = [
    [0.31, 0.62, 0.72],
    [-0.8, 0.2, 0.55],
    [0.9, 0.1, -0.4],
    [-0.4, 0.5, -0.76],
    [0.1, -0.95, -0.3],
  ]
  const cruiseTimes = [3.2, 11.7, 25.4, 40.1]
  const rms = (a: readonly number[], b: readonly number[]): number =>
    Math.sqrt(mean(a.map((x, i) => (x - (b[i] ?? 0)) ** 2)))
  /** A patch's points that are not renewing (one read alone) from `t` to `t + dt`. */
  const cruising = (patch: Vec3[], t: number, dt: number, fp: number): Vec3[] =>
    patch.filter((p) => {
      for (let k = 0; k <= dt; k += 2) if (lavaSurface(p, t + k, fp).blend > 0) return false
      return true
    })
  const carriedBy = (p: Vec3, dt: number): Vec3 => {
    const v = lavaCurrent(p).velocity
    return normal([p[0] + v[0] * dt, p[1] + v[1] * dt, p[2] + v[2] * dt])
  }

  it('cruises with the current for 8 and 16 seconds between renewals', () => {
    let cases = 0
    for (const dt of [8, 16]) {
      for (const centre of cruisePatches) {
        for (const t of cruiseTimes) {
          const patch = cruising(square(centre, 24, 0.0004), t, dt, 0)
          if (patch.length < 300) continue
          const before = patch.map((p) => lavaSurface(p, t, 0).height)
          const carried = correlation(
            before,
            patch.map((p) => lavaSurface(carriedBy(p, dt), t + dt, 0).height),
          )
          const still = correlation(
            before,
            patch.map((p) => lavaSurface(p, t + dt, 0).height),
          )
          // A read that rides the current for its whole life: no rewind,
          // so a long gap is carried as well as a short one.
          expect(carried).toBeGreaterThan(0.85)
          expect(carried).toBeGreaterThan(still)
          cases += 1
        }
      }
    }
    expect(cases).toBeGreaterThanOrEqual(10)
  })

  it('carries the coarse crust, not only the cracks', () => {
    // Far enough that cracks and ropes are averaged away: what is left is
    // the skin of rafts and islands, which must ride the current too.
    const fp = 0.001
    let cases = 0
    for (const dt of [8, 16]) {
      for (const centre of cruisePatches) {
        for (const t of cruiseTimes) {
          const patch = cruising(square(centre, 24, 0.0006), t, dt, fp)
          if (patch.length < 300) continue
          const before = patch.map((p) => lavaSurface(p, t, fp).crust)
          const still = rms(
            before,
            patch.map((p) => lavaSurface(p, t + dt, fp).crust),
          )
          if (still < 1e-4) continue // all shut crust: nothing to see move
          const carried = rms(
            before,
            patch.map((p) => lavaSurface(carriedBy(p, dt), t + dt, fp).crust),
          )
          expect(carried).toBeLessThan(still * 0.5)
          cases += 1
        }
      }
    }
    expect(cases).toBeGreaterThanOrEqual(4)
  })

  it('renews once a cycle in a short handoff, and not back to the same crust', () => {
    for (const p of sphere(200)) {
      let quiet = 0
      let drops = 0
      let last = lavaSurface(p, 0, 0.05).blend
      const steps = LAVA_CYCLE * 4
      for (let k = 1; k <= steps; k += 1) {
        const blend = lavaSurface(p, k / 4, 0.05).blend
        if (blend === 0) quiet += 1
        if (blend < last - 1e-9) drops += 1
        last = blend
      }
      // Most of the cycle one read alone is shown; the next fades in, then
      // takes over at once (its weight drops to nought, unseen) a single time.
      expect(quiet / steps).toBeGreaterThan(0.55)
      expect(quiet / steps).toBeLessThan(0.75)
      expect(drops).toBe(1)
    }
    const patch = square([0.31, 0.62, 0.72], 24, 0.0006)
    const change = patch.map((p) =>
      Math.abs(lavaSurface(p, 1, 0.001).crust - lavaSurface(p, 1 + LAVA_CYCLE, 0.001).crust),
    )
    expect(Math.max(...change)).toBeGreaterThan(0.01)
  })

  it('changes smoothly from frame to frame through a whole cycle', () => {
    const points = sphere(150)
    const frame = 1 / 30
    let worstHeat = 0
    let worstHeight = 0
    for (const p of points) {
      let last = lavaSurface(p, 0, 0)
      for (let f = 1; f <= LAVA_CYCLE * 30; f += 1) {
        const now = lavaSurface(p, f * frame, 0)
        worstHeat = Math.max(worstHeat, Math.abs(now.heat - last.heat))
        worstHeight = Math.max(worstHeight, Math.abs(now.height - last.height))
        last = now
      }
    }
    // No pop where a flow-mapped read renews: its weight is nought then.
    expect(worstHeat).toBeLessThan(0.06)
    expect(worstHeight).toBeLessThan(0.06)
  })

  it('renews in different places at different times', () => {
    const points = sphere(2000)
    for (const time of [0, 3.5, 7, 10.5]) {
      const blends = points.map((p) => lavaSurface(p, time, 0.05).blend)
      // Never most of the sea renewing (one read at full weight) at once.
      const renewing = blends.filter((b) => b > 0.9).length / blends.length
      expect(renewing).toBeLessThan(0.3)
      const m = mean(blends)
      expect(Math.sqrt(mean(blends.map((b) => (b - m) ** 2)))).toBeGreaterThan(0.2)
    }
  })

  it('moves close up and is quiet from orbit', () => {
    const points = sphere(2000)
    const change = (fp: number): number =>
      mean(points.map((p) => Math.abs(lavaSurface(p, 6, fp).heat - lavaSurface(p, 7, fp).heat)))
    const close = change(0.01 * LAVA_PIXEL_ANGLE)
    const orbit = change(2 * LAVA_PIXEL_ANGLE)
    const heat = mean(points.map((p) => lavaSurface(p, 6, 0).heat))
    // Close up, a second moves a few percent of the sea's whole glow (most
    // of it is crust that stays dark); from orbit several times less.
    expect(close / heat).toBeGreaterThan(0.015)
    expect(orbit).toBeLessThan(close * 0.25)
  })
})

describe('the lava relief', () => {
  it('filters for the actual terrain quality instead of a fixed grid angle', () => {
    const changes = sphere(300).map((p) =>
      Math.abs(lavaLift(p, 4, 0.1, 0.002, 0.006) - lavaLift(p, 4, 0.1, 0.002, 0.014)),
    )
    expect(Math.max(...changes)).toBeGreaterThan(0.01)
  })

  it('never lifts past one plate height, and not at a shore or far off', () => {
    for (const [i, p] of sphere(600).entries()) {
      const lift = lavaLift(p, i * 0.37, 0.004 + (i % 7) * 0.01, 0.002)
      expect(lift).toBeGreaterThanOrEqual(0)
      expect(lift).toBeLessThanOrEqual(1)
      expect(lavaLift(p, i * 0.37, 0.01, 0)).toBe(0)
      expect(lavaLift(p, i * 0.37, 0.01, -0.001)).toBe(0)
      expect(lavaLift(p, i * 0.37, 0.3, 0.002)).toBe(0)
    }
  })

  it('carries no more than the sheet can draw', () => {
    // Read at the sheet's grid squares, the relief's step between
    // neighbouring vertices stays a small share of its range: the scales
    // finer than the grid were averaged out, not left to alias.
    const view = 0.05
    const spacing = view * LAVA_GRID_ANGLE
    expect(LAVA_GRID_FOOTPRINT).toBeGreaterThanOrEqual(3)
    const line = square([0.5, -0.4, 0.77], 200, spacing).slice(100 * 200, 101 * 200)
    const lifts = line.map((p) => lavaLift(p, 4, view, 0.002))
    const curvature = lifts
      .slice(1, -1)
      .map((v, i) => Math.abs((lifts[i] ?? 0) - 2 * v + (lifts[i + 2] ?? 0)))
    const range = Math.max(...lifts) - Math.min(...lifts)
    expect(range).toBeGreaterThan(0.05)
    expect(Math.max(...curvature)).toBeLessThan(range * 0.25)
  })
})
