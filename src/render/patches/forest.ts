import * as THREE from 'three'

import { DETAIL_CLOUD_SUN, DETAIL_NORMAL_MATRIX, TERRAIN_MORPH } from '../detail'
import { DETAIL_MOONS, MOON_SHADOW } from '../eclipse'
import { DETAIL_SEASON, LEAF_SEASON_GLSL } from '../leaves'
import { withMoonlight } from '../moonlight'
import { TOWN_GLOW_GLSL, withTownGlow } from '../town-glow'
import { withValleyFog } from '../valley-fog'
import type { PatchData } from './patch-data'

/**
 * The woods, as level of detail on the ground's own terms.
 *
 * Trees stand on the vertices of the ground's patches. At `TREE_LEVEL` a
 * vertex is a tree's place; finer ground shows the trees of its ancestor at
 * that level (terrain.ts), whose vertices are its own every second or
 * fourth one — so a tree stands exactly on the ground whatever level is
 * drawn under it. Coarser patches have a quarter as many vertices a level
 * up, and so a quarter as many trees, each the same size as ever: far
 * off, the painted canopy carries the wood.
 *
 * The change between levels is the ground's own blend. Over the distance
 * where a patch gives way to its parent, the trees on its odd vertices —
 * the ones the parent does not have — dissolve one by one, each over a
 * short stretch of the blend of its own; the ones it shares stay as they
 * are, and the parent then draws exactly those. No tree ever changes
 * size: an earlier scheme grew the shared trees to twice their height to
 * keep the cover constant, and as the eye's height moved the blend every
 * tree swelled and dwindled. Nothing waits on a worker, as the ground
 * already holds every vertex the trees need.
 *
 * Which vertices hold a tree is the painted canopy (`pattern.x`, which the
 * ground draws its woods from) against a hash of where the vertex is, so a
 * vertex shared by two levels makes the same decision in both.
 */
export const TREE_LEVEL = 6
/** The coarsest level that carries trees; past it they shrink away entirely. */
export const TREE_COARSEST = 4
/** How tall a tree of size 1 stands, in planet radii. */
const TREE_HEIGHT = 0.0015

const TRUNK = new THREE.Color(0.3, 0.22, 0.15)
const LEAF = new THREE.Color(1, 1, 1)

/**
 * Both kinds are one indexed model: `position` is the conifer,
 * `broadleaf` the broadleaf, and an instance picks a kind. One draw a
 * patch, where two meshes were half the frame's draw calls on a phone.
 *
 * The near tree is not a lathe. A tapered trunk stands clear, then
 * separated whorls of boughs with open air between them, and small clumps
 * only at the tips. The broadleaf uses the same triangles as limbs into a
 * crown, still with gaps, not a turned blob. Both stay inside the old
 * normalised silhouette (conifer radius 0.36 and height 1.05, broadleaf
 * 0.43 and 0.98) so the canopy floor still clears them. At most 360
 * triangles. Bark is the dark vertex colour, leaf the white one.
 *
 * The far model below is still the five-sided lathe, 60 triangles.
 */
const CONIFER: readonly (readonly [number, number])[] = [
  [0.05, 0],
  [0.05, 0.22],
  [0.36, 0.24],
  [0.08, 0.42],
  [0.3, 0.43],
  [0.07, 0.6],
  [0.24, 0.6],
  [0.06, 0.76],
  [0.17, 0.77],
  [0.04, 0.9],
  [0.001, 1.05],
]
const BROADLEAF: readonly (readonly [number, number])[] = [
  [0.06, 0],
  [0.06, 0.3],
  [0.26, 0.34],
  [0.38, 0.46],
  [0.43, 0.58],
  [0.41, 0.7],
  [0.34, 0.8],
  [0.24, 0.88],
  [0.13, 0.94],
  [0.05, 0.97],
  [0.001, 0.98],
]
/** The far model: five sides and the outline samples below, 60 triangles. */
const AROUND_FAR = 5
const FAR_POINTS = [0, 1, 2, 4, 6, 9, 10]

type Triple = readonly [number, number, number]

const sub3 = (a: Triple, b: Triple): [number, number, number] => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
]
const dot3 = (a: Triple, b: Triple): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross3 = (a: Triple, b: Triple): [number, number, number] => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const norm3 = (v: Triple): [number, number, number] => {
  const length = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / length, v[1] / length, v[2] / length]
}
const add3 = (a: Triple, b: Triple, scale: number): [number, number, number] => [
  a[0] + b[0] * scale,
  a[1] + b[1] * scale,
  a[2] + b[2] * scale,
]

