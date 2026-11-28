/**
 * What a survivor can carry, make and build. Plain tables, shared by the
 * server (which decides) and the page (which only shows what is possible).
 */
const RESOURCES = ['wood', 'stone', 'fiber', 'berry', 'meat', 'cooked'] as const
export const TOOLS = ['axe', 'pick', 'shovel', 'sharp-axe', 'sharp-pick'] as const
export const ITEMS = [...RESOURCES, ...TOOLS] as const
export type Item = (typeof ITEMS)[number]
export type Tool = (typeof TOOLS)[number]

export const isItem = (value: unknown): value is Item =>
  typeof value === 'string' && (ITEMS as readonly string[]).includes(value)

/** Most of one thing a survivor can hold: carrying is not the game. */
export const STACK_LIMIT = 250

export type Cost = Partial<Readonly<Record<Item, number>>>

export interface Recipe {
  readonly makes: Tool
  readonly label: string
  readonly cost: Cost
  /** Optional upgrades need the tool they improve on. */
  readonly needs?: Tool
}

export const RECIPES: readonly Recipe[] = [
  { makes: 'axe', label: 'Stone axe', cost: { wood: 3, stone: 2, fiber: 2 } },
  { makes: 'pick', label: 'Stone pick', cost: { wood: 3, stone: 3, fiber: 2 } },
  { makes: 'shovel', label: 'Shovel', cost: { wood: 4, stone: 1, fiber: 1 } },
  {
    makes: 'sharp-axe',
    label: 'Keen axe',
    cost: { wood: 4, stone: 8, fiber: 4 },
    needs: 'axe',
  },
  {
    makes: 'sharp-pick',
    label: 'Keen pick',
    cost: { wood: 4, stone: 10, fiber: 4 },
    needs: 'pick',
  },
]

const PIECES = ['floor', 'wall', 'roof', 'stone-wall', 'campfire', 'bed', 'ice'] as const
export type PieceKind = (typeof PIECES)[number]
export const isPieceKind = (value: unknown): value is PieceKind =>
  typeof value === 'string' && (PIECES as readonly string[]).includes(value)

export interface PieceSpec {
  readonly label: string
  /** Full size in metres: across (local x before yaw), up, along. */
  readonly size: readonly [number, number, number]
  /** What it costs to build; ice is made by the power, never built. */
  readonly cost: Cost
  readonly burns: boolean
  readonly hp: number
  /** Whether a body stands on and is stopped by it. */
  readonly solid: boolean
}

/**
 * Building pieces are sized for a person, not a voxel: a wall is three metres
 * by three, a floor a three-metre square.
 */
export const PIECE_SPECS: Readonly<Record<PieceKind, PieceSpec>> = {
  floor: { label: 'Floor', size: [3, 0.2, 3], cost: { wood: 3 }, burns: true, hp: 60, solid: true },
  wall: { label: 'Wall', size: [3, 3, 0.2], cost: { wood: 4 }, burns: true, hp: 80, solid: true },
  roof: {
    label: 'Roof',
    size: [3.4, 0.2, 3.4],
    cost: { wood: 3, fiber: 2 },
    burns: true,
    hp: 60,
    solid: true,
  },
  'stone-wall': {
    label: 'Stone wall',
    size: [3, 3, 0.4],
    cost: { stone: 8 },
    burns: false,
    hp: 200,
    solid: true,
  },
  campfire: {
    label: 'Campfire',
    size: [1.1, 0.45, 1.1],
    cost: { wood: 3, stone: 4 },
    burns: false,
    hp: 40,
    solid: false,
  },
  bed: {
    label: 'Bed',
    size: [1.1, 0.5, 2.1],
    cost: { wood: 4, fiber: 6 },
    burns: true,
    hp: 40,
    solid: true,
  },
  ice: { label: 'Ice', size: [3, 0.35, 3], cost: {}, burns: false, hp: 50, solid: true },
}

/** Pieces the build tool offers, in its order. */
export const BUILDABLE: readonly PieceKind[] = [
  'floor',
  'wall',
  'roof',
  'stone-wall',
  'campfire',
  'bed',
]

export const FOOD: Readonly<
  Partial<Record<Item, { readonly hunger: number; readonly health: number }>>
> = {
  berry: { hunger: 8, health: 1 },
  meat: { hunger: 12, health: -2 },
  cooked: { hunger: 30, health: 6 },
}

/** How hard a tool hits each kind of thing, in hits of work per swing. */
export function toolPower(
  tools: ReadonlySet<Item>,
  target: 'tree' | 'rock' | 'dig' | 'creature',
): number {
  switch (target) {
    case 'tree':
      return tools.has('sharp-axe') ? 4 : tools.has('axe') ? 2 : 0.5
    case 'rock':
      return tools.has('sharp-pick') ? 4 : tools.has('pick') ? 2 : 0
    case 'dig':
      return tools.has('shovel') ? 1 : tools.has('sharp-pick') || tools.has('pick') ? 0.6 : 0.35
    case 'creature':
      return tools.has('sharp-axe') ? 16 : tools.has('axe') ? 10 : 4
  }
}
