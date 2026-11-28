import type { Command, TreeRef } from '@/game/act'
import { buildReason } from '@/game/build'
import type { Clock } from '@/app/clock'
import {
  chunkName,
  chunkOf,
  chunksOf,
  chunksTouched,
  densityIn,
  sampleChunk,
  type ChunkKey,
} from '@/game/carve'
import {
  columnHeight,
  directionToPlanet,
  frameAt,
  METRE,
  toLocal,
  toPlanet,
  unit3,
  type Frame,
  type V3,
} from '@/game/frame'
import { BUILDABLE, PIECE_SPECS, toolPower, type Item } from '@/game/items'
import { CREATURES, propsOf, type Prop } from '@/game/layout'
import { flightDrain, levelOf, strengthOf, ENERGY_REGEN, POWERS } from '@/game/powers'
import { boxDistance } from '@/game/shape'
import { LIMITS, toolsOf, type Site, type World } from '@/game/world'
import type { Planet } from '@/generation/planet'
import type { Surface } from '@/render/scene'
import { CampView } from '@/render/survival/camp-view'
import { SurvivalFeedback, type HeldLook } from '@/render/survival-feedback'
import { setCuts } from '@/render/survival/cut'
import { SEA_RADIUS } from '@/render/water'

import * as THREE from 'three'

import { aim, placePiece, trunkRadius, type Near, type Target } from './aim'
import { LOOK_DOWN, type Pose } from './glide'
import type { Rig } from './rig'
import { createApi, type Answer } from './survival-api'
import { attachSurvivalHud, itemLabel } from './survival-hud'
import { loadWorld, placeKey, saveWorld } from './survival-store'
import { waterColumn } from './survival-water'
import { harvestProgress, hitPercent } from './harvest-progress'
import { createHeldHarvest } from './survival-hold'
import { campChoices, type CampChoice } from './camp-navigation'
import { clearDrop, startDescent, stepDescent, type Descent } from './landing'
import { attachKeys, CLICK_SLOP, createCaptureGate, slotOf } from './survival-input'
import {
  eyeOf,
  facing,
  look,
  restingBody,
  stepBody,
  type Body,
  type Field,
  type Intent,
} from './walk'

/**
 * On foot on the planet on screen: a survivor dropped from the glide onto
 * the drawn ground, with the camp's server deciding everything that changes
 * the world and this browser keeping it.
 *
 * The body moves here, every frame, on the field made of the drawn ground
 * (Terrain.drawnGround, the same triangles the patches draw), the carved
 * chunks (the same samples their meshes are drawn from), the pieces, the
 * trunks and the boulders. Everything else — a swing, a build, a dig, a
 * power, the passing of time — is a request to the server, and the world it
 * answers with is what is drawn and saved.
 */
export interface SurvivalParts {
  readonly canvas: HTMLCanvasElement
  readonly clock: Clock
  readonly rig: Rig
  readonly surface: Surface
  readonly sunInPlanet: () => V3
  readonly turn: () => number
  readonly setTurn: (turn: number) => void
  readonly planet: () => Planet
  /** The dials the planet is drawn at, as a short key; empty at the defaults. */
  readonly dials: () => string
  readonly apiBase: string
  readonly tell: (message: string) => void
  /** Told when the survivor goes on foot or leaves it. */
  readonly onWalking: (walking: boolean) => void
}

export interface Survival {
  /** Cancel a pending, not yet accepted descent before another camera action. */
  readonly cancelDrop: () => void
  readonly camps: () => readonly CampChoice[]
  readonly returnToCamp: (id: number) => void
  /** From a glide: drop to the ground under it and walk. */
  readonly drop: () => void
  /** Into a glide from where the survivor stands. */
  readonly takeOff: () => void
  readonly active: () => boolean
  /** A planet is on screen: show its camp, if it has one, and its felled trees. */
  readonly planetShown: () => void
  /** The ground is about to change (another planet, a dial): off one's feet first. */
  readonly standDown: () => void
}

type Slot = 'hand' | 'build' | 'dig' | 'tk' | 'fire' | 'ice'
const SLOTS: readonly Slot[] = ['hand', 'build', 'dig', 'tk', 'fire', 'ice']
const GROUND_CELL = 0.25
const SIM_EVERY_MS = 1000
const TREE_REACH = 40
/** Metres over the ground a take-off climbs to: the glide's own clearance and a little more. */
const TAKE_OFF_HEIGHT = 42
/** Feet to eye, and the lowest sphere's radius: walk.ts's body. */
const EYE_HEIGHT = 1.62
const FOOT_RADIUS = 0.32
/** Landing in water: the feet this far under its surface, the eye above it. */
const FLOAT_DEPTH = 1.3