/** A frame whose first axis follows `dir`, stable enough for a short bough. */
function frameOf(dir: Triple): { readonly side: Triple; readonly bin: Triple } {
  const helper: Triple = Math.abs(dir[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0]
  const side = norm3(cross3(helper, dir))
  return { side, bin: cross3(dir, side) }
}

type TreeDraft = {
  conifer: number[]
  broadleaf: number[]
  color: number[]
  index: number[]
}

function addVertex(draft: TreeDraft, conifer: Triple, broadleaf: Triple, bark: boolean): number {
  const at = draft.conifer.length / 3
  draft.conifer.push(conifer[0], conifer[1], conifer[2])
  draft.broadleaf.push(broadleaf[0], broadleaf[1], broadleaf[2])
  const tint = bark ? TRUNK : LEAF
  draft.color.push(tint.r, tint.g, tint.b)
  return at
}

const at3 = (values: readonly number[], index: number): Triple => [
  values[index * 3] ?? 0,
  values[index * 3 + 1] ?? 0,
  values[index * 3 + 2] ?? 0,
]

/** True when triangle i-j-k faces away from `from`. */
function facesOut(draft: TreeDraft, i: number, j: number, k: number, from: Triple): boolean {
  const pa = at3(draft.conifer, i)
  const pb = at3(draft.conifer, j)
  const pc = at3(draft.conifer, k)
  const mid: Triple = [
    (pa[0] + pb[0] + pc[0]) / 3,
    (pa[1] + pb[1] + pc[1]) / 3,
    (pa[2] + pb[2] + pc[2]) / 3,
  ]
  return dot3(cross3(sub3(pb, pa), sub3(pc, pa)), sub3(mid, from)) > 0
}

/**
 * A tube of `sides` around a bent centreline. The first ring is the shoulder
 * (often bark); the middle ring is the fat of a foliage mass. The tip is capped.
 */
function addTube(
  draft: TreeDraft,
  conifer: readonly Triple[],
  broadleaf: readonly Triple[],
  radii: readonly number[],
  barkRings: number,
  sides: number,
): void {
  const end = conifer.length - 1
  const dir = norm3(sub3(conifer[end] ?? [0, 1, 0], conifer[0] ?? [0, 0, 0]))
  const { side, bin } = frameOf(dir)
  const rings: number[] = []
  for (let ring = 0; ring < conifer.length; ring += 1) {
    const centre = conifer[ring] ?? [0, 0, 0]
    const other = broadleaf[ring] ?? centre
    const radius = radii[ring] ?? 0.01
    for (let s = 0; s < sides; s += 1) {
      const angle = (s / sides) * Math.PI * 2
      const spoke: Triple = [
        side[0] * Math.cos(angle) + bin[0] * Math.sin(angle),
        side[1] * Math.cos(angle) + bin[1] * Math.sin(angle),
        side[2] * Math.cos(angle) + bin[2] * Math.sin(angle),
      ]
      rings.push(
        addVertex(draft, add3(centre, spoke, radius), add3(other, spoke, radius), ring < barkRings),
      )
    }
  }
  for (let ring = 0; ring < conifer.length - 1; ring += 1) {
    const axis = conifer[ring] ?? [0, 0, 0]
    for (let s = 0; s < sides; s += 1) {
      const a = rings[ring * sides + s] ?? 0
      const b = rings[ring * sides + ((s + 1) % sides)] ?? 0
      const c = rings[(ring + 1) * sides + s] ?? 0
      const d = rings[(ring + 1) * sides + ((s + 1) % sides)] ?? 0
      if (facesOut(draft, a, b, d, axis)) draft.index.push(a, b, d, a, d, c)
      else draft.index.push(a, d, b, a, c, d)
    }
  }
  const tip = rings.length - sides
  const forward = sub3(conifer[end] ?? [0, 1, 0], conifer[end - 1] ?? [0, 0, 0])
  const pivot = rings[tip] ?? 0
  for (let s = 1; s < sides - 1; s += 1) {
    const j = rings[tip + s] ?? 0
    const k = rings[tip + s + 1] ?? 0
    const winding = dot3(
      cross3(
        sub3(at3(draft.conifer, j), at3(draft.conifer, pivot)),
        sub3(at3(draft.conifer, k), at3(draft.conifer, pivot)),
      ),
      forward,
    )
    if (winding > 0) draft.index.push(pivot, j, k)
    else draft.index.push(pivot, k, j)
  }
}

function addTrunk(draft: TreeDraft): void {
  const coniferR = [0.078, 0.058, 0.044, 0.03, 0.018, 0.006]
  const coniferY = [0, 0.08, 0.26, 0.5, 0.74, 1.02]
  const broadR = [0.09, 0.07, 0.052, 0.04, 0.03, 0.02]
  const broadY = [0, 0.07, 0.2, 0.36, 0.5, 0.64]
  const sides = 8
  const rings: number[] = []
  for (let ring = 0; ring < coniferY.length; ring += 1) {
    for (let s = 0; s < sides; s += 1) {
      const flare = ring === 0 && s % 3 === 0 ? 1.45 : 1
      const angle = (s / sides) * Math.PI * 2 + ring * 0.08
      const cos = Math.cos(angle)
      const sin = Math.sin(angle)
      const cr = (coniferR[ring] ?? 0.02) * flare
      const br = (broadR[ring] ?? 0.02) * (ring === 0 && s % 3 === 0 ? 1.35 : 1)
      rings.push(
        addVertex(
          draft,
          [cos * cr, coniferY[ring] ?? 0, sin * cr],
          [cos * br, broadY[ring] ?? 0, sin * br],
          true,
        ),
      )
    }
  }
  for (let ring = 0; ring < coniferY.length - 1; ring += 1) {
    for (let s = 0; s < sides; s += 1) {
      const a = rings[ring * sides + s] ?? 0
      const b = rings[ring * sides + ((s + 1) % sides)] ?? 0
      const c = rings[(ring + 1) * sides + s] ?? 0
      const d = rings[(ring + 1) * sides + ((s + 1) % sides)] ?? 0
      // Angle grows from +x toward +z, rings grow in y. The opposite
      // order faces the axis and is culled from outside.
      draft.index.push(a, d, b, a, c, d)
    }
  }
}

/**
 * One tier of foliage masses. Each mass is a short fat spray: a narrow
 * woody shoulder, a wide middle, a smaller tip. Four around a tier leave
 * sky between them. The broadleaf centres lift into a crown instead of drooping.
 */
type Spray = {
  readonly y0: number
  readonly y1: number
  readonly y2: number
  readonly reach: number
  readonly waist: number
  readonly tip: number
}

function addSprays(
  draft: TreeDraft,
  count: number,
  phase: number,
  conifer: Spray,
  broadleaf: Spray,
): void {
  for (let arm = 0; arm < count; arm += 1) {
    const angle = phase + (arm / count) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const bend = Math.cos(angle * 2 + phase) * 0.015
    const at = (reach: number, y: number, sway: number): Triple => [
      cos * reach - sin * sway,
      y,
      sin * reach + cos * sway,
    ]
    addTube(
      draft,
      [
        at(0.035, conifer.y0, 0),
        at(conifer.reach * 0.55, conifer.y1, bend),
        at(conifer.reach, conifer.y2, bend * 0.4),
      ],
      [
        at(0.04, broadleaf.y0, 0),
        at(broadleaf.reach * 0.58, broadleaf.y1, bend),
        at(broadleaf.reach, broadleaf.y2, bend * 0.4),
      ],
      [0.028, conifer.waist, conifer.tip],
      1,
      5,
    )
  }
}

function nearTree(): THREE.BufferGeometry {
  const draft: TreeDraft = { conifer: [], broadleaf: [], color: [], index: [] }
  addTrunk(draft)
  // Three tiers, the upper ones turned, so the crown is masses with gaps rather than a shell.
  addSprays(
    draft,
    4,
    0.2,
    { y0: 0.5, y1: 0.44, y2: 0.36, reach: 0.32, waist: 0.08, tip: 0.045 },
    { y0: 0.4, y1: 0.58, y2: 0.72, reach: 0.36, waist: 0.12, tip: 0.06 },
  )
  addSprays(
    draft,
    4,
    0.2 + Math.PI / 4,
    { y0: 0.74, y1: 0.7, y2: 0.64, reach: 0.24, waist: 0.065, tip: 0.035 },
    { y0: 0.48, y1: 0.76, y2: 0.88, reach: 0.26, waist: 0.1, tip: 0.05 },
  )
  addSprays(
    draft,
    4,
    0.55,
    { y0: 0.9, y1: 0.94, y2: 0.99, reach: 0.12, waist: 0.05, tip: 0.025 },
    { y0: 0.56, y1: 0.86, y2: 0.97, reach: 0.1, waist: 0.055, tip: 0.03 },
  )
  const geometry = new THREE.BufferGeometry()
  const conifer = new Float32Array(draft.conifer)
  geometry.setAttribute('position', new THREE.BufferAttribute(conifer, 3))
  geometry.setAttribute(
    'broadleaf',
    new THREE.BufferAttribute(new Float32Array(draft.broadleaf), 3),
  )
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(draft.color), 3))
  geometry.setIndex(draft.index)
  geometry.setAttribute('normal', new THREE.BufferAttribute(vertexNormals(conifer, draft.index), 3))
  geometry.setAttribute(
    'broadleafNormal',
    new THREE.BufferAttribute(vertexNormals(new Float32Array(draft.broadleaf), draft.index), 3),
  )
  geometry.deleteAttribute('uv')
  return geometry
}

