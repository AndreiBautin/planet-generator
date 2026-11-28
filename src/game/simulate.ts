import { hashUnit, type TreeRef } from './act'
import type { V3 } from './frame'
import { settleGoals } from './goals'
import { PIECE_SPECS } from './items'
import { CREATURES } from './layout'
import { ENERGY_REGEN, flightDrain, levelOf, MAX_ENERGY } from './powers'
import { boxDistance, fireNear, shelteredAt } from './shape'
import {
  LIMITS,
  type Bag,
  type Creature,
  type Fire,
  type Piece,
  type Site,
  type World,
} from './world'

/**
 * Time passing in a camp, a bounded batch at a time: hunger, warmth and
 * health; energy coming back or spent in flight; the creatures going about
 * their business; fire spreading and burning out; ice melting; and death.
 *
 * The page asks for a batch about once a second with the seconds that went
 * by (at most `MAX_BATCH`), and animates towards the answer. It says what
 * only it can see — the sun over the camp, the rain, the trees standing
 * near the fires — and the server does the rest. Fixed steps, no clock:
 * the same request always gives the same world.
 */
export const MAX_BATCH = 12
const STEP = 0.25

export interface Conditions {
  /** Seconds since the last batch, at most `MAX_BATCH`. */
  readonly seconds: number
  /** Where the survivor stands now. */
  readonly at: V3
  /** Of those seconds, how many were spent flying. */
  readonly flying: number
  /** The sun's height over the camp, −1 to 1: below 0 is night. */
  readonly sun: number
  /** How hard it is raining, 0 to 1. */
  readonly rain: number
  /** Trees standing near any fire, for it to spread to. */
  readonly trees: readonly TreeRef[]
}

export interface SimResult {
  readonly world: World
  readonly events: readonly string[]
}

const flat = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[2] - b[2])
const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const clamp = (v: number, low: number, high: number): number => Math.min(high, Math.max(low, v))

/** Seconds from full to empty: hunger is gentle. */
const HUNGER_SECONDS = 2700
const NIGHT = -0.05

/** One deterministic draw for a step and a thing. */
const draw = (world: World, tick: number, what: string): number =>
  hashUnit(`${world.seed}:${String(tick)}:${what}`)

export function simulate(start: World, conditions: Conditions): SimResult {
  const events: string[] = []
  const seconds = clamp(conditions.seconds, 0, MAX_BATCH)
  const steps = Math.floor(seconds / STEP + 1e-9)
  let world: World = { ...start, player: { ...start.player, at: conditions.at } }
  const flyShare = seconds > 0 ? clamp(conditions.flying / seconds, 0, 1) : 0
  for (let k = 0; k < steps; k += 1) {
    world = step(world, conditions, flyShare, events)
  }
  const goals = settleGoals({ ...world, rev: world.rev + 1 })
  return { world: goals.world, events: [...events, ...goals.met.map((g) => `goal:${g}`)] }
}

function step(world: World, c: Conditions, flyShare: number, events: string[]): World {
  const h = STEP
  const tick = Math.round(world.time / STEP)
  const time = world.time + h
  const site = world.sites[world.here]
  let next: World = { ...world, time }
  if (site === undefined) return next
  const night = c.sun < NIGHT
  let player = next.player
  if (!player.dead) {
    const sheltered = shelteredAt(site.pieces, player.at)
    const warmed =
      fireNear(site.pieces, player.at, 4.5) ||
      site.fires.some((f) => distance(f.at, player.at) < f.radius + 3)
    // Energy: back while not flying; flight draws it down by its mastery.
    const drain = flightDrain(levelOf(next.powers.flight))
    const energy = clamp(
      player.energy + (1 - flyShare) * ENERGY_REGEN * h - flyShare * drain * h,
      0,
      MAX_ENERGY,
    )
    const hunger = clamp(player.hunger - (100 / HUNGER_SECONDS) * h * (1 + flyShare * 0.5), 0, 100)
    // Cold out at night, colder in the rain; shelter and a fire warm.
    let warmthRate = warmed
      ? 1.2
      : sheltered
        ? 0.6
        : night
          ? -0.22 - c.rain * 0.25
          : 0.35 - c.rain * 0.3
    if (sheltered && night && !warmed) warmthRate = 0.15
    const warmth = clamp(player.warmth + warmthRate * h, 0, 100)
    let healthRate = 0
    if (hunger < 4) healthRate -= 0.25
    if (warmth < 12) healthRate -= 0.3
    if (hunger > 35 && warmth > 35) healthRate += 0.25
    let health = clamp(player.health + healthRate * h, 0, 100)
    // Standing in a fire burns, even one's own.
    for (const fire of site.fires) {
      if (
        flat(fire.at, player.at) < fire.radius * 0.8 &&
        Math.abs(fire.at[1] - player.at[1]) < 2.5
      ) {
        health -= 7 * h
        if (tick % 4 === 0) events.push('burning')
      }
    }
    player = { ...player, energy, hunger, warmth, health: clamp(health, 0, 100), sheltered }
    next = {
      ...next,
      player,
      powers: { ...next.powers, flight: next.powers.flight + (flyShare * h) / 4 },
    }
    // A night lived through: dawn while alive.
    if (next.wasNight && !night) {
      next = { ...next, nights: next.nights + 1 }
      events.push('dawn')
    }
  }
  next = { ...next, wasNight: night }
  next = creatures(next, tick, events)
  next = burn(next, tick, c, events)
  next = melt(next)
  if (!next.player.dead && next.player.health <= 0) next = die(next, events)
  return next
}

