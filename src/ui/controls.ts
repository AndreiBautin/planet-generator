import type { Clock } from '@/app/clock'

/**
 * Pointer events in, gestures out. One finger or the mouse drags; two
 * fingers pinch; the wheel scrolls. Pointer Events rather than touch and
 * mouse separately, so a pen, a finger and a trackpad all take the same
 * path.
 *
 * What a gesture does is not decided here: the same drag turns the orbit or
 * steers a glide depending on what the camera is doing, and that is the
 * caller's to know.
 */
export interface GestureHandlers {
  /** Mouse movement in screen-height units, without a held button. Undefined resets entry. */
  readonly point?: (point: { readonly x: number; readonly y: number } | undefined) => void
  /** A finger landed. */
  readonly grab: () => void
  /** A finger moved by (dx, dy) pixels over `seconds`, on a target `height` pixels tall. */
  readonly drag: (dx: number, dy: number, seconds: number, height: number) => void
  /** The last finger lifted, `sinceMove` seconds after it last moved. */
  readonly release: (sinceMove: number) => void
  /** Two fingers spread by `factor` (new gap over old). */
  readonly pinch: (factor: number) => void
  readonly wheel: (deltaY: number) => void
}

interface Point {
  readonly x: number
  readonly y: number
}

/** A few CSS pixels of hand jitter are free before mouse steering begins. */
const MOUSE_SLACK = 3

export function attachGestures(
  target: HTMLElement,
  clock: Clock,
  handlers: GestureHandlers,
): () => void {
  let lastMoveAt = clock.now()
  const pointers = new Map<number, Point>()
  let mouse: Point | undefined

  const gap = (): number => {
    const [a, b] = [...pointers.values()]
    return a !== undefined && b !== undefined ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  const down = (event: PointerEvent): void => {
    mouse = undefined
    handlers.point?.(undefined)
    target.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    handlers.grab()
    lastMoveAt = clock.now()
  }

  const move = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && pointers.size === 0) {
      const previous = mouse
      if (previous === undefined) mouse = { x: event.clientX, y: event.clientY }
      // The entry event establishes a baseline; returning from a button or
      // another window must not turn by the gap across the screen.
      if (previous !== undefined) {
        const dx = event.clientX - previous.x
        const dy = event.clientY - previous.y
        const distance = Math.hypot(dx, dy)
        if (distance > MOUSE_SLACK) {
          // Keep an anchor just behind the pointer. Slow intentional movement
          // accumulates past the buffer; individual tiny events are not lost.
          const share = (distance - MOUSE_SLACK) / distance
          mouse = { x: previous.x + dx * share, y: previous.y + dy * share }
          const height = Math.max(1, target.clientHeight)
          handlers.point?.({ x: (dx * share) / height, y: (dy * share) / height })
        }
      }
    }
    const before = pointers.get(event.pointerId)
    if (before === undefined) return
    const now = clock.now()
    if (pointers.size >= 2) {
      const was = gap()
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      const is = gap()
      if (was > 0) handlers.pinch(is / was)
    } else {
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      handlers.drag(
        event.clientX - before.x,
        event.clientY - before.y,
        (now - lastMoveAt) / 1000,
        target.clientHeight,
      )
    }
    lastMoveAt = now
  }

  const up = (event: PointerEvent): void => {
    mouse = undefined
    if (!pointers.delete(event.pointerId)) return
    // Lifting one finger of a pinch leaves the other holding on; only the
    // last finger lets go.
    if (pointers.size === 0) handlers.release((clock.now() - lastMoveAt) / 1000)
    else handlers.grab()
  }

  const scroll = (event: WheelEvent): void => {
    event.preventDefault()
    handlers.wheel(event.deltaY)
  }
  const neutral = (): void => {
    mouse = undefined
    handlers.point?.(undefined)
  }
  const cancel = (): void => {
    neutral()
    if (pointers.size > 0) handlers.release(Number.POSITIVE_INFINITY)
    pointers.clear()
  }
  const lost = (event: PointerEvent): void => {
    up(event)
    neutral()
  }

  target.addEventListener('pointerdown', down)
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', up)
  target.addEventListener('pointercancel', up)
  target.addEventListener('pointerleave', neutral)
  target.addEventListener('pointercancel', neutral)
  target.addEventListener('lostpointercapture', lost)
  window.addEventListener('blur', cancel)
  document.addEventListener('visibilitychange', cancel)
  target.addEventListener('wheel', scroll, { passive: false })

  return () => {
    target.removeEventListener('pointerdown', down)
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerup', up)
    target.removeEventListener('pointercancel', up)
    target.removeEventListener('pointerleave', neutral)
    target.removeEventListener('pointercancel', neutral)
    target.removeEventListener('lostpointercapture', lost)
    window.removeEventListener('blur', cancel)
    document.removeEventListener('visibilitychange', cancel)
    target.removeEventListener('wheel', scroll)
  }
}
