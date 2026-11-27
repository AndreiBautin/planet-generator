/**
 * The lava sea's material: one field for where the melt goes and what it
 * carries, read by the sea's vertex shader (the relief it is raised by), its
 * normals (the same relief, differentiated on screen) and its paint and glow.
 * Written once as GLSL (`LAVA_FLOW_GLSL`) and mirrored here line for line in
 * TypeScript so it can be tested without a GPU; the numbers are written into
 * the shader from this file, so the two cannot drift apart. Not a fluid
 * simulation: a static current and patterns carried along it.
 *
 * - **The current is a stream function's curl.** `stream` is two octaves of
 *   static noise in the planet's frame; the melt runs along its level lines
 *   (`up × ∇stream`), so it swirls in slow uneven gyres rather than one
 *   global drift. The speed varies; this does not solve mass transport.
 * - **Hot lanes are streamlines.** A lane is a band around two level lines
 *   of the same stream function, switched on in stretches by a static mask:
 *   it runs exactly where the melt runs, and the melt runs faster in it.
 *   Its width is measured in planet radii (the stream's distance over its
 *   gradient), so lanes do not swell where the current is slack; its edges
 *   are ragged by the carried skin, so they are not ruled lines.
 * - **The skin is noise, not cells.** Cooling crust is a warped sum of three
 *   carried octaves of value noise, each turned off the lattice's axes: where
 *   it is thin the melt shows in irregular pools, with a dull red rim where
 *   the crust is thinning. Cracks are the level lines of two further warped
 *   octaves, narrow and broken into stretches, so the crust reads as torn
 *   skin rather than a tiled grid of glowing polygons.
 * - **Flow-aligned grain.** The stream function is constant along a
 *   streamline, so adding it to a pattern's coordinates is carried exactly:
 *   the cracks, and more the fine ropes, are drawn out along the current.
 * - **Carried by flow mapping, cruise then a short handoff.** Each pattern
 *   is read where the current has carried it from its epoch's start: for
 *   the first three quarters of a cycle that one read alone is shown, so
 *   everything rides the current; over the last quarter the next epoch's
 *   read (fresh pattern) fades in, and at the wrap it is the read shown.
 *   All three tiers (skin, cracks, ropes) share the cycle and its phase, so
 *   a stretch of sea renews once a cycle rather than some scale always
 *   renewing. The phase is a static field, so neighbouring stretches renew
 *   at different moments; the skin's renewal is a small shift, not a new
 *   pattern, so the crust seen from afar does not dissolve.
 * - **Slow.** Typical crust moves `LAVA_SPEED` radii a second, a lane up to
 *   about three times that and never past `LAVA_SPEED_MOST`. At a low glide
 *   that is a few pixels a second, a slow ooze; from orbit it is still.
 * - **Filtered by footprint.** Each octave gives way to its average once a
 *   pixel (or, for the vertices, a grid square) spans a good share of it;
 *   the skin's remaining contrast is renormalised so the open share holds,
 *   and cracks and lanes widen and dim as they go, so what they glow is kept.
 */

/** Typical crust speed, in planet radii a second. */
export const LAVA_SPEED = 0.00012
/** The fastest the melt ever runs, in a lane. */
export const LAVA_SPEED_MOST = 0.0005
/** How much faster the melt runs at a lane's heart. */
const LANE_BOOST = 2.2
/** Half width of a hot lane, in planet radii. */
const LANE_WIDTH = 0.0032
/** How much the carried skin rags a lane's edge, as a share of its distance. */
const LANE_RAG = 0.9
/** The stream levels the lanes follow. */
const LANE_LEVEL_A = 0.42
const LANE_LEVEL_B = 0.6
/** Scale of the static mask that switches lanes on in stretches. */
const LANE_ON_FREQ = 7
/** The stream function's two octaves: frequency and weight. */
const STREAM_BIG = 5
const STREAM_MID = 13
const STREAM_BIG_WEIGHT = 0.6
const STREAM_MID_WEIGHT = 0.4
/** The stream's typical tangent gradient, which `LAVA_SPEED` is measured against. */
const STREAM_NORM = 2.5
/** Seconds a flow-mapped read lives before the next has replaced it. */
export const LAVA_CYCLE = 32
/**
 * How far, in radii, a renewed crack and rope read jumps to fresh pattern:
 * far enough that it is new, so a read does not loop back to where the last
 * one started (re-read at the same place, it would repeat every cycle: a
 * pattern sliding and snapping back, not carried).
 */
const RENEW_JUMP = 0.5
/**
 * The coarse tier's renewal jump: under a raft's size, so a raft seen from
 * orbit shifts rather than dissolves as it renews, but not nought, so the
 * crust does not loop back to the same pattern every cycle.
 */
const RENEW_JUMP_COARSE = 0.006
/** The share of a cycle over which the next read fades in. */
const HANDOFF = 0.35
/**
 * Seconds of travel counted into the footprint: a crack narrower than the
 * melt moves in a few frames (an eighth of a second) is drawn as wide as that travel, so it
 * glides rather than flickers, the same way a far one is widened and dimmed.
 */
