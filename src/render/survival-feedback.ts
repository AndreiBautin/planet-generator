import * as THREE from 'three'

import type { V3 } from '@/game/frame'
import { PIECE_SPECS, type PieceKind } from '@/game/items'
import { weather } from './weathered'

const heldMaterial = (color: number, roughness: number): THREE.MeshStandardMaterial => {
  const material = new THREE.MeshStandardMaterial({ color, roughness })
  weather(material, { rough: 0, mottle: 0.12, grain: 1.6, own: 0.08 })
  return material
}

export type HeldLook = 'hand' | 'axe' | 'pick' | 'dig' | 'build' | 'tk' | 'fire' | 'ice'

/** Small, reusable meshes: no lights, textures, timers, or per-frame allocations. */
export class SurvivalFeedback {
  readonly root = new THREE.Group()
  private readonly held = new THREE.Group()
  private readonly tool = new THREE.Group()
  private readonly palm = new THREE.Group()
  private readonly marker: THREE.Mesh
  private readonly orb: THREE.Mesh
  private readonly preview: THREE.LineSegments
  private readonly sparks = new THREE.Group()
  private readonly wood = heldMaterial(0x765036, 0.9)
  private readonly metal = heldMaterial(0x78858a, 0.65)
  private readonly skin = heldMaterial(0x526159, 0.85)
  private readonly glow = new THREE.MeshBasicMaterial({
    color: 0x94dfff,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
  })
  private readonly previewMaterial = new THREE.LineBasicMaterial({
    color: 0x85e8ae,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  })
  private readonly sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xe3cf94 })
  private readonly geometries: THREE.BufferGeometry[] = []
  private readonly facing = new THREE.Matrix4()
  private readonly eye = new THREE.Vector3()
  private readonly to = new THREE.Vector3()
  private readonly up = new THREE.Vector3(0, 1, 0)
  private swing = 1
  private burst = 1

  constructor() {
    const box = new THREE.BoxGeometry(1, 1, 1)
    const sphere = new THREE.IcosahedronGeometry(1, 1)
    const smooth = new THREE.SphereGeometry(1, 12, 8)
    const handle = new THREE.CylinderGeometry(0.022, 0.027, 0.55, 9)
    const ring = new THREE.TorusGeometry(0.07, 0.006, 4, 24)
    const edges = new THREE.EdgesGeometry(box)
    this.geometries.push(box, sphere, smooth, handle, ring, edges)
    const mesh = (
      parent: THREE.Group,
      material: THREE.Material,
      size: V3,
      at: V3,
      geometry: THREE.BufferGeometry = smooth,
    ): THREE.Mesh => {
      const m = new THREE.Mesh(geometry, material)
      m.scale.set(...size)
      m.position.set(...at)
      parent.add(m)
      return m
    }
    mesh(this.tool, this.wood, [1, 1, 1], [0, 0.1, 0], handle)
    mesh(this.tool, this.metal, [0.14, 0.09, 0.045], [0.06, 0.34, 0], sphere)
    // A curved glove silhouette, cuff, thumb and two joints per finger.
    mesh(this.palm, this.skin, [0.06, 0.075, 0.035], [0, 0, 0])
    mesh(this.palm, this.wood, [0.065, 0.055, 0.044], [0, -0.09, 0])
    mesh(this.palm, this.skin, [0.024, 0.05, 0.026], [-0.065, 0.005, -0.005]).rotation.z = -0.6
    for (let k = 0; k < 4; k += 1) {
      const x = -0.043 + k * 0.028
      const height = 0.095 - Math.abs(k - 1.3) * 0.008
      mesh(this.palm, this.skin, [0.014, 0.042, 0.017], [x, height, -0.005]).rotation.x = -0.3
      mesh(this.palm, this.skin, [0.013, 0.026, 0.016], [x, height + 0.047, -0.025]).rotation.x =
        -0.65
    }
    this.orb = new THREE.Mesh(sphere, this.glow)
    this.orb.scale.setScalar(0.045)
    this.orb.position.set(0, 0.21, -0.025)
    this.palm.add(this.orb)
    this.held.add(this.tool, this.palm)
    this.marker = new THREE.Mesh(ring, this.glow)
    this.marker.visible = false
    this.preview = new THREE.LineSegments(edges, this.previewMaterial)
    this.preview.visible = false
    for (let k = 0; k < 12; k += 1) {
      const spark = new THREE.Mesh(sphere, this.sparkMaterial)
      spark.scale.setScalar(0.025)
      this.sparks.add(spark)
    }
    this.sparks.visible = false
    this.root.add(this.held, this.marker, this.preview, this.sparks)
  }

  attempt(): void {
    this.swing = 0
  }

  confirm(at: V3): void {
    this.burst = 0
    this.sparks.position.set(...at)
  }

  build(kind?: PieceKind, at?: V3, yaw = 0, valid = true): void {
    this.preview.visible = kind !== undefined && at !== undefined
    if (kind === undefined || at === undefined) return
    const [w, h, d] = PIECE_SPECS[kind].size
    this.preview.scale.set(w + 0.015, h + 0.015, d + 0.015)
    this.preview.position.set(at[0], at[1] + h / 2, at[2])
    this.preview.rotation.y = yaw
    this.previewMaterial.color.setHex(valid ? 0x85e8ae : 0xef8d78)
  }

  update(
    eye: V3,
    dir: V3,
    look: HeldLook,
    hit: V3 | undefined,
    seconds: number,
    time: number,
    moving: number,
    reduced: boolean,
  ): void {
    this.swing = Math.min(1, this.swing + seconds * 3.5)
    this.burst = Math.min(1, this.burst + seconds * 2.8)
    this.eye.set(...eye)
    this.to.set(eye[0] + dir[0], eye[1] + dir[1], eye[2] + dir[2])
    this.facing.lookAt(this.eye, this.to, this.up)
    this.held.position.copy(this.eye)
    this.held.quaternion.setFromRotationMatrix(this.facing)
    const swing = reduced ? 0 : Math.sin(this.swing * Math.PI)
    const bob = reduced ? 0 : Math.sin(time * 8) * Math.min(0.015, moving * 0.004)
    this.tool.position.set(0.29 - swing * 0.18, -0.37 + bob + swing * 0.1, -0.6 - swing * 0.2)
    this.tool.rotation.set(-0.35 - swing * 1.2, 0, -0.2 + swing * 0.4)
    this.palm.position.set(0.28 - swing * 0.12, -0.3 + bob + swing * 0.06, -0.55 - swing * 0.15)
    this.palm.rotation.set(-0.25 - swing * 0.8, -0.15, -0.2)
    const usingTool = look === 'axe' || look === 'pick' || look === 'dig'
    this.tool.visible = usingTool
    this.palm.visible = !usingTool
    const head = this.tool.children[1]
    head?.scale.set(
      look === 'pick' ? 0.2 : look === 'dig' ? 0.09 : 0.14,
      look === 'dig' ? 0.14 : 0.09,
      0.045,
    )
    const power = look === 'tk' || look === 'fire' || look === 'ice'
    this.orb.visible = power
    this.glow.color.setHex(look === 'fire' ? 0xffa35c : look === 'tk' ? 0xc6a3ff : 0x94dfff)
    this.marker.visible = hit !== undefined && look !== 'build'
    if (hit !== undefined) {
      this.marker.position.set(...hit)
      this.marker.quaternion.copy(this.held.quaternion)
      this.marker.scale.setScalar(reduced ? 1 : 1 + Math.sin(time * 3) * 0.07)
    }
    this.sparks.visible = !reduced && this.burst < 1
    const t = this.burst
    this.sparks.children.forEach((spark, k) => {
      const a = k * 2.399963
      spark.position.set(
        Math.cos(a) * t * 0.5,
        Math.sin(k * 1.7) * t * 0.4 + t * 0.25 - t * t * 0.5,
        Math.sin(a) * t * 0.5,
      )
      spark.scale.setScalar(0.025 * (1 - t))
    })
  }

  dispose(): void {
    this.root.removeFromParent()
    for (const geometry of this.geometries) geometry.dispose()
    for (const material of [
      this.wood,
      this.metal,
      this.skin,
      this.glow,
      this.previewMaterial,
      this.sparkMaterial,
    ])
      material.dispose()
  }
}
