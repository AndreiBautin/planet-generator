/**
 * A bounded two-dimensional flow round the dry ground inside one square
 * grid of a creek, so its water parts round an island and pools behind a
 * snag rather than running straight through them.
 *
 * Grid: `side × side` nodes, `step` apart, x to the right and y up, row
 * major (`index = y * side + x`). `travel` is the distance still to run to
 * the outlet (it falls downstream) and `across` the lateral coordinate.
 *
 * 1. A harmonic potential is relaxed from the input travel: wet nodes on
 *    the grid's outer edge hold their input value (Dirichlet), and dry
 *    nodes inside are walls the stencil never reads (no flux).
 * 2. The current is minus its gradient, one-sided beside a wall, with any
 *    component into a wall removed; its speed is relative to the input's
 *    mean travel gradient (1 is the plain stream), capped at 2.
 * 3. Travel time is solved upwind, downstream first: each node takes its
 *    downstream neighbours' time weighted by the current plus
 *    `step / (|vx| + |vy|)`; edge nodes keep their input travel.
 * 4. `across` is carried from upstream neighbours, so foam keeps its
 *    identity round an obstacle, and a wake (0..1) is raised where slack
 *    or bending water touches dry ground on its lee and carried a few
 *    nodes downstream.
 *
 * Wet water no edge node reaches (a closed pocket) is still: it keeps its
 * input fields, with no current and no wake. Dry nodes pass their input
 * through (finite) and carry no current. Pure, deterministic, allocation
 * bounded by the grid; no clock, DOM or GPU.
 */
export interface ChannelFlowInput {
  readonly side: number
  readonly step: number
  readonly wet: Uint8Array
  /** Positive water depth; absent means uniform depth. */
  readonly depth?: Float32Array
  readonly travel: Float32Array
  readonly across: Float32Array
}

export interface ChannelFlow {
  readonly travel: Float32Array
  readonly across: Float32Array
  /** Two floats per node: the current's x and y, 1 for the plain stream. */
  readonly velocity: Float32Array
  readonly wake: Float32Array
}

/** Relaxation sweeps of the potential; fixed, so the work is bounded. */
const SWEEPS = 100
/** The largest grid solved; anything larger is refused as invalid. */
const MAX_SIDE = 129
/** The fastest current, as a multiple of the plain stream. */
const MAX_SPEED = 2
/** The slowest current the travel time divides by: slack water runs at most 4× slower. */
const MIN_SPEED = 0.25
/** How much of a node's wake reaches the next node downstream. */
const WAKE_CARRY = 0.82

const finite = (value: number | undefined, fallback: number): number =>
  value !== undefined && Number.isFinite(value) ? value : fallback

const clamp01 = (value: number): number => (value > 0 ? (value < 1 ? value : 1) : 0)

