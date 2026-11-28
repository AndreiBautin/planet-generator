import type { Vec3 } from '@/generation/cube'
import { fixedClock, systemClock } from '@/app/clock'
import { readConfig } from '@/app/config'
import { linkFor, parseLink, type Shot } from '@/app/link'
import { KINDS } from '@/generation/kinds'
import { adoptHydrology } from '@/generation/hydrology'
import { createPlanet, DEFAULT_DIALS, type Dials, type Planet } from '@/generation/planet'
import { newSeed, type Seed } from '@/generation/seed'
import { createBuilder } from '@/render/builder'
import { canopyRadiusAt, floorRadiusAt } from '@/render/patches/patch-data'
import { pickQuality } from '@/render/quality'
import { startScene } from '@/render/scene'
import { logger, setLogLevel } from '@/shared/logger'
import { attachGestures } from '@/ui/controls'
import { attachHud } from '@/ui/hud'
import { portfolioHref } from '@/ui/portfolio'
import { keyAction } from '@/ui/keys'
import { attachIdle } from '@/ui/idle'
import { attachSliders } from '@/ui/sliders'
import { tourOrder } from '@/generation/landmarks'
import { createRig } from '@/ui/rig'
import { saveClip, savePicture, sendPostcard, shareLink } from '@/ui/share'
import { clipName } from '@/ui/clip'
import { attachClipButton } from '@/ui/clip-button'
import { attachDiveButton } from '@/ui/dive-button'
import { recordClip } from '@/ui/clip-recorder'
import {
  directionOf,
  headingOf,
  heightFrom,
  hourAt,
  shotOf,
  sliderFrom,
  turnForHour,
} from '@/ui/postcard'
import { composePostcard } from '@/ui/postcard-card'
import { attachPostcard } from '@/ui/postcard-panel'
import { systemOf, type SystemWorld } from '@/generation/system'
import { attachSystem } from '@/ui/system-panel'
import { keep, picture, visit } from '@/app/atlas'
import { attachAtlas, pictureOf } from '@/ui/atlas-panel'
import { attachMap, bearingOf } from '@/ui/map-panel'
import type { WorldMap } from '@/generation/world-map'
import { loadAtlas, saveAtlas } from '@/ui/atlas-store'
import { attachSurvival } from '@/ui/survival'
import { attachCampNavigation } from '@/ui/camp-navigation'

/**
 * The composition root: read config, settle the seed, start the scene and
 * wire the controls. The only file that names concrete implementations
 * (the system clock, the browser's entropy source, the worker) and the only
 * one that owns the state — which planet, at which dials.
 */
const { config, warnings } = readConfig()
document
  .querySelector<HTMLAnchorElement>('#portfolio-return')
  ?.setAttribute('href', portfolioHref(window.location))
const buildLabel = document.getElementById('build')
// Shown in development and with ?stats; a visitor has no use for it.
if (buildLabel !== null) {
  buildLabel.textContent = `build ${config.build}`
  buildLabel.hidden = !config.developer
}
setLogLevel(config.logLevel)
for (const warning of warnings) logger.warn('config.invalid', { warning })

// The splash never outstays a world that will not come (index.html, .splash).
window.setTimeout(() => {
  document.body.classList.remove('booting')
}, 15_000)

const freshSeed = (): Seed =>
  newSeed((bytes) => {
    crypto.getRandomValues(bytes)
  })

// The link is the state: the seed and dials live in the URL, so the address
// bar is the share button and Back returns to the planet before.
const opened = parseLink(window.location.search)
let seed: Seed = opened.seed ?? freshSeed()
let dials: Dials = opened.dials
// The home of the star system this planet is in (generation/system.ts):
// itself unless the link came from one of its siblings.
let home: Seed = opened.home ?? seed

// Development only: `?cores=4` picks the quality a modest phone would get,
// so its costs can be measured on a desktop.
const pretendCores = config.developer
  ? Number(new URLSearchParams(window.location.search).get('cores'))
  : Number.NaN
