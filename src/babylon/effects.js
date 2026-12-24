import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'

const B = { MeshBuilder, StandardMaterial, Color3, Vector3, Mesh }
const MAX_RAIN = 72
const MAX_SMOKE = 72
const MAX_SPARKS = 48

function makeMaterial(scene, name, color, alpha, B) {
  const material = new B.StandardMaterial(name, scene)
  material.diffuseColor = new B.Color3(color[0], color[1], color[2])
  material.emissiveColor = new B.Color3(color[0], color[1], color[2])
  material.specularColor = new B.Color3(0, 0, 0)
  material.disableLighting = true
  material.alpha = alpha
  material.backFaceCulling = false
  material.disableDepthWrite = true
  return material
}

function makeBillboards(scene, name, count, material, B, width = 0.08, height = 0.34) {
  return Array.from({ length: count }, (_, index) => {
    const mesh = B.MeshBuilder.CreatePlane(name + '-' + index, { width, height }, scene)
    mesh.material = material
    mesh.billboardMode = B.Mesh.BILLBOARDMODE_ALL ?? 7
    mesh.isPickable = false
    mesh.isVisible = false
    mesh.metadata = { poolIndex: index }
    return mesh
  })
}

export class BabylonEffects {
  constructor(scene, options = {}, BABYLON = B) {
    if (!scene) throw new TypeError('A Babylon scene is required')
    this.B = BABYLON
    this.scene = scene
    this.rainMaterial = makeMaterial(scene, 'strada-rain-material', [0.48, 0.58, 0.72], 0.43, BABYLON)
    this.smokeMaterial = makeMaterial(scene, 'strada-smoke-material', [0.16, 0.17, 0.18], 0.52, BABYLON)
    this.fireMaterial = makeMaterial(scene, 'strada-fire-material', [1, 0.28, 0.055], 0.82, BABYLON)
    this.sparkMaterial = makeMaterial(scene, 'strada-spark-material', [1, 0.72, 0.31], 0.9, BABYLON)
    this.rain = makeBillboards(scene, 'strada-rain-streak', options.rainCount ?? MAX_RAIN, this.rainMaterial, BABYLON, 0.018, 0.34)
    this.smoke = makeBillboards(scene, 'strada-crash-smoke', options.smokeCount ?? MAX_SMOKE, this.smokeMaterial, BABYLON, 0.45, 0.45)
    this.fire = makeBillboards(scene, 'strada-crash-fire', 20, this.fireMaterial, BABYLON, 0.28, 0.42)
    this.sparks = makeBillboards(scene, 'strada-crash-spark', options.sparkCount ?? MAX_SPARKS, this.sparkMaterial, BABYLON, 0.035, 0.16)
    this.disposed = false
    this.clock = 0
  }

  update({ camera, rain = 0, time = 0, crashFx = null } = {}) {
    if (this.disposed) return
    this.clock = Number.isFinite(time) ? time : this.clock
    const eye = camera?.position || this.B.Vector3.Zero()
    const wet = Math.max(0, Math.min(1, rain || 0))
    for (let i = 0; i < this.rain.length; i++) {
      const mesh = this.rain[i]
      const seed = i * 17.173
      if (wet <= 0.008) { mesh.isVisible = false; continue }
      const phase = (this.clock * (8 + (i % 7)) + seed) % 13
      mesh.position.set(
        eye.x + Math.sin(seed * 0.17) * 10,
        eye.y + 6 - phase,
        eye.z + Math.cos(seed * 0.13) * 10
      )
      mesh.rotation.z = -0.12
      mesh.visibility = wet * 0.72
      mesh.isVisible = true
    }

    const clouds = crashFx?.plumes?.active || []
    const sparks = crashFx?.sparks?.active || []
    let smokeIndex = 0, fireIndex = 0, sparkIndex = 0
    for (const particle of clouds) {
      if (particle.age < 0 || particle.age >= particle.life) continue
      const flame = !!particle.flame || particle.kind === 'flash'
      const pool = flame ? this.fire : this.smoke
      const index = flame ? fireIndex++ : smokeIndex++
      if (index >= pool.length) continue
      const mesh = pool[index]
      const age = Math.max(0, particle.age / Math.max(0.001, particle.life))
      const size = Math.max(0.015, particle.radius * (0.28 + age * (flame ? 0.18 : 0.76)))
      mesh.position.copyFrom(particle.p)
      mesh.scaling.set(size * (particle.aspect || 1), size, 1)
      mesh.rotation.z = particle.angle || 0
      mesh.visibility = Math.max(0, Math.min(1, (particle.opacity ?? 0.7) * (1 - age) * (flame ? 0.9 : 0.8)))
      mesh.isVisible = mesh.visibility > 0.015
    }
    for (const mesh of this.smoke.slice(smokeIndex)) mesh.isVisible = false
    for (const mesh of this.fire.slice(fireIndex)) mesh.isVisible = false

    for (const particle of sparks) {
      if (particle.age < 0 || particle.age >= particle.life) continue
      if (sparkIndex >= this.sparks.length) break
      const mesh = this.sparks[sparkIndex++]
      mesh.position.copyFrom(particle.p)
      const size = Math.max(0.008, particle.radius * (1 - particle.age / particle.life))
      mesh.scaling.set(size, size * 2.2, 1)
      mesh.visibility = Math.max(0, 1 - particle.age / particle.life)
      mesh.isVisible = true
    }
    for (const mesh of this.sparks.slice(sparkIndex)) mesh.isVisible = false
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const pool of [this.rain, this.smoke, this.fire, this.sparks]) {
      for (const mesh of pool) mesh.dispose()
    }
    for (const material of [this.rainMaterial, this.smokeMaterial, this.fireMaterial, this.sparkMaterial]) material.dispose()
  }
}
