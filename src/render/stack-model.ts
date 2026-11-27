import * as THREE from 'three'

import type { Vec3 } from '@/generation/cube'

/**
 * One shared stack. Every coast pillar and every arch lintel instances it.
 * The lintel is this mesh laid on its side, so the mesh stays about one
 * unit tall and about one unit across — the placement scales assume that.
 */
export const STACK_TRIANGLE_BUDGET = 280

const SIDES = 7

interface Stratum {
  readonly y0: number
  readonly y1: number
  /** Radius before the bite and the shoulder. */
  readonly radius: number
  readonly ox: number
  readonly oz: number
  readonly twist: number
  /** One side pulled in: a fracture, not another smooth facet. */
  readonly bite: number
  /** One side pushed out: a block left from the cliff. */
  readonly shoulder: number
}

/**
 * Beds of stone, broad at the waterline and broken at the top. Offsets and
 * a twist are fixed in the mesh; the coast already yaws each instance, so
 * the same stone reads as a different stack from each bearing.
 */
const STRATA: readonly Stratum[] = [
  { y0: 0, y1: 0.2, radius: 0.9, ox: 0.02, oz: -0.03, twist: 0.05, bite: -1, shoulder: 1 },
  { y0: 0.2, y1: 0.38, radius: 0.66, ox: -0.07, oz: 0.05, twist: 0.35, bite: 3, shoulder: -1 },
  { y0: 0.38, y1: 0.56, radius: 0.78, ox: 0.05, oz: 0.08, twist: -0.15, bite: -1, shoulder: 5 },
  { y0: 0.56, y1: 0.72, radius: 0.52, ox: -0.04, oz: -0.08, twist: 0.55, bite: 2, shoulder: -1 },
  { y0: 0.72, y1: 0.86, radius: 0.6, ox: 0.09, oz: 0.01, twist: 0.2, bite: 6, shoulder: 0 },
  { y0: 0.86, y1: 1, radius: 0.4, ox: 0.02, oz: 0.05, twist: 0.9, bite: 4, shoulder: -1 },
]

/**
 * A coastal stack from y = 0 to y = 1. The base ring sits on the foot so
 * shrinking toward y = 0 still sinks it into the sea, and the top is a
 * broken cap rather than a cut cylinder.
 */
export function coastalStackGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const tri = (a: Vec3, b: Vec3, c: Vec3): void => {
    // Counter-clockwise seen from outside: the rock material draws front faces only.
    positions.push(...a, ...c, ...b)
  }

  const rings = STRATA.map((stratum) => ({
    low: ring(stratum, stratum.y0, false),
    high: ring(stratum, stratum.y1, true),
  }))
  rings.forEach((band, stratum) => {
    for (let side = 0; side < SIDES; side += 1) {
      const next = (side + 1) % SIDES
      const a0 = band.low[side] ?? [0, 0, 0]
      const a1 = band.low[next] ?? [0, 0, 0]
      const b0 = band.high[side] ?? [0, 0, 0]
      const b1 = band.high[next] ?? [0, 0, 0]
      tri(a0, a1, b1)
      tri(a0, b1, b0)
    }
    const above = rings[stratum + 1]
    if (above === undefined) return
    // The shelf between beds. Where the upper bed is wider it overhangs.
    for (let side = 0; side < SIDES; side += 1) {
      const next = (side + 1) % SIDES
      const outer0 = band.high[side] ?? [0, 0, 0]
      const outer1 = band.high[next] ?? [0, 0, 0]
      const inner0 = above.low[side] ?? [0, 0, 0]
      const inner1 = above.low[next] ?? [0, 0, 0]
      tri(outer0, outer1, inner1)
      tri(outer0, inner1, inner0)
    }
  })

  const top = rings[rings.length - 1]?.high ?? []
  const centre = mean(top)
  for (let side = 0; side < SIDES; side += 1) {
    const next = (side + 1) % SIDES
    tri(centre, top[side] ?? centre, top[next] ?? centre)
  }
  // Closed underneath too: the arch lays this mesh across its feet, and
  // from below an open foot would show the sky through the span.
  const foot = rings[0]?.low ?? []
  const footMiddle = mean(foot)
  for (let side = 0; side < SIDES; side += 1) {
    const next = (side + 1) % SIDES
    tri(footMiddle, foot[next] ?? footMiddle, foot[side] ?? footMiddle)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

function ring(stratum: Stratum, y: number, brokenTop: boolean): Vec3[] {
  const points: Vec3[] = []
  for (let side = 0; side < SIDES; side += 1) {
    const angle = (side / SIDES) * Math.PI * 2 + stratum.twist
    let radius = stratum.radius
    if (side === stratum.bite) radius *= 0.62
    if (side === stratum.shoulder) radius *= 1.16
    let height = y
    if (brokenTop && stratum.y1 === 1) {
      // One side of the crown has fallen away.
      const chip = Math.max(0, Math.cos(angle - 1.1))
      height -= 0.1 * chip
      if (side === stratum.bite) height -= 0.06
    }
    points.push([
      stratum.ox + Math.cos(angle) * radius,
      height,
      stratum.oz + Math.sin(angle) * radius,
    ])
  }
  return points
}

function mean(points: readonly Vec3[]): Vec3 {
  let x = 0
  let y = 0
  let z = 0
  for (const point of points) {
    x += point[0]
    y += point[1]
    z += point[2]
  }
  const n = points.length || 1
  return [x / n, y / n, z / n]
}