export function solveChannelFlow(input: ChannelFlowInput): ChannelFlow {
  const side =
    Number.isInteger(input.side) && input.side >= 1 && input.side <= MAX_SIDE ? input.side : 0
  const n = side * side
  const step = Number.isFinite(input.step) && input.step > 0 ? input.step : 1

  const travelOut = new Float32Array(n)
  const acrossOut = new Float32Array(n)
  const velocity = new Float32Array(n * 2)
  const wake = new Float32Array(n)
  if (n === 0) return { travel: travelOut, across: acrossOut, velocity, wake }

  // Sanitised copies; the inputs are never written.
  const wet = new Uint8Array(n)
  const given = new Float64Array(n)
  const givenFinite = new Uint8Array(n)
  const lateral = new Float64Array(n)
  for (let i = 0; i < n; i += 1) {
    wet[i] = (input.wet[i] ?? 0) !== 0 ? 1 : 0
    const t = input.travel[i]
    givenFinite[i] = t !== undefined && Number.isFinite(t) ? 1 : 0
    given[i] = finite(t, 0)
    lateral[i] = finite(input.across[i], 0)
    travelOut[i] = given[i] ?? 0
    acrossOut[i] = lateral[i] ?? 0
  }

  const onEdge = (i: number): boolean => {
    const x = i % side
    const y = (i - x) / side
    return x === 0 || y === 0 || x === side - 1 || y === side - 1
  }
  // Neighbour in direction d (0 east, 1 west, 2 north, 3 south), or -1 off the grid.
  const neighbour = (i: number, d: number): number => {
    const x = i % side
    switch (d) {
      case 0:
        return x + 1 < side ? i + 1 : -1
      case 1:
        return x > 0 ? i - 1 : -1
      case 2:
        return i + side < n ? i + side : -1
      default:
        return i - side >= 0 ? i - side : -1
    }
  }

  // Fixed nodes: wet, on the outer edge, with a finite travel.
  const fixed = new Uint8Array(n)
  for (let i = 0; i < n; i += 1) {
    if (wet[i] === 1 && givenFinite[i] === 1 && onEdge(i)) fixed[i] = 1
  }

  // Open water: wet nodes joined to a fixed node through wet neighbours.
  const open = new Uint8Array(n)
  const queue = new Int32Array(n)
  let head = 0
  let tail = 0
  for (let i = 0; i < n; i += 1) {
    if (fixed[i] === 1) {
      open[i] = 1
      queue[tail++] = i
    }
  }
  while (head < tail) {
    const i = queue[head++] ?? 0
    for (let d = 0; d < 4; d += 1) {
      const j = neighbour(i, d)
      if (j >= 0 && wet[j] === 1 && open[j] === 0) {
        open[j] = 1
        queue[tail++] = j
      }
    }
  }
  const count = tail
  if (count === 0) return { travel: travelOut, across: acrossOut, velocity, wake }

  // 1. The potential, from the input travel, by over-relaxed Gauss-Seidel.
  let mean = 0
  let finiteCount = 0
  for (let i = 0; i < n; i += 1) {
    if (open[i] === 1 && givenFinite[i] === 1) {
      mean += given[i] ?? 0
      finiteCount += 1
    }
  }
  mean = finiteCount > 0 ? mean / finiteCount : 0
  // Depth weights the steady discharge: a shallow riffle and a deeper
  // pool should not carry the same velocity at the same head gradient.
  let depthSum = 0
  let depthCount = 0
  for (let i = 0; i < n; i += 1)
    if (open[i] === 1) {
      const depth = input.depth?.[i]
      if (depth !== undefined && Number.isFinite(depth) && depth > 0) {
        depthSum += depth
        depthCount += 1
      }
    }
  const meanDepth = depthCount > 0 ? depthSum / depthCount : 1
  const conductance = new Float64Array(n)
  for (let i = 0; i < n; i += 1)
    conductance[i] = Math.max(0.25, Math.min(4, finite(input.depth?.[i], meanDepth) / meanDepth))
  const phi = new Float64Array(n)
  for (let i = 0; i < n; i += 1) {
    if (open[i] === 1) phi[i] = givenFinite[i] === 1 ? (given[i] ?? 0) : mean
  }
  const omega = Math.min(1.9, Math.max(1, 2 / (1 + Math.sin(Math.PI / Math.max(side, 2)))))
  for (let sweep = 0; sweep < SWEEPS; sweep += 1) {
    for (let i = 0; i < n; i += 1) {
      if (open[i] === 0 || fixed[i] === 1) continue
      let sum = 0
      let k = 0
      for (let d = 0; d < 4; d += 1) {
        const j = neighbour(i, d)
        if (j >= 0 && open[j] === 1) {
          const mobility = ((conductance[i] ?? 1) + (conductance[j] ?? 1)) * 0.5
          sum += (phi[j] ?? 0) * mobility
          k += mobility
        }
      }
      if (k === 0) continue
      const was = phi[i] ?? 0
      phi[i] = was + omega * (sum / k - was)
    }
  }

  // Gradient along one axis (east/west or north/south) over valid neighbours.
  const slope = (
    field: Float64Array,
    i: number,
    plus: number,
    minus: number,
    valid: (j: number) => boolean,
  ): number => {
    const p = plus >= 0 && valid(plus)
    const m = minus >= 0 && valid(minus)
    const here = field[i] ?? 0
    if (p && m) return ((field[plus] ?? 0) - (field[minus] ?? 0)) / (2 * step)
    if (p) return ((field[plus] ?? 0) - here) / step
    if (m) return (here - (field[minus] ?? 0)) / step
    return 0
  }
  const isWall = (j: number): boolean => j >= 0 && wet[j] === 0
  const isOpen = (j: number): boolean => open[j] === 1
  const isGiven = (j: number): boolean => open[j] === 1 && givenFinite[j] === 1

  // 2. The reference: the input's mean travel gradient over open water.
  let reference = 0
  let referenced = 0
  for (let i = 0; i < n; i += 1) {
    if (open[i] === 0 || givenFinite[i] === 0) continue
    const gx = slope(given, i, neighbour(i, 0), neighbour(i, 1), isGiven)
    const gy = slope(given, i, neighbour(i, 2), neighbour(i, 3), isGiven)
    const g = Math.hypot(gx, gy)
    if (Number.isFinite(g)) {
      reference += g
      referenced += 1
    }
  }
  reference = referenced > 0 ? reference / referenced : 0
  const flowing = Number.isFinite(reference) && reference > 1e-12

  const vx = new Float64Array(n)
  const vy = new Float64Array(n)
  // The current before walls are honoured: which way the water presses.
  const px = new Float64Array(n)
  const py = new Float64Array(n)
  if (flowing) {
    for (let i = 0; i < n; i += 1) {
      if (open[i] === 0) continue
      const east = neighbour(i, 0)
      const west = neighbour(i, 1)
      const north = neighbour(i, 2)
      const south = neighbour(i, 3)
      let x = -slope(phi, i, east, west, isOpen)
      let y = -slope(phi, i, north, south, isOpen)
      px[i] = x
      py[i] = y
      // No water through a wall.
      if (isWall(east)) x = Math.min(x, 0)
      if (isWall(west)) x = Math.max(x, 0)
      if (isWall(north)) y = Math.min(y, 0)
      if (isWall(south)) y = Math.max(y, 0)
      const raw = Math.hypot(x, y)
      if (!(raw > 0) || !Number.isFinite(raw)) continue
      const speed = Math.min(raw / reference, MAX_SPEED)
      vx[i] = (x / raw) * speed
      vy[i] = (y / raw) * speed
      velocity[i * 2] = vx[i] ?? 0
      velocity[i * 2 + 1] = vy[i] ?? 0
    }
  }

  // Open nodes by potential, lowest (most downstream) first; ties by index.
  const order = Array.from(queue.subarray(0, count))
  order.sort((a, b) => (phi[a] ?? 0) - (phi[b] ?? 0) || a - b)

  // 3. Travel time, downstream first.
  const time = new Float64Array(n)
  for (let i = 0; i < n; i += 1) time[i] = fixed[i] === 1 ? (given[i] ?? 0) : (phi[i] ?? 0)
  if (flowing) {
    for (const i of order) {
      if (fixed[i] === 1) continue
      const x = vx[i] ?? 0
      const y = vy[i] ?? 0
      const here = phi[i] ?? 0
      const down = (j: number): boolean => j >= 0 && open[j] === 1 && (phi[j] ?? 0) < here
      const dx = neighbour(i, x >= 0 ? 0 : 1)
      const dy = neighbour(i, y >= 0 ? 2 : 3)
      let weight = 0
      let sum = 0
      if (down(dx) && x !== 0) {
        weight += Math.abs(x)
        sum += Math.abs(x) * (time[dx] ?? 0)
      }
      if (down(dy) && y !== 0) {
        weight += Math.abs(y)
        sum += Math.abs(y) * (time[dy] ?? 0)
      }
      const pace = Math.max(Math.abs(x) + Math.abs(y), MIN_SPEED)
      if (weight > 0) {
        time[i] = sum / weight + step / pace
        continue
      }
      // Slack water: follow the lowest open neighbour below.
      let best = -1
      for (let d = 0; d < 4; d += 1) {
        const j = neighbour(i, d)
        if (down(j) && (best < 0 || (phi[j] ?? 0) < (phi[best] ?? 0))) best = j
      }
      if (best >= 0) time[i] = (time[best] ?? 0) + step / pace
    }
  }

  // 4. Across and the wake, upstream first.
  const carried = new Float64Array(n)
  for (let i = 0; i < n; i += 1) carried[i] = lateral[i] ?? 0
  const source = new Float64Array(n)
  if (flowing) {
    for (let i = 0; i < n; i += 1) {
      if (open[i] === 0) continue
      const x = vx[i] ?? 0
      const y = vy[i] ?? 0
      const speed = Math.hypot(x, y)
      // Which way the dry ground lies, over the eight neighbours.
      const cx = i % side
      const cy = (i - cx) / side
      let ox = 0
      let oy = 0
      for (let by = -1; by <= 1; by += 1) {
        for (let bx = -1; bx <= 1; bx += 1) {
          const nx = cx + bx
          const ny = cy + by
          if ((bx === 0 && by === 0) || nx < 0 || ny < 0 || nx >= side || ny >= side) continue
          if (wet[ny * side + nx] === 0) {
            ox += bx
            oy += by
          }
        }
      }
      const reach = Math.hypot(ox, oy)
      if (!(reach > 0)) continue
      // Facing the dry ground (+1) or leaving it (-1), by the pressing current,
      // which still points into a wall where the held current has stopped.
      const press = Math.hypot(px[i] ?? 0, py[i] ?? 0)
      const facing = press > 1e-12 ? ((px[i] ?? 0) * ox + (py[i] ?? 0) * oy) / (press * reach) : 0
      const lee = clamp01(0.5 - facing)
      const slack = clamp01(1 - speed)
      let bend = 0
      if (speed > 1e-9) {
        for (let d = 0; d < 4; d += 1) {
          const j = neighbour(i, d)
          if (j < 0 || open[j] === 0) continue
          const s = Math.hypot(vx[j] ?? 0, vy[j] ?? 0)
          if (s > 1e-9) {
            const turn = 1 - (x * (vx[j] ?? 0) + y * (vy[j] ?? 0)) / (speed * s)
            bend = Math.max(bend, clamp01(turn * 2))
          }
        }
      }
      source[i] = lee * Math.max(slack, bend)
    }
  }
  const trail = new Float64Array(n)
  for (let at = order.length - 1; at >= 0; at -= 1) {
    const i = order[at] ?? 0
    trail[i] = source[i] ?? 0
    if (fixed[i] === 1 || !flowing) continue
    const x = vx[i] ?? 0
    const y = vy[i] ?? 0
    const here = phi[i] ?? 0
    const up = (j: number): boolean => j >= 0 && open[j] === 1 && (phi[j] ?? 0) > here
    const ux = neighbour(i, x >= 0 ? 1 : 0)
    const uy = neighbour(i, y >= 0 ? 3 : 2)
    let weight = 0
    let sumAcross = 0
    let sumWake = 0
    if (up(ux) && x !== 0) {
      weight += Math.abs(x)
      sumAcross += Math.abs(x) * (carried[ux] ?? 0)
      sumWake += Math.abs(x) * (trail[ux] ?? 0)
    }
    if (up(uy) && y !== 0) {
      weight += Math.abs(y)
      sumAcross += Math.abs(y) * (carried[uy] ?? 0)
      sumWake += Math.abs(y) * (trail[uy] ?? 0)
    }
    if (weight > 0) {
      carried[i] = sumAcross / weight
      trail[i] = Math.max(trail[i] ?? 0, WAKE_CARRY * (sumWake / weight))
    }
  }

  for (let i = 0; i < n; i += 1) {
    if (open[i] === 0) continue
    travelOut[i] = finite(time[i], given[i] ?? 0)
    acrossOut[i] = finite(carried[i], lateral[i] ?? 0)
    wake[i] = clamp01(finite(trail[i], 0))
  }
  return { travel: travelOut, across: acrossOut, velocity, wake }
}
