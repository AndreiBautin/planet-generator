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

  it('stays inside the near budget and the old silhouette, and keeps the far lathe at 60', () => {
    expect(trianglesOf(near)).toBeLessThanOrEqual(360)
    expect(trianglesOf(near)).toBeGreaterThan(200)
    setTreeDetail(mesh, false)
    expect(trianglesOf(mesh.geometry)).toBe(60)
    const nearFine = near.getAttribute('treeFine')
    const farFine = mesh.geometry.getAttribute('treeFine')
    if (!(nearFine instanceof THREE.InterleavedBufferAttribute)) throw new Error('treeFine')
    if (!(farFine instanceof THREE.InterleavedBufferAttribute)) throw new Error('treeFine')
    expect(farFine.data).toBe(nearFine.data)
    setTreeDetail(mesh, true)
    expect(mesh.geometry).toBe(near)
    let maxY = 0
    let maxRadius = 0
    for (const attribute of [position, broadleaf]) {
      for (let k = 0; k < attribute.count; k += 1) {
        expect(Number.isFinite(attribute.getX(k) + attribute.getY(k) + attribute.getZ(k))).toBe(
          true,
        )
        maxY = Math.max(maxY, attribute.getY(k))
        maxRadius = Math.max(maxRadius, Math.hypot(attribute.getX(k), attribute.getZ(k)))
      }
    }
    expect(maxY).toBeLessThanOrEqual(1.05)
    expect(maxY).toBeGreaterThan(0.9)
    expect(maxRadius).toBeLessThanOrEqual(0.45)
    expect(maxRadius).toBeGreaterThan(0.3)
    expect(position.count).toBe(broadleaf.count)
    expect(normal.count).toBe(position.count)
    const names = Object.keys(near.attributes).sort()
    expect(names).toEqual([
      'broadleaf',
      'broadleafNormal',
      'color',
      'normal',
      'position',
      'treeCoarse',
      'treeFate',
      'treeFine',
      'treeLook',
      'treeMist',
      'treeWood',
    ])
  })

  it('splits bark from leaf, tapers the trunk, and leaves sky between foliage masses', () => {
    let bark = 0
    let leaf = 0
    let lowBark = 0
    let highBark = 0
    const bins = new Array<number>(12).fill(0)
    for (let k = 0; k < color.count; k += 1) {
      const green = color.getY(k)
      expect(green < 0.3 || green > 0.9).toBe(true)
      const y = position.getY(k)
      const radius = Math.hypot(position.getX(k), position.getZ(k))
      if (green < 0.5) {
        bark += 1
        if (y < 0.1) lowBark = Math.max(lowBark, radius)
        if (y > 0.9) highBark = Math.max(highBark, radius)
      } else {
        leaf += 1
        if (radius > 0.18 && y > 0.32 && y < 0.58) {
          const bin =
            Math.floor(
              ((Math.atan2(position.getZ(k), position.getX(k)) + Math.PI) / (Math.PI * 2)) *
                bins.length,
            ) % bins.length
          bins[bin] = (bins[bin] ?? 0) + 1
        }
      }
    }
    expect(bark).toBeGreaterThan(0)
    expect(leaf).toBeGreaterThan(bark)
    expect(lowBark).toBeGreaterThan(highBark * 2)
    // Four masses around the lower crown do not fill every sector.
    expect(bins.filter((count) => count === 0).length).toBeGreaterThan(1)
    // A mass is a cluster of vertices, not a single twig sample.
    expect(Math.max(...bins)).toBeGreaterThan(3)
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
