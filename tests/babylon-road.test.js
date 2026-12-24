import test from 'node:test'
import assert from 'node:assert/strict'
import { createBabylonRoadChunk, createRoadMaterials, disposeBabylonRoadChunk } from '../src/babylon/road.js'

function mockCore() {
  const calls = []
  class TransformNode {
    constructor(name, scene) { Object.assign(this, { name, scene, children: [] }); calls.push(['root', name]) }
    set parent(value) { this._parent = value; value?.children.push(this) }
    get parent() { return this._parent }
    getChildMeshes() { return this.children }
    dispose() { calls.push(['root:dispose', this.name]) }
  }
  class Mesh {
    constructor(name, scene) { Object.assign(this, { name, scene, geometry: { dispose() { calls.push(['geometry:dispose', name]) } } }); calls.push(['mesh', name]) }
    set parent(value) { this._parent = value; value?.children.push(this) }
    get parent() { return this._parent }
    dispose() { calls.push(['mesh:dispose', this.name]) }
  }
  class VertexData {
    applyToMesh(mesh) { mesh.vertexData = this; calls.push(['apply', mesh.name]) }
  }
  class StandardMaterial {
    constructor(name, scene) { Object.assign(this, { name, scene }); calls.push(['material', name]) }
  }
  class Color3 {
    constructor(r, g, b) { Object.assign(this, { r, g, b }) }
  }
  return { calls, BABYLON: { TransformNode, Mesh, VertexData, StandardMaterial, Color3 } }
}

test('converts streamed road packets into a Babylon chunk hierarchy', () => {
  const { calls, BABYLON } = mockCore()
  const scene = {}
  const materials = { road: { name: 'road-material' }, hill: { name: 'hill-material' } }
  const data = [
    { name: 'road', packet: { position: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), normal: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), uv: new Float32Array([0, 0, 1, 0, 0, 1]), index: new Uint32Array([0, 1, 2]) } },
    { name: 'hill', packet: { position: new Float32Array([0, 0, 0]), index: new Uint16Array([0]), rails: [1, 2], endNodes: [3], far: 12 } }
  ]

  const root = createBabylonRoadChunk(scene, data, { start: 240, materials, BABYLON })
  assert.equal(root.name, 'strada-road-240')
  assert.equal(root.metadata.start, 240)
  assert.equal(root.children.length, 2)
  assert.equal(root.children[0].material, materials.road)
  assert.equal(root.children[0].vertexData.positions, data[0].packet.position)
  assert.equal(root.children[0].vertexData.indices, data[0].packet.index)
  assert.deepEqual(root.children[1].metadata.rails, [1, 2])
  assert.ok(calls.some(call => call[0] === 'apply' && call[1] === 'strada-road'))
})

test('creates independent Babylon materials for each road surface', () => {
  const { calls, BABYLON } = mockCore()
  const materials = createRoadMaterials({}, {}, BABYLON)
  assert.deepEqual(Object.keys(materials).sort(), ['hard', 'hill', 'road', 'sign', 'stream'])
  assert.equal(materials.road.backFaceCulling, false)
  assert.ok(calls.filter(call => call[0] === 'material').length === 5)
})

test('disposes chunk meshes and geometry through the chunk owner', () => {
  const { calls, BABYLON } = mockCore()
  const root = createBabylonRoadChunk({}, [
    { name: 'road', packet: { position: new Float32Array([0, 0, 0]), index: new Uint16Array([0]) } }
  ], { BABYLON, materials: {} })
  disposeBabylonRoadChunk(root)
  assert.ok(calls.some(call => call[0] === 'geometry:dispose'))
  assert.ok(calls.some(call => call[0] === 'mesh:dispose'))
  assert.ok(calls.some(call => call[0] === 'root:dispose'))
})
