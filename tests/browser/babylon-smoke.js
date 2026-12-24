import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3 } from '@babylonjs/core/Maths/math.color.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js'
import { createBabylonRuntime } from '../../src/babylon/runtime.js'
import { BabylonTemporalAA } from '../../src/babylon/temporal-aa.js'
import { BabylonBloom } from '../../src/babylon/bloom.js'
import { BabylonColorGrading } from '../../src/babylon/color-grading.js'
import { BabylonGlare } from '../../src/babylon/glare.js'
import { BabylonMotionBlur } from '../../src/babylon/motion-blur.js'
import { BabylonDepthOfField } from '../../src/babylon/depth-of-field.js'

const result = window.__babylonSmoke = { done: false, ok: false, errors: [] }
const requestedBackend = new URLSearchParams(location.search).get('backend') || 'webgpu'
let runtime
let engine
let scene
let temporalAA
let bloom
let colorGrading
let glare
let motionBlur
let depthOfField

try {
  const canvas = document.getElementById('renderCanvas')
  runtime = await createBabylonRuntime(canvas, undefined, {
    preferWebGPU: requestedBackend === 'webgpu',
    allowWebGL: requestedBackend !== 'webgpu',
    engineOptions: {
      antialias: false,
      adaptToDeviceRatio: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true
    }
  })
  if (runtime.backend !== requestedBackend) {
    throw new Error(`Requested ${requestedBackend}, but Babylon selected ${runtime.backend || 'no backend'}`)
  }

  engine = runtime.engine
  scene = runtime.scene
  const camera = runtime.camera
  scene.useRightHandedSystem = true
  scene.clearColor.set(0.035, 0.047, 0.063, 1)

  temporalAA = new BabylonTemporalAA(scene, camera)
  bloom = new BabylonBloom(scene, camera, { threshold: 0.78, weight: 0.18 })
  colorGrading = new BabylonColorGrading(scene, camera, engine)
  glare = new BabylonGlare(scene, camera, engine)
  motionBlur = new BabylonMotionBlur(scene, camera, engine)
  depthOfField = new BabylonDepthOfField(scene, camera, engine)

  const ambient = new HemisphericLight('smoke-ambient', new Vector3(0, 1, 0), scene)
  ambient.intensity = 0.8
  const sun = new DirectionalLight('smoke-sun', new Vector3(-0.4, -1, 0.25), scene)
  sun.intensity = 1.2

  const box = CreateBox('smoke-box', { size: 2 }, scene)
  box.position.y = 1
  const material = new StandardMaterial('smoke-material', scene)
  material.diffuseColor = new Color3(0.28, 0.48, 0.68)
  material.emissiveColor = new Color3(0.18, 0.22, 0.28)
  box.material = material

  bloom.update({ dusk: 0.4, rain: 0.1 })
  colorGrading.update({ dusk: 0.4, rain: 0.1, time: 1 })
  glare.update({
    lightPosition: { x: 0.78, y: 0.72 },
    lightDepth: 1,
    aspect: 960 / 540,
    dusk: 0.4,
    rain: 0.1
  })
  motionBlur.update({ speed: 72, enabled: true, aspect: 960 / 540 })
  depthOfField.update({
    enabled: true,
    focusDistance: 0.6,
    focusRange: 0.18,
    aperture: 0.45,
    aspect: 960 / 540
  })

  for (let frame = 0; frame < 8; frame++) runtime.render()

  result.ok = true
  result.backend = runtime.backend
  result.webgl2 = !!engine.getCaps().texelFetch
  result.prepass = !!scene.prePassRenderer
  result.temporalReprojection = temporalAA.pipeline.reprojectHistory === true
  result.temporalFallback = temporalAA.pipeline.reprojectHistory !== true &&
    temporalAA.pipeline.disableOnCameraMove === true
  result.depthTexture = !!depthOfField.depthRenderer.getDepthMap()
  result.stages = ['temporal-aa', 'bloom', 'color-grading', 'glare', 'motion-blur', 'depth-of-field']
} catch (error) {
  result.ok = false
  result.error = error?.stack || String(error)
} finally {
  try { temporalAA?.dispose() } catch (error) { result.errors.push(String(error)) }
  try { depthOfField?.dispose() } catch (error) { result.errors.push(String(error)) }
  try { motionBlur?.dispose() } catch (error) { result.errors.push(String(error)) }
  try { glare?.dispose() } catch (error) { result.errors.push(String(error)) }
  try { colorGrading?.dispose() } catch (error) { result.errors.push(String(error)) }
  try { bloom?.dispose() } catch (error) { result.errors.push(String(error)) }
  try { runtime?.dispose() } catch (error) { result.errors.push(String(error)) }
  result.done = true
}
