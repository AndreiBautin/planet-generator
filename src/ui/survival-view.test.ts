import { describe, expect, it } from 'vitest'

import { act } from '@/game/act'
import { unit3, type V3 } from '@/game/frame'
import { BUILDABLE, PIECE_SPECS, RECIPES, STACK_LIMIT, type Item } from '@/game/items'
import { newWorld, type World } from '@/game/world'

import {
  buildIndex,
  buildRows,
  costParts,
  craftRows,
  craftSummary,
  goalView,
  itemLabel,
  packEntries,
  packText,
  promptView,
  serverView,
  vital,
  vitals,
} from './survival-view'

const SEED = '83tzj46'
const ANCHOR: V3 = unit3([0.3, 0.8, 0.5])

function arrived(): World {
  const result = act(newWorld(SEED), [0, 0, 0], { kind: 'arrive', anchor: ANCHOR })
  if (!result.ok) throw new Error('could not arrive')
  return result.world
}

const give = (world: World, items: World['inventory']): World => ({
  ...world,
  inventory: { ...world.inventory, ...items },
})

const row = (world: World | undefined, makes: string) => {
  const found = craftRows(world).find((r) => r.makes === makes)
  if (found === undefined) throw new Error(`no ${makes}`)
  return found
}

describe('the craft panel', () => {
  it('shows what each recipe takes beside what is carried', () => {
    const world = give(arrived(), { wood: 5, stone: 1 })
    expect(row(world, 'axe').parts).toEqual([
      { item: 'wood', label: 'wood', need: 3, have: 5, short: 0 },
      { item: 'stone', label: 'stone', need: 2, have: 1, short: 1 },
      { item: 'fiber', label: 'fibre', need: 2, have: 0, short: 2 },
    ])
    expect(row(world, 'axe').state).toBe('short')
    expect(row(world, 'axe').reason).toBe('Need 1 stone, 2 fibre more')
  })

  it('names the plain tool an upgrade waits on, before what it costs', () => {
    const rich = give(arrived(), { wood: 50, stone: 50, fiber: 50 })
    expect(row(rich, 'sharp-axe')).toMatchObject({
      state: 'locked',
      reason: 'Make the stone axe first',
    })
    expect(row(give(rich, { axe: 1 }), 'sharp-axe').state).toBe('ready')
    expect(row(give(rich, { axe: 1 }), 'axe')).toMatchObject({ state: 'made' })
  })

  it('reads an empty pack, and no world, as nothing ready', () => {
    expect(craftRows(undefined).every((r) => r.state !== 'ready')).toBe(true)
    expect(craftSummary(craftRows(undefined))).toBe('Nothing ready to make')
    const rich = give(arrived(), { wood: 50, stone: 50, fiber: 50 })
    expect(craftSummary(craftRows(rich))).toBe('3 ready to make')
  })

  it('agrees with the server on every recipe, for packs from empty to plenty', () => {
    const packs: World['inventory'][] = [
      {},
      { wood: 3, stone: 2, fiber: 2 },
      { wood: 3, stone: 2, fiber: 1 },
      { wood: 4, stone: 1, fiber: 1 },
      { wood: 50, stone: 50, fiber: 50 },
      { wood: 50, stone: 50, fiber: 50, axe: 1 },
      { wood: 4, stone: 9, fiber: 4, axe: 1, pick: 1 },
      { wood: 4, stone: 10, fiber: 4, pick: 1, 'sharp-pick': 1 },
    ]
    const base = arrived()
    for (const pack of packs) {
      const world = { ...base, inventory: pack }
      for (const recipe of RECIPES) {
        const server = act(world, world.player.at, { kind: 'craft', makes: recipe.makes })
        const shown = row(world, recipe.makes)
        expect([recipe.makes, shown.state === 'ready']).toEqual([recipe.makes, server.ok])
        if (shown.state === 'made') expect(server.reason).toBe('Already made')
        if (shown.state === 'locked') expect(server.reason).toBe('Needs the plain one first')
        if (shown.state === 'short') expect(server.reason).toBe('Not enough')
      }
    }
  })
})

