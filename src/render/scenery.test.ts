import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import { flockIn } from '@/generation/birds'
import { schoolIn } from '@/generation/fish'
import { herdIn } from '@/generation/herds'
import { createPlanet, DEFAULT_DIALS } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'
import { settlementsOf, townCoverOf } from '@/generation/settlements'
import { bakeMap } from '@/generation/world-map'

import { Deserts } from './deserts'
import { patchAt } from './patches/cube'
import { samplePatch } from './patches/patch-data'
import { SCENERY } from './scenery'
import { composeWildlife } from './wildlife'
import { answer } from './work'

const seed = parseSeed('83tzj46')
if (seed === undefined) throw new Error('test seed must parse')
const planet = createPlanet(seed)

describe('the natural world, with nothing built', () => {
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

describe('the natural world, with nothing roaming', () => {
  it('is composed with no wildlife, as it is with nothing built', () => {
    expect(SCENERY).toEqual({ built: false, wildlife: false })
  })

  it('makes no herd, flock or school, and puts nothing in the scene to warm', () => {
    const scene = new THREE.Scene()
    const wildlife = composeWildlife(SCENERY, scene)
    expect(wildlife.birds).toBeUndefined()
    expect(wildlife.herds).toBeUndefined()
    expect(wildlife.fish).toBeUndefined()
    // warmPrograms (warm.ts) compiles what is in the scene: here, nothing.
    expect(scene.children).toHaveLength(0)
  })

  it('would make all three, and add them, were wildlife composed', () => {
    const scene = new THREE.Scene()
    const wildlife = composeWildlife({ ...SCENERY, wildlife: true }, scene)
    expect(scene.children).toEqual([
      wildlife.birds?.object,
      wildlife.herds?.object,
      wildlife.fish?.object,
    ])
    expect(scene.children).toHaveLength(3)
  })

  it('still places the animals in generation: the planet is the same planet', () => {
    const cells = Array.from({ length: 400 }, (_, k) => k * 241)
    expect(cells.some((c) => herdIn(planet, c) !== undefined)).toBe(true)
    expect(cells.some((c) => flockIn(planet, c) !== undefined)).toBe(true)
    expect(cells.some((c) => schoolIn(planet, c) !== undefined)).toBe(true)
  })
})
