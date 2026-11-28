import { describe, expect, it } from 'vitest'

import { unit3 } from '@/game/frame'
import { newWorld, parseWorld } from '@/game/world'

import worker, { MAX_BODY } from './worker'

const post = (path: string, body: unknown, type = 'application/json'): Promise<Response> =>
  worker.fetch(
    new Request(`http://localhost${path}`, {
      method: 'POST',
      headers: { 'content-type': type },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  )

describe('the Terra worker', () => {
  it('rejects a foreign origin before reading an action', async () => {
    const response = await worker.fetch(
      new Request('http://localhost/api/terra/new', {
        method: 'POST',
        headers: { origin: 'https://elsewhere.test', 'content-type': 'application/json' },
        body: JSON.stringify({ seed: '83tzj46' }),
      }),
    )
    expect(response.status).toBe(403)
  })

  it('caps chunked and multibyte bodies by actual bytes', async () => {
    const bytes = new TextEncoder().encode(
      JSON.stringify({ seed: '83tzj46', extra: '雪'.repeat(MAX_BODY / 2) }),
    )
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes)
        controller.close()
      },
    })
    const init: RequestInit & { duplex: 'half' } = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: stream,
      duplex: 'half',
    }
    expect((await worker.fetch(new Request('http://localhost/api/terra/new', init))).status).toBe(
      413,
    )
  })
  it('answers health with its limits', async () => {
    const response = await worker.fetch(new Request('http://localhost/api/health'))
    expect(response.status).toBe(200)
    expect(response.headers.get('cache-control')).toBe('no-store')
    const body = (await response.json()) as { ok: boolean; app: string }
    expect(body).toMatchObject({ ok: true, app: 'terra' })
  })

  it('runs a whole round trip: new world, arrive, act, simulate', async () => {
    const fresh = (await (await post('/api/terra/new', { seed: '83tzj46' })).json()) as {
      world: unknown
    }
    expect(parseWorld(fresh.world)).toEqual(newWorld('83tzj46'))
    const arrived = (await (
      await post('/api/terra/act', {
        world: fresh.world,
        at: [0, 0, 0],
        command: { kind: 'arrive', anchor: unit3([0, 1, 0.2]) },
      })
    ).json()) as { ok: boolean; world: unknown }
    expect(arrived.ok).toBe(true)
    const simulated = (await (
      await post('/api/terra/simulate', {
        world: arrived.world,
        conditions: { seconds: 2, at: [0, 0, 0], flying: 0, sun: 0.4, rain: 0, trees: [] },
      })
    ).json()) as { ok: boolean; world: { time: number } }
    expect(simulated.ok).toBe(true)
    expect(simulated.world.time).toBe(2)
    // A refused command comes back with the world unchanged and a reason.
    const refused = (await (
      await post('/api/terra/act', {
        world: simulated.world,
        at: [0, 0, 0],
        command: { kind: 'craft', makes: 'axe' },
      })
    ).json()) as { ok: boolean; reason: string; world: unknown }
    expect(refused).toMatchObject({ ok: false, reason: 'Not enough' })
    expect(refused.world).toEqual(simulated.world)
  })

  it('refuses the malformed, the oversized, the wrong method and the unknown', async () => {
    expect((await post('/api/terra/act', '{not json')).status).toBe(400)
    expect((await post('/api/terra/act', { world: {}, at: [0, 0, 0], command: {} })).status).toBe(
      400,
    )
    expect((await post('/api/terra/new', { seed: 'NOPE' })).status).toBe(400)
    expect((await post('/api/terra/new', { seed: '83tzj46' }, 'text/plain')).status).toBe(400)
    expect((await post('/api/terra/new', 'x'.repeat(MAX_BODY + 10))).status).toBe(413)
    expect((await worker.fetch(new Request('http://localhost/api/terra/act'))).status).toBe(405)
    expect((await post('/api/elsewhere', {})).status).toBe(404)
    const tooLong = {
      world: newWorld('83tzj46'),
      conditions: { seconds: 60, at: [0, 0, 0], flying: 0, sun: 0, rain: 0, trees: [] },
    }
    expect((await post('/api/terra/simulate', tooLong)).status).toBe(400)
  })
})
