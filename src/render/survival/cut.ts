import * as THREE from 'three'

import { CHUNK, MAX_CHUNKS } from '@/game/carve'

/**
 * Where the ground has been dug, the drawn patches step aside: inside each
 * carved chunk's box the ground's fragments are discarded, in the picture
 * and in the shadow pass, and the chunk's own carved mesh (carve.ts) is
 * drawn instead from the same heights. Outside every box nothing changes.
 *
 * The boxes are a uniform array in a camp's frame (metres), with the frame
 * as a matrix from the planet's: no attribute is added to the ground, whose
 * vertex shader is at WebGL's sixteen. With none set (`count` 0) the test
 * is one comparison and every old picture is the same.
 */
const CUT_BOXES = MAX_CHUNKS

const SURVIVAL_CUT = {
  survivalFrame: { value: new THREE.Matrix4() },
  survivalBoxes: { value: Array.from({ length: CUT_BOXES }, () => new THREE.Vector4()) },
  survivalCount: { value: 0 },
}

const DECLARE = /* glsl */ `
uniform mat4 survivalFrame;
uniform vec4 survivalBoxes[${String(CUT_BOXES)}];
uniform int survivalCount;
varying vec3 vSurvivalPlanet;
bool survivalCut(vec3 planet) {
  if (survivalCount == 0) return false;
  vec3 local = (survivalFrame * vec4(planet, 1.0)).xyz;
  for (int k = 0; k < ${String(CUT_BOXES)}; k++) {
    if (k >= survivalCount) break;
    vec4 box = survivalBoxes[k];
    vec3 inside = (local - box.xyz) / box.w;
    if (all(greaterThanEqual(inside, vec3(0.0))) && all(lessThan(inside, vec3(1.0)))) return true;
  }
  return false;
}
`

/** Patch a ground material (colour or depth) to step aside inside the carved boxes. */
export function withSurvivalCut<T extends THREE.Material>(material: T, name: string): T {
  const before = material.onBeforeCompile.bind(material)
  const beforeKey = material.customProgramCacheKey.bind(material)
  material.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer)
    Object.assign(shader.uniforms, SURVIVAL_CUT)
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'varying vec3 vSurvivalPlanet;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        'vSurvivalPlanet = transformed;\n#include <project_vertex>',
      )
    shader.fragmentShader = shader.fragmentShader.replace(
      'void main() {',
      `${DECLARE}\nvoid main() {\n  if (survivalCut(vSurvivalPlanet)) discard;`,
    )
  }
  material.customProgramCacheKey = () => `${beforeKey()}|survival-cut|${name}`
  return material
}

/** Set the boxes, in the frame given as a planet-to-camp matrix. */
export function setCuts(
  frame: THREE.Matrix4 | undefined,
  boxes: readonly (readonly [number, number, number])[],
): void {
  if (frame === undefined || boxes.length === 0) {
    SURVIVAL_CUT.survivalCount.value = 0
    return
  }
  SURVIVAL_CUT.survivalFrame.value.copy(frame)
  const count = Math.min(CUT_BOXES, boxes.length)
  for (let k = 0; k < count; k += 1) {
    const box = boxes[k]
    if (box !== undefined)
      SURVIVAL_CUT.survivalBoxes.value[k]?.set(
        box[0] * CHUNK,
        box[1] * CHUNK,
        box[2] * CHUNK,
        CHUNK,
      )
  }
  SURVIVAL_CUT.survivalCount.value = count
}
