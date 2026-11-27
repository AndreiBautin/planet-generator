/**
 * A creek's mini waves: three small oblique sine trains that actually lift
 * the water sheet, read by the water's vertex shader to displace it radially
 * and by its normals through the analytic slope, and here on the CPU for the
 * same numbers. One table, as the swell (`swell.ts`): the shader is generated
 * from it, so the two cannot drift.
 *
 * Coordinates are the river's material ones (`river-travel.ts`): `travel` is
 * distance-like and falls downstream, `across` is lateral. A train's phase is
 * `kS·travel + kA·across + ω·seconds + offset`; with travel falling
 * downstream, plus time carries every crest downstream. Each train's rate is
 * fixed: multiplying the clock by the local current (or a phase that varies
 * along the stream) shears the pattern further every second.
 *
 * Each train is [wavelength, lateral, weight, phase offset, downstream rate,
 * crest sharpening]. Wavelength is measured across the crests, in travel
 * units; `lateral` tilts the crests across the stream so no train is one
 * synchronised full-width band. Weights sum to one, and each crest's shape is
 * normalised to a peak of one, so the height never passes the peak bound.
 */
const TRAINS: readonly (readonly [number, number, number, number, number, number])[] = [
  [0.0014, 0.25, 0.45, 0.0, 0.0006, 0.22],
  [0.0008, -0.35, 0.33, 1.7, 0.00064, 0.18],
  [0.00045, 0.6, 0.22, 4.1, 0.00057, 0.12],
]

/** The wave's peak: a share of the depth, never above this, in radii. */
const DEPTH_SHARE = 0.14
const PEAK = 0.000018

/**
 * A train is whole while the sheet has at least eight vertices along its
 * period and gone by four, measured in travel units compressed by the
 * current (slow water packs more travel into the same ground).
 */
const FULL_SAMPLES = 8
const LEAST_SAMPLES = 4
const SLOWEST = 0.25

const TAU = Math.PI * 2

interface Train {
  wavelength: number
  weight: number
  offset: number
  /** Wavenumbers along travel and across, radians per unit. */
  ks: number
  ka: number
  /** Cycles per second of the moving phase. */
  frequency: number
  sharpen: number
  /** 1 / (1 + sharpen): the shaped crest's peak brought back to one. */
  norm: number
}

const TABLE: readonly Train[] = TRAINS.map(
  ([wavelength, lateral, weight, offset, rate, sharpen]) => {
    const k = TAU / wavelength
    const tilt = 1 / Math.hypot(1, lateral)
    const ks = k * tilt
    return {
      wavelength,
      weight,
      offset,
      ks,
      ka: k * tilt * lateral,
      // Crests move downstream at `rate` travel units per second.
      frequency: (ks * rate) / TAU,
      sharpen,
      norm: 1 / (1 + sharpen),
    }
  },
)

const glsl = (value: number): string => value.toPrecision(9)

const smoothstep = (from: number, to: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
  return t * t * (3 - 2 * t)
}

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

/**
 * The trains as one GLSL function: `vec3(height, dHeight/dtravel,
 * dHeight/dacross)`, with depth, strength, speed and spacing held constant.
 * No pow or sqrt; the phase's clock is wrapped with `fract` so it stays
 * precise in float32 over a long run.
 *
 * @public Read by the water shader (`water-detail.ts`), wired in separately.
 */
export const CREEK_WAVES_GLSL = [
  'vec3 creekWaves(float s, float a, float seconds, float depth, float strength, float speed, float spacing) {',
  `  float peak = min(max(depth, 0.0) * ${glsl(DEPTH_SHARE)}, ${glsl(PEAK)}) * clamp(strength, 0.0, 1.0) * clamp(speed, 0.0, 1.0) * step(0.0, spacing);`,
  '  if (peak <= 0.0) return vec3(0.0);',
  `  float compress = max(speed, ${glsl(SLOWEST)});`,
  '  vec3 sum = vec3(0.0);',
  '  float fade; float phi; float sn; float cs;',
  ...TABLE.flatMap((t) => [
    `  fade = 1.0 - smoothstep(${glsl(t.wavelength / FULL_SAMPLES)} * compress, ${glsl(t.wavelength / LEAST_SAMPLES)} * compress, spacing);`,
    `  phi = ${glsl(t.ks)} * s + ${glsl(t.ka)} * a + fract(seconds * ${glsl(t.frequency)}) * ${glsl(TAU)} + ${glsl(t.offset)};`,
    '  sn = sin(phi); cs = cos(phi);',
    `  sum += ${glsl(t.weight * t.norm)} * fade * vec3(sn - ${glsl(t.sharpen)} * (cs * cs - sn * sn), (cs + ${glsl(4 * t.sharpen)} * sn * cs) * vec2(${glsl(t.ks)}, ${glsl(t.ka)}));`,
  ]),
  '  return sum * peak;',
  '}',
].join('\n')

/** Where and when to read the waves, in the river's material coordinates. */
interface CreekWaveInput {
  travel: number
  across: number
  seconds: number
  depth: number
  strength: number
  speed: number
  spacing: number
}

/** The waves' height above the sheet and its slope along travel and across. */
interface CreekWave {
  height: number
  along: number
  across: number
}

const STILL: CreekWave = { height: 0, along: 0, across: 0 }

/**
 * The mini waves at a point, as the water's shader draws them. `spacing` is
 * the sheet's vertex spacing in travel units (0 for the shading's subgrid
 * slope, which keeps every train); `speed` the local current's share of
 * full. Anything not finite, or a negative spacing, lies still.
 */
export function creekWaveAt(input: CreekWaveInput): CreekWave {
  const { travel, across, seconds, depth, strength, speed, spacing } = input
  if (
    ![travel, across, seconds, depth, strength, speed, spacing].every(Number.isFinite) ||
    spacing < 0
  )
    return { ...STILL }
  const peak = Math.min(Math.max(depth, 0) * DEPTH_SHARE, PEAK) * clamp01(strength) * clamp01(speed)
  if (!(peak > 0)) return { ...STILL }
  const compress = Math.max(speed, SLOWEST)
  let height = 0
  let along = 0
  let lateral = 0
  for (const t of TABLE) {
    const fade =
      1 -
      smoothstep(
        (t.wavelength / FULL_SAMPLES) * compress,
        (t.wavelength / LEAST_SAMPLES) * compress,
        spacing,
      )
    if (fade <= 0) continue
    const clock = seconds * t.frequency
    const phi = t.ks * travel + t.ka * across + (clock - Math.floor(clock)) * TAU + t.offset
    const sn = Math.sin(phi)
    const cs = Math.cos(phi)
    const w = t.weight * t.norm * fade
    // sin φ − q·cos 2φ: a Stokes-like peaked crest and flatter trough.
    height += w * (sn - t.sharpen * (cs * cs - sn * sn))
    const slope = w * (cs + 4 * t.sharpen * sn * cs)
    along += slope * t.ks
    lateral += slope * t.ka
  }
  return { height: height * peak, along: along * peak, across: lateral * peak }
}
