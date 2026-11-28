import * as THREE from 'three'

import { PIECE_SPECS, type Item, type PieceKind } from '@/game/items'
import { CREATURES, type Prop } from '@/game/layout'
import type { CreatureKind } from '@/game/world'

/**
 * Procedural camp meshes. Every solid part of a built piece stays inside
 * `PIECE_SPECS` size: `at` is the middle of the base, and the box rises
 * `size[1]`. Fire tongues are the same. A creature's parts stay inside its
 * hit radius in the ground plane, and its feet sit on y = 0. Nothing here
 * is random; a repeated call builds the same vertices.
 */

export interface CampMaterials {
  readonly wood: THREE.Material
  readonly plank: THREE.Material
  readonly end: THREE.Material
  readonly thatch: THREE.Material
  readonly stone: THREE.Material
  readonly mortar: THREE.Material
  readonly cloth: THREE.Material
  readonly leaf: THREE.Material
  readonly stem: THREE.Material
  readonly berry: THREE.Material
  readonly bag: THREE.Material
  readonly meat: THREE.Material
  readonly ice: THREE.Material
  readonly flame: THREE.Material
  readonly flameHot: THREE.Material
  readonly ember: THREE.Material
  readonly skitter: THREE.Material
  readonly grazer: THREE.Material
  readonly stalker: THREE.Material
  readonly eye: THREE.Material
  readonly charred: THREE.Material
}

export interface CampGeometries {
  readonly boulder: THREE.BufferGeometry
  readonly pebble: THREE.BufferGeometry
  readonly bush: THREE.BufferGeometry
  readonly berry: THREE.BufferGeometry
  readonly log: THREE.BufferGeometry
  readonly flame: THREE.BufferGeometry
  readonly flameInner: THREE.BufferGeometry
  readonly sack: THREE.BufferGeometry
  readonly haunch: THREE.BufferGeometry
}

/** A mesh whose geometry belongs to the group and must be disposed with it. */
const solid = (
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.owned = true
  return mesh
}

const shared = (
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
): THREE.Mesh => {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.set(x, y, z)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export function disposeOwned(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.owned !== true) return
    ;(o.geometry as THREE.BufferGeometry).dispose()
  })
}

