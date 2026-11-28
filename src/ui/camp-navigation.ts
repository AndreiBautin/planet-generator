import type { World } from '@/game/world'

export interface CampChoice {
  readonly id: number
  readonly label: string
  readonly pieces: number
  readonly current: boolean
}

export function campChoices(world: World | undefined): readonly CampChoice[] {
  return (
    world?.sites.map((site, index) => ({
      id: site.id,
      label: `Camp ${String(index + 1)}`,
      pieces: site.pieces.length,
      current: index === world.here,
    })) ?? []
  )
}

/** Saved destinations only: no new world, reset, fabricated supplies or server bypass. */
export function attachCampNavigation(
  go: (id: number) => void,
  read?: () => readonly CampChoice[],
): {
  update: (choices: readonly CampChoice[]) => void
  isOpen: () => boolean
  hide: () => void
} {
  const rail = document.querySelector('.rail')
  const button = document.createElement('button')
  button.type = 'button'
  button.id = 'camp-return'
  button.textContent = '⌂'
  button.setAttribute('aria-label', 'Return to a saved camp')
  button.setAttribute('aria-expanded', 'false')
  button.dataset.tip = 'Saved camps'
  button.hidden = true
  rail?.append(button)
  const panel = document.createElement('section')
  panel.className = 'camp-navigation'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Saved camps')
  document.body.append(panel)
  let choices: readonly CampChoice[] = []
  const close = (): void => {
    panel.hidden = true
    button.setAttribute('aria-expanded', 'false')
  }
  button.addEventListener('click', () => {
    if (!panel.hidden) {
      close()
      return
    }
    const heading = document.createElement('strong')
    heading.textContent = 'Your camps'
    const hint = document.createElement('p')
    hint.textContent = 'Return with your supplies. Everything built stays.'
    const done = document.createElement('button')
    done.type = 'button'
    done.textContent = 'Close'
    done.addEventListener('click', () => {
      close()
      button.focus()
    })
    const available = read?.() ?? choices
    panel.replaceChildren(
      heading,
      hint,
      ...available.map((choice) => {
        const item = document.createElement('button')
        item.type = 'button'
        item.textContent = `${choice.label} · ${String(choice.pieces)} structures${choice.current ? ' · last visited' : ''}`
        item.addEventListener('click', () => {
          close()
          go(choice.id)
        })
        return item
      }),
      done,
    )
    panel.hidden = false
    button.setAttribute('aria-expanded', 'true')
    panel.querySelector('button')?.focus()
  })
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault()
      event.stopPropagation()
      close()
      button.focus()
    }
  })
  return {
    isOpen: () => !panel.hidden,
    hide: () => {
      close()
      button.focus()
    },
    update: (next) => {
      choices = next
      button.hidden = choices.length === 0
      close()
    },
  }
}
