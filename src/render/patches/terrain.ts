import * as THREE from 'three'

import type { Planet } from '@/generation/planet'

import type { Builder } from '../builder'
import {
  childrenOf,
  faceCoordinates,
  keyOf,
  neighboursOf,
  parentOf,
  patchAngle,
  patchAt,
  ROOTS,
  type PatchKey,
  type Vec3,
} from './cube'
import { aheadOf, ancestorAt, centreOf, selectLeaves, type LodParams, type ViewCone } from './lod'
import { groundOnPatch, waterOnPatch, type DrawnWater } from './drawn-surface'
import {
  disposeTrees,
  drawnTrees,
  fellIn,
  forestFor,
  type DrawnTree,
  setTreeDetail,
  TREE_DETAIL_REACH,
  forestWarmers,
  TREE_COARSEST,
  TREE_LEVEL,
  treeDepthMaterial,
  treeMaterial,
} from './forest'
import { edgeOrder, patchIndex, quarterIndex, type PatchData } from './patch-data'
import { DETAIL_TIME, TERRAIN_MORPH } from '../detail'
import { VisibleGroup } from './visible-group'

/**
 * A planet's ground, streamed: asks the builder for the patches the camera
 * needs, draws each as it arrives, and until then draws the finest ancestor
 * it already has. The six whole faces are fetched first and never let go,
 * so there is always a planet to draw, however coarse.
 */
export interface TerrainOptions extends LodParams {
  /** The woods' two colours (forest.ts); absent for a world with none. */
  readonly trees: { readonly conifer: THREE.Color; readonly broadleaf: THREE.Color } | undefined
  /** Requests out at once; more is faster to fill and slower to change its mind. */
  readonly inFlight: number
  /** Patches kept after they stop being drawn, for flying back over them. */
  readonly cached: number
}

export interface TerrainMaterials {
  readonly ground: THREE.Material
  /** The ground's shadow caster, blended between levels as the ground is. */
  readonly groundDepth: THREE.Material
  readonly water: THREE.Material
}

interface Entry {
  readonly key: PatchKey
  node: THREE.Group | undefined
  /** The arrival weights of its ground and its sea, written while it slides in. */
  readonly arrival: THREE.BufferAttribute[]
  /** Its ground and sea drawn whole, and a quarter at a time (in `childrenOf` order). */
  readonly whole: THREE.Object3D[]
  readonly quarters: THREE.Object3D[][]
  /** Which edges are stitched to a coarser neighbour, a bit each, and the attribute that says so. */
  edges: number[]
  stitch: THREE.BufferAttribute | undefined
  /** Its four neighbours at its own level (`neighboursOf`), found once. */
  neighbours?: readonly PatchKey[]
  /** Its trees (forest.ts), shown by what ground is drawn rather than with its own node. */
  trees: THREE.Mesh[]
  shownAt: number | undefined
  requested: boolean
  usedAt: number
}

export class Terrain {
  readonly group = new VisibleGroup()
  private readonly entries = new Map<number, Entry>()
  private readonly index: Uint16Array
  private waiting = 0
  private frame = 0
  private disposed = false
  private lastShown: ReadonlySet<number> = new Set<number>()
  private lastWooded: ReadonlySet<number> = new Set<number>()
  private readonly touched = new Set<number>()
  private readonly sliding = new Set<Entry>()
  private lastCamera: Vec3 | undefined
  /** How much looser than asked the detail threshold is right now, 1 and up. */
  private coarsen = 1
  private lateness = 0
  private governedAt = 0
  private stitchedAt = 0
  /** The ground drawn last frame, and whether every edge then sat at its goal (`stitch`). */
  private lastDrawn: ReadonlyMap<number, number> | undefined
  private stitchSettled = false

  private readonly world: Planet
  private readonly builder: Builder
  private readonly options: TerrainOptions
  private readonly materials: TerrainMaterials
  private readonly treeMaterial: THREE.Material
  private readonly treeDepth: THREE.Material
  private readonly forest = new VisibleGroup()
  /** Trees taken down by a survivor (fell): never drawn again on this world. */
  private readonly felled = new Set<string>()
  /** How far a coarser edge bends the vertices in from it, by rows from the edge (see `stitch`). */
  private readonly stitchFalloff: Float32Array

  constructor(
    world: Planet,
    builder: Builder,
    options: TerrainOptions,
    materials: TerrainMaterials,
  ) {
    this.world = world
    this.builder = builder
    this.options = options
    this.materials = materials
    // The woods, on the ground's own vertices (forest.ts).
    this.treeMaterial = treeMaterial()
    this.treeDepth = treeDepthMaterial()
    this.group.add(this.forest)
    // One array of triangles for every patch; each geometry wraps it in an
    // attribute of its own, because disposing a geometry frees its index's
    // GPU buffer and a shared attribute would be freed from under the rest.
    this.index = patchIndex(options.segments)
    const side = options.segments + 1
    const band = Math.max(2, (side - 1) / 4)
    this.stitchFalloff = Float32Array.from({ length: side }, (_, k) => {
      const t = Math.min(1, k / band)
      return 1 - t * t * (3 - 2 * t)
    })
    for (const root of ROOTS) this.request(root)
  }

