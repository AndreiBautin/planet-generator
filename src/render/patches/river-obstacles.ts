import { directionOn, keyOf, patchAt, patchUv, type PatchKey, type Vec3 } from './cube'
import { solveChannelFlow } from './channel-flow'

interface Probe {
  readonly floor: number
  readonly water: number
  readonly river: number
  readonly travel: number
  readonly across: number
}
interface Tile {
  readonly key: PatchKey
  readonly wet: Uint8Array
  readonly field: ReturnType<typeof solveChannelFlow>
}

// Fixed world sampling, independent of whichever terrain LOD asks first.
const LEVEL = 7
const SEGMENTS = 64
const HALO = 6
const SIDE = SEGMENTS + 1 + HALO * 2
const CACHE_LIMIT = 24
const worlds = new WeakMap<object, Map<number, Tile>>()

function tileFor(key: PatchKey, sample: (at: Vec3) => Probe): Tile {
  const count = SIDE * SIDE
  const wet = new Uint8Array(count)
  const depth = new Float32Array(count)
  const travel = new Float32Array(count)
  const across = new Float32Array(count)
  let step = 0
  for (let j = 0; j < SIDE; j += 1)
    for (let i = 0; i < SIDE; i += 1) {
      const [u, v] = patchUv(key, (i - HALO) / SEGMENTS, (j - HALO) / SEGMENTS)
      const at = directionOn(key.face, u, v)
      const probe = sample(at)
      const index = j * SIDE + i
      wet[index] = probe.river > 0.35 && probe.water > probe.floor + 1e-7 ? 1 : 0
      depth[index] = wet[index] === 1 ? probe.water - probe.floor : 0
      travel[index] = Number.isFinite(probe.travel) ? probe.travel : 0
      across[index] = Number.isFinite(probe.across) ? probe.across : 0
      if (i === HALO && j === HALO) {
        const [nu, nv] = patchUv(key, 1 / SEGMENTS, 0)
        const next = directionOn(key.face, nu, nv)
        step = Math.hypot(next[0] - at[0], next[1] - at[1], next[2] - at[2])
      }
    }
  return { key, wet, field: solveChannelFlow({ side: SIDE, step, wet, depth, travel, across }) }
}

function coordinates(at: Vec3, key: PatchKey): readonly [number, number] {
  const [x, y, z] = at
  const frame = [
    [-z, y, x],
    [z, y, -x],
    [x, -z, y],
    [x, z, -y],
    [x, y, z],
    [-x, y, -z],
  ][key.face] ?? [x, y, z]
  const base = frame[2] ?? 1
  const u = (Math.atan((frame[0] ?? 0) / base) * 4) / Math.PI
  const v = (Math.atan((frame[1] ?? 0) / base) * 4) / Math.PI
  return [
    ((u + 1) * 0.5 * 2 ** LEVEL - key.x) * SEGMENTS + HALO,
    ((v + 1) * 0.5 * 2 ** LEVEL - key.y) * SEGMENTS + HALO,
  ]
}

export function riverObstacleAt(
  world: object,
  at: Vec3,
  sample: (at: Vec3) => Probe,
  here: Probe = sample(at),
): {
  readonly travel: number
  readonly across: number
  readonly velocity: Vec3
  readonly wake: number
} {
  if (here.river <= 0.35 || !(here.water > here.floor + 1e-7))
    return { travel: 0, across: 0, velocity: [0, 0, 0], wake: 0 }
  let tiles = worlds.get(world)
  if (tiles === undefined) {
    tiles = new Map()
    worlds.set(world, tiles)
  }
  const key = patchAt(at, LEVEL)
  const id = keyOf(key)
  let tile = tiles.get(id)
  if (tile === undefined) {
    tile = tileFor(key, sample)
    tiles.set(id, tile)
    if (tiles.size > CACHE_LIMIT) {
      const oldest = tiles.keys().next().value
      if (oldest !== undefined) tiles.delete(oldest)
    }
  }
  const [gx, gy] = coordinates(at, key)
  const ix = Math.max(0, Math.min(SIDE - 2, Math.floor(gx)))
  const iy = Math.max(0, Math.min(SIDE - 2, Math.floor(gy)))
  const fx = Math.max(0, Math.min(1, gx - ix))
  const fy = Math.max(0, Math.min(1, gy - iy))
  let total = 0,
    travel = 0,
    across = 0,
    vx = 0,
    vy = 0,
    wake = 0
  for (let dj = 0; dj < 2; dj += 1)
    for (let di = 0; di < 2; di += 1) {
      const index = (iy + dj) * SIDE + ix + di
      if (tile.wet[index] !== 1) continue
      const w = (di === 0 ? 1 - fx : fx) * (dj === 0 ? 1 - fy : fy)
      total += w
      travel += (tile.field.travel[index] ?? 0) * w
      across += (tile.field.across[index] ?? 0) * w
      vx += (tile.field.velocity[index * 2] ?? 0) * w
      vy += (tile.field.velocity[index * 2 + 1] ?? 0) * w
      wake += (tile.field.wake[index] ?? 0) * w
    }
  if (total < 1e-8) return { travel: 0, across: 0, velocity: [0, 0, 0], wake: 0 }
  const [u, v] = patchUv(key, (gx - HALO) / SEGMENTS, (gy - HALO) / SEGMENTS)
  const delta = 0.00001
  const a = directionOn(key.face, u + delta, v)
  const b = directionOn(key.face, u, v + delta)
  const ax = a[0] - at[0],
    ay = a[1] - at[1],
    az = a[2] - at[2]
  const bx = b[0] - at[0],
    by = b[1] - at[1],
    bz = b[2] - at[2]
  const al = Math.hypot(ax, ay, az) || 1
  const bl = Math.hypot(bx, by, bz) || 1
  const dx = ((ax / al) * vx + (bx / bl) * vy) / total
  const dy = ((ay / al) * vx + (by / bl) * vy) / total
  const dz = ((az / al) * vx + (bz / bl) * vy) / total
  const radial = dx * at[0] + dy * at[1] + dz * at[2]
  const tangent: Vec3 = [dx - at[0] * radial, dy - at[1] * radial, dz - at[2] * radial]
  const scale = Math.min(1, 2 / (Math.hypot(...tangent) || 1))
  const velocity: Vec3 = [tangent[0] * scale, tangent[1] * scale, tangent[2] * scale]
  // Anchor transport coordinates at each fixed world-tile boundary. The
  // physical velocity still honours its walls; this removes an arbitrary
  // accumulated travel-time offset between independently solved tiles.
  const edge = Math.min(gx - HALO, gy - HALO, SEGMENTS + HALO - gx, SEGMENTS + HALO - gy)
  const t = Math.max(0, Math.min(1, edge / HALO))
  const blend = t * t * (3 - 2 * t)
  return {
    travel: here.travel + (travel / total - here.travel) * blend,
    across: here.across + (across / total - here.across) * blend,
    velocity,
    wake: wake / total,
  }
}
