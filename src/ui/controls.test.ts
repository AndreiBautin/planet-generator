import { afterEach, describe, expect, it, vi } from 'vitest'

import { fixedClock } from '@/app/clock'

import { attachGestures, centred, type GestureHandlers } from './controls'

type PointSpy = ReturnType<typeof vi.fn<NonNullable<GestureHandlers['point']>>>

afterEach(() => vi.unstubAllGlobals())

/** The canvas the tests use: 1000 by 600, at (20, 30). Centre (520, 330); half height 300. */
const BOX = { left: 20, top: 30, width: 1000, height: 600 }

describe('where the mouse is, from the centre', () => {
  it('measures both axes from the centre in half canvas heights', () => {
    expect(centred(520, 330, BOX)).toEqual({ x: 0, y: 0 })
    expect(centred(820, 330, BOX)).toEqual({ x: 1, y: 0 })
    expect(centred(520, 630, BOX)).toEqual({ x: 0, y: 1 })
    expect(centred(520, 30, BOX)).toEqual({ x: 0, y: -1 })
    // Same scale both ways: 150 px is half a unit sideways and down alike.
    expect(centred(670, 480, BOX)).toEqual({ x: 0.5, y: 0.5 })
  })

  it('reaches past 1 sideways on a wide screen, and stays within 1 across a tall one', () => {
    // Landscape: the right edge is 500 px from centre, 5/3 of the half height.
    expect(centred(1020, 330, BOX).x).toBeCloseTo(5 / 3)
    expect(centred(20, 330, BOX).x).toBeCloseTo(-5 / 3)
    // Portrait, 400 by 800: the side edges are half a unit out, the top a whole one.
    const tall = { left: 0, top: 0, width: 400, height: 800 }
    expect(centred(400, 400, tall)).toEqual({ x: 0.5, y: 0 })
    expect(centred(200, 0, tall)).toEqual({ x: 0, y: -1 })
  })

  it('never divides by nought for a canvas with no height', () => {
    const flat = { left: 0, top: 0, width: 300, height: 0 }
    const point = centred(160, 0, flat)
    expect(Number.isFinite(point.x) && Number.isFinite(point.y)).toBe(true)
    expect(point).toEqual({ x: 10, y: 0 })
  })
})

