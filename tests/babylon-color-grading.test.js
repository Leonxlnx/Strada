import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'
import {
  BabylonColorGrading, BABYLON_COLOR_GRADING_SHADER
} from '../src/babylon/color-grading.js'

function setup(options = {}) {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('test-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const grading = new BabylonColorGrading(scene, camera, engine, options)
  return { engine, scene, camera, grading }
}

test('creates an isolated Babylon color-grading post-process', () => {
  const { engine, scene, grading } = setup()
  assert.ok(grading.pass)
  assert.equal(grading.pass.name, 'strada-color-grading')
  assert.ok(Effect.ShadersStore.stradaColorGradingPixelShader.includes('uniform float contrast'))
  assert.ok(BABYLON_COLOR_GRADING_SHADER.includes('uniform float dusk'))
  grading.dispose()
  scene.dispose()
  engine.dispose()
})

test('updates dusk and rain inputs without changing the source renderer', () => {
  const { engine, scene, grading } = setup()
  grading.update({ dusk: 1.4, rain: -0.2, time: 12.5 })
  assert.equal(grading.options.dusk, 1)
  assert.equal(grading.options.rain, 0)
  assert.equal(grading.options.time, 12.5)
  grading.update({ dusk: 0.35, rain: 0.7 })
  assert.equal(grading.options.dusk, 0.35)
  assert.equal(grading.options.rain, 0.7)
  grading.dispose()
  scene.dispose()
  engine.dispose()
})

test('applies configurable grading uniforms and releases the pass', () => {
  const { engine, scene, grading } = setup({ contrast: 1.1, saturation: 0.9 })
  grading.setParameters({ exposure: 1.05, contrast: 1.2, saturation: 0.8, grain: 0.25 })
  const uniforms = {}
  grading.pass.onApplyObservable.notifyObservers({
    setFloat(name, value) { uniforms[name] = value }
  })
  assert.equal(uniforms.exposure, 1.05)
  assert.equal(uniforms.contrast, 1.2)
  assert.equal(uniforms.saturation, 0.8)
  assert.equal(uniforms.grain, 0.25)
  grading.dispose()
  assert.equal(grading.disposed, true)
  grading.dispose()
  scene.dispose()
  engine.dispose()
})
