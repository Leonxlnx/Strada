import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js'
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'

const B = { HemisphericLight, DirectionalLight, ShadowGenerator, ReflectionProbe, Vector3, Color3 }

export function createBabylonLighting(scene, options = {}, BABYLON = B) {
  if (!scene) throw new TypeError('A Babylon scene is required')
  const ambient = scene.lights?.find(light => light.name === 'strada-ambient-light') ||
    new BABYLON.HemisphericLight('strada-ambient-light', new BABYLON.Vector3(0, 1, 0), scene)
  const sun = scene.lights?.find(light => light.name === 'strada-sun-light') ||
    new BABYLON.DirectionalLight('strada-sun-light', new BABYLON.Vector3(-0.42, -1, 0.28), scene)

  ambient.intensity = options.ambientIntensity ?? 0.72
  ambient.groundColor = new BABYLON.Color3(0.19, 0.22, 0.27)
  sun.intensity = options.sunIntensity ?? 0.86
  sun.position = new BABYLON.Vector3(0, 180, 0)
  // STRADA's stable sun atlas covers roughly a 110-unit corridor. Keep the
  // Babylon shadow camera local to the driving camera instead of using an
  // effectively infinite directional-light frustum.
  sun.shadowFrustumSize = options.shadowFrustumSize ?? 120
  sun.shadowMinZ = options.shadowMinZ ?? 1
  sun.shadowMaxZ = options.shadowMaxZ ?? 260

  const shadows = new BABYLON.ShadowGenerator(options.shadowMapSize ?? 2048, sun)
  shadows.useBlurExponentialShadowMap = true
  shadows.blurScale = options.blurScale ?? 2
  shadows.blurKernel = options.blurKernel ?? 12
  shadows.bias = options.bias ?? 0.0005
  shadows.normalBias = options.normalBias ?? 0.025
  shadows.darkness = options.darkness ?? 0.34
  shadows.forceBackFacesOnly = false

  return { scene, ambient, sun, shadows, casters: new Set(), disposed: false }
}

export function syncBabylonLighting(rig, source = {}, camera) {
  if (!rig || rig.disposed) return
  const sun = source.sun?.value || source.sun
  const key = source.keyLight?.value || source.keyLight
  const bounce = source.bounce?.value || source.bounce
  const mist = source.mist?.value || source.mist
  if (sun) {
    rig.sun.direction.set(-sun.x, -sun.y, -sun.z)
    const origin = camera?.position || Vector3.Zero()
    rig.sun.position.set(origin.x + sun.x * 180, origin.y + sun.y * 180, origin.z + sun.z * 180)
  }
  if (key) {
    rig.sun.diffuse.set(key.x, key.y, key.z)
    // The source vectors already contain the intended RGB energy. Scaling
    // both the colour and intensity by their average darkens the scene twice.
    rig.sun.intensity = 1
  }
  if (bounce) {
    rig.ambient.diffuse.set(bounce.x, bounce.y, bounce.z)
    rig.ambient.intensity = 1
  }
  if (mist) rig.ambient.groundColor.set(mist.x * 0.34, mist.y * 0.34, mist.z * 0.34)
}

export function registerBabylonShadowCasters(rig, root, receive = true) {
  if (!rig || rig.disposed || !root) return
  const meshes = root.getChildMeshes?.(false) || []
  for (const mesh of meshes) {
    if (receive) mesh.receiveShadows = true
    if (rig.casters.has(mesh)) continue
    rig.shadows.addShadowCaster(mesh, false)
    rig.casters.add(mesh)
  }
}

export function unregisterBabylonShadowCasters(rig, root) {
  if (!rig || !root) return
  const meshes = root.getChildMeshes?.(false) || []
  for (const mesh of meshes) {
    if (!rig.casters.delete(mesh)) continue
    rig.shadows.removeShadowCaster(mesh, false)
  }
}

export function createBabylonReflections(scene, materials = {}, options = {}, BABYLON = B) {
  if (!scene) throw new TypeError('A Babylon scene is required')
  const probe = new BABYLON.ReflectionProbe('strada-reflection-probe', options.size ?? 256, scene, false)
  probe.refreshRate = options.refreshRate ?? 2
  probe.renderList = []
  // BaseTexture.level belongs to the shared cube texture, not to an
  // individual material. Set it once so assigning the probe to another
  // material cannot silently change every surface's reflection strength.
  probe.cubeTexture.level = options.level ?? 0.16
  for (const material of Object.values(materials)) {
    if (material) material.reflectionTexture = probe.cubeTexture
  }
  return { probe, materials, disposed: false }
}

export function syncBabylonReflections(reflections, camera, chunks, vehicle) {
  if (!reflections || reflections.disposed) return
  const list = reflections.probe.renderList || (reflections.probe.renderList = [])
  list.length = 0
  // The original environment probe follows the vehicle, not the chase
  // camera. This keeps nearby road and landscape reflections spatially stable.
  for (const root of chunks?.values?.() || []) {
    for (const mesh of root.getChildMeshes?.(false) || []) list.push(mesh)
  }
  if (vehicle?.position) {
    reflections.probe.position.copyFrom(vehicle.position)
    reflections.probe.position.y += 1.224
  } else if (camera?.position) {
    reflections.probe.position.copyFrom(camera.position)
  }
}

export function disposeBabylonLighting(rig, reflections) {
  if (reflections && !reflections.disposed) {
    reflections.disposed = true
    reflections.probe.dispose()
  }
  if (rig && !rig.disposed) {
    rig.disposed = true
    rig.shadows.dispose()
    rig.casters.clear()
  }
}
