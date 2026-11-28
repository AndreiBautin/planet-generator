import { describe, expect, it } from 'vitest'

import {
  attachKeys,
  isEditable,
  keyName,
  requestCapture,
  slotOf,
  type KeyLike,
} from './survival-input'

/** A keyboard event as a browser dispatches it, to the same listeners the page adds. */
function key(type: 'keydown' | 'keyup', init: KeyLike): Event {
  const event = new Event(type, { cancelable: true })
  for (const [name, value] of Object.entries(init)) {
    if (name !== 'target') Object.defineProperty(event, name, { value })
  }
  return event
}

function setup(active = true) {
  const target = new EventTarget()
  const acted: string[] = []
  let on = active
  const keys = attachKeys(
    target,
    () => on,
    (name) => acted.push(name),
  )
  return {
    target,
    acted,
    keys,
    press: (init: KeyLike) => target.dispatchEvent(key('keydown', init)),
    release: (init: KeyLike) => target.dispatchEvent(key('keyup', init)),
    setActive: (next: boolean) => {
      on = next
    },
  }
}

describe('naming a key', () => {
  it('reads the physical code, and the meaning when the code is missing or unidentified', () => {
    expect(keyName({ code: 'Digit5', key: '5' })).toBe('Digit5')
    expect(keyName({ code: 'Digit5', key: '%' })).toBe('Digit5')
    expect(keyName({ code: '', key: '5' })).toBe('Digit5')
    expect(keyName({ code: 'Unidentified', key: '5' })).toBe('Digit5')
    expect(keyName({ key: '5' })).toBe('Digit5')
    expect(keyName({ code: 'Numpad5', key: '5' })).toBe('Digit5')
    expect(keyName({ code: '', key: 'W' })).toBe('KeyW')
    expect(keyName({ code: '', key: ' ' })).toBe('Space')
    expect(keyName({ code: '', key: 'Esc' })).toBe('Escape')
    expect(keyName({ code: '', key: '%' })).toBeUndefined()
    expect(slotOf('Digit5')).toBe(4)
    expect(slotOf('Digit7')).toBeUndefined()
    expect(slotOf(undefined)).toBeUndefined()
  })

  it('knows a field being typed into', () => {
    expect(isEditable({ tagName: 'INPUT' })).toBe(true)
    expect(isEditable({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isEditable({ tagName: 'DIV', isContentEditable: true })).toBe(true)
    expect(isEditable({ tagName: 'BUTTON' })).toBe(false)
    expect(isEditable(null)).toBe(false)
  })
})

describe('the survivor’s keys, through real dispatch', () => {
  it('chooses a slot by code, by key alone and from the number pad', () => {
    const { press, acted } = setup()
    press({ code: 'Digit5', key: '5' })
    press({ code: '', key: '5' })
    press({ code: 'Unidentified', key: '5' })
    press({ code: 'Numpad5', key: '5' })
    expect(acted).toEqual(['Digit5', 'Digit5', 'Digit5', 'Digit5'])
  })

  it('holds a key across repeats, acts once, and lets go even if released by its meaning', () => {
    const { press, release, acted, keys } = setup()
    press({ code: 'KeyW', key: 'w' })
    press({ code: 'KeyW', key: 'w', repeat: true })
    expect(acted).toEqual(['KeyW'])
    expect(keys.held().has('KeyW')).toBe(true)
    release({ code: '', key: 'W' })
    expect(keys.held().has('KeyW')).toBe(false)
  })

  it('takes Space, Tab and the arrows from the browser, and leaves other keys alone', () => {
    const { target } = setup()
    const space = key('keydown', { code: 'Space', key: ' ' })
    target.dispatchEvent(space)
    expect(space.defaultPrevented).toBe(true)
    const tab = key('keydown', { code: 'Tab', key: 'Tab' })
    target.dispatchEvent(tab)
    expect(tab.defaultPrevented).toBe(true)
    const letter = key('keydown', { code: 'KeyE', key: 'e' })
    target.dispatchEvent(letter)
    expect(letter.defaultPrevented).toBe(false)
  })

  it('ignores browser shortcuts, but a held Ctrl alone still counts', () => {
    const { press, acted, keys } = setup()
    press({ code: 'KeyR', key: 'r', ctrlKey: true })
    press({ code: 'KeyT', key: 't', metaKey: true })
    expect(acted).toEqual([])
    expect(keys.held().has('KeyR')).toBe(false)
    press({ code: 'ControlLeft', key: 'Control', ctrlKey: true })
    expect(keys.held().has('ControlLeft')).toBe(true)
  })

  it('does nothing while not on foot, or for a field being typed into', () => {
    const editable = new EventTarget()
    Object.defineProperty(editable, 'tagName', { value: 'INPUT' })
    const acted: string[] = []
    attachKeys(
      editable,
      () => true,
      (name) => acted.push(name),
    )
    editable.dispatchEvent(key('keydown', { code: 'Digit1', key: '1' }))
    expect(acted).toEqual([])
    const { press, acted: idle, setActive } = setup(false)
    press({ code: 'Digit1', key: '1' })
    expect(idle).toEqual([])
    setActive(true)
    press({ code: 'Digit1', key: '1' })
    expect(idle).toEqual(['Digit1'])
  })

  it('lets go of everything when the window loses focus, or when told', () => {
    const { press, target, keys } = setup()
    press({ code: 'KeyW', key: 'w' })
    press({ code: 'ShiftLeft', key: 'Shift' })
    target.dispatchEvent(new Event('blur'))
    expect(keys.held().size).toBe(0)
    press({ code: 'KeyA', key: 'a' })
    keys.clear()
    expect(keys.held().size).toBe(0)
  })
})

describe('capturing the mouse', () => {
  it('says captured, refused or unsupported — never a silent nothing', async () => {
    expect(await requestCapture({ requestPointerLock: () => Promise.resolve() })).toBe('captured')
    expect(
      await requestCapture({ requestPointerLock: () => Promise.reject(new Error('exited')) }),
    ).toBe('refused')
    expect(
      await requestCapture({
        requestPointerLock: () => {
          throw new Error('no gesture')
        },
      }),
    ).toBe('refused')
    expect(await requestCapture({ requestPointerLock: () => undefined })).toBe('captured')
    expect(await requestCapture({})).toBe('unsupported')
  })
})
