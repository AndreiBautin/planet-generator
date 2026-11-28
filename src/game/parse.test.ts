import { describe, expect, it } from 'vitest'

import { act, parseCommand } from './act'
import { frameAt, toPlanet, unit3, type V3 } from './frame'
import { propsOf } from './layout'
import { parseConditions } from './simulate'
import { countOf, newWorld, parseWorld, type World } from './world'

/**
 * The parsers are the server's front door: every field of every request is
 * checked, and one bad field refuses the whole thing. Each valid example
 * here is spoiled one field at a time, every way, and must be refused.
 */
const SPOILS: readonly unknown[] = [undefined, null, 'x', Number.NaN, 1e12, -1e12, [], {}, true]

function spoiledEach(valid: Record<string, unknown>, read: (v: unknown) => unknown): void {
  expect(read(valid)).toBeDefined()
  for (const key of Object.keys(valid)) {
    if (key === 'kind') continue
    for (const spoil of SPOILS) {
      if (spoil === valid[key]) continue
      const result = read({ ...valid, [key]: spoil })
      // Some fields have a spoil that happens to be valid (a boolean, an empty list).
      if (result !== undefined && JSON.stringify(result) === JSON.stringify(read(valid))) continue
      if (result !== undefined && ACCEPTS.has(`${key}=${String(spoil)}`)) continue
      expect(result, `${key} = ${String(spoil)}`).toBeUndefined()
    }
  }
}

/** Spoils that are in range for a field, and so rightly read. */
const ACCEPTS = new Set([
  'items=[object Object]',
  'creatures=',
  'fires=',
  'edits=',
  'pieces=',
  'melts=1000000000000',
  'bags=',
  'picked=',
  'inventory=[object Object]',
  'trees=',
  'rev=1000000000000',
  'wasNight=true',
  'dead=true',
  'sheltered=true',
])

const tree = { id: 't:a:b:c', at: [1, 0, 0], size: 1 }
const COMMANDS: readonly Record<string, unknown>[] = [
  { kind: 'arrive', anchor: [0, 1, 0] },
  { kind: 'harvest-tree', tree },
  { kind: 'harvest-prop', id: 'b:0-1', y: 0 },
  { kind: 'pickup', id: 3 },
  { kind: 'recover', id: 3 },
  { kind: 'dismantle', id: 3 },
  { kind: 'attack', id: 3 },
  { kind: 'craft', makes: 'axe' },
  { kind: 'build', piece: 'wall', at: [0, 0, 0], yaw: 0 },
  { kind: 'dig', at: [0, 0, 0] },
  { kind: 'fill', at: [0, 0, 0] },
  { kind: 'eat', item: 'berry' },
  { kind: 'sleep', sun: -0.5 },
  { kind: 'tk-move', target: 'piece', id: 3, to: [0, 0, 0], yaw: 0 },
  { kind: 'tk-shove', id: 3, push: [1, 0] },
  { kind: 'fire', at: [0, 0, 0], trees: [tree] },
  { kind: 'ice', at: [0, 0, 0], yaw: 0 },
]

describe('reading commands', () => {
  it('reads each kind, and refuses it with any one field spoiled', () => {
    for (const command of COMMANDS) spoiledEach(command, parseCommand)
    expect(parseCommand({ kind: 'cook' })).toEqual({ kind: 'cook' })
    expect(parseCommand({ kind: 'respawn' })).toEqual({ kind: 'respawn' })
    expect(parseCommand({ kind: 'teleport' })).toBeUndefined()
    expect(
      parseCommand({ kind: 'tk-move', target: 'tree', id: 3, to: [0, 0, 0], yaw: 0 }),
    ).toBeUndefined()
  })

  it('reads conditions, and refuses them with any one field spoiled', () => {
    spoiledEach(
      { seconds: 1, at: [0, 0, 0], flying: 0, sun: 0, rain: 0, trees: [tree] },
      parseConditions,
    )
  })
})

describe('reading a world', () => {
  it('refuses a world with any one part of a camp spoiled', () => {
    let world: World = act(newWorld('83tzj46'), [0, 0, 0], {
      kind: 'arrive',
      anchor: [0, 1, 0],
    }).world
    world = act({ ...world, inventory: { wood: 10 } }, [0, 0, 0], {
      kind: 'build',
      piece: 'wall',
      at: [2, 0, 0],
      yaw: 0,
    }).world
    world = act(world, [0, 0, 0], { kind: 'fire', at: [5, 0, 0], trees: [] }).world
    world = act(world, [0, 0, 0], { kind: 'dig', at: [1, -1, 1] }).world
    world = {
      ...world,
      bags: [{ id: world.nextId, at: [0, 0, 0], site: 0, items: { stone: 1 } }],
      nextId: world.nextId + 1,
    }
    world = { ...world, picked: [['b:0-1', 3]] }
    const plain = JSON.parse(JSON.stringify(world)) as Record<string, unknown>
    expect(parseWorld(plain)).toEqual(world)
    spoiledEach(plain, parseWorld)
    const site = (plain.sites as Record<string, unknown>[])[0] ?? {}
    for (const part of ['pieces', 'drops', 'fires', 'creatures', 'edits']) {
      const list = site[part] as Record<string, unknown>[]
      const first = list[0]
      if (first === undefined) continue
      spoiledEach(first, (v) => parseWorld({ ...plain, sites: [{ ...site, [part]: [v] }] }))
    }
    spoiledEach(site, (v) => parseWorld({ ...plain, sites: [v] }))
    spoiledEach(plain.player as Record<string, unknown>, (v) => parseWorld({ ...plain, player: v }))
    const bag = (plain.bags as Record<string, unknown>[])[0] ?? {}
    spoiledEach(bag, (v) => parseWorld({ ...plain, bags: [v] }))
  })
})