function withSite(world: World, change: (site: Site) => Site): World {
  const site = world.sites[world.here]
  if (site === undefined) return world
  const sites = world.sites.slice()
  sites[world.here] = change(site)
  return { ...world, sites }
}

function blocked(pieces: readonly Piece[], at: V3, radius: number): boolean {
  return pieces.some(
    (p) =>
      PIECE_SPECS[p.kind].solid &&
      p.kind !== 'floor' &&
      p.kind !== 'ice' &&
      p.kind !== 'roof' &&
      boxDistance(p, [at[0], p.at[1] + 0.5, at[2]]) < radius,
  )
}

function creatures(world: World, tick: number, events: string[]): World {
  const site = world.sites[world.here]
  if (site === undefined) return world
  const h = STEP
  const player = world.player
  let bitten = 0
  const moved = site.creatures.map((creature): Creature => {
    const spec = CREATURES[creature.kind]
    const timer = Math.max(0, creature.timer - h)
    const cooldown = Math.max(0, creature.cooldown - h)
    const gap = player.dead ? Infinity : flat(creature.at, player.at)
    if (creature.mood === 'dead') {
      // Another comes back to the same ground, out of sight.
      if (timer <= 0 && gap > 40)
        return {
          ...creature,
          hp: spec.hp,
          mood: 'calm',
          at: [creature.home[0], 0, creature.home[1]],
          timer: 3,
          cooldown: 0,
        }
      return { ...creature, timer }
    }
    if (creature.mood === 'stunned') {
      return {
        ...creature,
        timer,
        cooldown,
        mood: timer > 0 ? 'stunned' : 'flee',
        ...(timer > 0 ? {} : { timer: 4 }),
      }
    }
    const fearsFire =
      fireNear(site.pieces, creature.at, 5) ||
      site.fires.some((f) => flat(f.at, creature.at) < f.radius + 4)
    const fromHome = Math.hypot(
      creature.at[0] - creature.home[0],
      creature.at[2] - creature.home[1],
    )
    let mood = creature.mood
    let heading = creature.heading
    let speed = 0
    let nextTimer = timer
    const toward = Math.atan2(player.at[2] - creature.at[2], player.at[0] - creature.at[0])
    const homeward = Math.atan2(
      creature.home[1] - creature.at[2],
      creature.home[0] - creature.at[0],
    )
    switch (creature.kind) {
      case 'skitter':
        if (gap < spec.notice || fearsFire) {
          mood = 'flee'
          nextTimer = 3
        }
        break
      case 'grazer': {
        const inside =
          Math.hypot(player.at[0] - creature.home[0], player.at[2] - creature.home[1]) < 13
        if (mood === 'charge' && (!inside || player.dead)) mood = 'calm'
        else if (mood === 'calm' && inside && gap < spec.notice) {
          mood = 'alert'
          nextTimer = 1.5
        } else if (mood === 'alert' && nextTimer <= 0) mood = inside ? 'charge' : 'calm'
        if (fearsFire && mood === 'charge') {
          mood = 'flee'
          nextTimer = 4
        }
        break
      }
      case 'stalker':
        if (fearsFire || creature.hp < spec.hp * 0.3) {
          if (mood !== 'flee') nextTimer = 8
          mood = 'flee'
        } else if (mood !== 'flee' && gap < spec.notice && !player.sheltered && !player.dead)
          mood = 'hunt'
        else if (mood === 'hunt' && (gap > spec.notice * 1.4 || player.sheltered || player.dead))
          mood = 'calm'
        break
    }
    if (mood === 'flee' && nextTimer <= 0 && !fearsFire) mood = 'calm'
    switch (mood) {
      case 'calm':
        // Wander, turning now and then, and back towards home if far.
        if (nextTimer <= 0) {
          heading =
            fromHome > 14
              ? homeward
              : heading + (draw(world, tick, `turn${String(creature.id)}`) - 0.5) * 2.4
          nextTimer = 2 + draw(world, tick, `wait${String(creature.id)}`) * 5
        }
        speed =
          draw(world, Math.floor(tick / 12), `walk${String(creature.id)}`) < 0.6 ? spec.walk : 0
        break
      case 'flee':
        heading = toward + Math.PI
        speed = spec.run
        break
      case 'alert':
        heading = toward
        speed = 0
        break
      case 'charge':
      case 'hunt':
        heading = toward
        speed = gap > spec.radius + 1 ? spec.run : 0
        if (
          gap < spec.radius + 1.1 &&
          cooldown <= 0 &&
          Math.abs(creature.at[1] - player.at[1]) < 2.5
        ) {
          bitten += spec.bite
          events.push(`bite:${String(creature.id)}:${String(spec.bite)}`)
          return { ...creature, mood, heading, timer: nextTimer, cooldown: spec.every }
        }
        break
    }
    let at: V3 = creature.at
    if (speed > 0) {
      const ahead: V3 = [
        creature.at[0] + Math.cos(heading) * speed * h,
        creature.at[1],
        creature.at[2] + Math.sin(heading) * speed * h,
      ]
      // Walls stop it; the camp's edge turns it back.
      if (
        !blocked(site.pieces, ahead, spec.radius) &&
        Math.hypot(ahead[0], ahead[2]) < LIMITS.campRadius
      )
        at = ahead
      else if (mood === 'calm') heading += Math.PI * 0.5
    }
    return { ...creature, at, heading, mood, timer: nextTimer, cooldown }
  })
  let next = withSite(world, (s) => ({ ...s, creatures: moved }))
  if (bitten > 0) {
    next = {
      ...next,
      player: { ...next.player, health: clamp(next.player.health - bitten, 0, 100) },
    }
    // A bite makes a skitter of a stalker for a while: it has had its taste.
    events.push(`hurt:${String(bitten)}`)
  }
  return next
}