const quality = pickQuality({
  width: window.innerWidth,
  height: window.innerHeight,
  pixelRatio: window.devicePixelRatio,
  cores:
    Number.isFinite(pretendCores) && pretendCores > 0
      ? pretendCores
      : navigator.hardwareConcurrency,
})
logger.info('quality.picked', { ...quality })

// The canvas is made here so the controls and the scene can share it
// without either knowing about the other: render/ never imports ui/.
const canvas = document.createElement('canvas')
canvas.setAttribute('aria-label', 'The planet. Drag to turn it, pinch or scroll to zoom.')
canvas.setAttribute('role', 'img')
document.body.prepend(canvas)

// The ground a glide flies over is the planet on screen: read through a
// variable, because a dial moved mid-flight swaps the planet under it.
let planet: Planet = createPlanet(seed, dials)
// Development only: `?record` drives time and frames by hand, so a run of
// frames can be rendered exactly and compared — the only way to see flicker
// in a preview that draws nothing on its own.
const recording = config.developer && new URLSearchParams(window.location.search).has('record')
/** `?stats`: a frame-time readout under the build label, for a report from any machine. */
const showStats = new URLSearchParams(window.location.search).has('stats')
// `?record=120000` starts the clock that far in, for a different time of day.
const recordStart = Number(new URLSearchParams(window.location.search).get('record'))
const recordClock = fixedClock(Number.isFinite(recordStart) && recordStart > 0 ? recordStart : 1000)
const clock = recording ? recordClock : systemClock
attachIdle(document.body, clock)
attachSliders()
// ? shows the keys; any other key, or a press, puts the card away.
const keysCard = document.getElementById('keys')
window.addEventListener('keydown', (event) => {
  if (keysCard === null) return
  if (event.key === '?') keysCard.hidden = !keysCard.hidden
  else keysCard.hidden = true
})
window.addEventListener('pointerdown', () => {
  if (keysCard !== null) keysCard.hidden = true
})
// Recording is for looking at the planet; the splash would only sit in front of it.
if (recording) document.body.classList.remove('booting')
// Over the trees as well as the ground: at its lowest the glide flew through the pines.
const rig = createRig(
  clock,
  () => (direction) => canopyRadiusAt(planet, direction),
  // Read at frame time too: opening a sheet by keyboard cancels a stale stick.
  () =>
    !document.body.matches('.postcarding, .systeming, .forming') &&
    document.querySelector(
      '#map:not([hidden]), #atlas:not([hidden]), #system:not([hidden]), #keys:not([hidden]), .camp-navigation:not([hidden])',
    ) === null &&
    document.getElementById('dials')?.hidden === true,
)
attachGestures(canvas, clock, rig.gestures)
const builder = createBuilder(navigator.hardwareConcurrency)
const scene = startScene(canvas, clock, rig.view, {
  manual: recording,
  ...(recording ? { profileClock: systemClock } : {}),
  quality,
  builder,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  assetBase: config.assetBase,
})

/**
 * Show the current seed and dials. A new world is born; a dial moved on the
 * same world just changes, because a planet swelling from nothing every time
 * the sea rises a notch would be a show nobody asked for.
 */
const show = async (born: boolean): Promise<void> => {
  survival.standDown()
  campNavigation.update([])
  const walkHere = document.querySelector<HTMLButtonElement>('#walk-here')
  if (walkHere !== null) {
    walkHere.disabled = true
    walkHere.title = 'Preparing terrain before you can walk here'
  }
  const next = createPlanet(seed, dials)
  planet = next
  // The drainage map from a worker, so the first question of where the
  // ground is (a dive, a glide) does not freeze the page for most of a second.
  void builder.hydrology(seed, dials).then((made) => {
    adoptHydrology(next, made)
  })
  hud.render(next)
  document.body.classList.add('forming')
  // False when a later planet was asked for first; that one will clear the
  // forming state when it arrives.
  if (!(await scene.show(next, { born }))) return
  // Its sister worlds in the sky (render/sisters.ts).
  scene.setSystem(systemOf(home), seed)
  document.body.classList.remove('forming', 'booting')
  logger.info('planet.shown', { seed, kind: next.kind })
  remember(next)
  survival.planetShown()
  campNavigation.update(survival.camps())
  if (walkHere !== null) {
    walkHere.disabled = false
    walkHere.title = 'Land gently and walk here'
  }
}

