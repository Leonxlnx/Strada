import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'

const shaderName = 'stradaMotionBlur'
const shaderKey = shaderName + 'PixelShader'

const fragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 center;
uniform float amount;
uniform float aspect;
uniform float directionBias;

void main(void) {
  vec3 color = texture2D(textureSampler, vUV).rgb;
  vec2 radial = (vUV - center) * vec2(aspect, 1.0);
  float radialLength = length(radial);
  vec2 direction = radialLength > 0.0001 ? radial / radialLength : vec2(0.0, 1.0);
  direction.x /= max(aspect, 0.001);
  vec2 tangent = vec2(-direction.y, direction.x);
  vec2 axis = direction + tangent * directionBias;
  axis *= amount;

  vec3 accumulated = color * 0.24;
  accumulated += texture2D(textureSampler, vUV - axis * 0.22).rgb * 0.20;
  accumulated += texture2D(textureSampler, vUV - axis * 0.46).rgb * 0.17;
  accumulated += texture2D(textureSampler, vUV - axis * 0.72).rgb * 0.14;
  accumulated += texture2D(textureSampler, vUV - axis).rgb * 0.11;
  accumulated += texture2D(textureSampler, vUV + axis * 0.18).rgb * 0.08;
  accumulated += texture2D(textureSampler, vUV + axis * 0.42).rgb * 0.06;
  gl_FragColor = vec4(mix(color, accumulated, step(0.00001, amount)), 1.0);
}
`

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

export class BabylonMotionBlur {
  constructor(scene, camera, engine, options = {}) {
    if (!scene || !camera || !engine) {
      throw new TypeError('A Babylon scene, camera and engine are required')
    }

    if (!Effect.ShadersStore[shaderKey]) {
      Effect.ShadersStore[shaderKey] = fragmentShader
    }

    this.options = {
      intensity: options.intensity ?? 0.012,
      maxSpeed: options.maxSpeed ?? 115,
      speed: 0,
      enabled: false,
      aspect: options.aspect ?? 1,
      center: options.center ?? { x: 0.5, y: 0.53 },
      directionBias: options.directionBias ?? 0
    }
    this.disposed = false

    this.pass = new PostProcess(
      'strada-motion-blur',
      shaderName,
      ['center', 'amount', 'aspect', 'directionBias'],
      [],
      1,
      camera,
      Texture.BILINEAR_SAMPLINGMODE,
      engine,
      false
    )

    this.pass.onApplyObservable.add(effect => {
      const p = this.options
      const amount = p.enabled
        ? p.intensity * clamp(Math.abs(p.speed) / p.maxSpeed, 0, 1)
        : 0
      effect.setFloat2('center', p.center.x, p.center.y)
      effect.setFloat('amount', amount)
      effect.setFloat('aspect', p.aspect)
      effect.setFloat('directionBias', p.directionBias)
    })
  }

  update({ speed, enabled, aspect } = {}) {
    if (this.disposed) return
    if (Number.isFinite(speed)) this.options.speed = speed
    if (typeof enabled === 'boolean') this.options.enabled = enabled
    if (Number.isFinite(aspect) && aspect > 0) this.options.aspect = aspect
  }

  setParameters(parameters = {}) {
    if (this.disposed) return
    if (Number.isFinite(parameters.intensity)) {
      this.options.intensity = clamp(parameters.intensity, 0, 0.05)
    }
    if (Number.isFinite(parameters.maxSpeed)) {
      this.options.maxSpeed = Math.max(1, parameters.maxSpeed)
    }
    if (Number.isFinite(parameters.directionBias)) {
      this.options.directionBias = clamp(parameters.directionBias, -0.5, 0.5)
    }
    if (parameters.center && Number.isFinite(parameters.center.x) && Number.isFinite(parameters.center.y)) {
      this.options.center = {
        x: clamp(parameters.center.x, 0, 1),
        y: clamp(parameters.center.y, 0, 1)
      }
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.pass.dispose()
  }
}

export const BABYLON_MOTION_BLUR_SHADER = fragmentShader
