/**
 * The survivor's keyboard and mouse capture, kept apart from the game so it
 * can be driven by real event dispatch in a test.
 *
 * A key is read by its physical place (`event.code`) when the browser gives
 * one, and by its meaning (`event.key`) when it does not — an empty or
 * `Unidentified` code, as some keyboards, remote desktops and input tools
 * send. Both are turned into one name (`KeyW`, `Digit5`, `Space`), so a key
 * pressed by one and released by the other still lets go. Number-pad digits
 * are the row digits.
 */
export interface KeyLike {
  readonly code?: string
  readonly key?: string
  readonly repeat?: boolean
  readonly ctrlKey?: boolean
  readonly metaKey?: boolean
  readonly altKey?: boolean
  readonly target?: unknown
}

const MODIFIERS = new Set([
  'ShiftLeft',
  'ShiftRight',
  'ControlLeft',
  'ControlRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
])

const BY_KEY: Readonly<Record<string, string>> = {
  ' ': 'Space',
  Spacebar: 'Space',
  Shift: 'ShiftLeft',
  Control: 'ControlLeft',
  Alt: 'AltLeft',
  Meta: 'MetaLeft',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Up: 'ArrowUp',
  Down: 'ArrowDown',
  Left: 'ArrowLeft',
  Right: 'ArrowRight',
  Tab: 'Tab',
  Escape: 'Escape',
  Esc: 'Escape',
  Enter: 'Enter',
}

/** One name for a key, or nothing for a key the survivor has no use for. */
export function keyName(event: KeyLike): string | undefined {
  const code = event.code ?? ''
  if (code !== '' && code !== 'Unidentified') {
    const pad = /^Numpad([0-9])$/.exec(code)
    return pad === null ? code : `Digit${pad[1] ?? '0'}`
  }
  const key = event.key ?? ''
  if (/^[a-zA-Z]$/.test(key)) return `Key${key.toUpperCase()}`
  if (/^[0-9]$/.test(key)) return `Digit${key}`
  return BY_KEY[key]
}

/** Whether a key went to something being typed into, which keeps it. */
export function isEditable(target: unknown): boolean {
  if (typeof target !== 'object' || target === null) return false
  const t = target as { tagName?: unknown; isContentEditable?: unknown }
  if (t.isContentEditable === true) return true
  return t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'
}

/** The slot a key chooses, 0 to 5, or nothing. */
export function slotOf(name: string | undefined): number | undefined {
  const digit = name === undefined ? null : /^Digit([1-6])$/.exec(name)
  return digit === null ? undefined : Number(digit[1]) - 1
}

/** The keys a panel answers to: close it, either way. */
const PANEL_KEYS = new Set(['Tab', 'Escape'])

/** Keys whose browser default (scrolling, moving focus) the survivor takes over. */
const TAKEN = new Set(['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'])

export interface Keys {
  /** The keys held now, by name. */
  readonly held: () => ReadonlySet<string>
  /** Let go of every key: on leaving, on losing focus, on opening a panel. */
  readonly clear: () => void
}

/**
 * Listen on `target` (the window): held keys for movement, and a single
 * `act` per press — not per repeat — for everything else. Ignored: anything
 * while not `active`, keys typed into a field, and chords with Ctrl, Alt or
 * Meta (the browser's own shortcuts), though a held Ctrl alone still counts.
 */
export function attachKeys(
  target: EventTarget,
  active: () => boolean,
  act: (name: string) => void,
  panel: () => boolean = () => false,
): Keys {
  const held = new Set<string>()
  target.addEventListener('keydown', (raw) => {
    const event = raw as Event & KeyLike
    if (!active() || isEditable(event.target)) return
    const name = keyName(event)
    if (name === undefined) return
    const chord =
      (event.ctrlKey === true || event.metaKey === true || event.altKey === true) &&
      !MODIFIERS.has(name)
    if (chord) return
    if (panel()) {
      // A panel is open: only its own keys. Nothing is held, so nothing
      // walks, and Space, Enter and the arrows keep their native work on
      // the panel's buttons.
      if (!PANEL_KEYS.has(name)) return
      if (name === 'Tab') event.preventDefault()
      if (event.repeat !== true) act(name)
      return
    }
    if (TAKEN.has(name)) event.preventDefault()
    held.add(name)
    if (event.repeat !== true) act(name)
  })
  target.addEventListener('keyup', (raw) => {
    const name = keyName(raw)
    if (name !== undefined) held.delete(name)
  })
  target.addEventListener('blur', () => {
    held.clear()
  })
  return {
    held: () => held,
    clear: () => {
      held.clear()
    },
  }
}

