import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'

const shaderName = 'stradaGlare'
const shaderKey = shaderName + 'PixelShader'

const fragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 lightPosition;
uniform float lightValid;
uniform float intensity;
uniform float threshold;
uniform float decay;
uniform float aspect;
uniform float dusk;
uniform float rain;

float luminance(vec3 color) {
  return dot(color, vec3(0.31, 0.565, 0.125));
}

void main(void) {
  vec3 base = texture2D(textureSampler, vUV).rgb;
  vec2 ray = lightPosition - vUV;
  float radialDistance = length(ray * vec2(aspect, 1.0));
  float screenMask = 1.0 - smoothstep(1.15, 1.8, radialDistance);
  vec3 scattered = vec3(0.0);
  float totalWeight = 0.0;

  for (int i = 0; i < 16; i++) {
    float stepIndex = (float(i) + 0.5) / 16.0;
    vec2 sampleUV = vUV + ray * stepIndex;
    vec3 sampleColor = texture2D(textureSampler, sampleUV).rgb;
    float brightness = max(max(sampleColor.r, sampleColor.g), sampleColor.b);
    float contribution = max(brightness - threshold, 0.0) / max(brightness, 0.0001);
    float weight = pow(decay, float(i)) * contribution;
    scattered += sampleColor * weight;
    totalWeight += weight;
  }

  scattered /= max(totalWeight, 0.0001);
  vec3 warmTint = mix(vec3(1.0, 0.96, 0.89), vec3(1.0, 0.72, 0.48), dusk);
  float weatherAttenuation = 1.0 - rain * 0.18;
  float enabled = lightValid * screenMask;
  vec3 result = base + scattered * warmTint * intensity * weatherAttenuation * enabled;
  gl_FragColor = vec4(max(result, vec3(0.0)), 1.0);
}
`

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

export class BabylonGlare {
  constructor(scene, camera, engine, options = {}) {
    if (!scene || !camera || !engine) {
      throw new TypeError('A Babylon scene, camera and engine are required')
    }

    if (!Effect.ShadersStore[shaderKey]) {
      Effect.ShadersStore[shaderKey] = fragmentShader
    }

    this.options = {
      intensity: options.intensity ?? 0.16,
      threshold: options.threshold ?? 0.72,
      decay: options.decay ?? 0.91,
      aspect: options.aspect ?? 1,
      dusk: options.dusk ?? 0,
      rain: options.rain ?? 0,
      lightPosition: options.lightPosition ?? { x: 0.5, y: 0.5 },
      lightValid: options.lightValid ?? 0
    }
    this.disposed = false

    this.pass = new PostProcess(
      'strada-glare',
      shaderName,
      ['lightPosition', 'lightValid', 'intensity', 'threshold', 'decay', 'aspect', 'dusk', 'rain'],
      [],
      1,
      camera,
      Texture.BILINEAR_SAMPLINGMODE,
      engine,
      false
    )

    this.pass.onApplyObservable.add(effect => {
      const p = this.options
      effect.setFloat2('lightPosition', p.lightPosition.x, p.lightPosition.y)
      effect.setFloat('lightValid', p.lightValid)
      effect.setFloat('intensity', p.intensity)
      effect.setFloat('threshold', p.threshold)
      effect.setFloat('decay', p.decay)
      effect.setFloat('aspect', p.aspect)
      effect.setFloat('dusk', p.dusk)
      effect.setFloat('rain', p.rain)
    })
  }

  update({ lightPosition, lightDepth, aspect, dusk, rain } = {}) {
    if (this.disposed) return
    if (lightPosition && Number.isFinite(lightPosition.x) && Number.isFinite(lightPosition.y)) {
      this.options.lightPosition = { x: lightPosition.x, y: lightPosition.y }
    }
    if (Number.isFinite(lightDepth)) {
      this.options.lightValid = lightDepth > 0.3 ? 1 : 0
    }
    if (Number.isFinite(aspect) && aspect > 0) this.options.aspect = aspect
    if (Number.isFinite(dusk)) this.options.dusk = clamp(dusk, 0, 1)
    if (Number.isFinite(rain)) this.options.rain = clamp(rain, 0, 1)
  }

  setParameters(parameters = {}) {
    if (this.disposed) return
    for (const key of ['intensity', 'threshold', 'decay']) {
      if (Number.isFinite(parameters[key])) this.options[key] = parameters[key]
    }
    if (Number.isFinite(parameters.intensity)) this.options.intensity = clamp(parameters.intensity, 0, 2)
    if (Number.isFinite(parameters.threshold)) this.options.threshold = clamp(parameters.threshold, 0, 4)
    if (Number.isFinite(parameters.decay)) this.options.decay = clamp(parameters.decay, 0, 1)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.pass.dispose()
  }
}

export const BABYLON_GLARE_SHADER = fragmentShader
