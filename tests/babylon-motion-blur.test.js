import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'
import { BabylonMotionBlur } from '../src/babylon/motion-blur.js'

function setup(options = {}) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const motionBlur = new BabylonMotionBlur(scene, camera, engine, options)
  return { engine, scene, camera, motionBlur }
}

test('creates an isolated motion-blur post-process', () => {
  const { engine, scene, motionBlur } = setup()
  assert.ok(motionBlur.pass)
  assert.equal(motionBlur.pass.name, 'strada-motion-blur')
  assert.ok(Effect.ShadersStore.stradaMotionBlurPixelShader.includes('accumulated'))
  motionBlur.dispose()
  scene.dispose()
  engine.dispose()
})

test('keeps blur disabled unless the source motion state enables it', () => {
  const { engine, scene, motionBlur } = setup()
  motionBlur.update({ speed: 110, enabled: false, aspect: 1.6 })
  assert.equal(motionBlur.options.enabled, false)
  assert.equal(motionBlur.options.aspect, 1.6)
  motionBlur.update({ speed: -115, enabled: true })
  assert.equal(motionBlur.options.enabled, true)
  assert.equal(motionBlur.options.speed, -115)
  motionBlur.dispose()
  scene.dispose()
  engine.dispose()
})

test('clamps motion-blur tuning and disposes idempotently', () => {
  const { engine, scene, motionBlur } = setup()
  motionBlur.setParameters({ intensity: 0.025, maxSpeed: 130, directionBias: 0.2, center: { x: 1.4, y: -0.2 } })
  assert.equal(motionBlur.options.intensity, 0.025)
  assert.equal(motionBlur.options.maxSpeed, 130)
  assert.equal(motionBlur.options.directionBias, 0.2)
  assert.deepEqual(motionBlur.options.center, { x: 1, y: 0 })
  motionBlur.setParameters({ intensity: 1, directionBias: 2 })
  assert.equal(motionBlur.options.intensity, 0.05)
  assert.equal(motionBlur.options.directionBias, 0.5)
  motionBlur.dispose()
  assert.equal(motionBlur.disposed, true)
  motionBlur.dispose()
  scene.dispose()
  engine.dispose()
})
