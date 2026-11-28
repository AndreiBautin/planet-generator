import { describe, expect, it } from 'vitest'

import { act, parseCommand, type Command } from './act'
import { frameAt, toPlanet, unit3, type V3 } from './frame'
import { propsOf } from './layout'
import { simulate } from './simulate'
import { STACK_LIMIT } from './items'
import { countOf, LIMITS, newWorld, parseWorld, type World } from './world'

const ANCHOR: V3 = unit3([0.3, 0.8, 0.5])
const SEED = '83tzj46'

function run(world: World, command: Command, at: V3 = world.player.at): World {
  const result = act(world, at, command)
  if (!result.ok) throw new Error(`refused ${command.kind}: ${result.reason ?? ''}`)
  // Every answer must survive the trip through storage and back.
  const back = parseWorld(JSON.parse(JSON.stringify(result.world)))
  expect(back).toEqual(result.world)
  return result.world
}

const arrived = (): World => run(newWorld(SEED), { kind: 'arrive', anchor: ANCHOR })

const give = (world: World, items: World['inventory']): World => ({
  ...world,
  inventory: { ...world.inventory, ...items },
})

const site = (world: World) => {
  const s = world.sites[world.here]
  if (s === undefined) throw new Error('no site')
  return s
}

describe('arriving', () => {
  it('makes a camp with creatures, and a drop near it joins the same camp', () => {
    const world = arrived()
    expect(world.sites).toHaveLength(1)
    expect(site(world).creatures.length).toBeGreaterThan(3)
    // Fifty metres away is the same camp, with the survivor placed there.
    const near = unit3(toPlanet(frameAt(ANCHOR), [50, 0, 0]))
    const again = run(world, { kind: 'arrive', anchor: near })
    expect(again.sites).toHaveLength(1)
    expect(again.player.at[0]).toBeCloseTo(50, 0)
    // Far away is a new camp, and the old one is untouched.
    const far = unit3([0.3, 0.8, -0.5])
    const other = run(again, { kind: 'arrive', anchor: far })
    expect(other.sites).toHaveLength(2)
    expect(other.sites[0]).toEqual(again.sites[0])
  })
})

describe('bare hands to a first tool', () => {
  it('strips bushes, picks stones, fells a tree slowly, and crafts an axe', () => {
    let world = arrived()
    const props = propsOf(SEED, 0, ANCHOR)
    const bushes = props.filter((p) => p.kind === 'bush').slice(0, 2)
    for (const bush of bushes)
      world = run(world, { kind: 'harvest-prop', id: bush.id, y: 0 }, [bush.x, 0, bush.z])
    expect(countOf(world, 'fiber')).toBe(4)
    expect(countOf(world, 'berry')).toBeGreaterThan(0)
    // A stripped bush cannot be stripped again until it grows back.
    const first = bushes[0]
    if (first === undefined) throw new Error('no bush')
    expect(act(world, [first.x, 0, first.z], { kind: 'harvest-prop', id: first.id, y: 0 }).ok).toBe(
      false,
    )
    const pebbles = props.filter((p) => p.kind === 'pebble').slice(0, 3)
    for (const pebble of pebbles)
      world = run(world, { kind: 'harvest-prop', id: pebble.id, y: 0 }, [pebble.x, 0, pebble.z])
    expect(countOf(world, 'stone')).toBeGreaterThanOrEqual(3)
    // A boulder needs a pick.
    const boulder = props.find((p) => p.kind === 'boulder')
    if (boulder === undefined) throw new Error('no boulder')
    expect(
      act(world, [boulder.x, 0, boulder.z], { kind: 'harvest-prop', id: boulder.id, y: 0 }).reason,
    ).toBe('Needs a pick')
    // A tree by hand takes many swings, then leaves logs to pick up.
    const tree = { id: 't:abc:def:12', at: [2, 0, 0] as V3, size: 1 }
    let swings = 0
    while (!world.removed.includes(tree.id)) {
      world = run(world, { kind: 'harvest-tree', tree }, [0, 0, 0])
      swings += 1
      expect(swings).toBeLessThan(20)
    }
    expect(swings).toBe(8)
    const logs = site(world).drops.filter((d) => d.item === 'wood')
    expect(logs).toHaveLength(1)
    world = run(world, { kind: 'pickup', id: logs[0]?.id ?? 0 })
    expect(countOf(world, 'wood')).toBe(6)
    // Felled once: the same tree cannot be felled again.
    expect(act(world, [0, 0, 0], { kind: 'harvest-tree', tree }).ok).toBe(false)
    world = run(world, { kind: 'craft', makes: 'axe' })
    expect(countOf(world, 'axe')).toBe(1)
    expect(world.goals).toContain('tool')
    // With an axe, a tree takes two swings.
    const second = { id: 't:abc:def:13', at: [1, 0, 1] as V3, size: 1 }
    world = run(world, { kind: 'harvest-tree', tree: second }, [0, 0, 0])
    world = run(world, { kind: 'harvest-tree', tree: second }, [0, 0, 0])
    expect(world.removed).toContain(second.id)
  })
})

