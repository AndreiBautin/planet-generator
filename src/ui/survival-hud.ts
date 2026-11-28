import { GOALS } from '@/game/goals'
import { RECIPES, type Item } from '@/game/items'
import type { World } from '@/game/world'

import type { Status } from './survival-api'

/**
 * The on-foot screen: vitals, the crosshair's prompt, the six slots, what
 * is carried, the goals, the server's state, crafting and the death card.
 * Text goes in by `textContent`, never as HTML.
 */
interface SlotView {
  readonly label: string
  readonly on: boolean
}

export interface SurvivalHud {
  readonly show: (on: boolean) => void
  readonly vitals: (world: World, energy: number) => void
  readonly prompt: (text: string) => void
  readonly slots: (slots: readonly SlotView[]) => void
  readonly pack: (world: World) => void
  readonly goals: (world: World) => void
  readonly server: (status: Status, detail: string) => void
  readonly craft: (world: World | undefined, open: boolean) => void
  readonly craftOpen: () => boolean
  readonly dead: (dead: boolean) => void
  /** Say what the mouse does now: how to look and how to act. */
  readonly mouse: (mode: 'free' | 'captured' | 'refused' | 'touch') => void
}

export interface HudHandlers {
  readonly onSlot: (index: number) => void
  readonly onCraft: (makes: (typeof RECIPES)[number]['makes']) => void
  readonly onToggleCraft: () => void
  readonly onEat: () => void
  readonly onTakeOff: () => void
  readonly onWake: () => void
}

const el = (id: string): HTMLElement | null => document.getElementById(id)

const LABELS: Readonly<Record<Item, string>> = {
  wood: 'wood',
  stone: 'stone',
  fiber: 'fibre',
  berry: 'berries',
  meat: 'raw meat',
  cooked: 'cooked meat',
  axe: 'axe',
  pick: 'pick',
  shovel: 'shovel',
  'sharp-axe': 'keen axe',
  'sharp-pick': 'keen pick',
}

export const itemLabel = (item: Item): string => LABELS[item]

