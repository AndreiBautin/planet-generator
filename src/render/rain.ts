import * as THREE from 'three'

import { DETAIL_TIME } from './detail'
import {
  RAIN_DROPS,
  RAIN_MOTION_GLSL,
  approachRainStrength,
  emptyLayers,
  rainDrift,
  rainLayers,
} from './rain-motion'

/**
 * Rain: a shower of soft streaks around the eye, drawn only where the cloud
 * over the eye is heavy, and snow instead on a frozen world.
 *
 * Each drop is a thin ribbon turned to face the camera along the way it
 * falls, tapered from a soft head to a fading tail, its brightness, length
 * and width its own. Where it is is a pure function of its id, the time and
 * the eye (`rain-motion.ts`, one set of rules for the shader and its
 * tests): anchored in the world rather than to the eye, falling down the
 * local up with a slant from the wind, fading in and out over each life,
 * at the edge of the sphere it is seen in and right at the lens. The
 * shower thickens drop by drop with the cloud rather than every streak
 * brightening at once. Nothing is moved on the page frame by frame; a few
 * uniforms are set.
 *
 * It is weather you fly through, not weather you see from orbit: the box
 * is a few hundredths of a radius across and the streaks fade with the
 * cover, so a clear sky has none and a grey one has a downpour.
 */
const FLAKES = 4800
/** Half the box the flakes fall in, in planet radii. */
const RADIUS = 0.006
const HEIGHT = 0.012
/** The brightest a streak is drawn: subtle, seen against dark ground more than sky. */
const PEAK = 0.4

export class Rain {
  /** The streaks of rain and the flakes of snow, one shown at a time. */
  readonly object = new THREE.Group()
  private readonly streaks: THREE.Mesh
  private readonly flakes: THREE.Points
  private readonly strength: { value: number }
  private readonly eye = { value: new THREE.Vector3() }
  private readonly up = { value: new THREE.Vector3(0, 1, 0) }
  private readonly drift = { value: new THREE.Vector3() }
  private readonly box = { value: new THREE.Vector2() }
  private readonly weight = { value: new THREE.Vector2() }
  private readonly near = { value: 0 }
  private readonly pixels = { value: 1080 }
  private readonly layers = emptyLayers()
  private readonly upward: [number, number, number] = [0, 1, 0]
  private readonly slant: [number, number, number] = [0, 0, 0]
  private readonly drawing = new THREE.Vector2()
  private lastUpdate: number | undefined
  private readonly quaternion = new THREE.Quaternion()
  private static readonly Y = new THREE.Vector3(0, 1, 0)