function vertexNormals(positions: Float32Array, index: readonly number[]): Float32Array {
  const out = new Float32Array(positions.length)
  for (let t = 0; t + 2 < index.length; t += 3) {
    const ia = (index[t] ?? 0) * 3
    const ib = (index[t + 1] ?? 0) * 3
    const ic = (index[t + 2] ?? 0) * 3
    const pa: Triple = [positions[ia] ?? 0, positions[ia + 1] ?? 0, positions[ia + 2] ?? 0]
    const pb: Triple = [positions[ib] ?? 0, positions[ib + 1] ?? 0, positions[ib + 2] ?? 0]
    const pc: Triple = [positions[ic] ?? 0, positions[ic + 1] ?? 0, positions[ic + 2] ?? 0]
    const n = cross3(sub3(pb, pa), sub3(pc, pa))
    for (const at of [ia, ib, ic]) {
      out[at] = (out[at] ?? 0) + n[0]
      out[at + 1] = (out[at + 1] ?? 0) + n[1]
      out[at + 2] = (out[at + 2] ?? 0) + n[2]
    }
  }
  for (let k = 0; k < out.length; k += 3) {
    const length = Math.hypot(out[k] ?? 0, out[k + 1] ?? 0, out[k + 2] ?? 0) || 1
    out[k] = (out[k] ?? 0) / length
    out[k + 1] = (out[k + 1] ?? 0) / length
    out[k + 2] = (out[k + 2] ?? 0) / length
  }
  return out
}