describe('building, shelter and a night', () => {
  const shelter = (start: World): World => {
    let world = give(start, { wood: 40, fiber: 10, stone: 10 })
    world = run(world, { kind: 'build', piece: 'floor', at: [0, 0, 0], yaw: 0 }, [6, 0, 0])
    world = run(world, { kind: 'build', piece: 'wall', at: [0, 0.2, 1.5], yaw: 0 }, [6, 0, 0])
    world = run(
      world,
      { kind: 'build', piece: 'wall', at: [-1.5, 0.2, 0], yaw: Math.PI / 2 },
      [6, 0, 0],
    )
    world = run(world, { kind: 'build', piece: 'roof', at: [0, 3.2, 0], yaw: 0 }, [6, 0, 0])
    world = run(world, { kind: 'build', piece: 'bed', at: [0.5, 0.2, 0], yaw: 0 }, [6, 0, 0])
    return world
  }

  it('builds three-metre pieces from wood and refuses one where it already stands', () => {
    const world = shelter(arrived())
    expect(site(world).pieces.map((p) => p.kind)).toEqual(['floor', 'wall', 'wall', 'roof', 'bed'])
    expect(countOf(world, 'wood')).toBe(40 - 3 - 4 - 4 - 3 - 4)
    expect(
      act(world, [6, 0, 0], { kind: 'build', piece: 'floor', at: [0, 0, 0], yaw: 0 }).reason,
    ).toBe('Already built there')
  })

  it('counts as shelter under the roof, and sleeps through a safe night', () => {
    let world = shelter(arrived())
    // Keep the creatures away for the test: the stalker is far by layout.
    world = {
      ...world,
      sites: [{ ...site(world), creatures: [] }],
    }
    const inside: V3 = [-0.5, 0.2, 0.5]
    world = simulate(world, {
      seconds: 1,
      at: inside,
      flying: 0,
      sun: 0.5,
      rain: 0,
      trees: [],
    }).world
    expect(world.player.sheltered).toBe(true)
    expect(world.goals).toContain('shelter')
    expect(act(world, inside, { kind: 'sleep', sun: 0.4 }).reason).toBe('Sleep comes at night')
    world = run(world, { kind: 'sleep', sun: -0.6 }, inside)
    expect(world.nights).toBe(1)
    expect(world.goals).toContain('night')
  })

  it('will not sleep with a hunter close by', () => {
    const world = shelter(arrived())
    const stalker = site(world).creatures.find((c) => c.kind === 'stalker')
    if (stalker === undefined) throw new Error('no stalker')
    const close = {
      ...world,
      sites: [{ ...site(world), creatures: [{ ...stalker, at: [5, 0, 5] as V3 }] }],
    }
    expect(act(close, [-0.5, 0.2, 0.5], { kind: 'sleep', sun: -0.6 }).reason).toBe(
      'Something is close by',
    )
  })

  it('dismantles for half the cost back', () => {
    let world = shelter(arrived())
    const wall = site(world).pieces.find((p) => p.kind === 'wall')
    const before = countOf(world, 'wood')
    world = run(world, { kind: 'dismantle', id: wall?.id ?? 0 }, [6, 0, 0])
    expect(countOf(world, 'wood')).toBe(before + 2)
  })
})

