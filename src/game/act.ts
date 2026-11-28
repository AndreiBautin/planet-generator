import { chunksOf, MAX_CHUNKS } from './carve'
import { arcBetween, frameAt, METRE, planOf, type V3 } from './frame'
import { settleGoals } from './goals'
import {
  BUILDABLE,
  FOOD,
  isItem,
  isPieceKind,
  PIECE_SPECS,
  RECIPES,
  STACK_LIMIT,
  toolPower,
  type Cost,
  type Item,
  type PieceKind,
  type Tool,
} from './items'
import { CREATURES, creaturesFor, propById, propsOf } from './layout'
import { costOf, levelOf, MAX_ENERGY, strengthOf } from './powers'
import { boxDistance, fireNear, shelteredAt } from './shape'
import {
  countOf,
  isId,
  LIMITS,
  readUnit,
  readV3,
  toolsOf,
  type Creature,
  type Drop,
  type Edit,
  type Piece,
  type Site,
  type World,
} from './world'

/**
 * Everything a survivor can do that changes the world, decided here and
 * only here — on the server. The page sends the world it holds and one
 * command; this checks the command against the world and returns the
 * world after it, or the same world and a reason.
 *
 * What the page is trusted with, and why: where the survivor stands (its
 * physics runs on the drawn ground the server does not hold), and which
 * drawn tree a swing is at (trees are the renderer's, from the patches).
 * Both are checked for plausibility: the survivor must be inside the
 * camp, a tree's id is a direction the swing must be near.
 */
export type TreeRef = { readonly id: string; readonly at: V3; readonly size: number }

export type Command =
  | { readonly kind: 'arrive'; readonly anchor: V3 }
  | { readonly kind: 'harvest-tree'; readonly tree: TreeRef }
  | { readonly kind: 'harvest-prop'; readonly id: string; readonly y: number }
  | { readonly kind: 'pickup'; readonly id: number }
  | { readonly kind: 'recover'; readonly id: number }
  | { readonly kind: 'craft'; readonly makes: Tool }
  | { readonly kind: 'build'; readonly piece: PieceKind; readonly at: V3; readonly yaw: number }
  | { readonly kind: 'dismantle'; readonly id: number }
  | { readonly kind: 'dig'; readonly at: V3 }
  | { readonly kind: 'fill'; readonly at: V3 }
  | { readonly kind: 'eat'; readonly item: Item }
  | { readonly kind: 'cook' }
  | { readonly kind: 'attack'; readonly id: number }
  | {
      readonly kind: 'tk-move'
      readonly target: 'piece' | 'drop'
      readonly id: number
      readonly to: V3
      readonly yaw: number
    }
  | { readonly kind: 'tk-shove'; readonly id: number; readonly push: readonly [number, number] }
  | { readonly kind: 'fire'; readonly at: V3; readonly trees: readonly TreeRef[] }
  | { readonly kind: 'ice'; readonly at: V3; readonly yaw: number }
  | { readonly kind: 'sleep'; readonly sun: number }
  | { readonly kind: 'respawn' }

export interface ActResult {
  readonly ok: boolean
  readonly world: World
  readonly events: readonly string[]
  readonly reason?: string
}

/** How far a hand or tool reaches from the eye, metres. */
const REACH = 3.5
const BUILD_REACH = 9

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const finite = (value: unknown, low: number, high: number): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high
    ? value
    : undefined

const int = (value: unknown): number | undefined => {
  const n = finite(value, 1, 1e9)
  return n !== undefined && Number.isInteger(n) ? n : undefined
}

const readTree = (value: unknown): TreeRef | undefined => {
  const r = record(value)
  if (r === undefined || typeof r.id !== 'string' || !/^t:/.test(r.id) || !isId(r.id))
    return undefined
  const at = readV3(r.at)
  const size = finite(r.size, 0.1, 3)
  return at === undefined || size === undefined ? undefined : { id: r.id, at, size }
}