/** Past this far from the eye, in radii, a patch's trees use the far model. */
export const TREE_DETAIL_REACH = 0.05

/** The far lathe only. Its broadleaf lathe is copied off and disposed. */
const farModel = (
  conifer: readonly (readonly [number, number])[],
  broadleaf: readonly (readonly [number, number])[],
): THREE.BufferGeometry => {
  const lathe = (outline: readonly (readonly [number, number])[]): THREE.LatheGeometry =>
    new THREE.LatheGeometry(
      outline.map(([r, y]) => new THREE.Vector2(r, y)),
      AROUND_FAR,
    )
  const tree = lathe(conifer)
  const crown = lathe(broadleaf)
  const round = crown.getAttribute('position')
  for (let k = 0; k < round.count; k += 1) {
    const x = round.getX(k)
    const y = round.getY(k)
    const z = round.getZ(k)
    const bump = y > 0.33 ? 1 + 0.14 * Math.sin(x * 23 + y * 17) * Math.cos(z * 19 - y * 11) : 1
    round.setXYZ(k, x * bump, y, z * bump)
  }
  crown.computeVertexNormals()
  tree.computeVertexNormals()
  tree.setAttribute('broadleaf', new THREE.BufferAttribute(Float32Array.from(round.array), 3))
  tree.setAttribute(
    'broadleafNormal',
    new THREE.BufferAttribute(Float32Array.from(crown.getAttribute('normal').array), 3),
  )
  crown.dispose()
  const count = tree.getAttribute('position').count
  const colours = new Float32Array(count * 3)
  const rings = conifer.length
  for (let k = 0; k < count; k += 1) {
    const ring = k % rings
    const bark = ring < 2
    colours[k * 3] = bark ? TRUNK.r : LEAF.r
    colours[k * 3 + 1] = bark ? TRUNK.g : LEAF.g
    colours[k * 3 + 2] = bark ? TRUNK.b : LEAF.b
  }
  tree.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  tree.deleteAttribute('uv')
  return tree
}
const MODEL = nearTree()
const pick = (outline: readonly (readonly [number, number])[]): (readonly [number, number])[] =>
  FAR_POINTS.map((k) => outline[k] ?? [0, 0])
const MODEL_FAR = farModel(pick(CONIFER), pick(BROADLEAF))

/** Draw a patch's trees with the near model or the far one (`TREE_DETAIL_REACH`). */
export function setTreeDetail(mesh: THREE.Mesh, near: boolean): void {
  const both = details.get(mesh)
  if (both === undefined) return
  const wanted = near ? both.near : both.far
  if (mesh.geometry !== wanted) mesh.geometry = wanted
}

/** Free both of a patch's tree geometries; the models they share stay. */
export function disposeTrees(mesh: THREE.Mesh): void {
  const both = details.get(mesh)
  both?.near.dispose()
  both?.far.dispose()
  mesh.geometry.dispose()
}

/** Each patch's tree mesh's two geometries, near and far, over the same instances. */
const details = new WeakMap<
  THREE.Mesh,
  { readonly near: THREE.InstancedBufferGeometry; readonly far: THREE.InstancedBufferGeometry }
>()

