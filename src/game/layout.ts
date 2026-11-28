import { createRng } from '@/generation/rng'

import type { V3 } from './frame'
import type { Creature, CreatureKind } from './world'

/**
 * What lies loose around a camp: boulders to break, stones to pick up and
 * bushes to strip, and where its creatures live. A pure function of the
 * seed and the camp's anchor, from its own fork, so the page that draws
 * them and the server that checks a harvest agree on every one of them,
 * and adding them moved nothing else the seed decides.
 *
 * Only x and z are decided here. Which of them stand on dry, open ground is
 * the page's to say (it holds the drawn ground), so a prop in a lake or on
 * snow is simply not drawn and cannot be reached.
 */
type PropKind = 'boulder' | 'pebble' | 'bush'

export interface Prop {
  readonly id: string
  readonly kind: PropKind
  readonly x: number
  readonly z: number
  /** Size factor, 0.6 to 1.4. */
  readonly size: number
  /** Turn about the vertical. */
  readonly turn: number
}

const COUNTS: Readonly<Record<PropKind, number>> = { boulder: 46, pebble: 70, bush: 84 }
const LETTER: Readonly<Record<PropKind, string>> = { boulder: 'r', pebble: 'p', bush: 'b' }
const REACH = 150

const anchorKey = (anchor: V3): string =>
  anchor.map((c) => Math.round(c * 1e6).toString(36)).join(',')

const cache = new Map<string, readonly Prop[]>()

export function propsOf(seed: string, site: number, anchor: V3): readonly Prop[] {
  const key = `${seed}|${String(site)}|${anchorKey(anchor)}`
  const hit = cache.get(key)
  if (hit !== undefined) return hit
  const rng = createRng(seed)
    .fork('survival')
    .fork(`props:${anchorKey(anchor)}`)
  const out: Prop[] = []
  for (const kind of ['boulder', 'pebble', 'bush'] as const) {
    const fork = rng.fork(kind)
    for (let k = 0; k < COUNTS[kind]; k += 1) {
      // Even over the disc, and never on the drop itself.
      const r = Math.sqrt(fork.range(0.0016, 1)) * REACH
      const a = fork.range(0, Math.PI * 2)
      out.push({
        id: `${LETTER[kind]}:${String(site)}-${String(k)}`,
        kind,
        x: Math.cos(a) * r,
        z: Math.sin(a) * r,
        size: fork.range(0.6, 1.4),
        turn: fork.range(0, Math.PI * 2),
      })
    }
  }
  if (cache.size > 16) cache.clear()
  cache.set(key, out)
  return out
}

export const propById = (props: readonly Prop[], id: string): Prop | undefined =>
  props.find((p) => p.id === id)

/** How a creature kind is made: its strength, pace and temper. */
export interface CreatureSpec {
  readonly hp: number
  readonly walk: number
  readonly run: number
  /** Damage of one strike, and how often it may strike, seconds. */
  readonly bite: number
  readonly every: number
  /** How near the survivor must come before it reacts, metres. */
  readonly notice: number
  readonly meat: number
  /** Body radius, metres, for being hit and drawn. */
  readonly radius: number
}

export const CREATURES: Readonly<Record<CreatureKind, CreatureSpec>> = {
  // Small, quick and timid: it runs.
  skitter: { hp: 14, walk: 1.2, run: 6.5, bite: 0, every: 2, notice: 9, meat: 1, radius: 0.35 },
  // Big and slow, and it will not have you near its ground.
  grazer: { hp: 70, walk: 0.7, run: 5.2, bite: 12, every: 1.6, notice: 11, meat: 3, radius: 0.9 },
  // Rare; it hunts by day and night alike, and fears fire.
  stalker: { hp: 45, walk: 1.4, run: 5.8, bite: 9, every: 1.4, notice: 34, meat: 2, radius: 0.55 },
}

const HERD: readonly CreatureKind[] = [
  'skitter',
  'skitter',
  'skitter',
  'skitter',
  'grazer',
  'grazer',
  'stalker',
]

/** The creatures a new camp starts with, given ids from `firstId`. */
export function creaturesFor(seed: string, anchor: V3, firstId: number): Creature[] {
  const rng = createRng(seed)
    .fork('survival')
    .fork(`creatures:${anchorKey(anchor)}`)
  return HERD.map((kind, k) => {
    const r = rng.range(kind === 'stalker' ? 70 : 28, kind === 'stalker' ? 130 : 110)
    const a = rng.range(0, Math.PI * 2)
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    return {
      id: firstId + k,
      kind,
      at: [x, 0, z],
      heading: rng.range(0, Math.PI * 2),
      hp: CREATURES[kind].hp,
      mood: 'calm',
      home: [x, z],
      timer: rng.range(1, 6),
      cooldown: 0,
    }
  })
}