const LAVA_SMEAR = 1 / 8
/** Scale of the static field that staggers the renewal over the sea. */
const PHASE_FREQ = 3
/** The tiers' phase is the field times this, so their short handoff spreads over the whole cycle. */
const COARSE_PHASE_SPREAD = 2.5
/** Rafts of thick crust, the skin's islands, three crack networks, ropes. */
const RAFT_FREQ = 22
const ISLE_FREQ = 58
const CRACK_FREQ = 130
const CRACK_MID_FREQ = 205
const CRACK_FINE_FREQ = 340
const ROPE_FREQ = 700
/** How far one octave's value warps the next one's coordinates: rafts the islands, the fine cracks the coarse (jagging them). */
const ISLE_WARP = 1.3
const CRACK_JAG = 0.5
/** A finer kink in the cracks, seen only close up, so a crack is not a smooth curve there. */
const KINK_FREQ = 1050
const KINK = 0.22
/** Stream value added to a pattern's coordinates: draws it out along the current. */
const CRACK_STREAK = 45
const ROPE_STREAK = 260
/** The skin's two octaves' weights: rafts and islands. */
const SKIN_RAFT = 0.55
const SKIN_ISLE = 0.33
/** Where the skin opens on the melt, and the band over it where the crust is thin and dull red. */
const OPEN_AT = 0.36
const OPEN_SOFT = 0.018
const THIN_BAND = 0.08
const THIN_HEAT = 0.2
/** How much the slow regional field thickens or thins the skin. */
const REGION_BIAS = 0.22
/** Cracks' widths, in units of their noise (about a share of a wavelength). */
const CRACK_WIDTH = 0.032
const CRACK_FINE_WIDTH = 0.026
const CRACK_MID_WIDTH = 0.028
/** How slowly the cracks' heat swells and ebbs, radians a second. */
const BREATH_RATE = 0.11
/** Carried cooler skin breaks up hot lanes instead of painting a flat white stripe. */
const LANE_BASE_HEAT = 0.3
const LANE_ROPE_HEAT = 0.34
const LANE_SHRED_HEAT = 0.22
const LANE_RAFT_DIM = 0.8
const CRUST_GRAIN = 0.35
/** A pixel's angle, roughly, in radians: the fragment's footprint is the distance times this, over the facing. */
export const LAVA_PIXEL_ANGLE = 0.0012
/**
 * The angle a grid square of the sea spans at most before its patch splits
 * (`TERRAIN_MORPH.y`), and how many squares the vertex relief's footprint
 * counts as one: a scale is whole while it has about thirty squares a
 * wavelength and gone by eight. The angle below is the numeric fallback;
 * the renderer passes its live terrain split angle to `lavaLift`.
 */
export const LAVA_GRID_ANGLE = 0.01
export const LAVA_GRID_FOOTPRINT = 4
/** The share of the sea open between rafts, on average (fitted in lava-flow.test.ts). */
const OPEN_SHARE = 0.135
/** The share of the sea in the thin dull rim, on average (fitted in lava-flow.test.ts). */
const THIN_SHARE = 0.185
/** A crack's share of the crust covered, per unit of its width (fitted in lava-flow.test.ts). */
const CRACK_COVER = 2
/** The mean of the gate that breaks the coarse cracks into stretches (fitted in lava-flow.test.ts). */
const GATE_MEAN = 0.55

/** GLSL float literal of a number. */
function glsl(n: number): string {
  const text = String(n)
  return /[.e]/.test(text) ? text : `${text}.0`
}

type Vec3 = readonly [number, number, number]

const fract = (x: number): number => x - Math.floor(x)
const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const smoothstep = (from: number, to: number, x: number): number => {
  const t = clamp((x - from) / (to - from), 0, 1)
  return t * t * (3 - 2 * t)
}
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const scale = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s]
const offset = (a: Vec3, s: number): Vec3 => [a[0] + s, a[1] + s, a[2] + s]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
const length = (a: Vec3): number => Math.sqrt(dot(a, a))
const normalize = (a: Vec3): Vec3 => scale(a, 1 / Math.max(length(a), 1e-12))

/**
 * A fixed rotation (0.93 radians about an oblique axis), so each octave's
 * lattice is turned off the others' and off the planet's axes: value noise
 * read straight on its lattice leaves square-ish, axis-ruled level lines.
 */
const TURN: readonly Vec3[] = (() => {
  const [x, y, z] = normalize([0.36, 0.8, 0.48])
  const c = Math.cos(0.93)
  const s = Math.sin(0.93)
  const t = 1 - c
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ]
})()
const turn = (p: Vec3): Vec3 => [dot(TURN[0] ?? p, p), dot(TURN[1] ?? p, p), dot(TURN[2] ?? p, p)]
const turnGlsl = TURN.map((row) => `dot(vec3(${row.map(glsl).join(', ')}), p)`).join(', ')

/** `detailHash` (detail.ts), in TypeScript. */
function hash(p: Vec3): number {
  let x = fract(p[0] * 0.1031)
  let y = fract(p[1] * 0.1031)
  let z = fract(p[2] * 0.1031)
  const d = x * (z + 31.32) + y * (y + 31.32) + z * (x + 31.32)
  x += d
  y += d
  z += d
  return fract((x + y) * z)
}

/** `detailNoise` with its gradient: value noise, smoothstep-faded. */
function noiseGrad(p: Vec3): { readonly value: number; readonly grad: Vec3 } {
  const i: Vec3 = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])]
  const f: Vec3 = [p[0] - i[0], p[1] - i[1], p[2] - i[2]]
  const fade = (v: number): number => v * v * (3 - 2 * v)
  const slope = (v: number): number => 6 * v * (1 - v)
  const u: Vec3 = [fade(f[0]), fade(f[1]), fade(f[2])]
  const du: Vec3 = [slope(f[0]), slope(f[1]), slope(f[2])]
  const a = hash(i)
  const b = hash(add(i, [1, 0, 0]))
  const c = hash(add(i, [0, 1, 0]))
  const d = hash(add(i, [1, 1, 0]))
  const e = hash(add(i, [0, 0, 1]))
  const g = hash(add(i, [1, 0, 1]))
  const h = hash(add(i, [0, 1, 1]))
  const k = hash(add(i, [1, 1, 1]))
  const k1 = b - a
  const k2 = c - a
  const k3 = e - a
  const k4 = a - b - c + d
  const k5 = a - c - e + h
  const k6 = a - b - e + g
  const k7 = -a + b + c - d + e - g - h + k
  const value =
    a +
    k1 * u[0] +
    k2 * u[1] +
    k3 * u[2] +
    k4 * u[0] * u[1] +
    k5 * u[1] * u[2] +
    k6 * u[2] * u[0] +
    k7 * u[0] * u[1] * u[2]
  return {
    value,
    grad: [
      du[0] * (k1 + k4 * u[1] + k6 * u[2] + k7 * u[1] * u[2]),
      du[1] * (k2 + k5 * u[2] + k4 * u[0] + k7 * u[2] * u[0]),
      du[2] * (k3 + k6 * u[0] + k5 * u[1] + k7 * u[0] * u[1]),
    ],
  }
}

