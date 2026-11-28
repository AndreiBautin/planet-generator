import { GOALS } from '@/game/goals'
import {
  BUILDABLE,
  ITEMS,
  PIECE_SPECS,
  RECIPES,
  STACK_LIMIT,
  TOOLS,
  type Cost,
  type Item,
  type PieceKind,
  type Recipe,
  type Tool,
} from '@/game/items'
import { countOf, type World } from '@/game/world'

import type { Status } from './survival-api'

/**
 * What the on-foot screen says, worked out from the world and nothing
 * else: no DOM, so every word and every "can I?" is tested. The answers
 * follow the server's own rules (`game/act.ts`) in the server's order, so
 * the screen never offers what the server would refuse, nor refuses what
 * it would allow.
 */

const LABELS: Readonly<Record<Item, string>> = {
  wood: 'wood',
  stone: 'stone',
  fiber: 'fibre',
  berry: 'berries',
  meat: 'raw meat',
  cooked: 'cooked meat',
  axe: 'axe',
  pick: 'pick',
  shovel: 'shovel',
  'sharp-axe': 'keen axe',
  'sharp-pick': 'keen pick',
}

export const itemLabel = (item: Item): string => LABELS[item]

const have = (world: World | undefined, item: Item): number =>
  world === undefined ? 0 : countOf(world, item)

/** One line of a cost: what it takes, what is carried, what is missing. */
export interface CostPart {
  readonly item: Item
  readonly label: string
  readonly need: number
  readonly have: number
  readonly short: number
}

export function costParts(world: World | undefined, cost: Cost): CostPart[] {
  return ITEMS.flatMap((item) => {
    const need = cost[item]
    if (need === undefined || need <= 0) return []
    const held = have(world, item)
    return [{ item, label: itemLabel(item), need, have: held, short: Math.max(0, need - held) }]
  })
}

const shortText = (parts: readonly CostPart[]): string =>
  parts
    .filter((p) => p.short > 0)
    .map((p) => `${String(p.short)} ${p.label}`)
    .join(', ')

/** `made`: carried already; `locked`: needs the plain tool; `short`: not enough. */
type CraftState = 'ready' | 'short' | 'locked' | 'made'

export interface CraftRow {
  readonly makes: Tool
  readonly label: string
  readonly parts: readonly CostPart[]
  readonly state: CraftState
  /** Why it can or cannot be made, in the server's words where it has them. */
  readonly reason: string
}

const recipeOf = (tool: Tool): Recipe | undefined => RECIPES.find((r) => r.makes === tool)

function craftRow(world: World | undefined, recipe: Recipe): CraftRow {
  const parts = costParts(world, recipe.cost)
  const row = (state: CraftState, reason: string): CraftRow => ({
    makes: recipe.makes,
    label: recipe.label,
    parts,
    state,
    reason,
  })
  if (have(world, recipe.makes) > 0) return row('made', 'Made · carried')
  if (recipe.needs !== undefined && have(world, recipe.needs) === 0) {
    const first = recipeOf(recipe.needs)?.label ?? itemLabel(recipe.needs)
    return row('locked', `Make the ${first.toLowerCase()} first`)
  }
  const missing = shortText(parts)
  if (missing !== '') return row('short', `Need ${missing} more`)
  return row('ready', 'Ready · Enter to make')
}

export const craftRows = (world: World | undefined): CraftRow[] =>
  RECIPES.map((recipe) => craftRow(world, recipe))

/** The panel's title line: how many of its recipes can be made now. */
export function craftSummary(rows: readonly CraftRow[]): string {
  const ready = rows.filter((r) => r.state === 'ready').length
  return ready === 0 ? 'Nothing ready to make' : `${String(ready)} ready to make`
}

export interface BuildRow {
  readonly kind: PieceKind
  readonly index: number
  readonly label: string
  readonly parts: readonly CostPart[]
  readonly ready: boolean
  readonly reason: string
  readonly role: string
}

const ROLES: Readonly<Partial<Record<PieceKind, string>>> = {
  floor: 'stand on it, or roof with it',
  wall: 'two walls and a roof make shelter',
  roof: 'overhead, for shelter',
  'stone-wall': 'shelter that will not burn',
  campfire: 'warmth, cooking, keeps hunters off',
  bed: 'sleep through a sheltered night',
}

