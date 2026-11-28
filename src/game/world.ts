import { isItem, isPieceKind, ITEMS, STACK_LIMIT, type Item, type PieceKind } from './items'
import { POWERS, type Power } from './powers'
import type { V3 } from './frame'

/**
 * A survivor's world: everything the browser keeps for one planet, and
 * everything a request to the server carries. The server holds nothing
 * between requests; it reads this, checks it, changes it and sends it back.
 *
 * Positions are metres in a camp's own frame (frame.ts). A world has a few
 * camps, each where a drop landed far from the others; what was built,
 * dug, dropped and roams is the camp's. Resources taken (trees felled, rocks
 * broken) are the world's, by id, and never come back on a reload.
 */
export const WORLD_VERSION = 1

export const LIMITS = {
  sites: 4,
  pieces: 160,
  drops: 64,
  edits: 192,
  fires: 32,
  creatures: 10,
  removed: 4000,
  picked: 240,
  bags: 4,
  damage: 64,
  goals: 16,
  /** How far from its anchor a camp reaches, metres. */
  campRadius: 160,
  /** How far apart two camps' anchors must be, metres; a drop nearer joins the camp. */
  campSpacing: 400,
} as const

export type CreatureKind = 'skitter' | 'grazer' | 'stalker'
type Mood = 'calm' | 'flee' | 'alert' | 'charge' | 'hunt' | 'stunned' | 'dead'

export interface Piece {
  readonly id: number
  readonly kind: PieceKind
  readonly at: V3
  /** Turn about the vertical, radians. */
  readonly yaw: number
  readonly hp: number
  /** Seconds it has been burning; 0 when not. */
  readonly burning: number
  /** World time an ice slab melts at; 0 for anything else. */
  readonly melts: number
}

export interface Drop {
  readonly id: number
  readonly item: Item
  readonly count: number
  readonly at: V3
}

export interface Bag {
  readonly id: number
  readonly at: V3
  readonly site: number
  readonly items: Readonly<Partial<Record<Item, number>>>
}

export interface Edit {
  readonly at: V3
  readonly radius: number
  readonly op: 'dig' | 'fill'
}

export interface Fire {
  readonly id: number
  readonly at: V3
  readonly radius: number
  /** Seconds left. */
  readonly fuel: number
}

export interface Creature {
  readonly id: number
  readonly kind: CreatureKind
  /** x and z are the server's; y is whatever the page last put it on. */
  readonly at: V3
  readonly heading: number
  readonly hp: number
  readonly mood: Mood
  readonly home: readonly [number, number]
  /** Seconds left in the current mood, or until it comes back if dead. */
  readonly timer: number
  /** Seconds until it may strike again. */
  readonly cooldown: number
}

export interface Site {
  readonly id: number
  /** Unit direction of the camp's origin on the planet. */
  readonly anchor: V3
  readonly pieces: readonly Piece[]
  readonly drops: readonly Drop[]
  readonly edits: readonly Edit[]
  readonly fires: readonly Fire[]
  readonly creatures: readonly Creature[]
  /** Work done on a tree or rock not yet down, by id. */
  readonly damage: readonly (readonly [string, number])[]
}

interface Player {
  readonly at: V3
  readonly health: number
  readonly hunger: number
  readonly warmth: number
  readonly energy: number
  readonly dead: boolean
  readonly sheltered: boolean
}

export interface World {
  readonly v: typeof WORLD_VERSION
  readonly seed: string
  /** Bumped on every change the server makes. */
  readonly rev: number
  /** Simulated seconds since the world was first visited. */
  readonly time: number
  readonly nextId: number
  /** Index of the camp the survivor is at, or -1 before the first drop. */
  readonly here: number
  readonly sites: readonly Site[]
  readonly player: Player
  readonly inventory: Readonly<Partial<Record<Item, number>>>
  readonly removed: readonly string[]
  /** Bushes stripped, and when: they grow back. */
  readonly picked: readonly (readonly [string, number])[]
  readonly bags: readonly Bag[]
  readonly powers: Readonly<Record<Power, number>>
  readonly goals: readonly string[]
  readonly nights: number
  readonly deaths: number
  /** Whether the last simulated moment was night, to count nights survived. */
  readonly wasNight: boolean
}

