import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'
import { BabylonDepthOfField } from '../src/babylon/depth-of-field.js'

function setup(options = {}) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const depthRenderer = options.depthRenderer || { getDepthMap: () => ({ name: 'test-depth-map' }) }
  const depthOfField = new BabylonDepthOfField(scene, camera, engine, { ...options, depthRenderer })
  return { engine, scene, camera, depthRenderer, depthOfField }
}

test('creates a depth-aware post-process using the supplied depth texture provider', () => {
  const { engine, scene, depthRenderer, depthOfField } = setup()
  assert.ok(depthOfField.pass)
  assert.equal(depthOfField.pass.name, 'strada-depth-of-field')
  assert.equal(depthOfField.depthRenderer, depthRenderer)
  assert.ok(Effect.ShadersStore.stradaDepthOfFieldPixelShader.includes('depthSampler'))
  depthOfField.dispose()
  scene.dispose()
  engine.dispose()
})

test('creates and releases a scene-owned depth renderer', () => {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('owned-depth-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  let disabled = false
  const depthRenderer = { getDepthMap: () => ({ name: 'owned-depth-map' }) }
  scene.enableDepthRenderer = requestedCamera => {
    assert.equal(requestedCamera, camera)
    return depthRenderer
  }
  scene.disableDepthRenderer = requestedCamera => {
    assert.equal(requestedCamera, camera)
    disabled = true
  }
  const depthOfField = new BabylonDepthOfField(scene, camera, engine)
  assert.equal(depthOfField.ownsDepthRenderer, true)
  depthOfField.dispose()
  assert.equal(disabled, true)
  scene.dispose()
  engine.dispose()
})

test('enables depth of field only when the source lens requests an aperture', () => {
  const { engine, scene, depthOfField } = setup()
  depthOfField.update({ enabled: false, focusDistance: 0.4, focusRange: 0.2, aperture: 0.8, aspect: 1.6 })
  assert.equal(depthOfField.options.enabled, false)
  assert.equal(depthOfField.options.focusDistance, 0.4)
  assert.equal(depthOfField.options.focusRange, 0.2)
  assert.equal(depthOfField.options.aperture, 0.8)
  assert.equal(depthOfField.options.aspect, 1.6)
  depthOfField.update({ enabled: true })
  assert.equal(depthOfField.options.enabled, true)
  depthOfField.dispose()
  scene.dispose()
  engine.dispose()
})

test('clamps optical parameters and disposes idempotently', () => {
  const { engine, scene, depthOfField } = setup()
  depthOfField.setParameters({ focusRange: 0, aperture: 2, maxBlurPixels: 30 })
  assert.equal(depthOfField.options.focusRange, 0.001)
  assert.equal(depthOfField.options.aperture, 1)
  assert.equal(depthOfField.options.maxBlurPixels, 16)
  depthOfField.dispose()
  assert.equal(depthOfField.disposed, true)
  depthOfField.dispose()
  scene.dispose()
  engine.dispose()
})
