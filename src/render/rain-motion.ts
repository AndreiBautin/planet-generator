/**
 * Where a drop of rain is, as a pure function of its id, the time and the
 * eye: one set of rules the rain's vertex shader is generated from
 * (`RAIN_MOTION_GLSL`) and mirrored here in TypeScript so it can be tested
 * without a GPU. The constants are written into the shader from this file,
 * so the two cannot drift apart in their numbers; the formulas are kept
 * line for line alike.
 *
 * - **World-anchored.** Each drop lives on a lattice fixed in the scene's
 *   frame, a cube `box` on a side, and is drawn at the copy of it nearest
 *   the eye (`mod`). Flying through, the rain stands still in the world and
 *   streams past; it does not ride along as a cage. A drop crosses to the
 *   far side of the cube only past the sphere it fades out in.
 * - **Falls down, slanted by the wind.** Each drop's life is one fall from
 *   `FALL / 2` boxes above its anchor to as far below, drifting with the
 *   wind as it goes. Every life starts at a fresh anchor (hashed from the
 *   life's number), so no column repeats, and it fades in at the top and
 *   out at the foot so none appears or vanishes.
 * - **Two layers for the eye's height.** The box widens with the camera's
 *   near plane, but a box that changed size continuously would shuffle the
 *   whole lattice. Instead drops are split between two layers whose boxes
 *   step by powers of two, each switching size only while its weight is
 *   nought (`rainLayers`): a cross-fade, never a jump.
 */

/** Drops of rain drawn, split evenly between the two layers. */
export const RAIN_DROPS = 3200
/** The box's side at the ground, in planet radii, before it is widened for the near plane. */
const BOX = 0.012
/** How many boxes widened per near-plane unit: the box stands this many near planes across. */
const NEAR_WIDEN = 8
/** A life falls this share of the box. */
const FALL = 0.9
/** Lives per second in the base box; larger boxes keep the same world fall speed. */
const PACE_MIN = 0.7
const PACE_SPAN = 0.45
/** Sideways drift per unit of fall at the strongest wind: a gentle slant, not a gale. */
const SLANT = 0.22
/** A streak's length and half width, in base boxes, before each drop's own variation. */
const RAIN_LENGTH = 0.03
const RAIN_HALF_WIDTH = 0.0006
/** A life fades in over its first share up to here, and out from here to its end. */
const FADE_IN = 0.12
const FADE_OUT = 0.82
/** The sphere the drops are seen in, as a share of the half box: faded from the first to nothing at the second. */
const EDGE_FROM = 0.55
const EDGE_TO = 0.97

/** GLSL unsigned literal of a whole number. */
function uint(n: number): string {
  return `${String(n)}u`
}

/** GLSL float literal of a number. */
function glsl(n: number): string {
  const text = String(n)
  return /[.e]/.test(text) ? text : `${text}.0`
}

/** GLSL's `mod`: always in [0, y). */
const mod = (x: number, y: number): number => x - y * Math.floor(x / y)

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** A 32-bit mix of two unsigned integers, the same as the shader's `rainHash`. */
function rainHash(a: number, b: number): number {
  let h = (Math.imul(a >>> 0, 0x27d4eb2d) ^ Math.imul((b + 0x9e3779b9) >>> 0, 0x85ebca6b)) >>> 0
  h = (h ^ (h >>> 15)) >>> 0
  h = Math.imul(h, 0x2c1b3c6d) >>> 0
  h = (h ^ (h >>> 12)) >>> 0
  h = Math.imul(h, 0x297a2d39) >>> 0
  return (h ^ (h >>> 15)) >>> 0
}

/** A number from 0 to 1 for a drop's slot `k`: exact in float32, so the shader draws the same. */
function rainRandom(drop: number, k: number): number {
  return (rainHash(drop, k) >>> 8) / 16777216
}

/** Slots of a drop's own numbers; a life's anchor takes slots from `LIFE_SLOT` up. */
const SLOT = { phase: 0, pace: 1, length: 2, width: 3, bright: 4, rank: 5 } as const
const LIFE_SLOT = 16

type Vec3 = readonly [number, number, number]