/** A command read from a request, or nothing if it is not one. */
export function parseCommand(value: unknown): Command | undefined {
  const r = record(value)
  if (r === undefined) return undefined
  switch (r.kind) {
    case 'arrive': {
      const anchor = readUnit(r.anchor)
      return anchor === undefined ? undefined : { kind: 'arrive', anchor }
    }
    case 'harvest-tree': {
      const tree = readTree(r.tree)
      return tree === undefined ? undefined : { kind: 'harvest-tree', tree }
    }
    case 'harvest-prop': {
      const y = finite(r.y, -5000, 5000)
      return isId(r.id) && y !== undefined ? { kind: 'harvest-prop', id: r.id, y } : undefined
    }
    case 'pickup':
    case 'recover':
    case 'dismantle':
    case 'attack': {
      const id = int(r.id)
      return id === undefined ? undefined : { kind: r.kind, id }
    }
    case 'craft': {
      const recipe = RECIPES.find((x) => x.makes === r.makes)
      return recipe === undefined ? undefined : { kind: 'craft', makes: recipe.makes }
    }
    case 'build': {
      const at = readV3(r.at)
      const yaw = finite(r.yaw, -100, 100)
      if (!isPieceKind(r.piece) || !BUILDABLE.includes(r.piece)) return undefined
      return at === undefined || yaw === undefined
        ? undefined
        : { kind: 'build', piece: r.piece, at, yaw }
    }
    case 'dig':
    case 'fill': {
      const at = readV3(r.at)
      return at === undefined ? undefined : { kind: r.kind, at }
    }
    case 'eat':
      return isItem(r.item) ? { kind: 'eat', item: r.item } : undefined
    case 'cook':
      return { kind: 'cook' }
    case 'respawn':
      return { kind: 'respawn' }
    case 'sleep': {
      const sun = finite(r.sun, -1, 1)
      return sun === undefined ? undefined : { kind: 'sleep', sun }
    }
    case 'tk-move': {
      const id = int(r.id)
      const to = readV3(r.to)
      const yaw = finite(r.yaw, -100, 100)
      if (r.target !== 'piece' && r.target !== 'drop') return undefined
      return id === undefined || to === undefined || yaw === undefined
        ? undefined
        : { kind: 'tk-move', target: r.target, id, to, yaw }
    }
    case 'tk-shove': {
      const id = int(r.id)
      const push = Array.isArray(r.push) && r.push.length === 2 ? r.push : undefined
      const px = finite(push?.[0], -1, 1)
      const pz = finite(push?.[1], -1, 1)
      return id === undefined || px === undefined || pz === undefined
        ? undefined
        : { kind: 'tk-shove', id, push: [px, pz] }
    }
    case 'fire': {
      const at = readV3(r.at)
      if (!Array.isArray(r.trees) || r.trees.length > 24) return undefined
      const trees: TreeRef[] = []
      for (const t of r.trees) {
        const tree = readTree(t)
        if (tree === undefined) return undefined
        trees.push(tree)
      }
      return at === undefined ? undefined : { kind: 'fire', at, trees }
    }
    case 'ice': {
      const at = readV3(r.at)
      const yaw = finite(r.yaw, -100, 100)
      return at === undefined || yaw === undefined ? undefined : { kind: 'ice', at, yaw }
    }
    default:
      return undefined
  }
}

// ---------------------------------------------------------------------------

const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const flat = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2])

/** The inventory with `count` more of `item`, as far as the stack allows; and how many did not fit. */
function addItem(
  inventory: Readonly<Partial<Record<Item, number>>>,
  item: Item,
  count: number,
): { readonly inventory: Partial<Record<Item, number>>; readonly left: number } {
  const have = inventory[item] ?? 0
  const room = Math.max(0, STACK_LIMIT - have)
  const taken = Math.min(room, count)
  return { inventory: { ...inventory, [item]: have + taken }, left: count - taken }
}

const PACK = 'No room to carry that'
const GROUND = 'The ground holds no more'

/** Every gained stack fits, or nothing is returned. */
function takeAll(
  inventory: World['inventory'],
  gains: readonly (readonly [Item, number])[],
): World['inventory'] | undefined {
  let next = inventory
  for (const [item, count] of gains) {
    if (count <= 0) continue
    const added = addItem(next, item, count)
    if (added.left > 0) return undefined
    next = added.inventory
  }
  return next
}

const affords = (world: World, cost: Cost): boolean =>
  Object.entries(cost).every(([item, n]) => isItem(item) && countOf(world, item) >= n)

function pay(world: World, cost: Cost): World {
  const inventory: Partial<Record<Item, number>> = {}
  for (const [item, have] of Object.entries(world.inventory)) {
    if (!isItem(item)) continue
    const left = have - (cost[item] ?? 0)
    if (left > 0) inventory[item] = left
  }
  return { ...world, inventory }
}

