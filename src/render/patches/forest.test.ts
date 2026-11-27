import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createPlanet } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'

import { childrenOf, type PatchKey } from './cube'
import { disposeTrees, forestFor, setTreeDetail, TREE_COARSEST, TREE_LEVEL } from './forest'
import { samplePatch } from './patch-data'

const seed = parseSeed('83tzj46')
if (seed === undefined) throw new Error('test seed must parse')
const planet = createPlanet(seed)
const tints = { conifer: new THREE.Color(0.2, 0.4, 0.2), broadleaf: new THREE.Color(0.3, 0.5, 0.2) }
const material = new THREE.MeshBasicMaterial()

/** Every tree a patch carries, by where it stands: its chance, and whether its parent has it too. */
function treesOf(key: PatchKey) {
  const trees = new Map<string, { readonly chance: number; readonly shared: boolean }>()
  for (const mesh of forestFor(
    samplePatch(planet, key, 32),
    key.level,
    32,
    material,
    material,
    tints,
  )) {
    const fine = mesh.geometry.getAttribute('treeFine')
    const fate = mesh.geometry.getAttribute('treeFate')
    const wood = mesh.geometry.getAttribute('treeWood')
    const count = (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount
    for (let k = 0; k < count; k += 1) {
      const name = [fine.getX(k), fine.getY(k), fine.getZ(k)].map((v) => v.toFixed(6)).join(',')
      trees.set(name, { chance: wood.getX(k), shared: fate.getY(k) > 0.5 })
    }
  }
  return trees
}

/** A wooded patch at a level, found by search rather than assumed. */
function wooded(level: number): PatchKey {
  const side = 2 ** level
  for (let face = 0; face < 6; face += 1) {
    for (let x = 1; x < side; x += Math.max(1, Math.floor(side / 7))) {
      for (let y = 1; y < side; y += Math.max(1, Math.floor(side / 7))) {
        const key = { face, level, x, y } as PatchKey
        if (treesOf(key).size > 40) return key
      }
    }
  }
  throw new Error(`no wooded patch at level ${String(level)}`)
}

describe('forestFor', () => {
  it('carries trees only between the coarsest wooded level and the tree level', () => {
    const key = wooded(TREE_LEVEL)
    const above = { ...key, level: TREE_COARSEST - 1, x: key.x >> 3, y: key.y >> 3 }
    const below = childrenOf(key)[0]
    expect(treesOf(above).size).toBe(0)
    if (below !== undefined) expect(treesOf(below).size).toBe(0)
  })

  it('makes the same decision about a tree in a patch and in its parent', () => {
    // What keeps a change of level from changing the picture: a tree the
    // parent shares stands at the same spot with the same chance in both.
    const parent = wooded(TREE_LEVEL - 1)
    const above = treesOf(parent)
    let shared = 0
    for (const child of childrenOf(parent)) {
      for (const [where, tree] of treesOf(child)) {
        if (!tree.shared) continue
        const same = above.get(where)
        if (same === undefined) continue
        expect(same.chance).toBeCloseTo(tree.chance, 6)
        shared += 1
      }
    }
    expect(shared).toBeGreaterThan(5)
  })
})

function trianglesOf(geometry: THREE.BufferGeometry): number {
  const index = geometry.getIndex()
  return index === null ? geometry.getAttribute('position').count / 3 : index.count / 3
}

describe('tree models', () => {
  const key = wooded(TREE_LEVEL)
  const meshes = forestFor(samplePatch(planet, key, 32), key.level, 32, material, material, tints)
  const mesh = meshes[0]
  if (mesh === undefined) throw new Error('wooded patch produced no trees')
  const near = mesh.geometry
  const position = near.getAttribute('position')
  const broadleaf = near.getAttribute('broadleaf')
  const normal = near.getAttribute('normal')
  const color = near.getAttribute('color')

  it('stays inside the near budget and the old silhouette, and keeps the simplified crown at 60', () => {
    expect(trianglesOf(near)).toBeLessThanOrEqual(360)
    expect(trianglesOf(near)).toBeGreaterThan(300)
    setTreeDetail(mesh, false)
    const far = mesh.geometry
    expect(trianglesOf(far)).toBe(60)
    const nearFine = near.getAttribute('treeFine')
    const farFine = far.getAttribute('treeFine')
    if (!(nearFine instanceof THREE.InterleavedBufferAttribute)) throw new Error('treeFine')
    if (!(farFine instanceof THREE.InterleavedBufferAttribute)) throw new Error('treeFine')
    expect(farFine.data).toBe(nearFine.data)
    setTreeDetail(mesh, true)
    expect(mesh.geometry).toBe(near)
    // Each kind inside its own old bounds: the canopy floor (TREE_TOP) is set by them.
    const bounds = [
      { shape: position, height: 1.05, reach: 0.36 },
      { shape: broadleaf, height: 0.98, reach: 0.43 },
    ]
    for (const { shape, height, reach } of bounds) {
      let maxY = 0
      let maxRadius = 0
      for (let k = 0; k < shape.count; k += 1) {
        expect(Number.isFinite(shape.getX(k) + shape.getY(k) + shape.getZ(k))).toBe(true)
        maxY = Math.max(maxY, shape.getY(k))
        maxRadius = Math.max(maxRadius, Math.hypot(shape.getX(k), shape.getZ(k)))
      }
      expect(maxY).toBeLessThanOrEqual(height)
      expect(maxY).toBeGreaterThan(height - 0.12)
      expect(maxRadius).toBeLessThanOrEqual(reach)
      expect(maxRadius).toBeGreaterThan(reach - 0.06)
    }
    expect(position.count).toBe(broadleaf.count)
    expect(normal.count).toBe(position.count)
    // The near and far models carry the same attributes, or the one not
    // drawn last reads whatever its missing attribute was left at.
    const names = Object.keys(near.attributes).sort()
    expect(Object.keys(far.attributes).sort()).toEqual(names)
    expect(names).toEqual([
      'broadleaf',
      'broadleafNormal',
      'color',
      'normal',
      'position',
      'treeBough',
      'treeCoarse',
      'treeFate',
      'treeFine',
      'treeLook',
      'treeMist',
      'treeWood',
    ])
  })

  it('splits bark from leaf, shades leaf in grey only, and tapers the trunk', () => {
    let bark = 0
    let leaf = 0
    let lowBark = 0
    let highBark = 0
    for (let k = 0; k < color.count; k += 1) {
      const green = color.getY(k)
      // The shader reads leaf as green at or over a half: well clear of it either way.
      expect(green < 0.3 || green >= 0.65).toBe(true)
      const y = position.getY(k)
      const radius = Math.hypot(position.getX(k), position.getZ(k))
      if (green < 0.5) {
        bark += 1
        if (y < 0.1) lowBark = Math.max(lowBark, radius)
        if (y > 0.6) highBark = Math.max(highBark, radius)
      } else {
        leaf += 1
        // A leaf's colour shades the tint and never shifts its hue.
        expect(color.getX(k)).toBe(green)
        expect(color.getZ(k)).toBe(green)
      }
    }
    expect(bark).toBeGreaterThan(0)
    expect(leaf).toBeGreaterThan(bark * 4)
    expect(lowBark).toBeGreaterThan(highBark * 2)
  })

  it('winds every mass outward, for both kinds', () => {
    // Each connected piece (trunk, crown, every bough) faces away from its
    // own middle over most of its area: a piece wound inside out shows
    // its back faces, which are culled, and is not drawn.
    const index = near.getIndex()
    if (index === null) throw new Error('near tree is indexed')
    const parent = Array.from({ length: position.count }, (_, k) => k)
    const root = (k: number): number => {
      let r = k
      while (parent[r] !== r) r = parent[r] ?? r
      return r
    }
    for (let t = 0; t < index.count; t += 3) {
      const a = root(index.getX(t))
      parent[root(index.getX(t + 1))] = a
      parent[root(index.getX(t + 2))] = a
    }
    const pieces = new Set(Array.from({ length: position.count }, (_, k) => root(k)))
    // A trunk, a crown and fifteen boughs.
    expect(pieces.size).toBe(17)
    for (const shape of [position, broadleaf]) {
      const middle = new Map<number, THREE.Vector3>()
      const count = new Map<number, number>()
      for (let k = 0; k < shape.count; k += 1) {
        const r = root(k)
        middle.set(
          r,
          (middle.get(r) ?? new THREE.Vector3()).add(
            new THREE.Vector3().fromBufferAttribute(shape, k),
          ),
        )
        count.set(r, (count.get(r) ?? 0) + 1)
      }
      for (const [r, sum] of middle) sum.divideScalar(count.get(r) ?? 1)
      const facing = new Map<number, { out: number; all: number }>()
      const [p, q, s] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
      for (let t = 0; t < index.count; t += 3) {
        p.fromBufferAttribute(shape, index.getX(t))
        q.fromBufferAttribute(shape, index.getX(t + 1))
        s.fromBufferAttribute(shape, index.getX(t + 2))
        const centre = new THREE.Vector3().add(p).add(q).add(s).divideScalar(3)
        const face = new THREE.Vector3()
          .subVectors(q, p)
          .cross(new THREE.Vector3().subVectors(s, p))
        const r = root(index.getX(t))
        const away = centre.sub(middle.get(r) ?? centre)
        const area = face.length()
        const seen = facing.get(r) ?? { out: 0, all: 0 }
        seen.all += area
        if (face.dot(away) > 0) seen.out += area
        facing.set(r, seen)
      }
      // The tapering trunk scores lowest (0.86: its root faces up, below its
      // middle); a piece wound inside out scores the rest, under 0.2.
      for (const { out, all } of facing.values()) expect(out / all).toBeGreaterThan(0.75)
    }
  })

  it('is no propeller: its boughs repeat under no turn about the trunk', () => {
    // The tip of each bough, by its number: turned by a half, a third, a
    // quarter, a fifth or a sixth, the boughs must not land on each other,
    // as four sprays a tier did.
    const bough = near.getAttribute('treeBough')
    const tips = new Map<number, THREE.Vector3>()
    for (let k = 0; k < position.count; k += 1) {
      const id = bough.getY(k)
      if (id < 0) continue
      const here = new THREE.Vector3().fromBufferAttribute(position, k)
      const far = tips.get(id)
      if (far === undefined || Math.hypot(here.x, here.z) > Math.hypot(far.x, far.z))
        tips.set(id, here)
    }
    expect(tips.size).toBe(15)
    const all = [...tips.values()]
    const azimuths = all.map((tip) => Math.atan2(tip.z, tip.x))
    const apart = (a: number, b: number): number =>
      Math.abs(((((a - b) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI)
    for (const n of [2, 3, 4, 5, 6]) {
      const turn = (Math.PI * 2) / n
      const missed = azimuths.map((a) => Math.min(...azimuths.map((b) => apart(a + turn, b))))
      // On average a turned bough lands at least 4 degrees from any other:
      // the golden turn here gives 8 or more, four sprays a tier gave 0.
      expect(missed.reduce((x, y) => x + y, 0) / missed.length).toBeGreaterThan((4 * Math.PI) / 180)
    }
    // And no two boughs are one length.
    const lengths = new Set(all.map((tip) => Math.hypot(tip.x, tip.z).toFixed(3)))
    expect(lengths.size).toBe(15)
  })

  it('keeps far crown variation and shading consistent with the near tree', () => {
    const bough = near.getAttribute('treeBough')
    const nearIds = new Set<number>()
    for (let k = 0; k < bough.count; k += 1) {
      expect(bough.getX(k)).toBeLessThanOrEqual(0.3 + 1e-6)
      if (bough.getY(k) >= 0) nearIds.add(bough.getY(k))
    }
    setTreeDetail(mesh, false)
    const farGeometry = mesh.geometry
    const far = farGeometry.getAttribute('treeBough')
    const farIds = new Set<number>()
    for (let k = 0; k < far.count; k += 1) {
      expect(far.getX(k)).toBeLessThanOrEqual(0.3 + 1e-6)
      if (far.getY(k) >= 0) farIds.add(far.getY(k))
    }
    expect(farIds.size).toBeGreaterThan(0)
    expect(farIds.size).toBeLessThan(nearIds.size)
    for (const id of farIds) expect(nearIds.has(id)).toBe(true)
    const leafShade = (geometry: THREE.BufferGeometry): number => {
      const colour = geometry.getAttribute('color')
      const shades = Array.from({ length: colour.count }, (_, k) => colour.getY(k)).filter(
        (g) => g >= 0.5,
      )
      expect(Math.min(...shades)).toBeGreaterThanOrEqual(0.65)
      expect(Math.min(...shades)).toBeLessThan(0.85)
      return shades.reduce((sum, g) => sum + g, 0) / shades.length
    }
    expect(Math.abs(leafShade(farGeometry) - leafShade(near))).toBeLessThan(0.08)
    for (const [name, height, reach] of [
      ['position', 1.05, 0.36],
      ['broadleaf', 0.98, 0.43],
    ] as const) {
      const shape = farGeometry.getAttribute(name)
      const normals = farGeometry.getAttribute(name === 'position' ? 'normal' : 'broadleafNormal')
      for (let k = 0; k < shape.count; k += 1) {
        expect(Number.isFinite(shape.getX(k) + shape.getY(k) + shape.getZ(k))).toBe(true)
        expect(shape.getY(k)).toBeLessThanOrEqual(height)
        expect(Math.hypot(shape.getX(k), shape.getZ(k))).toBeLessThanOrEqual(reach)
        expect(Math.hypot(normals.getX(k), normals.getY(k), normals.getZ(k))).toBeCloseTo(1, 3)
      }
    }
    setTreeDetail(mesh, true)
  })

  it('closes the simplified foliage so back-face culling cannot reveal hollow bough roots', () => {
    setTreeDetail(mesh, false)
    const geometry = mesh.geometry
    const index = geometry.getIndex()
    if (index === null) throw new Error('far tree is indexed')
    const edges = new Map<string, { a: number; b: number; count: number }>()
    for (let t = 0; t < index.count; t += 3) {
      const [ia, ib, ic] = [index.getX(t), index.getX(t + 1), index.getX(t + 2)] as const
      for (const [a, b] of [
        [ia, ib],
        [ib, ic],
        [ic, ia],
      ] as const) {
        const key = [Math.min(a, b), Math.max(a, b)].join(',')
        const found = edges.get(key)
        edges.set(key, { a, b, count: (found?.count ?? 0) + 1 })
      }
    }
    const colour = geometry.getAttribute('color')
    for (const { a, b, count } of edges.values()) {
      expect(count).toBeLessThanOrEqual(2)
      if (count === 1) {
        // Only the trunk ends may be open: they are buried in ground/crown.
        expect(colour.getY(a)).toBeLessThan(0.5)
        expect(colour.getY(b)).toBeLessThan(0.5)
      }
    }
    setTreeDetail(mesh, true)
  })

  it('winds the trunk outward', () => {
    const index = near.getIndex()
    if (index === null) throw new Error('near tree is indexed')
    let outward = 0
    let trunkFaces = 0
    for (let t = 0; t + 2 < index.count; t += 3) {
      const ia = index.getX(t)
      const ib = index.getX(t + 1)
      const ic = index.getX(t + 2)
      const green = color.getY(ia) + color.getY(ib) + color.getY(ic)
      const ay = position.getY(ia)
      const by = position.getY(ib)
      const cy = position.getY(ic)
      // Trunk bark below the first foliage shoulder. Sprays start at y 0.5.
      if (green > 1.5 || ay > 0.45 || by > 0.45 || cy > 0.45) continue
      const ax = position.getX(ia)
      const az = position.getZ(ia)
      const midX = (ax + position.getX(ib) + position.getX(ic)) / 3
      const midZ = (az + position.getZ(ib) + position.getZ(ic)) / 3
      const abx = position.getX(ib) - ax
      const aby = position.getY(ib) - ay
      const abz = position.getZ(ib) - az
      const acx = position.getX(ic) - ax
      const acy = position.getY(ic) - ay
      const acz = position.getZ(ic) - az
      const nx = aby * acz - abz * acy
      const ny = abz * acx - abx * acz
      const nz = abx * acy - aby * acx
      trunkFaces += 1
      // Horizontal component faces away from the axis. A flared root can lean.
      if (nx * midX + nz * midZ > 0 && Math.hypot(nx, ny, nz) > 1e-8) outward += 1
      expect(Number.isFinite(normal.getX(ia))).toBe(true)
      expect(Math.hypot(normal.getX(ia), normal.getY(ia), normal.getZ(ia))).toBeCloseTo(1, 3)
    }
    expect(trunkFaces).toBeGreaterThan(20)
    expect(outward).toBe(trunkFaces)
  })

  it('gives each patch its own attribute objects', () => {
    const other = forestFor(
      samplePatch(planet, key, 32),
      key.level,
      32,
      material,
      material,
      tints,
    )[0]
    if (other === undefined) throw new Error('second patch produced no trees')
    expect(other.geometry.getAttribute('position')).not.toBe(near.getAttribute('position'))
    expect(other.geometry.getIndex()).not.toBe(near.getIndex())
    const live = other.geometry.getAttribute('position')
    disposeTrees(mesh)
    expect(other.geometry.getAttribute('position')).toBe(live)
    expect(live.count).toBeGreaterThan(10)
  })
})
