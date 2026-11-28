/**
 * A camp's own flat frame, in metres, laid on the planet at its anchor.
 *
 * The planet is drawn with a radius of one; a tree stands 0.0015 tall,
 * about fifteen metres, so a metre is 1e-4 of the radius. A camp is a
 * couple of hundred metres across, where the planet's curve drops half a
 * metre: the frame keeps every height exact by measuring the ground along
 * its own vertical column (`columnHeight`), and is otherwise flat.
 *
 * x runs east, y up the anchor's radial, z completes a right-handed frame.
 * The origin is the anchor's direction at radius one, so a frame is the
 * same function of its anchor on the page and on the server.
 */
export type V3 = readonly [number, number, number]

export const METRE = 1e-4

export interface Frame {
  readonly anchor: V3
  readonly east: V3
  readonly up: V3
  readonly across: V3
}

const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
export const unit3 = (a: V3): V3 => {
  const length = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / length, a[1] / length, a[2] / length]
}

export function frameAt(anchor: V3): Frame {
  const up = unit3(anchor)
  const helper: V3 = Math.abs(up[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0]
  const east = unit3(cross(helper, up))
  const across = cross(east, up)
  return { anchor: up, east, up, across }
}

/** A point of the frame, in metres, as a point of the planet (radius units). */
export function toPlanet(frame: Frame, local: V3): V3 {
  const [x, y, z] = local
  const { up, east, across } = frame
  return [
    up[0] + METRE * (x * east[0] + y * up[0] + z * across[0]),
    up[1] + METRE * (x * east[1] + y * up[1] + z * across[1]),
    up[2] + METRE * (x * east[2] + y * up[2] + z * across[2]),
  ]
}

/** A point of the planet as metres in the frame. */
export function toLocal(frame: Frame, point: V3): V3 {
  const d: V3 = [point[0] - frame.up[0], point[1] - frame.up[1], point[2] - frame.up[2]]
  return [dot(d, frame.east) / METRE, dot(d, frame.up) / METRE, dot(d, frame.across) / METRE]
}

/** A direction in the frame (metres, unscaled) as a direction of the planet. */
export function directionToPlanet(frame: Frame, local: V3): V3 {
  const [x, y, z] = local
  const { up, east, across } = frame
  return [
    x * east[0] + y * up[0] + z * across[0],
    x * east[1] + y * up[1] + z * across[1],
    x * east[2] + y * up[2] + z * across[2],
  ]
}

/** Where a unit direction of the planet falls on the frame's level plane, x and z in metres. */
export function planOf(frame: Frame, direction: V3): readonly [number, number] {
  const d = unit3(direction)
  // Scale the ray out to the frame's plane through its origin.
  const along = dot(d, frame.up)
  const reach = along > 1e-6 ? 1 / along : 1
  const p: V3 = [d[0] * reach, d[1] * reach, d[2] * reach]
  const local = toLocal(frame, p)
  return [local[0], local[2]]
}

/**
 * The height of the ground in a vertical column of the frame: where the
 * column (x, z) meets a ground given as a radius per planet direction.
 * Two refinements of the direction take it to well under a millimetre
 * across a camp.
 */
export function columnHeight(
  frame: Frame,
  x: number,
  z: number,
  radiusAt: (direction: V3) => number | undefined,
): number | undefined {
  let y = 0
  for (let pass = 0; pass < 3; pass += 1) {
    const p = toPlanet(frame, [x, y, z])
    const length = Math.hypot(p[0], p[1], p[2])
    const radius = radiusAt([p[0] / length, p[1] / length, p[2] / length])
    if (radius === undefined) return undefined
    // Along the column the radius grows by the column's share of radial.
    const radial = dot(frame.up, [p[0] / length, p[1] / length, p[2] / length])
    y += (radius - length) / METRE / Math.max(0.5, radial)
  }
  return y
}

/** Angle between two unit directions, radians. */
export const arcBetween = (a: V3, b: V3): number =>
  Math.acos(Math.min(1, Math.max(-1, dot(unit3(a), unit3(b)))))
