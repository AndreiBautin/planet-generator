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

/**
 * Both kinds are one indexed model: `position` is the conifer,
 * `broadleaf` the broadleaf, and an instance picks a kind. One draw a
 * patch, where two meshes were half the frame's draw calls on a phone.
 *
 * The near tree is not a lathe but a trunk, a crown's mass and boughs
 * round it (`treeModel`), inside the old normalised silhouette (conifer
 * radius 0.36 and height 1.05, broadleaf 0.43 and 0.98) so the canopy
 * floor still clears them, and at most 360 triangles. Bark is the dark
 * vertex colour, leaf a grey that only shades the tint.
 *
 * The far model uses the same crown and five of the near tree's boughs,
 * simplified to 60 triangles. Both kinds keep the same silhouette language.
 */
type Triple = readonly [number, number, number]

const sub3 = (a: Triple, b: Triple): [number, number, number] => [
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
]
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
  bough: number[]
  index: number[]
}

/**
 * What a vertex is: bark, or leaf with its own shade (the inner leaves of
 * a crown darker than its tips — the crown's depth, in the model, so no
 * light is turned up to find it); how much of the per-tree ragging in
 * `TREE_PLACE` it takes (`treeBough.x`); and which bough it is on
 * (`treeBough.y`, negative for none), so each tree sizes its boughs its
 * own way.
 */
type Part = { readonly shade: number | 'bark'; readonly rag: number; readonly bough: number }

function addVertex(draft: TreeDraft, conifer: Triple, broadleaf: Triple, part: Part): number {
  const at = draft.conifer.length / 3
  draft.conifer.push(conifer[0], conifer[1], conifer[2])
  draft.broadleaf.push(broadleaf[0], broadleaf[1], broadleaf[2])
  if (part.shade === 'bark') draft.color.push(TRUNK.r, TRUNK.g, TRUNK.b)
  else draft.color.push(part.shade, part.shade, part.shade)
  draft.bough.push(part.rag, part.bough)
  return at
}

/** A centreline, ring by ring: where it runs and how thick it is there. */
type Line = readonly (readonly [Triple, number])[]

type Frame = { readonly side: Triple; readonly bin: Triple }

const frameAlong = (line: Line): Frame => {
  const first = line[0]?.[0] ?? [0, 0, 0]
  const last = line[line.length - 1]?.[0] ?? [0, 1, 0]
  return frameOf(norm3(sub3(last, first)))
}

const spokeOf = (frame: Frame, angle: number): Triple => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return [
    frame.side[0] * c + frame.bin[0] * s,
    frame.side[1] * c + frame.bin[1] * s,
    frame.side[2] * c + frame.bin[2] * s,
  ]
}

/**
 * A tube round a centreline for each kind: the same rings and sides, so
 * the kinds pair vertex for vertex under one index, and each framed about
 * its own direction. Spokes run side → bin (bin = dir × side), so a, b, d
 * winds outward for both; the far end is capped the same way round.
 * `twist` turns the spokes, so no two masses show the same facet.
 */
function addTube(
  draft: TreeDraft,
  conifer: Line,
  broadleaf: Line,
  shape: {
    readonly sides: number
    readonly twist: number
    readonly part: (ring: number) => Part
    readonly swell?: (ring: number, spoke: number) => number
    readonly open?: boolean
    readonly capRoot?: boolean
  },
): void {
  const { sides, twist, part } = shape
  const frames = [frameAlong(conifer), frameAlong(broadleaf)] as const
  const start = draft.conifer.length / 3
  conifer.forEach(([centre, radius], ring) => {
    const [other, otherRadius] = broadleaf[ring] ?? [centre, radius]
    for (let s = 0; s < sides; s += 1) {
      const angle = twist + (s / sides) * Math.PI * 2
      const grow = shape.swell?.(ring, s) ?? 1
      addVertex(
        draft,
        add3(centre, spokeOf(frames[0], angle), radius * grow),
        add3(other, spokeOf(frames[1], angle), otherRadius * grow),
        part(ring),
      )
    }
  })
  const at = (ring: number, s: number): number => start + ring * sides + (s % sides)
  for (let ring = 0; ring + 1 < conifer.length; ring += 1) {
    for (let s = 0; s < sides; s += 1) {
      const a = at(ring, s)
      const b = at(ring, s + 1)
      const c = at(ring + 1, s)
      const d = at(ring + 1, s + 1)
      draft.index.push(a, b, d, a, d, c)
    }
  }
  if (shape.capRoot === true) {
    for (let s = 1; s + 1 < sides; s += 1) draft.index.push(at(0, 0), at(0, s + 1), at(0, s))
  }
  if (shape.open === true) return
  const tip = conifer.length - 1
  for (let s = 1; s + 1 < sides; s += 1) draft.index.push(at(tip, 0), at(tip, s), at(tip, s + 1))
}

