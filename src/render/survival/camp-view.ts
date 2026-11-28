import * as THREE from 'three'

import { CHUNK, chunkName, meshChunk, type ChunkKey } from '@/game/carve'
import { METRE, type Frame, type V3 } from '@/game/frame'
import { PIECE_SPECS, type Item, type PieceKind } from '@/game/items'
import { CREATURES, type Prop } from '@/game/layout'
import type { Creature, Site, World } from '@/game/world'

import { weather } from '../weathered'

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

const weathered = <T extends THREE.Material>(m: T, own = 0.12, grain = 1.6): T => {
  weather(m, { rough: 0, mottle: 0.18, grain, own })
  return m
}

const box = (w: number, h: number, d: number): THREE.BufferGeometry => {
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate(0, h / 2, 0)
  return g
}

export class CampView {
  readonly root = new THREE.Group()
  private readonly built = new THREE.Group()
  private readonly loose = new THREE.Group()
  private readonly life = new THREE.Group()
  private readonly flames = new THREE.Group()
  private readonly carved = new THREE.Group()
  private readonly ghost: THREE.Mesh
  private readonly materials: Record<string, THREE.Material>
  private readonly geometries: Record<string, THREE.BufferGeometry>
  private readonly pieceKey = new Map<number, string>()
  private readonly chunkKey = new Map<string, Float32Array>()
  private readonly beasts = new Map<
    number,
    { mesh: THREE.Group; shown: THREE.Vector3; target: THREE.Vector3; heading: number }
  >()
  private propsKey = ''
  private looseKey = ''

