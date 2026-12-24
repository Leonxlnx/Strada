import { Engine } from '@babylonjs/core/Engines/engine.js'
import { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js'

const BabylonCore = { Engine, WebGPUEngine, Scene, FreeCamera, Vector3, Color3, Color4, HemisphericLight, DirectionalLight }

export class BabylonRuntime {
  constructor(canvas, BABYLON, options = {}) {
    if (!canvas) throw new TypeError('A rendering canvas is required')
    if (!BABYLON?.Scene || !BABYLON?.FreeCamera || !BABYLON?.Vector3) {
      throw new TypeError('A compatible Babylon.js namespace is required')
    }

    this.canvas = canvas
    this.BABYLON = BABYLON
    this.options = options
    this.engine = null
    this.scene = null
    this.camera = null
    this.backend = null
    this.disposed = false
    this.listeners = []
    this.observers = []
  }

  async initialize() {
    if (this.engine) return this

    const { BABYLON, options } = this
    const preferWebGPU = options.preferWebGPU !== false
    const allowWebGL = options.allowWebGL !== false
    const engineOptions = {
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      preserveDrawingBuffer: false,
      ...(options.engineOptions || {})
    }

    let engine
    let webGPUError

    if (preferWebGPU && BABYLON.WebGPUEngine) {
      try {
        const supported = await BABYLON.WebGPUEngine.IsSupportedAsync
        if (supported) {
          engine = new BABYLON.WebGPUEngine(this.canvas, engineOptions)
          await engine.initAsync()
          this.backend = 'webgpu'
        }
      } catch (error) {
        webGPUError = error
        engine?.dispose()
        engine = null
      }
    }

    if (!engine && allowWebGL && BABYLON.Engine) {
      try {
        engine = new BABYLON.Engine(this.canvas, true, engineOptions)
        this.backend = 'webgl'
      } catch (error) {
        if (webGPUError) error.cause = webGPUError
        throw error
      }
    }

    if (!engine) {
      if (webGPUError) throw webGPUError
      throw new Error('No supported Babylon.js rendering backend is available')
    }

    this.engine = engine

    try {
      this.scene = new BABYLON.Scene(engine)
      this.scene.useRightHandedSystem = true
      this.scene.clearColor = new BABYLON.Color4(0.035, 0.047, 0.063, 1)

      this.camera = new BABYLON.FreeCamera(
        'strada-main-camera',
        new BABYLON.Vector3(0, 3, -8),
        this.scene
      )
      this.camera.setTarget(BABYLON.Vector3.Zero())
      this.camera.minZ = 0.08
      this.camera.maxZ = 6600
      this.camera.fov = 0.89
      this.scene.activeCamera = this.camera

      if (BABYLON.HemisphericLight) {
        this.ambientLight = new BABYLON.HemisphericLight('strada-ambient-light', new BABYLON.Vector3(0, 1, 0), this.scene)
        this.ambientLight.intensity = 0.86
        if (BABYLON.Color3) this.ambientLight.groundColor = new BABYLON.Color3(0.19, 0.22, 0.27)
      }
      if (BABYLON.DirectionalLight) {
        this.sunLight = new BABYLON.DirectionalLight('strada-sun-light', new BABYLON.Vector3(-0.42, -1, 0.28), this.scene)
        this.sunLight.intensity = 0.72
      }

      this.bindLifecycle()
      return this
    } catch (error) {
      this.dispose()
      throw error
    }
  }

  bindLifecycle() {
    const notifyLost = event => {
      this.options.onDeviceLost?.(event)
    }

    if (this.canvas?.addEventListener) {
      this.canvas.addEventListener('webglcontextlost', notifyLost)
      this.listeners.push(['webglcontextlost', notifyLost])
    }

    const lost = this.engine?.onContextLostObservable
    if (lost?.add) {
      const observer = lost.add(notifyLost)
      this.observers.push([lost, observer])
    }
  }

  render() {
    if (this.disposed) return
    this.scene?.render()
  }

  resize() {
    if (!this.disposed) this.engine?.resize?.()
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true

    for (const [event, listener] of this.listeners) {
      this.canvas?.removeEventListener?.(event, listener)
    }
    this.listeners.length = 0

    for (const [observable, observer] of this.observers) {
      observable.remove?.(observer)
    }
    this.observers.length = 0

    this.scene?.dispose()
    this.scene = null
    this.camera = null
    this.engine?.dispose()
    this.engine = null
  }
}

export async function createBabylonRuntime(canvas, BABYLON = BabylonCore, options = {}) {
  return new BabylonRuntime(canvas, BABYLON, options).initialize()
}
