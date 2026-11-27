import * as THREE from 'three'

import { LAVA_PLATE_HEIGHT, TERRAIN_MORPH, passThrough } from './detail'
import { LAVA_FLOW_GLSL, LAVA_PIXEL_ANGLE } from './lava-flow'

/**
 * Lava: one material field (`lavaSurface`, lava-flow.ts) carried on a slow,
 * uneven current: black rafts of cooled crust split by seams, dull red melt
 * open between rafts, hot orange-to-yellow lanes running along the
 * current's own streamlines with cooler folds riding on them. The vertices
 * are raised by its height, the normals bent by the same height, and the
 * paint and glow read from its heat and crust, with separate filters for
 * the mesh and the pixels.
 */
export function withLavaDetail(material: THREE.Material): THREE.Material {
  material.onBeforeCompile = (shader) => {
    // The sheet's own depth over the floor (water-sheet.ts) fades the
    // relief to nothing at a shore, so a raft never stands through the bank.
    passThrough(shader, { attribute: 'depth', type: 'float' })
    shader.uniforms.lavaMeshLod = TERRAIN_MORPH
    shader.vertexShader =
      'uniform vec2 lavaMeshLod;\n' +
      shader.vertexShader.replace('void main() {', `${LAVA_FLOW_GLSL}\nvoid main() {`).replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
      {
        // Relief for a grid square's footprint (lavaLift): scales the sheet
        // cannot carry are averaged out before they alias, and the lift
        // never passes LAVA_PLATE_HEIGHT.
        float lavaView = length((modelViewMatrix * vec4(position, 1.0)).xyz);
        transformed += normalize(position) * lavaLift(position, detailTime, lavaView, depth, lavaMeshLod.y) * ${LAVA_PLATE_HEIGHT.toFixed(6)};
      }`,
      )
    shader.fragmentShader =
      'float lavaHeat = 0.0;\nfloat lavaCrust = 1.0;\nfloat lavaLane = 0.0;\nfloat lavaGlowing = 0.0;\n' +
      shader.fragmentShader.replace('void main() {', `${LAVA_FLOW_GLSL}\nvoid main() {`)
    // The crust takes little of the sky's orange fill and half the sun:
    // under a molten world's light a dark rock still read as rust.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= mix(0.25, 1.0, lavaGlowing);
      reflectedLight.directDiffuse *= mix(0.5, 1.0, lavaGlowing);`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `#include <normal_fragment_maps>
      {
        // A pixel's footprint worked out, not read from the screen: the
        // distance over how squarely the sea faces the eye. The relief is
        // differentiated below, so it must not hold a screen derivative.
        float lavaDistance = length(vViewPosition);
        vec3 lavaEye = vViewPosition / max(lavaDistance, 1e-6);
        float lavaFacing = max(abs(dot(normalize(normal), lavaEye)), 0.25);
        float lavaFoot = lavaDistance * ${LAVA_PIXEL_ANGLE.toFixed(6)} / lavaFacing;
        vec4 lavaField = lavaSurface(vDetailPosition, detailTime, lavaFoot);
        lavaHeat = lavaField.x;
        lavaCrust = lavaField.z;
        lavaLane = lavaField.w;
        // Lit as the relief the vertices were raised by (a little more, for
        // the finer scales the grid cannot carry): its screen slope over
        // the screen's step in position, so a slope is a slope at any range.
        float lavaRelief = lavaField.y * ${(LAVA_PLATE_HEIGHT * 2.5).toFixed(6)} * (1.0 - smoothstep(0.3, 1.5, lavaDistance)) * smoothstep(0.0, 0.0008, v_depth);
        float lavaStep = max(length(dFdx(vViewPosition)) + length(dFdy(vViewPosition)), 1e-9) * 0.5;
        normal = detailBump(-vViewPosition, normal, vec2(dFdx(lavaRelief), dFdy(lavaRelief)) / lavaStep, faceDirection);
        // Cooled crust is dull rock; the melt is glossier, a lane most.
        roughnessFactor = mix(0.92, mix(roughnessFactor, 0.45, lavaLane), smoothstep(0.15, 0.7, lavaHeat));
      }`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      {
        // The glow is the heat's own ramp (black, dull red, orange, a
        // yellow core), tinted a little by the palette's emissive: the
        // palette alone made every hot pixel the same orange or pink.
        float lavaGain = max(max(totalEmissiveRadiance.r, totalEmissiveRadiance.g), max(totalEmissiveRadiance.b, 1e-4));
        vec3 lavaTint = totalEmissiveRadiance / lavaGain;
        totalEmissiveRadiance = lavaGlowColour(lavaHeat) * mix(vec3(1.0), lavaTint, 0.3) * lavaGain;
        lavaGlowing = smoothstep(0.15, 0.7, lavaHeat);
        // The crust is black basalt, a thicker raft a shade lighter and
        // greyer; lit as a pale rock with a glow everywhere, the sea read
        // as pink coral.
        vec3 lavaBasalt = vec3(0.022, 0.019, 0.018) * (0.75 + 0.5 * lavaCrust);
        diffuseColor.rgb = mix(lavaBasalt, diffuseColor.rgb, lavaGlowing);
      }`,
    )
  }
  material.customProgramCacheKey = () => 'planet-lava-detail'
  return material
}