/**
 * On foot (ui/survival.ts): from a glide, drop to the drawn ground and live
 * there, the camp's server deciding what changes and this browser keeping it.
 */
const survival = attachSurvival({
  canvas,
  clock,
  rig,
  surface: scene.surface,
  sunInPlanet: () => scene.sunInPlanet(),
  turn: () => scene.turn(),
  setTurn: (turn) => {
    scene.setTurn(turn)
  },
  planet: () => planet,
  dials: () =>
    JSON.stringify(dials) === JSON.stringify(DEFAULT_DIALS) ? '' : Object.values(dials).join('_'),
  apiBase: config.survivalApi || document.baseURI,
  tell: (message) => {
    hud.toast(message)
  },
  onWalking: (walking) => {
    hud.flying(!walking)
    campNavigation.update(survival.camps())
  },
})
document.getElementById('walk-here')?.addEventListener('click', () => {
  letGo()
  survival.drop()
})

const campNavigation = attachCampNavigation(
  (id) => {
    letGo()
    survival.returnToCamp(id)
    hud.flying(rig.flying())
  },
  () => survival.camps(),
)

const hud = attachHud({
  onNew: () => {
    letGo()
    // A new world is born in orbit: rising over the old one first would be
    // two seconds of a planet that is about to be replaced.
    rig.cut()
    hud.flying(false)
    seed = freshSeed()
    dials = DEFAULT_DIALS
    home = seed
    window.history.pushState(null, '', linkFor(seed, dials, undefined, home))
    void show(true)
  },
  onShare: () => {
    void shareLink(window.location.href).then((message) => {
      hud.toast(message)
    })
  },
  onFly: () => {
    letGo()
    if (rig.flying()) survival.drop()
    else rig.fly(scene.diveFrom())
    hud.flying(rig.flying())
  },
  onTour: () => {
    letGo()
    if (rig.touring()) {
      rig.tour(false)
      return
    }
    const from = scene.diveFrom()
    if (!rig.flying()) {
      rig.fly(from)
      hud.flying(true)
    }
    // A round of the planet's sights, nearest first, then a wander. Found
    // in a worker (636 ms on the page): the tour starts wandering at once
    // and takes the round up as soon as it is known, if still touring here.
    rig.tour(true)
    const touring = planet
    void builder.sights(touring.seed, touring.dials).then(({ landmarks }) => {
      if (planet !== touring || !rig.touring()) return
      const stops = tourOrder(landmarks, from.position).map((sight) => ({
        name: sight.name,
        title: sight.title,
        path: sight.kind === 'river' ? sight.path : [sight.at],
      }))
      rig.tour(true, stops)
    })
  },
  onPhoto: () => {
    openPostcard()
  },
  onSound: () => {
    hud.sounding(scene.toggleSound())
  },
  onDials: (next) => {
    dials = next
    // Replaced rather than pushed: a dial dragged across its range is one
    // decision, not forty steps for Back to walk through.
    window.history.replaceState(null, '', linkFor(seed, dials, undefined, home))
    void show(false)
  },
})

rig.onTour((touring) => {
  hud.touring(touring)
})
rig.onArrive((stop) => {
  hud.caption(stop.name, stop.title)
})

/**
 * Postcard mode: the camera and the planet held where they are, a frame
 * over the view, and a panel to choose the framing, the hour, the height,
 * the grain and the words. What is sent is the picture and a link back to
 * the place it shows, at the hour it shows it.
 */
const pointHere = (): Vec3 => rig.viewpoint()?.position ?? scene.underEye()
const hourHere = (): number => hourAt(pointHere(), scene.sunInRoom(), scene.turn())
let watchHour: ReturnType<typeof setInterval> | undefined