/** What capturing the mouse came to. */
export type Capture = 'captured' | 'refused' | 'unsupported'

/**
 * Ask for the mouse: a promise in current browsers, nothing in older ones
 * (whose answer is the `pointerlockchange` or `pointerlockerror` event), a
 * throw in some. A refusal is told, never left as a click that does nothing.
 */
export function requestCapture(element: {
  readonly requestPointerLock?: () => unknown
}): Promise<Capture> {
  if (typeof element.requestPointerLock !== 'function') return Promise.resolve('unsupported')
  try {
    const asked = element.requestPointerLock()
    if (asked instanceof Promise)
      return asked.then(
        () => 'captured' as const,
        () => 'refused' as const,
      )
    return Promise.resolve('captured')
  } catch {
    return Promise.resolve('refused')
  }
}

/** A press and release this close together, in pixels, is a click rather than a drag. */
export const CLICK_SLOP = 5

/** What the mouse does now: see `createCaptureGate`. */
type MouseMode = 'free' | 'captured' | 'refused'

export interface CaptureDocument {
  readonly pointerLockElement: unknown
  readonly exitPointerLock: () => void
}

export interface CaptureGate {
  readonly mode: () => MouseMode
  /** Ask for the mouse, if it may be had now. */
  readonly ask: () => void
  /**
   * Take back any right to the mouse: a request still on its way is no
   * longer this page's to keep, and a lock held now is let go.
   */
  readonly revoke: () => void
  /** The browser's `pointerlockchange`: keep a grant only while it is still allowed. */
  readonly changed: () => void
  /** The browser's `pointerlockerror`. */
  readonly failed: () => void
}

/**
 * Who owns the mouse capture, and when. A request carries the epoch it was
 * made in; `revoke` (opening Craft, leaving on foot, a world changing, the
 * page hidden) moves the epoch on and lets go of a held lock. A grant that
 * arrives later — its promise, or only its `pointerlockchange` in browsers
 * that return nothing — is let go again at once when `permitted` says no or
 * its epoch has passed, and never changes the mode: it cannot take the
 * mouse from Craft or from the orbit after leaving. A stale promise does
 * not drop a lock the current epoch has asked for and is allowed to keep.
 * An error with no request in this epoch does not force the refused mode.
 */
export function createCaptureGate(parts: {
  readonly element: { readonly requestPointerLock?: () => unknown }
  readonly document: CaptureDocument
  readonly permitted: () => boolean
  readonly onRefused: () => void
  readonly onMode: () => void
}): CaptureGate {
  const { element, document: doc, permitted } = parts
  let mode: MouseMode = 'free'
  let epoch = 0
  /** The epoch of the last request; a grant is kept only for the epoch it was asked in. */
  let asked = -1
  const held = (): boolean => doc.pointerLockElement === element
  const setMode = (next: MouseMode): void => {
    if (next === mode) return
    mode = next
    parts.onMode()
  }
  const release = (): void => {
    if (held()) doc.exitPointerLock()
  }
  return {
    mode: () => mode,
    ask: () => {
      if (!permitted() || mode === 'refused' || held()) return
      const mine = epoch
      asked = mine
      void requestCapture(element).then((result) => {
        const wanted = asked === epoch && permitted() && held()
        if (mine !== epoch) {
          // The browser does not say which request finished. A lock the
          // current epoch asked for and may keep stays.
          if (!wanted) release()
          return
        }
        if (!permitted()) {
          release()
          return
        }
        // A newer request may reject after an earlier grant was kept for
        // this epoch. The held, currently wanted lock still owns the mouse.
        if (held()) {
          setMode('captured')
          return
        }
        if (result === 'captured') return
        setMode('refused')
        parts.onRefused()
      })
    },
    revoke: () => {
      epoch += 1
      release()
      if (mode === 'captured') setMode('free')
    },
    changed: () => {
      if (held()) {
        if (!permitted() || asked !== epoch) {
          doc.exitPointerLock()
          return
        }
        setMode('captured')
        return
      }
      if (mode === 'captured') setMode('free')
    },
    failed: () => {
      if (!permitted() || asked !== epoch) return
      if (mode === 'captured' && held()) return
      setMode('refused')
      parts.onRefused()
    },
  }
}
