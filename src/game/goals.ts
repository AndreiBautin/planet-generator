import { TOOLS } from './items'
import { levelOf, POWERS } from './powers'
import { countOf, type World } from './world'

/**
 * What a first visit asks — make a tool, find shelter, live through a
 * night — and what it then offers without asking. Goals are only ever
 * gained: none is lost by dying, and none unlocks anything.
 */
export interface Goal {
  readonly id: string
  readonly label: string
  readonly opening: boolean
  readonly done: (world: World) => boolean
}

export const GOALS: readonly Goal[] = [
  {
    id: 'tool',
    label: 'Make a tool',
    opening: true,
    done: (w) => TOOLS.some((tool) => countOf(w, tool) > 0),
  },
  { id: 'shelter', label: 'Stand in a shelter', opening: true, done: (w) => w.player.sheltered },
  { id: 'night', label: 'Live through a night', opening: true, done: (w) => w.nights > 0 },
  {
    id: 'keen',
    label: 'Upgrade a tool',
    opening: false,
    done: (w) => countOf(w, 'sharp-axe') > 0 || countOf(w, 'sharp-pick') > 0,
  },
  {
    id: 'hearth',
    label: 'A fire and a bed',
    opening: false,
    done: (w) => {
      const site = w.sites[w.here]
      return (
        site !== undefined &&
        site.pieces.some((p) => p.kind === 'campfire') &&
        site.pieces.some((p) => p.kind === 'bed')
      )
    },
  },
  {
    id: 'cave',
    label: 'Dig into the ground',
    opening: false,
    done: (w) => w.sites.some((s) => s.edits.filter((e) => e.op === 'dig').length >= 10),
  },
  {
    id: 'adept',
    label: 'Master a power',
    opening: false,
    done: (w) => POWERS.some((power) => levelOf(w.powers[power]) >= 3),
  },
  { id: 'wander', label: 'Camp somewhere new', opening: false, done: (w) => w.sites.length >= 2 },
]

/** The world with any newly met goal recorded, and which were new. */
export function settleGoals(world: World): { readonly world: World; readonly met: string[] } {
  const met = GOALS.filter((g) => !world.goals.includes(g.id) && g.done(world)).map((g) => g.id)
  if (met.length === 0) return { world, met }
  return { world: { ...world, goals: [...world.goals, ...met] }, met }
}