export function attachSurvivalHud(handlers: HudHandlers): SurvivalHud {
  const root = el('survival')
  const vitals = el('sv-vitals')
  const meters = new Map<string, HTMLSpanElement>()
  for (const [key, label, tint] of [
    ['health', 'Health', '#e2625b'],
    ['hunger', 'Food', '#e3b04b'],
    ['warmth', 'Warmth', '#f08a3c'],
    ['energy', 'Energy', '#6fc3ff'],
  ] as const) {
    const meter = document.createElement('div')
    meter.className = 'sv-meter'
    meter.style.setProperty('--tint', tint)
    const bar = document.createElement('span')
    const text = document.createElement('i')
    text.textContent = label
    meter.append(bar, text)
    vitals?.append(meter)
    meters.set(key, bar)
  }
  const prompt = el('sv-prompt')
  const slots = el('sv-slots')
  const pack = el('sv-pack')
  const goals = el('sv-goals')
  const server = el('sv-server')
  const craft = el('sv-craft')
  const dead = el('sv-dead')
  // The screen's buttons never keep the keyboard: a press does not move
  // focus to them, so Space and Enter stay the survivor's and cannot press
  // a button again, and a click on one is never a swing in the world.
  root?.addEventListener('mousedown', (event) => {
    if (event.target instanceof Element && event.target.closest('button') !== null)
      event.preventDefault()
  })
  root?.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('button') : null
    // Craft's recipes keep focus, so the keyboard can go on choosing them.
    if (button instanceof HTMLButtonElement && button.closest('#sv-craft') === null) button.blur()
  })
  // In Craft, the arrows move between recipes; Enter and Space press one natively.
  craft?.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const buttons = [...craft.querySelectorAll('button')].filter((b) => !b.disabled)
    if (buttons.length === 0) return
    event.preventDefault()
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    buttons[(at + step + buttons.length) % buttons.length]?.focus()
  })
  const help = el('sv-help')
  el('sv-craft-button')?.addEventListener('click', handlers.onToggleCraft)
  el('sv-eat')?.addEventListener('click', handlers.onEat)
  el('sv-takeoff')?.addEventListener('click', handlers.onTakeOff)
  el('sv-wake')?.addEventListener('click', handlers.onWake)
  let slotButtons: HTMLButtonElement[] = []
  let open = false
  const set = (key: string, value: number): void => {
    const bar = meters.get(key)
    if (bar !== undefined) bar.style.width = `${String(Math.max(0, Math.min(100, value)))}%`
  }
  return {
    show: (on) => {
      if (root !== null) root.hidden = !on
      document.body.classList.toggle('walking', on)
    },
    vitals: (world, energy) => {
      set('health', world.player.health)
      set('hunger', world.player.hunger)
      set('warmth', world.player.warmth)
      set('energy', energy)
    },
    prompt: (text) => {
      if (prompt !== null && prompt.textContent !== text) prompt.textContent = text
    },
    slots: (views) => {
      if (slots === null) return
      if (slotButtons.length !== views.length) {
        slots.replaceChildren()
        slotButtons = views.map((_, index) => {
          const li = document.createElement('li')
          const button = document.createElement('button')
          button.type = 'button'
          button.addEventListener('click', () => {
            handlers.onSlot(index)
          })
          li.append(button)
          slots.append(li)
          return button
        })
      }
      views.forEach((view, index) => {
        const button = slotButtons[index]
        if (button === undefined) return
        const text = `${String(index + 1)} ${view.label}`
        if (button.textContent !== text) button.textContent = text
        button.setAttribute('aria-pressed', String(view.on))
      })
    },
    pack: (world) => {
      const held = Object.entries(world.inventory)
        .filter(([, n]) => n > 0)
        .map(([item, n]) => `${itemLabel(item as Item)} ${String(n)}`)
      const text = held.length === 0 ? 'Empty-handed' : held.join(' · ')
      if (pack !== null && pack.textContent !== text) pack.textContent = text
    },
    goals: (world) => {
      if (goals === null) return
      const opening = GOALS.filter((g) => g.opening)
      const allOpening = opening.every((g) => world.goals.includes(g.id))
      // The opening three until they are met; then what else there is, unasked.
      const shown = allOpening ? GOALS : opening
      const key = shown.map((g) => `${g.id}${String(world.goals.includes(g.id))}`).join()
      if (goals.dataset.key === key) return
      goals.dataset.key = key
      goals.replaceChildren(
        ...shown.map((g) => {
          const li = document.createElement('li')
          li.textContent = g.opening ? g.label : `${g.label} (optional)`
          li.dataset.done = String(world.goals.includes(g.id))
          li.dataset.optional = String(!g.opening)
          return li
        }),
      )
    },
    server: (status, detail) => {
      if (server === null) return
      const word =
        status === 'offline'
          ? 'Server unreachable — actions wait, nothing is lost'
          : status === 'waiting'
            ? 'Server working…'
            : status === 'idle'
              ? 'Server not checked'
              : 'Server ready'
      const text = detail === '' ? word : `${word} · ${detail}`
      if (server.textContent !== text) server.textContent = text
      server.dataset.status = status
    },
    craft: (world, show) => {
      open = show
      if (craft === null) return
      craft.hidden = !show
      if (!show) {
        if (craft.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
        return
      }
      const title = document.createElement('strong')
      title.textContent = 'Craft (Tab to close)'
      craft.replaceChildren(
        title,
        ...RECIPES.map((recipe) => {
          const button = document.createElement('button')
          button.type = 'button'
          const cost = Object.entries(recipe.cost)
            .map(([item, n]) => `${String(n)} ${itemLabel(item as Item)}`)
            .join(', ')
          const have = world !== undefined && (world.inventory[recipe.makes] ?? 0) > 0
          button.textContent = `${recipe.label} — ${cost}${recipe.needs === undefined ? '' : ` (needs ${itemLabel(recipe.needs)})`}${have ? ' ✓' : ''}`
          button.disabled = have
          button.addEventListener('click', () => {
            handlers.onCraft(recipe.makes)
          })
          return button
        }),
      )
      craft.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    },
    craftOpen: () => open,
    dead: (on) => {
      if (dead !== null) dead.hidden = !on
    },
    mouse: (mode) => {
      if (help === null) return
      const text =
        mode === 'captured'
          ? 'Mouse: look · click use · right-click undo/place · Esc frees the mouse'
          : mode === 'refused'
            ? 'Mouse not captured: drag to look · click without dragging to use'
            : mode === 'touch'
              ? 'Drag to look · pad to walk · Use to act'
              : 'Click the view to take the mouse and look around'
      const keys =
        'WASD move · Space jump/rise · Shift run · F fly · 1–6 choose · R turn piece · E pick up'
      const full =
        mode === 'touch'
          ? text
          : `${text}
${keys}`
      if (help.textContent !== full) help.textContent = full
      help.dataset.mouse = mode
    },
  }
}