  /**
   * Throwaway meshes for the shader warm-up (render/warm.ts): a tree in
   * its own and its depth material, and a patch of ground in its depth
   * material, so the programs a dive first draws are made in orbit.
   */
  warmers(): THREE.Object3D[] {
    const ground = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.BufferAttribute(new Float32Array(9), 3),
      ),
      this.materials.groundDepth,
    )
    return [...forestWarmers(this.treeMaterial, this.treeDepth), ground]
  }

  /** Whether the six whole faces are in, so the planet can be shown at all. */
  get ready(): boolean {
    return ROOTS.every((root) => this.entries.get(keyOf(root))?.node !== undefined)
  }

  /** Patches waiting on the builder; nought once the view has filled in. */
  get pending(): number {
    return this.waiting
  }

  /**
   * Choose and draw the patches for a camera at this point in the planet's
   * own frame, looking along `view` when it is known.
   */
  update(camera: Vec3, view?: ViewCone): void {
    if (this.disposed) return
    this.frame += 1
    // The detail asked for is what the builders can keep up with. Fine
    // ground that lands after the eye has arrived is ground sharpening
    // under you as you fly; a picture a step coarser that is all there is
    // a picture. So the threshold loosens while patches run late, and
    // tightens again, slowly, once they keep up.
    const params = { ...this.options, threshold: this.options.threshold * this.coarsen }
    TERRAIN_MORPH.value.set(this.options.segments, params.threshold)
    const leaves = selectLeaves(camera, params, view)
    let behind = 0
    for (const leaf of leaves) {
      for (let k: PatchKey | undefined = leaf; k !== undefined; k = parentOf(k)) {
        if (this.entries.get(keyOf(k))?.node !== undefined) break
        behind += 1
      }
    }
    this.govern(behind / Math.max(1, leaves.length))

    // Refine from coarse to fine: where a leaf is drawn by a stand-in, ask
    // for the next level down from the stand-in rather than for the leaf
    // itself. Diving from orbit, the leaves are seven levels below what is
    // on screen; asking for them directly left the coarse faces up until the
    // finest ground arrived all at once, and a step at a time sharpens the
    // view on the way down. Nearest first: the ground under the camera is
    // what somebody is looking at.
    const wanted = new Map<number, { readonly key: PatchKey; readonly distance: number }>()
    const ask = (leaf: PatchKey, later: number): void => {
      let drawn = -1
      for (let level = leaf.level; level >= 0; level -= 1) {
        if (this.entries.get(keyOf(ancestorAt(leaf, level)))?.node !== undefined) {
          drawn = level
          break
        }
      }
      if (drawn === leaf.level) return
      const next = ancestorAt(leaf, drawn + 1)
      const name = keyOf(next)
      if (this.entries.get(name)?.requested === true || wanted.has(name)) return
      wanted.set(name, { key: next, distance: later + aheadOf(centreOf(next), camera, view) })
    }
    for (const leaf of leaves) ask(leaf, 0)
    // And the ground a second and a half on, at the pace the eye is moving,
    // asked for after everything needed now: on a phone the builder runs
    // behind a glide, and ground asked for only once it was needed arrived
    // after the eye did, sharpening in front of it.
    // Every fourth frame: a second and a half ahead barely moves between
    // frames, and the second selection was the update's largest part after
    // the stitch. The eye's pace is taken over the same four frames.
    const last = this.lastCamera
    if (this.frame % AHEAD_EVERY === 0) this.lastCamera = camera
    if (last !== undefined && this.frame % AHEAD_EVERY === 0) {
      const ahead: Vec3 = [
        camera[0] + ((camera[0] - last[0]) * PREFETCH_FRAMES) / AHEAD_EVERY,
        camera[1] + ((camera[1] - last[1]) * PREFETCH_FRAMES) / AHEAD_EVERY,
        camera[2] + ((camera[2] - last[2]) * PREFETCH_FRAMES) / AHEAD_EVERY,
      ]
      const moved = Math.hypot(ahead[0] - camera[0], ahead[1] - camera[1], ahead[2] - camera[2])
      if (moved > 1e-4 && moved < 0.2) {
        for (const leaf of selectLeaves(ahead, params, view)) ask(leaf, 100)
      }
    }
    const queue = [...wanted.values()].sort((a, b) => a.distance - b.distance)
    for (const { key, distance } of queue) {
      if (this.waiting >= this.options.inFlight) break
      this.request(key, distance)
    }

    // What to draw: the leaves where they are in, and where one is not, the
    // nearest patch above it that is — but only the quarter of that patch
    // over the gap. Drawing a stand-in whole hid every finer patch under it
    // that was already in, so one patch still on its way turned whole faces
    // of the planet coarse for a moment: the ground changing as you flew.
    const internal = new Set<number>()
    for (const leaf of leaves) {
      for (let above = parentOf(leaf); above !== undefined; above = parentOf(above)) {
        const name = keyOf(above)
        if (internal.has(name)) break
        internal.add(name)
      }
    }
    const loaded = (key: PatchKey): boolean => this.entries.get(keyOf(key))?.node !== undefined
    const cover = (key: PatchKey, out: Map<number, number>): boolean => {
      const name = keyOf(key)
      if (!internal.has(name)) {
        if (loaded(key)) {
          out.set(name, WHOLE)
          return true
        }
        // Flying away from ground last seen closer: its children, if all in.
        const children = childrenOf(key)
        if (key.level < this.options.maxLevel && children.every(loaded)) {
          for (const child of children) out.set(keyOf(child), WHOLE)
          return true
        }
        return false
      }
      const found = new Map<number, number>()
      let gaps = 0
      childrenOf(key).forEach((child, quarter) => {
        if (!cover(child, found)) gaps |= 1 << quarter
      })
      if (gaps !== 0) {
        if (!loaded(key)) return false
        out.set(name, gaps)
      }
      for (const [inside, quarters] of found) out.set(inside, quarters)
      return true
    }
    const drawn = new Map<number, number>()
    for (const root of ROOTS) cover(root, drawn)
    // For the recorder: how many of the leaves wanted are drawn coarser than
    // asked, and how near the nearest is, so lateness is measured, not guessed.
    let standIns = 0
    let nearest = Number.POSITIVE_INFINITY
    for (const leaf of leaves) {
      if (this.entries.get(keyOf(leaf))?.node !== undefined) continue
      standIns += 1
      nearest = Math.min(nearest, gapTo(leaf, camera))
    }
    TERRAIN_STATS.standIns = standIns
    TERRAIN_STATS.nearestStandIn = nearest
    TERRAIN_STATS.pending = this.waiting
    TERRAIN_STATS.coarsen = this.coarsen
    const shown = new Set(drawn.keys())
    // What is drawn, and everything above it, stays held: a patch's parents
    // are its stand-ins, and evicting them as idle left nothing to fall back
    // on but a whole face.
    for (const name of shown) {
      for (let key = this.entries.get(name)?.key; key !== undefined; key = parentOf(key)) {
        const entry = this.entries.get(keyOf(key))
        if (entry !== undefined) entry.usedAt = this.frame
      }
    }

    // Only what is drawn now or was last frame can change: a patch arrives
    // hidden, and the cache is a few times what is drawn.
    const touched = this.touched
    touched.clear()
    for (const name of drawn.keys()) touched.add(name)
    for (const name of this.lastShown) touched.add(name)
    for (const name of touched) {
      const entry = this.entries.get(name)
      if (entry?.node === undefined) continue
      const quarters = drawn.get(name) ?? 0
      const visible = quarters !== 0
      // Coming in finer than what stood here last frame: start as the
      // parent and slide (see the arrival attribute). Coming back coarser,
      // in place of children that had already slid to look like it, nothing
      // needs to move.
      if (visible && !entry.node.visible && this.drawnAbove(entry.key)) {
        entry.shownAt = DETAIL_TIME.value
        this.sliding.add(entry)
      }
      entry.node.visible = visible
      for (const part of entry.whole) part.visible = quarters === WHOLE
      entry.quarters.forEach((parts, quarter) => {
        const on = quarters !== WHOLE && (quarters & (1 << quarter)) !== 0
        for (const part of parts) part.visible = on
      })
    }
    this.stitch(drawn)
    // The trees: each drawn patch's own between the coarsest level that
    // carries them and `TREE_LEVEL`, and for finer ground its ancestor's at
    // `TREE_LEVEL`, whose vertices are among its own.
    const wooded = new Set<number>()
    for (const name of drawn.keys()) {
      const key = this.entries.get(name)?.key
      if (key === undefined || key.level < TREE_COARSEST) continue
      wooded.add(keyOf(key.level > TREE_LEVEL ? ancestorAt(key, TREE_LEVEL) : key))
    }
    touched.clear()
    for (const name of wooded) touched.add(name)
    for (const name of this.lastWooded) touched.add(name)
    for (const name of touched) {
      const entry = this.entries.get(name)
      if (entry === undefined) continue
      const on = wooded.has(name)
      // Only the woods near the eye cast: the shadow box is a fifth of a
      // radius across, and every tree in it went through the shadow pass
      // too — 40% of a glide's triangles — for shadows a few pixels long.
      const gap = on && entry.trees.length > 0 ? gapTo(entry.key, camera) : Infinity
      const casts = gap < TREE_SHADOW_REACH
      for (const mesh of entry.trees) {
        mesh.visible = on
        mesh.castShadow = casts
        if (on) setTreeDetail(mesh, gap < TREE_DETAIL_REACH)
      }
    }
    this.lastShown = shown
    this.lastWooded = wooded
    for (const entry of this.sliding) {
      const weight = entry.shownAt === undefined ? 0 : arrivalAt(entry.shownAt, DETAIL_TIME.value)
      for (const attribute of entry.arrival) {
        ;(attribute.array as Float32Array).fill(weight)
        attribute.needsUpdate = true
      }
      if (weight <= 0) this.sliding.delete(entry)
    }
    this.evict(new Set([...shown, ...wooded]))
  }

  /**
   * Where a drawn patch meets a coarser one, bend its edge to the coarser
   * edge: the stitch attribute slides those vertices to where the parent
   * draws them, which is where the coarser neighbour's edge lies. Without
   * it the two edges only nearly met, and the skirt hung under the finer one
   * showed as a pale curtain wherever the ground stepped down — sharpest
   * along a snowline.
   */
  private stitch(drawn: ReadonlyMap<number, number>): void {
    // Nothing to ease and the same ground drawn as last frame: every edge
    // already sits at its goal. Most frames of a steady glide are this one,
    // and the ancestor walks below were the largest part of the update.
    const last = this.lastDrawn
    let same = last !== undefined && last.size === drawn.size
    if (same) {
      for (const [name, quarters] of drawn) {
        if (last?.get(name) !== quarters) {
          same = false
          break
        }
      }
    }
    this.lastDrawn = drawn
    if (same && this.stitchSettled) {
      this.stitchedAt = DETAIL_TIME.value
      return
    }
    let settled = true
    const coarser = (key: PatchKey): boolean => {
      if (drawn.has(keyOf(key))) return false
      let below = key
      for (let above = parentOf(key); above !== undefined; above = parentOf(above)) {
        const quarters = drawn.get(keyOf(above))
        if (quarters !== undefined) {
          const quarter = below.x - above.x * 2 + (below.y - above.y * 2) * 2
          return (quarters & (1 << quarter)) !== 0
        }
        below = above
      }
      return false
    }
    // Eased, at the pace a patch slides in: a neighbour arriving finer
    // slides from the coarse shape over the same time, so the two edges
    // move together. Snapped, the edge jumped in one frame along a line.
    const now = DETAIL_TIME.value
    const step = Math.max(0, Math.min(1, (now - this.stitchedAt) / ARRIVAL_SECONDS))
    this.stitchedAt = now
    for (const name of drawn.keys()) {
      const entry = this.entries.get(name)
      if (entry?.stitch === undefined) continue
      // A patch's neighbours never change; found once, not every frame.
      entry.neighbours ??= neighboursOf(entry.key)
      const goals = entry.neighbours.map((neighbour) => (coarser(neighbour) ? 1 : 0))
      const fresh = !this.lastShown.has(name)
      const edges = entry.edges.map((weight, edge) => {
        const goal = goals[edge] ?? 0
        // A patch first drawn takes its edges as they are, with nothing to ease from.
        const next = fresh ? goal : weight + Math.max(-step, Math.min(step, goal - weight))
        return next
      })
      if (edges.every((weight, edge) => weight === entry.edges[edge])) continue
      settled = false
      entry.edges = edges
      const values = entry.stitch.array as Float32Array
      const side = this.options.segments + 1
      const grid = side * side
      // Not the edge row alone but a band in from it, easing from the
      // coarse shape at the edge to the patch's own a quarter of the way in.
      // Bent at the edge only, the two levels met at a straight line, and
      // where they disagree most — a flat coast, land in one and shallows in
      // the other — that line drew a square of land standing in the sea.
      // The falloff by distance from an edge is worked out once
      // (`stitchFalloff`); this runs every frame an edge eases, and built
      // per vertex it was a third of the frame's script on a phone profile.
      const fall = this.stitchFalloff
      const [bottom = 0, top = 0, left = 0, right = 0] = edges
      for (let j = 0; j < side; j += 1) {
        const fromBottom = bottom * (fall[j] ?? 0)
        const fromTop = top * (fall[side - 1 - j] ?? 0)
        const rows = Math.max(fromBottom, fromTop)
        for (let i = 0; i < side; i += 1) {
          values[j * side + i] = Math.max(
            rows,
            left * (fall[i] ?? 0),
            right * (fall[side - 1 - i] ?? 0),
          )
        }
      }
      for (let k = 0; k < side; k += 1) {
        for (let edge = 0; edge < 4; edge += 1) values[grid + edge * side + k] = edges[edge] ?? 0
      }
      entry.stitch.needsUpdate = true
    }
    this.stitchSettled = settled
  }

  /**
   * Loosen the detail while the patches on screen run behind, and tighten
   * it again once they keep up. `behind` is the average number of levels
   * the drawn ground is short of what was asked for, this frame.
   */
  private govern(behind: number): void {
    // Smoothed, so a single late patch does not move it.
    this.lateness += (behind - this.lateness) * 0.1
    const now = DETAIL_TIME.value
    if (now - this.governedAt < GOVERN_EVERY) return
    this.governedAt = now
    if (this.lateness > LATE) this.coarsen = Math.min(COARSEST, this.coarsen * 1.25)
    else if (this.lateness < CAUGHT_UP && this.coarsen > 1) {
      this.coarsen = Math.max(1, this.coarsen / 1.1)
    }
  }

  /** Whether a coarser patch over this one was drawn last frame. */
  private drawnAbove(key: PatchKey): boolean {
    for (let above = parentOf(key); above !== undefined; above = parentOf(above)) {
      if (this.lastShown.has(keyOf(above))) return true
    }
    return false
  }

  /**
   * The ground as drawn under a direction: the radius where the finest patch
   * on screen there meets the ray from the centre, on that patch's own
   * triangle, so whatever stands on it stands on exactly what is seen. With
   * the level of that patch; nothing if no patch there is drawn yet.
   *
   * The fine vertices, not the blend to the parent: near the eye, where
   * this is asked, the blend is nought (terrainMorphAt). A patch still
   * sliding in, or an edge bent to a coarser neighbour, is a few
   * centimetres off for a moment.
   */
  drawnGround(
    direction: Vec3,
  ): { readonly radius: number; readonly level: number; readonly colour: Vec3 } | undefined {
    const found = this.drawnAt(direction)
    if (found === undefined) return undefined
    const mesh = found.entry.whole[0]
    if (!(mesh instanceof THREE.Mesh)) return undefined
    const geometry = mesh.geometry as THREE.BufferGeometry
    const ground = groundOnPatch(
      {
        positions: geometry.getAttribute('position').array,
        colours: geometry.getAttribute('color').array,
      },
      found.entry.key,
      this.options.segments,
      found.u,
      found.v,
      direction,
    )
    return ground === undefined ? undefined : { ...ground, level: found.entry.key.level }
  }

  /**
   * The water drawn over a direction, on the same patch and triangle as the
   * ground there (`drawnGround`): the sea, a lake or a river where the water
   * shader would draw it, `dry` where that patch draws no water, nothing
   * where no patch is drawn yet. From the sheet the worker made
   * (water-sheet.ts), so nothing of the drainage map is read on the page.
   */
  drawnWater(direction: Vec3): (DrawnWater & { readonly level: number }) | undefined {
    const found = this.drawnAt(direction)
    if (found === undefined) return undefined
    const sea = found.entry.whole.find(
      (part): part is THREE.Mesh =>
        part instanceof THREE.Mesh && part.material === this.materials.water,
    )
    const geometry = sea?.geometry
    const water =
      geometry === undefined
        ? undefined
        : {
            positions: geometry.getAttribute('position').array,
            dry: geometry.getAttribute('dry').array,
            depth: geometry.getAttribute('depth').array,
            inland: geometry.getAttribute('inland').array,
            inlandStride: geometry.getAttribute('inland').itemSize,
          }
    const result = waterOnPatch(
      water,
      found.entry.key,
      this.options.segments,
      found.u,
      found.v,
      direction,
    )
    return { ...result, level: found.entry.key.level }
  }

  /** The finest patch on screen over a direction, with the direction's face coordinates. */
  private drawnAt(
    direction: Vec3,
  ): { readonly entry: Entry; readonly u: number; readonly v: number } | undefined {
    const drawn = this.lastDrawn
    if (drawn === undefined) return undefined
    const { u, v } = faceCoordinates(direction)
    for (let level = this.options.maxLevel; level >= 0; level -= 1) {
      const name = keyOf(patchAt(direction, level))
      if (!drawn.has(name)) continue
      const entry = this.entries.get(name)
      if (entry?.node !== undefined) return { entry, u, v }
    }
    return undefined
  }

  /** The trees drawn within `reach` radians of a direction, from the patches at the trees' own level. */
  treesNear(direction: Vec3, reach: number): DrawnTree[] {
    const out: DrawnTree[] = []
    const span = patchAngle(TREE_LEVEL)
    for (const entry of this.entries.values()) {
      if (entry.key.level !== TREE_LEVEL || entry.trees.length === 0) continue
      const centre = centreOf(entry.key)
      const gap = Math.acos(
        Math.min(1, centre[0] * direction[0] + centre[1] * direction[1] + centre[2] * direction[2]),
      )
      if (gap > span + reach) continue
      for (const mesh of entry.trees) {
        for (const tree of drawnTrees(mesh)) {
          const length = Math.hypot(...tree.foot) || 1
          const cos =
            (tree.foot[0] * direction[0] +
              tree.foot[1] * direction[1] +
              tree.foot[2] * direction[2]) /
            length
          if (Math.acos(Math.min(1, cos)) < reach) out.push(tree)
        }
      }
    }
    return out
  }

  /** Trees felled for good: drawn at size nought now and in every patch that arrives later. */
  fell(ids: Iterable<string>): void {
    const fresh = new Set<string>()
    for (const id of ids) {
      if (!this.felled.has(id)) {
        this.felled.add(id)
        fresh.add(id)
      }
    }
    if (fresh.size === 0) return
    // Only the patches round each new one: a tree's id is its place.
    const places = [...fresh].map(treePlace).filter((p): p is Vec3 => p !== undefined)
    for (const entry of this.entries.values()) {
      if (entry.trees.length === 0) continue
      const centre = centreOf(entry.key)
      const reach = Math.cos(patchAngle(entry.key.level) * 1.2)
      const near = places.some(
        (p) => centre[0] * p[0] + centre[1] * p[1] + centre[2] * p[2] > reach,
      )
      if (near) for (const mesh of entry.trees) fellIn(mesh, fresh)
    }
  }

  dispose(): void {
    this.disposed = true
    for (const entry of this.entries.values()) {
      if (entry.node !== undefined) free(entry.node)
      for (const mesh of entry.trees) disposeTrees(mesh)
    }
    this.entries.clear()
    this.materials.ground.dispose()
    this.materials.groundDepth.dispose()
    this.materials.water.dispose()
    this.treeMaterial.dispose()
    this.treeDepth.dispose()
  }

  private request(key: PatchKey, urgency = 0): void {
    const name = keyOf(key)
    const existing = this.entries.get(name)
    if (existing?.requested === true) return
    const entry: Entry = existing ?? {
      key,
      node: undefined,
      arrival: [],
      whole: [],
      quarters: [[], [], [], []],
      edges: [0, 0, 0, 0],
      stitch: undefined,
      trees: [],
      shownAt: undefined,
      requested: true,
      usedAt: this.frame,
    }
    entry.requested = true
    this.entries.set(name, entry)
    this.waiting += 1
    void this.builder
      .patch(this.world.seed, this.world.dials, key, this.options.segments, urgency)
      .then((patch) => {
        this.waiting -= 1
        // A planet replaced while its patches were being made: drop them.
        if (this.disposed || this.entries.get(name) !== entry) return
        entry.node = this.nodeFor(patch, entry.arrival, entry.whole, entry.quarters)
        if (this.options.trees !== undefined) {
          entry.trees = forestFor(
            patch,
            key.level,
            this.options.segments,
            this.treeMaterial,
            this.treeDepth,
            this.options.trees,
          )
          for (const mesh of entry.trees) fellIn(mesh, this.felled)
          for (const mesh of entry.trees) {
            mesh.visible = false
            this.forest.add(mesh)
          }
        }
        entry.stitch = entry.node.userData.stitch as THREE.BufferAttribute
        entry.node.visible = false
        this.group.add(entry.node)
      })
  }

  private nodeFor(
    patch: PatchData,
    arrival: THREE.BufferAttribute[],
    whole: THREE.Object3D[],
    quarters: THREE.Object3D[][],
  ): THREE.Group {
    const node = new VisibleGroup()
    const ground = new THREE.BufferGeometry()
    ground.setAttribute('position', new THREE.BufferAttribute(patch.positions, 3))
    ground.setAttribute('normal', new THREE.BufferAttribute(patch.normals, 3))
    ground.setAttribute('color', new THREE.BufferAttribute(patch.colours, 3))
    ground.setAttribute('pattern', new THREE.BufferAttribute(patch.pattern, 4))
    ground.setAttribute('mistTop', new THREE.BufferAttribute(patch.mist, 1))
    ground.setAttribute('reef', new THREE.BufferAttribute(patch.reef, 1))
    ground.setAttribute('farm', new THREE.BufferAttribute(patch.farm, 1))
    ground.setAttribute('coarsePosition', new THREE.BufferAttribute(patch.coarsePositions, 4))
    ground.setAttribute('coarseNormal', new THREE.BufferAttribute(patch.coarseNormals, 3))
    ground.setAttribute('coarseColour', new THREE.BufferAttribute(patch.coarseColours, 3))
    ground.setAttribute('coarsePattern', new THREE.BufferAttribute(patch.coarsePattern, 4))
    // Eight floats a vertex: its own four biome grounds, then its parent's.
    const kinds = new THREE.InterleavedBuffer(patch.ground, 8)
    ground.setAttribute('ground', new THREE.InterleavedBufferAttribute(kinds, 4, 0))
    ground.setAttribute('coarseGround', new THREE.InterleavedBufferAttribute(kinds, 4, 4))
    ground.setIndex(new THREE.BufferAttribute(this.index, 1))
    ground.computeBoundingSphere()
    const landArrival = new THREE.BufferAttribute(new Float32Array(patch.positions.length / 3), 1)
    landArrival.setUsage(THREE.DynamicDrawUsage)
    ground.setAttribute('arrival', landArrival)
    arrival.push(landArrival)
    const stitch = new THREE.BufferAttribute(new Float32Array(patch.positions.length / 3), 1)
    stitch.setUsage(THREE.DynamicDrawUsage)
    ground.setAttribute('stitch', stitch)
    node.userData.stitch = stitch
    const landOf = (geometry: THREE.BufferGeometry): THREE.Mesh => {
      const land = new THREE.Mesh(geometry, this.materials.ground)
      land.receiveShadow = true
      land.castShadow = true
      land.customDepthMaterial = this.materials.groundDepth
      node.add(land)
      return land
    }
    whole.push(landOf(ground))
    quarterGeometries(ground, this.options.segments).forEach((geometry, quarter) => {
      quarters[quarter]?.push(landOf(geometry))
    })

    if (patch.sea !== undefined) {
      // The sheet itself is made in the worker (water-sheet.ts).
      const { positions, normals, depth, coarseDepth, inland, travel, wake } = patch.sea
      const count = positions.length / 3
      const water = new THREE.BufferGeometry()
      water.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      water.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
      water.setAttribute('depth', new THREE.BufferAttribute(depth, 1))
      water.setAttribute('coarseDepth', new THREE.BufferAttribute(coarseDepth, 1))
      water.setAttribute('ice', new THREE.BufferAttribute(patch.ice, 2))
      water.setAttribute('mistTop', new THREE.BufferAttribute(patch.mist, 1))
      // Water is already at the driver's attribute limit. Pack wake into
      // the existing rapids slot rather than adding another attribute.
      const foam = new Float32Array(count * 4)
      for (let v = 0; v < count; v += 1) {
        foam[v * 4] = patch.rapids[v] ?? 0
        foam[v * 4 + 1] = wake[v * 3] ?? 0
        foam[v * 4 + 2] = wake[v * 3 + 1] ?? 0
        foam[v * 4 + 3] = wake[v * 3 + 2] ?? 0
      }
      water.setAttribute('rapids', new THREE.BufferAttribute(foam, 4))
      water.setAttribute('dry', new THREE.BufferAttribute(patch.dry, 1))
      // Keep velocity in xyz and use the same driver input slot for mesh
      // spacing. Wave geometry must fade before this grid undersamples it.
      const flow = new Float32Array(count * 4)
      const kind = new Float32Array(count * 2)
      for (let v = 0; v < count; v += 1) {
        kind[v * 2] = inland[v] ?? 0
        flow[v * 4] = patch.current[v * 3] ?? 0
        flow[v * 4 + 1] = patch.current[v * 3 + 1] ?? 0
        flow[v * 4 + 2] = patch.current[v * 3 + 2] ?? 0
      }
      // Travel is transit time and can stretch beside rocks. Measure its
      // actual coordinate step instead of guessing from scaled velocity.
      const side = this.options.segments + 1
      for (let j = 0; j < side; j += 1) {
        for (let i = 0; i < side; i += 1) {
          const v = j * side + i
          let spacing = 0
          let parentSpacing = 0
          for (const near of [
            j * side + Math.max(0, i - 1),
            j * side + Math.min(side - 1, i + 1),
            Math.max(0, j - 1) * side + i,
            Math.min(side - 1, j + 1) * side + i,
          ]) {
            spacing = Math.max(
              spacing,
              Math.hypot(
                (travel[near * 4] ?? 0) - (travel[v * 4] ?? 0),
                (travel[near * 4 + 2] ?? 0) - (travel[v * 4 + 2] ?? 0),
              ),
            )
            parentSpacing = Math.max(
              parentSpacing,
              Math.hypot(
                (travel[near * 4 + 1] ?? 0) - (travel[v * 4 + 1] ?? 0),
                (travel[near * 4 + 3] ?? 0) - (travel[v * 4 + 3] ?? 0),
              ),
            )
          }
          flow[v * 4 + 3] = spacing
          kind[v * 2 + 1] = parentSpacing
        }
      }
      let skirt = side * side
      for (const edge of edgeOrder(this.options.segments)) {
        for (const from of edge) {
          flow[skirt * 4 + 3] = flow[from * 4 + 3] ?? 0
          kind[skirt * 2 + 1] = kind[from * 2 + 1] ?? 0
          skirt += 1
        }
      }
      water.setAttribute('current', new THREE.BufferAttribute(flow, 4))
      water.setAttribute('inland', new THREE.BufferAttribute(kind, 2))
      water.setAttribute('travel', new THREE.BufferAttribute(travel, 4))
      water.setAttribute('coarsePosition', new THREE.BufferAttribute(patch.coarsePositions, 4))
      // The dry sheet follows the same stitched edge as its ground.
      water.setAttribute('stitch', stitch)
      water.setIndex(new THREE.BufferAttribute(this.index, 1))
      water.computeBoundingSphere()
      const seaArrival = new THREE.BufferAttribute(new Float32Array(count), 1)
      seaArrival.setUsage(THREE.DynamicDrawUsage)
      water.setAttribute('arrival', seaArrival)
      arrival.push(seaArrival)
      const seaOf = (geometry: THREE.BufferGeometry): THREE.Mesh => {
        const sea = new THREE.Mesh(geometry, this.materials.water)
        sea.renderOrder = 1
        sea.receiveShadow = true
        node.add(sea)
        return sea
      }
      whole.push(seaOf(water))
      quarterGeometries(water, this.options.segments).forEach((geometry, quarter) => {
        quarters[quarter]?.push(seaOf(geometry))
      })
    }
    return node
  }

  /** Let go of the least recently drawn patches once there are too many. */
  private evict(shown: ReadonlySet<number>): void {
    // Most frames hold fewer than the cache's worth: nothing to copy or sort.
    if (this.entries.size <= this.options.cached) return
    const held = [...this.entries.values()].filter((entry) => entry.node !== undefined)
    if (held.length <= this.options.cached) return
    const spare = held
      .filter((entry) => entry.key.level > 0 && !shown.has(keyOf(entry.key)))
      .sort((a, b) => a.usedAt - b.usedAt)
    for (const entry of spare.slice(0, held.length - this.options.cached)) {
      if (entry.node !== undefined) {
        this.group.remove(entry.node)
        free(entry.node)
      }
      for (const mesh of entry.trees) {
        this.forest.remove(mesh)
        disposeTrees(mesh)
      }
      this.entries.delete(keyOf(entry.key))
      this.sliding.delete(entry)
    }
  }
}

