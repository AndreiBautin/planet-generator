/**
 * The four powers: telekinesis, fire, ice and flight. All are there from
 * the start and draw on one regenerating store of energy; using one makes
 * it stronger and cheaper, never a different move.
 */
export const POWERS = ['tk', 'fire', 'ice', 'flight'] as const
export type Power = (typeof POWERS)[number]

export const MAX_ENERGY = 100
/** Energy back per second, flying or not drawing on it. */
export const ENERGY_REGEN = 5
const MAX_LEVEL = 10

/** Mastery from use: the square root, so the first levels come quickly. */
export const levelOf = (xp: number): number =>
  Math.min(MAX_LEVEL, Math.floor(Math.sqrt(Math.max(0, xp) / 6)))

/** What a use costs at a level: a twentieth cheaper a level, never under half. */
const efficiency = (level: number): number => Math.max(0.5, 1 - 0.05 * level)

const BASE_COST: Readonly<Record<Exclude<Power, 'flight'>, number>> = {
  tk: 10,
  fire: 22,
  ice: 18,
}

export const costOf = (power: Exclude<Power, 'flight'>, level: number): number =>
  BASE_COST[power] * efficiency(level)

/** Energy a second of flight takes. */
export const flightDrain = (level: number): number => 11 * efficiency(level)

export interface Strength {
  /** How far the power reaches, metres. */
  readonly reach: number
  /** Fire's burn radius, ice's slab side, metres. */
  readonly size: number
  /** Damage a use does to a creature, or a shove's speed. */
  readonly force: number
  /** Ice: how long a slab stands before it melts, seconds. */
  readonly lasts: number
  /** Flight: top speed, metres a second. */
  readonly speed: number
}

export function strengthOf(power: Power, level: number): Strength {
  switch (power) {
    case 'tk':
      return { reach: 10 + level * 1.5, size: 0, force: 6 + level, lasts: 0, speed: 0 }
    case 'fire':
      return {
        reach: 14 + level,
        size: 1.6 + level * 0.25,
        force: 8 + level * 2,
        lasts: 0,
        speed: 0,
      }
    case 'ice':
      return {
        reach: 12 + level,
        size: 3 + level * 0.3,
        force: 0,
        lasts: 120 + level * 40,
        speed: 0,
      }
    case 'flight':
      return { reach: 0, size: 0, force: 0, lasts: 0, speed: 9 + level * 1.2 }
  }
}
