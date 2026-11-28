import { describe, expect, it } from 'vitest'

import { act, hashUnit } from './act'
import { unit3, type V3 } from './frame'
import { MAX_BATCH, parseConditions, simulate, type Conditions } from './simulate'
import { LIMITS, newWorld, type Creature, type World } from './world'

const SEED = '9tcwfzj'
const arrived = (): World => {
  const result = act(newWorld(SEED), [0, 0, 0], { kind: 'arrive', anchor: unit3([1, 0.2, 0.1]) })
  return result.world
}
const calm = (world: World, creatures: Creature[] = []): World => ({
  ...world,
  sites: world.sites.map((s) => ({ ...s, creatures })),
})
const day = (at: V3 = [0, 0, 0], extra: Partial<Conditions> = {}): Conditions => ({
  seconds: MAX_BATCH,
  at,
  flying: 0,
  sun: 0.6,
  rain: 0,
  trees: [],
  ...extra,
})

describe('vitals', () => {
  it('hunger falls gently: a few minutes do not starve anyone', () => {
    let world = calm(arrived())
    for (let k = 0; k < 25; k += 1) world = simulate(world, day()).world
    expect(world.player.hunger).toBeGreaterThan(70)
    expect(world.player.health).toBe(100)
  })

  it('a night out in the rain chills; a campfire warms', () => {
    let cold = calm(arrived())
    for (let k = 0; k < 10; k += 1)
      cold = simulate(cold, day([0, 0, 0], { sun: -0.5, rain: 1 })).world
    expect(cold.player.warmth).toBeLessThan(30)
    const fire = {
      ...cold,
      sites: cold.sites.map((s) => ({
        ...s,
        pieces: [
          {
            id: 900,
            kind: 'campfire' as const,
            at: [1, 0, 0] as V3,
            yaw: 0,
            hp: 40,
            burning: 0,
            melts: 0,
          },
        ],
      })),
      nextId: 901,
    }
    const warmed = simulate(fire, day([0, 0, 0], { sun: -0.5, rain: 1 })).world
    expect(warmed.player.warmth).toBeGreaterThan(cold.player.warmth)
  })

  it('counts a night lived through at dawn', () => {
    let world = calm(arrived())
    world = simulate(world, day([0, 0, 0], { sun: -0.4, seconds: 1 })).world
    const morning = simulate(world, day([0, 0, 0], { sun: 0.2, seconds: 1 }))
    expect(morning.world.nights).toBe(1)
    expect(morning.events).toContain('dawn')
    expect(morning.world.goals).toContain('night')
  })
})

describe('energy and flight', () => {
  it('flight drains energy and grounded seconds bring it back', () => {
    let world = calm(arrived())
    world = simulate(world, day([0, 20, 0], { seconds: 4, flying: 4 })).world
    expect(world.player.energy).toBeLessThan(100 - 4 * 9)
    const low = world.player.energy
    world = simulate(world, day()).world
    expect(world.player.energy).toBeGreaterThan(low)
    expect(world.powers.flight).toBeGreaterThan(0)
  })
})

describe('creatures', () => {
  const one = (world: World, kind: Creature['kind'], at: V3): World =>
    calm(world, [
      {
        id: 500,
        kind,
        at,
        heading: 0,
        hp: kind === 'grazer' ? 70 : 45,
        mood: 'calm',
        home: [at[0], at[2]],
        timer: 0,
        cooldown: 0,
      },
    ])
  const creature = (world: World): Creature => {
    const c = world.sites[0]?.creatures[0]
    if (c === undefined) throw new Error('none')
    return c
  }

  it('a skitter runs from someone close', () => {
    const world = one({ ...arrived(), nextId: 501 }, 'skitter', [4, 0, 0])
    const after = simulate(world, day([0, 0, 0], { seconds: 2 })).world
    expect(creature(after).mood).toBe('flee')
    expect(creature(after).at[0]).toBeGreaterThan(8)
  })

  it('a grazer leaves alone someone outside its ground and charges someone inside it', () => {
    const base = { ...arrived(), nextId: 501 }
    const outside = simulate(one(base, 'grazer', [0, 0, 0]), day([20, 0, 0], { seconds: 4 })).world
    expect(creature(outside).mood).toBe('calm')
    const inside = simulate(one(base, 'grazer', [0, 0, 0]), day([3, 0, 0], { seconds: 6 }))
    expect(['charge', 'alert']).toContain(creature(inside.world).mood)
    expect(inside.world.player.health).toBeLessThan(100)
  })

  it('a stalker hunts by day as by night, and fears a fire', () => {
    const base = { ...arrived(), nextId: 501 }
    const hunted = simulate(one(base, 'stalker', [20, 0, 0]), day([0, 0, 0], { seconds: 2 })).world
    expect(creature(hunted).mood).toBe('hunt')
    expect(creature(hunted).at[0]).toBeLessThan(20)
    const withFire: World = {
      ...one(base, 'stalker', [3, 0, 0]),
      sites: one(base, 'stalker', [3, 0, 0]).sites.map((s) => ({
        ...s,
        fires: [{ id: 400, at: [2, 0, 0], radius: 2, fuel: 30 }],
      })),
    }
    const scared = simulate(withFire, day([0, 0, 0], { seconds: 2 })).world
    expect(creature(scared).mood).toBe('flee')
  })

  it('night alone does not make anything aggressive', () => {
    const base = { ...arrived(), nextId: 501 }
    const night = simulate(one(base, 'grazer', [0, 0, 0]), day([25, 0, 0], { sun: -0.8 })).world
    expect(creature(night).mood).toBe('calm')
  })
})

