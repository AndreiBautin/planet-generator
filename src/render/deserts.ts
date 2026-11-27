import * as THREE from 'three'

import type { Vec3 } from '@/generation/cube'
import { cellOf } from '@/generation/hydrology'
import { around, caravanIn, oasisIn, type Caravan, type Oasis } from '@/generation/oases'
import type { Planet } from '@/generation/planet'

import { DETAIL_TIME } from './detail'
import { NearCells } from './near-cells'
import { SCENERY } from './scenery'
import { groundRadiusAt } from './patches/patch-data'
import { drawOnlyLive } from './instances'
import { oasisPalmGeometry } from './palm-model'
import { weather } from './weathered'

/** The most oases and caravans drawn at once. */
const MOST_OASES = 16
const MOST_CARAVANS = 16
const MOST_PALMS = 16
const MOST_CAMELS = 8
/**
 * The green ring round a pool, draped over the ground rather than laid
 * flat: rings out from the middle and points round each. A flat disc across
 * a dune was two fifths under the sand (measured: 41% of it drawn and
 * hidden), and an oasis never moves, so the ground is measured under each
 * point once, when it comes near.
 */
const GREEN_RINGS = 4
const GREEN_ROUND = 16
const GREEN_POINTS = 1 + GREEN_RINGS * GREEN_ROUND
/**
 * Where things shrink away into the sand, in radians from the eye — from
 * the point each is placed by, which is always inside its own cell, so
 * inside the rings of cells `NearCells` holds (`HELD_REACH`, 0.026)
 * whenever it is drawn at all. At 0.03 an oasis out at the edge could
 * appear part-grown as its cell came into the rings.
 */
const SHRINK_FROM = 0.015
const GONE_AT = 0.023
/** Above this height there is nothing here to look for. */
const HIGHEST_EYE = 0.06
/** A palm's height and a camel's length, in radii: larger than life, as the trees and herds are. */
const PALM = 0.0009
const CAMEL = 0.00024
/** How fast a caravan walks, radians a second, and how far apart its camels go. */
const WALK = 0.00016
const SPACING = 0.0004
/** Points along a caravan's way, the ground measured at each once. */
const WAY = 64
/**
 * How far round each point the ground is felt, in radians — about the
 * drawn mesh's vertex spacing — and how rough a way may be before a caravan
 * will not take it. The mesh runs straight between its vertices, so on a
 * steep dune face it can stand well above the true height between them;
 * taking the highest ground near each point keeps a camel above whatever
 * is drawn, and keeping caravans off rough ground keeps that from floating.
 */
const FEEL = 0.0003
const ROUGHEST = 0.0006
/**
 * How steep the ground may be under an oasis, rise over run in radii, for
 * it to be drawn: under the pool, which is a flat disc at the height of its
 * middle, and across the whole green bank and its palms. Generation puts
 * an oasis in any desert cell, and on a world of high relief most fall on
 * slopes (`aaangxg`: half steeper than 0.79 under the pool) — one across a
 * cliff drew its bank as a strip standing up the face and its pool hanging
 * off it. Such a one is not drawn; the generation that placed it is not
 * touched. 0.2 under the pool leaves its rim within a fifth of its radius
 * of the water, which the bank's lift and the sand rising over its edge hide.
 */
const POOL_TILT = 0.2
const BANK_SLOPE = 0.3
/** The bank reaches this many pool radii out, its palms inside it. */
const BANK = 2.4

interface Placed {
  at: Vec3
  matrices: THREE.Matrix4[]
}

interface Way {
  /** Where it starts, in its own cell: what decides how near it is. */
  from: Vec3
  points: Vec3[]
  length: number
  camels: number
  seed: number
}

/**
 * Life in the deserts (generation/oases.ts): oases — a still pool in a ring
 * of green with palms leaning round it — and caravans, a string of camels
 * plodding there and back across the sand by the shared clock. Kept to the
 * cells round the eye by `NearCells`, each built where the ground was
 * measured for it when it came near, shrinking away at the edge of reach.
 * Lit by the scene, with the little light of their own colour the herds
 * have, so their shaded sides are not the sky's blue.
 */