/** A fixed hash of a bough's number, 0 to 1: the model is the same on every load, never seeded. */
const boughHash = (k: number, salt: number): number => {
  const h = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453
  return h - Math.floor(h)
}

/** Boughs round the crown, each a four-sided mass of 18 triangles. */
const BOUGHS = 15
/** Turned by the golden angle bough to bough, so no two line up and no tier is a propeller. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5))
/** Both models are already sculpted, so neither takes the old lathe's full ragging. */
const FOLIAGE_RAG = 0.3
/** The old silhouettes' reach, which the canopy floor (`TREE_TOP`) is set by. */
const CONIFER_REACH = 0.36
const BROADLEAF_REACH = 0.43

const v = (x: number, y: number, z: number): Triple => [x, y, z]

/**
 * The near tree, 358 triangles: a trunk of six sides flared at the root
 * (36); a crown's mass (52), a slim spire for the conifer and a dome for
 * the broadleaf, so the tree reads as solid and never as a bare pole with
 * sprays; and fifteen boughs (270) round it. Each bough has its own
 * length, droop, thickness and turn from its number. Conifer boughs
 * shorten up the stem and arch out and down; broadleaf boughs fan out
 * over the dome, fat and rounded. Darker inside than at the tips.
 * Far: the same trunk and crown simplified, with every third bough retained
 * at its original angle/height/variation id. Six trunk triangles, fourteen
 * crown triangles and five eight-triangle boughs with both ends capped keep the total at sixty.
 */
