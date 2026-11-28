import { act, parseCommand } from '@/game/act'
import { MAX_BATCH, parseConditions, simulate } from '@/game/simulate'
import { LIMITS, newWorld, parseWorld, readV3, WORLD_VERSION } from '@/game/world'
import { boundedJson } from '@/shared/bounded-json'
import { MAX_REQUEST_BYTES } from '@/shared/transport-limits'
import { PORTFOLIO_ORIGIN, TERRA_PUBLIC_ORIGIN } from '@/shared/deployment'

/**
 * Terra's server: a fetch-style Worker module. It keeps nothing between
 * requests — no account, no database, no log of who asked. Each request
 * carries the world the browser holds and one command, or a batch of time
 * to simulate; the answer is the world after it, computed here.
 *
 *   GET  /api/health          what this is and its limits
 *   POST /api/terra/new       a fresh world for a seed
 *   POST /api/terra/act       { world, at, command } → { ok, world, events, reason? }
 *   POST /api/terra/simulate  { world, conditions } → { ok, world, events }
 *
 * Everything read is bounded: the body's size, every list in the world
 * (`LIMITS`), the seconds a batch may cover (`MAX_BATCH`), and therefore the
 * steps run. A malformed or oversized request is refused whole (400/413);
 * nothing is mended quietly.
 */
export const MAX_BODY = MAX_REQUEST_BYTES

const HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: HEADERS })

const refuse = (status: number, error: string): Response => json(status, { ok: false, error })

async function readBody(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY) throw new RangeError('too large')
  const type = request.headers.get('content-type') ?? ''
  if (!type.toLowerCase().startsWith('application/json')) throw new TypeError('not json')
  return boundedJson(request.body, MAX_BODY)
}

const field = (body: unknown, name: string): unknown =>
  typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined

async function handle(request: Request): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '')
  const origin = request.headers.get('origin')
  const pages = url.origin === TERRA_PUBLIC_ORIGIN && origin === PORTFOLIO_ORIGIN
  if (
    (!pages && request.headers.get('sec-fetch-site') === 'cross-site') ||
    (origin !== null && origin !== url.origin && !pages)
  )
    return refuse(403, 'origin')
  if (path === '/api/health') {
    if (request.method !== 'GET') return refuse(405, 'method')
    return json(200, {
      ok: true,
      app: 'terra',
      version: WORLD_VERSION,
      limits: { body: MAX_BODY, batchSeconds: MAX_BATCH, ...LIMITS },
    })
  }
  const actions = ['/api/terra/new', '/api/terra/act', '/api/terra/simulate']
  if (!actions.includes(path)) return refuse(404, 'not found')
  if (
    request.method === 'OPTIONS' &&
    pages &&
    request.headers.get('access-control-request-method') === 'POST'
  )
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-methods': 'POST',
        'access-control-allow-headers': 'content-type',
        'cache-control': 'no-store',
      },
    })
  if (request.method !== 'POST') return refuse(405, 'method')
  let body: unknown
  try {
    body = await readBody(request)
  } catch (error) {
    return error instanceof RangeError ? refuse(413, 'too large') : refuse(400, 'malformed')
  }
  if (path === '/api/terra/new') {
    const seed = field(body, 'seed')
    if (typeof seed !== 'string' || !/^[23456789abcdefghjkmnpqrstuvwxyz]{7}$/.test(seed))
      return refuse(400, 'seed')
    return json(200, { ok: true, world: newWorld(seed), events: [] })
  }
  const world = parseWorld(field(body, 'world'))
  if (world === undefined) return refuse(400, 'world')
  if (path === '/api/terra/act') {
    const command = parseCommand(field(body, 'command'))
    const at = readV3(field(body, 'at'))
    if (command === undefined) return refuse(400, 'command')
    if (at === undefined) return refuse(400, 'at')
    return json(200, act(world, at, command))
  }
  const conditions = parseConditions(field(body, 'conditions'))
  if (conditions === undefined) return refuse(400, 'conditions')
  return json(200, { ok: true, ...simulate(world, conditions) })
}

export default {
  async fetch(request: Request): Promise<Response> {
    let response: Response
    try {
      response = await handle(request)
    } catch {
      response = refuse(500, 'internal')
    }
    if (
      new URL(request.url).origin === TERRA_PUBLIC_ORIGIN &&
      request.headers.get('origin') === PORTFOLIO_ORIGIN
    ) {
      response.headers.set('access-control-allow-origin', PORTFOLIO_ORIGIN)
      response.headers.set('vary', 'Origin')
    }
    return response
  },
}