export class Deserts {
  readonly group = new THREE.Group()
  private readonly pools: THREE.InstancedMesh
  private readonly greens: THREE.Mesh
  /** Each oasis's green ring as measured, and its middle, to shrink it towards. */
  private readonly greenRest = new Float32Array(MOST_OASES * GREEN_POINTS * 3)
  private readonly greenMiddle = new Float32Array(MOST_OASES * 3)
  private readonly palms: THREE.InstancedMesh
  /** None where the built world is not drawn (scenery.ts): caravans are ridden. */
  private readonly camels: THREE.InstancedMesh | undefined
  private readonly oases: Placed[] = []
  private readonly caravans: (Way | undefined)[] = new Array<Way | undefined>(MOST_CARAVANS).fill(
    undefined,
  )
  private readonly nearOases = new NearCells<Oasis>(
    MOST_OASES,
    (cell) => {
      if (this.world === undefined) return undefined
      const oasis = oasisIn(this.world, cell)
      return oasis !== undefined && oasisFits(this.world, oasis) ? oasis : undefined
    },
    (slot, _cell, oasis) => {
      this.buildOasis(slot, oasis)
    },
    (slot) => {
      const placed = this.oases[slot]
      if (placed !== undefined) placed.matrices = []
    },
  )
  private readonly nearCaravans = SCENERY.built
    ? new NearCells<Caravan>(
        MOST_CARAVANS,
        (cell) => (this.world === undefined ? undefined : caravanIn(this.world, cell)),
        (slot, _cell, caravan) => {
          this.buildCaravan(slot, caravan)
        },
        (slot) => {
          this.caravans[slot] = undefined
        },
      )
    : undefined
  private world: Planet | undefined
  private readonly matrix = new THREE.Matrix4()
  private readonly shrink = new THREE.Matrix4()
  private readonly gone = new THREE.Matrix4().makeScale(0, 0, 0)
  private readonly basis = new THREE.Matrix4()
  private readonly turn = new THREE.Quaternion()
  private readonly up = new THREE.Vector3()
  private readonly ahead = new THREE.Vector3()
  private readonly side = new THREE.Vector3()
  private readonly place = new THREE.Vector3()
  private readonly size = new THREE.Vector3()

  /** 1 by day to 0 at night where the eye is: the own light, and the pool's, go with it. */
  private readonly daylight = { value: 1 }