  constructor() {
    // Four corners a drop: x across (−1 to 1), y along (0 at the head, 1 at
    // the tail), z the drop's id, from which the shader draws the rest.
    const corners = new Float32Array(RAIN_DROPS * 4 * 3)
    const index = new Uint16Array(RAIN_DROPS * 6)
    for (let drop = 0; drop < RAIN_DROPS; drop += 1) {
      for (let corner = 0; corner < 4; corner += 1) {
        const v = drop * 4 + corner
        corners[v * 3] = corner & 1 ? 1 : -1
        corners[v * 3 + 1] = corner >> 1
        corners[v * 3 + 2] = drop
      }
      const v = drop * 4
      index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], drop * 6)
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(corners, 3))
    geometry.setIndex(new THREE.BufferAttribute(index, 1))
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), HEIGHT)
    this.strength = { value: 0 }
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        rainTime: DETAIL_TIME,
        rainStrength: this.strength,
        rainEye: this.eye,
        rainUp: this.up,
        rainDrift: this.drift,
        rainBox: this.box,
        rainWeight: this.weight,
        rainNear: this.near,
        rainPixels: this.pixels,
      },
      vertexShader: /* glsl */ `
        uniform float rainTime;
        uniform float rainStrength;
        uniform vec3 rainEye;
        uniform vec3 rainUp;
        uniform vec3 rainDrift;
        uniform vec2 rainBox;
        uniform vec2 rainWeight;
        uniform float rainNear;
        uniform float rainPixels;
        varying float vAcross;
        varying float vAlong;
        varying float vAlpha;
        ${RAIN_MOTION_GLSL}
        void main() {
          uint drop = uint(position.z + 0.5);
          bool second = (drop & 1u) == 1u;
          float box = second ? rainBox.y : rainBox.x;
          float weight = second ? rainWeight.y : rainWeight.x;
          vec4 look = rainLook(drop);
          float life;
          // From the eye, in the scene's axes: the object stands at the eye, unturned.
          vec3 head = rainDropAt(drop, rainTime, rainEye, rainUp, rainDrift, box, life);
          // The drift is tangent to a unit up, so this is never shorter than one.
          vec3 falling = normalize(rainDrift - rainUp);
          vec3 headView = (modelViewMatrix * vec4(head, 1.0)).xyz;
          // The volume can widen past the near plane, but a drop does not
          // grow with it. Bound the motion blur near the lens as well.
          float headPixel = 2.0 * max(-headView.z, rainNear) / max(projectionMatrix[1][1] * rainPixels, 1.0);
          float streakLength = min(look.x * rainBaseBox, headPixel * 32.0);
          vec3 tail = head - falling * streakLength;
          vec3 tailView = (modelViewMatrix * vec4(tail, 1.0)).xyz;
          vec3 axis = tailView - headView;
          vec3 at = mix(headView, tailView, position.y);
          // Across the streak as the camera sees it; any way across when it
          // falls straight at the lens.
          vec3 side = cross(at, axis);
          float sideLength = length(side);
          side = sideLength > 1e-4 * length(axis) * length(at) ? side / sideLength : vec3(1.0, 0.0, 0.0);
          // Never thinner than most of a pixel, dimmed by what it was widened.
          float away = max(-at.z, rainNear);
          float pixel = 2.0 * away / max(projectionMatrix[1][1] * rainPixels, 1.0);
          float halfWidth = look.y * rainBaseBox * mix(1.0, 0.45, position.y);
          float shown = max(halfWidth, pixel * 0.7);
          vec3 view = at + side * position.x * shown;
          float lens = smoothstep(rainNear * 1.5, rainNear * 1.5 + box * 0.08, min(-headView.z, -tailView.z));
          float dropAlpha = look.z * weight
            * rainLifeFade(life)
            * rainEdgeFade(length(head), box)
            * rainDensityFade(look.w, rainStrength)
            * lens
            * mix(0.6, 1.0, rainStrength);
          vAlpha = dropAlpha * (halfWidth / shown);
          vAcross = position.x;
          vAlong = position.y;
          // A drop not seen is put outside the view, so it costs no pixels.
          gl_Position = dropAlpha < 0.001 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * vec4(view, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying float vAcross;
        varying float vAlong;
        varying float vAlpha;
        void main() {
          // Soft across; a rounded head, the tail thinning away.
          float across = 1.0 - smoothstep(0.0, 1.0, abs(vAcross));
          float along = smoothstep(0.0, 0.08, vAlong) * (1.0 - smoothstep(0.3, 1.0, vAlong));
          float alpha = clamp(vAlpha, 0.0, 1.0) * across * along * ${PEAK.toFixed(2)};
          if (alpha < 0.002) discard;
          gl_FragColor = vec4(vec3(0.7, 0.75, 0.82), alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
    this.streaks = new THREE.Mesh(geometry, material)
    this.streaks.frustumCulled = false
    this.streaks.renderOrder = 3
    // A pixel's size for the streaks' least width, read from what is drawn to.
    this.streaks.onBeforeRender = (renderer) => {
      renderer.getDrawingBufferSize(this.drawing)
      this.pixels.value = Math.max(1, this.drawing.y)
    }
    let h = 12345
    const next = (): number => {
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
      h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
      return ((h ^ (h >>> 15)) >>> 0) / 4294967296
    }
    // The flakes take the stream where the old line streaks (1600 of them,
    // three numbers each) left it, so they fall where they always have.
    for (let skip = 0; skip < 1600 * 3; skip += 1) next()
    // Snow as flakes, a few pixels each: as a line a hair long, a flake was
    // a single pixel, and snow on a frozen world was never seen on screen.
    // Three times as many as the streaks: a flake is a dot where a streak is
    // a line, and at the rain's count snow read as a few stars.
    const flakeSeeds = new Float32Array(FLAKES * 3)
    for (let at = 0; at < FLAKES; at += 1) {
      flakeSeeds[at * 3] = next() * 2 - 1
      flakeSeeds[at * 3 + 1] = next()
      flakeSeeds[at * 3 + 2] = next() * 2 - 1
    }
    const flakeGeometry = new THREE.BufferGeometry()
    flakeGeometry.setAttribute('position', new THREE.BufferAttribute(flakeSeeds, 3))
    this.flakes = new THREE.Points(
      flakeGeometry,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { rainTime: DETAIL_TIME, rainStrength: this.strength },
        vertexShader: /* glsl */ `
          uniform float rainTime;
          uniform float rainStrength;
          varying float vFade;
          void main() {
            // Drifting down at a fifth of the rain's pace, each its own way,
            // swaying as it falls.
            float pace = (0.55 + fract(position.x * 7.31 + position.z * 3.17) * 0.35) * 0.16;
            float drop = fract(position.y + rainTime * pace);
            float y = (0.5 - drop) * ${HEIGHT.toFixed(4)};
            float sway = sin(rainTime * 1.1 + position.z * 20.0 + position.y * 9.0) * 0.0006;
            vec3 local = vec3(position.x * ${RADIUS.toFixed(4)} + sway, y, position.z * ${RADIUS.toFixed(4)} + sway * 0.6);
            vec4 view = modelViewMatrix * vec4(local, 1.0);
            float edge = 1.0 - smoothstep(0.6, 1.0, length(position.xz));
            // Fading in at the top of the box and out at its foot, so none
            // appears or vanishes where the fall wraps round.
            float ends = smoothstep(0.0, 0.1, drop) * (1.0 - smoothstep(0.9, 1.0, drop));
            vFade = edge * ends * rainStrength;
            // As big as the box is widened, so a flake is as many pixels whatever
            // the eye's height.
            float widened = length(modelViewMatrix[0].xyz);
            gl_PointSize = clamp(0.00005 * widened / max(-view.z, 1e-5) * 900.0, 1.8, 5.0);
            gl_Position = projectionMatrix * view;
          }
        `,
        fragmentShader: /* glsl */ `
          varying float vFade;
          void main() {
            float flake = 1.0 - smoothstep(0.15, 0.5, length(gl_PointCoord - 0.5));
            if (flake * vFade < 0.01) discard;
            gl_FragColor = vec4(vec3(0.96, 0.97, 1.0), flake * vFade * 0.9);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }
        `,
      }),
    )
    this.flakes.frustumCulled = false
    this.flakes.renderOrder = 3
    this.flakes.visible = false
    this.object.add(this.streaks, this.flakes)
    this.object.visible = false
  }

  /** Whether what falls is snow rather than rain. */
  snows(snow: boolean): void {
    this.strength.value = 0
    this.lastUpdate = DETAIL_TIME.value
    this.streaks.visible = !snow
    this.flakes.visible = snow
  }

  /**
   * Place the shower at the eye, falling along the eye's up, as heavy as
   * `strength` (0 to 1). `near` is the camera's near plane: the rain's box
   * steps wider with it (`rainLayers`) and fades out short of it, and the
   * snow's box is widened to stand well past it. Over high ground the near
   * plane sits about a fifth of the eye's height out — 0.006 at 0.03 up —
   * and once clipped the whole box away.
   */
  update(eye: THREE.Vector3, strength: number, near = 0): void {
    const now = DETAIL_TIME.value
    this.strength.value = approachRainStrength(
      this.strength.value,
      strength,
      this.lastUpdate === undefined ? 0 : now - this.lastUpdate,
    )
    this.lastUpdate = now
    this.object.visible = this.strength.value > 0.001
    if (!this.object.visible) return
    this.object.position.copy(eye)
    this.eye.value.copy(eye)
    this.up.value.copy(eye).normalize()
    this.near.value = near
    this.upward[0] = this.up.value.x
    this.upward[1] = this.up.value.y
    this.upward[2] = this.up.value.z
    rainDrift(this.upward, this.slant)
    this.drift.value.set(this.slant[0], this.slant[1], this.slant[2])
    rainLayers(near, this.layers)
    this.box.value.set(this.layers.box[0], this.layers.box[1])
    this.weight.value.set(this.layers.weight[0], this.layers.weight[1])
    // Snow keeps its own box, turned to the local up and widened past the near plane.
    this.flakes.scale.setScalar(Math.max(1, (near * 4) / RADIUS))
    this.quaternion.setFromUnitVectors(Rain.Y, this.up.value)
    this.flakes.quaternion.copy(this.quaternion)
  }

  dispose(): void {
    for (const drawn of [this.streaks, this.flakes]) {
      drawn.geometry.dispose()
      const material: unknown = drawn.material
      if (material instanceof THREE.Material) material.dispose()
    }
  }
}

/** How heavy the cloud is over a point, as the map was baked: kept with the winds that carry it. */
export { coverAt } from './winds'
