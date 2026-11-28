import * as THREE from 'three'

import { CHUNK, chunkName, meshChunk, type ChunkKey } from '@/game/carve'
import { METRE, type Frame, type V3 } from '@/game/frame'
import { PIECE_SPECS, type PieceKind } from '@/game/items'
import type { Prop } from '@/game/layout'
import type { Creature, Site, World } from '@/game/world'

import { weather } from '../weathered'
import {
  buildBag,
  buildCreature,
  buildDrop,
  buildFireCluster,
  buildPiece,
  buildProp,
  disposeCampGeometries,
  disposeOwned,
  flameReach,
  makeCampGeometries,
  poseCamp,
  poseCreature,
  type CampGeometries,
  type CampMaterials,
} from './camp-build'

/**
 * What a camp draws on the planet: what was built, the loose stones and
 * bushes, what lies dropped, the bag left by a death, the creatures, the
 * fires, the ice, and the ground where it was dug. All in the camp's own
 * frame in metres, under one group placed at the anchor and scaled to the
 * planet (a metre is 1e-4 of its radius), inside the scene's `camp` group
 * which turns with the planet.
 *
 * Every material is weathered (weathered.ts): no sun past the terminator,
 * so a wall does not glow at midnight. Nothing here adds a light — a light
 * would change every program on the planet — so fire is drawn bright and
 * left to the bloom.
 *
 * The meshes are built in `camp-build.ts` and kept. `show` replaces a piece
 * only when its kind, place, yaw, burn or health band changes. `animate`
 * only poses what is already there.
 */
export interface CampLook {
  readonly frame: Frame
  readonly world: World
  readonly site: Site
  readonly props: readonly (Prop & { readonly y: number; readonly shown: boolean })[]
  /** Chunks dug, with their samples (carve.ts), and the ground colour to paint them. */
  readonly chunks: readonly { readonly key: ChunkKey; readonly samples: Float32Array }[]
  readonly soil: THREE.Color
}

/** Counts for a caller that wants to know what is on screen. The page need not call it. */
export interface CampFeedback {
  readonly pieces: number
  readonly loose: number
  readonly creatures: number
  readonly fires: number
}

const weathered = <T extends THREE.Material>(m: T, own = 0.12, grain = 1.6): T => {
  weather(m, { rough: 0, mottle: 0.18, grain, own })
  return m
}

export class CampView {
  readonly root = new THREE.Group()
  private readonly built = new THREE.Group()
  private readonly loose = new THREE.Group()
  private readonly life = new THREE.Group()
  private readonly flames = new THREE.Group()
  private readonly carved = new THREE.Group()
  private readonly ghost: THREE.Mesh
  private readonly materials: CampMaterials & {
    readonly ground: THREE.Material
    readonly ghost: THREE.Material
  }
  private readonly geometries: CampGeometries
  private readonly pieceKey = new Map<number, string>()
  private readonly chunkKey = new Map<string, Float32Array>()
  private readonly beasts = new Map<
    number,
    { mesh: THREE.Group; shown: THREE.Vector3; target: THREE.Vector3; heading: number }
  >()
  private propsKey = ''
  private looseKey = ''
  private fireKey = ''
  /** Seed and site. Piece, creature and drop ids start again on the next camp. */
  private placeId = ''

