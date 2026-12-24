import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { BabylonBloom } from '../src/babylon/bloom.js'
import { BabylonColorGrading } from '../src/babylon/color-grading.js'
import { BabylonGlare } from '../src/babylon/glare.js'
import { BabylonMotionBlur } from '../src/babylon/motion-blur.js'
import { BabylonDepthOfField } from '../src/babylon/depth-of-field.js'
import { BabylonTemporalAA } from '../src/babylon/temporal-aa.js'

test('all optional Babylon post-processing stages coexist on one preview camera', () => {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const camera = new FreeCamera('post-stack-camera', new Vector3(0, 2, -5), scene)
  scene.activeCamera = camera
  const depthRenderer = { getDepthMap: () => ({ name: 'stack-depth-map' }) }

  const temporalAA = new BabylonTemporalAA(scene, camera)
  const bloom = new BabylonBloom(scene, camera)
  const grading = new BabylonColorGrading(scene, camera, engine)
  const glare = new BabylonGlare(scene, camera, engine)
  const motionBlur = new BabylonMotionBlur(scene, camera, engine)
  const depthOfField = new BabylonDepthOfField(scene, camera, engine, { depthRenderer })

  assert.equal(bloom.pipeline.bloomEnabled, true)
  assert.ok(grading.pass)
  assert.ok(glare.pass)
  assert.ok(motionBlur.pass)
  assert.ok(depthOfField.pass)
  assert.equal(temporalAA.pipeline.isEnabled, true)

  temporalAA.dispose()
  depthOfField.dispose()
  motionBlur.dispose()
  glare.dispose()
  grading.dispose()
  bloom.dispose()
  scene.dispose()
  engine.dispose()
})
