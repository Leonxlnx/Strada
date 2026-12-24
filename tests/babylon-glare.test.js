import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'
import { BabylonGlare } from '../src/babylon/glare.js'

function setup(options = {}) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const glare = new BabylonGlare(scene, camera, engine, options)
  return { engine, scene, camera, glare }
}

test('creates an isolated radial glare post-process and registers its shader', () => {
  const { engine, scene, glare } = setup()
  assert.ok(glare.pass)
  assert.equal(glare.pass.name, 'strada-glare')
  assert.ok(Effect.ShadersStore.stradaGlarePixelShader.includes('for (int i = 0; i < 16; i++)'))
  glare.dispose()
  scene.dispose()
  engine.dispose()
})

test('tracks projected sun position, visibility, aspect, dusk and rain safely', () => {
  const { engine, scene, glare } = setup()
  glare.update({
    lightPosition: { x: 0.82, y: 0.64 },
    lightDepth: 0.8,
    aspect: 1.7,
    dusk: 1.4,
    rain: -0.2
  })
  assert.deepEqual(glare.options.lightPosition, { x: 0.82, y: 0.64 })
  assert.equal(glare.options.lightValid, 1)
  assert.equal(glare.options.aspect, 1.7)
  assert.equal(glare.options.dusk, 1)
  assert.equal(glare.options.rain, 0)
  glare.update({ lightDepth: 0.1, dusk: 0.25, rain: 0.5 })
  assert.equal(glare.options.lightValid, 0)
  assert.equal(glare.options.dusk, 0.25)
  assert.equal(glare.options.rain, 0.5)
  glare.dispose()
  scene.dispose()
  engine.dispose()
})

test('supports glare tuning and idempotent disposal', () => {
  const { engine, scene, glare } = setup()
  glare.setParameters({ intensity: 0.35, threshold: 0.84, decay: 0.88 })
  assert.equal(glare.options.intensity, 0.35)
  assert.equal(glare.options.threshold, 0.84)
  assert.equal(glare.options.decay, 0.88)
  glare.setParameters({ intensity: 9, threshold: -1, decay: 2 })
  assert.equal(glare.options.intensity, 2)
  assert.equal(glare.options.threshold, 0)
  assert.equal(glare.options.decay, 1)
  glare.dispose()
  assert.equal(glare.disposed, true)
  glare.dispose()
  scene.dispose()
  engine.dispose()
})
