import { describe, expect, it } from 'vitest'

import {
  attachKeys,
  createCaptureGate,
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

describe('with Craft open', () => {
  function panelSetup() {
    const target = new EventTarget()
    const acted: string[] = []
    let open = true
    const keys = attachKeys(
      target,
      () => true,
      (name) => acted.push(name),
      () => open,
    )
    const send = (type: 'keydown' | 'keyup', init: KeyLike): Event => {
      const event = key(type, init)
      target.dispatchEvent(event)
      return event
    }
    return {
      acted,
      keys,
      send,
      close: () => {
        open = false
      },
    }
  }

  it('holds nothing and acts on nothing but Tab and Escape', () => {
    const { acted, keys, send } = panelSetup()
    send('keydown', { code: 'KeyW', key: 'w' })
    send('keydown', { code: 'Digit5', key: '5' })
    send('keydown', { code: 'KeyE', key: 'e' })
    send('keydown', { code: 'KeyF', key: 'f' })
    expect(keys.held().size).toBe(0)
    expect(acted).toEqual([])
    const tab = send('keydown', { code: 'Tab', key: 'Tab' })
    const escape = send('keydown', { code: 'Escape', key: 'Escape' })
    expect(acted).toEqual(['Tab', 'Escape'])
    expect(tab.defaultPrevented).toBe(true)
    expect(escape.defaultPrevented).toBe(false)
  })

  it('leaves Space, Enter and the arrows to the recipe buttons', () => {
    const { send } = panelSetup()
    for (const init of [
      { code: 'Space', key: ' ' },
      { code: 'Enter', key: 'Enter' },
      { code: 'ArrowDown', key: 'ArrowDown' },
    ])
      expect(send('keydown', init).defaultPrevented).toBe(false)
  })

  it('does not walk on after closing with a key pressed inside the panel', () => {
    const { keys, send, close } = panelSetup()
    send('keydown', { code: 'KeyW', key: 'w' })
    close()
    keys.clear()
    expect(keys.held().has('KeyW')).toBe(false)
    // Held again only by a press after the panel closed.
    send('keydown', { code: 'KeyW', key: 'w', repeat: true })
    expect(keys.held().has('KeyW')).toBe(true)
  })
})

describe('who owns the mouse', () => {
  /** A page and a canvas whose lock the test grants by hand, as the browser would later. */
  function page(api: 'promise' | 'void' | 'reject' = 'promise') {
    const doc = {
      pointerLockElement: null as unknown,
      exits: 0,
      exitPointerLock() {
        doc.pointerLockElement = null
        doc.exits += 1
      },
    }
    const pending: { grant: () => void; refuse: () => void }[] = []
    const element = {
      requestPointerLock: (): Promise<void> | undefined => {
        if (api === 'void') return undefined
        return new Promise<void>((resolve, reject) => {
          pending.push({
            grant: () => {
              doc.pointerLockElement = element
              resolve()
            },
            refuse: () => {
              reject(new Error('exited'))
            },
          })
        })
      },
    }
    let permitted = true
    let refusals = 0
    const gate = createCaptureGate({
      element,
      document: doc,
      permitted: () => permitted,
      onRefused: () => {
        refusals += 1
      },
      onMode: () => undefined,
    })
    const settle = (): Promise<void> =>
      new Promise((resolve) => {
        setTimeout(resolve, 0)
      })
    return {
      element,
      doc,
      gate,
      settle,
      grant: () => pending.at(-1)?.grant(),
      refuse: () => pending.at(-1)?.refuse(),
      first: () => pending[0],
      /** The browser locking without any promise, then telling the page. */
      lockNow: () => {
        doc.pointerLockElement = element
        gate.changed()
      },
      forbid: () => {
        permitted = false
      },
      allow: () => {
        permitted = true
      },
      refusals: () => refusals,
    }
  }

  it('keeps a grant that was asked for while allowed', async () => {
    const p = page()
    p.gate.ask()
    p.grant()
    p.gate.changed()
    await p.settle()
    expect(p.gate.mode()).toBe('captured')
    expect(p.doc.exits).toBe(0)
    // Esc: the browser lets go, and the page is free to ask again.
    p.doc.pointerLockElement = null
    p.gate.changed()
    expect(p.gate.mode()).toBe('free')
  })

  it('keeps a wanted earlier grant when the newer request rejects', async () => {
    const p = page()
    p.gate.ask()
    const earlier = p.first()
    p.gate.revoke()
    p.gate.ask()
    earlier?.grant()
    p.gate.changed()
    await p.settle()
    p.refuse()
    await p.settle()
    expect(p.doc.pointerLockElement).toBe(p.element)
    expect(p.gate.mode()).toBe('captured')
    expect(p.refusals()).toBe(0)
    p.doc.pointerLockElement = null
    p.gate.changed()
    expect(p.gate.mode()).toBe('free')
    p.gate.ask()
    p.grant()
    p.gate.changed()
    await p.settle()
    expect(p.gate.mode()).toBe('captured')
  })

  it('lets go of a grant that arrives after Craft opened or the survivor left', async () => {
    const p = page()
    p.gate.ask()
    p.forbid()
    p.gate.revoke()
    // The browser's grant lands late: change event first, then the promise.
    p.grant()
    p.gate.changed()
    await p.settle()
    expect(p.doc.pointerLockElement).toBeNull()
    expect(p.doc.exits).toBeGreaterThanOrEqual(1)
    expect(p.gate.mode()).toBe('free')
  })

  it('lets go of a late grant even if Craft was closed again before it landed', async () => {
    const p = page()
    p.gate.ask()
    p.gate.revoke()
    p.allow()
    p.grant()
    p.gate.changed()
    await p.settle()
    expect(p.doc.pointerLockElement).toBeNull()
    expect(p.gate.mode()).toBe('free')
  })

  it('releases a lock granted with no promise at all once it is no longer the page’s', () => {
    const p = page('void')
    p.gate.ask()
    p.gate.revoke()
    p.lockNow()
    expect(p.doc.pointerLockElement).toBeNull()
    expect(p.gate.mode()).toBe('free')
    // Asked again, allowed: kept.
    p.gate.ask()
    p.lockNow()
    expect(p.gate.mode()).toBe('captured')
  })

  it('does not ask while it may not, and revoking a held lock lets it go', async () => {
    const p = page()
    p.forbid()
    p.gate.ask()
    p.grant()
    expect(p.doc.pointerLockElement).toBeNull()
    p.allow()
    p.gate.ask()
    p.grant()
    p.gate.changed()
    await p.settle()
    expect(p.gate.mode()).toBe('captured')
    p.gate.revoke()
    expect(p.doc.pointerLockElement).toBeNull()
    expect(p.gate.mode()).toBe('free')
  })

  it('a refusal is told once, keeps the drag fallback, and stops asking', async () => {
    const p = page('reject')
    p.gate.ask()
    p.refuse()
    await p.settle()
    expect(p.gate.mode()).toBe('refused')
    expect(p.refusals()).toBe(1)
    p.gate.ask()
    await p.settle()
    expect(p.refusals()).toBe(1)
    // A pointerlockerror while not allowed, or with no request in this epoch, changes nothing.
    const q = page()
    q.forbid()
    q.gate.failed()
    expect(q.gate.mode()).toBe('free')
    q.allow()
    q.gate.failed()
    expect(q.gate.mode()).toBe('free')
    q.gate.ask()
    q.gate.failed()
    expect(q.gate.mode()).toBe('refused')
    expect(q.refusals()).toBe(1)
  })

  it('does not release a newer grant when an older promise settles', async () => {
    const promised = page()
    promised.gate.ask()
    const older = promised.first()
    if (older === undefined) throw new Error('no request')
    promised.gate.revoke()
    promised.allow()
    promised.gate.ask()
    promised.grant()
    promised.gate.changed()
    await promised.settle()
    expect(promised.gate.mode()).toBe('captured')
    const exits = promised.doc.exits
    older.grant()
    await promised.settle()
    expect(promised.doc.exits).toBe(exits)
    expect(promised.doc.pointerLockElement).toBe(promised.element)
    expect(promised.gate.mode()).toBe('captured')

    const legacy = page('void')
    legacy.gate.ask()
    legacy.gate.revoke()
    legacy.gate.ask()
    legacy.lockNow()
    expect(legacy.gate.mode()).toBe('captured')
    await legacy.settle()
    expect(legacy.doc.pointerLockElement).toBe(legacy.element)
    expect(legacy.gate.mode()).toBe('captured')
    // The revoked ask never held the mouse, so the stale completion adds no exit.
    expect(legacy.doc.exits).toBe(0)
  })

  it('ignores an error revoked before another ask, and refuses the ask that is current', async () => {
    const revoked = page()
    revoked.gate.ask()
    revoked.gate.revoke()
    revoked.allow()
    revoked.gate.failed()
    expect(revoked.gate.mode()).toBe('free')
    expect(revoked.refusals()).toBe(0)
    revoked.gate.ask()
    revoked.grant()
    revoked.gate.changed()
    await revoked.settle()
    expect(revoked.gate.mode()).toBe('captured')

    const current = page('reject')
    current.gate.ask()
    current.refuse()
    await current.settle()
    expect(current.gate.mode()).toBe('refused')
    expect(current.refusals()).toBe(1)
    current.gate.ask()
    await current.settle()
    expect(current.refusals()).toBe(1)
  })
})
