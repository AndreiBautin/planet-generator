import * as THREE from 'three'
import { expect, it } from 'vitest'

import { SurvivalFeedback } from './survival-feedback'

it('keeps feedback allocations bounded and releases every referenced GPU resource', () => {
  const feedback = new SurvivalFeedback()
  const holder = new THREE.Group()
  holder.add(feedback.root)
  const geometry = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  let objects = 0
  feedback.root.traverse((o) => {
    objects += 1
    if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) {
      geometry.add(o.geometry as THREE.BufferGeometry)
      const held = o.material as THREE.Material | THREE.Material[]
      for (const material of Array.isArray(held) ? held : [held]) materials.add(material)
    }
  })
  expect(objects).toBeLessThan(45)
  for (let k = 0; k < 300; k += 1) {
    feedback.build('wall', [1, 0, 3], k, k % 2 === 0)
    feedback.update(
      [0, 1.6, 0],
      [0, 0, 1],
      k % 2 === 0 ? 'axe' : 'fire',
      [0, 1, 3],
      1 / 60,
      k / 60,
      4,
      false,
    )
  }
  let after = 0
  feedback.root.traverse(() => {
    after += 1
  })
  expect(after).toBe(objects)
  let freedGeometry = 0
  let freedMaterial = 0
  for (const g of geometry)
    g.addEventListener('dispose', () => {
      freedGeometry += 1
    })
  for (const m of materials)
    m.addEventListener('dispose', () => {
      freedMaterial += 1
    })
  feedback.dispose()
  expect(freedGeometry).toBe(geometry.size)
  expect(freedMaterial).toBe(materials.size)
  expect(holder.children).toHaveLength(0)
})