describe('death and recovery', () => {
  it('drops what was carried, respawns by the bed, and the bag is recovered exactly once', () => {
    let world = give(arrived(), { wood: 12, stone: 5, fiber: 6, axe: 1 })
    world = run(world, { kind: 'build', piece: 'bed', at: [10, 0, 0], yaw: 0 }, [6, 0, 0])
    const held = { ...world.inventory }
    world = { ...world, player: { ...world.player, health: 0.1, hunger: 0, warmth: 0 } }
    world = simulate(world, {
      seconds: 2,
      at: [20, 0, 0],
      flying: 0,
      sun: -0.5,
      rain: 1,
      trees: [],
    }).world
    expect(world.player.dead).toBe(true)
    expect(world.inventory).toEqual({})
    expect(world.bags).toHaveLength(1)
    expect(world.bags[0]?.items).toEqual(held)
    // Nothing can be done dead but respawn.
    expect(act(world, [20, 0, 0], { kind: 'craft', makes: 'pick' }).reason).toBe('Dead')
    world = run(world, { kind: 'respawn' }, [20, 0, 0])
    expect(world.player.dead).toBe(false)
    expect(world.player.at[0]).toBeCloseTo(11.4)
    // The bed (a building) is still there.
    expect(site(world).pieces.some((p) => p.kind === 'bed')).toBe(true)
    const bag = world.bags[0]
    if (bag === undefined) throw new Error('no bag')
    expect(act(world, [0, 0, 0], { kind: 'recover', id: bag.id }).reason).toBe('Too far')
    world = run(world, { kind: 'recover', id: bag.id }, [20, 0, 0])
    expect(world.inventory).toEqual(held)
    expect(act(world, [20, 0, 0], { kind: 'recover', id: bag.id }).ok).toBe(false)
  })
})

describe('powers', () => {
  it('ice makes a walkable slab that melts, and puts out a fire under it', () => {
    let world = arrived()
    world = run(world, { kind: 'fire', at: [4, 0, 0], trees: [] }, [0, 0, 0])
    expect(site(world).fires).toHaveLength(1)
    world = run(world, { kind: 'ice', at: [4, 0, 0], yaw: 0 }, [0, 0, 0])
    expect(site(world).fires).toHaveLength(0)
    expect(site(world).pieces.filter((p) => p.kind === 'ice')).toHaveLength(1)
    for (let k = 0; k < 15; k += 1)
      world = simulate(world, {
        seconds: 12,
        at: [0, 0, 0],
        flying: 0,
        sun: 0.5,
        rain: 0,
        trees: [],
      }).world
    expect(site(world).pieces.filter((p) => p.kind === 'ice')).toHaveLength(0)
  })

  it('grows stronger and cheaper with use, never refusing for want of a level', () => {
    let world = arrived()
    const start = world.player.energy
    world = run(world, { kind: 'fire', at: [5, 0, 0], trees: [] }, [0, 0, 0])
    const firstCost = start - world.player.energy
    world = {
      ...world,
      powers: { ...world.powers, fire: 600 },
      player: { ...world.player, energy: 100 },
    }
    world = { ...world, sites: [{ ...site(world), fires: [] }] }
    world = run(world, { kind: 'fire', at: [5, 0, 0], trees: [] }, [0, 0, 0])
    expect(100 - world.player.energy).toBeLessThan(firstCost)
    expect(site(world).fires[0]?.radius).toBeGreaterThan(1.6)
  })

  it('fire burns a tree in its blast, removing it for good', () => {
    let world = arrived()
    const tree = { id: 't:aa:bb:cc', at: [5, 0, 0] as V3, size: 1 }
    world = run(world, { kind: 'fire', at: [5, 0, 0], trees: [tree] }, [0, 0, 0])
    expect(world.removed).toContain(tree.id)
  })

  it('telekinesis moves a piece within reach and refuses beyond it', () => {
    let world = give(arrived(), { wood: 10 })
    world = run(world, { kind: 'build', piece: 'wall', at: [3, 0, 0], yaw: 0 }, [0, 0, 0])
    const wall = site(world).pieces[0]
    if (wall === undefined) throw new Error('no wall')
    world = run(
      world,
      { kind: 'tk-move', target: 'piece', id: wall.id, to: [6, 0, 2], yaw: 1 },
      [0, 0, 0],
    )
    expect(site(world).pieces[0]?.at).toEqual([6, 0, 2])
    expect(world.powers.tk).toBe(1)
    expect(
      act(world, [0, 0, 0], {
        kind: 'tk-move',
        target: 'piece',
        id: wall.id,
        to: [60, 0, 0],
        yaw: 0,
      }).reason,
    ).toBe('Out of reach')
  })

  it('refuses a power without the energy for it', () => {
    const world = arrived()
    const tired = { ...world, player: { ...world.player, energy: 2 } }
    expect(act(tired, [0, 0, 0], { kind: 'ice', at: [3, 0, 0], yaw: 0 }).reason).toBe(
      'Not enough energy',
    )
  })
})

