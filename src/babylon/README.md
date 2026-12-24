# Babylon rendering layer

The Babylon rendering layer is developed additively alongside STRADA's existing renderer. Its modules are small and independently testable, and the original game systems remain the source of truth.

## Runtime

`runtime.js` creates a WebGPU-first backend and falls back to Babylon WebGL when WebGPU is unavailable or initialization fails. It does not create a second application loop: STRADA owns simulation timing, and the bridge renders only when explicitly enabled.

## Road and vehicle boundaries

`road.js` converts CPU road packets from the existing route generator into Babylon meshes. It preserves positions, normals, UVs, indices and road metadata.

`vehicle.js` creates a visual proxy and synchronizes its transform from the existing vehicle. It does not replace vehicle physics, the original vehicle model or driving controls.

## Lighting, shadows and reflections

`lighting.js` maps STRADA's live sun, key-light, bounce and mist values to Babylon lights. The shadow generator uses a bounded directional-light frustum, a 2K default map and exponential blur. Streamed road meshes and the vehicle proxy are registered and unregistered as shadow casters with chunk lifetime.

The environment reflection probe follows the vehicle rather than the chase camera. Its shared cube texture has one global reflection strength; the probe does not capture the vehicle itself. This is an initial approximation of STRADA's environment probe, not a replacement for its custom shadow atlas, scheduled cube capture or planar road mirror.

## Effects

`effects.js` mirrors a bounded subset of rain and crash smoke/sparks into Babylon pools. The source weather and crash systems remain unchanged.

## Post-processing

The original `Optics` implementation is intentionally not copied as one monolithic shader. It combines temporal reprojection, depth-aware reconstruction, aerial perspective, glare extraction, radial scattering, motion blur, depth of field and film response. Babylon ports are introduced as separate passes, tested individually, and compared against the still-active source renderer before any handoff.

`temporal-aa.js` is initialized first because Babylon requires its TAA pipeline to be first in the camera's post-process chain. It uses an 8-sample history and color clamping. WebGL2 uses the velocity pre-pass for history reprojection. Babylon 9.40.0's WebGPU engine does not expose the MRT allocation required by this pre-pass, so WebGPU safely disables reprojection and turns off history during camera movement instead of producing unvalidated trails.

`color-grading.js` ports contrast, saturation, warm dusk response, cool shadow toe, vignette, highlight shoulder and subtle grain.

`bloom.js` enables only Babylon's bloom stage in a dedicated `DefaultRenderingPipeline`; unrelated pipeline effects remain disabled. Threshold, weight, blur kernel and scale are independently configurable.

`glare.js` performs thresholded radial sampling toward the projected STRADA sun position and adds a restrained warm scattering contribution. It does not replace the original shadow-map volumetric shafts or multi-resolution glare extraction.

`motion-blur.js` adds a restrained radial screen-space blur driven by the original STRADA motion-enable state and vehicle speed. It remains off unless the source renderer enables motion blur. This is a lightweight preview approximation; it does not yet reproduce the original depth-aware per-pixel camera reprojection or isolate every moving object from the background.

`depth-of-field.js` uses Babylon's scene depth renderer and depth-aware neighbourhood taps to blur out-of-focus surfaces. It follows the original lens contract: it is enabled only during still/photo exposure when the source lens aperture is non-zero, and its focus target comes from the source lens distance. This first pass is an approximation of the original multi-view iris integration.

## Live application boundary

The existing renderer loop contains optional bridge synchronization hooks, but the Babylon bridge is not automatically enabled by the normal game startup. This keeps the shipped/default rendering path unchanged while the preview renderer is developed and validated. Enabling the bridge requires an explicit canvas and call to `enableBabylonBridge`.

## Testing

The Node suite uses Babylon's `NullEngine` or injected compatible classes for lifecycle and data-boundary tests. A Playwright smoke test also launches Chromium with SwiftShader and renders the full post-processing stack through both the WebGPU runtime and WebGL2 fallback. It checks shader/runtime errors, depth-texture availability, temporal reprojection capability and cleanup.

This browser test is a software-GPU smoke test, not a visual-quality or performance comparison on physical hardware. The preview must still be compared side-by-side with the active Three.js renderer on the target GPU.
