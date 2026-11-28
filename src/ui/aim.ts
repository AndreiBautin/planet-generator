import type { V3 } from '@/game/frame'
import { PIECE_SPECS, type PieceKind } from '@/game/items'
import { rayBox, raySphere } from '@/game/shape'
import type { Piece } from '@/game/world'

import type { Field } from './walk'

/**
 * What the crosshair is on, and where a building piece would go: pure, so
 * tested without a page. The page passes what is near in the camp frame;
 * this finds the nearest thing the ray from the eye meets.
 */
export type Target =
  | {
      readonly kind: 'tree'
      readonly id: string
      readonly at: V3
      readonly size: number
      readonly hit: V3
    }
  | {
      readonly kind: 'prop'
      readonly id: string
      readonly prop: 'boulder' | 'pebble' | 'bush'
      readonly hit: V3
    }
  | { readonly kind: 'piece'; readonly id: number; readonly piece: PieceKind; readonly hit: V3 }
  | { readonly kind: 'drop'; readonly id: number; readonly hit: V3 }
  | { readonly kind: 'bag'; readonly id: number; readonly hit: V3 }
  | { readonly kind: 'creature'; readonly id: number; readonly hit: V3 }
  | { readonly kind: 'ground'; readonly hit: V3; readonly normal: V3 }

export interface Near {
  readonly trees: readonly { readonly id: string; readonly at: V3; readonly height: number }[]
  readonly props: readonly {
    readonly id: string
    readonly kind: 'boulder' | 'pebble' | 'bush'
    readonly at: V3
    readonly radius: number
  }[]
  readonly pieces: readonly Piece[]
  readonly drops: readonly { readonly id: number; readonly at: V3 }[]
  readonly bags: readonly { readonly id: number; readonly at: V3 }[]
  readonly creatures: readonly { readonly id: number; readonly at: V3; readonly radius: number }[]
}

/** A tree's trunk, for being hit and bumped into: a share of its height. */
export const trunkRadius = (height: number): number => 0.25 + height * 0.012

const along = (from: V3, dir: V3, t: number): V3 => [
  from[0] + dir[0] * t,
  from[1] + dir[1] * t,
  from[2] + dir[2] * t,
]

/** Ray against an upright cylinder from `foot` up `height`. */
function rayTrunk(
  foot: V3,
  radius: number,
  height: number,
  from: V3,
  dir: V3,
  reach: number,
): number {
  const ox = from[0] - foot[0]
  const oz = from[2] - foot[2]
  const a = dir[0] * dir[0] + dir[2] * dir[2]
  if (a < 1e-9) return Infinity
  const b = ox * dir[0] + oz * dir[2]
  const c = ox * ox + oz * oz - radius * radius
  const disc = b * b - a * c
  if (disc < 0) return Infinity
  const t = (-b - Math.sqrt(disc)) / a
  if (t < 0 || t > reach) return Infinity
  const y = from[1] + dir[1] * t - foot[1]
  return y >= -0.5 && y <= height ? t : Infinity
}

export function aim(
  from: V3,
  dir: V3,
  reach: number,
  near: Near,
  ground: Field,
): Target | undefined {
  let best = Infinity
  let target: Target | undefined
  const offer = (t: number, make: (hit: V3) => Target): void => {
    if (t < best) {
      best = t
      target = make(along(from, dir, t))
    }
  }
  for (const tree of near.trees)
    offer(
      rayTrunk(tree.at, trunkRadius(tree.height) + 0.15, tree.height * 0.6, from, dir, reach),
      (hit) => ({
        kind: 'tree',
        id: tree.id,
        at: tree.at,
        size: tree.height / 15,
        hit,
      }),
    )
  for (const prop of near.props)
    offer(raySphere(prop.at, prop.radius, from, dir, reach), (hit) => ({
      kind: 'prop',
      id: prop.id,
      prop: prop.kind,
      hit,
    }))
  for (const piece of near.pieces)
    offer(rayBox(piece, from, dir, reach), (hit) => ({
      kind: 'piece',
      id: piece.id,
      piece: piece.kind,
      hit,
    }))
  for (const drop of near.drops)
    offer(raySphere(drop.at, 0.45, from, dir, reach), (hit) => ({ kind: 'drop', id: drop.id, hit }))
  for (const bag of near.bags)
    offer(raySphere(bag.at, 0.55, from, dir, reach), (hit) => ({ kind: 'bag', id: bag.id, hit }))
  for (const c of near.creatures)
    offer(raySphere(c.at, c.radius + 0.2, from, dir, reach), (hit) => ({
      kind: 'creature',
      id: c.id,
      hit,
    }))
  // The ground, marched in short steps and refined where the ray goes in.
  const limit = Math.min(best, reach)
  let last = ground(from)
  for (let t = 0.1; t <= limit; t += 0.1) {
    const value = ground(along(from, dir, t))
    if (value < 0 && last >= 0) {
      let low = t - 0.1
      let high = t
      for (let k = 0; k < 8; k += 1) {
        const mid = (low + high) / 2
        if (ground(along(from, dir, mid)) < 0) high = mid
        else low = mid
      }
      const hit = along(from, dir, high)
      const h = 0.05
      const g: V3 = [
        ground([hit[0] + h, hit[1], hit[2]]) - ground([hit[0] - h, hit[1], hit[2]]),
        ground([hit[0], hit[1] + h, hit[2]]) - ground([hit[0], hit[1] - h, hit[2]]),
        ground([hit[0], hit[1], hit[2] + h]) - ground([hit[0], hit[1], hit[2] - h]),
      ]
      const length = Math.hypot(...g) || 1
      return { kind: 'ground', hit, normal: [g[0] / length, g[1] / length, g[2] / length] }
    }
    last = value
  }
  return target
}