describe('digging', () => {
  it('records carved spheres and turns up stone, up to the camp limit', () => {
    let world = arrived()
    for (let k = 0; k < 3; k += 1)
      world = run(world, { kind: 'dig', at: [1, -0.5 * (k + 1), 0] }, [0, 0, 0])
    expect(site(world).edits).toHaveLength(3)
    expect(countOf(world, 'stone')).toBe(1)
    world = run(world, { kind: 'fill', at: [1, 0, 0] }, [0, 0, 0])
    expect(site(world).edits[3]?.op).toBe('fill')
    expect(act(world, [0, 0, 0], { kind: 'dig', at: [40, 0, 0] }).reason).toBe('Too far')
  })
})

describe('parsing commands', () => {
  it('reads every well-formed command and refuses garbage', () => {
    expect(parseCommand({ kind: 'craft', makes: 'axe' })).toEqual({ kind: 'craft', makes: 'axe' })
    expect(parseCommand({ kind: 'craft', makes: 'laser' })).toBeUndefined()
    expect(parseCommand({ kind: 'build', piece: 'ice', at: [0, 0, 0], yaw: 0 })).toBeUndefined()
    expect(parseCommand({ kind: 'dig', at: [0, Number.NaN, 0] })).toBeUndefined()
    expect(
      parseCommand({ kind: 'fire', at: [0, 0, 0], trees: new Array(30).fill({}) }),
    ).toBeUndefined()
    expect(
      parseCommand({ kind: 'harvest-tree', tree: { id: 'x', at: [0, 0, 0], size: 1 } }),
    ).toBeUndefined()
    expect(parseCommand('arrive')).toBeUndefined()
    expect(parseCommand({ kind: 'arrive', anchor: [2, 0, 0] })).toBeUndefined()
  })
})

/** Permanent ids, oldest first, exactly `count` long. */
function spent(count: number, oldest: string): string[] {
  const ids = [oldest]
  for (let i = 1; i < count; i += 1) ids.push(`t:${i.toString(36)}`)
  return ids
}