describe('more of what a survivor does', () => {
  const SEED = '83tzj46'
  const ANCHOR: V3 = unit3([0.3, 0.8, 0.5])
  const start = (): World =>
    act(newWorld(SEED), [0, 0, 0], { kind: 'arrive', anchor: ANCHOR }).world
  const site = (w: World) => w.sites[w.here] ?? { creatures: [], drops: [], pieces: [] }

  it('eats, cooks at a campfire, and refuses either without the makings', () => {
    let world: World = { ...start(), inventory: { berry: 2, meat: 2, wood: 3, stone: 4 } }
    world = { ...world, player: { ...world.player, hunger: 50 } }
    expect(act(world, [0, 0, 0], { kind: 'eat', item: 'wood' }).reason).toBe('Not food')
    world = act(world, [0, 0, 0], { kind: 'eat', item: 'berry' }).world
    expect(world.player.hunger).toBe(58)
    expect(act(world, [0, 0, 0], { kind: 'cook' }).reason).toBe('Needs a fire')
    world = act(world, [0, 0, 0], {
      kind: 'build',
      piece: 'campfire',
      at: [1.5, 0, 0],
      yaw: 0,
    }).world
    world = act(world, [0, 0, 0], { kind: 'cook' }).world
    expect(countOf(world, 'cooked')).toBe(2)
    expect(act(world, [0, 0, 0], { kind: 'cook' }).reason).toBe('Nothing to cook')
  })

  it('strikes a creature down for meat, and shoves one with telekinesis', () => {
    let world = start()
    const skitter = site(world).creatures.find((c) => c.kind === 'skitter')
    if (skitter === undefined) throw new Error('none')
    const at: V3 = [skitter.at[0] + 1, 0, skitter.at[2]]
    expect(act(world, [0, 0, 0], { kind: 'attack', id: skitter.id }).reason).toBe('Too far')
    world = act(world, at, { kind: 'attack', id: skitter.id }).world
    expect(site(world).creatures.find((c) => c.id === skitter.id)?.mood).toBe('flee')
    for (let k = 0; k < 4; k += 1) world = act(world, at, { kind: 'attack', id: skitter.id }).world
    expect(site(world).creatures.find((c) => c.id === skitter.id)?.mood).toBe('dead')
    expect(site(world).drops.some((d) => d.item === 'meat')).toBe(true)
    expect(act(world, at, { kind: 'attack', id: skitter.id }).reason).toBe('Gone')
    const grazer = site(world).creatures.find((c) => c.kind === 'grazer')
    if (grazer === undefined) throw new Error('none')
    const by: V3 = [grazer.at[0] + 4, 0, grazer.at[2]]
    world = act(world, by, { kind: 'tk-shove', id: grazer.id, push: [-1, 0] }).world
    const shoved = site(world).creatures.find((c) => c.id === grazer.id)
    expect(shoved?.mood).toBe('stunned')
    expect(shoved?.at[0]).toBeLessThan(grazer.at[0])
  })

  it('breaks a boulder with a pick and moves a drop with telekinesis', () => {
    let world: World = { ...start(), inventory: { pick: 1 } }
    const boulder = propsOf(SEED, 0, ANCHOR).find((p) => p.kind === 'boulder')
    if (boulder === undefined) throw new Error('none')
    const at: V3 = [boulder.x + 1, 0, boulder.z]
    while (!world.removed.includes(boulder.id))
      world = act(world, at, { kind: 'harvest-prop', id: boulder.id, y: 0 }).world
    const stones = site(world).drops.find((d) => d.item === 'stone')
    if (stones === undefined) throw new Error('none')
    world = act(world, at, {
      kind: 'tk-move',
      target: 'drop',
      id: stones.id,
      to: [at[0], 0, at[2] + 3],
      yaw: 0,
    }).world
    expect(site(world).drops.find((d) => d.id === stones.id)?.at[2]).toBeCloseTo(at[2] + 3)
    expect(act(world, at, { kind: 'harvest-prop', id: boulder.id, y: 0 }).reason).toBe(
      'Already taken',
    )
    expect(act(world, at, { kind: 'harvest-prop', id: 'r:0-999', y: 0 }).reason).toBe(
      'Nothing there',
    )
  })

  it('makes at most four camps, and a drop between camps is refused', () => {
    let world = newWorld(SEED)
    const anchors: V3[] = [unit3([1, 0, 0]), unit3([-1, 0, 0]), unit3([0, 1, 0]), unit3([0, -1, 0])]
    for (const anchor of anchors) world = act(world, [0, 0, 0], { kind: 'arrive', anchor }).world
    expect(world.sites).toHaveLength(4)
    expect(act(world, [0, 0, 0], { kind: 'arrive', anchor: unit3([0, 0, 1]) }).ok).toBe(false)
    const between = unit3(toPlanet(frameAt(anchors[0] ?? [1, 0, 0]), [300, 0, 0]))
    expect(act(world, [0, 0, 0], { kind: 'arrive', anchor: between }).reason).toMatch(
      /Between camps/,
    )
    expect(world.goals).toContain('wander')
  })

  it('refuses anything outside the camp, and anything at all before one', () => {
    expect(act(newWorld(SEED), [0, 0, 0], { kind: 'cook' }).reason).toBe('Not in a camp')
    expect(act(start(), [500, 0, 0], { kind: 'cook' }).reason).toBe('Outside the camp')
    expect(act(start(), [0, 0, 0], { kind: 'respawn' }).reason).toBe('Alive')
  })
})
