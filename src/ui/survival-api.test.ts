import { describe, expect, it } from 'vitest'

import { newWorld, type World } from '@/game/world'
import worker from '@/server/worker'

import { createApi, type Answer } from './survival-api'

describe('the survival API client', () => {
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
