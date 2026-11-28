import { parseWorld, type World } from '@/game/world'
import { logger } from '@/shared/logger'

/**
 * Where a survivor's worlds live: this browser's own storage, one entry per
 * seed, nothing sent anywhere but the camp's own server (and that holds
 * nothing). Read as `unknown` and through `parseWorld`, which refuses a
 * world that breaks any rule; an unreadable save is left where it is,
 * untouched, rather than overwritten by a fresh world.
 */
const PREFIX = 'planet-generator.terra.v1.'

export type Loaded =
  | { readonly kind: 'none' }
  | { readonly kind: 'world'; readonly world: World }
  | { readonly kind: 'unreadable' }

/**
 * A camp belongs to one ground: the seed and the dials it was drawn with.
 * At the default dials the key is the seed alone.
 */
export const placeKey = (seed: string, dials: string): string =>
  dials === '' ? seed : `${seed}.${dials}`

export function loadWorld(seed: string, place: string): Loaded {
  try {
    const raw = window.localStorage.getItem(PREFIX + place)
    if (raw === null) return { kind: 'none' }
    const world = parseWorld(JSON.parse(raw))
    if (world === undefined || world.seed !== seed) return { kind: 'unreadable' }
    return { kind: 'world', world }
  } catch {
    logger.warn('terra.save-unreadable')
    return { kind: 'unreadable' }
  }
}

/** Keep a world. Says whether it was kept: a full or blocked store is told, not hidden. */
export function saveWorld(world: World, place: string): boolean {
  try {
    window.localStorage.setItem(PREFIX + place, JSON.stringify(world))
    return true
  } catch {
    logger.warn('terra.save-failed')
    return false
  }
}