const postcard = attachPostcard({
  onHour: (hour) => {
    const point = pointHere()
    scene.setTurn(turnForHour(point, scene.sunInRoom(), hour, scene.turn()))
    // An orbit stays over the same ground as the planet turns under it.
    if (!rig.flying()) {
      rig.place({ kind: 'orbit', ...scene.orbitOver(point), distance: rig.height().value })
    }
  },
  onHeight: (t) => {
    const height = rig.height()
    rig.setHeight(heightFrom(t, height.low, height.high))
  },
  onSend: () => {
    sendCard()
  },
  onClose: () => {
    closePostcard()
  },
})

function openPostcard(): void {
  if (postcard.isOpen()) return
  survival.cancelDrop()
  rig.hold('frame')
  scene.hold(true)
  const height = rig.height()
  postcard.open({
    hour: hourHere(),
    height: sliderFrom(height.value, height.low, height.high),
    caption: `Greetings from ${planet.name}`,
    kind: KINDS[planet.kind].label,
  })
  // A drag round an orbit brings other ground, at another hour, under the middle.
  watchHour = setInterval(() => {
    postcard.showHour(hourHere())
  }, 250)
}

function closePostcard(): void {
  if (!postcard.isOpen()) return
  postcard.close()
  clearInterval(watchHour)
  rig.hold(undefined)
  scene.hold(false)
}

/** Let go of anything holding the view: a postcard being made, or one opened from a link. */
function letGo(): void {
  survival.cancelDrop()
  closePostcard()
  rig.hold(undefined)
  scene.hold(false)
}

function sendCard(): void {
  const card = postcard.card()
  const facing = rig.viewpoint()
  const point = pointHere()
  const shot: Shot = shotOf(
    facing === undefined ? 'orbit' : 'glide',
    point,
    facing?.heading,
    rig.height().value,
    hourHere(),
    facing?.tilt,
  )
  const url = new URL(linkFor(seed, dials, shot, home), window.location.href).href
  const name = `${planet.name} postcard`.replace(/[^\w -]+/g, '').trim()
  const title = card.caption.trim() === '' ? planet.name : card.caption.trim()
  blink()
  void scene
    .capture()
    .then(async (picture) => {
      if (picture === null) return 'Could not take a picture'
      const composed = await composePostcard(picture, {
        ...card,
        viewportWidth: window.innerWidth,
      })
      return composed === null
        ? 'Could not make the postcard'
        : sendPostcard(composed, name, title, url)
    })
    .then((message) => {
      if (message !== undefined) hud.toast(message)
    })
}

/** Open on the place and hour a postcard link names, held still until a touch lets it go. */
function openShot(shot: Shot): void {
  const point = directionOf(shot.latitude, shot.longitude)
  scene.setTurn(turnForHour(point, scene.sunInRoom(), shot.hour, 0))
  scene.hold(true)
  if (shot.kind === 'glide') {
    rig.place({
      kind: 'glide',
      position: point,
      heading: headingOf(point, shot.bearing),
      altitude: shot.height,
      tilt: shot.tilt / (180 / Math.PI),
    })
    hud.flying(true)
  } else {
    rig.place({ kind: 'orbit', ...scene.orbitOver(point), distance: shot.height })
  }
  rig.hold('still')
  hud.caption(planet.name, 'A postcard · touch to fly on')
}
rig.onRelease(() => {
  scene.hold(false)
})

/**
 * The atlas (app/atlas.ts): every world shown is filed, and a few seconds
 * later, if the view is still the orbit over it, its picture is taken.
 */
