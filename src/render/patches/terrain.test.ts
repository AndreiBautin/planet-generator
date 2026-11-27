import * as THREE from 'three'
import { expect, it, vi } from 'vitest'

import { createPlanet } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'

import type { Builder } from '../builder'
import { edgeOrder, samplePatch } from './patch-data'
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
        const flow = sheet.geometry.getAttribute('current')
        const kind = sheet.geometry.getAttribute('inland')
        expect(flow.itemSize).toBe(4)
        expect(kind.itemSize).toBe(2)
        for (let vertex = 0; vertex < flow.count; vertex += 1) {
          expect(flow.getX(vertex)).toBe(patch.current[vertex * 3])
          expect(flow.getY(vertex)).toBe(patch.current[vertex * 3 + 1])
          expect(flow.getZ(vertex)).toBe(patch.current[vertex * 3 + 2])
          expect(flow.getW(vertex)).toBeGreaterThanOrEqual(0)
          expect(Number.isFinite(flow.getW(vertex))).toBe(true)
          expect(kind.getX(vertex)).toBe(patch.sea?.inland[vertex])
          expect(kind.getY(vertex)).toBeGreaterThanOrEqual(0)
          expect(Number.isFinite(kind.getY(vertex))).toBe(true)
        }
        const travel = sheet.geometry.getAttribute('travel')
        // The filter must cover phase changes along an actual mesh edge,
        // including the parent's coordinates, regardless of velocity units.
        for (let row = 0; row < 17; row += 1) {
          for (let column = 0; column < 17; column += 1) {
            const vertex = row * 17 + column
            for (const next of [
              column < 16 ? vertex + 1 : vertex,
              row < 16 ? vertex + 17 : vertex,
            ]) {
              const fineStep = Math.hypot(
                travel.getX(next) - travel.getX(vertex),
                travel.getZ(next) - travel.getZ(vertex),
              )
              const parentStep = Math.hypot(
                travel.getY(next) - travel.getY(vertex),
                travel.getW(next) - travel.getW(vertex),
              )
              expect(flow.getW(vertex)).toBeGreaterThanOrEqual(fineStep * (1 - 1e-6))
              expect(kind.getY(vertex)).toBeGreaterThanOrEqual(parentStep * (1 - 1e-6))
            }
          }
        }
        let skirt = 17 * 17
        for (const edge of edgeOrder(16)) {
          for (const from of edge) {
            expect(flow.getW(skirt)).toBe(flow.getW(from))
            expect(kind.getY(skirt)).toBe(kind.getY(from))
            skirt += 1
          }
        }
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