const noise = (p: Vec3): number => noiseGrad(p).value

/** The stream function and its gradient (not yet made tangent). */
function lavaStream(p: Vec3): { readonly value: number; readonly grad: Vec3 } {
  const big = noiseGrad(offset(scale(p, STREAM_BIG), 3.1))
  const mid = noiseGrad(offset(scale(p, STREAM_MID), 7.7))
  return {
    value: big.value * STREAM_BIG_WEIGHT + mid.value * STREAM_MID_WEIGHT,
    grad: add(
      scale(big.grad, STREAM_BIG * STREAM_BIG_WEIGHT),
      scale(mid.grad, STREAM_MID * STREAM_MID_WEIGHT),
    ),
  }
}

export interface LavaCurrent {
  /** Tangent velocity, planet radii a second. */
  readonly velocity: Vec3
  /** The stream's distance from the nearer lane level, in planet radii. */
  readonly laneDistance: number
  /** Where lanes are switched on, 0 to 1. */
  readonly laneOn: number
  /** The stream's tangent gradient: velocity runs across it. */
  readonly across: Vec3
  /** The stream function's value: constant along a streamline, so carried by the current. */
  readonly stream: number
}

/** The current at a point on (or near) the sphere. */
export function lavaCurrent(p: Vec3): LavaCurrent {
  const up = normalize(p)
  const s = lavaStream(p)
  const g = add(s.grad, scale(up, -dot(s.grad, up)))
  const gl = length(g)
  const level = Math.min(Math.abs(s.value - LANE_LEVEL_A), Math.abs(s.value - LANE_LEVEL_B))
  const laneDistance = level / Math.max(gl, 1e-3)
  const laneOn = smoothstep(0.4, 0.65, noise(offset(scale(p, LANE_ON_FREQ), 23)))
  const core = Math.exp(-((laneDistance / LANE_WIDTH) ** 2))
  let velocity = scale(cross(up, g), (LAVA_SPEED / STREAM_NORM) * (1 + LANE_BOOST * core * laneOn))
  const speed = length(velocity)
  velocity = scale(velocity, Math.min(1, LAVA_SPEED_MOST / Math.max(speed, 1e-12)))
  return { velocity, laneDistance, laneOn, across: g, stream: s.value }
}

export interface LavaSurface {
  /** How hot the surface shows, 0 (cooled black crust) to 1 (yellow melt). */
  readonly heat: number
  /** Relief, 0 (melt in a crack) to 1 (thick crust's proud top): times `LAVA_PLATE_HEIGHT` in radii. */
  readonly height: number
  /** How thick and cool the crust is, 0 to 1. */
  readonly crust: number
  /** How much of a hot lane this is, 0 to 1. */
  readonly lane: number
  /** The coarsest flow-mapped read's weight (for tests: when it renews). */
  readonly blend: number
}

const seen = (footprintTimesFreq: number): number => 1 - smoothstep(0.15, 0.5, footprintTimesFreq)

const RENEW_AXIS: Vec3 = [1, 0.73, 0.41]

/**
 * Where a tier's two reads come from at `time`, and the second's weight.
 * The first read cruises: its age runs from nought to a whole cycle, so it
 * rides the current the whole time. In the cycle's last `HANDOFF` share the
 * next epoch's read (fresh pattern, age a cycle less) fades in over it;
 * at the wrap that read becomes the first, unchanged, at full weight.
 */
function tier(
  p: Vec3,
  velocity: Vec3,
  time: number,
  cycle: number,
  phase: number,
  jump: number,
): { readonly q1: Vec3; readonly q2: Vec3; readonly blend: number } {
  const s = time / cycle + phase
  const epoch = Math.floor(s)
  const u = s - epoch
  const jump1 = fract(epoch * 0.618034) * jump
  const jump2 = fract((epoch + 1) * 0.618034) * jump
  return {
    q1: add(add(p, scale(velocity, -u * cycle)), scale(RENEW_AXIS, jump1)),
    q2: add(add(p, scale(velocity, -(u - 1) * cycle)), scale(RENEW_AXIS, jump2)),
    blend: smoothstep(1 - HANDOFF, 1, u),
  }
}

/**
 * A crack along the level line of `value` (0.5) of noise at `freq`: its
 * share of the pixel lit, widened and dimmed by the footprint so the share
 * lit on average holds, and its expected share once the scale is gone.
 * `steep` is how fast the noise's argument runs, per radius, warps and all
 * (their root sum of squares, as they run every which way): a jagged crack
 * is sharper than its own octave and widens by that.
 */
function crack(value: number, width: number, freq: number, steep: number, fp: number): number {
  const wide = Math.max(width + fp * steep, 1e-6)
  const sharp = (1 - smoothstep(0, wide, Math.abs(value - 0.5))) * (width / wide)
  return mix(width * CRACK_COVER, sharp, seen(fp * freq))
}

