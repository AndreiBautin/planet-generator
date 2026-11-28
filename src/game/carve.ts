import type { V3 } from './frame'
import type { Edit } from './world'

/**
 * Dug ground as a field: the drawn ground's height, cut by every dig and
 * built back by every fill, sampled on a half-metre grid in eight-metre
 * chunks of a camp. The page draws a chunk's surface from these samples
 * (`meshChunk`) and collides with the same samples (`sampleChunk` read by
 * `densityIn`), so what is seen and what is stood on are one surface.
 *
 * Positive is air, negative is ground. A dig is a sphere of air, a fill a
 * sphere of ground, applied in order: dig sideways into a hill and the
 * hill stays standing over the hole — a cave, not a crater.
 *
 * A camp may have at most `MAX_CHUNKS` chunks carved, which is what the
 * ground shader can step aside for (render/survival/cut.ts); the server
 * refuses a dig that would carve another.
 */
export const CHUNK = 8
const CELL = 0.5
const CELLS = CHUNK / CELL
const SIDE = CELLS + 1
export const MAX_CHUNKS = 24

export type ChunkKey = readonly [number, number, number]
export const chunkName = (key: ChunkKey): string => key.join(',')

/** The chunks an edit can change: all its sphere's box touches, a cell's margin round. */
export function chunksTouched(edit: Edit): ChunkKey[] {
  const reach = edit.radius + CELL
  const low = edit.at.map((c) => Math.floor((c - reach) / CHUNK))
  const high = edit.at.map((c) => Math.floor((c + reach) / CHUNK))
  const out: ChunkKey[] = []
  for (let x = low[0] ?? 0; x <= (high[0] ?? 0); x += 1)
    for (let y = low[1] ?? 0; y <= (high[1] ?? 0); y += 1)
      for (let z = low[2] ?? 0; z <= (high[2] ?? 0); z += 1) out.push([x, y, z])
  return out
}

/** Every chunk carved, in the order first carved. */
export function chunksOf(edits: readonly Edit[]): ChunkKey[] {
  const seen = new Map<string, ChunkKey>()
  for (const edit of edits)
    for (const key of chunksTouched(edit))
      if (!seen.has(chunkName(key))) seen.set(chunkName(key), key)
  return [...seen.values()]
}

/** The field at a point, from the ground's height there and the edits. */
export function fieldAt(p: V3, groundY: number, edits: readonly Edit[]): number {
  let f = p[1] - groundY
  for (const edit of edits) {
    const away = Math.hypot(p[0] - edit.at[0], p[1] - edit.at[1], p[2] - edit.at[2])
    f = edit.op === 'dig' ? Math.max(f, edit.radius - away) : Math.min(f, away - edit.radius)
  }
  return f
}

/** A chunk's samples: (CELLS + 1)³ values, x fastest, then y, then z. */
export function sampleChunk(
  key: ChunkKey,
  groundY: (x: number, z: number) => number,
  edits: readonly Edit[],
): Float32Array {
  const origin = key.map((c) => c * CHUNK)
  const ox = origin[0] ?? 0
  const oy = origin[1] ?? 0
  const oz = origin[2] ?? 0
  const near = edits.filter((e) =>
    chunksTouched(e).some((k) => k[0] === key[0] && k[1] === key[1] && k[2] === key[2]),
  )
  const heights = new Float64Array(SIDE * SIDE)
  for (let k = 0; k < SIDE; k += 1)
    for (let i = 0; i < SIDE; i += 1) heights[k * SIDE + i] = groundY(ox + i * CELL, oz + k * CELL)
  const out = new Float32Array(SIDE * SIDE * SIDE)
  for (let k = 0; k < SIDE; k += 1)
    for (let j = 0; j < SIDE; j += 1)
      for (let i = 0; i < SIDE; i += 1) {
        const p: V3 = [ox + i * CELL, oy + j * CELL, oz + k * CELL]
        out[(k * SIDE + j) * SIDE + i] = fieldAt(p, heights[k * SIDE + i] ?? 0, near)
      }
  return out
}

const at = (s: Float32Array, i: number, j: number, k: number): number =>
  s[
    (Math.min(CELLS, Math.max(0, k)) * SIDE + Math.min(CELLS, Math.max(0, j))) * SIDE +
      Math.min(CELLS, Math.max(0, i))
  ] ?? 1

/** The sampled field at a point inside a chunk: trilinear, as the mesh is drawn between samples. */
export function densityIn(samples: Float32Array, key: ChunkKey, p: V3): number {
  const gx = (p[0] - key[0] * CHUNK) / CELL
  const gy = (p[1] - key[1] * CHUNK) / CELL
  const gz = (p[2] - key[2] * CHUNK) / CELL
  const i = Math.min(CELLS - 1, Math.max(0, Math.floor(gx)))
  const j = Math.min(CELLS - 1, Math.max(0, Math.floor(gy)))
  const k = Math.min(CELLS - 1, Math.max(0, Math.floor(gz)))
  const fx = gx - i
  const fy = gy - j
  const fz = gz - k
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t
  const x00 = lerp(at(samples, i, j, k), at(samples, i + 1, j, k), fx)
  const x10 = lerp(at(samples, i, j + 1, k), at(samples, i + 1, j + 1, k), fx)
  const x01 = lerp(at(samples, i, j, k + 1), at(samples, i + 1, j, k + 1), fx)
  const x11 = lerp(at(samples, i, j + 1, k + 1), at(samples, i + 1, j + 1, k + 1), fx)
  return lerp(lerp(x00, x10, fy), lerp(x01, x11, fy), fz)
}

