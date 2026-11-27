import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { Deserts } from './deserts'
import { oasisPalmGeometry, PALM_TRIANGLE_BUDGET } from './palm-model'

function trianglesOf(geometry: THREE.BufferGeometry): Vec[] {
  const position = geometry.getAttribute('position')
  const out: Vec[] = []
  for (let k = 0; k < position.count; k += 3) {
    out.push([
      [position.getX(k), position.getY(k), position.getZ(k)],
      [position.getX(k + 1), position.getY(k + 1), position.getZ(k + 1)],
      [position.getX(k + 2), position.getY(k + 2), position.getZ(k + 2)],
    ])
  }
  return out
}

type Vec = [[number, number, number], [number, number, number], [number, number, number]]

function isGeometry(value: unknown): value is THREE.BufferGeometry {
  return value instanceof THREE.BufferGeometry
}

function isAttribute(value: unknown): value is THREE.BufferAttribute {
  return value instanceof THREE.BufferAttribute
}

/**
 * `instanceof InstancedMesh` widens its geometry parameter to `any`.
 * A type predicate puts it back on `BufferGeometry`.
 */
function placedAttribute(child: THREE.Object3D | undefined, name: string): THREE.BufferAttribute {
  if (child === undefined || !('geometry' in child) || !isGeometry(child.geometry)) {
    throw new Error('placed mesh missing')
  }
  const attribute = child.geometry.getAttribute(name)
  if (!isAttribute(attribute)) throw new Error(name)
  return attribute
}

function area(tri: Vec): number {
  const [a, b, c] = tri
  const abx = b[0] - a[0]
  const aby = b[1] - a[1]
  const abz = b[2] - a[2]
  const acx = c[0] - a[0]
  const acy = c[1] - a[1]
  const acz = c[2] - a[2]
  return 0.5 * Math.hypot(aby * acz - abz * acy, abz * acx - abx * acz, abx * acy - aby * acx)
}