class Buf {
  readonly position: number[] = []
  readonly normal: number[] = []

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rz = 0): void {
    const c = Math.cos(rz)
    const s = Math.sin(rz)
    const hx = sx / 2
    const hy = sy / 2
    const hz = sz / 2
    const faces: readonly (readonly [number, number, number, number, number, number])[] = [
      [0, hy, 0, 0, 1, 0],
      [0, -hy, 0, 0, -1, 0],
      [hx, 0, 0, 1, 0, 0],
      [-hx, 0, 0, -1, 0, 0],
      [0, 0, hz, 0, 0, 1],
      [0, 0, -hz, 0, 0, -1],
    ]
    for (const [ox, oy, oz, nx, ny, nz] of faces) {
      const u: readonly [number, number, number] = Math.abs(nx) > 0 ? [0, 0, 1] : [1, 0, 0]
      const vx = ny * u[2] - nz * u[1]
      const vy = nz * u[0] - nx * u[2]
      const vz = nx * u[1] - ny * u[0]
      const uh = Math.abs(nx) > 0 ? hz : Math.abs(ny) > 0 ? hx : hx
      const vh = Math.abs(ny) > 0 ? hz : hy
      const corners: [number, number, number][] = [
        [ox + u[0] * uh + vx * vh, oy + u[1] * uh + vy * vh, oz + u[2] * uh + vz * vh],
        [ox - u[0] * uh + vx * vh, oy - u[1] * uh + vy * vh, oz - u[2] * uh + vz * vh],
        [ox - u[0] * uh - vx * vh, oy - u[1] * uh - vy * vh, oz - u[2] * uh - vz * vh],
        [ox + u[0] * uh - vx * vh, oy + u[1] * uh - vy * vh, oz + u[2] * uh - vz * vh],
      ]
      for (const i of [0, 1, 2, 0, 2, 3]) {
        const p = corners[i]
        if (p === undefined) continue
        const x = cx + c * p[0] - s * p[1]
        const y = cy + s * p[0] + c * p[1]
        const z = cz + p[2]
        const nnx = c * nx - s * ny
        const nny = s * nx + c * ny
        this.position.push(x, y, z)
        this.normal.push(nnx, nny, nz)
      }
    }
  }

  cylinder(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    length: number,
    sides: number,
    axis: 'x' | 'y',
  ): void {
    const rings: number[][] = []
    for (const end of [-1, 1]) {
      const ring: number[] = []
      for (let k = 0; k < sides; k += 1) {
        const a = (k / sides) * Math.PI * 2
        const r = Math.cos(a) * radius
        const s = Math.sin(a) * radius
        if (axis === 'y') ring.push(cx + r, cy + (end * length) / 2, cz + s)
        else ring.push(cx + (end * length) / 2, cy + r, cz + s)
      }
      rings.push(ring)
    }
    const low = rings[0] ?? []
    const high = rings[1] ?? []
    const take = (ring: number[], i: number): [number, number, number] => [
      ring[i] ?? 0,
      ring[i + 1] ?? 0,
      ring[i + 2] ?? 0,
    ]
    for (let k = 0; k < sides; k += 1) {
      const n = (k + 1) % sides
      const a = ((k + 0.5) / sides) * Math.PI * 2
      const nx = axis === 'y' ? Math.cos(a) : 0
      const ny = axis === 'y' ? 0 : Math.cos(a)
      const nz = Math.sin(a)
      const l0 = take(low, k * 3)
      const l1 = take(low, n * 3)
      const h0 = take(high, k * 3)
      const h1 = take(high, n * 3)
      for (const p of [l0, h0, h1, l0, h1, l1]) {
        this.position.push(...p)
        this.normal.push(nx, ny, nz)
      }
      const capN: [number, number, number] = axis === 'y' ? [0, 1, 0] : [1, 0, 0]
      const centreLow: [number, number, number] =
        axis === 'y' ? [cx, cy - length / 2, cz] : [cx - length / 2, cy, cz]
      const centreHigh: [number, number, number] =
        axis === 'y' ? [cx, cy + length / 2, cz] : [cx + length / 2, cy, cz]
      for (const p of [centreLow, l1, l0]) {
        this.position.push(...p)
        this.normal.push(-capN[0], -capN[1], -capN[2])
      }
      for (const p of [centreHigh, h0, h1]) {
        this.position.push(...p)
        this.normal.push(...capN)
      }
    }
  }

  toGeometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
    geometry.computeBoundingSphere()
    return geometry
  }
}

const geo = (fill: (b: Buf) => void): THREE.BufferGeometry => {
  const b = new Buf()
  fill(b)
  return b.toGeometry()
}

/** A rock from a fixed wobble, never a seed. */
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
    p.setXYZ(k, x * s, y * s * 0.82, z * s)
  }
  g.computeVertexNormals()
  return g
}

export function makeCampGeometries(): CampGeometries {
  const boulder = jagged(new THREE.IcosahedronGeometry(1, 1), 0.28, 3)
  const pebble = jagged(new THREE.IcosahedronGeometry(1, 0), 0.22, 5)
  boulder.translate(0, 0.55, 0)
  pebble.translate(0, 0.45, 0)
  return {
    boulder,
    pebble,
    bush: new THREE.IcosahedronGeometry(1, 1),
    berry: new THREE.SphereGeometry(0.07, 6, 4),
    log: geo((b) => {
      b.cylinder(0, 0, 0, 0.12, 0.7, 7, 'x')
    }),
    flame: geo((b) => {
      b.box(0, 0.16, 0, 0.16, 0.32, 0.05)
      b.box(0.05, 0.28, 0.02, 0.08, 0.22, 0.04, 0.4)
      b.box(-0.04, 0.26, -0.02, 0.07, 0.2, 0.04, -0.5)
    }),
    flameInner: geo((b) => {
      b.box(0, 0.12, 0, 0.06, 0.22, 0.03)
    }),
    sack: geo((b) => {
      b.box(0, 0.16, 0, 0.46, 0.28, 0.36)
      b.box(0, 0.34, 0, 0.22, 0.12, 0.16)
      b.box(0, 0.4, 0, 0.1, 0.04, 0.08)
    }),
    haunch: geo((b) => {
      b.box(0, 0.08, 0, 0.28, 0.1, 0.16)
      b.box(0.1, 0.12, 0, 0.1, 0.08, 0.1)
    }),
  }
}

