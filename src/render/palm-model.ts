import * as THREE from 'three'

import type { Vec3 } from '@/generation/cube'

/** One shared crown. Hundreds of instances; this stays a few hundred triangles. */
export const PALM_TRIANGLE_BUDGET = 420

const SIDES = 6
const STEPS = 8
/** Where the trunk ends and the crown starts, in the unit-tall model. */
const CROWN = 0.8
const BARK: [number, number, number] = [0.42, 0.32, 0.2]
const BARK_DARK: [number, number, number] = [0.32, 0.22, 0.12]
const FROND: [number, number, number] = [0.2, 0.42, 0.12]
const FROND_TIP: [number, number, number] = [0.32, 0.52, 0.16]
const MIDRIB: [number, number, number] = [0.12, 0.28, 0.08]

/**
 * A palm, one unit tall, foot on the origin and crown toward +Y.
 * The trunk is a curved tapering tube with ring scars. Fronds arch out in
 * two layers; each blade is a serrated leaflet edge, not a flat diamond.
 * The foot stays at y = 0 so the oasis placement (scale about the foot)
 * still plants it in the sand.
 */
export function oasisPalmGeometry(): THREE.BufferGeometry {
  const positions: number[] = []
  const colours: number[] = []
  const tri = (
    a: Vec3,
    b: Vec3,
    c: Vec3,
    ca: [number, number, number],
    cb: [number, number, number] = ca,
    cc: [number, number, number] = ca,
  ): void => {
    positions.push(...a, ...b, ...c)
    colours.push(...ca, ...cb, ...cc)
  }

  const rings: Vec3[][] = []
  for (let step = 0; step <= STEPS; step += 1) rings.push(trunkRing(step))
  for (let step = 0; step < STEPS; step += 1) {
    const low = rings[step] ?? []
    const high = rings[step + 1] ?? []
    const scar = step % 2 === 1
    const ca = scar ? BARK_DARK : BARK
    const cb = scar ? BARK : BARK_DARK
    for (let side = 0; side < SIDES; side += 1) {
      const next = (side + 1) % SIDES
      const a0 = low[side] ?? [0, 0, 0]
      const a1 = low[next] ?? [0, 0, 0]
      const b0 = high[side] ?? [0, 0, 0]
      const b1 = high[next] ?? [0, 0, 0]
      tri(a0, b1, a1, ca, cb, ca)
      tri(a0, b0, b1, ca, cb, cb)
    }
  }

  const crown = trunkCentre(1)
  // Seven outer fronds droop. Five inner ones stand above them, half a turn
  // around, so the crown reads as layers rather than one flat star.
  for (let k = 0; k < 7; k += 1) frond(tri, crown, k, 7, 0, 0.4, 0.09, 0.2)
  for (let k = 0; k < 5; k += 1) frond(tri, crown, k, 5, Math.PI / 7, 0.26, 0.16, 0.05)

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  geometry.computeVertexNormals()
  return geometry
}

/** Centreline of the trunk at `t` in 0..1, leaning as it rises. */
function trunkCentre(t: number): Vec3 {
  return [0.12 * t * t, CROWN * t, 0.035 * t * t * (1 - t)]
}

function trunkRing(step: number): Vec3[] {
  const t = step / STEPS
  const centre = trunkCentre(t)
  // Even rings sit proud of the grooves between them: the ring scars.
  // Each ring is level, so the foot stays on y = 0 where the palm is planted.
  const scar = step % 2 === 0 ? 1.18 : 0.9
  const radius = 0.05 * (1 - t * 0.48) * scar
  const ring: Vec3[] = []
  for (let k = 0; k < SIDES; k += 1) {
    const angle = (k / SIDES) * Math.PI * 2
    ring.push([
      centre[0] + Math.cos(angle) * radius,
      centre[1],
      centre[2] + Math.sin(angle) * radius,
    ])
  }
  return ring
}

/**
 * One arching frond. `lift` is how high the middle rises, `droop` how far
 * the tip falls. Leaflet tips alternate long and short so the edge is a
 * row of leaflets, not one diamond.
 */
function frond(
  tri: (
    a: Vec3,
    b: Vec3,
    c: Vec3,
    ca: [number, number, number],
    cb?: [number, number, number],
    cc?: [number, number, number],
  ) => void,
  crown: Vec3,
  index: number,
  count: number,
  spin: number,
  length: number,
  lift: number,
  droop: number,
): void {
  const angle = (index / count) * Math.PI * 2 + spin
  const out: Vec3 = [Math.cos(angle), 0, Math.sin(angle)]
  const across: Vec3 = [-Math.sin(angle), 0, Math.cos(angle)]
  const segments = 5
  const rib: Vec3[] = []
  const left: Vec3[] = []
  const right: Vec3[] = []
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments
    const arch = Math.sin(u * Math.PI) * lift - droop * u * u
    const reach = length * (0.08 + 0.92 * u)
    rib.push([crown[0] + out[0] * reach, crown[1] + arch, crown[2] + out[2] * reach])
    const long = i % 2 === 1
    const width = (long ? 0.062 : 0.03) * (1 - u * 0.75) * (length / 0.4)
    const rise = long ? 0.012 : -0.006
    left.push(add(rib[i] ?? crown, across, width, rise))
    right.push(add(rib[i] ?? crown, across, -width * 0.92, rise * 0.4))
  }
  for (let i = 1; i <= segments; i += 1) {
    const r0 = rib[i - 1] ?? crown
    const r1 = rib[i] ?? crown
    const l0 = left[i - 1] ?? crown
    const l1 = left[i] ?? crown
    const s0 = right[i - 1] ?? crown
    const s1 = right[i] ?? crown
    const tip = i === segments ? FROND_TIP : FROND
    tri(r0, l1, l0, MIDRIB, tip, FROND)
    tri(r0, r1, l1, MIDRIB, MIDRIB, tip)
    tri(r0, s0, s1, MIDRIB, FROND, tip)
    tri(r0, s1, r1, MIDRIB, tip, MIDRIB)
  }
}

function add(at: Vec3, across: Vec3, width: number, rise: number): Vec3 {
  return [at[0] + across[0] * width, at[1] + rise, at[2] + across[2] * width]
}
