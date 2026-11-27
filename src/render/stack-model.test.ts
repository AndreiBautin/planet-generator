import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { CoastRocks } from './rocks'
import { coastalStackGeometry, STACK_TRIANGLE_BUDGET } from './stack-model'

function area(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): number {
  const abx = bx - ax
  const aby = by - ay
  const abz = bz - az
  const acx = cx - ax
  const acy = cy - ay
  const acz = cz - az
  const cross = [aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx]
  return 0.5 * Math.hypot(...cross)
}

function isGeometry(value: unknown): value is THREE.BufferGeometry {
  return value instanceof THREE.BufferGeometry
}

function isAttribute(value: unknown): value is THREE.BufferAttribute {
  return value instanceof THREE.BufferAttribute
}

describe('coastalStackGeometry', () => {
  const geometry = coastalStackGeometry()
  const position = geometry.getAttribute('position')

  it('stays within the stack budget and has no empty faces', () => {
    expect(position.count / 3).toBeGreaterThan(40)
    expect(position.count / 3).toBeLessThanOrEqual(STACK_TRIANGLE_BUDGET)
    expect(geometry.getAttribute('normal').count).toBe(position.count)
    let smallest = Number.POSITIVE_INFINITY
    for (let k = 0; k < position.count; k += 3) {
      for (let v = 0; v < 3; v += 1) {
        const x = position.getX(k + v)
        const y = position.getY(k + v)
        const z = position.getZ(k + v)
        expect(Number.isFinite(x + y + z)).toBe(true)
      }
      smallest = Math.min(
        smallest,
        area(
          position.getX(k),
          position.getY(k),
          position.getZ(k),
          position.getX(k + 1),
          position.getY(k + 1),
          position.getZ(k + 1),
          position.getX(k + 2),
          position.getY(k + 2),
          position.getZ(k + 2),
        ),
      )
    }
    expect(smallest).toBeGreaterThan(1e-8)
  })

  it('stands from a broad foot to a broken top about one unit tall', () => {
    let minY = Number.POSITIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    let foot = 0
    let base = 0
    let baseN = 0
    let crown = 0
    let crownN = 0
    let topLow = Number.POSITIVE_INFINITY
    for (let k = 0; k < position.count; k += 1) {
      const y = position.getY(k)
      const radial = Math.hypot(position.getX(k), position.getZ(k))
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      if (y === 0) {
        foot += 1
        base += radial
        baseN += 1
      }
      if (y > 0.86) {
        crown += radial
        crownN += 1
        topLow = Math.min(topLow, y)
      }
    }
    expect(minY).toBe(0)
    expect(foot).toBeGreaterThanOrEqual(7)
    expect(maxY).toBeLessThanOrEqual(1)
    expect(maxY).toBeGreaterThan(0.95)
    expect(baseN).toBeGreaterThan(0)
    expect(crownN).toBeGreaterThan(0)
    expect(base / baseN).toBeGreaterThan(crown / crownN + 0.25)
    // The fallen side of the crown is lower than the rim that is left.
    expect(maxY - topLow).toBeGreaterThan(0.08)
  })

  it('carries shelves between beds and is not a turned column', () => {
    let shelves = 0
    for (let k = 0; k < position.count; k += 3) {
      const y0 = position.getY(k)
      const y1 = position.getY(k + 1)
      const y2 = position.getY(k + 2)
      if (Math.max(y0, y1, y2) - Math.min(y0, y1, y2) > 0.02) continue
      if (y0 < 0.15 || y0 > 0.9) continue
      const r0 = Math.hypot(position.getX(k), position.getZ(k))
      const r1 = Math.hypot(position.getX(k + 1), position.getZ(k + 1))
      const r2 = Math.hypot(position.getX(k + 2), position.getZ(k + 2))
      if (Math.max(r0, r1, r2) - Math.min(r0, r1, r2) > 0.08) shelves += 1
    }
    expect(shelves).toBeGreaterThan(10)

    const support = (turn: number): number => {
      let far = 0
      for (let k = 0; k < position.count; k += 1) {
        const x = position.getX(k) * Math.cos(turn) - position.getZ(k) * Math.sin(turn)
        far = Math.max(far, x)
      }
      return far
    }
    expect(Math.abs(support(0) - support(1.3))).toBeGreaterThan(0.05)
    let maxRadial = 0
    for (let k = 0; k < position.count; k += 1) {
      maxRadial = Math.max(maxRadial, Math.hypot(position.getX(k), position.getZ(k)))
    }
    // Still the unit-wide stone the arch lintel scale was written for.
    expect(maxRadial).toBeGreaterThan(0.7)
    expect(maxRadial).toBeLessThan(1.25)
  })

  it('faces outward, since the rock material draws front faces only', () => {
    // Signed volume from the winding alone: positive when every face turns out.
    let volume = 0
    let walls = 0
    let outward = 0
    const normal = geometry.getAttribute('normal')
    for (let k = 0; k < position.count; k += 3) {
      const a = new THREE.Vector3().fromBufferAttribute(position, k)
      const b = new THREE.Vector3().fromBufferAttribute(position, k + 1)
      const c = new THREE.Vector3().fromBufferAttribute(position, k + 2)
      volume += a.dot(new THREE.Vector3().crossVectors(b, c)) / 6
      const n = new THREE.Vector3().fromBufferAttribute(normal, k)
      if (Math.abs(n.y) > 0.5) continue
      walls += 1
      const centre = a.add(b).add(c).divideScalar(3)
      if (n.x * centre.x + n.z * centre.z > 0) outward += 1
    }
    expect(volume).toBeGreaterThan(0.3)
    // Closed below as above: a face turned down at the foot, for the arch's underside.
    let under = 0
    for (let k = 0; k < position.count; k += 3) {
      const n = new THREE.Vector3().fromBufferAttribute(normal, k)
      if (position.getY(k) === 0 && position.getY(k + 1) === 0 && position.getY(k + 2) === 0)
        if (n.y < -0.99) under += 1
    }
    expect(under).toBe(7)
    expect(walls).toBeGreaterThan(40)
    expect(outward / walls).toBeGreaterThan(0.95)
    // And the stacks really are drawn one-sided.
    const stacks = new CoastRocks().group.children.find((child) => child.name === 'sea stacks')
    if (!(stacks instanceof THREE.InstancedMesh)) throw new Error('stacks missing')
    const material: unknown = stacks.material
    if (!(material instanceof THREE.Material)) throw new Error('one material')
    expect(material.side).toBe(THREE.FrontSide)
  })

  it('is the mesh the sea stacks instance', () => {
    const rocks = new CoastRocks()
    const stacks = rocks.group.children.find((child) => child.name === 'sea stacks')
    if (stacks === undefined || !('geometry' in stacks) || !isGeometry(stacks.geometry)) {
      throw new Error('stacks missing')
    }
    const found = stacks.geometry.getAttribute('position')
    if (!isAttribute(found)) throw new Error('stack positions')
    if (!(stacks instanceof THREE.InstancedMesh)) throw new Error('stacks missing')
    expect(stacks.count).toBe(24 * 7)
    expect(found.count).toBe(position.count)
    expect(found.getY(0)).toBe(0)
    expect(found.getX(4)).toBeCloseTo(position.getX(4), 5)
  })
})