export function disposeCampGeometries(geometries: CampGeometries): void {
  const all: THREE.BufferGeometry[] = [
    geometries.boulder,
    geometries.pebble,
    geometries.bush,
    geometries.berry,
    geometries.log,
    geometries.flame,
    geometries.flameInner,
    geometries.sack,
    geometries.haunch,
  ]
  for (const g of all) g.dispose()
}

const markFlame = (mesh: THREE.Mesh, phase: number, sx: number, sy: number, sz: number): void => {
  mesh.castShadow = false
  mesh.receiveShadow = false
  mesh.userData.flicker = true
  mesh.userData.phase = phase
  mesh.userData.base = [sx, sy, sz]
  mesh.scale.set(sx, sy, sz)
}

export function buildPiece(
  kind: PieceKind,
  materials: CampMaterials,
  geometries: CampGeometries,
  burning: boolean,
  health: number,
): THREE.Group {
  const group = new THREE.Group()
  const [w, h, d] = PIECE_SPECS[kind].size
  const wood = health < 0.5 && kind !== 'ice' ? materials.charred : materials.wood
  const plank = health < 0.5 && kind !== 'ice' ? materials.charred : materials.plank
  const end = health < 0.5 && kind !== 'ice' ? materials.charred : materials.end
  const thatch = health < 0.5 && kind !== 'ice' ? materials.charred : materials.thatch
  if (kind === 'floor') {
    group.add(solid(floorJoists(w, h, d), wood))
    group.add(solid(floorBoards(w, h, d), plank))
  } else if (kind === 'wall') group.add(solid(wallOf(w, h, d), wood))
  else if (kind === 'stone-wall') group.add(solid(stoneWallOf(w, h, d), materials.stone))
  else if (kind === 'roof') group.add(solid(roofOf(w, h, d), thatch))
  else if (kind === 'campfire') group.add(campfireOf(materials, geometries, w))
  else if (kind === 'bed') group.add(solid(bedOf(w, h, d), wood))
  else group.add(solid(iceOf(w, h, d), materials.ice)).castShadow = false
  // The merged mesh uses one material. Parts that need a second material are
  // separate small meshes, still inside the same box.
  if (kind === 'floor') group.add(solid(floorEnds(w, h, d), end))
  if (kind === 'stone-wall') group.add(solid(mortarOf(w, h, d), materials.mortar))
  if (kind === 'roof') group.add(solid(ridgeOf(w, h, d), wood))
  if (kind === 'bed') {
    group.add(solid(bedPad(w, h, d), materials.cloth))
    group.add(solid(bedBlanket(w, h, d), thatch))
  }
  if (burning) addBurn(group, geometries, materials, w, h)
  return group
}

function floorJoists(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const joist = h * 0.45
    for (let k = 0; k < 4; k += 1) {
      const z = -d / 2 + ((k + 0.5) * d) / 4
      b.box(0, joist / 2, z, w * 0.92, joist, 0.08)
    }
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        b.cylinder(sx * (w * 0.42), joist, sz * (d * 0.42), 0.025, h * 0.5, 5, 'y')
  })
}

function floorBoards(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const joist = h * 0.45
    const boardH = h * 0.5
    for (let k = 0; k < 6; k += 1) {
      const x = -w / 2 + ((k + 0.5) * w) / 6
      b.box(x, joist + boardH / 2, 0, w / 6 - 0.025, boardH, d * 0.96)
    }
  })
}

function floorEnds(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const boardH = h * 0.5
    const joist = h * 0.45
    for (let k = 0; k < 6; k += 1) {
      const x = -w / 2 + ((k + 0.5) * w) / 6
      for (const end of [-1, 1])
        b.box(x, joist + boardH / 2, end * (d * 0.48), w / 6 - 0.04, boardH * 0.9, 0.02)
    }
  })
}

function wallOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const post = Math.min(0.16, d * 0.8)
    b.box(-w / 2 + post / 2, h / 2, 0, post, h, d)
    b.box(w / 2 - post / 2, h / 2, 0, post, h, d)
    for (let k = 0; k < 5; k += 1) {
      const y = ((k + 0.5) * h) / 5
      b.box(0, y, 0, w - post * 2, h / 5 - 0.03, d * 0.72)
    }
    b.box(0, h * 0.5, 0, w * 0.72, 0.08, d * 0.9, 0.55)
    b.box(0, h * 0.5, 0, w * 0.72, 0.08, d * 0.9, -0.55)
  })
}

function stoneWallOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const rows = 5
    const cols = 4
    for (let row = 0; row < rows; row += 1) {
      const shift = row % 2 === 0 ? 0 : w * 0.06
      for (let col = 0; col < cols; col += 1) {
        const x =
          -w / 2 + ((col + 0.5) * w) / cols + shift * (col === 0 || col === cols - 1 ? 0.2 : 1)
        const y = ((row + 0.5) * h) / rows
        const wide = w / cols - 0.07
        b.box(
          Math.max(-w / 2 + wide / 2, Math.min(w / 2 - wide / 2, x)),
          y,
          0,
          wide,
          h / rows - 0.045,
          d * 0.92,
        )
      }
    }
  })
}

function mortarOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    for (let row = 1; row < 5; row += 1) b.box(0, (row * h) / 5, 0, w * 0.98, 0.03, d * 0.7)
  })
}

function roofOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const layers = 4
    for (let k = 0; k < layers; k += 1) {
      const inset = k * 0.04
      b.box(
        0,
        ((k + 0.5) * (h * 0.72)) / layers,
        0,
        w - inset,
        (h * 0.72) / layers - 0.01,
        d - inset,
      )
    }
  })
}

function ridgeOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    b.box(0, h * 0.86, 0, w * 0.96, h * 0.22, 0.1)
    b.box(0, h * 0.86, 0, 0.1, h * 0.22, d * 0.96)
  })
}

function campfireOf(materials: CampMaterials, geometries: CampGeometries, w: number): THREE.Group {
  const group = new THREE.Group()
  const ring = w * 0.34
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2
    const stone = shared(
      geometries.pebble,
      materials.stone,
      Math.cos(a) * ring,
      0.02,
      Math.sin(a) * ring,
    )
    stone.scale.setScalar(0.11)
    group.add(stone)
  }
  const logA = shared(geometries.log, materials.wood, 0, 0.08, 0)
  logA.scale.set(0.55, 0.7, 0.7)
  logA.rotation.y = 0.5
  const logB = shared(geometries.log, materials.wood, 0, 0.14, 0)
  logB.scale.set(0.48, 0.65, 0.65)
  logB.rotation.y = -0.7
  group.add(logA, logB)
  const ember = shared(geometries.pebble, materials.ember, 0, 0.05, 0)
  ember.scale.set(0.16, 0.05, 0.14)
  ember.castShadow = false
  group.add(ember)
  const outer = shared(geometries.flame, materials.flame, 0, 0.08, 0)
  markFlame(outer, 0, 0.5, 0.5, 0.5)
  const inner = shared(geometries.flameInner, materials.flameHot, 0, 0.08, 0)
  markFlame(inner, 1.7, 0.55, 0.45, 0.55)
  group.add(outer, inner)
  return group
}

function bedOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    const rail = Math.min(0.06, h * 0.2)
    b.box(-w / 2 + rail / 2, rail / 2, 0, rail, rail, d)
    b.box(w / 2 - rail / 2, rail / 2, 0, rail, rail, d)
    b.box(0, rail / 2, -d / 2 + rail / 2, w, rail, rail)
    b.box(0, rail / 2, d / 2 - rail / 2, w, rail, rail)
    for (let k = 0; k < 5; k += 1) {
      const z = -d * 0.35 + k * ((d * 0.7) / 4)
      b.box(0, rail + 0.015, z, w * 0.78, 0.025, 0.04)
    }
  })
}

function bedPad(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    b.box(0, 0.16, 0.05, w * 0.78, Math.min(0.12, h * 0.28), d * 0.72)
  })
}

function bedBlanket(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    b.box(0, 0.24, d * 0.12, w * 0.7, Math.min(0.06, h * 0.14), d * 0.42)
    b.box(0, 0.3, -d * 0.32, w * 0.5, Math.min(0.08, h * 0.16), d * 0.16)
  })
}