function treeModel(detail: 'near' | 'far'): THREE.BufferGeometry {
  const near = detail === 'near'
  const ringsOf = (line: Line, part: 'trunk' | 'crown' | 'bough'): number[] => {
    if (near) return line.map((_point, ring) => ring)
    if (part === 'bough') return [1, 2]
    if (part === 'crown') return [1, 2, line.length - 1]
    return [0, line.length - 1]
  }
  const tube = (
    conifer: Line,
    broadleaf: Line,
    shape: Parameters<typeof addTube>[3],
    part: 'trunk' | 'crown' | 'bough',
  ): void => {
    const rings = ringsOf(conifer, part)
    addTube(
      draft,
      conifer.filter((_point, ring) => rings.includes(ring)),
      broadleaf.filter((_point, ring) => rings.includes(ring)),
      {
        ...shape,
        sides: near ? shape.sides : 3,
        capRoot: !near && part !== 'trunk',
        part: (ring) => shape.part(rings[ring] ?? 0),
      },
    )
  }
  const draft: TreeDraft = { conifer: [], broadleaf: [], color: [], bough: [], index: [] }
  // The trunk, open at the top inside the crown.
  tube(
    [
      [v(0, 0, 0), 0.07],
      [v(0, 0.12, 0), 0.05],
      [v(0, 0.4, 0), 0.036],
      [v(0, 0.72, 0), 0.022],
    ],
    [
      [v(0, 0, 0), 0.08],
      [v(0, 0.12, 0), 0.062],
      [v(0, 0.32, 0), 0.05],
      [v(0, 0.52, 0), 0.038],
    ],
    {
      sides: 6,
      twist: 0.3,
      part: () => ({ shade: 'bark', rag: 0, bough: -1 }),
      swell: (ring, s) => (ring === 0 && (!near || s % 2 === 0) ? 1.4 : 1),
      open: true,
    },
    'trunk',
  )
  // The crown's mass, darker within.
  const massShade = [0.7, 0.76, 0.82, 0.9, 0.96]
  tube(
    [
      [v(0, 0.3, 0), 0.035],
      [v(0, 0.36, 0), 0.17],
      [v(0, 0.58, 0), 0.12],
      [v(0, 0.82, 0), 0.06],
      [v(0, 1.03, 0), 0.008],
    ],
    [
      [v(0, 0.42, 0), 0.045],
      [v(0, 0.5, 0), 0.22],
      [v(0, 0.66, 0), 0.27],
      [v(0, 0.82, 0), 0.2],
      [v(0, 0.93, 0), 0.07],
    ],
    {
      sides: 6,
      twist: 0,
      part: (ring) => ({
        shade: massShade[ring] ?? 0.9,
        rag: FOLIAGE_RAG,
        bough: -1,
      }),
    },
    'crown',
  )
  const boughShade = [0.76, 0.9, 1]
  for (let bough = 0; bough < (near ? BOUGHS : 5); bough += 1) {
    // Far trees retain every third bough at its original angle and height.
    const k = near ? bough : bough * 3 + 1
    const t = (k + 0.5) / BOUGHS
    const angle = k * GOLDEN + (boughHash(k, 1) - 0.5) * 0.5
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const out = (reach: number, y: number, sway = 0): Triple => [
      cos * reach - sin * sway,
      y,
      sin * reach + cos * sway,
    ]
    const sway = (boughHash(k, 5) - 0.5) * 0.05
    // A conifer's bough: out from the stem, arching, then down at the tip.
    const waist = (0.055 + 0.05 * (1 - t)) * (0.85 + 0.3 * boughHash(k, 4))
    const tip = waist * 0.5
    const base = 0.34 + 0.6 * t
    const length = Math.min(
      (0.06 + 0.27 * (1 - t) ** 0.8) * (0.8 + 0.4 * boughHash(k, 2)),
      CONIFER_REACH - tip - 0.005,
    )
    const droop = 0.25 + 0.25 * boughHash(k, 3)
    const conifer: Line = [
      [out(0.03, base + 0.02), 0.03],
      [out(length * 0.55, base - length * 0.05, sway), waist],
      [out(length, base - length * droop, sway * 0.4), tip],
    ]
    // A broadleaf's: from the top of the trunk out to a point on the dome.
    const rise = -0.45 + 1.55 * t + (boughHash(k, 3) - 0.5) * 0.15
    const spread = 0.85 + 0.3 * boughHash(k, 2)
    const fat = 0.1 + 0.03 * boughHash(k, 4)
    const from = out(0.04, 0.5 + 0.12 * t)
    const across = Math.min(0.34 * Math.cos(rise) * spread, BROADLEAF_REACH - fat * 0.7 - 0.005)
    const to = out(across, 0.66 + 0.2 * Math.sin(rise) * spread, sway)
    const middle = v((from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + 0.04, (from[2] + to[2]) / 2)
    const broadleaf: Line = [
      [from, 0.04],
      [middle, fat * 1.15],
      [to, fat * 0.7],
    ]
    tube(
      conifer,
      broadleaf,
      {
        sides: 4,
        twist: boughHash(k, 6) * Math.PI,
        part: (ring) => ({ shade: boughShade[ring] ?? 1, rag: FOLIAGE_RAG, bough: t }),
      },
      'bough',
    )
  }
  const geometry = new THREE.BufferGeometry()
  const conifer = new Float32Array(draft.conifer)
  const broadleaf = new Float32Array(draft.broadleaf)
  geometry.setAttribute('position', new THREE.BufferAttribute(conifer, 3))
  geometry.setAttribute('broadleaf', new THREE.BufferAttribute(broadleaf, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(draft.color), 3))
  geometry.setAttribute('treeBough', new THREE.BufferAttribute(new Float32Array(draft.bough), 2))
  geometry.setIndex(draft.index)
  geometry.setAttribute('normal', new THREE.BufferAttribute(vertexNormals(conifer, draft.index), 3))
  geometry.setAttribute(
    'broadleafNormal',
    new THREE.BufferAttribute(vertexNormals(broadleaf, draft.index), 3),
  )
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

/** Keep the full crown through the middle distance, then use its 60-triangle proxy. */
export const TREE_DETAIL_REACH = 0.065

const MODEL = treeModel('near')
const MODEL_FAR = treeModel('far')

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
attribute vec2 treeBough;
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
  // Each bough of the near model its own on each tree: longer or shorter,
  // drooping more or less, and one in six drawn back into the crown, so a
  // wood is not one tree turned (treeBough.y, negative off the boughs).
  float onBough = step(0.0, treeBough.y);
  float boughOwn = fract(sin(treeBough.y * 91.7 + treeWood.x * 47.3) * 43758.5453);
  shape.xz *= mix(1.0, boughOwn < 0.16 ? 0.5 : mix(0.82, 1.16, boughOwn), onBough);
  shape.y -= onBough * (1.0 - treeFate.z) * length(shape.xz) * (boughOwn - 0.5) * 0.24;
  // Both crown models are sculpted already and take only a little
  // ragging, so crossing the detail boundary keeps their shading alike.
  float leafy = step(0.3, shape.y) * treeBough.x;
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

/** A patch's own attributes over a shared model array, including the index. */
function adoptModel(geometry: THREE.BufferGeometry, model: THREE.BufferGeometry): void {
  for (const [name, attribute] of Object.entries(model.attributes)) {
    geometry.setAttribute(name, new THREE.BufferAttribute(attribute.array, attribute.itemSize))
  }
  const index = model.getIndex()
  if (index !== null) geometry.setIndex(new THREE.BufferAttribute(index.array, 1))
}

/**
 * Throwaway meshes with a tree's geometry and one instance, for the shader
 * warm-up (render/warm.ts): one in the trees' material and one in their
 * depth material as its own material, so both programs are made before
 * the first wood is in view. Never drawn — added for the compile call
 * and taken out.
 */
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

/**
 * A drawn tree's name: its place, rounded as `hashOf` rounds it, so the same
 * tree read from any level's patch has the same id. What survival fells by.
 */
function treeIdOf(x: number, y: number, z: number): string {
  const length = Math.hypot(x, y, z) || 1
  return `t:${[x, y, z].map((c) => Math.round((c / length) * 2e6).toString(36)).join(':')}`
}

/** A tree as drawn: where its foot is (planet frame), its height (planet radii), and its id. */
export interface DrawnTree {
  readonly id: string
  readonly foot: readonly [number, number, number]
  readonly height: number
}

const lookOf = (mesh: THREE.Mesh): THREE.InterleavedBuffer | undefined => {
  const attribute = mesh.geometry.getAttribute('treeLook')
  return attribute instanceof THREE.InterleavedBufferAttribute ? attribute.data : undefined
}

/**
 * The trees a patch's mesh draws near its own level's eye: those whose wood
 * at this level is over their chance (TREE_PLACE with the blend at nought),
 * at their full size. A felled tree reads as size nought and is skipped.
 */
export function drawnTrees(mesh: THREE.Mesh): DrawnTree[] {
  const data = lookOf(mesh)
  if (data === undefined) return []
  const a = data.array as Float32Array
  const out: DrawnTree[] = []
  for (let at = 0; at + STRIDE <= a.length; at += STRIDE) {
    const chance = a[at + 9] ?? 1
    const fine = a[at + 10] ?? 0
    const size = a[at + 12] ?? 0
    if (size <= 0 || fine * 1.15 < chance + 0.04) continue
    const x = a[at] ?? 0
    const y = a[at + 1] ?? 0
    const z = a[at + 2] ?? 0
    out.push({ id: treeIdOf(x, y, z), foot: [x, y, z], height: size * TREE_HEIGHT })
  }
  return out
}

/** Take the felled trees out of a patch's mesh: drawn at size nought. Says whether any went. */
export function fellIn(mesh: THREE.Mesh, felled: ReadonlySet<string>): boolean {
  const data = lookOf(mesh)
  if (data === undefined || felled.size === 0) return false
  const a = data.array as Float32Array
  let changed = false
  for (let at = 0; at + STRIDE <= a.length; at += STRIDE) {
    if ((a[at + 12] ?? 0) <= 0) continue
    if (felled.has(treeIdOf(a[at] ?? 0, a[at + 1] ?? 0, a[at + 2] ?? 1))) {
      a[at + 12] = 0
      changed = true
    }
  }
  if (changed) data.needsUpdate = true
  return changed
}
