import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'

const BabylonCore = { Mesh, TransformNode, VertexData, StandardMaterial, Color3 }

const palette = {
  road: [0.105, 0.118, 0.128],
  hill: [0.245, 0.285, 0.225],
  hard: [0.37, 0.385, 0.39],
  sign: [0.72, 0.735, 0.70],
  stream: [0.095, 0.29, 0.36]
}

export function createRoadMaterials(scene, overrides = {}, BABYLON = BabylonCore) {
  const materials = {}
  for (const [name, rgb] of Object.entries(palette)) {
    const material = new BABYLON.StandardMaterial('strada-' + name, scene)
    material.diffuseColor = new BABYLON.Color3(...rgb)
    material.specularColor = new BABYLON.Color3(name === 'road' ? 0.16 : 0.08, name === 'road' ? 0.16 : 0.08, name === 'road' ? 0.16 : 0.08)
    material.specularPower = name === 'road' ? 72 : 28
    material.backFaceCulling = false
    materials[name] = material
  }
  return Object.assign(materials, overrides)
}

export function createBabylonRoadChunk(scene, data, options = {}) {
  if (!scene) throw new TypeError('A Babylon scene is required')
  if (!Array.isArray(data)) throw new TypeError('Road chunk data must be an array')

  const BABYLON = options.BABYLON || BabylonCore
  const root = new BABYLON.TransformNode('strada-road-' + (options.start ?? 0), scene)
  root.metadata = { kind: 'strada-road-chunk', start: options.start ?? 0 }
  const materials = options.materials || createRoadMaterials(scene, {}, BABYLON)

  for (const item of data) {
    const packet = item?.packet
    if (!packet?.position || !packet?.index) continue

    const mesh = new BABYLON.Mesh('strada-' + item.name, scene)
    const vertexData = new BABYLON.VertexData()
    vertexData.positions = packet.position
    vertexData.indices = packet.index
    if (packet.normal) vertexData.normals = packet.normal
    if (packet.uv) vertexData.uvs = packet.uv
    vertexData.applyToMesh(mesh, false)

    mesh.material = materials[item.name] || materials.hard || null
    mesh.parent = root
    mesh.isPickable = false
    mesh.metadata = {
      kind: 'strada-road-surface',
      surface: item.name,
      rails: packet.rails || null,
      endNodes: packet.endNodes || null,
      worksCount: packet.far ?? null
    }
  }

  return root
}

export function disposeBabylonRoadChunk(root, disposeMaterials = false) {
  if (!root) return
  root.getChildMeshes?.().forEach(mesh => {
    mesh.geometry?.dispose?.()
    mesh.dispose?.(false, false)
  })
  root.dispose?.(false, disposeMaterials)
}
