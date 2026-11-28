import { describe, expect, it } from 'vitest'

import worker, { HEALTH } from './worker'

const call = (
  path: string,
  init?: RequestInit,
  host = 'http://127.0.0.1:5185',
): Promise<Response> => worker.fetch(new Request(`${host}${path}`, init))

describe('the explorer host API', () => {
  it('says truthfully what it is: an explorer whose planets are made in the browser', async () => {
    const response = await call('/api/health')
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/json; charset=utf-8')
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(await response.json()).toEqual({
      ok: true,
      app: 'terra',
      mode: 'explorer',
      generation: 'browser',
      writes: 0,
    })
    expect(HEALTH.writes).toBe(0)
    expect((await call('/api/health/')).status).toBe(200)
    expect((await call('/api/health', { method: 'HEAD' })).status).toBe(200)
  })

  it('refuses to be written to, at health or anywhere else', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const response = await call('/api/health', {
        method,
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      expect(response.status).toBe(405)
      expect(await response.json()).toEqual({ ok: false, error: 'method' })
    }
  })

  it('answers the retired survival routes with 410 Gone, whatever is sent', async () => {
    for (const path of ['/api/terra/new', '/api/terra/act', '/api/terra/simulate/']) {
      for (const method of ['POST', 'GET', 'OPTIONS']) {
        const response = await call(path, {
          method,
          ...(method === 'POST'
            ? { headers: { 'content-type': 'application/json' }, body: '{"seed":"83tzj46"}' }
            : {}),
        })
        expect(response.status).toBe(410)
        expect(response.headers.get('cache-control')).toBe('no-store')
        const body = (await response.json()) as { ok: boolean; error: string }
        expect(body).toMatchObject({ ok: false, error: 'retired' })
      }
    }
  })

  it('grants no cross-origin access, not even to the former Pages frontend', async () => {
    const from = { origin: 'https://andreibautin.github.io', 'sec-fetch-site': 'cross-site' }
    const host = 'https://terra.andreibautin94.chatgpt.site'
    const preflight = await call(
      '/api/terra/new',
      {
        method: 'OPTIONS',
        headers: { ...from, 'access-control-request-method': 'POST' },
      },
      host,
    )
    expect(preflight.status).toBe(410)
    const health = await call('/api/health', { headers: from }, host)
    for (const response of [preflight, health]) {
      expect(response.headers.get('access-control-allow-origin')).toBeNull()
      expect(response.headers.get('access-control-allow-methods')).toBeNull()
    }
  })

  it('does not read a body it was sent, however large or malformed', async () => {
    let pulled = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1
        controller.enqueue(new Uint8Array(64 * 1024))
      },
    })
    const response = await call('/api/terra/act', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: endless,
      // Node's fetch needs this to send a stream body.
      ...({ duplex: 'half' } as Record<string, unknown>),
    })
    expect(response.status).toBe(410)
    // At most the stream's own first pull, made as it was built.
    expect(pulled).toBeLessThanOrEqual(1)
    expect((await call('/api/terra/act', { method: 'POST', body: '\u0000{' })).status).toBe(410)
  })

  it('knows nothing else under /api', async () => {
    for (const path of ['/api', '/api/', '/api/terra', '/api/terra/new/extra', '/api/healthz']) {
      const response = await call(path)
      expect(response.status).toBe(404)
      expect(await response.json()).toEqual({ ok: false, error: 'not found' })
    }
  })
})
