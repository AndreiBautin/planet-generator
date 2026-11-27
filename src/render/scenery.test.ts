import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { createPlanet, DEFAULT_DIALS } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'
import { settlementsOf, townCoverOf } from '@/generation/settlements'
import { bakeMap } from '@/generation/world-map'

import { Deserts } from './deserts'
import { patchAt } from './patches/cube'
import { samplePatch } from './patches/patch-data'
import { SCENERY } from './scenery'
import { answer } from './work'

const seed = parseSeed('83tzj46')
if (seed === undefined) throw new Error('test seed must parse')
const planet = createPlanet(seed)

describe('the natural world, with nothing built', () => {
  it('draws no built world', () => {
    expect(SCENERY.built).toBe(false)
  })

  it('leaves the towns off the map, and the map otherwise as it was', () => {
    const legacy = bakeMap(planet, 64)
    // The generation still places towns: the planet is the same planet.
    expect(legacy.towns.length).toBeGreaterThan(0)
    const result = answer({ id: 1, kind: 'map', seed, dials: DEFAULT_DIALS, width: 64 })
    if (result.kind !== 'map') throw new Error('wrong kind')
    expect(result.map.towns).toHaveLength(0)
    expect(result.map.pixels).toEqual(legacy.pixels)
  })

  it('clears no wood and lays no fields where a town would stand', () => {
    const cover = townCoverOf(planet)
    if (cover === undefined) throw new Error('the test world has towns')
    let covered = 0
    let wooded = 0
    for (const town of settlementsOf(planet).towns.slice(0, 24)) {
      const patch = samplePatch(planet, patchAt(town.at, 6), 16)
      // Not a field anywhere.
      expect(patch.farm.every((f) => f === 0)).toBe(true)
      for (let v = 0; v < patch.farm.length; v += 1) {
        const at: [number, number, number] = [
          patch.positions[v * 3] ?? 0,
          patch.positions[v * 3 + 1] ?? 0,
          patch.positions[v * 3 + 2] ?? 1,
        ]
        const length = Math.hypot(...at) || 1
        const here = cover([at[0] / length, at[1] / length, at[2] / length])
        // Where a house stands, the canopy was cleared to under a twentieth.
        if (here.house < 0.95) continue
        covered += 1
        // The wood runs on over the town's site, where it once stopped.
        if ((patch.pattern[v * 4] ?? 0) > 0.05) wooded += 1
      }
    }
    expect(covered).toBeGreaterThan(5)
    expect(wooded).toBeGreaterThan(0)
  })

  it('keeps the oases and palms, and makes no caravan of riders', () => {
    const deserts = new Deserts()
    const instanced = deserts.group.children.filter((c) => c instanceof THREE.InstancedMesh)
    // The pools and the palms; no camels.
    expect(instanced).toHaveLength(2)
  })
})
