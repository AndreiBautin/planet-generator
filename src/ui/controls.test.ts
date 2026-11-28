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
    const dispose = attachGestures(target, fixedClock(0), {
      point,
      drag,
      grab: vi.fn(),
      release: vi.fn(),
      pinch: vi.fn(),
      wheel: vi.fn(),
    })
    return { target, win, doc, point, drag, dispose }
  }
  const pointer = (type: string, pointerType = 'mouse'): Event =>
    Object.assign(new Event(type), { pointerId: 1, pointerType, clientX: 770, clientY: 330 })

  it('reports mouse position with no button press, but never invents a touch hover', () => {
    const { target, point, drag, dispose } = setup()
    target.dispatchEvent(pointer('pointermove'))
    expect(point).toHaveBeenLastCalledWith({ x: 0.5, y: 0 })
    expect(drag).not.toHaveBeenCalled()
    point.mockClear()
    target.dispatchEvent(pointer('pointermove', 'touch'))
    expect(point).not.toHaveBeenCalled()
    dispose()
    target.dispatchEvent(pointer('pointermove'))
    expect(point).not.toHaveBeenCalled()
  })

  it.each(['blur', 'visibilitychange', 'lostpointercapture'])(
    'does not drag from a stale press after %s',
    (type) => {
      const { target, win, doc, point, drag, dispose } = setup()
      target.dispatchEvent(pointer('pointerdown'))
      if (type === 'blur') win.dispatchEvent(new Event(type))
      else if (type === 'visibilitychange') doc.dispatchEvent(new Event(type))
      else target.dispatchEvent(pointer(type))
      expect(point).toHaveBeenLastCalledWith(undefined)
      target.dispatchEvent(pointer('pointermove'))
      expect(drag).not.toHaveBeenCalled()
      target.dispatchEvent(pointer('pointerleave'))
      expect(point).toHaveBeenLastCalledWith(undefined)
      dispose()
    },
  )
})
