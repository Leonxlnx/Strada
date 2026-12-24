import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { BabylonTemporalAA } from '../src/babylon/temporal-aa.js'

function setup(options = {}) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const temporalAA = new BabylonTemporalAA(scene, camera, options)
  return { engine, scene, camera, temporalAA }
}

test('creates temporal accumulation and safely falls back when velocity MRT is unavailable', () => {
  const { engine, scene, temporalAA } = setup()
  assert.ok(temporalAA.pipeline)
  assert.equal(temporalAA.pipeline.name, 'strada-temporal-aa')
  assert.equal(temporalAA.pipeline.isEnabled, true)
  assert.equal(temporalAA.pipeline.samples, 8)
  assert.equal(temporalAA.pipeline.clampHistory, true)
  assert.equal(temporalAA.supportsVelocityPrepass, false)
  assert.equal(temporalAA.pipeline.reprojectHistory, false)
  assert.equal(temporalAA.pipeline.disableOnCameraMove, true)
  assert.equal(temporalAA.options.reprojectHistory, false)
  temporalAA.dispose()
  scene.dispose()
  engine.dispose()
})

test('enables velocity reprojection only when MRT and scene pre-pass are available', () => {
  const engine = new NullEngine()
  engine.createMultipleRenderTarget = () => ({})
  Object.defineProperty(engine.getCaps(), 'drawBuffersExtension', {
    value: true,
    configurable: true
  })
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const prePassRenderer = {}
  scene.enablePrePassRenderer = () => {
    scene.prePassRenderer = prePassRenderer
    return prePassRenderer
  }
  scene.disablePrePassRenderer = () => {
    scene.prePassRenderer = null
  }
  const temporalAA = new BabylonTemporalAA(scene, camera, { reprojectHistory: true })
  assert.equal(temporalAA.supportsVelocityPrepass, true)
  assert.equal(temporalAA.pipeline.reprojectHistory, true)
  assert.equal(temporalAA.pipeline.clampHistory, true)
  assert.equal(temporalAA.pipeline.disableOnCameraMove, false)
  temporalAA.dispose()
  scene.dispose()
  engine.dispose()
})

test('can enable and disable temporal accumulation without affecting the source renderer', () => {
  const { engine, scene, temporalAA } = setup()
  temporalAA.update({ enabled: false })
  assert.equal(temporalAA.pipeline.isEnabled, false)
  temporalAA.update({ enabled: true })
  assert.equal(temporalAA.pipeline.isEnabled, true)
  temporalAA.dispose()
  scene.dispose()
  engine.dispose()
})

test('clamps sample count and history factor and disposes idempotently', () => {
  const { engine, scene, temporalAA } = setup()
  temporalAA.setParameters({
    samples: 64,
    factor: 0.8,
    clampHistory: false,
    disableOnCameraMove: false
  })
  assert.equal(temporalAA.pipeline.samples, 32)
  assert.equal(temporalAA.pipeline.factor, 0.25)
  assert.equal(temporalAA.pipeline.clampHistory, false)
  assert.equal(temporalAA.pipeline.disableOnCameraMove, false)
  temporalAA.setParameters({ samples: 1, factor: 0 })
  assert.equal(temporalAA.pipeline.samples, 2)
  assert.equal(temporalAA.pipeline.factor, 0.01)
  temporalAA.dispose()
  assert.equal(temporalAA.disposed, true)
  temporalAA.dispose()
  scene.dispose()
  engine.dispose()
})
