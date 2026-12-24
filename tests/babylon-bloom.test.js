import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { BabylonBloom } from '../src/babylon/bloom.js'

function setup(options = {}) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const bloom = new BabylonBloom(scene, camera, options)
  return { engine, scene, camera, bloom }
}

test('creates an isolated bloom pipeline without enabling unrelated effects', () => {
  const { engine, scene, bloom } = setup()
  assert.ok(bloom.pipeline)
  assert.equal(bloom.pipeline.name, 'strada-bloom-pipeline')
  assert.equal(bloom.pipeline.bloomEnabled, true)
  assert.equal(bloom.pipeline.fxaaEnabled, false)
  assert.equal(bloom.pipeline.imageProcessingEnabled, false)
  assert.equal(bloom.pipeline.depthOfFieldEnabled, false)
  bloom.dispose()
  scene.dispose()
  engine.dispose()
})

test('adapts bloom energy to dusk and rain inputs', () => {
  const { engine, scene, bloom } = setup({ weight: 0.2 })
  bloom.update({ dusk: 1.5, rain: -0.5 })
  assert.ok(Math.abs(bloom.options.weight - 0.224) < 1e-12)
  bloom.update({ dusk: 0, rain: 1 })
  assert.ok(Math.abs(bloom.options.weight - 0.168) < 1e-12)
  bloom.dispose()
  scene.dispose()
  engine.dispose()
})

test('supports independent bloom tuning and idempotent disposal', () => {
  const { engine, scene, bloom } = setup()
  bloom.setParameters({ threshold: 0.82, weight: 0.31, kernel: 36, scale: 0.6 })
  assert.equal(bloom.pipeline.bloomThreshold, 0.82)
  assert.equal(bloom.pipeline.bloomWeight, 0.31)
  assert.equal(bloom.pipeline.bloomKernel, 36)
  assert.equal(bloom.pipeline.bloomScale, 0.6)
  bloom.dispose()
  assert.equal(bloom.disposed, true)
  bloom.dispose()
  scene.dispose()
  engine.dispose()
})