describe('the build palette', () => {
  it('lists every buildable piece in the build tool’s order, with its real cost', () => {
    const rows = buildRows(give(arrived(), { wood: 4 }))
    expect(rows.map((r) => r.kind)).toEqual(BUILDABLE)
    expect(rows.map((r) => r.index)).toEqual(BUILDABLE.map((_, i) => i))
    for (const r of rows) {
      expect(r.label).toBe(PIECE_SPECS[r.kind].label)
      expect(Object.fromEntries(r.parts.map((p) => [p.item, p.need]))).toEqual(
        PIECE_SPECS[r.kind].cost,
      )
      expect(r.role).not.toBe('')
    }
    expect(rows.find((r) => r.kind === 'wall')).toMatchObject({ ready: true })
    expect(rows.find((r) => r.kind === 'bed')).toMatchObject({
      ready: false,
      reason: 'Need 6 fibre more',
    })
    expect(rows).not.toContainEqual(expect.objectContaining({ kind: 'ice' }))
  })

  it('folds a turned build tool back onto the palette', () => {
    expect(buildIndex(0)).toBe(0)
    expect(buildIndex(BUILDABLE.length + 2)).toBe(2)
    expect(buildIndex(-1)).toBe(BUILDABLE.length - 1)
  })
})

describe('vitals', () => {
  it('rounds and clamps, and says what a low one means', () => {
    expect(vital('health', 100.4)).toMatchObject({ value: 100, level: 'ok', note: '' })
    expect(vital('hunger', 20)).toMatchObject({ level: 'low', note: 'Hungry · Q eats' })
    expect(vital('warmth', 3)).toMatchObject({
      level: 'critical',
      note: 'Freezing · find fire or shelter',
    })
    expect(vital('energy', -5).value).toBe(0)
    expect(vital('energy', Number.NaN).value).toBe(0)
    expect(vitals(arrived(), 42).map((v) => v.label)).toEqual([
      'Health',
      'Food',
      'Warmth',
      'Energy',
    ])
  })
})

describe('the pack', () => {
  it('lists resources with counts and tools by name, in a fixed order', () => {
    const world = give(arrived(), { stone: 2, wood: 1, axe: 1, berry: STACK_LIMIT })
    const entries = packEntries(world)
    expect(entries.map((e) => e.item)).toEqual(['wood', 'stone', 'berry', 'axe'])
    expect(entries.find((e) => e.item === 'berry')?.full).toBe(true)
    expect(entries.find((e) => e.item === 'axe')).toMatchObject({ tool: true, full: false })
    expect(packText(entries)).toBe('wood 1 · stone 2 · berries 250 · axe')
    expect(packText(packEntries(arrived()))).toBe('Empty-handed')
  })

  it('names every item', () => {
    const items: Item[] = ['fiber', 'meat', 'cooked', 'sharp-pick']
    expect(items.map(itemLabel)).toEqual(['fibre', 'raw meat', 'cooked meat', 'keen pick'])
    expect(costParts(undefined, { wood: 2 })).toEqual([
      { item: 'wood', label: 'wood', need: 2, have: 0, short: 2 },
    ])
  })
})

