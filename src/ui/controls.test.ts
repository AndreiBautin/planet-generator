import { afterEach, describe, expect, it, vi } from 'vitest'

import { fixedClock } from '@/app/clock'

import { attachGestures } from './controls'

afterEach(() => vi.unstubAllGlobals())

describe('desktop hover and interrupted gestures', () => {
  const setup = (): {
    target: HTMLElement
    win: EventTarget
    doc: EventTarget
    point: ReturnType<typeof vi.fn>
    drag: ReturnType<typeof vi.fn>
    release: ReturnType<typeof vi.fn>
    dispose: () => void
  } => {
    const win = new EventTarget()
    const doc = Object.assign(new EventTarget(), { pointerLockElement: null })
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', doc)
    const target = Object.assign(new EventTarget(), {
      setPointerCapture: vi.fn(),
      clientHeight: 600,
      getBoundingClientRect: () => ({ left: 20, top: 30, width: 1000, height: 600 }),
    }) as unknown as HTMLElement
    const point = vi.fn()
    const drag = vi.fn()
    const release = vi.fn()
    const dispose = attachGestures(target, fixedClock(0), {
      point,
      drag,
      grab: vi.fn(),
      release,
      pinch: vi.fn(),
      wheel: vi.fn(),
    })
    return { target, win, doc, point, drag, release, dispose }
  }
  const pointer = (type: string, pointerType = 'mouse', clientX = 770, clientY = 330): Event =>
    Object.assign(new Event(type), { pointerId: 1, pointerType, clientX, clientY })

  it('reports small mouse motion without a button or centre dead zone, never a touch hover', () => {
    const { target, point, drag, dispose } = setup()
    target.dispatchEvent(pointer('pointermove'))
    expect(point).not.toHaveBeenCalled()
    target.dispatchEvent(pointer('pointermove', 'mouse', 776, 327))
    expect(point).toHaveBeenLastCalledWith({ x: 0.01, y: -0.005 })
    expect(drag).not.toHaveBeenCalled()
    point.mockClear()
    target.dispatchEvent(pointer('pointermove', 'touch'))
    expect(point).not.toHaveBeenCalled()
    dispose()
    target.dispatchEvent(pointer('pointermove'))
    expect(point).not.toHaveBeenCalled()
  })

  it('uses movement direction anywhere on the screen and resets on leaving', () => {
    const { target, point, dispose } = setup()
    target.dispatchEvent(pointer('pointermove', 'mouse', 950))
    target.dispatchEvent(pointer('pointermove', 'mouse', 944))
    expect(point).toHaveBeenLastCalledWith({ x: -0.01, y: 0 })
    target.dispatchEvent(pointer('pointerleave'))
    point.mockClear()
    target.dispatchEvent(pointer('pointermove', 'mouse', 100))
    expect(point).not.toHaveBeenCalled()
    target.dispatchEvent(pointer('pointermove', 'mouse', 106))
    expect(point).toHaveBeenLastCalledWith({ x: 0.01, y: 0 })
    dispose()
  })

  it('does not apply mouse motion a second time through dragging', () => {
    const { target, point, drag, dispose } = setup()
    target.dispatchEvent(pointer('pointerdown'))
    point.mockClear()
    target.dispatchEvent(pointer('pointermove', 'mouse', 776))
    expect(point).not.toHaveBeenCalled()
    expect(drag).toHaveBeenCalledOnce()
    dispose()
  })

  it.each(['blur', 'visibilitychange', 'lostpointercapture'])(
    'does not drag from a stale press after %s',
    (type) => {
      const { target, win, doc, point, drag, release, dispose } = setup()
      target.dispatchEvent(pointer('pointerdown'))
      if (type === 'blur') win.dispatchEvent(new Event(type))
      else if (type === 'visibilitychange') doc.dispatchEvent(new Event(type))
      else target.dispatchEvent(pointer(type))
      expect(point).toHaveBeenLastCalledWith(undefined)
      if (type === 'blur' || type === 'visibilitychange')
        expect(release).toHaveBeenLastCalledWith(Number.POSITIVE_INFINITY)
      target.dispatchEvent(pointer('pointermove'))
      expect(drag).not.toHaveBeenCalled()
      target.dispatchEvent(pointer('pointerleave'))
      expect(point).toHaveBeenLastCalledWith(undefined)
      dispose()
    },
  )
})