let atlas = loadAtlas()
let pictureWait: ReturnType<typeof setTimeout> | undefined
function remember(world: Planet): void {
  atlas = visit(
    atlas,
    {
      seed: world.seed,
      name: world.name,
      kind: KINDS[world.kind].label,
      dials: world.dials,
      home,
    },
    clock.now(),
  )
  saveAtlas(atlas)
  if (pictureWait !== undefined) clearTimeout(pictureWait)
  // Once the birth is over and the world has settled: a picture from orbit,
  // never of a glide, a postcard being made or another world.
  pictureWait = setTimeout(() => {
    if (planet !== world || rig.flying() || postcard.isOpen()) return
    void scene
      .capture()
      .then(async (view) => (view === null ? undefined : pictureOf(view)))
      .then((url) => {
        if (url === undefined || planet !== world) return
        atlas = picture(atlas, world.seed, url)
        saveAtlas(atlas)
      })
  }, 3500)
}

// Under the sea (ui/dive-button.ts): over the sea bed of whatever planet is shown.
attachDiveButton({
  rig,
  floorAt: (direction) => floorRadiusAt(planet, direction),
  tell: (message) => {
    hud.toast(message)
  },
})

/**
 * Flythrough clips: whatever the view does for ten seconds — a glide, a
 * dive, a stretch of the tour — with the world's name over the opening and
 * the sound if it is on, kept as a video (clip.ts).
 */
attachClipButton({
  start: ({ onTick, onDone }) =>
    recordClip(
      { canvas, onFrame: scene.onFrame, soundStream: scene.soundStream },
      {
        title: planet.name,
        subtitle: KINDS[planet.kind].label,
        now: () => clock.now(),
        onTick,
        onDone,
      },
    ),
  save: (clip, format) => saveClip(clip, clipName(planet.name), format.extension),
  tell: (message) => {
    hud.toast(message)
  },
})

const atlasPanel = attachAtlas({
  onOpen: (entry) => {
    atlasPanel.hide()
    letGo()
    rig.cut()
    hud.flying(false)
    const changed = entry.seed !== seed
    seed = entry.seed
    dials = entry.dials
    home = entry.home
    window.history.pushState(null, '', linkFor(seed, dials, undefined, home))
    void show(changed)
  },
  onKeep: (which, kept) => {
    atlas = keep(atlas, which, kept)
    saveAtlas(atlas)
    atlasPanel.show(atlas, seed)
  },
})
document.getElementById('atlas-button')?.addEventListener('click', () => {
  survival.cancelDrop()
  atlasPanel.show(atlas, seed)
})

/**
 * The map (generation/world-map.ts, ui/map-panel.ts): the world laid flat,
 * drawn in the builder's worker the first time it is opened for a world
 * and kept while that world is on screen. A press on it flies there.
 */
const MAP_WIDTH = 512
let drawnMap: { key: string; map: Promise<WorldMap> } | undefined
const mapPanel = attachMap({
  onGo: (direction) => {
    // Flying on the way it was already going, if it was flying; north from orbit.
    const bearing = rig.flying() ? bearingOf(scene.underEye(), scene.eyeFacing()) : 0
    letGo()
    rig.fly({ position: direction, heading: headingOf(direction, bearing) })
    hud.flying(true)
  },
})
const openMap = (): void => {
  if (journeying || postcard.isOpen() || rig.touring()) return
  survival.cancelDrop()
  const key = `${seed}|${JSON.stringify(dials)}`
  if (drawnMap?.key !== key) {
    drawnMap = { key, map: builder.map(seed, dials, MAP_WIDTH) }
  }
  mapPanel.show(planet.name, drawnMap.map, () => ({
    under: scene.underEye(),
    facing: rig.flying() ? scene.eyeFacing() : undefined,
  }))
}
document.getElementById('map-button')?.addEventListener('click', openMap)

/**
 * The star system: zooming out past the farthest orbit, or the system
 * button, shows the star and its worlds; choosing one flies there in one
 * unbroken shot — the camera draws far back from this world with the
 * system's picture up, the next world is made and born where this one was,
 * and the camera comes in to it.
 */