/** A grid three metres square for building: a piece snaps to its cells and their edges. */
const GRID = 3

export interface Placement {
  readonly at: V3
  readonly yaw: number
}

/**
 * Where a piece aimed at `point` goes, facing roughly `yaw`: floors and
 * roofs on a cell's middle, walls on the cell edge nearest the point, turned
 * a quarter at a time. A floor sits on the highest ground under its corners;
 * a wall stands on a floor there, or on the ground; a roof on the walls'
 * tops, or three metres over the ground. Campfires and beds go where aimed.
 */
export function placePiece(
  kind: PieceKind,
  point: V3,
  yaw: number,
  pieces: readonly Piece[],
  groundY: (x: number, z: number) => number,
  rotation = 0,
): Placement {
  const snap = (angle: number): number =>
    (((Math.round(angle / (Math.PI / 2)) % 4) + 4) % 4) * (Math.PI / 2)
  const quarter = snap(yaw)
  const turn = snap(rotation)
  if (kind === 'campfire' || kind === 'bed' || kind === 'ice') {
    return { at: [point[0], groundY(point[0], point[2]), point[2]], yaw: quarter }
  }
  const cx = Math.floor(point[0] / GRID) * GRID + GRID / 2
  const cz = Math.floor(point[2] / GRID) * GRID + GRID / 2
  const half = GRID / 2
  const cornersHigh = Math.max(
    groundY(cx - half, cz - half),
    groundY(cx + half, cz - half),
    groundY(cx - half, cz + half),
    groundY(cx + half, cz + half),
    groundY(cx, cz),
  )
  const floorAt = (x: number, z: number): Piece | undefined =>
    pieces.find(
      (p) => p.kind === 'floor' && Math.abs(p.at[0] - x) < 0.6 && Math.abs(p.at[2] - z) < 0.6,
    )
  if (kind === 'floor') {
    const below = floorAt(cx, cz)
    const base = below === undefined ? cornersHigh - 0.05 : below.at[1] + 3.2
    return { at: [cx, Math.round(base * 20) / 20, cz], yaw: turn }
  }
  if (kind === 'roof') {
    const walls = pieces.filter(
      (p) =>
        (p.kind === 'wall' || p.kind === 'stone-wall') &&
        Math.hypot(p.at[0] - cx, p.at[2] - cz) < half + 0.4,
    )
    const top =
      walls.length > 0
        ? Math.max(...walls.map((w) => w.at[1] + PIECE_SPECS[w.kind].size[1]))
        : cornersHigh + 3
    return { at: [cx, top, cz], yaw: turn }
  }
  // A wall: the nearest of the cell's four edges.
  const dx = point[0] - cx
  const dz = point[2] - cz
  const alongX = Math.abs(dz) > Math.abs(dx)
  const edgeX = alongX ? 0 : Math.sign(dx || 1) * half
  const edgeZ = alongX ? Math.sign(dz || 1) * half : 0
  // Rotate the selected EDGE as well as its wall: never leave a wall
  // crossing a cell's middle when R turns it by a quarter.
  const ex = cx + Math.cos(turn) * edgeX + Math.sin(turn) * edgeZ
  const ez = cz - Math.sin(turn) * edgeX + Math.cos(turn) * edgeZ
  const floor = floorAt(cx, cz)
  const base =
    floor === undefined
      ? Math.min(groundY(ex, ez), cornersHigh) - 0.05
      : floor.at[1] + PIECE_SPECS.floor.size[1]
  return { at: [ex, Math.round(base * 20) / 20, ez], yaw: (alongX ? 0 : Math.PI / 2) + turn }
}
