import test from 'node:test'
import assert from 'node:assert/strict'
import { NullEngine } from '@babylonjs/core/Engines/nullEngine.js'
import { Scene } from '@babylonjs/core/scene.js'
import { Vector3 } from '@babylonjs/core/Maths/math.vector.js'
import { BabylonEffects } from '../src/babylon/effects.js'

test('creates bounded Babylon rain and crash effect pools', () => {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const effects = new BabylonEffects(scene, { rainCount: 8, smokeCount: 6, sparkCount: 5 })
  assert.equal(effects.rain.length, 8)
  assert.equal(effects.smoke.length, 6)
  assert.equal(effects.sparks.length, 5)
  effects.dispose()
  scene.dispose()
  engine.dispose()
})

test('mirrors STRADA rain and active crash particles without mutating source state', () => {
  const engine = new NullEngine()
  const scene = new Scene(engine)
  const effects = new BabylonEffects(scene, { rainCount: 4, smokeCount: 4, sparkCount: 3 })
  const camera = { position: new Vector3(2, 4, 6) }
  const smoke = { p: new Vector3(3, 2, 1), age: 0.2, life: 1, radius: 0.8, opacity: 0.7, aspect: 1.2, angle: 0.1, flame: 0, kind: 'impact' }
  const spark = { p: new Vector3(1, 2, 3), age: 0.1, life: 0.4, radius: 0.03 }
  const crashFx = { plumes: { active: [smoke] }, sparks: { active: [spark] } }
  effects.update({ camera, rain: 0.6, time: 1.5, crashFx })
  assert.ok(effects.rain.some(mesh => mesh.isVisible))
  assert.ok(effects.smoke[0].isVisible)
  assert.equal(effects.smoke[0].position.x, 3)
  assert.ok(effects.sparks[0].isVisible)
  assert.equal(smoke.age, 0.2)
  effects.update({ camera, rain: 0, time: 2, crashFx: null })
  assert.ok(effects.rain.every(mesh => !mesh.isVisible))
  effects.dispose()
  scene.dispose()
  engine.dispose()
})