/** What the last frame's selection looked like, for the development recorder to read. */
export const TERRAIN_STATS = {
  standIns: 0,
  nearestStandIn: Number.POSITIVE_INFINITY,
  pending: 0,
  coarsen: 1,
}

/** How near the eye a patch's trees must be to cast a shadow, in radii. */
const TREE_SHADOW_REACH = 0.04

/** Roughly how far the eye is from the nearest part of a patch, in radii; nought inside it. */
function gapTo(key: PatchKey, camera: Vec3): number {
  const c = centreOf(key)
  const gap =
    Math.hypot(camera[0] - c[0], camera[1] - c[1], camera[2] - c[2]) - patchAngle(key.level) * 0.75
  return Math.max(0, gap)
}

/** How far ahead the ground is asked for, in frames at the eye's present pace (about 1.5 s at 30 fps). */
const PREFETCH_FRAMES = 45

/** How often, in frames, the ground ahead is looked for. */
const AHEAD_EVERY = 4

/** How often the governor may move, in seconds, and the lateness it moves at. */
const GOVERN_EVERY = 0.5
const LATE = 0.5
const CAUGHT_UP = 0.15
/** The loosest the threshold goes: three steps coarser, about one and a half levels. */
const COARSEST = 3

/** Every quarter of a patch drawn: the patch whole. */
const WHOLE = 0b1111

