import { describe, expect, it } from 'vitest'

import { boundedJson } from './bounded-json'

describe('bounded JSON streams', () => {
  it('assembles UTF-8 across chunk boundaries and counts bytes', async () => {
    const bytes = new TextEncoder().encode('{"name":"雪"}')
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(bytes.slice(0, 10))
        controller.enqueue(bytes.slice(10))
        controller.close()
      },
    })
    expect(await boundedJson(stream, bytes.length)).toEqual({ name: '雪' })
  })

  it('cancels at the first oversized chunk without reading the rest', async () => {
    let cancelled = false
    let reads = 0
    const stream = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          reads += 1
          controller.enqueue(new Uint8Array(32))
        },
        cancel() {
          cancelled = true
          return Promise.reject(new Error('already disconnected'))
        },
      },
      { highWaterMark: 0 },
    )
    await expect(boundedJson(stream, 16)).rejects.toThrow(RangeError)
    expect(reads).toBe(1)
    expect(cancelled).toBe(true)
    expect(stream.locked).toBe(false)
  })

  it('rejects missing, malformed and interrupted bodies and releases their lock', async () => {
    await expect(boundedJson(null, 16)).rejects.toThrow(TypeError)
    await expect(boundedJson(new Response(new Uint8Array([34, 255, 34])).body, 16)).rejects.toThrow(
      TypeError,
    )
    await expect(boundedJson(new Response('{bad').body, 16)).rejects.toThrow(SyntaxError)
    const broken = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error('read failed'))
      },
    })
    await expect(boundedJson(broken, 16)).rejects.toThrow('read failed')
    expect(broken.locked).toBe(false)
  })
})