function iceOf(w: number, h: number, d: number): THREE.BufferGeometry {
  return geo((b) => {
    b.box(0, h * 0.45, 0, w * 0.96, h * 0.85, d * 0.96)
    b.box(0, h * 0.72, 0, w * 0.7, h * 0.2, d * 0.55)
  })
}

function addBurn(
  group: THREE.Group,
  geometries: CampGeometries,
  materials: CampMaterials,
  w: number,
  h: number,
): void {
  for (let k = 0; k < 3; k += 1) {
    const mesh = shared(geometries.flame, materials.flame, (k - 1) * w * 0.22, h * 0.15, 0)
    const sy = Math.max(0.25, Math.min(0.8, h * 0.35))
    markFlame(mesh, k, 0.45, sy, 0.45)
    group.add(mesh)
  }
}

export function buildProp(
  prop: Prop,
  materials: CampMaterials,
  geometries: CampGeometries,
  bare: boolean,
): THREE.Group {
  const group = new THREE.Group()
  if (prop.kind === 'boulder') {
    const mesh = shared(geometries.boulder, materials.stone)
    mesh.scale.set(prop.size * 0.55, prop.size * 0.4, prop.size * 0.5)
    group.add(mesh)
    const chip = shared(geometries.pebble, materials.mortar, prop.size * 0.2, prop.size * 0.15, 0)
    chip.scale.setScalar(prop.size * 0.12)
    group.add(chip)
  } else if (prop.kind === 'pebble') {
    const mesh = shared(geometries.pebble, materials.stone)
    mesh.scale.set(0.14 * prop.size, 0.08 * prop.size, 0.12 * prop.size)
    group.add(mesh)
  } else {
    for (let k = 0; k < 3; k += 1) {
      const a = k * 2.1
      const stem = shared(
        geometries.log,
        materials.stem,
        Math.cos(a) * 0.12 * prop.size,
        0.05,
        Math.sin(a) * 0.12 * prop.size,
      )
      stem.scale.set(0.15, 0.35 * prop.size, 0.15)
      stem.rotation.z = Math.PI / 2
      group.add(stem)
      const leaf = shared(
        geometries.bush,
        materials.leaf,
        Math.cos(a) * 0.22 * prop.size,
        0.35 * prop.size,
        Math.sin(a) * 0.22 * prop.size,
      )
      leaf.scale.setScalar(0.32 * prop.size * (0.85 + (k % 2) * 0.2))
      group.add(leaf)
    }
    if (!bare) {
      for (let k = 0; k < 6; k += 1) {
        const a = k * 1.05
        const berry = shared(
          geometries.berry,
          materials.berry,
          Math.cos(a) * 0.28 * prop.size,
          (0.28 + (k % 3) * 0.12) * prop.size,
          Math.sin(a) * 0.28 * prop.size,
        )
        group.add(berry)
      }
    }
  }
  return group
}

export function buildDrop(
  item: Item,
  count: number,
  materials: CampMaterials,
  geometries: CampGeometries,
): THREE.Group {
  const group = new THREE.Group()
  const n = Math.min(3, Math.max(1, Math.ceil(count / 4)))
  for (let k = 0; k < n; k += 1) {
    const x = (k - (n - 1) / 2) * 0.22
    let mesh: THREE.Mesh
    if (item === 'wood') {
      mesh = shared(geometries.log, materials.wood, x, 0.08, 0)
      mesh.scale.set(0.7, 0.8, 0.8)
    } else if (item === 'stone') {
      mesh = shared(geometries.pebble, materials.stone, x, 0.02, 0)
      mesh.scale.setScalar(0.16)
    } else if (item === 'meat' || item === 'cooked') {
      mesh = shared(
        geometries.haunch,
        item === 'cooked' ? materials.charred : materials.meat,
        x,
        0.02,
        0,
      )
    } else if (item === 'fiber') {
      mesh = shared(geometries.log, materials.stem, x, 0.06, 0)
      mesh.scale.set(0.45, 0.35, 0.35)
      mesh.rotation.z = 0.4
    } else if (item === 'berry') {
      mesh = shared(geometries.berry, materials.berry, x, 0.06, 0)
      mesh.scale.setScalar(1.4)
    } else {
      mesh = shared(geometries.log, materials.wood, x, 0.08, 0)
      mesh.scale.set(0.85, 0.45, 0.45)
      const head = shared(geometries.pebble, materials.stone, x + 0.22, 0.1, 0)
      head.scale.setScalar(0.1)
      group.add(head)
    }
    group.add(mesh)
  }
  return group
}