export function newWorld(seed: string): World {
  return {
    v: WORLD_VERSION,
    seed,
    rev: 0,
    time: 0,
    nextId: 1,
    here: -1,
    sites: [],
    player: {
      at: [0, 0, 0],
      health: 100,
      hunger: 85,
      warmth: 80,
      energy: 100,
      dead: false,
      sheltered: false,
    },
    inventory: {},
    removed: [],
    picked: [],
    bags: [],
    powers: { tk: 0, fire: 0, ice: 0, flight: 0 },
    goals: [],
    nights: 0,
    deaths: 0,
    wasNight: false,
  }
}

// ---------------------------------------------------------------------------
// Reading a world back, from storage or a request: total, and strict. A
// world that does not fit the rules is refused whole, never half-mended,
// so a bad save cannot become a bad world quietly.

const SEED = /^[23456789abcdefghjkmnpqrstuvwxyz]{7}$/
const ID = /^[a-z]:[0-9a-z:-]{1,40}$/
const COORD = 5000

type Reader<T> = (value: unknown) => T | undefined

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined

const finite = (value: unknown, low: number, high: number): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high
    ? value
    : undefined

const integer = (value: unknown, low: number, high: number): number | undefined => {
  const n = finite(value, low, high)
  return n !== undefined && Number.isInteger(n) ? n : undefined
}

const boolean = (value: unknown): boolean | undefined =>
  typeof value === 'boolean' ? value : undefined

export const readV3 = (value: unknown, bound = COORD): V3 | undefined => {
  if (!Array.isArray(value) || value.length !== 3) return undefined
  const [x, y, z] = value.map((n) => finite(n, -bound, bound))
  return x === undefined || y === undefined || z === undefined ? undefined : [x, y, z]
}

export const readUnit = (value: unknown): V3 | undefined => {
  const v = readV3(value, 1.01)
  if (v === undefined) return undefined
  const length = Math.hypot(v[0], v[1], v[2])
  return Math.abs(length - 1) < 1e-3 ? v : undefined
}

export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value)

function list<T>(value: unknown, cap: number, read: Reader<T>): T[] | undefined {
  if (!Array.isArray(value) || value.length > cap) return undefined
  const out: T[] = []
  for (const entry of value) {
    const read1 = read(entry)
    if (read1 === undefined) return undefined
    out.push(read1)
  }
  return out
}

function readItems(value: unknown): Partial<Record<Item, number>> | undefined {
  const r = record(value)
  if (r === undefined) return undefined
  const out: Partial<Record<Item, number>> = {}
  for (const [key, count] of Object.entries(r)) {
    if (!isItem(key)) return undefined
    const n = integer(count, 0, STACK_LIMIT)
    if (n === undefined) return undefined
    if (n > 0) out[key] = n
  }
  return out
}

const readPiece: Reader<Piece> = (value) => {
  const r = record(value)
  if (r === undefined || !isPieceKind(r.kind)) return undefined
  const id = integer(r.id, 1, 1e9)
  const at = readV3(r.at)
  const yaw = finite(r.yaw, -100, 100)
  const hp = finite(r.hp, 0, 1000)
  const burning = finite(r.burning, 0, 1e6)
  const melts = finite(r.melts, 0, 1e12)
  if (
    id === undefined ||
    at === undefined ||
    yaw === undefined ||
    hp === undefined ||
    burning === undefined ||
    melts === undefined
  )
    return undefined
  return { id, kind: r.kind, at, yaw, hp, burning, melts }
}

const readDrop: Reader<Drop> = (value) => {
  const r = record(value)
  if (r === undefined || !isItem(r.item)) return undefined
  const id = integer(r.id, 1, 1e9)
  const count = integer(r.count, 1, STACK_LIMIT)
  const at = readV3(r.at)
  if (id === undefined || count === undefined || at === undefined) return undefined
  return { id, item: r.item, count, at }
}