describe('oasisPalmGeometry', () => {
  const geometry = oasisPalmGeometry()
  const position = geometry.getAttribute('position')
  const color = geometry.getAttribute('color')
  const normal = geometry.getAttribute('normal')

  it('stays a bounded mesh the oasis instancing can share', () => {
    const triangles = position.count / 3
    expect(triangles).toBeGreaterThan(80)
    expect(triangles).toBeLessThanOrEqual(PALM_TRIANGLE_BUDGET)
    expect(color.count).toBe(position.count)
    expect(normal.count).toBe(position.count)
    let smallest = Number.POSITIVE_INFINITY
    for (const tri of trianglesOf(geometry)) {
      smallest = Math.min(smallest, area(tri))
      for (const [x, y, z] of tri) {
        expect(Number.isFinite(x + y + z)).toBe(true)
      }
    }
    expect(smallest).toBeGreaterThan(1e-8)
  })

  it('plants its foot at the origin and keeps a unit crown', () => {
    let minY = Number.POSITIVE_INFINITY
    let maxY = Number.NEGATIVE_INFINITY
    let onFoot = 0
    for (let k = 0; k < position.count; k += 1) {
      const y = position.getY(k)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      if (y === 0) onFoot += 1
    }
    expect(minY).toBe(0)
    expect(onFoot).toBeGreaterThanOrEqual(6)
    expect(maxY).toBeGreaterThan(0.85)
    expect(maxY).toBeLessThan(1.15)
  })

  it('tapers a curved trunk and scars it with rings', () => {
    const bins = new Map<number, { x: number; radial: number; n: number }>()
    for (let k = 0; k < position.count; k += 1) {
      const r = color.getX(k)
      const g = color.getY(k)
      const b = color.getZ(k)
      if (!(r > 0.25 && g < 0.38 && b < 0.28)) continue
      const y = position.getY(k)
      const t = y / 0.8
      const axisX = 0.12 * t * t
      const axisZ = 0.035 * t * t * (1 - t)
      const key = Math.round(y * 40) / 40
      const bin = bins.get(key) ?? { x: 0, radial: 0, n: 0 }
      bin.x += position.getX(k)
      bin.radial += Math.hypot(position.getX(k) - axisX, position.getZ(k) - axisZ)
      bin.n += 1
      bins.set(key, bin)
    }
    const rows = [...bins.entries()].filter(([, bin]) => bin.n >= 6).sort((a, b) => a[0] - b[0])
    expect(rows.length).toBeGreaterThan(4)
    const first = rows[0]?.[1]
    const last = rows[rows.length - 1]?.[1]
    if (first === undefined || last === undefined) throw new Error('trunk bins')
    expect(last.x / last.n).toBeGreaterThan(first.x / first.n + 0.05)
    expect(first.radial / first.n).toBeGreaterThan(last.radial / last.n + 0.01)
    const radii = rows.map(([, bin]) => bin.radial / bin.n)
    let peaks = 0
    for (let k = 1; k < radii.length - 1; k += 1) {
      const here = radii[k] ?? 0
      if (here > (radii[k - 1] ?? 0) + 0.004 && here > (radii[k + 1] ?? 0) + 0.004) peaks += 1
    }
    expect(peaks).toBeGreaterThanOrEqual(2)
  })

  it('arches layered fronds whose leaflet tips are not one diamond', () => {
    let green = 0
    let high = Number.NEGATIVE_INFINITY
    let low = Number.POSITIVE_INFINITY
    let far = 0
    const reaches: number[] = []
    for (let k = 0; k < position.count; k += 1) {
      if (color.getY(k) < 0.35) continue
      green += 1
      const y = position.getY(k)
      high = Math.max(high, y)
      low = Math.min(low, y)
      const reach = Math.hypot(position.getX(k), position.getZ(k))
      far = Math.max(far, reach)
      if (reach > 0.2) reaches.push(reach)
    }
    expect(green).toBeGreaterThan(80)
    // The inner layer rises above the trunk; the outer tips droop below it.
    expect(high).toBeGreaterThan(0.9)
    expect(low).toBeLessThan(0.75)
    expect(far).toBeGreaterThan(0.3)
    expect(far).toBeLessThan(0.6)
    reaches.sort((a, b) => a - b)
    // Long and short leaflet tips, not a single outline radius.
    const span = (reaches[reaches.length - 1] ?? 0) - (reaches[0] ?? 0)
    expect(span).toBeGreaterThan(0.08)
  })

  it('faces the trunk outward', () => {
    let outward = 0
    let bark = 0
    const tris = trianglesOf(geometry)
    tris.forEach((tri, index) => {
      const red = color.getX(index * 3)
      const blue = color.getZ(index * 3)
      if (!(red > 0.25 && blue < 0.25)) return
      bark += 1
      const [a, b, c] = tri
      const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
      const nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      const midY = (a[1] + b[1] + c[1]) / 3
      const t = midY / 0.8
      const axisX = 0.12 * t * t
      const axisZ = 0.035 * t * t * (1 - t)
      const radialX = (a[0] + b[0] + c[0]) / 3 - axisX
      const radialZ = (a[2] + b[2] + c[2]) / 3 - axisZ
      if (nx * radialX + nz * radialZ > 0) outward += 1
    })
    expect(bark).toBeGreaterThan(20)
    expect(outward / bark).toBeGreaterThan(0.9)
  })

  it('is the mesh the oasis palms instance', () => {
    const deserts = new Deserts()
    const found = deserts.group.children.find(
      (child) => child instanceof THREE.InstancedMesh && child.count === 16 * 16,
    )
    const live = placedAttribute(found, 'position')
    const tint = placedAttribute(found, 'color')
    expect(live.count).toBe(position.count)
    expect(tint.count).toBe(color.count)
    expect(live.getY(0)).toBe(position.getY(0))
    expect(live.getX(live.count - 1)).toBeCloseTo(position.getX(position.count - 1), 5)
  })
})