describe('fire', () => {
  it('spreads to a wooden shelter and can burn it down', () => {
    let world = calm({ ...arrived(), nextId: 600 })
    world = {
      ...world,
      sites: world.sites.map((s) => ({
        ...s,
        pieces: [
          { id: 501, kind: 'wall', at: [0, 0, 0], yaw: 0, hp: 80, burning: 0, melts: 0 },
          { id: 502, kind: 'wall', at: [2.5, 0, 0], yaw: 0, hp: 80, burning: 0, melts: 0 },
        ],
        fires: [{ id: 503, at: [0, 0, 1], radius: 2, fuel: 60 }],
      })),
    }
    for (let k = 0; k < 6; k += 1) world = simulate(world, day([30, 0, 0])).world
    const left = world.sites[0]?.pieces ?? []
    expect(left.length).toBeLessThan(2)
  })

  it('catches a tree the page reports standing near, which then burns as a fire of its own', () => {
    let world = calm({ ...arrived(), nextId: 600 })
    world = {
      ...world,
      sites: world.sites.map((s) => ({
        ...s,
        fires: [{ id: 501, at: [0, 0, 0], radius: 2, fuel: 60 }],
      })),
    }
    const tree = { id: 't:x:y:z', at: [2.5, 0, 0] as V3, size: 1 }
    let caught = false
    for (let k = 0; k < 8 && !caught; k += 1) {
      const step = simulate(world, day([30, 0, 0], { trees: [tree] }))
      world = step.world
      caught = world.removed.includes(tree.id)
    }
    expect(caught).toBe(true)
    expect(world.sites[0]?.fires.length).toBeGreaterThanOrEqual(1)
  })

  it('does not burn a new tree by dropping the earliest removal', () => {
    const tree = { id: 't:near', at: [2.5, 0, 0] as V3, size: 1 }
    let tick = 0
    while (hashUnit(`${SEED}:${String(tick)}:${tree.id}`) > 0.12) tick += 1
    expect(tick).toBeLessThan(80)
    const earliest = 't:earliest'
    const removed = [earliest]
    for (let i = 1; i < LIMITS.removed; i += 1) removed.push(`t:${i.toString(36)}`)
    const base = calm({ ...arrived(), nextId: 600, time: tick * 0.25, removed })
    const lit = {
      ...base,
      sites: base.sites.map((s) => ({
        ...s,
        fires: [{ id: 501, at: [0, 0, 0] as V3, radius: 2, fuel: 60 }],
      })),
    }
    const held = simulate(lit, day([30, 0, 0], { seconds: 0.25, trees: [tree] }))
    expect(held.world.removed).toEqual(removed)
    expect(held.events.some((e) => e.startsWith('burnt:'))).toBe(false)
    const room = removed.slice(0, LIMITS.removed - 1)
    const open = simulate(
      { ...lit, removed: room },
      day([30, 0, 0], { seconds: 0.25, trees: [tree] }),
    )
    expect(open.world.removed[0]).toBe(earliest)
    expect(open.world.removed).toContain(tree.id)
    expect(open.world.removed).toHaveLength(LIMITS.removed)
    expect(open.events).toContain(`burnt:${tree.id}`)
  })
})

describe('determinism and bounds', () => {
  it('the same request gives the same world', () => {
    const world = arrived()
    expect(simulate(world, day([3, 0, 3]))).toEqual(simulate(world, day([3, 0, 3])))
  })

  it('refuses a batch longer than the limit and malformed conditions', () => {
    expect(parseConditions({ ...day(), seconds: MAX_BATCH + 1 })).toBeUndefined()
    expect(parseConditions({ ...day(), at: [0, 0] })).toBeUndefined()
    expect(
      parseConditions({
        ...day(),
        trees: new Array(49).fill({ id: 't:a', at: [0, 0, 0], size: 1 }),
      }),
    ).toBeUndefined()
    expect(parseConditions(day())).toEqual(day())
  })
})