/**
 * A patch's geometry a quarter at a time, sharing its vertices: the same
 * buffers under four smaller sets of triangles.
 */
function quarterGeometries(whole: THREE.BufferGeometry, segments: number): THREE.BufferGeometry[] {
  return [0, 1, 2, 3].map((quarter) => {
    const part = new THREE.BufferGeometry()
    for (const [name, attribute] of Object.entries(whole.attributes)) {
      part.setAttribute(name, attribute)
    }
    part.setIndex(new THREE.BufferAttribute(quarterIndex(segments, quarter), 1))
    part.boundingSphere = whole.boundingSphere?.clone() ?? null
    return part
  })
}

/** How long a finer patch takes to slide from its parent's shape to its own, in seconds. */
const ARRIVAL_SECONDS = 0.6

/** The arrival weight a patch shown at `at` carries at `now`: 1 as it appears, easing to 0. */
function arrivalAt(at: number, now: number): number {
  const k = Math.min(1, Math.max(0, (now - at) / ARRIVAL_SECONDS))
  return 1 - k * k * (3 - 2 * k)
}

/**
 * Geometry only: the materials and the index are shared and outlive a patch,
 * and so are the plant models — an instanced mesh frees its own instances
 * and leaves its model for the next patch.
 */
function free(node: THREE.Group): void {
  node.traverse((child) => {
    if (child instanceof THREE.InstancedMesh) {
      child.dispose()
      // Its own geometry, over the shared model's attributes (feature-models.ts).
      const geometry: unknown = child.geometry
      if (geometry instanceof THREE.BufferGeometry) geometry.dispose()
      return
    }
    if (child instanceof THREE.Mesh) {
      const geometry: unknown = child.geometry
      if (geometry instanceof THREE.BufferGeometry) geometry.dispose()
    }
  })
}

/** Where a tree's id says it stands, as a unit direction (forest.ts `treeIdOf`). */
function treePlace(id: string): Vec3 | undefined {
  const parts = id
    .slice(2)
    .split(':')
    .map((n) => parseInt(n, 36))
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return undefined
  const [x = 0, y = 0, z = 0] = parts
  const length = Math.hypot(x, y, z) || 1
  return [x / length, y / length, z / length]
}