  constructor() {
    // Weathered (weathered.ts): patched rather than flat, a little light of
    // its own by day that goes with the sun, the green ring in clumps.
    const lit = (material: THREE.MeshStandardMaterial, rough = 0): THREE.MeshStandardMaterial => {
      weather(material, { rough, mottle: 0.3, grain: 12000, own: 0.25 })
      return material
    }
    const disc = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)
    this.greens = new THREE.Mesh(
      greenGeometry(),
      lit(
        new THREE.MeshStandardMaterial({
          color: new THREE.Color(0.18, 0.32, 0.1),
          roughness: 1,
          side: THREE.DoubleSide,
          // Drawn a touch nearer than it stands: between the points it was
          // measured at, the drawn sand can rise above it.
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -4,
        }),
      ),
    )
    this.greens.frustumCulled = false
    this.group.add(this.greens)
    this.pools = new THREE.InstancedMesh(disc, poolMaterial(this.daylight), MOST_OASES)
    this.palms = new THREE.InstancedMesh(
      palmGeometry(),
      lit(
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.9,
          side: THREE.DoubleSide,
        }),
        0.03,
      ),
      MOST_OASES * MOST_PALMS,
    )
    this.camels = SCENERY.built
      ? new THREE.InstancedMesh(
          camelGeometry(),
          lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })),
          MOST_CARAVANS * MOST_CAMELS,
        )
      : undefined
    for (const mesh of this.meshes()) {
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      for (let k = 0; k < mesh.count; k += 1) mesh.setMatrixAt(k, this.gone)
      this.group.add(mesh)
    }
    this.pools.renderOrder = 1
    for (let k = 0; k < MOST_OASES; k += 1) this.oases.push({ at: [0, 0, 1], matrices: [] })
    this.group.matrixAutoUpdate = false
    this.group.visible = false
  }

  /** A new world: its own deserts. */
  setWorld(world: Planet): void {
    this.world = world
    this.nearOases.reset()
    this.nearCaravans?.reset()
    for (const placed of this.oases) placed.matrices = []
    this.caravans.fill(undefined)
  }

  /** Follow the eye: `eye` in the planet's frame, in radii; `ground` the planet's matrix; `seconds` the clock. */
  update(eye: Vec3, ground: THREE.Matrix4, sun: THREE.Vector3, seconds: number): void {
    const length = Math.hypot(eye[0], eye[1], eye[2]) || 1
    this.group.visible = this.world !== undefined && !this.world.molten && length - 1 < HIGHEST_EYE
    if (!this.group.visible) return
    this.group.matrix.copy(ground)
    this.group.matrixWorld.copy(ground)
    this.group.updateMatrixWorld(true)
    const cell = cellOf(eye)
    this.nearOases.near(cell)
    this.nearCaravans?.near(cell)
    const under: Vec3 = [eye[0] / length, eye[1] / length, eye[2] / length]
    // Their own light kept a lit oasis glowing green in the dark.
    const sunLength = sun.length() || 1
    this.daylight.value = smooth(
      -0.1,
      0.15,
      (under[0] * sun.x + under[1] * sun.y + under[2] * sun.z) / sunLength,
    )
    const shownAt = (at: Vec3): number =>
      1 - smooth(SHRINK_FROM, GONE_AT, Math.acos(Math.min(1, dot(at, under))))
    this.oases.forEach((placed, s) => {
      const shown = placed.matrices.length === 0 ? 0 : shownAt(placed.at)
      const [pool, ...palms] = placed.matrices
      this.drape(s, shown)
      this.set(this.pools, s, pool, shown, false)
      for (let k = 0; k < MOST_PALMS; k += 1)
        this.set(this.palms, s * MOST_PALMS + k, palms[k], shown, true)
    })
    const camels = this.camels
    if (camels !== undefined) this.walk(camels, seconds, shownAt)
    for (const mesh of this.meshes()) {
      mesh.instanceMatrix.needsUpdate = true
      drawOnlyLive(mesh)
    }
    this.greens.geometry.getAttribute('position').needsUpdate = true
  }

  /** The pools and palms, and the camels where caravans are drawn at all. */
  private meshes(): THREE.InstancedMesh[] {
    return this.camels === undefined
      ? [this.pools, this.palms]
      : [this.pools, this.palms, this.camels]
  }

  /** Each caravan's camels along its way, there and back. */
  private walk(camels: THREE.InstancedMesh, seconds: number, shownAt: (at: Vec3) => number): void {
    this.caravans.forEach((way, s) => {
      for (let k = 0; k < MOST_CAMELS; k += 1) {
        const at = s * MOST_CAMELS + k
        if (way === undefined || k >= way.camels) {
          camels.setMatrixAt(at, this.gone)
          continue
        }
        // There and back along its way, each camel a little behind the one before.
        const run = (seconds * WALK) / way.length + way.seed * 2
        const phase = run % 2
        const forward = phase < 1
        const lead = (forward ? phase : 2 - phase) * way.length
        const d = Math.min(way.length, Math.max(0, lead + (forward ? -1 : 1) * k * SPACING))
        const here = pointOn(way, d)
        const next = pointOn(
          way,
          Math.min(way.length, Math.max(0, d + (forward ? 1 : -1) * 0.0002)),
        )
        // A camel walks out of its own cell; how near the caravan is, and so
        // whether its cell is held at all, is read from where it set out.
        const shown = Math.min(shownAt(here), shownAt(way.from))
        if (shown <= 0) {
          camels.setMatrixAt(at, this.gone)
          continue
        }
        this.up.set(...here).normalize()
        this.ahead.set(next[0] - here[0], next[1] - here[1], next[2] - here[2])
        this.ahead.addScaledVector(this.up, -this.ahead.dot(this.up)).normalize()
        this.side.crossVectors(this.up, this.ahead).normalize()
        this.basis.makeBasis(this.side, this.up, this.ahead)
        this.turn.setFromRotationMatrix(this.basis)
        // A plod: up and down a little with each stride.
        const bob = Math.abs(Math.sin(seconds * 3.2 + k * 1.3)) * CAMEL * 0.05
        this.place.set(...here).addScaledVector(this.up, bob)
        this.size.setScalar(CAMEL * shown)
        this.matrix.compose(this.place, this.turn, this.size)
        camels.setMatrixAt(at, this.matrix)
      }
    })
  }

  /** Lay an oasis's green ring where it was measured, shrunk towards its middle by `shown`. */
  private drape(slot: number, shown: number): void {
    const position = this.greens.geometry.getAttribute('position')
    const mx = this.greenMiddle[slot * 3] ?? 0
    const my = this.greenMiddle[slot * 3 + 1] ?? 0
    const mz = this.greenMiddle[slot * 3 + 2] ?? 0
    for (let k = 0; k < GREEN_POINTS; k += 1) {
      const at = slot * GREEN_POINTS + k
      position.setXYZ(
        at,
        mx + ((this.greenRest[at * 3] ?? 0) - mx) * shown,
        my + ((this.greenRest[at * 3 + 1] ?? 0) - my) * shown,
        mz + ((this.greenRest[at * 3 + 2] ?? 0) - mz) * shown,
      )
    }
  }

  /** Put one instance at its resting matrix, shrunk towards its foot by `shown`; `upright` shrinks it all ways. */
  private set(
    mesh: THREE.InstancedMesh,
    at: number,
    rest: THREE.Matrix4 | undefined,
    shown: number,
    upright: boolean,
  ): void {
    if (rest === undefined || shown <= 0) {
      mesh.setMatrixAt(at, this.gone)
      return
    }
    this.shrink.makeScale(shown, upright ? shown : 1, shown)
    this.matrix.copy(rest).multiply(this.shrink)
    mesh.setMatrixAt(at, this.matrix)
  }

  private buildOasis(slot: number, oasis: Oasis): void {
    const world = this.world
    const placed = this.oases[slot]
    if (world === undefined || placed === undefined) return
    placed.at = oasis.at
    placed.matrices = []
    const up = new THREE.Vector3(...oasis.at)
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up)
    // The green ring draped over the ground, a hair above it.
    for (let ring = 0, k = 0; ring <= GREEN_RINGS; ring += 1) {
      for (let round = 0; round < (ring === 0 ? 1 : GREEN_ROUND); round += 1, k += 1) {
        const point =
          ring === 0
            ? oasis.at
            : around(
                oasis.at,
                (oasis.pool * BANK * ring) / GREEN_RINGS,
                (round / GREEN_ROUND) * Math.PI * 2,
              )
        const lift = groundRadiusAt(world, point) + 0.00006
        this.greenRest.set(
          [point[0] * lift, point[1] * lift, point[2] * lift],
          (slot * GREEN_POINTS + k) * 3,
        )
        this.greens.geometry
          .getAttribute('normal')
          .setXYZ(slot * GREEN_POINTS + k, point[0], point[1], point[2])
        if (ring === 0)
          this.greenMiddle.set([point[0] * lift, point[1] * lift, point[2] * lift], slot * 3)
      }
    }
    this.greens.geometry.getAttribute('normal').needsUpdate = true
    // The pool a hair over the ground at its middle: where the sand rises
    // across it, it covers the water's edge, and that reads as the shore.
    // Both other levels were tried and were worse: at the highest ground
    // under it the pool floated over its hollow like a plate on a stalk,
    // and at the lowest on its rim — these pools stand on slopes, not in
    // hollows — it was buried whole.
    const level = groundRadiusAt(world, oasis.at)
    placed.matrices.push(
      new THREE.Matrix4().compose(
        up.clone().multiplyScalar(level + 0.00005),
        turn,
        new THREE.Vector3(oasis.pool, 1, oasis.pool),
      ),
    )
    let h = Math.floor(oasis.seed * 4294967296) | 1
    const next = (): number => {
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
      h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
      return ((h ^ (h >>> 15)) >>> 0) / 4294967296
    }
    for (let k = 0; k < Math.min(MOST_PALMS, oasis.palms); k += 1) {
      const bearing = (k / oasis.palms) * Math.PI * 2 + next() * 0.6
      const at = around(oasis.at, oasis.pool * (1.15 + next() * 0.9), bearing)
      const foot = groundRadiusAt(world, at) - 0.00003
      const pUp = new THREE.Vector3(...at)
      const pTurn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pUp)
      // Each its own height, turned its own way, leaning out over the water or away.
      pTurn.multiply(
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), next() * Math.PI * 2),
      )
      const tall = PALM * (0.7 + next() * 0.5)
      placed.matrices.push(
        new THREE.Matrix4().compose(
          pUp.multiplyScalar(foot),
          pTurn,
          new THREE.Vector3(tall, tall, tall),
        ),
      )
    }
  }

  private buildCaravan(slot: number, caravan: Caravan): void {
    this.caravans[slot] = undefined
    const world = this.world
    if (world === undefined) return
    const points: Vec3[] = []
    for (let k = 0; k < WAY; k += 1) {
      const t = k / (WAY - 1)
      const p = unit([
        caravan.from[0] * (1 - t) + caravan.to[0] * t,
        caravan.from[1] * (1 - t) + caravan.to[1] * t,
        caravan.from[2] * (1 - t) + caravan.to[2] * t,
      ])
      let highest = groundRadiusAt(world, p)
      let lowest = highest
      for (let turn = 0; turn < 4; turn += 1) {
        const r = groundRadiusAt(world, around(p, FEEL, (turn * Math.PI) / 2))
        highest = Math.max(highest, r)
        lowest = Math.min(lowest, r)
      }
      // Up a dune face and down the next: no caravan goes that way.
      if (highest - lowest > ROUGHEST) return
      points.push([p[0] * highest, p[1] * highest, p[2] * highest])
    }
    const span = Math.acos(Math.min(1, dot(caravan.from, caravan.to)))
    this.caravans[slot] = {
      from: caravan.from,
      points,
      length: span,
      camels: Math.min(MOST_CAMELS, caravan.camels),
      seed: caravan.seed,
    }
  }
}

