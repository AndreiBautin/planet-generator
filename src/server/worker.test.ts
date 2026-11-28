import { describe, expect, it } from 'vitest'

import { unit3 } from '@/game/frame'
import { LIMITS, newWorld, parseWorld, type World } from '@/game/world'
import { ITEMS, STACK_LIMIT } from '@/game/items'
import { MAX_RESPONSE_BYTES } from '@/shared/transport-limits'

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
  it('permits only the existing Pages frontend to use the deployed Worker across origins', async () => {
    const origin = 'https://andreibautin.github.io'
    const url = 'https://terra.andreibautin94.chatgpt.site/api/terra/new'
    const preflight = await worker.fetch(
      new Request(url, {
        method: 'OPTIONS',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type',
          'sec-fetch-site': 'cross-site',
        },
      }),
    )
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe(origin)
    expect(preflight.headers.get('access-control-allow-headers')).toBe('content-type')
    expect(preflight.headers.get('access-control-allow-credentials')).toBeNull()
    expect(await preflight.text()).toBe('')
    const response = await worker.fetch(
      new Request(url, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
        body: JSON.stringify({ seed: '83tzj46' }),
      }),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('access-control-allow-origin')).toBe(origin)
    expect(response.headers.get('vary')).toBe('Origin')
    for (const target of [url, 'http://localhost:5185/api/terra/new']) {
      const rejected = await worker.fetch(
        new Request(target, {
          method: 'OPTIONS',
          headers: {
            origin: target === url ? 'https://unrelated.test' : origin,
            'access-control-request-method': 'POST',
          },
        }),
      )
      expect(rejected.status).toBe(403)
      expect(rejected.headers.get('access-control-allow-origin')).toBeNull()
    }
  })
  it('can round-trip a world populated to every storage cap without stranding the save', async () => {
    let id = 1
    const fraction = Math.sqrt(2)
    const at: readonly [number, number, number] = [
      -4999 + fraction,
      4999 - fraction,
      1e-9 / fraction,
    ]
    const resource = (prefix: string, n: number) => `${prefix}:${n.toString(36).padStart(40, '0')}`
    const items = Object.fromEntries(ITEMS.map((item) => [item, STACK_LIMIT]))
    const world: World = {
      ...newWorld('83tzj46'),
      here: 0,
      time: 10000,
      nextId: 1e9,
      sites: Array.from({ length: LIMITS.sites }, (_, site) => ({
        id: site,
        anchor: [0, 1, 0],
        pieces: Array.from({ length: LIMITS.pieces }, () => ({
          id: id++,
          kind: 'floor',
          at,
          yaw: 99.12345678912345,
          hp: 999 - fraction,
          burning: 999999.123456789,
          melts: 999999999999.1234,
        })),
        drops: Array.from({ length: LIMITS.drops }, () => ({
          id: id++,
          item: 'wood',
          count: STACK_LIMIT,
          at,
        })),
        edits: Array.from({ length: LIMITS.edits }, () => ({
          at,
          radius: 4 - fraction,
          op: 'dig',
        })),
        fires: Array.from({ length: LIMITS.fires }, () => ({
          id: id++,
          at,
          radius: 10 - fraction,
          fuel: 600 - fraction,
        })),
        creatures: Array.from({ length: LIMITS.creatures }, () => ({
          id: id++,
          kind: 'stalker',
          at,
          heading: 99.12345678912345,
          hp: 499.1234567891234,
          mood: 'stunned',
          home: [at[0], at[2]],
          timer: 99999.12345678912,
          cooldown: 99.12345678912345,
        })),
        damage: Array.from({ length: LIMITS.damage }, (_, n) => [resource('t', n), 999 - fraction]),
      })),
      removed: Array.from({ length: LIMITS.removed }, (_, n) => resource('t', n)),
      picked: Array.from({ length: LIMITS.picked }, (_, n) => [resource('b', n), 10000]),
      bags: Array.from({ length: LIMITS.bags }, (_, site) => ({ id: id++, at, site, items })),
      goals: Array.from({ length: LIMITS.goals }, () => 'a'.repeat(24)),
    }
    expect(parseWorld(world)).toEqual(world)
    const payload = JSON.stringify({
      world,
      at: [0, 0, 0],
      command: { kind: 'craft', makes: 'shovel' },
    })
    const size = new TextEncoder().encode(payload).byteLength
    expect(size).toBeGreaterThan(262144)
    expect(size).toBeLessThan(MAX_BODY)
    const response = await post('/api/terra/act', payload)
    expect(response.status).toBe(200)
    const text = await response.text()
    expect(new TextEncoder().encode(text).byteLength).toBeLessThan(MAX_RESPONSE_BYTES)
    const raw = JSON.parse(text) as { world: unknown }
    expect(parseWorld(raw.world)).toEqual(world)
  })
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
