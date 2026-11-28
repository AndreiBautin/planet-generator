import { PIECE_SPECS, type PieceKind } from './items'
import type { V3 } from './frame'
import type { Piece } from './world'

/**
 * The shapes of built things, as signed distances: what a body collides
 * with, what a ray hits, and what counts as a roof over somebody. One
 * definition, so the page's collision and the server's rules agree with
 * the meshes drawn from the same sizes.
 *
 * A piece's `at` is the middle of its base; it is a box `size` across,
 * turned by `yaw` about the vertical.
 */
export function boxDistance(piece: Pick<Piece, 'kind' | 'at' | 'yaw'>, p: V3): number {
  return boxDistanceOf(piece.kind, piece.at, piece.yaw, p)
}

export function boxDistanceOf(kind: PieceKind, at: V3, yaw: number, p: V3): number {
  const [sx, sy, sz] = PIECE_SPECS[kind].size
  const dx = p[0] - at[0]
  const dz = p[2] - at[2]
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  // Into the piece's own frame.
  const lx = c * dx - s * dz
  const lz = s * dx + c * dz
  const ly = p[1] - (at[1] + sy / 2)
  const qx = Math.abs(lx) - sx / 2
  const qy = Math.abs(ly) - sy / 2
  const qz = Math.abs(lz) - sz / 2
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0))
  return outside + Math.min(Math.max(qx, qy, qz), 0)
}

/** Where a ray first enters a piece's box, metres along it, or Infinity. */
export function rayBox(
  piece: Pick<Piece, 'kind' | 'at' | 'yaw'>,
  from: V3,
  direction: V3,
  reach: number,
): number {
  const [sx, sy, sz] = PIECE_SPECS[piece.kind].size
  const c = Math.cos(piece.yaw)
  const s = Math.sin(piece.yaw)
  const ox = from[0] - piece.at[0]
  const oz = from[2] - piece.at[2]
  const o = [c * ox - s * oz, from[1] - (piece.at[1] + sy / 2), s * ox + c * oz]
  const d = [c * direction[0] - s * direction[2], direction[1], s * direction[0] + c * direction[2]]
  const half = [sx / 2, sy / 2, sz / 2]
  let near = 0
  let far = reach
  for (let axis = 0; axis < 3; axis += 1) {
    const oa = o[axis] ?? 0
    const da = d[axis] ?? 0
    const h = half[axis] ?? 0
    if (Math.abs(da) < 1e-9) {
      if (Math.abs(oa) > h) return Infinity
      continue
    }
    let t1 = (-h - oa) / da
    let t2 = (h - oa) / da
    if (t1 > t2) [t1, t2] = [t2, t1]
    near = Math.max(near, t1)
    far = Math.min(far, t2)
    if (near > far) return Infinity
  }
  return near
}

/** Ray into a sphere: distance along it, or Infinity. */
export function raySphere(
  centre: V3,
  radius: number,
  from: V3,
  direction: V3,
  reach: number,
): number {
  const ox = from[0] - centre[0]
  const oy = from[1] - centre[1]
  const oz = from[2] - centre[2]
  const b = ox * direction[0] + oy * direction[1] + oz * direction[2]
  const c = ox * ox + oy * oy + oz * oz - radius * radius
  const disc = b * b - c
  if (disc < 0) return Infinity
  const t = -b - Math.sqrt(disc)
  const hit = t < 0 ? (c < 0 ? 0 : Infinity) : t
  return hit <= reach ? hit : Infinity
}

const horizontal = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2])

/**
 * Whether a point is in shelter: under a roof that stands over it, with
 * at least two walls close round. Not airtight — a lean-to with a roof
 * counts, which is what a first night needs.
 */
export function shelteredAt(pieces: readonly Piece[], p: V3): boolean {
  const roofed = pieces.some((piece) => {
    if (piece.kind !== 'roof' && piece.kind !== 'floor') return false
    if (piece.at[1] < p[1] + 0.9 || piece.at[1] > p[1] + 6) return false
    const [sx, , sz] = PIECE_SPECS[piece.kind].size
    const c = Math.cos(piece.yaw)
    const s = Math.sin(piece.yaw)
    const dx = p[0] - piece.at[0]
    const dz = p[2] - piece.at[2]
    return Math.abs(c * dx - s * dz) <= sx / 2 + 0.2 && Math.abs(s * dx + c * dz) <= sz / 2 + 0.2
  })
  if (!roofed) return false
  const walls = pieces.filter(
    (piece) =>
      (piece.kind === 'wall' || piece.kind === 'stone-wall') &&
      horizontal(piece.at, p) < 3.4 &&
      piece.at[1] < p[1] + 1.5 &&
      piece.at[1] + 3 > p[1],
  )
  return walls.length >= 2
}

/** Whether a campfire is burning within reach of a point, for warmth and fear. */
export const fireNear = (pieces: readonly Piece[], p: V3, reach: number): boolean =>
  pieces.some(
    (piece) =>
      (piece.kind === 'campfire' || piece.burning > 0) &&
      Math.hypot(piece.at[0] - p[0], piece.at[1] - p[1], piece.at[2] - p[2]) < reach,
  )
