import type * as THREE from 'three'

import { Birds } from './birds'
import { Fish } from './fish'
import { Herds } from './herds'
import type { Scenery } from './scenery'

/** The animals that roam near the eye, where the composition draws them (scenery.ts). */
export interface Wildlife {
  readonly birds?: Birds
  readonly herds?: Herds
  readonly fish?: Fish
}

/**
 * Makes the herds, flocks and schools and adds them to the scene — or,
 * where the composition leaves wildlife out, makes nothing at all: no
 * instance buffers, no shader, nothing in the scene for `warmPrograms`
 * (warm.ts) to compile, and nothing for the frame to update.
 */
export function composeWildlife(scenery: Scenery, scene: THREE.Object3D): Wildlife {
  if (!scenery.wildlife) return {}
  const birds = new Birds()
  const herds = new Herds()
  const fish = new Fish()
  scene.add(birds.object, herds.object, fish.object)
  return { birds, herds, fish }
}