function burn(world: World, tick: number, c: Conditions, events: string[]): World {
  const site = world.sites[world.here]
  if (site === undefined) return world
  const h = STEP
  if (site.fires.length === 0 && !site.pieces.some((p) => p.burning > 0)) return world
  const damp = 1 + c.rain * 3
  let nextId = world.nextId
  let removed = world.removed
  const born: Fire[] = []
  // The trees the page says stand near, catching from any fire beside them.
  for (const tree of c.trees) {
    if (removed.includes(tree.id)) continue
    const lit = site.fires.find((f) => flat(f.at, tree.at) < f.radius + 1.6 && f.fuel > 2)
    if (lit === undefined) continue
    if (draw(world, tick, tree.id) > (0.12 * h * 4) / damp) continue
    if (site.fires.length + born.length >= LIMITS.fires) break
    // A full removal list stops the spread. Forgetting an older trunk would
    // let it be felled again.
    if (removed.length >= LIMITS.removed) break
    removed = [...removed, tree.id]
    born.push({ id: nextId, at: tree.at, radius: 2.2, fuel: 22 })
    nextId += 1
    events.push(`burnt:${tree.id}`)
  }
  const fires = [...site.fires, ...born]
    .map((f) => ({ ...f, fuel: f.fuel - h * damp }))
    .filter((f) => f.fuel > 0)
  const pieces: Piece[] = []
  for (const piece of site.pieces) {
    const spec = PIECE_SPECS[piece.kind]
    if (!spec.burns) {
      pieces.push(piece)
      continue
    }
    let burning = piece.burning
    if (burning === 0) {
      // Catching from a fire or a burning neighbour, now and then.
      const near =
        fires.some((f) => distance(f.at, piece.at) < f.radius + 1) ||
        site.pieces.some(
          (o) => o.id !== piece.id && o.burning > 1 && distance(o.at, piece.at) < 3.2,
        )
      if (near && draw(world, tick, `catch${String(piece.id)}`) < (0.35 * h) / damp) burning = 0.01
    }
    if (burning > 0) {
      burning += h
      const hp = piece.hp - 4.5 * h
      if (hp <= 0) {
        events.push(`burnt-down:${String(piece.id)}`)
        continue
      }
      // Rain or a long burn puts it out.
      if (
        burning > 45 ||
        (c.rain > 0.5 && draw(world, tick, `out${String(piece.id)}`) < 0.05 * h)
      ) {
        pieces.push({ ...piece, hp, burning: 0 })
        continue
      }
      pieces.push({ ...piece, hp, burning })
      continue
    }
    pieces.push(piece)
  }
  return {
    ...world,
    nextId,
    removed,
    sites: world.sites.map((s, k) => (k === world.here ? { ...s, fires, pieces } : s)),
  }
}

