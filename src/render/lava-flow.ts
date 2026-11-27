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
 *   gradient), so lanes do not swell where the current is slack.
 * - **Rafts, plates and folds ride the current** by flow mapping: each is
 *   read twice, half a cycle apart, at where the current has carried it, and
 *   the two reads are cross-faded. The cycle's phase is itself a static
 *   field, so neighbouring stretches of the sea renew at different moments:
 *   there is no frame where the whole sea dissolves and resets.
 * - **Slow.** Typical crust moves `LAVA_SPEED` radii a second, a lane up to
 *   about three times that and never past `LAVA_SPEED_MOST`. At a low glide
 *   that is a few pixels a second, a slow ooze; from orbit it is still.
 * - **Filtered by footprint.** Each scale gives way to its average once a
 *   pixel (or, for the vertices, a grid square) spans a good share of it;
 *   seams and lanes widen and dim as they go, so what they glow is kept.
 */

/** Typical crust speed, in planet radii a second. */
export const LAVA_SPEED = 0.00012
/** The fastest the melt ever runs, in a lane. */
export const LAVA_SPEED_MOST = 0.0005
/** How much faster the melt runs at a lane's heart. */
const LANE_BOOST = 2.2
/** Half width of a hot lane, in planet radii. */
const LANE_WIDTH = 0.0032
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
/** Seconds a flow-mapped read lives before it is renewed. */
export const LAVA_CYCLE = 14
/** Scale of the static field that staggers the renewal over the sea. */
const PHASE_FREQ = 3
/** Rafts of thick crust, plates in it, folds on a lane, ropes on a plate. */
const RAFT_FREQ = 22
const PLATE_FREQ = 70
const FOLD_FREQ = 140
const ROPE_FREQ = 900
/** How slowly the seams' heat swells and ebbs, radians a second. */
const BREATH_RATE = 0.11
/** Carried cooler skin breaks up hot lanes instead of painting a flat white stripe. */
const LANE_BASE_HEAT = 0.35
const LANE_ROPE_HEAT = 0.38
const LANE_FOLD_HEAT = 0.1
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
const OPEN_SHARE = 0.2
/** A seam's share of the plate covered, per unit of its width (fitted in lava-flow.test.ts). */
const SEAM_COVER = 2.2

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

/** `detailCells` (detail.ts): nearest and second-nearest seed distances and the nearest's id. */
function cells(p: Vec3): Vec3 {
  const i: Vec3 = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])]
  const f: Vec3 = [p[0] - i[0], p[1] - i[1], p[2] - i[2]]
  let f1 = 8
  let f2 = 8
  let id = 0
  for (let z = -1; z <= 1; z++) {
    for (let y = -1; y <= 1; y++) {
      for (let x = -1; x <= 1; x++) {
        const cell = add(i, [x, y, z])
        const o: Vec3 = [hash(cell), hash(offset(cell, 17.13)), hash(offset(cell, 41.7))]
        const r: Vec3 = [x + o[0] - f[0], y + o[1] - f[1], z + o[2] - f[2]]
        const dd = dot(r, r)
        if (dd < f1) {
          f2 = f1
          f1 = dd
          id = hash(offset(cell, 7.7))
        } else if (dd < f2) {
          f2 = dd
        }
      }
    }
  }
  return [Math.sqrt(f1), Math.sqrt(f2), id]
}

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
  return { velocity, laneDistance, laneOn, across: g }
}

export interface LavaSurface {
  /** How hot the surface shows, 0 (cooled black crust) to 1 (yellow melt). */
  readonly heat: number
  /** Relief, 0 (melt in a seam) to 1 (a raft's proud top): times `LAVA_PLATE_HEIGHT` in radii. */
  readonly height: number
  /** How thick and cool the crust is, 0 to 1. */
  readonly crust: number
  /** How much of a hot lane this is, 0 to 1. */
  readonly lane: number
  /** The first flow-mapped read's weight (for tests: when it renews). */
  readonly blend: number
}

const seen = (footprintTimesFreq: number): number => 1 - smoothstep(0.15, 0.5, footprintTimesFreq)