describe('goals', () => {
  it('opens with three steps, the first unmet one saying what to do', () => {
    const view = goalView(arrived())
    expect(view.heading).toBe('First steps · 0 of 3')
    expect(view.lines.map((l) => l.id)).toEqual(['tool', 'shelter', 'night'])
    expect(view.lines[0]?.hint).toBe(
      '4 wood, 1 stone, 1 fibre more for a shovel · trees, bushes, stones',
    )
    expect(view.lines[1]?.hint).toBe('')
  })

  it('points at Craft once a tool can be made, then at building shelter', () => {
    const ready = give(arrived(), { wood: 4, stone: 1, fiber: 1 })
    expect(goalView(ready).lines[0]?.hint).toBe('Tab opens Craft · shovel is ready')
    const made = { ...give(arrived(), { axe: 1 }), goals: ['tool'] }
    const view = goalView(made)
    expect(view.heading).toBe('First steps · 1 of 3')
    expect(view.lines[0]).toMatchObject({ done: true, hint: '' })
    expect(view.lines[1]?.hint).toBe('Build 2 walls and a roof · key 2 builds')
  })

  it('counts what is already built toward shelter', () => {
    let world: World = { ...give(arrived(), { wood: 40, fiber: 10 }), goals: ['tool'] }
    const build = (piece: 'floor' | 'wall' | 'roof', at: V3, yaw = 0): void => {
      const result = act(world, [6, 0, 0], { kind: 'build', piece, at, yaw })
      if (!result.ok) throw new Error(result.reason)
      world = result.world
    }
    build('wall', [0, 0.2, 1.5])
    expect(goalView(world).lines[1]?.hint).toBe('Build 1 wall and a roof · key 2 builds')
    build('wall', [-1.5, 0.2, 0], Math.PI / 2)
    build('roof', [0, 3.2, 0])
    expect(goalView(world).lines[1]?.hint).toBe('Stand under the roof, between two walls')
    expect(goalView({ ...world, goals: ['tool', 'shelter'] }).lines[2]?.hint).toMatch(/dawn/)
  })

  it('then offers only the optional goals still open, without pressing them', () => {
    const world = { ...arrived(), goals: ['tool', 'shelter', 'night', 'keen'] }
    const view = goalView(world)
    expect(view.heading).toBe('Settled in · optional, 1 of 5')
    expect(view.lines.every((l) => l.optional && !l.done && l.hint === '')).toBe(true)
    expect(view.lines.map((l) => l.id)).not.toContain('keen')
    const all = ['tool', 'shelter', 'night', 'keen', 'hearth', 'cave', 'adept', 'wander']
    expect(goalView({ ...world, goals: all })).toEqual({ heading: 'Every goal met', lines: [] })
  })
})

describe('the prompt', () => {
  it('splits what is aimed at from what each input does', () => {
    expect(promptView('Tree · click to fell (axe)')).toEqual({
      subject: 'Tree',
      actions: [{ key: 'Click', text: 'fell (axe)' }],
    })
    expect(promptView('Click to dig · right-click to fill (1 stone)')).toEqual({
      subject: '',
      actions: [
        { key: 'Click', text: 'dig' },
        { key: 'Right-click', text: 'fill (1 stone)' },
      ],
    })
    expect(promptView('Click or E to pick up').actions).toEqual([
      { key: 'Click / E', text: 'pick up' },
    ])
    expect(
      promptView('Floor (3 wood) · click to build · R next piece · right-click take down'),
    ).toEqual({
      subject: 'Floor (3 wood)',
      actions: [
        { key: 'Click', text: 'build' },
        { key: 'R', text: 'next piece' },
        { key: 'Right-click', text: 'take down' },
      ],
    })
  })

  it('keeps a plain sentence whole, and an empty prompt empty', () => {
    expect(promptView('Aim at the ground to dig')).toEqual({
      subject: '',
      actions: [{ key: '', text: 'Aim at the ground to dig' }],
    })
    expect(promptView('')).toEqual({ subject: '', actions: [] })
  })
})

describe('the server line', () => {
  it('says each state plainly and marks only a lost server as a warning', () => {
    expect(serverView('ready')).toEqual({ text: 'Server ready', tone: 'ok' })
    expect(serverView('waiting').tone).toBe('busy')
    expect(serverView('idle').text).toBe('Server not checked')
    expect(serverView('offline')).toEqual({
      text: 'Server unreachable — actions wait, nothing is lost',
      tone: 'warn',
    })
  })
})