export function buildBag(materials: CampMaterials, geometries: CampGeometries): THREE.Mesh {
  const mesh = shared(geometries.sack, materials.bag, 0, 0, 0)
  mesh.userData.flicker = 'pulse'
  mesh.userData.base = [1, 1, 1]
  return mesh
}

const part = (
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  name: string,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
): THREE.Mesh => {
  const mesh = shared(geometry, material, x, y, z)
  mesh.scale.set(sx, sy, sz)
  mesh.userData.part = name
  mesh.userData.baseY = y
  mesh.userData.baseRot = 0
  return mesh
}

export function buildCreature(
  kind: CreatureKind,
  materials: CampMaterials,
  geometries: CampGeometries,
): THREE.Group {
  const group = new THREE.Group()
  const r = CREATURES[kind].radius
  const skin = materials[kind]
  if (kind === 'skitter') {
    group.add(part(geometries.haunch, skin, 'body', 0, r * 0.55, 0, r * 1.1, r * 0.45, r * 1.2))
    group.add(
      part(geometries.pebble, skin, 'head', 0, r * 0.7, r * 0.55, r * 0.32, r * 0.24, r * 0.28),
    )
    for (const side of [-1, 1]) {
      const eye = part(
        geometries.berry,
        materials.eye,
        'eye',
        side * r * 0.12,
        r * 0.78,
        r * 0.72,
        0.55,
        0.55,
        0.55,
      )
      group.add(eye)
      const ant = part(
        geometries.log,
        skin,
        'antenna',
        side * r * 0.14,
        r * 0.78,
        r * 0.62,
        0.15,
        r * 0.45,
        0.15,
      )
      ant.rotation.x = -0.8
      ant.userData.baseRot = -0.8
      group.add(ant)
    }
    for (let k = 0; k < 6; k += 1) {
      const side = k % 2 === 0 ? -1 : 1
      const row = Math.floor(k / 2) - 1
      const leg = part(
        geometries.log,
        skin,
        'leg',
        side * r * 0.42,
        r * 0.28,
        row * r * 0.28,
        0.16,
        r * 0.55,
        0.16,
      )
      leg.rotation.z = side * 1.1
      leg.userData.leg = k
      leg.userData.baseRotZ = side * 1.1
      group.add(leg)
    }
  } else if (kind === 'grazer') {
    group.add(part(geometries.boulder, skin, 'body', 0, r * 0.72, 0, r * 0.5, r * 0.4, r * 0.62))
    group.add(
      part(geometries.pebble, skin, 'neck', 0, r * 0.9, r * 0.42, r * 0.16, r * 0.22, r * 0.16),
    )
    group.add(
      part(geometries.pebble, skin, 'head', 0, r * 0.98, r * 0.62, r * 0.2, r * 0.16, r * 0.18),
    )
    for (let k = 0; k < 3; k += 1) {
      const plate = part(
        geometries.pebble,
        materials.stalker,
        'plate',
        0,
        r * 1.05,
        -r * 0.25 + k * r * 0.28,
        r * 0.08,
        r * 0.22,
        r * 0.12,
      )
      group.add(plate)
    }
    const tail = part(geometries.log, skin, 'tail', 0, r * 0.7, -r * 0.7, 0.25, r * 0.35, 0.25)
    tail.rotation.x = 0.6
    tail.userData.baseRot = 0.6
    group.add(tail)
    for (let k = 0; k < 4; k += 1) {
      const side = k % 2 === 0 ? -1 : 1
      const row = k < 2 ? 0.35 : -0.35
      const leg = part(
        geometries.log,
        skin,
        'leg',
        side * r * 0.32,
        r * 0.38,
        row * r,
        0.28,
        r * 0.7,
        0.28,
      )
      leg.userData.leg = k
      leg.userData.baseRotZ = 0
      group.add(leg)
    }
  } else {
    group.add(part(geometries.haunch, skin, 'body', 0, r * 0.5, 0, r * 0.55, r * 0.35, r * 1.15))
    group.add(
      part(geometries.pebble, skin, 'head', 0, r * 0.62, r * 0.62, r * 0.2, r * 0.16, r * 0.28),
    )
    for (const side of [-1, 1])
      group.add(
        part(
          geometries.berry,
          materials.eye,
          'eye',
          side * r * 0.08,
          r * 0.68,
          r * 0.78,
          0.6,
          0.4,
          0.4,
        ),
      )
    const tail = part(geometries.log, skin, 'tail', 0, r * 0.45, -r * 0.62, 0.14, r * 0.4, 0.14)
    tail.rotation.x = 0.4
    tail.userData.baseRot = 0.4
    group.add(tail)
    for (let k = 0; k < 4; k += 1) {
      const side = k % 2 === 0 ? -1 : 1
      const row = k < 2 ? 0.45 : -0.4
      const leg = part(
        geometries.log,
        skin,
        'leg',
        side * r * 0.35,
        r * 0.28,
        row * r,
        0.2,
        r * 0.55,
        0.2,
      )
      leg.userData.leg = k
      leg.userData.baseRotZ = side * 0.15
      leg.rotation.z = side * 0.15
      group.add(leg)
    }
  }
  return group
}

