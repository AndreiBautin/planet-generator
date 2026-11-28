import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

import { frameAt } from '@/game/frame'
import { PIECE_SPECS, type PieceKind } from '@/game/items'
import type { Prop } from '@/game/layout'
import {
  newWorld,
  type Creature,
  type CreatureKind,
  type Fire,
  type Piece,
  type Site,
  type World,
} from '@/game/world'

import { disposeOwned } from './camp-build'
import { CampView, type CampLook } from './camp-view'

function site(over: Partial<Site> = {}): Site {
  return {
    id: 1,
    anchor: [0, 1, 0],
    pieces: [],
    drops: [],
    edits: [],
    fires: [],
    creatures: [],
    damage: [],
    ...over,
  }
}

function piece(kind: PieceKind, id = 1): Piece {
  return { id, kind, at: [0, 0, 0], yaw: 0, hp: PIECE_SPECS[kind].hp, burning: 0, melts: 0 }
}

function creature(kind: CreatureKind, id = 1, x = 0): Creature {
  return {
    id,
    kind,
    at: [x, 0, 0],
    heading: 0.4,
    hp: 10,
    mood: 'calm',
    home: [0, 0],
    timer: 0,
    cooldown: 0,
  }
}

function fire(fuel: number, radius = 1.1, id = 1): Fire {
  return { id, at: [2, 0, 1], radius, fuel }
}

function bush(): Prop & { y: number; shown: boolean } {
  return {
    id: 'b:1-0',
    kind: 'bush',
    x: 3,
    z: 4,
    size: 1,
    turn: 0.2,
    y: 0,
    shown: true,
  }
}

function look(world: World, here: Site, props: CampLook['props'] = []): CampLook {
  return {
    frame: frameAt(here.anchor),
    world,
    site: here,
    props,
    chunks: [],
    soil: new THREE.Color(0x886644),
  }
}

function named(root: THREE.Object3D, name: string): THREE.Object3D {
  const found = root.getObjectByName(name)
  if (found === undefined) throw new Error(name)
  return found
}

function meshes(root: THREE.Object3D): THREE.Mesh[] {
  const found: THREE.Mesh[] = []
  root.traverse((o) => {
    if (o instanceof THREE.Mesh) found.push(o as THREE.Mesh)
  })
  return found
}

describe('camp lifetime', () => {
  it('disposes owned geometries and leaves shared ones', () => {
    const owned = new THREE.BufferGeometry()
    const shared = new THREE.BufferGeometry()
    const ownedDispose = vi.spyOn(owned, 'dispose')
    const sharedDispose = vi.spyOn(shared, 'dispose')
    const material = new THREE.MeshBasicMaterial()
    const root = new THREE.Group()
    const mine = new THREE.Mesh(owned, material)
    mine.userData.owned = true
    root.add(mine, new THREE.Mesh(shared, material))
    disposeOwned(root)
    expect(ownedDispose).toHaveBeenCalledOnce()
    expect(sharedDispose).not.toHaveBeenCalled()
    material.dispose()
    shared.dispose()
  })

  it('drops reused ids when the seed or site changes and keeps outside children', () => {
    const view = new CampView()
    const outside = new THREE.Group()
    outside.name = 'feedback'
    view.root.add(outside)
    const first = newWorld('83tzj46')
    const drop = { id: 1, item: 'wood' as const, count: 1, at: [1, 0, 1] as const }
    const camp = site({
      pieces: [piece('floor')],
      creatures: [creature('skitter')],
      drops: [drop],
    })
    view.show(look(first, camp))
    const floor = named(view.root, 'p1')
    const log = named(view.root, 'drops')
    const floorMeshes = meshes(floor).length
    const logMeshes = meshes(log).length
    view.show(look(first, site({ creatures: [creature('grazer', 1, 0)] })))
    const swapped = view.root.children.find((child) =>
      child.children.some((part) => part.userData.kind === 'grazer'),
    )
    expect(swapped?.children[0]?.userData.kind).toBe('grazer')
    const next = site({
      id: 2,
      pieces: [piece('floor')],
      drops: [{ ...drop, item: 'axe' }],
    })
    view.show(look(first, next))
    expect(view.root.getObjectByName('feedback')).toBe(outside)
    const again = named(view.root, 'p1')
    const stone = named(view.root, 'drops')
    expect(again).not.toBe(floor)
    expect(meshes(again).length).toBe(floorMeshes)
    expect(stone).not.toBe(log)
    expect(meshes(stone).length).not.toBe(logMeshes)
    view.dispose()
  })

  it('draws berries again when the regrowth window has passed', () => {
    const view = new CampView()
    const camp = site()
    const prop = bush()
    const early = look({ ...newWorld('83tzj46'), time: 100, picked: [[prop.id, 0]] }, camp, [prop])
    view.show(early)
    const bare = meshes(named(view.root, 'props')).length
    view.show(look({ ...newWorld('83tzj46'), time: 1000, picked: [[prop.id, 0]] }, camp, [prop]))
    const fruit = meshes(named(view.root, 'props')).length
    expect(fruit).toBeGreaterThan(bare)
    view.dispose()
  })

  it('keeps a fire mesh when only the fuel changes', () => {
    const view = new CampView()
    const camp = site({ fires: [fire(0)] })
    view.show(look(newWorld('83tzj46'), camp))
    view.showFires(camp)
    const group = named(view.root, 'f1')
    const tongue = meshes(group)[0]
    if (tongue === undefined) throw new Error('flame')
    const before = (tongue.userData.base as [number, number, number])[1]
    view.showFires(site({ fires: [fire(20)] }))
    expect(view.root.getObjectByName('f1')).toBe(group)
    expect((tongue.userData.base as [number, number, number])[1]).toBeGreaterThan(before)
    view.showFires(site({ fires: [fire(20, 2.4)] }))
    expect(view.root.getObjectByName('f1')).not.toBe(group)
    view.dispose()
  })

  it('follows the server while reduced motion skips cosmetic idle', () => {
    const view = new CampView()
    const camp = site({ creatures: [creature('skitter', 1, 0)], fires: [fire(8)] })
    view.show(look(newWorld('83tzj46'), camp))
    view.showFires(camp)
    view.animate(0.01, 1, () => 0, false)
    const flame = meshes(named(view.root, 'f1'))[0]
    if (flame === undefined) throw new Error('flame')
    const spinning = flame.rotation.y
    view.show(
      look(newWorld('83tzj46'), site({ creatures: [creature('skitter', 1, 6)], fires: [fire(8)] })),
    )
    view.animate(0.4, 4, () => 1, true)
    const body = meshes(view.root).find((mesh) => mesh.userData.part === 'body')
    expect(body?.position.y).toBe(body?.userData.baseY)
    expect(flame.rotation.y).not.toBe(spinning)
    const phase = flame.userData.phase as number
    expect(flame.rotation.y).toBe(phase)
    const walker = view.root.children
      .flatMap((group) => group.children)
      .find((child) => child.userData.kind === 'skitter')
    expect(walker?.position.x).toBeGreaterThan(0.5)
    expect(walker?.position.y).toBe(1)
    view.dispose()
  })
})