/** The build palette, in the build tool's own order (`BUILDABLE`). */
export const buildRows = (world: World | undefined): BuildRow[] =>
  BUILDABLE.map((kind, index) => {
    const parts = costParts(world, PIECE_SPECS[kind].cost)
    const missing = shortText(parts)
    return {
      kind,
      index,
      label: PIECE_SPECS[kind].label,
      parts,
      ready: missing === '',
      reason: missing === '' ? 'Enough to build' : `Need ${missing} more`,
      role: ROLES[kind] ?? '',
    }
  })

/** The index the build tool means, however far it has been turned. */
export const buildIndex = (index: number): number =>
  ((Math.trunc(index) % BUILDABLE.length) + BUILDABLE.length) % BUILDABLE.length

// --- Vitals ----------------------------------------------------------------

export type VitalKey = 'health' | 'hunger' | 'warmth' | 'energy'
type VitalLevel = 'ok' | 'low' | 'critical'

export interface Vital {
  readonly key: VitalKey
  readonly label: string
  readonly value: number
  readonly level: VitalLevel
  readonly note: string
}

const VITAL_NOTES: Readonly<Record<VitalKey, readonly [string, string]>> = {
  health: ['Hurt', 'Badly hurt'],
  hunger: ['Hungry · Q eats', 'Starving · Q eats'],
  warmth: ['Cold · find fire or shelter', 'Freezing · find fire or shelter'],
  energy: ['Energy low', 'Energy spent'],
}

const VITAL_LABELS: Readonly<Record<VitalKey, string>> = {
  health: 'Health',
  hunger: 'Food',
  warmth: 'Warmth',
  energy: 'Energy',
}

/** Every vital runs 0–100, more is better; below 35 is low, below 15 critical. */
export function vital(key: VitalKey, raw: number): Vital {
  const value = Number.isFinite(raw) ? Math.round(Math.max(0, Math.min(100, raw))) : 0
  const level: VitalLevel = value < 15 ? 'critical' : value < 35 ? 'low' : 'ok'
  const [low, critical] = VITAL_NOTES[key]
  return {
    key,
    label: VITAL_LABELS[key],
    value,
    level,
    note: level === 'critical' ? critical : level === 'low' ? low : '',
  }
}

export const vitals = (world: World, energy: number): Vital[] => [
  vital('health', world.player.health),
  vital('hunger', world.player.hunger),
  vital('warmth', world.player.warmth),
  vital('energy', energy),
]

// --- What is carried --------------------------------------------------------

export interface PackEntry {
  readonly item: Item
  readonly label: string
  readonly count: number
  readonly tool: boolean
  readonly full: boolean
}

export function packEntries(world: World): PackEntry[] {
  return ITEMS.flatMap((item) => {
    const count = countOf(world, item)
    if (count <= 0) return []
    const tool = (TOOLS as readonly Item[]).includes(item)
    return [{ item, label: itemLabel(item), count, tool, full: !tool && count >= STACK_LIMIT }]
  })
}

/** The pack as one line, the way it always read. */
export function packText(entries: readonly PackEntry[]): string {
  if (entries.length === 0) return 'Empty-handed'
  return entries.map((e) => (e.tool ? e.label : `${e.label} ${String(e.count)}`)).join(' · ')
}

// --- Goals --------------------------------------------------------------------

interface GoalLine {
  readonly id: string
  readonly label: string
  readonly done: boolean
  readonly optional: boolean
  /** What to do next, for the first opening goal not yet met. */
  readonly hint: string
}

export interface GoalView {
  readonly heading: string
  readonly lines: readonly GoalLine[]
}

function toolHint(world: World): string {
  const plain = RECIPES.filter((r) => r.needs === undefined).map((r) => craftRow(world, r))
  const ready = plain.find((r) => r.state === 'ready')
  if (ready !== undefined) return `Tab opens Craft · ${ready.label.toLowerCase()} is ready`
  // The plain tool nearest to hand: fewest things still missing.
  const missing = (row: CraftRow): number => row.parts.reduce((n, p) => n + p.short, 0)
  const nearest = [...plain].sort((a, b) => missing(a) - missing(b))[0]
  if (nearest === undefined) return ''
  return `${shortText(nearest.parts)} more for a ${nearest.label.toLowerCase()} · trees, bushes, stones`
}