const readBag: Reader<Bag> = (value) => {
  const r = record(value)
  if (r === undefined) return undefined
  const id = integer(r.id, 1, 1e9)
  const at = readV3(r.at)
  const site = integer(r.site, 0, LIMITS.sites - 1)
  const items = readItems(r.items)
  if (id === undefined || at === undefined || site === undefined || items === undefined)
    return undefined
  return { id, at, site, items }
}

const readEdit: Reader<Edit> = (value) => {
  const r = record(value)
  if (r === undefined || (r.op !== 'dig' && r.op !== 'fill')) return undefined
  const at = readV3(r.at)
  const radius = finite(r.radius, 0.2, 4)
  if (at === undefined || radius === undefined) return undefined
  return { at, radius, op: r.op }
}

const readFire: Reader<Fire> = (value) => {
  const r = record(value)
  if (r === undefined) return undefined
  const id = integer(r.id, 1, 1e9)
  const at = readV3(r.at)
  const radius = finite(r.radius, 0.1, 10)
  const fuel = finite(r.fuel, 0, 600)
  if (id === undefined || at === undefined || radius === undefined || fuel === undefined)
    return undefined
  return { id, at, radius, fuel }
}

const KINDS: readonly CreatureKind[] = ['skitter', 'grazer', 'stalker']
const MOODS: readonly Mood[] = ['calm', 'flee', 'alert', 'charge', 'hunt', 'stunned', 'dead']

const readCreature: Reader<Creature> = (value) => {
  const r = record(value)
  if (r === undefined) return undefined
  const kind = KINDS.find((k) => k === r.kind)
  const mood = MOODS.find((m) => m === r.mood)
  const id = integer(r.id, 1, 1e9)
  const at = readV3(r.at)
  const heading = finite(r.heading, -100, 100)
  const hp = finite(r.hp, 0, 500)
  const timer = finite(r.timer, 0, 1e5)
  const cooldown = finite(r.cooldown, 0, 100)
  const home = Array.isArray(r.home) && r.home.length === 2 ? r.home : undefined
  const hx = finite(home?.[0], -COORD, COORD)
  const hz = finite(home?.[1], -COORD, COORD)
  if (
    kind === undefined ||
    mood === undefined ||
    id === undefined ||
    at === undefined ||
    heading === undefined ||
    hp === undefined ||
    timer === undefined ||
    cooldown === undefined ||
    hx === undefined ||
    hz === undefined
  )
    return undefined
  return { id, kind, at, heading, hp, mood, home: [hx, hz], timer, cooldown }
}

const readDamage: Reader<readonly [string, number]> = (value) => {
  if (!Array.isArray(value) || value.length !== 2 || !isId(value[0])) return undefined
  const n = finite(value[1], 0, 1000)
  return n === undefined ? undefined : [value[0], n]
}

/** Regrowth timestamps use the world's time range, rather than a damage amount. */
const readPicked: Reader<readonly [string, number]> = (value) => {
  if (!Array.isArray(value) || value.length !== 2 || !isId(value[0])) return undefined
  const time = finite(value[1], 0, 1e10)
  return time === undefined ? undefined : [value[0], time]
}

const readSite: Reader<Site> = (value) => {
  const r = record(value)
  if (r === undefined) return undefined
  const id = integer(r.id, 0, LIMITS.sites - 1)
  const anchor = readUnit(r.anchor)
  const pieces = list(r.pieces, LIMITS.pieces, readPiece)
  const drops = list(r.drops, LIMITS.drops, readDrop)
  const edits = list(r.edits, LIMITS.edits, readEdit)
  const fires = list(r.fires, LIMITS.fires, readFire)
  const creatures = list(r.creatures, LIMITS.creatures, readCreature)
  const damage = list(r.damage, LIMITS.damage, readDamage)
  if (
    id === undefined ||
    anchor === undefined ||
    pieces === undefined ||
    drops === undefined ||
    edits === undefined ||
    fires === undefined ||
    creatures === undefined ||
    damage === undefined
  )
    return undefined
  return { id, anchor, pieces, drops, edits, fires, creatures, damage }
}

