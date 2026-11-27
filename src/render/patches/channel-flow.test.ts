import { describe, expect, it } from 'vitest'

import { solveChannelFlow, type ChannelFlowInput } from './channel-flow'

const SIDE = 33
const STEP = 1 / 32
const at = (x: number, y: number): number => y * SIDE + x

/** Water running toward +x: travel falls with x, across is y. */
function channel(dry: (x: number, y: number) => boolean = () => false): ChannelFlowInput {
  const n = SIDE * SIDE
  const wet = new Uint8Array(n)
  const travel = new Float32Array(n)
  const across = new Float32Array(n)
  for (let y = 0; y < SIDE; y += 1) {
    for (let x = 0; x < SIDE; x += 1) {
      const i = at(x, y)
      wet[i] = dry(x, y) ? 0 : 1
      travel[i] = (SIDE - 1 - x) * STEP
      across[i] = (y - (SIDE - 1) / 2) * STEP
    }
  }
  return { side: SIDE, step: STEP, wet, travel, across }
}

const island = (x: number, y: number): boolean => x >= 14 && x <= 18 && y >= 14 && y <= 18
const speedAt = (v: Float32Array, i: number): number => Math.hypot(v[i * 2] ?? 0, v[i * 2 + 1] ?? 0)

function allFinite(...arrays: Float32Array[]): boolean {
  return arrays.every((a) => a.every((v) => Number.isFinite(v)))
}