/** How steep the ground is under an oasis: under its pool, and across its bank, each rise over run. */
export function oasisGround(world: Planet, oasis: Oasis): { pool: number; bank: number } {
  const middle = groundRadiusAt(world, oasis.at)
  let pool = 0
  for (const out of [0.5, 1])
    for (let k = 0; k < 12; k += 1) {
      const r = groundRadiusAt(world, around(oasis.at, oasis.pool * out, (k / 12) * Math.PI * 2))
      pool = Math.max(pool, Math.abs(r - middle) / (oasis.pool * out))
    }
  let lowest = middle
  let highest = middle
  for (let ring = 1; ring <= GREEN_RINGS; ring += 1)
    for (let k = 0; k < GREEN_ROUND; k += 1) {
      const at = around(
        oasis.at,
        (oasis.pool * BANK * ring) / GREEN_RINGS,
        (k / GREEN_ROUND) * Math.PI * 2,
      )
      const r = groundRadiusAt(world, at)
      lowest = Math.min(lowest, r)
      highest = Math.max(highest, r)
    }
  return { pool, bank: (highest - lowest) / (2 * BANK * oasis.pool) }
}

/** Whether an oasis is on ground gentle enough to be drawn (`POOL_TILT`, `BANK_SLOPE`). */
export function oasisFits(world: Planet, oasis: Oasis): boolean {
  const ground = oasisGround(world, oasis)
  return ground.pool <= POOL_TILT && ground.bank <= BANK_SLOPE
}