const readPlayer: Reader<Player> = (value) => {
  const r = record(value)
  if (r === undefined) return undefined
  const at = readV3(r.at)
  const health = finite(r.health, 0, 100)
  const hunger = finite(r.hunger, 0, 100)
  const warmth = finite(r.warmth, 0, 100)
  const energy = finite(r.energy, 0, 100)
  const dead = boolean(r.dead)
  const sheltered = boolean(r.sheltered)
  if (
    at === undefined ||
    health === undefined ||
    hunger === undefined ||
    warmth === undefined ||
    energy === undefined ||
    dead === undefined ||
    sheltered === undefined
  )
    return undefined
  return { at, health, hunger, warmth, energy, dead, sheltered }
}

const readPowers = (value: unknown): Record<Power, number> | undefined => {
  const r = record(value)
  if (r === undefined) return undefined
  const out: Record<Power, number> = { tk: 0, fire: 0, ice: 0, flight: 0 }
  for (const power of POWERS) {
    const xp = finite(r[power], 0, 1e7)
    if (xp === undefined) return undefined
    out[power] = xp
  }
  return out
}

/** A world read back, or nothing if anything in it breaks the rules. */
export function parseWorld(value: unknown): World | undefined {
  const r = record(value)
  if (r === undefined || r.v !== WORLD_VERSION) return undefined
  if (typeof r.seed !== 'string' || !SEED.test(r.seed)) return undefined
  const rev = integer(r.rev, 0, 1e12)
  const time = finite(r.time, 0, 1e10)
  const nextId = integer(r.nextId, 1, 1e9)
  const sites = list(r.sites, LIMITS.sites, readSite)
  const here = integer(r.here, -1, LIMITS.sites - 1)
  const player = readPlayer(r.player)
  const inventory = readItems(r.inventory)
  const removed = list(r.removed, LIMITS.removed, (v) => (isId(v) ? v : undefined))
  const picked = list(r.picked, LIMITS.picked, readPicked)
  const bags = list(r.bags, LIMITS.bags, readBag)
  const powers = readPowers(r.powers)
  const goals = list(r.goals, LIMITS.goals, (v) =>
    typeof v === 'string' && /^[a-z-]{1,24}$/.test(v) ? v : undefined,
  )
  const nights = integer(r.nights, 0, 1e7)
  const deaths = integer(r.deaths, 0, 1e7)
  const wasNight = boolean(r.wasNight)
  if (
    rev === undefined ||
    time === undefined ||
    nextId === undefined ||
    sites === undefined ||
    here === undefined ||
    player === undefined ||
    inventory === undefined ||
    removed === undefined ||
    picked === undefined ||
    bags === undefined ||
    powers === undefined ||
    goals === undefined ||
    nights === undefined ||
    deaths === undefined ||
    wasNight === undefined
  )
    return undefined
  if (here >= sites.length) return undefined
  // Ids are handed out by the world, so none may reach its counter.
  const ids = [
    ...sites.flatMap((s) => [
      ...s.pieces.map((p) => p.id),
      ...s.drops.map((d) => d.id),
      ...s.fires.map((f) => f.id),
      ...s.creatures.map((c) => c.id),
    ]),
    ...bags.map((b) => b.id),
  ]
  if (ids.some((id) => id >= nextId)) return undefined
  if (new Set(ids).size !== ids.length) return undefined
  if (sites.some((s, k) => s.id !== k)) return undefined
  return {
    v: WORLD_VERSION,
    seed: r.seed,
    rev,
    time,
    nextId,
    here,
    sites,
    player,
    inventory,
    removed,
    picked,
    bags,
    powers,
    goals,
    nights,
    deaths,
    wasNight,
  }
}

/** How many of an item the survivor holds. */
export const countOf = (world: World, item: Item): number => world.inventory[item] ?? 0

/** The tools held, as a set. */
export const toolsOf = (world: World): ReadonlySet<Item> =>
  new Set(ITEMS.filter((item) => countOf(world, item) > 0))
