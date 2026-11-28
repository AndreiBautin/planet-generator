import { KINDS, type PlanetKind } from '@/generation/kinds'

/** The shared level dial controls the world's sea, including molten seas. */
export const seaLevelLabel = (kind: PlanetKind | 'any'): string =>
  kind === 'any' ? 'Sea / lava level' : KINDS[kind].molten ? 'Lava level' : 'Sea level'