/** The point `distance` along a caravan's way. */
function pointOn(way: Way, distance: number): Vec3 {
  const t = Math.min(1, Math.max(0, distance / way.length)) * (way.points.length - 1)
  const k = Math.min(way.points.length - 2, Math.floor(t))
  const a = way.points[k] ?? [0, 0, 1]
  const b = way.points[k + 1] ?? a
  const f = t - k
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
}

/** A still pool, deep in the middle and pale at its rim, catching a slow ripple of light. */
function poolMaterial(daylight: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: { poolTime: DETAIL_TIME, poolDay: daylight },
    vertexShader: /* glsl */ `
      varying vec2 vAt;
      void main() {
        vAt = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float poolTime;
      uniform float poolDay;
      varying vec2 vAt;
      void main() {
        float r = length(vAt);
        vec3 deep = vec3(0.02, 0.18, 0.2);
        vec3 shallow = vec3(0.16, 0.42, 0.36);
        vec3 colour = mix(deep, shallow, smoothstep(0.3, 1.0, r));
        float ripple = sin(r * 18.0 - poolTime * 1.4) * 0.5 + 0.5;
        colour += vec3(0.08, 0.1, 0.1) * ripple * (1.0 - r);
        // Its own colour by day; at night a dark pool with a glint of sky.
        colour *= mix(0.1, 1.0, poolDay);
        gl_FragColor = vec4(colour, smoothstep(1.0, 0.85, r));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

/** A palm, one unit tall, foot on the origin. See `palm-model.ts`. */
function palmGeometry(): THREE.BufferGeometry {
  return oasisPalmGeometry()
}

/** A camel, a unit long, nose to +z: a body, a hump, a long neck and head, four long legs, a rider. */
function camelGeometry(): THREE.BufferGeometry {
  const tan: [number, number, number] = [0.3, 0.17, 0.07]
  const dark: [number, number, number] = [0.17, 0.09, 0.04]
  const cloth: [number, number, number] = [0.1, 0.12, 0.32]
  const parts: [number, number, number, number, number, number, [number, number, number]][] = [
    [0, 0.62, 0, 0.3, 0.24, 0.62, tan],
    [0, 0.82, -0.04, 0.24, 0.18, 0.3, tan],
    [0, 0.82, 0.38, 0.12, 0.36, 0.12, tan],
    [0, 1.0, 0.48, 0.12, 0.12, 0.22, tan],
    [-0.1, 0.25, 0.22, 0.07, 0.5, 0.07, dark],
    [0.1, 0.25, 0.22, 0.07, 0.5, 0.07, dark],
    [-0.1, 0.25, -0.22, 0.07, 0.5, 0.07, dark],
    [0.1, 0.25, -0.22, 0.07, 0.5, 0.07, dark],
    // A rider, robed, on the hump.
    [0, 1.06, -0.04, 0.14, 0.3, 0.14, cloth],
  ]
  const positions: number[] = []
  const normals: number[] = []
  const colours: number[] = []
  for (const [x, y, z, w, h, d, colour] of parts) {
    const box = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed()
    const p = box.getAttribute('position')
    const n = box.getAttribute('normal')
    for (let k = 0; k < p.count; k += 1) {
      positions.push(p.getX(k), p.getY(k), p.getZ(k))
      normals.push(n.getX(k), n.getY(k), n.getZ(k))
      colours.push(...colour)
    }
    box.dispose()
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
  return geometry
}

const dot = (a: Vec3, b: Vec3): number => {
  const la = Math.hypot(a[0], a[1], a[2]) || 1
  const lb = Math.hypot(b[0], b[1], b[2]) || 1
  return (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (la * lb)
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1
  return [v[0] / l, v[1] / l, v[2] / l]
}

const smooth = (low: number, high: number, value: number): number => {
  const t = Math.min(1, Math.max(0, (value - low) / (high - low)))
  return t * t * (3 - 2 * t)
}

/** The green rings of every oasis slot: a fan at the middle, then quads ring to ring. */
function greenGeometry(): THREE.BufferGeometry {
  const index: number[] = []
  for (let slot = 0; slot < MOST_OASES; slot += 1) {
    const base = slot * GREEN_POINTS
    const at = (ring: number, round: number): number =>
      ring === 0 ? base : base + 1 + (ring - 1) * GREEN_ROUND + (round % GREEN_ROUND)
    for (let round = 0; round < GREEN_ROUND; round += 1) {
      index.push(at(0, 0), at(1, round + 1), at(1, round))
      for (let ring = 1; ring < GREEN_RINGS; ring += 1) {
        index.push(at(ring, round), at(ring, round + 1), at(ring + 1, round))
        index.push(at(ring, round + 1), at(ring + 1, round + 1), at(ring + 1, round))
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(MOST_OASES * GREEN_POINTS * 3), 3)
  position.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  // Lit as the ground under it is: facing straight up wherever it lies.
  geometry.setAttribute(
    'normal',
    new THREE.BufferAttribute(new Float32Array(MOST_OASES * GREEN_POINTS * 3), 3),
  )
  geometry.setIndex(index)
  return geometry
}
