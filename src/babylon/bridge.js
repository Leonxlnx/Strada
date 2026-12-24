import { createBabylonRuntime } from './runtime.js'
import { createRoadMaterials, createBabylonRoadChunk, disposeBabylonRoadChunk } from './road.js'
import { createBabylonVehicleMirror, syncVehicleMirror, syncBabylonCamera } from './vehicle.js'
import {
  createBabylonLighting, syncBabylonLighting, registerBabylonShadowCasters,
  unregisterBabylonShadowCasters, createBabylonReflections, syncBabylonReflections,
  disposeBabylonLighting
} from './lighting.js'
import { BabylonEffects } from './effects.js'
import { BabylonBloom } from './bloom.js'
import { BabylonColorGrading } from './color-grading.js'
import { BabylonGlare } from './glare.js'
import { BabylonMotionBlur } from './motion-blur.js'
import { BabylonDepthOfField } from './depth-of-field.js'
import { BabylonTemporalAA } from './temporal-aa.js'

function projectSunToScreen(sourceCamera, sourceSun) {
  if (!sourceCamera?.matrixWorldInverse || !sourceCamera?.projectionMatrix || !sourceSun?.clone) {
    return null
  }
  const direction = sourceSun.clone().transformDirection(sourceCamera.matrixWorldInverse)
  const lightDepth = -direction.z
  direction.applyMatrix4(sourceCamera.projectionMatrix)
  return {
    lightPosition: { x: direction.x * 0.5 + 0.5, y: direction.y * 0.5 + 0.5 },
    lightDepth
  }
}

export class BabylonSceneBridge {
  constructor(canvas, options = {}) {
    this.canvas = canvas
    this.options = options
    this.runtime = null
    this.materials = null
    this.chunks = new Map()
    this.vehicle = null
    this.sourceVehicle = null
    this.lighting = null
    this.reflections = null
    this.effects = null
    this.bloom = null
    this.colorGrading = null
    this.glare = null
    this.motionBlur = null
    this.depthOfField = null
    this.temporalAA = null
    this.disposed = false
  }

  async initialize() {
    this.runtime = await createBabylonRuntime(this.canvas, undefined, this.options)
    const scene = this.runtime.scene
    // Babylon's TAA pipeline must be attached before the other post-processes.
    this.temporalAA = new BabylonTemporalAA(scene, this.runtime.camera, this.options.temporalAA)
    this.materials = createRoadMaterials(scene)
    this.lighting = createBabylonLighting(scene, this.options.lighting)
    this.reflections = createBabylonReflections(scene, this.materials, this.options.reflections)
    this.effects = new BabylonEffects(scene, this.options.effects)
    this.bloom = new BabylonBloom(scene, this.runtime.camera, this.options.bloom)
    this.colorGrading = new BabylonColorGrading(scene, this.runtime.camera, this.runtime.engine, this.options.colorGrading)
    this.glare = new BabylonGlare(scene, this.runtime.camera, this.runtime.engine, this.options.glare)
    this.motionBlur = new BabylonMotionBlur(scene, this.runtime.camera, this.runtime.engine, this.options.motionBlur)
    this.depthOfField = new BabylonDepthOfField(scene, this.runtime.camera, this.runtime.engine, this.options.depthOfField)
    return this
  }

  setRoadChunk(index, packets) {
    if (!this.runtime || this.disposed) return
    const previous = this.chunks.get(index)
    if (previous) {
      unregisterBabylonShadowCasters(this.lighting, previous)
      disposeBabylonRoadChunk(previous)
    }
    const chunk = createBabylonRoadChunk(this.runtime.scene, packets, {
      start: index,
      materials: this.materials
    })
    this.chunks.set(index, chunk)
    registerBabylonShadowCasters(this.lighting, chunk, true)
  }

  removeRoadChunk(index) {
    const chunk = this.chunks.get(index)
    if (!chunk) return
    unregisterBabylonShadowCasters(this.lighting, chunk)
    disposeBabylonRoadChunk(chunk)
    this.chunks.delete(index)
  }

  setVehicle(source) {
    if (!this.runtime || this.disposed || !source) return
    if (this.sourceVehicle === source && this.vehicle) return
    if (this.vehicle) {
      unregisterBabylonShadowCasters(this.lighting, this.vehicle)
      this.vehicle.dispose(false, false)
    }
    this.sourceVehicle = source
    this.vehicle = createBabylonVehicleMirror(this.runtime.scene, source)
    const paint = this.vehicle.metadata?.materials?.[0]
    if (paint && this.reflections?.probe?.cubeTexture) {
      paint.reflectionTexture = this.reflections.probe.cubeTexture
    }
    registerBabylonShadowCasters(this.lighting, this.vehicle, false)
  }

  syncFrame(sourceVehicle, sourceCamera, environment = {}) {
    if (!this.runtime || this.disposed) return
    this.setVehicle(sourceVehicle)
    if (this.vehicle) syncVehicleMirror(this.vehicle, sourceVehicle)
    syncBabylonCamera(this.runtime.camera, sourceCamera)
    syncBabylonLighting(this.lighting, environment.uniforms, this.runtime.camera)
    syncBabylonReflections(this.reflections, this.runtime.camera, this.chunks, this.vehicle)
    const dusk = environment.uniforms?.dusk?.value ?? environment.uniforms?.dusk ?? 0
    const projectedSun = projectSunToScreen(sourceCamera, environment.uniforms?.sun?.value)
    this.bloom?.update({ dusk, rain: environment.rain })
    this.colorGrading?.update({ dusk, rain: environment.rain, time: environment.time })
    this.glare?.update({
      ...projectedSun,
      aspect: sourceCamera?.aspect,
      dusk,
      rain: environment.rain
    })
    this.motionBlur?.update({
      speed: environment.speed,
      enabled: environment.motion,
      aspect: sourceCamera?.aspect
    })
    const far = environment.cameraFar
    const focusDistance = Number.isFinite(environment.lensFocus) && Number.isFinite(far) && far > 0
      ? environment.lensFocus / far
      : undefined
    this.depthOfField?.update({
      enabled: !!environment.still && Number.isFinite(environment.lensRadius) && environment.lensRadius > 0,
      focusDistance,
      aperture: environment.lensRadius,
      aspect: sourceCamera?.aspect
    })
    this.temporalAA?.update({ enabled: environment.temporalAA !== false })
    this.effects?.update({
      camera: this.runtime.camera,
      rain: environment.rain,
      time: environment.time,
      crashFx: environment.crashFx
    })
    this.runtime.render()
  }

  resize() {
    this.runtime?.resize()
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    for (const [index, chunk] of this.chunks) {
      unregisterBabylonShadowCasters(this.lighting, chunk)
      disposeBabylonRoadChunk(chunk)
      this.chunks.delete(index)
    }
    if (this.vehicle) {
      unregisterBabylonShadowCasters(this.lighting, this.vehicle)
      this.vehicle.dispose(false, false)
    }
    this.vehicle = null
    this.sourceVehicle = null
    this.effects?.dispose()
    this.effects = null
    this.temporalAA?.dispose()
    this.temporalAA = null
    this.depthOfField?.dispose()
    this.depthOfField = null
    this.motionBlur?.dispose()
    this.motionBlur = null
    this.glare?.dispose()
    this.glare = null
    this.bloom?.dispose()
    this.bloom = null
    this.colorGrading?.dispose()
    this.colorGrading = null
    disposeBabylonLighting(this.lighting, this.reflections)
    this.lighting = null
    this.reflections = null
    this.runtime?.dispose()
    this.runtime = null
  }
}