export function buildFireCluster(
  radius: number,
  fuel: number,
  materials: CampMaterials,
  geometries: CampGeometries,
): THREE.Group {
  const group = new THREE.Group()
  const n = Math.min(5, Math.max(2, Math.round(radius * 2)))
  for (let k = 0; k < n; k += 1) {
    const a = (k / n) * Math.PI * 2
    const reach = (k % 2 === 0 ? 0.35 : 0.15) * radius
    const mesh = shared(
      geometries.flame,
      materials.flame,
      Math.cos(a) * reach,
      0,
      Math.sin(a) * reach,
    )
    markFlame(mesh, k * 0.9, 0.5, flameReach(fuel), 0.5)
    group.add(mesh)
  }
  return group
}

/** Apply one elapsed-time pose. Scales are set from the stored base, never multiplied again. */
export function flameReach(fuel: number): number {
  return Math.min(1.2, 0.4 + fuel / 20)
}

export function poseCamp(root: THREE.Object3D, time: number, reduced = false): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const base = o.userData.base as [number, number, number] | undefined
    if (base === undefined) return
    if (o.userData.flicker === true) {
      const phase = typeof o.userData.phase === 'number' ? o.userData.phase : o.id
      if (reduced) {
        o.scale.set(base[0], base[1], base[2])
        o.rotation.y = phase
        return
      }
      const swell = 0.86 + 0.14 * Math.sin(time * 9 + phase) * Math.sin(time * 5.5 + phase * 0.6)
      o.scale.set(base[0], Math.max(0.2, base[1] * swell), base[2])
      o.rotation.y = phase + time * 0.7
    } else if (o.userData.flicker === 'pulse') {
      const bob = reduced ? 1 : 1 + 0.04 * Math.sin(time * 3)
      o.scale.set(base[0], base[1] * bob, base[2])
    }
  })
}

export function poseCreature(
  mesh: THREE.Object3D,
  time: number,
  pace: number,
  id: number,
  reduced = false,
): void {
  const stride = time * (3 + pace * 2)
  mesh.traverse((partMesh) => {
    if (!(partMesh instanceof THREE.Mesh)) return
    const name = partMesh.userData.part as string | undefined
    if (name === 'body') {
      const y = partMesh.userData.baseY as number
      partMesh.position.y = reduced ? y : y + Math.sin(time * 2.2 + id) * 0.02
    } else if (name === 'leg' && typeof partMesh.userData.leg === 'number') {
      const idle = reduced ? 0 : 0.18
      const swing =
        Math.sin(stride + partMesh.userData.leg * 1.7) * (idle + Math.min(0.45, pace * 0.2))
      partMesh.rotation.x = swing
    } else if (name === 'head') {
      partMesh.rotation.x = reduced ? 0 : Math.sin(time * 1.4 + id) * 0.12
    } else if (name === 'tail') {
      const base = partMesh.userData.baseRot as number
      partMesh.rotation.x = reduced ? base : base + Math.sin(time * 2.5 + id) * 0.2
    } else if (name === 'antenna') {
      const base = partMesh.userData.baseRot as number
      partMesh.rotation.x = reduced ? base : base + Math.sin(time * 4 + id) * 0.15
    }
  })
}