/** A drop's own numbers, which do not change from life to life. */
export interface DropLook {
  /** Its streak's length and half width, in base boxes. */
  readonly length: number
  readonly halfWidth: number
  /** How bright it is drawn, 0.45 to 1. */
  readonly bright: number
  /** Its place in the queue as the shower thickens: drawn once the strength passes it. */
  readonly rank: number
  /** Which of the two layers it belongs to. */
  readonly layer: 0 | 1
}

export function dropLook(drop: number): DropLook {
  return {
    length: RAIN_LENGTH * (0.55 + rainRandom(drop, SLOT.length) * 0.9),
    halfWidth: RAIN_HALF_WIDTH * (0.7 + rainRandom(drop, SLOT.width) * 0.6),
    bright: 0.45 + rainRandom(drop, SLOT.bright) * 0.55,
    rank: rainRandom(drop, SLOT.rank),
    layer: (drop & 1) as 0 | 1,
  }
}

/** Where a drop is at `time`, and how far through its life. */
export interface DropPlace {
  /** From the eye, in the scene's axes: the copy of the drop nearest it. */
  readonly offset: [number, number, number]
  /** 0 at the top of its fall, 1 at the foot. */
  readonly life: number
}

/**
 * A drop's place at `time`, around `eye`, falling down `up` with `drift`
 * (from `rainDrift`) in a lattice `box` on a side.
 */
export function dropAt(
  drop: number,
  time: number,
  eye: Vec3,
  up: Vec3,
  drift: Vec3,
  box: number,
): DropPlace {
  const pace = PACE_MIN + rainRandom(drop, SLOT.pace) * PACE_SPAN
  const run = rainRandom(drop, SLOT.phase) + (time * pace * BOX) / box
  const lifeNumber = Math.floor(run)
  const life = run - lifeNumber
  const base = (Math.imul(Math.max(lifeNumber, 0) >>> 0, 3) + LIFE_SLOT) >>> 0
  const fall = FALL * box
  const axis = (i: 0 | 1 | 2): number => {
    const anchor = (rainRandom(drop, (base + i) >>> 0) - 0.5) * box
    const at = anchor + up[i] * fall * (0.5 - life) + drift[i] * fall * life
    return mod(at - eye[i] + box * 0.5, box) - box * 0.5
  }
  return { offset: [axis(0), axis(1), axis(2)], life }
}

/** How much of a drop is seen through its life: none at either end. */
export function lifeFade(life: number): number {
  return smoothstep(0, FADE_IN, life) * (1 - smoothstep(FADE_OUT, 1, life))
}

/** How much of a drop is seen `distance` from the eye in a lattice `box` on a side: none at the cube's faces. */
export function edgeFade(distance: number, box: number): number {
  return 1 - smoothstep(EDGE_FROM, EDGE_TO, distance / (box * 0.5))
}

/** How much of a drop of `rank` is drawn at `strength`: the shower thickens drop by drop. */
export function densityFade(rank: number, strength: number): number {
  return smoothstep(rank, rank + 0.15, strength * 1.15)
}

/** Ease a sampled cloud-strength change by elapsed seconds, independent of frame rate. */
export function approachRainStrength(current: number, target: number, seconds: number): number {
  const start = Number.isFinite(current) ? Math.min(1, Math.max(0, current)) : 0
  const end = Number.isFinite(target) ? Math.min(1, Math.max(0, target)) : 0
  const elapsed = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
  return end + (start - end) * Math.exp(-elapsed / 0.35)
}

/**
 * The wind's slant at the eye, along `up`'s east: easterly in the tropics,
 * westerly at the middle latitudes, as the winds that carry the clouds
 * (`windAt`), and calm at the poles, where east is undefined. Tangent to
 * `up`. Written into `out`.
 */
export function rainDrift(up: Vec3, out: [number, number, number]): [number, number, number] {
  // East is y × up; its length is the cosine of the latitude.
  const ex = up[2]
  const ez = -up[0]
  const latitude = Math.asin(Math.max(-1, Math.min(1, up[1])))
  const wind = -Math.cos(latitude * 4) * SLANT
  out[0] = ex * wind
  out[1] = 0
  out[2] = ez * wind
  return out
}

