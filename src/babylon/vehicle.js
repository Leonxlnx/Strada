import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js'
import { Mesh } from '@babylonjs/core/Meshes/mesh.js'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'

const BabylonCore = { MeshBuilder, Mesh, TransformNode, VertexData, StandardMaterial, Color3, Vector3, Quaternion }

export function createVehicleProxy(scene, options = {}) {
  if (!scene) throw new TypeError('A Babylon scene is required')
  const B = options.BABYLON || BabylonCore
  const root = new B.TransformNode('strada-vehicle-proxy', scene)
  root.rotationQuaternion = B.Quaternion.Identity()

  const paint = new B.StandardMaterial('strada-proxy-paint', scene)
  paint.diffuseColor = new B.Color3(0.78, 0.12, 0.055)
  paint.specularColor = new B.Color3(0.55, 0.55, 0.55)
  const glass = new B.StandardMaterial('strada-proxy-glass', scene)
  glass.diffuseColor = new B.Color3(0.075, 0.12, 0.15)
  glass.specularColor = new B.Color3(0.7, 0.7, 0.7)
  const rubber = new B.StandardMaterial('strada-proxy-rubber', scene)
  rubber.diffuseColor = new B.Color3(0.025, 0.027, 0.03)

  const body = B.MeshBuilder.CreateBox('strada-proxy-body', { width: 1.82, height: 0.48, depth: 4.25 }, scene)
  body.position.y = 0.68
  body.material = paint
  body.parent = root

  const cabin = B.MeshBuilder.CreateBox('strada-proxy-cabin', { width: 1.52, height: 0.68, depth: 1.92 }, scene)
  cabin.position.set(0, 1.18, -0.18)
  cabin.material = glass
  cabin.parent = root

  const wheels = []
  for (const x of [-0.94, 0.94]) for (const z of [-1.36, 1.36]) {
    const wheel = B.MeshBuilder.CreateCylinder('strada-proxy-wheel', {
      diameter: 0.76, height: 0.28, tessellation: 16
    }, scene)
    wheel.rotation.z = Math.PI / 2
    wheel.position.set(x, 0.39, z)
    wheel.material = rubber
    wheel.parent = root
    wheels.push(wheel)
  }

  root.metadata = { kind: 'strada-babylon-vehicle-proxy', wheels, materials: [paint, glass, rubber] }
  return root
}

function attributeValues(attribute, size) {
  const values = new Float32Array(attribute.count * size)
  for (let i = 0; i < attribute.count; i++) {
    for (let axis = 0; axis < size; axis++) values[i * size + axis] = attribute[['getX', 'getY', 'getZ', 'getW'][axis]](i)
  }
  return values
}

function copyLocalTransform(target, source, B) {
  const p = source.position
  if (p) target.position.set(p.x, p.y, p.z)
  const q = source.quaternion
  if (q) {
    target.rotationQuaternion ||= B.Quaternion.Identity()
    target.rotationQuaternion.set(q.x, q.y, q.z, q.w)
  } else if (source.rotation) {
    target.rotation.set(source.rotation.x, source.rotation.y, source.rotation.z)
  }
  const scale = source.scale
  if (scale) target.scaling.set(scale.x, scale.y, scale.z)
}

function makeGeometryMesh(scene, source, name, material, B) {
  const geometry = source.geometry
  const position = geometry?.attributes?.position
  const index = geometry?.index
  if (!position || !index) return null

  const mesh = new B.Mesh(name, scene)
  const data = new B.VertexData()
  data.positions = attributeValues(position, 3)
  if (geometry.attributes.normal) data.normals = attributeValues(geometry.attributes.normal, 3)
  if (geometry.attributes.uv) data.uvs = attributeValues(geometry.attributes.uv, 2)
  data.indices = Array.from(index.array)
  data.applyToMesh(mesh, false)
  mesh.material = material
  mesh.isPickable = false
  return mesh
}