function shelterHint(world: World): string {
  const pieces = world.sites[world.here]?.pieces ?? []
  const walls = pieces.filter((p) => p.kind === 'wall' || p.kind === 'stone-wall').length
  const roofs = pieces.filter((p) => p.kind === 'roof' || p.kind === 'floor').length
  const want = [
    walls < 2 ? `${String(2 - walls)} wall${walls === 1 ? '' : 's'}` : '',
    roofs < 1 ? 'a roof' : '',
  ].filter((x) => x !== '')
  if (want.length === 0) return 'Stand under the roof, between two walls'
  return `Build ${want.join(' and ')} · key 2 builds`
}

const nightHint = 'Stay warm till dawn · a fire, or a bed in shelter'

/**
 * The three opening goals until they are all met, the first unmet one with
 * what to do next; then the optional ones still open, never pressed.
 */
export function goalView(world: World): GoalView {
  const opening = GOALS.filter((g) => g.opening)
  const met = (id: string): boolean => world.goals.includes(id)
  if (opening.every((g) => met(g.id))) {
    const open = GOALS.filter((g) => !g.opening && !met(g.id))
    const done = GOALS.filter((g) => !g.opening && met(g.id)).length
    const total = GOALS.filter((g) => !g.opening).length
    return {
      heading:
        open.length === 0
          ? 'Every goal met'
          : `Settled in · optional, ${String(done)} of ${String(total)}`,
      lines: open.map((g) => ({ id: g.id, label: g.label, done: false, optional: true, hint: '' })),
    }
  }
  const next = opening.find((g) => !met(g.id))
  const hint = (id: string): string =>
    id === 'tool' ? toolHint(world) : id === 'shelter' ? shelterHint(world) : nightHint
  return {
    heading: `First steps · ${String(opening.filter((g) => met(g.id)).length)} of ${String(opening.length)}`,
    lines: opening.map((g) => ({
      id: g.id,
      label: g.label,
      done: met(g.id),
      optional: false,
      hint: g === next ? hint(g.id) : '',
    })),
  }
}

// --- The crosshair's prompt ---------------------------------------------------

interface PromptAction {
  /** The key or button, when the phrase names one ("Click", "R"). */
  readonly key: string
  readonly text: string
}

export interface PromptView {
  /** What the crosshair rests on, when the prompt names it ("Tree"). */
  readonly subject: string
  readonly actions: readonly PromptAction[]
}

const MOUSE = /^(right-click|click)(?: or ([A-Z]))?(?: to)? (.+)$/i
const KEY = /^([A-Z]) (.+)$/

function action(phrase: string): PromptAction {
  const mouse = MOUSE.exec(phrase)
  if (mouse !== null) {
    const button = mouse[1]?.toLowerCase() === 'right-click' ? 'Right-click' : 'Click'
    const key = mouse[2] === undefined ? button : `${button} / ${mouse[2]}`
    return { key, text: mouse[3] ?? '' }
  }
  const key = KEY.exec(phrase)
  if (key !== null) return { key: key[1] ?? '', text: key[2] ?? '' }
  return { key: '', text: phrase }
}

/**
 * The prompt `survival.ts` writes ("Tree · click to fell (axe)") split
 * into what is aimed at and what each input does, so keys can be shown as
 * keys. A first phrase that is not an action is the subject.
 */
export function promptView(text: string): PromptView {
  const phrases = text
    .split(' · ')
    .map((p) => p.trim())
    .filter((p) => p !== '')
  if (phrases.length === 0) return { subject: '', actions: [] }
  const first = action(phrases[0] ?? '')
  const subject = first.key === '' && phrases.length > 1 ? (phrases[0] ?? '') : ''
  const rest = subject === '' ? phrases : phrases.slice(1)
  return { subject, actions: rest.map(action) }
}

// --- The server ----------------------------------------------------------------

type ServerTone = 'ok' | 'busy' | 'quiet' | 'warn'

export interface ServerView {
  readonly text: string
  readonly tone: ServerTone
}

/** Said plainly and kept small: the game goes on while it waits. */
export function serverView(status: Status): ServerView {
  switch (status) {
    case 'offline':
      return { text: 'Server unreachable — actions wait, nothing is lost', tone: 'warn' }
    case 'waiting':
      return { text: 'Server working…', tone: 'busy' }
    case 'idle':
      return { text: 'Server not checked', tone: 'quiet' }
    case 'ready':
      return { text: 'Server ready', tone: 'ok' }
  }
}
