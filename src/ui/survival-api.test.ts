import { describe, expect, it } from 'vitest'

import { newWorld, type World } from '@/game/world'
import worker from '@/server/worker'
import { MAX_RESPONSE_BYTES } from '@/shared/transport-limits'

import { createApi, type Answer } from './survival-api'

describe('the survival API client', () => {
  it('does not claim a server answer before contact or after a world reset', async () => {
    let calls = 0
    const api = createApi(
      'http://localhost/',
      () => newWorld('83tzj46'),
      () => undefined,
      (input, init) => {
        calls += 1
        return worker.fetch(new Request(input, init))
      },
    )
    expect(api.status()).toBe('idle')
    expect(calls).toBe(0)
    await api.fresh('83tzj46')
    expect(api.status()).toBe('ready')
    api.reset()
    expect(api.status()).toBe('idle')
    expect(calls).toBe(1)
  })
  it('rejects oversized, null, foreign-world and stale-revision answers without adopting', async () => {
    const held: World = { ...newWorld('83tzj46'), rev: 5 }
    for (const response of [
      new Response(' '.repeat(MAX_RESPONSE_BYTES + 1)),
      Response.json(null),
      Response.json({ ok: true, world: newWorld('93tzj46') }),
      Response.json({ ok: true, world: { ...held, rev: 4 } }),
      Response.json({ ok: true, world: { ...held, rev: 7 } }),
    ]) {
      let adopted = false
      const api = createApi(
        'http://localhost/',
        () => held,
        () => {
          adopted = true
        },
        () => Promise.resolve(response),
      )
      expect(await api.act(() => [0, 0, 0], { kind: 'cook' })).toBeUndefined()
      expect(adopted).toBe(false)
      expect(api.status()).toBe('offline')
    }
  })

  it('bounds queued requests while a slow request is outstanding', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    let calls = 0
    const api = createApi(
      'http://localhost/',
      () => newWorld('83tzj46'),
      () => undefined,
      async (input, init) => {
        calls += 1
        await gate
        return worker.fetch(new Request(input, init))
      },
    )
    const requests = Array.from({ length: 40 }, () => api.act(() => [0, 0, 0], { kind: 'cook' }))
    expect(api.busy()).toBe(true)
    release()
    await Promise.all(requests)
    expect(calls).toBe(16)
    expect(api.busy()).toBe(false)
  })
  it('sends each request with the world the previous answer left, in order', async () => {
    let world: World | undefined = newWorld('83tzj46')
    const seen: number[] = []
    const api = createApi(
      'http://localhost/',
      () => world,
      (answer: Answer) => {
        world = answer.world
        seen.push(answer.world.rev)
      },
      (input, init) => worker.fetch(new Request(input, init)),
    )
    const first = api.act(() => [0, 0, 0], { kind: 'arrive', anchor: [0, 1, 0] })
    const second = api.simulate(() => ({
      seconds: 1,
      at: [0, 0, 0],
      flying: 0,
      sun: 0.3,
      rain: 0,
      trees: [],
    }))
    await Promise.all([first, second])
    expect(seen).toEqual([1, 2])
    expect(world).toMatchObject({ time: 1 })
    expect(api.status()).toBe('ready')
  })

  it('says offline when the server cannot be reached, and keeps the world', async () => {
    const world = newWorld('83tzj46')
    let adopted = 0
    const api = createApi(
      'http://localhost/',
      () => world,
      () => {
        adopted += 1
      },
      () => Promise.reject(new TypeError('network')),
    )
    const statuses: string[] = []
    api.onStatus((s) => statuses.push(s))
    expect(await api.act(() => [0, 0, 0], { kind: 'cook' })).toBeUndefined()
    expect(api.status()).toBe('offline')
    expect(adopted).toBe(0)
    expect(statuses).toEqual(['waiting', 'offline'])
  })

  it('refuses an answer that is not a valid world', async () => {
    const api = createApi(
      'http://localhost/',
      () => newWorld('83tzj46'),
      () => undefined,
      () =>
        Promise.resolve(
          new Response(JSON.stringify({ ok: true, world: { v: 1 } }), { status: 200 }),
        ),
    )
    expect(await api.act(() => [0, 0, 0], { kind: 'cook' })).toBeUndefined()
    expect(api.status()).toBe('offline')
  })
})

describe('a reset', () => {
  it('does not adopt if a status listener changes worlds during ready notification', async () => {
    let adopted = false
    const api = createApi(
      'http://localhost/',
      () => newWorld('83tzj46'),
      () => {
        adopted = true
      },
      (input, init) => worker.fetch(new Request(input, init)),
    )
    api.onStatus((status) => {
      if (status === 'ready') api.reset()
    })
    expect(await api.act(() => [0, 0, 0], { kind: 'cook' })).toBeUndefined()
    expect(adopted).toBe(false)
    expect(api.status()).toBe('idle')
  })
  it('aborts old work, skips its queued actions and can start a different world', async () => {
    const adopted: string[] = []
    const statuses: string[] = []
    let calls = 0
    let started: () => void = () => undefined
    const began = new Promise<void>((resolve) => {
      started = resolve
    })
    const api = createApi(
      'http://localhost/',
      () => newWorld('83tzj46'),
      (answer) => {
        adopted.push(answer.world.seed)
      },
      async (input, init) => {
        calls += 1
        if (calls === 1) {
          started()
          await new Promise<void>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => {
                reject(new Error('aborted'))
              },
              {
                once: true,
              },
            )
          })
        }
        return worker.fetch(new Request(input, init))
      },
    )
    api.onStatus((status) => statuses.push(status))
    const old = api.act(() => [0, 0, 0], { kind: 'cook' })
    const queued = api.act(() => [0, 0, 0], { kind: 'cook' })
    await began
    api.reset()
    const fresh = api.fresh('93tzj46')
    await Promise.all([old, queued, fresh])
    expect(calls).toBe(2)
    expect(adopted).toEqual(['93tzj46'])
    expect(statuses).not.toContain('offline')
    expect(api.status()).toBe('ready')
  })
  it('drops an answer that comes back after the world changed', async () => {
    let adopted = 0
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const api = createApi(
      'http://localhost/',
      () => newWorld('83tzj46'),
      () => {
        adopted += 1
      },
      async (input, init) => {
        await gate
        return worker.fetch(new Request(input, init))
      },
    )
    const late = api.act(() => [0, 0, 0], { kind: 'arrive', anchor: [0, 1, 0] })
    api.reset()
    release()
    expect(await late).toBeUndefined()
    expect(adopted).toBe(0)
  })
})