function melt(world: World): World {
  const site = world.sites[world.here]
  if (site === undefined || !site.pieces.some((p) => p.kind === 'ice')) return world
  const pieces = site.pieces
    .map((p) => {
      if (p.kind !== 'ice') return p
      // Fire beside it melts it fast.
      const hot = site.fires.some((f) => distance(f.at, p.at) < f.radius + 3)
      return hot ? { ...p, melts: p.melts - STEP * 6 } : p
    })
    .filter((p) => p.kind !== 'ice' || p.melts > world.time)
  return withSite(world, (s) => ({ ...s, pieces }))
}

function die(world: World, events: string[]): World {
  const site = world.sites[world.here]
  const carried = Object.entries(world.inventory).filter(([, n]) => n > 0)
  let bags = world.bags
  let nextId = world.nextId
  if (site !== undefined && carried.length > 0) {
    // Everything carried, left where it fell, to be found once.
    const bag: Bag = { id: nextId, at: world.player.at, site: site.id, items: world.inventory }
    nextId += 1
    bags = [...bags, bag].slice(-LIMITS.bags)
  }
  events.push('died')
  return {
    ...world,
    nextId,
    bags,
    inventory: {},
    deaths: world.deaths + 1,
    player: { ...world.player, health: 0, dead: true, sheltered: false },
  }
}

/** Conditions read from a request, or nothing. */
export function parseConditions(value: unknown): Conditions | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const r = value as Record<string, unknown>
  const num = (v: unknown, low: number, high: number): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high ? v : undefined
  const seconds = num(r.seconds, 0, MAX_BATCH)
  const flying = num(r.flying, 0, MAX_BATCH)
  const sun = num(r.sun, -1, 1)
  const rain = num(r.rain, 0, 1)
  const at =
    Array.isArray(r.at) && r.at.length === 3 && r.at.every((n) => num(n, -5000, 5000) !== undefined)
      ? (r.at as unknown as V3)
      : undefined
  if (!Array.isArray(r.trees) || r.trees.length > 48) return undefined
  const trees: TreeRef[] = []
  for (const t of r.trees) {
    if (typeof t !== 'object' || t === null) return undefined
    const tr = t as Record<string, unknown>
    const tat =
      Array.isArray(tr.at) &&
      tr.at.length === 3 &&
      tr.at.every((n) => num(n, -5000, 5000) !== undefined)
        ? (tr.at as unknown as V3)
        : undefined
    const size = num(tr.size, 0.1, 3)
    if (
      typeof tr.id !== 'string' ||
      !/^t:[0-9a-z:-]{1,40}$/.test(tr.id) ||
      tat === undefined ||
      size === undefined
    )
      return undefined
    trees.push({ id: tr.id, at: tat, size })
  }
  if (
    seconds === undefined ||
    flying === undefined ||
    sun === undefined ||
    rain === undefined ||
    at === undefined
  )
    return undefined
  return { seconds, flying: Math.min(flying, seconds), sun, rain, at, trees }
}