/** A hash of a direction, 0 to 1, the same whichever patch holds the vertex. */
function hashOf(x: number, y: number, z: number, salt: number): number {
  const length = Math.hypot(x, y, z) || 1
  let h = Math.imul(Math.round((x / length) * 2e6) + salt, 0x27d4eb2f)
  h ^= Math.imul(Math.round((y / length) * 2e6) + 31, 0x165667b1)
  h ^= Math.imul(Math.round((z / length) * 2e6) + 47, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0xc2b2ae35)
  h ^= h >>> 13
  return (h >>> 0) / 4294967296
}

/** What a tree instance is told: where it stands at this level and the parent's, and how it is to fare. */
const STRIDE = 15

/**
 * The trees of one patch, if it carries any (levels `TREE_COARSEST` to
 * `TREE_LEVEL`): two instanced meshes, conifers and broadleaves, over the
 * vertices that might hold a tree at this level or its parent's.
 */
export function forestFor(
  patch: PatchData,
  level: number,
  segments: number,
  material: THREE.Material,
  depth: THREE.Material,
  tints: { readonly conifer: THREE.Color; readonly broadleaf: THREE.Color },
): THREE.Mesh[] {
  if (level < TREE_COARSEST || level > TREE_LEVEL) return []
  const side = segments + 1
  const found: number[] = []
  // A coarser patch carries fewer trees, each the same size as a fine
  // patch's: far off, the painted canopy (detail.ts) carries the wood.
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      const v = j * side + i
      const x = patch.positions[v * 3] ?? 0
      const y = patch.positions[v * 3 + 1] ?? 0
      const z = patch.positions[v * 3 + 2] ?? 1
      const chance = hashOf(x, y, z, 7)
      const fine = patch.pattern[v * 4] ?? 0
      const coarse = patch.coarsePattern[v * 4] ?? 0
      // Out of the wood at this level and the parent's: nothing to draw.
      if (Math.max(fine, coarse) * 1.15 < chance) continue
      // Never under water. This level's canopy is cleared under a lake, but
      // the parent's at the same point need not be, and with the blend
      // leaning to the parent's a little way off, trees stood up through
      // the middle of a lake.
      if ((patch.water[v] ?? 0) > Math.hypot(x, y, z)) continue
      // A vertex the parent does not have shrinks away as the parent nears;
      // one it shares grows to the parent's size. At the coarsest level,
      // with no parent drawing trees, all of them shrink away.
      const shared = i % 2 === 0 && j % 2 === 0 && level > TREE_COARSEST
      const needles = patch.ground[v * 8] ?? 0
      const kind = hashOf(x, y, z, 11) < needles / Math.max(fine, 0.05) ? 'conifer' : 'broadleaf'
      const roll = hashOf(x, y, z, 13)
      const tint = tints[kind]
      const shade = 0.8 + hashOf(x, y, z, 17) * 0.4
      found.push(
        x,
        y,
        z,
        patch.coarsePositions[v * 4] ?? x,
        patch.coarsePositions[v * 4 + 1] ?? y,
        patch.coarsePositions[v * 4 + 2] ?? z,
        level,
        shared ? 1 : 0,
        kind === 'conifer' ? 0 : 1,
        chance,
        fine,
        coarse,
        0.6 + roll * 0.8,
        // The colour packed into one float, three bytes' worth of shade.
        Math.floor(Math.min(1, tint.r * shade) * 255) * 65536 +
          Math.floor(Math.min(1, tint.g * shade) * 255) * 256 +
          Math.floor(Math.min(1, tint.b * shade) * 255),
        patch.mist[v] ?? 0,
      )
    }
  }
  const bounds = new THREE.Box3()
    .setFromBufferAttribute(
      new THREE.BufferAttribute(patch.positions.subarray(0, side * side * 3), 3),
    )
    .getBoundingSphere(new THREE.Sphere())
  bounds.radius += TREE_HEIGHT * 1.5 * 2
  const count = found.length / STRIDE
  if (count === 0) return []
  const buffer = new THREE.InstancedInterleavedBuffer(Float32Array.from(found), STRIDE, 1)
  // The near and the far model over the same instances (`setTreeDetail`).
  const geometryOf = (model: THREE.BufferGeometry): THREE.InstancedBufferGeometry => {
    const geometry = new THREE.InstancedBufferGeometry()
    // Each patch owns its attribute objects. They may share the model's
    // arrays, but disposing one patch must not free another's GPU buffers.
    adoptModel(geometry, model)
    geometry.setAttribute('treeFine', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    geometry.setAttribute('treeCoarse', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
    geometry.setAttribute('treeFate', new THREE.InterleavedBufferAttribute(buffer, 3, 6))
    geometry.setAttribute('treeWood', new THREE.InterleavedBufferAttribute(buffer, 3, 9))
    geometry.setAttribute('treeLook', new THREE.InterleavedBufferAttribute(buffer, 2, 12))
    geometry.setAttribute('treeMist', new THREE.InterleavedBufferAttribute(buffer, 1, 14))
    geometry.instanceCount = count
    // Culled by the patch's own bounds, grown by the tallest a tree here
    // can stand: the model's own bounds know nothing of where instances go.
    geometry.boundingSphere = bounds
    return geometry
  }
  const geometry = geometryOf(MODEL)
  const mesh = new THREE.Mesh(geometry, material)
  details.set(mesh, { near: geometry, far: geometryOf(MODEL_FAR) })
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.customDepthMaterial = depth
  const meshes = [mesh]
  return meshes
}

/**
 * Where a tree stands and how big, in the vertex shader: on the ground as
 * the ground is blended between this level and its parent, sized by its
 * fate in that blend, stood up along the vertical and turned by its hash.
 */
const TREE_VERTEX = /* glsl */ `
uniform vec2 terrainMorphLod;
attribute vec3 treeFine;
attribute vec3 treeCoarse;
attribute vec3 treeFate;
attribute vec3 broadleaf;
attribute vec3 broadleafNormal;
attribute vec3 treeWood;
attribute vec2 treeLook;
varying float vTreeKeep;
varying vec3 vTreeTint;
varying float vTreeHeight;
varying float vTreeLeaf;
varying vec3 vTreeUp;
varying vec3 vTreePlanet;
float treeMorph() {
  float level = treeFate.x;
  float parentSpan = 1.5707963 / exp2(level - 1.0);
  float splits = parentSpan / terrainMorphLod.x / terrainMorphLod.y;
  float away = distance((modelMatrix * vec4(treeFine, 1.0)).xyz, cameraPosition);
  return smoothstep(0.5 * splits, 0.85 * splits, away);
}
mat3 treeFrame(vec3 up, float turn) {
  vec3 side = normalize(cross(abs(up.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), up));
  vec3 ahead = cross(up, side);
  float c = cos(turn);
  float s = sin(turn);
  vec3 a = side * c + ahead * s;
  vec3 b = -side * s + ahead * c;
  return mat3(a, up, b);
}
`

const TREE_PLACE = /* glsl */ `
  float morph = treeMorph();
  vec3 ground = mix(treeFine, treeCoarse, morph);
  // In the wood at the blend between this level and the parent's.
  float wood = mix(treeWood.y, treeWood.z, morph) * 1.15;
  float present = smoothstep(treeWood.x, treeWood.x + 0.08, wood);
  // A tree is always its own size. Shared with the parent it simply
  // stays; not, it dissolves (vTreeKeep, a dither in the fragment shader)
  // rather than shrinking. Growing the shared ones to twice their height
  // and shrinking the rest, with the blend following the eye's distance,
  // made every tree swell and dwindle as the glide changed height:
  // reported as trees growing and shrinking in a way nothing natural does.
  // Each goes at its own point in the blend, over a short stretch of it,
  // so a wood thins tree by tree and any one tree is dithered only
  // briefly: dithered all through the blend, the woods read as a screen.
  float leaves = fract(treeWood.x * 71.37);
  vTreeKeep = treeFate.y > 0.5 ? 1.0 : smoothstep(leaves * 0.84, leaves * 0.84 + 0.16, 1.0 - morph);
  // The wood's own edge as before, by size: it follows the painted canopy.
  float size = treeLook.x * ${TREE_HEIGHT.toFixed(6)} * present;
  vec3 up = normalize(ground);
  mat3 frame = treeFrame(up, treeWood.x * 40.0);
  // Set a little into the ground, so a trunk on a slope is not floating.
  // A conifer's outline or a broadleaf's, by the tree's kind — then made
  // this tree's own, so a wood is not one model stamped out: wider or
  // slimmer, taller or squatter, its tiers or its crown irregular, and
  // leaning a little its own way, all from its hash.
  vec3 shape = mix(position, broadleaf, treeFate.z);
  vec3 treeOwn = fract(treeWood.x * vec3(13.71, 29.37, 51.13));
  float leafy = step(0.3, shape.y);
  float around = atan(shape.z, shape.x);
  // A conifer's tiers each their own width; a broadleaf's crown lobed.
  float tier = mix(0.82, 1.18, fract(sin(shape.y * 41.0 + treeOwn.x * 23.0) * 43758.5));
  float lobes = 1.0 + 0.2 * sin(around * 3.0 + treeOwn.z * 6.2832 + shape.y * 6.0);
  shape.xz *= mix(1.0, mix(tier, lobes, treeFate.z), leafy) * mix(0.72, 1.3, treeOwn.x);
  // Ragged, not turned: each point of a tier's rim or a crown's lobe out or
  // in by its own hash, so no silhouette is a clean polygon.
  float rim = step(0.12, length(shape.xz)) * leafy;
  float rag = fract(sin(dot(vec2(around * 5.0, shape.y * 17.0), vec2(12.9898, 78.233)) + treeOwn.x * 31.0) * 43758.5453);
  shape.xz *= mix(1.0, mix(0.72 + 0.56 * rag, 0.88 + 0.24 * rag, treeFate.z), rim);
  // The tiers droop at their rims a little, as boughs do.
  shape.y -= rim * (1.0 - treeFate.z) * length(shape.xz) * 0.18;
  shape.y *= mix(0.82, 1.22, treeOwn.y);
  vec2 lean = vec2(cos(treeOwn.y * 6.2832), sin(treeOwn.y * 6.2832));
  shape.xz += lean * shape.y * shape.y * (treeOwn.z - 0.3) * 0.14;
  transformed = ground - up * size * 0.08 + frame * (shape * size);
`

const TREE_DITHER = /* glsl */ `
varying float vTreeKeep;
// Dissolving, not shrinking: a fragment is kept while an ordered dither
// across the screen is under the tree's share (vTreeKeep, TREE_PLACE).
float treeDither() {
  return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
}
`

export function treeMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.9,
    metalness: 0,
  })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.terrainMorphLod = TERRAIN_MORPH
    shader.uniforms.treeNormalMatrix = DETAIL_NORMAL_MATRIX
    shader.uniforms.detailMoons = DETAIL_MOONS
    shader.uniforms.treeSun = DETAIL_CLOUD_SUN
    shader.uniforms.detailSeason = DETAIL_SEASON
    withTownGlow(shader.uniforms)
    shader.vertexShader = (TREE_VERTEX + LEAF_SEASON_GLSL + shader.vertexShader)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        {
          vec3 up0 = normalize(mix(treeFine, treeCoarse, treeMorph()));
          objectNormal = treeFrame(up0, treeWood.x * 40.0) * normalize(mix(objectNormal, broadleafNormal, treeFate.z));
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        ${TREE_PLACE}
        float packed = treeLook.y;
        vTreeTint = vec3(floor(packed / 65536.0), mod(floor(packed / 256.0), 256.0), mod(packed, 256.0)) / 255.0;
        // A broadleaf through the year (leaves.ts), and a conifer in four
        // that is a larch: the temperate woods here are mostly conifer, and
        // with the broadleaves alone a whole autumn turned a tree in ten.
        float turns = max(treeFate.z, step(0.75, fract(treeWood.x * 7.31)) * 0.9);
        vTreeTint = mix(vTreeTint, leafColour(vTreeTint, leafSeason(up, treeWood.x), treeWood.x), turns);
        // No two trees quite one green, and no crown one flat colour: a
        // shift of hue each, a mottle across the leaves, and the tops
        // catching a warmer light than the shade beneath.
        vTreeTint *= vec3(mix(0.86, 1.14, treeOwn.x), 1.0, mix(0.82, 1.1, treeOwn.z));
        vTreeTint *= 0.84 + 0.32 * fract(sin(dot(position, vec3(12.9898, 78.233, 37.719)) + treeWood.x * 91.0) * 43758.5453);
        float crownHeight = mix(position.y, broadleaf.y, treeFate.z);
        vTreeTint *= mix(vec3(0.92, 0.96, 1.0), vec3(1.08, 1.05, 0.86), smoothstep(0.45, 1.0, crownHeight));
        vTreeHeight = crownHeight;
        #ifdef USE_COLOR
        vTreeLeaf = step(0.5, color.g);
        #else
        vTreeLeaf = 1.0;
        #endif
        vTreeUp = normalize(normalMatrix * up);
        vTreePlanet = transformed;`,
      )
    shader.fragmentShader =
      TREE_DITHER +
      'varying vec3 vTreeTint;\nvarying float vTreeHeight;\nvarying float vTreeLeaf;\nvarying vec3 vTreeUp;\nvarying vec3 vTreePlanet;\nuniform vec4 detailMoons[2];\nuniform vec3 treeSun;\n' +
      MOON_SHADOW +
      TOWN_GLOW_GLSL +
      shader.fragmentShader
        .replace(
          '#include <emissivemap_fragment>',
          // The towns' light at night falls on the woods round them too (town-glow.ts).
          '#include <emissivemap_fragment>\n        totalEmissiveRadiance += diffuseColor.rgb * townGlowAt(vTreePlanet) * 0.7;',
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
        // The model is white where the tint shows and dark at the trunk; a
        // crown is darker underneath, which is most of what makes it solid.
        if (treeDither() >= vTreeKeep) discard;
        diffuseColor.rgb *= mix(vec3(1.0), vTreeTint, step(0.5, diffuseColor.g));
        diffuseColor.rgb *= 0.55 + 0.45 * smoothstep(0.0, 0.9, vTreeHeight);`,
        )
        .replace(
          '#include <lights_fragment_end>',
          /* glsl */ `#include <lights_fragment_end>
        // The sky's light in the shade, less its blue: a wood's shaded side
        // read as a blue wall against green ground.
        reflectedLight.indirectDiffuse = mix(
          reflectedLight.indirectDiffuse,
          vec3(dot(reflectedLight.indirectDiffuse, vec3(0.299, 0.587, 0.114))),
          0.65
        );
        // The sky is above: a crown's top takes more of it than its
        // underside, which is most of what makes a tree read as solid.
        reflectedLight.indirectDiffuse *= 0.7 + 0.5 * max(dot(normal, normalize(vTreeUp)), 0.0);
        // No sun past the terminator, as for the ground.
        #if NUM_DIR_LIGHTS > 0
        {
          vec3 sunDir = directionalLights[0].direction;
          float treeDay = smoothstep(-0.05, 0.08, dot(normalize(vTreeUp), sunDir));
          // In an eclipse's shadow with the ground under them (eclipse.ts).
          treeDay *= 1.0 - moonShadowFrom(vTreePlanet, treeSun);
          // Leaves are not a solid: the sun wraps round the lit side into
          // the shade, and shines through from behind, warm. A cone lit as
          // a wall was a black side and a green side.
          float wrap = max((dot(normal, sunDir) + 0.6) / 1.6, 0.0) - max(dot(normal, sunDir), 0.0);
          vec3 eyeDir = normalize(vViewPosition);
          float through = pow(max(dot(-eyeDir, sunDir), 0.0), 3.0);
          vec3 leafSun = directionalLights[0].color * vTreeLeaf * treeDay;
          reflectedLight.directDiffuse += diffuseColor.rgb * leafSun * wrap * 0.4 * RECIPROCAL_PI;
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.95, 0.55) * leafSun * through * 0.6 * RECIPROCAL_PI;
          reflectedLight.directDiffuse *= treeDay;
          reflectedLight.directSpecular *= treeDay;
        }
        #endif`,
        )
    // The depth is the ground's: up a tree there is that much less mist over it.
    withValleyFog(shader, 'treeMist', 'treeMist - (length(transformed) - length(ground))')
    withMoonlight(shader)
  }
  material.customProgramCacheKey = () => 'planet-trees'
  return material
}

