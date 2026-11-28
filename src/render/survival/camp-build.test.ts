import { describe, expect, it } from 'vitest'
import * as THREE from 'three'

import { PIECE_SPECS, type PieceKind } from '@/game/items'
import { CREATURES, type Prop } from '@/game/layout'
import type { CreatureKind } from '@/game/world'

import {
  buildCreature,
  buildPiece,
  buildProp,
  disposeCampGeometries,
  makeCampGeometries,
  type CampMaterials,
} from './camp-build'

const material = (): THREE.Material => new THREE.MeshBasicMaterial()

function materials(): CampMaterials {
  const one = material()
  return {
    wood: one,
    plank: one,
    end: one,
    thatch: one,
    stone: one,
    mortar: one,
    cloth: one,
    leaf: one,
    stem: one,
    berry: one,
    bag: one,
    meat: one,
    ice: one,
    flame: one,
    flameHot: one,
    ember: one,
    skitter: one,
    grazer: one,
    stalker: one,
    eye: one,
    charred: one,
  }
}

const KINDS: readonly PieceKind[] = [
  'floor',
  'wall',
  'roof',
  'stone-wall',
  'campfire',
  'bed',
  'ice',
]

describe('camp meshes stay inside the collision sizes', () => {
  const mats = materials()
  const geometries = makeCampGeometries()

  it.each(KINDS)('%s fits its piece box and sits on the ground', (kind) => {
    const group = buildPiece(kind, mats, geometries, kind === 'wall', 1)
    group.updateMatrixWorld(true)
    const box = new THREE.Box3().setFromObject(group)
    const [w, h, d] = PIECE_SPECS[kind].size
    expect(box.min.y).toBeGreaterThanOrEqual(-0.02)
    expect(box.max.y).toBeLessThanOrEqual(h + 0.02)
    expect(box.min.x).toBeGreaterThanOrEqual(-w / 2 - 0.02)
    expect(box.max.x).toBeLessThanOrEqual(w / 2 + 0.02)
    expect(box.min.z).toBeGreaterThanOrEqual(-d / 2 - 0.02)
    expect(box.max.z).toBeLessThanOrEqual(d / 2 + 0.02)
    expect(group.children.length).toBeGreaterThan(0)
  })

  it('a charred piece is the same size as a healthy one', () => {
    const healthy = new THREE.Box3().setFromObject(buildPiece('wall', mats, geometries, false, 1))
    const hurt = new THREE.Box3().setFromObject(buildPiece('wall', mats, geometries, false, 0.2))
    expect(healthy.min.distanceTo(hurt.min)).toBeLessThan(1e-6)
    expect(healthy.max.distanceTo(hurt.max)).toBeLessThan(1e-6)
  })

  it.each(['skitter', 'grazer', 'stalker'] as const satisfies readonly CreatureKind[])(
    '%s stays inside its hit radius and stands on the ground',
    (kind) => {
      const group = buildCreature(kind, mats, geometries)
      group.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(group)
      const r = CREATURES[kind].radius
      expect(box.min.y).toBeGreaterThanOrEqual(-0.02)
      expect(Math.max(Math.abs(box.min.x), Math.abs(box.max.x))).toBeLessThanOrEqual(r + 0.02)
      expect(Math.max(Math.abs(box.min.z), Math.abs(box.max.z))).toBeLessThanOrEqual(r + 0.02)
    },
  )

  it('a bush keeps berries until it is picked bare', () => {
    const prop: Prop = { id: 'b:1', kind: 'bush', x: 0, z: 0, size: 1, turn: 0 }
    const full = buildProp(prop, mats, geometries, false)
    const bare = buildProp(prop, mats, geometries, true)
    expect(full.children.length).toBeGreaterThan(bare.children.length)
  })

  it('dispose releases the shared geometries once', () => {
    disposeCampGeometries(geometries)
    mats.wood.dispose()
  })
})
