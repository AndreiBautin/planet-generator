/**
 * The Site's API surface: one fetch-style Worker module, packaged beside
 * the static client (`scripts/package-worker.mjs`). Terra is an explorer:
 * every planet is generated on the visitor's device, in the page and its
 * browser workers, from the seed in the link. Nothing here generates,
 * stores or receives a planet, and no route accepts a body.
 *
 *   GET  /api/health                  what this is
 *   *    /api/terra/{new,act,simulate} 410: the survival game's routes, retired
 *   *    any other /api/...            404
 *
 * The survival game and its server live only in the archive branch
 * (`preserve/terra-survival-20261128`). There is no flag that brings them
 * back on this host.
 */
const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: HEADERS })

/** The survival game's former routes: gone on purpose, not missing. */
const RETIRED = new Set(['/api/terra/new', '/api/terra/act', '/api/terra/simulate'])

export const HEALTH = {
  ok: true,
  app: 'terra',
  mode: 'explorer',
  // Where planets are made: on the device, never by this host.
  generation: 'browser',
  // Routes that accept a request body.
  writes: 0,
} as const

function handle(request: Request): Response {
  const path = new URL(request.url).pathname.replace(/\/+$/, '')
  if (path === '/api/health') {
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return json(405, { ok: false, error: 'method' })
    return json(200, HEALTH)
  }
  if (RETIRED.has(path))
    return json(410, {
      ok: false,
      error: 'retired',
      detail: 'Terra is a planet explorer; the survival game is no longer served.',
    })
  return json(404, { ok: false, error: 'not found' })
}

export default {
  // Async for the fetch-handler shape; nothing awaited, no body ever read.
  fetch(request: Request): Promise<Response> {
    return Promise.resolve(handle(request))
  },
}