/** The trees' shadow caster, placed exactly as they are drawn. */
export function treeDepthMaterial(): THREE.MeshDepthMaterial {
  const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.terrainMorphLod = TERRAIN_MORPH
    shader.vertexShader = (TREE_VERTEX + shader.vertexShader).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${TREE_PLACE}`,
    )
    // The shadow dissolves with the tree.
    shader.fragmentShader = (TREE_DITHER + shader.fragmentShader).replace(
      'void main() {',
      'void main() {\n  if (treeDither() >= vTreeKeep) discard;',
    )
  }
  material.customProgramCacheKey = () => 'planet-trees-depth'
  return material
}

/**
 * Throwaway meshes with a tree's geometry and one instance, for the shader
 * warm-up (render/warm.ts): one in the trees' material and one in their
 * depth material as its own material, so both programs are made before
 * the first wood is in view. Never drawn — added for the compile call
 * and taken out.
 */
/** A patch's own attributes over a shared model array, including the index. */
function adoptModel(geometry: THREE.BufferGeometry, model: THREE.BufferGeometry): void {
  for (const [name, attribute] of Object.entries(model.attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(attribute.array, attribute.itemSize))
  }
  const index = model.getIndex()
  if (index !== null) geometry.setIndex(new THREE.BufferAttribute(index.array, 1))
}

export function forestWarmers(material: THREE.Material, depth: THREE.Material): THREE.Mesh[] {
  return [material, depth].map((m) => {
    const geometry = new THREE.InstancedBufferGeometry()
    adoptModel(geometry, MODEL)
    const buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(STRIDE), STRIDE, 1)
    geometry.setAttribute('treeFine', new THREE.InterleavedBufferAttribute(buffer, 3, 0))
    geometry.setAttribute('treeCoarse', new THREE.InterleavedBufferAttribute(buffer, 3, 3))
    geometry.setAttribute('treeFate', new THREE.InterleavedBufferAttribute(buffer, 3, 6))
    geometry.setAttribute('treeWood', new THREE.InterleavedBufferAttribute(buffer, 3, 9))
    geometry.setAttribute('treeLook', new THREE.InterleavedBufferAttribute(buffer, 2, 12))
    geometry.setAttribute('treeMist', new THREE.InterleavedBufferAttribute(buffer, 1, 14))
    geometry.instanceCount = 1
    const mesh = new THREE.Mesh(geometry, m)
    mesh.castShadow = true
    mesh.receiveShadow = true
    return mesh
  })
}