function withSite(world: World, change: (site: Site) => Site): World {
  const site = world.sites[world.here]
  if (site === undefined) return world
  const sites = world.sites.slice()
  sites[world.here] = change(site)
  return { ...world, sites }
}

function spend(world: World, energy: number): World {
  return { ...world, player: { ...world.player, energy: world.player.energy - energy } }
}

function drop(world: World, item: Item, count: number, at: V3): World {
  const id = world.nextId
  const piece: Drop = { id, item, count, at }
  const next = withSite({ ...world, nextId: id + 1 }, (site) => ({
    ...site,
    // At the cap the oldest drop is the one let go.
    drops: [...site.drops, piece].slice(-LIMITS.drops),
  }))
  return next
}

/** A small deterministic number from a string, 0 to 1. */
export function hashUnit(text: string): number {
  let h = 2166136261
  for (let k = 0; k < text.length; k += 1) {
    h ^= text.charCodeAt(k)
    h = Math.imul(h, 16777619)
  }
  h ^= h >>> 15
  h = Math.imul(h, 0x2c1b3c6d)
  h ^= h >>> 12
  return (h >>> 0) / 4294967296
}

const fail = (world: World, reason: string): ActResult => ({ ok: false, world, events: [], reason })

const done = (world: World, events: string[]): ActResult => {
  const goals = settleGoals({ ...world, rev: world.rev + 1 })
  return { ok: true, world: goals.world, events: [...events, ...goals.met.map((g) => `goal:${g}`)] }
}

const damageOf = (site: Site, id: string): number => site.damage.find(([k]) => k === id)?.[1] ?? 0
const setDamage = (site: Site, id: string, value: number): Site => ({
  ...site,
  damage: [...site.damage.filter(([k]) => k !== id), [id, value] as const].slice(-LIMITS.damage),
})
const clearDamage = (site: Site, id: string): Site => ({
  ...site,
  damage: site.damage.filter(([k]) => k !== id),
})

/** Seconds a stripped bush takes to grow back. */
const REGROW = 900

const FULL = 'The wilds remember no more'
const BUSHES_FULL = 'Nothing more will grow back yet'

/**
 * A felled tree, broken rock or burnt trunk never returns. At the cap the
 * command fails; an older id is not dropped to make room.
 */
function rememberRemoval(world: World, id: string): World | undefined {
  if (world.removed.includes(id)) return world
  if (world.removed.length >= LIMITS.removed) return undefined
  return { ...world, removed: [...world.removed, id] }
}

/**
 * A bush grows back after `REGROW`. An entry still inside that window stays.
 * One whose window has elapsed may be dropped so a new strip can be recorded
 * for the full interval. A list of live strips refuses.
 */
function rememberPick(
  world: World,
  id: string,
): readonly (readonly [string, number])[] | undefined {
  const kept = world.picked.filter(([key, at]) => key !== id && world.time - at < REGROW)
  if (kept.length >= LIMITS.picked) return undefined
  return [...kept, [id, world.time] as const]
}