export function attachSurvival(parts: SurvivalParts): Survival {
  const { rig, surface, clock } = parts
  let world: World | undefined
  let frame: Frame | undefined
  let body: Body | undefined
  let active = false
  let slot: Slot = 'hand'
  let buildKind = 0
  let buildTurn = 0
  let flyWanted = false
  /** Taking off: rising on one's own to the glide's height before it takes over. */
  let rising = false
  /** Coming down from the glide to the ground under it (landing.ts), until it stands. */
  let landing: Descent | undefined
  /** A drop asked for and not yet answered: for which world, so a late answer is ignored. */
  let dropping: { readonly seed: string; readonly place: string } | undefined
  let lastFrame = clock.now()
  let lastSim = clock.now()
  let flownUnsent = 0
  let groundUnsent = 0
  let target: Target | undefined
  let held: { readonly target: 'piece' | 'drop'; readonly id: number } | undefined
  let pending = 0
  let hudAt = 0
  let edgeToldAt = 0
  let cacheAt = 0
  let treesAt = 0
  let propsAt = 0
  let pad: readonly [number, number] = [0, 0]
  let jumpTap = false
  let trees: { id: string; at: V3; height: number }[] = []
  let props: (Prop & { y: number; shown: boolean })[] = []
  let soil = new THREE.Color(0.4, 0.36, 0.3)
  const chunks = new Map<string, { key: ChunkKey; samples: Float32Array; edits: number }>()
  const ground = new Map<number, number>()
  const view = new CampView()
  const feedback = new SurvivalFeedback()
  feedback.root.visible = false
  void surface.prepare(feedback.root)
  view.root.add(feedback.root)
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const heldHarvest = createHeldHarvest()
  surface.camp.add(view.root)
  view.root.visible = false

  const hud = attachSurvivalHud({
    onSlot: (index) => {
      choose(SLOTS[index] ?? 'hand')
    },
    onBuild: (index: number) => {
      if (!Number.isInteger(index) || index < 0 || index >= BUILDABLE.length) return
      buildKind = index
      slot = 'build'
      held = undefined
      hudNow()
    },
    onCraft: (makes) => {
      send({ kind: 'craft', makes })
    },
    onToggleCraft: () => {
      toggleCraft()
    },
    onEat: () => {
      eat()
    },
    onTakeOff: () => {
      takeOff()
    },
    onWake: () => {
      send({ kind: 'respawn' })
    },
  })

  const api = createApi(
    parts.apiBase,
    () => world,
    (answer) => {
      adopt(answer)
    },
  )
  api.onStatus(() => {
    hudNow()
  })

  const place = (): string => placeKey(parts.planet().seed, parts.dials())
  let shownPlace = ''
  const site = (): Site | undefined => (world === undefined ? undefined : world.sites[world.here])

  // --- The drawn ground, in the camp's frame -------------------------------

  const cellKey = (i: number, j: number): number => (i + 65536) * 131072 + (j + 65536)
  const sampleGround = (i: number, j: number): number | undefined => {
    const k = cellKey(i, j)
    const hit = ground.get(k)
    if (hit !== undefined) return hit
    if (frame === undefined) return undefined
    const y = columnHeight(
      frame,
      i * GROUND_CELL,
      j * GROUND_CELL,
      (d) => surface.groundAt(d)?.radius,
    )
    if (y === undefined || !Number.isFinite(y)) return undefined
    ground.set(k, y)
    return y
  }
  /**
   * The drawn ground's height in a column. Sampled exactly at a quarter-metre
   * grid and blended between: the drawn triangles are a metre across and
   * flat, so the blend is the triangle itself to well under a centimetre.
   */
  const groundY = (x: number, z: number): number | undefined => {
    const gx = x / GROUND_CELL
    const gz = z / GROUND_CELL
    const i = Math.floor(gx)
    const j = Math.floor(gz)
    const fx = gx - i
    const fz = gz - j
    const a = sampleGround(i, j)
    const b = sampleGround(i + 1, j)
    const c = sampleGround(i, j + 1)
    const d = sampleGround(i + 1, j + 1)
    if (a === undefined || b === undefined || c === undefined || d === undefined) return undefined
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz
  }
  const seaY = (x: number, z: number): number | undefined =>
    frame === undefined ? undefined : columnHeight(frame, x, z, () => SEA_RADIUS)

  const field: Field = (p) => {
    const key = chunkOf(p)
    const carved = chunks.get(chunkName(key))
    let f: number
    if (carved !== undefined) f = densityIn(carved.samples, key, p)
    else {
      const g = groundY(p[0], p[2])
      f = g === undefined ? 50 : p[1] - g
    }
    if (parts.planet().molten) {
      // A molten world's sea is crust to stand on, not water to swim.
      const sea = seaY(p[0], p[2])
      if (sea !== undefined) f = Math.min(f, p[1] - sea)
    }
    for (const piece of nearPieces) {
      if (PIECE_SPECS[piece.kind].solid) f = Math.min(f, boxDistance(piece, p))
    }
    for (const tree of nearTrees) {
      if (p[1] < tree.at[1] - 0.5 || p[1] > tree.at[1] + tree.height * 0.5) continue
      f = Math.min(f, Math.hypot(p[0] - tree.at[0], p[2] - tree.at[2]) - trunkRadius(tree.height))
    }
    for (const prop of nearBoulders) {
      const r = prop.size * 0.72
      f = Math.min(
        f,
        Math.hypot(p[0] - prop.x, p[1] - (prop.y + prop.size * 0.35), p[2] - prop.z) - r,
      )
    }
    return f
  }
  /**
   * What a descent comes down onto, under the feet at (x, z): the drawn
   * ground, or water to float in, or a molten world's crust, or the top of
   * something built that the feet are over and above. Undefined until the
   * ground there is drawn.
   */
  const floorUnder = (x: number, z: number, feet: number): number | undefined => {
    if (frame === undefined) return undefined
    const drawn = groundY(x, z)
    if (drawn === undefined) return undefined
    let floor = drawn
    const molten = parts.planet().molten
    const water = waterColumn(frame, x, z, surface.waterAt, molten)
    if (water !== undefined) floor = Math.max(floor, water.level - FLOAT_DEPTH)
    if (molten) {
      const sea = seaY(x, z)
      if (sea !== undefined) floor = Math.max(floor, sea)
    }
    for (const piece of site()?.pieces ?? []) {
      const spec = PIECE_SPECS[piece.kind]
      if (!spec.solid || Math.hypot(piece.at[0] - x, piece.at[2] - z) > 4) continue
      const top = piece.at[1] + spec.size[1]
      if (top > feet + 0.05) continue
      // Over its footprint: inside its box at half its height.
      if (boxDistance(piece, [x, piece.at[1] + spec.size[1] / 2, z]) <= 0)
        floor = Math.max(floor, top)
    }
    return floor
  }

  let nearPieces: Site['pieces'] = []
  let nearTrees: typeof trees = []
  let nearBoulders: typeof props = []
  const removed = (): ReadonlySet<string> => new Set(world?.removed ?? [])

  // --- Keeping the drawing and the field up to date -------------------------

  const rebuildChunks = (): void => {
    const s = site()
    if (s === undefined || frame === undefined) return
    const keys = chunksOf(s.edits)
    const live = new Set<string>()
    for (const key of keys) {
      const name = chunkName(key)
      live.add(name)
      const touching = s.edits.filter((e) =>
        chunksTouched(e).some((k) => k[0] === key[0] && k[1] === key[1] && k[2] === key[2]),
      ).length
      if (chunks.get(name)?.edits === touching) continue
      // Every column of the chunk on the drawn ground first, or wait.
      const state = { ready: true }
      const samples = sampleChunk(
        key,
        (x, z) => {
          const y = groundY(x, z)
          if (y === undefined) state.ready = false
          return y ?? 0
        },
        s.edits,
      )
      if (state.ready) chunks.set(name, { key, samples, edits: touching })
    }
    for (const name of [...chunks.keys()]) if (!live.has(name)) chunks.delete(name)
    const matrix = new THREE.Matrix4()
    const { east: e, up: u, across: a, anchor } = frame
    // Planet to camp metres: the inverse of the camp's own placement.
    matrix
      .set(
        e[0] * METRE,
        u[0] * METRE,
        a[0] * METRE,
        anchor[0],
        e[1] * METRE,
        u[1] * METRE,
        a[1] * METRE,
        anchor[1],
        e[2] * METRE,
        u[2] * METRE,
        a[2] * METRE,
        anchor[2],
        0,
        0,
        0,
        1,
      )
      .invert()
    setCuts(
      matrix,
      [...chunks.values()].map((c) => c.key),
    )
  }

  const refreshProps = (): void => {
    const s = site()
    if (s === undefined || world === undefined) return
    const under = surface.groundAt(s.anchor)
    if (under !== undefined) soil = new THREE.Color(...under.colour)
    props = propsOf(world.seed, s.id, s.anchor).map((prop) => {
      const y = groundY(prop.x, prop.z)
      const sea = seaY(prop.x, prop.z)
      const shown = y !== undefined && (sea === undefined || parts.planet().molten || y > sea + 0.3)
      return { ...prop, y: y ?? 0, shown: shown && !parts.planet().molten }
    })
  }

  const refreshTrees = (): void => {
    if (frame === undefined || body === undefined) return
    const here = unit3(toPlanet(frame, body.at))
    const gone = removed()
    trees = surface
      .treesNear(here, TREE_REACH * METRE)
      .filter((t) => !gone.has(t.id))
      .map((t) => ({ id: t.id, at: toLocal(frame as Frame, t.foot), height: t.height / METRE }))
  }

  const redraw = (): void => {
    const s = site()
    if (world === undefined || s === undefined || frame === undefined) {
      view.root.visible = false
      setCuts(undefined, [])
      return
    }
    view.root.visible = true
    view.place(frame)
    rebuildChunks()
    view.show({
      frame,
      world,
      site: s,
      props,
      chunks: [...chunks.values()],
      soil,
    })
    view.showFires(s)
  }

  // --- The server's answers --------------------------------------------------

  const adopt = (answer: Answer): void => {
    if (answer.world.seed !== parts.planet().seed || shownPlace !== place()) return
    const before = world
    world = answer.world
    if (!saveWorld(world, place()))
      parts.tell('This browser would not keep the camp: storage is full or blocked')
    if (
      world.removed.length !== (before?.removed.length ?? -1) ||
      world.removed.at(-1) !== before?.removed.at(-1)
    )
      surface.fell(world.removed.filter((id) => id.startsWith('t:')))
    const s = site()
    if (
      s !== undefined &&
      (before === undefined || before.here !== world.here || frame === undefined)
    ) {
      frame = frameAt(s.anchor)
      ground.clear()
      chunks.clear()
      refreshProps()
    }
    for (const event of answer.events) tellEvent(event)
    if (body !== undefined && answer.events.some((e) => e === 'respawned' || e === 'slept')) {
      const [x, y, z] = world.player.at
      const floor = groundY(x, z)
      body = {
        ...body,
        at: [x, Math.max(y + 0.2, (floor ?? y) + 0.1), z],
        velocity: [0, 0, 0],
      }
      if (answer.events.includes('slept')) morning()
    }
    hud.dead(world.player.dead && active)
    redraw()
    hudNow()
  }

  const GOAL_WORDS: Readonly<Record<string, string>> = {
    tool: 'A first tool',
    shelter: 'In shelter',
    night: 'A night lived through',
    keen: 'A keener tool',
    hearth: 'Fire and a bed',
    cave: 'Dug into the ground',
    adept: 'A power mastered',
    wander: 'A second camp',
  }
  const tellEvent = (event: string): void => {
    const [kind, a, b] = event.split(':')
    if (kind === undefined) return
    switch (kind) {
      case 'goal':
        parts.tell(`Goal met · ${GOAL_WORDS[a ?? ''] ?? a ?? ''}`)
        return
      case 'gain':
        parts.tell(`+${b ?? ''} ${itemLabel((a ?? 'wood') as Item)}`)
        return
      case 'made':
        parts.tell(`Made · ${itemLabel((a ?? 'axe') as Item)}`)
        return
      case 'felled':
        parts.tell('Timber! Logs on the ground')
        return
      case 'broke':
        parts.tell('The rock breaks into stones')
        return
      case 'died':
        parts.tell('You fell')
        if (document.pointerLockElement === parts.canvas) document.exitPointerLock()
        return
      case 'hurt':
        parts.tell(`Hurt · −${a ?? ''}`)
        return
      case 'burnt-down':
        parts.tell('Something you built burnt down')
        return
      case 'dawn':
        parts.tell('Dawn')
        return
      case 'slept':
        parts.tell('Slept through the night')
        return
      case 'recovered':
        parts.tell('Recovered what you carried')
        return
      case 'new-camp':
        parts.tell('A new camp')
        return
      case 'fire':
        parts.tell('Fire set')
        return
      case 'ice':
        parts.tell('Ice formed')
        return
      case 'tk':
        parts.tell('Set down')
        return
      case 'shove':
        parts.tell('Shoved')
        return
      case 'built':
        parts.tell('Built')
        return
      case 'dig':
        parts.tell('Dug')
        return
      case 'fill':
        parts.tell('Filled')
        return
      case 'hit':
        parts.tell(`Working · ${String(hitPercent(event))}%`)
        return
      default:
        return
    }
  }

  /** After sleeping, the planet turned on to the morning over the camp. */
  const morning = (): void => {
    if (frame === undefined) return
    const up = frame.up
    const start = parts.turn()
    for (let k = 1; k < 700; k += 1) {
      parts.setTurn(start + k * 0.01)
      const sun = parts.sunInPlanet()
      if (up[0] * sun[0] + up[1] * sun[1] + up[2] * sun[2] > 0.12) return
    }
  }

  const send = (command: Command): void => {
    if (world === undefined || body === undefined) return
    if (pending > 2) {
      parts.tell('Waiting for the server…')
      return
    }
    pending += 1
    const impact = target?.hit
    const seed = world.seed
    const physical = [
      'harvest-tree',
      'harvest-prop',
      'attack',
      'dig',
      'fill',
      'build',
      'fire',
      'ice',
      'tk-move',
      'tk-shove',
    ].includes(command.kind)
    if (physical) feedback.attempt()
    const at = (): V3 => body?.at ?? [0, 0, 0]
    void api.act(at, command).then((answer) => {
      pending -= 1
      if (answer === undefined) {
        heldHarvest.stop()
        parts.tell('Server unreachable · try again')
        return
      }
      if (!answer.ok) {
        heldHarvest.stop()
        if (answer.reason !== undefined) parts.tell(answer.reason)
      }
      if (physical && answer.ok && impact !== undefined && world?.seed === seed && active)
        feedback.confirm(impact)
    })
  }

  // --- Time ------------------------------------------------------------------

  const sunHeight = (): number => {
    if (frame === undefined || body === undefined) return 1
    const p = unit3(toPlanet(frame, body.at))
    const sun = parts.sunInPlanet()
    return p[0] * sun[0] + p[1] * sun[1] + p[2] * sun[2]
  }

  const simulate = (): void => {
    const now = clock.now()
    if (world === undefined || api.busy() || now - lastSim < SIM_EVERY_MS) return
    if (document.hidden) {
      lastSim = now
      return
    }
    void api.simulate(() => {
      const t = clock.now()
      const seconds = Math.min(12, (t - lastSim) / 1000)
      lastSim = t
      const flying = Math.min(seconds, flownUnsent)
      flownUnsent = 0
      groundUnsent = 0
      const s = site()
      const fireTrees: TreeRef[] =
        s === undefined || s.fires.length === 0
          ? []
          : trees
              .filter((tree) =>
                s.fires.some(
                  (f) => Math.hypot(f.at[0] - tree.at[0], f.at[2] - tree.at[2]) < f.radius + 6,
                ),
              )
              .slice(0, 48)
              .map((tree) => ({
                id: tree.id,
                at: tree.at,
                size: Math.min(3, Math.max(0.1, tree.height / 15)),
              }))
      return {
        seconds,
        at: body?.at ?? [0, 0, 0],
        flying,
        sun: Math.max(-1, Math.min(1, sunHeight())),
        rain: Math.max(0, Math.min(1, surface.rain())),
        trees: fireTrees,
      }
    })
  }

  /** Energy as it will be once the server hears of the flying since its last answer. */
  const energyNow = (): number => {
    if (world === undefined) return 0
    const level = levelOf(world.powers.flight)
    return Math.max(
      0,
      Math.min(
        100,
        world.player.energy - flownUnsent * flightDrain(level) + groundUnsent * ENERGY_REGEN,
      ),
    )
  }

  // --- The body, every frame ---------------------------------------------------

  const intent = (): Intent => {
    const keys = keyboard.held()
    const k = (code: string): number => (keys.has(code) ? 1 : 0)
    const forward = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown') + pad[1]
    const strafe = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft') + pad[0]
    const jump = keys.has('Space') || jumpTap
    jumpTap = false
    const canFly = flyWanted && energyNow() > 0.5 && world?.player.dead !== true
    if (flyWanted && !canFly) flyWanted = false
    return {
      forward: Math.max(-1, Math.min(1, forward)),
      strafe: Math.max(-1, Math.min(1, strafe)),
      jump,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
      rise: (keys.has('Space') ? 1 : 0) - (keys.has('KeyC') || keys.has('ControlLeft') ? 1 : 0),
      fly: canFly,
    }
  }

  const near = (): Near => {
    const s = site()
    const at = body?.at ?? [0, 0, 0]
    const close = (p: V3, r: number): boolean => Math.hypot(p[0] - at[0], p[2] - at[2]) < r
    return {
      trees: nearTrees,
      props: props
        .filter(
          (p) => p.shown && close([p.x, p.y, p.z], 16) && !(world?.removed.includes(p.id) ?? false),
        )
        .map((p) => ({
          id: p.id,
          kind: p.kind,
          at: [p.x, p.y + (p.kind === 'pebble' ? 0.08 : p.size * 0.4), p.z] as V3,
          radius: p.kind === 'pebble' ? 0.25 : p.size * (p.kind === 'bush' ? 0.7 : 0.75),
        })),
      pieces: (s?.pieces ?? []).filter((p) => close(p.at, 30)),
      drops: (s?.drops ?? []).filter((d) => close(d.at, 30)),
      bags: (world?.bags ?? []).filter((b) => b.site === s?.id && close(b.at, 30)),
      creatures: (s?.creatures ?? [])
        .filter((c) => c.mood !== 'dead' && close(c.at, 40))
        .map((c) => {
          const y = groundY(c.at[0], c.at[2]) ?? c.at[1]
          return {
            id: c.id,
            at: [c.at[0], y + CREATURES[c.kind].radius + 0.2, c.at[2]] as V3,
            radius: CREATURES[c.kind].radius,
          }
        }),
    }
  }

  const reachFor = (): number => {
    if (world === undefined) return 3.5
    switch (slot) {
      case 'tk':
        return strengthOf('tk', levelOf(world.powers.tk)).reach
      case 'fire':
        return strengthOf('fire', levelOf(world.powers.fire)).reach
      case 'ice':
        return strengthOf('ice', levelOf(world.powers.ice)).reach
      case 'build':
        return 8
      case 'hand':
      case 'dig':
        return 4.5
    }
  }

  const pose = (): Pose => {
    const now = clock.now()
    const seconds = Math.min(0.1, Math.max(0, (now - lastFrame) / 1000))
    lastFrame = now
    if (frame === undefined || body === undefined)
      return { eye: [0, 0, 2], look: [0, 0, 0], up: [0, 1, 0], rush: 0 }
    // The drawn ground sharpens as finer patches arrive: re-read it now and then.
    if (now - cacheAt > 1500) {
      cacheAt = now
      ground.clear()
    }
    if (now - treesAt > 600) {
      treesAt = now
      refreshTrees()
    }
    if (now - propsAt > 3000) {
      propsAt = now
      refreshProps()
      redraw()
    }
    const s = site()
    nearPieces = (s?.pieces ?? []).filter(
      (p) => Math.hypot(p.at[0] - (body?.at[0] ?? 0), p.at[2] - (body?.at[2] ?? 0)) < 9,
    )
    nearTrees = trees.filter(
      (t) => Math.hypot(t.at[0] - (body?.at[0] ?? 0), t.at[2] - (body?.at[2] ?? 0)) < 18,
    )
    nearBoulders = props.filter(
      (p) =>
        p.kind === 'boulder' &&
        p.shown &&
        !removed().has(p.id) &&
        Math.hypot(p.x - (body?.at[0] ?? 0), p.z - (body?.at[2] ?? 0)) < 6,
    )
    const dead = world?.player.dead === true
    const want = rising
      ? { forward: 0, strafe: 0, jump: false, sprint: false, rise: 1, fly: true }
      : dead
        ? { forward: 0, strafe: 0, jump: false, sprint: false, rise: 0, fly: false }
        : intent()
    const underfoot = groundY(body.at[0], body.at[2])
    if (landing !== undefined && !rising) {
      // Straight down, braking onto the floor: no walking or flying until it stands.
      const floor = floorUnder(body.at[0], body.at[2], body.at[1])
      const step = stepDescent(
        landing,
        floor === undefined ? undefined : body.at[1] - floor,
        seconds,
      )
      if (step.lost) {
        // Nothing drawn below to stand on: back into the glide from here.
        landing = undefined
        parts.tell('No ground drawn below yet · flying on')
        handOver()
      } else {
        // Never into anything the floor did not count: a tree, a ledge, a cut.
        const down = clearDrop(field, body.at, step.drop, FOOT_RADIUS)
        body = {
          ...body,
          at: [body.at[0], body.at[1] - down, body.at[2]],
          velocity: [0, -step.descent.speed, 0],
        }
        landing = step.descent
        if (step.landed || down < step.drop - 1e-6) {
          landing = undefined
          body = { ...body, velocity: [0, 0, 0] }
        }
      }
    } else if (underfoot !== undefined || want.fly) {
      // The water drawn over this column: a river or lake as well as the sea.
      const water = waterColumn(
        frame,
        body.at[0],
        body.at[2],
        surface.waterAt,
        parts.planet().molten,
      )
      body = stepBody(
        body,
        want,
        seconds,
        field,
        { flySpeed: strengthOf('flight', levelOf(world?.powers.flight ?? 0)).speed },
        water === undefined ? undefined : { level: water.level },
      )
      // The camp's edge: the ground beyond is the glide's, not the survivor's.
      const r = Math.hypot(body.at[0], body.at[2])
      if (r > LIMITS.campRadius) {
        const k = LIMITS.campRadius / r
        body = { ...body, at: [body.at[0] * k, body.at[1], body.at[2] * k] }
        if (now - edgeToldAt > 5000) {
          edgeToldAt = now
          parts.tell('The edge of the camp · take off (T) to drop elsewhere')
        }
      }
    }
    // The climb to the glide is the glide's, and costs no energy.
    if (body.flying && !rising) flownUnsent += seconds
    else groundUnsent += seconds
    if (rising) {
      const below = groundY(body.at[0], body.at[2]) ?? body.at[1]
      if (body.at[1] - below > TAKE_OFF_HEIGHT) {
        rising = false
        handOver()
      }
    }
    const eye = eyeOf(body)
    const dir = facing(body)
    target = aim(eye, dir, reachFor(), near(), field)
    if (
      heldHarvest.next(
        now,
        harvestKey(),
        !dead && !hud.craftOpen() && !document.hidden && gate.mode() === 'captured',
        pending > 0,
      )
    )
      primary()
    ghost()
    const tools = world === undefined ? new Set<Item>() : toolsOf(world)
    const heldLook: HeldLook =
      slot === 'hand'
        ? target?.kind === 'prop' &&
          target.prop === 'boulder' &&
          (tools.has('pick') || tools.has('sharp-pick'))
          ? 'pick'
          : tools.has('axe') || tools.has('sharp-axe')
            ? 'axe'
            : 'hand'
        : slot
    feedback.root.visible = !dead && !hud.craftOpen()
    feedback.update(
      eye,
      dir,
      heldLook,
      target?.hit,
      seconds,
      now / 1000,
      Math.hypot(body.velocity[0], body.velocity[2]),
      reducedMotion.matches,
    )
    view.animate(seconds, now / 1000, groundY, reducedMotion.matches)
    simulate()
    if (now - hudAt > 120) {
      hudAt = now
      hudNow()
    }
    const eyePlanet = toPlanet(frame, eye)
    const lookDir = directionToPlanet(frame, dir)
    return {
      eye: eyePlanet,
      look: [
        eyePlanet[0] + lookDir[0] * METRE,
        eyePlanet[1] + lookDir[1] * METRE,
        eyePlanet[2] + lookDir[2] * METRE,
      ],
      up: frame.up,
      rush: 0,
    }
  }

  /** Where the next piece, slab or carried thing would go, shown as a pale box. */
  const placement = ():
    { kind: (typeof BUILDABLE)[number] | 'ice'; at: V3; yaw: number } | undefined => {
    if (body === undefined || world === undefined) return undefined
    const s = site()
    const eye = eyeOf(body)
    const dir = facing(body)
    const point: V3 =
      target !== undefined
        ? target.hit
        : [eye[0] + dir[0] * 5, eye[1] + dir[1] * 5, eye[2] + dir[2] * 5]
    const ground = (x: number, z: number): number => groundY(x, z) ?? point[1]
    if (slot === 'build') {
      if (target === undefined || groundY(point[0], point[2]) === undefined) return undefined
      const kind = BUILDABLE[buildKind % BUILDABLE.length] ?? 'floor'
      const placed = placePiece(
        kind,
        point,
        body.yaw + buildTurn,
        s?.pieces ?? [],
        ground,
        buildTurn,
      )
      return { kind, ...placed }
    }
    if (slot === 'ice') {
      // Where the crosshair rests, its top there; in the air if it rests on nothing.
      return {
        kind: 'ice',
        at: [point[0], point[1] - PIECE_SPECS.ice.size[1] + 0.02, point[2]],
        yaw:
          Math.round(Math.atan2(Math.sin(body.yaw), Math.cos(body.yaw)) / (Math.PI / 2)) *
          (Math.PI / 2),
      }
    }
    return undefined
  }

  const ghost = (): void => {
    feedback.build()
    if (slot === 'tk' && held !== undefined && body !== undefined) {
      const s = site()
      const piece = held.target === 'piece' ? s?.pieces.find((p) => p.id === held?.id) : undefined
      const spot = tkSpot()
      view.showGhost(piece?.kind ?? 'campfire', spot, piece?.yaw ?? 0)
      return
    }
    const place = placement()
    if (slot === 'build' && place !== undefined && world !== undefined && body !== undefined) {
      const reason = buildReason(world, body.at, {
        piece: place.kind,
        at: place.at,
        yaw: place.yaw,
      })
      feedback.build(place.kind, place.at, place.yaw, reason === undefined)
      view.showGhost(undefined)
    } else {
      feedback.build()
      view.showGhost(place?.kind, place?.at, place?.yaw)
    }
  }

  const tkSpot = (): V3 | undefined => {
    if (body === undefined) return undefined
    const eye = eyeOf(body)
    const dir = facing(body)
    if (target !== undefined && target.kind !== 'piece') return target.hit
    const p: V3 = [eye[0] + dir[0] * 5, eye[1] + dir[1] * 5, eye[2] + dir[2] * 5]
    return [p[0], groundY(p[0], p[2]) ?? p[1], p[2]]
  }

  // --- What a click does ---------------------------------------------------------

  const harvestKey = (): string | undefined => {
    if (slot !== 'hand' || world === undefined) return undefined
    if (target?.kind === 'tree') return target.id
    const tools = toolsOf(world)
    return target?.kind === 'prop' &&
      target.prop === 'boulder' &&
      (tools.has('pick') || tools.has('sharp-pick'))
      ? target.id
      : undefined
  }

  const workProgress = (id: string, needed: number): string => {
    const work = site()?.damage.find(([key]) => key === id)?.[1] ?? 0
    const tools = world === undefined ? new Set<Item>() : toolsOf(world)
    return harvestProgress(work, needed, toolPower(tools, id.startsWith('t:') ? 'tree' : 'rock'))
  }

  const describe = (): string => {
    if (world === undefined) return ''
    if (world.player.dead) return ''
    const tools = toolsOf(world)
    if (slot === 'build') {
      const kind = BUILDABLE[buildKind % BUILDABLE.length] ?? 'floor'
      const cost = Object.entries(PIECE_SPECS[kind].cost)
        .map(([item, n]) => `${String(n)} ${itemLabel(item as Item)}`)
        .join(', ')
      const plan = placement()
      const reason =
        plan === undefined || body === undefined
          ? 'Aim at a building site'
          : buildReason(world, body.at, { piece: kind, at: plan.at, yaw: plan.yaw })
      const missing = Object.entries(PIECE_SPECS[kind].cost)
        .filter(([item, n]) => (world?.inventory[item as Item] ?? 0) < n)
        .map(
          ([item, n]) =>
            `${String(n - (world?.inventory[item as Item] ?? 0))} ${itemLabel(item as Item)}`,
        )
        .join(', ')
      return `${PIECE_SPECS[kind].label} · ${reason === 'Not enough' ? `Need ${missing}` : (reason ?? `Click to place · ${cost}`)} · R rotate · 2 / scroll choose`
    }
    if (slot === 'dig')
      return target?.kind === 'ground'
        ? 'Click to dig · right-click to fill (1 stone)'
        : 'Aim at the ground to dig'
    if (slot === 'tk')
      return held !== undefined
        ? 'Click to set it down · right-click to let go'
        : 'Click a thing to lift it, a creature to shove it'
    if (slot === 'fire') return 'Click to set a fire — it spreads, and burns what you built'
    if (slot === 'ice') return 'Click to make an ice slab where you aim, to stand on'
    if (target === undefined) return ''
    switch (target.kind) {
      case 'tree':
        return `Tree · ${workProgress(target.id, 4 * Math.min(3, Math.max(0.1, target.size)))} · click to fell${tools.has('sharp-axe') ? ' (keen axe)' : tools.has('axe') ? ' (axe)' : ' (by hand: slow)'}`
      case 'prop': {
        const id = target.id
        return target.prop === 'bush'
          ? 'Bush · click to pick fibre and berries'
          : target.prop === 'pebble'
            ? 'Stone · click to take'
            : tools.has('pick') || tools.has('sharp-pick')
              ? `Boulder · ${workProgress(id, 5 * (props.find((p) => p.id === id)?.size ?? 1))} · click to break`
              : 'Boulder · needs a pick'
      }
      case 'drop':
        return 'Click or E to pick up'
      case 'bag':
        return 'What you carried · click or E to recover'
      case 'creature':
        return 'Click to strike'
      case 'piece':
        return target.piece === 'bed'
          ? 'Bed · click to sleep (at night, sheltered)'
          : target.piece === 'campfire'
            ? 'Campfire · click to cook raw meat'
            : PIECE_SPECS[target.piece].label
      case 'ground':
        return ''
    }
  }

  const primary = (): void => {
    if (world === undefined || body === undefined || world.player.dead) return
    const t = target
    switch (slot) {
      case 'hand':
        if (t === undefined) return
        use(t)
        return
      case 'build': {
        const place = placement()
        if (place === undefined || place.kind === 'ice') return
        const reason = buildReason(world, body.at, {
          piece: place.kind,
          at: place.at,
          yaw: place.yaw,
        })
        if (reason !== undefined) {
          parts.tell(reason === 'Not enough' ? 'Gather the materials shown in Build' : reason)
          return
        }
        send({ kind: 'build', piece: place.kind, at: place.at, yaw: place.yaw })
        return
      }
      case 'dig':
        if (t?.kind !== 'ground') return
        send({
          kind: 'dig',
          at: [
            t.hit[0] - t.normal[0] * 0.35,
            t.hit[1] - t.normal[1] * 0.35,
            t.hit[2] - t.normal[2] * 0.35,
          ],
        })
        return
      case 'tk':
        if (held !== undefined) {
          const spot = tkSpot()
          const piece =
            held.target === 'piece' ? site()?.pieces.find((p) => p.id === held?.id) : undefined
          if (spot !== undefined)
            send({
              kind: 'tk-move',
              target: held.target,
              id: held.id,
              to: spot,
              yaw: piece?.yaw ?? 0,
            })
          held = undefined
          return
        }
        if (t?.kind === 'piece') held = { target: 'piece', id: t.id }
        else if (t?.kind === 'drop') held = { target: 'drop', id: t.id }
        else if (t?.kind === 'creature') {
          const d = facing(body)
          send({ kind: 'tk-shove', id: t.id, push: [d[0], d[2]] })
        }
        return
      case 'fire': {
        const at = t?.hit ?? tkSpot()
        if (at === undefined) return
        const burning = trees
          .filter((tree) => Math.hypot(tree.at[0] - at[0], tree.at[2] - at[2]) < 6)
          .slice(0, 24)
          .map((tree) => ({
            id: tree.id,
            at: tree.at,
            size: Math.min(3, Math.max(0.1, tree.height / 15)),
          }))
        send({ kind: 'fire', at, trees: burning })
        return
      }
      case 'ice': {
        const place = placement()
        if (place !== undefined) send({ kind: 'ice', at: place.at, yaw: place.yaw })
        return
      }
    }
  }

  const use = (t: Target): void => {
    switch (t.kind) {
      case 'tree':
        send({
          kind: 'harvest-tree',
          tree: { id: t.id, at: t.at, size: Math.min(3, Math.max(0.1, t.size)) },
        })
        return
      case 'prop': {
        const prop = props.find((p) => p.id === t.id)
        send({ kind: 'harvest-prop', id: t.id, y: prop?.y ?? t.hit[1] })
        return
      }
      case 'drop':
        send({ kind: 'pickup', id: t.id })
        return
      case 'bag':
        send({ kind: 'recover', id: t.id })
        return
      case 'creature':
        send({ kind: 'attack', id: t.id })
        return
      case 'piece':
        if (t.piece === 'bed') send({ kind: 'sleep', sun: Math.max(-1, Math.min(1, sunHeight())) })
        else if (t.piece === 'campfire') send({ kind: 'cook' })
        return
      case 'ground':
        return
    }
  }

  const secondary = (): void => {
    if (world === undefined || world.player.dead) return
    const t = target
    if (slot === 'build' && t?.kind === 'piece') send({ kind: 'dismantle', id: t.id })
    else if (slot === 'dig' && t?.kind === 'ground')
      send({
        kind: 'fill',
        at: [
          t.hit[0] + t.normal[0] * 0.45,
          t.hit[1] + t.normal[1] * 0.45,
          t.hit[2] + t.normal[2] * 0.45,
        ],
      })
    else if (slot === 'tk') held = undefined
    else if (slot === 'build') buildTurn += Math.PI / 2
  }

  const eat = (): void => {
    if (world === undefined) return
    const food = (['cooked', 'berry', 'meat'] as const).find(
      (item) => (world?.inventory[item] ?? 0) > 0,
    )
    if (food === undefined) {
      parts.tell('Nothing to eat · bushes have berries')
      return
    }
    send({ kind: 'eat', item: food })
  }

  const choose = (next: Slot): void => {
    heldHarvest.stop()
    if (slot === 'build' && next === 'build') buildKind += 1
    slot = next
    held = undefined
    hudNow()
  }

  const toggleCraft = (): void => {
    heldHarvest.stop()
    const open = !hud.craftOpen()
    hud.craft(world, open)
    // Either way, nothing pressed before or inside the panel stays held;
    // and while it is open the mouse is the panel's, even a capture that
    // was granted late (createCaptureGate).
    keyboard.clear()
    down = undefined
    if (open) gate.revoke()
    hudNow()
  }

  const toggleFly = (): void => {
    if (flyWanted) {
      flyWanted = false
      return
    }
    if (energyNow() > 3) flyWanted = true
    else parts.tell('Not enough energy to fly')
  }

  // --- The screen ---------------------------------------------------------------

  const hudNow = (): void => {
    if (!active || world === undefined) return
    hud.vitals(world, energyNow())
    const tools = toolsOf(world)
    const lv = (power: (typeof POWERS)[number]): string =>
      `Lv ${String(levelOf(world?.powers[power] ?? 0))}`
    hud.slots(
      SLOTS.map((s) => ({
        on: s === slot,
        label:
          s === 'hand'
            ? tools.has('sharp-axe') || tools.has('axe')
              ? 'Hands + tools'
              : 'Hands'
            : s === 'build'
              ? `Build: ${PIECE_SPECS[BUILDABLE[buildKind % BUILDABLE.length] ?? 'floor'].label}`
              : s === 'dig'
                ? tools.has('shovel')
                  ? 'Dig (shovel)'
                  : 'Dig'
                : s === 'tk'
                  ? `Telekinesis ${lv('tk')}`
                  : s === 'fire'
                    ? `Fire ${lv('fire')}`
                    : `Ice ${lv('ice')}`,
      })),
    )
    hud.pack(world)
    hud.build?.(world, buildKind % BUILDABLE.length, slot === 'build')
    hud.goals(world)
    const sun = sunHeight()
    const detail = [
      sun < -0.05 ? 'night' : 'day',
      world.player.sheltered ? 'in shelter' : '',
      flyWanted ? `flying ${lv('flight')}` : '',
      `night ${String(world.nights)}`,
    ]
      .filter((x) => x !== '')
      .join(' · ')
    hud.server(api.status(), detail)
    hud.prompt(describe())
    hud.mouse(coarse() ? 'touch' : gate.mode())
  }

  // --- Coming and going -------------------------------------------------------------

  const cancelDrop = (): void => {
    if (dropping === undefined) return
    dropping = undefined
    api.reset()
    rig.hold(undefined)
  }

  const drop = (): void => {
    if (active || dropping !== undefined) return
    // A restored postcard can expose Walk before asynchronous scene warming
    // finishes. Entering then let planetShown clear the body underneath the
    // walking rig, leaving a survival HUD over its fallback orbit camera.
    if (shownPlace !== place() || surface.seed() !== parts.planet().seed) {
      parts.tell('The world is still forming · walk when the terrain is ready')
      return
    }
    if (rig.view().blend < 1) {
      parts.tell('Approaching the surface · land when the glide settles')
      return
    }
    const at = rig.viewpoint()
    const eye = rig.glideEye()
    if (at === undefined || eye === undefined) {
      parts.tell('Fly low over the ground first')
      return
    }
    const planet = parts.planet()
    if (world === undefined || world.seed !== planet.seed) {
      const kept = loadWorld(planet.seed, place())
      if (kept.kind === 'unreadable') {
        parts.tell("This world's saved camp cannot be read · it is left untouched")
        return
      }
      world = kept.kind === 'world' ? kept.world : undefined
    }
    const asked = { seed: planet.seed, place: place() }
    dropping = asked
    rig.hold('landing')
    parts.tell('Landing · checking the ground below')
    // Still this drop, for this world on screen: a reset, a new world or a
    // second answer all make it stale.
    const current = (): boolean =>
      dropping === asked &&
      !active &&
      shownPlace === asked.place &&
      place() === asked.place &&
      parts.planet().seed === asked.seed
    const begin = (): void => {
      void api
        .act(() => [0, 0, 0], { kind: 'arrive', anchor: at.position })
        .then((answer) => {
          if (!current()) return
          dropping = undefined
          if (answer === undefined) {
            rig.hold(undefined)
            parts.tell('Server unreachable · cannot make camp yet')
            return
          }
          if (!answer.ok) {
            rig.hold(undefined)
            parts.tell(answer.reason ?? 'Cannot camp here')
            return
          }
          const s = site()
          if (s === undefined) {
            rig.hold(undefined)
            return
          }
          // The glide's eye as it is now, not when Walk was pressed: the
          // view does not jump back along the flight while the camp answered.
          const spot = rig.viewpoint()
          const glideEye = rig.glideEye()
          if (spot === undefined || glideEye === undefined) {
            rig.hold(undefined)
            parts.tell('The glide ended · walk again from low flight')
            return
          }
          frame = frameAt(s.anchor)
          ground.clear()
          chunks.clear()
          const from = toLocal(frame, [
            spot.position[0] * glideEye,
            spot.position[1] * glideEye,
            spot.position[2] * glideEye,
          ])
          const heading: V3 = [
            spot.heading[0] * frame.east[0] +
              spot.heading[1] * frame.east[1] +
              spot.heading[2] * frame.east[2],
            0,
            spot.heading[0] * frame.across[0] +
              spot.heading[1] * frame.across[1] +
              spot.heading[2] * frame.across[2],
          ]
          // The eye exactly where the glide's was, looking the same way; it
          // then comes down under control (landing.ts), not in a fall.
          const feet: V3 = [from[0], from[1] - EYE_HEIGHT, from[2]]
          body = look(
            { ...restingBody(feet), yaw: Math.atan2(heading[0], heading[2]) },
            0,
            spot.tilt - LOOK_DOWN,
          )
          const floor = floorUnder(feet[0], feet[2], feet[1])
          landing = startDescent(floor === undefined ? TAKE_OFF_HEIGHT : feet[1] - floor)
          flyWanted = false
          active = true
          lastFrame = clock.now()
          lastSim = clock.now()
          refreshProps()
          refreshTrees()
          redraw()
          rig.walk(pose)
          hud.show(true)
          parts.onWalking(true)
          hudNow()
          if (!coarse()) capture()
        })
    }
    if (world === undefined) {
      void api.fresh(planet.seed).then((answer) => {
        if (!current()) return
        if (answer === undefined) {
          dropping = undefined
          rig.hold(undefined)
          parts.tell('Server unreachable · cannot make camp yet')
        } else begin()
      })
    } else begin()
  }

  const takeOff = (): void => {
    if (!active || frame === undefined || body === undefined) return
    // Up again from wherever the descent had reached.
    landing = undefined
    rising = true
    held = undefined
    view.showGhost(undefined)
  }

  /** Into the glide, from the eye where it has risen to. */
  const handOver = (): void => {
    if (!active || frame === undefined || body === undefined) return
    const eye = toPlanet(frame, eyeOf(body))
    const length = Math.hypot(eye[0], eye[1], eye[2])
    const dir = facing(body)
    rig.takeOff({
      position: unit3(eye),
      heading: directionToPlanet(frame, [dir[0], 0, dir[2]]),
      eye: length,
    })
    stand()
  }

  /** Off the survivor's screen, whatever the camera does next. */
  const stand = (): void => {
    landing = undefined
    heldHarvest.stop()
    feedback.root.visible = false
    feedback.build()
    rising = false
    active = false
    held = undefined
    keyboard.clear()
    gate.revoke()
    down = undefined
    view.showGhost(undefined)
    hud.show(false)
    hud.craft(world, false)
    hud.dead(false)
    parts.onWalking(false)
    if (document.pointerLockElement === parts.canvas) document.exitPointerLock()
  }

  const planetShown = (): void => {
    const planet = parts.planet()
    if (world?.seed === planet.seed && shownPlace === place()) {
      redraw()
      return
    }
    shownPlace = place()
    // Anything still on its way was about the ground before.
    api.reset()
    dropping = undefined
    landing = undefined
    active = false
    body = undefined
    frame = undefined
    chunks.clear()
    ground.clear()
    const kept = loadWorld(planet.seed, place())
    world = kept.kind === 'world' ? kept.world : undefined
    const s = site()
    if (world !== undefined && s !== undefined) {
      frame = frameAt(s.anchor)
      surface.fell(world.removed.filter((id) => id.startsWith('t:')))
      refreshProps()
    }
    redraw()
  }

  // --- Input ----------------------------------------------------------------------

  const onKey = (name: string): void => {
    const chosen = slotOf(name)
    if (chosen !== undefined) choose(SLOTS[chosen] ?? 'hand')
    else if (name === 'KeyF') toggleFly()
    else if (name === 'KeyR') {
      buildTurn += Math.PI / 2
    } else if (name === 'KeyE') {
      if (target !== undefined) use(target)
    } else if (name === 'KeyQ') eat()
    else if (name === 'KeyG') send({ kind: 'cook' })
    else if (name === 'Tab') toggleCraft()
    else if (name === 'KeyT') takeOff()
    else if (name === 'Escape' && hud.craftOpen()) toggleCraft()
    hudNow()
  }
  const keyboard = attachKeys(
    window,
    () => active,
    onKey,
    () => hud.craftOpen(),
  )
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return
    heldHarvest.stop()
    keyboard.clear()
    down = undefined
    gate.revoke()
  })

  /**
   * The mouse: `captured` looks by moving and acts by clicking; `free` asks
   * for it on the next click on the view (that click only asks); `refused`
   * — the browser would not give it, or has none to give — looks by
   * dragging and acts by a click that does not drag.
   */
  let down: { x: number; y: number; button: number; dragged: boolean } | undefined
  window.addEventListener('blur', () => {
    heldHarvest.stop()
    down = undefined
  })
  const coarse = (): boolean => window.matchMedia('(pointer: coarse)').matches
  const press = (button: number): void => {
    if (button === 0) primary()
    else if (button === 2) secondary()
  }
  const gate = createCaptureGate({
    element: parts.canvas,
    document,
    // The mouse is the survivor's only on foot, with no panel open, on a page in view.
    permitted: () => active && !hud.craftOpen() && !document.hidden,
    onRefused: () => {
      if (active) parts.tell('The browser kept the mouse · drag to look, click to act')
    },
    onMode: () => {
      hudNow()
    },
  })
  const capture = (): void => {
    gate.ask()
  }
  document.addEventListener('pointerlockchange', gate.changed)
  document.addEventListener('pointerlockerror', gate.failed)
  parts.canvas.addEventListener('mousedown', (event) => {
    if (!active || coarse()) return
    if (hud.craftOpen()) {
      // A click on the view puts the panel away; it is not a swing.
      toggleCraft()
      return
    }
    if (gate.mode() === 'captured' && document.pointerLockElement === parts.canvas) {
      press(event.button)
      const key = harvestKey()
      if (event.button === 0 && key !== undefined) heldHarvest.start(clock.now(), key)
      return
    }
    if (gate.mode() === 'refused') {
      down = { x: event.clientX, y: event.clientY, button: event.button, dragged: false }
      return
    }
    capture()
  })
  window.addEventListener('mouseup', (event) => {
    heldHarvest.stop()
    const was = down
    down = undefined
    if (
      !active ||
      hud.craftOpen() ||
      was === undefined ||
      was.dragged ||
      event.button !== was.button
    )
      return
    press(was.button)
  })
  parts.canvas.addEventListener('contextmenu', (event) => {
    if (active) event.preventDefault()
  })
  document.addEventListener('mousemove', (event) => {
    if (!active || body === undefined || hud.craftOpen()) return
    if (gate.mode() === 'captured' && document.pointerLockElement === parts.canvas) {
      body = look(body, -event.movementX * 0.0024, -event.movementY * 0.0024)
      return
    }
    if (gate.mode() !== 'refused' || down === undefined) return
    if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > CLICK_SLOP) down.dragged = true
    if (down.dragged) body = look(body, -event.movementX * 0.004, -event.movementY * 0.004)
  })
  parts.canvas.addEventListener(
    'wheel',
    (event) => {
      if (!active || slot !== 'build' || hud.craftOpen()) return
      buildKind += event.deltaY > 0 ? 1 : BUILDABLE.length - 1
      hudNow()
    },
    { passive: true },
  )
  // Touch: a pad to walk, a drag anywhere else to look, buttons to act.
  const padEl = document.getElementById('sv-pad')
  const knob = padEl?.querySelector('span')
  padEl?.addEventListener('pointermove', (event) => {
    if (event.buttons === 0) return
    const box = padEl.getBoundingClientRect()
    const x = ((event.clientX - box.left) / box.width) * 2 - 1
    const y = ((event.clientY - box.top) / box.height) * 2 - 1
    pad = [Math.max(-1, Math.min(1, x)), Math.max(-1, Math.min(1, -y))]
    if (knob instanceof HTMLElement)
      knob.style.transform = `translate(${String(pad[0] * 36)}px, ${String(-pad[1] * 36)}px)`
  })
  const padRelease = (): void => {
    pad = [0, 0]
    if (knob instanceof HTMLElement) knob.style.transform = ''
  }
  padEl?.addEventListener('pointerup', padRelease)
  padEl?.addEventListener('pointercancel', padRelease)
  let lookFrom: { x: number; y: number } | undefined
  parts.canvas.addEventListener('pointerdown', (event) => {
    if (active && event.pointerType === 'touch') lookFrom = { x: event.clientX, y: event.clientY }
  })
  parts.canvas.addEventListener('pointermove', (event) => {
    if (!active || event.pointerType !== 'touch' || lookFrom === undefined || body === undefined)
      return
    body = look(body, -(event.clientX - lookFrom.x) * 0.006, -(event.clientY - lookFrom.y) * 0.006)
    lookFrom = { x: event.clientX, y: event.clientY }
  })
  parts.canvas.addEventListener('pointerup', () => {
    lookFrom = undefined
  })
  document.getElementById('sv-t-use')?.addEventListener('click', primary)
  document.getElementById('sv-t-jump')?.addEventListener('click', () => {
    jumpTap = true
  })
  document.getElementById('sv-t-fly')?.addEventListener('click', toggleFly)

  window.setInterval(() => {
    if (active || !view.root.visible || document.hidden) return
    ground.clear()
    refreshProps()
    redraw()
  }, 4000)

  return {
    cancelDrop,
    camps: () =>
      world === undefined || shownPlace !== place() || world.seed !== parts.planet().seed
        ? []
        : campChoices(world),
    returnToCamp: (id) => {
      if (active || world === undefined || shownPlace !== place()) return
      cancelDrop()
      const saved = world.sites.find((s) => s.id === id)
      if (saved === undefined) {
        parts.tell('That saved camp is unavailable')
        return
      }
      const savedFrame = frameAt(saved.anchor)
      rig.place({
        kind: 'glide',
        position: saved.anchor,
        heading: savedFrame.east,
        altitude: 0.003,
        tilt: -0.12,
      })
      rig.hold('still')
      drop()
    },
    drop,
    takeOff,
    active: () => active,
    planetShown,
    standDown: () => {
      cancelDrop()
      // Stop old-world work immediately, including a dial-only change on
      // the same seed. Its reply must never be saved under the new dial key.
      api.reset()
      dropping = undefined
      heldHarvest.stop()
      if (!active) return
      // The ground is going: straight into the glide, no climb.
      if (rig.walking()) handOver()
      else stand()
    },
  }
}
