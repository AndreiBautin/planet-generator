import { describe, expect, it } from 'vitest'

import { PLANET_KINDS } from '@/generation/kinds'
import { DEFAULT_DIALS } from '@/generation/planet'

import page from '../../index.html?raw'

import { dialsOf, kindOf, readout, stepsOf } from './world-creator'

const creator = page.slice(
  page.indexOf('<section class="creator"'),
  page.indexOf('</section>', page.indexOf('<section class="creator"')),
)

describe('the type of planet', () => {
  it('reads every kind the generator makes, and any', () => {
    for (const kind of [...PLANET_KINDS, 'any'] as const) expect(kindOf(kind)).toBe(kind)
  })

  it('reads anything else as any, never as a kind it is not', () => {
    for (const value of ['', 'Temperate', 'ocean', 'desert', 'lava', undefined, 3, null])
      expect(kindOf(value)).toBe('any')
  })

  it('offers exactly those choices in the panel, one radio group, any first and chosen', () => {
    const values = [...creator.matchAll(/name="creator-kind" value="([a-z]+)"/g)].map((m) => m[1])
    expect(values).toEqual(['any', ...PLANET_KINDS])
    expect(creator).toMatch(/name="creator-kind" value="any" checked/)
    expect(creator.match(/type="radio"/g)).toHaveLength(PLANET_KINDS.length + 1)
  })
})

describe('the draft dials', () => {
  it('start from the dials given, as whole slider steps', () => {
    expect(stepsOf(DEFAULT_DIALS)).toEqual({
      water: 55,
      temperature: 0,
      roughness: 50,
      season: 25,
    })
    expect(stepsOf({ water: 0.123, temperature: -0.456, roughness: 1, season: 0.999 })).toEqual({
      water: 12,
      temperature: -46,
      roughness: 100,
      season: 100,
    })
  })

  it('clamp what is out of range, and read nonsense as nought', () => {
    expect(stepsOf({ water: 2, temperature: -3, roughness: -1, season: Number.NaN })).toEqual({
      water: 100,
      temperature: -100,
      roughness: 0,
      season: 0,
    })
  })

  it('come back as the same dials they started from', () => {
    for (const dials of [
      DEFAULT_DIALS,
      { water: 0, temperature: -1, roughness: 0, season: 0 },
      { water: 1, temperature: 1, roughness: 1, season: 1 },
      { water: 0.37, temperature: 0.42, roughness: 0.81, season: 0.64 },
    ])
      expect(dialsOf(stepsOf(dials))).toEqual(dials)
  })

  it('read a slider position that is not a number as its middle, inside its range', () => {
    expect(
      dialsOf({ water: Number.NaN, temperature: Number.NaN, roughness: 250, season: -4 }),
    ).toEqual({ water: 0.5, temperature: 0, roughness: 1, season: 0 })
  })

  it('match the panel: four whole-step sliders with the ranges the dials mean', () => {
    const range = (name: string): string | undefined =>
      new RegExp(`id="creator-${name}"[^>]*>`, 's').exec(creator)?.[0]
    expect(range('water')).toMatch(/min="0"[^>]*max="100"[^>]*step="1"/s)
    expect(range('temperature')).toMatch(/min="-100"[^>]*max="100"[^>]*step="1"/s)
    expect(range('roughness')).toMatch(/min="0"[^>]*max="100"[^>]*step="1"/s)
    expect(range('season')).toMatch(/min="0"[^>]*max="100"[^>]*step="1"/s)
    for (const name of ['water', 'temperature', 'roughness', 'season'])
      expect(creator).toContain(`<output id="creator-${name}-out" for="creator-${name}">`)
  })
})

describe('what the sliders say', () => {
  it('gives plain numbers, signed for temperature', () => {
    expect(readout('water', 55)).toBe('55')
    expect(readout('roughness', 0)).toBe('0')
    expect(readout('temperature', 0)).toBe('0')
    expect(readout('temperature', 30)).toBe('+30')
    expect(readout('temperature', -45)).toBe('−45')
  })

  it('names where in the year the season stands', () => {
    expect(readout('season', 0)).toBe('0 · northern summer')
    expect(readout('season', 100)).toBe('100 · northern summer')
    expect(readout('season', 25)).toBe('25 · equinox')
    expect(readout('season', 50)).toBe('50 · northern winter')
    expect(readout('season', 75)).toBe('75 · equinox')
    expect(readout('season', 38)).toBe('38 · autumn')
    expect(readout('season', 88)).toBe('88 · spring')
    // What the panel shows before anything moves matches what show() writes.
    expect(creator).toContain(`>${readout('season', 25)}</output>`)
  })
})

describe('the panel in the page', () => {
  it('is a real form, hidden until opened, opened by New planet', () => {
    expect(creator).toMatch(/<section class="creator" id="creator" hidden/)
    expect(creator).toMatch(/<form class="creator-form" id="creator-form"/)
    expect(creator).toMatch(/<button type="submit" class="primary" id="creator-generate">/)
    expect(creator).toMatch(/<button type="button" id="creator-cancel">/)
    expect(page).toMatch(/id="new" aria-expanded="false" aria-controls="creator"/)
  })

  it('carries no script, no inline style and no seed field', () => {
    expect(creator).not.toMatch(/\son[a-z]+=|style=|<script/i)
    // A seed is found for the type, not typed in: no text or number field.
    expect(creator).not.toMatch(/type="(text|number|search)"|creator-seed/)
  })
})
