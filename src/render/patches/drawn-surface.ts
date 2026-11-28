import type { PatchKey, Vec3 } from './cube'

/**
 * Where a ray from the planet's centre meets a patch's own drawn triangles:
 * the ground's, or the water sheet laid on the same grid. Pure arithmetic on
 * the arrays the patch is drawn from, so the page (Terrain.drawnGround,
 * Terrain.drawnWater) and a test over a worker-made patch read the same
 * triangle the GPU draws.
 *
 * `u` and `v` are the direction's face coordinates (cube.ts
 * `faceCoordinates`); the patch's grid squares are split (a, b, c) and
 * (b, d, c), as `patchIndex` orders them.
 */
interface Hit {
  readonly radius: number
  /** The triangle's three vertices and the hit's weight on each. */
  readonly corners: readonly [number, number, number]
  readonly weights: readonly [number, number, number]
}

function hitOnGrid(
  positions: ArrayLike<number>,
  key: PatchKey,
  segments: number,
  u: number,
  v: number,
  direction: Vec3,
): Hit | undefined {
  const side = segments + 1
  const cells = 2 ** key.level
  const gx = (((u + 1) / 2) * cells - key.x) * segments
  const gy = (((v + 1) / 2) * cells - key.y) * segments
  const i = Math.min(segments - 1, Math.max(0, Math.floor(gx)))
  const j = Math.min(segments - 1, Math.max(0, Math.floor(gy)))
  const a = j * side + i
  const b = a + 1
  const c = a + side
  const d = c + 1
  const corners: [number, number, number] = gx - i + (gy - j) <= 1 ? [a, b, c] : [b, d, c]
  const at = (n: number): Vec3 => [
    positions[n * 3] ?? 0,
    positions[n * 3 + 1] ?? 0,
    positions[n * 3 + 2] ?? 0,
  ]
  const A = at(corners[0])
  const B = at(corners[1])
  const C = at(corners[2])
  const e1: Vec3 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]
  const e2: Vec3 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]
  const n: Vec3 = [
    e1[1] * e2[2] - e1[2] * e2[1],
    e1[2] * e2[0] - e1[0] * e2[2],
    e1[0] * e2[1] - e1[1] * e2[0],
  ]
  const along = n[0] * direction[0] + n[1] * direction[1] + n[2] * direction[2]
  if (Math.abs(along) < 1e-12) return undefined
  const radius = (n[0] * A[0] + n[1] * A[1] + n[2] * A[2]) / along
  // Barycentric weights of the hit on the triangle's plane.
  const p: Vec3 = [
    direction[0] * radius - A[0],
    direction[1] * radius - A[1],
    direction[2] * radius - A[2],
  ]
  const d00 = e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2]
  const d01 = e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]
  const d11 = e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]
  const d20 = p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2]
  const d21 = p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]
  const det = d00 * d11 - d01 * d01
  if (Math.abs(det) < 1e-30) return undefined
  const wb = (d11 * d20 - d01 * d21) / det
  const wc = (d00 * d21 - d01 * d20) / det
  return { radius, corners, weights: [1 - wb - wc, wb, wc] }
}

/** The ground's radius under a direction on one patch, and its painted colour there. */
export function groundOnPatch(
  ground: { readonly positions: ArrayLike<number>; readonly colours: ArrayLike<number> },
  key: PatchKey,
  segments: number,
  u: number,
  v: number,
  direction: Vec3,
): { readonly radius: number; readonly colour: Vec3 } | undefined {
  const hit = hitOnGrid(ground.positions, key, segments, u, v, direction)
  if (hit === undefined) return undefined
  const w = hit.corners[0]
  const c = ground.colours
  return { radius: hit.radius, colour: [c[w * 3] ?? 0.4, c[w * 3 + 1] ?? 0.4, c[w * 3 + 2] ?? 0.4] }
}

export interface WaterArrays {
  readonly positions: ArrayLike<number>
  /** 1 where the vertex is dry ground with the sheet held under it. */
  readonly dry: ArrayLike<number>
  /** The water's depth over the floor at each vertex, radius units. */
  readonly depth: ArrayLike<number>
  /** 1 for a lake or river, 0 for the sea, every `inlandStride` values. */
  readonly inland: ArrayLike<number>
  readonly inlandStride: number
}

export type DrawnWater =
  | { readonly kind: 'water'; readonly radius: number; readonly inland: boolean }
  | { readonly kind: 'dry' }

/**
 * The water surface drawn under a direction on one patch, read as the water
 * shader decides what to draw (water-detail.ts): a fragment is discarded
 * where the interpolated `dry` passes 0.97, or where inland water has no
 * depth left. Otherwise the surface is the sheet's own triangle. The
 * shader's small wave lift (swell, creek crests) is not included.
 */
export function waterOnPatch(
  water: WaterArrays | undefined,
  key: PatchKey,
  segments: number,
  u: number,
  v: number,
  direction: Vec3,
): DrawnWater {
  if (water === undefined) return { kind: 'dry' }
  const hit = hitOnGrid(water.positions, key, segments, u, v, direction)
  if (hit === undefined) return { kind: 'dry' }
  const mix = (values: ArrayLike<number>, stride = 1): number =>
    hit.corners.reduce(
      (sum, corner, k) => sum + (values[corner * stride] ?? 0) * (hit.weights[k] ?? 0),
      0,
    )
  const dry = mix(water.dry)
  const inland = mix(water.inland, water.inlandStride)
  const depth = mix(water.depth)
  if (dry > 0.97 || (inland > 0.5 && depth <= 0)) return { kind: 'dry' }
  return { kind: 'water', radius: hit.radius, inland: inland > 0.5 }
}