/** Carry out one command from where the survivor stands. */
export function act(world: World, at: V3, command: Command): ActResult {
  if (command.kind === 'arrive') return arrive(world, command.anchor)
  const site = world.sites[world.here]
  if (site === undefined) return fail(world, 'Not in a camp')
  if (Math.hypot(at[0], at[2]) > LIMITS.campRadius + 20) return fail(world, 'Outside the camp')
  if (command.kind === 'respawn') return respawn(world, site)
  if (world.player.dead) return fail(world, 'Dead')
  const here: World = { ...world, player: { ...world.player, at } }
  const tools = toolsOf(here)
  switch (command.kind) {
    case 'harvest-tree': {
      const { tree } = command
      if (here.removed.includes(tree.id)) return fail(world, 'Already down')
      if (flat(tree.at, at) > REACH + 1) return fail(world, 'Too far')
      const work = damageOf(site, tree.id) + toolPower(tools, 'tree')
      const needed = 4 * tree.size
      if (work < needed) {
        return done(
          withSite(here, (s) => setDamage(s, tree.id, work)),
          [`hit:${tree.id}:${(work / needed).toFixed(2)}`],
        )
      }
      // Down: logs where it fell, towards the one who felled it.
      const toward = flat(tree.at, at) > 0.01 ? flat(tree.at, at) : 1
      const fall: V3 = [
        tree.at[0] + ((at[0] - tree.at[0]) / toward) * 1.2,
        tree.at[1] + 0.3,
        tree.at[2] + ((at[2] - tree.at[2]) / toward) * 1.2,
      ]
      const logs = Math.round(3 + tree.size * 3)
      const twigs = hashUnit(tree.id) < 0.5 ? 1 : 0
      if (site.drops.length + 1 + (twigs > 0 ? 1 : 0) > LIMITS.drops) return fail(world, GROUND)
      const felled = rememberRemoval(here, tree.id)
      if (felled === undefined) return fail(world, FULL)
      let next = withSite(felled, (s) => clearDamage(s, tree.id))
      next = drop(next, 'wood', logs, fall)
      if (twigs > 0) next = drop(next, 'fiber', twigs, fall)
      return done(next, [`felled:${tree.id}`])
    }
    case 'harvest-prop': {
      const prop = propById(propsOf(here.seed, site.id, site.anchor), command.id)
      if (prop === undefined) return fail(world, 'Nothing there')
      const where: V3 = [prop.x, command.y, prop.z]
      if (flat(where, at) > REACH + prop.size) return fail(world, 'Too far')
      if (prop.kind === 'bush') {
        const last = here.picked.find(([id]) => id === prop.id)
        if (last !== undefined && here.time - last[1] < REGROW) return fail(world, 'Bare for now')
        const berries =
          1 + Math.floor(hashUnit(`${prop.id}:${String(Math.floor(here.time / REGROW))}`) * 3)
        const inventory = takeAll(here.inventory, [
          ['fiber', 2],
          ['berry', berries],
        ])
        if (inventory === undefined) return fail(world, PACK)
        const picked = rememberPick(here, prop.id)
        if (picked === undefined) return fail(world, BUSHES_FULL)
        return done({ ...here, inventory, picked }, [
          `picked:${prop.id}`,
          'gain:fiber:2',
          `gain:berry:${String(berries)}`,
        ])
      }
      if (here.removed.includes(prop.id)) return fail(world, 'Already taken')
      if (prop.kind === 'pebble') {
        const n = prop.size > 1 ? 2 : 1
        const inventory = takeAll(here.inventory, [['stone', n]])
        if (inventory === undefined) return fail(world, PACK)
        const taken = rememberRemoval(here, prop.id)
        if (taken === undefined) return fail(world, FULL)
        return done({ ...taken, inventory }, [`took:${prop.id}`, `gain:stone:${String(n)}`])
      }
      const power = toolPower(tools, 'rock')
      if (power <= 0) return fail(world, 'Needs a pick')
      const work = damageOf(site, prop.id) + power
      const needed = 5 * prop.size
      if (work < needed)
        return done(
          withSite(here, (s) => setDamage(s, prop.id, work)),
          [`hit:${prop.id}:${(work / needed).toFixed(2)}`],
        )
      if (site.drops.length >= LIMITS.drops) return fail(world, GROUND)
      const broken = rememberRemoval(here, prop.id)
      if (broken === undefined) return fail(world, FULL)
      let next = withSite(broken, (s) => clearDamage(s, prop.id))
      next = drop(next, 'stone', Math.round(4 + prop.size * 4), [
        where[0],
        where[1] + 0.3,
        where[2],
      ])
      return done(next, [`broke:${prop.id}`])
    }
    case 'pickup': {
      const found = site.drops.find((d) => d.id === command.id)
      if (found === undefined) return fail(world, 'Gone')
      if (distance(found.at, at) > REACH + 1.5) return fail(world, 'Too far')
      const { inventory, left } = addItem(here.inventory, found.item, found.count)
      const next = withSite({ ...here, inventory }, (s) => ({
        ...s,
        drops:
          left > 0
            ? s.drops.map((d) => (d.id === found.id ? { ...d, count: left } : d))
            : s.drops.filter((d) => d.id !== found.id),
      }))
      return done(next, [`gain:${found.item}:${String(found.count - left)}`])
    }
    case 'recover': {
      const bag = here.bags.find((b) => b.id === command.id && b.site === site.id)
      if (bag === undefined) return fail(world, 'Gone')
      if (distance(bag.at, at) > REACH + 1.5) return fail(world, 'Too far')
      let inventory: Partial<Record<Item, number>> = here.inventory
      const remain: Partial<Record<Item, number>> = {}
      const gained: string[] = []
      for (const [item, n] of Object.entries(bag.items)) {
        if (!isItem(item) || n <= 0) continue
        const added = addItem(inventory, item, n)
        inventory = added.inventory
        if (added.left > 0) remain[item] = added.left
        if (added.left < n) gained.push(`gain:${item}:${String(n - added.left)}`)
      }
      if (gained.length === 0) return fail(world, PACK)
      const emptied = Object.keys(remain).length === 0
      return done(
        {
          ...here,
          inventory,
          bags: emptied
            ? here.bags.filter((b) => b.id !== bag.id)
            : here.bags.map((b) => (b.id === bag.id ? { ...b, items: remain } : b)),
        },
        emptied ? [`recovered:${String(bag.id)}`, ...gained] : gained,
      )
    }
    case 'craft': {
      const recipe = RECIPES.find((r) => r.makes === command.makes)
      if (recipe === undefined) return fail(world, 'No such thing')
      if (countOf(here, recipe.makes) > 0) return fail(world, 'Already made')
      if (recipe.needs !== undefined && countOf(here, recipe.needs) === 0)
        return fail(world, 'Needs the plain one first')
      if (!affords(here, recipe.cost)) return fail(world, 'Not enough')
      const paid = pay(here, recipe.cost)
      return done({ ...paid, inventory: addItem(paid.inventory, recipe.makes, 1).inventory }, [
        `made:${recipe.makes}`,
      ])
    }
    case 'build': {
      const spec = PIECE_SPECS[command.piece]
      if (distance(command.at, at) > BUILD_REACH) return fail(world, 'Too far')
      if (Math.hypot(command.at[0], command.at[2]) > LIMITS.campRadius)
        return fail(world, 'Outside the camp')
      if (site.pieces.length >= LIMITS.pieces) return fail(world, 'The camp holds no more')
      const clash = site.pieces.some(
        (p) =>
          p.kind === command.piece &&
          distance(p.at, command.at) < 0.4 &&
          Math.abs(Math.cos(p.yaw - command.yaw)) > 0.9,
      )
      if (clash) return fail(world, 'Already built there')
      // Not into the one building it.
      const into =
        spec.solid &&
        [0.3, 1, 1.6].some(
          (h) =>
            boxDistance({ kind: command.piece, at: command.at, yaw: command.yaw }, [
              at[0],
              at[1] + h,
              at[2],
            ]) < 0.3,
        )
      if (into) return fail(world, 'Stand clear')
      if (!affords(here, spec.cost)) return fail(world, 'Not enough')
      const id = here.nextId
      const piece: Piece = {
        id,
        kind: command.piece,
        at: command.at,
        yaw: command.yaw,
        hp: spec.hp,
        burning: 0,
        melts: 0,
      }
      const next = withSite({ ...pay(here, spec.cost), nextId: id + 1 }, (s) => ({
        ...s,
        pieces: [...s.pieces, piece],
      }))
      return done(next, [`built:${String(id)}`])
    }
    case 'dismantle': {
      const piece = site.pieces.find((p) => p.id === command.id)
      if (piece === undefined) return fail(world, 'Gone')
      if (piece.kind === 'ice') return fail(world, 'It will melt')
      if (distance(piece.at, at) > BUILD_REACH) return fail(world, 'Too far')
      const refund: (readonly [Item, number])[] = []
      for (const [item, n] of Object.entries(PIECE_SPECS[piece.kind].cost)) {
        if (isItem(item)) refund.push([item, Math.floor(n / 2)])
      }
      const inventory = takeAll(here.inventory, refund)
      if (inventory === undefined) return fail(world, PACK)
      return done(
        withSite({ ...here, inventory }, (s) => ({
          ...s,
          pieces: s.pieces.filter((p) => p.id !== piece.id),
        })),
        [`removed:${String(piece.id)}`],
      )
    }
    case 'dig':
    case 'fill': {
      if (distance(command.at, at) > REACH + 2) return fail(world, 'Too far')
      if (Math.hypot(command.at[0], command.at[2]) > LIMITS.campRadius)
        return fail(world, 'Outside the camp')
      if (site.edits.length >= LIMITS.edits)
        return fail(world, 'The ground here takes no more work')
      if (command.kind === 'fill' && countOf(here, 'stone') < 1) return fail(world, 'Needs stone')
      const radius = command.kind === 'dig' ? 0.75 + toolPower(tools, 'dig') * 0.7 : 0.9
      const edit: Edit = { at: command.at, radius, op: command.kind }
      // Only as many chunks carved as the ground can step aside for.
      if (chunksOf([...site.edits, edit]).length > MAX_CHUNKS)
        return fail(world, 'Dig nearer the ground already dug')
      const stone = command.kind === 'dig' && site.edits.length % 3 === 2
      if (stone && takeAll(here.inventory, [['stone', 1]]) === undefined) return fail(world, PACK)
      let next = command.kind === 'fill' ? pay(here, { stone: 1 }) : here
      next = withSite(next, (s) => ({ ...s, edits: [...s.edits, edit] }))
      // Every third spadeful turns up a stone.
      const events = [`${command.kind}:${radius.toFixed(2)}`]
      if (stone) {
        const carried = takeAll(next.inventory, [['stone', 1]])
        if (carried === undefined) return fail(world, PACK)
        next = { ...next, inventory: carried }
        events.push('gain:stone:1')
      }
      return done(next, events)
    }
    case 'eat': {
      const food = FOOD[command.item]
      if (food === undefined) return fail(world, 'Not food')
      if (countOf(here, command.item) < 1) return fail(world, 'None left')
      const paid = pay(here, { [command.item]: 1 })
      const player = {
        ...paid.player,
        hunger: Math.min(100, paid.player.hunger + food.hunger),
        health: Math.max(1, Math.min(100, paid.player.health + food.health)),
      }
      return done({ ...paid, player }, [`ate:${command.item}`])
    }
    case 'cook': {
      if (!fireNear(site.pieces, at, 3)) return fail(world, 'Needs a fire')
      const meat = countOf(here, 'meat')
      if (meat < 1) return fail(world, 'Nothing to cook')
      if (takeAll(here.inventory, [['cooked', meat]]) === undefined) return fail(world, PACK)
      const paid = pay(here, { meat })
      const cooked = takeAll(paid.inventory, [['cooked', meat]])
      if (cooked === undefined) return fail(world, PACK)
      return done({ ...paid, inventory: cooked }, [`cooked:${String(meat)}`])
    }
    case 'attack': {
      const creature = site.creatures.find((c) => c.id === command.id)
      if (creature === undefined || creature.mood === 'dead') return fail(world, 'Gone')
      const spec = CREATURES[creature.kind]
      if (flat(creature.at, at) > REACH + spec.radius) return fail(world, 'Too far')
      return done(...hurtCreature(here, creature, toolPower(tools, 'creature')))
    }
    case 'tk-move': {
      const level = levelOf(here.powers.tk)
      const { reach } = strengthOf('tk', level)
      const cost = costOf('tk', level)
      if (here.player.energy < cost) return fail(world, 'Not enough energy')
      if (distance(command.to, at) > reach + 2) return fail(world, 'Out of reach')
      if (Math.hypot(command.to[0], command.to[2]) > LIMITS.campRadius)
        return fail(world, 'Outside the camp')
      let next = spend(here, cost)
      next = { ...next, powers: { ...next.powers, tk: next.powers.tk + 1 } }
      if (command.target === 'piece') {
        const piece = site.pieces.find((p) => p.id === command.id)
        if (piece === undefined) return fail(world, 'Gone')
        if (distance(piece.at, at) > reach + 2) return fail(world, 'Out of reach')
        next = withSite(next, (s) => ({
          ...s,
          pieces: s.pieces.map((p) =>
            p.id === piece.id ? { ...p, at: command.to, yaw: command.yaw } : p,
          ),
        }))
      } else {
        const found = site.drops.find((d) => d.id === command.id)
        if (found === undefined) return fail(world, 'Gone')
        if (distance(found.at, at) > reach + 2) return fail(world, 'Out of reach')
        next = withSite(next, (s) => ({
          ...s,
          drops: s.drops.map((d) => (d.id === found.id ? { ...d, at: command.to } : d)),
        }))
      }
      return done(next, ['tk'])
    }
    case 'tk-shove': {
      const level = levelOf(here.powers.tk)
      const { reach, force } = strengthOf('tk', level)
      const cost = costOf('tk', level) * 1.4
      if (here.player.energy < cost) return fail(world, 'Not enough energy')
      const creature = site.creatures.find((c) => c.id === command.id)
      if (creature === undefined || creature.mood === 'dead') return fail(world, 'Gone')
      if (flat(creature.at, at) > reach) return fail(world, 'Out of reach')
      const length = Math.hypot(command.push[0], command.push[1]) || 1
      const shoved: Creature = {
        ...creature,
        at: [
          creature.at[0] + (command.push[0] / length) * force * 0.5,
          creature.at[1],
          creature.at[2] + (command.push[1] / length) * force * 0.5,
        ],
        mood: 'stunned',
        timer: 2.5,
      }
      let next = spend(here, cost)
      next = { ...next, powers: { ...next.powers, tk: next.powers.tk + 1 } }
      next = withSite(next, (s) => ({
        ...s,
        creatures: s.creatures.map((c) => (c.id === creature.id ? shoved : c)),
      }))
      const hurt = hurtCreature(next, shoved, force * 0.4)
      return done(hurt[0], ['shove', ...hurt[1]])
    }
    case 'fire': {
      const level = levelOf(here.powers.fire)
      const { reach, size, force } = strengthOf('fire', level)
      const cost = costOf('fire', level)
      if (here.player.energy < cost) return fail(world, 'Not enough energy')
      if (distance(command.at, at) > reach) return fail(world, 'Out of reach')
      if (site.fires.length >= LIMITS.fires) return fail(world, 'Enough is burning')
      const id = here.nextId
      let next = spend({ ...here, nextId: id + 1 }, cost)
      next = { ...next, powers: { ...next.powers, fire: next.powers.fire + 1 } }
      const events = [`fire:${String(id)}`]
      next = withSite(next, (s) => ({
        ...s,
        fires: [...s.fires, { id, at: command.at, radius: size, fuel: 12 + level }],
        // What burns, near enough, catches at once.
        pieces: s.pieces.map((p) =>
          PIECE_SPECS[p.kind].burns && distance(p.at, command.at) < size + 1.2 && p.burning === 0
            ? { ...p, burning: 0.01 }
            : p,
        ),
      }))
      // A tree in the blast goes up.
      for (const tree of command.trees) {
        if (next.removed.includes(tree.id)) continue
        if (flat(tree.at, command.at) > size + 1.5) continue
        const burnt = rememberRemoval(next, tree.id)
        if (burnt === undefined) break
        next = burnt
        events.push(`burnt:${tree.id}`)
      }
      // And anything living in it is hurt and runs.
      const current = next.sites[next.here]
      for (const creature of current?.creatures ?? []) {
        if (creature.mood === 'dead' || flat(creature.at, command.at) > size + 1) continue
        const hurt = hurtCreature(next, { ...creature, mood: 'flee', timer: 6 }, force)
        next = hurt[0]
        events.push(...hurt[1])
      }
      return done(next, events)
    }
    case 'ice': {
      const level = levelOf(here.powers.ice)
      const { reach, lasts } = strengthOf('ice', level)
      const cost = costOf('ice', level)
      if (here.player.energy < cost) return fail(world, 'Not enough energy')
      if (distance(command.at, at) > reach) return fail(world, 'Out of reach')
      if (Math.hypot(command.at[0], command.at[2]) > LIMITS.campRadius)
        return fail(world, 'Outside the camp')
      if (site.pieces.length >= LIMITS.pieces) return fail(world, 'The camp holds no more')
      const id = here.nextId
      let next = spend({ ...here, nextId: id + 1 }, cost)
      next = { ...next, powers: { ...next.powers, ice: next.powers.ice + 1 } }
      const slab: Piece = {
        id,
        kind: 'ice',
        at: command.at,
        yaw: command.yaw,
        hp: PIECE_SPECS.ice.hp,
        burning: 0,
        melts: here.time + lasts,
      }
      next = withSite(next, (s) => ({
        ...s,
        pieces: [...s.pieces, slab],
        // Ice puts out what burns under and beside it.
        fires: s.fires.filter((f) => flat(f.at, command.at) > 2.5),
      }))
      next = withSite(next, (s) => ({
        ...s,
        pieces: s.pieces.map((p) =>
          p.burning > 0 && distance(p.at, command.at) < 3 ? { ...p, burning: 0 } : p,
        ),
      }))
      return done(next, [`ice:${String(id)}`])
    }
    case 'sleep': {
      if (command.sun > -0.02) return fail(world, 'Sleep comes at night')
      const bed = site.pieces.find((p) => p.kind === 'bed' && distance(p.at, at) < 3)
      if (bed === undefined) return fail(world, 'Needs a bed')
      if (!shelteredAt(site.pieces, [bed.at[0], bed.at[1] + 0.3, bed.at[2]]))
        return fail(world, 'The bed needs a roof and walls')
      const threat = site.creatures.some(
        (c) =>
          c.mood !== 'dead' && (c.kind === 'stalker' || c.mood === 'charge') && flat(c.at, at) < 25,
      )
      if (threat) return fail(world, 'Something is close by')
      if (site.pieces.some((p) => p.burning > 0 && distance(p.at, at) < 12))
        return fail(world, 'Not with the shelter burning')
      const player = {
        ...here.player,
        at: [bed.at[0], bed.at[1] + 0.6, bed.at[2]] as V3,
        hunger: Math.max(10, here.player.hunger - 18),
        health: Math.min(100, here.player.health + 35),
        warmth: 100,
        energy: MAX_ENERGY,
        sheltered: true,
      }
      return done({ ...here, player, nights: here.nights + 1, wasNight: false }, ['slept'])
    }
  }
}

