import { createPlanet } from '@/generation/planet'
import type { PlanetKind } from '@/generation/kinds'
import type { Seed } from '@/generation/seed'

/**
 * How many seeds to draw when a chosen kind has not appeared yet.
 * Past this the search stops. It does not invent a seed of the wrong kind.
 */
export const MAX_SEED_ATTEMPTS = 256

/**
 * A seed whose planet is `kind`, drawn only from `next`.
 *
 * `'any'` is the first draw and is not classified. A chosen kind is the
 * planet `createPlanet` actually builds at the default dials — the same
 * kind a link already opens. Dials do not retitle that kind. When 256
 * draws miss, the result is `undefined`.
 */
export function findSeedForKind(kind: PlanetKind | 'any', next: () => Seed): Seed | undefined {
  if (kind === 'any') return next()
  for (let attempt = 0; attempt < MAX_SEED_ATTEMPTS; attempt += 1) {
    const candidate = next()
    if (createPlanet(candidate).kind === kind) return candidate
  }
  return undefined
}