  constructor() {
    this.root.matrixAutoUpdate = false
    this.root.add(this.built, this.loose, this.life, this.flames, this.carved)
    this.materials = {
      wood: weathered(new THREE.MeshStandardMaterial({ color: 0x6e4b30, roughness: 0.86 })),
      plank: weathered(new THREE.MeshStandardMaterial({ color: 0x9a734c, roughness: 0.8 })),
      end: weathered(new THREE.MeshStandardMaterial({ color: 0xc4a574, roughness: 0.7 })),
      thatch: weathered(new THREE.MeshStandardMaterial({ color: 0xb19758, roughness: 0.96 })),
      stone: weathered(new THREE.MeshStandardMaterial({ color: 0x7d7c78, roughness: 0.92 })),
      mortar: weathered(new THREE.MeshStandardMaterial({ color: 0x4e4a44, roughness: 1 })),
      cloth: weathered(new THREE.MeshStandardMaterial({ color: 0x6f7f8e, roughness: 0.9 })),
      leaf: weathered(new THREE.MeshStandardMaterial({ color: 0x4e7a3a, roughness: 0.85 })),
      stem: weathered(new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.9 })),
      berry: weathered(new THREE.MeshStandardMaterial({ color: 0xb8326a, roughness: 0.5 }), 0.3),
      bag: weathered(new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.72 }), 0.4),
      meat: weathered(new THREE.MeshStandardMaterial({ color: 0xa0453a, roughness: 0.6 })),
      ice: weathered(
        new THREE.MeshStandardMaterial({
          color: 0xbfe6ff,
          roughness: 0.08,
          metalness: 0,
          transparent: true,
          opacity: 0.78,
        }),
        0.25,
      ),
      flame: new THREE.MeshBasicMaterial({
        color: 0xff7a2a,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      flameHot: new THREE.MeshBasicMaterial({
        color: 0xffe08a,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
      ember: new THREE.MeshBasicMaterial({ color: 0xff4a16 }),
      skitter: weathered(new THREE.MeshStandardMaterial({ color: 0x5fb3a8, roughness: 0.6 }), 0.15),
      grazer: weathered(new THREE.MeshStandardMaterial({ color: 0x8c6fae, roughness: 0.7 }), 0.12),
      stalker: weathered(new THREE.MeshStandardMaterial({ color: 0x2d2a36, roughness: 0.5 }), 0.05),
      eye: new THREE.MeshBasicMaterial({ color: 0xe8ff7a }),
      ground: weathered(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }),
        0.05,
        0.8,
      ),
      charred: weathered(new THREE.MeshStandardMaterial({ color: 0x2b211b, roughness: 1 }), 0.02),
      ghost: new THREE.MeshBasicMaterial({
        color: 0x8fd0ff,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    }
    this.geometries = makeCampGeometries()
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.materials.ghost)
    this.ghost.userData.owned = true
    this.ghost.visible = false
    this.ghost.renderOrder = 10
    this.root.add(this.ghost)
  }

  /** Lay the camp's frame: x east, y up, z across, a metre to a planet's 1e-4. */
  place(frame: Frame): void {
    const { east: e, up: u, across: a, anchor } = frame
    this.root.matrix.set(
      e[0] * METRE,
      u[0] * METRE,
      a[0] * METRE,
      anchor[0],
      e[1] * METRE,
      u[1] * METRE,
      a[1] * METRE,
      anchor[1],
      e[2] * METRE,
      u[2] * METRE,
      a[2] * METRE,
      anchor[2],
      0,
      0,
      0,
      1,
    )
    this.root.matrixWorldNeedsUpdate = true
  }

  /** Bring the drawing up to a world: only what changed is rebuilt. */
  show(look: CampLook): void {
    const place = `${look.world.seed}|${String(look.site.id)}|${look.site.anchor.join(',')}`
    if (place !== this.placeId) {
      this.placeId = place
      this.clearCamp()
    }
    this.showPieces(look.site)
    this.showProps(look)
    this.showLoose(look)
    this.showCreatures(look.site.creatures)
    this.showChunks(look)
  }

  /** Drop this camp's groups. Children the page added on `root` stay. */
  private clearCamp(): void {
    for (const group of [this.built, this.loose, this.life, this.flames, this.carved]) {
      for (const child of [...group.children]) {
        disposeOwned(child)
        child.removeFromParent()
      }
    }
    this.pieceKey.clear()
    this.chunkKey.clear()
    this.beasts.clear()
    this.propsKey = ''
    this.looseKey = ''
    this.fireKey = ''
  }

  /** What is currently drawn. Optional; the page does not have to call it. */
  feedback(): CampFeedback {
    const props = this.loose.getObjectByName('props')
    const drops = this.loose.getObjectByName('drops')
    return {
      pieces: this.built.children.length,
      loose: (props?.children.length ?? 0) + (drops?.children.length ?? 0),
      creatures: this.beasts.size,
      fires: this.flames.children.length,
    }
  }

  private showPieces(site: Site): void {
    const live = new Set<number>()
    for (const piece of site.pieces) {
      live.add(piece.id)
      const key = `${piece.kind}|${piece.at.join(',')}|${String(piece.yaw)}|${piece.burning > 0 ? 'b' : ''}|${String(Math.round(piece.hp / 10))}`
      if (this.pieceKey.get(piece.id) === key) continue
      this.pieceKey.set(piece.id, key)
      const previous = this.built.getObjectByName(`p${String(piece.id)}`)
      if (previous !== undefined) {
        disposeOwned(previous)
        previous.removeFromParent()
      }
      const object = buildPiece(
        piece.kind,
        this.materials,
        this.geometries,
        piece.burning > 0,
        piece.hp / PIECE_SPECS[piece.kind].hp,
      )
      object.name = `p${String(piece.id)}`
      object.position.set(...piece.at)
      object.rotation.y = piece.yaw
      this.built.add(object)
    }
    for (const id of [...this.pieceKey.keys()]) {
      if (live.has(id)) continue
      this.pieceKey.delete(id)
      const previous = this.built.getObjectByName(`p${String(id)}`)
      if (previous !== undefined) {
        disposeOwned(previous)
        previous.removeFromParent()
      }
    }
  }

  private showProps(look: CampLook): void {
    const bare = new Set(
      look.world.picked.filter(([, t]) => look.world.time - t < 900).map(([id]) => id),
    )
    const berries = look.props
      .filter((p) => p.kind === 'bush')
      .map((p) => `${p.id}:${bare.has(p.id) ? 'bare' : 'fruit'}`)
      .join(',')
    const key = `${this.placeId}|${look.props.map((p) => (p.shown ? `${p.id}@${String(p.x)},${String(p.y)},${String(p.z)},${String(p.size)},${String(p.turn)}` : '')).join(';')}|${[...look.world.removed].sort().join(',')}|${berries}`
    if (key === this.propsKey) return
    this.propsKey = key
    const previous = this.loose.getObjectByName('props')
    if (previous !== undefined) {
      disposeOwned(previous)
      previous.removeFromParent()
    }
    const props = new THREE.Group()
    props.name = 'props'
    const removed = new Set(look.world.removed)
    for (const prop of look.props) {
      if (!prop.shown || removed.has(prop.id)) continue
      const group = buildProp(prop, this.materials, this.geometries, bare.has(prop.id))
      group.position.set(prop.x, prop.y, prop.z)
      group.rotation.y = prop.turn
      group.userData.prop = prop.id
      props.add(group)
    }
    this.loose.add(props)
  }

  private showLoose(look: CampLook): void {
    const bags = look.world.bags.filter((b) => b.site === look.site.id)
    const key = `${this.placeId}|${look.site.drops.map((d) => `${String(d.id)}:${d.item}:${d.at.join()}:${String(d.count)}`).join('|')}#${bags.map((b) => `${String(b.id)}@${b.at.join()}`).join()}`
    if (key === this.looseKey) return
    this.looseKey = key
    const previous = this.loose.getObjectByName('drops')
    if (previous !== undefined) {
      disposeOwned(previous)
      previous.removeFromParent()
    }
    const group = new THREE.Group()
    group.name = 'drops'
    for (const drop of look.site.drops) {
      const item = buildDrop(drop.item, drop.count, this.materials, this.geometries)
      item.position.set(...drop.at)
      group.add(item)
    }
    for (const bag of bags) {
      const mesh = buildBag(this.materials, this.geometries)
      mesh.position.set(bag.at[0], bag.at[1], bag.at[2])
      group.add(mesh)
    }
    this.loose.add(group)
  }

  private showCreatures(creatures: readonly Creature[]): void {
    const live = new Set<number>()
    for (const c of creatures) {
      if (c.mood === 'dead') continue
      live.add(c.id)
      let beast = this.beasts.get(c.id)
      if (beast !== undefined && beast.mesh.userData.kind !== c.kind) {
        disposeOwned(beast.mesh)
        beast.mesh.removeFromParent()
        this.beasts.delete(c.id)
        beast = undefined
      }
      if (beast === undefined) {
        const mesh = buildCreature(c.kind, this.materials, this.geometries)
        mesh.userData.kind = c.kind
        this.life.add(mesh)
        beast = {
          mesh,
          shown: new THREE.Vector3(...c.at),
          target: new THREE.Vector3(...c.at),
          heading: c.heading,
        }
        this.beasts.set(c.id, beast)
      }
      beast.target.set(c.at[0], beast.target.y, c.at[2])
      beast.heading = c.heading
      beast.mesh.userData.mood = c.mood
    }
    for (const [id, beast] of this.beasts) {
      if (live.has(id)) continue
      disposeOwned(beast.mesh)
      beast.mesh.removeFromParent()
      this.beasts.delete(id)
    }
  }

  private showChunks(look: CampLook): void {
    const live = new Set<string>()
    for (const { key, samples } of look.chunks) {
      const name = chunkName(key)
      live.add(name)
      if (this.chunkKey.get(name) === samples) continue
      this.chunkKey.set(name, samples)
      const previous = this.carved.getObjectByName(name)
      if (previous !== undefined) {
        disposeOwned(previous)
        previous.removeFromParent()
      }
      const { positions, normals } = meshChunk(samples, key)
      if (positions.length === 0) continue
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
      const colours = new Float32Array(positions.length)
      const top = look.soil
      for (let v = 0; v < positions.length / 3; v += 1) {
        const up = normals[v * 3 + 1] ?? 0
        const t = Math.min(1, Math.max(0, (up - 0.35) / 0.45))
        const depth = Math.min(
          1,
          Math.max(0, (key[1] * CHUNK + CHUNK - (positions[v * 3 + 1] ?? 0)) / 12),
        )
        const soil = [0.36 - depth * 0.1, 0.29 - depth * 0.08, 0.22 - depth * 0.05]
        colours[v * 3] = (soil[0] ?? 0) + (top.r - (soil[0] ?? 0)) * t
        colours[v * 3 + 1] = (soil[1] ?? 0) + (top.g - (soil[1] ?? 0)) * t
        colours[v * 3 + 2] = (soil[2] ?? 0) + (top.b - (soil[2] ?? 0)) * t
      }
      geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
      geometry.computeBoundingSphere()
      const mesh = new THREE.Mesh(geometry, this.materials.ground)
      mesh.name = name
      mesh.userData.owned = true
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.carved.add(mesh)
    }
    for (const name of [...this.chunkKey.keys()]) {
      if (live.has(name)) continue
      this.chunkKey.delete(name)
      const mesh = this.carved.getObjectByName(name)
      if (mesh !== undefined) {
        disposeOwned(mesh)
        mesh.removeFromParent()
      }
    }
  }

  /** Where a piece would go, or nothing: drawn as a pale box of its size. */
  showGhost(kind: PieceKind | undefined, at?: V3, yaw = 0): void {
    if (kind === undefined || at === undefined) {
      this.ghost.visible = false
      return
    }
    const [w, h, d] = PIECE_SPECS[kind].size
    this.ghost.visible = true
    this.ghost.scale.set(w, h, d)
    this.ghost.position.set(at[0], at[1] + h / 2, at[2])
    this.ghost.rotation.y = yaw
  }

  /** Move with time: creatures walk to where the server says, flames flicker. */
  animate(
    seconds: number,
    time: number,
    groundY: (x: number, z: number) => number | undefined,
    reduced = false,
  ): void {
    for (const beast of this.beasts.values()) {
      const y = groundY(beast.target.x, beast.target.z)
      if (y !== undefined) beast.target.y = y
      const before = beast.shown.clone()
      beast.shown.lerp(beast.target, 1 - Math.exp(-seconds * 3))
      const under = groundY(beast.shown.x, beast.shown.z)
      if (under !== undefined) beast.shown.y = under
      beast.mesh.position.copy(beast.shown)
      beast.mesh.rotation.y = Math.PI / 2 - beast.heading
      const pace = before.distanceTo(beast.shown) / Math.max(1e-3, seconds)
      poseCreature(beast.mesh, time, pace, beast.mesh.id, reduced)
    }
    poseCamp(this.root, time, reduced)
  }

  /**
   * Fires burning on the ground. The same ids, places and radii keep their
   * meshes; only the fuel changes their height. A new camp clears them in
   * `show` before this runs.
   */
  showFires(site: Site): void {
    const key = `${this.placeId}|${site.fires.map((fire) => `${String(fire.id)}@${fire.at.join()}:${String(fire.radius)}`).join('|')}`
    if (key === this.fireKey && this.flames.children.length === site.fires.length) {
      for (const fire of site.fires) {
        const group = this.flames.getObjectByName(`f${String(fire.id)}`)
        const height = flameReach(fire.fuel)
        group?.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return
          const base = o.userData.base as [number, number, number] | undefined
          if (o.userData.flicker === true && base !== undefined) base[1] = height
        })
      }
      return
    }
    this.fireKey = key
    for (const child of [...this.flames.children]) {
      disposeOwned(child)
      child.removeFromParent()
    }
    for (const fire of site.fires) {
      const group = buildFireCluster(fire.radius, fire.fuel, this.materials, this.geometries)
      group.name = `f${String(fire.id)}`
      group.position.set(...fire.at)
      this.flames.add(group)
    }
  }

  dispose(): void {
    disposeOwned(this.root)
    this.root.removeFromParent()
    const mats: THREE.Material[] = [
      this.materials.wood,
      this.materials.plank,
      this.materials.end,
      this.materials.thatch,
      this.materials.stone,
      this.materials.mortar,
      this.materials.cloth,
      this.materials.leaf,
      this.materials.stem,
      this.materials.berry,
      this.materials.bag,
      this.materials.meat,
      this.materials.ice,
      this.materials.flame,
      this.materials.flameHot,
      this.materials.ember,
      this.materials.skitter,
      this.materials.grazer,
      this.materials.stalker,
      this.materials.eye,
      this.materials.ground,
      this.materials.charred,
      this.materials.ghost,
    ]
    for (const m of mats) m.dispose()
    disposeCampGeometries(this.geometries)
  }
}