/** The sea's surface at `p`, at `time` seconds, for a footprint in planet radii. */
export function lavaSurface(p: Vec3, time: number, footprint: number): LavaSurface {
  const current = lavaCurrent(p)
  const fp = Math.max(footprint, 0)
  const phase = noise(offset(scale(p, PHASE_FREQ), 41))
  const t1 = fract(time / LAVA_CYCLE + phase)
  const t2 = fract(time / LAVA_CYCLE + phase + 0.5)
  const blend = Math.abs(t1 - 0.5) * 2
  const q1 = add(p, scale(current.velocity, -(t1 - 0.5) * LAVA_CYCLE))
  const q2 = add(p, scale(current.velocity, -(t2 - 0.5) * LAVA_CYCLE))
  const c1 = cells(scale(q1, PLATE_FREQ))
  const c2 = cells(scale(q2, PLATE_FREQ))
  const edgeRaw = mix(c1[1] - c1[0], c2[1] - c2[0], blend)
  const raftRaw = mix(
    noise(offset(scale(q1, RAFT_FREQ), 11)),
    noise(offset(scale(q2, RAFT_FREQ), 11)),
    blend,
  )
  const foldRaw = mix(
    noise(offset(scale(q1, FOLD_FREQ), 5)),
    noise(offset(scale(q2, FOLD_FREQ), 5)),
    blend,
  )
  const ropeSeen = seen(fp * ROPE_FREQ)
  const ropeRaw =
    ropeSeen > 0
      ? mix(noise(offset(scale(q1, ROPE_FREQ), 2)), noise(offset(scale(q2, ROPE_FREQ), 2)), blend)
      : 0.5
  const breathA = noise(offset(scale(q1, 30), 13))
  const breathB = noise(offset(scale(q2, 30), 13))
  const breathPhase = mix(breathA, breathB, blend)

  const plateSeen = seen(fp * PLATE_FREQ)
  const fold = mix(0.5, foldRaw, seen(fp * FOLD_FREQ))
  const rope = mix(0.5, ropeRaw, ropeSeen)

  const laneWide = LANE_WIDTH + fp
  const lane =
    Math.exp(-((current.laneDistance / laneWide) ** 2)) * (LANE_WIDTH / laneWide) * current.laneOn
  const open = mix(OPEN_SHARE, 1 - smoothstep(0.22, 0.4, raftRaw), seen(fp * RAFT_FREQ))
  const crustBase = 1 - 0.7 * open
  const crust = crustBase * (1 - lane)
  const seamWidth = mix(0.18, 0.04, crust)
  const seamWide = seamWidth + fp * PLATE_FREQ
  const seamSharp = (1 - smoothstep(0, seamWide, edgeRaw)) * (seamWidth / seamWide)
  const seam = mix(Math.min(1, seamWidth * SEAM_COVER), seamSharp, plateSeen)
  const proud = mix(0.6, smoothstep(0, 0.3, edgeRaw), plateSeen)
  const ridge = smoothstep(0.45, 0.8, fold)
  const breath = 0.8 + 0.2 * Math.sin(time * BREATH_RATE + breathPhase * 6.2831853)

  const heatSeam = seam * mix(0.95, 0.5, crust) * breath
  const heatOpen = open * 0.6 * (1 - lane)
  const heatLane =
    lane * (LANE_BASE_HEAT + LANE_ROPE_HEAT * (1 - rope) + LANE_FOLD_HEAT * (1 - ridge))
  const heat = clamp(Math.max(heatSeam, heatOpen, heatLane), 0, 1)

  const crustHeight = crustBase * (0.55 + 0.3 * proud + 0.15 * rope)
  const laneHeight = 0.2 + 0.45 * ridge
  const height = clamp(mix(crustHeight, laneHeight, lane) * (1 - 0.6 * seam), 0, 1)
  return { heat, height, crust: crust * (1 - CRUST_GRAIN + CRUST_GRAIN * rope), lane, blend }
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
 * The GLSL of the above. Needs `detailHash`, `detailNoise` and `detailCells`
 * (`NOISE`, detail.ts) declared first. Provides `lavaVelocity(p)` (the
 * current, radii a second), `lavaSurface(p, time, footprint)` (heat, height,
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
  // from the nearer lane level in radii; laneOn is returned through out.
  vec4 lavaCurrent(vec3 p, out float laneOn) {
    vec3 up = normalize(p);
    vec4 big = lavaNoiseGrad(p * ${glsl(STREAM_BIG)} + 3.1);
    vec4 mid = lavaNoiseGrad(p * ${glsl(STREAM_MID)} + 7.7);
    float streamValue = big.w * ${glsl(STREAM_BIG_WEIGHT)} + mid.w * ${glsl(STREAM_MID_WEIGHT)};
    vec3 g = big.xyz * ${glsl(STREAM_BIG * STREAM_BIG_WEIGHT)} + mid.xyz * ${glsl(STREAM_MID * STREAM_MID_WEIGHT)};
    g -= up * dot(g, up);
    float gl = length(g);
    float level = min(abs(streamValue - ${glsl(LANE_LEVEL_A)}), abs(streamValue - ${glsl(LANE_LEVEL_B)}));
    float laneDistance = level / max(gl, 1e-3);
    laneOn = smoothstep(0.4, 0.65, detailNoise(p * ${glsl(LANE_ON_FREQ)} + 23.0));
    float laneRatio = laneDistance / ${glsl(LANE_WIDTH)};
    float core = exp(-laneRatio * laneRatio);
    vec3 velocity = cross(up, g) * ${glsl(LAVA_SPEED / STREAM_NORM)} * (1.0 + ${glsl(LANE_BOOST)} * core * laneOn);
    float speed = length(velocity);
    velocity *= min(1.0, ${glsl(LAVA_SPEED_MOST)} / max(speed, 1e-12));
    return vec4(velocity, laneDistance);
  }
  vec3 lavaVelocity(vec3 p) {
    float laneOn;
    return lavaCurrent(p, laneOn).xyz;
  }
  float lavaSeen(float footprintTimesFreq) {
    return 1.0 - smoothstep(0.15, 0.5, footprintTimesFreq);
  }
  // Heat, height, crust and lane, each 0 to 1; see lava-flow.ts.
  vec4 lavaSurface(vec3 p, float time, float footprint) {
    float laneOn;
    vec4 current = lavaCurrent(p, laneOn);
    float fp = max(footprint, 0.0);
    float phase = detailNoise(p * ${glsl(PHASE_FREQ)} + 41.0);
    float t1 = fract(time / ${glsl(LAVA_CYCLE)} + phase);
    float t2 = fract(time / ${glsl(LAVA_CYCLE)} + phase + 0.5);
    float blend = abs(t1 - 0.5) * 2.0;
    vec3 q1 = p - current.xyz * ((t1 - 0.5) * ${glsl(LAVA_CYCLE)});
    vec3 q2 = p - current.xyz * ((t2 - 0.5) * ${glsl(LAVA_CYCLE)});
    vec3 c1 = detailCells(q1 * ${glsl(PLATE_FREQ)});
    vec3 c2 = detailCells(q2 * ${glsl(PLATE_FREQ)});
    float edgeRaw = mix(c1.y - c1.x, c2.y - c2.x, blend);
    float raftRaw = mix(detailNoise(q1 * ${glsl(RAFT_FREQ)} + 11.0), detailNoise(q2 * ${glsl(RAFT_FREQ)} + 11.0), blend);
    float foldRaw = mix(detailNoise(q1 * ${glsl(FOLD_FREQ)} + 5.0), detailNoise(q2 * ${glsl(FOLD_FREQ)} + 5.0), blend);
    float ropeSeen = lavaSeen(fp * ${glsl(ROPE_FREQ)});
    float ropeRaw = 0.5;
    if (ropeSeen > 0.0) {
      ropeRaw = mix(detailNoise(q1 * ${glsl(ROPE_FREQ)} + 2.0), detailNoise(q2 * ${glsl(ROPE_FREQ)} + 2.0), blend);
    }
    float breathPhase = mix(detailNoise(q1 * 30.0 + 13.0), detailNoise(q2 * 30.0 + 13.0), blend);

    float plateSeen = lavaSeen(fp * ${glsl(PLATE_FREQ)});
    float fold = mix(0.5, foldRaw, lavaSeen(fp * ${glsl(FOLD_FREQ)}));
    float rope = mix(0.5, ropeRaw, ropeSeen);

    float laneWide = ${glsl(LANE_WIDTH)} + fp;
    float laneRatio = current.w / laneWide;
    float lane = exp(-laneRatio * laneRatio) * (${glsl(LANE_WIDTH)} / laneWide) * laneOn;
    float open = mix(${glsl(OPEN_SHARE)}, 1.0 - smoothstep(0.22, 0.4, raftRaw), lavaSeen(fp * ${glsl(RAFT_FREQ)}));
    float crustBase = 1.0 - 0.7 * open;
    float crust = crustBase * (1.0 - lane);
    float seamWidth = mix(0.18, 0.04, crust);
    float seamWide = seamWidth + fp * ${glsl(PLATE_FREQ)};
    float seamSharp = (1.0 - smoothstep(0.0, seamWide, edgeRaw)) * (seamWidth / seamWide);
    float seam = mix(min(1.0, seamWidth * ${glsl(SEAM_COVER)}), seamSharp, plateSeen);
    float proud = mix(0.6, smoothstep(0.0, 0.3, edgeRaw), plateSeen);
    float ridge = smoothstep(0.45, 0.8, fold);
    float breath = 0.8 + 0.2 * sin(time * ${glsl(BREATH_RATE)} + breathPhase * 6.2831853);

    float heatSeam = seam * mix(0.95, 0.5, crust) * breath;
    float heatOpen = open * 0.6 * (1.0 - lane);
    float heatLane = lane * (${glsl(LANE_BASE_HEAT)} + ${glsl(LANE_ROPE_HEAT)} * (1.0 - rope) + ${glsl(LANE_FOLD_HEAT)} * (1.0 - ridge));
    float heat = clamp(max(max(heatSeam, heatOpen), heatLane), 0.0, 1.0);

    float crustHeight = crustBase * (0.55 + 0.3 * proud + 0.15 * rope);
    float laneHeight = 0.2 + 0.45 * ridge;
    float height = clamp(mix(crustHeight, laneHeight, lane) * (1.0 - 0.6 * seam), 0.0, 1.0);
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