/**
 * One coarse read's skin: its value (the rafts and islands left at this
 * footprint, renormalised to their full contrast so the open share holds as
 * the islands go), how open it is on the melt, and the thin dull rim round
 * that opening.
 */
function skinRead(
  raft: number,
  isle: number,
  raftSeen: number,
  isleSeen: number,
  region: number,
  soft: number,
): { readonly skin: number; readonly open: number; readonly thin: number } {
  const dev = SKIN_RAFT * raftSeen * (raft - 0.5) + SKIN_ISLE * isleSeen * (isle - 0.5)
  const kept = Math.hypot(SKIN_RAFT * raftSeen, SKIN_ISLE * isleSeen)
  const skin = 0.5 + (dev * Math.hypot(SKIN_RAFT, SKIN_ISLE)) / Math.max(kept, 1e-3) + region
  const shut = smoothstep(OPEN_AT - soft, OPEN_AT + soft, skin)
  const rim = THIN_BAND * 0.5 + soft
  const thin = Math.max(
    shut - smoothstep(OPEN_AT + THIN_BAND - rim, OPEN_AT + THIN_BAND + rim, skin),
    0,
  )
  return { skin, open: 1 - shut, thin }
}

/** The sea's surface at `p`, at `time` seconds, for a footprint in planet radii. */
export function lavaSurface(p: Vec3, time: number, footprint: number): LavaSurface {
  const current = lavaCurrent(p)
  const v = current.velocity
  const fp = Math.max(footprint, 0) + length(v) * LAVA_SMEAR
  const phase = noise(offset(scale(p, PHASE_FREQ), 41))
  const coarse = tier(p, v, time, LAVA_CYCLE, phase * COARSE_PHASE_SPREAD, RENEW_JUMP_COARSE)
  const mid = tier(p, v, time, LAVA_CYCLE, phase * COARSE_PHASE_SPREAD, RENEW_JUMP)
  const fine = tier(p, v, time, LAVA_CYCLE, phase * COARSE_PHASE_SPREAD, RENEW_JUMP * 0.7)
  const raftSeen = seen(fp * RAFT_FREQ)
  const isleSeen = seen(fp * ISLE_FREQ)
  const crackSeen = seen(fp * CRACK_FREQ)
  const fineSeen = seen(fp * CRACK_FINE_FREQ)
  const ropeSeen = seen(fp * ROPE_FREQ)

  // Each read is shaped into its features (open melt, cracks, ropes) before
  // the two are cross-faded, so each read's features ride the current
  // exactly while it lives. Cross-fading the raw noise instead averages the
  // two reads' offsets to nothing: the pattern boils in place.

  // Coarse: rafts of thick crust, and the skin's islands warped by them.
  const raft1 = noise(offset(scale(coarse.q1, RAFT_FREQ), 11))
  const raft2 = noise(offset(scale(coarse.q2, RAFT_FREQ), 11))
  const isle1 = noise(offset(scale(turn(coarse.q1), ISLE_FREQ), 29 + raft1 * ISLE_WARP))
  const isle2 = noise(offset(scale(turn(coarse.q2), ISLE_FREQ), 29 + raft2 * ISLE_WARP))
  const raftRaw = mix(raft1, raft2, coarse.blend)
  const isleRaw = mix(isle1, isle2, coarse.blend)
  const isle = mix(0.5, isleRaw, isleSeen)
  const region = (phase - 0.5) * REGION_BIAS
  const soft = OPEN_SOFT + fp * ISLE_FREQ * 0.15
  // Each read's skin is shaped, then the two are faded: a fade of the raw
  // noise would open and close pools in place through the handoff.
  const shape1 = skinRead(raft1, isle1, raftSeen, isleSeen, region, soft)
  const shape2 = skinRead(raft2, isle2, raftSeen, isleSeen, region, soft)
  const open = mix(OPEN_SHARE, mix(shape1.open, shape2.open, coarse.blend), raftSeen)
  const thin = mix(THIN_SHARE, mix(shape1.thin, shape2.thin, coarse.blend), raftSeen)
  const skin = mix(shape1.skin, shape2.skin, coarse.blend)
  // Thick rafts ride down a lane and dim it where they pass.
  const raftDim = smoothstep(0.44, 0.6, skin)

  // A lane, its edge ragged by the carried islands.
  const laneWide = LANE_WIDTH + fp
  const laneDistance =
    current.laneDistance * (1 + LANE_RAG * (0.6 * (isle - 0.5) + 0.8 * (raftRaw - 0.5)))
  const lane =
    Math.exp(-((laneDistance / laneWide) ** 2)) * (LANE_WIDTH / laneWide) * current.laneOn
  const crustBase = 1 - 0.7 * open - 0.25 * thin
  const crust = crustBase * (1 - lane)

  // Mid: three crack networks, narrow, wider in thin crust. The fine one
  // jags the others; it breaks the coarse into stretches, the islands the
  // middle one, and the coarse two are drawn out along the current.
  const streak = current.stream * CRACK_STREAK
  const widthA = CRACK_WIDTH * mix(1.6, 0.6, crust)
  const widthB = CRACK_FINE_WIDTH * mix(1.3, 0.5, crust)
  const widthC = CRACK_MID_WIDTH * mix(1.5, 0.55, crust)
  const gateC = mix(GATE_MEAN, smoothstep(0.3, 0.6, isleRaw), isleSeen)
  const kinkSeen = seen(fp * KINK_FREQ)
  const kinkSteep = KINK * KINK_FREQ * kinkSeen
  const jagSteep = CRACK_JAG * CRACK_FINE_FREQ
  const cracksRead = (
    q: Vec3,
  ): { readonly seam: number; readonly deep: number; readonly shred: number } => {
    const kink = kinkSeen > 0 ? (noise(offset(scale(q, KINK_FREQ), 23)) - 0.5) * KINK * kinkSeen : 0
    const b = noise(offset(scale(turn(q), CRACK_FINE_FREQ), 17 + kink))
    const jag = b * CRACK_JAG + kink
    const a = noise(offset(scale(turn(turn(q)), CRACK_FREQ), 5 + streak + jag))
    const c = noise(offset(scale(turn(turn(turn(q))), CRACK_MID_FREQ), 9 + streak * 0.6 + jag))
    const gate = mix(GATE_MEAN, smoothstep(0.3, 0.6, b), fineSeen)
    const seamA =
      crack(a, widthA, CRACK_FREQ, Math.hypot(CRACK_FREQ, jagSteep, kinkSteep), fp) * gate
    const seamAC =
      seamA +
      crack(c, widthC, CRACK_MID_FREQ, Math.hypot(CRACK_MID_FREQ, jagSteep, kinkSteep), fp) *
        gateC *
        (1 - seamA)
    return {
      seam:
        seamAC +
        0.6 *
          crack(b, widthB, CRACK_FINE_FREQ, Math.hypot(CRACK_FINE_FREQ, kinkSteep), fp) *
          (1 - seamAC),
      deep: seamAC,
      shred: smoothstep(0.42, 0.68, 0.55 * isle + 0.45 * mix(0.5, a, crackSeen)),
    }
  }
  const cracks1 = cracksRead(mid.q1)
  const cracks2 = cracksRead(mid.q2)
  const seam = clamp(mix(cracks1.seam, cracks2.seam, mid.blend), 0, 1)
  // The coarse cracks cut the crust; the fine crazing barely dents it.
  const cut = clamp(mix(cracks1.deep, cracks2.deep, mid.blend) * 0.8 + seam * 0.2, 0, 1)
  const shred = mix(cracks1.shred, cracks2.shred, mid.blend)

  // Fine: ropes, drawn out along the current; only read while they show.
  const ropeStreak = current.stream * ROPE_STREAK
  let ropeRaw = 0.5
  let ridgeRaw = 0.5
  if (ropeSeen > 0) {
    const rope1 = noise(offset(scale(turn(fine.q1), ROPE_FREQ), 2 + ropeStreak))
    const rope2 = noise(offset(scale(turn(fine.q2), ROPE_FREQ), 2 + ropeStreak))
    ropeRaw = mix(rope1, rope2, fine.blend)
    ridgeRaw = mix(1 - Math.abs(2 * rope1 - 1), 1 - Math.abs(2 * rope2 - 1), fine.blend)
  }
  const rope = mix(0.5, ropeRaw, ropeSeen)
  const ropeRidge = mix(0.5, ridgeRaw, ropeSeen)

  const breath = 0.8 + 0.2 * Math.sin(time * BREATH_RATE + raftRaw * 12.566371)
  const heatSeam = seam * mix(0.9, 0.42, crust) * breath
  const heatOpen = open * (0.45 + 0.25 * (1 - isle) + 0.1 * (1 - rope)) * (1 - lane)
  const heatThin = thin * THIN_HEAT * (1 - lane)
  const heatLane =
    lane *
    (1 - LANE_RAFT_DIM * raftDim) *
    (LANE_BASE_HEAT + LANE_ROPE_HEAT * (1 - ropeRidge) + LANE_SHRED_HEAT * (1 - shred))
  // Open melt, thin rim and cracks lie side by side, so their heats add (and
  // their averages add, far off); a lane is laid over them.
  const heat = clamp(
    Math.max(heatOpen + heatThin * (1 - seam) + heatSeam * (1 - open), heatLane),
    0,
    1,
  )

  const crustHeight = crustBase * (0.45 + 0.25 * clamp(skin, 0, 1) + 0.2 * isle + 0.1 * ropeRidge)
  const laneHeight = 0.2 + 0.3 * shred + 0.15 * ropeRidge
  const height = clamp(mix(crustHeight, laneHeight, lane) * (1 - 0.45 * cut), 0, 1)
  return {
    heat,
    height,
    crust: crust * (1 - CRUST_GRAIN + CRUST_GRAIN * rope),
    lane,
    blend: coarse.blend,
  }
}

