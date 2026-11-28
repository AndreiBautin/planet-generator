import type { Command } from '@/game/act'
import type { V3 } from '@/game/frame'
import type { Conditions } from '@/game/simulate'
import { parseWorld, type World } from '@/game/world'
import { boundedJson } from '@/shared/bounded-json'
import { MAX_RESPONSE_BYTES } from '@/shared/transport-limits'

/**
 * Talking to Terra's server (src/server/worker.ts) on the page's own origin.
 * One request at a time, in order. A request's world is read when it is
 * sent, not when it was asked for, and each answer is adopted (`adopt`)
 * before the next goes out: two quick presses on one log are decided one
 * after the other, on the world the first left, so nothing is taken twice.
 *
 * The status is what actually happened last: `idle` before this world's
 * first answer, `ready` after an answer,
 * `waiting` while one is out, `offline` when the last one failed. A failed
 * request leaves the world exactly as it was — the last answer is kept and
 * saved — and the next one tries again.
 */
export type Status = 'idle' | 'ready' | 'waiting' | 'offline'

export interface Answer {
  readonly ok: boolean
  readonly world: World
  readonly events: readonly string[]
  readonly reason?: string
}

const TIMEOUT_MS = 8000
const MAX_PENDING = 16
type RequestBody =
  | { seed: string }
  | { world: World; at: V3; command: Command }
  | { world: World; conditions: Conditions }

export interface Api {
  readonly status: () => Status
  readonly onStatus: (listener: (status: Status) => void) => void
  readonly fresh: (seed: string) => Promise<Answer | undefined>
  /** Ask for a command, on the world held when it is sent; nothing is sent without one. */
  readonly act: (at: () => V3, command: Command) => Promise<Answer | undefined>
  readonly simulate: (conditions: () => Conditions) => Promise<Answer | undefined>
  /** Whether a request is out now. */
  readonly busy: () => boolean
  /** Forget what is on its way: its answers are about a world no longer held. */
  readonly reset: () => void
}

export function createApi(
  base: string,
  held: () => World | undefined,
  adopt: (answer: Answer) => void,
  fetcher: typeof fetch = fetch.bind(globalThis),
): Api {
  let status: Status = 'idle'
  let listener: (status: Status) => void = () => undefined
  let queue: Promise<unknown> = Promise.resolve()
  let out = 0
  let pending = 0
  let epoch = 0
  let inflight: AbortController | undefined
  const set = (next: Status): void => {
    if (next === status) return
    status = next
    listener(next)
  }
  const post = (path: string, body: () => RequestBody | undefined): Promise<Answer | undefined> => {
    if (pending >= MAX_PENDING) return Promise.resolve(undefined)
    pending += 1
    const asked = epoch
    const run = async (): Promise<Answer | undefined> => {
      if (asked !== epoch) return undefined
      const sent = body()
      if (sent === undefined) return undefined
      out += 1
      set('waiting')
      const abort = new AbortController()
      inflight = abort
      const timer = setTimeout(() => {
        abort.abort()
      }, TIMEOUT_MS)
      try {
        const response = await fetcher(new URL(`api/terra/${path}`, base).href, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(sent),
          signal: abort.signal,
          credentials: 'omit',
        })
        if (!response.ok) throw new Error(String(response.status))
        const payload = await boundedJson(response.body, MAX_RESPONSE_BYTES)
        if (typeof payload !== 'object' || payload === null) throw new Error('bad response')
        const raw = payload as Record<string, unknown>
        const world = parseWorld(raw.world)
        if (world === undefined) throw new Error('bad world')
        const seed = 'seed' in sent ? sent.seed : sent.world.seed
        const revision = 'world' in sent ? sent.world.rev : 0
        if (world.seed !== seed || world.rev < revision || world.rev > revision + 1)
          throw new Error('wrong world or revision')
        if (asked !== epoch) return undefined
        const events = Array.isArray(raw.events)
          ? raw.events.filter((e): e is string => typeof e === 'string')
          : []
        set('ready')
        const answer: Answer = {
          ok: raw.ok === true,
          world,
          events,
          ...(typeof raw.reason === 'string' ? { reason: raw.reason } : {}),
        }
        if (asked !== epoch) return undefined
        adopt(answer)
        return answer
      } catch {
        if (asked !== epoch) return undefined
        set('offline')
        return undefined
      } finally {
        clearTimeout(timer)
        if (inflight === abort) inflight = undefined
        out -= 1
      }
    }
    const next = queue.then(run, run).finally(() => {
      pending -= 1
    })
    queue = next
    return next
  }
  return {
    status: () => status,
    onStatus: (l) => {
      listener = l
    },
    fresh: (seed) => post('new', () => ({ seed })),
    act: (at, command) =>
      post('act', () => {
        const world = held()
        return world === undefined ? undefined : { world, at: at(), command }
      }),
    simulate: (conditions) =>
      post('simulate', () => {
        const world = held()
        return world === undefined ? undefined : { world, conditions: conditions() }
      }),
    busy: () => out > 0 || pending > 0,
    reset: () => {
      epoch += 1
      inflight?.abort()
      set('idle')
    },
  }
}