describe('resource memory at the cap', () => {
  const FULL = 'The wilds remember no more'
  const earliest = 't:earliest'
  const tree = { id: 't:fresh', at: [2, 0, 0] as V3, size: 1 }

  it('refuses a felling that would forget the earliest tree, which stays down', () => {
    const removed = spent(LIMITS.removed, earliest)
    let world = arrived()
    world = {
      ...world,
      removed,
      sites: world.sites.map((s) => ({ ...s, damage: [[tree.id, 3.5]] })),
    }
    const wood = countOf(world, 'wood')
    const refused = act(world, [0, 0, 0], { kind: 'harvest-tree', tree })
    expect(refused.ok).toBe(false)
    expect(refused.reason).toBe(FULL)
    expect(refused.world.removed).toEqual(removed)
    expect(countOf(refused.world, 'wood')).toBe(wood)
    const again = act(refused.world, [0, 0, 0], {
      kind: 'harvest-tree',
      tree: { id: earliest, at: [0, 0, 0], size: 1 },
    })
    expect(again.reason).toBe('Already down')
    expect(again.world.removed[0]).toBe(earliest)
    expect(again.world.removed).toHaveLength(LIMITS.removed)
  })

  it('still records one felling in the last slot and will not fell that oldest tree', () => {
    const removed = spent(LIMITS.removed - 1, earliest)
    let world = arrived()
    world = {
      ...world,
      removed,
      sites: world.sites.map((s) => ({ ...s, damage: [[tree.id, 3.5]] })),
    }
    world = run(world, { kind: 'harvest-tree', tree }, [0, 0, 0])
    expect(world.removed).toHaveLength(LIMITS.removed)
    expect(world.removed[0]).toBe(earliest)
    expect(world.removed).toContain(tree.id)
    expect(
      act(world, [0, 0, 0], {
        kind: 'harvest-tree',
        tree: { id: earliest, at: [0, 0, 0], size: 1 },
      }).reason,
    ).toBe('Already down')
  })

  it('refuses a pebble and a boulder once every removal slot is taken', () => {
    const props = propsOf(SEED, 0, ANCHOR)
    const pebble = props.find((p) => p.kind === 'pebble')
    const boulder = props.find((p) => p.kind === 'boulder')
    if (pebble === undefined || boulder === undefined) throw new Error('no rock')
    const removed = spent(LIMITS.removed, earliest)
    let world = give(arrived(), { pick: 1 })
    world = {
      ...world,
      removed,
      sites: world.sites.map((s) => ({ ...s, damage: [[boulder.id, 100]] })),
    }
    const stone = countOf(world, 'stone')
    const took = act(world, [pebble.x, 0, pebble.z], { kind: 'harvest-prop', id: pebble.id, y: 0 })
    expect(took.reason).toBe(FULL)
    expect(took.world.removed).toEqual(removed)
    expect(countOf(took.world, 'stone')).toBe(stone)
    const broke = act(world, [boulder.x, 0, boulder.z], {
      kind: 'harvest-prop',
      id: boulder.id,
      y: 0,
    })
    expect(broke.reason).toBe(FULL)
    expect(broke.world.removed[0]).toBe(earliest)
    expect(site(broke.world).drops).toEqual(site(world).drops)
  })

  it('a blast does not burn a new tree by forgetting an older one', () => {
    const removed = spent(LIMITS.removed, earliest)
    const world = { ...arrived(), removed }
    const blast = { id: 't:blast', at: [5, 0, 0] as V3, size: 1 }
    const result = act(world, [0, 0, 0], { kind: 'fire', at: [5, 0, 0], trees: [blast] })
    expect(result.ok).toBe(true)
    expect(result.events.some((e) => e.startsWith('burnt:'))).toBe(false)
    expect(result.world.removed).toEqual(removed)
    const again = act(result.world, [0, 0, 0], {
      kind: 'harvest-tree',
      tree: { id: earliest, at: [0, 0, 0], size: 1 },
    })
    expect(again.reason).toBe('Already down')
  })

  it('keeps a bush inside its regrowth window and reclaims only an elapsed one', () => {
    const props = propsOf(SEED, 0, ANCHOR)
    const bushes = props.filter((p) => p.kind === 'bush')
    const first = bushes[0]
    const second = bushes[1]
    if (first === undefined || second === undefined) throw new Error('no bush')
    const live = (stamp: number): [string, number][] => {
      const rows: [string, number][] = [[first.id, stamp]]
      for (let i = 1; i < LIMITS.picked; i += 1) rows.push([`b:live${i.toString(36)}`, 0])
      return rows
    }
    const full = { ...arrived(), picked: live(0) }
    const fiber = countOf(full, 'fiber')
    const refused = act(full, [second.x, 0, second.z], {
      kind: 'harvest-prop',
      id: second.id,
      y: 0,
    })
    expect(refused.reason).toBe('Nothing more will grow back yet')
    expect(refused.world.picked).toEqual(full.picked)
    expect(countOf(refused.world, 'fiber')).toBe(fiber)
    const early = act(refused.world, [first.x, 0, first.z], {
      kind: 'harvest-prop',
      id: first.id,
      y: 0,
    })
    expect(early.reason).toBe('Bare for now')
    expect(early.world.picked[0]).toEqual([first.id, 0])

    const almost = { ...arrived(), picked: live(-899) }
    const still = act(almost, [second.x, 0, second.z], {
      kind: 'harvest-prop',
      id: second.id,
      y: 0,
    })
    expect(still.reason).toBe('Nothing more will grow back yet')
    expect(still.world.picked[0]).toEqual([first.id, -899])

    const elapsed = { ...arrived(), picked: live(-900) }
    const grown = run(elapsed, { kind: 'harvest-prop', id: first.id, y: 0 }, [first.x, 0, first.z])
    expect(grown.picked).toHaveLength(LIMITS.picked)
    expect(grown.picked.at(-1)).toEqual([first.id, 0])
    for (let i = 1; i < LIMITS.picked; i += 1)
      expect(grown.picked).toContainEqual([`b:live${i.toString(36)}`, 0])
    expect(
      act(grown, [first.x, 0, first.z], { kind: 'harvest-prop', id: first.id, y: 0 }).reason,
    ).toBe('Bare for now')
  })
})

