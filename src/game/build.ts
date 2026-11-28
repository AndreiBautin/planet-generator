import type { V3 } from './frame'
import { PIECE_SPECS, type PieceKind } from './items'
import { boxDistance } from './shape'
import { LIMITS, type World } from './world'

export interface BuildPlan {
  readonly piece: PieceKind
  readonly at: V3
  readonly yaw: number
}

export const BUILD_REACH = 9

/** The preview and the server use exactly the same build refusal rules. */
export function buildReason(world: World, feet: V3, plan: BuildPlan): string | undefined {
  const site = world.sites[world.here]
  if (site === undefined) return 'Not in a camp'
  if (world.player.dead) return 'Dead'
  const distance = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  if (distance(plan.at, feet) > BUILD_REACH) return 'Too far'
  if (Math.hypot(plan.at[0], plan.at[2]) > LIMITS.campRadius) return 'Outside the camp'
  if (site.pieces.length >= LIMITS.pieces) return 'The camp holds no more'
  if (
    site.pieces.some(
      (p) =>
        p.kind === plan.piece &&
        distance(p.at, plan.at) < 0.4 &&
        Math.abs(
          Math.cos(
            (PIECE_SPECS[plan.piece].size[0] === PIECE_SPECS[plan.piece].size[2] ? 2 : 1) *
              (p.yaw - plan.yaw),
          ),
        ) > 0.9,
    )
  )
    return 'Already built there'
  const spec = PIECE_SPECS[plan.piece]
  if (
    spec.solid &&
    [0.3, 1, 1.6].some(
      (h) =>
        boxDistance({ kind: plan.piece, at: plan.at, yaw: plan.yaw }, [
          feet[0],
          feet[1] + h,
          feet[2],
        ]) < 0.3,
    )
  )
    return 'Stand clear'
  if (
    Object.entries(spec.cost).some(
      ([item, n]) => (world.inventory[item as keyof typeof world.inventory] ?? 0) < n,
    )
  )
    return 'Not enough'
  return undefined
}
