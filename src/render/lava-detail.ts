import * as THREE from 'three'

import { LAVA_PLATE_HEIGHT, MORPH_DECLARE, TERRAIN_MORPH, passThrough } from './detail'
import { LAVA_FLOW_GLSL, LAVA_PIXEL_ANGLE } from './lava-flow'

/**
 * Lava: one material field (`lavaSurface`, lava-flow.ts) carried on a slow,
 * uneven current: black rafts of cooled crust split by seams, dull red melt
 * open between rafts, hot orange-to-yellow lanes running along the
 * current's own streamlines with cooler folds riding on them. The vertices
 * are raised by its height, the normals bent by the same height, and the
 * paint and glow read from its heat and crust, with separate filters for
 * the mesh and the pixels. A finer carried cooling film modulates the glow
 * and normals below the mesh scale; it never displaces geometry.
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
    shader.uniforms.terrainMorphLod = TERRAIN_MORPH
    shader.vertexShader =
      MORPH_DECLARE +
      'uniform vec2 lavaMeshLod;\nattribute float coarseDepth;\n' +
      shader.vertexShader
        .replace(
          'void main() {',
          `${LAVA_FLOW_GLSL}\nvoid main() {
        float lavaShoreDepth = mix(depth, coarseDepth, terrainMorphAt(position));`,
        )
        .replace('v_depth = depth;', 'v_depth = lavaShoreDepth;')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
      {
        // Relief for a grid square's footprint (lavaLift): scales the sheet
        // cannot carry are averaged out before they alias, and the lift
        // never passes LAVA_PLATE_HEIGHT.
        float lavaView = length((modelViewMatrix * vec4(position, 1.0)).xyz);
        transformed += normalize(position) * lavaLift(position, detailTime, lavaView, lavaShoreDepth, lavaMeshLod.y) * ${LAVA_PLATE_HEIGHT.toFixed(6)};
      }`,
        )
    shader.fragmentShader =
      'float lavaHeat = 0.0;\nfloat lavaHeight = 0.0;\nfloat lavaCrust = 1.0;\nfloat lavaLane = 0.0;\nfloat lavaGlowing = 0.0;\nfloat lavaFilm = 0.5;\n' +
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
        // Fine wrinkled film carried by the same current. The broad pool
        // can be fully open; it still needs cooling detail on its surface.
        // Keep this below the mesh's scale and fade it by pixel footprint.
        float lavaFilmSeen = lavaSeen(lavaFoot * 9000.0);
        if (lavaFilmSeen > 0.0) {
          vec3 filmA;
          vec3 filmB;
          float filmPhase = detailNoise(vDetailPosition * 3.0 + 41.0);
          float filmLane;
          float filmStream;
          vec3 filmVelocity = lavaCurrent(vDetailPosition, filmLane, filmStream).xyz;
          float filmBlend = lavaTier(vDetailPosition, filmVelocity, detailTime, 6.0, filmPhase, 0.5, filmA, filmB);
          // The stream's gradient is at most 21.305. With 157 on all
          // three axes, the total sample scale stays below the 9000 gate:
          // 3200 + 1.733 * 157 * 21.305 < 9000 (1.733 bounds root three).
          float filmStreak = filmStream * 157.0;
          float filmOne = detailNoise(lavaTurn(filmA) * 3200.0 + (19.0 + filmStreak));
          float filmTwo = detailNoise(lavaTurn(filmB) * 3200.0 + (19.0 + filmStreak));
          lavaFilm = mix(0.5, mix(filmOne, filmTwo, filmBlend), lavaFilmSeen);
        }
        // Lit as the relief the vertices were raised by (a little more, for
        // the finer scales the grid cannot carry): its screen slope over
        // the screen's step in position, so a slope is a slope at any range.
        lavaHeight = lavaField.y;
        // World height, a little above the vertex lift so finer scales the
        // grid cannot carry still catch the sun. Shore fade matches lavaLift.
        // The scalar itself holds no screen derivative; the slope below is
        // one derivative of that scalar over the pixel's world length.
        float lavaRelief = lavaHeight * ${(LAVA_PLATE_HEIGHT * 2.5).toFixed(6)} * (1.0 - smoothstep(0.3, 1.5, lavaDistance)) * smoothstep(0.0, 0.0008, v_depth);
        lavaRelief += (lavaFilm - 0.5) * 0.000025 * smoothstep(0.0, 0.0008, v_depth);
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
        float lavaGain = min(lavaGainRaw, 0.85);
        float lavaHeatIn = clamp(lavaHeat, 0.0, 1.0);
        float lavaSkin = clamp(lavaCrust, 0.0, 1.0);
        float lavaFold = clamp(lavaHeight, 0.0, 1.0);
        // The field already shapes torn skin, ropes and exposed melt. Keep
        // that heat contrast: reshaping it here a second time erased the
        // narrow orange cracks. Only a little shading by the carried fold.
        // A fresh pool also grows a thin moving skin. The field's crust
        // already carries that grain, even where the broad opening is one:
        // make it occlude the glow instead of losing it under emission.
        float lavaNearFilm = 1.0 - smoothstep(0.02, 0.12, length(vViewPosition));
        float lavaVeil = smoothstep(0.21, 0.29, lavaSkin) * (1.0 - smoothstep(0.30, 0.45, lavaSkin)) * lavaNearFilm;
        float lavaExposure = mix(1.0, 0.28, lavaVeil);
        float lavaFilmExposure = 0.62 + 0.38 * smoothstep(0.15, 0.85, lavaFilm);
        float lavaCore = clamp(lavaHeatIn * lavaExposure * (0.86 + 0.14 * lavaFold) * lavaFilmExposure, 0.0, 1.0);
        float lavaShade = clamp(0.78 + 0.28 * (lavaFold - 0.5) + 0.16 * (0.5 - lavaSkin), 0.62, 1.12);
        totalEmissiveRadiance = lavaGlowColour(lavaCore) * mix(vec3(1.0), lavaTint, 0.2) * lavaGain * lavaShade;
        lavaGlowing = smoothstep(0.28, 0.82, lavaHeatIn);
        // Dark basalt. The material colour is only brought back in the hot
        // cores, and dimmed, so a glowing mask does not repaint the sea orange.
        vec3 lavaBasalt = vec3(0.045, 0.042, 0.039) * (0.45 + 0.9 * lavaSkin) * (0.88 + 0.2 * lavaFold);
        diffuseColor.rgb = mix(lavaBasalt, diffuseColor.rgb * 0.4, lavaGlowing);
      }`,
    )
  }
  material.customProgramCacheKey = () => 'planet-lava-detail'
  return material
}