export const chunkOf = (p: V3): ChunkKey => [
  Math.floor(p[0] / CHUNK),
  Math.floor(p[1] / CHUNK),
  Math.floor(p[2] / CHUNK),
]

/** Six tetrahedra round the cube's long diagonal; corner = x + 2y + 4z. */
const TETS: readonly (readonly [number, number, number, number])[] = [
  [0, 1, 3, 7],
  [0, 3, 2, 7],
  [0, 2, 6, 7],
  [0, 6, 4, 7],
  [0, 4, 5, 7],
  [0, 5, 1, 7],
]

/**
 * The surface of a chunk's samples, as triangles in camp metres, wound to
 * face the air, with normals from the field's own slope. Marching
 * tetrahedra: no lookup tables, and no holes between cells.
 */
export function meshChunk(
  samples: Float32Array,
  key: ChunkKey,
): { readonly positions: Float32Array; readonly normals: Float32Array } {
  const positions: number[] = []
  const normals: number[] = []
  const ox = key[0] * CHUNK
  const oy = key[1] * CHUNK
  const oz = key[2] * CHUNK
  const corner: V3[] = Array.from({ length: 8 }, () => [0, 0, 0] as V3)
  const value = new Float64Array(8)
  const gradient = (p: V3): V3 => {
    const h = CELL * 0.5
    const g: V3 = [
      densityIn(samples, key, [p[0] + h, p[1], p[2]]) -
        densityIn(samples, key, [p[0] - h, p[1], p[2]]),
      densityIn(samples, key, [p[0], p[1] + h, p[2]]) -
        densityIn(samples, key, [p[0], p[1] - h, p[2]]),
      densityIn(samples, key, [p[0], p[1], p[2] + h]) -
        densityIn(samples, key, [p[0], p[1], p[2] - h]),
    ]
    const length = Math.hypot(g[0], g[1], g[2]) || 1
    return [g[0] / length, g[1] / length, g[2] / length]
  }
  const cross = (a: V3, b: V3, c: V3): V3 => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    return [
      (u[1] ?? 0) * (v[2] ?? 0) - (u[2] ?? 0) * (v[1] ?? 0),
      (u[2] ?? 0) * (v[0] ?? 0) - (u[0] ?? 0) * (v[2] ?? 0),
      (u[0] ?? 0) * (v[1] ?? 0) - (u[1] ?? 0) * (v[0] ?? 0),
    ]
  }
  const emit = (a: V3, b: V3, c: V3, airward: V3): void => {
    const n = cross(a, b, c)
    const flip = n[0] * airward[0] + n[1] * airward[1] + n[2] * airward[2] < 0
    const tri = flip ? [a, c, b] : [a, b, c]
    for (const p of tri) {
      positions.push(p[0], p[1], p[2])
      const g = gradient(p)
      normals.push(g[0], g[1], g[2])
    }
  }
  const cut = (p: V3, q: V3, fp: number, fq: number): V3 => {
    const t = fp / (fp - fq)
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]
  }
  for (let k = 0; k < CELLS; k += 1)
    for (let j = 0; j < CELLS; j += 1)
      for (let i = 0; i < CELLS; i += 1) {
        let solid = 0
        for (let c = 0; c < 8; c += 1) {
          const ci = i + (c & 1)
          const cj = j + ((c >> 1) & 1)
          const ck = k + ((c >> 2) & 1)
          corner[c] = [ox + ci * CELL, oy + cj * CELL, oz + ck * CELL]
          const f = at(samples, ci, cj, ck)
          value[c] = f
          if (f < 0) solid += 1
        }
        if (solid === 0 || solid === 8) continue
        for (const tet of TETS) {
          const inside = tet.filter((c) => (value[c] ?? 0) < 0)
          const outside = tet.filter((c) => (value[c] ?? 0) >= 0)
          if (inside.length === 0 || outside.length === 0) continue
          const pos = (c: number): V3 => corner[c] ?? [0, 0, 0]
          const val = (c: number): number => value[c] ?? 0
          // Towards the air: from the solid corners' middle to the air corners'.
          const mid = (list: readonly number[]): V3 => {
            const s = [0, 0, 0]
            for (const c of list) {
              const p = pos(c)
              s[0] = (s[0] ?? 0) + p[0] / list.length
              s[1] = (s[1] ?? 0) + p[1] / list.length
              s[2] = (s[2] ?? 0) + p[2] / list.length
            }
            return [s[0] ?? 0, s[1] ?? 0, s[2] ?? 0]
          }
          const a = mid(inside)
          const b = mid(outside)
          const airward: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
          const edge = (p: number, q: number): V3 => cut(pos(p), pos(q), val(p), val(q))
          if (inside.length === 1 || outside.length === 1) {
            const lone = inside.length === 1 ? inside : outside
            const rest = inside.length === 1 ? outside : inside
            const l = lone[0] ?? 0
            emit(edge(l, rest[0] ?? 0), edge(l, rest[1] ?? 0), edge(l, rest[2] ?? 0), airward)
          } else {
            const [p0, p1] = [inside[0] ?? 0, inside[1] ?? 0]
            const [q0, q1] = [outside[0] ?? 0, outside[1] ?? 0]
            const e00 = edge(p0, q0)
            const e01 = edge(p0, q1)
            const e10 = edge(p1, q0)
            const e11 = edge(p1, q1)
            emit(e00, e01, e11, airward)
            emit(e00, e11, e10, airward)
          }
        }
      }
  return { positions: Float32Array.from(positions), normals: Float32Array.from(normals) }
}