/**
 * How far a vertex of the sea is raised, in units of `LAVA_PLATE_HEIGHT`:
 * the surface's relief for a grid square's footprint at `view` distance,
 * faded out away from the eye and towards a shore (`depth`, the sheet's
 * height over the floor, in radii; negative under dry ground).
 */
export function lavaLift(
  p: Vec3,
  time: number,
  view: number,
  depth: number,
  gridAngle = LAVA_GRID_ANGLE,
): number {
  const near = 1 - smoothstep(0.05, 0.3, view)
  const shore = smoothstep(0, 0.0008, depth)
  return (
    lavaSurface(p, time, view * Math.max(gridAngle, 1e-6) * LAVA_GRID_FOOTPRINT).height *
    near *
    shore
  )
}

/**
 * The GLSL of the above. Needs `detailHash` and `detailNoise` (`NOISE`,
 * detail.ts) declared first. Provides `lavaVelocity(p)` (the current, radii
 * a second), `lavaCurrent(p, out laneOn)` (and an overload that also gives
 * the stream's value), `lavaSurface(p, time, footprint)` (heat, height,
 * crust, lane, as above), `lavaLift(p, time, view, depth, gridAngle)` and
 * `lavaGlowColour(heat)` (an emissive ramp: black crust, dull red, orange,
 * yellow). No derivatives, so it serves a vertex shader as well.
 */
