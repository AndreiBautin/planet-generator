import type { RECIPES } from '@/game/items'
import type { World } from '@/game/world'

import type { Status } from './survival-api'
import {
  buildIndex,
  buildRows,
  craftRows,
  craftSummary,
  goalView,
  packEntries,
  promptView,
  serverView,
  vitals as vitalsOf,
  type CostPart,
  type VitalKey,
} from './survival-view'

export { itemLabel } from './survival-view'

/**
 * The on-foot screen: vitals, the crosshair's prompt, the six slots, the
 * build palette, what is carried, the goals, the server's state, crafting
 * and the death card. What it says is worked out in `survival-view.ts`;
 * this file only puts it on the page. Text goes in by `textContent`, never
 * as HTML.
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
  /**
   * The build palette: every piece, what it costs against what is carried,
   * `index` (the build tool's turn, folded onto the palette) chosen. Shown
   * only while `open`, which is while the build tool is in hand.
   */
  readonly build?: (world: World, index: number, open: boolean) => void
}

export interface HudHandlers {
  readonly onSlot: (index: number) => void
  readonly onCraft: (makes: (typeof RECIPES)[number]['makes']) => void
  readonly onToggleCraft: () => void
  readonly onEat: () => void
  readonly onTakeOff: () => void
  readonly onWake: () => void
  /** A piece chosen directly on the palette, by its index in `BUILDABLE`. */
  readonly onBuild?: (index: number) => void
}

const el = (id: string): HTMLElement | null => document.getElementById(id)

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className !== '') node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

/** "2/3 wood", the part still missing marked so it reads at a glance. */
function costLine(parts: readonly CostPart[]): HTMLSpanElement {
  const line = make('span', 'sv-cost')
  if (parts.length === 0) line.textContent = 'free'
  for (const part of parts) {
    const piece = make('span', '', `${String(part.have)}/${String(part.need)} ${part.label}`)
    piece.dataset.short = String(part.short > 0)
    line.append(piece)
  }
  return line
}

const METERS: readonly (readonly [VitalKey, string])[] = [
  ['health', '#e2625b'],
  ['hunger', '#e3b04b'],
  ['warmth', '#f08a3c'],
  ['energy', '#6fc3ff'],
]

