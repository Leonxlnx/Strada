import test from 'node:test'
import assert from 'node:assert/strict'
import { createBabylonRuntime } from '../src/babylon/runtime.js'

function createBabylon({ webgpuSupported = true, webgpuFails = false } = {}) {
  const calls = []
  class Vector3 {
    constructor(x, y, z) { Object.assign(this, { x, y, z }) }
    static Zero() { return new Vector3(0, 0, 0) }
  }
  class Color4 {
    constructor(r, g, b, a) { Object.assign(this, { r, g, b, a }) }
  }
  class Scene {
    constructor(engine) { this.engine = engine; calls.push('scene:create') }
    render() { calls.push('scene:render') }
    dispose() { calls.push('scene:dispose') }
  }
  class FreeCamera {
    constructor(name, position, scene) { Object.assign(this, { name, position, scene }) }
    setTarget(target) { this.target = target }
  }
  class Engine {
    constructor(canvas, antialias, options) {
      Object.assign(this, { canvas, antialias, options })
      calls.push('webgl:create')
    }
    resize() { calls.push('resize') }
    dispose() { calls.push('webgl:dispose') }
  }
  class WebGPUEngine {
    static get IsSupportedAsync() { return Promise.resolve(webgpuSupported) }
    constructor(canvas, options) {
      Object.assign(this, { canvas, options })
      calls.push('webgpu:create')
    }
    async initAsync() {
      calls.push('webgpu:init')
      if (webgpuFails) throw new Error('WebGPU initialization failed')
    }
    resize() { calls.push('resize') }
    dispose() { calls.push('webgpu:dispose') }
  }
  return {
    calls,
    namespace: { Vector3, Color4, Scene, FreeCamera, Engine, WebGPUEngine }
  }
}

function canvasStub() {
  const listeners = new Map()
  return {
    listeners,
    addEventListener(name, callback) { listeners.set(name, callback) },
    removeEventListener(name) { listeners.delete(name) }
  }
}

test('prefers WebGPU and creates a Babylon scene and camera', async () => {
  const mock = createBabylon()
  const runtime = await createBabylonRuntime(canvasStub(), mock.namespace)

  assert.equal(runtime.backend, 'webgpu')
  assert.ok(runtime.scene)
  assert.equal(runtime.scene.activeCamera, runtime.camera)
  assert.deepEqual(mock.calls.slice(0, 3), ['webgpu:create', 'webgpu:init', 'scene:create'])

  runtime.render()
  runtime.resize()
  assert.ok(mock.calls.includes('scene:render'))
  assert.ok(mock.calls.includes('resize'))
  runtime.dispose()
  assert.ok(mock.calls.includes('scene:dispose'))
  assert.ok(mock.calls.includes('webgpu:dispose'))
})

test('falls back to Babylon WebGL when WebGPU is unsupported', async () => {
  const mock = createBabylon({ webgpuSupported: false })
  const runtime = await createBabylonRuntime(canvasStub(), mock.namespace)

  assert.equal(runtime.backend, 'webgl')
  assert.ok(mock.calls.includes('webgl:create'))
  runtime.dispose()
})

test('falls back to Babylon WebGL when WebGPU initialization fails', async () => {
  const mock = createBabylon({ webgpuFails: true })
  const runtime = await createBabylonRuntime(canvasStub(), mock.namespace)

  assert.equal(runtime.backend, 'webgl')
  assert.ok(mock.calls.includes('webgpu:dispose'))
  assert.ok(mock.calls.includes('webgl:create'))
  runtime.dispose()
})

test('reports unavailable rendering backends', async () => {
  const mock = createBabylon({ webgpuSupported: false })
  await assert.rejects(
    createBabylonRuntime(canvasStub(), { ...mock.namespace, Engine: undefined }),
    /No supported Babylon.js rendering backend/
  )
})

test('removes canvas listeners and releases resources on dispose', async () => {
  const canvas = canvasStub()
  const mock = createBabylon()
  const runtime = await createBabylonRuntime(canvas, mock.namespace)

  assert.ok(canvas.listeners.has('webglcontextlost'))
  runtime.dispose()
  assert.equal(canvas.listeners.size, 0)
  assert.equal(runtime.engine, null)
  assert.equal(runtime.scene, null)
  runtime.dispose()
})
