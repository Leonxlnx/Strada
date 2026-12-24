import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'

const shaderName = 'stradaColorGrading'
const shaderKey = shaderName + 'PixelShader'

const fragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float exposure;
uniform float contrast;
uniform float saturation;
uniform float warmth;
uniform float shadowCool;
uniform float vignette;
uniform float grain;
uniform float dusk;
uniform float rain;
uniform float time;

float luminance(vec3 color) {
  return dot(color, vec3(0.31, 0.565, 0.125));
}

float noise(vec2 p) {
  return fract(52.982 * fract(dot(p + vec2(time * 17.0, time * 11.0), vec2(0.06711056, 0.00583715))));
}

void main(void) {
  vec3 color = texture2D(textureSampler, vUV).rgb;
  color *= exposure;
  color = (color - vec3(0.345)) * contrast + vec3(0.351);

  float y = luminance(color);
  float shadow = 1.0 - smoothstep(0.08, 0.51, y);
  color += vec3(0.009, 0.011, 0.016) * shadowCool * shadow;

  vec3 warmTone = vec3(1.0, 0.82, 0.562);
  vec3 duskTone = vec3(1.0, 0.497, 0.238);
  vec3 tint = mix(warmTone, duskTone, dusk);
  color += (tint - vec3(1.0)) * warmth * (0.35 + 0.65 * (1.0 - rain));

  y = luminance(color);
  float saturationFactor = saturation + 0.062 * dusk - 0.091 * rain;
  color = mix(vec3(y), color, clamp(saturationFactor, 0.0, 1.25));

  float radius2 = dot(vUV - vec2(0.5), vUV - vec2(0.5));
  color *= 1.0 - vignette * 0.479 * radius2;

  float broad = luminance(color);
  float excess = max(0.0, broad - 0.746);
  float compressed = 0.311 * excess / (0.311 + excess * 0.771);
  color *= 1.0 - (excess - compressed) * 0.854 / max(0.001, broad);

  color += grain * 0.0073 * (noise(gl_FragCoord.xy) - 0.5);
  gl_FragColor = vec4(max(color, vec3(0.0)), 1.0);
}
`

export class BabylonColorGrading {
  constructor(scene, camera, engine, options = {}) {
    if (!scene || !camera || !engine) {
      throw new TypeError('A Babylon scene, camera and engine are required')
    }

    if (!Effect.ShadersStore[shaderKey]) {
      Effect.ShadersStore[shaderKey] = fragmentShader
    }

    this.options = {
      exposure: options.exposure ?? 1,
      contrast: options.contrast ?? 1.087,
      saturation: options.saturation ?? 0.944,
      warmth: options.warmth ?? 0.018,
      shadowCool: options.shadowCool ?? 1,
      vignette: options.vignette ?? 1,
      grain: options.grain ?? 1,
      dusk: options.dusk ?? 0,
      rain: options.rain ?? 0,
      time: 0
    }
    this.disposed = false

    this.pass = new PostProcess(
      'strada-color-grading',
      shaderName,
      ['exposure', 'contrast', 'saturation', 'warmth', 'shadowCool', 'vignette', 'grain', 'dusk', 'rain', 'time'],
      [],
      1,
      camera,
      Texture.BILINEAR_SAMPLINGMODE,
      engine,
      false
    )

    this.pass.onApplyObservable.add(effect => {
      const p = this.options
      effect.setFloat('exposure', p.exposure)
      effect.setFloat('contrast', p.contrast)
      effect.setFloat('saturation', p.saturation)
      effect.setFloat('warmth', p.warmth)
      effect.setFloat('shadowCool', p.shadowCool)
      effect.setFloat('vignette', p.vignette)
      effect.setFloat('grain', p.grain)
      effect.setFloat('dusk', p.dusk)
      effect.setFloat('rain', p.rain)
      effect.setFloat('time', p.time)
    })
  }

  update({ dusk, rain, time } = {}) {
    if (this.disposed) return
    if (Number.isFinite(dusk)) this.options.dusk = Math.max(0, Math.min(1, dusk))
    if (Number.isFinite(rain)) this.options.rain = Math.max(0, Math.min(1, rain))
    if (Number.isFinite(time)) this.options.time = time
  }

  setParameters(parameters = {}) {
    if (this.disposed) return
    const keys = ['exposure', 'contrast', 'saturation', 'warmth', 'shadowCool', 'vignette', 'grain']
    for (const key of keys) {
      if (Number.isFinite(parameters[key])) this.options[key] = parameters[key]
    }
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.pass.dispose()
  }
}

export const BABYLON_COLOR_GRADING_SHADER = fragmentShader