  constructor() {
    this.root.matrixAutoUpdate = false
    this.root.add(this.built, this.loose, this.life, this.flames, this.carved)
    this.materials = {
      wood: weathered(new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.85 })),
      plank: weathered(new THREE.MeshStandardMaterial({ color: 0x9b7650, roughness: 0.8 })),
      thatch: weathered(new THREE.MeshStandardMaterial({ color: 0xa48f55, roughness: 0.95 })),
      stone: weathered(new THREE.MeshStandardMaterial({ color: 0x7c7b77, roughness: 0.9 })),
      cloth: weathered(new THREE.MeshStandardMaterial({ color: 0x6f7f8e, roughness: 0.9 })),
      leaf: weathered(new THREE.MeshStandardMaterial({ color: 0x4e7a3a, roughness: 0.85 })),
      berry: weathered(new THREE.MeshStandardMaterial({ color: 0xb8326a, roughness: 0.5 }), 0.3),
      bag: weathered(new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.7 }), 0.4),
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
        color: 0xffa040,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
      ember: new THREE.MeshBasicMaterial({ color: 0xff5a1a }),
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
    this.geometries = {
      boulder: jagged(new THREE.IcosahedronGeometry(1, 1), 0.22, 3),
      pebble: jagged(new THREE.IcosahedronGeometry(1, 0), 0.15, 5),
      bush: new THREE.IcosahedronGeometry(1, 1),
      berry: new THREE.SphereGeometry(0.07, 6, 4),
      log: (() => {
        const g = new THREE.CylinderGeometry(0.14, 0.16, 1.2, 7)
        g.rotateZ(Math.PI / 2)
        return g
      })(),
      flame: (() => {
        const g = new THREE.ConeGeometry(0.35, 1.1, 7, 1, true)
        g.translate(0, 0.55, 0)
        return g
      })(),
      body: new THREE.SphereGeometry(1, 12, 8),
      leg: (() => {
        const g = new THREE.CylinderGeometry(0.06, 0.04, 1, 5)
        g.translate(0, -0.5, 0)
        return g
      })(),
    }
    this.ghost = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), this.materials.ghost)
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
    this.showPieces(look.site)
    this.showProps(look)
    this.showLoose(look)
    this.showCreatures(look.site.creatures)
    this.showChunks(look)
  }

  private showPieces(site: Site): void {
    const live = new Set<number>()
    for (const piece of site.pieces) {
      live.add(piece.id)
      const key = `${piece.kind}|${piece.at.join(',')}|${String(piece.yaw)}|${piece.burning > 0 ? 'b' : ''}|${String(Math.round(piece.hp / 10))}`
      if (this.pieceKey.get(piece.id) === key) continue
      this.pieceKey.set(piece.id, key)
      this.built.getObjectByName(`p${String(piece.id)}`)?.removeFromParent()
      const object = this.pieceModel(
        piece.kind,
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
      this.built.getObjectByName(`p${String(id)}`)?.removeFromParent()
    }
  }

  private pieceModel(kind: PieceKind, burning: boolean, health: number): THREE.Group {
    const group = new THREE.Group()
    const [w, h, d] = PIECE_SPECS[kind].size
    const m = this.materials
    const add = (
      geometry: THREE.BufferGeometry,
      material: THREE.Material | undefined,
      x = 0,
      y = 0,
      z = 0,
    ): THREE.Mesh => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.castShadow = true
      mesh.receiveShadow = true
      group.add(mesh)
      return mesh
    }
    switch (kind) {
      case 'floor':
        // Planks across, so it reads as boards and not a slab.
        for (let k = 0; k < 6; k += 1)
          add(box(w, h, d / 6 - 0.03), k % 2 ? m.plank : m.wood, 0, 0, -d / 2 + (k + 0.5) * (d / 6))
        break
      case 'wall':
        for (let k = 0; k < 5; k += 1)
          add(box(w, h / 5 - 0.02, d), k % 2 ? m.plank : m.wood, 0, k * (h / 5), 0)
        add(box(0.18, h, d + 0.06), m.wood, -w / 2 + 0.09)
        add(box(0.18, h, d + 0.06), m.wood, w / 2 - 0.09)
        break
      case 'stone-wall':
        for (let k = 0; k < 6; k += 1)
          for (let c = 0; c < 4; c += 1)
            add(
              box(w / 4 - 0.05, h / 6 - 0.04, d),
              m.stone,
              -w / 2 + (c + 0.5) * (w / 4) + (k % 2 ? 0.2 : -0.2) * (c === 0 || c === 3 ? 0 : 1),
              k * (h / 6),
              0,
            )
        break
      case 'roof':
        add(box(w, h, d), m.thatch)
        add(box(w + 0.1, 0.12, 0.2), m.wood, 0, h, 0)
        break
      case 'campfire': {
        for (let k = 0; k < 8; k += 1) {
          const a = (k / 8) * Math.PI * 2
          const stone = add(
            this.geometries.pebble ?? box(0.2, 0.2, 0.2),
            m.stone,
            Math.cos(a) * 0.45,
            0.08,
            Math.sin(a) * 0.45,
          )
          stone.scale.setScalar(0.16)
        }
        add(this.geometries.log ?? box(1, 0.2, 0.2), m.wood, 0, 0.12, 0).scale.set(0.6, 1, 1)
        const flame = add(this.geometries.flame ?? box(0.5, 1, 0.5), m.flame, 0, 0.1, 0)
        flame.castShadow = false
        flame.userData.flicker = true
        add(new THREE.SphereGeometry(0.18, 8, 6), m.ember, 0, 0.12, 0).castShadow = false
        break
      }
      case 'bed':
        add(box(w, 0.25, d), m.wood)
        add(box(w - 0.12, 0.18, d - 0.3), m.cloth, 0, 0.25, 0.1)
        add(box(w - 0.3, 0.12, 0.35), m.thatch, 0, 0.43, -d / 2 + 0.3)
        break
      case 'ice':
        add(box(w, h, d), m.ice).castShadow = false
        break
    }
    // Badly burnt, it shows: blackened timbers near their end.
    if (health < 0.5 && kind !== 'ice' && m.charred !== undefined) {
      const charred = m.charred
      group.traverse((o) => {
        if (
          o instanceof THREE.Mesh &&
          (o.material === m.wood || o.material === m.plank || o.material === m.thatch)
        )
          o.material = charred
      })
    }
    if (burning) {
      for (let k = 0; k < 3; k += 1) {
        const flame = new THREE.Mesh(this.geometries.flame, m.flame)
        flame.position.set((k - 1) * w * 0.3, h * 0.2, 0)
        flame.scale.setScalar(1.2 + k * 0.3)
        flame.userData.flicker = true
        group.add(flame)
      }
    }
    return group
  }

  private showProps(look: CampLook): void {
    const key = `${String(look.site.id)}|${look.props.map((p) => (p.shown ? p.id : '')).join(',')}|${String(look.world.removed.length)}|${look.world.picked.map(([id, t]) => `${id}${String(t)}`).join('')}`
    if (key === this.propsKey) return
    this.propsKey = key
    this.loose.getObjectByName('props')?.removeFromParent()
    const props = new THREE.Group()
    props.name = 'props'
    const removed = new Set(look.world.removed)
    const bare = new Set(
      look.world.picked.filter(([, t]) => look.world.time - t < 900).map(([id]) => id),
    )
    for (const prop of look.props) {
      if (!prop.shown || removed.has(prop.id)) continue
      const group = new THREE.Group()
      group.position.set(prop.x, prop.y, prop.z)
      group.rotation.y = prop.turn
      if (prop.kind === 'boulder') {
        const mesh = new THREE.Mesh(this.geometries.boulder, this.materials.stone)
        mesh.scale.set(prop.size * 0.9, prop.size * 0.7, prop.size * 0.8)
        mesh.position.y = prop.size * 0.35
        mesh.castShadow = true
        mesh.receiveShadow = true
        group.add(mesh)
      } else if (prop.kind === 'pebble') {
        const mesh = new THREE.Mesh(this.geometries.pebble, this.materials.stone)
        mesh.scale.setScalar(0.16 * prop.size)
        mesh.position.y = 0.06
        group.add(mesh)
      } else {
        for (let k = 0; k < 4; k += 1) {
          const a = k * 2.1 + prop.turn
          const leaf = new THREE.Mesh(this.geometries.bush, this.materials.leaf)
          leaf.scale.setScalar(0.45 * prop.size * (0.8 + (k % 2) * 0.3))
          leaf.position.set(
            Math.cos(a) * 0.3 * prop.size,
            0.4 * prop.size,
            Math.sin(a) * 0.3 * prop.size,
          )
          leaf.castShadow = true
          group.add(leaf)
        }
        if (!bare.has(prop.id)) {
          for (let k = 0; k < 7; k += 1) {
            const a = k * 0.9
            const berry = new THREE.Mesh(this.geometries.berry, this.materials.berry)
            berry.position.set(
              Math.cos(a) * 0.55 * prop.size,
              (0.3 + (k % 3) * 0.2) * prop.size,
              Math.sin(a) * 0.55 * prop.size,
            )
            group.add(berry)
          }
        }
      }
      group.userData.prop = prop.id
      props.add(group)
    }
    this.loose.add(props)
  }

  private showLoose(look: CampLook): void {
    const bags = look.world.bags.filter((b) => b.site === look.site.id)
    const key = `${look.site.drops.map((d) => `${String(d.id)}${d.at.join()}${String(d.count)}`).join('|')}#${bags.map((b) => b.id).join()}`
    if (key === this.looseKey) return
    this.looseKey = key
    this.loose.getObjectByName('drops')?.removeFromParent()
    const group = new THREE.Group()
    group.name = 'drops'
    for (const drop of look.site.drops) {
      const item = this.dropModel(drop.item, drop.count)
      item.position.set(...drop.at)
      group.add(item)
    }
    for (const bag of bags) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 8), this.materials.bag)
      mesh.scale.set(1, 0.75, 0.85)
      mesh.position.set(bag.at[0], bag.at[1] + 0.3, bag.at[2])
      mesh.userData.flicker = 'pulse'
      group.add(mesh)
    }
    this.loose.add(group)
  }

  private dropModel(item: Item, count: number): THREE.Group {
    const group = new THREE.Group()
    const n = Math.min(4, Math.max(1, Math.ceil(count / 3)))
    for (let k = 0; k < n; k += 1) {
      let mesh: THREE.Mesh
      if (item === 'wood') mesh = new THREE.Mesh(this.geometries.log, this.materials.wood)
      else if (item === 'stone') {
        mesh = new THREE.Mesh(this.geometries.pebble, this.materials.stone)
        mesh.scale.setScalar(0.22)
      } else if (item === 'meat' || item === 'cooked') {
        mesh = new THREE.Mesh(this.geometries.body, this.materials.meat)
        mesh.scale.set(0.22, 0.12, 0.16)
      } else {
        mesh = new THREE.Mesh(this.geometries.bush, this.materials.leaf)
        mesh.scale.setScalar(0.18)
      }
      mesh.position.set((k % 2) * 0.25 - 0.12, 0.15 + Math.floor(k / 2) * 0.25, 0)
      mesh.castShadow = true
      group.add(mesh)
    }
    return group
  }

  private showCreatures(creatures: readonly Creature[]): void {
    const live = new Set<number>()
    for (const c of creatures) {
      if (c.mood === 'dead') continue
      live.add(c.id)
      let beast = this.beasts.get(c.id)
      if (beast === undefined) {
        const mesh = this.creatureModel(c)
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
      beast.mesh.removeFromParent()
      this.beasts.delete(id)
    }
  }

  private creatureModel(c: Creature): THREE.Group {
    const spec = CREATURES[c.kind]
    const r = spec.radius
    const group = new THREE.Group()
    const skin = this.materials[c.kind]
    const body = new THREE.Mesh(this.geometries.body, skin)
    const legs = c.kind === 'skitter' ? 6 : 4
    const height = c.kind === 'grazer' ? 1.3 : c.kind === 'stalker' ? 0.8 : 0.35
    body.scale.set(
      r * (c.kind === 'stalker' ? 0.7 : 1),
      r * 0.7,
      r * (c.kind === 'stalker' ? 1.5 : 1.15),
    )
    body.position.y = height
    body.castShadow = true
    group.add(body)
    const head = new THREE.Mesh(this.geometries.body, skin)
    head.scale.setScalar(r * 0.45)
    head.position.set(0, height + r * 0.25, r * 1.1)
    group.add(head)
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(this.geometries.berry, this.materials.eye)
      eye.position.set(side * r * 0.18, height + r * 0.38, r * 1.45)
      eye.scale.setScalar(c.kind === 'stalker' ? 0.9 : 0.6)
      group.add(eye)
    }
    if (c.kind === 'grazer') {
      // A ridge of plates down its back.
      for (let k = 0; k < 4; k += 1) {
        const plate = new THREE.Mesh(this.geometries.pebble, this.materials.stalker)
        plate.scale.set(0.12, 0.3, 0.2)
        plate.position.set(0, height + r * 0.65, -r * 0.6 + k * r * 0.45)
        group.add(plate)
      }
    }
    for (let k = 0; k < legs; k += 1) {
      const leg = new THREE.Mesh(this.geometries.leg, skin)
      const side = k % 2 ? 1 : -1
      const row = Math.floor(k / 2) / Math.max(1, legs / 2 - 1) - 0.5
      leg.position.set(side * r * 0.6, height, row * r * 1.4)
      leg.scale.set(1, height + 0.05, 1)
      leg.rotation.z = side * 0.35
      leg.userData.leg = k
      group.add(leg)
    }
    return group
  }

  private showChunks(look: CampLook): void {
    const live = new Set<string>()
    for (const { key, samples } of look.chunks) {
      const name = chunkName(key)
      live.add(name)
      if (this.chunkKey.get(name) === samples) continue
      this.chunkKey.set(name, samples)
      this.carved.getObjectByName(name)?.removeFromParent()
      const { positions, normals } = meshChunk(samples, key)
      if (positions.length === 0) continue
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
      // Up-facing ground keeps the ground's own colour; walls and roofs of
      // a dig are the soil and stone under it, darker the more they lean.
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
      mesh.castShadow = true
      mesh.receiveShadow = true
      this.carved.add(mesh)
    }
    for (const name of [...this.chunkKey.keys()]) {
      if (live.has(name)) continue
      this.chunkKey.delete(name)
      const mesh = this.carved.getObjectByName(name)
      if (mesh instanceof THREE.Mesh) (mesh.geometry as THREE.BufferGeometry).dispose()
      mesh?.removeFromParent()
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
  ): void {
    for (const beast of this.beasts.values()) {
      const y = groundY(beast.target.x, beast.target.z)
      if (y !== undefined) beast.target.y = y
      const before = beast.shown.clone()
      beast.shown.lerp(beast.target, 1 - Math.exp(-seconds * 3))
      const under = groundY(beast.shown.x, beast.shown.z)
      if (under !== undefined) beast.shown.y = under
      beast.mesh.position.copy(beast.shown)
      // Facing its heading: heading is an angle in x–z from +x.
      beast.mesh.rotation.y = Math.PI / 2 - beast.heading
      const pace = before.distanceTo(beast.shown) / Math.max(1e-3, seconds)
      const stride = time * (4 + pace * 2)
      beast.mesh.children.forEach((part) => {
        if (typeof part.userData.leg === 'number')
          part.rotation.x = Math.sin(stride + part.userData.leg * 1.7) * Math.min(0.7, pace * 0.25)
      })
    }
    this.root.traverse((o) => {
      if (o.userData.flicker === true) {
        const s = 0.85 + 0.25 * Math.sin(time * 11 + o.id) * Math.sin(time * 7.3 + o.id * 0.7)
        o.scale.set(o.scale.x, Math.max(0.4, s) * o.scale.x, o.scale.z)
      } else if (o.userData.flicker === 'pulse') {
        o.scale.y = 0.75 + 0.05 * Math.sin(time * 3)
      }
    })
  }

  /** Fires burning on the ground (the fire power), as flames over a scorch. */
  showFires(site: Site): void {
    this.flames.clear()
    for (const fire of site.fires) {
      const group = new THREE.Group()
      group.position.set(...fire.at)
      const n = Math.max(3, Math.round(fire.radius * 3))
      for (let k = 0; k < n; k += 1) {
        const a = (k / n) * Math.PI * 2
        const flame = new THREE.Mesh(this.geometries.flame, this.materials.flame)
        const r = (k % 2 ? 0.6 : 0.25) * fire.radius
        flame.position.set(Math.cos(a) * r, 0, Math.sin(a) * r)
        flame.scale.setScalar(Math.min(2, 0.6 + fire.fuel / 15))
        flame.userData.flicker = true
        group.add(flame)
      }
      this.flames.add(group)
    }
  }

  dispose(): void {
    this.root.removeFromParent()
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose()
    })
    for (const m of Object.values(this.materials)) m.dispose()
    for (const g of Object.values(this.geometries)) g.dispose()
  }
}

/** A rock: a ball with its points pushed in and out by a fixed pattern, never seeded. */
function jagged(
  geometry: THREE.BufferGeometry,
  amount: number,
  salt: number,
): THREE.BufferGeometry {
  const g = geometry.index === null ? geometry : geometry.toNonIndexed()
  const p = g.getAttribute('position')
  for (let k = 0; k < p.count; k += 1) {
    const x = p.getX(k)
    const y = p.getY(k)
    const z = p.getZ(k)
    const n =
      Math.sin(x * 12.9 + salt) * Math.sin(y * 7.3 + salt * 2) * Math.sin(z * 9.1 + salt * 3)
    const s = 1 + n * amount
    p.setXYZ(k, x * s, y * s * 0.8, z * s)
  }
  g.computeVertexNormals()
  return g
}