// Mirrors the real STRADA Motor shell and wheel geometry into Babylon.
// The original Three.js objects remain the owners of simulation and animation.
export function createBabylonVehicleMirror(scene, source, BABYLON = BabylonCore) {
  if (!scene || !source?.shell || !source?.rims) throw new TypeError('A STRADA Motor instance is required')
  const B = BABYLON
  const root = new B.TransformNode('strada-live-vehicle', scene)
  root.rotationQuaternion = B.Quaternion.Identity()

  const paint = new B.StandardMaterial('strada-live-vehicle-paint', scene)
  paint.diffuseColor = new B.Color3(0.39, 0.41, 0.45)
  paint.specularColor = new B.Color3(0.42, 0.42, 0.42)
  const rubber = new B.StandardMaterial('strada-live-vehicle-rubber', scene)
  rubber.diffuseColor = new B.Color3(0.025, 0.027, 0.03)

  const parts = []
  const shell = makeGeometryMesh(scene, source.shell, 'strada-live-vehicle-shell', paint, B)
  if (shell) {
    shell.parent = root
    parts.push({ source: source.shell, mesh: shell })
  }
  source.rims.forEach((wheel, index) => {
    const mesh = makeGeometryMesh(scene, wheel, 'strada-live-wheel-' + index, rubber, B)
    if (!mesh) return
    mesh.parent = root
    parts.push({ source: wheel, mesh })
  })

  root.metadata = { kind: 'strada-live-vehicle-mirror', source, parts, materials: [paint, rubber] }
  syncVehicleMirror(root, source, B)
  return root
}

export function syncVehicleMirror(root, source = root?.metadata?.source, BABYLON = BabylonCore) {
  if (!root || !source) return
  copyLocalTransform(root, source, BABYLON)
  for (const part of root.metadata?.parts || []) copyLocalTransform(part.mesh, part.source, BABYLON)
  const tint = source.params?.paintRGB?.value
  if (tint) root.metadata.materials[0].diffuseColor.set(tint.r, tint.g, tint.b)
}

export function syncVehicleProxy(proxy, source, BABYLON = BabylonCore) {
  if (!proxy || !source) return
  const p = source.position
  if (p) proxy.position.set(p.x, p.y, p.z)

  const q = source.quaternion
  if (q && proxy.rotationQuaternion) {
    proxy.rotationQuaternion.set(q.x, q.y, q.z, q.w)
  } else if (source.rotation) {
    proxy.rotation.set(source.rotation.x, source.rotation.y, source.rotation.z)
  }

  const wheels = proxy.metadata?.wheels || []
  const spin = source.userData?.wheelRotation ?? source.wheelRotation ?? 0
  for (const wheel of wheels) wheel.rotation.x = spin
}

export function syncBabylonCamera(camera, source, BABYLON = BabylonCore) {
  if (!camera || !source) return
  const p = source.position
  if (p) camera.position.set(p.x, p.y, p.z)
  const q = source.quaternion
  if (q) {
    camera.rotationQuaternion ||= BABYLON.Quaternion.Identity()
    camera.rotationQuaternion.set(q.x, q.y, q.z, q.w)
  } else if (source.rotation) {
    camera.rotation.set(source.rotation.x, source.rotation.y, source.rotation.z)
  }
  if (Number.isFinite(source.fov)) camera.fov = source.fov * Math.PI / 180
  if (Number.isFinite(source.near)) camera.minZ = source.near
  if (Number.isFinite(source.far)) camera.maxZ = source.far
}

export function updateFollowCamera(camera, vehicle, deltaSeconds, options = {}, BABYLON = BabylonCore) {
  if (!camera || !vehicle) return
  const B = BABYLON
  const distance = options.distance ?? 8.2
  const height = options.height ?? 3.25
  const lookAhead = options.lookAhead ?? 5.5
  const smoothing = options.smoothing ?? 8
  const dt = Math.max(0, Math.min(deltaSeconds || 0, 0.1))
  const alpha = 1 - Math.exp(-smoothing * dt)

  const forward = new B.Vector3(0, 0, 1)
  if (vehicle.rotationQuaternion) {
    forward.rotateByQuaternionToRef(vehicle.rotationQuaternion, forward)
  } else if (vehicle.rotation) {
    const yaw = vehicle.rotation.y
    forward.set(Math.sin(yaw), 0, Math.cos(yaw))
  }

  const target = vehicle.position.add(new B.Vector3(0, height * 0.55, 0))
  const desired = vehicle.position.subtract(forward.scale(distance))
  desired.y += height
  if (!camera.metadata?.followReady) {
    camera.position.copyFrom(desired)
    camera.metadata = { ...(camera.metadata || {}), followReady: true }
  } else {
    camera.position = B.Vector3.Lerp(camera.position, desired, alpha)
  }
  camera.setTarget(target.add(forward.scale(lookAhead)))
}
