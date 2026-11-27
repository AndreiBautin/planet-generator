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
 *
 * The sea material's emissive is the volcanic deep colour at intensity
 * 1.6, and `lavaGlowColour` is already an absolute radiance. Scaling the
 * ramp by that peak pushes the yellow stop past 3. AgX (exposure 1.15)
 * and the bloom pass (threshold 1) then turn a broad lane into a white
 * carpet. The tint is kept and the gain is capped here, not in the grade
 * or the palette. `detailBump` takes a geometric slope along the screen
 * axes of its position (the same contract as the creek), so the relief's
 * screen derivative is divided by the pixel's world step; a raw per-pixel
 * delta of this small height is flat.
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
      'float lavaHeat = 0.0;\nfloat lavaHeight = 0.0;\nfloat lavaCrust = 1.0;\nfloat lavaLane = 0.0;\nfloat lavaGlowing = 0.0;\n' +
      shader.fragmentShader.replace('void main() {', `${LAVA_FLOW_GLSL}\nvoid main() {`)
    // Cooled skin takes little of the orange fill and a fraction of the
    // sun, or the atmosphere turns basalt rust-brown. Specular stays small:
    // the sun is intensity 3.2, and a broad highlight on a smooth lane is
    // the white carpet once bloom picks it up.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `#include <lights_fragment_end>
      reflectedLight.indirectDiffuse *= mix(0.16, 0.45, lavaGlowing);
      reflectedLight.directDiffuse *= mix(0.38, 0.7, lavaGlowing);
      reflectedLight.directSpecular *= mix(0.12, 0.35, lavaGlowing);
      reflectedLight.indirectSpecular *= mix(0.08, 0.25, lavaGlowing);`,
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
        lavaHeight = lavaField.y;
        // World height, a little above the vertex lift so finer scales the
        // grid cannot carry still catch the sun. Shore fade matches lavaLift.
        // The scalar itself holds no screen derivative; the slope below is
        // one derivative of that scalar over the pixel's world length.
        float lavaRelief = lavaHeight * ${(LAVA_PLATE_HEIGHT * 2.5).toFixed(6)} * (1.0 - smoothstep(0.3, 1.5, lavaDistance)) * smoothstep(0.0, 0.0008, v_depth);
        float lavaStep = max(length(dFdx(vViewPosition)) + length(dFdy(vViewPosition)), 1e-9) * 0.5;
        vec2 lavaSlope = vec2(dFdx(lavaRelief), dFdy(lavaRelief)) / lavaStep * 3.5;
        float lavaSlopeLen = length(lavaSlope);
        lavaSlope *= 0.4 / max(0.4, lavaSlopeLen);
        normal = detailBump(-vViewPosition, normal, lavaSlope, faceDirection);
        // Cold skin stays rough. Melt is only a little smoother, so a lane
        // does not become a glossy sheet. 0.45 read as plastic on a flat normal.
        float lavaCool = 1.0 - smoothstep(0.2, 0.75, lavaHeat);
        float lavaSkinRough = clamp(0.93 + 0.07 * (1.0 - lavaCrust), 0.9, 1.0);
        float lavaMeltRough = mix(0.82, 0.7, clamp(lavaLane, 0.0, 1.0));
        roughnessFactor = mix(lavaMeltRough, lavaSkinRough, lavaCool);
      }`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#include <emissivemap_fragment>
      {
        // Tint from the palette, gain capped. The uncapped peak is the
        // material's emissiveIntensity on a full orange, and the ramp's
        // yellow stop times that peak saturates.
        float lavaGainRaw = max(max(totalEmissiveRadiance.r, totalEmissiveRadiance.g), max(totalEmissiveRadiance.b, 1e-4));
        vec3 lavaTint = totalEmissiveRadiance / lavaGainRaw;
        float lavaGain = min(lavaGainRaw, 0.36);
        float lavaHeatIn = clamp(lavaHeat, 0.0, 1.0);
        float lavaSkin = clamp(lavaCrust, 0.0, 1.0);
        float lavaFold = clamp(lavaHeight, 0.0, 1.0);
        float lavaStream = clamp(lavaLane, 0.0, 1.0);
        // A smoothstep contrast, then fold height and exposed melt, so a
        // lane that is one heat value still follows ropes instead of one stop.
        float lavaShaped = lavaHeatIn * lavaHeatIn * (3.0 - 2.0 * lavaHeatIn);
        float lavaCore = clamp(lavaShaped * (0.48 + 0.37 * lavaFold + 0.22 * lavaStream * (1.0 - lavaSkin)), 0.0, 1.0);
        float lavaShade = clamp(0.78 + 0.28 * (lavaFold - 0.5) + 0.16 * (0.5 - lavaSkin), 0.62, 1.12);
        totalEmissiveRadiance = lavaGlowColour(lavaCore) * mix(vec3(1.0), lavaTint, 0.2) * lavaGain * lavaShade;
        lavaGlowing = smoothstep(0.28, 0.82, lavaHeatIn);
        // Dark basalt. The material colour is only brought back in the hot
        // cores, and dimmed, so a glowing mask does not repaint the sea orange.
        vec3 lavaBasalt = vec3(0.016, 0.015, 0.014) * (0.45 + 0.9 * lavaSkin) * (0.88 + 0.2 * lavaFold);
        diffuseColor.rgb = mix(lavaBasalt, diffuseColor.rgb * 0.4, lavaGlowing);
      }`,
    )
  }
  material.customProgramCacheKey = () => 'planet-lava-detail'
  return material
}