/** A creature hurt by `amount`: it reacts by its kind, or dies and leaves meat. */
function hurtCreature(world: World, creature: Creature, amount: number): [World, string[]] {
  const spec = CREATURES[creature.kind]
  const hp = creature.hp - amount
  if (hp <= 0) {
    let next = withSite(world, (s) => ({
      ...s,
      creatures: s.creatures.map((c) =>
        c.id === creature.id ? { ...c, hp: 0, mood: 'dead' as const, timer: 420 } : c,
      ),
    }))
    next = drop(next, 'meat', spec.meat, [creature.at[0], creature.at[1] + 0.3, creature.at[2]])
    return [next, [`killed:${String(creature.id)}`]]
  }
  const mood =
    creature.mood === 'stunned' || creature.mood === 'flee'
      ? creature.mood
      : creature.kind === 'skitter' || hp < spec.hp * 0.3
        ? 'flee'
        : 'charge'
  const next = withSite(world, (s) => ({
    ...s,
    creatures: s.creatures.map((c) =>
      c.id === creature.id
        ? { ...creature, hp, mood, timer: mood === 'stunned' ? creature.timer : 6 }
        : c,
    ),
  }))
  return [next, [`struck:${String(creature.id)}`]]
}

function arrive(world: World, anchor: V3): ActResult {
  // Into the camp the drop came down in, if it is near one.
  const near = world.sites.findIndex(
    (s) => arcBetween(s.anchor, anchor) < LIMITS.campSpacing * METRE,
  )
  if (near >= 0) {
    const site = world.sites[near]
    if (site === undefined) return fail(world, 'Not in a camp')
    const [x, z] = planOf(frameAt(site.anchor), anchor)
    if (Math.hypot(x, z) > LIMITS.campRadius) {
      return fail(world, 'Between camps: drop nearer one')
    }
    return done({ ...world, here: near, player: { ...world.player, at: [x, 0, z] } }, [
      `camp:${String(near)}`,
    ])
  }
  if (world.sites.length >= LIMITS.sites)
    return fail(world, `${String(LIMITS.sites)} camps already: drop near one of them`)
  const id = world.sites.length
  const creatures = creaturesFor(world.seed, anchor, world.nextId)
  const site: Site = {
    id,
    anchor,
    pieces: [],
    drops: [],
    edits: [],
    fires: [],
    creatures,
    damage: [],
  }
  return done(
    {
      ...world,
      nextId: world.nextId + creatures.length,
      sites: [...world.sites, site],
      here: id,
      player: { ...world.player, at: [0, 0, 0] },
    },
    [`camp:${String(id)}`, 'new-camp'],
  )
}

function respawn(world: World, site: Site): ActResult {
  if (!world.player.dead) return fail(world, 'Alive')
  const bed = site.pieces.find((p) => p.kind === 'bed')
  const at: V3 = bed === undefined ? [1.5, 0, 1.5] : [bed.at[0] + 1.4, bed.at[1] + 0.2, bed.at[2]]
  return done(
    {
      ...world,
      player: {
        at,
        health: 70,
        hunger: Math.max(50, world.player.hunger),
        warmth: 70,
        energy: MAX_ENERGY,
        dead: false,
        sheltered: false,
      },
    },
    ['respawned'],
  )
}