describe('solveChannelFlow', () => {
  it('runs a straight channel downstream at the plain speed, travel falling', () => {
    const input = channel()
    const flow = solveChannelFlow(input)
    for (let y = 0; y < SIDE; y += 1) {
      for (let x = 0; x < SIDE; x += 1) {
        const i = at(x, y)
        expect(flow.velocity[i * 2]).toBeCloseTo(1, 4)
        expect(flow.velocity[i * 2 + 1]).toBeCloseTo(0, 4)
        expect(flow.travel[i]).toBeCloseTo(input.travel[i] ?? 0, 4)
        expect(flow.across[i]).toBeCloseTo(input.across[i] ?? 0, 5)
        expect(flow.wake[i]).toBe(0)
        if (x > 0) expect(flow.travel[i]).toBeLessThan(flow.travel[at(x - 1, y)] ?? 0)
      }
    }
  })

  it('keeps a banked straight channel at the plain speed with no wake', () => {
    const flow = solveChannelFlow(channel((_, y) => y < 8 || y > 24))
    for (let y = 8; y <= 24; y += 1) {
      for (let x = 0; x < SIDE; x += 1) {
        const i = at(x, y)
        expect(flow.velocity[i * 2]).toBeCloseTo(1, 3)
        expect(Math.abs(flow.velocity[i * 2 + 1] ?? 0)).toBeLessThan(1e-3)
        expect(flow.wake[i]).toBeLessThan(1e-3)
      }
    }
  })

  it('parts round a centred dry island and never flows into its walls', () => {
    const input = channel(island)
    const flow = solveChannelFlow(input)
    const { velocity: v } = flow
    // Dry nodes carry no current and pass their input through.
    for (let i = 0; i < SIDE * SIDE; i += 1) {
      if (input.wet[i] === 0) {
        expect(v[i * 2]).toBe(0)
        expect(v[i * 2 + 1]).toBe(0)
        expect(flow.travel[i]).toBe(input.travel[i])
        expect(flow.wake[i]).toBe(0)
      }
    }
    // No component into a wall beside any wet node.
    for (let y = 0; y < SIDE; y += 1) {
      for (let x = 0; x < SIDE; x += 1) {
        const i = at(x, y)
        if (input.wet[i] === 0) continue
        if (x + 1 < SIDE && input.wet[at(x + 1, y)] === 0) expect(v[i * 2]).toBeLessThanOrEqual(0)
        if (x > 0 && input.wet[at(x - 1, y)] === 0) expect(v[i * 2]).toBeGreaterThanOrEqual(0)
        if (y + 1 < SIDE && input.wet[at(x, y + 1)] === 0)
          expect(v[i * 2 + 1]).toBeLessThanOrEqual(0)
        if (y > 0 && input.wet[at(x, y - 1)] === 0) expect(v[i * 2 + 1]).toBeGreaterThanOrEqual(0)
      }
    }
    // Upstream of the island the water turns aside: up above, down below.
    expect(v[at(12, 18) * 2 + 1]).toBeGreaterThan(0.05)
    expect(v[at(12, 14) * 2 + 1]).toBeLessThan(-0.05)
    // Slack in front, faster past the flanks.
    expect(speedAt(v, at(13, 16))).toBeLessThan(0.5)
    expect(speedAt(v, at(16, 19))).toBeGreaterThan(1)
    expect(speedAt(v, at(16, 13))).toBeGreaterThan(1)
    expect(v[at(16, 19) * 2]).toBeGreaterThan(1)
    // Each flank keeps its own side's foam.
    expect(flow.across[at(16, 19)]).toBeGreaterThan(0)
    expect(flow.across[at(16, 13)]).toBeLessThan(0)
    // Symmetric about the centre line.
    for (let x = 0; x < SIDE; x += 1) {
      for (let y = 0; y < 16; y += 1) {
        const a = at(x, y)
        const b = at(x, SIDE - 1 - y)
        expect(v[a * 2]).toBeCloseTo(v[b * 2] ?? 0, 4)
        expect(v[a * 2 + 1]).toBeCloseTo(-(v[b * 2 + 1] ?? 0), 4)
      }
    }
    // The wake sits in the lee, not the front.
    const lee = Math.max(flow.wake[at(19, 16)] ?? 0, flow.wake[at(20, 16)] ?? 0)
    expect(lee).toBeGreaterThan(0.3)
    expect(flow.wake[at(13, 16)]).toBeLessThan(lee / 2)
    expect(flow.wake[at(2, 16)]).toBe(0)
    expect(flow.wake.every((w) => w >= 0 && w <= 1)).toBe(true)
  })

  it('makes travel time fall along the current at every inner node', () => {
    const input = channel(island)
    const flow = solveChannelFlow(input)
    for (let y = 1; y < SIDE - 1; y += 1) {
      for (let x = 1; x < SIDE - 1; x += 1) {
        const i = at(x, y)
        if (input.wet[i] === 0) continue
        const vx = flow.velocity[i * 2] ?? 0
        const vy = flow.velocity[i * 2 + 1] ?? 0
        const dx = at(x + (vx >= 0 ? 1 : -1), y)
        const dy = at(x, y + (vy >= 0 ? 1 : -1))
        const downs = [
          ...(input.wet[dx] === 1 && Math.abs(vx) > 1e-6 ? [flow.travel[dx] ?? 0] : []),
          ...(input.wet[dy] === 1 && Math.abs(vy) > 1e-6 ? [flow.travel[dy] ?? 0] : []),
        ]
        if (downs.length > 0) expect(flow.travel[i]).toBeGreaterThan(Math.min(...downs))
      }
    }
    // The long way round takes longer than the straight run past it.
    expect(flow.travel[at(13, 16)]).toBeGreaterThan(input.travel[at(13, 16)] ?? 0)
  })

  it('leaves a dead-end bay slack and a closed pocket still', () => {
    // A channel on rows 4..10 with a bay up from it, and a sealed pool.
    const dry = (x: number, y: number): boolean => {
      if (y >= 4 && y <= 10) return false
      if (x >= 14 && x <= 18 && y >= 11 && y <= 22) return false
      if (x >= 4 && x <= 8 && y >= 25 && y <= 29) return false
      return true
    }
    const input = channel(dry)
    const flow = solveChannelFlow(input)
    expect(speedAt(flow.velocity, at(16, 7))).toBeGreaterThan(0.8)
    expect(speedAt(flow.velocity, at(16, 20))).toBeLessThan(0.05)
    expect(speedAt(flow.velocity, at(16, 14))).toBeLessThan(speedAt(flow.velocity, at(16, 7)))
    for (let y = 25; y <= 29; y += 1) {
      for (let x = 4; x <= 8; x += 1) {
        const i = at(x, y)
        expect(speedAt(flow.velocity, i)).toBe(0)
        expect(flow.travel[i]).toBe(input.travel[i])
        expect(flow.across[i]).toBe(input.across[i])
        expect(flow.wake[i]).toBe(0)
      }
    }
    expect(allFinite(flow.travel, flow.across, flow.velocity, flow.wake)).toBe(true)
  })

  it('is deterministic and leaves its inputs unchanged', () => {
    const input = channel(island)
    const copies = {
      wet: input.wet.slice(),
      travel: input.travel.slice(),
      across: input.across.slice(),
    }
    const a = solveChannelFlow(input)
    const b = solveChannelFlow(input)
    for (const key of ['travel', 'across', 'velocity', 'wake'] as const) {
      expect(Array.from(a[key])).toEqual(Array.from(b[key]))
    }
    expect(Array.from(input.wet)).toEqual(Array.from(copies.wet))
    expect(Array.from(input.travel)).toEqual(Array.from(copies.travel))
    expect(Array.from(input.across)).toEqual(Array.from(copies.across))
    expect(allFinite(a.travel, a.across, a.velocity, a.wake)).toBe(true)
  })

  it('refuses invalid sizes with empty fields', () => {
    const input = channel()
    for (const side of [Number.NaN, 0, -3, 2.5, Number.POSITIVE_INFINITY, 4096]) {
      const flow = solveChannelFlow({ ...input, side })
      expect(flow.travel.length).toBe(0)
      expect(flow.velocity.length).toBe(0)
    }
  })

  it('stays finite when all dry, flat, short or full of NaN', () => {
    const dry = solveChannelFlow({ ...channel(), wet: new Uint8Array(SIDE * SIDE) })
    expect(dry.velocity.every((v) => v === 0)).toBe(true)
    expect(dry.wake.every((v) => v === 0)).toBe(true)
    expect(allFinite(dry.travel, dry.across)).toBe(true)

    const flat = solveChannelFlow({ ...channel(island), travel: new Float32Array(SIDE * SIDE) })
    expect(flat.velocity.every((v) => v === 0)).toBe(true)
    expect(allFinite(flat.travel, flat.across, flat.wake)).toBe(true)

    const short = solveChannelFlow({
      side: SIDE,
      step: Number.NaN,
      wet: new Uint8Array(10).fill(1),
      travel: new Float32Array(3),
      across: new Float32Array(0),
    })
    expect(short.travel.length).toBe(SIDE * SIDE)
    expect(allFinite(short.travel, short.across, short.velocity, short.wake)).toBe(true)

    const noisy = channel(island)
    const travel = noisy.travel.slice()
    const across = noisy.across.slice()
    for (let i = 0; i < travel.length; i += 7) travel[i] = Number.NaN
    for (let i = 3; i < across.length; i += 11) across[i] = Number.POSITIVE_INFINITY
    const flow = solveChannelFlow({ ...noisy, travel, across })
    expect(allFinite(flow.travel, flow.across, flow.velocity, flow.wake)).toBe(true)
    expect(flow.velocity.every((v) => Math.abs(v) <= 2 + 1e-6)).toBe(true)

    const one = solveChannelFlow({
      side: 1,
      step: 1,
      wet: Uint8Array.of(1),
      travel: Float32Array.of(5),
      across: Float32Array.of(0.5),
    })
    expect(Array.from(one.travel)).toEqual([5])
    expect(Array.from(one.velocity)).toEqual([0, 0])
  })
})

it('runs a shallow riffle faster than the deeper pool in the same open reach', () => {
  const side = 33
  const step = 1 / (side - 1)
  const wet = new Uint8Array(side * side).fill(1)
  const travel = new Float32Array(side * side)
  const across = new Float32Array(side * side)
  const depth = new Float32Array(side * side)
  for (let y = 0; y < side; y += 1)
    for (let x = 0; x < side; x += 1) {
      const i = y * side + x
      travel[i] = 1 - x * step
      across[i] = (y - 16) * step
      depth[i] = x < 16 ? 0.5 : 2
    }
  const flow = solveChannelFlow({ side, step, wet, travel, across, depth })
  const shallow = flow.velocity[(16 * side + 8) * 2] ?? 0
  const pool = flow.velocity[(16 * side + 24) * 2] ?? 0
  expect(shallow).toBeGreaterThan(pool * 1.2)
  expect(pool).toBeGreaterThan(0)
  expect(flow.travel.every(Number.isFinite)).toBe(true)
})