describe('a full pack keeps the source', () => {
  const PACK = 'No room to carry that'

  it('refuses a bush and a pebble until the stack can take them, then parses', () => {
    const props = propsOf(SEED, 0, ANCHOR)
    const bush = props.find((p) => p.kind === 'bush')
    const pebble = props.find((p) => p.kind === 'pebble')
    if (bush === undefined || pebble === undefined) throw new Error('no prop')
    const full = give(arrived(), { fiber: STACK_LIMIT, berry: STACK_LIMIT, stone: STACK_LIMIT })
    const bushNo = act(full, [bush.x, 0, bush.z], { kind: 'harvest-prop', id: bush.id, y: 0 })
    expect(bushNo.reason).toBe(PACK)
    expect(bushNo.world.picked).toEqual([])
    expect(bushNo.world).toEqual(full)
    const room = give(full, { fiber: STACK_LIMIT - 2, berry: STACK_LIMIT - 3 })
    const picked = run(room, { kind: 'harvest-prop', id: bush.id, y: 0 }, [bush.x, 0, bush.z])
    expect(picked.picked).toHaveLength(1)
    expect(countOf(picked, 'fiber')).toBe(STACK_LIMIT)
    const rockNo = act(full, [pebble.x, 0, pebble.z], {
      kind: 'harvest-prop',
      id: pebble.id,
      y: 0,
    })
    expect(rockNo.reason).toBe(PACK)
    expect(rockNo.world.removed).not.toContain(pebble.id)
    const stoneRoom = pebble.size > 1 ? STACK_LIMIT - 2 : STACK_LIMIT - 1
    const took = run(
      give(full, { stone: stoneRoom }),
      { kind: 'harvest-prop', id: pebble.id, y: 0 },
      [pebble.x, 0, pebble.z],
    )
    expect(took.removed).toContain(pebble.id)
    expect(countOf(took, 'stone')).toBe(STACK_LIMIT)
  })

  it('keeps a wall when the refund will not fit, and cooks only when the meat will', () => {
    let world = give(arrived(), { wood: 20, stone: 8, fiber: 4 })
    world = run(world, { kind: 'build', piece: 'wall', at: [3, 0, 0], yaw: 0 }, [6, 0, 0])
    world = run(world, { kind: 'build', piece: 'campfire', at: [1, 0, 0], yaw: 0 }, [0, 0, 0])
    const wall = site(world).pieces.find((p) => p.kind === 'wall')
    if (wall === undefined) throw new Error('no wall')
    const packed = give(world, { wood: STACK_LIMIT })
    const refused = act(packed, [6, 0, 0], { kind: 'dismantle', id: wall.id })
    expect(refused.reason).toBe(PACK)
    expect(site(refused.world).pieces.some((p) => p.id === wall.id)).toBe(true)
    expect(refused.world).toEqual(packed)
    const opened = give(packed, { wood: STACK_LIMIT - 2 })
    const down = run(opened, { kind: 'dismantle', id: wall.id }, [6, 0, 0])
    expect(countOf(down, 'wood')).toBe(STACK_LIMIT)
    expect(site(down).pieces.some((p) => p.id === wall.id)).toBe(false)

    const hungry = give(down, { meat: 4, cooked: STACK_LIMIT - 2 })
    const raw = act(hungry, [0, 0, 0], { kind: 'cook' })
    expect(raw.reason).toBe(PACK)
    expect(countOf(raw.world, 'meat')).toBe(4)
    const cooked = run(give(hungry, { meat: 2 }), { kind: 'cook' }, [0, 0, 0])
    expect(countOf(cooked, 'meat')).toBe(0)
    expect(countOf(cooked, 'cooked')).toBe(STACK_LIMIT)
  })

  it('does not dig the bonus spadeful when the stone will not fit', () => {
    let world = give(arrived(), { stone: STACK_LIMIT })
    const edits = [
      { at: [1, 0, 0] as V3, radius: 0.5, op: 'dig' as const },
      { at: [2, 0, 0] as V3, radius: 0.5, op: 'dig' as const },
    ]
    world = { ...world, sites: world.sites.map((s) => ({ ...s, edits })) }
    const refused = act(world, [0, 0, 0], { kind: 'dig', at: [0, 0, 0] })
    expect(refused.reason).toBe(PACK)
    expect(site(refused.world).edits).toHaveLength(2)
    const dug = run(
      give(world, { stone: STACK_LIMIT - 1 }),
      { kind: 'dig', at: [0, 0, 0] },
      [0, 0, 0],
    )
    expect(site(dug).edits).toHaveLength(3)
    expect(countOf(dug, 'stone')).toBe(STACK_LIMIT)
    expect(parseWorld(JSON.parse(JSON.stringify(dug)))).toEqual(dug)
  })

  it('recovers what fits and leaves the rest of the bag for one later take', () => {
    let world = arrived()
    const bag = {
      id: world.nextId,
      at: [0, 0, 0] as V3,
      site: site(world).id,
      items: { wood: 12, axe: 1 },
    }
    world = give({ ...world, nextId: bag.id + 1, bags: [bag] }, { wood: STACK_LIMIT })
    const part = act(world, [0, 0, 0], { kind: 'recover', id: bag.id })
    expect(part.ok).toBe(true)
    expect(part.world.bags).toHaveLength(1)
    expect(part.world.bags[0]?.items).toEqual({ wood: 12 })
    expect(countOf(part.world, 'axe')).toBe(1)
    expect(countOf(part.world, 'wood')).toBe(STACK_LIMIT)
    expect(parseWorld(JSON.parse(JSON.stringify(part.world)))).toEqual(part.world)
    const again = act(part.world, [0, 0, 0], { kind: 'recover', id: bag.id })
    expect(again.reason).toBe(PACK)
    expect(again.world.bags[0]?.items).toEqual({ wood: 12 })
    const cleared = run(
      give(part.world, { wood: STACK_LIMIT - 12 }),
      { kind: 'recover', id: bag.id },
      [0, 0, 0],
    )
    expect(cleared.bags).toEqual([])
    expect(countOf(cleared, 'wood')).toBe(STACK_LIMIT)
    expect(act(cleared, [0, 0, 0], { kind: 'recover', id: bag.id }).reason).toBe('Gone')
  })

  it('will not fell a tree by forgetting an older drop', () => {
    let world = arrived()
    const tree = { id: 't:fresh', at: [2, 0, 0] as V3, size: 1 }
    const drops = Array.from({ length: LIMITS.drops }, (_, id) => ({
      id: id + 1,
      item: 'wood' as const,
      count: 1,
      at: [0, 0, 0] as V3,
    }))
    world = {
      ...world,
      nextId: LIMITS.drops + 1,
      removed: [],
      sites: world.sites.map((s) => ({ ...s, drops, damage: [[tree.id, 3.5] as const] })),
    }
    const kept = world.sites[0]?.drops[0]?.id
    const refused = act(world, [0, 0, 0], { kind: 'harvest-tree', tree })
    expect(refused.reason).toBe('The ground holds no more')
    expect(refused.world.removed).not.toContain(tree.id)
    expect(refused.world.sites[0]?.drops[0]?.id).toBe(kept)
    expect(refused.world.sites[0]?.drops).toHaveLength(LIMITS.drops)
  })
})
