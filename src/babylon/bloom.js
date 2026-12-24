import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js'

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

export class BabylonBloom {
  constructor(scene, camera, options = {}) {
    if (!scene || !camera) {
      throw new TypeError('A Babylon scene and camera are required')
    }

    this.options = {
      threshold: options.threshold ?? 0.78,
      weight: options.weight ?? 0.22,
      kernel: options.kernel ?? 48,
      scale: options.scale ?? 0.5,
      duskBoost: options.duskBoost ?? 0.12,
      rainReduction: options.rainReduction ?? 0.16
    }
    this.disposed = false
    this.baseWeight = this.options.weight

    this.pipeline = new DefaultRenderingPipeline(
      'strada-bloom-pipeline',
      true,
      scene,
      [camera],
      true
    )
    this.pipeline.samples = 1
    this.pipeline.fxaaEnabled = false
    this.pipeline.imageProcessingEnabled = false
    this.pipeline.chromaticAberrationEnabled = false
    this.pipeline.grainEnabled = false
    this.pipeline.depthOfFieldEnabled = false
    this.pipeline.lensFlareEnabled = false
    this.pipeline.bloomEnabled = true
    this.applyParameters()
  }

  applyParameters() {
    this.pipeline.bloomThreshold = this.options.threshold
    this.pipeline.bloomWeight = this.options.weight
    this.pipeline.bloomKernel = this.options.kernel
    this.pipeline.bloomScale = this.options.scale
  }

  update({ dusk, rain } = {}) {
    if (this.disposed) return
    const duskValue = Number.isFinite(dusk) ? clamp(dusk, 0, 1) : 0
    const rainValue = Number.isFinite(rain) ? clamp(rain, 0, 1) : 0
    this.options.weight = clamp(
      this.baseWeight * (1 + this.options.duskBoost * duskValue) *
        (1 - this.options.rainReduction * rainValue),
      0,
      2
    )
    this.applyParameters()
  }

  setParameters(parameters = {}) {
    if (this.disposed) return
    for (const key of ['threshold', 'weight', 'kernel', 'scale', 'duskBoost', 'rainReduction']) {
      if (Number.isFinite(parameters[key])) this.options[key] = parameters[key]
    }
    this.baseWeight = this.options.weight
    this.applyParameters()
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.pipeline.dispose()
  }
}