const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
let journeying = false
async function travel(world: SystemWorld): Promise<void> {
  if (journeying || world.seed === seed) return
  journeying = true
  const system = systemOf(home)
  letGo()
  rig.cut()
  hud.flying(false)
  systemPanel.travelling(system, seed, world.seed)
  rig.dolly(18, 1700)
  await pause(1700)
  seed = world.seed
  dials = DEFAULT_DIALS
  window.history.pushState(null, '', linkFor(seed, dials, undefined, home))
  await show(true)
  hud.arrival(planet.name, KINDS[planet.kind].label)
  systemPanel.hide()
  rig.dolly(3.2, 2800)
  journeying = false
}
const systemPanel = attachSystem((world) => {
  void travel(world)
})
const openSystem = (): void => {
  if (journeying || postcard.isOpen()) return
  systemPanel.show(systemOf(home), seed)
}
rig.onBeyond(openSystem)
document.getElementById('system-button')?.addEventListener('click', openSystem)

const flash = document.getElementById('flash')
function blink(): void {
  // The shutter's blink restarts on every press.
  flash?.classList.remove('shot')
  flash?.getBoundingClientRect()
  flash?.classList.add('shot')
}
function takePicture(): void {
  blink()
  const name = `${planet.name} ${planet.seed}`.replace(/[^\w -]+/g, '').trim()
  void scene
    .capture()
    .then(async (blob) => (blob === null ? 'Could not take a picture' : savePicture(blob, name)))
    .then((message) => {
      if (message !== undefined) hud.toast(message)
    })
}

// What each key does is decided in ui/keys.ts, purely; this only carries it out.
window.addEventListener('keydown', (event) => {
  // On foot the keys are the survivor's (ui/survival.ts).
  if (survival.active()) return
  const action = keyAction(event.key, {
    open: campNavigation.isOpen()
      ? 'camp'
      : mapPanel.isOpen()
        ? 'map'
        : atlasPanel.isOpen()
          ? 'atlas'
          : systemPanel.isOpen()
            ? 'system'
            : postcard.isOpen()
              ? 'postcard'
              : 'none',
    typing: event.target instanceof HTMLInputElement,
    flying: rig.flying(),
    journeying,
  })
  switch (action.kind) {
    case 'close-camp':
      campNavigation.hide()
      return
    case 'none':
      return
    case 'close-map':
      mapPanel.hide()
      return
    case 'close-atlas':
      atlasPanel.hide()
      return
    case 'close-system':
      systemPanel.hide()
      return
    case 'close-postcard':
      closePostcard()
      return
    case 'send-postcard':
      sendCard()
      return
    case 'picture':
      takePicture()
      return
    case 'map':
      openMap()
      return
    case 'nudge':
      event.preventDefault()
      rig.nudge(action.turn, action.climb)
      return
    case 'land':
      survival.cancelDrop()
      rig.land(scene.orbitOver)
      hud.flying(false)
      return
  }
})

window.addEventListener('popstate', () => {
  letGo()
  rig.cut()
  hud.flying(false)
  const link = parseLink(window.location.search)
  const changed = link.seed !== seed
  seed = link.seed ?? freshSeed()
  dials = link.dials
  home = link.home ?? seed
  void show(changed)
})

window.history.replaceState(null, '', linkFor(seed, dials, undefined, home))
// A postcard link opens on its place, already there: no birth to watch.
if (opened.shot !== undefined) openShot(opened.shot)
void show(opened.shot === undefined)

// Installed and offline: the worker caches the app on first visit. Resolved
// against the page, so it registers under whatever path the app is served
// from (the root locally, /planet-generator/ on Pages).
if (config.serviceWorker && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {
    logger.warn('service-worker.failed')
  })
}

if (showStats && buildLabel !== null) {
  buildLabel.hidden = false
  window.setInterval(() => {
    const s = scene.stats()
    buildLabel.textContent = `build ${config.build} · ${String(Math.round(s.frameMs))} ms (slow ${String(Math.round(s.slowFrameMs))}) · ${String(window.innerWidth)}×${String(window.innerHeight)} @${String(s.pixelRatio)} · ${String(s.calls)} calls · ${s.gpu}`
  }, 500)
}

if (recording) {
  void import('./recorder').then(({ installRecorder }) => {
    installRecorder({ scene, rig, recordClock, canvas })
  })
}
