import * as THREE from 'three'
import { expect, it, vi } from 'vitest'

import { createPlanet } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'

import type { Builder } from '../builder'
import { samplePatch } from './patch-data'
import { Terrain } from './terrain'

it('shares the live shoreline stitch across land, water and their quarter meshes', async () => {
  const seed = parseSeed('83tzj46')
  if (seed === undefined) throw new Error('test seed must parse')
  const planet = createPlanet(seed)
  const patch = samplePatch(planet, { face: 0, level: 6, x: 60, y: 29 }, 16)
  const unused = vi.fn(() => {
    throw new Error('unexpected worker job')
  })
  const builder: Builder = {
    patch: () => Promise.resolve(patch),
    clouds: unused,
    map: unused,
    falls: unused,
    hydrology: unused,
    sights: unused,
    lights: unused,
  }
  const ground = new THREE.MeshBasicMaterial()
  const water = new THREE.MeshBasicMaterial()
  const terrain = new Terrain(
    planet,
    builder,
    {
      segments: 16,
      threshold: 0.1,
      maxLevel: 6,
      peak: 0.2,
      trees: undefined,
      inFlight: 6,
      cached: 12,
    },
    { ground, water, groundDepth: new THREE.MeshDepthMaterial() },
  )
  await Promise.resolve()
  try {
    let checked = 0
    for (const node of terrain.group.children) {
      const meshes = node.children.filter(
        (child): child is THREE.Mesh => child instanceof THREE.Mesh,
      )
      const land = meshes.find((mesh) => mesh.material === ground)
      if (land === undefined) continue
      const stitch = land.geometry.getAttribute('stitch')
      expect(stitch).toBeDefined()
      const sheets = meshes.filter((mesh) => mesh.material === water)
      expect(sheets).toHaveLength(5)
      for (const sheet of sheets) {
        expect(sheet.geometry.getAttribute('stitch')).toBe(stitch)
        expect(sheet.geometry.getAttribute('travel').itemSize).toBe(4)
        expect(Object.keys(sheet.geometry.attributes).length).toBeLessThanOrEqual(14)
        expect(sheet.geometry.getAttribute('rapids').itemSize).toBe(4)
        // An edge easing written by Terrain is immediately visible to both.
        stitch.setX(0, 0.75)
        expect(sheet.geometry.getAttribute('stitch').getX(0)).toBe(0.75)
        checked += 1
      }
    }
    expect(checked).toBe(30)
  } finally {
    terrain.dispose()
  }
})
