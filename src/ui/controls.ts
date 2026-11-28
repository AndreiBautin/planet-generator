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
  /**
   * Where the mouse is over the canvas, with no button held on it: from the
   * canvas centre (0, 0), in half canvas heights on both axes, x positive to
   * the right and y positive down. So a cursor left of centre is negative
   * wherever it is moving, and a wide screen reaches past 1 sideways.
   * Undefined when there is no hovering mouse to read: it left, a button
   * went down, the window lost focus. The caller decides what a position
   * steers, and where its neutral zone is.
   */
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

/**
 * A pointer position against a box, from its centre in half its height:
 * the same scale on both axes. A box with no height reads as one pixel
 * tall rather than dividing by nought.
 */
export function centred(
  clientX: number,
  clientY: number,
  box: {
    readonly left: number
    readonly top: number
    readonly width: number
    readonly height: number
  },
): Point {
  const half = Math.max(1, box.height / 2)
  return {
    x: (clientX - (box.left + box.width / 2)) / half,
    y: (clientY - (box.top + box.height / 2)) / half,
  }
}

export function attachGestures(
  target: HTMLElement,
  clock: Clock,
  handlers: GestureHandlers,
): () => void {
  let lastMoveAt = clock.now()
  const pointers = new Map<number, Point>()

  const gap = (): number => {
    const [a, b] = [...pointers.values()]
    return a !== undefined && b !== undefined ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }

  const down = (event: PointerEvent): void => {
    // A held button is a drag, never a position as well.
    handlers.point?.(undefined)
    target.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
    handlers.grab()
    lastMoveAt = clock.now()
  }

  const move = (event: PointerEvent): void => {
    if (event.pointerType === 'mouse' && pointers.size === 0) {
      // Every hovering move says where the cursor is now, the first included.
      const point = centred(event.clientX, event.clientY, target.getBoundingClientRect())
      if (Number.isFinite(point.x) && Number.isFinite(point.y)) handlers.point?.(point)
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
    // After a press, no position until the mouse moves again.
    if (event.pointerType === 'mouse') handlers.point?.(undefined)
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
