import * as THREE from 'three'
import { describe, expect, it } from 'vitest'

import type { Vec3 } from '@/generation/cube'
import { oasisIn } from '@/generation/oases'
import { createPlanet } from '@/generation/planet'
import { parseSeed } from '@/generation/seed'

import { Deserts, oasisFits, oasisGround } from './deserts'
import { groundRadiusAt } from './patches/patch-data'

const seed = parseSeed('aaangxg')
if (seed === undefined) throw new Error('test seed must parse')
const world = createPlanet(seed)
/** Native acceptance found this one's bank standing up a cliff face, near -38.175, 126.972. */
const CLIFF = 116
/** Flat ground near 16.530, 83.402: one to look at. */
const FLAT = 11190

const oasis = (cell: number) => {
  const found = oasisIn(world, cell)
  if (found === undefined) throw new Error(`cell ${String(cell)} has an oasis`)
  return found
}

/** Draw the deserts as seen from a glide over `at`, and where each live pool and palm stands. */
function drawnOver(at: Vec3): { pools: THREE.Vector3[]; palms: THREE.Vector3[] } {
  const deserts = new Deserts()
  deserts.setWorld(world)
  const lift = groundRadiusAt(world, at) + 0.004
  deserts.update(
    [at[0] * lift, at[1] * lift, at[2] * lift],
    new THREE.Matrix4(),
    new THREE.Vector3(...at),
    0,
  )
  const meshes = deserts.group.children.filter(
    (c): c is THREE.InstancedMesh => c instanceof THREE.InstancedMesh,
  )
  const palms = meshes.find((m) => m.geometry.hasAttribute('color'))
  const pools = meshes.find((m) => m !== palms)
  if (palms === undefined || pools === undefined) throw new Error('pools and palms')
  const where = (mesh: THREE.InstancedMesh): THREE.Vector3[] => {
    const out: THREE.Vector3[] = []
    const matrix = new THREE.Matrix4()
    for (let k = 0; k < mesh.count; k += 1) {
      mesh.getMatrixAt(k, matrix)
      if (matrix.elements[0] === 0 && matrix.elements[5] === 0) continue
      out.push(new THREE.Vector3().setFromMatrixPosition(matrix))
    }
    return out
  }
  return { pools: where(pools), palms: where(palms) }
}

describe('oases only on ground a pool can lie on', () => {
  it('measures the cliff oasis as a cliff, and leaves it in the generation', () => {
    const ground = oasisGround(world, oasis(CLIFF))
    expect(ground.pool).toBeGreaterThan(1)
    expect(ground.bank).toBeGreaterThan(0.6)
    expect(oasisFits(world, oasis(CLIFF))).toBe(false)
  })

  it('draws nothing of it from a glide over it', () => {
    const at = new THREE.Vector3(...oasis(CLIFF).at)
    const { pools, palms } = drawnOver(oasis(CLIFF).at)
    // Others nearby may be drawn; none within its bank.
    const reach = oasis(CLIFF).pool * 2.4 + 0.0002
    for (const p of [...pools, ...palms])
      expect(p.clone().normalize().angleTo(at)).toBeGreaterThan(reach)
  })

  it('draws a flat one: its pool at its middle and every palm on the ground', () => {
    const flat = oasis(FLAT)
    expect(oasisFits(world, flat)).toBe(true)
    const at = new THREE.Vector3(...flat.at)
    const { pools, palms } = drawnOver(flat.at)
    const pool = pools.find((p) => p.clone().normalize().angleTo(at) < 1e-6)
    if (pool === undefined) throw new Error('the flat oasis is drawn')
    expect(pool.length() - groundRadiusAt(world, flat.at)).toBeCloseTo(0.00005, 6)
    const own = palms.filter((p) => p.clone().normalize().angleTo(at) < flat.pool * 2.4)
    expect(own.length).toBe(Math.min(16, flat.palms))
    for (const palm of own) {
      const ground = groundRadiusAt(world, palm.toArray())
      // Its foot a hair into the sand: not floating, not buried.
      expect(ground - palm.length()).toBeGreaterThan(0)
      expect(ground - palm.length()).toBeLessThan(0.0001)
    }
  })

  it('keeps some of a rugged world’s oases, and only gentle ones', () => {
    let found = 0
    let kept = 0
    for (let cell = 0; cell < 6 * 128 * 128; cell += 97) {
      const o = oasisIn(world, cell)
      if (o === undefined) continue
      found += 1
      if (!oasisFits(world, o)) continue
      kept += 1
      const ground = oasisGround(world, o)
      expect(ground.pool).toBeLessThanOrEqual(0.2)
      expect(ground.bank).toBeLessThanOrEqual(0.3)
    }
    expect(found).toBeGreaterThan(30)
    expect(kept).toBeGreaterThan(0)
    expect(kept).toBeLessThan(found)
  })
})