export const LAVA_FLOW_GLSL = /* glsl */ `
  vec4 lavaNoiseGrad(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    vec3 du = 6.0 * f * (1.0 - f);
    float a = detailHash(i);
    float b = detailHash(i + vec3(1.0, 0.0, 0.0));
    float c = detailHash(i + vec3(0.0, 1.0, 0.0));
    float d = detailHash(i + vec3(1.0, 1.0, 0.0));
    float e = detailHash(i + vec3(0.0, 0.0, 1.0));
    float g = detailHash(i + vec3(1.0, 0.0, 1.0));
    float h = detailHash(i + vec3(0.0, 1.0, 1.0));
    float k = detailHash(i + vec3(1.0, 1.0, 1.0));
    float k1 = b - a;
    float k2 = c - a;
    float k3 = e - a;
    float k4 = a - b - c + d;
    float k5 = a - c - e + h;
    float k6 = a - b - e + g;
    float k7 = -a + b + c - d + e - g - h + k;
    float value = a + k1 * u.x + k2 * u.y + k3 * u.z + k4 * u.x * u.y + k5 * u.y * u.z + k6 * u.z * u.x + k7 * u.x * u.y * u.z;
    vec3 grad = du * vec3(
      k1 + k4 * u.y + k6 * u.z + k7 * u.y * u.z,
      k2 + k5 * u.z + k4 * u.x + k7 * u.z * u.x,
      k3 + k6 * u.x + k5 * u.y + k7 * u.x * u.y);
    return vec4(grad, value);
  }
  // The current (xyz, radii a second) and, in w, the stream's distance
  // from the nearer lane level in radii; laneOn and the stream's value are
  // returned through out.
  vec4 lavaCurrent(vec3 p, out float laneOn, out float stream) {
    vec3 up = normalize(p);
    vec4 big = lavaNoiseGrad(p * ${glsl(STREAM_BIG)} + 3.1);
    vec4 mid = lavaNoiseGrad(p * ${glsl(STREAM_MID)} + 7.7);
    stream = big.w * ${glsl(STREAM_BIG_WEIGHT)} + mid.w * ${glsl(STREAM_MID_WEIGHT)};
    vec3 g = big.xyz * ${glsl(STREAM_BIG * STREAM_BIG_WEIGHT)} + mid.xyz * ${glsl(STREAM_MID * STREAM_MID_WEIGHT)};
    g -= up * dot(g, up);
    float gl = length(g);
    float level = min(abs(stream - ${glsl(LANE_LEVEL_A)}), abs(stream - ${glsl(LANE_LEVEL_B)}));
    float laneDistance = level / max(gl, 1e-3);
    laneOn = smoothstep(0.4, 0.65, detailNoise(p * ${glsl(LANE_ON_FREQ)} + 23.0));
    float laneRatio = laneDistance / ${glsl(LANE_WIDTH)};
    float core = exp(-laneRatio * laneRatio);
    vec3 velocity = cross(up, g) * ${glsl(LAVA_SPEED / STREAM_NORM)} * (1.0 + ${glsl(LANE_BOOST)} * core * laneOn);
    float speed = length(velocity);
    velocity *= min(1.0, ${glsl(LAVA_SPEED_MOST)} / max(speed, 1e-12));
    return vec4(velocity, laneDistance);
  }
  vec4 lavaCurrent(vec3 p, out float laneOn) {
    float stream;
    return lavaCurrent(p, laneOn, stream);
  }
  vec3 lavaVelocity(vec3 p) {
    float laneOn;
    return lavaCurrent(p, laneOn).xyz;
  }
  float lavaSeen(float footprintTimesFreq) {
    return 1.0 - smoothstep(0.15, 0.5, footprintTimesFreq);
  }
  vec3 lavaTurn(vec3 p) {
    return vec3(${turnGlsl});
  }
  // A tier's two read points (q1, q2) and the second's weight.
  // q1 cruises (age 0 to a cycle); q2, the next epoch's read, fades in over
  // the cycle's last share and is q1 after the wrap.
  float lavaTier(vec3 p, vec3 velocity, float time, float cycle, float phase, float jump, out vec3 q1, out vec3 q2) {
    float s = time / cycle + phase;
    float epoch = floor(s);
    float u = s - epoch;
    vec3 renewAxis = vec3(${RENEW_AXIS.map(glsl).join(', ')});
    q1 = p - velocity * (u * cycle) + renewAxis * (fract(epoch * 0.618034) * jump);
    q2 = p - velocity * ((u - 1.0) * cycle) + renewAxis * (fract((epoch + 1.0) * 0.618034) * jump);
    return smoothstep(${glsl(1 - HANDOFF)}, 1.0, u);
  }
  float lavaCrack(float value, float width, float freq, float steep, float fp) {
    float wide = max(width + fp * steep, 1e-6);
    float sharp = (1.0 - smoothstep(0.0, wide, abs(value - 0.5))) * (width / wide);
    return mix(width * ${glsl(CRACK_COVER)}, sharp, lavaSeen(fp * freq));
  }
  // One coarse read's skin value, open share (y) and thin rim (z).
  vec3 lavaSkinRead(float raft, float isle, float raftSeen, float isleSeen, float region, float soft) {
    float dev = ${glsl(SKIN_RAFT)} * raftSeen * (raft - 0.5) + ${glsl(SKIN_ISLE)} * isleSeen * (isle - 0.5);
    float kept = length(vec2(${glsl(SKIN_RAFT)} * raftSeen, ${glsl(SKIN_ISLE)} * isleSeen));
    float skin = 0.5 + dev * ${glsl(Math.hypot(SKIN_RAFT, SKIN_ISLE))} / max(kept, 1e-3) + region;
    float shut = smoothstep(${glsl(OPEN_AT)} - soft, ${glsl(OPEN_AT)} + soft, skin);
    float rim = ${glsl(THIN_BAND * 0.5)} + soft;
    float thin = max(shut - smoothstep(${glsl(OPEN_AT + THIN_BAND)} - rim, ${glsl(OPEN_AT + THIN_BAND)} + rim, skin), 0.0);
    return vec3(skin, 1.0 - shut, thin);
  }
  // One mid read's cracks (x), its coarse cracks alone (y) and the lane's shreds of skin (z).
  vec3 lavaCracksRead(vec3 q, float streak, float isle, float widthA, float widthB, float widthC, float gateC, float fineSeen, float crackSeen, float fp) {
    float kinkSeen = lavaSeen(fp * ${glsl(KINK_FREQ)});
    float kink = 0.0;
    if (kinkSeen > 0.0) {
      kink = (detailNoise(q * ${glsl(KINK_FREQ)} + 23.0) - 0.5) * ${glsl(KINK)} * kinkSeen;
    }
    float b = detailNoise(lavaTurn(q) * ${glsl(CRACK_FINE_FREQ)} + (17.0 + kink));
    float jag = b * ${glsl(CRACK_JAG)} + kink;
    float a = detailNoise(lavaTurn(lavaTurn(q)) * ${glsl(CRACK_FREQ)} + (5.0 + streak + jag));
    float c = detailNoise(lavaTurn(lavaTurn(lavaTurn(q))) * ${glsl(CRACK_MID_FREQ)} + (9.0 + streak * 0.6 + jag));
    float gate = mix(${glsl(GATE_MEAN)}, smoothstep(0.3, 0.6, b), fineSeen);
    float kinkSteep = ${glsl(KINK * KINK_FREQ)} * kinkSeen;
    float seamA = lavaCrack(a, widthA, ${glsl(CRACK_FREQ)}, length(vec3(${glsl(CRACK_FREQ)}, ${glsl(CRACK_JAG * CRACK_FINE_FREQ)}, kinkSteep)), fp) * gate;
    float seamAC = seamA + lavaCrack(c, widthC, ${glsl(CRACK_MID_FREQ)}, length(vec3(${glsl(CRACK_MID_FREQ)}, ${glsl(CRACK_JAG * CRACK_FINE_FREQ)}, kinkSteep)), fp) * gateC * (1.0 - seamA);
    return vec3(
      seamAC + 0.6 * lavaCrack(b, widthB, ${glsl(CRACK_FINE_FREQ)}, length(vec2(${glsl(CRACK_FINE_FREQ)}, kinkSteep)), fp) * (1.0 - seamAC),
      seamAC,
      smoothstep(0.42, 0.68, 0.55 * isle + 0.45 * mix(0.5, a, crackSeen)));
  }
  // Heat, height, crust and lane, each 0 to 1; see lava-flow.ts.
  vec4 lavaSurface(vec3 p, float time, float footprint) {
    float laneOn;
    float stream;
    vec4 current = lavaCurrent(p, laneOn, stream);
    vec3 v = current.xyz;
    float fp = max(footprint, 0.0) + length(v) * ${glsl(LAVA_SMEAR)};
    float phase = detailNoise(p * ${glsl(PHASE_FREQ)} + 41.0);
    vec3 c1;
    vec3 c2;
    float coarseBlend = lavaTier(p, v, time, ${glsl(LAVA_CYCLE)}, phase * ${glsl(COARSE_PHASE_SPREAD)}, ${glsl(RENEW_JUMP_COARSE)}, c1, c2);
    vec3 m1;
    vec3 m2;
    float midBlend = lavaTier(p, v, time, ${glsl(LAVA_CYCLE)}, phase * ${glsl(COARSE_PHASE_SPREAD)}, ${glsl(RENEW_JUMP)}, m1, m2);
    vec3 f1;
    vec3 f2;
    float fineBlend = lavaTier(p, v, time, ${glsl(LAVA_CYCLE)}, phase * ${glsl(COARSE_PHASE_SPREAD)}, ${glsl(RENEW_JUMP * 0.7)}, f1, f2);
    float raftSeen = lavaSeen(fp * ${glsl(RAFT_FREQ)});
    float isleSeen = lavaSeen(fp * ${glsl(ISLE_FREQ)});
    float crackSeen = lavaSeen(fp * ${glsl(CRACK_FREQ)});
    float fineSeen = lavaSeen(fp * ${glsl(CRACK_FINE_FREQ)});
    float ropeSeen = lavaSeen(fp * ${glsl(ROPE_FREQ)});

    float raft1 = detailNoise(c1 * ${glsl(RAFT_FREQ)} + 11.0);
    float raft2 = detailNoise(c2 * ${glsl(RAFT_FREQ)} + 11.0);
    float isle1 = detailNoise(lavaTurn(c1) * ${glsl(ISLE_FREQ)} + (29.0 + raft1 * ${glsl(ISLE_WARP)}));
    float isle2 = detailNoise(lavaTurn(c2) * ${glsl(ISLE_FREQ)} + (29.0 + raft2 * ${glsl(ISLE_WARP)}));
    float raftRaw = mix(raft1, raft2, coarseBlend);
    float isleRaw = mix(isle1, isle2, coarseBlend);
    float isle = mix(0.5, isleRaw, isleSeen);
    float region = (phase - 0.5) * ${glsl(REGION_BIAS)};
    float soft = ${glsl(OPEN_SOFT)} + fp * ${glsl(ISLE_FREQ * 0.15)};
    vec3 shape = mix(
      lavaSkinRead(raft1, isle1, raftSeen, isleSeen, region, soft),
      lavaSkinRead(raft2, isle2, raftSeen, isleSeen, region, soft),
      coarseBlend);
    float open = mix(${glsl(OPEN_SHARE)}, shape.y, raftSeen);
    float thin = mix(${glsl(THIN_SHARE)}, shape.z, raftSeen);
    float skin = shape.x;
    float raftDim = smoothstep(0.44, 0.6, skin);

    float laneWide = ${glsl(LANE_WIDTH)} + fp;
    float laneRatio = current.w * (1.0 + ${glsl(LANE_RAG)} * (0.6 * (isle - 0.5) + 0.8 * (raftRaw - 0.5))) / laneWide;
    float lane = exp(-laneRatio * laneRatio) * (${glsl(LANE_WIDTH)} / laneWide) * laneOn;
    float crustBase = 1.0 - 0.7 * open - 0.25 * thin;
    float crust = crustBase * (1.0 - lane);

    float streak = stream * ${glsl(CRACK_STREAK)};
    float widthA = ${glsl(CRACK_WIDTH)} * mix(1.6, 0.6, crust);
    float widthB = ${glsl(CRACK_FINE_WIDTH)} * mix(1.3, 0.5, crust);
    float widthC = ${glsl(CRACK_MID_WIDTH)} * mix(1.5, 0.55, crust);
    float gateC = mix(${glsl(GATE_MEAN)}, smoothstep(0.3, 0.6, isleRaw), isleSeen);
    vec3 cracks1 = lavaCracksRead(m1, streak, isle, widthA, widthB, widthC, gateC, fineSeen, crackSeen, fp);
    vec3 cracks2 = lavaCracksRead(m2, streak, isle, widthA, widthB, widthC, gateC, fineSeen, crackSeen, fp);
    float seam = clamp(mix(cracks1.x, cracks2.x, midBlend), 0.0, 1.0);
    float cut = clamp(mix(cracks1.y, cracks2.y, midBlend) * 0.8 + seam * 0.2, 0.0, 1.0);
    float shred = mix(cracks1.z, cracks2.z, midBlend);

    float ropeStreak = stream * ${glsl(ROPE_STREAK)};
    float ropeRaw = 0.5;
    float ridgeRaw = 0.5;
    if (ropeSeen > 0.0) {
      float rope1 = detailNoise(lavaTurn(f1) * ${glsl(ROPE_FREQ)} + (2.0 + ropeStreak));
      float rope2 = detailNoise(lavaTurn(f2) * ${glsl(ROPE_FREQ)} + (2.0 + ropeStreak));
      ropeRaw = mix(rope1, rope2, fineBlend);
      ridgeRaw = mix(1.0 - abs(2.0 * rope1 - 1.0), 1.0 - abs(2.0 * rope2 - 1.0), fineBlend);
    }
    float rope = mix(0.5, ropeRaw, ropeSeen);
    float ropeRidge = mix(0.5, ridgeRaw, ropeSeen);

    float breath = 0.8 + 0.2 * sin(time * ${glsl(BREATH_RATE)} + raftRaw * 12.566371);
    float heatSeam = seam * mix(0.9, 0.42, crust) * breath;
    float heatOpen = open * (0.45 + 0.25 * (1.0 - isle) + 0.1 * (1.0 - rope)) * (1.0 - lane);
    float heatThin = thin * ${glsl(THIN_HEAT)} * (1.0 - lane);
    float heatLane = lane * (1.0 - ${glsl(LANE_RAFT_DIM)} * raftDim) * (${glsl(LANE_BASE_HEAT)} + ${glsl(LANE_ROPE_HEAT)} * (1.0 - ropeRidge) + ${glsl(LANE_SHRED_HEAT)} * (1.0 - shred));
    float heat = clamp(max(heatOpen + heatThin * (1.0 - seam) + heatSeam * (1.0 - open), heatLane), 0.0, 1.0);

    float crustHeight = crustBase * (0.45 + 0.25 * clamp(skin, 0.0, 1.0) + 0.2 * isle + 0.1 * ropeRidge);
    float laneHeight = 0.2 + 0.3 * shred + 0.15 * ropeRidge;
    float height = clamp(mix(crustHeight, laneHeight, lane) * (1.0 - 0.45 * cut), 0.0, 1.0);
    return vec4(heat, height, crust * (${glsl(1 - CRUST_GRAIN)} + ${glsl(CRUST_GRAIN)} * rope), lane);
  }
  float lavaLift(vec3 p, float time, float view, float sheetDepth, float gridAngle) {
    float near = 1.0 - smoothstep(0.05, 0.3, view);
    float shore = smoothstep(0.0, 0.0008, sheetDepth);
    return lavaSurface(p, time, view * max(gridAngle, 1e-6) * ${glsl(LAVA_GRID_FOOTPRINT)}).y * near * shore;
  }
  // Linear emissive colour for a heat: black crust, a dull red skin,
  // orange melt and a yellow core only where it is hottest.
  vec3 lavaGlowColour(float heat) {
    vec3 glow = vec3(0.004, 0.003, 0.003);
    glow = mix(glow, vec3(0.35, 0.03, 0.005), smoothstep(0.05, 0.35, heat));
    glow = mix(glow, vec3(1.4, 0.36, 0.04), smoothstep(0.3, 0.7, heat));
    glow = mix(glow, vec3(2.4, 1.5, 0.45), smoothstep(0.7, 1.0, heat));
    return glow;
  }
`