export function attachSurvivalHud(handlers: HudHandlers): SurvivalHud {
  const root = el('survival')
  const vitalsBox = el('sv-vitals')
  const meters = new Map<
    VitalKey,
    { box: HTMLDivElement; bar: HTMLSpanElement; name: HTMLElement; value: HTMLElement }
  >()
  for (const [key, tint] of METERS) {
    const box = make('div', 'sv-meter')
    box.style.setProperty('--tint', tint)
    box.setAttribute('role', 'meter')
    box.setAttribute('aria-valuemin', '0')
    box.setAttribute('aria-valuemax', '100')
    const bar = make('span', 'sv-meter-fill')
    const line = make('i', '')
    const name = make('span', 'sv-meter-name')
    const value = make('b', '')
    line.append(name, value)
    box.append(bar, line)
    vitalsBox?.append(box)
    meters.set(key, { box, bar, name, value })
  }
  const prompt = el('sv-prompt')
  const slots = el('sv-slots')
  const palette = el('sv-build')
  const pack = el('sv-pack')
  const goalsHead = el('sv-goals-head')
  const goals = el('sv-goals')
  const server = el('sv-server')
  const craft = el('sv-craft')
  const dead = el('sv-dead')
  const help = el('sv-help')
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
  // In Craft, the arrows (and Home/End) move between recipes, the ones not
  // yet makeable too, so their reasons can be read; Enter and Space press
  // one natively, and a recipe that cannot be made does nothing.
  craft?.addEventListener('keydown', (event) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowUp: -1, Home: 0, End: 0 }
    if (!(event.key in moves)) return
    const buttons = [...craft.querySelectorAll('button')]
    if (buttons.length === 0) return
    event.preventDefault()
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (at + (moves[event.key] ?? 0) + buttons.length) % buttons.length
    buttons[next]?.focus()
  })
  el('sv-craft-button')?.addEventListener('click', handlers.onToggleCraft)
  el('sv-eat')?.addEventListener('click', handlers.onEat)
  el('sv-takeoff')?.addEventListener('click', handlers.onTakeOff)
  el('sv-wake')?.addEventListener('click', handlers.onWake)

  let slotButtons: HTMLButtonElement[] = []
  let open = false
  let craftKey = ''
  let packKey = ''
  let promptText: string | undefined

  const renderCraft = (world: World | undefined): void => {
    if (craft === null) return
    const rows = craftRows(world)
    const key = rows
      .map((r) => `${r.makes}:${r.reason}:${r.parts.map((p) => p.have).join('.')}`)
      .join()
    if (key === craftKey) return
    craftKey = key
    // Keep the keyboard on the recipe it was on when the pack changes.
    const focused = [...craft.querySelectorAll('button')].indexOf(
      document.activeElement as HTMLButtonElement,
    )
    const head = make('header', 'sv-craft-head')
    head.append(make('strong', '', 'Craft'), make('span', '', craftSummary(rows)))
    const list = make('div', 'sv-craft-list')
    for (const row of rows) {
      const button = make('button', 'sv-recipe')
      button.type = 'button'
      button.dataset.state = row.state
      if (row.state !== 'ready') button.setAttribute('aria-disabled', 'true')
      button.append(
        make('span', 'sv-recipe-name', row.label),
        costLine(row.parts),
        make('span', 'sv-recipe-why', row.reason),
      )
      button.addEventListener('click', () => {
        // Only what the server would make is asked for.
        if (row.state === 'ready') handlers.onCraft(row.makes)
      })
      list.append(button)
    }
    const foot = make('p', 'sv-craft-foot', '↑↓ choose · Enter make · Tab or Esc close')
    craft.replaceChildren(head, list, foot)
    const buttons = [...list.querySelectorAll('button')]
    if (focused >= 0) buttons[Math.min(focused, buttons.length - 1)]?.focus()
    else (buttons.find((b) => b.dataset.state === 'ready') ?? buttons[0])?.focus()
  }

  return {
    show: (on) => {
      if (root !== null) root.hidden = !on
      document.body.classList.toggle('walking', on)
      if (!on) document.body.classList.remove('building')
    },
    vitals: (world, energy) => {
      for (const v of vitalsOf(world, energy)) {
        const meter = meters.get(v.key)
        if (meter === undefined) continue
        meter.bar.style.width = `${String(v.value)}%`
        meter.box.dataset.level = v.level
        meter.box.setAttribute('aria-valuenow', String(v.value))
        meter.box.setAttribute('aria-label', v.note === '' ? v.label : `${v.label}: ${v.note}`)
        const text = v.note === '' ? v.label : v.note
        if (meter.name.textContent !== text) meter.name.textContent = text
        const number = String(v.value)
        if (meter.value.textContent !== number) meter.value.textContent = number
      }
    },
    prompt: (text) => {
      if (prompt === null || promptText === text) return
      promptText = text
      const view = promptView(text)
      const parts: Node[] = []
      if (view.subject !== '') parts.push(make('strong', 'sv-prompt-subject', view.subject))
      for (const act of view.actions) {
        const chip = make('span', 'sv-act')
        if (act.key !== '') chip.append(make('kbd', '', act.key), ' ')
        chip.append(act.text)
        parts.push(chip)
      }
      prompt.replaceChildren(...parts)
      prompt.dataset.empty = String(parts.length === 0)
    },
    slots: (views) => {
      if (slots === null) return
      if (slotButtons.length !== views.length) {
        slots.replaceChildren()
        slotButtons = views.map((_, index) => {
          const li = document.createElement('li')
          const button = document.createElement('button')
          button.type = 'button'
          button.append(make('kbd', '', String(index + 1)), make('span', ''))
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
        const label = button?.lastElementChild
        if (button === undefined || label == null) return
        if (label.textContent !== view.label) label.textContent = view.label
        button.setAttribute('aria-pressed', String(view.on))
        button.setAttribute('aria-keyshortcuts', String(index + 1))
      })
    },
    pack: (world) => {
      if (open) renderCraft(world)
      if (pack === null) return
      const entries = packEntries(world)
      const key = entries.map((e) => `${e.item}${String(e.count)}`).join()
      if (key === packKey && pack.childNodes.length > 0) return
      packKey = key
      if (entries.length === 0) {
        pack.replaceChildren(make('span', 'sv-empty', 'Empty-handed'))
        return
      }
      pack.replaceChildren(
        ...entries.map((e) => {
          const chip = make('span', e.tool ? 'sv-item sv-tool' : 'sv-item')
          chip.append(e.label)
          if (!e.tool) chip.append(' ', make('b', '', String(e.count)))
          if (e.full) {
            chip.dataset.full = 'true'
            chip.title = 'Full: no more of this can be carried'
          }
          return chip
        }),
      )
    },
    goals: (world) => {
      if (goals === null) return
      const view = goalView(world)
      const key = `${view.heading}|${view.lines.map((l) => `${l.id}${String(l.done)}${l.hint}`).join()}`
      if (goals.dataset.key === key) return
      goals.dataset.key = key
      if (goalsHead !== null) goalsHead.textContent = view.heading
      goals.replaceChildren(
        ...view.lines.map((g) => {
          const li = document.createElement('li')
          li.append(make('span', 'sv-goal-name', g.label))
          if (g.hint !== '') li.append(make('span', 'sv-goal-hint', g.hint))
          li.dataset.done = String(g.done)
          li.dataset.optional = String(g.optional)
          li.dataset.next = String(g.hint !== '')
          return li
        }),
      )
    },
    server: (status, detail) => {
      if (server === null) return
      const view = serverView(status)
      const key = `${status}|${detail}`
      if (server.dataset.key === key) return
      server.dataset.key = key
      // The world's moment first; the server's state after it, kept small.
      const parts: Node[] = []
      if (detail !== '') parts.push(make('span', 'sv-world', detail))
      const link = make('span', 'sv-link', view.text)
      link.dataset.tone = view.tone
      parts.push(link)
      server.replaceChildren(...parts)
      server.dataset.status = status
    },
    craft: (world, show) => {
      open = show
      if (craft === null) return
      craft.hidden = !show
      if (!show) {
        craftKey = ''
        if (craft.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
        return
      }
      renderCraft(world)
    },
    craftOpen: () => open,
    dead: (on) => {
      if (dead !== null) dead.hidden = !on
    },
    mouse: (mode) => {
      if (help === null || help.dataset.mouse === mode) return
      const text =
        mode === 'captured'
          ? 'Mouse: look · click use · right-click undo/place · Esc frees the mouse'
          : mode === 'refused'
            ? 'Mouse not captured: drag to look · click without dragging to use'
            : mode === 'touch'
              ? 'Drag to look · pad to walk · Use to act'
              : 'Click the view to take the mouse and look around'
      const parts: Node[] = [make('span', 'sv-mode', text)]
      // The keys, while the mouse is free to read them; out of the way in play.
      if (mode !== 'touch')
        parts.push(
          make(
            'span',
            'sv-keys',
            'WASD move · Space jump/rise · Shift run · F fly · 1–6 choose · R turn piece · E pick up',
          ),
        )
      help.replaceChildren(...parts)
      help.dataset.mouse = mode
    },
    build: (world, index, show) => {
      document.body.classList.toggle('building', show && root?.hidden === false)
      if (palette === null) return
      palette.hidden = !show
      if (!show) return
      const chosen = buildIndex(index)
      const rows = buildRows(world)
      const choosable = handlers.onBuild !== undefined
      const key = `${String(chosen)}|${String(choosable)}|${rows.map((r) => r.parts.map((p) => p.have).join('.')).join()}`
      if (palette.dataset.key === key) return
      palette.dataset.key = key
      const list = make('ol', 'sv-build-list')
      for (const row of rows) {
        const li = document.createElement('li')
        // A piece is chosen on the palette only when the page listens for it.
        const item = choosable ? make('button', 'sv-piece') : make('span', 'sv-piece')
        if (item instanceof HTMLButtonElement) {
          item.type = 'button'
          item.setAttribute('aria-pressed', String(row.index === chosen))
          item.addEventListener('click', () => {
            handlers.onBuild?.(row.index)
          })
        } else if (row.index === chosen) item.setAttribute('aria-current', 'true')
        item.dataset.ready = String(row.ready)
        item.dataset.on = String(row.index === chosen)
        item.append(make('span', 'sv-piece-name', row.label), costLine(row.parts))
        li.append(item)
        list.append(li)
      }
      const picked = rows[chosen]
      const note = make(
        'p',
        'sv-build-note',
        picked === undefined
          ? ''
          : `${picked.label}: ${picked.role}${picked.ready ? '' : ` · ${picked.reason}`}`,
      )
      note.dataset.ready = String(picked?.ready ?? false)
      palette.replaceChildren(list, note)
    },
  }
}