/** The two layers' boxes and weights for a camera near plane. */
export interface RainLayers {
  readonly box: [number, number]
  readonly weight: [number, number]
}

/**
 * The two layers for a near plane `near`: their boxes, powers of two apart,
 * and weights that sum to one. A layer's box changes size only where its
 * weight is nought. Written into `out`.
 */
export function rainLayers(near: number, out: RainLayers): RainLayers {
  const wanted = Math.max(1, (near * NEAR_WIDEN) / BOX)
  // Half a step up, so at the ground the two layers share the weight.
  const s = Math.log2(wanted) + 0.5
  for (let i = 0; i < 2; i += 1) {
    const level = 2 * Math.round((s - i) / 2) + i
    out.weight[i] = Math.max(0, 1 - Math.abs(s - level))
    out.box[i] = BOX * 2 ** (level - 0.5)
  }
  return out
}

/** Fresh layers to be written by `rainLayers`. */
export function emptyLayers(): RainLayers {
  return { box: [BOX, BOX], weight: [0.5, 0.5] }
}

/**
 * The same rules for the vertex shader. Defines `rainHash`, `rainRandom`,
 * `rainDropAt` (offset from the eye; life out), `rainLifeFade`,
 * `rainEdgeFade`, `rainDensityFade` and `rainLook` (length, half width,
 * brightness, rank).
 */
export const RAIN_MOTION_GLSL = /* glsl */ `
  const float rainBaseBox = ${glsl(BOX)};
  uint rainHash(uint a, uint b) {
    uint h = (a * 0x27d4eb2du) ^ ((b + 0x9e3779b9u) * 0x85ebca6bu);
    h ^= h >> 15u;
    h *= 0x2c1b3c6du;
    h ^= h >> 12u;
    h *= 0x297a2d39u;
    return h ^ (h >> 15u);
  }
  float rainRandom(uint drop, uint k) {
    return float(rainHash(drop, k) >> 8u) / 16777216.0;
  }
  vec4 rainLook(uint drop) {
    return vec4(
      ${glsl(RAIN_LENGTH)} * (0.55 + rainRandom(drop, ${uint(SLOT.length)}) * 0.9),
      ${glsl(RAIN_HALF_WIDTH)} * (0.7 + rainRandom(drop, ${uint(SLOT.width)}) * 0.6),
      0.45 + rainRandom(drop, ${uint(SLOT.bright)}) * 0.55,
      rainRandom(drop, ${uint(SLOT.rank)})
    );
  }
  vec3 rainDropAt(uint drop, float time, vec3 eye, vec3 up, vec3 drift, float box, out float life) {
    float pace = ${glsl(PACE_MIN)} + rainRandom(drop, ${uint(SLOT.pace)}) * ${glsl(PACE_SPAN)};
    float run = rainRandom(drop, ${uint(SLOT.phase)}) + time * pace * rainBaseBox / box;
    float lifeNumber = floor(run);
    life = run - lifeNumber;
    uint base = uint(max(lifeNumber, 0.0)) * 3u + ${uint(LIFE_SLOT)};
    float fall = ${glsl(FALL)} * box;
    vec3 anchor = (vec3(
      rainRandom(drop, base),
      rainRandom(drop, base + 1u),
      rainRandom(drop, base + 2u)
    ) - 0.5) * box;
    vec3 at = anchor + up * fall * (0.5 - life) + drift * fall * life;
    return mod(at - eye + box * 0.5, box) - box * 0.5;
  }
  float rainLifeFade(float life) {
    return smoothstep(0.0, ${glsl(FADE_IN)}, life) * (1.0 - smoothstep(${glsl(FADE_OUT)}, 1.0, life));
  }
  float rainEdgeFade(float away, float box) {
    return 1.0 - smoothstep(${glsl(EDGE_FROM)}, ${glsl(EDGE_TO)}, away / (box * 0.5));
  }
  float rainDensityFade(float rank, float strength) {
    return smoothstep(rank, rank + 0.15, strength * 1.15);
  }
`
