import { PLANET_KINDS, type PlanetKind } from '@/generation/kinds'
import type { Dials } from '@/generation/planet'

import { refreshSliders } from './sliders'
import { seaLevelLabel } from './sea-label'

/**
 * The create-a-world panel (index.html, `#creator`): a type of planet and
 * the four dials, as a draft, made real only when Generate is pressed.
 * The kind is a starting point, not a cage (generation/kinds.ts): the
 * caller finds a seed whose planet is of that kind, and the dials move it
 * from there. This file only reads the form and says what the sliders say;
 * the panel's markup and look are in index.html, and the keyboard outside
 * it (Escape) is main.ts's, through keyAction.
 */

export type CreatorKind = PlanetKind | 'any'

const KINDS: readonly CreatorKind[] = ['any', ...PLANET_KINDS]

/** A value from the form, as a kind; anything else is any. */
export const kindOf = (value: unknown): CreatorKind =>
  typeof value === 'string' && (KINDS as readonly string[]).includes(value)
    ? (value as CreatorKind)
    : 'any'

/** The sliders' whole-number positions for a set of dials, each clamped to its range. */
export interface DialSteps {
  readonly water: number
  readonly temperature: number
  readonly roughness: number
  readonly season: number
}

const step = (value: number, low: number, high: number, scale: number): number =>
  Number.isFinite(value) ? Math.round(Math.min(high, Math.max(low, value)) * scale) : 0

export const stepsOf = (dials: Dials): DialSteps => ({
  water: step(dials.water, 0, 1, 100),
  temperature: step(dials.temperature, -1, 1, 100),
  roughness: step(dials.roughness, 0, 1, 100),
  season: step(dials.season, 0, 1, 100),
})

/** The dials the sliders stand at; a malformed position reads as the range's middle. */
export function dialsOf(steps: DialSteps): Dials {
  const read = (n: number, low: number, high: number): number => {
    const v = Number.isFinite(n) ? Math.round(n) : (low + high) / 2
    return Math.min(high, Math.max(low, v)) / 100
  }
  return {
    water: read(steps.water, 0, 100),
    temperature: read(steps.temperature, -100, 100),
    roughness: read(steps.roughness, 0, 100),
    season: read(steps.season, 0, 100),
  }
}

/** What each slider's output says: its number, and for the year, where in it. */
export function readout(name: keyof DialSteps, value: number): string {
  const v = Math.round(value)
  switch (name) {
    case 'temperature':
      return v === 0 ? '0' : v > 0 ? `+${String(v)}` : `−${String(-v)}`
    case 'season': {
      // 0 north's midsummer, 25 and 75 equinoxes, 50 north's midwinter.
      const at = ((v % 100) + 100) % 100
      const near = (target: number): boolean => Math.abs(at - target) <= 6
      const where =
        near(0) || near(100)
          ? 'northern summer'
          : near(50)
            ? 'northern winter'
            : near(25) || near(75)
              ? 'equinox'
              : at < 50
                ? 'autumn'
                : 'spring'
      return `${String(v)} · ${where}`
    }
    case 'water':
    case 'roughness':
      return String(v)
  }
}

export interface WorldCreator {
  readonly show: (dials: Dials) => void
  readonly hide: () => void
  readonly isOpen: () => boolean
}

const NAMES: readonly (keyof DialSteps)[] = ['water', 'temperature', 'roughness', 'season']

/**
 * Wire the panel. `onCreate` makes the world; true means it was made (the
 * panel closes and the keyboard goes back to New planet), false leaves the
 * panel open as it was.
 */
export function attachWorldCreator(
  onCreate: (kind: CreatorKind, dials: Dials) => boolean,
): WorldCreator {
  const panel = document.getElementById('creator')
  const form = document.getElementById('creator-form')
  const opener = document.getElementById('new')
  const cancel = document.getElementById('creator-cancel')
  const input = (name: string): HTMLInputElement | null =>
    document.getElementById(`creator-${name}`) as HTMLInputElement | null
  const output = (name: string): HTMLOutputElement | null =>
    document.getElementById(`creator-${name}-out`) as HTMLOutputElement | null
  const radios = (): HTMLInputElement[] =>
    form === null ? [] : [...form.querySelectorAll<HTMLInputElement>('input[name="creator-kind"]')]

  const say = (name: keyof DialSteps): void => {
    const slider = input(name)
    const out = output(name)
    if (slider !== null && out !== null) out.value = readout(name, Number(slider.value))
  }
  const steps = (): DialSteps => ({
    water: Number(input('water')?.value),
    temperature: Number(input('temperature')?.value),
    roughness: Number(input('roughness')?.value),
    season: Number(input('season')?.value),
  })
  const chosen = (): CreatorKind => kindOf(radios().find((r) => r.checked)?.value)
  const labelSea = (): void => {
    const label = document.getElementById('creator-water-label')
    if (label !== null) label.textContent = seaLevelLabel(chosen())
  }

  const isOpen = (): boolean => panel !== null && !panel.hidden

  const hide = (): void => {
    if (panel === null || panel.hidden) return
    const hadFocus = panel.contains(document.activeElement)
    panel.hidden = true
    opener?.setAttribute('aria-expanded', 'false')
    // Hidden, it holds nothing: the keyboard returns to the button that opened it.
    if (hadFocus) opener?.focus()
  }

  const show = (dials: Dials): void => {
    if (panel === null) return
    // A fresh draft from the world on screen; the type chosen last time stays.
    const at = stepsOf(dials)
    for (const name of NAMES) {
      const slider = input(name)
      if (slider !== null) slider.value = String(at[name])
      say(name)
    }
    refreshSliders()
    labelSea()
    panel.hidden = false
    opener?.setAttribute('aria-expanded', 'true')
    const checked = radios().find((r) => r.checked) ?? radios()[0]
    checked?.focus()
  }

  form?.addEventListener('input', (event) => {
    const target = event.target
    if (target instanceof HTMLInputElement && target.name === 'creator-kind') labelSea()
    if (!(target instanceof HTMLInputElement) || target.type !== 'range') return
    const name = NAMES.find((n) => target.id === `creator-${n}`)
    if (name !== undefined) say(name)
  })
  // Keys pressed in the panel are the panel's: arrows move a slider or a
  // type, Enter generates. Only Escape goes on, for main.ts to close it.
  form?.addEventListener('keydown', (event) => {
    if (event instanceof KeyboardEvent && event.key !== 'Escape') event.stopPropagation()
  })
  form?.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!isOpen()) return
    if (onCreate(chosen(), dialsOf(steps()))) {
      hide()
      opener?.focus()
    }
  })
  cancel?.addEventListener('click', () => {
    hide()
    opener?.focus()
  })

  return { show, hide, isOpen }
}