describe('desktop hover and interrupted gestures', () => {
  const setup = (
    box = BOX,
  ): {
    target: HTMLElement
    win: EventTarget
    doc: EventTarget
    point: PointSpy
    drag: ReturnType<typeof vi.fn>
    grab: ReturnType<typeof vi.fn>
    release: ReturnType<typeof vi.fn>
    pinch: ReturnType<typeof vi.fn>
    dispose: () => void
  } => {
    const win = new EventTarget()
    const doc = Object.assign(new EventTarget(), { pointerLockElement: null })
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
    const target = Object.assign(new EventTarget(), {
      setPointerCapture: vi.fn(),
      clientHeight: box.height,
      getBoundingClientRect: () => box,
    }) as unknown as HTMLElement
    const point = vi.fn<NonNullable<GestureHandlers['point']>>()
    const drag = vi.fn()
    const grab = vi.fn()
    const release = vi.fn()
    const pinch = vi.fn()
    const dispose = attachGestures(target, fixedClock(0), {
      point,
      drag,
      grab,
      release,
      pinch,
      wheel: vi.fn(),
    })
    return { target, win, doc, point, drag, grab, release, pinch, dispose }
  }
  const pointer = (
    type: string,
    pointerType = 'mouse',
    clientX = 770,
    clientY = 330,
    pointerId = 1,
  ): Event => Object.assign(new Event(type), { pointerId, pointerType, clientX, clientY })

  it('keeps steering left while a cursor left of centre moves right', () => {
    const { target, point, dispose } = setup()
    target.dispatchEvent(pointer('pointermove', 'mouse', 400))
    target.dispatchEvent(pointer('pointermove', 'mouse', 410))
    const [first, second] = point.mock.calls.map(([p]) => p)
    expect(first?.x).toBeCloseTo(-0.4)
    expect(second?.x).toBeCloseTo(-110 / 300)
    // Moving right, still left of centre: both negative, the second nearer nought.
    expect(first?.x).toBeLessThan(0)
    expect(second?.x).toBeLessThan(0)
    expect(second?.x ?? 0).toBeGreaterThan(first?.x ?? 0)
    target.dispatchEvent(pointer('pointermove', 'mouse', 520, 330))
    expect(point).toHaveBeenLastCalledWith({ x: 0, y: 0 })
    target.dispatchEvent(pointer('pointermove', 'mouse', 640, 330))
    expect(point.mock.lastCall?.[0]?.x).toBeCloseTo(0.4)
    dispose()
  })

  it('reports the very first hover, with no click and no baseline move', () => {
    const { target, point, drag, grab, dispose } = setup()
    target.dispatchEvent(pointer('pointermove', 'mouse', 220, 180))
    expect(point).toHaveBeenCalledOnce()
    expect(point.mock.lastCall?.[0]?.x).toBeCloseTo(-1)
    expect(point.mock.lastCall?.[0]?.y).toBeCloseTo(-0.5)
    expect(drag).not.toHaveBeenCalled()
    expect(grab).not.toHaveBeenCalled()
    dispose()
  })

  it('scales by the canvas as drawn, landscape or portrait, and survives no height', () => {
    const portrait = setup({ left: 0, top: 0, width: 400, height: 800 })
    portrait.target.dispatchEvent(pointer('pointermove', 'mouse', 300, 600))
    expect(portrait.point).toHaveBeenLastCalledWith({ x: 0.25, y: 0.5 })
    portrait.dispose()
    const flat = setup({ left: 0, top: 0, width: 300, height: 0 })
    flat.target.dispatchEvent(pointer('pointermove', 'mouse', 150, 0))
    expect(flat.point).toHaveBeenLastCalledWith({ x: 0, y: 0 })
    flat.dispose()
  })

  it('never reports a touch or a pen as hovering', () => {
    const { target, point, dispose } = setup()
    target.dispatchEvent(pointer('pointermove', 'touch', 100))
    target.dispatchEvent(pointer('pointermove', 'pen', 100))
    expect(point).not.toHaveBeenCalled()
    dispose()
    target.dispatchEvent(pointer('pointermove'))
    expect(point).not.toHaveBeenCalled()
  })

  it('turns a held button into a drag only, and gives the position back on the next move', () => {
    const { target, point, drag, dispose } = setup()
    target.dispatchEvent(pointer('pointermove', 'mouse', 400))
    target.dispatchEvent(pointer('pointerdown', 'mouse', 400))
    expect(point).toHaveBeenLastCalledWith(undefined)
    point.mockClear()
    target.dispatchEvent(pointer('pointermove', 'mouse', 430))
    expect(point).not.toHaveBeenCalled()
    expect(drag).toHaveBeenCalledOnce()
    expect(drag.mock.lastCall?.[0]).toBe(30)
    target.dispatchEvent(pointer('pointerup', 'mouse', 430))
    expect(point).toHaveBeenLastCalledWith(undefined)
    target.dispatchEvent(pointer('pointermove', 'mouse', 460))
    expect(point.mock.lastCall?.[0]?.x).toBeCloseTo(-0.2)
    expect(drag).toHaveBeenCalledOnce()
    dispose()
  })

  it('goes neutral on leaving the canvas, and reads the position afresh on return', () => {
    const { target, point, dispose } = setup()
    target.dispatchEvent(pointer('pointermove', 'mouse', 950))
    target.dispatchEvent(pointer('pointerleave'))
    expect(point).toHaveBeenLastCalledWith(undefined)
    target.dispatchEvent(pointer('pointermove', 'mouse', 100))
    expect(point.mock.lastCall?.[0]?.x).toBeCloseTo(-1.4)
    dispose()
  })

  it.each(['blur', 'visibilitychange', 'lostpointercapture'])(
    'goes neutral and drops a stale press after %s',
    (type) => {
      const { target, win, doc, point, drag, dispose } = setup()
      target.dispatchEvent(pointer('pointermove', 'mouse', 400))
      target.dispatchEvent(pointer('pointerdown'))
      if (type === 'blur') win.dispatchEvent(new Event(type))
      else if (type === 'visibilitychange') doc.dispatchEvent(new Event(type))
      else target.dispatchEvent(pointer(type))
      expect(point).toHaveBeenLastCalledWith(undefined)
      target.dispatchEvent(pointer('pointermove'))
      expect(drag).not.toHaveBeenCalled()
      dispose()
    },
  )

  it('stops an interrupted orbit drag instead of flinging it', () => {
    const { target, win, release, dispose } = setup()
    target.dispatchEvent(pointer('pointerdown'))
    win.dispatchEvent(new Event('blur'))
    expect(release).toHaveBeenCalledWith(Number.POSITIVE_INFINITY)
    dispose()
  })

  it('keeps the touch drag and the two-finger pinch', () => {
    const { target, point, drag, pinch, release, dispose } = setup()
    target.dispatchEvent(pointer('pointerdown', 'touch', 100, 100, 1))
    target.dispatchEvent(pointer('pointermove', 'touch', 120, 100, 1))
    expect(drag).toHaveBeenLastCalledWith(20, 0, 0, 600)
    target.dispatchEvent(pointer('pointerdown', 'touch', 220, 100, 2))
    target.dispatchEvent(pointer('pointermove', 'touch', 320, 100, 2))
    expect(pinch).toHaveBeenLastCalledWith(2)
    target.dispatchEvent(pointer('pointerup', 'touch', 320, 100, 2))
    target.dispatchEvent(pointer('pointerup', 'touch', 120, 100, 1))
    expect(release).toHaveBeenCalledOnce()
    // A finger never reports a hover position, only the clearing on landing.
    expect(point.mock.calls.every(([p]) => p === undefined)).toBe(true)
    dispose()
  })
})
