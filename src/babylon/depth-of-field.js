import '@babylonjs/core/Rendering/depthRendererSceneComponent.js'
import { PostProcess } from '@babylonjs/core/PostProcesses/postProcess.js'
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js'
import { Effect } from '@babylonjs/core/Materials/effect.js'

const shaderName = 'stradaDepthOfField'
const shaderKey = shaderName + 'PixelShader'

const fragmentShader = `
precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D depthSampler;
uniform float focusDistance;
uniform float focusRange;
uniform float aperture;
uniform float maxBlurPixels;
uniform float aspect;

vec3 depthAwareTap(vec2 uv, float centerDepth, float weight) {
  vec3 color = texture2D(textureSampler, uv).rgb;
  float tapDepth = texture2D(depthSampler, uv).r;
  float depthWeight = 1.0 - smoothstep(0.012, 0.075, abs(tapDepth - centerDepth));
  return color * weight * depthWeight;
}

void main(void) {
  vec3 centerColor = texture2D(textureSampler, vUV).rgb;
  float depth = texture2D(depthSampler, vUV).r;
  float circleOfConfusion = clamp(abs(depth - focusDistance) / max(focusRange, 0.001), 0.0, 1.0);
  float radius = circleOfConfusion * aperture * maxBlurPixels;
  if (radius < 0.35) {
    gl_FragColor = vec4(centerColor, 1.0);
    return;
  }

  vec2 pixel = vec2(1.0 / max(1.0, aspect), 1.0);
  vec2 stepSize = pixel * radius * 0.001;
  vec3 sum = centerColor;
  float total = 1.0;

  sum += depthAwareTap(vUV + vec2( 0.0000,  1.0000) * stepSize, depth, 1.0); total += 1.0;
  sum += depthAwareTap(vUV + vec2( 0.8660,  0.5000) * stepSize, depth, 1.0); total += 1.0;
  sum += depthAwareTap(vUV + vec2( 0.8660, -0.5000) * stepSize, depth, 1.0); total += 1.0;
  sum += depthAwareTap(vUV + vec2( 0.0000, -1.0000) * stepSize, depth, 1.0); total += 1.0;
  sum += depthAwareTap(vUV + vec2(-0.8660, -0.5000) * stepSize, depth, 1.0); total += 1.0;
  sum += depthAwareTap(vUV + vec2(-0.8660,  0.5000) * stepSize, depth, 1.0); total += 1.0;
  sum += depthAwareTap(vUV + vec2( 0.5000,  0.8660) * stepSize, depth, 0.7); total += 0.7;
  sum += depthAwareTap(vUV + vec2(-0.5000, -0.8660) * stepSize, depth, 0.7); total += 0.7;

  float blend = smoothstep(0.35, 1.0, radius);
  vec3 blurred = sum / total;
  gl_FragColor = vec4(mix(centerColor, blurred, blend), 1.0);
}
`

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value))
}

if (!Effect.ShadersStore[shaderKey]) {
  Effect.ShadersStore[shaderKey] = fragmentShader
}

export class BabylonDepthOfField {
  constructor(scene, camera, engine, options = {}) {
    if (!scene || !camera || !engine) {
      throw new TypeError('A Babylon scene, camera and engine are required')
    }

    this.scene = scene
    this.camera = camera
    this.ownsDepthRenderer = !options.depthRenderer
    this.depthRenderer = options.depthRenderer || scene.enableDepthRenderer(
      camera,
      true,
      false,
      Texture.NEAREST_SAMPLINGMODE
    )
    if (!this.depthRenderer?.getDepthMap) {
      throw new Error('A compatible Babylon depth renderer is required for depth of field')
    }

    this.options = {
      focusDistance: options.focusDistance ?? 0.85,
      focusRange: options.focusRange ?? 0.12,
      aperture: options.aperture ?? 0,
      maxBlurPixels: options.maxBlurPixels ?? 7,
      aspect: options.aspect ?? 1,
      enabled: options.enabled ?? false
    }
    this.disposed = false

    this.pass = new PostProcess(
      'strada-depth-of-field',
      shaderName,
      ['focusDistance', 'focusRange', 'aperture', 'maxBlurPixels', 'aspect'],
      ['depthSampler'],
      1,
      camera,
      Texture.BILINEAR_SAMPLINGMODE,
      engine,
      false
    )

    this.pass.onApplyObservable.add(effect => {
      const p = this.options
      effect.setTexture('depthSampler', this.depthRenderer.getDepthMap())
      effect.setFloat('focusDistance', p.focusDistance)
      effect.setFloat('focusRange', p.focusRange)
      effect.setFloat('aperture', p.enabled ? p.aperture : 0)
      effect.setFloat('maxBlurPixels', p.maxBlurPixels)
      effect.setFloat('aspect', p.aspect)
    })
  }

  update({ enabled, focusDistance, focusRange, aperture, aspect } = {}) {
    if (this.disposed) return
    if (typeof enabled === 'boolean') this.options.enabled = enabled
    if (Number.isFinite(focusDistance)) this.options.focusDistance = clamp(focusDistance, 0, 1)
    if (Number.isFinite(focusRange)) this.options.focusRange = clamp(focusRange, 0.001, 1)
    if (Number.isFinite(aperture)) this.options.aperture = clamp(aperture, 0, 1)
    if (Number.isFinite(aspect) && aspect > 0) this.options.aspect = aspect
  }

  setParameters(parameters = {}) {
    if (this.disposed) return
    if (Number.isFinite(parameters.focusRange)) this.options.focusRange = clamp(parameters.focusRange, 0.001, 1)
    if (Number.isFinite(parameters.aperture)) this.options.aperture = clamp(parameters.aperture, 0, 1)
    if (Number.isFinite(parameters.maxBlurPixels)) this.options.maxBlurPixels = clamp(parameters.maxBlurPixels, 0, 16)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.pass.dispose()
    if (this.ownsDepthRenderer) this.scene.disableDepthRenderer(this.camera)
  }
}

export const BABYLON_DEPTH_OF_FIELD_SHADER = fragmentShader
